"""Owner-local exact #11507 artifact staging. No output status or publication writes."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
OUTPUT = "5a7d3280-7433-4744-b7ce-2cc6a0c6578c"
RECORD = "recf7tWSubUEjSgWL"
JOB = "job-20261210232127-52fec3c6-a89bdde36ca6db65771c9dea7a0612c3"
NAME = "studio-PR-20261207180059-LUJ9J1-facebook-story.mp4"
FILE = "managed-v1-job-20261210232127-52fec3c6-a89bdde36ca6db65771c9dea7a0612c3-545095797dc7ae0578585a7cf9557ce7.mp4"
RENDER_URL = "https://render.chicagoshining.com/out/" + FILE
STATUS_URL = "https://render.chicagoshining.com/status/" + JOB
SIZE = 33248234
EXPECTED_COMMIT = "ca8ab4930003d1f439cc1a762ecc23aaf80644c3"


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def guard(row):
    bag = row.get("error_messages") or {}
    need(row.get("id") == OUTPUT and row.get("output_number") == 11507 and
         row.get("airtable_record_id") == RECORD and row.get("content_number") == 2365 and
         row.get("remotion_job_id") == JOB and row.get("output_filename") == NAME and
         row.get("platform") == "Facebook" and row.get("format") == "Story" and
         row.get("render_status") == "Failed" and row.get("output_status") == "In Production" and
         row.get("publish_status") == "Not Ready" and row.get("auto_publish_enabled") is False and
         row.get("publish_retry_eligible") is False and row.get("do_not_publish") is False and
         row.get("review_status") in (None, "", "Pending Review"), "output_fence")
    need(not any(row.get(k) for k in ("test_run_id", "final_file_url", "studio_preview_url",
         "publish_asset_url", "production_approved_at", "published_at", "platform_post_url",
         "platform_publish_response", "platform_publish_response_text", "publish_hold_reason",
         "studio_scheduled_at", "youtube_scheduled_publish_at")), "publication_fence")
    need(bag.get("Render_Server_URL") == RENDER_URL and bag.get("Remotion_Status_URL") == STATUS_URL and
         bag.get("Final_File_Error_Message") == "Supabase mutation not confirmed for tblrlPeboBthkplH0",
         "failure_identity")
    need(not any(bag.get(k) for k in ("Studio_R4_Render_Claim_4403",
         "Studio_Selected_Photo_Render_Claim", "Studio_Scoped_Mix_4324",
         "Final_File_ID", "Studio_Preview_R2_Key", "Studio_Media_Contract_Receipt_JSON")), "artifact_claim_fence")
    # Provider attempt/approval evidence must not be reinterpreted as authorization.
    need(not any(v not in (None, "", 0, False, "0", "false", "null") for k,v in bag.items()
         if re.search(r"container_id|platform_media_id|platform_post_id|approval_receipt|review_decision|publish.*attempt|publish.*lock|publish_started", k, re.I)), "provider_evidence")


def main(apply):
    import requests
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT))
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env", override=False)
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from render.concurrent_claim import _rest
    from render.studio_revision import render_job_revision_error
    from render.media_quality import verify_rendered_media, RECEIPT_FIELD
    from integrations.google_drive import GoogleDriveClient
    from render.settings import get_google_drive_folder_id
    from r5.processor import _ensure_versioned_preview
    from studio_produce import workload_governor as governor
    from audio.leading_silence import ffmpeg_bin

    client = AirtableClient()
    need(str(client._settings.get("supabase_url") or "").rstrip("/") == PROJECT, "project")
    manifest = json.loads((ROOT / ".smv2-deployment.json").read_text(encoding="utf-8-sig"))
    need(manifest.get("deployed_commit") == EXPECTED_COMMIT, "deployment")
    def row():
        rows = _rest(client, "platform_outputs?id=eq." + OUTPUT + "&select=*&limit=2")
        need(isinstance(rows,list) and len(rows)==1, "row_identity")
        guard(rows[0])
        return rows[0]
    def health():
        for url in ("http://127.0.0.1:3350/health","https://pipeline.chicagoshining.com/health"):
            r = requests.get(url, timeout=15, allow_redirects=False)
            need(r.status_code == 200, "health_http")
            h = r.json()
            need(h.get("ok") is True and h.get("version") == "2026-12-10-4324-story-remix" and
                 h.get("studio_write_source") == "supabase" and h.get("supabase_pipeline_writes") is True and
                 h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False and
                 h.get("recovery_producer_only_enabled") is False, "runner_health")
        need(governor.enabled(), "governor_disabled")

    health()
    with governor.resource_slot("r5_harvest", key=RECORD, limit=1, wait_seconds=0):
        before = row()
        need(not _rest(client,"studio_render_claims_4403?output_id=eq."+OUTPUT+"&select=claim_id&limit=1"),"new_claim")
        output = client.get_record(PLATFORM_OUTPUTS_TABLE, RECORD)
        need(output.get("id") == RECORD and not render_job_revision_error(output), "creative_revision")
        status = requests.get("http://127.0.0.1:3333/status/"+JOB,timeout=15,allow_redirects=False)
        need(status.status_code==200,"status_http")
        s=status.json()
        need(s.get("found") is True and s.get("jobId")==JOB and s.get("status")=="completed" and
             s.get("filename")==FILE and s.get("renderUrl")==RENDER_URL and not s.get("holdsRemotionSlot")
             and not s.get("childPid"),"terminal_identity")
        p=ROOT.parent.parent/"Remotion_Renderer"/"out"/FILE
        need(p.is_file() and not p.is_symlink() and p.resolve()==p.absolute() and p.stat().st_size==SIZE,"media_identity")
        data=p.read_bytes()
        need(len(data)==SIZE,"media_size")
        digest=hashlib.sha256(data).hexdigest()
        proof=json.loads(verify_rendered_media(output,data,job_id=JOB)[RECEIPT_FIELD])
        need(proof.get("job_id")==JOB and proof.get("sha256")==digest and proof.get("size_bytes")==SIZE and
             proof["contract"]["frames"]==300 and proof["encoded"]["encoded_frames"]==300 and
             proof["encoded"]["width"]==1080 and proof["encoded"]["height"]==1920 and
             proof["contract"]["required_audio"]=={"voiceover":True,"music":True},"media_contract")
        decoded=subprocess.run([ffmpeg_bin(),"-nostdin","-v","error","-xerror","-threads","1","-i",str(p),
                               "-map","0:v:0","-map","0:a:0","-f","null","-"],capture_output=True,timeout=120)
        need(decoded.returncode==0,"full_decode")
        drive=GoogleDriveClient()
        folder=get_google_drive_folder_id(client)
        need(re.fullmatch(r"[A-Za-z0-9_-]{10,200}",folder),"folder")
        matches=drive.list_files(query="trashed = false and name = '"+NAME+"' and '"+folder+"' in parents",
                  page_size=20,fields="files(id,name,mimeType,size,parents,md5Checksum,sha256Checksum,trashed)")
        need(len(matches)<=1,"ambiguous_drive_copies")
        if matches:
            f=matches[0]
            need(str(f.get("size"))==str(SIZE) and f.get("md5Checksum")==hashlib.md5(data,usedforsecurity=False).hexdigest()
                 and (not f.get("sha256Checksum") or f["sha256Checksum"]==digest),"existing_drive_conflict")
        basis={"job_id":JOB,"output_id":OUTPUT,"sha256":digest,"size_bytes":SIZE,"filename":NAME,"folder_id":folder}
        marker=ROOT/"issue4403-11507-existing-media-reservation.json"
        def current_reservation():
            prior=json.loads(marker.read_text(encoding="utf-8"))
            need({k:v for k,v in prior.items() if k!="drive_id"}==basis and
                 re.fullmatch(r"[A-Za-z0-9_-]{10,200}",prior.get("drive_id","")),"reservation_conflict")
            return prior
        need(row()==before,"canonical_drift")
        if not apply:
            print("OUTPUT11507_PREFLIGHT="+json.dumps({"media":proof,"full_decode":True,
                "drive_candidate_count":len(matches),"reservation_present":marker.exists(),
                "write_actions":0,"render_submissions":0},separators=(",",":")))
            return
        health()
        if marker.exists():
            reservation=current_reservation()
        else:
            drive_id=matches[0]["id"] if matches else drive.generate_file_id()
            reservation={**basis,"drive_id":drive_id}
            with marker.open("x",encoding="utf-8") as f:
                json.dump(reservation,f,sort_keys=True);f.flush();os.fsync(f.fileno())
        need(current_reservation()==reservation and
             (not matches or matches[0]["id"]==reservation["drive_id"]) and row()==before,"reservation_drift")
        stored=drive.ensure_reserved_video(folder,NAME,data,reserved_id=reservation["drive_id"])
        need(stored.get("id")==reservation["drive_id"],"drive_readback")
        need(row()==before,"canonical_drift_after_drive")
        key,url,r2=_ensure_versioned_preview(client,output_id=RECORD,content=data,job_id=JOB)
        need(key=="studio/previews/"+RECORD+"/jobs/"+JOB+".mp4" and
             url=="https://media.chicagoshining.com/"+key and
             r2=={"schema":"studio.r2-render-preview.1","key":key,"sha256":digest,"size_bytes":SIZE},"preview_readback")
        count=0;hashed=hashlib.sha256()
        with requests.get(url,headers={"User-Agent":"chicagoshining-studio-api/publish-dispatch"},
                          timeout=(10,45),stream=True,allow_redirects=False) as response:
            need(response.status_code==200,"preview_http")
            for chunk in response.iter_content(128*1024):
                count+=len(chunk);need(count<=SIZE,"preview_size");hashed.update(chunk)
        need(count==SIZE and hashed.hexdigest()==digest and row()==before,"preview_or_row_drift")
        proof.update(drive_file_id=reservation["drive_id"],preview_url=url,r2_preview_proof=r2)
        print("OUTPUT11507_STAGED="+json.dumps({"output_id":OUTPUT,"job_id":JOB,
             "before_updated_at":before["updated_at"],"media":proof,"preview_key":key,
             "drive_file_url":"https://drive.google.com/file/d/"+reservation["drive_id"]+"/view",
             "observed_utc":datetime.now(timezone.utc).isoformat(),"full_decode":True,
             "canonical_unchanged":True,"render_submissions":0,"publish_actions":0},separators=(",",":")))


if __name__=="__main__":
    if sys.argv[1:] not in (["--preflight"],["--stage-existing"]):
        raise SystemExit("Use --preflight or --stage-existing; no implicit writes.")
    try:
        main(sys.argv[1:]==["--stage-existing"])
    except Exception as exc:
        print("OUTPUT11507_BLOCKED="+(str(exc) if isinstance(exc,ValueError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__))
        raise SystemExit(1)
