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

    def boot(self):
        """Restart only a previously verified source after a clean, empty-port boot."""
        with self.lock:
            if self.state != "stopped" or self.source is None or self.lease:
                raise Refused("boot source or ownership uncertain")
            self._persist(True)
            self._start(self.source)
            self._receipt()
            self._persist(False)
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
        evidence = getattr(self.adapter, "evidence", None)
        if state == "running" and evidence is not None:
            result["owned_listener"] = evidence()
        return result

    def command(self, auth, operation, *, token=None, source=None):
        self._auth(auth)
        with self.lock:
            if operation == "status":
                return self._status()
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
        try:
            if self.adapter.stop_drained() is not True:
                raise Refused("stop not proven")
            if self.adapter.port_empty() is not True:
                raise Refused("port not empty")
        except BaseException:
            self.state = "uncertain"
            raise
        self.state = "stopped"

    def _start(self, source):
        if self.state != "stopped" or self.adapter.port_empty() is not True:
            raise Refused("start requires proven empty port")
        if not isinstance(source, str) or len(source) != 40 or any(c not in "0123456789abcdef" for c in source):
            raise Refused("exact source commit required")
        if self.adapter.verify_source(source) is not True:
            raise Refused("source identity not verified")
        try:
            if self.adapter.start_owned(source) is not True:
                raise Refused("owned launch unverified")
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
                self._receipt()
                self._persist(False)
            except Exception:
                self.state = "uncertain"
                return False
            return True
