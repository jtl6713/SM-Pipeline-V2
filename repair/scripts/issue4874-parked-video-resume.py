"""Check, or resume once, one of three producer jobs parked before #5759.

Fixed scope. `check` is read-only. `resume` sends one call to the Runner's own
resume endpoint, which requeues the existing job. It never edits the queue,
Supabase, media, holds, approvals or schedules, and never retries a POST.
"""
import json, os, re, sys, sqlite3
from pathlib import Path

RUNNER = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL = "http://127.0.0.1:3350"
FIRST = "sheepshead-bay"
# name: (production request, original job id, checkpoint it is parked at)
VIDEOS = {
    "sheepshead-bay": ("recoBgicOtpMkqioC", "spj-ceb1eadcb014", "render"),
    "broad-channel-birds": ("recVG66r761XO8yZ9", "spj-88389f9d22e6", "stamp"),
    "content-2760": ("recYUk7yEKPxkEHcj", "spj-ec25d899a7e1", "render"),
}
CLAIM_FIELDS = ("Studio_Selected_Photo_Render_Claim", "Remotion_Job_ID", "Final_File_URL")
FENCES = {"database_circuit", "database_probe", "maintenance", "admission_paused", "preparation_owned"}


def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def queue_state(row, minimum):
    """Only a job the Runner itself parked, with no owner, may be resumed."""
    if row is None:
        return "not_in_queue"
    state, token, lease, yields = row
    if state in ("queued", "running"):
        return "already_" + state
    need(state == "paused" and token is None and lease is None and yields >= minimum,
         "parked_authority_unverified")
    return "parked"


def checkpoint(name, job, outputs):
    """The original job, still where it stopped, with nothing launched."""
    _, job_id, step = VIDEOS[name]
    if job.get("job_id") != job_id:
        return "job_changed"
    if job.get("step") != step or job.get("error") or job.get("paused"):
        return "checkpoint_changed"
    if len(outputs) != 6:
        return "family_incomplete"
    if any(row.get(key) for row in outputs for key in CLAIM_FIELDS):
        return "render_already_started"
    return "unchanged"


def first_rendered(outputs):
    return any(str(row.get("Final_File_URL") or "").startswith("https://") for row in outputs)


def selftest():
    assert queue_state(None, 8) == "not_in_queue"
    assert queue_state(("paused", None, None, 8), 8) == "parked"
    assert queue_state(("queued", None, None, 0), 8) == "already_queued"
    assert queue_state(("running", "t", 1, 0), 8) == "already_running"
    for row in (("paused", "t", None, 8), ("paused", None, 1, 8), ("paused", None, None, 7), ("other", None, None, 8)):
        try:
            queue_state(row, 8)
        except RuntimeError:
            pass
        else:
            raise AssertionError("unsafe resume")
    assert len(VIDEOS) == 3 and FIRST in VIDEOS
    for name, (_, job_id, step) in VIDEOS.items():
        job = {"job_id": job_id, "step": step, "error": None}
        clean = [{} for _ in range(6)]
        assert checkpoint(name, job, clean) == "unchanged"
        assert checkpoint(name, {**job, "job_id": "other"}, clean) == "job_changed"
        assert checkpoint(name, {**job, "step": "done"}, clean) == "checkpoint_changed"
        assert checkpoint(name, {**job, "error": "x"}, clean) == "checkpoint_changed"
        assert checkpoint(name, {**job, "paused": True}, clean) == "checkpoint_changed"
        assert checkpoint(name, job, clean[:5]) == "family_incomplete"
        for key in CLAIM_FIELDS:
            assert checkpoint(name, job, clean[:5] + [{key: "x"}]) == "render_already_started"
    assert not first_rendered([{}, {"Final_File_URL": ""}])
    assert first_rendered([{}, {"Final_File_URL": "https://example.invalid/v.mp4"}])
    print("PARKED_RESUME_FIXTURE=PASS")


def main(mode, name):
    need(mode in ("check", "resume") and name in VIDEOS, "scope")
    import requests
    from dotenv import load_dotenv
    need((RUNNER / ".env").is_file(), "runner_env_missing")
    os.chdir(RUNNER)
    sys.path.insert(0, str(RUNNER))
    load_dotenv(RUNNER / ".env", override=False)
    # Ops starts scripts with a blank PORT; Runner settings need a number.
    os.environ["PORT"] = "3350"
    need(os.getenv("SUPABASE_URL", "").rstrip("/") == PROJECT, "wrong_project")
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g
    from studio_produce.context import field, load_outputs, load_parent, load_request, read_job
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from supabase_pipeline import studio_write_source
    need(g.enabled() and not g.recovery_read_only_active(), "governor_unavailable")
    client = AirtableClient()
    need(studio_write_source(client._settings) == "supabase", "canonical_authority")
    request_id = VIDEOS[name][0]
    headers = {"X-Pipeline-Secret": os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}

    def family(rid):
        request = load_request(client, rid)
        parent = load_parent(client, request)
        rows = load_outputs(client, rid, parent) if parent else []
        rows = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in rows]
        return read_job(request), [{key: field(row, key) for key in CLAIM_FIELDS} for row in rows]

    def queue():
        path = g.database_path()
        need(path.is_file(), "coordination_store_missing")
        with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=5) as db:
            row = db.execute("SELECT state,token,lease_until,consecutive_yields FROM producer_jobs"
                             " WHERE request_id=?", (request_id,)).fetchone()
        return queue_state(row, g.MAX_CONSECUTIVE_YIELDS)

    with requests.Session() as session:
        session.trust_env = False

        def get(path):
            res = session.get(LOCAL + path, headers=headers, timeout=25, allow_redirects=False)
            res.raise_for_status()
            return res.json()

        def health():
            h, w = get("/health"), get("/admin/workload")
            need(h.get("ok") is True and h.get("studio_write_source") == "supabase"
                 and w.get("coordination_store_id") == g.coordination_store_id(), "live_authority")
            need(w.get("exact_preparation_wait_reason") not in FENCES, "governor_hard_fence")

        def report(result, state, proof):
            print("PARKED_RESUME=" + json.dumps(
                {"video": name, "mode": mode, "result": result, "queue": state, "checkpoint": proof}), flush=True)

        health()
        state = queue()
        proof = checkpoint(name, *family(request_id))
        if mode == "check":
            return report("checked", state, proof)
        if state != "parked" or proof != "unchanged":
            return report("not_eligible", state, proof)
        if name != FIRST and not first_rendered(family(VIDEOS[FIRST][0])[1]):
            return report("waiting_for_first_video", state, proof)
        health()
        need(queue() == "parked", "queue_changed")
        res = session.post(LOCAL + "/jobs/studio-produce/resume", headers=headers,
                           json={"production_request_record_id": request_id}, timeout=90, allow_redirects=False)
        need(res.status_code == 202, "resume_http_unconfirmed")
        value = res.json()
        need(value.get("ok") is True and value.get("accepted") is True, "resume_refused")
        state = queue()
        need(state in ("already_queued", "already_running"), "resume_unverified")
        report("resumed", state, proof)


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        selftest()
    else:
        try:
            main(*sys.argv[1:3])
        except Exception as exc:
            reason = str(exc) if isinstance(exc, RuntimeError) and re.fullmatch(r"[a-z0-9_]+", str(exc)) else type(exc).__name__
            print("PARKED_RESUME_BLOCKED=" + reason, flush=True)
            sys.exit(1)
