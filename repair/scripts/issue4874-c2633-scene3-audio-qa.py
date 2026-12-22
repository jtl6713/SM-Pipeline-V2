"""One-time exact C2633 third-scene original audio ambiguity proof (#4874).
Two PK projections, at most 2 rows and 32 KiB decoded; one complete history
page, 2 exact metadata and 2 audio GETs (4 MiB each). No synthesis, upload,
adoption, resume, changes to approval/scheduling, or service actions.
Candidate classification only; no timeline or production mutation.
"""
import hashlib,json,re,sys,time,math,shutil,subprocess,tempfile
from pathlib import Path
from urllib.parse import unquote
ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
MODEL = "eleven_multilingual_v2"
PINS = json.loads(r'''{"parent":"f53f909a-d8b9-4d4c-a33d-5bada9bc12c7","key":"recy8qdJcYmhcDrXk","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","request":"8922c57b-44c7-4d7a-a580-44f673a45d62","request_key":"recdBT2kI0QudkkrP","lease":"tts-lease:1797958873091:014be78ddca0:ac261cf4760592e3","job":"spj-248d07d9e27f","voice":"hv8WzBOrsvuSUeIQGOCM","notes_md5":"cca95f6e6ab34905d8aaafbf2ff4591e"}''')
PINS={"2633": PINS}
REASON = "voiceover_claim_or_attempt_reconciliation_required"
ID = re.compile(r"[A-Za-z0-9_-]{8,128}")
MAX_DB_BYTES = 512 * 1024
MAX_HISTORY_BYTES = 256 * 1024
MAX_HISTORY_CALLS = 60

def need(ok, reason):
    if not ok:
        raise ValueError(reason)

def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()

def fingerprint(voice, text):
    return sha(voice.strip()+"\n"+" ".join(text.split()))[:16]

def lease_window(lease, voice, script, now):
    m = re.fullmatch(r"tts-lease:(\d+):[a-f0-9]{12}:([a-f0-9]{16})", lease or "")
    need(m and m[2] == fingerprint(voice, script), "lease_script_or_voice_mismatch")
    start = int(m[1]) // 1000
    need(start + 1200 < now, "claim_window_still_open")
    return start, start + 1200

def exact_scenes(notes, script):
    # Mirror only explicit ordinary P2 directives. Unknown/format-specific
    # timelines are not guessed, and plain narration is only metadata proof.
    timed = re.findall(r"(?mi)^\[timed-script\][ \t]+([^\r\n]+)", notes)
    board = re.findall(r"(?m)^\[story-first-production\.1\][ \t]+([^\r\n]+)", notes)
    need(len(timed)<=1 and len(board)<=1, "ambiguous_timeline")
    if timed:
        raw = json.loads(unquote(timed[0]))
        segs = raw.get("segments")
        need(raw.get("mode") == "timed_script" and isinstance(segs,list) and 1<=len(segs)<=20, "timed_script_invalid")
        need(all(isinstance(s,dict) and s.get("index")==i for i,s in enumerate(segs,1)), "scene_order_invalid")
        texts = [str(s.get("voiceover_text") or "").strip() for s in segs if not s.get("silent")]
        kind = "timed"
    elif board:
        raw = json.loads(unquote(board[0]))
        segs = raw.get("scenes")
        need(raw.get("schema")=="story-first-production.1" and isinstance(segs,list) and 1<=len(segs)<=20, "storyboard_invalid")
        need(all(isinstance(s,dict) and not s.get("voiceover_instagram") and not s.get("music_only_last_seconds") for s in segs), "storyboard_special_format")
        texts = [str(s.get("voiceover") or "").strip() for s in segs if str(s.get("voiceover") or "").strip()]
        kind = "storyboard"
    else:
        need("[timed-script]" not in notes.lower() and "[story-first-production.1]" not in notes, "malformed_timeline")
        texts,kind = [script.strip()],"plain"
    need(1<=len(texts)<=20 and all(texts) and len(set(texts))==len(texts), "scene_text_ambiguous")
    need(" ".join(" ".join(texts).split()) == " ".join(script.split()), "scene_script_mismatch")
    return texts,kind


def verify_scope(n, p, r):
    pin=PINS[str(n)]
    profile=p.get("profile") or {}
    need(p.get("id")==pin["parent"] and p.get("airtable_record_id")==pin["key"] and p.get("content_number")==int(n)
         and p.get("content_profile_id")==pin["profile"] and p.get("production_request_id")==pin["request"]
         and profile.get("id")==pin["profile"] and profile.get("voice")==pin["voice"]
         and p.get("voice")==pin["voice"] and p.get("content_status")=="Ready for Voiceover"
         and p.get("voiceover_status")=="Ready" and p.get("details")==pin["lease"]
         and not p.get("url") and not p.get("drive") and not p.get("test"),"parent_scope_changed")
    need(r.get("id")==pin["request"] and r.get("airtable_record_id")==pin["request_key"]
         and r.get("promoted_content_item_id")==pin["parent"] and r.get("request_status")=="Promoted"
         and r.get("job_id")==pin["job"] and r.get("job_step") in ("blocked","escalated") and r.get("job_error")==REASON
         and not r.get("producer_lease"),"request_scope_changed")
    notes=r.get("production_notes")
    need(isinstance(notes,str) and hashlib.md5(notes.encode()).hexdigest()==pin["notes_md5"],"notes_revision_changed")
    script=p.get("script")
    need(isinstance(script,str) and script.strip(),"script_missing")
    start,end=lease_window(pin["lease"],pin["voice"],script,time.time())
    texts,kind=exact_scenes(notes,script)
    return pin,texts,kind,start,end,sha(script)


def mpeg(b):
    return len(b)>=1024 and (b[:3]==b"ID3" or b[0]==255 and b[1]&224==224)
def peak_db(log):
    x=re.findall(r"max_volume:\s*(-?[0-9.]+)\s*dB",log,re.I)
    return float(x[-1]) if x else None

SCRIPT_SHA="6c10b7080f77a9ad38c08503cdf7d25c665643a6fdbcce2a6effb269b3dbc5b5"
PREVIOUS_SCENE=1797958882
NEXT_SCENE=1797958893
MAX_DB_BYTES=32*1024

def pair_candidates(page, text, voice, start, end, previous, following):
    need(isinstance(page,dict) and page.get("has_more") is False and isinstance(page.get("history"),list),"history_page_incomplete")
    hits=[r for r in page["history"] if isinstance(r,dict) and r.get("text")==text
          and r.get("voice_id")==voice and r.get("model_id")==MODEL and r.get("source")=="TTS"
          and type(r.get("date_unix")) is int and start<=r["date_unix"]<=end]
    need(len(hits)==2,"expected_two_exact_receipts")
    hits.sort(key=lambda r:r["date_unix"])
    need(previous<=hits[0]["date_unix"]<hits[1]["date_unix"]<=following,"receipt_sequence_unverified")
    for key in ("history_item_id","request_id"):
        need(all(ID.fullmatch(str(r.get(key) or "")) for r in hits) and len({r[key] for r in hits})==2,"receipt_identity_unverified")
    return [{k:r[k] for k in ("history_item_id","request_id","date_unix")} for r in hits]

def classification(rows):
    # Deliberately conservative technical evidence; never choose two audible
    # recordings or merely the newer attempt. A later adoption must still use
    # the canonical P2 speech-activity and narration-provenance validation.
    need(len(rows)==2 and all(math.isfinite(x["peak_db"]) for x in rows),"invalid_audio_evidence")
    return "quiet_first_audible_second_candidate" if rows[0]["peak_db"]<=-50 and rows[1]["peak_db"]>=-18 else "ambiguous_keep_fenced"

def selftest():
    voice="voice1234"; txt="Scene three."
    row=dict(text=txt,voice_id=voice,model_id=MODEL,source="TTS",date_unix=12,history_item_id="history012",request_id="request012")
    second=dict(row,date_unix=13,history_item_id="history013",request_id="request013")
    page={"has_more":False,"history":[second,row]}
    assert pair_candidates(page,txt,voice,10,20,11,14)[0]["date_unix"]==12
    for bad in (dict(page,has_more=True),dict(page,history=[row]),dict(page,history=[row,row]),dict(page,history=[row,dict(second,date_unix=15)])):
        try:pair_candidates(bad,txt,voice,10,20,11,14)
        except ValueError:pass
        else:raise AssertionError("unsafe_history_accepted")
    assert classification([{"peak_db":-60},{"peak_db":-4}])=="quiet_first_audible_second_candidate"
    for a,b in ((-5,-4),(-60,-40),(-20,-3),(-4,-60)):
        assert classification([{"peak_db":a},{"peak_db":b}])=="ambiguous_keep_fenced"
    assert mpeg(b"ID3"+b"a"*1024) and not mpeg(b"not_audio")
    assert peak_db("max_volume: -6.2 dB")==-6.2 and peak_db("no probe") is None
    assert list(PINS)==["2633"]
    print("C2633_SCENE3_SELFTEST=PASS")

def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(ROOT/".env")
    need(str(env.get("SUPABASE_URL") or "").strip().rstrip("/")==PROJECT,"canonical_authority_unverified")
    sbkey=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    api=str(env.get("ELEVENLABS_API_KEY") or "").strip().strip('"').strip("'")
    need(sbkey and api,"credential_unavailable")
    ffmpeg=str(env.get("FFMPEG_PATH") or shutil.which("ffmpeg") or "").strip()
    ffprobe=str(env.get("FFPROBE_PATH") or (Path(ffmpeg).with_name("ffprobe.exe") if ffmpeg and Path(ffmpeg).with_name("ffprobe.exe").exists() else shutil.which("ffprobe")) or "").strip()
    need(ffmpeg and ffprobe,"audio_tools_unavailable")
    session=requests.Session();session.trust_env=False
    db_calls=db_bytes=hist_calls=audio_bytes=0
    pin=PINS["2633"]
    def limited_get(url,params,headers,bound,raw_only=False):
        with session.get(url,params=params,headers=headers,timeout=(5,25),stream=True,allow_redirects=False) as res:
            need(res.status_code==200,"http_"+str(res.status_code))
            raw=bytearray()
            for chunk in res.iter_content(16384):
                need(len(raw)+len(chunk)<=bound,"response_bound")
                raw.extend(chunk)
            return (bytes(raw) if raw_only else json.loads(raw)),len(raw)
    def db(table,ident,select):
        nonlocal db_calls,db_bytes
        need((table,ident) in (("content_items",pin["parent"]),("production_requests",pin["request"])) and db_calls<2,"db_scope")
        db_calls+=1
        rows,size=limited_get(PROJECT+"/rest/v1/"+table,{"id":"eq."+ident,"select":select,"limit":1},
            {"apikey":sbkey,"Authorization":"Bearer "+sbkey,"Accept":"application/json"},MAX_DB_BYTES-db_bytes)
        db_bytes+=size
        need(isinstance(rows,list) and len(rows)==1 and rows[0]["id"]==ident,"canonical_identity_unverified")
        return rows[0]
    p=db("content_items",pin["parent"],"id,airtable_record_id,content_number,content_profile_id,production_request_id,content_status,voiceover_status,details:extras->>Voiceover_Normalization_Details,script:extras->>Voiceover_Script,voice:extras->>Voice_ID,url:extras->>Voiceover_URL,drive:extras->>Voiceover_Google_Drive_File_ID,test:extras->>Test_Run_ID,profile:content_profiles!content_items_content_profile_id_fkey(id,voice:platform_setup->>Default_Narration_Voice_ID)")
    r=db("production_requests",pin["request"],"id,airtable_record_id,promoted_content_item_id,request_status,production_notes,job_id:production_job->>job_id,job_step:production_job->>step,job_error:production_job->>error,producer_lease:production_job->>lease_token")
    _,texts,kind,start,end,script_sha=verify_scope(2633,p,r)
    need(len(texts)==9 and kind=="timed" and script_sha==SCRIPT_SHA,"scene_scope_changed")
    text=texts[2]
    def history(suffix,params=None,audio=False):
        nonlocal hist_calls,audio_bytes
        need(hist_calls<5,"history_budget")
        hist_calls+=1
        value,size=limited_get("https://api.elevenlabs.io/v1/history"+suffix,params,
            {"xi-api-key":api,"Accept":"audio/mpeg" if audio else "application/json"},4*1024*1024 if audio else MAX_HISTORY_BYTES,audio)
        if audio:audio_bytes+=size
        need(audio_bytes<=8*1024*1024,"audio_total_bound")
        return value
    page=history("",{"voice_id":pin["voice"],"model_id":MODEL,"source":"TTS","search":text,"date_after_unix":start-1,"date_before_unix":end+1,"page_size":100})
    candidates=pair_candidates(page,text,pin["voice"],start,end,PREVIOUS_SCENE,NEXT_SCENE)
    out=[]
    with tempfile.TemporaryDirectory(prefix="sm4874-c2633-scene3-") as d:
        for i,hit in enumerate(candidates,1):
            ident=hit["history_item_id"]
            h=history("/"+ident)
            need(isinstance(h,dict) and all(h.get(k)==v for k,v in hit.items()) and h.get("text")==text and h.get("voice_id")==pin["voice"] and h.get("source")=="TTS" and h.get("model_id")==MODEL,"independent_metadata_mismatch")
            data=history("/"+ident+"/audio",audio=True)
            need(mpeg(data),"audio_format")
            f=Path(d)/f"candidate-{i}.mp3";f.write_bytes(data)
            duration=subprocess.run([ffprobe,"-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",str(f)],capture_output=True,text=True,timeout=20)
            need(duration.returncode==0,"duration_decode_failed")
            seconds=float(duration.stdout.strip())
            need(math.isfinite(seconds) and 1<=seconds<=20,"scene_duration_outside_bound")
            level=subprocess.run([ffmpeg,"-hide_banner","-nostats","-threads","1","-i",str(f),"-vn","-af","volumedetect","-f","null","-"],capture_output=True,text=True,timeout=30)
            peak=peak_db(level.stderr)
            need(level.returncode==0 and peak is not None and math.isfinite(peak),"audio_decode_failed")
            proof={**hit,"audio_sha256":hashlib.sha256(data).hexdigest(),"text_sha256":sha(text),"order":i,"bytes":len(data),"seconds":round(seconds,3),"peak_db":peak}
            out.append(proof)
            print("C2633_SCENE3_AUDIO="+json.dumps(proof,separators=(",",":")),flush=True)
    result={"classification":classification(out),"supabase_calls":db_calls,"supabase_rows":2,"supabase_decoded_bytes":db_bytes,"history_gets":hist_calls,"audio_bytes":audio_bytes,"synthesis":0,"production_writes":0}
    print("C2633_SCENE3_RESULT="+json.dumps(result,separators=(",",":")),flush=True)

if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc)
            print("C2633_SCENE3_STOP="+(reason if re.fullmatch(r"[a-z_0-9]{1,80}",reason) else type(exc).__name__),flush=True)
            sys.exit(1)
