"""Hermetic tests for the exact #5217 Ops quarantine marker recovery."""
import copy
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "recovery", Path(__file__).with_name("issue5217-recover-quarantined-renderer-maintenance.py"))
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)

MARKER = {"schema": r.SCHEMA, "id": r.JOB, "status": "quarantined", "workerPid": 109700, "cleanupPid": None,
          "startedAt": 1797732677413, "deadline": 1797733757413,
          "request": {"schema": r.SCHEMA, "commit": r.COMMIT, "mode": r.MODE, "digests": [], "confirm": True}}
HEALTH = {"ok": True, "version": r.VERSION, "remotionMaxConcurrent": 3,
          "remotionExecutionCapacity": {"configured": 3, "enabled": True},
          "admissionFence": {"admissionClosed": False, "activeAcceptedOperations": 0},
          "remotionActiveRenders": 0, "remotionInFlightJobs": 0, "remotionPreparingJobs": 0, "remotionQueuedRenders": 0}
RUNNER = {"ok": True, "enabled": True, "smv1_maintenance_active": False, "active_jobs": 0}


def run(execute=True, **over):
    state = {"marker": copy.deepcopy(MARKER), "receipt": None, "unlinked": False}
    kw = dict(
        marker=lambda: state["marker"], phase=lambda: r.PHASE, manifest=lambda: r.COMMIT,
        renderer=lambda: copy.deepcopy(HEALTH), runner=lambda: dict(RUNNER),
        receipt_exists=lambda: False, worker_exited=lambda pid: True,
        write_receipt=lambda rec: state.update(receipt=rec),
        reread_marker_id=lambda: None if state["unlinked"] else state["marker"]["id"],
        unlink_marker=lambda: state.update(unlinked=True),
        execute=execute, now_iso=lambda ms: "T" if ms is None else "S")
    kw.update(over)
    return r.recover(**kw), state


def fails(reason, **over):
    try:
        run(**over)
    except RuntimeError as e:
        assert str(e) == reason, (str(e), reason)
        return
    raise AssertionError("expected " + reason)


def marker_with(**changes):
    m = copy.deepcopy(MARKER)
    m.update(changes)
    return lambda: m


# Happy path writes a verified-cleanup receipt, then retires only the marker.
result, st = run()
assert result == "released" and st["unlinked"] is True
assert st["receipt"]["id"] == r.JOB and st["receipt"]["cleanup"] == "verified"
assert st["receipt"]["status"] == "failed" and st["receipt"]["exitCode"] == 1
assert "PROTECTED_MAINTENANCE_CLEANUP_PASS" in st["receipt"]["log"]

# Dry run changes nothing.
result, st = run(execute=False)
assert result == "dry_run_ok" and st["receipt"] is None and st["unlinked"] is False

# Every identity and safety precondition fails closed before any write.
fails("marker_identity_unverified", marker=marker_with(id="00000000-0000-4000-8000-000000000000"))
fails("marker_identity_unverified", marker=marker_with(status="running"))
fails("marker_identity_unverified", marker=marker_with(cleanupPid=4242))
fails("marker_identity_unverified", worker_exited=lambda pid: False)
bad_request = copy.deepcopy(MARKER)
bad_request["request"]["commit"] = "0" * 40
fails("marker_identity_unverified", marker=lambda: bad_request)
fails("phase_unverified", phase=lambda: "preflight\ninstalling")
fails("installed_commit_unverified", manifest=lambda: "43abd5b7240f56ecda4e7118ace04458aa9a2c36")
for key, value in (("remotionActiveRenders", 1), ("version", "other"), ("remotionMaxConcurrent", 2)):
    h = copy.deepcopy(HEALTH)
    h[key] = value
    fails("renderer_not_open_or_not_idle", renderer=lambda h=h: h)
closed = copy.deepcopy(HEALTH)
closed["admissionFence"]["admissionClosed"] = True
fails("renderer_not_open_or_not_idle", renderer=lambda: closed)
fails("runner_maintenance_or_work_active", runner=lambda: dict(RUNNER, smv1_maintenance_active=True))
fails("runner_maintenance_or_work_active", runner=lambda: dict(RUNNER, active_jobs=1))
fails("receipt_already_present", receipt_exists=lambda: True)

# A replacement marker after the receipt write is never removed.
fails("marker_identity_changed", reread_marker_id=lambda: "11111111-1111-4111-8111-111111111111")

print("ISSUE5217_MARKER_RECOVERY_TESTS_PASS")
