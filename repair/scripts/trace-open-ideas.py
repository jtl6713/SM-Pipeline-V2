"""Bounded protected reads for handoffs and their replay fences. No error text leaves CI."""
import json,os,re,sys,runpy
from urllib.request import Request,urlopen
from urllib.parse import quote
from urllib.error import HTTPError
from pathlib import Path
SOURCE="chicagoshining-studio-api"
# Exact original seven and five unresolved, separately tracked families. No list.
SCOPE={"2612":"rec8NSGmpRxgTJxg3","2726":"recJzPmXMsh8v5CK7","2730":"recjuTZF0yTuriG6R","2731":"recIV4WRgXrVMDYlt","2732":"rece9O5Xsnyxf00xr","2734":"recaqxmhGEcRY2RBw","2736":"reczGgyAGWBYU8twq","2771":"recaLiomwDRC2CUhu","2794":"recnWmPeJG9nIE5nG","2800":"recbEwC9KhJAGptb6","2806":"recdt8DCLLH6VdNVu","2810":"reclWRgrGRtczbdia"}
EXPECTED_REQUESTS={"2612":"recmwY7jYYQ2284eC","2726":"recI6K8qaiHA7e6VU","2730":"recZpCyI1d6oVWFxQ","2731":"recquOnbdLBmq8xQm","2732":"recuhWyU87N7adsoh","2734":"rec3hyPPD130IQbqE","2736":"recKSOGHbVaWpSsb8","2771":"rec52Aulk3HJegJCU","2794":"recGRguoq1bpdSPL4"}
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
def queue_evidence(job,key,expected_request=None):
    result=batch_status(job,key)
    if not isinstance(job,dict) or job.get("idea_id")!=key:return result
    # The general observer omits stage names containing digits, notably I4.
    if job.get("stage") in ("awaiting_i4","awaiting_i4_parent"):
        result["stage"]=job["stage"]
    result["request_bound"]=bool(re.fullmatch(r"rec[A-Za-z0-9]{14}",str(job.get("production_request_id") or "")))
    result["revision_bound"]=bool(re.fullmatch(r"[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}",str(job.get("selected_photo_revision") or ""),re.I))
    if expected_request is not None:
        result["original_request_match"]=job.get("production_request_id")==expected_request
    stamp=job.get("updated_at")
    if isinstance(stamp,str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z",stamp):
        result["updated_at"]=stamp
    # Route identifiers are never emitted. Only count distinct, bounded strings
    # from the existing plan monitor; absent/malformed evidence stays unknown.
    for field in ("missing_output_routes","pending_output_routes"):
        values=job.get(field)
        if isinstance(values,list) and len(values)<=100 and all(isinstance(v,str) and 0<len(v)<=200 for v in values):
            if len(values)==len(set(values)):
                result[field+"_count"]=len(values)
    # An inventory can have every row while work is still pending. No
    # counter or empty list is proof of QA or visible Factory delivery.
    expected=job.get("expected_output_count")
    actual=job.get("output_count")
    if result.get("original_request_match") and type(expected) is int and type(actual) is int and 0<expected<=100 and 0<=actual<=100:
        result["row_count_matches_plan"]=actual==expected
        if "pending_output_routes_count" in result and "missing_output_routes_count" in result:
            result["unresolved_routes_reported"]=bool(result["pending_output_routes_count"] or result["missing_output_routes_count"])
    # #5350 separates unchanged confirmed parentless observations from
    # actual attempts. Keep that bounded numeric evidence distinct.
    count=job.get("consecutive_parent_wait_observations")
    if type(count) is int and 0<=count<=1000:
        result["parent_wait_observation_count"]=count
    if job.get("last_error") in {"stamp_4874_"+v for v in ("owner","already_reserved","idea","request","snapshot","plan","canonical_owner","destinations_or_parent","lease","concurrent","handoff_unconfirmed","preflight")}:
        result["stamp_check"]=job["last_error"]
    deadline=job.get("next_attempt_ms")
    if type(deadline) is int and 0<deadline<10**13:
        from datetime import datetime,timezone
        result["eligible_utc"]=datetime.fromtimestamp(deadline/1000,timezone.utc).isoformat()
    if job.get("stage")=="awaiting_i4_parent":
        result["unspent_observation"]=job.get("last_error")=="I4 Content Item not yet committed; existing Submitted request preserved"
    result["tags"]=classify(job.get("last_error"))
    failure=str(job.get("last_error") or "").lower()
    if failure:
        result["routing_flags"]=[x for x in ("fanout","finalization","ownership","bridge","parity","superseded","committed","recovery","parent","partial","linked","held","conflict","readback","budget","variant","plan","output") if x in failure]
    if job.get("completed_reason") in ("no_longer_eligible","promoted_request_unverified","submitted_photo_owner_unverified","submitted_photo_hold_or_revision"):
        result["stop"]=job["completed_reason"]
    return result

def main():
    key=SCOPE["2806"]
    for stage in ("awaiting_i4","awaiting_i4_parent","rediscovered"):
        out=queue_evidence({"idea_id":key,"stage":stage,"production_request_id":"rec00000000000001","selected_photo_revision":"12345678-1234-4234-8234-123456789012"},key)
        assert out["stage"]==stage and out["request_bound"] and out["revision_bound"]
        assert "rec00000000000001" not in str(out) and "12345678" not in str(out)
    assert queue_evidence({"idea_id":"wrong"},key)=={"state":"unverified"}

    assert classify("not defined PII")==["not defined"]
    assert len(SCOPE)==12 and len(set(SCOPE.values()))==12
    assert set(EXPECTED_REQUESTS)<=set(SCOPE)
    original="rec00000000000001"
    fixture={"idea_id":key,"status":"awaiting_review","stage":"production_render_qa",
             "production_request_id":original,"output_count":3,"expected_output_count":4,
             "missing_output_routes":["private route"],"pending_output_routes":["private second route"],
             "updated_at":"2026-12-21T03:00:00.000Z"}
    out=queue_evidence(fixture,key,original)
    assert out["original_request_match"] and out["output_count"]==3 and out["expected_output_count"]==4
    assert out["missing_output_routes_count"]==1 and out["pending_output_routes_count"]==1
    assert out["updated_at"]==fixture["updated_at"] and "private" not in str(out) and original not in str(out)
    assert not out["row_count_matches_plan"] and out["unresolved_routes_reported"]
    full=dict(fixture,output_count=4,missing_output_routes=[])
    observed=queue_evidence(full,key,original)
    assert observed["row_count_matches_plan"] and observed["unresolved_routes_reported"]
    assert "unresolved_routes_reported" not in queue_evidence(dict(full,pending_output_routes=None),key,original)
    assert "row_count_matches_plan" not in queue_evidence(full,key,"different")
    fixture["consecutive_parent_wait_observations"]=2
    assert queue_evidence(fixture,key,original)["parent_wait_observation_count"]==2
    for invalid in (True,-1,1001,"2"):
        fixture["consecutive_parent_wait_observations"]=invalid
        assert "parent_wait_observation_count" not in queue_evidence(fixture,key,original)
    fixture["missing_output_routes"]=["duplicate","duplicate"]
    fixture["pending_output_routes"]=[{"private":"object"}]
    out=queue_evidence(fixture,key,"rec00000000000002")
    assert not out["original_request_match"] and "missing_output_routes_count" not in out and "pending_output_routes_count" not in out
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
    # Follow-up to the reviewed two submissions and the first live six-route generation.
    for n,key in {"2726":SCOPE["2726"],"2730":SCOPE["2730"],"2820":"recOgqbYHuqGQJt0f"}.items():
        try:job=get(prefix+quote("studio/state/ready-production/v1/jobs/"+key+".json",safe=""),16384)
        except ValueError as e:
            if str(e)!="cloudflare_read_http_404":raise
            batch[n]={"state":"missing"}
            continue
        batch[n]=queue_evidence(job,key,"recMfHh7Mti4htWBx" if n=="2820" else EXPECTED_REQUESTS.get(n))
        batch[n]["acceptance_rechecked"]=job.get("committed_acceptance_rechecked") is True
        batch[n]["selection_rechecked"]=job.get("committed_selection_rechecked") is True
        batch[n]["owned"]=bool(job.get("owner"))
        batch[n]["committed_stage"]=job.get("stage")=="awaiting_i4"
        marker={"2726":"spj-c0c373598ab1","2730":"spj-6a93f0452f05"}.get(n)
        if marker:
            try:
                receipt=get(prefix+quote("recovery/4874/submitted-stamp/"+marker+".json",safe=""),16384)
                batch[n]["fenced"]=True
                batch[n]["receipt_matches"]=isinstance(receipt,dict) and receipt.get("idea")==key and receipt.get("job")==marker and receipt.get("request")==EXPECTED_REQUESTS[n]
            except ValueError as e:
                if str(e)!="cloudflare_read_http_404":raise
                batch[n]["fenced"]=False
    pin(SOURCE,expected_source)
    print("TRACE_SOURCE_VERSION="+expected_source)
    print("EVIDENCE="+json.dumps(batch))
if __name__=="__main__":main()
