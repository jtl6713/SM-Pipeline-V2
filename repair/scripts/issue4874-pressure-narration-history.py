"""#4874: metadata-only original narration attempt reconciliation for five pressure families.
One exact parent/profile projection and one reciprocal-request projection, each at most five
rows, <=512 KiB combined. ElevenLabs GET only, exact voice/text/claim window, one page
per spoken scene (max 60 total). No audio transfer, Drive writes, synthesis, lease reset,
producer admission, renderer action, approval or scheduling. A candidate is not recovery.
"""
import hashlib
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
MODEL = "eleven_multilingual_v2"
PINS = json.loads(r'''{"2588":{"parent":"4966fc08-9642-4484-b297-2f9c5eb678d2","key":"recmmU904TYwB02zn","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","request":"a8d40e3a-94a4-4625-8a6f-ccd060b8f858","request_key":"recC1pEFDE89XCu5f","lease":"tts-lease:1797800557341:06900f0ad47d:64f635f2cbeb0f4e","job":"spj-a2841f6bc91b","voice":"hv8WzBOrsvuSUeIQGOCM","notes_md5":"e7b0e747ba40aa6107708040a87c008d"},"2633":{"parent":"f53f909a-d8b9-4d4c-a33d-5bada9bc12c7","key":"recy8qdJcYmhcDrXk","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","request":"8922c57b-44c7-4d7a-a580-44f673a45d62","request_key":"recdBT2kI0QudkkrP","lease":"tts-lease:1797958873091:014be78ddca0:ac261cf4760592e3","job":"spj-248d07d9e27f","voice":"hv8WzBOrsvuSUeIQGOCM","notes_md5":"cca95f6e6ab34905d8aaafbf2ff4591e"},"2634":{"parent":"15159814-d6fb-46b7-b25e-c2f578fe406e","key":"rec4dZ5RhKyKMtAzR","profile":"3d0d5221-9e53-4513-972c-67b70963a97d","request":"1d3fa27e-0f4c-4316-8881-40ed58a4b205","request_key":"recMOFlzp8wOeOSjj","lease":"tts-lease:1797958931202:6c1c4f7215b0:f4bbda6a669e36ed","job":"spj-8c0d46970cf1","voice":"xVQH621DS3eyBYrseRt5","notes_md5":"712e38c5cfac7c2acab0716eb454a3a8"},"2635":{"parent":"f7ce4522-b9d8-4d22-9f1f-d31eb89436c0","key":"recbZNBTSQP8XAEGj","profile":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","request":"d957364e-6f8e-4d50-97a6-27dc2a38c98d","request_key":"recNG7ETMQog3akw5","lease":"tts-lease:1797958931897:3aaf6ed6abda:14a5a82cd1c5cc5b","job":"spj-63b315b87b6f","voice":"hv8WzBOrsvuSUeIQGOCM","notes_md5":"e25e1fd328b42276c56c8b78edc84e89"},"2645":{"parent":"8aa53636-c01b-4c77-88cc-5041ee59c6d3","key":"recfWCUmhh5Kgk0I9","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","request":"311b34ad-457f-4c72-be2a-b7792212a89c","request_key":"recNWDMB2dIIKChtH","lease":"tts-lease:1797962480706:62c2db3dac09:4e2bbcb21f157465","job":"spj-054854ccfada","voice":"hv8WzBOrsvuSUeIQGOCM","notes_md5":"62305b65c930ae06acbd6ffa74ba172a"}}''')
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

def match_history(page, text, voice, start, end):
    need(isinstance(page,dict) and page.get("has_more") is False and isinstance(page.get("history"),list), "history_page_incomplete")
    found = [r for r in page["history"] if isinstance(r,dict) and r.get("text")==text
             and r.get("voice_id")==voice and r.get("model_id")==MODEL and r.get("source")=="TTS"
             and type(r.get("date_unix")) is int and start<=r["date_unix"]<=end]
    if len(found)!=1:
        return None, "missing" if not found else "ambiguous"
    row=found[0]
    need(ID.fullmatch(str(row.get("history_item_id") or "")) and ID.fullmatch(str(row.get("request_id") or "")), "history_identity_incomplete")
    return {"history_item_id":row["history_item_id"], "request_id":row["request_id"],
            "date_unix":row["date_unix"], "text_sha256":sha(text)}, "candidate"

def validate_sequence(rows, count):
    return len(rows)==count and len({r["history_item_id"] for r in rows})==count and len({r["request_id"] for r in rows})==count and all(a["date_unix"]<=b["date_unix"] for a,b in zip(rows,rows[1:]))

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

def selftest():
    voice="voice1234"; text="Original scene."
    start=1797958873
    lease=f"tts-lease:{start*1000}:aaaaaaaaaaaa:{fingerprint(voice,text)}"
    assert lease_window(lease,voice,text,start+1201)==(start,start+1200)
    for bad in ("changed",""):
        try:lease_window(lease,voice,bad,start+1201)
        except ValueError:pass
        else:raise AssertionError("wrong_script")
    item=dict(text=text,voice_id=voice,model_id=MODEL,source="TTS",date_unix=start+1,history_item_id="history123",request_id="request123")
    good,status=match_history({"has_more":False,"history":[item]},text,voice,start,start+1200)
    assert status=="candidate" and validate_sequence([good],1)
    assert match_history({"has_more":False,"history":[item,item]},text,voice,start,start+1200)[1]=="ambiguous"
    assert match_history({"has_more":False,"history":[dict(item,date_unix=start-1)]},text,voice,start,start+1200)[1]=="missing"
    try:match_history({"has_more":True,"history":[item]},text,voice,start,start+1200)
    except ValueError:pass
    else:raise AssertionError("truncated_history_accepted")
    assert not validate_sequence([good,good],2)
    payload={"mode":"timed_script","segments":[{"index":1,"voiceover_text":"One.","silent":False},{"index":2,"voiceover_text":"Two.","silent":False}]}
    assert exact_scenes("[timed-script] "+json.dumps(payload),"One. Two.")==(["One.","Two."],"timed")
    assert exact_scenes("origin=autonomous",text)==([text],"plain")
    for notes in ("[timed-script]", "[timed-script] "+json.dumps(payload)+"\n[timed-script] "+json.dumps(payload)):
        try:exact_scenes(notes,text)
        except ValueError:pass
        else:raise AssertionError("bad_timeline")
    assert len(PINS)==5 and len({p["parent"] for p in PINS.values()})==5 and len({p["request"] for p in PINS.values()})==5
    # Negative fixtures: exact current ownership, reciprocal parent and voice.
    original=PINS["2588"]
    testpin={**original,"voice":voice,"lease":lease,"notes_md5":hashlib.md5(b"origin=autonomous").hexdigest()}
    PINS["2588"]=testpin
    try:
        parent={"id":testpin["parent"],"airtable_record_id":testpin["key"],"content_number":2588,
                "content_profile_id":testpin["profile"],"production_request_id":testpin["request"],
                "profile":{"id":testpin["profile"],"voice":voice},"voice":voice,"content_status":"Ready for Voiceover",
                "voiceover_status":"Ready","details":lease,"script":text,"url":None,"drive":None,"test":None}
        request={"id":testpin["request"],"airtable_record_id":testpin["request_key"],"promoted_content_item_id":testpin["parent"],
                 "request_status":"Promoted","job_id":testpin["job"],"job_step":"escalated","job_error":REASON,
                 "producer_lease":None,"test":None,"production_notes":"origin=autonomous"}
        assert verify_scope(2588,parent,request)[1]==[text]
        for p,r in ((dict(parent,url="existing"),request),(dict(parent,details="wrong"),request),
                    (dict(parent,profile={"id":"other","voice":voice}),request),
                    (parent,dict(request,producer_lease="owned")),(parent,dict(request,promoted_content_item_id="other")),
                    (parent,dict(request,production_notes="changed"))):
            try:verify_scope(2588,p,r)
            except ValueError:pass
            else:raise AssertionError("changed_scope_accepted")
    finally:PINS["2588"]=original
    print("PRESSURE_NARRATION_4874_SELFTEST=PASS")

def main():
    import requests
    from dotenv import dotenv_values
    need((ROOT/".env").is_file(),"runner_env_missing")
    env=dotenv_values(ROOT/".env")
    need(str(env.get("SUPABASE_URL") or "").strip().rstrip("/")==PROJECT,"canonical_authority_unverified")
    sbkey=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    key=str(env.get("ELEVENLABS_API_KEY") or "").strip().strip('"').strip("'")
    need(sbkey and key,"credential_unavailable")
    db_calls=db_bytes=hist_calls=0
    session=requests.Session();session.trust_env=False
    def limited_get(url,params,headers,bound):
        with session.get(url,params=params,headers=headers,timeout=(5,25),stream=True,allow_redirects=False) as res:
            need(res.status_code==200,"http_"+str(res.status_code))
            raw=bytearray()
            for chunk in res.iter_content(16384):
                need(len(raw)+len(chunk)<=bound,"response_bound")
                raw.extend(chunk)
            return json.loads(raw),len(raw)
    def db(table,keys,select):
        nonlocal db_calls,db_bytes
        need(table in ("content_items","production_requests") and len(keys)==5 and db_calls<2,"db_scope")
        db_calls+=1
        print("PRESSURE_NARRATION_4874_STAGE="+table,flush=True)
        value,size=limited_get(PROJECT+"/rest/v1/"+table,{"id":"in.("+",".join(keys)+")","select":select,"limit":5},
                               {"apikey":sbkey,"Authorization":"Bearer "+sbkey,"Accept":"application/json"},MAX_DB_BYTES-db_bytes)
        db_bytes+=size
        need(isinstance(value,list) and len(value)==5 and set(x["id"] for x in value)==set(keys),"canonical_identity_unverified")
        return {x["id"]:x for x in value}
    parents=db("content_items",[p["parent"] for p in PINS.values()],
        "id,airtable_record_id,content_number,content_profile_id,production_request_id,content_status,voiceover_status,updated_at,details:extras->>Voiceover_Normalization_Details,script:extras->>Voiceover_Script,voice:extras->>Voice_ID,url:extras->>Voiceover_URL,drive:extras->>Voiceover_Google_Drive_File_ID,test:extras->>Test_Run_ID,profile:content_profiles!content_items_content_profile_id_fkey(id,voice:platform_setup->>Default_Narration_Voice_ID)")
    requests_by_id=db("production_requests",[p["request"] for p in PINS.values()],
        "id,airtable_record_id,promoted_content_item_id,request_status,production_notes,updated_at,job_id:production_job->>job_id,job_step:production_job->>step,job_error:production_job->>error,producer_lease:production_job->>lease_token")
    for n,pin in PINS.items():
        out={"content":int(n),"status":"unverified","provider_writes":0,"production_writes":0}
        try:
            p=parents[pin["parent"]];r=requests_by_id[pin["request"]]
            _,texts,kind,start,end,script_sha=verify_scope(n,p,r)
            out.update(scenes=len(texts),kind=kind,script_sha256=script_sha,notes_md5=pin["notes_md5"],lease=pin["lease"],
                       parent_revision=p["updated_at"],request_revision=r["updated_at"],window_seconds=1200)
            candidates=[];results=[]
            for i,text in enumerate(texts,1):
                try:
                    need(hist_calls<MAX_HISTORY_CALLS,"history_budget")
                    hist_calls+=1
                    page,_=limited_get("https://api.elevenlabs.io/v1/history",
                       {"voice_id":pin["voice"],"model_id":MODEL,"source":"TTS","search":text,"date_after_unix":start-1,"date_before_unix":end+1,"page_size":100},
                       {"xi-api-key":key,"Accept":"application/json"},MAX_HISTORY_BYTES)
                    hit,status=match_history(page,text,pin["voice"],start,end)
                    results.append({"scene":i,"state":status})
                    if hit:candidates.append({"scene":i,**hit})
                except (ValueError,requests.RequestException) as exc:
                    reason=str(exc)
                    results.append({"scene":i,"state":"unverified","reason":reason if re.fullmatch(r"[a-z_0-9]{1,80}",reason) else type(exc).__name__})
            out.update(candidates=candidates,scene_results=results)
            out["status"]="complete_metadata_candidate" if validate_sequence(candidates,len(texts)) else "incomplete_or_ambiguous"
        except (ValueError,KeyError,TypeError) as exc:
            reason=str(exc)
            out["reason"]=reason if re.fullmatch(r"[a-z_0-9]{1,80}",reason) else type(exc).__name__
        print("PRESSURE_NARRATION_4874="+json.dumps(out,separators=(",",":")),flush=True)
    print("PRESSURE_NARRATION_4874_BUDGET="+json.dumps({"db_calls":db_calls,"db_rows":10,"db_decoded_bytes":db_bytes,"history_calls":hist_calls,"audio_downloads":0,"production_writes":0},separators=(",",":")),flush=True)

if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc)
            print("PRESSURE_NARRATION_4874_STOP="+(reason if re.fullmatch(r"[a-z_0-9]{1,80}",reason) else type(exc).__name__),flush=True)
            sys.exit(1)
