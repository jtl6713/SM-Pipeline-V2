"""Read one terminal Ops deployment receipt; do not deploy or expose its log."""
import importlib.util
import json
import re
import sys
from pathlib import Path
JOB = "98c3d7e5-1b25-48b1-9523-9c5ebc996861"
SPEC = importlib.util.spec_from_file_location("exact_receipt", Path(__file__).with_name("verify-runner-deployment-receipt.py"))
verifier = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(verifier)

def observed_commit(payload):
    job = payload.get("job") or {}
    if not isinstance(job.get("log"), str):
        raise ValueError("receipt_log_missing")
    lines = [line.strip() for line in verifier.ANSI.sub("", job["log"]).splitlines()]
    markers = [i for i, line in enumerate(lines) if line == verifier.PASS]
    if len(markers) != 1:
        raise ValueError("controlled_pass_unverified")
    commits = [m.group(1) for line in lines[markers[0]+1:]
               if (m := re.fullmatch(r"Commit:\s+([0-9a-f]{40})", line))]
    if len(commits) != 1:
        raise ValueError("actual_commit_unverified")
    result = verifier.verify_receipt(payload, JOB, commits[0])
    return result["deployed_commit"]

def fixture():
    commit = "a"*40
    receipt = {"ok": True, "job": {"id":JOB,"action":"deploy","service":"pipeline-runner",
        "status":"ok","exitCode":0,"log":verifier.PASS+"\nCommit: "+commit}}
    assert observed_commit(receipt)==commit
    for bad in ({"ok":False,"job":receipt["job"]},
                {"ok":True,"job":{**receipt["job"],"id":"wrong"}},
                {"ok":True,"job":{**receipt["job"],"log":receipt["job"]["log"]+"\nCommit: "+"b"*40}}):
        try: observed_commit(bad)
        except ValueError: pass
        else: raise AssertionError("unsafe receipt accepted")
    print("READ_ONLY_RECEIPT_FIXTURE_PASS")

if __name__ == "__main__":
    if sys.argv[1:]==["--self-test"]:
        fixture()
    else:
        try: print(observed_commit(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))))
        except (ValueError,OSError,KeyError,TypeError) as exc:
            raise SystemExit("actual_deployed_commit_unverified") from None
