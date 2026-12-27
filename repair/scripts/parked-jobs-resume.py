"""List, or resume once each, producer jobs that the Runner itself parked (#4874).

The Runner parks a job after eight turns without progress and then waits for an
explicit resume. `list` is read-only. `resume` sends one call per named request
to the Runner's own resume endpoint, which requeues the ORIGINAL job at its
checkpoint. The Runner keeps its own claim checks, so a render or voiceover that
already started is never started twice; it parks again if it cannot continue.

It never edits the queue, Supabase, media, holds, approvals or schedules, and
never repeats a POST.
"""
import json, os, re, sys, sqlite3
from pathlib import Path

RUNNER = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL = "http://127.0.0.1:3350"
REQUEST = re.compile(r"rec[A-Za-z0-9]{14}")
MAX_RESUME = 6
FENCES = {"database_circuit", "database_probe", "maintenance", "admission_paused", "preparation_owned"}
STOPPED = {"", "done", "blocked", "escalated", "failed", "error", "cancelled"}


def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def request_ids(raw):
    ids = [x for x in raw.split(",") if x]
    need(1 <= len(ids) <= MAX_RESUME and len(set(ids)) == len(ids)
         and all(REQUEST.fullmatch(x) for x in ids), "scope")
    return ids


def queue_state(row, minimum):
    """Only a job the Runner itself parked, with no owner, may be resumed."""
    if row is None:
        return "not_in_queue"
    state, token, lease, yields = row
    if state in ("queued", "running"):
        return "already_" + state
    if state != "paused":
        return "not_parked"
    return "parked" if token is None and lease is None and yields >= minimum else "parked_by_someone_else"


def job_state(job):
    """The original job must still be at a working step, with no error or pause."""
    if not re.fullmatch(r"spj-[0-9a-f]{12}", str(job.get("job_id") or "")):
        return "no_job"
    if job.get("error"):
        return "job_error"
    if job.get("paused"):
        return "job_paused"
    return "job_stopped" if str(job.get("step") or "") in STOPPED else "ready"


def selftest():
    a, b = "recGiZIybgyaCvSSr", "recTaRHSeIrTf6VjA"
    assert request_ids(a + "," + b) == [a, b]
    for bad in ("", "x", a + "," + a, a + ";" + b, ",".join("rec%014d" % i for i in range(7))):
        try:
            request_ids(bad)
        except RuntimeError:
            continue
        raise AssertionError(bad)
    assert queue_state(None, 8) == "not_in_queue"
    assert queue_state(("paused", None, None, 8), 8) == "parked"
    assert queue_state(("queued", None, None, 0), 8) == "already_queued"
    assert queue_state(("running", "t", 1, 0), 8) == "already_running"
    assert queue_state(("other", None, None, 8), 8) == "not_parked"
    for row in (("paused", "t", None, 8), ("paused", None, 1, 8), ("paused", None, None, 7)):
        assert queue_state(row, 8) == "parked_by_someone_else"
    job = {"job_id": "spj-649e38a7a82b", "step": "render"}
    assert job_state(job) == "ready"
    assert job_state({**job, "error": "x"}) == "job_error"
    assert job_state({**job, "paused": True}) == "job_paused"
    assert job_state({}) == "no_job"
    for step in STOPPED:
        assert job_state({**job, "step": step}) == "job_stopped"
    print("PARKED_JOBS_FIXTURE=PASS")


def main(mode, raw=""):
    need(mode in ("list", "resume"), "scope")
    ids = request_ids(raw) if mode == "resume" else []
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
    from studio_produce.context import load_request, read_job
    from supabase_pipeline import studio_write_source
    need(g.enabled() and not g.recovery_read_only_active(), "governor_unavailable")

    def say(kind, value):
        print(kind + "=" + json.dumps(value, sort_keys=True), flush=True)

    def rows(where, args=()):
        path = g.database_path()
        need(path.is_file(), "coordination_store_missing")
        with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=5) as db:
            return db.execute("SELECT request_id,state,token,lease_until,consecutive_yields FROM producer_jobs " + where, args).fetchall()

    def queue(rid):
        found = rows("WHERE request_id=?", (rid,))
        return queue_state(found[0][1:] if found else None, g.MAX_CONSECUTIVE_YIELDS)

    if mode == "list":
        found = rows("WHERE state='paused' ORDER BY request_id LIMIT 200")
        for rid, *row in found:
            say("PARKED_JOB", {"request": rid, "queue": queue_state(tuple(row), g.MAX_CONSECUTIVE_YIELDS)})
        return say("PARKED_JOBS_DONE", {"mode": mode, "count": len(found)})

    client = AirtableClient()
    need(studio_write_source(client._settings) == "supabase", "canonical_authority")
    headers = {"X-Pipeline-Secret": os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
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

        resumed = 0
        for rid in ids:
            health()
            job, state = job_state(read_job(load_request(client, rid)) or {}), queue(rid)
            if state != "parked" or job != "ready":
                say("PARKED_JOB", {"request": rid, "queue": state, "job": job, "result": "left_alone"})
                continue
            res = session.post(LOCAL + "/jobs/studio-produce/resume", headers=headers,
                               json={"production_request_record_id": rid}, timeout=90, allow_redirects=False)
            # An unclear answer stops the batch; nothing is sent twice.
            need(res.status_code == 202, "resume_http_unconfirmed")
            value = res.json()
            need(value.get("ok") is True and value.get("accepted") is True, "resume_refused")
            state = queue(rid)
            need(state in ("already_queued", "already_running"), "resume_unverified")
            resumed += 1
            say("PARKED_JOB", {"request": rid, "queue": state, "job": job, "result": "resumed"})
        say("PARKED_JOBS_DONE", {"mode": mode, "count": resumed})


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        selftest()
    else:
        try:
            main(*sys.argv[1:3])
        except Exception as exc:
            reason = str(exc) if isinstance(exc, RuntimeError) and re.fullmatch(r"[a-z0-9_]+", str(exc)) else type(exc).__name__
            print("PARKED_JOBS_BLOCKED=" + reason, flush=True)
            sys.exit(1)
