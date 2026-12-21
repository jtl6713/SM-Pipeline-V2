"""One governed continuation of original 13017 harvest after prior pre-reservation failure. No R4, TTS, claim reset or publishing."""
import hashlib, json, os, re, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
BASE=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
RENDER="http://127.0.0.1:3333"
NUMBER=13017
RID="rec6NGQg3qr4aB4XP"
OID="f4d5f018-4ba5-47fe-a376-3bb8f5de3b02"
CLAIM="ced658f1-5df5-4b75-940c-39b57acc3080"
JOB="job-20261214192739-3c96d467-8b3a4e59bfe942439a23eb7e32a6f8fe"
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
def prior_intent(marker):
    require(marker.is_file(),"prior_exact_attempt_missing")
    raw=marker.read_bytes()
    require(len(raw)<=4096,"prior_intent_invalid")
    row=json.loads(raw)
    require(row.get("output")==NUMBER and row.get("job")==JOB
            and isinstance(row.get("at"),str),"prior_intent_invalid")
    stamp=datetime.fromisoformat(row["at"].replace("Z","+00:00"))
    require(stamp.tzinfo is not None and stamp<datetime.now(timezone.utc)-timedelta(minutes=30),"prior_attempt_not_quiescent")
    return hashlib.sha256(raw).hexdigest()

def no_prior_reservation(o,c):
    require(c.get("artifact_reservation") is None and c.get("terminal_proof") is None
            and c.get("qa_receipt") is None and not o.get("final_file_storage_status")
            and not (o.get("error_messages") or {}).get("Final_File_ID"),"prior_artifact_attempt_requires_reconciliation")

def failure_reason(exc):
    # Only the installed validator's bounded, static integrity messages.
    message=str(exc)
    if type(exc).__name__=="MediaContractError" and re.fullmatch(r"Studio encoded media integrity guard: [A-Za-z0-9 .:+/-]{1,140}",message):
        return message.split(": ",1)[1]
    return message if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_0-9]+",message) else type(exc).__name__

def selftest():
    error=type("MediaContractError",(RuntimeError,),{})
    assert failure_reason(error("Studio encoded media integrity guard: encoded duration 5s differs from planned 4.9s"))=="encoded duration 5s differs from planned 4.9s"
    assert failure_reason(error("secret=abc"))=="MediaContractError"
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        f=Path(td)/"old.json"
        f.write_text(json.dumps({"output":NUMBER,"job":JOB,"at":"2026-12-14T22:36:00Z"}))
        assert len(prior_intent(f))==64
        f.write_text(json.dumps({"output":NUMBER,"job":"other","at":"2026-12-14T22:36:00Z"}))
        try: prior_intent(f)
        except RuntimeError: pass
        else: raise AssertionError("wrong prior job")
    no_prior_reservation({}, {})
    for o,c in (({"final_file_storage_status":"Uploading"},{}),({},{"artifact_reservation":{"drive_id":"old"}}),({},{"terminal_proof":{}}),({"error_messages":{"Final_File_ID":"old"}},{})):
        try: no_prior_reservation(o,c)
        except RuntimeError: pass
        else: raise AssertionError("prior storage activity admitted")
    print("TRAM_R5_SELFTEST=PASS")

def main():
    import requests
    from dotenv import load_dotenv
    os.chdir(BASE);sys.path.insert(0,str(BASE))
    load_dotenv(BASE/".env",override=False)
    os.environ["PORT"]="3350"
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
    def state():
        o=one("platform_outputs",{"id":"eq."+OID})
        c=one("studio_render_claims_4403",{"claim_id":"eq."+CLAIM})
        b=o.get("error_messages") or {}
        m=b.get("Studio_R4_Render_Claim_4403") or {}
        require(o.get("output_number")==NUMBER and o.get("content_number")==2512
          and o.get("airtable_record_id")==RID and o.get("platform")=="TikTok"
          and o.get("remotion_job_id")==JOB and c.get("output_id")==OID and c.get("job_id")==JOB
          and m.get("claim_id")==CLAIM and m.get("job_id")==JOB
          and c.get("status_url")==RENDER+"/status/"+JOB
          and b.get("Remotion_Status_URL")==c.get("status_url")
          and b.get("Render_Server_URL")==c.get("render_url")
          and c.get("payload")==o.get("remotion_props"),"exact_identity")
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
        if o.get("scheduled_post_date"):
            when=datetime.fromisoformat(o["scheduled_post_date"].replace("Z","+00:00"))
            require(when>datetime.now(timezone.utc)+timedelta(days=1),"legacy_schedule_too_near")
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
        r=requests.post(LOCAL+"/stages/r5",headers=rh,json={"output_record_id":RID,
          "extra":{"max_runs":1,"dry_run":dry,"expected_existing_job_id":JOB}},timeout=420)
        runs=r.json().get("details",{}).get("runs",[])
        require(r.ok and isinstance(runs,list) and len(runs)==1,"r5_response")
        return runs[0]
    before,claim,done=state()
    if done: report("already_harvested");return
    old=BASE/"issue4632-exact-r5-13017-once.json"
    old_sha=prior_intent(old)
    no_prior_reservation(before,claim)
    health()
    dry=stage(True)
    reason=dry.get("reason")
    require(dry.get("dry_run") is True and reason=="canonical_terminal_proof_verified"
       and dry.get("status")=="completed" and dry.get("output_record_id")==RID,"terminal_proof_unverified")
    report("dry_run","canonical_terminal_proof_verified")
    # Use the installed normal R5 byte and media validators, not a parallel
    # producer. The old run stopped before a durable artifact reservation.
    # Reconcile the actual pre-reservation inputs before one new intent.
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from render.concurrent_claim import binding_from_output,snapshot
    from render.selected_photo_harvest import read_status,read_terminal_proof,read_media
    from render.media_quality import verify_rendered_media
    from render.settings import get_google_drive_folder_id
    from integrations.google_drive import GoogleDriveClient
    client=AirtableClient()
    require(client._settings.get("supabase_url","").rstrip("/")==PROJECT,"canonical_client_authority")
    exact=client.get_record(PLATFORM_OUTPUTS_TABLE,RID)
    require(snapshot(exact)==before,"canonical_projection_changed")
    binding=binding_from_output(exact)
    require(binding["claim_id"]==CLAIM and binding["job_id"]==JOB,"original_binding_changed")
    report("preflight","reading_original_renderer_bytes")
    require(read_status(binding)["status"]=="completed","terminal_proof_unverified")
    terminal=read_terminal_proof(binding,"completed")
    media=read_media(binding,terminal)
    require(len(media)==terminal["artifact"]["size_bytes"] and hashlib.sha256(media).hexdigest()==terminal["artifact"]["sha256"],"original_bytes_unverified")
    report("preflight","original_bytes_verified")
    receipt=verify_rendered_media(exact,media,job_id=JOB)
    proof=json.loads(receipt.get("Studio_Media_Contract_Receipt_JSON") or "{}")
    require(proof.get("job_id")==JOB and proof.get("sha256")==terminal["artifact"]["sha256"] and proof.get("size_bytes")==len(media) and isinstance(proof.get("contract"),dict) and isinstance(proof.get("encoded"),dict),"encoded_media_unverified")
    report("preflight","encoded_media_verified")
    folder=get_google_drive_folder_id(client)
    require(isinstance(folder,str) and re.fullmatch(r"[A-Za-z0-9_-]{10,200}",folder),"drive_folder_unverified")
    meta=GoogleDriveClient().get_file(folder)
    require(meta.get("id")==folder and meta.get("mimeType")=="application/vnd.google-apps.folder" and not meta.get("trashed"),"drive_folder_unverified")
    report("preflight","destination_folder_verified")
    del media
    current,current_claim,done=state()
    if done: report("already_harvested");return
    require(current==before and current_claim==claim,"canonical_drift_after_preflight")
    health()
    require(prior_intent(old)==old_sha,"original_intent_changed")
    no_prior_reservation(current,current_claim)
    marker=BASE/"issue4632-exact-r5-13017-continuation-once.json"
    require(not marker.exists(),"prior_continuation_requires_reconciliation")
    with marker.open("x",encoding="utf-8") as f:
        json.dump({"output":NUMBER,"job":JOB,"prior_intent_sha256":old_sha,"artifact_sha256":terminal["artifact"]["sha256"],"at":datetime.now(timezone.utc).isoformat()},f)
        f.flush();os.fsync(f.fileno())
    result=stage(False)
    after,after_claim,done=state()
    require(fields(after)==fields(before),"publication_fields_changed")
    require(prior_intent(old)==old_sha,"original_intent_changed")
    if not done:
        reason=str(result.get("reason") or "unclassified")
        report("not_finalized",reason if re.fullmatch(r"[a-z_0-9]+",reason) else "unclassified")
        sys.exit(1)
    report("harvested","same_job_publication_fields_preserved")
if __name__=="__main__":
    if "--self-test" in sys.argv:
        selftest();sys.exit(0)
    try: main()
    except Exception as exc:
        reason=failure_reason(exc)
        report("blocked",reason);sys.exit(1)
