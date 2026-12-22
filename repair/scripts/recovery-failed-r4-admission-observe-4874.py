#!/usr/bin/env python3
"""One-shot exact #4874 native R4 admission observation; no Supabase/provider calls."""
import json, os, re, sys, time
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError
from urllib.parse import quote
SOURCE="chicagoshining-studio-api"
VERSION="c08b4b71-ddac-4446-963c-23d0086d3243"
OUTPUT="rechGrfcR9Q8cgnoJ"
KNOWN={"render_refill_coalesced","render_refill_unverified","render_refill_lease_unavailable",
 "render_refill_governed_pause","render_capacity_unavailable","capacity_invalid_or_zero",
 "runner_health_contract_rejected","renderer_health_contract_rejected","renderer_capacity_zero",
 "runner_health_timeout","renderer_health_timeout","runner_health_transport","renderer_health_transport",
 "runner_health_invalid_json","renderer_health_invalid_json","runner_health_unconfigured",
 "windows_outage_paused","no_candidates","remotion_slot_busy","shared_render_hold",
 "r4_preflight_read_failed","r4_ready_patch_failed","r4_start_failed","r4_launch_not_confirmed",
 "no_render_started","started_head"}
def safe_reason(x):
    if x is None:return None
    if isinstance(x,str) and (x in KNOWN or re.fullmatch(r"(?:runner|renderer)_health_http_[1-5][0-9]{2}",x)):return x
    return "other_reason"
def event_receipts(text):
    # Wrangler emits concatenated multiline JSON events. Raw events never enter
    # stdout/artifacts, and arbitrary fields/messages are not retained.
    dec=json.JSONDecoder(); pos=0; findings=[]
    while pos<len(text):
        start=text.find("{",pos)
        if start<0:break
        try:e,end=dec.raw_decode(text,start);pos=end
        except ValueError:pos=start+1;continue
        if not isinstance(e,dict):continue
        for log in e.get("logs",[]):
            if not isinstance(log,dict):continue
            parts=log.get("message")
            if not isinstance(parts,list) or not parts or not isinstance(parts[0],str):continue
            if parts[0]=="4403 minute render refill deferred":
                findings.append({"reason":"deferred","admitted_count":0});continue
            if parts[0]!="4403 minute render refill" or len(parts)!=2:continue
            try:r=json.loads(parts[1]) if isinstance(parts[1],str) else parts[1]
            except (ValueError,TypeError):continue
            if not isinstance(r,dict):continue
            n=r.get("admitted_count")
            if type(n) is not int or not 0<=n<=3:continue
            findings.append({"reason":safe_reason(r.get("reason")),"capacity_reason":safe_reason(r.get("capacity_reason")),"refill_stop":safe_reason(r.get("refill_stop")),"admitted_count":n})
    return findings[:10]
def safe_health(data,kind):
    if not isinstance(data,dict):return {"contract_verified":False}
    if kind=="runner":
        expected={"ok":True,"studio_concurrent_render_trial":True,"studio_concurrent_render_claim_protocol":1,
        "studio_write_source":"supabase","studio_phase6_write_source":"supabase",
        "studio_runner_output_read_source":"supabase","studio_runner_content_read_source":"supabase",
        "supabase_pipeline_writes":True,"workload_governor_enabled":True,"recovery_read_only":False,
        "recovery_producer_only_enabled":False}
        bad=[k for k,v in expected.items() if type(data.get(k))!=type(v) or data[k]!=v]
        return {"contract_verified":not bad,"mismatched_fields":bad}
    c=data.get("remotionExecutionCapacity"); c=c if isinstance(c,dict) else {}
    fence=data.get("admissionFence");fence=fence if isinstance(fence,dict) else {}
    configured=c.get("configured");reserved=c.get("reserved");avail=c.get("available")
    good=(data.get("ok") is True and fence.get("admissionClosed") is False and c.get("version")==1 and
          c.get("enabled") is True and type(configured) is int and configured in (2,3) and
          data.get("remotionMaxConcurrent")==configured and type(reserved) is int and 0<=reserved<=configured and
          type(avail) is int and 0<=avail<=configured-reserved and
          (c.get("exclusive") is False or c.get("exclusive") is True and avail==0))
    return {"contract_verified":good,"available":avail if good else None,"configured":configured if good else None}
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):return None
OPENER=build_opener(NoRedirect)
def bounded(url,headers,limit):
    try:
        with OPENER.open(Request(url,headers=headers,method="GET"),timeout=15) as r:
            b=r.read(limit+1)
            if len(b)>limit:return {"error":"response_over_budget","bytes_at_least":limit+1},None
            return {"http":r.status,"bytes":len(b)},b
    except HTTPError as e:return {"http":e.code},None
    except (URLError,TimeoutError,OSError):return {"error":"transport_or_timeout"},None
def main(raw_tail):
    acc=os.environ["CLOUDFLARE_ACCOUNT_ID"];tok=os.environ["CLOUDFLARE_API_TOKEN"]
    if not re.fullmatch(r"[a-f0-9]{32}",acc,re.I) or not tok:raise ValueError("credential_unavailable")
    root="https://api.cloudflare.com/client/v4/accounts/"+acc
    auth={"Authorization":"Bearer "+tok}
    def get_json(path,limit=1048576):
        meta,b=bounded(root+path,auth,limit)
        if b is None:raise ValueError("cloudflare_read_unverified")
        return json.loads(b)
    def pin():
        d=get_json("/workers/scripts/"+SOURCE+"/deployments",65536)
        vs=d.get("result",{}).get("deployments",[{}])[0].get("versions",[])
        if len(vs)!=1 or vs[0].get("percentage")!=100 or vs[0].get("version_id")!=VERSION:
            raise ValueError("source_pin_changed")
    pin()
    raw=get_json("/workers/scripts/"+SOURCE+"/versions/"+VERSION)
    bs=[b for b in raw.get("result",{}).get("resources",{}).get("bindings",[]) if b.get("name")=="STUDIO_MEDIA" and b.get("type")=="r2_bucket"]
    if len(bs)!=1 or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}",bs[0].get("bucket_name","")):raise ValueError("binding_mismatch")
    prefix=root+"/r2/buckets/"+bs[0]["bucket_name"]+"/objects/"
    meta,lease=bounded(prefix+quote("studio/state/render-refill-v1.json",safe=""),auth,4096)
    leased={"read":meta}
    if lease:
        v=json.loads(lease);expiry=v.get("expires_at")
        leased["active"]=type(expiry) is int and expiry>int(time.time()*1000)
    m,cursor=bounded(prefix+quote("ops/r4-skip-cursor-v1",safe=""),auth,512)
    cursor_info={"read":m,"points_to_target":cursor is not None and cursor.decode("utf-8","replace").strip()==OUTPUT}
    # Read the same public health contracts as the deployed Worker, once each,
    # capped at 2 MiB; return only protocol booleans and transfer sizes.
    health={}
    for kind,url in (("runner","https://pipeline.chicagoshining.com/health"),("renderer","https://render.chicagoshining.com/health")):
        md,body=bounded(url,{"Accept":"application/json","Cache-Control":"no-cache"},2097152)
        try:report=safe_health(json.loads(body),kind) if body is not None else {}
        except ValueError:report={"contract_verified":False,"parse_error":True}
        health[kind]={**md,**report}
    p=Path(raw_tail)
    if p.exists() and p.stat().st_size>8388608:raise ValueError("tail_budget_exceeded")
    receipts=event_receipts(p.read_text(encoding="utf-8",errors="replace")) if p.exists() else []
    pin()
    out={"source_version":VERSION,"observed_at":int(time.time()*1000),"lease":leased,"cursor":cursor_info,
         "health":health,"natural_receipts":receipts,"supabase_calls":0,"forced_ticks":0,"render_requests":0}
    Path("failed-r4-admission-observation-4874.json").write_text(json.dumps(out,separators=(",",":")))
    print("FAILED4874_R4_OBSERVATION="+json.dumps(out,separators=(",",":")),flush=True)
def fixture():
    e={"logs":[{"message":["4403 minute render refill",json.dumps({"admitted_count":0,"reason":"render_capacity_unavailable","capacity_reason":"runner_health_contract_rejected","secret":"never retained"})]},
               {"message":["4403 minute render refill",json.dumps({"admitted_count":1,"reason":"arbitrary secret"})]},
               {"message":["irrelevant","sensitive"]}]}
    a=event_receipts("prefix\n"+json.dumps(e,indent=2))
    assert a[0]=={"reason":"render_capacity_unavailable","capacity_reason":"runner_health_contract_rejected","refill_stop":None,"admitted_count":0}
    assert a[1]["reason"]=="other_reason" and "secret" not in json.dumps(a)
    assert safe_health({}, "runner")["contract_verified"] is False
    assert safe_health({"ok":True,"admissionFence":{"admissionClosed":False},"remotionMaxConcurrent":2,"remotionExecutionCapacity":{"version":1,"enabled":True,"configured":2,"reserved":1,"available":1,"exclusive":False}},"renderer")["available"]==1
    print("FAILED4874_R4_OBSERVATION_FIXTURE_PASS")
if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:fixture()
    elif sys.argv[1:]==["--observe","/tmp/failed4874-r4-tail.json"]:main(sys.argv[2])
    else:raise SystemExit("invalid_arguments")
