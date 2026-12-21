"""Harvest only the two already-attached owner revisions. Never launch a render."""
import json, os, re, time
from pathlib import Path
import requests
from dotenv import load_dotenv

PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
RENDER="http://127.0.0.1:3333"
TARGETS=[
 (11790,"recq0605L8XrZbODp","cf7c8c13-6c65-4b37-a2a1-2f2b40af1179","job-20261213155102-138f5586-1ce049a55af1b8686f09151e8959a873"),
 (11797,"receTWWl1nYV8rB0b","cf7c8c13-6c65-4b37-a2a1-2f2b40af1177","job-20261213154955-f76231dc-7afd7dcc7b3555697f1e611922188d0c")]
def require(value, reason):
    if not value: raise RuntimeError(reason)
def report(number,status,reason=""):
    print("MIX_HARVEST="+json.dumps({"number":number,"status":status,"reason":reason}),flush=True)
def main():
    load_dotenv(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env",override=False)
    require(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,**kw):
        r=requests.get(url,timeout=25,**kw);r.raise_for_status();return r.json()
    def one(table,filters):
        rows=get(PROJECT+"/rest/v1/"+table,headers=sb,params={"select":"*","limit":2,**filters})
        require(isinstance(rows,list) and len(rows)==1,"canonical_identity")
        return rows[0]
    def state(t):
        n,rid,rev,job=t
        o=one("platform_outputs",{"airtable_record_id":"eq."+rid})
        m=one("factory_scoped_mix_4324",{"revision_id":"eq."+rev})
        b=(o.get("error_messages") or {}).get("Studio_Scoped_Mix_4324") or {}
        if isinstance(b,str): b=json.loads(b)
        require(o["output_number"]==n and m["output_id"]==o["id"] and m["output_record_id"]==rid and
          m.get("job_id")==job and o.get("remotion_job_id")==job and b.get("revision_id")==rev and b.get("job_id")==job and
          m.get("state") in ("attached","completed") and
          m.get("mix",{}).get("owner_feedback_recovery",{}).get("schema")=="studio.owner-mix-recovery.1" and
          m["mix"].get("music")==.57 and m["mix"].get("voice")==1.5 and
          not o.get("published_at") and not o.get("platform_post_url"),"exact_identity")
        if o.get("render_status")=="Rendered" and o.get("final_file_url") and o.get("studio_preview_url"):
            return o,m,True
        require(o.get("render_status")=="Rendering" and m["state"]=="attached" and
          m.get("status_url")==RENDER+"/status/"+job and (o.get("error_messages") or {}).get("Remotion_Status_URL")==m["status_url"] and
          o.get("do_not_publish") is True and o.get("auto_publish_enabled") is False and o.get("publish_status")=="Not Ready" and
          o.get("publish_hold_source")=="factory-scoped-mix-4324" and not o.get("studio_scheduled_at") and
          not o.get("scheduled_post_date") and not o.get("youtube_scheduled_publish_at") and
          not o.get("final_file_url") and not o.get("studio_preview_url"),"publication_or_harvest_fence")
        return o,m,False
    def health():
        h=get(LOCAL+"/health")
        require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and
          h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False and
          h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        w=get(LOCAL+"/admin/workload",headers=rh)
        require(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and
          w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False,"governor_fence")
    def stage(t,dry):
        r=requests.post(LOCAL+"/stages/r5",headers=rh,json={"output_record_id":t[1],"extra":{"max_runs":1,"dry_run":dry}},timeout=180)
        data=r.json().get("details",{})
        runs=data.get("runs") or [data.get("run") or {}]
        require(r.ok and len(runs)==1,"r5_response")
        return runs[0]
    for t in TARGETS:
        n,rid,rev,job=t
        try:
            o,m,done=state(t)
            if done: report(n,"already_harvested");continue
            health()
            dry=stage(t,True)
            reason=str(dry.get("reason") or dry.get("route") or "unclassified")
            reason=reason if re.fullmatch(r"[a-z_]+",reason) else "unclassified"
            report(n,"dry_run",reason)
            if not (dry.get("dry_run") is True and dry.get("route")=="complete" and dry.get("output_record_id")==rid):
                report(n,"not_ready",reason);continue
            o,m,done=state(t)
            if done: report(n,"already_harvested");continue
            health()
            result=stage(t,False)
            o,m,done=state(t)
            reason=str(result.get("reason") or result.get("route") or "unclassified")
            report(n,"harvested" if done else "not_finalized",reason if re.fullmatch(r"[a-z_]+",reason) else "unclassified")
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__
            report(n,"blocked",reason)
if __name__=="__main__": main()
