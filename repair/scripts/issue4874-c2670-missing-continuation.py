"""Owner-authorized one-shot missing narration receipt recovery, #4874.
Only remaining C2670 scenes 3–6, four new calls maximum; scene 2 immutable,
with one durable previous-revision-fenced scene reservation BEFORE each call.
No audio regeneration, renderer submission, production resume, publication,
or request/timing/status edits. Received or reserved scenes are never replayed.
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
from urllib.parse import quote

PINS=json.loads(r'''{"2670":{"key":"recWibsOFxV9a6ie4","request_key":"recg5YM0NKwl8aVZ7","voice":"hv8WzBOrsvuSUeIQGOCM","parent":"49220797-d2f8-41a6-8724-600c3174f119","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","request":"bccbbf59-252f-46f9-a0ae-e76062c15681","job":"spj-25cd8baf731b","lease":"tts-lease:1797987880671:635332330b6a:2d6cd3b3bcd4459b","notes_md5":"046bd2fc780ab76bdd20bd75eef59633","script_sha256":"5306df17852c72537cf523942f5af511415ed18701bf9f60265c15e21800b638","scene_count":6,"missing":[2,3,4,5,6],"candidates":[{"scene":1,"date_unix":1797987910,"request_id":"aSSce97XenlCzfGzdYXl","text_sha256":"bdfb4de3e535e3f8652d3614cec3cb87d877fa1214151e6a3ec6cbab0d9adb25","history_item_id":"XhXLYKxcIFGVPUXsouIh"}],"ambiguous":[],"idea":"42960626-72a3-43f4-82c1-a87ca61076f9","idea_key":"recsNnXfTNitgTQDR","outputs":{"21bca815-f312-4733-8b1a-d919087811f9":{"number":13890,"platform":"Instagram","kind":"Reel","render":null,"publish":"Not Ready","dest":"97cc1291-4e8c-49f7-a015-6a13d6b39118","slot":"2027-01-06T13:35:00+00:00"},"d7bf73e5-20aa-40c2-85e3-3d073a10601d":{"number":13891,"platform":"Facebook","kind":"Reel","render":null,"publish":"Not Ready","dest":"5fc4f204-5794-46ca-8e0c-12c85d944058","slot":"2027-01-01T00:33:00+00:00"},"6cc0ba30-909f-456c-9560-f11dfcc394ae":{"number":13892,"platform":"TikTok","kind":"Video Draft","render":null,"publish":"Not Ready","dest":"c81b12ed-4ca2-40ab-8dbf-ffe850998ad0","slot":"2026-12-23T01:27:00+00:00"},"047cd3b0-74ad-4f71-ab67-9fdec5e995db":{"number":13893,"platform":"YouTube","kind":"Short","render":null,"publish":"Not Ready","dest":"319ac233-a5fc-4853-820a-9a1aedb36ccd","slot":"2027-01-20T03:01:00+00:00"},"4588fd9d-9572-48cc-8e5d-80b97ecde040":{"number":13894,"platform":"Instagram","kind":"Story","render":"Ready for Render","publish":"Ready to Publish","dest":"f696b016-3272-43ee-a8cd-d535bfba19fd","slot":"2027-01-06T13:45:00+00:00"},"b8a4be9e-6fae-4bf9-a738-3bea716e8e7f":{"number":13895,"platform":"Facebook","kind":"Story","render":"Ready for Render","publish":"Ready to Publish","dest":"e9f90918-7c87-4142-91d9-e476b641e82d","slot":"2027-01-01T00:43:00+00:00"}}}}''')
ORDER=("2670",)
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
MODEL="eleven_multilingual_v2"
LEDGER="SM_4874_Missing_Narration_Scenes_v1"
AUTH="owner_authorized_5_confirmed_missing_c2670_scenes"
MAX_DB=512*1024
PRIOR_RECEIPTS=json.loads(r'''{"2":{"state":"received","voice":"hv8WzBOrsvuSUeIQGOCM","attempt":"36e158b841ca481ca37b12d067ec16c5","receipt":{"origin":"owner_authorized_5_confirmed_missing_c2670_scenes","provider":"elevenlabs","request_id":"IvS7iUPdI2RV7BgOQYq3","received_at":"2026-12-23T10:41:01.148353+00:00","text_sha256":"44e9a55503d85d9e0276d5adfdda77e2f7725beb76774962a4c1ea0d3d197897","audio_sha256":"27db0252c565cce40c41097ad8ed0b0017294a2026c41cd0f9f409562ba6e10e","history_item_id":"RDlFUGa2I5NQTg97iRfC","requested_voice_id":"hv8WzBOrsvuSUeIQGOCM"},"reserved_at":"2026-12-23T10:40:59.587709+00:00","text_sha256":"44e9a55503d85d9e0276d5adfdda77e2f7725beb76774962a4c1ea0d3d197897","original_history_verified_empty":true}}''')
PAID_LIMIT=4


def need(ok,reason):
    if not ok: raise RuntimeError(reason)

def sha(v):
    return hashlib.sha256(v.encode() if isinstance(v,str) else v).hexdigest()

def stamp(): return datetime.now(timezone.utc).isoformat()
def mark(key,value="PASS"): print("MISSING2670_"+key+"="+str(value),flush=True)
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

def main():
    import requests
    from config import load_settings
    from supabase_pipeline import _rest,supabase_configured,studio_write_source
    from studio_produce import workload_governor as gov
    from studio_produce.timed_script import timed_script_from_request
    from p2.elevenlabs_client import synthesize_voiceover_by_id
    from p2.constants import ELEVENLABS_MODEL_ID
    from audio.voiceover_duration import probe_audio_duration_bytes
    from audio.speech_activity import probe_max_volume_db,MIN_MAX_VOLUME_DB
    def health():
        h=requests.get("http://127.0.0.1:3350/health",timeout=(5,10),allow_redirects=False)
        need(h.status_code==200 and h.json().get("ok") and h.json().get("studio_write_source")=="supabase"
             and h.json().get("workload_governor_enabled") and h.json().get("supabase_pipeline_writes")
             and not h.json().get("recovery_read_only"),"runner_health_gate")
    health()
    try: settings=load_settings()
    except ValueError:
        need(not re.fullmatch(r"[0-9]+",os.environ.get("PORT","3350").strip()),"unexpected_settings_value_error")
        os.environ["PORT"]="3350";settings=load_settings();mark("LOCAL_PORT_CORRECTED")
    need(supabase_configured(settings) and settings["supabase_url"]==PROJECT and studio_write_source(settings)=="supabase"
         and ELEVENLABS_MODEL_ID==MODEL,"authority_gate")
    key=str(settings.get("elevenlabs_api_key") or "").strip().strip('"').strip("'")
    need(bool(key),"history_key_missing")
    total_paid=0;total_received=0
    seen_history=set()
    seen_requests=set()
    def process_family(n):
        nonlocal total_paid,total_received
        pin=PINS[n]; mark("FAMILY",n)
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
        db_calls=db_bytes=history_calls=0;paid=received=0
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
            def history(text):
                nonlocal history_calls
                guard();now=int(time.time())+1
                need(history_calls<len(pin["missing"])+1,"history_budget")
                history_calls+=1
                with requests.get("https://api.elevenlabs.io/v1/history",params={"voice_id":pin["voice"],"model_id":MODEL,"source":"TTS","search":text,
                           "date_after_unix":start-1,"date_before_unix":now+1,"page_size":100},
                           headers={"xi-api-key":key,"Accept":"application/json"},timeout=(5,25),stream=True,allow_redirects=False) as response:
                    need(response.status_code==200,"history_http_"+str(response.status_code))
                    raw=bytearray()
                    for chunk in response.iter_content(16384):
                        raw.extend(chunk);need(len(raw)<=512*1024,"history_response_bound")
                return exact_history(json.loads(raw),text,pin["voice"],start,now)
            need(LEDGER in p["extras"],"existing_ledger_required")
            seen_history.update(x["history_item_id"] for x in pin["candidates"]);seen_requests.update(x["request_id"] for x in pin["candidates"])
            extra=p["extras"];revision=p["updated_at"]
            ledger=extra[LEDGER] if LEDGER in extra else base_ledger(n,pin)
            validate_ledger(ledger,n,pin,texts)
            need(ledger["scenes"]==PRIOR_RECEIPTS,"prior_completed_receipts_changed")
            def save(new):
                nonlocal extra,revision,ledger
                guard();ownerless(token)
                moment=stamp()
                bag={**extra,LEDGER:new}
                path="content_items?id=eq."+pin["parent"]+"&updated_at=eq."+quote(revision,safe="")+"&voiceover_status=eq.Ready&extras->>Voiceover_Normalization_Details=eq."+quote(pin["lease"],safe="")+"&select=id,voiceover_status,updated_at,ledger:extras->"+LEDGER
                result=db(path,"PATCH",{"extras":bag,"updated_at":moment})
                need(len(result)==1 and result[0].get("id")==pin["parent"] and result[0].get("voiceover_status")=="Ready"
                     and result[0].get("ledger")==new and result[0].get("updated_at"),"durable_scene_cas_unconfirmed_no_replay")
                extra=bag;revision=result[0]["updated_at"];ledger=new
            for scene in pin["missing"]:
                k=str(scene);txt=texts[scene-1];existing=ledger["scenes"].get(k)
                if existing:
                    need(existing["state"]=="received","reserved_no_replay")
                    need(existing["receipt"]["history_item_id"] not in seen_history and existing["receipt"]["request_id"] not in seen_requests,"cross_family_receipt_reused")
                    seen_history.add(existing["receipt"]["history_item_id"]);seen_requests.add(existing["receipt"]["request_id"])
                    mark("EXISTING_RECEIPT",f"{n}_{scene}");continue
                guard();ownerless(token)
                # Every authorized scene must still be absent from COMPLETE exact
                # provider history, including all time since the original lease.
                need(not history(txt),"matching_provider_history_now_exists_no_synthesis")
                need(family_snapshot()==baseline,"family_revision_changed_before_paid_call")
                need(total_paid<PAID_LIMIT and paid<len(pin["missing"]),"owner_paid_call_limit")
                entry={"state":"reserved","attempt":uuid.uuid4().hex,"text_sha256":sha(txt),
                       "voice":pin["voice"],"reserved_at":stamp(),"original_history_verified_empty":True}
                save({**ledger,"scenes":{**ledger["scenes"],k:entry}})
                mark("RESERVED",f"{n}_{scene}")
                guard()
                # Count an attempted POST before invoking; never retry even on
                # timeout, unexpected HTTP, absent receipt, quiet or bad audio.
                paid+=1;total_paid+=1
                def on_receipt(proof):
                    nonlocal received,total_received
                    receipt={**proof,"origin":AUTH,"text_sha256":entry["text_sha256"],"received_at":stamp()}
                    receipt_ok(receipt,pin,entry)
                    old_h,old_r=prior_ids(pin,ledger)
                    need(receipt["history_item_id"] not in old_h|seen_history and receipt["request_id"] not in old_r|seen_requests,"provider_receipt_reused")
                    save({**ledger,"scenes":{**ledger["scenes"],k:{**entry,"state":"received","receipt":receipt}}})
                    seen_history.add(receipt["history_item_id"]);seen_requests.add(receipt["request_id"])
                    received+=1;total_received+=1
                    mark("RECEIVED",f"{n}_{scene}")
                raw=synthesize_voiceover_by_id(txt,voice_id=pin["voice"],speed=1.0,on_provider_receipt=on_receipt)
                rec=ledger["scenes"][k]
                need(rec["state"]=="received" and sha(raw)==rec["receipt"]["audio_sha256"],"receipt_audio_unconfirmed_no_replay")
                duration=probe_audio_duration_bytes(raw);peak=probe_max_volume_db(raw)
                if not (math.isfinite(duration) and duration>0 and peak is not None and math.isfinite(peak) and peak>=MIN_MAX_VOLUME_DB):
                    mark("QUALITY_REQUIRES_RECONCILIATION",f"{n}_{scene}")
                else: mark("AUDIO_QA_PASS",f"{n}_{scene}")
            need(len(ledger["scenes"])==len(pin["missing"]) and all(x["state"]=="received" for x in ledger["scenes"].values()),"family_paid_receipts_incomplete")
            mark("FAMILY_RECEIPTS_READY",n)
        finally:
            stop.set();thread.join(timeout=2);gov.release_worker_heavy(pin["idea_key"],token)
            mark("FAMILY_DB_CALLS",db_calls);mark("FAMILY_PROJECTED_JSON_BYTES",db_bytes);mark("FAMILY_HISTORY_GETS",history_calls)
            mark("FAMILY_PAID_ATTEMPTS",paid);mark("FAMILY_PAID_RECEIPTS",received)
    try:
        for n in ORDER: process_family(n)
    finally:
        mark("TOTAL_PAID_ATTEMPTS",total_paid);mark("TOTAL_PAID_RECEIPTS",total_received)
    mark("ALL_AUTHORIZED_SCENES_RECEIPTED")

def selftest():
    assert set(ORDER)==set(PINS)=={"2670"}
    assert PINS["2670"]["missing"]==[2,3,4,5,6] and PAID_LIMIT==4
    assert set(PRIOR_RECEIPTS)=={"2"} and PRIOR_RECEIPTS["2"]["state"]=="received" and len(PINS["2670"]["outputs"])==6
    for n,p in PINS.items():
        assert set(p["missing"]).isdisjoint({x["scene"] for x in p["candidates"]}|set(p["ambiguous"]))
        texts=["scene "+str(x) for x in range(p["scene_count"])]
        ledger=base_ledger(n,p);validate_ledger(ledger,n,p,texts)
        entry={"state":"reserved","text_sha256":sha(texts[p["missing"][0]-1]),"voice":p["voice"],
               "attempt":"0123456789abcde","reserved_at":"2026-12-23T02:00:00Z"}
        try:validate_ledger({**ledger,"scenes":{str(p["missing"][0]):entry}},n,p,texts)
        except RuntimeError as e:assert str(e)=="prior_reserved_attempt_reconcile_no_replay"
        else:raise AssertionError("ambiguous_attempt_replayed")
        try:validate_ledger({**ledger,"scenes":{"1":entry}},n,p,texts)
        except RuntimeError:pass
        else:raise AssertionError("unauthorized_scene_accepted")
    pin=PINS["2670"]
    r={"id":pin["request"],"airtable_record_id":pin["request_key"],"idea_candidate_id":pin["idea"],"promoted_content_item_id":pin["parent"],
       "request_status":"Promoted","master_asset_status":"Ready","output_plan_status":"Ready","variant_status":"Ready",
       "production_job":{"job_id":pin["job"],"step":"escalated","error":"voiceover_claim_or_attempt_reconciliation_required"}}
    p={"id":pin["parent"],"airtable_record_id":pin["key"],"content_number":2670,"content_profile_id":pin["profile"],"production_request_id":pin["request"],
       "voiceover_status":"Ready","content_status":"Ready for Voiceover","extras":{"Voice_ID":pin["voice"]},"profile":{"id":pin["profile"],"voice":pin["voice"]}}
    i={"id":pin["idea"],"airtable_record_id":pin["idea_key"],"content_profile_id":pin["profile"],"status":"Promoted"}
    o=[{"id":oid,"output_number":v["number"],"platform":v["platform"],"studio_output_type":v["kind"],"content_profile_id":pin["profile"],"content_item_id":pin["parent"],
        "output_status":"In Production","review_status":"Pending Review","render_status":v["render"],"publish_status":v["publish"],"auto_publish_enabled":False,"do_not_publish":False}
       for oid,v in pin["outputs"].items()]
    d=[{"id":v["dest"],"platform_output_id":oid,"enabled":True,"content_item_id":pin["parent"],"scheduled_at":v["slot"]} for oid,v in pin["outputs"].items()]
    family_guard(pin,"2670",r,p,i,o,d,[])
    for bad in (lambda:family_guard(pin,"2670",r,p,i,o,d,[{"output_id":o[0]["id"]}]),
                lambda:family_guard(pin,"2670",r,p,dict(i,hold="hold"),o,d,[]),
                lambda:family_guard(pin,"2670",r,p,i,[dict(o[0],production_approved_at="stamp"),*o[1:]],d,[]),
                lambda:family_guard(pin,"2670",r,p,i,o,[dict(d[0],scheduled_at="2027-02-01T00:00:00Z"),*d[1:]],[])):
        try:bad()
        except RuntimeError:pass
        else:raise AssertionError("unsafe_family_accepted")
    assert not exact_history({"history":[],"has_more":False},"scene","voice",1,2)
    try:exact_history({"history":[],"has_more":True},"scene","voice",1,2)
    except RuntimeError:pass
    else:raise AssertionError("incomplete_provider_history_accepted")
    x={"text":"scene","voice_id":"voice","model_id":MODEL,"source":"TTS","date_unix":2,
       "history_item_id":"abcdefghijklmnop","request_id":"ponmlkjihgfedcba"}
    assert len(exact_history({"history":[x],"has_more":False},"scene","voice",1,3))==1
    assert sqlite_busy(sqlite3.OperationalError("database is locked"))
    mark("SELFTEST")

if __name__=="__main__":
    try:selftest() if "--self-test" in sys.argv else main()
    except Exception as exc:
        reason=str(exc);mark("STOP",reason if re.fullmatch(r"[a-z_0-9]+",reason) else type(exc).__name__)
        sys.exit(1)
