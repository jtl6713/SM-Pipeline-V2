"""Incident #2670: hermetic durable runner admission and resource claims."""
import threading
import time

import pytest
from studio_produce import workload_governor as gov


@pytest.fixture
def isolated_governor(tmp_path, monkeypatch):
    # Import the producer with its import-time dispatcher disabled before
    # exposing this test's temporary SQLite queue. Otherwise a daemon from
    # the first import claims later fixtures' work and defeats isolation.
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED", "false")
    from studio_produce import processor  # noqa: F401
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED", "true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH", str(tmp_path / "governor.sqlite3"))
    monkeypatch.setenv("STUDIO_MAX_PRODUCER_JOBS", "2")
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", raising=False)
    monkeypatch.setattr(gov, "DISPATCH_INTERVAL", 0.01)
    return gov


def test_duplicate_request_is_enqueued_once_and_excess_is_durable(isolated_governor):
    g = isolated_governor
    assert g.enqueue("recA") is True
    assert g.enqueue("recA") is False
    assert g.enqueue("recB") is True
    assert g.enqueue("recC") is True
    first = g.claim_next()
    second = g.claim_next()
    assert {first[0], second[0]} == {"recA", "recB"}
    assert g.claim_next() is None
    assert g.snapshot()["queued_jobs"] == 1
    assert g.snapshot()["active_jobs"] == 2
    g.finish_job(*first)
    third = g.claim_next()
    assert third[0] == "recC"
    assert len({first[1], second[1], third[1]}) == 3


def test_crash_expiry_releases_claim_but_not_the_request(isolated_governor):
    g = isolated_governor
    g.enqueue("recA")
    request_id, token = g.claim_next()
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET lease_until=0 WHERE request_id=?", (request_id,))
    assert g.claim_next() is None  # Crashed owners must not immediately storm the DB.
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET available_at=0 WHERE request_id=?", (request_id,))
    new_claim = g.claim_next()
    assert new_claim is not None and new_claim[0] == request_id
    assert new_claim[1] != token
    assert not g.renew_job(request_id, token)
    assert g.job_valid(request_id, new_claim[1])
    g.finish_job(request_id, token)
    assert g.job_valid(request_id, new_claim[1])



def test_expired_producer_cannot_revive_or_remove_durable_request(isolated_governor):
    g = isolated_governor
    assert g.enqueue("recExpired")
    request_id, token = g.claim_next()
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET lease_until=0 WHERE request_id=?", (request_id,))
    # The old owner must not renew, delete, or requeue an expired claim,
    # even if the dispatcher has not yet performed crash recovery.
    assert g.renew_job(request_id, token) is False
    g.finish_job(request_id, token, progressed=True)
    with g._connect() as db:
        state = db.execute(
            "SELECT state,token FROM producer_jobs WHERE request_id=?", (request_id,)
        ).fetchone()
    assert state == ("running", token)
    assert g.claim_next() is None  # Expired claim becomes delayed, durable queue entry.
    assert g.snapshot()["queued_jobs"] == 1
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET available_at=0 WHERE request_id=?", (request_id,))
    new_request, new_token = g.claim_next()
    assert new_request == request_id and new_token != token
    g.finish_job(request_id, token, requeue=True)  # Cannot rewrite the new claim.
    assert g.job_valid(new_request, new_token)
    g.finish_job(new_request, new_token)


def test_expired_media_slot_cannot_be_reanimated_by_heartbeat(
    isolated_governor, monkeypatch,
):
    g = isolated_governor
    monkeypatch.setattr(g, "HEARTBEAT_INTERVAL", 0.01)
    with g.resource_slot("photo_group", key="recMedia", limit=1):
        with g._connect() as db:
            db.execute(
                "UPDATE resource_leases SET lease_until=0 "
                "WHERE scope='photo_group' AND lease_key='recMedia'"
            )
        # The background heartbeat runs but must not renew an already
        # expired slot. A new process is free to claim it after cleanup.
        time.sleep(0.08)
        assert not g.resource_active("photo_group", "recMedia")
    with g.resource_slot("photo_group", key="recMedia", limit=1):
        assert g.resource_active("photo_group", "recMedia")


def test_circuit_blocks_new_heavy_jobs_without_discarding_queue(isolated_governor):
    g = isolated_governor
    g.enqueue("recA")
    g.trip_database_circuit(cooldown_seconds=30)
    assert g.claim_next() is None
    assert g.snapshot()["database_circuit_open"] is True
    assert g.snapshot()["queued_jobs"] == 1
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    g.enqueue("recB")
    half_open = g.claim_next()
    assert half_open[0] == "recA"
    assert g.claim_next() is None  # half-open admits one canary, not two
    with g.resource_slot("supabase_read", limit=2, allow_during_circuit=True):
        pass
    g.finish_job(*half_open)  # terminal no-op is NOT successful recovery proof
    g.enqueue("recC")
    second_probe = g.claim_next()
    assert second_probe[0] == "recB"
    assert g.claim_next() is None  # still half-open, despite available second slot
    g.finish_job(*second_probe, progressed=True)
    assert g.claim_next()[0] == "recC"


def test_transfer_claim_cross_thread_single_flight(isolated_governor):
    g = isolated_governor
    visited = []
    obtained = threading.Event()

    def second():
        with g.resource_slot("transfer", key="recTransfer", limit=1):
            visited.append("second")
            obtained.set()

    with g.resource_slot("transfer", key="recTransfer", limit=1):
        assert g.resource_active("transfer", "recTransfer")
        t = threading.Thread(target=second, daemon=True)
        t.start()
        time.sleep(0.07)
        assert not obtained.is_set()
    t.join(timeout=3)
    assert obtained.is_set()
    assert visited == ["second"]
    assert not g.resource_active("transfer", "recTransfer")


def test_overload_classification(isolated_governor):
    assert gov.is_database_overload(RuntimeError("Supabase PATCH failed 522"))
    assert gov.is_database_overload(RuntimeError("Connection terminated due to connection timeout"))
    assert not gov.is_database_overload(RuntimeError("Image generator returned 404"))


def test_snapshot_reports_no_request_id_or_credentials(isolated_governor):
    g = isolated_governor
    g.enqueue("recSecretID")
    g.record_db_request("GET", failed=False)
    g.record_db_request("POST", failed=True)
    status = g.snapshot()
    assert status["max_jobs"] == 2
    assert status["max_db_reads"] >= 1
    assert status["supabase_request_metrics"]["read"]["requests_last_two_minutes"] >= 1
    assert "recSecretID" not in str(status)


def test_missing_durable_path_fails_closed(isolated_governor, monkeypatch):
    monkeypatch.delenv("STUDIO_GOVERNOR_DB_PATH")
    with pytest.raises(RuntimeError, match="STUDIO_GOVERNOR_DB_PATH"):
        isolated_governor.enqueue("recX")


def test_no_progress_yields_are_backed_off_and_parked(isolated_governor):
    g = isolated_governor
    assert g.enqueue("recStalled")
    for i in range(g.MAX_CONSECUTIVE_YIELDS):
        claimed = g.claim_next()
        assert claimed and claimed[0] == "recStalled"
        g.finish_job(*claimed, requeue=True)
        assert g.claim_next() is None
        if i < g.MAX_CONSECUTIVE_YIELDS - 1:
            with g._connect() as db:
                db.execute("UPDATE producer_jobs SET available_at=0 WHERE request_id='recStalled'")
    assert g.snapshot()["paused_jobs"] == 1
    assert g.snapshot()["queued_jobs"] == 0
    assert g.enqueue("recStalled") is False
    assert g.snapshot()["paused_jobs"] == 1
    assert g.enqueue("recStalled", resume=True) is False
    assert g.snapshot()["paused_jobs"] == 0
    restarted = g.claim_next()
    assert restarted and restarted[0] == "recStalled"
    assert g.claimed_resume_requested(*restarted) is True


def test_resume_is_claimed_before_an_older_queued_job(isolated_governor):
    g = isolated_governor
    assert g.enqueue("recStamp")
    assert g.enqueue("recRender")
    with g._connect() as db:
        db.execute(
            "UPDATE producer_jobs SET state='paused', available_at=0, enqueued_at=0 "
            "WHERE request_id='recRender'"
        )
        db.execute("UPDATE producer_jobs SET available_at=?, enqueued_at=0 WHERE request_id='recStamp'",
                   (time.time() - 20 * 60,))
    assert g.enqueue("recRender", resume=True) is False
    claim = g.claim_next()
    assert claim and claim[0] == "recRender"
    assert g.claimed_resume_requested(*claim) is True


def test_resumed_job_waiting_on_a_render_cannot_starve_an_older_one(isolated_governor):
    g = isolated_governor
    assert g.enqueue("recOld")
    assert g.enqueue("recResumed", resume=True)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET available_at=? WHERE request_id='recOld'", (time.time() - 10 * 60,))
    first = g.claim_next()
    assert first and first[0] == "recResumed"
    # A render wait adds no yield, so the flag alone cannot decide the order.
    g.finish_job(*first, requeue=True, downstream_wait=True)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET available_at=? WHERE request_id='recOld'", (time.time() - 40 * 60,))
        db.execute("UPDATE producer_jobs SET available_at=? WHERE request_id='recResumed'", (time.time(),))
    second = g.claim_next()
    assert second and second[0] == "recOld"


def test_resumed_job_that_yields_rejoins_the_line(isolated_governor):
    g = isolated_governor
    assert g.enqueue("recStuck")
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused', available_at=0 WHERE request_id='recStuck'")
    assert g.enqueue("recStuck", resume=True) is False
    assert g.enqueue("recReady")
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET available_at=? WHERE request_id='recReady'", (time.time() - 10 * 60,))
    first = g.claim_next()
    assert first and first[0] == "recStuck"
    g.finish_job(*first, requeue=True)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET available_at=? WHERE request_id='recStuck'", (time.time() - 1,))
    # The ready job has waited longer, so the stuck one no longer goes first.
    second = g.claim_next()
    assert second and second[0] == "recReady"
    g.finish_job(*second)
    third = g.claim_next()
    assert third and third[0] == "recStuck"
    assert g.claimed_resume_requested(*third) is True


def test_governed_start_never_mutates_before_claim(isolated_governor, monkeypatch):
    from studio_produce import processor
    class Client:
        def update_record(self, *_args, **_kwargs):
            raise AssertionError("canonical write happened before durable admission")
    monkeypatch.setattr(processor, "AirtableClient", Client)
    monkeypatch.setattr(processor, "load_request", lambda *_: {"id": "recPreflight", "fields": {}})
    monkeypatch.setattr(processor, "read_job", lambda *_: {"job_id": "spj-test", "step": "themes"})
    monkeypatch.setattr(gov, "ensure_dispatcher", lambda *_: None)
    result = processor.start_job("recPreflight", resume=True)
    assert result["accepted"] and result["queued"]
    claim = isolated_governor.claim_next()
    assert claim and claim[0] == "recPreflight"
    assert gov.claimed_resume_requested(*claim) is True


def test_governed_outage_retains_job_without_marking_blocked(isolated_governor, monkeypatch):
    from studio_produce import processor
    from contextlib import contextmanager
    @contextmanager
    def no_thread_heartbeat(*_args):
        yield threading.Event()

    g = isolated_governor
    g.enqueue("recOutage")
    claim = g.claim_next()
    monkeypatch.setattr(g, "job_heartbeat", no_thread_heartbeat)
    monkeypatch.setattr(processor, "start_job", lambda *_args, **_kwargs: {"accepted": True})
    monkeypatch.setattr(processor, "_run", lambda *_args, **_kwargs: (
        (_ for _ in ()).throw(RuntimeError("Supabase PATCH failed 522"))
    ))
    processor._run_governed(*claim)
    assert g.snapshot()["queued_jobs"] == 1
    assert g.snapshot()["active_jobs"] == 0
    assert g.snapshot()["database_circuit_open"] is True



def test_read_only_mode_preserves_queued_jobs_without_dispatch(isolated_governor, monkeypatch):
    g = isolated_governor
    assert g.enqueue("recHeld") is True
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", "true")
    assert g.claim_next() is None
    snapshot = g.snapshot()
    assert snapshot["enabled"] and snapshot["recovery_read_only"]
    assert snapshot["admission_paused"] is True
    assert snapshot["queued_jobs"] == 1
    assert snapshot["active_jobs"] == 0
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", "false")
    claimed = g.claim_next()
    assert claimed and claimed[0] == "recHeld"


def test_read_only_mode_blocks_media_and_write_slots_but_preserves_bounded_reads(
    isolated_governor, monkeypatch,
):
    g = isolated_governor
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", "true")
    for resource in ("photo_group", "transfer", "supabase_write"):
        with pytest.raises(g.AdmissionDeferred, match="read-only"):
            with g.resource_slot(resource, limit=2):
                raise AssertionError("resource unexpectedly admitted")
    with g.resource_slot("supabase_read", limit=2, allow_during_circuit=True):
        pass
    assert g.snapshot()["active_photo_groups"] == 0


def test_read_only_mode_initializes_store_without_starting_dispatcher(
    isolated_governor, monkeypatch,
):
    g = isolated_governor
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", "1")
    monkeypatch.setattr(g, "_dispatch_started", False)
    called = []
    g.ensure_dispatcher(lambda *_args: called.append("started"))
    assert g.snapshot()["enabled"] is True
    assert g._dispatch_started is False
    assert called == []


def test_worker_and_python_share_global_two_job_limit(isolated_governor):
    import uuid
    g = isolated_governor
    g.enqueue("recPythonOne")
    g.enqueue("recPythonTwo")
    first = g.claim_next()
    assert first and first[0] == "recPythonOne"
    idea = "rec" + "A" * 14
    token = str(uuid.uuid4())
    assert g.claim_worker_heavy(idea, token) is True
    assert g.claim_worker_heavy(idea, token) is True  # Idempotent retry.
    assert g.claim_worker_heavy(idea, str(uuid.uuid4())) is False
    assert g.claim_next() is None  # Worker occupies the second global slot.
    snap = g.snapshot()
    assert snap["active_jobs"] == 1
    assert snap["active_worker_heavy"] == 1
    assert snap["combined_heavy_active"] == 2
    assert snap["queued_jobs"] == 1
    assert g.release_worker_heavy(idea, str(uuid.uuid4())) is False
    assert g.claim_next() is None  # Wrong-token release didn't free capacity.
    assert g.release_worker_heavy(idea, token) is True
    second = g.claim_next()
    assert second and second[0] == "recPythonTwo"


def test_worker_lease_expiry_and_fenced_token_recovery(isolated_governor):
    import uuid
    g = isolated_governor
    idea = "rec" + "B" * 14
    old_token, next_token = str(uuid.uuid4()), str(uuid.uuid4())
    assert g.claim_worker_heavy(idea, old_token)
    with g._connect() as db:
        db.execute(
            "UPDATE resource_leases SET lease_until=0 WHERE scope=? AND lease_key=?",
            (g.WORKER_HEAVY_SCOPE, idea),
        )
    assert g.renew_worker_heavy(idea, old_token) is False
    assert g.claim_worker_heavy(idea, next_token)
    assert g.release_worker_heavy(idea, old_token) is False
    assert g.renew_worker_heavy(idea, next_token) is True
    assert g.release_worker_heavy(idea, next_token) is True


def test_worker_claims_pause_on_circuit_half_open_and_one_job_canary(isolated_governor):
    import uuid
    g = isolated_governor
    idea = "rec" + "C" * 14
    token = str(uuid.uuid4())
    assert g.enqueue("recCanary")
    g.trip_database_circuit(cooldown_seconds=90)
    assert not g.claim_worker_heavy(idea, token)
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    # Cooldown alone is not a proof of database recovery: Python-only canary.
    assert not g.claim_worker_heavy(idea, token)
    job = g.claim_next()
    assert job and job[0] == "recCanary"
    assert g.claim_next() is None
    g.finish_job(*job, progressed=True)
    assert g.claim_worker_heavy(idea, token)
    assert g.release_worker_heavy(idea, token)


def test_worker_claims_are_atomic_across_competing_threads(isolated_governor):
    import uuid
    g = isolated_governor
    barrier = threading.Barrier(8)
    admitted = []
    errors = []
    lock = threading.Lock()

    def compete(i):
        try:
            barrier.wait(timeout=4)
            granted = g.claim_worker_heavy(
                "rec" + f"{i:014d}",
                str(uuid.uuid4()),
            )
            with lock:
                admitted.append(granted)
        except Exception as exc:
            with lock:
                errors.append(exc)

    threads = [threading.Thread(target=compete, args=(i,)) for i in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=8)
    assert not errors
    assert len(admitted) == 8
    assert admitted.count(True) == 1
    assert g.snapshot()["combined_heavy_active"] == 1


def test_authenticated_remote_worker_broker_denies_invalid_and_recovery_claims(
    isolated_governor, monkeypatch,
):
    import uuid
    from app import app, settings
    monkeypatch.setitem(settings, "pipeline_runner_shared_secret", "test-shared-broker-secret")
    idea, token = "rec" + "D" * 14, str(uuid.uuid4())
    with app.test_client() as client:
        payload = {"action": "claim", "idea_id": idea, "token": token}
        assert client.post("/internal/workload/worker-lease", json=payload).status_code == 401
        headers = {"X-Pipeline-Secret": "test-shared-broker-secret"}
        assert client.post(
            "/internal/workload/worker-lease", json={**payload, "extra": "unsafe"},
            headers=headers,
        ).status_code == 422
        claimed = client.post("/internal/workload/worker-lease", json=payload, headers=headers)
        assert claimed.status_code == 200 and claimed.json["admitted"] is True
        assert client.post(
            "/internal/workload/worker-lease",
            json={**payload, "token": str(uuid.uuid4())}, headers=headers,
        ).status_code == 429
        monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", "true")
        assert client.post(
            "/internal/workload/worker-lease", json=payload, headers=headers,
        ).status_code == 503
        # A release cannot resume production, so it is allowed while frozen.
        released = client.post(
            "/internal/workload/worker-lease",
            json={**payload, "action": "release"}, headers=headers,
        )
        assert released.status_code == 200 and released.json["released"] is True
        assert isolated_governor.snapshot()["active_worker_heavy"] == 0



def test_bounded_workload_dashboard_snapshot_has_real_runner_metrics(isolated_governor):
    g = isolated_governor
    g.enqueue("recSensitiveWork")
    g.record_db_request("GET", failed=False, latency_ms=41)
    g.record_db_request("PATCH", failed=True, latency_ms=120)
    status = g.snapshot()
    assert status["queued_jobs"] == 1
    assert status["database_circuit_phase"] == "closed"
    assert status["active_resource_slots"]["transfer"] == 0
    history = status["runner_request_history"]
    assert any(row["operation"] == "read" and row["requests"] == 1 for row in history)
    assert any(row["operation"] == "write" and row["failures"] == 1 for row in history)
    assert len(history) <= 60
    assert status["last_recovery"] is None
    assert status["last_admission_decisions"] is None
    assert "recSensitiveWork" not in str(status)


def test_workload_history_reflects_actual_circuit_without_fabricating_recovery(
    isolated_governor,
):
    g = isolated_governor
    g.trip_database_circuit(cooldown_seconds=90)
    status = g.snapshot()
    assert status["database_circuit_phase"] == "open"
    assert status["admission_paused"] is True
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    status = g.snapshot()
    assert status["database_circuit_phase"] == "half_open"
    assert status["database_circuit_until_epoch"] == 0
    assert status["last_recovery"] is None


def test_authenticated_workload_snapshot_never_admits_or_mutates_jobs(
    isolated_governor, monkeypatch,
):
    from app import app, settings
    g = isolated_governor
    g.enqueue("recPersistentWork")
    monkeypatch.setitem(settings, "pipeline_runner_shared_secret", "test-diagnostics-secret")
    with app.test_client() as client:
        assert client.get("/internal/workload/snapshot").status_code == 401
        response = client.get("/internal/workload/snapshot", headers={
            "X-Pipeline-Secret": "test-diagnostics-secret",
        })
        assert response.status_code == 200
        assert response.json["ok"] is True
        assert response.json["queued_jobs"] == 1
        assert response.json["active_jobs"] == 0
        assert response.headers["Cache-Control"] == "private, no-store"
    assert g.snapshot()["queued_jobs"] == 1
    assert g.snapshot()["active_jobs"] == 0


def test_cap_one_idle_worker_can_run_without_raising_global_limit(
    isolated_governor, monkeypatch,
):
    """An empty Python queue must not permanently starve Ready-production."""
    import uuid
    g = isolated_governor
    monkeypatch.setenv("STUDIO_MAX_PRODUCER_JOBS", "1")
    idea, token = "rec" + "E" * 14, str(uuid.uuid4())
    assert g.claim_worker_heavy(idea, token) is True
    assert g.snapshot()["max_jobs"] == 1
    assert g.snapshot()["combined_heavy_active"] == 1
    assert g.claim_worker_heavy(idea, token) is True  # Same owner idempotent.
    assert g.claim_worker_heavy("rec" + "F" * 14, str(uuid.uuid4())) is False
    assert g.enqueue("recPythonAfterWorker") is True
    assert g.claim_next() is None  # Shared global ceiling is still one.
    assert g.release_worker_heavy(idea, str(uuid.uuid4())) is False
    assert g.claim_next() is None  # Wrong-token release preserves fencing.
    assert g.release_worker_heavy(idea, token) is True
    claimed = g.claim_next()
    assert claimed and claimed[0] == "recPythonAfterWorker"
    assert g.claim_worker_heavy(idea, str(uuid.uuid4())) is False
    g.finish_job(*claimed)


def test_cap_one_runnable_python_gets_priority_but_delayed_work_does_not(
    isolated_governor, monkeypatch,
):
    """Prioritize immediately runnable Python work without blocking idle slots."""
    import uuid
    g = isolated_governor
    monkeypatch.setenv("STUDIO_MAX_PRODUCER_JOBS", "1")
    idea, owner = "rec" + "G" * 14, str(uuid.uuid4())
    assert g.enqueue("recPythonQueued")
    assert g.claim_worker_heavy(idea, owner) is False
    assert g.snapshot()["queued_jobs"] == 1
    # No side effects: the still-queued Python job is on backoff until later.
    with g._connect() as db:
        db.execute(
            "UPDATE producer_jobs SET available_at=? WHERE request_id=?",
            (time.time() + 300, "recPythonQueued"),
        )
    assert g.claim_worker_heavy(idea, owner) is True
    assert g.claim_next() is None  # Backoff is preserved, not drained.
    assert g.snapshot()["queued_jobs"] == 1
    assert g.release_worker_heavy(idea, owner)
    with g._connect() as db:
        db.execute(
            "UPDATE producer_jobs SET available_at=0 WHERE request_id=?",
            ("recPythonQueued",),
        )
    result = g.claim_next()
    assert result and result[0] == "recPythonQueued"
    g.finish_job(*result)


def test_cap_one_python_only_emergency_canary_never_opens_worker_ingress(
    isolated_governor, monkeypatch,
):
    """Even if recovery producer-only admits Python, Worker stays frozen."""
    import uuid
    g = isolated_governor
    monkeypatch.setenv("STUDIO_MAX_PRODUCER_JOBS", "1")
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", "true")
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY", "true")
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_TARGET", "recCanarySafe")
    assert g.producer_only_recovery_enabled() is True
    assert g.admission_paused() is False
    idea, token = "rec" + "H" * 14, str(uuid.uuid4())
    assert g.claim_worker_heavy(idea, token) is False
    assert g.renew_worker_heavy(idea, token) is False
    assert g.enqueue("recCanarySafe")
    claimed = g.claim_next()
    assert claimed and claimed[0] == "recCanarySafe"
    assert g.snapshot()["active_worker_heavy"] == 0
    g.finish_job(*claimed)


def test_enabled_global_rpc_denial_requeues_before_canonical_producer_write(
    isolated_governor, monkeypatch,
):
    from studio_produce import processor
    from studio_produce import global_coordinator
    from contextlib import contextmanager

    g = isolated_governor
    g.enqueue("recGlobalDenied")
    claimed = g.claim_next()
    assert claimed and claimed[0] == "recGlobalDenied"

    @contextmanager
    def denied(_request_id):
        raise global_coordinator.GlobalAdmissionUnavailable(
            "global_workload_capacity_denied")
        yield  # pragma: no cover — context manager protocol

    monkeypatch.setattr(global_coordinator, "producer_lease", denied)
    monkeypatch.setattr(processor, "start_job", lambda *args, **kwargs: (
        (_ for _ in ()).throw(AssertionError("canonical preparation before global admission"))
    ))
    processor._run_governed(*claimed)
    assert g.snapshot()["queued_jobs"] == 1
    assert g.snapshot()["active_jobs"] == 0
    assert g.snapshot()["paused_jobs"] == 0


def test_global_producer_lease_loss_requeues_without_claiming_recovery_success(
    isolated_governor, monkeypatch,
):
    from studio_produce import processor, global_coordinator
    from contextlib import contextmanager

    g = isolated_governor
    g.enqueue("recGlobalLost")
    claimed = g.claim_next()
    assert claimed
    lost = threading.Event()
    advanced = []

    class FakeGlobalGuard:
        def __init__(self):
            self.lost = lost
        def mark_progress(self):
            advanced.append(True)

    @contextmanager
    def grant(_request_id):
        yield FakeGlobalGuard()

    monkeypatch.setattr(global_coordinator, "producer_lease", grant)
    monkeypatch.setattr(processor, "start_job", lambda *a, **kw: {"accepted": True})
    def lost_during_step(*args, **kwargs):
        lost.set()
        return "completed_progressed"
    monkeypatch.setattr(processor, "_run", lost_during_step)
    processor._run_governed(*claimed)
    assert advanced == []  # A stale global owner cannot clear the root circuit.
    status = g.snapshot()
    assert status["active_jobs"] == 0
    assert status["queued_jobs"] == 1
    assert status["paused_jobs"] == 0


def test_dead_database_owner_reclaimed_without_waiting_twenty_minutes(isolated_governor, monkeypatch):
    g = isolated_governor
    now = time.time()
    with g._connect() as db:
        db.execute(
            "INSERT INTO resource_leases(scope,lease_key,token,lease_until,owner_pid) VALUES(?,?,?,?,?)",
            ("supabase_write", "dead", "old", now + g.LEASE_SECONDS - g.DB_DEAD_OWNER_GRACE_SECONDS - 1, 99999),
        )
    monkeypatch.setattr(g, "_process_definitely_exited", lambda pid: pid == 99999)
    with pytest.raises(g.AdmissionDeferred):
        with g.resource_slot("supabase_write", limit=1, wait_seconds=0):
            pytest.fail("first observed death must start grace, not reclaim")
    with g._connect() as db:
        seen = db.execute("SELECT owner_dead_seen_at FROM resource_leases WHERE lease_key='dead'").fetchone()
        assert seen[0] is not None
        db.execute("UPDATE resource_leases SET owner_dead_seen_at=? WHERE lease_key='dead'",
                   (time.time() - g.DB_DEAD_OWNER_GRACE_SECONDS - 1,))
    with g.resource_slot("supabase_write", key="replacement", limit=1, wait_seconds=0):
        assert g.resource_active("supabase_write", "replacement")
        assert not g.resource_active("supabase_write", "dead")
        with g._connect() as db:
            row = db.execute("SELECT owner_pid FROM resource_leases WHERE lease_key='replacement'").fetchone()
        assert row == (g.os.getpid(),)


@pytest.mark.parametrize("owner,age,dead", [(None, 500, True), (99999, 10, True), (99999, 500, False)])
def test_database_owner_recovery_preserves_legacy_recent_and_live_slots(isolated_governor, monkeypatch, owner, age, dead):
    g = isolated_governor
    with g._connect() as db:
        db.execute(
            "INSERT INTO resource_leases(scope,lease_key,token,lease_until,owner_pid) VALUES(?,?,?,?,?)",
            ("supabase_write", "protected", "old", time.time() + g.LEASE_SECONDS - age, owner),
        )
    monkeypatch.setattr(g, "_process_definitely_exited", lambda pid: dead)
    with pytest.raises(g.AdmissionDeferred):
        with g.resource_slot("supabase_write", limit=1, wait_seconds=0):
            pytest.fail("must not take a live or unverified slot")
    assert g.resource_active("supabase_write", "protected")


def test_dead_owner_recovery_does_not_reap_media_or_bypass_circuit(isolated_governor, monkeypatch):
    g = isolated_governor
    with g._connect() as db:
        for scope in ("photo_group", "supabase_write"):
            db.execute(
                "INSERT INTO resource_leases(scope,lease_key,token,lease_until,owner_pid) VALUES(?,?,?,?,?)",
                (scope, "protected", "old", time.time() + g.LEASE_SECONDS - 500, 99999),
            )
    monkeypatch.setattr(g, "_process_definitely_exited", lambda pid: True)
    g.trip_database_circuit()
    for scope in ("photo_group", "supabase_write"):
        with pytest.raises(g.AdmissionDeferred):
            with g.resource_slot(scope, limit=1, wait_seconds=0):
                pytest.fail("must preserve admission protection")
        assert g.resource_active(scope, "protected")


def test_local_process_exit_probe_does_not_treat_current_or_live_child_as_dead():
    import subprocess
    import sys

    assert not gov._process_definitely_exited(gov.os.getpid())
    assert not gov._process_definitely_exited(0)
    with subprocess.Popen([sys.executable, "-c", "import time; time.sleep(1)"]) as child:
        assert not gov._process_definitely_exited(child.pid)
        child.wait(timeout=10)
        assert gov._process_definitely_exited(child.pid)


def test_legacy_resource_schema_migration_preserves_existing_leases(isolated_governor):
    g = isolated_governor
    import sqlite3

    with sqlite3.connect(str(g.database_path())) as db:
        db.execute("CREATE TABLE resource_leases(scope TEXT NOT NULL, lease_key TEXT NOT NULL, token TEXT NOT NULL, lease_until REAL NOT NULL, PRIMARY KEY(scope,lease_key))")
        db.execute("INSERT INTO resource_leases VALUES(?,?,?,?)",
                   ("supabase_read", "legacy", "old", time.time() + 500))
    with g._connect() as db:
        row = db.execute("SELECT lease_key,owner_pid FROM resource_leases").fetchone()
    assert row == ("legacy", None)
    assert g.resource_active("supabase_read", "legacy")


def test_reused_or_unknown_pid_clears_dead_observation(isolated_governor, monkeypatch):
    g = isolated_governor
    with g._connect() as db:
        db.execute(
            "INSERT INTO resource_leases(scope,lease_key,token,lease_until,owner_pid,owner_dead_seen_at) VALUES(?,?,?,?,?,?)",
            ("supabase_read", "prior", "old", time.time() + 500, 99999, time.time() - 200),
        )
    monkeypatch.setattr(g, "_process_definitely_exited", lambda pid: False)
    with pytest.raises(g.AdmissionDeferred):
        with g.resource_slot("supabase_read", limit=1, wait_seconds=0):
            pytest.fail("unknown or reused live PID is not death evidence")
    with g._connect() as db:
        assert db.execute("SELECT owner_dead_seen_at FROM resource_leases WHERE lease_key='prior'").fetchone() == (None,)


def test_retry_rejoins_behind_continuously_runnable_jobs(isolated_governor, monkeypatch):
    g = isolated_governor
    monkeypatch.setenv("STUDIO_MAX_PRODUCER_JOBS", "1")
    clock = [1000.0]
    monkeypatch.setattr(g.time, "time", lambda: clock[0])
    assert g.enqueue("recOldWaiting")
    clock[0] += 1
    assert g.enqueue("recNext")
    clock[0] += 1
    assert g.enqueue("recThird")
    claim = g.claim_next()
    assert claim[0] == "recOldWaiting"
    g.finish_job(*claim, requeue=True)
    clock[0] += 60  # Retry is already runnable when the next claim occurs.
    # An ordinary duplicate pulse must not alter the delayed retry.
    assert not g.enqueue("recOldWaiting")
    with g._connect() as db:
        row = db.execute("SELECT enqueued_at,available_at,consecutive_yields FROM producer_jobs WHERE request_id='recOldWaiting'").fetchone()
    assert tuple(row) == (1000.0, 1032.0, 1)
    next_claim = g.claim_next()
    assert next_claim[0] == "recNext"
    g.finish_job(*next_claim)
    third_claim = g.claim_next()
    assert third_claim[0] == "recThird"
    g.finish_job(*third_claim)
    retry = g.claim_next()
    assert retry[0] == "recOldWaiting" and retry[1] != claim[1]
    g.finish_job(*claim)  # stale owner must not remove new claim
    assert g.job_valid(*retry)


def test_half_open_progress_requires_exact_outage_and_live_owner(isolated_governor):
    g = isolated_governor
    g.enqueue("recProbe")
    g.trip_database_circuit()
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    job = g.claim_next()
    assert job
    assert g.half_open_probe_epoch(*job) == 0
    assert not g.confirm_half_open_progress(job[0], "wrong", 0)
    g.trip_database_circuit()
    assert not g.confirm_half_open_progress(*job, 0)
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=1 WHERE name='database'")
    assert not g.confirm_half_open_progress(*job, 0)
    assert g.confirm_half_open_progress(*job, 1)
    assert g.snapshot()["database_circuit_phase"] == "closed"
    assert g.job_valid(*job)


def test_maintenance_yield_preserves_retry_budget(isolated_governor):
    g = isolated_governor
    g.enqueue("recDrain")
    job = g.claim_next()
    assert job
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET consecutive_yields=7 WHERE request_id=?", (job[0],))
    token = "a"*32
    assert g.set_smv1_maintenance(token,begin=True)
    assert g.maintenance_requested()
    g.finish_job(*job,requeue=True,maintenance_yield=True)
    assert g.claim_next() is None
    with g._connect() as db:
        row=db.execute("SELECT state,consecutive_yields FROM producer_jobs WHERE request_id=?", (job[0],)).fetchone()
    assert tuple(row)==("queued",7)
    assert g.set_smv1_maintenance(token,begin=False)


@pytest.mark.parametrize("transient", [False, True])
def test_half_open_waiting_render_yields_to_next_fenced_probe(isolated_governor, monkeypatch, transient):
    from studio_produce import processor, steps

    g = isolated_governor
    assert g.enqueue("recStalled")
    assert g.enqueue("recNext")
    g.trip_database_circuit()
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
        db.execute("UPDATE producer_jobs SET available_at=0 WHERE request_id='recStalled'")
    claim = g.claim_next()
    assert claim and claim[0] == "recStalled"
    assert g.claim_next() is None
    assert g.half_open_probe_epoch(*claim) == 0
    job = {"job_id": "test-job", "step": "render", "attempt": 1}
    request = {"id": claim[0]}
    calls = []
    sleeps = []
    monkeypatch.setattr(processor, "AirtableClient", lambda: object())
    monkeypatch.setattr(processor, "load_request", lambda *_: request)
    monkeypatch.setattr(processor, "load_parent", lambda *_: {"id": "recParent"})
    monkeypatch.setattr(processor, "load_outputs", lambda *_: [])
    monkeypatch.setattr(processor, "load_slides", lambda *_: [])
    monkeypatch.setattr(processor, "read_job", lambda *_: job)
    monkeypatch.setattr(processor, "write_job_if_changed", lambda *_: False)
    monkeypatch.setattr(processor, "render_progress_detail", lambda *_: "waiting")
    monkeypatch.setattr(processor.time, "sleep", sleeps.append)
    def fail_write(*_):
        pytest.fail("wait must not persist a canonical stage transition")
    monkeypatch.setattr(processor, "write_job", fail_write)
    monkeypatch.setattr(g, "confirm_half_open_progress", fail_write)
    monkeypatch.setattr(steps, "_is_transient_render_error", lambda *_: transient)
    def wait(*_):
        calls.append(1)
        if transient:
            raise RuntimeError("temporary renderer wait")
        raise processor.StepWait("waiting on renderer")
    monkeypatch.setitem(processor.STEP_HANDLERS, "render", wait)
    assert processor._run(claim[0], lease_token=claim[1]) == "yielded"
    assert len(calls) == 2
    assert len(sleeps) == 1
    assert g.snapshot()["database_circuit_phase"] == "half_open"
    g.finish_job(*claim, requeue=True, progressed=False)
    next_claim = g.claim_next()
    assert next_claim and next_claim[0] == "recNext"
    assert g.claim_next() is None
    assert g.snapshot()["database_circuit_phase"] == "half_open"
    assert g.snapshot()["queued_jobs"] == 1


def test_selected_vo_idle_half_open_is_single_fenced_probe(isolated_governor):
    import uuid
    g = isolated_governor
    idea, other = "rec" + "A"*14, "rec" + "B"*14
    token, other_token = str(uuid.uuid4()), str(uuid.uuid4())
    g.trip_database_circuit()
    assert g.claim_selected_vo_heavy(idea, token) == (False, False)
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    assert not g.claim_worker_heavy(idea, token)
    assert g.claim_selected_vo_heavy(idea, token) == (True, True)
    assert g.claim_selected_vo_heavy(idea, token) == (True, True)
    assert g.claim_selected_vo_heavy(other, other_token) == (False, False)
    assert g.selected_vo_probe_epoch(idea, token) == 0
    assert g.selected_vo_probe_epoch(idea, other_token) is None
    assert g.renew_worker_heavy(idea, token)
    assert g.enqueue("recPython")
    assert g.claim_next() is None
    assert not g.confirm_selected_vo_probe(idea, other_token, 0)
    assert g.confirm_selected_vo_probe(idea, token, 0)
    assert g.snapshot()["database_circuit_phase"] == "closed"
    assert g.renew_worker_heavy(idea, token)
    assert g.claim_next()[0] == "recPython"
    assert g.release_worker_heavy(idea, token)


def test_selected_vo_probe_respects_python_priority_new_outage_and_release(isolated_governor):
    import uuid
    g = isolated_governor
    idea, token = "rec" + "C"*14, str(uuid.uuid4())
    g.trip_database_circuit()
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    assert g.enqueue("recPython")
    assert g.claim_selected_vo_heavy(idea, token) == (False, False)
    job = g.claim_next()
    g.finish_job(*job, progressed=False)
    assert g.claim_selected_vo_heavy(idea, token) == (True, True)
    g.trip_database_circuit()
    assert not g.renew_worker_heavy(idea, token)
    assert not g.confirm_selected_vo_probe(idea, token, 0)
    assert g.release_worker_heavy(idea, token)
    assert g.snapshot()["database_circuit_phase"] == "open"


def test_selected_vo_probe_requires_independent_canonical_receipt(isolated_governor, monkeypatch):
    import uuid
    import supabase_pipeline
    from app import app, settings
    g = isolated_governor
    monkeypatch.setitem(settings, "pipeline_runner_shared_secret", "test-shared-broker-secret")
    monkeypatch.setattr(supabase_pipeline, "supabase_configured", lambda _: True)
    monkeypatch.setattr(supabase_pipeline, "studio_write_source", lambda _: "supabase")
    idea, token = "rec" + "D"*14, str(uuid.uuid4())
    g.trip_database_circuit()
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    row = {"airtable_record_id": idea, "status": "Generated", "production_mode": None,
           "payload": {"Studio_Selected_VO_Pending": {"schema":"studio.selected-vo.pending.1", "status":"queued",
           "idea_id":idea, "id":"intent", "selected_ids":["rec"+"E"*14,"rec"+"F"*14]}}}
    monkeypatch.setattr(supabase_pipeline, "_rest", lambda *args: [row])
    headers = {"X-Pipeline-Secret":"test-shared-broker-secret"}
    payload = {"action":"claim_selected_vo","idea_id":idea,"token":token}
    with app.test_client() as client:
        assert client.post("/internal/workload/worker-lease", json=payload).status_code == 401
        result = client.post("/internal/workload/worker-lease", json=payload, headers=headers)
        assert result.status_code == 200 and result.json["recovery_probe"] is True
        confirm = {**payload, "action":"confirm_selected_vo"}
        assert client.post("/internal/workload/worker-lease", json=confirm, headers=headers).status_code == 429
        assert g.snapshot()["database_circuit_phase"] == "half_open"
        row["payload"]["Studio_Selected_VO_Pending"]["recovery_probe"] = {"schema":"studio.selected-vo.recovery-probe.1","intent_id":"intent","token":token}
        assert client.post("/internal/workload/worker-lease", json=confirm, headers=headers).status_code == 200
        assert g.snapshot()["database_circuit_phase"] == "closed"


def test_half_open_fanout_requires_exact_job_checkpoint_and_independent_readback(isolated_governor, monkeypatch):
    import uuid, hashlib
    from datetime import datetime, timezone
    import supabase_pipeline
    from app import app, settings
    g = isolated_governor
    monkeypatch.setitem(settings, "pipeline_runner_shared_secret", "test-shared-broker-secret")
    monkeypatch.setattr(supabase_pipeline, "supabase_configured", lambda _: True)
    monkeypatch.setattr(supabase_pipeline, "studio_write_source", lambda _: "supabase")
    idea_id, rid, pid = ("rec" + x*14 for x in "ABC")
    ids = ["rec" + x*14 for x in "DE"]
    rev = "10000000-0000-4000-8000-000000000001"
    token = str(uuid.uuid4())
    identity = {"production_request_id":rid,"selection_revision":rev,"selected_ids":ids}
    receipt = {"schema":"studio.selected-vo.1","request_id":rid,"selection_revision":rev,"selected_ids":ids,
               "actor_id":"rec"+"F"*14,"accepted_at":"2026-12-06T00:00:00Z"}
    idea = {"id":"i","airtable_record_id":idea_id,"status":"Promoted","content_profile_id":"p",
            "payload":{"Studio_Selected_VO_Receipt":receipt,"Promoted_Content_Record_ID":pid,
                       "Content Items":[pid],"Production Requests":[rid]}}
    req = {"id":"r","idea_candidate_id":"i","airtable_record_id":rid,"request_status":"Submitted",
           "publish_status":{"Active":True},"master_asset_status":"Ready","output_plan_status":"Ready","variant_status":"Ready",
           "master_assets":[{"media_asset_record_id":x,"google_drive_file_id":"file","media_kind":"photo"} for x in ids],
           "production_notes":"origin=prepare-to-review\n[selected-vo-revision.1] "+rev+"\n[selected-vo-intake.1] "+",".join(ids),
           "production_job":{"step":"stamp","job_id":"spj-aaaaaaaaaaaa","selected_photo_identity":identity}}
    parent = {"id":"c","airtable_record_id":pid,"production_request_id":"r","content_profile_id":"p",
              "content_status":"Ready for Voiceover","extras":{"Source_Candidate":[idea_id]}}
    monkeypatch.setattr(supabase_pipeline, "_rest", lambda settings,path,method: [idea] if path.startswith("idea_candidates?") else [req] if path.startswith("production_requests?") else [parent])
    g.trip_database_circuit()
    headers = {"X-Pipeline-Secret":"test-shared-broker-secret"}
    claim = {"action":"claim_selected_photo_fanout","idea_id":idea_id,"token":token}
    confirm = {**claim,"action":"confirm_selected_photo_fanout"}
    with app.test_client() as client:
        assert client.post("/internal/workload/worker-lease",json=claim,headers=headers).status_code==429
        with g._connect() as db:
            db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
        granted=client.post("/internal/workload/worker-lease",json=claim,headers=headers)
        assert granted.status_code==200 and granted.json["recovery_probe"] is True
        assert client.post("/internal/workload/worker-lease",json=confirm,headers=headers).status_code==429
        proof={"schema":"studio.selected-photo.fanout-recovery-probe.1","token_sha256":hashlib.sha256(token.encode()).hexdigest(),
               "idea_id":idea_id,"request_id":rid,"parent_id":pid,"profile_id":"p","job_id":"spj-aaaaaaaaaaaa",
               "selection_revision":rev,"confirmed_at":datetime.now(timezone.utc).isoformat()}
        req["production_job"]["fanout_recovery_probe"]=proof
        idea["payload"]["Studio_Hold_At"]="now"
        assert client.post("/internal/workload/worker-lease",json=confirm,headers=headers).status_code==429
        del idea["payload"]["Studio_Hold_At"]
        parent["content_profile_id"]="wrong"
        assert client.post("/internal/workload/worker-lease",json=confirm,headers=headers).status_code==429
        parent["content_profile_id"]="p"
        proof["token_sha256"]="0"*64
        assert client.post("/internal/workload/worker-lease",json=confirm,headers=headers).status_code==429
        proof["token_sha256"]=hashlib.sha256(token.encode()).hexdigest()
        assert g.snapshot()["database_circuit_phase"]=="half_open"
        assert client.post("/internal/workload/worker-lease",json=confirm,headers=headers).status_code==200
        assert g.snapshot()["database_circuit_phase"]=="closed"
        assert g.renew_worker_heavy(idea_id,token)
        assert g.release_worker_heavy(idea_id,token)


def test_idle_database_probe_closes_only_after_canonical_write_readback(isolated_governor, monkeypatch):
    import config
    import supabase_pipeline
    g = isolated_governor
    g.enqueue("recParked")
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=8")
    g.trip_database_circuit()
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    monkeypatch.setattr(config, "load_settings", lambda: {})
    monkeypatch.setattr(supabase_pipeline, "supabase_configured", lambda _: True)
    monkeypatch.setattr(supabase_pipeline, "studio_write_source", lambda _: "supabase")
    calls = []
    receipt = []
    def rest(settings, path, method, body=None, **kw):
        assert path == "studio_runner_database_probe?id=eq.1&select=id,nonce"
        calls.append(method)
        assert g.claim_idle_database_probe() is None
        assert g.claim_next() is None
        assert not g.claim_worker_heavy("recAAAAAAAAAAAAAA", "other")
        if method == "PATCH":
            receipt.append({"id": 1, "nonce": body["nonce"]})
        return receipt.copy()
    monkeypatch.setattr(supabase_pipeline, "_rest", rest)
    assert g.run_idle_database_probe()
    assert calls == ["PATCH", "GET"]
    assert g.snapshot()["database_circuit_phase"] == "closed"
    assert g.snapshot()["paused_jobs"] == 1
    assert g.claim_worker_heavy("recAAAAAAAAAAAAAA", "other")


@pytest.mark.parametrize("failure", ["wrong_readback", "wrong_write", "new_outage", "exception", "expired", "maintenance"])
def test_idle_probe_fails_closed(isolated_governor, monkeypatch, failure):
    import config
    import supabase_pipeline
    g = isolated_governor
    g.trip_database_circuit()
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    monkeypatch.setattr(config, "load_settings", lambda: {})
    monkeypatch.setattr(supabase_pipeline, "supabase_configured", lambda _: True)
    monkeypatch.setattr(supabase_pipeline, "studio_write_source", lambda _: "supabase")
    receipt = []
    def rest(settings, path, method, body=None, **kw):
        if method == "PATCH":
            receipt.append({"id": 1, "nonce": body["nonce"]})
            if failure == "wrong_write":
                return []
            if failure == "exception":
                raise RuntimeError("fixture transport")
        else:
            if failure == "wrong_readback":
                return []
            if failure == "new_outage":
                g.trip_database_circuit()
            if failure == "expired":
                with g._connect() as db:
                    db.execute("UPDATE resource_leases SET lease_until=0 WHERE scope=?", (g.DATABASE_PROBE_SCOPE,))
            if failure == "maintenance":
                assert g.set_smv1_maintenance("a"*32, begin=True)
        return receipt.copy()
    monkeypatch.setattr(supabase_pipeline, "_rest", rest)
    assert g.run_idle_database_probe()
    assert g.snapshot()["database_circuit_phase"] != "closed"
    assert not g.claim_worker_heavy("recAAAAAAAAAAAAAA", "other")


def test_idle_probe_never_runs_open_or_read_only_or_occupied(isolated_governor, monkeypatch):
    g = isolated_governor
    g.trip_database_circuit()
    assert not g.run_idle_database_probe()
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name='database'")
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", "1")
    assert not g.run_idle_database_probe()
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY")
    assert g.set_smv1_maintenance("a"*32, begin=True)
    assert not g.run_idle_database_probe()
    assert g.set_smv1_maintenance("a"*32, begin=False)
    g.enqueue("recActive")
    assert g.claim_next()
    assert not g.run_idle_database_probe()


def test_corrected_story_admission_is_atomic_and_once_per_logical_job(isolated_governor):
    g = isolated_governor
    g.enqueue("recStory")
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=8 WHERE request_id='recStory'")
    assert g.producer_queue_state("recStory") == "paused"
    assert not g.enqueue("recStory")
    assert g.producer_queue_state("recStory") == "paused"
    assert g.rearm_parked_story_job("recStory","spj-a") == "rearmed"
    claim = g.claim_next()
    assert claim and claim[0] == "recStory" and g.claimed_resume_requested(*claim)
    assert g.rearm_parked_story_job("recStory","spj-a") == "not_parked"
    assert g.job_valid(*claim)
    g.finish_job(*claim,requeue=True)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=8 WHERE request_id='recStory'")
    assert g.rearm_parked_story_job("recStory","spj-a") == "story_recovery_budget_exhausted"
    assert g.producer_queue_state("recStory") == "paused"
    with g._connect() as db:
        assert db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions").fetchone()[0] == 1


def test_corrected_story_admission_respects_outage_and_read_only(isolated_governor, monkeypatch):
    g = isolated_governor
    g.enqueue("recStory")
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused' WHERE request_id='recStory'")
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY","true")
    assert g.rearm_parked_story_job("recStory","spj-a") == "recovery_admission_unavailable"
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY")
    g.trip_database_circuit(cooldown_seconds=30)
    assert g.rearm_parked_story_job("recStory","spj-a") == "recovery_admission_unavailable"
    assert g.producer_queue_state("recStory") == "paused"
    with g._connect() as db:
        assert db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions").fetchone()[0] == 0


def test_ordinary_watchdog_pulse_reconciles_parked_story_or_reports_block(isolated_governor, monkeypatch):
    from studio_produce import processor
    g = isolated_governor
    class ReadOnlyClient:
        def update_record(self,*args,**kwargs):
            raise AssertionError("pre-admission canonical write")
    request = {"id":"recStory","fields":{"Request_Status":"Promoted"}}
    job = {"job_id":"spj-a","step":"render","updated_at":"2026-01-01T00:00:00Z"}
    monkeypatch.setattr(processor,"AirtableClient",ReadOnlyClient)
    monkeypatch.setattr(processor,"load_request",lambda *_:request)
    monkeypatch.setattr(processor,"read_job",lambda *_:job)
    monkeypatch.setattr(processor,"load_parent",lambda *_:{"id":"recParent"})
    monkeypatch.setattr(processor,"load_outputs",lambda *_:[])
    monkeypatch.setattr(g,"ensure_dispatcher",lambda *_:None)
    g.enqueue("recStory")
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused' WHERE request_id='recStory'")
    rejected = processor.start_job("recStory")
    assert not rejected["accepted"] and not rejected["queued"]
    assert rejected["reason"] == "producer_parked_requires_reconciliation"
    monkeypatch.setattr(processor,"corrected_story_job_candidate",lambda *_:True)
    job["paused"] = True
    assert not processor.start_job("recStory")["accepted"]
    del job["paused"]
    result = processor.start_job("recStory")
    assert result["accepted"] and result["queued"] and not result["already_running"]
    assert result["recovery"] == "corrected_story_rearmed"
    claim = g.claim_next()
    assert claim and g.claimed_resume_requested(*claim)


def test_autonomous_fanout_demand_preserves_next_worker_turn(isolated_governor):
    import uuid
    g = isolated_governor
    for name in ("recPythonOne", "recPythonTwo", "recPythonThree"):
        assert g.enqueue(name)
    first, second = g.claim_next(), g.claim_next()
    assert first and second
    idea, token = "rec" + "A" * 14, str(uuid.uuid4())
    assert not g.claim_worker_fanout_heavy(idea, token)
    assert g.snapshot()["combined_heavy_active"] == 2
    assert not g.release_worker_heavy(idea, token)
    g.finish_job(*first)
    assert g.claim_next() is None
    assert not g.claim_worker_heavy("rec" + "B" * 14, str(uuid.uuid4()))
    assert g.claim_worker_fanout_heavy(idea, token)
    assert g.snapshot()["combined_heavy_active"] == 2
    assert g.claim_next() is None
    assert g.release_worker_heavy(idea, token)
    assert g.claim_next()[0] == "recPythonThree"


def test_fanout_turn_expiry_and_circuit_fences(isolated_governor):
    import uuid
    g = isolated_governor
    for name in ("recPythonOne", "recPythonTwo", "recPythonThree"):
        assert g.enqueue(name)
    first, second = g.claim_next(), g.claim_next()
    assert first and second
    idea, token = "rec" + "A" * 14, str(uuid.uuid4())
    assert not g.claim_worker_fanout_heavy(idea, token)
    with g._connect() as db:
        db.execute("UPDATE resource_leases SET lease_until=0 WHERE scope=?", (g.FANOUT_TURN_SCOPE,))
    g.finish_job(*first)
    assert g.claim_next()[0] == "recPythonThree"
    g.trip_database_circuit()
    assert not g.claim_worker_fanout_heavy(idea, token)
    with g._connect() as db:
        assert not g._fanout_turn_pending(db, __import__("time").time())


def test_durable_render_wait_releases_slot_without_erasing_retry_budget(isolated_governor):
    g = isolated_governor
    g.enqueue("recWait")
    g.enqueue("recOther")
    g.enqueue("recThird")
    first = g.claim_next()
    second = g.claim_next()
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET consecutive_yields=7 WHERE request_id=?", (first[0],))
    g.finish_job(*first, requeue=True, downstream_wait=True)
    assert not g.job_valid(*first)
    assert g.claim_next()[0] == "recThird"
    for _ in range(10):
        with g._connect() as db:
            row = db.execute("SELECT state,consecutive_yields,downstream_wait_since FROM producer_jobs WHERE request_id=?", (first[0],)).fetchone()
            assert row[0:2] == ("queued", 7)
            assert row[2] is not None
            db.execute("UPDATE producer_jobs SET available_at=0 WHERE request_id=?", (first[0],))
        # Free the two other claims so the exact waiting request can reenter.
        if _ == 0:
            g.finish_job(*second)
        claim = g.claim_next()
        assert claim[0] == first[0] and claim[1] != first[1]
        g.finish_job(*first, requeue=True, downstream_wait=True)
        assert g.job_valid(*claim)
        g.finish_job(*claim, requeue=True, downstream_wait=True)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET available_at=0,downstream_wait_since=? WHERE request_id=?",
                   (time.time() - g.MAX_DOWNSTREAM_WAIT_SECONDS - 1, first[0]))
    g.finish_job(*g.claim_next(), requeue=True, downstream_wait=True)
    assert g.producer_queue_state(first[0]) == "paused"


def test_committed_stamp_recovery_requires_exhausted_yields_and_is_one_shot(isolated_governor):
    g=isolated_governor
    g.enqueue("recStamp")
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=1 WHERE request_id='recStamp'")
    assert g.rearm_parked_story_job("recStamp","spj-stamp",committed_stamp=True)=="stamp_recovery_yield_budget_not_exhausted"
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET consecutive_yields=8 WHERE request_id='recStamp'")
    assert g.rearm_parked_story_job("recStamp","spj-stamp",committed_stamp=True)=="rearmed"
    claim=g.claim_next()
    assert claim and g.claimed_resume_requested(*claim)
    assert g.rearm_parked_story_job("recStamp","spj-stamp",committed_stamp=True)=="not_parked"
    g.finish_job(*claim,requeue=True)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=8 WHERE request_id='recStamp'")
    assert g.rearm_parked_story_job("recStamp","spj-stamp",committed_stamp=True)=="story_recovery_budget_exhausted"
    assert g.producer_queue_state("recStamp")=="paused"


def test_4632_idle_parked_scan_round_robin_and_durable_cadence(isolated_governor):
    g = isolated_governor
    a, b = "rec00000000000001", "rec00000000000002"
    for rid in (a, b):
        g.enqueue(rid)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=?", (g.MAX_CONSECUTIVE_YIELDS,))
    assert g.next_parked_reconciliation_candidate() == a
    assert g.next_parked_reconciliation_candidate() is None
    assert g.producer_queue_state(a) == "paused"
    with g._connect() as db:
        db.execute("UPDATE producer_parked_scan SET next_at=0")
    assert g.next_parked_reconciliation_candidate() == b
    with g._connect() as db:
        db.execute("UPDATE producer_parked_scan SET next_at=0")
    assert g.next_parked_reconciliation_candidate() == a
    assert g.snapshot()["paused_jobs"] == 2


def test_4632_idle_parked_scan_preserves_existing_work_and_outage_fences(isolated_governor, monkeypatch):
    g = isolated_governor
    rid = "rec00000000000001"
    g.enqueue(rid)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=? WHERE request_id=?", (g.MAX_CONSECUTIVE_YIELDS,rid))
    g.enqueue("recQueued")
    assert g.next_parked_reconciliation_candidate() is None
    request, token = g.claim_next()
    g.finish_job(request, token)
    monkeypatch.setenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY","true")
    assert g.next_parked_reconciliation_candidate() is None
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY")
    g.trip_database_circuit(cooldown_seconds=60)
    assert g.next_parked_reconciliation_candidate() is None
    with g._connect() as db:
        db.execute("DELETE FROM governor_control WHERE name='database'")
        db.execute("UPDATE producer_jobs SET token='unverified' WHERE request_id=?", (rid,))
    assert g.next_parked_reconciliation_candidate() is None
    assert g.producer_queue_state(rid) == "paused"


def test_4632_automatic_parked_preflight_never_enqueues_or_forces_resume(isolated_governor, monkeypatch):
    from unittest.mock import Mock
    from studio_produce import processor, parked_stamp_recovery, constants
    import supabase_pipeline

    g = isolated_governor
    rid = "rec00000000000001"
    g.enqueue(rid)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=? WHERE request_id=?", (g.MAX_CONSECUTIVE_YIELDS,rid))
    request = {"id":rid,"fields":{"Production_Notes":"origin=autonomous"}}
    job = {"step":"stamp","job_id":"spj-original"}
    parent = {"id":"recParent"}
    rows = [{"id":"recOutput"+str(i)} for i in range(6)]
    client = Mock()
    client.get_record.side_effect = lambda table, oid: {"id":oid,"fields":{}}
    monkeypatch.setattr(processor,"AirtableClient",lambda:client)
    monkeypatch.setattr(supabase_pipeline,"studio_write_source",lambda *_:"supabase")
    monkeypatch.setattr(processor,"load_request",lambda *_:request)
    monkeypatch.setattr(processor,"read_job",lambda *_:job)
    monkeypatch.setattr(processor,"job_is_stale",lambda *_:True)
    monkeypatch.setattr(processor,"needs_selected_photo_acceptance",lambda *_:False)
    monkeypatch.setattr(processor,"load_parent",lambda *_:parent)
    monkeypatch.setattr(processor,"load_outputs",lambda *_:rows)
    proof = Mock(return_value=False)
    monkeypatch.setattr(parked_stamp_recovery,"ordinary_committed_stamp_candidate",proof)
    launch = Mock(side_effect=AssertionError("no new admission"))
    monkeypatch.setattr(processor,"_launch",launch)
    assert processor.reconcile_idle_parked_family(rid) == "canonical_candidate_refused"
    assert g.producer_queue_state(rid) == "paused"
    proof.return_value = True
    assert processor.reconcile_idle_parked_family(rid) == "rearmed"
    assert g.producer_queue_state(rid) == "queued"
    assert processor.reconcile_idle_parked_family(rid) == "not_eligible"
    launch.assert_not_called()
    client.update_record.assert_not_called()


def test_4632_wabash_parked_stamp_requires_two_matching_proofs_and_one_shot(isolated_governor, monkeypatch):
    from unittest.mock import Mock
    from studio_produce import processor, wabash_native_recovery as wabash
    import supabase_pipeline

    g = isolated_governor
    g.enqueue(wabash.REQUEST)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=? WHERE request_id=?", (g.MAX_CONSECUTIVE_YIELDS, wabash.REQUEST))
    request = {"id": wabash.REQUEST, "fields": {"Production_Notes": "origin=autonomous"}}
    job = {"step": "stamp", "job_id": wabash.JOB}
    parent = {"id": wabash.PARENT}
    rows = [{"id": oid, "fields": {}} for oid in wabash.OUTPUTS]
    client = Mock()
    client.get_record.side_effect = lambda table, oid: next(row for row in rows if row["id"] == oid)
    monkeypatch.setattr(processor, "AirtableClient", lambda: client)
    monkeypatch.setattr(supabase_pipeline, "studio_write_source", lambda *_: "supabase")
    monkeypatch.setattr(processor, "load_request", lambda *_: request)
    monkeypatch.setattr(processor, "read_job", lambda *_: job)
    monkeypatch.setattr(processor, "job_is_stale", lambda *_: True)
    monkeypatch.setattr(processor, "needs_selected_photo_acceptance", lambda *_: False)
    monkeypatch.setattr(processor, "load_parent", lambda *_: parent)
    monkeypatch.setattr(processor, "load_outputs", lambda *_: rows)
    proof = Mock(side_effect=[True, False])
    monkeypatch.setattr(wabash, "candidate", proof)
    launch = Mock(side_effect=AssertionError("no competing admission"))
    monkeypatch.setattr(processor, "_launch", launch)
    assert processor.reconcile_idle_parked_family(wabash.REQUEST) == "family_changed"
    assert g.producer_queue_state(wabash.REQUEST) == "paused"
    proof.side_effect = None
    proof.return_value = True
    assert processor.reconcile_idle_parked_family(wabash.REQUEST) == "rearmed"
    assert g.producer_queue_state(wabash.REQUEST) == "queued"
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=? WHERE request_id=?", (g.MAX_CONSECUTIVE_YIELDS, wabash.REQUEST))
    assert processor.reconcile_idle_parked_family(wabash.REQUEST) == "story_recovery_budget_exhausted"
    launch.assert_not_called()
    client.update_record.assert_not_called()


def test_4632_idle_render_scan_reuses_corrected_story_guard_and_one_shot_budget(isolated_governor, monkeypatch):
    from unittest.mock import Mock
    from studio_produce import processor, parked_stamp_recovery
    import supabase_pipeline

    g = isolated_governor
    rid = "rec00000000000002"
    g.enqueue(rid)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=? WHERE request_id=?", (g.MAX_CONSECUTIVE_YIELDS,rid))
    request = {"id":rid,"fields":{"Production_Notes":"origin=autonomous"}}
    job = {"step":"render","job_id":"spj-existing"}
    parent = {"id":"recParent"}
    rows = [{"id":"recStory"}]
    client = Mock()
    client.get_record.side_effect = lambda table, oid: {"id":oid,"fields":{}}
    monkeypatch.setattr(processor,"AirtableClient",lambda:client)
    monkeypatch.setattr(supabase_pipeline,"studio_write_source",lambda *_:"supabase")
    monkeypatch.setattr(processor,"load_request",lambda *_:request)
    monkeypatch.setattr(processor,"read_job",lambda *_:job)
    monkeypatch.setattr(processor,"job_is_stale",lambda *_:True)
    monkeypatch.setattr(processor,"needs_selected_photo_acceptance",lambda *_:False)
    monkeypatch.setattr(processor,"load_parent",lambda *_:parent)
    monkeypatch.setattr(processor,"load_outputs",lambda *_:rows)
    proof = Mock(return_value=False)
    monkeypatch.setattr(processor,"corrected_story_job_candidate",proof)
    stamp = Mock(side_effect=AssertionError("wrong admission lane"))
    monkeypatch.setattr(parked_stamp_recovery,"ordinary_committed_stamp_candidate",stamp)
    launch = Mock(side_effect=AssertionError("no new admission"))
    monkeypatch.setattr(processor,"_launch",launch)
    assert processor.reconcile_idle_parked_family(rid) == "canonical_candidate_refused"
    assert g.producer_queue_state(rid) == "paused"
    proof.side_effect = [True, False]
    assert processor.reconcile_idle_parked_family(rid) == "family_changed"
    assert g.producer_queue_state(rid) == "paused"
    proof.side_effect = None
    proof.return_value = True
    assert processor.reconcile_idle_parked_family(rid) == "rearmed"
    assert g.producer_queue_state(rid) == "queued"
    assert processor.reconcile_idle_parked_family(rid) == "not_eligible"
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=? WHERE request_id=?", (g.MAX_CONSECUTIVE_YIELDS,rid))
    assert processor.reconcile_idle_parked_family(rid) == "story_recovery_budget_exhausted"
    assert g.producer_queue_state(rid) == "paused"
    with g._connect() as db:
        assert db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions").fetchone()[0] == 1
    stamp.assert_not_called()
    launch.assert_not_called()
    client.update_record.assert_not_called()


def test_4632_only_unresolved_story_attempts_yield(monkeypatch):
    from studio_produce import steps
    monkeypatch.setattr(steps, "_output_file_ready", lambda row: row["id"] == "done")
    a = {"id": "a", "fields": {"Studio_Output_Type": "Story", "Render_Status": "Blocked",
        "Remotion_Error_Message": "Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt"}}
    b = {"id": "b", "fields": {**a["fields"], "Remotion_Error_Message":
        "Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation"}}
    done = {"id": "done"}
    assert steps._only_story_attempt_reconciliation([done, a, b])
    assert not steps._only_story_attempt_reconciliation([done])
    for change in ({"Render_Status": "Ready for Render"}, {"Studio_Output_Type": "Reel"},
                   {"Remotion_Job_ID": "original"}, {"Remotion_Status_URL": "original"},
                   {"Remotion_Error_Message": "unknown"}, {"Final_File_URL": "original"}):
        assert not steps._only_story_attempt_reconciliation([a, {"id":"b", "fields":{**b["fields"], **change}}])


def test_4632_paid_story_reconciliation_yields_without_sleep_or_progress(isolated_governor, monkeypatch):
    from studio_produce import processor
    g = isolated_governor
    g.enqueue("recStoryBlocked")
    g.enqueue("recOther")
    claim = g.claim_next()
    assert claim and claim[0] == "recStoryBlocked"
    job = {"job_id":"existing", "step":"render", "attempt":1}
    request = {"id":claim[0]}
    monkeypatch.setattr(processor, "AirtableClient", lambda: object())
    monkeypatch.setattr(processor, "load_request", lambda *_: request)
    monkeypatch.setattr(processor, "load_parent", lambda *_: {"id":"recParent"})
    monkeypatch.setattr(processor, "load_outputs", lambda *_: [])
    monkeypatch.setattr(processor, "load_slides", lambda *_: [])
    monkeypatch.setattr(processor, "read_job", lambda *_: job)
    monkeypatch.setattr(processor, "write_job_if_changed", lambda *_: False)
    monkeypatch.setattr(processor.time, "sleep", lambda *_: pytest.fail("must yield at first exact reconciliation wait"))
    monkeypatch.setattr(processor, "write_job", lambda *_: pytest.fail("must not change stage"))
    def wait(*_):
        raise processor.StoryReconciliationWait("exact paid Story narration reconciliation required")
    monkeypatch.setitem(processor.STEP_HANDLERS, "render", wait)
    assert processor._run(claim[0], lease_token=claim[1]) == "yielded"
    g.finish_job(*claim, requeue=True, progressed=False)
    with g._connect() as db:
        row = db.execute("SELECT consecutive_yields,downstream_wait_since FROM producer_jobs WHERE request_id=?", (claim[0],)).fetchone()
    assert tuple(row) == (1, None)
    assert g.claim_next()[0] == "recOther"


def test_4632_parked_scan_can_inspect_during_fifo_backoff(isolated_governor):
    g = isolated_governor
    parked, delayed = "rec00000000000001", "rec00000000000002"
    g.enqueue(parked)
    g.enqueue(delayed)
    with g._connect() as db:
        db.execute("UPDATE producer_jobs SET state='paused',consecutive_yields=? WHERE request_id=?", (g.MAX_CONSECUTIVE_YIELDS,parked))
        db.execute("UPDATE producer_jobs SET available_at=available_at+3600,consecutive_yields=4 WHERE request_id=?", (delayed,))
        before = tuple(db.execute("SELECT state,token,lease_until,available_at,consecutive_yields FROM producer_jobs WHERE request_id=?", (delayed,)).fetchone())
    assert g.claim_next() is None
    assert g.next_parked_reconciliation_candidate() == parked
    assert g.next_parked_reconciliation_candidate() is None
    assert g.producer_queue_state(parked) == "paused"
    with g._connect() as db:
        after = tuple(db.execute("SELECT state,token,lease_until,available_at,consecutive_yields FROM producer_jobs WHERE request_id=?", (delayed,)).fetchone())
        assert before == after
        assert db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions").fetchone()[0] == 0
        db.execute("UPDATE producer_parked_scan SET next_at=0")
        db.execute("UPDATE producer_jobs SET available_at=0 WHERE request_id=?", (delayed,))
    assert g.next_parked_reconciliation_candidate() is None
    assert g.claim_next()[0] == delayed


def test_recovery_helper_cannot_start_background_dispatcher(isolated_governor):
    """A short-lived recovery process may enqueue, but never claim."""
    import os
    from pathlib import Path
    import subprocess
    import sys
    script = """
from studio_produce import workload_governor as g
calls = []
g.ensure_dispatcher = lambda *args: calls.append(args)
from studio_produce import processor as p
assert calls == [], 'import started dispatcher'
assert p._launch('recOnlyQueued', resume=True)
assert g.producer_queue_state('recOnlyQueued') == 'queued'
assert calls == [], 'temporary helper started dispatcher'
p.start_service_dispatcher()
assert len(calls) == 1 and calls[0][0] is p._run_governed
assert p._launch('recServiceQueued')
assert len(calls) == 2 and calls[1][0] is p._run_governed
assert g.producer_queue_state('recServiceQueued') == 'queued'
"""
    child = subprocess.run([sys.executable, "-c", script],
                           cwd=Path(__file__).resolve().parents[1],
                           env=os.environ.copy(), capture_output=True,
                           text=True, timeout=30)
    assert child.returncode == 0, child.stderr + child.stdout


def test_explicit_service_entrypoint_owns_background_dispatcher():
    import ast
    from pathlib import Path
    tree = ast.parse((Path(__file__).resolve().parents[1] / "app.py").read_text(encoding="utf-8"))
    main = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == "main")
    calls = [node for node in ast.walk(main) if isinstance(node, ast.Call)
             and isinstance(node.func, ast.Name) and node.func.id == "start_service_dispatcher"]
    assert len(calls) == 1


def test_response_byte_metrics_keep_unknown_distinct_and_alarm_at_threshold(isolated_governor):
    g = isolated_governor
    g.record_db_request("GET", failed=False, decoded_bytes=70_000_000, header_bytes=100)
    g.record_db_request("GET", failed=True)
    g.record_db_request("PATCH", failed=False, decoded_bytes=0)
    status = g.snapshot()["runner_egress"]
    assert status["requests"] == 3
    assert status["decoded_response_count"] == 2
    assert status["decoded_response_bytes"] == 70_000_000
    assert status["reported_content_length_count"] == 1
    assert status["reported_content_length_bytes"] == 100
    assert status["severity"] == "warning"
    assert status["organization_billed_egress"] is None
    g.record_db_request("GET", failed=False, decoded_bytes=25_000_000)
    assert g.snapshot()["runner_egress"]["severity"] == "critical"
    assert not g.circuit_open()  # local estimates do not stop essential work


def test_no_measured_bytes_is_not_a_zero_usage_receipt(isolated_governor):
    g = isolated_governor
    g.record_db_request("GET", failed=True)
    status = g.snapshot()["runner_egress"]
    assert status["decoded_response_bytes"] is None
    assert status["severity"] == "unknown"


def test_provider_quota_cooldown_blocks_even_ordinary_read_probes(isolated_governor):
    g = isolated_governor
    g.trip_database_quota()
    assert g.snapshot()["supabase_quota_cooldown_until"] > time.time()
    for scope in ("supabase_read", "supabase_write"):
        with pytest.raises(g.AdmissionDeferred, match="quota cooldown"):
            with g.resource_slot(scope, allow_during_circuit=True, wait_seconds=0):
                pytest.fail("must not admit network request while provider quota is confirmed")
    with g._connect() as db:
        db.execute("UPDATE governor_control SET until_at=0 WHERE name IN ('database_quota','database')")
    assert g.snapshot()["supabase_quota_cooldown_until"] is None
    with g.resource_slot("supabase_read", allow_during_circuit=True, wait_seconds=0):
        pass


def test_large_response_sample_has_no_query_values(monkeypatch, caplog):
    import logging
    import supabase_pipeline as sp
    from types import SimpleNamespace
    monkeypatch.setattr(sp, "_egress_minute", -1)
    monkeypatch.setattr(sp, "_egress_emitted", 0)
    monkeypatch.delenv("STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED", raising=False)
    with caplog.at_level(logging.INFO, logger=sp.logger.name):
        sp._sample_egress("platform_outputs?select=id,error_messages&id=eq.recPrivateId", "GET",
                          SimpleNamespace(status_code=200), 2_000_000, None)
    assert "SUPABASE_EGRESS_SAMPLE_2670" in caplog.text
    assert "platform_outputs" in caplog.text
    assert "recPrivateId" not in caplog.text
    assert "error_messages" not in caplog.text


def test_maintenance_reaps_only_proven_dead_local_leases(isolated_governor, monkeypatch):
    g = isolated_governor
    now = 2000000000
    monkeypatch.setattr(g.time, "time", lambda: now)
    monkeypatch.setattr(g, "_process_definitely_exited", lambda pid: pid == 101)
    assert g.enqueue("recWaiting")
    assert g.set_smv1_maintenance("a"*32, begin=True)
    with g._connect() as db:
        for scope in ("supabase_read", "supabase_write", "smv1_drain", "photo_group", "transfer"):
            for owner, label in ((101, "dead"), (102, "live"), (None, "legacy")):
                db.execute("""INSERT INTO resource_leases
                    (scope,lease_key,token,lease_until,owner_pid) VALUES(?,?,?,?,?)""",
                    (scope,label,label,now+1200,owner))
    assert g.claim_next() is None
    assert g.snapshot()["active_resource_slots"]["supabase_read"] == 3
    now += 119
    assert g.claim_next() is None
    assert g.snapshot()["active_resource_slots"]["smv1_drain"] == 3
    now += 2
    assert g.claim_next() is None
    for scope in ("supabase_read", "supabase_write", "smv1_drain", "photo_group", "transfer"):
        assert g.snapshot()["active_resource_slots"][scope] == 2
    assert g.snapshot()["queued_jobs"] == 1
    assert g.set_smv1_maintenance("a"*32, begin=False)
    assert g.claim_next() is not None


@pytest.mark.parametrize("scope", ["external_r3", "parked_producer_scan",
    "recovery_media_stage", "recovery_idea_promotion"])
def test_maintenance_fences_independent_root_not_child(isolated_governor, scope):
    g = isolated_governor
    with g.resource_slot(scope, wait_seconds=0):
        assert g.snapshot()["active_resource_slots"][scope] == 1
        assert g.set_smv1_maintenance("b"*32, begin=True)
        with pytest.raises(g.AdmissionDeferred):
            with g.resource_slot(scope, limit=2, wait_seconds=0):
                pytest.fail("new independent root entered during drain")
        with g.resource_slot("supabase_read", wait_seconds=0):
            assert g.snapshot()["active_resource_slots"]["supabase_read"] == 1
    assert g.snapshot()["active_resource_slots"][scope] == 0
    assert g.set_smv1_maintenance("b"*32, begin=False)


def test_quiescence_counts_unknown_active_but_not_reservations(isolated_governor):
    g = isolated_governor
    with g._connect() as db:
        for scope in ("future_private_scope", g.FANOUT_TURN_SCOPE, g.EXACT_PREPARATION_WAITER_SCOPE):
            db.execute("INSERT INTO resource_leases(scope,lease_key,token,lease_until) VALUES(?,?,?,?)",
                       (scope,"singleton","opaque",time.time()+120))
    counts = g.snapshot()["active_resource_slots"]
    assert counts["other_active_resources"] == 1
    assert "future_private_scope" not in counts
    assert g.FANOUT_TURN_SCOPE not in counts
    assert g.EXACT_PREPARATION_WAITER_SCOPE not in counts



@pytest.mark.parametrize("scope", ["supabase_read", "supabase_write", "photo_group",
    "transfer", "ratio", "rendering_review_auto_dispatch", "native_gallery_c5c6",
    "i1_durable_consumer", "qa_artifact_release", "future_independent_root"])
def test_maintenance_idle_fence_blocks_reacquisition_without_touching_queue(isolated_governor, scope):
    g = isolated_governor
    assert g.enqueue("recWaiting")
    assert g.set_smv1_maintenance("c"*32, begin=True)
    with pytest.raises(g.AdmissionDeferred, match="maintenance isolation"):
        with g.resource_slot(scope, allow_during_circuit=True, wait_seconds=0):
            pytest.fail("new admission entered idle maintenance")
    assert g.snapshot()["queued_jobs"] == 1
    assert not g.set_smv1_maintenance("d"*32, begin=False)
    with pytest.raises(g.AdmissionDeferred, match="maintenance isolation"):
        with g.resource_slot(scope, wait_seconds=0):
            pytest.fail("wrong token cleared maintenance")
    assert g.set_smv1_maintenance("c"*32, begin=False)
    with g.resource_slot(scope, wait_seconds=0):
        pass


def test_maintenance_read_leases_are_not_parent_work_and_settle_naturally(isolated_governor):
    g = isolated_governor
    with g.resource_slot("supabase_read", limit=3, wait_seconds=0):
        assert g.set_smv1_maintenance("e"*32, begin=True)
        assert g.snapshot()["active_resource_slots"]["supabase_read"] == 1
        # Existing lease, even if live, does not authorize a new HTTP request.
        for _ in range(5):
            with pytest.raises(g.AdmissionDeferred, match="maintenance isolation"):
                with g.resource_slot("supabase_read", limit=3, allow_during_circuit=True, wait_seconds=0):
                    pytest.fail("new read admitted")
        assert g.snapshot()["active_resource_slots"]["supabase_read"] == 1
    assert g.snapshot()["active_resource_slots"]["supabase_read"] == 0
    assert g.set_smv1_maintenance("e"*32, begin=False)
    with g.resource_slot("supabase_read", wait_seconds=0):
        pass


def test_maintenance_active_producer_can_settle_children_then_quiet_stays_quiet(isolated_governor):
    g = isolated_governor
    g.enqueue("recDrain")
    owner = g.claim_next()
    assert owner
    assert g.set_smv1_maintenance("f"*32, begin=True)
    with g.resource_slot("photo_group", wait_seconds=0):
        with g.resource_slot("supabase_read", wait_seconds=0):
            pass
        with pytest.raises(ValueError):
            with g.resource_slot("supabase_write", wait_seconds=0):
                raise ValueError("simulated failed operation")
    g.finish_job(*owner, requeue=True, maintenance_yield=True)
    for scope in ("supabase_read", "supabase_write", "photo_group"):
        with pytest.raises(g.AdmissionDeferred, match="maintenance isolation"):
            with g.resource_slot(scope, wait_seconds=0):
                pytest.fail("root already drained")
    assert g.snapshot()["active_jobs"] == 0
    assert g.snapshot()["queued_jobs"] == 1
    assert g.set_smv1_maintenance("f"*32, begin=False)


def test_maintenance_reservations_and_expired_roots_cannot_authorize_read(isolated_governor):
    g = isolated_governor
    assert g.set_smv1_maintenance("1"*32, begin=True)
    with g._connect() as db:
        for scope, expiry in ((g.FANOUT_TURN_SCOPE, time.time()+60),
                              (g.EXACT_PREPARATION_WAITER_SCOPE, time.time()+60),
                              ("external_r3", time.time()-1)):
            db.execute("INSERT INTO resource_leases(scope,lease_key,token,lease_until) VALUES(?,?,?,?)",
                       (scope, "test", "test", expiry))
    with pytest.raises(g.AdmissionDeferred, match="maintenance isolation"):
        with g.resource_slot("supabase_read", wait_seconds=0):
            pytest.fail("reservation authorized read")
    assert g.set_smv1_maintenance("1"*32, begin=False)
