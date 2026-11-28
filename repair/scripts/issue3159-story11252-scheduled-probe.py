"""One exact governed Story recovery. No publishing, approval, or schedule writes."""
import base64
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
REQUEST = "recp4apT5iDDfphbh"
PARENT = "recnsuB2LUYKwygWI"
TARGET = "recuqi61cNXruBSlf"
PAIR = {TARGET:11252,"recfaTw6FikZZzNg5":11253}
JOB = "spj-0e8e0ebc1337"
FINGERPRINT = "74db136af97d9f28c27cc8f95fc8248d316546b35bd54b0649c295eb5446c293"
SHA = "58f4f2d485d0131a77f8beadcaebe1749a0c0dd3a7bbd844fdfe3229d22f76f7"
HISTORY_CREATED = 1795633269
SIBLINGS = {"rec6Pg44RA2TwOnBW", "recabAE8rU96FLUO2", "rec6VUskSZmVWAFuY",
            "recJiX2AgCktHQi94"}
LOCAL = "http://127.0.0.1:3350"
REMOTION = "http://127.0.0.1:3333"
GATE = dt.datetime(2026,11,28,7,tzinfo=dt.timezone.utc)
PHASE = "init"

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

def require_receipt(row):
    r=receipt(row)
    if not r:
        require(row["airtable_record_id"]!=TARGET and row["render_status"]=="Blocked","missing_original_claim")
        return
    require(r.get("fingerprint")==FINGERPRINT and r.get("url")==f"https://media.chicagoshining.com/studio/previews/story-voiceover/{PARENT}/{FINGERPRINT}.mp3","receipt_identity")
    if r.get("state")=="failed":
        require(row["render_status"]=="Blocked" and not r.get("sha256"),"unexpected_failed_checksum")
    else:
        require(r.get("state") in ("prepared","verified") and r.get("history_original_sha256")==SHA and r.get("history_created_at")==HISTORY_CREATED and re.fullmatch(r"[a-f0-9]{64}",str(r.get("sha256") or "")),"history_provenance")

def target_fence(row):
    require(row["airtable_record_id"] in PAIR and row["output_number"]==PAIR[row["airtable_record_id"]]
        and row["do_not_publish"] is False and row["auto_publish_enabled"] is False
        and row["review_status"] not in ("Approved","Final Approved")
        and row["output_status"] in ("In Production","Ready for Review")
        and row["publish_status"]=="Not Ready"
        and not row.get("production_approved_at")
        and not any(row.get(key) for key in ("scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text"))
        and row["render_total_frames"]==300,"target_publication_fence")
    bag=row.get("error_messages") or {}
    require(not any(bag.get(k) for k in ("Production_Approved_At","Platform_Post_ID","Platform_Media_ID","IG_Story_Container_ID","IG_Story_Post_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At")),"target_attempt_evidence")
    require(not any(str(bag.get(k) or "") not in ("","0") for k in ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count")),"target_attempt_counter")
    require_receipt(row)
    archived=bag.get("SM_Issue3159_Legacy_Schedule_Reconciliation")
    require(isinstance(archived,dict) and archived.get("output_number")==row["output_number"]
            and archived.get("publication_authorized") is False
            and archived.get("approved") is False
            and archived.get("prior_scheduled_post_date"),"legacy_schedule_archive_missing")

# Only these two independently identified, never-approved blocked outputs.
# Archive the exact legacy values before changing the operational schedule field.
# The read-only live DO and R2 Factory audit must be fresh and complete.
LEGACY = {
    TARGET: {"uuid":"a1174675-9e19-4edb-aa75-45bafd793c6b","platform":"Instagram","date":"2026-12-21T06:16:00+00:00","revision":"2026-11-25T02:33:52.794+00:00"},
    "recfaTw6FikZZzNg5": {"uuid":"b2b76265-f655-4b8e-a923-71110afca61a","platform":"Facebook","date":"2026-12-13T06:16:00+00:00","revision":"2026-11-25T03:02:04.157+00:00"},
}
RECONCILIATION = "SM_Issue3159_Legacy_Schedule_Reconciliation"
PARENT_UUID = "665cf878-f37e-4fa1-b2e1-0b6d52b41017"
PROFILE_UUID = "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
PROFILE = "recF7UAn0LkMZZrWZ"
NULL_FENCE = ("review_status","production_approved_at","studio_scheduled_at","youtube_scheduled_publish_at",
              "published_at","platform_post_url","platform_publish_response","platform_publish_response_text",
              "publish_asset_url","final_file_url","remotion_job_id","studio_preview_url","publish_next_retry_at",
              "fb_publish_status","publish_hold_reason","publish_hold_set_at")
def utc_value(v):
    return dt.datetime.fromisoformat(v.replace("Z","+00:00"))

def validate_schedule_evidence(proof, now):
    require(proof.get("schema")=="issue3159.echo-park-reconciliation-evidence.v1"
            and proof.get("read_only") is True and proof.get("production_mutations")==0
            and proof.get("factory_recent_scan_complete") is True,"schedule_evidence_contract")
    age=(now-utc_value(proof["observed_at"])).total_seconds()
    require(0<=age<=600,"schedule_evidence_expired")
    lanes=proof.get("lanes")
    require(isinstance(lanes,list) and len(lanes)==2 and
            {l.get("lane") for l in lanes}=={PROFILE+"::instagram",PROFILE+"::facebook"},"schedule_lane_identity")
    for lane in lanes:
        ident=TARGET if lane["lane"].endswith("::instagram") else "recfaTw6FikZZzNg5"
        require(lane.get("output_record_id")==ident and lane.get("output_number")==PAIR[ident]
                and lane.get("current_occupancy") is False and lane.get("active_or_waiting") is False
                and lane.get("owner_present") is False and lane.get("quarantine_present") is False
                and lane.get("waiter_count")==0 and lane.get("retention_limit_reached") is False
                and lane.get("factory_registry_present") is True and lane.get("factory_claim_present") is False
                and lane.get("factory_group_or_job_present") is False,"schedule_or_factory_evidence_conflict")
    return proof

def legacy_patch(row, ident, proof):
    spec=LEGACY[ident]
    require(row.get("id")==spec["uuid"] and row.get("airtable_record_id")==ident and row.get("output_number")==PAIR[ident]
            and row.get("content_item_id")==PARENT_UUID and row.get("content_profile_id")==PROFILE_UUID
            and row.get("platform")==spec["platform"] and row.get("studio_output_type")=="Story"
            and row.get("output_status")=="In Production" and row.get("render_status")=="Blocked"
            and row.get("render_total_frames")==300 and row.get("output_caption")=="Let the lake breathe."
            and row.get("output_hashtags") is None and row.get("do_not_publish") is False
            and row.get("auto_publish_enabled") is None and row.get("publish_retry_eligible") is True
            and row.get("publish_status")=="Ready to Publish"
            and all(row.get(k) is None for k in NULL_FENCE)
            and utc_value(row["updated_at"])==utc_value(spec["revision"])
            and utc_value(row["scheduled_post_date"])==utc_value(spec["date"]),"legacy_revision_changed")
    bag=row.get("error_messages") or {}
    require(isinstance(bag,dict) and RECONCILIATION not in bag
            and not any(re.search(r"approval|approv|publish|schedul|container|post_id|media_id|factory|attempt",k,re.I) for k in bag),
            "legacy_publication_evidence_changed")
    require(bag.get("Remotion_Error_Message")==(
        "Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt" if ident==TARGET else
        "Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation"),
        "legacy_narration_error_changed")
    require_receipt(row)
    rec=receipt(row)
    require((ident==TARGET and rec.get("state")=="failed" and not rec.get("sha256")) or
            (ident!=TARGET and not rec),"legacy_narration_claim_changed")
    clip=(row.get("selected_assets") or {}).get("selected_clips")
    require(isinstance(clip,list) and len(clip)==1 and
            clip[0].get("asset_name")=="LA_Echo_Park_10738_01_Echo-Park-Lake_4x5_AIgenerated__9x16__fill-crop-v2.jpg","legacy_source_changed")
    archive={"schema":"issue3159.legacy-schedule-reconciliation.v1","output_number":PAIR[ident],
             "prior_scheduled_post_date":row["scheduled_post_date"],"prior_publish_status":row["publish_status"],
             "prior_auto_publish_enabled":row["auto_publish_enabled"],"prior_publish_retry_eligible":row["publish_retry_eligible"],
             "prior_updated_at":row["updated_at"],"evidence_observed_at":proof["observed_at"],
             "current_reservation_absent":True,"factory_claim_absent":True,"historical_reservation_absence_not_asserted":True,
             "approved":False,"publication_authorized":False,"actor":"issue3159-protected-reconciliation"}
    return {"scheduled_post_date":None,"publish_status":"Not Ready","auto_publish_enabled":False,
            "publish_retry_eligible":False,"error_messages":{**bag,RECONCILIATION:archive}}

def reconcile_legacy_pair(before, read_rows, patch_row, proof, now):
    # Both candidates are validated before the first write. CAS all identity,
    # exact revision, date and publication fences. A partial write is safe
    # (not publishable) but no resume occurs until both rows read back.
    validate_schedule_evidence(proof,now)
    patches={i:legacy_patch(before[i],i,proof) for i in PAIR}
    for ident in PAIR:
        live=read_rows()
        require(live==before if ident==TARGET else
                all(live[i]==before[i] for i in SIBLINGS|{ident}),"legacy_baseline_drift")
        row=before[ident]
        selector={"id":"eq."+row["id"],"airtable_record_id":"eq."+ident,"updated_at":"eq."+row["updated_at"],
                  "content_item_id":"eq."+PARENT_UUID,"content_profile_id":"eq."+PROFILE_UUID,
                  "scheduled_post_date":"eq."+row["scheduled_post_date"],"output_status":"eq.In Production",
                  "render_status":"eq.Blocked","publish_status":"eq.Ready to Publish","do_not_publish":"eq.false",
                  "auto_publish_enabled":"is.null","publish_retry_eligible":"eq.true",
                  **{k:"is.null" for k in NULL_FENCE}}
        changed=patch_row(selector,{**patches[ident],"updated_at":dt.datetime.now(dt.timezone.utc).isoformat()})
        require(isinstance(changed,list) and len(changed)==1 and changed[0].get("id")==row["id"],"legacy_cas_not_confirmed")
    after=read_rows()
    require(all(after[i]==before[i] for i in SIBLINGS),"legacy_sibling_changed")
    for ident in PAIR:
        target_fence(after[ident])
        require(all(after[ident].get(k)==v for k,v in patches[ident].items()),"legacy_readback_changed")
    return after


def observe_governor(w):
    """Check configured capacity, not artificial exclusivity of a single probe.
    Report each failed invariant; never interpret unrelated legal work as failure.
    """
    keys = ("active_jobs", "active_worker_heavy", "combined_heavy_active", "queued_jobs", "paused_jobs", "max_jobs", "worker_heavy_limit")
    sample = {k:w.get(k) for k in keys}
    sample.update({k:w.get(k) for k in ("database_circuit_phase","admission_paused","smv1_maintenance_active")})
    errors = []
    if w.get("ok") is not True or w.get("enabled") is not True: errors.append("authority")
    if any(type(sample[k]) is not int or sample[k] < 0 for k in keys): errors.append("counter_contract")
    else:
        if sample["max_jobs"] != 2 or sample["worker_heavy_limit"] != 1: errors.append("capacity_config")
        if sample["active_jobs"] + sample["active_worker_heavy"] != sample["combined_heavy_active"]: errors.append("counter_mismatch")
        if sample["combined_heavy_active"] > sample["max_jobs"] or sample["active_worker_heavy"] > sample["worker_heavy_limit"]: errors.append("capacity_exceeded")
    if sample["database_circuit_phase"] != "closed": errors.append("circuit_not_closed")
    if sample["admission_paused"] is not False or sample["smv1_maintenance_active"] is not False: errors.append("admission_or_maintenance")
    return sample, errors


LIMIT=64*1024*1024

def stream_exact_media(response, path, expected_size):
    """Reject an oversized/mismatched response before it can fill disk."""
    require(0<expected_size<=LIMIT,"media_size_budget")
    require(response.status_code==200,"media_unavailable")
    declared=response.headers.get("Content-Length")
    require(declared is None or (declared.isdecimal() and int(declared)==expected_size),"media_content_length")
    n=0
    with path.open("wb") as out:
        for chunk in response.iter_content(1024*1024):
            n+=len(chunk)
            require(n<=expected_size,"media_byte_budget")
            out.write(chunk)
    require(n==expected_size,"media_length_mismatch")

def file_sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source,"sha256").hexdigest()

def inspect(path):
    info=json.loads(subprocess.check_output(
        ["ffprobe","-v","error","-count_frames","-show_streams","-show_format","-of","json",str(path)],
        timeout=45,stderr=subprocess.DEVNULL))
    video=[s for s in info["streams"] if s["codec_type"]=="video"]
    audio=[s for s in info["streams"] if s["codec_type"]=="audio"]
    require(len(video)==len(audio)==1,"stream_contract")
    v=video[0]; dur=float(info["format"]["duration"])
    require(v["width"]==1080 and v["height"]==1920 and int(v["nb_read_frames"])==300 and 9.95<=dur<=10.15,"video_contract")
    p=subprocess.run(["ffmpeg","-hide_banner","-nostats","-xerror","-i",str(path),"-map","0:v:0","-map","0:a:0","-af","volumedetect","-f","null","NUL"],capture_output=True,text=True,timeout=60)
    peak=re.search(r"max_volume:\s*(-?[0-9.]+) dB",p.stderr)
    require(p.returncode==0 and peak and float(peak.group(1))>-50,"video_decode_or_audio")
    return {"bytes":path.stat().st_size,"sha256":file_sha256(path),"frames":300,
            "width":1080,"height":1920,"duration":dur,"peak_db":float(peak.group(1)),"decode":"PASS"}


def main():
    global PHASE
    require(dt.datetime.now(dt.timezone.utc)>=GATE,"before_owner_gate")
    marker=BASE/"outage3159-story11252-once.json"
    if marker.exists():
        print("SWEEP3159_SKIP=one_shot_marker_exists",flush=True)
        return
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
    parent_rows=table("content_items",{"airtable_record_id":"eq."+PARENT,"select":"id,airtable_record_id","limit":2})
    require(len(parent_rows)==1 and parent_rows[0]["airtable_record_id"]==PARENT,"parent_identity")
    def rows():
        rs=table("platform_outputs",{"content_item_id":"eq."+parent_rows[0]["id"],"select":"*","limit":7})
        require(len(rs)==6 and {r["airtable_record_id"] for r in rs}==SIBLINGS|set(PAIR),"sibling_identity_changed")
        return {r["airtable_record_id"]:r for r in rs}
    def job():
        rs=table("production_requests",{"airtable_record_id":"eq."+REQUEST,"select":"*","limit":2})
        require(len(rs)==1 and rs[0]["production_request_id"]=="PR-20261125013415-CD5RDS","request_identity_changed")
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
    w=work()
    sample,errors=observe_governor(w)
    print("STORY3159_GOVERNOR="+json.dumps({"phase":"preflight","sample":sample,"errors":errors}),flush=True)
    require(not errors and sample["active_jobs"]==0 and sample["queued_jobs"]==0
        and sample["combined_heavy_active"]<2,"preflight_capacity")
    paused=w["paused_jobs"]
    if not (paused>=1 and queue_state()[0]==[("paused",)]):
        print("SWEEP3159_SKIP=exact_parent_not_paused",flush=True)
        return
    # Check persisted I1 spool without claiming/recovering unrelated work.
    i1=Path(os.environ["I1_JOB_DB_PATH"])
    require(i1.is_absolute() and i1.is_file(),"i1_spool_missing")
    with sqlite3.connect(i1.resolve().as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        require(db.execute("SELECT count(*) FROM jobs WHERE status IN ('queued','running')").fetchone()[0]==0,"i1_busy")
    # Normal globally coordinated admissions remain authoritative. No lease is reset or bypassed.
    PHASE="baseline"
    before=rows()
    if any(before[i].get(k) for i in PAIR for k in ("scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","production_approved_at")) or any(before[i]["publish_status"]!="Not Ready" for i in PAIR):
        encoded=os.environ.get("ISSUE3159_LA_SCHEDULE_EVIDENCE","")
        if not encoded:
            print("SWEEP3159_SKIP=existing_schedule_or_publish_state_requires_reconciliation",flush=True)
            return
        require(len(encoded)<=16000,"schedule_evidence_size")
        proof=json.loads(base64.b64decode(encoded,validate=True))
        require(job()["step"]=="render" and queue_state()[0]==[("paused",)],"legacy_job_changed")
        require(all(before[i]["output_status"]=="Approved for Publishing" and before[i]["review_status"]=="Approved"
                    and before[i]["render_status"]=="Rendered" and before[i].get("final_file_url")
                    and before[i].get("thumbnail_url") for i in SIBLINGS),"legacy_approved_siblings_changed")
        def patch_row(selector,body):
            response=requests.patch(PROJECT+"/rest/v1/platform_outputs",params=selector,
                headers={**sb,"Prefer":"return=representation"},json=body,timeout=20)
            require(response.status_code==200,"legacy_cas_http")
            return response.json()
        PHASE="legacy_reconciliation"
        before=reconcile_legacy_pair(before,rows,patch_row,proof,dt.datetime.now(dt.timezone.utc))
        print("STORY3159_LEGACY_RECONCILIATION="+json.dumps({"outputs":[11252,11253],"archived_dates":True,
              "factory_claim_absent":True,"current_reservation_absent":True,"approval":False,
              "auto_publish":False,"retry":False,"siblings_unchanged":4}),flush=True)
    original=receipt(before[TARGET])
    require(original.get("fingerprint")==FINGERPRINT and original.get("state")=="failed" and not original.get("sha256"),"original_history_claim_changed")
    require(job()["step"]=="render","job_step_changed")
    for ident in PAIR:
        target=before[ident]
        target_fence(target)
        require(target["render_status"]=="Blocked" and target["output_status"]=="In Production"
                and not target.get("final_file_url") and not target.get("remotion_job_id"),"target_baseline_changed")
    require(all(before[i]["output_status"]=="Approved for Publishing" and before[i]["review_status"]=="Approved"
        and before[i]["render_status"]=="Rendered" and before[i].get("final_file_url") and before[i].get("thumbnail_url")
        for i in SIBLINGS),"approved_sibling_changed")
    # The deployed history recovery performs exact provider GET and original
    # checksum validation before normalization/storage; never generate new TTS.
    PHASE="pre_submit"
    require(rows()==before and job()["step"]=="render" and queue_state()[0]==[("paused",)],"baseline_drift")
    sample,errors=observe_governor(work())
    require(not errors and sample["active_jobs"]==0 and sample["queued_jobs"]==0 and sample["combined_heavy_active"]<2,"governor_drift")
    # Permanent receipt before the single POST. A failure or timeout is not
    # permission to retry; reconcile actual state before any new authorization.
    with marker.open("x",encoding="utf-8") as file:
        json.dump({"request":REQUEST,"job":JOB,"output":11252,"sha256":SHA,"at":dt.datetime.now(dt.timezone.utc).isoformat()},file)
        file.flush();os.fsync(file.fileno())
    PHASE="submit"
    response=requests.post(LOCAL+"/jobs/studio-produce/resume",headers=rh,json={"production_request_record_id":REQUEST,"resume":True},timeout=30)
    require(response.status_code==202,"submission_not_verified")
    answer=response.json()
    require(answer.get("ok") is True and answer.get("accepted") is True
        and answer.get("queued") is True and answer.get("production_request_record_id")==REQUEST,"acceptance_unverified")
    print("STORY3159_ACCEPTED_ONCE="+REQUEST,flush=True)
    PHASE="observe"
    after=None
    for _ in range(120):
        time.sleep(5)
        w=work(); current=rows(); j=job()
        sample,errors=observe_governor(w)
        print("STORY3159_GOVERNOR="+json.dumps({"phase":"observe","sample":sample,"errors":errors}),flush=True)
        require(not errors,"post_submit_governor")
        require(all(current[i]==before[i] for i in SIBLINGS),"approved_sibling_mutated")
        for ident in PAIR:
            target_fence(current[ident])
            require(all(current[ident].get(k)==before[ident].get(k) for k in ("selected_assets","render_clip_list","publish_hold_reason")),"source_or_hold_changed")
            require(current[ident]["error_messages"][RECONCILIATION]==before[ident]["error_messages"][RECONCILIATION],"legacy_archive_changed")
        require(j["step"] not in ("blocked","escalated"),"producer_blocked")
        if j["step"]=="done" and queue_state()[0]==[]:
            after={i:current[i] for i in PAIR}; break
    require(after is not None,"observe_timeout_no_retry")
    PHASE="media"
    # Same exact identity/size/stream/decode checks as the protected completed
    # Story audit; an oversized or ambiguous artifact remains an exception,
    # never grounds for replay of the original accepted request.
    if not os.getenv("PORT"): os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as g
    require(g.enabled() and not g.recovery_read_only_active() and not g.circuit_open(),"media_governor_unavailable")
    drive=GoogleDriveClient()
    proofs={}
    for ident,row in after.items():
        require(row["output_status"]=="Ready for Review" and row["render_status"]=="Rendered" and row.get("final_file_url") and row.get("remotion_job_id") and receipt(row).get("state")=="verified","factory_state_unverified")
        preview=row.get("studio_preview_url") or ""
        require(re.fullmatch(r"job-[0-9]{14}-[a-f0-9]{8}",str(row.get("remotion_job_id"))) is not None and preview==f"https://media.chicagoshining.com/studio/previews/{ident}/jobs/{row['remotion_job_id']}.mp4","preview_identity")
        match=re.fullmatch(r"https://drive\.google\.com/file/d/([A-Za-z0-9_-]{10,100})/view",str(row.get("final_file_url") or ""))
        require(match,"drive_identity")
        drive_id=match.group(1)
        require(2<=float(receipt(row).get("seconds",0))<=9.9,"narration_duration")
        with tempfile.TemporaryDirectory(prefix="3159-story-video-") as d:
            a=Path(d)/"drive.mp4"; b=Path(d)/"preview.mp4"
            with g.resource_slot("transfer",key=f"3159-sweep-{PAIR[ident]}",limit=1,wait_seconds=5):
                meta=drive.get_file(drive_id,fields="id,size,mimeType,trashed")
                size_text=str(meta.get("size") or "")
                size=int(size_text) if size_text.isdecimal() else 0
                require(meta.get("id")==drive_id and meta.get("trashed") is False and meta.get("mimeType")=="video/mp4","drive_identity_or_type")
                require(0<size<=LIMIT,"drive_size_budget")
                with requests.get("https://www.googleapis.com/drive/v3/files/"+drive_id,
                    params={"alt":"media","supportsAllDrives":"true"},
                    headers={"Authorization":"Bearer "+drive.access_token()},
                    stream=True,timeout=(5,45),allow_redirects=False) as response:
                    stream_exact_media(response,a,size)
                with requests.get(preview,stream=True,timeout=(5,45),allow_redirects=False) as response:
                    stream_exact_media(response,b,size)
                require(drive.get_file(drive_id,fields="id,size,mimeType,trashed")==meta,"drive_metadata_changed")
            first=inspect(a); second=inspect(b)
            require(first["sha256"]==second["sha256"],"drive_preview_byte_mismatch")
        proofs[str(PAIR[ident])]={**second,"drive_sha256":first["sha256"],"drive_decode":first["decode"],"render_job":row["remotion_job_id"]}
    require(len({receipt(row)["sha256"] for row in after.values()})==1,"shared_history_checksum")
    PHASE="final_readback"
    require(rows()=={**before,**after} and job()["step"]=="done" and queue_state()[0]==[],"final_readback_changed")
    sample,errors=observe_governor(work())
    print("STORY3159_GOVERNOR="+json.dumps({"phase":"final","sample":sample,"errors":errors}),flush=True)
    require(not errors,"final_governor")
    print("STORY3159_PROOF="+json.dumps({"output":11252,"outputs":[11252,11253],"sibling_records_unchanged":4,"circuit":"closed","publication_fence_preserved":True,"approval_required":True,"submissions":1,"history_original_sha256":SHA,"legacy_dates_archived":True,"media":proofs}),flush=True)

if __name__=="__main__":
    try: main()
    except Exception as exc:
        print("STORY3159_ERROR="+PHASE+"_"+(str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__),flush=True)
        sys.exit(1)
