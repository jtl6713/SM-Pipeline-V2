"""Exact C2837 original paid narration and measured-timeline staging, #4874.
The immutable history receipt is from protected run 52555231164.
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

EVIDENCE = json.loads(r'''{"content":2837,"state":"candidate_election_verified","scenes":10,"lease_sha256":"359edc99a99339801f542c9a999b83208c47e21b5d017ace6364ef4b19f5d93f","timeline_sha256":"20b2c4b9ee8fea74e19205aed39b4c1534baac6b24a1752956fc8ff938c20180","script_sha256":"552070c93e58be256750b9be40ed115bb4747b6e9ae5ae7e607a480fd9e9b688","claim_window":[1798519267,1798520467],"receipts":[{"history_item_id":"zW8jM06XYUS2RUSiwXIE","request_id":"rXdTcp0XC5cnkPNpLoCH","date_unix":1798519277,"sha256":"b08dd261c533af40082b92955607732d4eb6f6ef6f1c0e525731dc7ac015e8ab","bytes":61657,"peak_db":-7.3,"seconds":2.74},{"history_item_id":"1DblOY3PkLgeU4ZCrCxs","request_id":"blqPZ9IG5IOJG6envTyU","date_unix":1798519284,"sha256":"d2067786ae3910107630db930782908d474cde5fb90d5321094411893e4874a2","bytes":54970,"peak_db":-15.6,"seconds":2.322},{"history_item_id":"2rpFBI6DS1YqMqNQNhSG","request_id":"wAhFo8kbVAiL4BmrPvVg","date_unix":1798519287,"sha256":"11c8dddadcdb58c23ba8d20967aee05e83cc1745d72edb3c9997b96880587c56","bytes":49954,"peak_db":-19.2,"seconds":1.997},{"history_item_id":"F9hoqLnZlsZFqVRm4P9U","request_id":"LtA0vg8q9ftwn9VDvVX1","date_unix":1798519295,"sha256":"8d6474f81a25f152759d5ddab792b9c3bc9b88950963857ca6f6f1b342abe87b","bytes":49118,"peak_db":-16.1,"seconds":1.95},{"history_item_id":"i5V92CxobmyvsUGMN1gs","request_id":"tYkGsCMUNqMJz0GwA2eM","date_unix":1798519301,"sha256":"28c40d9a1c20e217238b9fdd2932a04c781e8301663a7584457b3b7fdce5c974","bytes":71270,"peak_db":-18.8,"seconds":3.344},{"history_item_id":"RKtFHdAOeDr3URedih9y","request_id":"QVnXdBDWpHQYo9fUO4iB","date_unix":1798519306,"sha256":"6603a7093f4826d5ce39c2116265c13675d2f5b10e26f68f99f4c8da6de3020d","bytes":64165,"peak_db":-15.1,"seconds":2.879},{"history_item_id":"8Xdh4yC19G82LBAH12UB","request_id":"cguPQXD33YnVz9WvztMC","date_unix":1798519310,"sha256":"d50f56087993e9c3572fadcd1ebad3bb191bf881244752b82ae84c242e9a87e0","bytes":61657,"peak_db":-17.6,"seconds":2.74},{"history_item_id":"X3kGLNqF1EcjNpDXT9oX","request_id":"SYomHB3ynmgYIuYCy1eX","date_unix":1798519316,"sha256":"7d471310ed63d68f4946c9f053b1c2be926471552565f7fe0ed6980d3bd193eb","bytes":52044,"peak_db":-16.6,"seconds":2.136},{"history_item_id":"f3raDfdR01fvo1gGPCsO","request_id":"UcUX7K3Ud3r3T7KkF1wg","date_unix":1798519319,"sha256":"f4f0e1de66f1aba12afee34f807fc94f042213e8171b1a97d13b5393372dd3f2","bytes":44103,"peak_db":-18,"seconds":1.625},{"history_item_id":"5l1hOl5rwlwTUK71zIDo","request_id":"mBqkkxfr2qtHNb88kBix","date_unix":1798519327,"sha256":"97bf35d39f502e5268c1212d7d655396b6e4f02c4039bb6849cf264bde9716b4","bytes":57896,"peak_db":-17.8,"seconds":2.508}],"groups":[[{"history_item_id":"vZfjUUPxCsZZTk2pEz7d","request_id":"LQBYyLdW93rhcAadSwx4","date_unix":1798519272},{"history_item_id":"IMo6NPuRaPo7gJeErY2v","request_id":"Cu1LHROF137xisH8hj9z","date_unix":1798519275},{"history_item_id":"zW8jM06XYUS2RUSiwXIE","request_id":"rXdTcp0XC5cnkPNpLoCH","date_unix":1798519277}],[{"history_item_id":"PBMOz6ZZ0CczhYDaf7dZ","request_id":"S9yaIOYxPTxSWvASw7W5","date_unix":1798519281},{"history_item_id":"1DblOY3PkLgeU4ZCrCxs","request_id":"blqPZ9IG5IOJG6envTyU","date_unix":1798519284}],[{"history_item_id":"2rpFBI6DS1YqMqNQNhSG","request_id":"wAhFo8kbVAiL4BmrPvVg","date_unix":1798519287},{"history_item_id":"JLnOPMklvzJsq9L22leV","request_id":"KA7ETNWsgG9WY72qPvDH","date_unix":1798519289},{"history_item_id":"7KTRYfwXe5m2CHcRV7Jz","request_id":"RKZnBSgOzyc5GngKTUvv","date_unix":1798519292}],[{"history_item_id":"F9hoqLnZlsZFqVRm4P9U","request_id":"LtA0vg8q9ftwn9VDvVX1","date_unix":1798519295}],[{"history_item_id":"a4lpZjBJazlIzG8HzXR4","request_id":"WS4XxJUTjWsOZREz2xKa","date_unix":1798519298},{"history_item_id":"i5V92CxobmyvsUGMN1gs","request_id":"tYkGsCMUNqMJz0GwA2eM","date_unix":1798519301},{"history_item_id":"g65l7cNdAevx8RT40Gg0","request_id":"sFHIwvGNZy6MW2Sysg74","date_unix":1798519303}],[{"history_item_id":"RKtFHdAOeDr3URedih9y","request_id":"QVnXdBDWpHQYo9fUO4iB","date_unix":1798519306}],[{"history_item_id":"8Xdh4yC19G82LBAH12UB","request_id":"cguPQXD33YnVz9WvztMC","date_unix":1798519310}],[{"history_item_id":"fPR0RkaHLpbiVxH9J9WM","request_id":"YFeZBvQX51B45tas44Zb","date_unix":1798519314},{"history_item_id":"X3kGLNqF1EcjNpDXT9oX","request_id":"SYomHB3ynmgYIuYCy1eX","date_unix":1798519316}],[{"history_item_id":"f3raDfdR01fvo1gGPCsO","request_id":"UcUX7K3Ud3r3T7KkF1wg","date_unix":1798519319}],[{"history_item_id":"jT4KeT0L0vAFIDhQtWMo","request_id":"cuJtHzJB1SwkXYFIqszw","date_unix":1798519322},{"history_item_id":"Qzc9Ex0qDHkWcsPKYasV","request_id":"yw7iaRujo6JIZCUQoL9g","date_unix":1798519324},{"history_item_id":"5l1hOl5rwlwTUK71zIDo","request_id":"mBqkkxfr2qtHNb88kBix","date_unix":1798519327}]]}''')
PARENT="75070cfd-4eb8-4744-bfa0-4dc8e817b531"
PARENT_REC="recRiGMF7I5W48ofR"
REQUEST="86c477d7-02d1-40f0-afbe-b6db389b997e"
REQUEST_REC="recDjBvHsjWvnDhkx"
IDEA="70869994-66d2-4075-a0fd-13f5942f32f9"
IDEA_REC="receXw9ANdvNpEuDa"
PROFILE="3d0d5221-9e53-4513-972c-67b70963a97d"
VOICE="xVQH621DS3eyBYrseRt5"
JOB="spj-cf939221b517"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
MODEL="eleven_multilingual_v2"
OUTPUTS=json.loads(r'''{"7098782b-fdf9-4802-98df-a8a15689df56":[14889,"TikTok","Video Draft"],"3b787651-b8f3-4a16-8b54-e7182a23c4aa":[14890,"YouTube","Short"],"76a7a303-1a54-435d-963e-53636041de9b":[14891,"Instagram","Reel"],"bc500ea1-543d-4f95-92e3-39f0e1d17b50":[14892,"Facebook","Reel"],"609f8fee-b68f-4585-8aa6-45cd61c93411":[14893,"Instagram","Story"],"6eb4a066-99fc-437d-a70d-d8c436567f72":[14894,"Facebook","Story"]}''')
SLOTS=json.loads(r'''{"7098782b-fdf9-4802-98df-a8a15689df56":"2027-01-04T14:30:00Z","3b787651-b8f3-4a16-8b54-e7182a23c4aa":"2027-01-09T14:30:00Z","76a7a303-1a54-435d-963e-53636041de9b":null,"bc500ea1-543d-4f95-92e3-39f0e1d17b50":"2027-01-26T16:00:00Z","609f8fee-b68f-4585-8aa6-45cd61c93411":"2027-01-26T16:10:00Z","6eb4a066-99fc-437d-a70d-d8c436567f72":"2027-01-26T16:10:00Z"}''')
START,END=EVIDENCE["claim_window"]

def need(condition,reason):
    if not condition: raise RuntimeError(reason)

def sha(data): return hashlib.sha256(data).hexdigest()
def text_sha(text): return sha(text.encode())
def stamp(): return datetime.now(timezone.utc).isoformat()
def mark(key,value="PASS"): print("NARRATION2837_"+key+"="+str(value),flush=True)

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
    need(len(texts)==len(set(texts))==len(EVIDENCE["receipts"])==10,"scene_count_or_reuse")
    results=[]
    for text,expected,group in zip(texts,EVIDENCE["receipts"],EVIDENCE["groups"]):
        candidates={}
        for r in rows:
            if (r.get("text")==text and r.get("voice_id")==VOICE and r.get("model_id")==MODEL
                    and r.get("source")=="TTS" and type(r.get("date_unix")) is int and START<=r["date_unix"]<=END):
                ident=r.get("history_item_id")
                need(isinstance(ident,str) and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",ident),"history_id_invalid")
                need(ident not in candidates or candidates[ident]==r,"history_identity_conflict")
                candidates[ident]=r
        need(set(candidates)=={x["history_item_id"] for x in group},"provider_history_changed")
        need(all(all(candidates[x["history_item_id"]].get(k)==v for k,v in x.items()) for x in group),"provider_attempt_changed")
        r=candidates[expected["history_item_id"]]
        need(all(r.get(k)==expected[k] for k in ("history_item_id","request_id","date_unix"))
             and r.get("content_type")=="audio/mpeg","provider_identity_changed")
        results.append(expected)
    return results

STAGE_KEY="studio_c2837_measured_narration_recovery_v1"

def measured_windows(measured,seconds,scenes,levels):
    # Independent raw-scene decode total was 24.241s. Allow normalizer/container
    # differences but never silently attach unrelated or implausibly long audio.
    need(math.isfinite(measured) and abs(measured-24.241)<=2.0 and len(seconds)==len(scenes)==len(levels)==10
         and all(math.isfinite(x) for x in levels) and max(levels)-min(levels)<=6
         and all(math.isfinite(x) and x>0 for x in seconds),"audio_quality_invalid")
    need(abs(measured-sum(seconds))<=1.0,"concat_duration_drift")
    scale=measured/sum(seconds)
    scaled=[max(1.0,x*scale) for x in seconds]
    scaled[-1]=max(1.0,scaled[-1]+measured-sum(scaled))
    need(abs(sum(scaled)-measured)<0.15,"measured_window_drift")
    return scaled

def balance_gain_plan(levels,peaks):
    need(len(levels)==len(peaks)>0 and all(math.isfinite(x) for x in levels+peaks),"scene_metric_invalid")
    if max(levels)-min(levels)<=6: return [0.0]*len(levels)
    # Find a common integrated level inside each scene's safe peak and gain
    # envelope. Leave headroom for MP3 recoding and final whole-track normalization.
    lo=max(l+max(-14.0,-16.5-p) for l,p in zip(levels,peaks))
    hi=min(l+min(14.0,-2.0-p) for l,p in zip(levels,peaks))
    need(lo<=hi,"scene_gain_no_safe_intersection")
    target=min(hi,max(lo,-16.0))
    return [target-l for l in levels]

def independent_loudness(raw):
    import subprocess
    from audio.leading_silence import ffmpeg_bin
    r=subprocess.run([ffmpeg_bin(),"-hide_banner","-i","pipe:0","-af","ebur128=peak=true",
        "-f","null","-"],input=raw,capture_output=True,timeout=45,check=True)
    summary=r.stderr.decode("utf-8","replace").rsplit("Summary:",1)[-1]
    level=re.search(r"(?m)^\s*I:\s*(-?\d+(?:\.\d+)?) LUFS",summary)
    peak=re.search(r"(?m)^\s*Peak:\s*(-?\d+(?:\.\d+)?) dBFS",summary)
    need(level is not None and peak is not None,"independent_loudness_unavailable")
    return float(level.group(1)),float(peak.group(1))

def balance_original_scenes(parts):
    import subprocess
    from audio.leading_silence import ffmpeg_bin
    from audio.speech_activity import probe_max_volume_db
    from audio.voiceover_duration import probe_audio_duration_bytes
    measured=[independent_loudness(part) for part in parts]
    gains=balance_gain_plan([m[0] for m in measured],[m[1] for m in measured])
    result=[]; levels=[]; seconds=[]
    for part,gain in zip(parts,gains):
        if abs(gain)>=0.05:
            cmd=[ffmpeg_bin(),"-hide_banner","-loglevel","error","-i","pipe:0","-af",
                 f"volume={gain:.3f}dB","-codec:a","libmp3lame","-b:a","192k","-f","mp3","pipe:1"]
            out=subprocess.run(cmd,input=part,capture_output=True,timeout=45,check=True).stdout
        else: out=part
        level,peak=independent_loudness(out)
        sample_peak=probe_max_volume_db(out)
        duration=probe_audio_duration_bytes(out)
        need(out and len(out)<=2*1024*1024 and peak<=-1.0 and sample_peak is not None and sample_peak>=-18.0
            and abs(duration-probe_audio_duration_bytes(part))<0.15,"balanced_scene_quality_failed")
        result.append(out);levels.append(level);seconds.append(duration)
    need(max(levels)-min(levels)<=6,"balanced_scene_loudness_spread")
    return result,levels,seconds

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
        need(x.get("enabled") is True and x.get("content_item_id")==PARENT,"destination_scope_changed")
        expected=SLOTS[x["platform_output_id"]]
        if expected is None:
            need(planned is None,"destination_plan_slot_changed")
        else:
            need(isinstance(planned,str),"destination_plan_slot_changed")
            planned_time=datetime.fromisoformat(planned.replace("Z","+00:00"))
            expected_time=datetime.fromisoformat(expected.replace("Z","+00:00"))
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
    from audio.speech_activity import is_quiet_speech,probe_max_volume_db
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
             and p["airtable_record_id"]==PARENT_REC and p["production_request_id"]==REQUEST and p["content_number"]==2837 and p["content_profile_id"]==PROFILE
             and i["airtable_record_id"]==IDEA_REC and i["status"]=="Promoted" and i["content_profile_id"]==PROFILE and not i["hold"],"owner_changed")
        need(p["voiceover_status"]=="Ready" and not any(e.get(k) for k in ("Voiceover_URL","Voiceover_Google_Drive_File_ID","Test_Run_ID","Studio_Hold_At","Do_Not_Publish"))
             and e.get("Voice_ID")==VOICE and not e.get(STAGE_KEY),"audio_scope_changed")
        script=e.get("Voiceover_Script") or ""
        lease=e.get("Voiceover_Normalization_Details") or ""
        source_identity(r["production_notes"],script,lease)
        need(datetime.now(timezone.utc).timestamp()>END and script_fingerprint(VOICE,script)==lease.split(":")[-1],"lease_changed")
        t=timed_script_from_request({"fields":{"Production_Notes":r["production_notes"]}})
        scenes=t.get("segments") if t else []
        need(len(scenes)==10 and all(not s.get("silent") and s.get("voiceover_text") and s.get("asset_id") for s in scenes)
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
            need(len(audio)==ev["bytes"] and sha(audio)==ev["sha256"] and probe_max_volume_db(audio)==ev["peak_db"]
                 and abs(probe_audio_duration_bytes(audio)-ev["seconds"])<0.01,"original_audio_hash_or_speech_mismatch")
            cached[text]=audio
            receipts.append({"provider":"elevenlabs","requested_voice_id":VOICE,"history_item_id":ev["history_item_id"],
                             "request_id":ev["request_id"],"audio_sha256":ev["sha256"],"date_unix":ev["date_unix"],"recovered_from_history":True})
        mark("ORIGINAL_SCENES",len(receipts))
        normalizer=pipeline_settings(client).get(PIPELINE_SETTING_NORMALIZER_URL)
        need(bool(normalizer),"normalizer_unavailable")
        levels=[]; normalized_parts=[]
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
            normalized_parts.append(data)
            peak=probe_max_volume_db(data)
            need(peak is not None and peak>=-18.0 and peak<=0 and not is_quiet_speech(data),"normalized_scene_speech_floor")
            mark("SCENE_"+str(index)+"_NORMALIZED")
            return data
        mark("STAGE","normalization")
        raw,_,seconds=synthesize_timed_script_voiceover(t,voice_id=VOICE,synthesize=original,normalize_segment=normalize_scene,quiet_tts_attempts=1)
        mark("INITIAL_LU_SPREAD_TENTHS",round((max(levels)-min(levels))*10))
        from audio.concat_mp3 import concat_mp3_bytes
        balanced,levels,seconds=balance_original_scenes(normalized_parts)
        mark("BALANCED_LU_SPREAD_TENTHS",round((max(levels)-min(levels))*10))
        raw=concat_mp3_bytes(balanced)
        payload,audio=normalize_voiceover(raw,filename=f"{content_id}_voice.mp3",normalizer_base_url=normalizer)
        measured=probe_audio_duration_bytes(audio)
        need(measured>=MIN_VOICEOVER_SECONDS,"voice_duration_below_floor")
        mark("NORMALIZED_MILLISECONDS",round(measured*1000))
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
        names=sorted({repair_name,f"{content_id}_voice_normalized.mp3",PARENT_REC+"_voice_normalized.mp3","2837_voice_normalized.mp3"})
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
        details=encode_receipt(normalization_details(payload)+" | recovered original 10 paid scenes, measured timeline #4874",identity,file_id=fid,url=url,audio=audio,
                               generated_at=moment,attempt=lease,provider_receipts=receipts)
        need(receipt_matches(read_receipt(details),identity,file_id=fid,url=url,audio=actual),"receipt_unverified")
        stage={
            "schema":1,"state":"staged","producer_job":JOB,"parent_id":PARENT,"request_id":REQUEST,"idea_id":IDEA,"profile_id":PROFILE,
            "original_lease":lease,"original_notes_sha256":text_sha(r["production_notes"]),"source_script_sha256":text_sha(script),
            "request_revision":r["updated_at"],"parent_revision":p["updated_at"],"idea_revision":i["updated_at"],
            "stage_revision":moment,"new_notes":new_notes,"new_notes_sha256":text_sha(new_notes),
            "new_timeline_sha256":identity["timeline_sha256"],"audio_sha256":digest,"audio_bytes":len(audio),
            "original_provider_receipts":receipts,"duration_seconds":round(measured,3),"timeline_seconds":round(float(final_timeline["duration_seconds"]),3),
            "scene_count":10,"scene_identity_sha256":text_sha(json.dumps(scene_identity(t),separators=(",",":"),ensure_ascii=False)),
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
    assert balance_gain_plan([-16.,-16.],[-3.,-4.])==[0.0,0.0]
    gains=balance_gain_plan([-25.,-13.],[-15.,-2.])
    assert abs((-25+gains[0])-(-13+gains[1]))<1e-9
    try: balance_gain_plan([-60.,-5.],[-25.,-1.])
    except RuntimeError: pass
    else: raise AssertionError("unsafe gain intersection accepted")
    texts=["scene "+str(i) for i in range(10)]
    rows=[{**r,"text":text,"voice_id":VOICE,"model_id":MODEL,"source":"TTS","content_type":"audio/mpeg"}
          for group,text in zip(EVIDENCE["groups"],texts) for r in group]
    assert verify_history(rows,texts)==EVIDENCE["receipts"]
    assert abs(sum(measured_windows(24.2,[24.2 /10]*10,[{"duration_seconds":4}]*10,[-16]*10))-24.2)<0.01
    old="prefix\n[timed-script] {\"mode\":\"timed_script\"}; keep=yes\nother"
    assert replace_timed_notes(old,{"mode":"timed_script","x":1})=="prefix\n[timed-script] {\"mode\":\"timed_script\",\"x\":1}; keep=yes\nother"
    for invalid in (lambda:verify_history(rows[:-1],texts),lambda:verify_history([*rows,{**rows[0],"history_item_id":"duplicate000"}],texts),
                    lambda:measured_windows(40,[5]*10,[{"duration_seconds":4}]*10,[-16]*10),
                    lambda:measured_windows(24.2,[24.2 /10]*10,[{"duration_seconds":5}]*10,[-16]*9+[-30]),lambda:destinations_ok([],[],[])):
        try: invalid()
        except RuntimeError: pass
        else: raise AssertionError("unsafe restoration accepted")
    out=[{"id":ident,"output_number":v[0],"platform":v[1],"studio_output_type":v[2],"content_profile_id":PROFILE,
          "output_status":"In Production","review_status":"Pending Review","auto_publish_enabled":False,"do_not_publish":False,"render_status":None}
         for ident,v in OUTPUTS.items()]
    dest=[{"platform_output_id":ident,"enabled":True,"content_item_id":PARENT,"scheduled_at":slot} for ident,slot in SLOTS.items()]
    fixture_now=datetime(2026,12,29,tzinfo=timezone.utc)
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
