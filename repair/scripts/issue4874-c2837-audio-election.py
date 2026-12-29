"""Exact C2837, GET-only original audio election evidence for #4874.
No generation, uploads, status updates, lease changes or broad inventory reads.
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
TARGETS = {2837: ("recRiGMF7I5W48ofR", "recDjBvHsjWvnDhkx", "spj-cf939221b517")}
EXPECTED_LEASE_SHA = hashlib.sha256(b"tts-lease:1798519267956:b411ce41c37f:b96856ecceb0cb9e").hexdigest()
EXPECTED_NOTES_MD5 = "9f18a3512bd90206ce2cd92afaf3f2ff"
EXPECTED_PROFILE = "3d0d5221-9e53-4513-972c-67b70963a97d"
EXPECTED_VOICE = "xVQH621DS3eyBYrseRt5"
PARENT_FIELDS = "id,airtable_record_id,content_number,production_request_id,content_profile_id,updated_at,voiceover_status,lease:extras->>Voiceover_Normalization_Details,script:extras->>Voiceover_Script,voice:extras->>Voice_ID,voice_url:extras->>Voiceover_URL,drive_id:extras->>Voiceover_Google_Drive_File_ID,test_run:extras->>Test_Run_ID"
REQUEST_FIELDS = "id,airtable_record_id,promoted_content_item_id,idea_candidate_id,request_status,updated_at,production_notes,job_id:production_job->>job_id,step:production_job->>step,error:production_job->>error"
IDEA_FIELDS = "id,status,content_profile_id,hold:payload->>Studio_Hold_At"

def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def emit(row):
    print("NARRATION2837=" + json.dumps(row, separators=(",", ":")), flush=True)

def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()

def lease_window(lease, voice, script, now):
    m = re.fullmatch(r"tts-lease:(\d{13}):[a-f0-9]{12}:([a-f0-9]{16})", lease or "")
    need(m is not None, "lease_invalid")
    need(m.group(2) == digest(voice.strip()+"\n"+" ".join(script.split()))[:16], "lease_script_mismatch")
    start = int(m.group(1)) // 1000
    need(now > start + 1200, "lease_window_open")
    return start, start + 1200

def planned_texts(notes, script):
    lines = re.findall(r"(?mi)^\[timed-script\][ \t]+([^\r\n]+)", notes or "")
    need(len(lines) == 1, "exact_timed_script_required")
    data, _ = json.JSONDecoder().raw_decode(unquote(lines[0]).lstrip())
    need(isinstance(data, dict) and data.get("mode") == "timed_script", "timeline_invalid")
    segments = data.get("segments")
    need(isinstance(segments, list) and 1 <= len(segments) <= 20, "timeline_bound")
    need(all(isinstance(s,dict) and s.get("index") == i for i,s in enumerate(segments,1)), "timeline_order")
    texts = [s.get("voiceover_text") for s in segments if not s.get("silent")]
    need(1 <= len(texts) <= 20 and all(isinstance(t,str) and t.strip() for t in texts), "scene_text_invalid")
    need(len(set(texts)) == len(texts), "repeated_scene_text")
    need(" ".join(" ".join(texts).split()) == " ".join(script.split()), "timeline_script_mismatch")
    return texts, digest(json.dumps(data,sort_keys=True,separators=(",",":"),ensure_ascii=False))

def candidate_groups(items, texts, voice, start, end):
    groups=[]
    used=set()
    last=-1
    for text in texts:
        exact={}
        for row in items:
            if (row.get("text")==text and row.get("voice_id")==voice and row.get("model_id")==MODEL
                    and row.get("source")=="TTS" and type(row.get("date_unix")) is int and start<=row["date_unix"]<=end):
                ident=row.get("history_item_id")
                need(isinstance(ident,str) and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",ident),"history_id_invalid")
                need(ident not in exact or exact[ident]==row,"history_conflict")
                exact[ident]=row
        group=sorted(exact.values(),key=lambda x:x["date_unix"])
        need(1<=len(group)<=3,"scene_attempt_count")
        need(len({x["date_unix"] for x in group})==len(group),"ambiguous_attempt_order")
        need(group[0]["date_unix"]>=last,"cross_scene_order")
        last=group[-1]["date_unix"]
        for row in group:
            request=row.get("request_id")
            need(isinstance(request,str) and bool(request) and row.get("content_type")=="audio/mpeg","provider_request_invalid")
            need(request not in used,"provider_id_reuse")
            used.add(request)
        groups.append(group)
    need(sum(len(g) for g in groups)<=30,"attempt_budget")
    return groups


def selected_attempt(volumes):
    need(1<=len(volumes)<=3 and all(isinstance(v,(float,int)) and -100<=v<=0 for v in volumes),"volume_probe_invalid")
    # Mirror the installed quiet-retry election: return the first audible
    # result; if every attempt was quiet, retain the loudest of all three.
    audible=[i for i,v in enumerate(volumes) if v>=-18.0]
    if audible:
        need(audible[0]==len(volumes)-1,"unexpected_post_audible_attempt")
        return audible[0]
    need(len(volumes)==3,"incomplete_quiet_attempts")
    return max(range(len(volumes)),key=lambda i:volumes[i])


def index(rows, key):
    result = {}
    for row in rows:
        ident = row.get(key)
        need(isinstance(ident,str) and ident and ident not in result, "canonical_identity_conflict")
        result[ident]=row
    return result

def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(ROOT/".env")
    need(str(env.get("SUPABASE_URL") or "").strip().rstrip("/")==PROJECT,"authority_gate")
    sbkey=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    key=str(env.get("ELEVENLABS_API_KEY") or "").strip().strip('"').strip("'")
    need(bool(sbkey) and bool(key),"required_credential_missing")
    calls={"supabase":0,"history":0,"audio":0}
    decoded={"supabase":0,"history":0,"audio":0}
    session=requests.Session()
    session.trust_env=False

    def read(url,params,headers,bound,counter,*,audio=False):
        calls[counter]+=1
        with session.get(url,params=params,headers=headers,timeout=(5,20),allow_redirects=False,stream=True) as response:
            if response.status_code != 200:
                print("NARRATION2837_HTTP="+counter+":"+str(response.status_code),flush=True)
                raise RuntimeError(counter+"_read_failed")
            data=bytearray()
            for chunk in response.iter_content(65536):
                data.extend(chunk)
                need(len(data)<=bound,counter+"_response_limit")
        decoded[counter]+=len(data)
        return bytes(data) if audio else json.loads(data)

    def rows(table,field,ids,projection):
        need(table in ("content_items","production_requests","idea_candidates") and field in ("id","airtable_record_id"),"canonical_scope")
        need(len(ids)==1 and len(set(ids))==len(ids),"canonical_scope_limit")
        need(all(re.fullmatch(r"[A-Za-z0-9-]{15,36}",v) for v in ids),"canonical_id_invalid")
        print("NARRATION2837_STAGE=canonical_"+table,flush=True)
        result=read(PROJECT+"/rest/v1/"+table,{"select":projection,field:"in.("+",".join(ids)+")","limit":2},
                    {"apikey":sbkey,"Authorization":"Bearer "+sbkey,"Accept":"application/json"},128*1024,"supabase")
        need(isinstance(result,list) and len(result)==1,"canonical_result_scope")
        return index(result,field)

    def load_scope():
        p=rows("content_items","airtable_record_id",[v[0] for v in TARGETS.values()],PARENT_FIELDS)
        r=rows("production_requests","airtable_record_id",[v[1] for v in TARGETS.values()],REQUEST_FIELDS)
        return p,r
    parents,requests_=load_scope()
    idea_ids=list(dict.fromkeys(r.get("idea_candidate_id") for r in requests_.values() if isinstance(r.get("idea_candidate_id"),str)))
    ideas=rows("idea_candidates","id",idea_ids,IDEA_FIELDS) if idea_ids else {}
    results=[]
    for number,(parent,request,job) in TARGETS.items():
        row={"content":number,"state":"unverified"}
        try:
            p,r=parents.get(parent,{}),requests_.get(request,{})
            idea=ideas.get(r.get("idea_candidate_id"),{})
            need(p.get("content_number")==number and p.get("production_request_id")==r.get("id")
                 and p.get("id")==r.get("promoted_content_item_id") and p.get("content_profile_id")
                 and p.get("content_profile_id")==idea.get("content_profile_id")==EXPECTED_PROFILE
                 and r.get("request_status")=="Promoted" and r.get("job_id")==job
                 and r.get("step") in ("blocked","escalated")
                 and r.get("error")=="voiceover_claim_or_attempt_reconciliation_required"
                 and idea.get("status")=="Promoted" and not idea.get("hold")
                 and p.get("voiceover_status")=="Ready" and not p.get("voice_url")
                 and not p.get("drive_id") and not p.get("test_run"),"scope_changed")
            script=p.get("script")
            voice=p.get("voice")
            need(isinstance(script,str) and script.strip() and isinstance(voice,str)
                 and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",voice),"voice_script_invalid")
            need(digest(p.get("lease") or "")==EXPECTED_LEASE_SHA and voice==EXPECTED_VOICE
                 and hashlib.md5((r.get("production_notes") or "").encode()).hexdigest()==EXPECTED_NOTES_MD5,"claim_revision_changed")
            start,end=lease_window(p.get("lease"),voice,script,time.time())
            texts,timeline_hash=planned_texts(r.get("production_notes"),script)
            row.update(scenes=len(texts),lease_sha256=digest(p["lease"]),timeline_sha256=timeline_hash,
                       script_sha256=digest(script),claim_window=[start,end])
            params={"voice_id":voice,"model_id":MODEL,"source":"TTS","page_size":100,
                    "date_after_unix":start-1,"date_before_unix":end+1}
            items=[]
            for _ in range(3):
                page=read("https://api.elevenlabs.io/v1/history",params,
                          {"xi-api-key":key,"Accept":"application/json"},2*1024*1024,"history")
                need(isinstance(page.get("history"),list),"history_page_invalid")
                items.extend(page["history"])
                if page.get("has_more") is False: break
                cursor=page.get("last_history_item_id")
                need(isinstance(cursor,str) and cursor and cursor!=params.get("start_after_history_item_id"),"history_cursor_invalid")
                params["start_after_history_item_id"]=cursor
            else: raise RuntimeError("history_incomplete")
            groups=candidate_groups(items,texts,voice,start,end)
            need([len(g) for g in groups]==[3,2,3,1,3,1,1,2,1,3],"history_changed_since_proof")
            from audio.speech_activity import probe_max_volume_db
            from audio.voiceover_duration import probe_audio_duration_bytes
            receipts=[]
            for index_,group in enumerate(groups,1):
                evidence=[]
                for item in group:
                    ident=item["history_item_id"]
                    raw=read("https://api.elevenlabs.io/v1/history/"+ident+"/audio",None,
                             {"xi-api-key":key,"Accept":"audio/mpeg"},2*1024*1024,"audio",audio=True)
                    need(len(raw)>=1024 and (raw[:3]==b"ID3" or (raw[0]==255 and raw[1]&224==224)),"history_audio_invalid")
                    volume=probe_max_volume_db(raw)
                    duration=probe_audio_duration_bytes(raw)
                    need(volume is not None and 0<duration<=60,"audio_decode_or_duration")
                    evidence.append({"history_item_id":ident,"request_id":item["request_id"],
                        "date_unix":item["date_unix"],"sha256":hashlib.sha256(raw).hexdigest(),"bytes":len(raw),
                        "peak_db":volume,"seconds":round(duration,3)})
                choice=selected_attempt([ev["peak_db"] for ev in evidence])
                receipts.append({"scene":index_,"attempts":evidence,"selected":choice,"audible":evidence[choice]["peak_db"]>=-18.0})
            row.update(state="candidate_election_verified",receipts=receipts)
        except Exception as exc:
            reason=str(exc)
            row.update(state="unverified",reason=reason if re.fullmatch(r"[a-z_]+",reason) else type(exc).__name__)
        results.append(row)
    # A single repeat of the exact narrow projections detects intervening changes.
    current_p,current_r=load_scope()
    now_ideas=rows("idea_candidates","id",idea_ids,IDEA_FIELDS) if idea_ids else {}
    for row in results:
        parent,request,_=TARGETS[row["content"]]
        idea_id=requests_.get(request,{}).get("idea_candidate_id")
        if (parents.get(parent)!=current_p.get(parent) or requests_.get(request)!=current_r.get(request)
                or ideas.get(idea_id)!=now_ideas.get(idea_id)):
            row={"content":row["content"],"state":"unverified","reason":"source_revision_changed"}
        emit(row)
    print("NARRATION2837_CALLS="+json.dumps(calls,separators=(",",":")),flush=True)
    print("NARRATION2837_BYTES="+json.dumps(decoded,separators=(",",":")),flush=True)
    print("NARRATION2837_READONLY_COMPLETE=PASS",flush=True)

def selftest():
    text="exact one"
    voice="voice000000"
    lease="tts-lease:1797500000000:012345abcdef:"+digest(voice+"\n"+text)[:16]
    assert lease_window(lease,voice,text,1797501201)==(1797500000,1797501200)
    scene={"mode":"timed_script","segments":[{"index":1,"voiceover_text":text,"silent":False},{"index":2,"voiceover_text":"","silent":True}]}
    notes="[timed-script] "+json.dumps(scene)+"; ez-photo-wait=off"
    assert planned_texts(notes,text)[0]==[text]
    item={"history_item_id":"history00001","request_id":"request01","text":text,"voice_id":voice,"model_id":MODEL,
          "source":"TTS","date_unix":1797500100,"content_type":"audio/mpeg"}
    assert candidate_groups([item,item],[text],voice,1797500000,1797501200)==[[item]]
    assert selected_attempt([-22,-3])==1
    assert selected_attempt([-24,-20,-21])==1
    assert selected_attempt([-1])==0
    for invalid in (lambda:lease_window(lease,voice,"changed",1797501201),
                    lambda:lease_window(lease,voice,text,1797501000),
                    lambda:planned_texts(notes,"changed"),
                    lambda:planned_texts(notes+"\n"+notes,text),
                    lambda:index([{"id":"x"},{"id":"x"}],"id"),
                    lambda:candidate_groups([dict(item,request_id="")],[text],voice,1797500000,1797501200),
                    lambda:candidate_groups([item,dict(item,history_item_id="history00002")],[text],voice,1797500000,1797501200),
                    lambda:selected_attempt([-2,-4]),lambda:selected_attempt([-25,-24])):
        try: invalid()
        except RuntimeError: pass
        else: raise AssertionError("invalid evidence accepted")
    print("NARRATION2837_SELFTEST=PASS")

if __name__=="__main__":
    if "--self-test" in sys.argv: selftest()
    else:
        try: main()
        except Exception as exc:
            reason=str(exc)
            print("NARRATION2837_STOP="+(reason if re.fullmatch(r"[a-z_]+",reason) else type(exc).__name__),flush=True)
            sys.exit(1)
