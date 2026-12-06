"""Exact Geneva #3334 recovery: reconstruct already paid audio; never synthesize."""
import hashlib
import json
import re
import sys
import threading
import uuid
from datetime import datetime, timezone
from urllib.parse import quote

REQUEST = "recR6L9zaB206JLnO"
PARENT = "reczgaSUWtJzvZEh0"
IDEA = "rec9892fa65d1ab7e"
RID = "a1ea526d-9352-4a8e-b63b-bd4859aa6ee0"
CID = "32a4ac1c-21dd-43e1-b236-ba8e265de8df"
PROFILE = "3d0d5221-9e53-4513-972c-67b70963a97d"
VOICE = "xVQH621DS3eyBYrseRt5"
LEASE = "tts-lease:1796573165531:2ebd9d9d5efc:5609749b8ec8579e"
ASSETS = ["rec7jyhTd3EdJUsXY","rec9kdcQwby90czsJ","recInPkrEDwPcqx9t","recLjceoc8HuTaP4u","recKYH1WyELS7bsr7","recJuSbB0IfcJi0C2"]
START = 1796573165
END = 1796573200
MODEL = "eleven_multilingual_v2"
MAX_AUDIO = 8 * 1024 * 1024

def need(ok, code):
    if not ok:
        raise RuntimeError(code)

def stamp():
    return datetime.now(timezone.utc).isoformat()

def match_history(page, texts):
    need(isinstance(page,dict) and page.get("has_more") is False,"history_incomplete")
    need(len(texts)==len(set(texts))==6,"scene_texts_not_unique")
    result=[]
    for text in texts:
        matches=[x for x in page.get("history",[]) if
                 x.get("text")==text and x.get("voice_id")==VOICE and
                 x.get("model_id")==MODEL and x.get("source")=="TTS" and
                 isinstance(x.get("date_unix"),int) and START<=x["date_unix"]<=END]
        need(len(matches)==1,"history_scene_missing_or_ambiguous")
        item=matches[0]
        need(re.fullmatch(r"[A-Za-z0-9_-]{8,128}",item.get("history_item_id") or "") and
             item.get("request_id") and item.get("content_type")=="audio/mpeg","history_identity_invalid")
        result.append(item)
    need(len({x["history_item_id"] for x in result})==len({x["request_id"] for x in result})==6 and
         [x["date_unix"] for x in result]==sorted(x["date_unix"] for x in result),"history_order_or_identity_invalid")
    return result

def main():
    import requests
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE, PRODUCTION_REQUESTS_TABLE
    from config import load_settings
    from supabase_pipeline import _rest, supabase_configured, studio_write_source
    from studio_produce import workload_governor as gov
    from studio_produce.timed_script import timed_script_from_request
    from p2.voiceover_claim import script_fingerprint, drive_voiceover_url
    from p2.narration_provenance import encode_receipt, narration_identity, timeline_hash
    from p2.elevenlabs_client import resolve_content_voice_identity
    from p2.constants import VOICEOVER_DRIVE_FOLDER_ID, PIPELINE_SETTING_NORMALIZER_URL
    from p2.normalizer_client import normalize_voiceover, normalization_details
    from p2.timed_script_voiceover import synthesize_timed_script_voiceover
    from audio.voiceover_duration import probe_audio_duration_bytes
    from item4.settings import pipeline_settings
    from integrations.google_drive import GoogleDriveClient
    from render.fields import field_str
    settings=load_settings()
    need(supabase_configured(settings) and studio_write_source(settings)=="supabase" and
         settings["supabase_url"]=="https://vkwvscgisqsbuwagdvtb.supabase.co" and gov.enabled(),"canonical_authority_unverified")
    def read(path):
        rows=_rest(settings,path,"GET")
        need(isinstance(rows,list),"canonical_read_failed")
        return rows
    def one(path):
        rows=read(path)
        need(len(rows)==1,"canonical_identity_not_unique")
        return rows[0]
    client=AirtableClient()
    def check():
        r=one("production_requests?id=eq."+RID+"&select=*&limit=2")
        c=one("content_items?id=eq."+CID+"&select=*&limit=2")
        e=c.get("extras") or {}
        job=r.get("production_job") or {}
        need(r["airtable_record_id"]==REQUEST and r["promoted_content_item_id"]==CID and
             r["request_status"]=="Submitted" and r["master_asset_status"]=="Ready" and
             r["output_plan_status"]=="Ready" and r["variant_status"]=="Ready" and
             job.get("job_id")=="spj-e6b6fb230dec" and job.get("step")=="escalated" and
             job.get("error")=="voiceover_claim_or_attempt_reconciliation_required" and
             c["airtable_record_id"]==PARENT and c["production_request_id"]==RID and
             c["content_profile_id"]==PROFILE and c["voiceover_status"]=="Ready" and
             e.get("Voiceover_Normalization_Details")==LEASE and not e.get("Voiceover_URL") and
             not e.get("Voiceover_Google_Drive_File_ID"),"exact_claim_or_request_changed")
        idea=one("idea_candidates?id=eq."+r["idea_candidate_id"]+"&select=*&limit=2")
        need(idea["airtable_record_id"]==IDEA and idea["status"]=="Promoted" and
             not (idea.get("payload") or {}).get("Studio_Hold_At"),"idea_hold_or_identity_changed")
        rows=read("production_request_outputs?production_request_id=eq."+RID+"&enabled=eq.true&select=*&limit=7")
        outputs=read("platform_outputs?content_item_id=eq."+CID+"&select=id,scheduled_post_date,published_at,remotion_job_id,review_status,auto_publish_enabled&limit=7")
        need(len(rows)==6 and len(outputs)==2 and
             {x["platform_output_id"] for x in rows if x["platform_output_id"]}=={x["id"] for x in outputs} and
             all(not x["scheduled_at"] for x in rows) and
             all(not x["published_at"] and not x["scheduled_post_date"] and not x["remotion_job_id"] and
                 x["review_status"]=="Pending Review" and x["auto_publish_enabled"] is False for x in outputs),"destination_state_changed")
        request=client.get_record(PRODUCTION_REQUESTS_TABLE,REQUEST)
        item=client.get_record(CONTENT_ITEMS_TABLE,PARENT)
        timeline=timed_script_from_request(request)
        scenes=(timeline or {}).get("segments") or []
        script=field_str(item,"Voiceover_Script")
        need(resolve_content_voice_identity(item,client=client)==(PROFILE,VOICE) and
             script_fingerprint(VOICE,script)==LEASE.rsplit(":",1)[-1] and
             len(scenes)==6 and [s["asset_id"] for s in scenes]==ASSETS and
             " ".join(s["voiceover_text"] for s in scenes)==script and
             abs(timeline["duration_seconds"]-30.093)<0.001,"script_profile_or_assets_changed")
        return r,c,item,timeline,script
    original=check()
    token=str(uuid.uuid4())
    need(gov.claim_worker_heavy(IDEA,token),"governor_not_admitted")
    stop=threading.Event()
    lost=threading.Event()
    def beat():
        while not stop.wait(20):
            try:
                if not gov.renew_worker_heavy(IDEA,token):
                    lost.set()
                    return
            except Exception:
                lost.set()
                return
    t=threading.Thread(target=beat,daemon=True)
    t.start()
    def fence():
        need(not lost.is_set() and gov.renew_worker_heavy(IDEA,token),"lease_lost")
        current=check()
        need(current[0]["updated_at"]==original[0]["updated_at"] and
             current[1]["updated_at"]==original[1]["updated_at"] and
             timeline_hash(current[3])==timeline_hash(original[3]),"canonical_revision_changed")
        return current
    try:
        r,c,item,timeline,script=fence()
        key=str(settings.get("elevenlabs_api_key") or "").strip().strip('"').strip("'")
        need(bool(key),"history_credential_unavailable")
        headers={"xi-api-key":key,"Accept":"application/json"}
        page=requests.get("https://api.elevenlabs.io/v1/history",headers=headers,
                          params={"voice_id":VOICE,"model_id":MODEL,"source":"TTS","page_size":100,
                                  "date_after_unix":START-1,"date_before_unix":END+1},
                          timeout=(5,30),allow_redirects=False)
        need(page.status_code==200,"history_lookup_failed")
        texts=[x["voiceover_text"] for x in timeline["segments"]]
        history=match_history(page.json(),texts)
        cached={}
        receipts=[]
        for row,text in zip(history,texts):
            ident=row["history_item_id"]
            with requests.get("https://api.elevenlabs.io/v1/history/"+ident+"/audio",
                              headers={**headers,"Accept":"audio/mpeg"},stream=True,
                              timeout=(5,30),allow_redirects=False) as response:
                need(response.status_code==200,"history_audio_unavailable")
                raw=bytearray()
                for chunk in response.iter_content(65536):
                    raw.extend(chunk)
                    need(len(raw)<=MAX_AUDIO,"history_audio_too_large")
            need(len(raw)>32 and probe_audio_duration_bytes(raw)>1,"history_audio_invalid")
            cached[text]=bytes(raw)
            receipts.append({"provider":"elevenlabs","requested_voice_id":VOICE,
                "request_id":row["request_id"],"history_item_id":ident,
                "audio_sha256":hashlib.sha256(raw).hexdigest(),"date_unix":row["date_unix"]})
        print("geneva_paid_scenes_recovered=6",flush=True)
        normalizer=pipeline_settings(client).get(PIPELINE_SETTING_NORMALIZER_URL)
        need(bool(normalizer),"normalizer_unavailable")
        def existing_audio(text,*,voice_id,speed=1.0):
            need(voice_id==VOICE and text in cached and speed==1.0,"unexpected_scene_request")
            return cached[text]
        def normalize_scene(raw,index,text):
            return normalize_voiceover(raw,filename=f"geneva3334_scene_{index}.mp3",normalizer_base_url=normalizer)[1]
        raw,_,seconds=synthesize_timed_script_voiceover(timeline,voice_id=VOICE,synthesize=existing_audio,
            normalize_segment=normalize_scene,quiet_tts_attempts=1)
        details,audio=normalize_voiceover(raw,filename="geneva3334_voice.mp3",normalizer_base_url=normalizer)
        duration=probe_audio_duration_bytes(audio)
        need(abs(duration-30.093)<0.15 and len(seconds)==6,"recovered_audio_duration_changed")
        scale=duration/sum(seconds)
        need(all(abs(seconds[i]*scale-timeline["segments"][i]["duration_seconds"])<0.15 for i in range(6)),
             "recovered_scene_boundaries_changed")
        digest=hashlib.sha256(audio).hexdigest()
        fence()
        drive=GoogleDriveClient()
        content_id=field_str(item,"Content_ID") or PARENT
        need(re.fullmatch(r"[A-Za-z0-9_-]+",content_id),"unsafe_content_filename")
        name=content_id+"_voice_normalized.mp3"
        repair_name=content_id+"_voice_3334_"+digest[:16]+".mp3"
        files=drive.list_files(query="'"+VOICEOVER_DRIVE_FOLDER_ID+"' in parents and trashed=false and (name='"+name+"' or name='"+repair_name+"')",page_size=100)
        matches=[]
        for file in files:
            data,_=drive.download_file(file["id"])
            need(hashlib.sha256(data).hexdigest()==digest,"existing_voice_file_requires_reconciliation")
            matches.append(file["id"])
        need(len(matches)<=1,"ambiguous_drive_voice_files")
        fence()
        if matches:
            file_id=matches[0]
            file=drive.get_file(file_id)
        else:
            file=drive.upload_and_share(VOICEOVER_DRIVE_FOLDER_ID,repair_name,audio,"audio/mpeg")
            file_id=file.get("id")
        need(bool(file_id),"voice_file_unconfirmed")
        actual,_=drive.download_file(file_id)
        need(hashlib.sha256(actual).hexdigest()==digest,"voice_file_hash_mismatch")
        need(any(x.get("type")=="anyone" and x.get("role")=="reader" for x in drive.list_file_permissions(file_id)),"voice_file_access_unconfirmed")
        url=drive_voiceover_url(file,file_id)
        need(bool(url),"voice_url_missing")
        r,c,item,timeline,script=fence()
        moment=stamp()
        receipt=encode_receipt(normalization_details(details)+" | recovered original six paid scenes #3334",
            narration_identity(PARENT,PROFILE,VOICE,script,timeline),file_id=file_id,url=url,audio=audio,
            generated_at=moment,attempt=LEASE,provider_receipts=receipts)
        extras={**c["extras"],"Voiceover_URL":url,"Voiceover_Google_Drive_File_ID":file_id,
                "Voiceover_Normalization_Details":receipt,"Voiceover_Normalization_Status":"Normalized",
                "Voiceover_Normalized_At":moment,"Voiceover_Render_Volume":"1",
                "Voiceover_Duration_Seconds":round(duration,3),"Voiceover_Status":"Generated",
                "studio_geneva_paid_narration_recovery_3334":{"original_claim":LEASE,"scene_count":6,
                     "audio_sha256":digest,"at":moment,"provider_post_calls":0}}
        path="content_items?id=eq."+CID+"&updated_at=eq."+quote(c["updated_at"],safe="")+"&select=id,voiceover_status,extras"
        saved=_rest(settings,path,"PATCH",{"extras":extras,"voiceover_status":"Generated","updated_at":moment},prefer="return=representation")
        need(isinstance(saved,list) and len(saved)==1 and saved[0]["id"]==CID,"voice_receipt_commit_unconfirmed")
        actual=one("content_items?id=eq."+CID+"&select=id,voiceover_status,extras&limit=2")
        need(actual["voiceover_status"]=="Generated" and actual["extras"]["Voiceover_Normalization_Details"]==receipt and
             actual["extras"]["Voiceover_Google_Drive_File_ID"]==file_id,"voice_receipt_readback_failed")
        print("geneva_paid_narration_recovered=PASS",flush=True)
    finally:
        stop.set()
        t.join(timeout=2)
        gov.release_worker_heavy(IDEA,token)

if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        msg=str(exc)
        print("geneva_narration_repair_failed="+(msg if re.fullmatch(r"[a-z_]+",msg) else type(exc).__name__),flush=True)
        sys.exit(1)
