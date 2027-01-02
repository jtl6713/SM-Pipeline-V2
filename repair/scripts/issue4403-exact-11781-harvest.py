"""Exact #11781 existing completed-job recovery blocking the #4403 cutover. No render launch or publication."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import sys
import requests
from dotenv import dotenv_values

BASE=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
RENDER="http://127.0.0.1:3333"
VERSION="2026-12-10-4324-story-remix"
TARGETS={
    11781:(2410,"recaWCVbnWSywV5Xh","job-20261211221652-d90ac1a5-63ef42d7d1abf6b8851458794c1ecfdf"),
}
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","scheduled_post_date",
          "studio_scheduled_at","youtube_scheduled_publish_at","published_at","production_approved_at",
          "platform_post_url","publish_asset_url","publish_retry_eligible")
def require(ok,why):
    if not ok: raise RuntimeError(why)
def emit(number,state,**kw):
    print("KEYED_R5_4403="+json.dumps({"output":number,"state":state,**kw},sort_keys=True),flush=True)
def publication_fields(row):
    return {k:row.get(k) for k in PRESERVE}
def check_row(row,number,content,record,job):
    require(row.get("output_number")==number and row.get("content_number")==content
        and row.get("id")=="93b620bf-8287-483a-bd2e-5485a333ccfe" and row.get("airtable_record_id")==record and row.get("remotion_job_id")==job,"canonical_identity_changed")
    require(row.get("render_status")=="Rendering" and row.get("output_status")=="In Production"
        and not row.get("test_run_id") and not row.get("final_file_url") and not row.get("studio_preview_url")
        and row.get("review_status") in (None,"","Pending Review","Review Sent")
        and row.get("auto_publish_enabled") is not True
        and not any(row.get(k) for k in ("published_at","production_approved_at","platform_post_url",
            "platform_post_id","platform_media_id","publish_started_at","last_publish_attempt_at","studio_publish_dispatch_at","publish_locked_at"))
        and not any(row.get(k) for k in ("publish_attempt_count","studio_publish_dispatch_count")),"publication_or_artifact_fence")
    require(not row.get("scheduled_post_date") and not row.get("platform_publish_response")
        and not row.get("platform_publish_response_text") and not row.get("publish_asset_url")
        and not row.get("publish_hold_reason"),"schedule_or_provider_evidence")
    require(row.get("publish_status") in ("Ready to Publish","Not Ready"),"unexpected_publish_status")
    require(not row.get("studio_scheduled_at") and not row.get("youtube_scheduled_publish_at"),"native_schedule_present")
    bag=row.get("error_messages") or {}
    require(not any(v not in (None,"",0,False,"0","false","null") for k,v in bag.items()
        if re.search(r"container_id|media_id|post_id|approval_receipt|review_decision|publish.*attempt|publish.*dispatch|publish.*lock|publish_started",k,re.I)),
        "provider_or_approval_evidence")
    claim=bag.get("Studio_Selected_Photo_Render_Claim") or {}
    props=row.get("remotion_props") or {}
    marker=props.get("studio_selected_photo_admission_v1") or {}
    require(row.get("studio_output_type")=="Story" and row.get("platform")=="Facebook"
        and row.get("do_not_publish") is False and row.get("auto_publish_enabled") is False
        and claim.get("claim_id")=="f6ecb7cc-2779-4ea2-b2f7-e1fe12461fca"
        and claim.get("state")=="attached" and claim.get("job_id")==job
        and marker.get("claim_id")==claim.get("claim_id")
        and claim.get("identity")==props.get("selected_photo_render_identity")
        and claim.get("identity",{}).get("production_request_id")=="reciV8TUeD6khgTYN"
        and claim.get("identity",{}).get("production_job_id")=="spj-5e488597d74c"
        and claim.get("identity",{}).get("selection_revision")=="e2f0df81-2f3c-4110-9944-f5a2f0830fb8"
        and claim.get("status_url")==RENDER+"/status/"+job
        and bag.get("Remotion_Status_URL")==claim.get("status_url"),"selected_photo_identity_changed")

def main():
    require((BASE/".env").is_file(),"runner_env_missing")
    conf=dotenv_values(BASE/".env")
    require(conf.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    manifest=json.loads((BASE/".smv2-deployment.json").read_text(encoding="utf-8-sig"))
    require(manifest.get("deployed_commit")=="541af3f9fff23cb183e5798c32e48a7ff0708440","runner_source")
    key=conf["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":conf["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,**kw):
        r=requests.get(url,timeout=30,**kw);r.raise_for_status();return r.json()
    def row(number):
        rs=get(PROJECT+"/rest/v1/platform_outputs",headers=sb,
               params={"select":"*","output_number":"eq."+str(number),"limit":2})
        require(isinstance(rs,list) and len(rs)==1,"row_identity")
        return rs[0]
    def health():
        h=get(LOCAL+"/health")
        require(h.get("ok") is True and h.get("version")==VERSION
            and h.get("studio_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True
            and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False
            and h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        w=get(LOCAL+"/admin/workload",headers=rh)
        require(w.get("ok") is True and w.get("enabled") is True
            and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False
            and w.get("smv1_maintenance_active") is False
            and w.get("active_worker_heavy")==0
            and w.get("active_resource_slots",{}).get("r5_harvest",0)==0,"governor_not_idle")
        rem=get(RENDER+"/health")
        require(rem.get("remotionMaxConcurrent")==3 and all(rem.get(k)==0 for k in
            ("remotionActiveRenders","remotionInFlightJobs","remotionQueuedRenders")),"renderer_not_idle")
    def stage(record,job,dry):
        response=requests.post(LOCAL+"/stages/r5",headers=rh,json={"output_record_id":record,
            "extra":{"max_runs":1,"dry_run":dry,"expected_existing_job_id":job}},timeout=180)
        result=response.json()
        runs=result.get("details",{}).get("runs",[])
        if len(runs)!=1:
            return {"reason":"runner_stage_error","http":response.status_code}
        return runs[0]
    unresolved=0
    for number,(content,record,job) in TARGETS.items():
        try:
            before=row(number)
            if (before.get("airtable_record_id")==record and before.get("remotion_job_id")==job
                    and before.get("render_status")=="Rendered" and before.get("final_file_url")
                    and before.get("studio_preview_url")):
                emit(number,"already_finalized");continue
            check_row(before,number,content,record,job)
            health()
            status=get(RENDER+"/status/"+job)
            payload=status.get("data") if isinstance(status.get("data"),dict) else status
            require(payload.get("jobId")==job and str(payload.get("status","")).lower() in
                    {"completed","complete","done","rendered"} and payload.get("renderUrl")==before["error_messages"].get("Render_Server_URL"),"provider_terminal_unverified")
            dry=stage(record,job,True)
            reason=str(dry.get("reason") or "none")
            if not (dry.get("dry_run") is True and not dry.get("reason") and dry.get("route")=="complete" and dry.get("output_record_id")==record):
                emit(number,"dry_run_blocked",reason=reason if re.fullmatch(r"[a-z_0-9]+",reason) else "unclassified")
                unresolved+=1;continue
            require(row(number)==before,"canonical_drift_after_preflight")
            health()
            marker=BASE/("issue4403-keyed-r5-once-"+str(number)+".json")
            require(not marker.exists(),"original_harvest_attempt_exists")
            # Exact completed terminal proof was verified by dry-run.
            # Correct only the false preapproval label via revision CAS.
            if before.get("publish_status")=="Ready to Publish":
                params={"id":"eq."+before["id"],"output_number":"eq.11781",
                    "updated_at":"eq."+before["updated_at"],"remotion_job_id":"eq."+job,
                    "render_status":"eq.Rendering","output_status":"eq.In Production",
                    "publish_status":"eq.Ready to Publish","auto_publish_enabled":"eq.false",
                    "do_not_publish":"eq.false","production_approved_at":"is.null","published_at":"is.null",
                    "scheduled_post_date":"is.null","studio_scheduled_at":"is.null","youtube_scheduled_publish_at":"is.null",
                    "final_file_url":"is.null","studio_preview_url":"is.null","review_status":"is.null",
                    "platform_publish_response":"is.null","select":"*"}
                require(before.get("id")=="93b620bf-8287-483a-bd2e-5485a333ccfe","exact_uuid_changed")
                reply=requests.patch(PROJECT+"/rest/v1/platform_outputs",headers={**sb,"Prefer":"return=representation"},
                    params=params,json={"publish_status":"Not Ready","publish_retry_eligible":False,
                    "updated_at":datetime.now(timezone.utc).isoformat()},timeout=20)
                reply.raise_for_status();changed=reply.json()
                require(isinstance(changed,list) and len(changed)==1,"exact_status_cas_lost")
                current=row(number);check_row(current,number,content,record,job)
                expected=dict(before,publish_status="Not Ready",publish_retry_eligible=False,updated_at=current.get("updated_at"))
                require(current==expected and changed[0]==current,"status_only_readback_changed")
                before=current
                emit(number,"false_label_normalized",same_job=True)
            require(before.get("publish_status")=="Not Ready" and row(number)==before,"normalized_status_changed")
            with marker.open("x",encoding="utf-8") as f:
                json.dump({"output":number,"job":job,"at":datetime.now(timezone.utc).isoformat()},f)
                f.flush();os.fsync(f.fileno())
            result=stage(record,job,False)
            after=row(number)
            require(publication_fields(after)==publication_fields(before),"publication_fields_changed")
            require(after.get("review_status") not in ("Approved","Final Approved"),"unexpected_approval")
            if (after.get("airtable_record_id")==record and after.get("remotion_job_id")==job
                and after.get("render_status")=="Rendered" and after.get("output_status")=="Ready for Review"
                and after.get("final_file_url") and after.get("studio_preview_url")):
                proof=json.loads((after.get("error_messages") or {}).get("Studio_Media_Contract_Receipt_JSON") or "{}")
                require(proof.get("job_id")==job and proof.get("size_bytes")==13080669 and re.fullmatch(r"[a-f0-9]{64}",proof.get("sha256","")) and proof.get("preview_url")==after.get("studio_preview_url") and proof.get("renderer_terminal_proof"),"media_receipt_unverified")
                emit(number,"harvested",same_job=True,publication_fields_preserved=True,bytes=proof["size_bytes"],sha256=proof["sha256"])
            else:
                reason=str(result.get("reason") or "none")
                emit(number,"harvest_unverified",reason=reason if re.fullmatch(r"[a-z_0-9]+",reason) else "unclassified",
                     render_status=after.get("render_status"))
                unresolved+=1
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__
            emit(number,"blocked",reason=reason);unresolved+=1
            if reason=="publication_fields_changed":break
    print("KEYED_R5_4403_UNRESOLVED="+str(unresolved),flush=True)
    if unresolved:sys.exit(1)
if __name__=="__main__":main()
