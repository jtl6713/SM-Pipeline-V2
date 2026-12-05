"""Qualification heartbeat and conservative main-branch catch-up gate (no writes)."""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
from urllib.request import Request, urlopen

MAX_AGE_SECONDS = 20 * 60

def timestamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()

def heartbeat(evidence, sha, run, succeeded, now):
    result = {"version": 1, "workflow_run": run, "source_commit": sha,
              "checked_at": datetime.fromtimestamp(now, timezone.utc).isoformat(),
              "state": "unconfirmed", "publication_authorized": False}
    if not isinstance(evidence, dict):
        return result
    try:
        outcomes = evidence["outcomes"]
        selected = evidence["selected"]
        candidates = evidence["candidate_count"]
        writes = evidence["qualification_writes"]
        observed = timestamp(evidence["observed_at"])
        assert evidence["source_commit"] == sha and str(evidence["workflow_run"]) == run
        assert 0 <= now - observed <= 25 * 60
        assert type(selected) is type(candidates) is type(writes) is int
        assert isinstance(outcomes, list) and 0 <= len(outcomes) <= selected <= min(12, candidates) <= 12
        assert 0 <= candidates <= 600
        assert evidence["provider_writes"] == evidence["schedule_writes"] == 0
        assert evidence["publication_authorized"] is False
        assert evidence["output_writes"] == writes
        assert all(isinstance(o, dict) and o.get("qualification_state") in (None, "committed", "unconfirmed") for o in outcomes)
        assert len({o["record_id"] for o in outcomes}) == len(outcomes)
        assert writes == sum(o.get("qualification_state") == "committed" for o in outcomes)
    except (AssertionError, KeyError, TypeError, ValueError, AttributeError, OverflowError):
        return result
    result.update(observed_at=evidence["observed_at"], selected=selected,
                  inspected=len(outcomes), candidates=candidates, qualification_writes=writes)
    if any(o.get("qualification_state") == "unconfirmed" for o in outcomes) or not succeeded:
        return result
    result["state"] = "complete" if len(outcomes) == selected else "partial"
    return result

def catchup_decision(runs, jobs_for, current_id, now):
    # Only the latest actual evidence execution matters. A skipped fallback
    # is not evidence of a successful qualification. Never auto-replay a failed
    # or ambiguous execution; the existing owner must reconcile first.
    for run in runs:
        if run["id"] == current_id or run.get("event") == "pull_request":
            continue
        if run.get("status") != "completed":
            # Another queued run can execute after the current concurrency owner.
            return "other_run_pending"
        jobs = jobs_for(run["id"])
        evidence = [j for j in jobs if j.get("name") == "evidence"]
        if len(evidence) != 1:
            return "prior_execution_unverified"
        job = evidence[0]
        if job.get("conclusion") == "skipped":
            continue
        if job.get("conclusion") != "success" or run.get("conclusion") != "success":
            return "prior_execution_requires_reconciliation"
        age = now - timestamp(job["completed_at"])
        if age < 0:
            return "prior_execution_unverified"
        return "catchup_due" if age >= MAX_AGE_SECONDS else "fresh"
    return "prior_execution_unverified"

def gate():
    repository = os.environ["GITHUB_REPOSITORY"]
    run_id = int(os.environ["GITHUB_RUN_ID"])
    token = os.environ["GH_TOKEN"]
    base = "https://api.github.com/repos/" + repository + "/actions/"
    def get(path):
        with urlopen(Request(base + path, headers={"Authorization": "Bearer " + token,
                     "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}), timeout=20) as response:
            return json.load(response)
    current = get("runs/" + str(run_id))
    runs = get("workflows/" + str(current["workflow_id"]) + "/runs?branch=main&per_page=30")["workflow_runs"]
    def jobs(run):
        return get("runs/" + str(run) + "/jobs?per_page=100")["jobs"]
    try:
        decision = catchup_decision(runs, jobs, run_id, datetime.now(timezone.utc).timestamp())
    except (KeyError, TypeError, ValueError, OSError):
        decision = "prior_execution_unverified"
    print("Qualification catch-up decision:", decision)
    if decision not in ("catchup_due", "fresh", "other_run_pending"):
        print("::warning::Qualification cadence unverified; reconcile previous execution before catch-up")
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
        out.write("admit=" + ("true" if decision == "catchup_due" else "false") + "\n")

def selftest():
    now = timestamp("2026-12-02T04:00:00Z")
    base = dict(source_commit="a"*40, workflow_run="42", observed_at="2026-12-02T03:59:00Z",
                candidate_count=0, selected=0, outcomes=[], qualification_writes=0,
                output_writes=0, provider_writes=0, schedule_writes=0, publication_authorized=False)
    def state(e, ok=True):
        return heartbeat(e, "a"*40, "42", ok, now)["state"]
    assert state(base) == "complete"
    assert state({**base, "candidate_count": 4, "selected": 2}) == "partial"
    assert state({**base, "workflow_run":"43"}) == "unconfirmed"
    assert state(base, False) == "unconfirmed"
    assert state({**base, "candidate_count": 1, "selected": 1, "outcomes":[{"record_id":"x","qualification_state":"unconfirmed"}]}) == "unconfirmed"
    assert state({**base, "candidate_count": 1, "selected": 1, "outcomes":[{"record_id":"x","qualification_state":"committed"}],"qualification_writes":1,"output_writes":1}) == "complete"
    assert state({**base,"observed_at":"2026-12-02T02:00:00Z"}) == "unconfirmed"
    prior = dict(id=41,event="push",status="completed",conclusion="success")
    def decision(conclusion="success", completed="2026-12-02T02:00:00Z", runs=None):
        return catchup_decision(runs or [prior], lambda _: [{"name":"evidence","conclusion":conclusion,"completed_at":completed}],42,now)
    assert decision() == "catchup_due"
    assert decision(completed="2026-12-02T03:40:01Z") == "fresh"
    assert decision(completed="2026-12-02T03:40:00Z") == "catchup_due"
    assert decision("failure") == "prior_execution_requires_reconciliation"
    assert decision("skipped") == "prior_execution_unverified"
    assert decision(runs=[{**prior,"status":"queued"}]) == "other_run_pending"

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--self-test", action="store_true")
    p.add_argument("--gate", action="store_true")
    p.add_argument("--evidence")
    p.add_argument("--output")
    p.add_argument("--succeeded", default="false")
    args = p.parse_args()
    if args.self_test:
        selftest()
    elif args.gate:
        gate()
    else:
        try:
            evidence = json.loads(Path(args.evidence).read_text())
        except (OSError, ValueError):
            evidence = None
        receipt = heartbeat(evidence, os.environ["GITHUB_SHA"], os.environ["GITHUB_RUN_ID"],
                            args.succeeded == "true", datetime.now(timezone.utc).timestamp())
        Path(args.output).write_text(json.dumps(receipt))
        print("Qualification heartbeat:", json.dumps(receipt))
        if receipt["state"] != "complete":
            raise SystemExit("Qualification not complete; reconcile before catch-up")
