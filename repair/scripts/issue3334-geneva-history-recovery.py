"""Recover Geneva's original six paid narration scenes; never call TTS."""
import hashlib
import json
import re
import sys
import threading
import uuid
from datetime import datetime, timezone
from urllib.parse import quote

REQUEST="recR6L9zaB206JLnO"
PARENT="reczgaSUWtJzvZEh0"
IDEA="rec9892fa65d1ab7e"
RID="a1ea526d-9352-4a8e-b63b-bd4859aa6ee0"
CID="32a4ac1c-21dd-43e1-b236-ba8e265de8df"
PROFILE="3d0d5221-9e53-4513-972c-67b70963a97d"
LEASE="tts-lease:1796573165531:2ebd9d9d5efc:5609749b8ec8579e"
BEGIN=1796573165
END=1796573201
MODEL="eleven_multilingual_v2"
IDS=["rec7jyhTd3EdJUsXY","rec9kdcQwby90czsJ","recInPkrEDwPcqx9t","recLjceoc8HuTaP4u","recKYH1WyELS7bsr7","recJuSbB0IfcJi0C2"]

def need(value, code):
    if not value: raise RuntimeError(code)

def select_history(rows,texts,voice):
    need(len(texts)==6 and len(set(texts))==6,"scene_identity_changed")
    chosen=[]
    # Aggregate evidence only: no text, voice IDs, credentials or history IDs.
    print("geneva_history_rows="+str(len(rows)),flush=True)
    print("geneva_history_exact_text_counts="+"_".join(str(sum(x.get("text")==t for x in rows)) for t in texts),flush=True)
    print("geneva_history_model_count="+str(sum(x.get("model_id")==MODEL for x in rows)),flush=True)
    print("geneva_history_tts_count="+str(sum(x.get("source")=="TTS" for x in rows)),flush=True)
    print("geneva_history_mpeg_count="+str(sum(x.get("content_type")=="audio/mpeg" for x in rows)),flush=True)
    print("geneva_history_receipt_count="+str(sum(bool(x.get("request_id")) for x in rows)),flush=True)
    for text in texts:
        matches=[x for x in rows if x.get("text")==text and x.get("voice_id")==voice
                 and x.get("model_id")==MODEL and x.get("source")=="TTS"
                 and isinstance(x.get("date_unix"),int) and BEGIN<=x["date_unix"]<END
                 and x.get("content_type")=="audio/mpeg"
                 and re.fullmatch(r"[A-Za-z0-9_-]+",str(x.get("history_item_id") or ""))
                 and x.get("request_id")]
        matches=sorted(matches,key=lambda x: (x["date_unix"],x["history_item_id"]))
        # Exact one is preferred. Two chronological TTS receipts are the known
        # quiet-speech producer retry; audio proof resolves them later.
        need(1<=len(matches)<=2,"original_history_missing_or_ambiguous")
        if len(matches)==2:
            need(matches[0]["date_unix"]<matches[1]["date_unix"]
                 and matches[0]["history_item_id"]!=matches[1]["history_item_id"]
                 and matches[0]["request_id"]!=matches[1]["request_id"],"history_quiet_retry_unverified")
        chosen.append(matches)
    flat=[item for group in chosen for item in group]
    # Prefer the latest candidate per scene (quiet-retry winner, or the only match).
    preferred=[group[-1] for group in chosen]
    need(len({x["history_item_id"] for x in flat})==len(flat) and
         len({x["request_id"] for x in flat})==len(flat) and
         [x["date_unix"] for x in preferred]==sorted(x["date_unix"] for x in preferred),
         "history_order_unverified")
    return chosen

def resolve_history_audio(candidates,fetch_audio,is_quiet):
    need(1<=len(candidates)<=2,"original_history_missing_or_ambiguous")
    if len(candidates)==1:
        audio=fetch_audio(candidates[0]["history_item_id"])
        need(0<len(audio)<8*1024*1024 and not is_quiet(audio),"original_scene_audio_unverified")
        return candidates[0],audio
    first,second=candidates
    first_audio=fetch_audio(first["history_item_id"])
    need(0<len(first_audio)<8*1024*1024,"original_scene_audio_unverified")
    need(is_quiet(first_audio),"quiet_retry_first_not_quiet")
    second_audio=fetch_audio(second["history_item_id"])
    need(0<len(second_audio)<8*1024*1024 and not is_quiet(second_audio),"quiet_retry_second_unverified")
    print("geneva_quiet_retry_resolved=1",flush=True)
    return second,second_audio

def self_test():
    texts=[str(x) for x in range(6)]
    rows=[dict(text=x,voice_id="v",model_id=MODEL,source="TTS",date_unix=BEGIN+i,
               content_type="audio/mpeg",history_item_id="h"+x,request_id="r"+x)
          for i,x in enumerate(texts)]
    assert select_history(rows[::-1],texts,"v")==[[row] for row in rows]
    retry=dict(rows[3],history_item_id="h3b",request_id="r3b",date_unix=BEGIN+3)
    with_retry=rows[:3]+[dict(rows[3],date_unix=BEGIN+2),retry]+rows[4:]
    selected=select_history(with_retry,texts,"v")
    assert [len(group) for group in selected]==[1,1,1,2,1,1]
    assert selected[3]==[with_retry[3],retry]
    quiet=b"q"*200
    spoken=b"s"*400
    def fetch(ident):
        return quiet if ident=="h3" else spoken if ident=="h3b" else spoken
    chosen,audio=resolve_history_audio(selected[3],fetch,lambda blob: blob==quiet)
    assert chosen["history_item_id"]=="h3b" and audio==spoken
    try: resolve_history_audio(selected[3],fetch,lambda blob: False)
    except RuntimeError: pass
    else: raise AssertionError("non-quiet first retry accepted")
    for bad in (rows[:-1],rows+[dict(rows[0],history_item_id="other",request_id="other2")],
                [dict(x,voice_id="wrong") for x in rows],
                [dict(x,date_unix=END) for x in rows],
                [dict(x,date_unix=BEGIN+10-i) for i,x in enumerate(rows)]):
        try: select_history(bad,texts,"v")
        except RuntimeError: pass
        else: raise AssertionError("unsafe history accepted")
    print("geneva_history_contract=PASS")

def main():
    import requests
    from config import load_settings
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE
    from supabase_pipeline import _rest,studio_write_source,studio_phase6_write_source,supabase_configured
    from studio_produce import workload_governor as gov
    from studio_produce.context import load_request
    from studio_produce.timed_script import timed_script_from_request,apply_measured_durations,exact_voiceover_text
    from p2.elevenlabs_client import resolve_content_voice_identity
    from p2.voiceover_claim import script_fingerprint,drive_voiceover_url
    from p2.narration_provenance import narration_identity,encode_receipt,timeline_hash,receipt_matches,read_receipt
    from p2.timed_script_voiceover import synthesize_timed_script_voiceover
    from p2.normalizer_client import normalize_voiceover,normalization_details
    from p2.constants import VOICEOVER_DRIVE_FOLDER_ID,PIPELINE_SETTING_NORMALIZER_URL
    from item4.settings import pipeline_settings
    from audio.voiceover_duration import probe_audio_duration_bytes
    from audio.speech_activity import is_quiet_speech
    from integrations.google_drive import GoogleDriveClient
    from render.fields import field_str
    settings=load_settings()
    need(supabase_configured(settings) and studio_write_source(settings)=="supabase"
         and studio_phase6_write_source(settings)=="supabase"
         and settings["supabase_url"]=="https://vkwvscgisqsbuwagdvtb.supabase.co"
         and gov.enabled() and not gov.admission_paused() and not gov.circuit_open(),"authority_or_admission_unavailable")
    client=AirtableClient()
    def one(path):
        rows=_rest(settings,path,"GET")
        need(isinstance(rows,list) and len(rows)==1,"exact_row_unverified")
        return rows[0]
    rp="production_requests?id=eq."+RID+"&select=*&limit=2"
    cp="content_items?id=eq."+CID+"&select=*&limit=2"
    def scope():
        r=one(rp); c=one(cp); e=c.get("extras") or {}; j=r.get("production_job") or {}
        need(r["airtable_record_id"]==REQUEST and r["request_status"]=="Promoted"
             and r["promoted_content_item_id"]==CID and c["airtable_record_id"]==PARENT
             and c["production_request_id"]==RID and c["content_profile_id"]==PROFILE
             and c["content_number"]==2348 and c["content_status"]=="Ready for Voiceover"
             and c["voiceover_status"]=="Ready" and e.get("Voiceover_Normalization_Details")==LEASE
             and not e.get("Voiceover_URL") and not e.get("Voiceover_Google_Drive_File_ID")
             and j.get("job_id")=="spj-e6b6fb230dec" and j.get("step") in ("blocked","escalated")
             and j.get("error")=="voiceover_claim_or_attempt_reconciliation_required"
             and r["publish_status"].get("studio_verified_fanout_promotion_3334_4208",{}).get("actual_destinations")==6
             and len(r.get("master_assets") or [])==6,"canonical_scope_changed")
        idea=one("idea_candidates?id=eq."+r["idea_candidate_id"]+"&select=*&limit=2")
        need(idea["airtable_record_id"]==IDEA and idea["status"]=="Promoted"
             and idea["content_profile_id"]==PROFILE and not idea["payload"].get("Studio_Hold_At")
             and idea["payload"].get("Production Requests")==[REQUEST],"idea_authority_changed")
        plans=_rest(settings,"production_request_outputs?production_request_id=eq."+RID+"&enabled=eq.true&select=id,platform,output_type,platform_output_id,content_item_id&limit=7","GET")
        outputs=_rest(settings,"platform_outputs?content_item_id=eq."+CID+"&select=id,platform,studio_output_type,content_profile_id,final_file_url,remotion_job_id,review_status,published_at,platform_post_url,scheduled_post_date,studio_scheduled_at,auto_publish_enabled&limit=7","GET")
        need(len(plans)==len(outputs)==6 and len({x["platform_output_id"] for x in plans})==6
             and all(x["content_item_id"]==CID for x in plans)
             and {(x["platform_output_id"],x["platform"],x["output_type"]) for x in plans}==
                 {(x["id"],x["platform"],x["studio_output_type"]) for x in outputs}
             and all(x["content_profile_id"]==PROFILE and x["review_status"]!="Approved"
                 and not any(x.get(k) for k in ("final_file_url","remotion_job_id","published_at","platform_post_url","scheduled_post_date","studio_scheduled_at","auto_publish_enabled")) for x in outputs),"output_scope_changed")
        item=client.get_record(CONTENT_ITEMS_TABLE,PARENT)
        profile,voice=resolve_content_voice_identity(item,client=client)
        script=field_str(item,"Voiceover_Script")
        timeline=timed_script_from_request(load_request(client,REQUEST))
        seg=(timeline or {}).get("segments") or []
        need(profile==PROFILE and script_fingerprint(voice,script)==LEASE.rsplit(":",1)[1]
             and len(seg)==6 and [x["asset_id"] for x in seg]==IDS
             and all(x.get("voiceover_text") and not x.get("silent") for x in seg)
             and " ".join(exact_voiceover_text(timeline).split())==" ".join(script.split()),"narration_identity_changed")
        return r,c,item,profile,voice,script,timeline
    original=scope()
    token=str(uuid.uuid4())
    need(gov.claim_worker_heavy(IDEA,token),"governor_not_admitted")
    stop=threading.Event(); lost=threading.Event()
    def beat():
        while not stop.wait(20):
            try:
                if not gov.renew_worker_heavy(IDEA,token): lost.set(); return
            except Exception: lost.set(); return
    thread=threading.Thread(target=beat,daemon=True);thread.start()
    def fence():
        need(not lost.is_set() and gov.renew_worker_heavy(IDEA,token),"lease_lost")
        live=scope()
        need(live[1]["updated_at"]==original[1]["updated_at"] and live[4:6]==original[4:6]
             and timeline_hash(live[6])==timeline_hash(original[6]),"revision_changed")
        return live
    try:
        r,c,item,profile,voice,script,timeline=fence()
        key=str(settings.get("elevenlabs_api_key") or "").strip().strip('"').strip("'")
        need(key,"provider_history_unavailable")
        headers={"xi-api-key":key}
        texts=[str(x["voiceover_text"]).strip() for x in timeline["segments"]]
        # Avoid server-side model/source filtering hiding legitimate evidence.
        # Acceptance still requires exact model/source/voice/text/time and receipts.
        params={"page_size":100,"voice_id":voice,
                "date_after_unix":BEGIN,"date_before_unix":END,"sort_direction":"asc"}
        rows=[]; cursor=None
        for _ in range(4):
            response=requests.get("https://api.elevenlabs.io/v1/history",headers=headers,params=params,timeout=30)
            need(response.ok,"provider_history_read_failed")
            data=response.json();need(isinstance(data.get("history"),list),"history_shape_unverified")
            rows.extend(data["history"])
            if data.get("has_more") is False: break
            next_cursor=data.get("last_history_item_id")
            need(next_cursor and next_cursor!=cursor,"history_page_unverified")
            cursor=next_cursor;params["start_after_history_item_id"]=cursor
        else: raise RuntimeError("history_bound_exceeded")
        history=select_history(rows,texts,voice)
        print("geneva_original_six_history=PASS",flush=True)
        def fetch_audio(history_item_id):
            fence()
            res=requests.get("https://api.elevenlabs.io/v1/history/"+quote(history_item_id,safe="")+"/audio",headers=headers,timeout=40)
            need(res.ok,"original_scene_audio_unverified")
            return res.content
        audio_by_text={}; receipts=[]
        for candidates in history:
            h,audio=resolve_history_audio(candidates,fetch_audio,is_quiet_speech)
            audio_by_text[h["text"]]=audio
            receipts.append({"provider":"elevenlabs","requested_voice_id":voice,"request_id":h["request_id"],
                "history_item_id":h["history_item_id"],"audio_sha256":hashlib.sha256(audio).hexdigest(),
                "recovered_from_history":True,"date_unix":h["date_unix"]})
        need(len(receipts)==6 and len({x["history_item_id"] for x in receipts})==6 and
             [x["date_unix"] for x in receipts]==sorted(x["date_unix"] for x in receipts),"history_order_unverified")
        normalizer=pipeline_settings(client).get(PIPELINE_SETTING_NORMALIZER_URL)
        need(normalizer,"normalizer_unavailable")
        content_id=field_str(item,"Content_ID") or PARENT
        need(re.fullmatch(r"[A-Za-z0-9_-]+",content_id),"content_filename_unverified")
        normalized_payloads=[]
        def replay(text,*,voice_id,speed=1.0):
            need(voice_id==voice and text in audio_by_text and speed==1.0,"replay_identity_changed")
            return audio_by_text.pop(text)
        def normalize_scene(raw,index,text):
            fence()
            payload,leveled=normalize_voiceover(raw,filename=f"{content_id}_voice_scene_{index:02d}.mp3",normalizer_base_url=normalizer)
            normalized_payloads.append(payload)
            return leveled
        raw,measured_timeline,seconds=synthesize_timed_script_voiceover(timeline,voice_id=voice,synthesize=replay,normalize_segment=normalize_scene,quiet_tts_attempts=1)
        need(not audio_by_text and len(normalized_payloads)==6,"replay_scene_count_changed")
        fence()
        payload,normalized=normalize_voiceover(raw,filename=f"{content_id}_voice.mp3",normalizer_base_url=normalizer)
        duration=probe_audio_duration_bytes(normalized)
        scale=duration/sum(seconds)
        scaled=[max(1.0,x*scale) for x in seconds];scaled[-1]=max(1.0,scaled[-1]+duration-sum(scaled))
        measured=apply_measured_durations(measured_timeline,scaled)
        need(measured and abs(duration-30.093)<=0.10 and abs(duration-float(timeline["duration_seconds"]))<=0.10
             and all(a["asset_id"]==b["asset_id"] and a["voiceover_text"]==b["voiceover_text"]
             and abs(a["start_seconds"]-b["start_seconds"])<=0.10 and abs(a["end_seconds"]-b["end_seconds"])<=0.10
             for a,b in zip(measured["segments"],timeline["segments"])),"recovered_timing_mismatch")
        levels=[float(x["metrics"]["output_integrated_lufs"]) for x in normalized_payloads]
        need(max(levels)-min(levels)<=6.0,"recovered_scene_loudness_mismatch")
        print("geneva_original_audio_quality=PASS",flush=True)
        drive=GoogleDriveClient()
        name=f"{content_id}_voice_normalized.mp3"
        query=f"'{VOICEOVER_DRIVE_FOLDER_ID}' in parents and trashed=false and name='{name}'"
        existing=drive.list_files(query=query,page_size=100)
        need(len(existing)<=1,"multiple_existing_voice_files")
        fence()
        if existing:
            file=existing[0]
        else:
            file=drive.upload_and_share(VOICEOVER_DRIVE_FOLDER_ID,name,normalized,"audio/mpeg")
        fid=file.get("id")
        need(fid,"voice_file_unconfirmed")
        actual,_=drive.download_file(fid)
        need(hashlib.sha256(actual).digest()==hashlib.sha256(normalized).digest(),"voice_file_bytes_mismatch")
        link=drive_voiceover_url(file,fid)
        need(link,"voice_file_url_missing")
        r,c,item,profile,voice,script,timeline=fence()
        stamp=datetime.now(timezone.utc).isoformat()
        identity=narration_identity(PARENT,profile,voice,script,timeline)
        details=encode_receipt(normalization_details(payload)+" | Original six paid scenes recovered from exact history; no TTS replay",
            identity,file_id=fid,url=link,audio=actual,generated_at=stamp,attempt=LEASE,provider_receipts=receipts)
        extra={**c["extras"],"Voiceover_URL":link,"Voiceover_Google_Drive_File_ID":fid,
            "Voiceover_Normalization_Details":details,"Voiceover_Normalized_At":stamp,
            "Voiceover_Render_Volume":"1","Voiceover_Normalization_Status":"Normalized",
            "Voiceover_Duration_Seconds":round(duration,3),
            "studio_3334_history_recovery":{"at":stamp,"original_claim":LEASE,"history_count":6,"new_tts_calls":0}}
        where="content_items?id=eq."+CID+"&updated_at=eq."+quote(c["updated_at"],safe="")+"&extras=eq."+quote(json.dumps(c["extras"],separators=(",",":")),safe="")+"&voiceover_status=eq.Ready"
        saved=_rest(settings,where,"PATCH",{"extras":extra,"voiceover_status":"Generated","updated_at":stamp},prefer="return=representation")
        need(isinstance(saved,list) and len(saved)==1 and saved[0]["id"]==CID,"voice_save_unconfirmed")
        check=one(cp)
        need(check["voiceover_status"]=="Generated" and receipt_matches(read_receipt(check["extras"]["Voiceover_Normalization_Details"]),identity,file_id=fid,url=link,audio=actual),"voice_receipt_readback_unconfirmed")
        print("geneva_original_voice_committed=PASS",flush=True)
    finally:
        stop.set();thread.join(timeout=2);gov.release_worker_heavy(IDEA,token)
    secret=str(settings.get("pipeline_runner_shared_secret") or "").strip()
    need(secret,"runner_resume_authority_missing")
    response=requests.post("http://127.0.0.1:3350/jobs/studio-produce/resume",
        headers={"X-Pipeline-Secret":secret},json={"production_request_record_id":REQUEST},timeout=45)
    need(response.status_code==202 and response.json().get("accepted") is True,"runner_resume_unconfirmed")
    print("geneva_original_voice_resume=PASS",flush=True)

if __name__=="__main__":
    try:
        self_test() if "--self-test" in sys.argv else main()
    except Exception as exc:
        msg=str(exc)
        print("geneva_history_recovery_failed="+(msg if re.fullmatch(r"[a-z_]+",msg) else type(exc).__name__),flush=True)
        import traceback
        from pathlib import Path
        frames=traceback.extract_tb(exc.__traceback__)
        if frames:
            frame=frames[-1]
            module=re.sub(r"[^a-zA-Z0-9_]","_",Path(frame.filename).stem)
            print(f"geneva_error_location={module}_{frame.lineno}",flush=True)
        sys.exit(1)
