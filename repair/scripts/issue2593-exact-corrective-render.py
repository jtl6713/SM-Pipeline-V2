"""One exact already-accepted corrective revision through existing R4/R5 stages."""
import os, re, time, json
from pathlib import Path
import requests
from dotenv import load_dotenv

PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
RENDER="http://127.0.0.1:3333"
RECORD="rec41qXdPgUTOF3p9"
REVISION="95e073e5-08bc-4c4a-a46c-110350012593"
FAILED_REVISION="95e073e5-08bc-4c4a-a46c-110350002593"
FAILED_JOB="job-20261212034558-f393669e-ba67b4e933b65b3d3f997b35373972c2"
OLD_JOB="job-20261122042645-03be763f"

def require(value, reason):
    if not value:
        raise RuntimeError(reason)

def main():
    load_dotenv(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env", override=False)
    require(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url, **kw):
        r=requests.get(url,timeout=25,**kw)
        r.raise_for_status()
        return r.json()
    def one(table,filters):
        rows=get(PROJECT+"/rest/v1/"+table,headers=sb,params={"select":"*","limit":2,**filters})
        require(len(rows)==1,"canonical_identity")
        return rows[0]
    def state():
        o=one("platform_outputs",{"airtable_record_id":"eq."+RECORD})
        m=one("factory_scoped_mix_4324",{"revision_id":"eq."+REVISION})
        marker=(o.get("error_messages") or {}).get("Studio_Scoped_Mix_4324") or {}
        require(o["output_number"]==11035 and o["content_number"]==2146 and m["output_id"]==o["id"]
                and m["output_record_id"]==RECORD and m["previous_job"]==OLD_JOB
                and (m.get("mix") or {}).get("corrective",{}).get("duration_retry_of")==FAILED_REVISION
                and (m.get("mix") or {}).get("corrective",{}).get("failed_job_id")==FAILED_JOB
                and m["mix"]["corrective"]["plan"]["payload"].get("timingMode")=="authoritative"
                and m["mix"]["corrective"]["plan"]["payload"].get("durationIsExplicit") is True
                and m["mix"]["corrective"]["plan"]["payload"].get("durationInFrames")==900
                and marker.get("revision_id")==REVISION and marker.get("corrective") is True
                and o["do_not_publish"] is True and o["auto_publish_enabled"] is False
                and o["publish_status"]=="Not Ready" and not o.get("studio_scheduled_at")
                and not o.get("published_at") and o["publish_hold_source"]=="factory-scoped-mix-4324",
                "exact_revision_or_publication_fence")
        return o,m
    def health():
        h=get(LOCAL+"/health")
        require(h.get("ok") is True and h.get("version")=="2026-12-12-empty-port-start-4498"
                and h.get("studio_concurrent_render_claim_protocol")==1
                and h.get("studio_concurrent_render_trial") is True
                and h.get("studio_write_source")=="supabase"
                and h.get("supabase_pipeline_writes") is True
                and h.get("recovery_read_only") is False and h.get("workload_governor_enabled") is True
                and h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        w=get(LOCAL+"/admin/workload",headers=rh)
        require(w.get("ok") is True and w.get("enabled") is True
                and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False
                and w.get("smv1_maintenance_active") is False,"governor_fence")
    def stage(name,extra):
        require(name in ("r4","r5"),"stage_fence")
        res=requests.post(LOCAL+"/stages/"+name,headers=rh,
            json={"output_record_id":RECORD,"extra":{"max_runs":1,**extra}},timeout=180)
        data=res.json()
        d=data.get("details",{})
        runs=d.get("runs") or [d.get("run") or {}]
        run=runs[0] if len(runs)==1 else {}
        reason=str(run.get("reason") or "none")
        print("CORRECTIVE_STAGE="+json.dumps({"stage":name,"http":res.status_code,"reason":reason if re.fullmatch(r"[a-z0-9_]+",reason) else "unclassified","processed":run.get("processed") is True}),flush=True)
        return run
    o,m=state()
    failed=one("factory_scoped_mix_4324",{"revision_id":"eq."+FAILED_REVISION})
    require(failed["state"]=="superseded" and failed["job_id"]==FAILED_JOB and failed["output_id"]==o["id"]
            and not failed.get("artifact_reservation"),"failed_receipt_fence")
    if m["state"] in ("accepted","claimed"):
        require(o["render_status"]=="Ready for Render" and not o.get("remotion_job_id")
                and not o.get("final_file_url") and not o.get("studio_preview_url"),"launch_fence")
        health()
        stage("r4",{"dry_run":False})
    o,m=state()
    job=m.get("job_id")
    require(m["state"] in ("attached","completed") and job==o.get("remotion_job_id")
            and job not in (OLD_JOB,FAILED_JOB) and re.fullmatch(r"job-[0-9]{14}-[a-f0-9]{8}(?:-[a-f0-9]{32})?",job or ""),"attach_not_verified")
    print("CORRECTIVE_ATTACHED="+job,flush=True)
    for _ in range(24):
        o,m=state()
        require(m.get("job_id")==job and o.get("remotion_job_id")==job,"job_drift")
        if o["render_status"]=="Rendered" and o.get("final_file_url") and m.get("artifact_reservation"):
            print("CORRECTIVE_HARVESTED="+job,flush=True)
            return
        status=get(RENDER+"/status/"+job)
        data=status.get("data") if isinstance(status.get("data"),dict) else status
        require(data.get("jobId")==job,"provider_identity")
        if str(data.get("status","")).lower() in ("completed","complete","done","rendered") and data.get("renderUrl"):
            health()
            # The generic expected_existing_job_id gate only accepts a public
            # status URL. This corrective revision has an exact authenticated
            # loopback keyed binding; native scoped R5 validates that binding,
            # terminal proof and immutable reservation. Do not use legacy gate.
            require(m["state"]=="attached" and m["status_url"]==RENDER+"/status/"+job
                    and (o.get("error_messages") or {}).get("Remotion_Status_URL")==m["status_url"]
                    and o["render_status"]=="Rendering" and not o.get("final_file_url")
                    and not o.get("studio_preview_url"),"exact_scoped_loopback_binding")
            dry=stage("r5",{"dry_run":True})
            if dry.get("dry_run") is True and dry.get("route")=="complete" and dry.get("output_record_id")==RECORD:
                o,m=state()
                if o["render_status"]!="Rendered":
                    require(m["state"]=="attached" and m["job_id"]==job and o.get("remotion_job_id")==job
                            and m["status_url"]==RENDER+"/status/"+job
                            and (o.get("error_messages") or {}).get("Remotion_Status_URL")==m["status_url"],"job_drift")
                    stage("r5",{"dry_run":False})
            o,m=state()
            if o["render_status"]=="Rendered" and o.get("final_file_url") and m.get("artifact_reservation"):
                print("CORRECTIVE_HARVESTED="+job,flush=True)
                return
            raise RuntimeError("harvest_not_verified")
        time.sleep(10)
    print("CORRECTIVE_RENDER_PENDING="+job,flush=True)

if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__
        print("CORRECTIVE_BLOCKED="+reason,flush=True)
        raise SystemExit(1)
