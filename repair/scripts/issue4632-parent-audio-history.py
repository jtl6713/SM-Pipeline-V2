"""Exact original parent narration history readback for #4632 (nine outputs).
No synthesis, upload, lifecycle write, claim reset or producer admission.
A history candidate is evidence for reviewed recovery, not a committed receipt.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from datetime import datetime, timezone

PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
RUNNER = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
MODEL = "eleven_multilingual_v2"
TARGETS = {
    2503: ("reczd1uarZikexXAh","recI0HgH0MnbQ6QAc","spj-fdf8828cf953",
           "63c2e81b-0cd1-423d-a033-11366e69bdee",
           "tts-lease:1797300819417:a50e73f8f5d2:8809d29a401b3b36",1),
    2517: ("recVuxNADc4DJ6Zjb","recAPc7latcrSRAI6","spj-9a15d468284b",
           "65e9071a-d2fd-4898-88a4-111bf8a3bfb5",
           "tts-lease:1797390512767:e92b31d29706:adc02407705a08d9",8),
}
ID = re.compile(r"[A-Za-z0-9_-]{8,128}")
MAX_AUDIO = 8*1024*1024

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def emit(obj):
    print("PARENT_AUDIO_4632="+json.dumps(obj,separators=(",",":")),flush=True)

def lease_fingerprint(voice, script):
    return hashlib.sha256((voice.strip()+"\n"+" ".join(script.split())).encode()).hexdigest()[:16]

def lease_window(lease, voice, script):
    match=re.fullmatch(r"tts-lease:(\d+):[a-f0-9]{12}:([a-f0-9]{16})",lease)
    require(match and match[2]==lease_fingerprint(voice,script),"lease_script_or_voice_mismatch")
    start=int(match[1])//1000
    return start,start+1200

def match_history(page, text, voice, start, end):
    require(isinstance(page,dict) and page.get("has_more") is False and isinstance(page.get("history"),list),"history_page_incomplete")
    hits=[r for r in page["history"] if isinstance(r,dict) and r.get("text")==text
          and r.get("voice_id")==voice and r.get("model_id")==MODEL
          and r.get("source")=="TTS" and type(r.get("date_unix")) is int
          and start<=r["date_unix"]<=end]
    require(len(hits)==1,"history_missing" if not hits else "history_ambiguous")
    h=hits[0]
    require(ID.fullmatch(str(h.get("history_item_id") or "")) and ID.fullmatch(str(h.get("request_id") or "")),"history_identity_incomplete")
    return {"history_item_id":h["history_item_id"],"request_id":h["request_id"],
            "date_unix":h["date_unix"],"text_sha256":hashlib.sha256(text.encode()).hexdigest()}

def validate_sequence(rows, count):
    require(len(rows)==count and len({x["history_item_id"] for x in rows})==count
            and len({x["request_id"] for x in rows})==count,"scene_identity_repeated_or_incomplete")
    require(all(a["date_unix"]<=b["date_unix"] for a,b in zip(rows,rows[1:])),"scene_order_unverified")

def mpeg(data):
    return len(data)>=1024 and (data[:3]==b"ID3" or (data[0]==255 and data[1]&224==224))

def selftest():
    voice="voice012345"; text="Original scene."
    lease="tts-lease:1797300819417:aaaaaaaaaaaa:"+lease_fingerprint(voice,text)
    start,end=lease_window(lease,voice,text)
    good={"text":text,"voice_id":voice,"model_id":MODEL,"source":"TTS","date_unix":start+5,
          "history_item_id":"history012345","request_id":"request012345"}
    page={"has_more":False,"history":[good]}
    r=match_history(page,text,voice,start,end);validate_sequence([r],1)
    for bad in ({"has_more":True,"history":[good]},
                {"has_more":False,"history":[good,good]},
                {"has_more":False,"history":[{**good,"date_unix":end+1}]},
                {"has_more":False,"history":[{**good,"voice_id":"different"}]},
                {"has_more":False,"history":[{**good,"text":"different"}]},
                {"has_more":False,"history":[{**good,"request_id":""}]}):
        try:match_history(bad,text,voice,start,end)
        except ValueError:pass
        else:raise AssertionError("unsafe_history_match")
    for rows,n in (([r,r],2),([r],2),([r,{**r,"history_item_id":"different","request_id":"different","date_unix":start}],2)):
        try:validate_sequence(rows,n)
        except ValueError:pass
        else:raise AssertionError("unsafe_scene_sequence")
    try:lease_window(lease,voice,"changed")
    except ValueError:pass
    else:raise AssertionError("changed_script")
    assert mpeg(b"ID3"+b"x"*1024) and not mpeg(b"not audio")
    print("PARENT_AUDIO_4632_FIXTURE=PASS")

def main():
    import requests
    from dotenv import load_dotenv
    require((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False)
    os.environ["PORT"]="3350"
    require(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE,PRODUCTION_REQUESTS_TABLE
    from p2.elevenlabs_client import resolve_content_voice_identity
    from p2.constants import VOICEOVER_DRIVE_FOLDER_ID
    from p2.narration_provenance import timeline_hash
    from studio_produce.timed_script import timed_script_from_request
    from studio_produce.context import read_job
    from render.fields import field_str
    from audio.voiceover_duration import probe_audio_duration_bytes
    from audio.speech_activity import is_quiet_speech
    from integrations.google_drive import GoogleDriveClient
    from supabase_pipeline import studio_write_source
    from config import load_settings
    client=AirtableClient()
    require(studio_write_source(client._settings)=="supabase","canonical_authority")
    api_key=str(load_settings().get("elevenlabs_api_key") or "").strip().strip('"').strip("'")
    require(api_key,"history_credential_unavailable")
    headers={"xi-api-key":api_key,"Accept":"application/json"}
    drive=GoogleDriveClient()
    def json_get(url,params=None):
        with requests.Session() as session:
            session.trust_env=False
            response=session.get(url,headers=headers,params=params,timeout=(5,25),allow_redirects=False)
            require(response.status_code==200,"history_http_"+str(response.status_code))
            return response.json()
    def audio_get(item):
        with requests.Session() as session:
            session.trust_env=False
            with session.get("https://api.elevenlabs.io/v1/history/"+item+"/audio",headers={**headers,"Accept":"audio/mpeg"},stream=True,timeout=(5,30),allow_redirects=False) as response:
                require(response.status_code==200,"history_audio_http_"+str(response.status_code))
                raw=bytearray()
                for chunk in response.iter_content(65536):
                    raw.extend(chunk);require(len(raw)<=MAX_AUDIO,"audio_bound")
        require(mpeg(raw),"history_audio_not_mpeg")
        seconds=probe_audio_duration_bytes(bytes(raw))
        require(seconds>0 and not is_quiet_speech(bytes(raw)),"history_audio_not_audible")
        return {"sha256":hashlib.sha256(raw).hexdigest(),"bytes":len(raw),"seconds":round(seconds,3)}
    def state(n):
        parent_id,request_id,job_id,profile,lease,count=TARGETS[n]
        item=client.get_record(CONTENT_ITEMS_TABLE,parent_id)
        request=client.get_record(PRODUCTION_REQUESTS_TABLE,request_id)
        job=read_job(request)
        require(item.get("id")==parent_id and request.get("id")==request_id and job.get("job_id")==job_id
                and job.get("step")=="escalated" and job.get("error")=="voiceover_claim_or_attempt_reconciliation_required","original_job_changed")
        require(field_str(item,"Content_Status")=="Ready for Voiceover" and field_str(item,"Voiceover_Status")=="Ready"
                and field_str(item,"Voiceover_Normalization_Details")==lease
                and not field_str(item,"Voiceover_URL") and not field_str(item,"Voiceover_Google_Drive_File_ID"),"parent_lease_changed")
        profile_id,voice=resolve_content_voice_identity(item,client=client)
        require(profile_id==profile,"profile_changed")
        script=field_str(item,"Voiceover_Script")
        start,end=lease_window(lease,voice,script)
        timeline=timed_script_from_request(request)
        segments=(timeline or {}).get("segments",[])
        require(len(segments)==count and all(isinstance(s,dict) and not s.get("silent")
            and str(s.get("voiceover_text") or "").strip() for s in segments),"timeline_changed")
        texts=[str(s["voiceover_text"]).strip() for s in segments]
        require(len(set(texts))==count and " ".join(" ".join(texts).split())==" ".join(script.split()),"scene_script_changed")
        require(end<datetime.now(timezone.utc).timestamp(),"lease_still_live")
        return item,request,voice,texts,start,end,timeline_hash(timeline)
    for n in TARGETS:
        out={"content":n,"status":"blocked","provider_writes":0,"production_writes":0}
        try:
            item,request,voice,texts,start,end,timeline=state(n)
            out.update({"lease_start":start,"lease_end":end,"scenes_expected":len(texts),"timeline_sha256":timeline})
            # Service-account search, exact original P2 filename(s) only. A
            # candidate without a receipt remains unverified, not bound.
            names={f"{n}_voice_normalized.mp3",item["id"]+"_voice_normalized.mp3"}
            legacy=field_str(item,"Content_ID")
            if re.fullmatch(r"[A-Za-z0-9_-]{1,40}",legacy):
                names.add(legacy+"_voice_normalized.mp3")
            q="trashed = false and '"+VOICEOVER_DRIVE_FOLDER_ID+"' in parents and ("+" or ".join("name = '"+s+"'" for s in sorted(names))+")"
            try:
                files=drive.list_files(query=q,page_size=10)
                require(len(files)<=8,"drive_candidates_ambiguous")
                out["drive_candidates"]=[{"id":x.get("id"),"bytes":x.get("size"),"created":x.get("createdTime")} for x in files if ID.fullmatch(str(x.get("id") or ""))]
            except Exception:
                out["drive_lookup"]="unverified"
            matches=[];errors=[]
            for i,text in enumerate(texts,1):
                try:
                    page=json_get("https://api.elevenlabs.io/v1/history",{"voice_id":voice,"model_id":MODEL,
                          "source":"TTS","search":text,"date_after_unix":start-1,
                          "date_before_unix":end+1,"page_size":100})
                    h=match_history(page,text,voice,start,end)
                    meta=json_get("https://api.elevenlabs.io/v1/history/"+h["history_item_id"])
                    require(match_history({"has_more":False,"history":[meta]},text,voice,start,end)==h,"history_metadata_changed")
                    matches.append({"scene":i,**h,**audio_get(h["history_item_id"])})
                except (ImportError, AttributeError, NameError, TypeError):
                    raise
                except Exception as exc:
                    why=str(exc)
                    errors.append({"scene":i,"reason":why if re.fullmatch(r"[a-z_0-9]{1,80}",why) else type(exc).__name__})
            out["verified_candidates"]=matches;out["scene_exceptions"]=errors
            if not errors:
                validate_sequence(matches,len(texts))
                latest=state(n)
                require(latest== (item,request,voice,texts,start,end,timeline),"canonical_drift_after_readback")
                out["status"]="complete_history_candidate"
                # Candidate is not a committed P2 receipt; subsequent governed
                # adoption must bind the exact source and retain the old lease.
        except (ImportError, AttributeError, NameError, TypeError):
            raise
        except Exception as exc:
            why=str(exc)
            out["reason"]=why if re.fullmatch(r"[a-z_0-9]{1,80}",why) else type(exc).__name__
        emit(out)
    print("PARENT_AUDIO_4632_COMPLETE=true",flush=True)

if __name__=="__main__":
    if "--self-test" in sys.argv:
        selftest()
    else:
        main()
