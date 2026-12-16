"""Fixed Windows Runner host adapter. No arbitrary executable or PID input."""
import ctypes
from ctypes import wintypes
import json
import os
import re
from pathlib import Path
import secrets
import subprocess
import time
import urllib.request
import urllib.error

from owned_job import OwnedJob, PreTerminationBusy
from lifecycle import PreStopDeferred
from source_identity import verify, safe_file

LOCAL = "http://127.0.0.1:3350"
PUBLIC = "https://pipeline.chicagoshining.com"
MAINT = "/admin/workload/smv1-maintenance"
PUBLIC_HEALTH_CLIENT = "ChicagoShining-Runner-Health/1.0"
# Exact public snapshot contract in workload_governor.snapshot().
SCOPES = ("worker_heavy", "smv1_drain", "photo_group", "transfer", "ratio",
          "supabase_read", "supabase_write", "library_image_upload", "library_image_classify")
AUTHORITY = ("studio_write_source", "studio_phase6_write_source",
             "studio_runner_output_read_source", "studio_runner_content_read_source")

def need(condition, reason):
    if not condition:
        raise RuntimeError(reason)

def drain_idle(snapshot):
    need(snapshot.get("ok") is True and snapshot.get("enabled") is True and
         snapshot.get("smv1_maintenance_active") is True, "admission fence not proven")
    slots = snapshot.get("active_resource_slots")
    need(isinstance(slots, dict), "resource slots missing")
    need(set(SCOPES).issubset(slots), "required resource counters missing")
    # Fail closed for additional counters exposed by a newer Runner as well.
    values = [snapshot.get("active_jobs"), *slots.values()]
    need(all(type(v) is int and v >= 0 for v in values), "drain counters invalid")
    return all(v == 0 for v in values)

def health_matches(h, version):
    return (h.get("ok") is True and h.get("version") == version
            and h.get("supabase_pipeline_writes") is True
            and h.get("workload_governor_enabled") is True
            and h.get("recovery_read_only") is False
            and h.get("recovery_producer_only_enabled") is False
            and all(h.get(k) == "supabase" for k in AUTHORITY)
            and h.get("studio_concurrent_render_trial") is True
            and type(h.get("studio_concurrent_render_claim_protocol")) is int
            and h["studio_concurrent_render_claim_protocol"] == 1)

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def request(base, path, secret=None, body=None):
    headers = {"Cache-Control": "no-cache", "Accept": "application/json"}
    if base == PUBLIC:
        need(path == "/health" and secret is None and body is None, "public health only")
        headers["User-Agent"] = PUBLIC_HEALTH_CLIENT
    if secret is not None:
        need(base == LOCAL, "secret cannot leave loopback")
        headers["X-Pipeline-Secret"] = secret
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    with opener.open(urllib.request.Request(base + path, data=data, headers=headers), timeout=15) as response:
        if path == "/health":
            need(response.status == 200, "health status mismatch")
        raw = response.read(1024*1024 + 1)
        need(len(raw) <= 1024*1024, "response oversized")
        result = json.loads(raw)
        need(isinstance(result, dict), "invalid response")
        return result

def health_observation(base, version):
    """Safe diagnostic fields only; do not log raw HTTP content or exceptions."""
    try:
        return {"result": "pass" if health_matches(request(base, "/health"), version)
                else "strict_health_mismatch"}
    except urllib.error.HTTPError as err:
        result = {"result": "http_error", "status": err.code}
        try:
            ray = err.headers.get("cf-ray", "") if err.headers is not None else ""
            if re.fullmatch(r"[0-9a-fA-F]{16}-[A-Z]{3}", ray):
                result["cf_ray"] = ray
            raw = err.read(4097)
            if len(raw) <= 4096:
                data = json.loads(raw)
                if isinstance(data, dict) and str(data.get("error_code")) == "1010":
                    result["classification"] = "cloudflare_browser_signature_banned"
        except (OSError, ValueError, TypeError):
            pass
        finally:
            err.close()
        return result
    except (OSError, ValueError, RuntimeError):
        return {"result": "transport_or_response_error"}

def process_session(pid):
    session = wintypes.DWORD()
    fn = ctypes.windll.kernel32.ProcessIdToSessionId
    fn.argtypes = (wintypes.DWORD, ctypes.POINTER(wintypes.DWORD))
    fn.restype = wintypes.BOOL
    need(fn(pid, ctypes.byref(session)), "owned process session unavailable")
    return session.value

class WindowsRunner:
    def __init__(self, base):
        need(process_session(os.getpid()) == 0, "supervisor must run in Session 0")
        self.base = Path(base)
        self.root = self.base / "Services/pipeline-runner/service"
        self.repo = self.base / "Source Control/SM-Pipeline-V2"
        self.log = self.base / "Deployment Logs/Local Services/supervised-runner.log"
        self.ps = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        self.job = None
        self.identity = None
        self.maintenance = None
        self.maintenance_started = None
        self.last_health = None

    def observe_listener(self):
        # TCP table only, not foreign process introspection. Refuse ambiguity
        # or enumeration failure rather than treating it as an empty port.
        script = (
            "$ErrorActionPreference='Stop';"
            "try{$rows=@(Get-NetTCPConnection -State Listen -ErrorAction Stop)}"
            "catch{if($_.FullyQualifiedErrorId -notmatch 'CmdletizationQuery_NotFound'){throw};$rows=@()};"
            "$ids=@($rows|Where-Object LocalPort -eq 3350|Select-Object -ExpandProperty OwningProcess -Unique);"
            "if($ids.Count -gt 1){throw 'multiple listeners'};"
            "if($ids.Count -eq 0){'EMPTY'}else{[string]$ids[0]}"
        )
        output = subprocess.check_output(
            [str(self.ps), "-NoProfile", "-NonInteractive", "-Command", script],
            timeout=15, stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW
        ).decode("ascii").strip()
        if output == "EMPTY":
            return None
        need(output.isascii() and output.isdigit() and int(output) > 0, "listener observation invalid")
        return int(output)

    def port_empty(self):
        return self.observe_listener() is None

    def verify_source(self, source):
        self.identity = verify(self.root, self.repo, source)
        return True

    def verify_receipt(self, source):
        need(self.identity is not None and self.identity["commit"] == source, "source identity missing")
        receipt = json.loads(safe_file(self.root, ".smv2-deployment.json").read_text(encoding="utf-8-sig"))
        files = receipt.get("managed_files")
        need(receipt.get("schema_version") == 1 and receipt.get("service") == "pipeline-runner"
             and receipt.get("deployed_commit") == source
             and isinstance(files, list) and all(isinstance(p, str) for p in files)
             and sorted(p.replace("\\", "/") for p in files) == self.identity["managed_files"],
             "deployment receipt does not match verified source")
        return True

    def verify_activation_recovery(self, source, digest):
        self.verify_source(source)
        return (self.identity["digest"] == digest
                and self.verify_receipt(source) is True)

    def verify_running(self, source):
        self.last_health = None
        need(self.job is not None and self.job.owns_listener(self.observe_listener()), "owned listener missing")
        previous = self.identity
        self.verify_source(source)
        need(previous == self.identity, "source changed during launch")
        version = self.identity["version"]
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            need(self.job.owns_listener(self.observe_listener()), "owned listener changed")
            self.last_health = {label: health_observation(base, version)
                                for label, base in (("local", LOCAL), ("public", PUBLIC))}
            if all(item["result"] == "pass" for item in self.last_health.values()):
                return self.job.owns_listener(self.observe_listener())
            time.sleep(2)
        raise RuntimeError("local/public health or authority mismatch")

    def running_observation(self):
        return self.job is not None and self.job.owns_listener(self.observe_listener())

    def evidence(self):
        need(self.running_observation(), "owned listener not proven")
        pid = self.job.listener_pid
        need(process_session(pid) == 0, "owned listener session mismatch")
        return {"listener_pid": pid, "launcher_pid": self.job.root_pid,
                "supervisor_pid": os.getpid(), "session": 0,
                "inventory_digest": self.identity["digest"]}

    def start_owned(self, source):
        need(self.port_empty() and self.identity and self.identity["commit"] == source, "launch precondition failed")
        if self.job is not None:
            need(self.child_exited(), "prior child exit unproven")
            self.job.close()
        if self.maintenance is not None:
            # The existing persistent admission lease expires after 30 min.
            # Do not start from a deployment that may have outlived its lease.
            need(self.maintenance_started is not None and
                 time.monotonic() - self.maintenance_started < 1500,
                 "maintenance lease too old for safe restart")
        exe = safe_file(self.root, ".venv/Scripts/python.exe")
        env = dict(os.environ, PORT="3350", PYTHONDONTWRITEBYTECODE="1")
        self.log.parent.mkdir(parents=True, exist_ok=True)
        self.job = OwnedJob([str(exe), "-B", "app.py"], self.root, env, self.log)
        deadline = time.monotonic() + 120
        while time.monotonic() < deadline:
            pid = self.observe_listener()
            if pid is not None:
                self.job.bind_listener(pid)
                need(process_session(pid) == 0 and process_session(self.job.root_pid) == 0, "owned child not in Session 0")
                return True
            if self.child_exited():
                raise RuntimeError("owned launcher exited before bind")
            time.sleep(.5)
        raise RuntimeError("owned launch timeout; reconcile before retry")

    def child_exited(self):
        if self.job is None:
            return False
        return self.job.empty()

    def _secret(self):
        lines = safe_file(self.root, ".env").read_text(encoding="utf-8-sig").splitlines()
        vals = [s.split("=", 1)[1].strip().strip('"').strip("'") for s in lines
                if "=" in s and s.split("=", 1)[0].strip() == "PIPELINE_RUNNER_SHARED_SECRET"]
        need(len(vals) == 1 and len(vals[0]) >= 24, "Runner authentication unavailable")
        return vals[0]

    def finish_maintenance(self):
        if self.maintenance is None:
            return True
        result = request(LOCAL, MAINT, self._secret(), {"action": "end", "token": self.maintenance})
        need(result.get("ok") is True, "admission release unconfirmed")
        self.maintenance = None
        return True

    def stop_drained(self):
        need(self.job is not None and self.job.owns_listener(self.observe_listener()), "unowned listener")
        secret = self._secret()
        if self.maintenance is None:
            self.maintenance = secrets.token_hex(16)
        self.maintenance_started = time.monotonic()
        gate = request(LOCAL, MAINT, secret, {"action": "begin", "token": self.maintenance})
        need(gate.get("ok") is True, "admission begin unconfirmed")
        deadline = time.monotonic() + 480
        def idle():
            return drain_idle(request(LOCAL, "/admin/workload", secret))
        while time.monotonic() < deadline:
            if idle():
                # Recheck after the initial positive observation using the
                # retained private job, under the same authenticated lease.
                try:
                    self.job.stop_drained(self.observe_listener, idle)
                except PreTerminationBusy:
                    # The owned-job primitive raised before TerminateJobObject.
                    # Recheck the whole gate under the original deadline/token.
                    # Identity errors, invalid telemetry and stop errors propagate.
                    if not self.job.owns_listener(self.observe_listener()):
                        raise RuntimeError("listener identity changed during drain")
                else:
                    return True
            time.sleep(3)
        # Only this pre-termination branch emits a typed refusal. Do not
        # release the token here: Lifecycle verifies the retained incumbent,
        # exact source/receipt and pending journal before releasing our lease.
        # Only PreTerminationBusy is handled before termination. All other
        # exceptions from job.stop_drained remain uncertain.
        raise PreStopDeferred("workload drain timed out; incumbent preserved")
