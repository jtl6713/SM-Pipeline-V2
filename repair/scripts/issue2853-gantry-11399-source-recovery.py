"""Protected exact source revision of one surviving Gantry Plaza Story (#2853).
Preserve the existing reservation and historical approval timestamp; never
recreate cancelled directives. One governed resume and one durable new text
claim in R4; no direct provider generation in this script.
"""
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
    require(before_request["production_job"]["step"]=="render","parent_step_changed")
    require(before["render_status"]=="Blocked" and before["output_status"]=="In Production"
        and before["publish_status"] is None and not before.get("final_file_url") and not before.get("studio_preview_url")
        and not before.get("remotion_job_id") and before["error_messages"].get("Remotion_Error_Message")==OLD_ERROR
        and not decode(before["error_messages"].get("Studio_Story_Voiceover_Receipt_JSON")),"old_story_revision_changed")
    parent=one("content_items",{"airtable_record_id":"eq."+PARENT,"select":"*"})
    require(parent["content_number"]==2346 and parent["extras"].get("Voiceover_Script")==ORIGINAL
        and parent["extras"].get("Voice_ID")=="hv8WzBOrsvuSUeIQGOCM" and parent["extras"].get("Voiceover_URL"),"parent_narration_changed")
    require(not table("platform_outputs",{"output_number":"eq.11398","select":"output_number","limit":1}),"deleted_sibling_recreated")
    sys.path.insert(0,str(BASE))
    from studio_produce.story_voiceover import GANTRY_TEXT,GANTRY_CLIP,GANTRY_URL,gantry_story_identity,fingerprint
    require(GANTRY_TEXT==TEXT and GANTRY_CLIP==(ASSET_NAME,ASSET,SOURCE_ID,DRIVE) and GANTRY_URL==URL,"deployed_source_revision_missing")
    digest=fingerprint(PARENT,parent["extras"]["Voice_ID"],TEXT,10.0)
    require(digest!=OLD_FINGERPRINT and not table("studio_story_narration_claims",{"content_record_id":"eq."+PARENT,"fingerprint":"eq."+digest,"select":"fingerprint","limit":1}),"new_narration_already_claimed")
    old=before["selected_assets"]; old_clips=before["render_clip_list"]
    require(len(old["selected_clips"])==len(old_clips)==1
        and old["selected_clips"][0]["media_asset_record_id"]=="recyZDlKFe2uG4KiZ"
        and old_clips[0]["mediaAssetRecordId"]=="recyZDlKFe2uG4KiZ"
        and old["target_total_frames"]==300 and old_clips[0]["durationFrames"]==300,"old_source_revision_changed")
    PHASE="asset"
    asset=one("media_assets",{"airtable_record_id":"eq."+ASSET,"select":"*"})
    require(asset["active"] is True and asset["do_not_use"] is False and asset["asset_status"]=="Available"
        and asset["asset_name"]==ASSET_NAME and asset["google_drive_file_id"]==DRIVE
        and asset["metadata"].get("rights_status")=="Owned"
        and asset["metadata"].get("location")=="Gantry Plaza State Park, Long Island City, Queens, New York City"
        and asset["metadata"].get("time_of_day")=="Golden Hour","asset_authority_changed")
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    PHASE="asset_drive_client"
    # Protected Ops is a different process from the healthy Runner and may
    # inherit PORT as a nonnumeric binding. load_settings parses it even for
    # non-listening Drive/R2 clients. Use the already verified local Runner
    # port only in this one-shot child; never write .env or restart services.
    try:
        int(os.environ.get("PORT","3350"))
    except ValueError:
        os.environ["PORT"]="3350"
        print("GANTRY2853_CHILD_PORT_NORMALIZED",flush=True)
    from config import load_settings
    load_settings.cache_clear()
    drive=GoogleDriveClient()
    PHASE="asset_drive_metadata"
    meta=drive.get_file(DRIVE,fields="id,mimeType,size,trashed")
    require(meta["id"]==DRIVE and not meta.get("trashed") and meta.get("mimeType")=="image/jpeg"
        and 0<int(meta.get("size",0))<=8*1024*1024,"asset_file_identity")
    PHASE="asset_drive_bytes"
    raw,mime=drive.download_file(DRIVE,timeout=40)
    require(len(raw)==int(meta["size"]) and mime.split(";")[0]=="image/jpeg","asset_file_read")
    PHASE="asset_decode"
    with tempfile.TemporaryDirectory(prefix="2853-gantry-image-") as d:
        path=Path(d)/"source.jpg";path.write_bytes(raw)
        result=subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(path)],timeout=20)
        info=json.loads(result.decode("utf-8-sig"))
        st=info["streams"][0]
        require(st["codec_name"]=="mjpeg" and abs(st["width"]/st["height"]-9/16)<0.01,"asset_portrait_contract")
        subprocess.run(["ffmpeg","-nostdin","-v","error","-xerror","-i",str(path),"-frames:v","1","-f","null",os.devnull],check=True,timeout=20)
    PHASE="asset_existing_preview"
    # A previous attempt verified Drive bytes and submitted this unique key.
    # Reconcile public delivery before overwriting anything. A cache-busting
    # read distinguishes stale negative cache from missing/wrong object.
    def preview_read(url):
        with requests.get(url,timeout=(5,30),stream=True,allow_redirects=False,
                          headers={"Cache-Control":"no-cache","Accept":"image/jpeg"}) as response:
            if response.status_code==404: return None
            require(response.status_code==200,"preview_http_status")
            data=bytearray()
            for chunk in response.iter_content(65536):
                data.extend(chunk);require(len(data)<=8*1024*1024,"preview_size_bound")
            return bytes(data)
    fresh_url=URL+"?verify="+hashlib.sha256(raw).hexdigest()[:20]
    existing=preview_read(fresh_url)
    if existing is None:
        PHASE="asset_preview_upload"
        uploaded=R2UploadClient().put_object(KEY,raw,"image/jpeg")
        require(isinstance(uploaded,dict) and uploaded.get("ok") is True
            and uploaded.get("key")==KEY and uploaded.get("public_url")==URL
            and ("size" not in uploaded or uploaded["size"]==len(raw)),"upload_receipt_mismatch")
    else:
        require(existing==raw,"staged_asset_collision")
    PHASE="asset_preview_readback"
    for _ in range(6):
        checked=preview_read(fresh_url)
        plain=preview_read(URL)
        if checked==raw and plain==raw: break
        require(checked is None or checked==raw,"fresh_preview_byte_mismatch")
        require(plain is None or plain==raw,"plain_preview_byte_mismatch")
        time.sleep(5)
    require(checked==raw,"fresh_preview_missing")
    require(plain==raw,"plain_preview_negative_cache")
    print("GANTRY2853_ASSET="+json.dumps({"asset":ASSET_NAME,"sha256":hashlib.sha256(raw).hexdigest(),"width":st["width"],"height":st["height"]}),flush=True)
    PHASE="exact_rearm"
    require(row()==before and request()==before_request and directives()==before_directives and queue()==initial_queue and idle(work()),"pre_rearm_drift")
    idle_renderer()
    marker=BASE/"issue2853-gantry-11399-source-revision-once.json"
    with marker.open("x",encoding="utf-8") as file:
        json.dump({"output":11399,"request":REQUEST,"job":JOB,"old_fingerprint":OLD_FINGERPRINT,
                   "new_fingerprint":digest,"asset_sha256":hashlib.sha256(raw).hexdigest(),"at":dt.datetime.now(dt.timezone.utc).isoformat()},file)
        file.flush();os.fsync(file.fileno())
    selected=copy.deepcopy(old);clips=copy.deepcopy(old_clips)
    selected["selected_clips"][0].update({"url":URL,"src":URL,"asset_name":ASSET_NAME,"media_asset_record_id":ASSET,
        "source_asset_id":SOURCE_ID,"google_drive_file_id":DRIVE,"google_drive_url":asset["google_drive_url"]})
    clips[0].update({"url":URL,"src":URL,"assetName":ASSET_NAME,"mediaAssetRecordId":ASSET,"googleDriveFileId":DRIVE})
    selected["render_prep"]["render_clip_list_json"]=json.dumps(clips,separators=(",",":"))
    bag=dict(before["error_messages"])
    bag.update({"Clip_1_URL":URL,"Selected_Clip_1_URL":URL,"Selected_Clip_1_Media_Asset_ID":ASSET,
        "Asset_Selection_Notes":"Owner-authorized exact Gantry Plaza sunset source revision #2853; source Drive bytes verified.",
        "Studio_Gantry_Recovery_Revision":"2853-gantry-verified-v1",
        "Studio_Gantry_Previous_Fingerprint":OLD_FINGERPRINT,"Studio_Gantry_Source_SHA256":hashlib.sha256(raw).hexdigest()})
    for k in ("Remotion_Error_Message","Final_File_Error_Message","Remotion_Status_URL","Remotion_Props_JSON","Render_Server_URL"):
        bag.pop(k,None)
    patch={"selected_assets":selected,"render_clip_list":clips,
        "output_caption":CAPTION,"output_hashtags":CAPTION.rsplit("\n\n",1)[-1],
        "thumbnail_url":URL,"render_status":"Waiting in Render Queue","publish_status":"Not Ready",
        "auto_publish_enabled":False,"error_messages":bag,"updated_at":dt.datetime.now(dt.timezone.utc).isoformat()}
    filters={"id":"eq."+before["id"],"airtable_record_id":"eq."+TARGET,"output_number":"eq.11399",
        "updated_at":"eq."+before["updated_at"],"render_status":"eq.Blocked","output_status":"eq.In Production",
        "scheduled_post_date":"eq."+before["scheduled_post_date"],"production_approved_at":"eq."+before["production_approved_at"],
        "review_status":"is.null","publish_status":"is.null","studio_scheduled_at":"is.null",
        "published_at":"is.null","final_file_url":"is.null","studio_preview_url":"is.null",
        "remotion_job_id":"is.null","do_not_publish":"eq.false","auto_publish_enabled":"is.null",
        "error_messages->>Remotion_Error_Message":"eq."+OLD_ERROR}
    res=requests.patch(PROJECT+"/rest/v1/platform_outputs",params=filters,headers={**sb,"Prefer":"return=representation"},json=patch,timeout=20)
    require(res.status_code==200 and len(res.json())==1,"source_revision_cas_failed")
    revised=row();fence(revised)
    require(revised["selected_assets"]==selected and revised["render_clip_list"]==clips
        and revised["output_caption"]==CAPTION and revised["render_status"]=="Waiting in Render Queue"
        and revised["publish_status"]=="Not Ready" and directives()==before_directives
        and request()==before_request and queue()==initial_queue and idle(work()),"source_revision_readback")
    print("GANTRY2853_REARMED=11399",flush=True)
    PHASE="submit"
    answer=requests.post(LOCAL+"/jobs/studio-produce/resume",headers=rh,
        json={"production_request_record_id":REQUEST,"resume":True},timeout=30)
    require(answer.status_code==202 and answer.json().get("accepted") is True
        and answer.json().get("queued") is True and answer.json().get("production_request_record_id")==REQUEST,"acceptance_unverified")
    print("GANTRY2853_ACCEPTED_ONCE="+REQUEST,flush=True)
    PHASE="observe"
    after=None
    for _ in range(90):
        time.sleep(5)
        current=row();fence(current)
        require(directives()==before_directives,"cancelled_directives_changed")
        require(current["selected_assets"]["selected_clips"][0]["url"]==URL and current["output_caption"]==CAPTION,"creative_source_changed")
        j=request()["production_job"]
        require(j["step"] not in ("blocked","escalated"),"producer_blocked")
        if j["step"]=="done": after=current;break
    require(after is not None,"observe_timeout_no_retry")
    PHASE="media"
    rec=decode(after["error_messages"].get("Studio_Story_Voiceover_Receipt_JSON"))
    require(after["render_status"]=="Rendered" and after["output_status"]=="Ready for Review" and after.get("final_file_url")
        and after.get("remotion_job_id") and rec.get("state")=="verified" and rec.get("fingerprint")==digest
        and rec.get("text")==TEXT and rec.get("claim_token") and rec.get("provider_receipt"),"render_or_narration_unverified")
    claims=table("studio_story_narration_claims",{"content_record_id":"eq."+PARENT,"fingerprint":"eq."+digest,"select":"*","limit":2})
    require(len(claims)==1 and claims[0]["state"]=="verified" and claims[0]["output_record_id"]==TARGET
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
    print("GANTRY2853_PROOF="+json.dumps({"output":11399,"frames":300,"duration":seconds,
        "bytes":len(data),"sha256":hashlib.sha256(data).hexdigest(),"peak_db":float(peak.group(1)),
        "new_narration_claims":1,"disabled_directives_unchanged":5,"reservation_unchanged":True,"approval_required":True}),flush=True)

if __name__=="__main__":
    try: main()
    except Exception as exc:
        print("GANTRY2853_ERROR="+PHASE+"_"+(str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__),flush=True)
        sys.exit(1)
