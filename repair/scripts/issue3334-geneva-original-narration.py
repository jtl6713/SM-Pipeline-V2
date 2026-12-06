"""Exact Geneva recovery: retrieve original paid scenes, never generate TTS."""
import hashlib, json, math, re, uuid, threading
from datetime import datetime, timezone
from urllib.parse import quote
IDEA="rec9892fa65d1ab7e"
REQUEST="a1ea526d-9352-4a8e-b63b-bd4859aa6ee0"
PARENT="32a4ac1c-21dd-43e1-b236-ba8e265de8df"
PARENT_REC="reczgaSUWtJzvZEh0"
PROFILE="3d0d5221-9e53-4513-972c-67b70963a97d"
VOICE="xVQH621DS3eyBYrseRt5"
CLAIM="tts-lease:1796573165531:2ebd9d9d5efc:5609749b8ec8579e"
START=1796573165
END=1796573199
ORDER=["rec7jyhTd3EdJUsXY","rec9kdcQwby90czsJ","recInPkrEDwPcqx9t","recLjceoc8HuTaP4u","recKYH1WyELS7bsr7","recJuSbB0IfcJi0C2"]
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def now():
    return datetime.now(timezone.utc).isoformat()
def choose(history,text):
    found={}
    for item in history:
        if item.get("text")==text and item.get("voice_id")==VOICE and item.get("model_id")=="eleven_multilingual_v2" and item.get("source")=="TTS" and START<=int(item.get("date_unix") or 0)<=END:
            ident=item.get("history_item_id","")
            need(re.fullmatch(r"[A-Za-z0-9_-]{8,128}",ident),"invalid_history_identity")
            found[ident]=item
    need(len(found)==1,"original_scene_history_not_unique")
    return next(iter(found.values()))
def run():
    import requests
    from config import load_settings
    from supabase_pipeline import _rest, studio_write_source, supabase_configured
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE
    from render.fields import field_str
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as gov
    from studio_produce.timed_script import timed_script_from_request
    from p2.elevenlabs_client import resolve_content_voice_identity
    from p2.voiceover_claim import script_fingerprint, drive_voiceover_url
    from p2.narration_provenance import narration_identity, encode_receipt, receipt_matches, read_receipt
    from p2.timed_script_voiceover import synthesize_timed_script_voiceover
    from p2.normalizer_client import normalize_voiceover, normalization_details
    from p2.constants import PIPELINE_SETTING_NORMALIZER_URL,VOICEOVER_DRIVE_FOLDER_ID
    from item4.settings import pipeline_settings
    from audio.voiceover_duration import probe_audio_duration_bytes
    from audio.speech_activity import is_quiet_speech
    settings=load_settings()
    need(supabase_configured(settings) and studio_write_source(settings)=="supabase" and settings["supabase_url"]=="https://vkwvscgisqsbuwagdvtb.supabase.co" and gov.enabled(),"authority_gate")
    def one(path):
        result=_rest(settings,path,"GET")
        need(isinstance(result,list) and len(result)==1,"exact_row_unavailable")
        return result[0]
    reqpath="production_requests?id=eq."+REQUEST+"&select=*&limit=2"
    parpath="content_items?id=eq."+PARENT+"&select=*&limit=2"
    def preflight():
        r,p=one(reqpath),one(parpath)
        e=p["extras"]
        need(r["airtable_record_id"]=="recR6L9zaB206JLnO" and r["idea_candidate_id"]=="8c70391e-4c4d-46db-8644-257d85c4d040" and r["promoted_content_item_id"]==PARENT and r["request_status"] in ("Submitted","Promoted") and p["airtable_record_id"]==PARENT_REC and p["production_request_id"]==REQUEST and p["content_profile_id"]==PROFILE and p["content_number"]==2348,"owner_changed")
        need(r["master_asset_status"]=="Ready" and r["output_plan_status"]=="Ready" and r["variant_status"]=="Ready" and [a.get("media_asset_record_id") for a in r["master_assets"]]==ORDER and "[selected-vo-intake.1]" in r["production_notes"],"selection_changed")
        need(e.get("Voiceover_Normalization_Details")==CLAIM and not e.get("Voiceover_URL") and not e.get("Voiceover_Google_Drive_File_ID") and p["voiceover_status"]=="Ready" and not e.get("Test_Run_ID"),"claim_changed")
        need(datetime.now(timezone.utc).timestamp()>START+1200,"claim_still_fresh")
        t=timed_script_from_request({"fields":{"Production_Notes":r["production_notes"]}})
        need(t and [s.get("asset_id") for s in t["segments"]]==ORDER and abs(t["duration_seconds"]-30.093)<0.002 and all(s.get("voiceover_text") and not s.get("silent") for s in t["segments"]),"timeline_changed")
        script=" ".join(s["voiceover_text"] for s in t["segments"])
        need(script==e["Voiceover_Script"] and script_fingerprint(VOICE,script)==CLAIM.rsplit(":",1)[1],"script_changed")
        need(resolve_content_voice_identity({"id":PARENT_REC},client=client)==(PROFILE,VOICE),"voice_changed")
        idea=one("idea_candidates?id=eq."+r["idea_candidate_id"]+"&select=id,status,content_profile_id,payload&limit=2")
        need(idea["status"]=="Promoted" and idea["content_profile_id"]==PROFILE and not idea["payload"].get("Studio_Hold_At") and idea["payload"].get("Promoted_Content_Record_ID")==PARENT_REC,"idea_changed")
        return r,p,t,script
    client=AirtableClient()
    r,p,t,script=preflight()
    baseline=r["production_notes"]
    token=str(uuid.uuid4())
    need(gov.claim_worker_heavy(IDEA,token),"governor_not_admitted")
    stop=threading.Event()
    lost=threading.Event()
    def beat():
        while not stop.wait(25):
            try:
                if not gov.renew_worker_heavy(IDEA,token): lost.set(); return
            except Exception: lost.set(); return
    thread=threading.Thread(target=beat,daemon=True);thread.start()
    def guard():
        need(not lost.is_set() and gov.renew_worker_heavy(IDEA,token),"governor_lease_lost")
        rr,pp,tt,ss=preflight()
        need(rr["production_notes"]==baseline and tt==t and ss==script,"revision_changed")
        return pp
    try:
        guard()
        key=str(settings.get("elevenlabs_api_key") or "").strip().strip('"').strip("'")
        need(bool(key),"history_key_unavailable")
        headers={"xi-api-key":key}
        def get(path,params=None,audio=False):
            response=requests.get("https://api.elevenlabs.io/v1/history"+path,params=params,headers={**headers,"Accept":"audio/mpeg" if audio else "application/json"},timeout=30,allow_redirects=False)
            need(response.status_code==200,"history_read_failed")
            need(0<len(response.content)<8388608,"history_response_invalid")
            return response.content if audio else response.json()
        parts={};receipts=[]
        for scene in t["segments"]:
            text=scene["voiceover_text"]
            params={"voice_id":VOICE,"model_id":"eleven_multilingual_v2","source":"TTS","search":text,"date_after_unix":START-1,"date_before_unix":END+1,"page_size":50}
            all_items=[]
            for _ in range(4):
                page=get("",params)
                need(isinstance(page.get("history"),list),"history_page_invalid")
                all_items.extend(page["history"])
                if page.get("has_more") is False: break
                cursor=page.get("last_history_item_id")
                need(cursor and cursor!=params.get("start_after_history_item_id"),"history_cursor_invalid")
                params["start_after_history_item_id"]=cursor
            else: raise RuntimeError("history_incomplete")
            entry=choose(all_items,text)
            ident=entry["history_item_id"]
            audio=get("/"+ident+"/audio",audio=True)
            need(len(audio)>128 and not is_quiet_speech(audio),"history_audio_invalid")
            parts[text]=audio
            receipts.append({"provider":"elevenlabs","requested_voice_id":VOICE,"history_item_id":ident,"request_id":entry.get("request_id"),"audio_sha256":hashlib.sha256(audio).hexdigest(),"recovered_from_history":True,"date_unix":entry["date_unix"]})
        need(len(parts)==6 and len({x["history_item_id"] for x in receipts})==6 and [x["date_unix"] for x in receipts]==sorted(x["date_unix"] for x in receipts),"original_attempt_sequence_invalid")
        print("geneva_original_six_paid_scenes=PASS",flush=True)
        guard()
        shaped=client.get_record(CONTENT_ITEMS_TABLE,PARENT_REC)
        content_id=field_str(shaped,"Content_ID") or PARENT_REC
        need(re.fullmatch(r"[A-Za-z0-9_-]+",content_id),"content_filename_invalid")
        normalizer=pipeline_settings(client).get(PIPELINE_SETTING_NORMALIZER_URL)
        need(bool(normalizer),"normalizer_unavailable")
        scene_metrics=[]
        def original(text,*,voice_id,speed):
            need(voice_id==VOICE and speed==1.0 and text in parts,"unexpected_synthesis_request")
            return parts[text]
        def normalize_scene(raw,index,text):
            payload,data=normalize_voiceover(raw,filename=f"{content_id}_voice_scene_{index:02d}.mp3",normalizer_base_url=normalizer)
            scene_metrics.append(float(payload["metrics"]["output_integrated_lufs"]))
            return data
        raw,_,seconds=synthesize_timed_script_voiceover(t,voice_id=VOICE,synthesize=original,normalize_segment=normalize_scene,quiet_tts_attempts=1)
        payload,audio=normalize_voiceover(raw,filename=f"{content_id}_voice.mp3",normalizer_base_url=normalizer)
        measured=probe_audio_duration_bytes(audio)
        need(math.isfinite(measured) and abs(measured-30.093)<0.15 and len(seconds)==6 and len(scene_metrics)==6 and all(math.isfinite(x) for x in scene_metrics) and max(scene_metrics)-min(scene_metrics)<=6,"audio_quality_or_duration_mismatch")
        scale=measured/sum(seconds)
        need(all(abs(a*scale-b["duration_seconds"])<0.15 for a,b in zip(seconds,t["segments"])),"scene_duration_mismatch")
        print("geneva_reconstructed_audio_quality=PASS",flush=True)
        p=guard()
        drive=GoogleDriveClient()
        name=f"{PARENT_REC}_voice_recovered_2ebd9d9d5efc.mp3"
        names=sorted({name,f"{content_id}_voice_normalized.mp3",f"{PARENT_REC}_voice_normalized.mp3","2348_voice_normalized.mp3"})
        q="'"+VOICEOVER_DRIVE_FOLDER_ID+"' in parents and trashed=false and ("+" or ".join("name='"+n+"'" for n in names)+")"
        files=drive.list_files(query=q,page_size=100)
        need(len(files)<=1,"multiple_existing_audio_files")
        if files:
            fid=files[0]["id"]
            existing,_=drive.download_file(fid)
            need(existing==audio,"existing_audio_requires_reconciliation")
        else:
            fid=drive.upload_file(VOICEOVER_DRIVE_FOLDER_ID,name,audio,"audio/mpeg")["id"]
        verified,_=drive.download_file(fid)
        need(verified==audio,"drive_audio_hash_mismatch")
        drive.share_anyone_reader(fid)
        need(any(x.get("type")=="anyone" and x.get("role")=="reader" for x in drive.list_file_permissions(fid)),"drive_access_unverified")
        link=drive_voiceover_url(drive.get_file(fid),fid)
        p=guard()
        stamp=now()
        ident=narration_identity(PARENT_REC,PROFILE,VOICE,script,t)
        details=encode_receipt(normalization_details(payload)+" | Original paid scenes recovered from provider history",ident,file_id=fid,url=link,audio=audio,generated_at=stamp,attempt=CLAIM,provider_receipts=receipts)
        need(receipt_matches(read_receipt(details),ident,file_id=fid,url=link,audio=verified),"receipt_unverified")
        extra={**p["extras"],"Voiceover_URL":link,"Voiceover_Google_Drive_File_ID":fid,"Voiceover_Normalization_Details":details,"Voiceover_Normalized_At":stamp,"Voiceover_Render_Volume":"1","Voiceover_Normalization_Status":"Normalized","Voiceover_Duration_Seconds":round(measured,3)}
        saved=_rest(settings,"content_items?id=eq."+PARENT+"&updated_at=eq."+quote(p["updated_at"],safe="")+"&voiceover_status=eq.Ready&extras=eq."+quote(json.dumps(p["extras"],separators=(",",":")),safe=""),"PATCH",{"extras":extra,"voiceover_status":"Generated","updated_at":stamp},prefer="return=representation")
        need(isinstance(saved,list) and len(saved)==1 and saved[0]["id"]==PARENT,"voiceover_cas_unconfirmed")
        check=one(parpath)
        need(check["voiceover_status"]=="Generated" and check["extras"]["Voiceover_URL"]==link and receipt_matches(read_receipt(check["extras"]["Voiceover_Normalization_Details"]),ident,file_id=fid,url=link,audio=verified),"canonical_audio_readback_failed")
        print("geneva_original_narration_restored=PASS",flush=True)
        # Receipt is now canonical; queue the same request via the shared durable governor.
        # Running jobs are not replaced and no publishing or scheduling is performed.
        gov.enqueue("recR6L9zaB206JLnO",resume=True)
        print("geneva_existing_producer_resume_enqueued=PASS",flush=True)
    finally:
        stop.set();thread.join(timeout=2);gov.release_worker_heavy(IDEA,token)
if __name__=="__main__":
    try: run()
    except Exception as e:
        reason=str(e)
        print("geneva_recovery_failed="+(reason if re.fullmatch(r"[a-z_]+",reason) else type(e).__name__),flush=True)
        raise SystemExit(1)
