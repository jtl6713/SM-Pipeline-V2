"""Exact C2857, GET-only narration evidence for #4874.
No generation, uploads, status updates, lease changes or broad inventory reads.
"""
import hashlib
import inspect
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
MODEL = "eleven_multilingual_v2"
TARGETS = {2857: ("recAuSE8Eo5t1TUOg", "recVzA3xtDyR9q9sZ", "spj-5239e8050011")}
EXPECTED_LEASE_SHA = hashlib.sha256(b"tts-lease:1798669990730:e6db1a5f5727:9643938b1ddf7e19").hexdigest()
EXPECTED_SCRIPT_SHA = "b0ee0db004c5a116901c066ee73718e345e3ba853c690b5b5826acc135d69b0a"
PIN_PARENT = "be7e0f6e-75b0-4bbc-a8ab-0ef61e7ba8c1"
PIN_PROFILE = "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
PIN_REQUEST = "552ec6c8-1f1c-4010-b279-b8daa26bcc11"
PIN_IDEA = "4a5443a5-36fa-427f-b2b8-b2c84fa5b01b"
PIN_LEGACY_VOICE = "hv8WzBOrsvuSUeIQGOCM"
PROFILE_FIELDS = "id,voice:platform_setup->>Default_Narration_Voice_ID"
PARENT_FIELDS = "id,airtable_record_id,content_number,production_request_id,content_profile_id,updated_at,voiceover_status,lease:extras->>Voiceover_Normalization_Details,script:extras->>Voiceover_Script,voice:extras->>Voice_ID,voice_url:extras->>Voiceover_URL,drive_id:extras->>Voiceover_Google_Drive_File_ID,test_run:extras->>Test_Run_ID"
REQUEST_FIELDS = "id,airtable_record_id,promoted_content_item_id,idea_candidate_id,request_status,updated_at,production_notes,job_id:production_job->>job_id,step:production_job->>step,error:production_job->>error"
IDEA_FIELDS = "id,status,content_profile_id,hold:payload->>Studio_Hold_At"

def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def emit(row):
    print("NARRATION2857=" + json.dumps(row, separators=(",", ":")), flush=True)

def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()

def lease_window(lease, voice, script, now):
    m = re.fullmatch(r"tts-lease:(\d{13}):[a-f0-9]{12}:([a-f0-9]{16})", lease or "")
    need(m is not None, "lease_invalid")
    start = int(m.group(1)) // 1000
    need(now > start + 1200, "lease_window_open")
    return start, start + 1200

def script_fingerprint(voice, script):
    return digest(voice.strip()+"\n"+" ".join(script.split()))[:16]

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

def find_matches(items, texts, voice, start, end):
    found=[]
    counts=[]
    for text in texts:
        exact={}
        for row in items:
            if (row.get("text")==text and row.get("voice_id")==voice and row.get("model_id")==MODEL
                    and row.get("source")=="TTS" and type(row.get("date_unix")) is int and start<=row["date_unix"]<=end):
                ident=row.get("history_item_id")
                need(isinstance(ident,str) and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",ident),"history_id_invalid")
                need(ident not in exact or exact[ident]==row,"history_conflict")
                exact[ident]=row
        counts.append(len(exact))
        if len(exact)==1:
            found.append(next(iter(exact.values())))
    if len(found)!=len(texts): return counts,[]
    need(all(isinstance(r.get("request_id"),str) and r["request_id"] and r.get("content_type")=="audio/mpeg" for r in found),"provider_request_invalid")
    need(len({r["history_item_id"] for r in found})==len({r["request_id"] for r in found})==len(texts),"provider_id_reuse")
    need([r["date_unix"] for r in found]==sorted(r["date_unix"] for r in found),"provider_order")
    return counts,found

def original_claim_candidates(items, voice, start, end, expected, fingerprint):
    """Compare provider history to the lease, not to the presently saved script."""
    scoped={}
    for row in items:
        if not (row.get("voice_id")==voice and row.get("model_id")==MODEL and
                row.get("source")=="TTS" and type(row.get("date_unix")) is int and
                start<=row["date_unix"]<=end and isinstance(row.get("text"),str)):
            continue
        ident=row.get("history_item_id")
        need(isinstance(ident,str) and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",ident),"history_id_invalid")
        need(ident not in scoped or scoped[ident]==row,"history_conflict")
        scoped[ident]=row
    matching=[r for r in scoped.values() if fingerprint(voice,r["text"])==expected]
    need(all(isinstance(r.get("request_id"),str) and r["request_id"] and
             r.get("content_type")=="audio/mpeg" for r in matching),"provider_request_invalid")
    return len(scoped),[{"history_item_id":r["history_item_id"],"request_id":r["request_id"],
                         "date_unix":r["date_unix"],"text_sha256":digest(r["text"])}
                        for r in matching]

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
                print("NARRATION2857_HTTP="+counter+":"+str(response.status_code),flush=True)
                raise RuntimeError(counter+"_read_failed")
            data=bytearray()
            for chunk in response.iter_content(65536):
                data.extend(chunk)
                need(len(data)<=bound,counter+"_response_limit")
        decoded[counter]+=len(data)
        return bytes(data) if audio else json.loads(data)

    def rows(table,field,ids,projection):
        need(table in ("content_items","production_requests","idea_candidates","content_profiles") and field in ("id","airtable_record_id"),"canonical_scope")
        need(len(ids)==1 and len(set(ids))==len(ids),"canonical_scope_limit")
        need(all(re.fullmatch(r"[A-Za-z0-9-]{15,36}",v) for v in ids),"canonical_id_invalid")
        print("NARRATION2857_STAGE=canonical_"+table,flush=True)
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
    profile=rows("content_profiles","id",[PIN_PROFILE],PROFILE_FIELDS)
    results=[]
    for number,(parent,request,job) in TARGETS.items():
        row={"content":number,"state":"unverified"}
        try:
            p,r=parents.get(parent,{}),requests_.get(request,{})
            idea=ideas.get(r.get("idea_candidate_id"),{})
            need(p.get("content_number")==number and p.get("id")==PIN_PARENT and r.get("id")==PIN_REQUEST
                 and r.get("idea_candidate_id")==PIN_IDEA and idea.get("id")==PIN_IDEA
                 and p.get("content_profile_id")==PIN_PROFILE and p.get("production_request_id")==r.get("id")
                 and p.get("id")==r.get("promoted_content_item_id") and p.get("content_profile_id")
                 and p.get("content_profile_id")==idea.get("content_profile_id")
                 and r.get("request_status")=="Promoted" and r.get("job_id")==job
                 and r.get("step") in ("blocked","escalated")
                 and r.get("error")=="voiceover_claim_or_attempt_reconciliation_required"
                 and idea.get("status")=="Promoted" and not idea.get("hold")
                 and p.get("voiceover_status")=="Ready" and not p.get("voice_url")
                 and not p.get("drive_id") and not p.get("test_run"),"scope_changed")
            script=p.get("script")
            voice=str(profile[PIN_PROFILE].get("voice") or "").strip()
            need(isinstance(script,str) and script.strip() and p.get("voice")==PIN_LEGACY_VOICE
                 and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",voice),"voice_script_invalid")
            row["profile_voice_differs"]=voice!=p.get("voice")
            need(digest(p.get("lease") or "")==EXPECTED_LEASE_SHA and digest(script)==EXPECTED_SCRIPT_SHA,"claim_revision_changed")
            start,end=lease_window(p.get("lease"),voice,script,time.time())
            from p2.voiceover_claim import script_fingerprint as runtime
            match=runtime(voice,script)==p["lease"].rsplit(":",1)[1]
            row.update(running_fingerprint_matches=match,repository_fingerprint_matches=script_fingerprint(voice,script)==p["lease"].rsplit(":",1)[1],
                       runtime_fingerprint_source_sha=digest(inspect.getsource(runtime)))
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
            scoped_count,claim_matches=original_claim_candidates(items,voice,start,end,
                p["lease"].rsplit(":",1)[1],runtime)
            row.update(scoped_provider_history_count=scoped_count,original_claim_candidates=claim_matches)
            counts,matched=find_matches(items,texts,voice,start,end)
            row["matches"]=counts
            candidates=[]
            for index_,(text,count) in enumerate(zip(texts,counts),1):
                if count!=1: continue
                _,single=find_matches(items,[text],voice,start,end)
                need(len(single)==1,"partial_receipt_invalid")
                item=single[0]
                candidates.append({"scene":index_,"history_item_id":item["history_item_id"],
                                   "request_id":item["request_id"],"date_unix":item["date_unix"],
                                   "text_sha256":digest(text)})
            need(len({x["history_item_id"] for x in candidates})==len(candidates) and
                 len({x["request_id"] for x in candidates})==len(candidates),"partial_provider_id_reuse")
            row.update(unique_candidates=candidates,missing=[i for i,c in enumerate(counts,1) if c==0],
                       ambiguous=[i for i,c in enumerate(counts,1) if c>1])
            if not match:
                row["state"]="fingerprint_conflict_readonly_candidates"
            elif not matched:
                row["state"]="ambiguous_or_missing_history"
            else:
                row["state"]="original_exact_history_candidates"
        except Exception as exc:
            reason=str(exc)
            row.update(state="unverified",reason=reason if re.fullmatch(r"[a-z_]+",reason) else type(exc).__name__)
        results.append(row)
    current_p,current_r=load_scope()
    now_ideas=rows("idea_candidates","id",idea_ids,IDEA_FIELDS) if idea_ids else {}
    now_profile=rows("content_profiles","id",[PIN_PROFILE],PROFILE_FIELDS)
    for row in results:
        parent,request,_=TARGETS[row["content"]]
        idea_id=requests_.get(request,{}).get("idea_candidate_id")
        if (parents.get(parent)!=current_p.get(parent) or requests_.get(request)!=current_r.get(request)
                or ideas.get(idea_id)!=now_ideas.get(idea_id) or profile!=now_profile):
            row={"content":row["content"],"state":"unverified","reason":"source_revision_changed"}
        emit(row)
    print("NARRATION2857_CALLS="+json.dumps(calls,separators=(",",":")),flush=True)
    print("NARRATION2857_BYTES="+json.dumps(decoded,separators=(",",":")),flush=True)
    print("NARRATION2857_READONLY_COMPLETE=PASS",flush=True)

def selftest():
    text="exact one"
    voice="voice000000"
    lease="tts-lease:1797500000000:012345abcdef:"+digest(voice+"\n"+text)[:16]
    assert lease_window(lease,voice,text,1797501201)==(1797500000,1797501200)
    assert script_fingerprint(voice,text)==lease.rsplit(":",1)[1]
    assert script_fingerprint("differentvoice",text)!=lease.rsplit(":",1)[1]
    scene={"mode":"timed_script","segments":[{"index":1,"voiceover_text":text,"silent":False},{"index":2,"voiceover_text":"","silent":True}]}
    notes="[timed-script] "+json.dumps(scene)+"; ez-photo-wait=off"
    assert planned_texts(notes,text)[0]==[text]
    item={"history_item_id":"history00001","request_id":"request01","text":text,"voice_id":voice,"model_id":MODEL,
          "source":"TTS","date_unix":1797500100,"content_type":"audio/mpeg"}
    assert find_matches([item,item],[text],voice,1797500000,1797501200)==([1],[item])
    assert find_matches([dict(item,voice_id="wrong")],[text],voice,1797500000,1797501200)==([0],[])
    assert find_matches([item,dict(item,history_item_id="history00002")],[text],voice,1797500000,1797501200)==([2],[])
    assert original_claim_candidates([item,item],voice,1797500000,1797501200,lease.rsplit(":",1)[1],script_fingerprint)[0]==1
    assert len(original_claim_candidates([item],voice,1797500000,1797501200,lease.rsplit(":",1)[1],script_fingerprint)[1])==1
    assert original_claim_candidates([item],voice,1797500000,1797501200,"different",script_fingerprint)==(1,[])
    assert original_claim_candidates([dict(item,voice_id="wrong")],voice,1797500000,1797501200,lease.rsplit(":",1)[1],script_fingerprint)==(0,[])
    for invalid in (lambda:lease_window("not-a-lease",voice,text,1797501201),
                    lambda:lease_window(lease,voice,text,1797501000),
                    lambda:planned_texts(notes,"changed"),
                    lambda:planned_texts(notes+"\n"+notes,text),
                    lambda:index([{"id":"x"},{"id":"x"}],"id"),
                    lambda:find_matches([dict(item,request_id="")],[text],voice,1797500000,1797501200)):
        try: invalid()
        except RuntimeError: pass
        else: raise AssertionError("invalid evidence accepted")
    print("NARRATION2857_SELFTEST=PASS")

if __name__=="__main__":
    if "--self-test" in sys.argv: selftest()
    else:
        try: main()
        except Exception as exc:
            reason=str(exc)
            print("NARRATION2857_STOP="+(reason if re.fullmatch(r"[a-z_]+",reason) else type(exc).__name__),flush=True)
            sys.exit(1)
