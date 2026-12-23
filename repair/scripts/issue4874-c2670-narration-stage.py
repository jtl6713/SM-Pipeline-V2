"""Exact receipt-only normalization and measured timing staging for C2670.
No paid TTS, Production status changes, render submission or publishing.
All authorized receipts and original provider identities must be proven before staging.
"""
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import sys
import threading
import time
import uuid
from datetime import datetime, timezone
from urllib.parse import quote,unquote

PINS=json.loads(r'''{"2670":{"key":"recWibsOFxV9a6ie4","request_key":"recg5YM0NKwl8aVZ7","voice":"hv8WzBOrsvuSUeIQGOCM","parent":"49220797-d2f8-41a6-8724-600c3174f119","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","request":"bccbbf59-252f-46f9-a0ae-e76062c15681","job":"spj-25cd8baf731b","lease":"tts-lease:1797987880671:635332330b6a:2d6cd3b3bcd4459b","notes_md5":"046bd2fc780ab76bdd20bd75eef59633","script_sha256":"5306df17852c72537cf523942f5af511415ed18701bf9f60265c15e21800b638","scene_count":6,"missing":[2,3,4,5,6],"candidates":[],"ambiguous":[],"idea":"42960626-72a3-43f4-82c1-a87ca61076f9","idea_key":"recsNnXfTNitgTQDR","outputs":{"21bca815-f312-4733-8b1a-d919087811f9":{"number":13890,"platform":"Instagram","kind":"Reel","render":null,"publish":"Not Ready","dest":"97cc1291-4e8c-49f7-a015-6a13d6b39118","slot":"2027-01-06T13:35:00+00:00"},"d7bf73e5-20aa-40c2-85e3-3d073a10601d":{"number":13891,"platform":"Facebook","kind":"Reel","render":null,"publish":"Not Ready","dest":"5fc4f204-5794-46ca-8e0c-12c85d944058","slot":"2027-01-01T00:33:00+00:00"},"6cc0ba30-909f-456c-9560-f11dfcc394ae":{"number":13892,"platform":"TikTok","kind":"Video Draft","render":null,"publish":"Not Ready","dest":"c81b12ed-4ca2-40ab-8dbf-ffe850998ad0","slot":"2026-12-23T01:27:00+00:00"},"047cd3b0-74ad-4f71-ab67-9fdec5e995db":{"number":13893,"platform":"YouTube","kind":"Short","render":null,"publish":"Not Ready","dest":"319ac233-a5fc-4853-820a-9a1aedb36ccd","slot":"2027-01-20T03:01:00+00:00"},"4588fd9d-9572-48cc-8e5d-80b97ecde040":{"number":13894,"platform":"Instagram","kind":"Story","render":"Ready for Render","publish":"Ready to Publish","dest":"f696b016-3272-43ee-a8cd-d535bfba19fd","slot":"2027-01-06T13:45:00+00:00"},"b8a4be9e-6fae-4bf9-a738-3bea716e8e7f":{"number":13895,"platform":"Facebook","kind":"Story","render":"Ready for Render","publish":"Ready to Publish","dest":"e9f90918-7c87-4142-91d9-e476b641e82d","slot":"2027-01-01T00:43:00+00:00"}}}}''')
ORDER=("2670",)
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
MODEL="eleven_multilingual_v2"
LEDGER="SM_4874_Missing_Narration_Scenes_v1"
AUTH="owner_authorized_5_confirmed_missing_c2670_scenes"
MAX_DB=512*1024
STAGE='studio_4874_authorized_measured_narration_v1'


def need(ok,reason):
    if not ok: raise RuntimeError(reason)

def sha(v):
    return hashlib.sha256(v.encode() if isinstance(v,str) else v).hexdigest()

def stamp(): return datetime.now(timezone.utc).isoformat()
def mark(key,value="PASS"): print("STAGE2670_"+key+"="+str(value),flush=True)
def clock(s): return datetime.fromisoformat(s.replace("Z","+00:00"))
def ids_ok(x): return isinstance(x,str) and bool(re.fullmatch(r"[A-Za-z0-9_-]{8,128}",x))
def sqlite_busy(exc):
    code=getattr(exc,"sqlite_errorcode",None)
    return (code & 255 in {sqlite3.SQLITE_BUSY,sqlite3.SQLITE_LOCKED} if isinstance(code,int)
            else str(exc).lower() in {"database is locked","database table is locked","database is busy"})

def exact_history(page,text,voice,start,now):
    need(isinstance(page,dict) and page.get("has_more") is False and isinstance(page.get("history"),list),
         "provider_history_incomplete")
    hits=[x for x in page["history"] if isinstance(x,dict) and x.get("text")==text
          and x.get("voice_id")==voice and x.get("model_id")==MODEL and x.get("source")=="TTS"]
    need(all(type(x.get("date_unix")) is int and start<=x["date_unix"]<=now
          and ids_ok(x.get("request_id")) and ids_ok(x.get("history_item_id")) for x in hits),
         "provider_match_identity_unverified")
    need(len({x["history_item_id"] for x in hits})==len(hits) and len({x["request_id"] for x in hits})==len(hits),
         "provider_duplicate_identity")
    return hits

def original_texts(pin,r,p,timed_script):
    e=p.get("extras") or {}
    script=e.get("Voiceover_Script") or ""
    lease=e.get("Voiceover_Normalization_Details") or ""
    need(lease==pin["lease"] and sha(script)==pin["script_sha256"]
         and hashlib.md5((r["production_notes"] or "").encode()).hexdigest()==pin["notes_md5"],
         "source_revision_changed")
    fingerprint=sha(pin["voice"]+"\n"+" ".join(script.split()))[:16]
    need(lease.split(":")[-1]==fingerprint,"lease_fingerprint_changed")
    start=int(lease.split(":")[1])//1000
    need(time.time()>start+1200,"original_claim_still_open")
    t=timed_script({"fields":{"Production_Notes":r["production_notes"]}})
    scenes=t.get("segments") if t else []
    need(len(scenes)==pin["scene_count"] and all(s.get("asset_id") and not s.get("silent")
          and s.get("voiceover_text") and s.get("index")==j for j,s in enumerate(scenes,1)),"scene_identity_changed")
    texts=[s["voiceover_text"] for s in scenes]
    need(len(set(texts))==len(texts) and " ".join(" ".join(texts).split())==" ".join(script.split()),"script_join_changed")
    need(all(sha(texts[x["scene"]-1])==x["text_sha256"] for x in pin["candidates"]),"original_scene_text_changed")
    return texts,start

def family_guard(pin,n,r,p,i,o,d,claims):
    job=r.get("production_job") or {};e=p.get("extras") or {}; profile=p.get("profile") or {}
    need(r.get("id")==pin["request"] and r.get("airtable_record_id")==pin["request_key"]
         and r.get("idea_candidate_id")==pin["idea"] and r.get("promoted_content_item_id")==pin["parent"]
         and r.get("request_status")=="Promoted" and r.get("master_asset_status")==r.get("output_plan_status")==r.get("variant_status")=="Ready"
         and job.get("job_id")==pin["job"] and job.get("step")=="escalated"
         and job.get("error")=="voiceover_claim_or_attempt_reconciliation_required" and not job.get("lease_token") and not job.get("paused"),
         "request_scope_changed")
    need(p.get("id")==pin["parent"] and p.get("airtable_record_id")==pin["key"]
         and p.get("content_number")==int(n) and p.get("content_profile_id")==pin["profile"] and p.get("production_request_id")==pin["request"]
         and p.get("voiceover_status")=="Ready" and p.get("content_status")=="Ready for Voiceover"
         and e.get("Voice_ID")==profile.get("voice")==pin["voice"] and profile.get("id")==pin["profile"]
         and not any(e.get(k) for k in ("Voiceover_URL","Voiceover_Google_Drive_File_ID","Test_Run_ID","Studio_Hold_At","Do_Not_Publish",
                                     "SM_4874_Measured_Narration_v1","studio_c2645_measured_narration_recovery_v1")),"parent_audio_scope_changed")
    need(i.get("id")==pin["idea"] and i.get("airtable_record_id")==pin["idea_key"]
         and i.get("content_profile_id")==pin["profile"] and i.get("status")=="Promoted" and not i.get("hold"),"idea_scope_changed")
    need(len(o)==len(d)==6 and not claims and {x["id"] for x in o}==set(pin["outputs"])
         and {x["platform_output_id"] for x in d}==set(pin["outputs"]),"output_family_or_claim_changed")
    for x in o:
        v=pin["outputs"][x["id"]]
        need(x.get("output_number")==v["number"] and x.get("platform")==v["platform"] and x.get("studio_output_type")==v["kind"]
             and x.get("content_profile_id")==pin["profile"] and x.get("content_item_id")==pin["parent"]
             and x.get("output_status")=="In Production" and x.get("review_status")=="Pending Review"
             and x.get("render_status")==v["render"] and x.get("publish_status")==v["publish"]
             and x.get("auto_publish_enabled") is False and x.get("do_not_publish") is False
             and not any(x.get(k) for k in ("test_run_id","remotion_job_id","scheduled_post_date","studio_scheduled_at","published_at",
                                      "platform_post_url","production_approved_at","final_file_url","studio_preview_url","youtube_scheduled_publish_at",
                                      "platform_publish_response","publish_hold_reason","publish_hold_source","publish_asset_url"))
             and (not x.get("publish_hold_set_at") or (x.get("publish_hold_released_at") and x["publish_hold_released_at"]>=x["publish_hold_set_at"])),
             "output_scope_changed")
    for x in d:
        v=pin["outputs"][x["platform_output_id"]]
        need(x.get("id")==v["dest"] and x.get("enabled") is True and x.get("content_item_id")==pin["parent"]
             and x.get("scheduled_at") and clock(x["scheduled_at"])==clock(v["slot"]),"destination_plan_changed")

def base_ledger(n,pin):
    return {"schema":1,"authorization":AUTH,"content":int(n),"parent":pin["parent"],"request":pin["request"],
            "job":pin["job"],"voice":pin["voice"],"original_lease":pin["lease"],"script_sha256":pin["script_sha256"],
            "notes_md5":pin["notes_md5"],"authorized_scenes":pin["missing"],
            "original_candidates":pin["candidates"],"ambiguous_scenes":pin["ambiguous"],"scenes":{}}

def validate_ledger(ledger,n,pin,texts):
    base=base_ledger(n,pin)
    need(isinstance(ledger,dict) and {k:v for k,v in ledger.items() if k!="scenes"}=={k:v for k,v in base.items() if k!="scenes"}
         and isinstance(ledger.get("scenes"),dict) and set(ledger["scenes"])<=set(map(str,pin["missing"])),"ledger_scope_changed")
    for k,v in ledger["scenes"].items():
        need(v.get("state") in ("reserved","received") and v.get("text_sha256")==sha(texts[int(k)-1])
             and v.get("voice")==pin["voice"] and ids_ok(v.get("attempt")) and isinstance(v.get("reserved_at"),str),"scene_reservation_invalid")
        if v["state"]=="received": receipt_ok(v.get("receipt"),pin,v)
        else: need("receipt" not in v,"reserved_with_receipt")
    need(not any(v["state"]=="reserved" for v in ledger["scenes"].values()),"prior_reserved_attempt_reconcile_no_replay")

def receipt_ok(receipt,pin,entry):
    need(isinstance(receipt,dict) and receipt.get("provider")=="elevenlabs"
         and receipt.get("requested_voice_id")==pin["voice"]
         and receipt.get("origin")==AUTH and receipt.get("text_sha256")==entry["text_sha256"]
         and ids_ok(receipt.get("history_item_id")) and ids_ok(receipt.get("request_id"))
         and re.fullmatch(r"[a-f0-9]{64}",receipt.get("audio_sha256") or ""),"provider_receipt_unverified")

def prior_ids(pin,ledger):
    old=pin["candidates"]+[v["receipt"] for v in ledger["scenes"].values() if v["state"]=="received"]
    # Both scene 3 ambiguous receipts remain protected even if a future
    # response erroneously repeats one of their provider identities.
    if pin["ambiguous"]:
        old=old+[{"history_item_id":"NIvCl1fB2d1yviEOXfn3","request_id":"JK6lDHONJd30Xql2xKHh"},
                 {"history_item_id":"I8OxlbivCrJT0NDFnhmZ","request_id":"LLxvArbQD8JnMzQBywcA"}]
    return ({x["history_item_id"] for x in old},{x["request_id"] for x in old})


def scene_identity(t):
    return [(s.get("index"),s.get("asset_id"),s.get("voiceover_text"),s.get("suggested_visual"),bool(s.get("silent"))) for s in t["segments"]]

def replace_notes(notes,t):
    matches=list(re.finditer(r"(?mi)^\[timed-script\][ \t]+([^\r\n]+)",notes))
    need(len(matches)==1,"timeline_directive_changed")
    m=matches[0];raw=m.group(1);stripped=raw.lstrip()
    replacement=json.dumps(t,separators=(",",":"),ensure_ascii=False)
    try:
        old,end=json.JSONDecoder().raw_decode(stripped)
        new=raw[:len(raw)-len(stripped)]+replacement+stripped[end:]
    except json.JSONDecodeError:
        old,end=json.JSONDecoder().raw_decode(unquote(stripped))
        need(not unquote(stripped)[end:].strip(),"encoded_timing_suffix_ambiguous")
        new=raw[:len(raw)-len(stripped)]+replacement
    need(isinstance(old,dict),"timeline_source_invalid")
    return notes[:m.start(1)]+new+notes[m.end(1):]

def measured_windows(measured,seconds,levels,count):
    need(math.isfinite(measured) and 4<=measured<=120 and len(seconds)==len(levels)==count
         and all(math.isfinite(x) and 1<=x<=30 for x in seconds)
         and all(math.isfinite(x) for x in levels) and max(levels)-min(levels)<=6
         and abs(measured-sum(seconds))<=1,"measured_audio_quality_failed")
    scaled=[max(1,x*measured/sum(seconds)) for x in seconds]
    scaled[-1]=max(1,scaled[-1]+measured-sum(scaled))
    need(abs(sum(scaled)-measured)<0.15,"measured_timeline_drift")
    return scaled

AMBIGUOUS=[
    {"history_item_id":"NIvCl1fB2d1yviEOXfn3","request_id":"JK6lDHONJd30Xql2xKHh","date_unix":1797958885,
     "audio_sha256":"2088436b34d46677c9351e7a1db312d46ce195357ca4c19798a56acc5ae5817a","text_sha256":"8f66015afab82b4f614769c52d007d7c43da01f83f789eccc60e235dd9fc31cb"},
    {"history_item_id":"I8OxlbivCrJT0NDFnhmZ","request_id":"LLxvArbQD8JnMzQBywcA","date_unix":1797958889,
     "audio_sha256":"67b5f225630e52379c4de4485027589615e8fef33bfae76a1b789d02c899d70c","text_sha256":"8f66015afab82b4f614769c52d007d7c43da01f83f789eccc60e235dd9fc31cb"}]

def signal_metrics(samples):
    # 40ms speech frames, relative RMS, and pitch periodicity 80–300Hz.
    # This is a conservative acoustic screen, not a transcription.
    import math
    frames=[samples[i:i+640] for i in range(0,len(samples)-639,640)]
    need(len(frames)>=25,"pcm_duration")
    rms=[math.sqrt(sum(v*v for v in f)/len(f)) for f in frames]
    mx=max(rms);need(mx>0,"silent_pcm")
    db=lambda x:20*math.log10(max(x,1)/32768)
    active=[f for f,r in zip(frames,rms) if r>=mx*.12]
    voiced=0
    for f in active:
        # downsample to 8kHz, remove DC, and require normalized pitch autocorrelation.
        f=f[::2];m=sum(f)/len(f);x=[v-m for v in f]
        energy=sum(v*v for v in x);best=0
        if energy>0:
            for lag in range(27,101,2):
                a=x[:-lag];b=x[lag:];norm=math.sqrt(sum(v*v for v in a)*sum(v*v for v in b))
                if norm>0:best=max(best,sum(v*w for v,w in zip(a,b))/norm)
        if best>=.62:voiced+=1
    lo=sorted(rms)[len(rms)//10]
    return {"active_frames":len(active),"voiced_frames":voiced,"dynamic_db":round(db(mx)-db(lo),2),"rms_db":round(db(math.sqrt(sum(v*v for v in samples)/len(samples))),2)}
def quiet_signal(data,ffmpeg):
    import subprocess,array
    result=subprocess.run([ffmpeg,"-hide_banner","-nostats","-loglevel","error","-i","pipe:0","-vn","-ac","1","-ar","16000","-t","20","-f","s16le","pipe:1"],input=data,capture_output=True,timeout=30)
    need(result.returncode==0 and 32000<=len(result.stdout)<=640000,"PCM_decode_failure")
    a=array.array("h");a.frombytes(result.stdout)
    if sys.byteorder!="little":a.byteswap()
    return signal_metrics(a)

def main():
    import requests
    from config import load_settings
    from supabase_pipeline import _rest,supabase_configured,studio_write_source
    from studio_produce import workload_governor as gov
    from studio_produce.timed_script import timed_script_from_request,apply_measured_durations
    from p2.constants import ELEVENLABS_MODEL_ID,PIPELINE_SETTING_NORMALIZER_URL,VOICEOVER_DRIVE_FOLDER_ID
    from p2.normalizer_client import normalize_voiceover,normalization_details
    from p2.timed_script_voiceover import synthesize_timed_script_voiceover
    from p2.narration_provenance import encode_receipt,narration_identity,receipt_matches,read_receipt
    from p2.voiceover_claim import drive_voiceover_url
    from audio.voiceover_duration import probe_audio_duration_bytes,MIN_VOICEOVER_SECONDS
    from audio.speech_activity import probe_max_volume_db,MIN_MAX_VOLUME_DB,is_quiet_speech
    from audio.leading_silence import ffmpeg_bin
    from airtable.client import AirtableClient
    from item4.settings import pipeline_settings
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.story_history_recovery import download_receipted_history
    def health():
        h=requests.get("http://127.0.0.1:3350/health",timeout=(5,10),allow_redirects=False)
        need(h.status_code==200 and h.json().get("ok") and h.json().get("studio_write_source")=="supabase"
             and h.json().get("workload_governor_enabled") and h.json().get("supabase_pipeline_writes") and not h.json().get("recovery_read_only"),"runner_health_gate")
    health()
    try: settings=load_settings()
    except ValueError:
        need(not re.fullmatch(r"[0-9]+",os.environ.get("PORT","3350").strip()),"unexpected_settings_value_error")
        os.environ["PORT"]="3350";settings=load_settings();mark("LOCAL_PORT_CORRECTED")
    need(supabase_configured(settings) and settings["supabase_url"]==PROJECT and studio_write_source(settings)=="supabase"
         and ELEVENLABS_MODEL_ID==MODEL,"authority_gate")
    key=str(settings.get("elevenlabs_api_key") or "").strip().strip('"').strip("'")
    need(bool(key),"history_key_missing")
    client=AirtableClient(settings)
    def process_family(n):
        pin=PINS[n];mark("FAMILY",n)
        token=str(uuid.uuid4())
        def ownerless(owned=None):
            path=gov.database_path().resolve(strict=True)
            with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=3) as db:
                db.execute("PRAGMA query_only=ON");db.execute("BEGIN")
                owners=db.execute("SELECT COUNT(*) FROM producer_jobs WHERE request_id IN (?,?)",(pin["request_key"],pin["request"])).fetchone()[0]
                leases=db.execute("SELECT COUNT(*) FROM resource_leases WHERE lease_key IN (?,?,?,?) AND lease_until>? AND (token IS NULL OR token<>?)",
                                  (pin["request_key"],pin["request"],pin["idea_key"],pin["idea"],time.time(),owned or "no_recovery_token")).fetchone()[0]
                receipts=db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(pin["request_key"],pin["job"])).fetchone()[0]
                db.rollback()
            need(owners==leases==receipts==0,"exact_local_owner_or_receipt_changed")
        for attempt in range(9):
            try:
                need(gov.enabled() and not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open(),"governor_health_fence")
                ownerless()
                denial=[]
                if gov.claim_worker_heavy(pin["idea_key"],token,denial=denial):break
                if denial and re.fullmatch(r"[a-z_]+",denial[0]):mark("CAPACITY_REASON",denial[0])
            except sqlite3.OperationalError as exc: need(sqlite_busy(exc),"local_sqlite_nonretryable")
            if attempt==8:raise RuntimeError("governor_capacity_wait_expired")
            mark("CAPACITY_WAIT",attempt+1);time.sleep(20)
        mark("GOVERNOR_ADMITTED",n)
        stop=threading.Event();lost=threading.Event()
        def beat():
            while not stop.wait(20):
                try:
                    if not gov.renew_worker_heavy(pin["idea_key"],token):lost.set();return
                except Exception:lost.set();return
        thread=threading.Thread(target=beat,daemon=True);thread.start()
        db_calls=db_bytes=history_calls=0
        def guard():
            need(not lost.is_set() and gov.renew_worker_heavy(pin["idea_key"],token)
                 and not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open(),"lease_or_governor_lost")
        def db(path,method="GET",body=None):
            nonlocal db_calls,db_bytes
            need(db_calls<100 and db_bytes<MAX_DB,"canonical_budget_exhausted")
            value=_rest(settings,path,method,body,prefer="return=representation")
            db_calls+=1
            db_bytes+=len(json.dumps(value,ensure_ascii=False,separators=(",",":")).encode())
            need(db_bytes<=MAX_DB,"canonical_decoded_budget_exceeded")
            need(isinstance(value,list),"canonical_result_unverified")
            return value
        def one(path):
            x=db(path);need(len(x)==1,"canonical_identity_unverified");return x[0]
        parent_path="content_items?id=eq."+pin["parent"]+"&select=id,airtable_record_id,content_number,content_profile_id,production_request_id,content_status,voiceover_status,updated_at,extras,profile:content_profiles!content_items_content_profile_id_fkey(id,voice:platform_setup->>Default_Narration_Voice_ID)&limit=1"
        request_path="production_requests?id=eq."+pin["request"]+"&select=id,airtable_record_id,idea_candidate_id,promoted_content_item_id,request_status,master_asset_status,output_plan_status,variant_status,production_notes,production_job,updated_at&limit=1"
        idea_path="idea_candidates?id=eq."+pin["idea"]+"&select=id,airtable_record_id,status,content_profile_id,updated_at,hold:payload->>Studio_Hold_At&limit=1"
        output_path="platform_outputs?content_item_id=eq."+pin["parent"]+"&select=id,output_number,content_profile_id,content_item_id,platform,studio_output_type,output_status,render_status,review_status,publish_status,auto_publish_enabled,do_not_publish,test_run_id,remotion_job_id,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,production_approved_at,final_file_url,studio_preview_url,youtube_scheduled_publish_at,platform_publish_response,publish_hold_reason,publish_hold_source,publish_asset_url,publish_hold_set_at,publish_hold_released_at,updated_at&limit=7"
        dest_path="production_request_outputs?production_request_id=eq."+pin["request"]+"&enabled=eq.true&select=id,platform_output_id,content_item_id,enabled,scheduled_at,updated_at&limit=7"
        claims_path="studio_render_claims_4403?output_id=in.("+",".join(pin["outputs"])+")&state=in.(claimed,attached)&select=output_id&limit=1"
        def family_snapshot():
            return (one(request_path),one(idea_path),sorted(db(output_path),key=lambda x:x["id"]),
                    sorted(db(dest_path),key=lambda x:x["id"]),db(claims_path))
        try:
            guard();ownerless(token)
            p=one(parent_path);r,i,o,d,claims=baseline=family_snapshot()
            family_guard(pin,n,r,p,i,o,d,claims)
            texts,start=original_texts(pin,r,p,timed_script_from_request)
            extra=p["extras"]
            need(STAGE not in extra,"existing_stage_reconcile_no_replay")
            ledger=extra.get(LEDGER)
            originals=ledger.get("original_candidates") if isinstance(ledger,dict) else None
            need(isinstance(originals,list) and len(originals)==1,"original_opening_receipt_missing")
            candidate=originals[0]
            need(set(candidate)=={"scene","history_item_id","request_id","date_unix","text_sha256"}
                 and candidate["scene"]==1 and ids_ok(candidate["history_item_id"]) and ids_ok(candidate["request_id"])
                 and type(candidate["date_unix"]) is int and start<=candidate["date_unix"]<=start+1200
                 and candidate["text_sha256"]==sha(texts[0]),"original_opening_receipt_invalid")
            pin["candidates"]=originals
            validate_ledger(ledger,n,pin,texts)
            need(set(ledger["scenes"])==set(map(str,pin["missing"])) and
                 all(v["state"]=="received" for v in ledger["scenes"].values()),"all_authorized_receipts_required")
            t=timed_script_from_request({"fields":{"Production_Notes":r["production_notes"]}})
            def get(path,params=None,audio=False):
                nonlocal history_calls
                guard();history_calls+=1;need(history_calls<=50,"history_budget")
                with requests.get("https://api.elevenlabs.io/v1/history"+path,params=params,
                                  headers={"xi-api-key":key,"Accept":"audio/mpeg" if audio else "application/json"},
                                  timeout=(5,30),stream=True,allow_redirects=False) as response:
                    need(response.status_code==200,"history_http_"+str(response.status_code))
                    raw=bytearray()
                    for chunk in response.iter_content(65536):
                        raw.extend(chunk);need(len(raw)<=8*1024*1024,"history_response_bound")
                return bytes(raw) if audio else json.loads(raw)
            audio_by_scene={};receipt_by_scene={};history_proof=[]
            def download(scene,rec,*,original=False,expected_date=None,time_window=None):
                txt=texts[scene-1];hist=rec["history_item_id"];meta=get("/"+hist)
                need(meta.get("history_item_id")==hist and meta.get("request_id")==rec["request_id"]
                     and meta.get("text")==txt and meta.get("voice_id")==pin["voice"]
                     and meta.get("model_id")==MODEL and meta.get("source")=="TTS"
                     and type(meta.get("date_unix")) is int,"provider_identity_changed")
                dt=meta["date_unix"]
                if original:need(dt==expected_date and start<=dt<=start+1200 and rec["text_sha256"]==sha(txt),"original_receipt_changed")
                else:need(time_window[0]<=dt<=time_window[1],"paid_receipt_timestamp_changed")
                raw=get("/"+hist+"/audio",audio=True);actual=sha(raw);expected=rec.get("audio_sha256")
                if expected and actual!=expected:
                    need(not original,"original_audio_hash_changed")
                    # Existing receipt-history reconciliation validates metadata,
                    # container and stable exact bytes, without generating again.
                    need(download_receipted_history(rec,txt,pin["voice"])==raw,"paid_history_container_unstable")
                duration=probe_audio_duration_bytes(raw);peak=probe_max_volume_db(raw)
                need(math.isfinite(duration) and 1<=duration<=30 and peak is not None and math.isfinite(peak),"audio_decode_failed")
                proof={"scene":scene,"history_item_id":hist,"request_id":rec["request_id"],"history_date_unix":dt,
                       "history_audio_sha256":actual,"paid_response_sha256":expected,"seconds":round(duration,3),"peak_db":round(peak,2)}
                return raw,proof
            for rec in pin["candidates"]:
                j=rec["scene"];raw,proof=download(j,rec,original=True,expected_date=rec["date_unix"])
                need(proof["peak_db"]>=MIN_MAX_VOLUME_DB and not is_quiet_speech(raw),"original_scene_below_speech_floor")
                audio_by_scene[j]=raw;history_proof.append(proof)
                receipt_by_scene[j]={"provider":"elevenlabs","requested_voice_id":pin["voice"],"history_item_id":rec["history_item_id"],
                     "request_id":rec["request_id"],"audio_sha256":proof["history_audio_sha256"],"date_unix":rec["date_unix"],
                     "text_sha256":rec["text_sha256"],"origin":"original_history"}
                mark("ORIGINAL_QA_PASS",f"{n}_{j}")
            rejected=None
            if pin["ambiguous"]:
                need(n=="2633" and pin["ambiguous"]==[3] and MIN_MAX_VOLUME_DB==-18.0,"ambiguous_scene_unresolved")
                # GitHub historical 6021db1 (2026-12-17) and live code both use
                # -18 dB speech floor and first audible returned attempt.
                hits=exact_history(get("",params={"voice_id":pin["voice"],"model_id":MODEL,"source":"TTS","search":texts[2],"page_size":100,
                           "date_after_unix":start-1,"date_before_unix":int(time.time())+2}),texts[2],pin["voice"],start,int(time.time())+2)
                need({(x["history_item_id"],x["request_id"],x["date_unix"]) for x in hits}==
                     {(x["history_item_id"],x["request_id"],x["date_unix"]) for x in AMBIGUOUS},"ambiguous_history_set_changed")
                candidates=[download(3,x,original=True,expected_date=x["date_unix"]) for x in AMBIGUOUS]
                a,b=candidates
                need(a[1]["peak_db"]<-18<=b[1]["peak_db"] and is_quiet_speech(a[0]) and not is_quiet_speech(b[0])
                     and receipt_by_scene[2]["date_unix"]<AMBIGUOUS[0]["date_unix"]<AMBIGUOUS[1]["date_unix"]<receipt_by_scene[4]["date_unix"],
                     "ambiguous_quiet_retry_not_proven")
                rejected={**a[1],"reason":"original_p2_quiet_retry_below_minus18","selected_history_item_id":AMBIGUOUS[1]["history_item_id"]}
                audio_by_scene[3]=b[0];history_proof.append(b[1])
                receipt_by_scene[3]={"provider":"elevenlabs","requested_voice_id":pin["voice"],**AMBIGUOUS[1],"origin":"original_history"}
                mark("EXACT_QUIET_RETRY_RECONCILED",n)
            low_level_scene=None
            for j in pin["missing"]:
                entry=ledger["scenes"][str(j)];rec=entry["receipt"]
                raw,proof=download(j,rec,time_window=(clock(entry["reserved_at"]).timestamp()-5,clock(rec["received_at"]).timestamp()+5))
                if proof["peak_db"]<MIN_MAX_VOLUME_DB or is_quiet_speech(raw):
                    # Exact flagged C2634 scene 8 only: same conservative
                    # low-level speech screen proven on Pinecrest #4830.
                    need(n=="2634" and j==8 and proof["peak_db"]>=-32 and 3<=proof["seconds"]<=12,"authorized_scene_below_speech_floor_no_replay")
                    signal=quiet_signal(raw,ffmpeg_bin())
                    need(signal["active_frames"]>=20 and signal["voiced_frames"]>=12 and signal["dynamic_db"]>=9 and signal["rms_db"]>=-43,"quiet_scene_not_provably_voiced")
                    proof["raw_speech_signal"]=signal;low_level_scene=j;mark("QUIET_SCENE_VOICED",f"{n}_{j}")
                audio_by_scene[j]=raw;history_proof.append(proof);receipt_by_scene[j]=rec
                mark("AUTHORIZED_RECEIPT_QA_PASS",f"{n}_{j}")
            count=pin["scene_count"]
            need(set(audio_by_scene)==set(receipt_by_scene)==set(range(1,count+1)),"complete_scene_set_required")
            ordered=[receipt_by_scene[j] for j in range(1,count+1)]
            need(len({x["history_item_id"] for x in ordered})==len({x["request_id"] for x in ordered})==count,"provider_identity_reused")
            normalizer=pipeline_settings(client).get(PIPELINE_SETTING_NORMALIZER_URL)
            need(bool(normalizer),"normalizer_unavailable")
            levels=[];used=set()
            cache=dict(zip(texts,[audio_by_scene[j] for j in range(1,count+1)]))
            def original(text,*,voice_id,speed):
                guard();need(voice_id==pin["voice"] and speed==1.0 and text in cache,"unexpected_synthesis_request")
                return cache[text]
            def normalize_scene(raw,index,text):
                guard();need(index not in used and cache.get(text)==raw,"normalization_identity_changed")
                used.add(index)
                packet,data=normalize_voiceover(raw,filename=f"{pin['key']}_voice_scene_{index:02d}.mp3",normalizer_base_url=normalizer)
                levels.append(float(packet["metrics"]["output_integrated_lufs"]))
                need(not is_quiet_speech(data),"normalized_scene_quiet")
                if index==low_level_scene:
                    signal=quiet_signal(data,ffmpeg_bin())
                    need(signal["active_frames"]>=20 and signal["voiced_frames"]>=12 and signal["dynamic_db"]>=9,"normalized_quiet_scene_not_provably_voiced")
                    next(x for x in history_proof if x["scene"]==index)["normalized_speech_signal"]=signal;mark("QUIET_SCENE_NORMALIZED",f"{n}_{index}")
                return data
            raw,_,seconds=synthesize_timed_script_voiceover(t,voice_id=pin["voice"],synthesize=original,normalize_segment=normalize_scene,quiet_tts_attempts=1)
            packet,audio=normalize_voiceover(raw,filename=pin["key"]+"_voice.mp3",normalizer_base_url=normalizer)
            measured=probe_audio_duration_bytes(audio)
            need(measured>=MIN_VOICEOVER_SECONDS and not is_quiet_speech(audio),"normalized_parent_quality_failed")
            scales=measured_windows(measured,seconds,levels,count)
            rebuilt=apply_measured_durations(t,scales)
            need(rebuilt and scene_identity(rebuilt)==scene_identity(t),"measured_scene_identity_changed")
            newnotes=replace_notes(r["production_notes"],rebuilt)
            final=timed_script_from_request({"fields":{"Production_Notes":newnotes}})
            need(final and scene_identity(final)==scene_identity(t) and abs(float(final["duration_seconds"])-measured)<0.15
                 and all(abs(float(a["duration_seconds"])-b)<0.15 for a,b in zip(final["segments"],scales)),"measured_scene_window_invalid")
            mark("MEASURED_MILLISECONDS",round(measured*1000))
            guard();ownerless(token)
            need(one(parent_path)==p and family_snapshot()==baseline,"canonical_revision_changed_before_upload")
            drive=GoogleDriveClient();digest=sha(audio)
            name=pin["key"]+"_voice_4874_"+digest[:16]+".mp3"
            names=sorted({name,pin["key"]+"_voice_normalized.mp3",n+"_voice_normalized.mp3","C"+n+"_voice_normalized.mp3"})
            q="'"+VOICEOVER_DRIVE_FOLDER_ID+"' in parents and trashed=false and ("+" or ".join("name='"+x+"'" for x in names)+")"
            files=drive.list_files(query=q,page_size=100)
            need(len(files)<=1,"existing_voice_file_ambiguous")
            guard()
            if files:
                fid=files[0]["id"];old,_=drive.download_file(fid);need(sha(old)==digest,"existing_voice_file_hash_changed")
                mark("DRIVE_REUSED",n)
            else:
                fid=drive.upload_and_share(VOICEOVER_DRIVE_FOLDER_ID,name,audio,"audio/mpeg")["id"];mark("DRIVE_UPLOADED",n)
            actual,_=drive.download_file(fid)
            need(sha(actual)==digest and any(x.get("type")=="anyone" and x.get("role")=="reader" for x in drive.list_file_permissions(fid)),"drive_readback_failed")
            url=drive_voiceover_url(drive.get_file(fid),fid);need(bool(url),"drive_url_missing")
            guard();ownerless(token)
            need(one(parent_path)==p and family_snapshot()==baseline,"canonical_revision_changed_before_stage")
            moment=stamp();script=p["extras"]["Voiceover_Script"]
            identity=narration_identity(pin["key"],pin["profile"],pin["voice"],script,final)
            details=encode_receipt(normalization_details(packet)+" | Original receipts and owner-authorized missing scenes #4874",identity,
                                   file_id=fid,url=url,audio=audio,generated_at=moment,attempt=pin["lease"],provider_receipts=ordered)
            need(receipt_matches(read_receipt(details),identity,file_id=fid,url=url,audio=actual),"narration_receipt_unverified")
            stage={"schema":1,"state":"staged","producer_job":pin["job"],"parent_id":pin["parent"],"request_id":pin["request"],"idea_id":pin["idea"],
                "profile_id":pin["profile"],"original_lease":pin["lease"],"original_notes_sha256":sha(r["production_notes"]),
                "source_script_sha256":sha(script),"request_revision":r["updated_at"],"parent_revision":p["updated_at"],"idea_revision":i["updated_at"],
                "stage_revision":moment,"new_notes":newnotes,"new_notes_sha256":sha(newnotes),"new_timeline_sha256":identity["timeline_sha256"],
                "audio_sha256":digest,"audio_bytes":len(audio),"original_provider_receipts":ordered,"authorized_scene_ledger":ledger,
                "history_readback":sorted(history_proof,key=lambda x:x["scene"]),"rejected_quiet_retry":rejected,
                "duration_seconds":round(measured,3),"timeline_seconds":round(float(final["duration_seconds"]),3),"scene_count":count,
                "scene_identity_sha256":sha(json.dumps(scene_identity(t),separators=(",",":"),ensure_ascii=False)),
                "scene_durations":[round(float(x["duration_seconds"]),3) for x in final["segments"]],
                "output_revisions":[{"id":x["id"],"updated_at":x["updated_at"],"num":x["output_number"],"platform":x["platform"],"route":x["studio_output_type"],"render":x["render_status"],"publish":x["publish_status"]} for x in o],
                "destination_revisions":[{"id":x["id"],"updated_at":x["updated_at"],"output_id":x["platform_output_id"],"scheduled_at":x["scheduled_at"]} for x in d],
                "final_parent_fields":{"Voiceover_URL":url,"Voiceover_Google_Drive_File_ID":fid,"Voiceover_Normalization_Details":details,
                     "Voiceover_Normalized_At":moment,"Voiceover_Render_Volume":"1","Voiceover_Normalization_Status":"Normalized",
                     "Voiceover_Duration_Seconds":round(measured,3),"Voiceover_Status":"Generated","Content_Duration":round(float(final["duration_seconds"]),3)}}
            path="content_items?id=eq."+pin["parent"]+"&updated_at=eq."+quote(p["updated_at"],safe="")+"&voiceover_status=eq.Ready&extras->>Voiceover_Normalization_Details=eq."+quote(pin["lease"],safe="")+"&select=id,voiceover_status,stage:extras->"+STAGE
            result=db(path,"PATCH",{"extras":{**extra,STAGE:stage},"updated_at":moment})
            need(len(result)==1 and result[0].get("id")==pin["parent"] and result[0].get("voiceover_status")=="Ready" and result[0].get("stage")==stage,"canonical_stage_unconfirmed")
            mark("MEASURED_NARRATION_STAGED",n)
        finally:
            stop.set();thread.join(timeout=2);gov.release_worker_heavy(pin["idea_key"],token)
            mark("FAMILY_DB_CALLS",db_calls);mark("FAMILY_PROJECTED_JSON_BYTES",db_bytes);mark("FAMILY_HISTORY_GETS",history_calls)
    failures=[]
    for n in ORDER:
        try:process_family(n)
        except Exception as exc:
            reason=str(exc);mark("FAMILY_STOP",n+"_"+(reason if re.fullmatch(r"[a-z_0-9]+",reason) else type(exc).__name__))
            failures.append(n)
            if reason in ("governor_health_fence","governor_capacity_wait_expired","lease_or_governor_lost"):break
    need(not failures,"one_or_more_families_not_staged")
    mark("ALL_FAMILIES_STAGED")

def selftest():
    assert set(PINS)=={"2670"} and PINS["2670"]["missing"]==[2,3,4,5,6] and len(PINS["2670"]["outputs"])==6
    assert measured_windows(12,[3,3,3,3],[-16,-16,-16,-16],4)==[3,3,3,3]
    try:measured_windows(12,[3,3,3,3],[-16,-16,-16,-30],4)
    except RuntimeError:pass
    else:raise AssertionError("bad_loudness_passed")
    old='origin=autonomous\n[timed-script] {"mode":"timed_script","segments":[]}\n[other] preserve'
    new=replace_notes(old,{"mode":"timed_script","segments":[1]})
    assert new.endswith("\n[other] preserve") and new.startswith("origin=autonomous\n")
    assert AMBIGUOUS[0]["date_unix"]<AMBIGUOUS[1]["date_unix"]
    mark("SELFTEST")

if __name__=="__main__":
    try:selftest() if "--self-test" in sys.argv else main()
    except Exception as exc:
        reason=str(exc);mark("STOP",reason if re.fullmatch(r"[a-z_0-9]+",reason) else type(exc).__name__)
        sys.exit(1)
