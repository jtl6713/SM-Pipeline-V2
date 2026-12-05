"""Read retained evidence for one exact completed qualification run; no replay."""
import importlib.util, json, pathlib, re, sys, time

RUN = "46342351828"
OFFSETS = {0, 50, 100, 150, 200}
SOURCE = pathlib.Path(__file__).with_name("issue3096-qualification-failure-readonly.py")
spec = importlib.util.spec_from_file_location("ops_diagnostic", SOURCE)
ops = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ops)
COMMAND = r"""$ErrorActionPreference='Stop';$audit=Join-Path (Get-Location) 'Deployment Logs\Local Services\ops-shell-audit.log';$found=@(Get-Content -LiteralPath $audit -Tail 4000 | ForEach-Object {if($_ -match '^\[[^\]]+\] (\{.*\})$'){try{$entry=$Matches[1] | ConvertFrom-Json;if($entry.event -eq 'start' -and $entry.command.Contains('--run ''46342351828''') -and $entry.command -match '--offset (0|50|100|150|200) '){@{offset=[int]$Matches[1];job_id=$entry.jobId}}}catch{}}});if($found.Count -ne 5){throw 'exact_qualification_jobs_not_unique'};Write-Output ('ISSUE3096_RESULT_JOBS='+(ConvertTo-Json -InputObject @($found) -Compress))"""

def evidence(job, offset, targets):
    assert job.get("status") == "ok", "qualification_job_not_successful"
    assert RUN in job.get("command", "") and f"--offset {offset} " in job["command"], "job_identity_changed"
    frames = re.findall(r"(?m)^ISSUE3096_HISTORICAL_QUALIFICATION=(\{[^\r\n]+\})\s*$", job.get("log", ""))
    assert len(frames) == 1, "qualification_frame_missing_or_ambiguous"
    frame = json.loads(frames[0])
    assert frame["offset"] == offset and frame["schedule_writes"] == frame["provider_publish_writes"] == 0
    expected = {t["record_id"]: t["output"] for t in targets[offset:offset+50]}
    outcomes = frame["outcomes"]
    assert isinstance(outcomes, list) and len(outcomes) <= len(expected)
    assert len({r["record_id"] for r in outcomes}) == len(outcomes)
    for row in outcomes:
        assert expected.get(row["record_id"]) == row["output"] and isinstance(row["qualified"], bool)
        assert re.fullmatch(r"[A-Za-z0-9_]{1,180}", row.get("reason", "")), "unsafe_reason"
        assert all(re.fullmatch(r"[a-f0-9]{64}", h) for h in row.get("sha256", []))
    return {"offset": offset, "checked_at": frame["checked_at"], "outcomes": outcomes}

def selftest():
    targets = [{"record_id": "recAAAAAAAAAAAAAA", "output": 1}]
    frame = {"offset": 0, "checked_at": "2026-11-30T02:40:00Z", "outcomes": [
        {"record_id": "recAAAAAAAAAAAAAA", "output": 1, "qualified": False, "reason": "hold_disable_or_publication"}],
        "schedule_writes": 0, "provider_publish_writes": 0}
    job = {"status": "ok", "command": "--run '"+RUN+"' --offset 0 --qualify", "log": "ISSUE3096_HISTORICAL_QUALIFICATION="+json.dumps(frame)}
    assert len(evidence(job, 0, targets)["outcomes"]) == 1
    for field, value in (("schedule_writes", 1), ("offset", 50)):
        bad = dict(frame); bad[field] = value
        wrong = dict(job); wrong["log"] = "ISSUE3096_HISTORICAL_QUALIFICATION="+json.dumps(bad)
        try: evidence(wrong, 0, targets)
        except AssertionError: pass
        else: raise AssertionError("unsafe_evidence_accepted")
    assert "--qualify" not in COMMAND and RUN in COMMAND
    print("QUALIFICATION_RESULTS_READONLY_SELFTEST=PASS")

def main():
    targets = json.loads(pathlib.Path("repair/manifests/issue3096-historical-backlog-inventory.json").read_text())["targets"]
    assert len(targets) == 235
    start = ops.api("/api/shell", {"command": COMMAND, "confirm": True})
    jid = start.get("job", {}).get("id") or start.get("jobId")
    assert re.fullmatch(r"[a-f0-9-]{36}", jid or ""), "read_admission_unconfirmed"
    for _ in range(40):
        job = ops.api("/api/jobs/"+jid).get("job", {})
        if job.get("status") in ("ok", "failed"): break
        time.sleep(2)
    assert job.get("status") == "ok", "read_job_not_successful"
    frames = re.findall(r"(?m)^ISSUE3096_RESULT_JOBS=(\[[^\r\n]+\])\s*$", job.get("log", ""))
    assert len(frames) == 1
    rows = json.loads(frames[0])
    assert len(rows) == 5 and {r["offset"] for r in rows} == OFFSETS and len({r["job_id"] for r in rows}) == 5
    results = []
    for row in sorted(rows, key=lambda r: r["offset"]):
        assert re.fullmatch(r"[a-f0-9-]{36}", row["job_id"])
        original = ops.api("/api/jobs/"+row["job_id"]).get("job", {})
        assert original.get("id") == row["job_id"]
        results.append(evidence(original, row["offset"], targets))
    print("ISSUE3096_QUALIFICATION_RESULTS="+json.dumps({"run": RUN, "batches": results,
        "qualification_replays": 0, "schedule_writes": 0, "provider_publish_writes": 0}, separators=(",", ":")))

if __name__ == "__main__":
    selftest()
    if "--self-test" not in sys.argv: main()
