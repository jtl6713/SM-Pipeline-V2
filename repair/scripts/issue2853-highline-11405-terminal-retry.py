"""One exact terminal render retry; preserve original Story narration and five completed packages."""
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import tempfile
import time
import requests
from dotenv import load_dotenv

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
REQUEST = "recrGxlPy9WgeIGGu"
PARENT = "rec8vqR7UnviPMoH7"
JOB = "spj-a595651785f9"
FINGERPRINT = "aab9bf8503392847c34bc90bdc5c61b1d39e764fd6bf55e364026b8aa331089a"
ORIGINAL_SHA = "0151636fb93bcd6e04f1914df25a5615d83c8ecf587201bce36992b40fa7f988"
TARGETS = {"recGWbCjBIVt7B7nG": (11404,"2026-12-23T19:15:00+00:00"),
           "recLsIWmTB2oKGlNA": (11405,"2026-12-22T08:41:00+00:00")}
SIBLINGS = {"recmqUkG1NuYaz9eP","recGIjeCCyQ2ixNkK","recmsFqaDm0ptCk6K","recf4ViS94t18AAtq"}
LOCAL = "http://127.0.0.1:3350"
REMOTION = "http://127.0.0.1:3333"
GATE = dt.datetime(2026,12,4,19,tzinfo=dt.timezone.utc)
PHASE = "init"
FAILED = "recLsIWmTB2oKGlNA"
COMPLETE = "recGWbCjBIVt7B7nG"
FAILED_JOB = "job-20261204195748-506c5b03-6d5465ed5e83b0480a69588fc0352f54"
NARRATION_SHA = "3a1e8cd7779295a4c726eb1518a1ff23118934d8070460f521781df51d947b1c"

def require(value, reason):
    if not value: raise RuntimeError(reason)

def decode_receipt(value):
    for _ in range(3):
        if isinstance(value, dict): return value
        if isinstance(value, str): value=json.loads(value)
        else: break
    return {}

def receipt(row):
    return decode_receipt((row.get("error_messages") or {}).get("Studio_Story_Voiceover_Receipt_JSON"))

def target_fence(row):
    n,date=TARGETS[row["airtable_record_id"]]
    require(row["output_number"]==n and row["content_number"]==2347
        and row["format"]=="Story" and row["do_not_publish"] is False
        and row["auto_publish_enabled"] in (None,False)
        and row["review_status"] in (None,"","Pending Review","Review Sent")
        and row["output_status"] in ("In Production","Ready for Review")
        and row["publish_status"] in ("Ready to Publish","Not Ready")
        and dt.datetime.fromisoformat(row["scheduled_post_date"])==dt.datetime.fromisoformat(date)
        and dt.datetime.fromisoformat(date)>dt.datetime.now(dt.timezone.utc)
        and not any(row.get(k) for k in ("production_approved_at","studio_scheduled_at","youtube_scheduled_publish_at",
            "published_at","platform_post_url","platform_publish_response","platform_publish_response_text"))
        and row["render_total_frames"]==300,"target_publication_fence")
    bag=row.get("error_messages") or {}
    require(not any(bag.get(k) for k in ("Production_Approved_At","Platform_Post_ID","Platform_Media_ID",
        "IG_Story_Container_ID","IG_Story_Post_ID","Publish_Started_At","Last_Publish_Attempt_At",
        "Studio_Publish_Dispatch_At","Publish_Locked_At"))
        and all(str(bag.get(k) or "") in ("","0") for k in ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count")),
        "target_attempt_evidence")
    clips=(row.get("selected_assets") or {}).get("selected_clips") or []
    require(len(clips)==1 and clips[0].get("media_asset_record_id")=="recUiKhZfiry6dDET"
        and clips[0].get("asset_name")=="NYC-Highline-12__9x16__fill-crop-v2.jpg","source_identity")
    r=receipt(row)
    if r:
        require(r.get("fingerprint")==FINGERPRINT and r.get("url")==f"https://media.chicagoshining.com/studio/previews/story-voiceover/{PARENT}/{FINGERPRINT}.mp3"
            and r.get("state") in ("failed","prepared","verified"),"receipt_identity")
        if r["state"] in ("prepared","verified"):
            require(r.get("history_original_sha256")==ORIGINAL_SHA and r.get("history_created_at")==1795672407
                and re.fullmatch(r"[a-f0-9]{64}",str(r.get("sha256") or "")),"receipt_provenance")
        else:
            require(n==11404 and not r.get("sha256"),"failed_owner_identity")
    if row["render_status"]!="Blocked":
        require(r.get("state")=="verified" and row["publish_status"]=="Not Ready"
            and "#NYC" in (row.get("output_hashtags") or "") and "#Chicago" not in (row.get("output_hashtags") or ""),
            "rearm_not_verified")


def main():
    global PHASE
    require(dt.datetime.now(dt.timezone.utc)>=GATE,"before_owner_gate")
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    require(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    secret=os.environ["PIPELINE_RUNNER_SHARED_SECRET"]
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":secret}
    def get(url, **kwargs):
        r=requests.get(url,timeout=20,**kwargs); r.raise_for_status(); return r.json()
    def table(name, params):
        result=get(PROJECT+"/rest/v1/"+name,params=params,headers=sb)
        require(isinstance(result,list),"canonical_read_invalid")
        return result
    def rows():
        rs=table("platform_outputs",{"content_number":"eq.2347","select":"*","limit":7})
        require(len(rs)==6 and {r["airtable_record_id"] for r in rs}==SIBLINGS|set(TARGETS),"sibling_identity_changed")
        return {r["airtable_record_id"]:r for r in rs}
    def job():
        rs=table("production_requests",{"airtable_record_id":"eq."+REQUEST,"select":"*","limit":2})
        require(len(rs)==1 and rs[0]["production_request_id"]=="PR-20261125023511-SPRRNR","request_identity_changed")
        j=rs[0]["production_job"]
        require(j["job_id"]==JOB,"job_identity_changed")
        return j
    def work(): return get(LOCAL+"/admin/workload",headers=rh)
    def queue_state():
        path=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
        require(path.is_absolute() and path.is_file(),"governor_db_missing")
        db=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True,timeout=3)
        try:
            q=db.execute("SELECT state FROM producer_jobs WHERE request_id=?",(REQUEST,)).fetchall()
            n=db.execute("SELECT count(*) FROM producer_jobs WHERE state IN ('running','queued')").fetchone()[0]
            leases=db.execute("SELECT count(*) FROM resource_leases WHERE lease_until>?",(time.time(),)).fetchone()[0]
            return q,n,leases
        finally: db.close()
    PHASE="health"
    health=get(LOCAL+"/health")
    h=get(REMOTION+"/health")
    require(health.get("ok") is True and health.get("studio_write_source")=="supabase"
        and health.get("supabase_pipeline_writes") is True and health.get("workload_governor_enabled") is True
        and health.get("recovery_read_only") is False
        and health.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
    require(h.get("ok") is True and h.get("remotionMaxConcurrent")==1
        and all(h.get(k)==0 for k in ("remotionActiveRenders","remotionPreparingJobs","remotionQueuedRenders","remotionInFlightJobs")),"renderer_busy")
    def idle_governor(w):
        return (w.get("ok") is True and w.get("enabled") is True
            and w.get("database_circuit_phase") in ("closed","half_open") and w.get("max_jobs") in (2,3)
            and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False
            and all(w.get(k)==0 for k in ("active_jobs","queued_jobs","active_worker_heavy"))
            and sum(w.get("active_resource_slots",{}).values())==0)
    def report_governor(w):
        keys=("ok","enabled","database_circuit_phase","max_jobs","admission_paused",
              "smv1_maintenance_active","active_jobs","queued_jobs","active_worker_heavy","paused_jobs")
        print("HIGHLINE11405_GOVERNOR="+json.dumps({**{k:w.get(k) for k in keys},
            "active_resource_slots_total":sum(w.get("active_resource_slots",{}).values())}),flush=True)
    w=work()
    report_governor(w)
    for _ in range(12):
        if idle_governor(w): break
        # Do not force a circuit change, remove a pause, or change concurrency.
        time.sleep(10)
        w=work()
    report_governor(w)
    require(idle_governor(w),"governor_not_idle_probe_eligible")
    h=get(REMOTION+"/health")
    require(h.get("ok") is True and h.get("remotionMaxConcurrent")==1
        and all(h.get(k)==0 for k in ("remotionActiveRenders","remotionPreparingJobs","remotionQueuedRenders","remotionInFlightJobs")),"renderer_busy_after_wait")
    initial_phase=w["database_circuit_phase"]
    paused=w["paused_jobs"]
    initial_queue=queue_state()
    require(initial_queue in (([],0,0),([("paused",)],0,0)),"queue_not_exactly_idle")
    # Check persisted I1 spool without claiming/recovering unrelated work.
    i1=Path(os.environ["I1_JOB_DB_PATH"])
    require(i1.is_absolute() and i1.is_file(),"i1_spool_missing")
    with sqlite3.connect(i1.resolve().as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        require(db.execute("SELECT count(*) FROM jobs WHERE status IN ('queued','running')").fetchone()[0]==0,"i1_busy")
    require(not table("studio_global_workload_leases",{"select":"scope","lease_until":"gt."+dt.datetime.now(dt.timezone.utc).isoformat(),"limit":1}),"global_lease_active")
    PHASE="baseline"
    before=rows()
    initial_job=job()
    require((initial_job["step"]=="blocked" and initial_job.get("error")=="Reserved High Line exact Story source or publication fence changed")
        or (initial_job["step"]=="escalated" and initial_job.get("error")=="Produce retries exhausted"
            and (initial_job.get("heal") or {}).get("last_block_error")=="Reserved High Line exact Story source or publication fence changed"
            and (initial_job.get("heal") or {}).get("resume_count")==5
            and (initial_job.get("heal") or {}).get("max_resumes")==5),"canonical_step_changed")
    for ident in TARGETS:
        target=before[ident]
        if ident != COMPLETE: target_fence(target)
        require(receipt(target).get("state")=="verified" and receipt(target).get("sha256")==NARRATION_SHA,"verified_narration_changed")
    target=before[FAILED]
    require(target["render_status"]=="Failed" and target["output_status"]=="In Production"
        and target.get("remotion_job_id")==FAILED_JOB and not target.get("final_file_url") and not target.get("studio_preview_url")
        and (target.get("error_messages") or {}).get("Remotion_Error_Message")=="read ECONNRESET"
        and (target.get("error_messages") or {}).get("Remotion_Status_URL")=="https://render.chicagoshining.com/status/"+FAILED_JOB,
        "failed_revision_changed")
    complete=before[COMPLETE]
    require(complete["render_status"]=="Rendered" and complete["output_status"]=="Approved for Publishing" and complete["review_status"]=="Approved"
        and complete.get("final_file_url") and complete.get("studio_preview_url")
        and (complete.get("error_messages") or {}).get("Studio_Media_Contract_Receipt_JSON"),
        "completed_story_changed")
    prior=BASE/"issue2853-highline-resume-once.json"
    require(prior.is_file() and json.loads(prior.read_text(encoding="utf-8"))["request"]==REQUEST,
        "original_submission_receipt_missing")
    def terminal_renderer():
        status=get(REMOTION+"/status/"+FAILED_JOB)
        payload=status.get("data") if isinstance(status.get("data"),dict) else status
        require((payload.get("jobId") or payload.get("job_id"))==FAILED_JOB
            and str(payload.get("status") or "").lower()=="failed"
            and "ECONNRESET" in str(payload.get("error") or payload.get("message") or ""),
            "exact_renderer_terminal_failure_unverified")
    terminal_renderer()
    require(all(before[i]["output_status"]=="Approved for Publishing" and before[i]["review_status"]=="Approved"
        and before[i]["render_status"]=="Rendered" and before[i].get("final_file_url") and before[i].get("thumbnail_url")
        for i in SIBLINGS),"approved_sibling_changed")
    require("reserved_highline_identity" in (BASE/"studio_produce"/"story_voiceover.py").read_text(encoding="utf-8")
        and "Approved High Line Story narration changed" in (BASE/"studio_produce"/"steps.py").read_text(encoding="utf-8"),
        "deployed_recovery_source_missing")
    PHASE="pre_submit"
    require(rows()==before and job()==initial_job and queue_state()==initial_queue,"baseline_drift")
    w=work()
    require(idle_governor(w) and w.get("database_circuit_phase")==initial_phase and w.get("paused_jobs")==paused,"governor_drift")
    terminal_renderer()
    marker=BASE/"issue2853-highline-11405-terminal-retry-once.json"
    with marker.open("x",encoding="utf-8") as file:
        json.dump({"request":REQUEST,"job":JOB,"output":11405,"failed_render":FAILED_JOB,
            "narration_sha256":NARRATION_SHA,"at":dt.datetime.now(dt.timezone.utc).isoformat()},file)
        file.flush();os.fsync(file.fileno())
    # Re-arm only the proven terminal render owner, retaining the verified
    # narration, source manifest, reservation and Factory review authority.
    PHASE="exact_rearm"
    bag=dict(target["error_messages"])
    for k in ("Remotion_Status_URL","Remotion_Error_Message","Final_File_Error_Message","Remotion_Props_JSON","Render_Server_URL"):
        bag.pop(k,None)
    patch={"render_status":"Waiting in Render Queue","remotion_job_id":None,"remotion_props":None,
           "remotion_props_text":None,"error_messages":bag,"updated_at":dt.datetime.now(dt.timezone.utc).isoformat()}
    filters={"id":"eq."+target["id"],"airtable_record_id":"eq."+FAILED,
        "output_number":"eq.11405","render_status":"eq.Failed","output_status":"eq.In Production",
        "remotion_job_id":"eq."+FAILED_JOB,"updated_at":"eq."+target["updated_at"],
        "scheduled_post_date":"eq."+target["scheduled_post_date"],"publish_status":"eq.Not Ready",
        "review_status":"is.null","production_approved_at":"is.null","studio_scheduled_at":"is.null",
        "published_at":"is.null","final_file_url":"is.null","studio_preview_url":"is.null",
        "do_not_publish":"eq.false","error_messages->>Remotion_Error_Message":"eq.read ECONNRESET",
        "error_messages->>Studio_Story_Voiceover_Receipt_JSON":"eq."+target["error_messages"]["Studio_Story_Voiceover_Receipt_JSON"]}
    response=requests.patch(PROJECT+"/rest/v1/platform_outputs",params=filters,headers={**sb,"Prefer":"return=representation"},json=patch,timeout=20)
    require(response.status_code==200 and len(response.json())==1,"exact_rearm_cas_failed")
    rearmed=rows()
    require(all(rearmed[i]==before[i] for i in SIBLINGS|{COMPLETE})
        and rearmed[FAILED]["render_status"]=="Waiting in Render Queue" and not rearmed[FAILED].get("remotion_job_id")
        and receipt(rearmed[FAILED])==receipt(target),"exact_rearm_readback_failed")
    target_fence(rearmed[FAILED])
    require(job()==initial_job and queue_state()==initial_queue and idle_governor(work()),"post_rearm_admission_drift")
    print("HIGHLINE11405_REARMED=11405",flush=True)
    PHASE="submit"
    response=requests.post(LOCAL+"/jobs/studio-produce/resume",headers=rh,json={"production_request_record_id":REQUEST,"resume":True},timeout=30)
    require(response.status_code==202,"submission_not_verified")
    answer=response.json()
    require(answer.get("ok") is True and answer.get("accepted") is True
        and answer.get("queued") is True and answer.get("production_request_record_id")==REQUEST,"acceptance_unverified")
    print("HIGHLINE11405_ACCEPTED_ONCE="+REQUEST,flush=True)
    PHASE="observe"
    after=None
    for _ in range(75):
        time.sleep(5)
        w=work(); current=rows(); j=job()
        require(w.get("database_circuit_phase") in ("closed","half_open") and w.get("active_jobs",99)<=1
            and w.get("queued_jobs",99)<=1 and w.get("active_worker_heavy",99)==0
            and w.get("paused_jobs") in (paused-1,paused),"post_submit_circuit")
        require(all(current[i]==before[i] for i in SIBLINGS|{COMPLETE}),"completed_sibling_mutated")
        target_fence(current[FAILED])
        require(j["step"] not in ("blocked","escalated"),"producer_blocked")
        if j["step"]=="done":
            after=current; break
    require(after is not None,"observe_timeout_no_retry")
    PHASE="media"
    proofs=[]
    checksums=set()
    for ident,(n,date) in TARGETS.items():
        row=after[ident]
        if ident != COMPLETE: target_fence(row)
        require(row["output_status"]==("Approved for Publishing" if ident==COMPLETE else "Ready for Review") and row["render_status"]=="Rendered"
            and row.get("final_file_url") and row.get("remotion_job_id"),"factory_state_unverified")
        rec=receipt(row)
        checksums.add(rec["sha256"])
        preview=row.get("studio_preview_url") or ""
        require(re.fullmatch(r"https://media\.chicagoshining\.com/studio/previews/"+ident+r"/jobs/[a-zA-Z0-9-]+\.mp4",preview),"preview_identity")
        with tempfile.TemporaryDirectory(prefix="2853-story-video-") as d:
            path=Path(d)/"story.mp4"; size=0
            with requests.get(preview,timeout=30,stream=True,allow_redirects=False) as res:
                require(res.status_code==200,"preview_unavailable")
                with path.open("wb") as f:
                    for chunk in res.iter_content(65536):
                        size+=len(chunk);require(size<=64*1024*1024,"video_byte_budget");f.write(chunk)
            info=json.loads(subprocess.check_output(["ffprobe","-v","error","-count_frames","-show_streams","-show_format","-of","json",str(path)],timeout=45))
            video=[x for x in info["streams"] if x["codec_type"]=="video"]; audio=[x for x in info["streams"] if x["codec_type"]=="audio"]
            duration=float(info["format"]["duration"])
            require(len(video)==len(audio)==1 and video[0]["width"]==1080 and video[0]["height"]==1920
                and int(video[0]["nb_read_frames"])==300 and 9.95<=duration<=10.15,"video_contract")
            v=subprocess.run(["ffmpeg","-hide_banner","-nostats","-xerror","-i",str(path),"-map","0:v:0","-map","0:a:0","-af","volumedetect","-f","null",os.devnull],capture_output=True,text=True,timeout=60)
            peak=re.search(r"max_volume:\s*(-?[0-9.]+) dB",v.stderr)
            require(v.returncode==0 and peak and float(peak.group(1))>-50,"video_decode_or_audio")
            proofs.append({"output":n,"bytes":size,"sha256":hashlib.sha256(path.read_bytes()).hexdigest(),
                "frames":300,"duration":duration,"peak_db":float(peak.group(1)),"narration_sha256":rec["sha256"]})
    require(len(checksums)==1,"sibling_narration_mismatch")
    PHASE="final_readback"
    require(rows()==after and job()["step"]=="done" and work().get("database_circuit_phase")=="closed","final_readback_changed")
    print("HIGHLINE11405_PROOF="+json.dumps({"outputs":proofs,"sibling_records_unchanged":5,"circuit":"closed",
        "reservation_dates_unchanged":True,"approval_required":True}),flush=True)

if __name__=="__main__":
    try: main()
    except Exception as exc:
        print("HIGHLINE11405_ERROR="+PHASE+"_"+(str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__),flush=True)
        sys.exit(1)
