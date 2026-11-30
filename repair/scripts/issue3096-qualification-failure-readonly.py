"""Inspect one previously failed qualification job. Never rerun qualification."""
import json, os, re, time
from urllib.request import Request, urlopen

ORIGINAL_RUN = "46340457347"
OFFSET = 0
BASE = "https://ops.chicagoshining.com"
AUDIT_COMMAND = r"""$ErrorActionPreference='Stop';$audit=Join-Path (Get-Location) 'Deployment Logs\Local Services\ops-shell-audit.log';$found=@(Get-Content -LiteralPath $audit -Tail 4000 | ForEach-Object {if($_ -match '^\[[^\]]+\] (\{.*\})$'){try{$entry=$Matches[1] | ConvertFrom-Json;if($entry.event -eq 'start' -and $entry.command.Contains('--run ''46340457347''') -and $entry.command.Contains('--offset 0 ')){$entry.jobId}}catch{}}});if($found.Count -ne 1){throw 'exact_prior_qualification_job_not_unique'};Write-Output ('ISSUE3096_PRIOR_JOB='+$found[0])"""

def api(path, body=None):
    import subprocess
    # Use the same curl transport as the established protected Ops workflows.
    # Never log headers, request bodies, commands, or an arbitrary server response.
    command = ["curl", "--silent", "--show-error", "--max-time", "35", "--request",
               "GET" if body is None else "POST", BASE + path, "--header",
               "Authorization: Bearer " + os.environ["QUALIFICATION_OPS_TOKEN"],
               "--header", "Content-Type: application/json", "--write-out", "\\n%{http_code}"]
    if body is not None:
        command += ["--data-binary", "@-"]
    result = subprocess.run(command, input=None if body is None else json.dumps(body),
                            capture_output=True, text=True, timeout=40)
    assert result.returncode == 0, "ops_transport_unconfirmed_no_replay"
    payload, code = result.stdout.rsplit(chr(10), 1)
    assert code in ("200", "202"), "ops_http_" + code
    return json.loads(payload)

def summarize(job):
    log = job.get("log", "")
    echoed = chr(10)+"$ " + str(job.get("command") or "") + chr(10)+chr(10)
    if job.get("command") and echoed in log:
        log = log.split(echoed, 1)[1]
    # Only exception classes and short token-like reasons are exported. Never raw logs.
    errors = re.findall(r"(?m)^(?:[A-Za-z_][\w.]*\.)?(ValueError|ImportError|ModuleNotFoundError|KeyError|FileNotFoundError|RuntimeError|TypeError|AttributeError|AssertionError|NameError|SyntaxError):\s*([^\r\n]*)", log)
    safe = []
    for cls, message in errors[-8:]:
        reason = message.strip().strip("'\"")
        if cls == "ValueError" and "invalid literal for int() with base 10:" in message:
            safe.append({"class": cls, "reason": "integer_configuration_parse_failed"})
        elif re.fullmatch(r"[A-Za-z_][A-Za-z0-9_ .'-]{0,150}", reason):
            safe.append({"class": cls, "reason": reason})
        else:
            safe.append({"class": cls, "reason": "redacted_message"})
    for known in ("immutable_source_mismatch", "qualification_execution_failed", "exact_prior_qualification_job_not_unique"):
        if known in log:
            safe.append({"class": "PowerShell", "reason": known})
    return {"job_id": job.get("id"), "status": job.get("status"), "exit_code": job.get("exitCode"),
            "original_run": ORIGINAL_RUN, "offset": OFFSET, "errors": safe,
            "qualification_frames": len(re.findall(r"(?m)^ISSUE3096_HISTORICAL_QUALIFICATION=", log)),
            "qualification_replays": 0, "schedule_writes": 0, "provider_publish_writes": 0}

def selftest():
    result = summarize({"log": "KeyError: 'SUPABASE_URL'\nValueError: canonical_runner_unverified\nRuntimeError: https://private.example/?token=secret\n"})
    assert result["errors"] == [{"class": "KeyError", "reason": "SUPABASE_URL"},
        {"class": "ValueError", "reason": "canonical_runner_unverified"},
        {"class": "RuntimeError", "reason": "redacted_message"}]
    assert "secret" not in json.dumps(result)
    assert ORIGINAL_RUN in AUDIT_COMMAND and "--qualify" not in AUDIT_COMMAND
    echoed_command = "throw 'immutable_source_mismatch'"
    fixture = {"command": echoed_command, "log": "header"+chr(10)+"$ "+echoed_command+chr(10)+chr(10)+"KeyError: 'PORT'"}
    assert summarize(fixture)["errors"] == [{"class": "KeyError", "reason": "PORT"}]
    from types import SimpleNamespace
    from unittest.mock import patch
    with patch.dict(os.environ, {"QUALIFICATION_OPS_TOKEN": "fixture-token"}):
        with patch("subprocess.run", return_value=SimpleNamespace(returncode=0, stdout='{"ok":true}'+chr(10)+'200')) as run:
            assert api("/api/catalog") == {"ok": True}
            assert run.call_count == 1
        with patch("subprocess.run", return_value=SimpleNamespace(returncode=0, stdout='{}'+chr(10)+'403')) as run:
            try: api("/api/shell", {"command": AUDIT_COMMAND, "confirm": True})
            except AssertionError as exc: assert str(exc) == "ops_http_403"
            else: raise AssertionError("nonaccepted_diagnostic_admitted")
            assert run.call_count == 1
    print("QUALIFICATION_FAILURE_READONLY_SELFTEST=PASS")

def main():
    # One exact read-only shell admission. Any error or unknown outcome stops; no replay.
    started = api("/api/shell", {"command": AUDIT_COMMAND, "confirm": True})
    jid = started.get("job", {}).get("id") or started.get("jobId")
    assert re.fullmatch(r"[a-f0-9-]{36}", jid or ""), "diagnostic_admission_unconfirmed"
    for _ in range(40):
        job = api("/api/jobs/" + jid).get("job", {})
        if job.get("status") in ("ok", "failed"):
            break
        time.sleep(2)
    assert job.get("status") == "ok", "diagnostic_job_failed_or_unknown"
    matches = re.findall(r"(?m)^ISSUE3096_PRIOR_JOB=([a-f0-9-]{36})\s*$", job.get("log", ""))
    assert len(matches) == 1, "exact_prior_job_identity_unverified"
    original = api("/api/jobs/" + matches[0]).get("job", {})
    assert original.get("id") == matches[0] and ORIGINAL_RUN in original.get("command", ""), "prior_job_mismatch"
    assert original.get("status") == "failed", "prior_job_not_terminal_failed"
    print("ISSUE3096_PRIOR_FAILURE=" + json.dumps(summarize(original)))

if __name__ == "__main__":
    import sys
    selftest()
    if "--self-test" not in sys.argv:
        main()
