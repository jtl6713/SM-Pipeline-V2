#!/usr/bin/env python3
"""Read-only exact native R4 local health and bounded Runner log evidence."""
import datetime, importlib.util, json, re, sys
from pathlib import Path
TARGET="rechGrfcR9Q8cgnoJ"
CLAIM="31f5d878-0ac0-5896-9a92-78d4ac4b227b"
MAX=524288
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Deployment Logs\Local Services")
SINCE=datetime.datetime(2026,12,22,12,38,tzinfo=datetime.timezone.utc)
REASONS={"no_eligible_platform_output","isolated_narration_pending_governed_execution_4891","selected_photo_identity_conflict",
 "canonical_render_claim_fenced","canonical_render_trial_unavailable","canonical_render_launch_requires_reconciliation",
 "canonical_render_attach_readback_conflict","canonical_render_payload_readback_conflict","render_claim_marker_unverified",
 "render_claim_lookup_unverified","render_claim_missing","voiceover_missing","voiceover_exceeds_video"}
def helpers():
    p=Path(__file__).with_name("recovery-failed-r4-admission-observe-4874.py")
    spec=importlib.util.spec_from_file_location("observation",p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def stamp(line):
    # Standard Runner log timestamps are native local wall time; use the
    # machine timezone for naive values, never infer a time for an unparsed line.
    m=re.search(r"\b20\d\d-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:[,.]\d+)?(?:Z|[+-]\d\d:\d\d)?",line[:100])
    if not m:return None
    try:return datetime.datetime.fromisoformat(m.group().replace(",",".").replace("Z","+00:00")).astimezone(datetime.timezone.utc)
    except ValueError:return None
def summarize(data):
    counts={k:0 for k in ("ok","skipped","error","deferred","other")}
    target_lines=0;target_known_reasons=set();untimed=0;timed=0
    for line in data.splitlines():
        exact=TARGET in line or CLAIM in line
        r4=re.search(r"\bstage=r4 status=([a-z_]+)",line)
        if not exact and not r4:continue
        t=stamp(line)
        if t is None:untimed+=1;continue
        if t<SINCE:continue
        timed+=1
        if r4:counts[r4.group(1) if r4.group(1) in counts else "other"]+=1
        if exact:
            target_lines+=1
            target_known_reasons.update(x for x in REASONS if x in line)
    return {"timed_matches":timed,"untimed_matches":untimed,"r4_stage_attempts":counts,
            "exact_target_lines":target_lines,"exact_target_reason_enums":sorted(target_known_reasons)}
def read_tail(path):
    if not path.is_file():return {"found":False}
    size=path.stat().st_size
    with path.open("rb") as f:
        f.seek(max(0,size-MAX));b=f.read(MAX)
    if size>MAX:b=b.split(b"\n",1)[-1]
    if not b.endswith(b"\n"):b=b.rsplit(b"\n",1)[0]
    return {"found":True,"bytes":len(b),"truncated":size>MAX,**summarize(b.decode("utf-8","replace"))}
def main():
    import requests, os
    from dotenv import dotenv_values
    h=helpers();health={}
    with requests.Session() as sess:
        sess.trust_env=False
        for kind,url in (("runner","http://127.0.0.1:3350/health"),("renderer","http://127.0.0.1:3333/health")):
            try:
                with sess.get(url,timeout=(5,12),allow_redirects=False,stream=True) as r:
                    meta={"http":r.status_code}
                    if r.status_code==200:
                        data=bytearray()
                        for chunk in r.iter_content(8192):
                            data.extend(chunk)
                            if len(data)>2097152:break
                        meta.update(bytes=len(data))
                        if len(data)>2097152:meta.update(error="response_over_budget")
                        else:meta.update(h.safe_health(json.loads(data),kind))
                    health[kind]=meta
            except (requests.RequestException,ValueError,OSError):health[kind]={"error":"local_health_unavailable"}
    marker=Path(os.environ.get("ProgramData",r"C:\ProgramData"))/"SM-Pipeline-V2-Runner-Supervisor"/"active.json"
    streams=("supervised-runner.log",) if marker.is_file() else ("hidden-pipeline-runner.out.log","hidden-pipeline-runner.err.log")
    report=[read_tail(ROOT/f) for f in streams]
    out={"observed_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"local_health":health,
         "supervisor_active":marker.is_file(),"logs":report,"scope_since":SINCE.isoformat(),
         "supabase_calls":0,"render_requests":0,"health_gets":2}
    print("FAILED4874_LOCAL_R4="+json.dumps(out,separators=(",",":")),flush=True)
def fixture():
    x=summarize("2026-12-22T12:40:00Z stage=r4 status=skipped "+TARGET+" canonical_render_claim_fenced secret\n2026-12-22T12:50:00Z stage=r4 status=ok\n2026-12-22T12:00:00Z stage=r4 status=error\nuntimed "+CLAIM)
    assert x["r4_stage_attempts"]["ok"]==1 and x["r4_stage_attempts"]["error"]==0 and x["exact_target_lines"]==1 and "secret" not in json.dumps(x)
    assert x["exact_target_reason_enums"]==["canonical_render_claim_fenced"] and x["untimed_matches"]==1
    print("FAILED4874_LOCAL_R4_FIXTURE_PASS")
if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:fixture()
    elif sys.argv[1:]==["--observe"]:main()
    else:raise SystemExit("invalid_arguments")
