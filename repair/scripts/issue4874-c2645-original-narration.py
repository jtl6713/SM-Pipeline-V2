"""Exact C2645 original paid narration and measured-timeline staging, #4874.
The immutable history receipt is from protected run 51196071743.
One parent only; no TTS generation, no output creation, no hold/approval changes.
"""
import hashlib
import json
import math
import os
import re
import sqlite3
import time
import sys
import threading
import uuid
from datetime import datetime, timezone
from urllib.parse import quote, unquote

EVIDENCE = json.loads(r'{"content":2645,"state":"original_audio_candidates","scenes":7,"lease_sha256":"1f52cd1e687317bd0ca96f4bedef22d6e1ef95359ce8a3795b28a3ae24a665e2","timeline_sha256":"cdad1c68a4659e9cc05c826c115439203d13f7d114bc51194ee06b3bcf2ff3f1","script_sha256":"df36d2f8d032c6d0dbce195a4ade6082babd84c05d67ec765b0944d4da945d02","claim_window":[1797962480,1797963680],"matches":[1,1,1,1,1,1,1],"receipts":[{"history_item_id":"JooyqUTSLAsqxS8QPOnc","request_id":"Lezfd5eDqhDAcrCT6to0","date_unix":1797962488,"sha256":"b5a9d46433aa215cf8d41afc0ba7d511d4e8faad69b5c1345195cbee0462e97d","bytes":95094},{"history_item_id":"k8H3nzot824jRnuENcKk","request_id":"sTvzD0XQE1sZhQIwrnOI","date_unix":1797962493,"sha256":"4a7d7912083c009d7ca55fcc6304dafc07e1d7645c19c166f40beef20c54b5e6","bytes":82555},{"history_item_id":"xvAdrfARObq5UiKvamQY","request_id":"3RQqYNEpSZKHH2PQRGQH","date_unix":1797962497,"sha256":"446a4f9e3cc5f8b6352d7eae8cc94549ca78cfa64cef80bcd100067446ababea","bytes":92168},{"history_item_id":"Rk41OwM9LNSRvPAwMEKB","request_id":"ECPGacPkP4ICB4xujc6r","date_unix":1797962501,"sha256":"d4612975b758f9142d5230fccb96ac426c87f6314e2d69496c8a52a84b5ff4e3","bytes":90078},{"history_item_id":"sCKWkFRml7Hmfu05ysmM","request_id":"9F9OylO6W9ov22IdAc3S","date_unix":1797962504,"sha256":"6514bd2ba7716f9ff1674b8e9f660a0fda56fd941150aa46ae020e4c74bd4102","bytes":93840},{"history_item_id":"6HICOwQ1VbGwZSaPzpSN","request_id":"UY2jA3faToq3uFyjm3iO","date_unix":1797962507,"sha256":"54a789e0c8436e3e3a674dcf39ceebb4ce4a3ace62b715092ce26d60f6c2adc0","bytes":101363},{"history_item_id":"S9Hy1KEcLhWpGSvlGEWb","request_id":"K76W3OW1CpshnP0xCDxv","date_unix":1797962510,"sha256":"d15e0e95a5f762cc3e434e4cc263bd6f9639c01096e75db69a3763f2d22de59d","bytes":100527}]}')
PARENT="8aa53636-c01b-4c77-88cc-5041ee59c6d3"
PARENT_REC="recfWCUmhh5Kgk0I9"
REQUEST="311b34ad-457f-4c72-be2a-b7792212a89c"
REQUEST_REC="recNWDMB2dIIKChtH"
IDEA="3c22f263-37cd-44b4-a638-77a77f5b773a"
IDEA_REC="recJq5yUAnn4zV3xz"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"
VOICE="hv8WzBOrsvuSUeIQGOCM"
JOB="spj-054854ccfada"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
MODEL="eleven_multilingual_v2"
OUTPUTS = json.loads(r'{"48354779-3d94-405e-b1d2-9525ec7c05e3":[13744,"Instagram","Story"],"fd7d12a9-4411-484f-be91-fef524c740a5":[13743,"YouTube","Short"],"8be4fbf0-1dac-484f-bad3-79b9b3daeb4b":[13742,"TikTok","Video Draft"],"e56c8992-a087-409c-a7b2-69757c5bfc23":[13741,"Facebook","Reel"],"2d5c1454-4846-480e-b66d-b19621593d84":[13740,"Instagram","Reel"],"1977dfa2-467c-4a03-bfa8-9da0979752dc":[13745,"Facebook","Story"]}')
SLOTS=json.loads(r'{"2d5c1454-4846-480e-b66d-b19621593d84":"2027-01-08T16:35:00.000Z","e56c8992-a087-409c-a7b2-69757c5bfc23":"2026-12-31T16:35:00.000Z","8be4fbf0-1dac-484f-bad3-79b9b3daeb4b":"2027-01-21T06:15:00.000Z","fd7d12a9-4411-484f-be91-fef524c740a5":"2026-12-23T16:30:00.000Z","48354779-3d94-405e-b1d2-9525ec7c05e3":"2027-01-08T16:45:00.000Z","1977dfa2-467c-4a03-bfa8-9da0979752dc":"2026-12-31T16:45:00.000Z"}')
START,END=EVIDENCE["claim_window"]

def need(condition,reason):
    if not condition: raise RuntimeError(reason)

def sha(data): return hashlib.sha256(data).hexdigest()
def text_sha(text): return sha(text.encode())
def stamp(): return datetime.now(timezone.utc).isoformat()
def mark(key,value="PASS"): print("NARRATION2645_"+key+"="+str(value),flush=True)

def source_identity(notes,script,lease):
    need(text_sha(script)==EVIDENCE["script_sha256"] and text_sha(lease)==EVIDENCE["lease_sha256"],"source_claim_changed")
    parts=lease.split(":")
    need(len(parts)==4 and parts[0]=="tts-lease" and parts[1].isdigit() and int(parts[1])//1000==START
         and parts[3]==text_sha(VOICE+"\n"+" ".join(script.split()))[:16],"lease_identity_invalid")
    sources=re.findall(r"(?mi)^\[timed-script\][ \t]+([^\r\n]+)",notes or "")
    need(len(sources)==1,"timeline_directive_changed")
    raw,_=json.JSONDecoder().raw_decode(unquote(sources[0]).lstrip())
    need(text_sha(json.dumps(raw,sort_keys=True,separators=(",",":"),ensure_ascii=False))==EVIDENCE["timeline_sha256"],"timeline_identity_changed")

def verify_history(rows,texts):
    need(len(texts)==len(set(texts))==len(EVIDENCE["receipts"])==7,"scene_count_or_reuse")
    results=[]
    for text,expected in zip(texts,EVIDENCE["receipts"]):
        candidates={}
        for r in rows:
            if (r.get("text")==text and r.get("voice_id")==VOICE and r.get("model_id")==MODEL
                    and r.get("source")=="TTS" and type(r.get("date_unix")) is int and START<=r["date_unix"]<=END):
                ident=r.get("history_item_id")
                need(isinstance(ident,str) and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",ident),"history_id_invalid")
                need(ident not in candidates or candidates[ident]==r,"history_identity_conflict")
                candidates[ident]=r
        need(len(candidates)==1,"provider_history_no_longer_unique")
        r=next(iter(candidates.values()))
        need(all(r.get(k)==expected[k] for k in ("history_item_id","request_id","date_unix"))
             and r.get("content_type")=="audio/mpeg","provider_identity_changed")
        results.append(expected)
    return results

STAGE_KEY="studio_c2645_measured_narration_recovery_v1"

def measured_windows(measured,seconds,scenes,levels):
    # Independent raw-scene decode total was 33.112s. Allow normalizer/container
    # differences but never silently attach unrelated or implausibly long audio.
    need(math.isfinite(measured) and abs(measured-33.112)<=2.0 and len(seconds)==len(scenes)==len(levels)==7
         and all(math.isfinite(x) for x in levels) and max(levels)-min(levels)<=6
         and all(math.isfinite(x) and x>0 for x in seconds),"audio_quality_invalid")
    need(abs(measured-sum(seconds))<=1.0,"concat_duration_drift")
    scale=measured/sum(seconds)
    scaled=[max(1.0,x*scale) for x in seconds]
    scaled[-1]=max(1.0,scaled[-1]+measured-sum(scaled))
    need(abs(sum(scaled)-measured)<0.15,"measured_window_drift")
    return scaled

def scene_identity(timeline):
    scenes=timeline.get("segments") or []
    return [(s.get("index"),s.get("asset_id"),s.get("voiceover_text"),s.get("suggested_visual"),bool(s.get("silent"))) for s in scenes]

def replace_timed_notes(notes,new_timeline):
    # Replace only the JSON value; preserve prefix, suffix, other directives and
    # any whitespace verbatim. Plain and fully URI-encoded JSON are supported.
    matches=list(re.finditer(r"(?mi)^\[timed-script\][ \t]+([^\r\n]+)",notes))
    need(len(matches)==1,"timeline_directive_changed")
    m=matches[0]; raw=m.group(1); stripped=raw.lstrip()
    replacement=json.dumps(new_timeline,separators=(",",":"),ensure_ascii=False)
    try:
        old,end=json.JSONDecoder().raw_decode(stripped)
        new_raw=raw[:len(raw)-len(stripped)]+replacement+stripped[end:]
    except json.JSONDecodeError:
        decoded=unquote(stripped)
        old,end=json.JSONDecoder().raw_decode(decoded)
        need(not decoded[end:].strip(),"encoded_directive_suffix_ambiguous")
        new_raw=raw[:len(raw)-len(stripped)]+replacement
    need(isinstance(old,dict),"timeline_source_invalid")
    return notes[:m.start(1)]+new_raw+notes[m.end(1):]

def destinations_ok(rows,outputs,claims,*,now=None):
    now=now or datetime.now(timezone.utc)
    need(len(rows)==len(outputs)==6 and not claims,"fanout_or_claim_changed")
    need({x["id"] for x in outputs}==set(OUTPUTS) and {x["platform_output_id"] for x in rows}==set(OUTPUTS),"output_identity_changed")
    for x in rows:
        planned=x.get("scheduled_at")
        need(x.get("enabled") is True and x.get("content_item_id")==PARENT and isinstance(planned,str),"destination_scope_changed")
        planned_time=datetime.fromisoformat(planned.replace("Z","+00:00"))
        expected_time=datetime.fromisoformat(SLOTS[x["platform_output_id"]].replace("Z","+00:00"))
        need(planned_time==expected_time and planned_time>now,"destination_plan_slot_changed")
    for x in outputs:
        expected=OUTPUTS[x["id"]]
        need(x.get("output_number")==expected[0] and x.get("platform")==expected[1] and x.get("studio_output_type")==expected[2]
             and x.get("content_profile_id")==PROFILE and x.get("output_status")=="In Production"
             and x.get("review_status")=="Pending Review" and x.get("auto_publish_enabled") is False and x.get("do_not_publish") is False
             and (not x.get("publish_hold_set_at") or (x.get("publish_hold_released_at") and x["publish_hold_released_at"]>=x["publish_hold_set_at"]))
             and x.get("render_status") is None and not any(x.get(k) for k in ("test_run_id","remotion_job_id","scheduled_post_date","studio_scheduled_at","published_at","platform_post_url","production_approved_at","final_file_url","studio_preview_url","youtube_scheduled_publish_at")),"output_scope_changed")

def main():
    import requests
    from config import load_settings
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE
    from supabase_pipeline import _rest, supabase_configured, studio_write_source
    from studio_produce import workload_governor as gov
    from studio_produce.timed_script import timed_script_from_request,apply_measured_durations
    from p2.voiceover_claim import script_fingerprint, drive_voiceover_url
    from p2.narration_provenance import encode_receipt,narration_identity,receipt_matches,read_receipt
    from p2.elevenlabs_client import resolve_content_voice_identity
    from p2.timed_script_voiceover import synthesize_timed_script_voiceover
    from p2.normalizer_client import normalize_voiceover,normalization_details
    from p2.constants import PIPELINE_SETTING_NORMALIZER_URL,VOICEOVER_DRIVE_FOLDER_ID
    from item4.settings import pipeline_settings
    from integrations.google_drive import GoogleDriveClient
    from audio.voiceover_duration import MIN_VOICEOVER_SECONDS,probe_audio_duration_bytes
    from audio.speech_activity import is_quiet_speech
    from render.fields import field_str
    mark("STAGE","imports")
    mark("STAGE","load_settings")
    try:
        settings=load_settings()
    except ValueError:
        # config.load_settings has exactly one numeric conversion, PORT. An
        # Ops shell can inherit a malformed value even though Runner is live.
        raw=os.environ.get("PORT","3350")
        need(not re.fullmatch(r"[0-9]+",raw.strip()),"unexpected_settings_value_error")
        health=requests.get("http://127.0.0.1:3350/health",timeout=(5,10),allow_redirects=False)
        need(health.status_code==200 and health.json().get("ok") and health.json().get("studio_write_source")=="supabase","runner_health_gate")
        os.environ["PORT"]="3350"  # isolated child only, never .env/service
        settings=load_settings()
        mark("LOCAL_PORT_BOOTSTRAP_CORRECTED")
    mark("STAGE","governor_gate")
    need(supabase_configured(settings) and studio_write_source(settings)=="supabase" and settings["supabase_url"]==PROJECT
         and gov.enabled() and not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open(),"authority_gate")
    mark("STAGE","canonical_client")
    client=AirtableClient(settings)
    def read(path):
        result=_rest(settings,path,"GET")
        need(isinstance(result,list),"canonical_read_failed")
        return result
    def one(path):
        result=read(path)
        need(len(result)==1,"identity_not_unique")
        return result[0]
    parent_path="content_items?id=eq."+PARENT+"&select=id,airtable_record_id,content_number,content_profile_id,production_request_id,voiceover_status,updated_at,extras&limit=2"
    request_path="production_requests?id=eq."+REQUEST+"&select=id,airtable_record_id,idea_candidate_id,promoted_content_item_id,request_status,master_asset_status,output_plan_status,variant_status,production_notes,production_job,updated_at&limit=2"
    idea_path="idea_candidates?id=eq."+IDEA+"&select=id,airtable_record_id,status,content_profile_id,updated_at,hold:payload->>Studio_Hold_At&limit=2"
    output_path="platform_outputs?content_item_id=eq."+PARENT+"&select=id,output_number,content_profile_id,platform,studio_output_type,output_status,render_status,review_status,auto_publish_enabled,do_not_publish,test_run_id,remotion_job_id,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,production_approved_at,final_file_url,studio_preview_url,youtube_scheduled_publish_at,publish_hold_set_at,publish_hold_released_at,updated_at&limit=7"
    dest_path="production_request_outputs?production_request_id=eq."+REQUEST+"&enabled=eq.true&select=id,platform_output_id,content_item_id,enabled,scheduled_at,updated_at&limit=7"
    claims_path="studio_render_claims_4403?output_id=in.("+",".join(OUTPUTS)+")&state=in.(claimed,attached)&select=output_id&limit=1"
    def ownerless(owned=None):
        # Isolated local read-only check: protected run 51198723500 proved both
        # representations absent with zero leases and prior admissions.
        path=gov.database_path().resolve(strict=True)
        with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=3) as db:
            db.execute("PRAGMA query_only=ON")
            db.execute("BEGIN")
            existing=db.execute("SELECT COUNT(*) FROM producer_jobs WHERE request_id IN (?,?)",(REQUEST_REC,REQUEST)).fetchone()[0]
            leases=db.execute("SELECT COUNT(*) FROM resource_leases WHERE lease_key IN (?,?,?) AND lease_until>? AND (token IS NULL OR token<>?)",(REQUEST_REC,REQUEST,IDEA_REC,time.time(),owned or "no_recovery_token")).fetchone()[0]
            receipts=db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(REQUEST_REC,JOB)).fetchone()[0]
            db.rollback()
        need(existing==leases==receipts==0,"exact_local_owner_or_receipt_changed")
    def preflight(owned=None):
        r,p,i=one(request_path),one(parent_path),one(idea_path)
        job=r.get("production_job") or {}
        e=p.get("extras") or {}
        need(r["airtable_record_id"]==REQUEST_REC and r["idea_candidate_id"]==IDEA and r["promoted_content_item_id"]==PARENT
             and r["request_status"]=="Promoted" and r["master_asset_status"]==r["output_plan_status"]==r["variant_status"]=="Ready"
             and job.get("job_id")==JOB and job.get("step")=="escalated" and job.get("error")=="voiceover_claim_or_attempt_reconciliation_required"
             and p["airtable_record_id"]==PARENT_REC and p["production_request_id"]==REQUEST and p["content_number"]==2645 and p["content_profile_id"]==PROFILE
             and i["airtable_record_id"]==IDEA_REC and i["status"]=="Promoted" and i["content_profile_id"]==PROFILE and not i["hold"],"owner_changed")
        need(p["voiceover_status"]=="Ready" and not any(e.get(k) for k in ("Voiceover_URL","Voiceover_Google_Drive_File_ID","Test_Run_ID","Studio_Hold_At","Do_Not_Publish"))
             and e.get("Voice_ID")==VOICE and not e.get(STAGE_KEY),"audio_scope_changed")
        script=e.get("Voiceover_Script") or ""
        lease=e.get("Voiceover_Normalization_Details") or ""
        source_identity(r["production_notes"],script,lease)
        need(datetime.now(timezone.utc).timestamp()>END and script_fingerprint(VOICE,script)==lease.split(":")[-1],"lease_changed")
        t=timed_script_from_request({"fields":{"Production_Notes":r["production_notes"]}})
        scenes=t.get("segments") if t else []
        need(len(scenes)==7 and all(not s.get("silent") and s.get("voiceover_text") and s.get("asset_id") for s in scenes)
             and " ".join(" ".join(s["voiceover_text"] for s in scenes).split())==" ".join(script.split()),"normalized_timeline_changed")
        destinations,outputs=read(dest_path),read(output_path)
        destinations_ok(destinations,outputs,read(claims_path))
        ownerless(owned)
        return r,p,t,script,lease,i,sorted(destinations,key=lambda x:x["platform_output_id"]),sorted(outputs,key=lambda x:x["id"])
    # Capacity wait is local only, bounded and precedes any canonical/media reads.
    token=str(uuid.uuid4())
    for attempt in range(13):
        need(not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open(),"authority_gate")
        ownerless()
        if gov.claim_worker_heavy(IDEA_REC,token): break
        if attempt==12: raise RuntimeError("governor_capacity_wait_expired")
        mark("CAPACITY_WAIT",attempt+1)
        time.sleep(25)
    mark("GOVERNOR_ADMITTED")
    stop=threading.Event()
    lost=threading.Event()
    def beat():
        while not stop.wait(20):
            try:
                if not gov.renew_worker_heavy(IDEA_REC,token): lost.set(); return
            except Exception: lost.set(); return
    thread=threading.Thread(target=beat,daemon=True);thread.start()
    def guard():
        need(not lost.is_set() and gov.renew_worker_heavy(IDEA_REC,token)
             and not gov.admission_paused() and not gov.circuit_open(),"lease_lost")
        return True
    try:
        mark("STAGE","canonical_preflight")
        baseline=preflight(token)
        shaped=client.get_record(CONTENT_ITEMS_TABLE,PARENT_REC)
        need(resolve_content_voice_identity(shaped,client=client)==(PROFILE,VOICE),"resolved_voice_changed")
        content_id=field_str(shaped,"Content_ID") or PARENT_REC
        need(re.fullmatch(r"[A-Za-z0-9_-]+",content_id),"filename_invalid")
        r,p,t,script,lease,i,destinations,outputs=baseline
        key=str(settings.get("elevenlabs_api_key") or "").strip().strip('"').strip("'")
        need(bool(key),"history_key_missing")
        def get(path,params=None,audio=False):
            with requests.get("https://api.elevenlabs.io/v1/history"+path,params=params,
                              headers={"xi-api-key":key,"Accept":"audio/mpeg" if audio else "application/json"},
                              timeout=(5,30),allow_redirects=False,stream=True) as response:
                need(response.status_code==200,"history_read_failed")
                data=bytearray()
                for chunk in response.iter_content(65536):
                    data.extend(chunk)
                    need(len(data)<=8*1024*1024,"history_response_bound")
            return bytes(data) if audio else json.loads(data)
        mark("STAGE","provider_originals")
        params={"voice_id":VOICE,"model_id":MODEL,"source":"TTS","page_size":100,"date_after_unix":START-1,"date_before_unix":END+1}
        entries=[]
        for _ in range(3):
            page=get("",params)
            need(isinstance(page.get("history"),list),"provider_response_invalid")
            entries.extend(page["history"])
            if page.get("has_more") is False: break
            cursor=page.get("last_history_item_id")
            need(isinstance(cursor,str) and cursor and cursor!=params.get("start_after_history_item_id"),"provider_cursor_invalid")
            params["start_after_history_item_id"]=cursor
        else: raise RuntimeError("history_incomplete")
        texts=[s["voiceover_text"] for s in t["segments"]]
        verified=verify_history(entries,texts)
        cached={}; receipts=[]
        for text,ev in zip(texts,verified):
            guard()
            audio=get("/"+ev["history_item_id"]+"/audio",audio=True)
            need(len(audio)==ev["bytes"] and sha(audio)==ev["sha256"] and not is_quiet_speech(audio)
                 and probe_audio_duration_bytes(audio)>0,"original_audio_hash_or_speech_mismatch")
            cached[text]=audio
            receipts.append({"provider":"elevenlabs","requested_voice_id":VOICE,"history_item_id":ev["history_item_id"],
                             "request_id":ev["request_id"],"audio_sha256":ev["sha256"],"date_unix":ev["date_unix"],"recovered_from_history":True})
        mark("ORIGINAL_SCENES",len(receipts))
        normalizer=pipeline_settings(client).get(PIPELINE_SETTING_NORMALIZER_URL)
        need(bool(normalizer),"normalizer_unavailable")
        levels=[]
        def original(text,*,voice_id,speed):
            guard()
            need(voice_id==VOICE and speed==1.0 and text in cached,"unexpected_synthesis_request")
            return cached[text]
        used=set()
        def normalize_scene(raw,index,text):
            guard()
            need(text in cached and raw==cached[text] and index not in used,"scene_duplicate_or_changed")
            used.add(index)
            payload,data=normalize_voiceover(raw,filename=f"{content_id}_voice_scene_{index:02d}.mp3",normalizer_base_url=normalizer)
            levels.append(float(payload["metrics"]["output_integrated_lufs"]))
            return data
        mark("STAGE","normalization")
        raw,_,seconds=synthesize_timed_script_voiceover(t,voice_id=VOICE,synthesize=original,normalize_segment=normalize_scene,quiet_tts_attempts=1)
        payload,audio=normalize_voiceover(raw,filename=f"{content_id}_voice.mp3",normalizer_base_url=normalizer)
        measured=probe_audio_duration_bytes(audio)
        need(measured>=MIN_VOICEOVER_SECONDS,"voice_duration_below_floor")
        scaled=measured_windows(measured,seconds,t["segments"],levels)
        rebuilt=apply_measured_durations(t,scaled)
        need(rebuilt and scene_identity(rebuilt)==scene_identity(t),"scene_identity_changed")
        new_notes=replace_timed_notes(r["production_notes"],rebuilt)
        final_timeline=timed_script_from_request({"fields":{"Production_Notes":new_notes}})
        need(final_timeline and scene_identity(final_timeline)==scene_identity(t) and abs(float(final_timeline["duration_seconds"])-measured)<0.15,"measured_scene_identity_or_total")
        need(all(abs(float(scene["duration_seconds"])-duration)<0.15 for scene,duration in zip(final_timeline["segments"],scaled)),"measured_scene_window_drift")
        mark("AUDIO_QUALITY")
        mark("MEASURED_TIMELINE_VERIFIED")
        mark("MEASURED_MILLISECONDS",round(measured*1000))
        mark("OLD_PLAN_MILLISECONDS",round(float(t["duration_seconds"])*1000))
        guard()
        current=preflight(token)
        need(current==baseline,"canonical_revision_changed")
        drive=GoogleDriveClient()
        digest=sha(audio)
        repair_name=PARENT_REC+"_voice_4874_"+digest[:16]+".mp3"
        names=sorted({repair_name,f"{content_id}_voice_normalized.mp3",PARENT_REC+"_voice_normalized.mp3","2645_voice_normalized.mp3"})
        q="'"+VOICEOVER_DRIVE_FOLDER_ID+"' in parents and trashed=false and ("+" or ".join("name='"+n+"'" for n in names)+")"
        files=drive.list_files(query=q,page_size=100)
        need(len(files)<=1,"existing_voice_files_ambiguous")
        guard()
        if files:
            fid=files[0]["id"]
            existing,_=drive.download_file(fid)
            need(sha(existing)==digest,"existing_voice_hash_differs")
            mark("DRIVE_REUSED")
        else:
            fid=drive.upload_and_share(VOICEOVER_DRIVE_FOLDER_ID,repair_name,audio,"audio/mpeg")["id"]
            mark("DRIVE_UPLOADED")
        actual,_=drive.download_file(fid)
        need(sha(actual)==digest,"drive_readback_hash_mismatch")
        need(any(x.get("type")=="anyone" and x.get("role")=="reader" for x in drive.list_file_permissions(fid)),"drive_access_unverified")
        url=drive_voiceover_url(drive.get_file(fid),fid)
        need(bool(url),"drive_url_missing")
        guard()
        need(preflight(token)==baseline,"prestage_revision_changed")
        moment=stamp()
        identity=narration_identity(PARENT_REC,PROFILE,VOICE,script,final_timeline)
        details=encode_receipt(normalization_details(payload)+" | recovered original 7 paid scenes, measured timeline #4874",identity,file_id=fid,url=url,audio=audio,
                               generated_at=moment,attempt=lease,provider_receipts=receipts)
        need(receipt_matches(read_receipt(details),identity,file_id=fid,url=url,audio=actual),"receipt_unverified")
        stage={
            "schema":1,"state":"staged","producer_job":JOB,"parent_id":PARENT,"request_id":REQUEST,"idea_id":IDEA,"profile_id":PROFILE,
            "original_lease":lease,"original_notes_sha256":text_sha(r["production_notes"]),"source_script_sha256":text_sha(script),
            "request_revision":r["updated_at"],"parent_revision":p["updated_at"],"idea_revision":i["updated_at"],
            "stage_revision":moment,"new_notes":new_notes,"new_notes_sha256":text_sha(new_notes),
            "new_timeline_sha256":identity["timeline_sha256"],"audio_sha256":digest,"audio_bytes":len(audio),
            "original_provider_receipts":receipts,"duration_seconds":round(measured,3),"timeline_seconds":round(float(final_timeline["duration_seconds"]),3),
            "scene_count":7,"scene_identity_sha256":text_sha(json.dumps(scene_identity(t),separators=(",",":"),ensure_ascii=False)),
            "scene_durations":[round(float(x["duration_seconds"]),3) for x in final_timeline["segments"]],
            "output_revisions":[{"id":x["id"],"updated_at":x["updated_at"],"num":x["output_number"],"platform":x["platform"],"route":x["studio_output_type"]} for x in outputs],
            "destination_revisions":[{"id":x["id"],"updated_at":x["updated_at"],"output_id":x["platform_output_id"],"scheduled_at":x["scheduled_at"]} for x in destinations],
            "final_parent_fields":{"Voiceover_URL":url,"Voiceover_Google_Drive_File_ID":fid,"Voiceover_Normalization_Details":details,
                "Voiceover_Normalized_At":moment,"Voiceover_Render_Volume":"1","Voiceover_Normalization_Status":"Normalized",
                "Voiceover_Duration_Seconds":round(measured,3),"Voiceover_Status":"Generated",
                "Content_Duration":round(float(final_timeline["duration_seconds"]),3)}
        }
        # Preserve the original lease and Ready status until the separate exact
        # transaction atomically commits request timeline, parent and outputs.
        extra={**p["extras"],STAGE_KEY:stage}
        path="content_items?id=eq."+PARENT+"&updated_at=eq."+quote(p["updated_at"],safe="")+"&voiceover_status=eq.Ready&extras->>Voiceover_Normalization_Details=eq."+quote(lease,safe="")+"&select=id,voiceover_status"
        saved=_rest(settings,path,"PATCH",{"extras":extra,"updated_at":moment},prefer="return=representation")
        need(isinstance(saved,list) and len(saved)==1 and saved[0].get("id")==PARENT and saved[0].get("voiceover_status")=="Ready","canonical_stage_unconfirmed")
        check=one(parent_path)
        need(check["voiceover_status"]=="Ready" and check["extras"].get("Voiceover_Normalization_Details")==lease
             and check["extras"].get(STAGE_KEY)==stage and not check["extras"].get("Voiceover_URL"),"stage_readback_failed")
        mark("MEASURED_NARRATION_STAGED")
    finally:
        stop.set();thread.join(timeout=2);gov.release_worker_heavy(IDEA_REC,token)


def selftest():
    texts=["scene "+str(i) for i in range(7)]
    rows=[{**r,"text":text,"voice_id":VOICE,"model_id":MODEL,"source":"TTS","content_type":"audio/mpeg"}
          for r,text in zip(EVIDENCE["receipts"],texts)]
    assert verify_history(rows,texts)==EVIDENCE["receipts"]
    assert abs(sum(measured_windows(33.2,[33.2/7]*7,[{"duration_seconds":4}]*7,[-16]*7))-33.2)<0.01
    old="prefix\n[timed-script] {\"mode\":\"timed_script\"}; keep=yes\nother"
    assert replace_timed_notes(old,{"mode":"timed_script","x":1})=="prefix\n[timed-script] {\"mode\":\"timed_script\",\"x\":1}; keep=yes\nother"
    for invalid in (lambda:verify_history(rows[:-1],texts),lambda:verify_history([*rows,{**rows[0],"history_item_id":"duplicate000"}],texts),
                    lambda:measured_windows(40,[5]*7,[{"duration_seconds":4}]*7,[-16]*7),
                    lambda:measured_windows(33.2,[33.2/7]*7,[{"duration_seconds":5}]*7,[-16]*6+[-30]),lambda:destinations_ok([],[],[])):
        try: invalid()
        except RuntimeError: pass
        else: raise AssertionError("unsafe restoration accepted")
    out=[{"id":ident,"output_number":v[0],"platform":v[1],"studio_output_type":v[2],"content_profile_id":PROFILE,
          "output_status":"In Production","review_status":"Pending Review","auto_publish_enabled":False,"do_not_publish":False,"render_status":None}
         for ident,v in OUTPUTS.items()]
    dest=[{"platform_output_id":ident,"enabled":True,"content_item_id":PARENT,"scheduled_at":slot} for ident,slot in SLOTS.items()]
    fixture_now=datetime(2026,12,22,tzinfo=timezone.utc)
    destinations_ok(dest,out,[],now=fixture_now)
    for invalid in (lambda:destinations_ok([{**dest[0],"scheduled_at":"2026-12-25T00:00:00Z"},*dest[1:]],out,[],now=fixture_now),
                    lambda:destinations_ok(dest,[{**out[0],"do_not_publish":True},*out[1:]],[],now=fixture_now),
                    lambda:destinations_ok(dest,out,[{"output_id":out[0]["id"]}],now=fixture_now)):
        try: invalid()
        except RuntimeError: pass
        else: raise AssertionError("unsafe destination mutation accepted")
    mark("SELFTEST")

if __name__=="__main__":
    if "--self-test" in sys.argv: selftest()
    else:
        try: main()
        except Exception as exc:
            reason=str(exc)
            mark("STOP",reason if re.fullmatch(r"[a-z_]+",reason) else type(exc).__name__)
            sys.exit(1)
