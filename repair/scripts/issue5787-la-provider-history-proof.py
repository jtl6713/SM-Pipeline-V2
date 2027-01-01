"""Exact LA C2890/C2891 GET-only provider history; no synthesis or production changes."""
import hashlib
import inspect
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import unquote, quote

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
MODEL = "eleven_multilingual_v2"
TARGETS = {
  2890:("rec75ZlfietWJ7Z1h","recnLOrmi6XyR3F3E","spj-97cb226282fc","89f0324a-c5e0-4b75-9c90-96c2a1a2b7a7","03dad4cb-a332-4616-9810-16014401e1a4","f5d01cd5-a7bc-4df1-9958-0a260c444392","724aa151a61c19469f1a7724dc1df24d22eaf1b132f26c6c2ac6cc58ba14d013"),
  2891:("recZQgylBRQlWVrM8","recamF7QNGZWnO8xX","spj-b5c71a6a3b04","4487cdb3-3d6d-4015-8071-963305892f7a","262e834c-df8e-403c-ad36-f3b35707a5de","fb10a1e4-423a-4963-8d19-e3d15b15ca08","2dd9d7856d3f367cbf0e59fea6e7f9724d91e75e985ba1e12b52852ccf1f2d80"),
}
PIN_PROFILE = "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
PROFILE_FIELDS = "id,voice:platform_setup->>Default_Narration_Voice_ID"
PARENT_FIELDS = "id,airtable_record_id,content_number,production_request_id,content_profile_id,updated_at,voiceover_status,lease:extras->>Voiceover_Normalization_Details,script:extras->>Voiceover_Script,voice:extras->>Voice_ID,voice_url:extras->>Voiceover_URL,drive_id:extras->>Voiceover_Google_Drive_File_ID,test_run:extras->>Test_Run_ID"
REQUEST_FIELDS = "id,airtable_record_id,promoted_content_item_id,idea_candidate_id,request_status,updated_at,production_notes,job_id:production_job->>job_id,step:production_job->>step,error:production_job->>error"
IDEA_FIELDS = "id,status,content_profile_id,hold:payload->>Studio_Hold_At"

def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def emit(row):
    print("JUDYLAHISTORY=" + json.dumps(row, separators=(",", ":")), flush=True)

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

def summarize_history(items,voice,start,end,texts,fingerprint,claim_fingerprint):
    scoped={}
    for r in items:
        if not (r.get("voice_id")==voice and r.get("model_id")==MODEL and r.get("source")=="TTS" and type(r.get("date_unix")) is int and start<=r["date_unix"]<=end and isinstance(r.get("text"),str)):
            continue
        ident=r.get("history_item_id")
        need(isinstance(ident,str) and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",ident),"history_id_invalid")
        need(ident not in scoped or scoped[ident]==r,"history_conflict")
        scoped[ident]=r
    def eligible(r):
        return isinstance(r.get("request_id"),str) and bool(r["request_id"]) and r.get("content_type")=="audio/mpeg"
    whole=[r for r in scoped.values() if eligible(r) and fingerprint(voice,r["text"])==claim_fingerprint]
    matches=[sum(eligible(r) and " ".join(r["text"].split())==" ".join(t.split()) for r in scoped.values()) for t in texts]
    return {"scopedProviderHistoryCount":len(scoped),"completeScriptClaimCandidates":len(whole),
            "spokenScenes":len(texts),"sceneCandidateCounts":matches,"uniqueSceneMetadataCandidates":sum(x==1 for x in matches),
            "ambiguousSceneMetadataCandidates":sum(x>1 for x in matches),"providerWaveformIdentityVerified":False}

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
    def read(url,params,headers,bound,counter, *, binary=False):
        calls[counter]+=1
        with session.get(url,params=params,headers=headers,timeout=(5,20),allow_redirects=False,stream=True) as response:
            if response.status_code!=200:
                print("JUDYLAHISTORY_HTTP="+counter+":"+str(response.status_code),flush=True)
                raise RuntimeError(counter+"_read_failed")
            data=bytearray()
            for chunk in response.iter_content(65536):
                data.extend(chunk)
                need(len(data)<=bound,counter+"_response_limit")
        decoded[counter]+=len(data)
        return bytes(data) if binary else json.loads(data)
    def rows(table,field,ids,projection):
        need(table in ("content_items","production_requests","idea_candidates","content_profiles") and field in ("id","airtable_record_id"),"canonical_scope")
        need(1<=len(ids)<=2 and len(set(ids))==len(ids) and all(re.fullmatch(r"[A-Za-z0-9-]{15,36}",v) for v in ids),"canonical_scope_limit")
        result=read(PROJECT+"/rest/v1/"+table,{"select":projection,field:"in.("+",".join(ids)+")","limit":len(ids)+1},
                    {"apikey":sbkey,"Authorization":"Bearer "+sbkey,"Accept":"application/json"},256*1024,"supabase")
        need(isinstance(result,list) and len(result)==len(ids),"canonical_result_scope")
        return index(result,field)
    def scope():
        p=rows("content_items","airtable_record_id",[v[0] for v in TARGETS.values()],PARENT_FIELDS)
        r=rows("production_requests","airtable_record_id",[v[1] for v in TARGETS.values()],REQUEST_FIELDS)
        ideas=rows("idea_candidates","id",[v[5] for v in TARGETS.values()],IDEA_FIELDS)
        profile=rows("content_profiles","id",[PIN_PROFILE],PROFILE_FIELDS)
        return p,r,ideas,profile
    parents,requests_,ideas,profile=scope()
    results=[]
    for number,(parent,request,job,parent_uuid,request_uuid,idea_uuid,lease_sha) in TARGETS.items():
        row={"content":number,"state":"unverified"}
        try:
            p,r=parents.get(parent,{}),requests_.get(request,{})
            idea=ideas.get(idea_uuid,{})
            need(p.get("content_number")==number and p.get("id")==parent_uuid and r.get("id")==request_uuid
                 and r.get("idea_candidate_id")==idea_uuid and idea.get("id")==idea_uuid
                 and p.get("content_profile_id")==PIN_PROFILE and p.get("production_request_id")==r.get("id")
                 and p.get("id")==r.get("promoted_content_item_id") and p.get("content_profile_id")==idea.get("content_profile_id")
                 and r.get("request_status")=="Promoted" and r.get("job_id")==job and r.get("step") in ("blocked","escalated")
                 and r.get("error")=="voiceover_claim_or_attempt_reconciliation_required" and idea.get("status")=="Promoted" and not idea.get("hold")
                 and p.get("voiceover_status")=="Ready" and not p.get("voice_url") and not p.get("drive_id") and not p.get("test_run"),"scope_changed")
            script=p.get("script")
            voice=str(profile[PIN_PROFILE].get("voice") or "").strip()
            need(isinstance(script,str) and script.strip() and re.fullmatch(r"[A-Za-z0-9_-]{8,128}",voice),"voice_script_invalid")
            need(digest(p.get("lease") or "")==lease_sha,"claim_revision_changed")
            start,end=lease_window(p["lease"],voice,script,time.time())
            from p2.voiceover_claim import script_fingerprint as runtime
            fingerprint=p["lease"].rsplit(":",1)[1]
            row.update(running_fingerprint_matches=runtime(voice,script)==fingerprint,repository_fingerprint_matches=script_fingerprint(voice,script)==fingerprint,
                       profile_voice_differs=voice!=p.get("voice"))
            try:
                texts,_=planned_texts(r.get("production_notes"),script)
                row["timelineMatchesSavedScript"]=True
            except Exception:
                texts=[]
                row["timelineMatchesSavedScript"]=False
            params={"voice_id":voice,"model_id":MODEL,"source":"TTS","page_size":100,"date_after_unix":start-1,"date_before_unix":end+1}
            items=[]
            for _ in range(3):
                page=read("https://api.elevenlabs.io/v1/history",params,{"xi-api-key":key,"Accept":"application/json"},2*1024*1024,"history")
                need(isinstance(page.get("history"),list),"history_page_invalid")
                items.extend(page["history"])
                if page.get("has_more") is False:break
                cursor=page.get("last_history_item_id")
                need(isinstance(cursor,str) and cursor and cursor!=params.get("start_after_history_item_id"),"history_cursor_invalid")
                params["start_after_history_item_id"]=cursor
            else:raise RuntimeError("history_incomplete")
            row.update(summarize_history(items,voice,start,end,texts,runtime,fingerprint),historyWindowComplete=True,
                       state="metadata_observed_not_adoption_authority")
            # The uniquely scoped original paid whole-script claim is not a
            # selected timed-scene receipt. Read exact original bytes only;
            # no new synthesis, upload, local audio persistence, or adoption.
            _,candidates=original_claim_candidates(items,voice,start,end,fingerprint,runtime)
            need(len(candidates)==1,"original_claim_candidate_not_unique")
            candidate=candidates[0]
            hid=candidate["history_item_id"]
            base="https://api.elevenlabs.io/v1/history/"+quote(hid,safe="")
            meta=read(base,{},{"xi-api-key":key,"Accept":"application/json"},65536,"history")
            need(isinstance(meta,dict) and meta.get("history_item_id")==hid and meta.get("request_id")==candidate["request_id"]
                 and meta.get("voice_id")==voice and meta.get("model_id")==MODEL and meta.get("source")=="TTS"
                 and meta.get("content_type")=="audio/mpeg" and isinstance(meta.get("text"),str) and digest(meta["text"])==candidate["text_sha256"],
                 "exact_original_history_metadata_mismatch")
            waveform=read(base+"/audio",{},{"xi-api-key":key,"Accept":"audio/mpeg"},4*1024*1024,"audio",binary=True)
            need(bool(waveform),"empty_original_waveform")
            duration=None
            try:
                import io
                from mutagen.mp3 import MP3
                duration=round(float(MP3(io.BytesIO(waveform)).info.length),3)
            except Exception:pass
            row.update(originalClaimWaveformRead=True,originalClaimHistoryId=hid,originalClaimRequestId=candidate["request_id"],
                       originalClaimTextSha256=candidate["text_sha256"],originalClaimAudioSha256=hashlib.sha256(waveform).hexdigest(),
                       originalClaimAudioBytes=len(waveform),originalClaimDurationMetadataSeconds=duration,
                       originalSelectedTimedSceneReceiptVerified=False,canonicalAdoptionAuthorized=False,
                       state="exact_original_candidate_bytes_observed_not_scene_adoption")
        except Exception as exc:
            reason=str(exc)
            row.update(state="unverified",reason=reason if re.fullmatch(r"[a-z_]+",reason) else type(exc).__name__)
        results.append(row)
    p2,r2,i2,f2=scope()
    for row in results:
        parent,request,*_=TARGETS[row["content"]]
        idea_uuid=TARGETS[row["content"]][5]
        if parents[parent]!=p2[parent] or requests_[request]!=r2[request] or ideas[idea_uuid]!=i2[idea_uuid] or profile!=f2:
            row={"content":row["content"],"state":"unverified","reason":"source_revision_changed"}
        emit(row)
    print("JUDYLAHISTORY_CALLS="+json.dumps(calls,separators=(",",":")),flush=True)
    print("JUDYLAHISTORY_BYTES="+json.dumps(decoded,separators=(",",":")),flush=True)
    print("JUDYLAHISTORY_READONLY_COMPLETE=PASS",flush=True)

def selftest():
    v="voice000000";t="test"
    r={"history_item_id":"history123","request_id":"r","voice_id":v,"model_id":MODEL,"source":"TTS","text":t,"date_unix":10,"content_type":"audio/mpeg"}
    a=summarize_history([r,r],v,1,20,[t],script_fingerprint,script_fingerprint(v,t))
    assert a["sceneCandidateCounts"]==[1] and a["completeScriptClaimCandidates"]==1 and not a["providerWaveformIdentityVerified"]
    b=summarize_history([r,dict(r,history_item_id="history456")],v,1,20,[t],script_fingerprint,script_fingerprint(v,t))
    assert b["ambiguousSceneMetadataCandidates"]==1
    print("JUDYLAHISTORY_SELFTEST=PASS")
if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:selftest()
    else:main()
