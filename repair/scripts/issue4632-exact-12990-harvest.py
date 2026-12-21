"""One exact existing ordinary keyed R5 completion. No render launch, schedule or publication operation."""
import json, os, re, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
import requests
from dotenv import load_dotenv

BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
RENDER="http://127.0.0.1:3333"
NUMBER=12990
RID="recJnqY2m0hdas5PJ"
OID="44631a2d-265a-4438-866f-12de12489534"
CLAIM="19c826c0-e2b3-4773-8063-42c97aae1f17"
JOB="job-20261215200703-cf47dcde-bfbaa2d014a881f67f80549b0d42ff08"
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","review_status",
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
        c=one("studio_render_claims_4403",{"claim_id":"eq."+CLAIM})
        b=o.get("error_messages") or {}
        m=b.get("Studio_R4_Render_Claim_4403") or {}
        require(o.get("output_number")==NUMBER and o.get("content_number")==2474
          and o.get("airtable_record_id")==RID and o.get("platform")=="TikTok" and o.get("studio_output_type")=="Video Draft"
          and o.get("remotion_job_id")==JOB and c.get("output_id")==OID and c.get("job_id")==JOB
          and m.get("claim_id")==CLAIM and m.get("job_id")==JOB
          and c.get("status_url")==RENDER+"/status/"+JOB
          and b.get("Remotion_Status_URL")==c.get("status_url")
          and b.get("Render_Server_URL")==c.get("render_url")
          and c.get("payload")==o.get("remotion_props"),"exact_identity")
        source=c.get("source_snapshot")
        require(isinstance(source,dict) and isinstance(source.get("typed"),dict) and isinstance(source.get("bag"),dict) and all(o.get(k)==v for k,v in source["typed"].items()) and all(b.get(k)==v for k,v in source["bag"].items()),"source_changed")
        sibling=one("studio_render_claims_4403",{"claim_id":"eq.46b8683b-93ca-45de-a1c8-84d7cdb28f25"})
        require(sibling.get("state")=="settled" and (sibling.get("qa_receipt") or {}).get("status")=="technical_verified" and (sibling.get("qa_receipt") or {}).get("preview_bytes_verified") is True,"sibling_technical_qa_missing")
        for k in ("clips","voiceoverUrl","voiceoverText","durationInFrames","watermarkUrl"):
            require(c["payload"].get(k)==sibling["payload"].get(k),"sibling_media_contract_changed")
        # Remain preapproval. Never normalize a legacy scheduling label or date here.
        require(o.get("review_status") in (None,"","Pending Review","Review Sent")
          and o.get("auto_publish_enabled") is not True and not o.get("do_not_publish")
          and not o.get("test_run_id") and not o.get("production_approved_at")
          and not o.get("published_at") and not o.get("platform_post_url")
          and not o.get("studio_scheduled_at") and not o.get("youtube_scheduled_publish_at")
          and not o.get("publish_hold_reason") and not o.get("publish_hold_source")
          and not o.get("publish_asset_url") and not o.get("platform_publish_response")
          and not o.get("platform_publish_response_text"),"publication_or_harvest_fence")
        for k,v in b.items():
            if re.search(r"^(Platform_Post_ID|Platform_Media_ID|Publish_Started_At|Last_Publish_Attempt_At|Studio_Publish_Dispatch_At|Publish_Locked_At|YouTube_Video_ID|YouTube_Upload_ID|Publish_Attempt_Count|Studio_Publish_Dispatch_Count|Studio_Render_Review_Hold_Active|Studio_Render_Review_Hold_ID|Studio_Review_Hold_ID)$",k,re.I):
                require(v in (None,"",0,False,"0","false","null"),"provider_or_hold_fence")
        require(not o.get("scheduled_post_date"),"unexpected_reservation")
        require(o.get("publish_status") in ("Not Ready","Ready to Publish","Not Scheduled","Draft","Pending",None,""),"unexpected_publish_status")
        if o.get("render_status")=="Rendered" and o.get("output_status")=="Ready for Review" and o.get("final_file_url") and o.get("studio_preview_url"):
            require(c.get("state")=="settled" and m.get("state")=="settled","finalized_claim_unverified")
            return o,c,True
        require(o.get("render_status")=="Rendering" and o.get("output_status")=="In Production"
          and c.get("state")=="attached" and m.get("state")=="attached"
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
    reason=dry.get("reason")
    require(dry.get("dry_run") is True and reason=="canonical_terminal_proof_verified"
       and dry.get("status")=="completed" and dry.get("output_record_id")==RID,"terminal_proof_unverified")
    report("dry_run","canonical_terminal_proof_verified")
    current,current_claim,done=state()
    if done: report("already_harvested");return
    require(current==before and current_claim==claim,"canonical_drift_after_preflight")
    health()
    marker=BASE/"issue4632-exact-r5-12990-once.json"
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
