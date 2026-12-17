"""Regression tests for the shared, bounded exact-preparation turn.

All tests use an isolated SQLite file, mocked R3 stage calls and no production
data, network, publishing, renderer or paid narration.
"""
from concurrent.futures import ThreadPoolExecutor
import threading
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from unittest.mock import Mock
import pytest
from studio_produce import workload_governor as g
from r3 import processor
from stages import r3
from config import StageRequest, StageResult

RID = "rec00000000000001"
WORKER_TOKEN = "a" * 32

@pytest.fixture
def isolated(tmp_path, monkeypatch):
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED", "false")
    from studio_produce import processor as _producer  # prevent import-time dispatch
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED", "true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH", str(tmp_path / "governor.sqlite3"))
    monkeypatch.setenv("STUDIO_MAX_PRODUCER_JOBS", "2")
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", raising=False)
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY", raising=False)
    return g

def rows():
    with g._connect() as db:
        return db.execute("SELECT * FROM producer_jobs ORDER BY request_id").fetchall()

def test_queued_rows_do_not_block_and_are_not_changed(isolated):
    g.enqueue("recA")
    g.enqueue("recB")
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET available_at=? WHERE request_id='recB'", (time.time()+3600,))
    before = rows()
    with g.exact_preparation_slot() as owned:
        owned()
        assert rows() == before
        snap = g.snapshot()
        assert snap["active_exact_preparation"] == 1
        assert snap["queued_jobs"] == 2 and snap["runnable_queued_jobs"] == 1
        assert snap["exact_preparation_wait_reason"] == "preparation_owned"
        assert snap["coordination_store_id"] == g.coordination_store_id()
        assert g.claim_next() is None
        assert not g.claim_worker_heavy("recWorker", WORKER_TOKEN)
        assert g.next_parked_reconciliation_candidate() is None
        with pytest.raises(g.AdmissionDeferred):
            with g.exact_preparation_slot():
                pytest.fail("second preparation admitted")
        assert rows() == before
    assert g.snapshot()["active_exact_preparation"] == 0
    assert g.snapshot()["exact_preparation_wait_reason"] == "runnable_fifo_turn"
    assert rows() == before
    with pytest.raises(g.AdmissionDeferred):
        with g.exact_preparation_slot():
            pytest.fail("runnable FIFO starved")
    first = g.claim_next()
    assert first[0] == "recA"
    g.finish_job(*first)

def test_delayed_queue_does_not_trigger_fairness_cooldown(isolated):
    g.enqueue("recDelayed")
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET available_at=?", (time.time()+3600,))
    before = rows()
    for _ in range(2):
        with g.exact_preparation_slot() as owned:
            owned()
    assert rows() == before
    assert g.claim_next() is None

@pytest.mark.parametrize("blocker", ["producer", "worker", "external_r3", "maintenance", "open_circuit",
                                      "half_open_circuit", "fanout_turn", "read_only", "disabled"])
def test_hard_fences_and_existing_work_remain_authoritative(isolated, monkeypatch, blocker):
    if blocker == "producer":
        g.enqueue("recA"); assert g.claim_next()
    elif blocker == "worker":
        assert g.claim_worker_heavy("recWorker", WORKER_TOKEN)
    elif blocker == "external_r3":
        with g.resource_slot(g.EXTERNAL_R3_SCOPE, limit=64, wait_seconds=0):
            with pytest.raises(g.AdmissionDeferred):
                with g.exact_preparation_slot(): pytest.fail("external R3 raced")
        return
    elif blocker == "maintenance":
        assert g.set_smv1_maintenance(WORKER_TOKEN, begin=True)
    elif blocker in ("open_circuit", "half_open_circuit"):
        g.trip_database_circuit()
        if blocker == "half_open_circuit":
            with g._connect() as db:
                db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    elif blocker == "fanout_turn":
        with g._connect() as db:
            db.execute("INSERT INTO resource_leases(scope,lease_key,token,lease_until) VALUES(?,?,?,?)",
                       (g.FANOUT_TURN_SCOPE,g.FANOUT_TURN_KEY,"pending",time.time()+60))
    elif blocker == "read_only":
        monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", "true")
    else:
        monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED", "false")
    before = rows()
    with pytest.raises(g.AdmissionDeferred):
        with g.exact_preparation_slot(): pytest.fail("unsafe admission")
    assert rows() == before

def test_reservation_and_regular_producer_race_never_overlap(isolated):
    g.enqueue("recA")
    barrier = threading.Barrier(2)
    attempted = threading.Event()
    def recover():
        barrier.wait(timeout=5)
        try:
            with g.exact_preparation_slot():
                assert attempted.wait(5)
                return True
        except g.AdmissionDeferred:
            return False
    def produce():
        barrier.wait(timeout=5)
        claim = g.claim_next()
        attempted.set()
        return claim
    with ThreadPoolExecutor(max_workers=2) as pool:
        a=pool.submit(recover); b=pool.submit(produce)
        recovered, claimed=a.result(timeout=10), b.result(timeout=10)
    assert recovered != bool(claimed)
    if claimed: g.finish_job(*claimed)

def test_reservation_and_worker_race_never_overlap(isolated):
    barrier = threading.Barrier(2)
    attempted = threading.Event()
    def recover():
        barrier.wait(timeout=5)
        try:
            with g.exact_preparation_slot():
                assert attempted.wait(5)
                return True
        except g.AdmissionDeferred:
            return False
    def worker():
        barrier.wait(timeout=5)
        claimed=g.claim_worker_heavy("recWorker",WORKER_TOKEN)
        attempted.set()
        return claimed
    with ThreadPoolExecutor(max_workers=2) as pool:
        a=pool.submit(recover); b=pool.submit(worker)
        assert a.result(timeout=10) != b.result(timeout=10)

def test_maintenance_cannot_enter_during_preparation_and_resumes_after(isolated):
    with g.exact_preparation_slot() as owned:
        assert not g.set_smv1_maintenance(WORKER_TOKEN, begin=True)
        owned()
    assert g.set_smv1_maintenance(WORKER_TOKEN, begin=True)
    assert g.set_smv1_maintenance(WORKER_TOKEN, begin=False)

def test_circuit_change_invalidates_owned_turn_and_probe_is_excluded(isolated):
    with g.exact_preparation_slot() as owned:
        g.trip_database_circuit()
        with g._connect() as db:
            db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
        assert g.claim_idle_database_probe() is None
        with pytest.raises(g.AdmissionDeferred):
            owned()

def test_expired_owner_cannot_delete_replacement_or_resume(isolated):
    with g.exact_preparation_slot() as old:
        with g._connect() as db:
            db.execute("UPDATE resource_leases SET lease_until=0 WHERE scope=?", (g.EXACT_PREPARATION_SCOPE,))
        with g.exact_preparation_slot() as new:
            with pytest.raises(g.AdmissionDeferred): old()
            new()
        with pytest.raises(g.AdmissionDeferred): old()
    assert g.snapshot()["active_exact_preparation"] == 0

def test_exception_releases_slot_without_mutating_queue(isolated):
    g.enqueue("recDelayed")
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET available_at=?", (time.time()+3600,))
    before = rows()
    with pytest.raises(RuntimeError, match="injected"):
        with g.exact_preparation_slot():
            raise RuntimeError("injected")
    assert rows()==before
    assert g.snapshot()["active_exact_preparation"] == 0

def test_direct_stage_deferred_only_during_recovery_turn(isolated, monkeypatch):
    normal=Mock(return_value=StageResult(stage="r3",status="ok"))
    monkeypatch.setattr(r3,"_run",normal)
    req=StageRequest(output_record_id=RID)
    with g.exact_preparation_slot():
        result=r3.run(req)
        assert result.status=="deferred"
        normal.assert_not_called()
    assert r3.run(req).status=="ok"
    normal.assert_called_once_with(req)

def test_direct_stage_disabled_governor_behavior_unchanged(isolated, monkeypatch):
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED","false")
    normal=Mock(return_value=StageResult(stage="r3",status="ok"))
    monkeypatch.setattr(r3,"_run",normal)
    assert r3.run(StageRequest(output_record_id=RID)).status=="ok"
    normal.assert_called_once()

def test_exact_recovery_runs_real_processor_under_reservation_and_preserves_order(isolated, monkeypatch):
    g.enqueue("recA")
    calls=[]
    def batch(**kw):
        assert g.snapshot()["active_exact_preparation"]==1
        assert g.claim_next() is None
        calls.append("dry" if kw["dry_run"] else "write")
        if not kw["dry_run"]:
            kw["_require_write_owner"]()
        assert kw["output_record_id"]==RID and kw["max_runs"]==1
        return [{"output_record_id":RID,"dry_run":True,"render_status":"Ready for Render",
                 "would_update":["Render_Status"]}] if kw["dry_run"] else [{"output_record_id":RID,"processed":True}]
    monkeypatch.setattr(processor,"process_batch",batch)
    result=processor.process_governed_exact_recovery(RID,validate_current=lambda:calls.append("validate"),
        record_attempt=lambda:calls.append("marker"),verify_result=lambda _:calls.append("verify"))
    assert result["processed"] and calls==["validate","dry","validate","marker","write","validate","verify"]
    assert g.snapshot()["active_exact_preparation"]==0

@pytest.mark.parametrize("failure",["busy","invalid_preview","drift","marker_exists","ownership_lost"])
def test_recovery_refusal_never_writes(isolated, monkeypatch, failure):
    if failure=="busy":
        g.enqueue("recA"); assert g.claim_next()
    calls=[]
    def batch(**kw):
        calls.append("dry" if kw["dry_run"] else "write")
        return [{"output_record_id":RID,"dry_run":True,"render_status":"Ready for Render",
                 "would_update":[] if failure=="invalid_preview" else ["Render_Status"]}]
    def validate():
        calls.append("validate")
        if failure=="drift" and calls.count("validate")==2: raise RuntimeError("drift")
    def marker():
        calls.append("marker")
        if failure=="marker_exists": raise FileExistsError("existing marker")
        if failure=="ownership_lost": g.trip_database_circuit()
    monkeypatch.setattr(processor,"process_batch",batch)
    with pytest.raises((RuntimeError,FileExistsError)):
        processor.process_governed_exact_recovery(RID,validate_current=validate,
           record_attempt=marker,verify_result=lambda _:pytest.fail("unverified result"))
    assert "write" not in calls
    if failure in ("busy","invalid_preview","drift"): assert "marker" not in calls
    assert g.snapshot()["active_exact_preparation"]==0


def test_cross_process_admission_observes_same_durable_store(isolated):
    # Unlike a process-local mutex, the governor must fence an independent
    # Python interpreter on the production host, not just sibling threads.
    g.enqueue("recA")
    env = dict(os.environ)
    env["PYTHONPATH"] = str(Path(g.__file__).resolve().parents[1])
    code = """from studio_produce import workload_governor as g
import json
claim = g.claim_next()
worker = g.claim_worker_heavy("recWorker", "a"*32)
try:
    with g.exact_preparation_slot():
        recovered = True
except g.AdmissionDeferred:
    recovered = False
print(json.dumps({"producer":bool(claim),"worker":worker,"recovery":recovered,
                  "store":g.coordination_store_id()}))
"""
    with g.exact_preparation_slot():
        result = subprocess.run([sys.executable,"-c",code],env=env,
            capture_output=True,text=True,check=True,timeout=15)
        proof = json.loads(result.stdout.strip().splitlines()[-1])
        assert proof == {"producer":False,"worker":False,"recovery":False,
                         "store":g.coordination_store_id()}
    assert g.claim_next()[0] == "recA"

def original_record():
    return {"id": RID, "fields": {
        "Asset_Selection_Status":"Selected",
        "Voiceover_URL":"https://example.invalid/original.mp3",
        "Selected_Assets_JSON":{"selection_status":"Selected","render_prep":{
            "render_status":"Ready for Render","output_status":"In Production",
            "validation_passed":True,"render_total_frames":900,
            "output_filename":"original.mp4","voiceover_url":"",
            "render_clip_list_json":'[{"url":"https://example.invalid/image.jpg","durationFrames":900}]'
        }}}}

def test_real_r3_processor_path_writes_once_and_preserves_original_audio(isolated,monkeypatch):
    client=Mock()
    client.get_record.return_value=original_record()
    client.list_records.side_effect=AssertionError("must point-read")
    monkeypatch.setattr(processor,"AirtableClient",lambda:client)
    g.enqueue("recA")
    marker=Mock()
    verified=Mock()
    result=processor.process_governed_exact_recovery(RID,validate_current=lambda:None,
        record_attempt=marker,verify_result=verified)
    assert result["processed"] is True
    marker.assert_called_once()
    verified.assert_called_once_with(result)
    client.update_record.assert_called_once()
    _,identity,patch=client.update_record.call_args.args
    assert identity==RID and patch["Voiceover_URL"]=="https://example.invalid/original.mp3"
    assert patch["Render_Status"]=="Ready for Render"
    assert "Do_Not_Publish" not in patch and "Scheduled_Post_Date" not in patch
    client.list_records.assert_not_called()

def test_final_write_boundary_checks_ownership_after_canonical_reads(isolated,monkeypatch):
    client=Mock()
    reads=[]
    def read(*_):
        reads.append(1)
        # Dry selection and point read use two reads; actual selection then
        # actual point read. Lose authority immediately before real write.
        if len(reads)==4:
            g.trip_database_circuit()
        return original_record()
    client.get_record.side_effect=read
    monkeypatch.setattr(processor,"AirtableClient",lambda:client)
    marker=Mock()
    with pytest.raises(g.AdmissionDeferred):
        processor.process_governed_exact_recovery(RID,validate_current=lambda:None,
            record_attempt=marker,verify_result=lambda _:pytest.fail("unverified"))
    marker.assert_called_once()
    client.update_record.assert_not_called()
    assert len(reads)==4


def test_final_canonical_drift_after_marker_does_not_write(isolated, monkeypatch):
    client=Mock()
    client.get_record.return_value=original_record()
    monkeypatch.setattr(processor,"AirtableClient",lambda:client)
    checks=[]
    def validate():
        checks.append(1)
        if len(checks)==3:
            raise RuntimeError("canonical drift")
    marker=Mock()
    with pytest.raises(RuntimeError,match="canonical drift"):
        processor.process_governed_exact_recovery(RID,validate_current=validate,
            record_attempt=marker,verify_result=lambda _:pytest.fail("unverified"))
    marker.assert_called_once()
    client.update_record.assert_not_called()

def _await_waiter(timeout=3):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if g.snapshot()["exact_preparation_waiter_pending"]:
            return
        time.sleep(.01)
    pytest.fail("exact preparation demand not published")


def test_waiter_drains_existing_owners_without_refill(isolated, monkeypatch):
    monkeypatch.setattr(g, "DISPATCH_INTERVAL", .02)
    g.enqueue("recA")
    first = g.claim_next()
    assert first
    assert g.claim_worker_heavy("recWorker", WORKER_TOKEN)
    g.enqueue("recB")
    entered = threading.Event()
    release = threading.Event()
    def prepare():
        with g.exact_preparation_slot(wait_seconds=3) as owned:
            owned()
            entered.set()
            assert release.wait(3)
            owned()
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(prepare)
        try:
            _await_waiter()
            assert g.snapshot()["active_exact_preparation"] == 0
            assert g.claim_worker_heavy("recWorker", WORKER_TOKEN)
            assert g.renew_worker_heavy("recWorker", WORKER_TOKEN)
            assert g.renew_job(*first)
            g.finish_job(*first)
            assert g.claim_next() is None
            assert not g.claim_worker_fanout_heavy("recFanout", "b"*32)
            assert g.release_worker_heavy("recWorker", WORKER_TOKEN)
            assert not g.claim_worker_heavy("recNew", "c"*32)
            with pytest.raises(g.AdmissionDeferred):
                with g.resource_slot(g.EXTERNAL_R3_SCOPE, wait_seconds=0):
                    pytest.fail("R3 refilled the draining lane")
            assert entered.wait(3)
            assert not g.snapshot()["exact_preparation_waiter_pending"]
            assert g.snapshot()["active_exact_preparation"] == 1
            assert g.claim_next() is None
        finally:
            release.set()
        future.result(timeout=4)
    assert g.claim_next()[0] == "recB"


def test_waiter_timeout_clears_only_own_demand(isolated, monkeypatch):
    monkeypatch.setattr(g, "DISPATCH_INTERVAL", .02)
    g.enqueue("recA")
    first = g.claim_next()
    g.enqueue("recB")
    with pytest.raises(g.AdmissionDeferred):
        with g.exact_preparation_slot(wait_seconds=.2):
            pytest.fail("admitted during existing work")
    assert not g.snapshot()["exact_preparation_waiter_pending"]
    assert g.job_valid(*first)
    assert g.claim_next()[0] == "recB"


def test_expired_waiter_does_not_block_ordinary_claim(isolated):
    with g._connect() as db:
        db.execute("INSERT INTO resource_leases(scope,lease_key,token,lease_until) VALUES(?,?,?,?)",
                   (g.EXACT_PREPARATION_WAITER_SCOPE, g.EXACT_PREPARATION_KEY, "dead_waiter", time.time()-1))
    g.enqueue("recA")
    assert not g.snapshot()["exact_preparation_waiter_pending"]
    assert g.claim_next()[0] == "recA"


def test_waited_preparation_respects_existing_fanout_and_fifo(isolated, monkeypatch):
    monkeypatch.setattr(g, "DISPATCH_INTERVAL", .02)
    g.enqueue("recA")
    assert g.claim_next()
    with g._connect() as db:
        db.execute("INSERT INTO resource_leases(scope,lease_key,token,lease_until) VALUES(?,?,?,?)",
                   (g.FANOUT_TURN_SCOPE, g.FANOUT_TURN_KEY, "pending", time.time()+60))
    with pytest.raises(g.AdmissionDeferred):
        with g.exact_preparation_slot(wait_seconds=.1):
            pytest.fail("reserved fanout overtaken")
    assert not g.snapshot()["exact_preparation_waiter_pending"]
    assert g.claim_worker_fanout_heavy("recFanout", WORKER_TOKEN)


def test_waiter_does_not_fence_circuit_recovery_probe(isolated, monkeypatch):
    monkeypatch.setattr(g, "DISPATCH_INTERVAL", .02)
    g.enqueue("recA")
    first = g.claim_next()
    with g._connect() as db:
        db.execute("INSERT INTO resource_leases(scope,lease_key,token,lease_until) VALUES(?,?,?,?)",
                   (g.EXACT_PREPARATION_WAITER_SCOPE, g.EXACT_PREPARATION_KEY, "waiter", time.time()+30))
    g.trip_database_circuit()
    g.finish_job(*first)
    g.enqueue("recB")
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    assert g.claim_next()[0] == "recB"
    with pytest.raises(g.AdmissionDeferred):
        with g.exact_preparation_slot():
            pytest.fail("half-open circuit bypassed")
