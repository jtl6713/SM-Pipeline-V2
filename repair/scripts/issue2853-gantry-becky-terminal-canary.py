"""Protected live canary of the reusable Becky terminal retry adapter. No direct row writes or paid narration."""
import copy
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

BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
REMOTION="http://127.0.0.1:3333"
REQUEST="recWz4cmYNpDuxbsy"
PARENT="rec4dPzGEJe0WbZpv"
TARGET="recGIBxhrpFsFmOId"
JOB="spj-fc7ae4feb567"
DIRECTIVE="recd1RrJpOlBmV9MI"
DISABLED={"recFp8bvus4a02Gfz","recfSZvHvrw1H0VIa","recis4ornI6EsGMzv","recOqw4AFJxUNHMzQ","recSn0qQcj6UZUbMM"}
ASSET="recsuMTFNjxQt7CzS"
ASSET_NAME="Gantry-Plaza-State-Park-5__9x16__fill-crop-v2.jpg"
DRIVE="1lcwH0Ote_NK70j6H9S9dniyd3vPH5FPB"
SOURCE_ID="d5cdc0a5f45b44f3be"
KEY="studio/previews/item4/recWz4cmYNpDuxbsy/2853-gantry-verified-v1.jpg"
URL="https://media.chicagoshining.com/"+KEY
CAPTION="Golden-hour views from Gantry Plaza State Park in Long Island City, Queens. Save this waterfront stop for your next New York City skyline walk.\n\n#NYC #GantryPlaza #LongIslandCity #Queens #NewYorkCity"
TEXT="Watch Manhattan glow across the East River from Gantry Plaza in Queens."
ORIGINAL="Manhattan glows from Queens. Take a closer look at the scene and notice the details that stand out."
OLD_FINGERPRINT="bb409f7bd0965cdbe7c6db32d70f6429ff5b8ce9473085546d6d5d77e7557aee"
OLD_ERROR="Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation"
DATE=dt.datetime.fromisoformat("2026-12-23T00:33:00+00:00")
LEGACY=dt.datetime.fromisoformat("2026-11-26T05:38:49.928+00:00")
PHASE="init"

def require(ok, reason):
    if not ok: raise RuntimeError(reason)

def decode(v):
    for _ in range(3):
        if isinstance(v,dict): return v
        if not isinstance(v,str): break
        try: v=json.loads(v)
        except ValueError: v=json.loads(v.replace('\\"','"'))
    return {}

def bounded(url, limit):
    with requests.get(url,timeout=(5,30),stream=True,allow_redirects=False) as res:
        if res.status_code==404: return None
        require(res.status_code==200,"media_read_failed")
        raw=bytearray()
        for chunk in res.iter_content(65536):
            raw.extend(chunk)
            require(len(raw)<=limit,"media_size_bound")
        return bytes(raw)

def main():
    global PHASE
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    require(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url, **kw):
        r=requests.get(url,timeout=20,**kw);r.raise_for_status();return r.json()
    def table(name,params):
        rows=get(PROJECT+"/rest/v1/"+name,params=params,headers=sb)
        require(isinstance(rows,list),"canonical_read_invalid")
        return rows
    def one(name,params):
        rows=table(name,{**params,"limit":2})
        require(len(rows)==1,"identity_not_unique")
        return rows[0]
    def row():
        rows=table("platform_outputs",{"content_number":"eq.2346","select":"*","limit":2})
        require(len(rows)==1 and rows[0]["airtable_record_id"]==TARGET and rows[0]["output_number"]==11399,"surviving_output_identity")
        return rows[0]
    def directives():
        rows=table("production_request_outputs",{"production_request_airtable_id":"eq."+REQUEST,"select":"*","limit":7})
        by={r["airtable_record_id"]:r for r in rows}
        require(len(rows)==6 and set(by)==DISABLED|{DIRECTIVE}
            and by[DIRECTIVE]["enabled"] is True and by[DIRECTIVE]["platform"]=="Facebook"
            and by[DIRECTIVE]["output_type"]=="Story" and by[DIRECTIVE]["platform_output_id"]==row()["id"]
            and all(by[i]["enabled"] is False and not by[i].get("platform_output_id") for i in DISABLED),"cancelled_directive_fence")
        return by
    def request():
        result=one("production_requests",{"airtable_record_id":"eq."+REQUEST,"select":"*"})
        require(result["production_request_id"]=="PR-20261125023457-2WN6QV" and result["production_job"]["job_id"]==JOB,"request_identity")
        return result
    def fence(r):
        require(r["format"]=="Story" and r["platform"]=="Facebook"
            and r["output_status"] in ("In Production","Ready for Review")
            and r["review_status"] in (None,"","Review Sent","Pending Review")
            and r["do_not_publish"] is False and r["auto_publish_enabled"] in (None,False)
            and dt.datetime.fromisoformat(r["scheduled_post_date"])==DATE and DATE>dt.datetime.now(dt.timezone.utc)
            and dt.datetime.fromisoformat(r["production_approved_at"])==LEGACY
            and not any(r.get(k) for k in ("studio_scheduled_at","youtube_scheduled_publish_at","published_at",
                "platform_post_url","platform_publish_response","platform_publish_response_text"))
            and r["render_total_frames"]==300,"publication_fence")
        bag=r.get("error_messages") or {}
        require(not any(bag.get(k) for k in ("Platform_Post_ID","Manual_Published_URL","Platform_Media_ID",
            "IG_Story_Container_ID","IG_Story_Post_ID","Publish_Started_At","Last_Publish_Attempt_At",
            "Studio_Publish_Dispatch_At","Publish_Locked_At"))
            and all(str(bag.get(k) or "") in ("","0") for k in ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count")),"publish_attempt_evidence")
    def queue():
        path=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
        require(path.is_absolute() and path.is_file(),"governor_db_missing")
        with sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True,timeout=3) as db:
            local=db.execute("SELECT state FROM producer_jobs WHERE request_id=?",(REQUEST,)).fetchall()
            active=db.execute("SELECT count(*) FROM producer_jobs WHERE state IN ('running','queued')").fetchone()[0]
            leases=db.execute("SELECT count(*) FROM resource_leases WHERE lease_until>?",(time.time(),)).fetchone()[0]
        return local,active,leases
    def work(): return get(LOCAL+"/admin/workload",headers=rh)
    def idle(w):
        return (w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase") in ("closed","half_open")
            and w.get("max_jobs") in (2,3) and w.get("admission_paused") is False
            and w.get("smv1_maintenance_active") is False
            and all(w.get(k)==0 for k in ("active_jobs","queued_jobs","active_worker_heavy"))
            and sum(w.get("active_resource_slots",{}).values())==0)
    def idle_renderer():
        h=get(REMOTION+"/health")
        require(h.get("ok") is True and h.get("remotionMaxConcurrent")==1
            and all(h.get(k)==0 for k in ("remotionActiveRenders","remotionPreparingJobs","remotionQueuedRenders","remotionInFlightJobs")),"renderer_busy")
    PHASE="health"
    health=get(LOCAL+"/health")
    require(health.get("ok") is True and health.get("studio_write_source")=="supabase"
        and health.get("supabase_pipeline_writes") is True and health.get("workload_governor_enabled") is True
        and health.get("recovery_read_only") is False
        and health.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
    for _ in range(13):
        w=work()
        if idle(w): break
        time.sleep(10)
    require(idle(w),"governor_not_idle")
    idle_renderer()
    initial_queue=queue()
    require(initial_queue in (([],0,0),([("paused",)],0,0)),"queue_not_idle")
    i1=Path(os.environ["I1_JOB_DB_PATH"])
    require(i1.is_absolute() and i1.is_file(),"i1_spool_missing")
    with sqlite3.connect(i1.resolve().as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        require(db.execute("SELECT count(*) FROM jobs WHERE status IN ('queued','running')").fetchone()[0]==0,"i1_busy")
    require(not table("studio_global_workload_leases",{"select":"scope","lease_until":"gt."+dt.datetime.now(dt.timezone.utc).isoformat(),"limit":1}),"global_lease_active")
    PHASE="baseline"
    before=row();fence(before);before_directives=directives();before_request=request()
    j=before_request["production_job"]
    require(j["step"]=="escalated" and j.get("error")=="Produce retries exhausted"
        and j.get("heal",{}).get("resume_count")==5
        and j.get("heal",{}).get("last_block_error")=="Exact surviving Gantry Story recovery scope changed","old_escalation_changed")
    old_job="job-20261204215936-2bfaf441-40dd0e86f66bfa78f8cfee3386df89fe"
    require(before["render_status"]=="Failed" and before["output_status"]=="In Production"
        and before["publish_status"]=="Not Ready" and not before.get("final_file_url") and not before.get("studio_preview_url")
        and before.get("remotion_job_id")==old_job
        and before["error_messages"].get("Remotion_Error_Message")=="Remotion render failed with exit code 1"
        and before["error_messages"].get("Studio_Gantry_Recovery_Revision")=="2853-gantry-verified-v1"
        and not before["error_messages"].get("Studio_QA_Terminal_Render_Retry_v1"),"current_terminal_revision_changed")
    require(before["selected_assets"]["selected_clips"][0]["url"]==URL and before["output_caption"]==CAPTION,"current_source_changed")
    parent=one("content_items",{"airtable_record_id":"eq."+PARENT,"select":"*"})
    require(parent["content_number"]==2346 and parent["extras"].get("Voiceover_Script")==ORIGINAL
        and parent["extras"].get("Voice_ID")=="hv8WzBOrsvuSUeIQGOCM" and parent["extras"].get("Voiceover_URL"),"parent_changed")
    require(not table("platform_outputs",{"output_number":"eq.11398","select":"output_number","limit":1}),"deleted_sibling_recreated")
    digest="ce0c7f0f78062d033f32bace9fc7fa1719c27bd05bc02b6d1b43efc64899bf23"
    narration_sha="13682267e470c96dae80d7569f107bbc0ae7571cd924ab14cb450ced8e543b80"
    rec=decode(before["error_messages"].get("Studio_Story_Voiceover_Receipt_JSON"))
    require(rec.get("state")=="verified" and rec.get("fingerprint")==digest and rec.get("sha256")==narration_sha
        and rec.get("text")==TEXT and rec.get("claim_token") and rec.get("provider_receipt"),"original_narration_changed")
    claim_rows=table("studio_story_narration_claims",{"content_record_id":"eq."+PARENT,"fingerprint":"eq."+digest,"select":"*","limit":2})
    require(len(claim_rows)==1 and claim_rows[0]["state"]=="verified"
        and claim_rows[0]["claim_token"]==rec["claim_token"] and claim_rows[0]["normalized_sha256"]==narration_sha,"durable_voice_changed")
    sys.path.insert(0,str(BASE))
    from studio_produce.verified_story_terminal_retry import classify_terminal_failure,SIGNATURE
    require(SIGNATURE=="QA-RENDER-TERMINAL-RETRY-v1"
        and classify_terminal_failure(get(REMOTION+"/status/"+old_job),old_job) in
            ("connection_reset","delay_render_timeout","browser_timeout"),"actual_terminal_retry_not_proven")
    prior=BASE/"issue2853-gantry-11399-source-revision-once.json"
    require(prior.is_file() and json.loads(prior.read_text(encoding="utf-8"))["new_fingerprint"]==digest,"original_recovery_marker_missing")
    require(row()==before and request()==before_request and directives()==before_directives and queue()==initial_queue and idle(work()),"baseline_drift")
    idle_renderer()
    marker=BASE/"issue2853-gantry-becky-terminal-canary-once.json"
    with marker.open("x",encoding="utf-8") as file:
        json.dump({"output":11399,"request":REQUEST,"job":JOB,"failed_job":old_job,
            "fingerprint":digest,"narration_sha256":narration_sha,"at":dt.datetime.now(dt.timezone.utc).isoformat()},file)
        file.flush();os.fsync(file.fileno())
    print("GANTRY_BECKY_BASELINE=11399",flush=True)
    PHASE="submit"
    answer=requests.post(LOCAL+"/jobs/studio-produce/resume",headers=rh,
        json={"production_request_record_id":REQUEST,"resume":True},timeout=30)
    require(answer.status_code==202 and answer.json().get("accepted") is True
        and answer.json().get("queued") is True and answer.json().get("production_request_record_id")==REQUEST,"acceptance_unverified")
    print("GANTRY_BECKY_ACCEPTED_ONCE="+REQUEST,flush=True)
    PHASE="observe"
    after=None
    for _ in range(110):
        time.sleep(5)
        current=row();fence(current)
        require(directives()==before_directives,"cancelled_directives_changed")
        require(current["selected_assets"]["selected_clips"][0]["url"]==URL and current["output_caption"]==CAPTION,"creative_source_changed")
        j=request()["production_job"]
        if j["step"] in ("blocked","escalated"):
            require(j==before_request["production_job"],"producer_blocked_after_resume")
            continue
        if j["step"]=="done": after=current;break
    require(after is not None,"observe_timeout_no_retry")
    marker_receipt=(after["error_messages"] or {}).get("Studio_QA_Terminal_Render_Retry_v1") or {}
    require(marker_receipt.get("signature")=="QA-RENDER-TERMINAL-RETRY-v1" and marker_receipt.get("failed_job_id")==old_job
        and marker_receipt.get("narration_sha256")==narration_sha and marker_receipt.get("paid_synthesis_authorized") is False
        and after.get("remotion_job_id")!=old_job,"reusable_adapter_receipt_missing")
    PHASE="media"
    rec=decode(after["error_messages"].get("Studio_Story_Voiceover_Receipt_JSON"))
    require(after["render_status"]=="Rendered" and after["output_status"]=="Ready for Review" and after.get("final_file_url")
        and after.get("remotion_job_id") and rec.get("state")=="verified" and rec.get("fingerprint")==digest
        and rec.get("text")==TEXT and rec.get("claim_token") and rec.get("provider_receipt"),"render_or_narration_unverified")
    claims=table("studio_story_narration_claims",{"content_record_id":"eq."+PARENT,"fingerprint":"eq."+digest,"select":"*","limit":2})
    require(claims==claim_rows and len(claims)==1 and claims[0]["state"]=="verified" and claims[0]["output_record_id"]==TARGET
        and claims[0]["claim_token"]==rec["claim_token"] and claims[0]["normalized_sha256"]==rec["sha256"],"durable_narration_receipt")
    preview=after.get("studio_preview_url") or ""
    require(re.fullmatch(r"https://media\.chicagoshining\.com/studio/previews/"+TARGET+r"/jobs/[A-Za-z0-9-]+\.mp4",preview),"preview_identity")
    data=bounded(preview,64*1024*1024)
    require(data,"preview_missing")
    with tempfile.TemporaryDirectory(prefix="2853-gantry-video-") as d:
        path=Path(d)/"story.mp4";path.write_bytes(data)
        info=json.loads(subprocess.check_output(["ffprobe","-v","error","-count_frames","-show_streams","-show_format","-of","json",str(path)],timeout=45))
        v=[s for s in info["streams"] if s["codec_type"]=="video"];a=[s for s in info["streams"] if s["codec_type"]=="audio"]
        seconds=float(info["format"]["duration"])
        require(len(v)==len(a)==1 and v[0]["width"]==1080 and v[0]["height"]==1920
            and int(v[0]["nb_read_frames"])==300 and 9.95<=seconds<=10.15,"video_contract")
        p=subprocess.run(["ffmpeg","-hide_banner","-nostats","-xerror","-i",str(path),"-map","0:v:0","-map","0:a:0","-af","volumedetect","-f","null",os.devnull],capture_output=True,text=True,timeout=60)
        peak=re.search(r"max_volume:\s*(-?[0-9.]+) dB",p.stderr)
        require(p.returncode==0 and peak and float(peak.group(1))>-50,"video_decode_audio")
    require(row()==after and directives()==before_directives and request()["production_job"]["step"]=="done"
        and work().get("database_circuit_phase")=="closed","final_readback")
    print("GANTRY_BECKY_PROOF="+json.dumps({"output":11399,"frames":300,"duration":seconds,
        "bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),"peak_db":float(peak.group(1)),
        "new_narration_claims":0,"verified_adapter":True,"disabled_directives_unchanged":5,"reservation_unchanged":True,"approval_required":True}),flush=True)

if __name__=="__main__":
    try: main()
    except Exception as exc:
        print("GANTRY_BECKY_ERROR="+PHASE+"_"+(str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__),flush=True)
        sys.exit(1)
