"""Single protected R2 read per exact unresolved handoff. No error text leaves CI."""
import json,os,re,sys,runpy
from urllib.request import Request,urlopen
from urllib.parse import quote
from urllib.error import HTTPError
from pathlib import Path
SOURCE="chicagoshining-studio-api"
SCOPE={"2612":"rec8NSGmpRxgTJxg3","2726":"recJzPmXMsh8v5CK7","2730":"recjuTZF0yTuriG6R","2779":"recMQaDvhT3aRwdrO","2800":"recbEwC9KhJAGptb6","2806":"recdt8DCLLH6VdNVu"}
batch_status=runpy.run_path("repair/scripts/recovery-priority-native-readback-4874.py")["batch_status"]
def classify(error):
    if not isinstance(error,str) or not error:return []
    tags="undefined|not defined|not a function|not editable|invalid|missing|required|not ready|access|draft|duplicate|failed|identity|review|operator|verification|mismatch|schedule|schedule reconciliation|capacity|automatic|authorization|unavailable|provider|exceeded|subrequests|permission|cannot|eligible|stale|revision|destination|not allowed|cannot read|queue|service|not found|request|validation|media|changed|timeout|internal|limit|platform|native|not enabled|photo|approval|selected|reconciliation|facebook|instagram|tiktok|story|voiceover|typeerror|cannot access|before initialization|unexpected|not supported|not valid|insufficient|ready to publish|unsupported|409|400|422|502|403|404|500|503".split("|")
    matches=[t for t in tags if t in error.lower()]
    for f in sorted(Path('apps/studio-api').glob('*.mjs')):
        if ".test." in f.name:continue
        for n,line in enumerate(f.read_text().splitlines(),1):
            if not ('throw ' in line or 'Error(' in line):continue
            for lit in re.findall(r"""["'` ]([^"'`$]{14,180})["'`$]""",line):
                if len(lit.strip())>=14 and lit.strip().lower() in error.lower():
                    matches.append(f.name+"#"+str(n))
    return matches[:16]
def queue_evidence(job,key):
    result=batch_status(job,key)
    if not isinstance(job,dict) or job.get("idea_id")!=key:return result
    # The general observer omits stage names containing digits, notably I4.
    if job.get("stage") in ("awaiting_i4","awaiting_i4_parent"):
        result["stage"]=job["stage"]
    result["request_bound"]=bool(re.fullmatch(r"rec[A-Za-z0-9]{14}",str(job.get("production_request_id") or "")))
    result["revision_bound"]=bool(re.fullmatch(r"[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}",str(job.get("selected_photo_revision") or ""),re.I))
    result["tags"]=classify(job.get("last_error"))
    return result

def main():
    key=SCOPE["2806"]
    for stage in ("awaiting_i4","awaiting_i4_parent","rediscovered"):
        out=queue_evidence({"idea_id":key,"stage":stage,"production_request_id":"rec00000000000001","selected_photo_revision":"12345678-1234-4234-8234-123456789012"},key)
        assert out["stage"]==stage and out["request_bound"] and out["revision_bound"]
        assert "rec00000000000001" not in str(out) and "12345678" not in str(out)
    assert queue_evidence({"idea_id":"wrong"},key)=={"state":"unverified"}

    assert classify("not defined PII")==["not defined"]
    assert len(SCOPE)==6 and len(set(SCOPE.values()))==6
    if "--check" in sys.argv:return
    assert os.environ["GITHUB_REF"]=="refs/heads/main" and os.environ["GITHUB_EVENT_NAME"]=="push"
    account=os.environ["CLOUDFLARE_ACCOUNT_ID"]; token=os.environ["CLOUDFLARE_API_TOKEN"]
    if not re.fullmatch(r"[a-f0-9]{32}",account,re.I) or not token:
        raise ValueError("credential_unavailable")
    root="https://api.cloudflare.com/client/v4/accounts/"+account
    def get(path,read_limit=65536):
        try:
            with urlopen(Request(root+path,headers={"Authorization":"Bearer "+token},method="GET"),timeout=15) as resp:
                data=resp.read(read_limit+1)
                if len(data)>read_limit: raise ValueError("response_too_large")
                return json.loads(data)
        except HTTPError as e: raise ValueError("cloudflare_read_http_"+str(e.code)) from None
    def pin(script,expected):
        raw=get("/workers/scripts/"+script+"/deployments")
        ds=raw.get("result",{}).get("deployments",[])
        vs=ds[0].get("versions",[]) if ds else []
        if len(vs)!=1 or vs[0].get("percentage")!=100 or vs[0].get("version_id")!=expected:
            raise ValueError("active_version_mismatch")

    versions=get("/workers/scripts/"+SOURCE+"/deployments")["result"]["deployments"][0]["versions"]
    assert len(versions)==1 and versions[0]["percentage"]==100
    expected_source=versions[0]["version_id"]
    assert re.fullmatch("[a-f0-9-]{36}",expected_source)
    raw=get("/workers/scripts/"+SOURCE+"/versions/"+expected_source,1048576)
    bs=raw.get("result",{}).get("resources",{}).get("bindings",[])
    bs=[b for b in bs if b.get("name")=="STUDIO_MEDIA" and b.get("type")=="r2_bucket"]
    if len(bs)!=1 or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}",bs[0].get("bucket_name","")):
        raise ValueError("media_binding_mismatch")
    prefix="/r2/buckets/"+bs[0]["bucket_name"]+"/objects/"

    batch={}
    for n,key in SCOPE.items():
        try:job=get(prefix+quote("studio/state/ready-production/v1/jobs/"+key+".json",safe=""),16384)
        except ValueError as e:
            if str(e)!="cloudflare_read_http_404":raise
            batch[n]={"state":"missing"}
            continue
        batch[n]=queue_evidence(job,key)
    pin(SOURCE,expected_source)
    print("EVIDENCE="+json.dumps(batch))
if __name__=="__main__":main()
