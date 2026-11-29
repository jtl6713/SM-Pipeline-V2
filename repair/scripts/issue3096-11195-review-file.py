"""Stage one verified review candidate beside its original Drive artifact.

No output, approval, schedule, hold, provider or renderer mutation.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import subprocess
import tempfile

PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
RID="recVBua7DyEmUQs8X"
ORIGINAL="1JBTPOn0IcMZI6ycUREjRN6DFZlTY2U-u"
ORIGINAL_HASH="acd446ff705f8718cdbfd74f25039487bef0559285beb702263703f71ecf4cea"
CANDIDATE="4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1"
URL="https://media.chicagoshining.com/studio/previews/repairs/issue3096/11195/candidate-"+CANDIDATE+".mp4"
NAME="issue3096-11195-review-"+CANDIDATE+".mp4"

def require(ok,reason):
    if not ok: raise RuntimeError(reason)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def main():
    import requests
    from dotenv import load_dotenv
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    if not os.getenv("PORT"): os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    def read():
        r=requests.get(PROJECT+"/rest/v1/platform_outputs",params={"airtable_record_id":"eq."+RID,"output_number":"eq.11195","select":"*","limit":2},headers={"apikey":key,"Authorization":"Bearer "+key},timeout=25)
        require(r.ok,"canonical_read_failed")
        rows=r.json(); require(len(rows)==1,"canonical_identity")
        o=rows[0]; e=o["error_messages"]; a=e["SM_Factory_Supabase_Approval_Receipt"]
        review=e.get("Studio_3096_Reviewed_Repair_Candidate_v1",{})
        require(o["updated_at"]=="2026-11-29T19:28:10.327295+00:00"
          and review.get("candidate_sha256")==CANDIDATE
          and review.get("original_sha256")==ORIGINAL_HASH
          and review.get("candidate_drive_file_id")=="1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9"
          and review.get("candidate_preview_url")==URL
          and review.get("issue_comment_id")=="7261295345"
          and review.get("review_accepted_in_owner_chat") is True
          and review.get("candidate_bound") is False
          and review.get("mae_committed") is False
          and review.get("publication_authorized_by_this_receipt") is False
          and o["content_number"]==2312
          and o["platform"]=="Instagram" and o["output_status"]=="Approved for Publishing"
          and o["review_status"]=="Approved" and o["render_status"]=="Rendered"
          and o["publish_status"]=="Ready to Schedule" and o["auto_publish_enabled"] is True and o["do_not_publish"] is False
          and o["final_file_url"]=="https://drive.google.com/file/d/"+ORIGINAL+"/view"
          and o["render_total_frames"]==1164 and o["publish_hold_reason"]=="Music duration not verified; repair before rendering."
          and a["request_id"]=="870162cd-7e8c-44b8-9fce-3aecbb1cfe52"
          and a["scheduled"] is True and a["published"] is False
          and not any(o.get(k) for k in ("published_at","platform_post_url","platform_publish_response","platform_publish_response_text","publish_asset_url","test_run_id"))
          and not any(e.get(k) for k in ("Studio_Publish_Dispatch_Count","Publish_Attempt_Count","Studio_Publish_Dispatch_At","Publish_Locked_By","Publish_Locked_At","Platform_Post_ID","Platform_Media_ID","Instagram_Reel_Container_ID","Studio_Render_Review_Hold_Active")),"original_revision_changed")
        return o
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    with resource_slot("recovery_media_stage",key="issue3096-11195-review-file",limit=1,wait_seconds=0):
        before=read()
        drive=GoogleDriveClient()
        old=drive.get_file(ORIGINAL,fields="id,parents,mimeType,trashed")
        require(old["id"]==ORIGINAL and old["mimeType"]=="video/mp4" and old["trashed"] is False and len(old["parents"])==1,"original_folder_identity")
        folder=old["parents"][0];require(re.fullmatch(r"[A-Za-z0-9_-]+",folder),"folder_identity")
        data=bytearray()
        with requests.get(URL,stream=True,allow_redirects=False,timeout=(15,45)) as r:
            require(r.status_code==200 and r.headers.get("Content-Type","").startswith("video/"),"candidate_unavailable")
            for block in r.iter_content(262144):
                data.extend(block);require(len(data)<100*1024*1024,"candidate_size")
        require(digest(data)==CANDIDATE,"candidate_hash_mismatch")
        require(read()==before and not recovery_read_only_active() and not circuit_open(),"revision_drift")
        q=f"'{folder}' in parents and name = '{NAME}' and trashed = false"
        rows=drive.list_files(query=q,page_size=10,fields="files(id,name,mimeType,parents)")
        require(len(rows)==1 and rows[0]["id"]=="1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9","review_file_identity")
        file_id=rows[0]["id"]
        require(re.fullmatch(r"[A-Za-z0-9_-]+",file_id) and file_id!=ORIGINAL,"new_drive_identity")
        m=drive.get_file(file_id,fields="id,name,parents,mimeType,trashed")
        require(m["id"]==file_id and m["name"]==NAME and m["parents"]==[folder] and m["mimeType"]=="video/mp4" and not m["trashed"],"drive_metadata_mismatch")
        saved,mime=drive.download_file(file_id)
        require(str(mime).startswith("video/") and digest(saved)==CANDIDATE,"drive_readback_hash")
        with tempfile.TemporaryDirectory(prefix="issue3096-review-contract-") as td:
            media=Path(td)/"candidate.mp4";media.write_bytes(saved)
            meta=json.loads(subprocess.run(["ffprobe","-v","error","-show_streams","-of","json",str(media)],capture_output=True,check=True,timeout=30).stdout)
            video=[v for v in meta["streams"] if v["codec_type"]=="video"]
            audio=[v for v in meta["streams"] if v["codec_type"]=="audio"]
            require(len(video)==len(audio)==1 and video[0]["codec_name"]=="h264" and audio[0]["codec_name"]=="aac","stream_contract")
            v=video[0]
            require(v["width"]==1080 and v["height"]==1920 and int(v["nb_frames"])==900 and abs(float(v["duration"])-30)<.04 and abs(float(audio[0]["duration"])-30)<.15,"duration_geometry_contract")
            probe=subprocess.run(["ffmpeg","-nostdin","-hide_banner","-i",str(media),"-map","0:a:0","-af","volumedetect","-f","null","-"],capture_output=True,check=True,timeout=60)
            log=probe.stderr.decode(errors="replace")
            peak=re.search(r"max_volume: (-?\d+(?:\.\d+)?) dB",log)
            mean=re.search(r"mean_volume: (-?\d+(?:\.\d+)?) dB",log)
            require(peak and mean,"audio_levels_missing")
            peak=float(peak.group(1));mean=float(mean.group(1))
            require(-35<peak<0 and -50<mean<0,"audio_level_contract")
            subprocess.run(["ffmpeg","-nostdin","-v","error","-xerror","-i",str(media),"-f","null","-"],capture_output=True,check=True,timeout=120)
            encoded={"duration_seconds":float(v["duration"]),"encoded_frames":int(v["nb_frames"]),"width":v["width"],"height":v["height"],"audio_streams":len(audio),"peak_db":peak,"mean_db":mean}
        require(read()==before,"canonical_revision_changed_after_stage")
        print("ISSUE3096_REVIEW_FILE="+json.dumps({"verified":True,"output":11195,"candidate_sha256":CANDIDATE,"original_sha256":ORIGINAL_HASH,"drive_file_id":file_id,"drive_url":"https://drive.google.com/file/d/"+file_id+"/view","preview_url":URL,"canonical_revision":before["updated_at"],"size_bytes":len(saved),"encoded":encoded,"production_writes":0,"provider_writes":0,"release_authorized":False}),flush=True)

if __name__=="__main__":main()
