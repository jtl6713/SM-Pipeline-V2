"""Serialized lifecycle policy for a service-owned Runner supervisor.

The host adapter must implement authenticated admission fencing, exact source
verification, owned-process launch and local/public health. This module does
not register tasks or change the live deployment path.
"""
from dataclasses import dataclass
import hmac
import secrets
import threading
import time

class Refused(RuntimeError):
    pass


class PreStopDeferred(Refused):
    """Adapter proves no termination was attempted; incumbent retained."""


@dataclass
class Lease:
    token: str
    purpose: str

class Lifecycle:
    """Fail closed on uncertainty; no implicit resume after a partial deploy."""
    def __init__(self, adapter, control_secret, clock=time.monotonic, journal=None):
        if not isinstance(control_secret, str) or len(control_secret) < 32:
            raise ValueError("control secret too short")
        self.adapter = adapter
        self.secret = control_secret
        self.clock = clock
        self.lock = threading.Lock()
        self.lease = None
        self.state = "stopped" if adapter.port_empty() is True else "uncertain"
        self.source = None
        self.failures = 0
        self.retry_at = 0
        self.journal = journal
        self._boot_pending = False
        self._stage = "initialize"
        self.last_failure = None
        if journal is not None:
            previous = journal.load()
            if previous["pending"] or self.state == "uncertain":
                self.state = "uncertain"
            self.source = previous["source"]

    def _receipt(self):
        verify = getattr(self.adapter, "verify_receipt", None)
        if verify is not None and verify(self.source) is not True:
            raise Refused("deployment receipt unverified")

    def _persist(self, pending):
        if self.journal is not None:
            self.journal.save(self.source, pending)

    def record_failure(self, exc):
        # Never report str(exc), paths, process output, raw HTTP or credentials.
        self.last_failure = {"stage": self._stage, "exception": type(exc).__name__}
        for key in ("winerror", "errno"):
            value = getattr(exc, key, None)
            if type(value) is int:
                self.last_failure[key] = value
        if self._stage == "verify-running":
            health = getattr(self.adapter, "last_health", None)
            if isinstance(health, dict):
                self.last_failure["health"] = health

    def boot(self):
        """Restart only a previously verified source after a clean, empty-port boot."""
        with self.lock:
            return self._boot_locked()

    def recover_initial_activation(self, source, digest, consume):
        """One-time owner-authorized cold recovery of the original activation.

        This is not a control RPC. The fixed entry point supplies a protected
        permit, and consumption is durable before any launch. No orphan is
        adopted, no pending deployment is cleared and no source is substituted.
        """
        with self.lock:
            expected = {"schema": 1, "source": source, "pending": True}
            if (self.state != "uncertain" or self.lease or self._boot_pending
                    or self.source != source or self.journal is None
                    or self.journal.load() != expected
                    or self.adapter.port_empty() is not True):
                raise Refused("cold activation recovery preconditions not proven")
            self._stage = "verify-activation-recovery-source"
            if self.adapter.verify_activation_recovery(source, digest) is not True:
                raise Refused("activation source/receipt/digest unverified")
            if self.journal.load() != expected or self.adapter.port_empty() is not True:
                raise Refused("activation recovery preconditions changed")
            self._stage = "consume-activation-recovery"
            if consume() is not True:
                raise Refused("one-time activation recovery permit unavailable")
            self.state = "stopped"
            return self._boot_locked()

    def _boot_locked(self):
        if self.state != "stopped" or self.source is None or self.lease:
            raise Refused("boot source or ownership uncertain")
        try:
            self._stage = "persist-boot-intent"
            self._persist(True)
            self._boot_pending = True
            self._start(self.source)
            self._stage = "verify-receipt"
            self._receipt()
            self._stage = "commit-boot-intent"
            self._persist(False)
        except Exception as exc:
            self.state = "uncertain"
            self.record_failure(exc)
            raise
        self._boot_pending = False
        self.last_failure = None
        return self._status()

    def _reconcile_startup(self):
        """Confirm only this instance's interrupted boot with its retained job.

        Never reconcile a fresh instance, an interrupted deployment, or a live
        orphan. Do not acquire/release external maintenance or launch/stop.
        """
        if (self.state != "uncertain" or self.lease or not self._boot_pending
                or self.journal is None or self.source is None):
            raise Refused("same-instance pending startup required")
        expected = {"schema": 1, "source": self.source, "pending": True}
        try:
            self._stage = "reconcile-journal"
            if self.journal.load() != expected:
                raise Refused("startup journal changed")
            self._stage = "reconcile-retained-job"
            if self.adapter.running_observation() is not True:
                raise Refused("retained owned listener not proven")
            self._stage = "verify-running"
            if self.adapter.verify_running(self.source) is not True:
                raise Refused("running identity or health unverified")
            self._stage = "verify-receipt"
            if self.adapter.verify_receipt(self.source) is not True:
                raise Refused("deployment receipt unverified")
            self._stage = "reconcile-retained-job"
            evidence = self.adapter.evidence()
            if (evidence.get("session") != 0
                    or self.adapter.running_observation() is not True):
                raise Refused("retained Session 0 listener not proven")
            self._stage = "commit-boot-intent"
            if self.journal.load() != expected:
                raise Refused("startup journal changed")
            self._persist(False)
        except Exception as exc:
            self.record_failure(exc)
            raise
        self.state = "running"
        self._boot_pending = False
        self.last_failure = None
        return self._status()

    def _auth(self, supplied):
        if not isinstance(supplied, str) or not hmac.compare_digest(
                supplied.encode("utf-8"), self.secret.encode("utf-8")):
            raise Refused("authentication failed")

    def _lease(self, token):
        if (not self.lease or not isinstance(token, str)
                or not hmac.compare_digest(token.encode("utf-8"), self.lease.token.encode("utf-8"))):
            raise Refused("exclusive lifecycle lease required")

    def _status(self):
        state = self.state
        if state == "running":
            observe = getattr(self.adapter, "running_observation", None)
            if observe is not None and observe() is not True:
                state = "recovering" if not self.lease else "uncertain"
        result = {"state": state, "source": self.source,
                  "deployment_fenced": self.lease is not None,
                  "recovery_failures": self.failures}
        if self.last_failure is not None:
            result["last_failure"] = self.last_failure
        evidence = getattr(self.adapter, "evidence", None)
        if state == "running" and evidence is not None:
            result["owned_listener"] = evidence()
        return result

    def command(self, auth, operation, *, token=None, source=None):
        self._auth(auth)
        with self.lock:
            if operation == "status":
                return self._status()
            if operation == "reconcile-startup":
                return self._reconcile_startup()
            if operation == "begin":
                if self.lease or self.state not in ("running", "stopped"):
                    raise Refused("lifecycle busy or uncertain")
                if self.state == "running":
                    if self.adapter.verify_running(self.source) is not True:
                        raise Refused("running source unverified")
                    self._receipt()
                self._persist(True)
                self.lease = Lease(secrets.token_hex(32), "deployment")
                return {"token": self.lease.token}
            self._lease(token)
            if operation == "stop":
                self._stop()
            elif operation == "start":
                self._start(source)
            elif operation == "restart":
                if self.state != "running" or source != self.source:
                    raise Refused("restart requires current approved source")
                self._stop()
                self._start(source)
            elif operation == "finish":
                if self.state != "running" or self.adapter.verify_running(self.source) is not True:
                    raise Refused("cannot release deployment fence without verified running source")
                self._receipt()
                finish = getattr(self.adapter, "finish_maintenance", None)
                if finish is not None and finish() is not True:
                    raise Refused("maintenance release unconfirmed")
                self._persist(False)
                self.lease = None
            else:
                raise Refused("unsupported operation")
            return self._status()

    def _stop(self):
        if self.state != "running":
            raise Refused("not a verified running child")
        # The adapter owns the admission lease, checks all workload counters
        # and retains the exact child/job handle throughout the stop.
        self._stage = "stop-drain"
        try:
            if self.adapter.stop_drained() is not True:
                raise Refused("stop not proven")
            self._stage = "verify-stopped"
            if self.adapter.port_empty() is not True:
                raise Refused("port not empty")
        except PreStopDeferred as exc:
            # A typed refusal is raised only before entering the retained
            # job's termination function. Verify all incumbent evidence
            # before aborting the deployment; never infer it from HTTP status.
            self.state = "uncertain"
            try:
                self._abort_proven_pre_stop()
            except BaseException as failure:
                self.record_failure(failure)
                raise
            self.record_failure(exc)
            raise
        except BaseException as exc:
            self.state = "uncertain"
            self.record_failure(exc)
            raise
        self.state = "stopped"

    def _abort_proven_pre_stop(self):
        self._stage = "abort-pre-stop-proof"
        if (self.lease is None or self.lease.purpose != "deployment"
                or self.source is None or self.journal is None):
            raise Refused("deployment intent missing")
        expected = {"schema": 1, "source": self.source, "pending": True}
        if self.journal.load() != expected:
            raise Refused("deployment intent changed")
        if self.adapter.running_observation() is not True:
            raise Refused("retained incumbent not proven")
        if self.adapter.verify_running(self.source) is not True:
            raise Refused("incumbent health or source unverified")
        self._receipt()
        if (self.adapter.evidence().get("session") != 0
                or self.adapter.running_observation() is not True
                or self.journal.load() != expected):
            raise Refused("incumbent ownership or intent changed")
        self._stage = "abort-pre-stop-maintenance"
        if self.adapter.finish_maintenance() is not True:
            raise Refused("own maintenance release unconfirmed")
        self._stage = "abort-pre-stop-commit"
        if (self.adapter.running_observation() is not True
                or self.journal.load() != expected):
            raise Refused("incumbent changed after maintenance release")
        self._persist(False)
        self.lease = None
        self.state = "running"
        self._stage = "pre-stop-deferred-incumbent-restored"

    def _start(self, source):
        if self.state != "stopped" or self.adapter.port_empty() is not True:
            raise Refused("start requires proven empty port")
        if not isinstance(source, str) or len(source) != 40 or any(c not in "0123456789abcdef" for c in source):
            raise Refused("exact source commit required")
        self._stage = "verify-source"
        if self.adapter.verify_source(source) is not True:
            raise Refused("source identity not verified")
        try:
            self._stage = "start-owned"
            if self.adapter.start_owned(source) is not True:
                raise Refused("owned launch unverified")
            self._stage = "verify-running"
            if self.adapter.verify_running(source) is not True:
                raise Refused("running identity or health unverified")
        except BaseException:
            self.state = "uncertain"
            raise
        self.source = source
        self.state = "running"

    def recover(self):
        """Watchdog hook; never run during a deployment or kill an unknown child."""
        with self.lock:
            if self.lease or self.state != "running":
                return False
            if self.adapter.child_exited() is not True:
                return False
            if self.adapter.port_empty() is not True:
                self.state = "uncertain"
                return False
            if self.failures >= 3:
                self.state = "uncertain"
                self._persist(True)
                return False
            if self.clock() < self.retry_at:
                return False
            self.failures += 1
            self.retry_at = self.clock() + 30 * 2 ** (self.failures - 1)
            self._persist(True)
            self.state = "stopped"
            # On an ambiguous restart failure, stop for reconciliation rather
            # than retrying a possibly live or partially initialized child.
            try:
                self._start(self.source)
                self._stage = "verify-receipt"
                self._receipt()
                self._stage = "commit-recovery-intent"
                self._persist(False)
            except Exception as exc:
                self.state = "uncertain"
                self.record_failure(exc)
                return False
            self.last_failure = None
            return True
