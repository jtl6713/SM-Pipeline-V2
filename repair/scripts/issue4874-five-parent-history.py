"""#4874 one-shot original parent narration metadata evidence. No generation or repair."""
import hashlib
import json
import re
import sys
import time
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote

ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
MODEL="eleven_multilingual_v2"
ID=re.compile(r"[A-Za-z0-9_-]{8,128}")
TARGETS=json.loads(r'''[{"number":2588,"parent":"4966fc08-9642-4484-b297-2f9c5eb678d2","record":"recmmU904TYwB02zn","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","request":"a8d40e3a-94a4-4625-8a6f-ccd060b8f858","request_record":"recC1pEFDE89XCu5f","parent_rev":"2026-12-20 21:02:37.341973+00","request_rev":"2026-12-20 20:39:25.785753+00","job":"spj-a2841f6bc91b","lease_ms":1797800557341},{"number":2633,"parent":"f53f909a-d8b9-4d4c-a33d-5bada9bc12c7","record":"recy8qdJcYmhcDrXk","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","request":"8922c57b-44c7-4d7a-a580-44f673a45d62","request_record":"recdBT2kI0QudkkrP","parent_rev":"2026-12-22 17:01:13.091705+00","request_rev":"2026-12-22 17:58:13.43797+00","job":"spj-248d07d9e27f","lease_ms":1797958873091},{"number":2634,"parent":"15159814-d6fb-46b7-b25e-c2f578fe406e","record":"rec4dZ5RhKyKMtAzR","profile":"3d0d5221-9e53-4513-972c-67b70963a97d","request":"1d3fa27e-0f4c-4316-8881-40ed58a4b205","request_record":"recMOFlzp8wOeOSjj","parent_rev":"2026-12-22 17:02:11.202917+00","request_rev":"2026-12-22 18:13:12.715628+00","job":"spj-8c0d46970cf1","lease_ms":1797958931202},{"number":2635,"parent":"f7ce4522-b9d8-4d22-9f1f-d31eb89436c0","record":"recbZNBTSQP8XAEGj","profile":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","request":"d957364e-6f8e-4d50-97a6-27dc2a38c98d","request_record":"recNG7ETMQog3akw5","parent_rev":"2026-12-22 17:02:11.897138+00","request_rev":"2026-12-22 17:58:13.942202+00","job":"spj-63b315b87b6f","lease_ms":1797958931897},{"number":2645,"parent":"8aa53636-c01b-4c77-88cc-5041ee59c6d3","record":"recfWCUmhh5Kgk0I9","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","request":"311b34ad-457f-4c72-be2a-b7792212a89c","request_record":"recNWDMB2dIIKChtH","parent_rev":"2026-12-22 18:01:20.706634+00","request_rev":"2026-12-22 18:58:01.103389+00","job":"spj-054854ccfada","lease_ms":1797962480706}]''')
DB_CAP=256*1024
HISTORY_CAP=512*1024
TTL=1200

def need(ok,code):
    if not ok: raise ValueError(code)

def stamp(v):
    return datetime.fromisoformat(str(v).replace("Z","+00:00"))

def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()

def norm(s):
    return " ".join(str(s).split())

def choose_scenes(notes,script):
    need(isinstance(notes,str) and isinstance(script,str) and 0<len(script)<=10000,"invalid_script")
    lines=re.findall(r"(?m)^\[timed-script\][ \t]+([^\r\n]+)",notes)
    need(len(lines)<=1,"multiple_timed_directives")
    if not lines:
        need("[story-first-production.1]" not in notes and "[timed-script]" not in notes,"unsupported_storyboard")
        return "whole_script",[script.strip()]
    payload=unquote(lines[0]).strip()
    try: timeline,_=json.JSONDecoder().raw_decode(payload)
    except (ValueError,TypeError): raise ValueError("invalid_timed_directive") from None
    need(isinstance(timeline,dict) and isinstance(timeline.get("segments"),list),"invalid_timed_directive")
    segments=timeline["segments"]
    need(1<=len(segments)<=20,"scene_count_bound")
    texts=[]
    for i,s in enumerate(segments,1):
        need(isinstance(s,dict) and type(s.get("index")) is int and s["index"]==i,"scene_order_invalid")
        text=s.get("voiceover_text")
        need(isinstance(text,str) and len(text)<=5000,"scene_text_invalid")
        if s.get("silent") is True:
            need(not text.strip(),"silent_scene_conflict")
        else:
            need(bool(text.strip()),"spoken_scene_missing")
            texts.append(text.strip())
    need(1<=len(texts)<=20 and len(set(texts))==len(texts),"scene_identity_ambiguous")
    need(norm(" ".join(texts))==norm(script),"scene_script_mismatch")
    return "timed",texts

def state(target,p,r,now):
    need(p.get("id")==target["parent"] and p.get("content_number")==target["number"]
         and p.get("airtable_record_id")==target["record"]
         and p.get("content_profile_id")==target["profile"] and p.get("production_request_id")==target["request"]
         and r.get("id")==target["request"] and r.get("airtable_record_id")==target["request_record"]
         and r.get("promoted_content_item_id")==target["parent"] and r.get("request_status")=="Promoted"
         and r.get("job_id")==target["job"] and r.get("job_step")=="escalated"
         and r.get("job_error")=="voiceover_claim_or_attempt_reconciliation_required"
         and stamp(p["updated_at"])==stamp(target["parent_rev"]) and stamp(r["updated_at"])==stamp(target["request_rev"]),
         "canonical_scope_changed")
    need(p.get("voiceover_status")=="Ready" and p.get("content_status")=="Ready for Voiceover"
         and not p.get("voice_url") and not p.get("voice_file"),"original_voiceover_state_changed")
    profile=p.get("content_profiles")
    need(isinstance(profile,dict) and profile.get("id")==target["profile"],"profile_unverified")
    voice=profile.get("voice")
    script=p.get("script")
    lease=re.fullmatch(r"tts-lease:(\d+):[a-f0-9]{12}:([a-f0-9]{16})",str(p.get("lease") or ""))
    need(isinstance(voice,str) and ID.fullmatch(voice) and isinstance(script,str) and bool(script.strip())
         and lease and int(lease[1])==target["lease_ms"] and digest(voice.strip()+"\n"+norm(script))[:16]==lease[2],
         "voice_lease_fingerprint_mismatch")
    start=int(lease[1])//1000
    need(now>start+TTL,"lease_not_expired")
    mode,texts=choose_scenes(r.get("production_notes"),script)
    return voice,start,mode,texts

def candidates(page,texts,voice,start):
    need(isinstance(page,dict) and page.get("has_more") is False and isinstance(page.get("history"),list)
         and len(page["history"])<=100,"provider_history_incomplete")
    rows=page["history"]
    need(all(isinstance(x,dict) for x in rows),"provider_history_schema")
    groups=[]
    for text in texts:
        group=[]
        for row in rows:
            if not (row.get("text")==text and row.get("voice_id")==voice and row.get("model_id")==MODEL and
                    row.get("source")=="TTS" and type(row.get("date_unix")) is int and
                    start<=row["date_unix"]<=start+TTL):
                continue
            h=row.get("history_item_id"); req=row.get("request_id")
            need(isinstance(h,str) and ID.fullmatch(h) and isinstance(req,str) and ID.fullmatch(req)
                 and row.get("content_type")=="audio/mpeg","provider_receipt_identity_unverified")
            group.append({"history_id":h,"request_id":req,"date_unix":row["date_unix"],"text_sha256":digest(text)})
        groups.append(sorted(group,key=lambda x:(x["date_unix"],x["history_id"])))
    flat=[x for g in groups for x in g]
    need(len({x["history_id"] for x in flat})==len(flat) and len({x["request_id"] for x in flat})==len(flat),
         "provider_identity_repeated")
    counts=[len(g) for g in groups]
    # Only metadata candidates. Audio and authoritative canonical CAS are separate gates.
    if all(n==1 for n in counts) and all(a["date_unix"]<=b["date_unix"] for a,b in zip(flat,flat[1:])):
        result="complete_unique_metadata"
    elif all(1<=n<=2 for n in counts):
        result="ambiguous_or_order_unverified"
    else:
        result="incomplete_or_ambiguous_metadata"
    return result,counts,[g if 1<=len(g)<=2 else [] for g in groups]

def read_json(session,url,headers,params,cap):
    with session.get(url,headers=headers,params=params,timeout=(5,25),stream=True,allow_redirects=False) as res:
        need(res.status_code==200,"http_"+str(res.status_code))
        raw=bytearray()
        for data in res.iter_content(16384):
            raw.extend(data); need(len(raw)<=cap,"response_budget_exceeded")
    try: return json.loads(raw),len(raw)
    except ValueError: raise ValueError("invalid_json") from None

def exact_rows(rows,ids):
    need(isinstance(rows,list) and len(rows)==len(ids) and all(isinstance(x,dict) for x in rows),"canonical_rows_incomplete")
    m={x.get("id"):x for x in rows}
    need(set(m)==set(ids),"canonical_identity_mismatch")
    return m

def emit(row):
    print("NARRATION_4874="+json.dumps(row,separators=(",",":")),flush=True)

def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(ROOT/".env")
    need(str(env.get("SUPABASE_URL") or "").strip().rstrip("/")==PROJECT,"canonical_project_unverified")
    sb=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    provider=str(env.get("ELEVENLABS_API_KEY") or "").strip().strip('"').strip("'")
    need(bool(sb and provider),"existing_credentials_unavailable")
    canonical={"apikey":sb,"Authorization":"Bearer "+sb,"Accept":"application/json"}
    voice_headers={"xi-api-key":provider,"Accept":"application/json"}
    ids=[x["parent"] for x in TARGETS]; rids=[x["request"] for x in TARGETS]
    with requests.Session() as session:
        session.trust_env=False
        # Exact PK predicates and scalar aliases only. No wide extras or job JSON.
        parents,nb=read_json(session,PROJECT+"/rest/v1/content_items",canonical,
            {"id":"in.("+",".join(ids)+")","limit":5,
             "select":"id,airtable_record_id,content_number,content_profile_id,production_request_id,updated_at,content_status,voiceover_status,script:extras->>Voiceover_Script,lease:extras->>Voiceover_Normalization_Details,voice_url:extras->>Voiceover_URL,voice_file:extras->>Voiceover_Google_Drive_File_ID,content_profiles!inner(id,voice:platform_setup->>Default_Narration_Voice_ID)"},DB_CAP)
        p=exact_rows(parents,ids)
        requests_rows,nr=read_json(session,PROJECT+"/rest/v1/production_requests",canonical,
           {"id":"in.("+",".join(rids)+")","limit":5,
            "select":"id,airtable_record_id,promoted_content_item_id,request_status,updated_at,production_notes,job_id:production_job->>job_id,job_step:production_job->>step,job_error:production_job->>error"},DB_CAP-nb)
        r=exact_rows(requests_rows,rids)
        print("NARRATION_4874_BUDGET="+json.dumps({"supabaseReads":2,"returnedRows":10,"decodedBytes":nb+nr,"maxBytes":DB_CAP,"providerWrites":0,"productionWrites":0},separators=(",",":")),flush=True)
        output=[]; provider_calls=0; provider_bytes=0
        for target in TARGETS:
            row={"content":target["number"],"state":"blocked","providerWrites":0,"productionWrites":0}
            try:
                voice,start,mode,texts=state(target,p[target["parent"]],r[target["request"]],time.time())
                row.update({"mode":mode,"expectedScenes":len(texts),"leaseStart":start,"leaseWindowSeconds":TTL})
                provider_calls+=1
                page,size=read_json(session,"https://api.elevenlabs.io/v1/history",voice_headers,
                    {"voice_id":voice,"model_id":MODEL,"source":"TTS","date_after_unix":start-1,
                     "date_before_unix":start+TTL+1,"page_size":100},HISTORY_CAP)
                provider_bytes+=size
                status,counts,groups=candidates(page,texts,voice,start)
                row.update({"state":status,"sceneMatchCounts":counts,"candidateGroups":groups})
            except ValueError as e:
                why=str(e); row["reason"]=why if re.fullmatch(r"[a-z_0-9]{1,80}",why) else "invalid_source_shape"
                # On HTTP pressure/unknown response do not expand or repeat.
                if why.startswith("http_") or why in ("response_budget_exceeded","invalid_json"):
                    output.append(row)
                    for remaining in TARGETS[len(output):]:
                        output.append({"content":remaining["number"],"state":"blocked","reason":"provider_backoff","providerWrites":0,"productionWrites":0})
                    break
            except requests.RequestException:
                row["reason"]="provider_transport_unverified"
                output.append(row)
                # Avoid a storm / wider read following a provider transport error.
                for remaining in TARGETS[len(output):]:
                    output.append({"content":remaining["number"],"state":"blocked","reason":"provider_backoff","providerWrites":0,"productionWrites":0})
                break
            output.append(row)
        # Detect if a candidate would be reused across two families.
        ledger={}
        for row in output:
            for group in row.get("candidateGroups",[]):
                for h in group:
                    ledger.setdefault(h["history_id"],set()).add(row["content"])
        conflicts=set().union(*(x for x in ledger.values() if len(x)>1))
        for row in output:
            if row["content"] in conflicts:
                row["state"]="blocked"; row["reason"]="cross_family_history_conflict"
            emit(row)
        print("NARRATION_4874_COMPLETE="+json.dumps({"providerGets":provider_calls,"providerDecodedBytes":provider_bytes,
              "audioDownloads":0,"ttsCalls":0,"productionWrites":0},separators=(",",":")),flush=True)

def selftest():
    voice="voice012345"; names=["Scene one.","Scene two."]; start=1797800557
    rows=[{"text":t,"voice_id":voice,"model_id":MODEL,"source":"TTS","date_unix":start+i,
           "history_item_id":"history000"+str(i),"request_id":"request000"+str(i),"content_type":"audio/mpeg"} for i,t in enumerate(names)]
    assert candidates({"has_more":False,"history":rows[::-1]},names,voice,start)[0]=="complete_unique_metadata"
    assert candidates({"has_more":False,"history":rows[:1]},names,voice,start)[1]==[1,0]
    assert candidates({"has_more":False,"history":rows+[dict(rows[0],history_item_id="history999",request_id="request999")]},names,voice,start)[0]=="ambiguous_or_order_unverified"
    for page in [{"has_more":True,"history":rows},{"has_more":False,"history":rows+rows},
                 {"has_more":False,"history":[dict(rows[0],request_id="")]}]:
        try: candidates(page,names,voice,start)
        except ValueError: pass
        else: raise AssertionError("unsafe_provider_receipt_accepted")
    t={"segments":[{"index":1,"voiceover_text":names[0]},{"index":2,"voiceover_text":names[1]}]}
    assert choose_scenes("[timed-script] "+json.dumps(t)+"; extra=1"," ".join(names))==("timed",names)
    assert choose_scenes("origin=auto","Plain text.")==("whole_script",["Plain text."])
    for text,script in [("[timed-script] "+json.dumps(t),"changed"),("[story-first-production.1] {}","plain"),("[timed-script] bad","plain")]:
        try: choose_scenes(text,script)
        except ValueError: pass
        else: raise AssertionError("unsafe_script_accepted")
    target=TARGETS[0]
    script="Exact current script."
    p={"id":target["parent"],"content_number":target["number"],"airtable_record_id":target["record"],
       "content_profile_id":target["profile"],"production_request_id":target["request"],"updated_at":target["parent_rev"],
       "content_status":"Ready for Voiceover","voiceover_status":"Ready","script":script,
       "lease":"tts-lease:"+str(target["lease_ms"])+":aaaaaaaaaaaa:"+digest(voice+"\n"+script)[:16],
       "content_profiles":{"id":target["profile"],"voice":voice}}
    r={"id":target["request"],"airtable_record_id":target["request_record"],"promoted_content_item_id":target["parent"],
       "request_status":"Promoted","updated_at":target["request_rev"],"job_id":target["job"],"job_step":"escalated",
       "job_error":"voiceover_claim_or_attempt_reconciliation_required","production_notes":"origin=auto"}
    assert state(target,p,r,target["lease_ms"]/1000+TTL+1)[3]==[script]
    for change in (dict(p,voice_file="saved"),dict(p,script="changed"),dict(p,content_profile_id="wrong")):
        try: state(target,change,r,target["lease_ms"]/1000+TTL+1)
        except ValueError: pass
        else: raise AssertionError("unsafe_canonical_identity_accepted")
    print("NARRATION_4874_SELFTEST=PASS")

if __name__=="__main__":
    try:
        selftest() if sys.argv[1:]==["--self-test"] else main()
    except Exception as exc:
        msg=str(exc)
        print("NARRATION_4874_STOP="+(msg if re.fullmatch(r"[a-z_0-9]{1,80}",msg) else type(exc).__name__),flush=True)
        sys.exit(1)
