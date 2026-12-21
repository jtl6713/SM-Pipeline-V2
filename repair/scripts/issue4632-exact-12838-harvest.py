"""One exact existing ordinary keyed R5 completion. No render launch, schedule or publication operation."""
import json, os, re, sys, time
from datetime import datetime, timezone, timedelta
from pathlib import Path
import requests
from dotenv import load_dotenv

BASE=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
RENDER="http://127.0.0.1:3333"
NUMBER=12838
RID="recoeFKi6nCDfhzty"
OID="0ef706df-d6f5-4211-af79-2435162789d2"
CLAIM="9322a497-19a9-4b41-819d-72282a5443d3"
JOB="job-20261216215349-01be9a3a-4b288429a774289228121e793383e59c"
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status",
    "scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at",
    "published_at","production_approved_at","platform_post_url","publish_asset_url",
    "publish_retry_eligible","platform_publish_response","platform_publish_response_text",
    "publish_hold_reason","publish_hold_source")
def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def report(status,reason=""):
    print("EXACT_R5_4632="+json.dumps({"output":NUMBER,"status":status,"reason":reason}),flush=True)
def fields(row):
    return {k:row.get(k) for k in PRESERVE}
def main():
    load_dotenv(BASE/".env",override=False)
    require(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,**kw):
        with requests.Session() as session:
            session.trust_env=False
            r=session.get(url,timeout=25,allow_redirects=False,**kw);r.raise_for_status();return r.json()
    def one(table,filters):
        rows=get(PROJECT+"/rest/v1/"+table,headers=sb,params={"select":"*","limit":2,**filters})
        require(isinstance(rows,list) and len(rows)==1,"canonical_identity")
        return rows[0]
    def state():
        o=one("platform_outputs",{"id":"eq."+OID})
        c=one("studio_4632_king_tides_retry_audit",{"output_id":"eq."+OID})
        b=o.get("error_messages") or {}
        m=b.get("Studio_Selected_Photo_Render_Claim") or {}
        prev=c["previous_output"]
        old=(prev.get("error_messages") or {}).get("Studio_Selected_Photo_Render_Claim") or {}
        require(o.get("output_number")==NUMBER and o.get("airtable_record_id")==RID
            and c.get("new_claim_id")==CLAIM and prev.get("remotion_job_id")=="job-20261214035703-e29a1b79-43e9e135b96ec5135b7f75893027a23c"
            and o.get("remotion_job_id")==JOB and m.get("claim_id")==CLAIM and m.get("job_id")==JOB
            and m.get("identity")==old.get("identity") and m.get("state")=="attached"
            and m.get("status_url")==RENDER+"/status/"+JOB and b.get("Remotion_Status_URL")==m.get("status_url")
            and o.get("render_clip_list")==prev.get("render_clip_list")
            and o.get("content_item_id")==prev.get("content_item_id"),"exact_identity")
        require(o.get("review_status") in (None,"","Pending Review","Review Sent")
          and o.get("auto_publish_enabled") is not True and not o.get("do_not_publish")
          and not o.get("test_run_id") and not o.get("production_approved_at")
          and not o.get("published_at") and not o.get("platform_post_url")
          and not o.get("studio_scheduled_at") and not o.get("youtube_scheduled_publish_at")
          and not o.get("publish_hold_reason") and not o.get("publish_hold_source")
          and not o.get("publish_asset_url") and not o.get("platform_publish_response")
          and not o.get("platform_publish_response_text") and not o.get("scheduled_post_date")
          and o.get("publish_status")=="Not Ready","publication_or_harvest_fence")
        for k,v in b.items():
            if re.search(r"^(Platform_Post_ID|Platform_Media_ID|Publish_Started_At|Last_Publish_Attempt_At|Studio_Publish_Dispatch_At|Publish_Locked_At|YouTube_Video_ID|YouTube_Upload_ID|Publish_Attempt_Count|Studio_Publish_Dispatch_Count|Studio_Render_Review_Hold_Active|Studio_Render_Review_Hold_ID|Studio_Review_Hold_ID)$",k,re.I):
                require(v in (None,"",0,False,"0","false","null"),"provider_or_hold_fence")
        if o.get("render_status")=="Rendered" and o.get("output_status")=="Ready for Review" and o.get("final_file_url") and o.get("studio_preview_url"):
            media=b.get("Studio_Media_Contract_Receipt_JSON")
            if isinstance(media,str):media=json.loads(media)
            proof=media["renderer_terminal_proof"]; enc=media["encoded"]
            require(proof["status"]=="completed" and proof["job_id"]==JOB and proof["claim_id"]==CLAIM
                and (enc["width"],enc["height"],enc["encoded_frames"],enc["audio_streams"])==(1080,1920,1503,1)
                and media["preview_url"]==o["studio_preview_url"] and o["final_file_storage_status"]=="Uploaded","finalized_media_unverified")
            return o,c,True
        require(o.get("render_status")=="Rendering" and o.get("output_status")=="In Production"
          and not o.get("final_file_url") and not o.get("studio_preview_url"),"not_exact_attached_output")
        return o,c,False
    def health():
        h=get(LOCAL+"/health")
        require(h.get("ok") is True and h.get("studio_write_source")=="supabase"
          and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True
          and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False
          and h.get("studio_concurrent_render_trial") is True and h.get("studio_concurrent_render_claim_protocol")==1
          and h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        w=get(LOCAL+"/admin/workload",headers=rh)
        require(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed"
          and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False
          and w.get("active_resource_slots",{}).get("r5_harvest",0)==0,"governor_fence")
    def stage(dry):
        with requests.Session() as session:
            session.trust_env=False
            r=session.post(LOCAL+"/stages/r5",headers=rh,json={"output_record_id":RID,
              "extra":{"max_runs":1,"dry_run":dry,"expected_existing_job_id":JOB}},timeout=420,allow_redirects=False)
        runs=r.json().get("details",{}).get("runs",[])
        require(r.ok and isinstance(runs,list) and len(runs)==1,"r5_response")
        return runs[0]
    before,claim,done=state()
    if done: report("already_harvested");return
    health()
    dry=stage(True)
    # For selected-photo claims the installed R5 returns the complete route
    # only after verifying the exact keyed terminal proof. No generic poll or rerender.
    require(dry.get("dry_run") is True and not dry.get("reason") and dry.get("route")=="complete"
       and dry.get("remotion_status")=="completed" and dry.get("output_record_id")==RID,"terminal_proof_unverified")
    report("dry_run","canonical_terminal_proof_verified")
    current,current_claim,done=state()
    if done: report("already_harvested");return
    require(current==before and current_claim==claim,"canonical_drift_after_preflight")
    health()
    marker=BASE/"issue4632-exact-r5-12838-once.json"
    require(not marker.exists(),"prior_exact_attempt_requires_reconciliation")
    with marker.open("x",encoding="utf-8") as f:
        json.dump({"output":NUMBER,"job":JOB,"at":datetime.now(timezone.utc).isoformat()},f)
        f.flush();os.fsync(f.fileno())
    result=stage(False)
    after,after_claim,done=state()
    require(fields(after)==fields(before),"publication_fields_changed")
    if not done:
        reason=str(result.get("reason") or "unclassified")
        report("not_finalized",reason if re.fullmatch(r"[a-z_0-9]+",reason) else "unclassified")
        sys.exit(1)
    report("harvested","same_job_publication_fields_preserved")
if __name__=="__main__":
    try: main()
    except Exception as exc:
        reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_0-9]+",str(exc)) else type(exc).__name__
        report("blocked",reason);sys.exit(1)
