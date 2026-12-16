"""Read-only evidence for two existing P2 leases; never generate or clear a claim."""
import hashlib
import json
from pathlib import Path
import re
import sys
import time

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
VOICE = "hv8WzBOrsvuSUeIQGOCM"
MODEL = "eleven_multilingual_v2"
TARGETS = {
    2503: ("reczd1uarZikexXAh", "recI0HgH0MnbQ6QAc", "63c2e81b-0cd1-423d-a033-11366e69bdee",
           "tts-lease:1797300819417:a50e73f8f5d2:8809d29a401b3b36", "spj-fdf8828cf953"),
    2517: ("recVuxNADc4DJ6Zjb", "recAPc7latcrSRAI6", "65e9071a-d2fd-4898-88a4-111bf8a3bfb5",
           "tts-lease:1797390512767:e92b31d29706:adc02407705a08d9", "spj-9a15d468284b"),
}
def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def emit(obj):
    print("NARRATION4615="+json.dumps(obj, separators=(",", ":")), flush=True)

def candidates(history, text, start, end):
    matches = {}
    for row in history:
        if (row.get("text")==text and row.get("voice_id")==VOICE and row.get("model_id")==MODEL
                and row.get("source")=="TTS" and type(row.get("date_unix")) is int
                and start<=row["date_unix"]<=end):
            key=row.get("history_item_id")
            need(isinstance(key,str) and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",key),"invalid_history_identity")
            need(key not in matches or matches[key]==row,"conflicting_history_identity")
            matches[key]=row
    return list(matches.values())

def stage(name):
    print("NARRATION4615_STAGE="+name,flush=True)

def script_fingerprint(voice,script):
    return hashlib.sha256((voice.strip()+"\n"+" ".join(script.split())).encode()).hexdigest()[:16]

def exact_scenes(notes):
    from urllib.parse import unquote
    lines=re.findall(r"(?m)^\[timed-script\][ \t]+([^\r\n]+)",notes)
    need(len(lines)==1,"exact_timed_directive_required")
    try:
        timeline=json.loads(lines[0])
    except json.JSONDecodeError:
        timeline=json.loads(unquote(lines[0]))
    need(isinstance(timeline,dict) and timeline.get("mode")=="timed_script","timeline_invalid")
    segments=timeline.get("segments")
    need(isinstance(segments,list) and 1<=len(segments)<=20,"scene_scope_invalid")
    need(all(isinstance(s,dict) and s.get("index")==i for i,s in enumerate(segments,1)),"scene_order_invalid")
    scenes=[s.get("voiceover_text") for s in segments if not s.get("silent")]
    need(1<=len(scenes)<=20 and all(isinstance(s,str) and s.strip() for s in scenes),"scene_scope_invalid")
    return scenes

def main():
    # Do not import Runner application modules: the previous verified source
    # transport reached Python but startup raised ValueError before any rows.
    # This bounded observer needs only the existing .env, HTTP and JSON.
    stage("imports")
    import requests
    from dotenv import dotenv_values
    from urllib.parse import urlsplit
    stage("environment")
    need((ROOT/".env").is_file(),"runner_env_missing")
    env=dotenv_values(ROOT/".env")
    need(str(env.get("SUPABASE_URL") or "").strip().rstrip("/")==PROJECT,"authority_gate")
    sbkey=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    key=str(env.get("ELEVENLABS_API_KEY") or "").strip().strip('"').strip("'")
    need(bool(sbkey),"canonical_key_unavailable")
    need(bool(key),"history_key_unavailable")
    stage("canonical_reads")
    def rows(path):
        need(not urlsplit(path).scheme and not urlsplit(path).netloc and
             path.split("?",1)[0] in ("content_items","production_requests","idea_candidates","studio_story_narration_claims"),"canonical_scope_invalid")
        with requests.Session() as session:
            session.trust_env=False
            with session.get(PROJECT+"/rest/v1/"+path,
              headers={"apikey":sbkey,"Authorization":"Bearer "+sbkey,"Accept":"application/json"},
              timeout=(5,20),allow_redirects=False,stream=True) as response:
                need(response.status_code==200,"canonical_read_failed")
                body=bytearray()
                for chunk in response.iter_content(65536):
                    body.extend(chunk)
                    need(len(body)<=4*1024*1024,"canonical_response_limit")
        data=json.loads(body)
        need(isinstance(data,list),"canonical_read_failed")
        return data
    def one(path):
        data=rows(path)
        need(len(data)==1,"canonical_identity_unavailable")
        return data[0]
    def history_get(suffix, params=None, audio=False):
        with requests.get("https://api.elevenlabs.io/v1/history"+suffix,
              params=params,headers={"xi-api-key":key,"Accept":"audio/mpeg" if audio else "application/json"},
              timeout=(5,30),allow_redirects=False,stream=True) as response:
            need(response.status_code==200,"history_read_failed")
            data=bytearray()
            for chunk in response.iter_content(65536):
                data.extend(chunk)
                need(len(data)<=8*1024*1024,"history_response_limit")
        return bytes(data) if audio else json.loads(data)
    for number,(parent,request,profile,lease,job_id) in TARGETS.items():
        result={"content":number,"state":"unverified"}
        try:
            pp="content_items?airtable_record_id=eq."+parent+"&select=*&limit=2"
            rp="production_requests?airtable_record_id=eq."+request+"&select=*&limit=2"
            p,r=one(pp),one(rp)
            e=p["extras"]
            need(p["content_number"]==number and p["content_profile_id"]==profile
                 and p["production_request_id"]==r["id"] and r["promoted_content_item_id"]==p["id"]
                 and r["request_status"]=="Promoted" and r["production_job"]["job_id"]==job_id
                 and r["production_job"].get("error")=="voiceover_claim_or_attempt_reconciliation_required"
                 and r["production_job"]["step"] in ("blocked","escalated")
                 and p["voiceover_status"]=="Ready" and e.get("Voiceover_Normalization_Details")==lease
                 and not e.get("Voiceover_URL") and not e.get("Voiceover_Google_Drive_File_ID")
                 and e.get("Voice_ID")==VOICE and not e.get("Test_Run_ID"),"scope_changed")
            idea=one("idea_candidates?id=eq."+r["idea_candidate_id"]+"&select=id,status,content_profile_id,payload&limit=2")
            need(idea["status"]=="Promoted" and idea["content_profile_id"]==profile
                 and not idea["payload"].get("Studio_Hold_At"),"idea_scope_changed")
            script=e["Voiceover_Script"]
            need(isinstance(script,str) and script_fingerprint(VOICE,script)==lease.rsplit(":",1)[1],"claim_script_mismatch")
            start=int(lease.split(":")[1])//1000
            end=start+1200
            need(time.time()>end,"claim_window_still_open")
            scenes=exact_scenes(r["production_notes"])
            need(1<=len(scenes)<=20 and all(isinstance(s,str) and s.strip() for s in scenes),"scene_scope_invalid")
            result["scenes"]=len(scenes)
            result["distinct_scene_texts"]=len(set(scenes))
            result["window_seconds"]=1200
            # A Story-specific receipt is not automatically a full parent voiceover.
            story=rows("studio_story_narration_claims?content_record_id=eq."+parent+
                       "&select=state,script_sha256,normalized_sha256,provider_receipt&limit=20")
            result["verified_story_claims"]=sum(x.get("state")=="verified" and bool(x.get("provider_receipt")) and bool(x.get("normalized_sha256")) for x in story)
            result["story_script_matches_parent"]=any(x.get("script_sha256")==hashlib.sha256(script.encode()).hexdigest() for x in story)
            receipts=[]
            counts=[]
            for text in scenes:
                params={"voice_id":VOICE,"model_id":MODEL,"source":"TTS","search":text,
                        "date_after_unix":start-1,"date_before_unix":end+1,"page_size":50}
                items=[]
                for _ in range(4):
                    page=history_get("",params)
                    need(isinstance(page.get("history"),list),"history_page_invalid")
                    items.extend(page["history"])
                    if page.get("has_more") is False: break
                    cursor=page.get("last_history_item_id")
                    need(isinstance(cursor,str) and cursor and cursor!=params.get("start_after_history_item_id"),"history_cursor_invalid")
                    params["start_after_history_item_id"]=cursor
                else: raise RuntimeError("history_incomplete")
                found=candidates(items,text,start,end)
                counts.append(len(found))
                if len(found)!=1: continue
                item=found[0]
                ident=item["history_item_id"]
                raw=history_get("/"+ident+"/audio",audio=True)
                need(len(raw)>=1024 and (raw[:3]==b"ID3" or (raw[0]==255 and raw[1]&224==224)),"history_audio_invalid")
                receipts.append({"history_item_id":ident,"date_unix":item["date_unix"],
                                 "sha256":hashlib.sha256(raw).hexdigest(),"bytes":len(raw)})
            # Never represent a candidate as a committed recovery. A later exact
            # repair must verify the original identity, scene timing, quality,
            # lease, Drive state and canonical CAS separately.
            need(one(pp)["updated_at"]==p["updated_at"] and one(rp)["production_notes"]==r["production_notes"],"source_revision_changed")
            result.update(matches=counts,unique_audio_candidates=len(receipts))
            if len(receipts)==len(scenes) and len({x["history_item_id"] for x in receipts})==len(scenes) and [x["date_unix"] for x in receipts]==sorted(x["date_unix"] for x in receipts):
                result.update(state="bounded_original_candidates",receipts=receipts)
            else:
                result["state"]="ambiguous_or_missing_history"
        except Exception as exc:
            reason=str(exc)
            result.update(state="unverified",reason=reason if re.fullmatch(r"[a-z_]+",reason) else type(exc).__name__)
        emit(result)
    print("NARRATION4615_READONLY_COMPLETE=PASS",flush=True)

def selftest():
    item={"history_item_id":"original123","text":"exact","voice_id":VOICE,"model_id":MODEL,"source":"TTS","date_unix":100}
    assert candidates([item,item],"exact",99,101)==[item]
    assert candidates([item],"different",99,101)==[]
    assert candidates([item],"exact",101,102)==[]
    assert candidates([dict(item,voice_id="other")],"exact",99,101)==[]
    assert len(candidates([item,dict(item,history_item_id="original456")],"exact",99,101))==2
    payload={"mode":"timed_script","segments":[{"index":1,"voiceover_text":"exact","silent":False},{"index":2,"voiceover_text":"","silent":True}]}
    assert exact_scenes("origin=autonomous\n[timed-script] "+json.dumps(payload))==["exact"]
    for bad in ("missing", "[timed-script] {}", "[timed-script] "+json.dumps(payload)+"\n[timed-script] "+json.dumps(payload)):
        try: exact_scenes(bad)
        except (RuntimeError,ValueError): pass
        else: raise AssertionError("invalid timeline accepted")
    assert script_fingerprint(" voice "," words  here ")==hashlib.sha256(b"voice\nwords here").hexdigest()[:16]
    print("NARRATION4615_SELFTEST=PASS")

if __name__=="__main__":
    if "--self-test" in sys.argv:
        selftest()
    else:
        try: main()
        except Exception as exc:
            reason=str(exc)
            print("NARRATION4615_STOP="+(reason if re.fullmatch(r"[a-z_]+",reason) else type(exc).__name__),flush=True)
            sys.exit(1)
