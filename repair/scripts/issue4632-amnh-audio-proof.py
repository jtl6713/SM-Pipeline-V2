"""Read-only proof of existing AMNH Story narration for the blocked parent.

No provider synthesis, upload, claim mutation, production admission or approval.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sys

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
REQUEST = "recI0HgH0MnbQ6QAc"
PARENT = "reczd1uarZikexXAh"
PROFILE = "63c2e81b-0cd1-423d-a033-11366e69bdee"
JOB = "spj-fdf8828cf953"
LEASE = "tts-lease:1797300819417:a50e73f8f5d2:8809d29a401b3b36"
VOICE = "hv8WzBOrsvuSUeIQGOCM"
SCRIPT = "When rain hits New York City, head to the American Museum of Natural History."
SCRIPT_SHA = "1d92519162af3f96cffa09f3ac2cd6446fe3c22070b06092e20a6b8f01e378af"
FINGERPRINT = "83ef90540c3dc14fdd5e93fa9d9470bc7234d46d1f52729e730a7db3ffe7751d"
AUDIO_SHA = "86f4032f3691e9087ba8422de4cf537f9208a49e7740068b077be71bacadf775"
AUDIO_URL = "https://media.chicagoshining.com/studio/previews/story-voiceover/"+PARENT+"/"+FINGERPRINT+".mp3"
TARGETS = {13106:"recOdVNx8GYPAqc52",13107:"recJnc3Ss5O7rfGOD",13108:"recb3DRj4PIE4NtlS"}
SIBLINGS = {13007:"recHeZNMQfABGcj5a",13109:"rec9I9pmTsBDTYJWU",13110:"reccgRGJuKOZ1Cu38"}

def need(condition, reason):
    if not condition:
        raise ValueError(reason)

def receipt(value):
    if isinstance(value,str):
        value=json.loads(value)
    return value if isinstance(value,dict) else {}

def validate(parent, request, claim, outputs):
    e=parent.get("extras") or {}; job=request.get("production_job") or {}
    need(parent.get("airtable_record_id")==PARENT and parent.get("content_number")==2503
         and parent.get("content_profile_id")==PROFILE and parent.get("production_request_id")==request.get("id")
         and request.get("airtable_record_id")==REQUEST and request.get("promoted_content_item_id")==parent.get("id")
         and request.get("request_status")=="Promoted" and job.get("job_id")==JOB
         and job.get("step") in ("blocked","escalated") and job.get("error")=="voiceover_claim_or_attempt_reconciliation_required"
         and parent.get("voiceover_status")=="Ready" and e.get("Voiceover_Normalization_Details")==LEASE
         and e.get("Voice_ID")==VOICE and e.get("Voiceover_Script")==SCRIPT
         and not e.get("Voiceover_URL") and not e.get("Voiceover_Google_Drive_File_ID"),"original_parent_changed")
    need(hashlib.sha256(SCRIPT.encode()).hexdigest()==SCRIPT_SHA,"script_hash")
    lines=re.findall(r"(?m)^\[timed-script\][ \t]+([^\r\n]+)",request.get("production_notes") or "")
    need(len(lines)==1,"timed_script_identity")
    timed=json.loads(lines[0]); segments=timed.get("segments") or []
    need(timed.get("mode")=="timed_script" and timed.get("timing_mode")=="authoritative"
         and len(segments)==1 and segments[0].get("voiceover_text")==SCRIPT
         and float(segments[0].get("duration_seconds") or 0)>=4.133,"timed_script_not_compatible")
    need(claim.get("content_record_id")==PARENT and claim.get("state")=="verified"
         and claim.get("fingerprint")==FINGERPRINT and claim.get("profile_id")==PROFILE
         and claim.get("voice_id")==VOICE and claim.get("script_sha256")==SCRIPT_SHA
         and claim.get("normalized_sha256")==AUDIO_SHA and claim.get("provider_receipt",{}).get("requested_voice_id")==VOICE
         and claim.get("provider_receipt",{}).get("request_id") and claim.get("provider_receipt",{}).get("history_item_id"),"story_claim_not_exact")
    by_number={o.get("output_number"):o for o in outputs}
    need(len(outputs)==6 and set(by_number)==set(TARGETS)|set(SIBLINGS),"family_not_exact")
    for n,rid in (TARGETS|SIBLINGS).items():
        o=by_number[n]
        need(o.get("airtable_record_id")==rid and o.get("content_item_id")==parent.get("id")
             and o.get("content_profile_id")==PROFILE,"output_identity_changed")
    need(by_number[13007].get("do_not_publish") is True,"held_sibling_changed")
    for n in TARGETS:
        o=by_number[n]
        need(o.get("output_status")=="In Production" and o.get("review_status")=="Pending Review"
             and o.get("publish_status")=="Not Ready" and o.get("do_not_publish") is False
             and o.get("auto_publish_enabled") is False and not o.get("production_approved_at")
             and not o.get("scheduled_post_date") and not o.get("studio_scheduled_at")
             and not o.get("youtube_scheduled_publish_at") and not o.get("published_at")
             and not o.get("final_file_url") and not o.get("studio_preview_url") and not o.get("remotion_job_id")
             and not (o.get("error_messages") or {}).get("Voiceover_URL"),"target_not_pristine")
    for n in (13109,13110):
        o=by_number[n]; r=receipt((o.get("error_messages") or {}).get("Studio_Story_Voiceover_Receipt_JSON"))
        need(r.get("state")=="verified" and r.get("url")==AUDIO_URL and r.get("text")==SCRIPT
             and r.get("sha256")==AUDIO_SHA and r.get("fingerprint")==FINGERPRINT
             and r.get("voice_id")==VOICE and r.get("profile_id")==PROFILE
             and r.get("script_sha256")==SCRIPT_SHA and r.get("provider_receipt")==claim.get("provider_receipt")
             and o.get("final_file_url") and o.get("studio_preview_url"),"story_sibling_evidence_changed")
    return True

def main():
    import requests
    from dotenv import dotenv_values
    need((ROOT/".env").is_file(),"runner_environment_missing")
    env=dotenv_values(ROOT/".env")
    need(str(env.get("SUPABASE_URL") or "").rstrip("/")==PROJECT,"wrong_project")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip(); need(bool(key),"canonical_key_missing")
    os.chdir(ROOT);sys.path.insert(0,str(ROOT))
    from audio.voiceover_duration import probe_audio_duration_bytes
    from audio.speech_activity import probe_max_volume_db
    with requests.Session() as session:
        session.trust_env=False
        def get(url,headers=None,params=None,maximum=4*1024*1024):
            with session.get(url,headers=headers,params=params,timeout=(5,25),allow_redirects=False,stream=True) as r:
                need(r.status_code==200,"read_http_failed")
                b=bytearray()
                for part in r.iter_content(65536):
                    b.extend(part);need(len(b)<=maximum,"read_limit_exceeded")
                return bytes(b)
        headers={"apikey":key,"Authorization":"Bearer "+key,"Accept":"application/json"}
        def rows(table,params):
            need(table in {"production_requests","content_items","platform_outputs","studio_story_narration_claims"},"table_scope")
            result=json.loads(get(PROJECT+"/rest/v1/"+table,headers,params))
            need(isinstance(result,list),"canonical_result_invalid");return result
        def one(table,params):
            data=rows(table,params);need(len(data)==1,"canonical_identity_missing");return data[0]
        def snapshot():
            p=one("content_items",{"airtable_record_id":"eq."+PARENT,"select":"*","limit":2})
            r=one("production_requests",{"airtable_record_id":"eq."+REQUEST,"select":"*","limit":2})
            c=one("studio_story_narration_claims",{"content_record_id":"eq."+PARENT,"select":"*","limit":2})
            o=rows("platform_outputs",{"content_item_id":"eq."+p["id"],"select":"*","limit":10,"order":"output_number.asc"})
            validate(p,r,c,o);return p,r,c,o
        before=snapshot()
        audio=get(AUDIO_URL,maximum=8*1024*1024)
        need(len(audio)>=1024 and hashlib.sha256(audio).hexdigest()==AUDIO_SHA,"audio_bytes_changed")
        seconds=probe_audio_duration_bytes(audio); peak=probe_max_volume_db(audio)
        need(abs(seconds-4.133)<=0.12 and peak is not None and peak>=-18,"audio_quality_unverified")
        after=snapshot();need(before==after,"canonical_snapshot_changed")
    print("AMNH_AUDIO_PROOF="+json.dumps({"result":"verified_candidate","outputs":3,
        "bytes":len(audio),"sha256":AUDIO_SHA,"seconds":round(seconds,3),"peak_db":peak,
        "paid_calls":0,"writes":0,"admissions":0},separators=(",",":")),flush=True)

def selftest():
    need(hashlib.sha256(SCRIPT.encode()).hexdigest()==SCRIPT_SHA,"script_hash")
    need(set(TARGETS).isdisjoint(SIBLINGS) and len(TARGETS)==3 and len(SIBLINGS)==3,"scope")
    parent={"id":"parent","airtable_record_id":PARENT,"content_number":2503,"content_profile_id":PROFILE,
            "production_request_id":"request","voiceover_status":"Ready","extras":{
                "Voiceover_Normalization_Details":LEASE,"Voice_ID":VOICE,"Voiceover_Script":SCRIPT}}
    request={"id":"request","airtable_record_id":REQUEST,"promoted_content_item_id":"parent","request_status":"Promoted",
             "production_job":{"job_id":JOB,"step":"blocked","error":"voiceover_claim_or_attempt_reconciliation_required"},
             "production_notes":"[timed-script] "+json.dumps({"mode":"timed_script","timing_mode":"authoritative",
               "segments":[{"voiceover_text":SCRIPT,"duration_seconds":5.6}]})}
    provider={"provider":"elevenlabs","requested_voice_id":VOICE,"request_id":"example","history_item_id":"example"}
    claim={"content_record_id":PARENT,"state":"verified","fingerprint":FINGERPRINT,"profile_id":PROFILE,
           "voice_id":VOICE,"script_sha256":SCRIPT_SHA,"normalized_sha256":AUDIO_SHA,"provider_receipt":provider}
    story={"state":"verified","url":AUDIO_URL,"text":SCRIPT,"sha256":AUDIO_SHA,"fingerprint":FINGERPRINT,
           "voice_id":VOICE,"profile_id":PROFILE,"script_sha256":SCRIPT_SHA,"provider_receipt":provider}
    outputs=[]
    for n,rid in (TARGETS|SIBLINGS).items():
        row={"output_number":n,"airtable_record_id":rid,"content_item_id":"parent","content_profile_id":PROFILE}
        if n in TARGETS:row.update(output_status="In Production",review_status="Pending Review",publish_status="Not Ready",
                                   do_not_publish=False,auto_publish_enabled=False,error_messages={})
        elif n==13007:row["do_not_publish"]=True
        else:row.update(final_file_url="file",studio_preview_url="preview",error_messages={"Studio_Story_Voiceover_Receipt_JSON":json.dumps(story)})
        outputs.append(row)
    validate(parent,request,claim,outputs)
    for index,mutate in enumerate((
        lambda p,r,c,o:p["extras"].update(Voice_ID="other"),
        lambda p,r,c,o:r["production_job"].update(step="done"),
        lambda p,r,c,o:c.update(normalized_sha256="0"*64),
        lambda p,r,c,o:o[0].update(review_status="Approved"),
        lambda p,r,c,o:next(x for x in o if x["output_number"]==13007).update(do_not_publish=False),
        lambda p,r,c,o:o.pop(),
        lambda p,r,c,o:r.update(production_notes=r["production_notes"]+"\n"+r["production_notes"]),
    )):
        p,r,c,o=json.loads(json.dumps([parent,request,claim,outputs]));mutate(p,r,c,o)
        try:validate(p,r,c,o)
        except ValueError:pass
        else:raise AssertionError("unsafe_fixture_accepted_"+str(index))
    print("AMNH_AUDIO_PROOF_SELFTEST=PASS")

if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,ValueError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__
            print("AMNH_AUDIO_PROOF="+json.dumps({"result":"blocked","reason":reason},separators=(",",":")),flush=True)
            sys.exit(1)
