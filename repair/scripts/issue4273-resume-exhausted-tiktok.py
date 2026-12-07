"""One bounded continuation of exact never-launched TikTok outputs after the fixed Runner."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import requests
from dotenv import load_dotenv

BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
VERSION="2026-12-07-griffith-story-source-4273"
TARGETS={
    2356:("recvbHYbjgpTnc31r","recAFTCE2OGCJP7ok","spj-9862351f6b1f",11454,"recpGz5lrUwioKxXf",11452),
    2360:("rec0RLmgaEToA6gwD","recnj00oIJec5Vn5d","spj-e09f37e3dc3e",11478,"recgHE74rKt25r4Hd",11476),
}
ERROR="Outputs are stamped but none are eligible for R3/R4/letter"
def require(value, reason):
    if not value: raise RuntimeError(reason)
def emit(content,state):
    print("R5_4273_CONTINUE="+json.dumps({"content":content,"state":state}),flush=True)
def main():
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    require(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,**kw):
        response=requests.get(url,timeout=25,**kw);response.raise_for_status();return response.json()
    def rows(table,**params):
        result=get(PROJECT+"/rest/v1/"+table,headers=sb,params={"select":"*",**params})
        require(isinstance(result,list),"canonical_read_invalid")
        return result
    def one(table,ident):
        result=rows(table,airtable_record_id="eq."+ident,limit=2)
        require(len(result)==1,"canonical_identity_not_unique")
        return result[0]
    def queue(request):
        db=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
        require(db.is_absolute() and db.is_file(),"governor_db_missing")
        with sqlite3.connect(db.resolve().as_uri()+"?mode=ro",uri=True,timeout=3) as conn:
            return conn.execute("SELECT state FROM producer_jobs WHERE request_id=?",(request,)).fetchall()
    def health():
        h=get(LOCAL+"/health")
        require(h.get("ok") is True and h.get("version")==VERSION and h.get("studio_write_source")=="supabase"
            and h.get("supabase_pipeline_writes") is True and h.get("workload_governor_enabled") is True
            and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        w=get(LOCAL+"/admin/workload",headers=rh)
        require(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed"
            and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False,"governor_not_available")
    def fence(target):
        require(target.get("platform")=="TikTok" and target.get("platform_output_type")=="TikTok Video"
            and target.get("render_status")=="Waiting in Render Queue" and target.get("output_status")=="In Production"
            and target.get("review_status") in (None,"","Pending Review")
            and target.get("publish_status") in (None,"","Not Ready","Ready to Publish")
            and target.get("do_not_publish") is False and target.get("auto_publish_enabled") in (None,False)
            and not any(target.get(k) for k in ("test_run_id","remotion_job_id","final_file_url","studio_preview_url","publish_asset_url",
                "production_approved_at","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url",
                "platform_publish_response","platform_publish_response_text","publish_hold_reason"))
            and target.get("render_total_frames")==900 and isinstance(target.get("render_clip_list"),list)
            and len(target["render_clip_list"])>1 and target.get("output_filename"),"output_precondition_changed")
        bag=target.get("error_messages") or {}
        require(not any(bag.get(k) for k in ("Remotion_Status_URL","Render_Server_URL","Platform_Post_ID","Platform_Media_ID",
            "Manual_Published_URL","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At",
            "Studio_Render_Review_Hold_Active","Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Replace_Transaction_ID"))
            and all(str(bag.get(k) or "") in ("","0") for k in ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count"))
            and all(not target.get(k) for k in ("publish_attempt_count","studio_publish_dispatch_count")),"provider_or_hold_evidence")
        require(datetime.fromisoformat(target["scheduled_post_date"].replace("Z","+00:00"))>datetime.now(timezone.utc),"reservation_not_future")
    failures=0
    for content,(rid,pid,job,number,oid,first) in TARGETS.items():
        try:
            request=one("production_requests",rid);parent=one("content_items",pid)
            targets=rows("platform_outputs",content_number="eq."+str(content),limit=7)
            require(parent["content_number"]==content and parent["production_request_id"]==request["id"]
                and request.get("request_status")=="Promoted" and request.get("production_job",{}).get("job_id")==job
                and len(targets)==6 and {r["output_number"] for r in targets}==set(range(first,first+6))
                and len({(r["platform"],r["platform_output_type"]) for r in targets})==6
                and all(r.get("content_profile_id")==parent.get("content_profile_id") and r.get("content_item_id")==parent["id"] for r in targets),"cohort_identity_changed")
            profile=rows("content_profiles",id="eq."+parent["content_profile_id"],limit=2)
            require(len(profile)==1 and profile[0]["airtable_record_id"]=="recF7UAn0LkMZZrWZ" and profile[0]["active"] is True,"profile_changed")
            target=next(r for r in targets if r["output_number"]==number)
            require(target["airtable_record_id"]==oid,"target_identity_changed")
            if target["render_status"]=="Rendered" and target.get("final_file_url") and target.get("studio_preview_url"):
                emit(content,"already_finalized");continue
            state=request["production_job"]
            if state.get("step")!="escalated":
                emit(content,"ordinary_processing_not_escalated");continue
            require(state.get("heal",{}).get("resume_count")==5 and state.get("heal",{}).get("last_block_error")==ERROR,"unrelated_escalation")
            require(all(r["render_status"]=="Rendered" and r.get("final_file_url") and r.get("studio_preview_url") for r in targets if r["output_number"]!=number),"sibling_not_complete")
            fence(target);health()
            if queue(rid) not in ([],[("paused",)]):
                emit(content,"already_governed");continue
            require(one("production_requests",rid)==request and one("platform_outputs",oid)==target,"preflight_drift")
            marker=BASE/("issue4273-reservation-continuation-"+str(content)+".json")
            with marker.open("x",encoding="utf-8") as out:
                json.dump({"request":rid,"job":job,"output":number,"at":datetime.now(timezone.utc).isoformat()},out)
                out.flush();os.fsync(out.fileno())
            answer=requests.post(LOCAL+"/jobs/studio-produce/resume",headers=rh,
                json={"production_request_record_id":rid,"resume":True},timeout=30)
            require(answer.status_code==202 and answer.json().get("accepted") is True and answer.json().get("queued") is True
                and answer.json().get("production_request_record_id")==rid,"resume_acceptance_unverified")
            emit(content,"governed_resume_accepted")
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__
            emit(content,"blocked_"+reason);failures+=1
    print("R5_4273_CONTINUATION_FAILURES="+str(failures),flush=True)
    if failures:sys.exit(1)
if __name__=="__main__":main()
