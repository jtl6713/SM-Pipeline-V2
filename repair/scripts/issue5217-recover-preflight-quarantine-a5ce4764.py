"""Exact recovery of the Ops protected-maintenance marker left by job a5ce4764 (#5217).

Release run 50664878422 (commit 19e716ae9, same-cap-three) failed at the worker's
first preflight check: the script pins the prior installed renderer commit to
43abd5b72, but the installed commit is 48b8bd76e (release 50568808654). The phase
file therefore holds only "preflight": no gate, drain, stop or install happened,
and the renderer kept serving. The supervisor's cleanup helper ran (cleanupPid
set) but its result was not verified, so the job was quarantined and the durable
marker Services/ops-dashboard/logs/protected-maintenance-active.json now makes Ops
refuse /api/shell, /api/run, /api/jobs/unlock and protected requests.

This script retires only that exact marker, as the supervisor's complete() does
after a verified cleanup, and only after independently proving:
  * marker identity: schema, id, commit, mode, status=quarantined, worker and
    cleanup pids both set and exited;
  * phase file exactly "preflight" (nothing was installed);
  * installed .smv2-deployment.json commit is still the prior 48b8bd76e;
  * renderer /health ok, same-cap-three (cap 3, adaptive on), admission open, idle;
  * runner /admin/workload ok, enabled, smv1 maintenance inactive, no active jobs;
  * no receipt for this job already exists.
It writes the receipt (status "failed", cleanup "verified", exitCode 1), rechecks
the marker id, then unlinks the marker. It never edits SQLite, never stops or
starts a service, never touches Cloudflare and never publishes. Default is a dry
run; pass --execute. Afterwards clear Ops' in-memory activeJobId with the existing
authenticated loopback POST /api/jobs/unlock (allowed once the marker is gone).
"""
import json
import os
import re
import sys
import uuid
from pathlib import Path
from urllib.request import Request, build_opener, ProxyHandler

JOB = "a5ce4764-992c-4f55-80e4-17fe8088c4d2"
COMMIT = "19e716ae90a5b2196b1488d208e7b316dc301171"
INSTALLED = "48b8bd76e8410c8e1cc1fe490e811c8e17cb4020"
MODE = "same-cap-three"
SCHEMA = "studio.protected-remotion-maintenance.1"
VERSION = "2026-12-09-4403-concurrent-memory-v1"
CAP = 3
PHASE = "preflight"
COUNTERS = ("remotionActiveRenders", "remotionInFlightJobs", "remotionPreparingJobs", "remotionQueuedRenders")


def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def marker_valid(m, worker_exited):
    req = m.get("request") if isinstance(m, dict) else None
    return (isinstance(req, dict) and m.get("schema") == SCHEMA and m.get("id") == JOB
            and m.get("status") == "quarantined"
            and req.get("commit") == COMMIT and req.get("mode") == MODE and req.get("confirm") is True
            and all(type(m.get(k)) is int and m[k] > 0 and worker_exited(m[k]) for k in ("workerPid", "cleanupPid")))


def renderer_safe(h):
    fence = h.get("admissionFence") if isinstance(h, dict) else None
    cap = h.get("remotionExecutionCapacity") if isinstance(h, dict) else None
    return (isinstance(fence, dict) and isinstance(cap, dict) and h.get("ok") is True
            and h.get("version") == VERSION and h.get("remotionMaxConcurrent") == CAP
            and cap.get("configured") == CAP and cap.get("enabled") is True
            and fence.get("admissionClosed") is False and fence.get("activeAcceptedOperations") == 0
            and all(type(h.get(k)) is int and h[k] == 0 for k in COUNTERS))


def runner_safe(w):
    return (isinstance(w, dict) and w.get("ok") is True and w.get("enabled") is True
            and w.get("smv1_maintenance_active") is False and w.get("active_jobs") == 0)


def recover(*, marker, phase, manifest, renderer, runner, receipt_exists, worker_exited,
            write_receipt, reread_marker_id, unlink_marker, execute, now_iso):
    m = marker()
    need(marker_valid(m, worker_exited), "marker_identity_unverified")
    need(phase() == PHASE, "phase_unverified")
    need(manifest() == INSTALLED, "installed_commit_unverified")
    need(renderer_safe(renderer()), "renderer_not_open_or_not_idle")
    need(runner_safe(runner()), "runner_maintenance_or_work_active")
    need(not receipt_exists(), "receipt_already_present")
    if not execute:
        return "dry_run_ok"
    receipt = {
        "id": JOB, "action": "protected-maintenance", "service": "remotion-renderer",
        "status": "failed", "cleanup": "verified", "exitCode": 1,
        "startedAt": now_iso(m["startedAt"]), "endedAt": now_iso(None),
        "log": "PROTECTED_MAINTENANCE_QUARANTINED=cleanup_unverified\n"
               "REMOTION2846_PREFLIGHT_FAILED=prior_commit_pin_mismatch\n"
               "ISSUE5217_EXACT_MARKER_RECOVERY=preflight_only_independently_verified",
    }
    write_receipt(receipt)
    need(reread_marker_id() == JOB, "marker_identity_changed")
    unlink_marker()
    need(reread_marker_id() is None, "marker_retirement_unverified")
    return "released"


def main(argv):
    import datetime as dt
    root = Path(os.environ.get("PIPELINE_ROOT", r"D:\Content Creation\ChicagoShining Pipeline"))
    logs = root / "Services" / "ops-dashboard" / "logs"
    marker_path = logs / "protected-maintenance-active.json"
    receipt_path = logs / f"protected-maintenance-{JOB}.result.json"
    phase_path = logs / f"protected-maintenance-{JOB}.phase"
    renderer_root = root / "Services" / "Remotion_Renderer"
    runner_env = root / "Services" / "pipeline-runner" / "service" / ".env"
    opener = build_opener(ProxyHandler({}))

    def get(url, headers=None):
        with opener.open(Request(url, headers=headers or {}), timeout=10) as r:
            return json.load(r)

    def runner_secret():
        for line in runner_env.read_text(encoding="utf-8-sig").splitlines():
            m = re.match(r"\s*PIPELINE_RUNNER_SHARED_SECRET\s*=(.*)", line)
            if m:
                return m.group(1).strip().strip('"').strip("'")
        raise RuntimeError("runner_secret_unavailable")

    def worker_exited(pid):
        import subprocess
        out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH", "/FO", "CSV"],
                             capture_output=True, text=True, timeout=20).stdout
        return f'"{pid}"' not in out

    def reread_marker_id():
        try:
            return json.loads(marker_path.read_text(encoding="utf-8")).get("id")
        except FileNotFoundError:
            return None

    def write_receipt(receipt):
        tmp = receipt_path.with_name(receipt_path.name + "." + uuid.uuid4().hex + ".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(receipt, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, receipt_path)

    def now_iso(ms):
        t = dt.datetime.now(dt.timezone.utc) if ms is None else dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc)
        return t.isoformat(timespec="milliseconds").replace("+00:00", "Z")

    result = recover(
        marker=lambda: json.loads(marker_path.read_text(encoding="utf-8")),
        phase=lambda: phase_path.read_text(encoding="utf-8").replace("\r", "").strip(),
        manifest=lambda: json.loads((renderer_root / ".smv2-deployment.json").read_text(encoding="utf-8-sig")).get("deployed_commit"),
        renderer=lambda: get("http://127.0.0.1:3333/health"),
        runner=lambda: get("http://127.0.0.1:3350/admin/workload", {"X-Pipeline-Secret": runner_secret()}),
        receipt_exists=receipt_path.exists,
        worker_exited=worker_exited,
        write_receipt=write_receipt,
        reread_marker_id=reread_marker_id,
        unlink_marker=marker_path.unlink,
        execute="--execute" in argv,
        now_iso=now_iso,
    )
    print("ISSUE5217_MARKER_RECOVERY=" + result)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except Exception as error:  # never print secrets or response bodies
        print("ISSUE5217_MARKER_RECOVERY_FAILED=" + str(error)[:80])
        sys.exit(1)
