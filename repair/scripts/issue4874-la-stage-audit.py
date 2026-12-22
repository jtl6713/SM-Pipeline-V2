"""Read bounded Ops audit entries for the exact failed LA staging job; no mutations."""
import argparse,json,re
from pathlib import Path
SCOPE="issue4874-la-corrected-video-candidates.py"
COMMIT="8ce4307956a49722943c128c38a4791c0ef947cb"
AFTER="2026-12-22T13:27:00"
BEFORE="2026-12-22T13:31:00"
def evidence(lines):
    entries=[]
    for line in lines:
        match=re.fullmatch(r"\[([^\]]+)\] (\{.*\})",line.strip())
        if not match or not(AFTER<=match.group(1)<BEFORE):continue
        try: entries.append(json.loads(match.group(2)))
        except ValueError: continue
    starts=[x for x in entries if x.get("event")=="start" and SCOPE in x.get("command","") and COMMIT in x.get("command","")]
    if len(starts)!=1: raise RuntimeError("exact_prior_job_not_identified")
    job=starts[0]["jobId"]
    if not re.fullmatch(r"[a-f0-9-]{36}",job):raise RuntimeError("job_id_invalid")
    finish=[x for x in entries if x.get("event")=="finish" and x.get("jobId")==job]
    if len(finish)!=1 or finish[0].get("status") not in ("failed","ok"):raise RuntimeError("exact_prior_job_not_terminal")
    return {"job_id":job,"status":finish[0]["status"],"exit_code":finish[0]["exitCode"],"no_output_writes":True}
def main():
    p=Path.cwd()/"Deployment Logs"/"Local Services"/"ops-shell-audit.log"
    with p.open("rb") as f:
        size=f.seek(0,2);f.seek(max(0,size-2_000_000));raw=f.read(2_000_000)
    print("LA_STAGE_AUDIT="+json.dumps(evidence(raw.decode("utf-8",errors="replace").splitlines()),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");a=p.parse_args()
    if a.self_test:
        job="11111111-2222-3333-4444-555555555555"
        lines=['[2026-12-22T13:28:01.000Z] '+json.dumps({"event":"start","jobId":job,"command":SCOPE+" "+COMMIT}),'[2026-12-22T13:29:01.000Z] '+json.dumps({"event":"finish","jobId":job,"exitCode":1,"status":"failed"})]
        assert evidence(lines)=={"job_id":job,"status":"failed","exit_code":1,"no_output_writes":True}
        try:evidence(lines[:1])
        except RuntimeError:pass
        else: raise AssertionError("ambiguous terminal accepted")
        print("LA_STAGE_AUDIT_SELFTEST_PASS")
    else:main()
