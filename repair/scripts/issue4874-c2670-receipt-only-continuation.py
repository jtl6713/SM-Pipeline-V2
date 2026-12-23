"""Exact receipt-only Story companions and acknowledged producer continuation. No new paid synthesis, new requests, render submission, publishing, or renderer restart."""
import hashlib,json,os,re,sqlite3,sys,time,uuid
from pathlib import Path
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
PINS=json.loads(r'''{"2670":{"key":"recWibsOFxV9a6ie4","request_key":"recg5YM0NKwl8aVZ7","voice":"hv8WzBOrsvuSUeIQGOCM","parent":"49220797-d2f8-41a6-8724-600c3174f119","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","request":"bccbbf59-252f-46f9-a0ae-e76062c15681","job":"spj-25cd8baf731b","lease":"tts-lease:1797987880671:635332330b6a:2d6cd3b3bcd4459b","notes_md5":"046bd2fc780ab76bdd20bd75eef59633","script_sha256":"5306df17852c72537cf523942f5af511415ed18701bf9f60265c15e21800b638","scene_count":6,"missing":[2,3,4,5,6],"candidates":[{"scene":1,"date_unix":1797987910,"request_id":"aSSce97XenlCzfGzdYXl","text_sha256":"bdfb4de3e535e3f8652d3614cec3cb87d877fa1214151e6a3ec6cbab0d9adb25","history_item_id":"XhXLYKxcIFGVPUXsouIh"}],"ambiguous":[],"idea":"42960626-72a3-43f4-82c1-a87ca61076f9","idea_key":"recsNnXfTNitgTQDR","outputs":{"21bca815-f312-4733-8b1a-d919087811f9":{"number":13890,"platform":"Instagram","kind":"Reel","render":null,"publish":"Not Ready","dest":"97cc1291-4e8c-49f7-a015-6a13d6b39118","slot":"2027-01-06T13:35:00+00:00"},"d7bf73e5-20aa-40c2-85e3-3d073a10601d":{"number":13891,"platform":"Facebook","kind":"Reel","render":null,"publish":"Not Ready","dest":"5fc4f204-5794-46ca-8e0c-12c85d944058","slot":"2027-01-01T00:33:00+00:00"},"6cc0ba30-909f-456c-9560-f11dfcc394ae":{"number":13892,"platform":"TikTok","kind":"Video Draft","render":null,"publish":"Not Ready","dest":"c81b12ed-4ca2-40ab-8dbf-ffe850998ad0","slot":"2026-12-23T01:27:00+00:00"},"047cd3b0-74ad-4f71-ab67-9fdec5e995db":{"number":13893,"platform":"YouTube","kind":"Short","render":null,"publish":"Not Ready","dest":"319ac233-a5fc-4853-820a-9a1aedb36ccd","slot":"2027-01-20T03:01:00+00:00"},"4588fd9d-9572-48cc-8e5d-80b97ecde040":{"number":13894,"platform":"Instagram","kind":"Story","render":"Ready for Render","publish":"Ready to Publish","dest":"f696b016-3272-43ee-a8cd-d535bfba19fd","slot":"2027-01-06T13:45:00+00:00"},"b8a4be9e-6fae-4bf9-a738-3bea716e8e7f":{"number":13895,"platform":"Facebook","kind":"Story","render":"Ready for Render","publish":"Ready to Publish","dest":"e9f90918-7c87-4142-91d9-e476b641e82d","slot":"2027-01-01T00:43:00+00:00"}}}}''')
KEY="studio_4874_authorized_measured_narration_v1"
def configure(n):
    global PARENT,REQUEST,REQUEST_REC,IDEA,IDEA_REC,PROFILE,JOB,IDS,PIN,N
    N=n;PIN=PINS[n];PARENT=PIN["parent"];REQUEST=PIN["request"];REQUEST_REC=PIN["request_key"]
    IDEA=PIN["idea"];IDEA_REC=PIN["idea_key"];PROFILE=PIN["profile"];JOB=PIN["job"]
    IDS={k:v["number"] for k,v in PIN["outputs"].items()}
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def mark(key,value="PASS"):print("CONT2670_"+key+"="+str(value),flush=True)
def digest(text):return hashlib.sha256(text.encode()).hexdigest()
def verify_commit(p,r):
    s=p.get("recovery") or {}
    receipt=json.loads((p.get("details") or "").split("\n[runner-narration-v1] ",1)[1])
    need(p.get("content_number")==int(N) and p.get("content_profile_id")==PROFILE and p.get("production_request_id")==REQUEST
         and p.get("voiceover_status")=="Generated" and p.get("voice_url") and p.get("drive_id"),"canonical_parent_not_generated")
    need(r.get("airtable_record_id")==REQUEST_REC and r.get("promoted_content_item_id")==PARENT and r.get("idea_candidate_id")==IDEA
         and r.get("request_status")=="Promoted","request_changed")
    need(s.get("state")=="committed" and s.get("producer_job")==JOB and s.get("parent_id")==PARENT and s.get("request_id")==REQUEST
         and s.get("scene_count")==PIN["scene_count"] and s.get("committed_at") and digest(r.get("production_notes") or "")==s["new_notes_sha256"]
         and digest(p.get("script") or "")==s["source_script_sha256"],"measured_commit_identity_changed")
    need(receipt.get("content_id")==PIN["key"] and receipt.get("voice_id")==PIN["voice"]
         and receipt.get("profile_id")==PROFILE and receipt.get("timeline_sha256")==s["new_timeline_sha256"]
         and receipt.get("script_sha256")==s["source_script_sha256"] and receipt.get("audio_sha256")==s["audio_sha256"]
         and receipt.get("file_id")==p["drive_id"] and receipt.get("url")==p["voice_url"]
         and receipt.get("attempt")==s["original_lease"] and receipt.get("provider_receipts")==s["original_provider_receipts"]
         and len(receipt.get("provider_receipts") or [])==PIN["scene_count"],"narration_receipt_changed")
def scope(outputs,dests,claims):
    need(len(outputs)==len(dests)==6 and {o["id"] for o in outputs}==set(IDS)
         and {d["platform_output_id"] for d in dests}==set(IDS) and len({(o["platform"],o["studio_output_type"]) for o in outputs})==6,"duplicate_or_missing_outputs")
    need(all(o["output_number"]==IDS[o["id"]] and not o["do_not_publish"] and not o["test_run_id"]
             and not o["published_at"] and not o["platform_post_url"] for o in outputs),"output_identity_or_hold_changed")
    # No forced re-admission after another actor has begun work.
    available=all(o["output_status"]=="In Production" and o["review_status"]=="Pending Review" and o["render_status"]==PIN["outputs"][o["id"]]["render"] and o["platform"]==PIN["outputs"][o["id"]]["platform"] and o["studio_output_type"]==PIN["outputs"][o["id"]]["kind"]
                  and not any(o.get(k) for k in ("remotion_job_id","production_approved_at","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","final_file_url","studio_preview_url"))
                  and o.get("auto_publish_enabled") is False
                  and (not o.get("publish_hold_set_at") or (o.get("publish_hold_released_at") and o["publish_hold_released_at"]>=o["publish_hold_set_at"])) for o in outputs)
    return available and not claims
def local_ownerless(path,owned=None):
    with sqlite3.connect(path.resolve(strict=True).as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        owners=db.execute("SELECT COUNT(*) FROM producer_jobs WHERE request_id IN (?,?)",(REQUEST_REC,REQUEST)).fetchone()[0]
        leases=db.execute("SELECT COUNT(*) FROM resource_leases WHERE lease_key IN (?,?,?,?) AND lease_until>? AND (token IS NULL OR token<>?)",(REQUEST_REC,REQUEST,IDEA_REC,IDEA,time.time(),owned or "no_recovery_token")).fetchone()[0]
        receipts=db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(REQUEST_REC,JOB)).fetchone()[0]
        db.rollback()
    return owners==leases==receipts==0
def sqlite_busy(exc):
    code=getattr(exc,"sqlite_errorcode",None)
    if isinstance(code,int):return code & 255 in {sqlite3.SQLITE_BUSY,sqlite3.SQLITE_LOCKED}
    return str(exc).lower() in {"database is locked","database table is locked","database is busy"}
def check_latch(job):
    heal=job.get("heal") or {}; escalation=heal.get("selected_photo_escalation") or {}
    need(job.get("job_id")==JOB and job.get("step")=="escalated" and job.get("route")=="uploaded:photo_sequence"
        and job.get("error")=="voiceover_claim_or_attempt_reconciliation_required" and not job.get("paused") and not job.get("lease_token")
        and isinstance(job.get("selected_photo_identity"),dict) and heal.get("resume_count")==heal.get("max_resumes")==3
        and heal.get("last_step")=="audio" and heal.get("recovery_class")=="unknown_technical_failure"
        and escalation.get("status")=="acknowledged" and escalation.get("owner")=="quality_agent"
        and escalation.get("reason")=="technical_recovery_exhausted"
        and not heal.get("verified_4874_receipt_only_continuation"),"not_exact_acknowledged_narration_escalation")
def next_checkpoint(job,stage,step,with_step):
    check_latch(job)
    need(step=="stamp" and stage["state"]=="committed","normal_next_stage_not_stamp")
    heal={**job["heal"],"verified_4874_receipt_only_continuation":{
        "schema":"studio.4874.receipt-only-continuation.1","source_job":JOB,
        "authority":"owner_requested_verified_original_audio_repair","audio_sha256":stage["audio_sha256"],
        "timeline_sha256":stage["new_timeline_sha256"],"commit_at":stage["committed_at"],
        "previous_step":"escalated","previous_error":job["error"],"resume_count_preserved":3}}
    desired=with_step({**job,"heal":heal},step,error=None,detail="Verified original narration repaired; continue ordinary stamp")
    need(desired["job_id"]==JOB and desired["selected_photo_identity"]==job["selected_photo_identity"]
        and desired["heal"]["resume_count"]==3 and desired["heal"]["selected_photo_escalation"]==job["heal"]["selected_photo_escalation"],
        "continuation_history_changed")
    return desired

def story_scope(parent,outputs):
    from studio_produce.story_voiceover import needs_story_voiceover,story_text_for_output,story_seconds,fingerprint,exact_story_snapshot,RECEIPT
    from render.fields import field,field_str,parse_json_field
    from p2.elevenlabs_client import resolve_content_voice_id
    stories=[x for x in outputs if field_str(x,"Studio_Output_Type")=="Story"]
    expected={v["number"] for v in PIN["outputs"].values() if v["kind"]=="Story"}
    need(len(stories)==2 and {int(field(x,"Output_ID")) for x in stories}==expected,"story_scope_changed")
    for x in stories:
        need(needs_story_voiceover(x) and field_str(x,"Output_Status")=="In Production"
             and field_str(x,"Review_Status")=="Pending Review"
             and field(x,"Do_Not_Publish") is False and field(x,"Auto_Publish_Enabled") in (None,False),"story_guard_changed")
        exact_story_snapshot(x,parent["id"])
    return stories

def cache_story(client,gov,settings,p,r,canonical,parent,outputs,rows,one,token):
    from airtable.constants import PLATFORM_OUTPUTS_TABLE,CONTENT_ITEMS_TABLE
    from render.fields import field,field_str,parse_json_field
    from studio_produce.timed_script import timed_script_from_request
    from studio_produce.story_voiceover import story_text_for_output,story_seconds,fingerprint,checked_voice,exact_story_snapshot,matching_story_claims,RECEIPT
    from p2.elevenlabs_client import resolve_content_voice_id
    from p2.normalizer_client import normalize_voiceover
    from p2.constants import PIPELINE_SETTING_NORMALIZER_URL
    from studio_produce.story_history_recovery import download_receipted_history
    from studio_produce.story_generation_claim import TABLE
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from supabase_pipeline import _rest
    from datetime import datetime,timezone
    from urllib.parse import quote
    # Original selected opening scene only; never alter creative text to fit cache.
    stage=p["recovery"];original=stage["original_provider_receipts"][0];pin=PIN["candidates"][0]
    history=stage["history_readback"][0]
    t=timed_script_from_request({"fields":{"Production_Notes":r["production_notes"]}})
    text=t["segments"][0]["voiceover_text"]
    need(len(t["segments"])==PIN["scene_count"] and t["segments"][0]["index"]==1
         and digest(text)==pin["text_sha256"]==original["text_sha256"]
         and original["history_item_id"]==pin["history_item_id"] and original["request_id"]==pin["request_id"]
         and original["date_unix"]==pin["date_unix"] and history["history_audio_sha256"]==original["audio_sha256"],"opening_receipt_changed")
    need(resolve_content_voice_id(parent,client=client)==PIN["voice"],"story_narrator_changed")
    stories=story_scope(parent,outputs)
    for x in stories:
        need(story_text_for_output(x,parent)==text,"opening_scene_not_exact_story_text")
    # Do not start additional paid synthesis if another claim exists.
    def own():
        need(local_ownerless(gov.database_path(),token) and gov.renew_worker_heavy(IDEA_REC,token)
             and not gov.admission_paused() and not gov.circuit_open(),"story_checkpoint_owner_changed")
    with gov.resource_slot("story_voiceover",key=parent["id"],limit=1,wait_seconds=0):
        own()
        current_parent=client.get_record(CONTENT_ITEMS_TABLE,parent["id"])
        need(field_str(current_parent,"Voiceover_URL")==p["voice_url"] and digest(field_str(current_parent,"Voiceover_Script"))==stage["source_script_sha256"]
             and resolve_content_voice_id(current_parent,client=client)==PIN["voice"],"story_parent_changed")
        live=[client.get_record(PLATFORM_OUTPUTS_TABLE,x["id"]) for x in stories]
        for before,x in zip(stories,live):
            need(exact_story_snapshot(x,parent["id"])==exact_story_snapshot(before,parent["id"]) and story_text_for_output(x,current_parent)==text,"story_snapshot_changed")
        store=R2UploadClient(pipeline_settings(client));data=None;cache={}
        for x in live:
            cap=story_seconds(x);fp=fingerprint(parent["id"],PIN["voice"],text,cap)
            key="studio/previews/story-voiceover/"+parent["id"]+"/"+fp+".mp3";url="https://media.chicagoshining.com/"+key
            existing=parse_json_field(field(x,RECEIPT)) or {}
            claims=matching_story_claims(client,current_parent,x["id"],fp,url)
            durable=rows(TABLE,{"content_record_id":"eq."+parent["id"],"fingerprint":"eq."+fp,"select":"fingerprint,state,normalized_sha256"})
            need(not durable,"unexpected_durable_story_generation_attempt")
            if existing or claims:
                need(all(c.get("receipt_origin")=="owner_authorized_original_scene_reuse" and c.get("original_scene_receipt")==original and c.get("state") in ("prepared","verified") for c in claims)
                     and len({c.get("sha256") for c in claims})==1 and all(c.get("text")==text for c in claims),"prior_story_attempt_reconcile_no_paid")
                known=claims[0]["sha256"];aud=store.read_story_audio(key,known)
                need(hashlib.sha256(aud).hexdigest()==known,"story_cache_digest")
                checked_voice(aud,cap);data=aud
            else:
                need(not store.story_audio_exists(key),"unreceipted_story_cache_requires_reconcile")
                if data is None:
                    raw=download_receipted_history(original,text,PIN["voice"])
                    need(hashlib.sha256(raw).hexdigest()==original["audio_sha256"],"opening_bytes_changed")
                    _,data=normalize_voiceover(raw,filename="4874-original-opening.mp3",normalizer_base_url=pipeline_settings(client).get(PIPELINE_SETTING_NORMALIZER_URL))
                checked_voice(data,cap)
            sh=hashlib.sha256(data).hexdigest()
            receipt={"fingerprint":fp,"state":"prepared","url":url,"sha256":sh,"text":text,
                     "receipt_origin":"owner_authorized_original_scene_reuse","original_scene_receipt":original}
            # Staged cache may be shared by sibling Stories if independent timeline fingerprint agrees.
            if fp in cache:need(cache[fp]==sh,"story_cache_conflict")
            else:
                own()
                if not store.story_audio_exists(key):store.put_object(key,data,"audio/mpeg")
                need(store.read_story_audio(key,sh)==data,"story_cache_readback_failed")
                cache[fp]=sh
            if existing:
                need(existing.get("fingerprint")==fp and existing.get("sha256")==sh,"story_receipt_conflict")
                continue
            oid=next(z["id"] for z in canonical if z["airtable_record_id"]==x["id"])
            row=one("platform_outputs",{"id":"eq."+oid,"select":"id,updated_at,output_status,review_status,render_status,remotion_job_id,do_not_publish,auto_publish_enabled,error_messages"})
            # Existing compatibility receipt lives in the canonical output JSON bag.
            latest=client.get_record(PLATFORM_OUTPUTS_TABLE,x["id"])
            need(exact_story_snapshot(latest,parent["id"])==exact_story_snapshot(x,parent["id"])
                 and not field(latest,RECEIPT) and row["output_status"]=="In Production" and row["review_status"]=="Pending Review"
                 and row["render_status"]=="Ready for Render" and row["remotion_job_id"] is None and row["do_not_publish"] is False and row["auto_publish_enabled"] is False
                 and not (row.get("error_messages") or {}).get(RECEIPT),"story_receipt_fence_changed")
            own()
            bag={**(row.get("error_messages") or {}),RECEIPT:json.dumps(receipt,separators=(",",":"))}
            patched=_rest(settings,"platform_outputs?id=eq."+oid+"&updated_at=eq."+quote(row["updated_at"],safe="")+"&select=id",
                          "PATCH",{"error_messages":bag,"updated_at":datetime.now(timezone.utc).isoformat()},prefer="return=representation")
            need(len(patched)==1 and patched[0]["id"]==oid,"story_receipt_cas_not_confirmed")
            readback=client.get_record(PLATFORM_OUTPUTS_TABLE,x["id"])
            need(parse_json_field(field(readback,RECEIPT))==receipt,"story_receipt_readback_failed")
            mark("STORY_CACHE_VERIFIED",str(field(x,"Output_ID")))
        mark("STORIES_ZERO_PAID",N)

def verify_story_cache(client,settings,parent,outputs):
    from studio_produce.story_voiceover import fingerprint,story_text_for_output,story_seconds,checked_voice,RECEIPT
    from render.fields import field,parse_json_field
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    store=R2UploadClient(pipeline_settings(client))
    for x in story_scope(parent,outputs):
        cap=story_seconds(x);text=story_text_for_output(x,parent)
        fp=fingerprint(parent["id"],PIN["voice"],text,cap);receipt=parse_json_field(field(x,RECEIPT)) or {}
        need(receipt.get("fingerprint")==fp and receipt.get("receipt_origin")=="owner_authorized_original_scene_reuse"
             and receipt.get("state") in ("prepared","verified") and receipt.get("text")==text
             and receipt.get("original_scene_receipt",{}).get("history_item_id")==PIN["candidates"][0]["history_item_id"],"story_cache_provenance_unverified")
        key="studio/previews/story-voiceover/"+parent["id"]+"/"+fp+".mp3"
        data=store.read_story_audio(key,receipt["sha256"]);checked_voice(data,cap)

def main():
    mark("FAMILY",N)
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(ROOT/".env")
    need(str(env.get("SUPABASE_URL") or "").rstrip("/")==PROJECT,"project_gate")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    secret=str(env.get("PIPELINE_RUNNER_SHARED_SECRET") or "").strip()
    path=Path(str(env.get("STUDIO_GOVERNOR_DB_PATH") or ""))
    need(key and secret and path.is_absolute(),"credential_or_governor_path_missing")
    db_calls=db_bytes=0
    def rows(table,params):
        nonlocal db_calls,db_bytes
        db_calls+=1
        need(db_calls<=48,"exact_query_budget")
        response=requests.get(PROJECT+"/rest/v1/"+table,params={**params,"limit":7},
                              headers={"apikey":key,"Authorization":"Bearer "+key},timeout=(5,20),allow_redirects=False)
        need(response.status_code==200,"canonical_read_failed")
        db_bytes+=len(response.content)
        need(db_bytes<=512*1024,"projected_response_bound")
        result=response.json();need(isinstance(result,list) and len(result)<=7,"result_bound")
        return result
    def one(table,params):
        found=rows(table,params);need(len(found)==1,"identity_not_unique")
        return found[0]
    def exact_snapshot():
        p=one("content_items",{"id":"eq."+PARENT,"select":"content_number,production_request_id,content_profile_id,voiceover_status,recovery:extras->"+KEY+",details:extras->>Voiceover_Normalization_Details,script:extras->>Voiceover_Script,drive_id:extras->>Voiceover_Google_Drive_File_ID,voice_url:extras->>Voiceover_URL"})
        r=one("production_requests",{"id":"eq."+REQUEST,"select":"airtable_record_id,idea_candidate_id,promoted_content_item_id,request_status,production_job,production_notes"})
        i=one("idea_candidates",{"id":"eq."+IDEA,"select":"status,content_profile_id,hold:payload->>Studio_Hold_At"})
        need(i.get("status")=="Promoted" and i.get("content_profile_id")==PROFILE and not i.get("hold"),"idea_hold_or_identity_changed")
        verify_commit(p,r)
        mark("MEASURED_COMMIT_VERIFIED")
        o=rows("platform_outputs",{"content_item_id":"eq."+PARENT,"order":"id.asc","select":"id,airtable_record_id,output_number,platform,studio_output_type,output_status,render_status,review_status,do_not_publish,test_run_id,published_at,platform_post_url,remotion_job_id,production_approved_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,final_file_url,studio_preview_url,auto_publish_enabled,publish_hold_set_at,publish_hold_released_at,updated_at"})
        d=rows("production_request_outputs",{"production_request_id":"eq."+REQUEST,"enabled":"eq.true","order":"id.asc","select":"id,platform_output_id,scheduled_at,updated_at"})
        claims=rows("studio_render_claims_4403",{"output_id":"in.("+",".join(IDS)+")","state":"in.(claimed,attached)","select":"output_id"})
        available=scope(o,d,claims)
        stage=p["recovery"]
        from datetime import datetime,timezone
        stored={v["id"]:v for v in stage["destination_revisions"]}
        need(len(stored)==6 and all(x["id"] in stored and x["platform_output_id"]==stored[x["id"]]["output_id"]
              and datetime.fromisoformat(x["scheduled_at"].replace("Z","+00:00"))==datetime.fromisoformat(stored[x["id"]]["scheduled_at"].replace("Z","+00:00"))
              for x in d),"posting_reservation_changed")
        job=r.get("production_job") or {}
        need(available,"output_or_claim_changed")
        check_latch(job)
        return p,r,o,d
    h=requests.get("http://127.0.0.1:3350/health",timeout=(5,10),allow_redirects=False)
    need(h.status_code==200,"runner_health_unavailable")
    health=h.json()
    need(health.get("ok") and health.get("studio_write_source")=="supabase" and health.get("supabase_pipeline_writes")
         and health.get("workload_governor_enabled") and health.get("i1_durable_jobs") and not health.get("recovery_read_only"),"runner_health_fence")
    w=requests.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":secret},timeout=(5,10),allow_redirects=False)
    need(w.status_code==200,"governor_health_unavailable")
    workload=w.json()
    need(workload.get("ok") and workload.get("enabled") and workload.get("database_circuit_phase")=="closed"
         and not workload.get("admission_paused") and not workload.get("smv1_maintenance_active"),"governor_health_fence")
    # Existing resume rejects escalated selected-photo jobs even after a
    # verified technical correction. Use the ordinary selected-photo CAS
    # checkpoint exactly once, with original count/acknowledgement preserved.
    from config import load_settings
    try:
        settings=load_settings()
    except ValueError:
        need(not re.fullmatch(r"[0-9]+",os.environ.get("PORT","3350").strip()),"settings_error")
        os.environ["PORT"]="3350"  # isolated recovery child only
        settings=load_settings()
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as gov
    from studio_produce.context import load_request,load_parent,load_outputs,read_job,write_job,read_committed_fanout
    from studio_produce.job import with_step
    from studio_produce.steps import pick_resume_step
    from studio_produce.selected_photo_identity import verify_selected_photo_acceptance,verify_selected_photo_job
    need(settings["supabase_url"]==PROJECT and gov.database_path().resolve(strict=True)==path.resolve(strict=True),"canonical_governor_path_changed")
    token=str(uuid.uuid4())
    for attempt in range(13):
        try:
            need(gov.enabled() and not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open(),"governor_health_fence")
            if not local_ownerless(path,token):
                mark("NO_FORCED_RESUME","existing_owner");return
            denial=[]
            if gov.claim_worker_heavy(IDEA_REC,token,denial=denial): break
            if denial and re.fullmatch(r"[a-z_]+",denial[0]):mark("CAPACITY_REASON",denial[0])
        except sqlite3.OperationalError as exc:
            name=getattr(exc,"sqlite_errorname","UNKNOWN")
            mark("SQLITE_ADMISSION_ERROR",name if re.fullmatch(r"[A-Z_]+",name) else "UNKNOWN")
            need(sqlite_busy(exc),"local_sqlite_nonretryable")
        if attempt==12:raise RuntimeError("governor_capacity_wait_expired")
        mark("CAPACITY_WAIT",attempt+1);time.sleep(25)
    mark("GOVERNOR_ADMITTED")
    try:
        p,r,o,d=exact_snapshot()
        job=r["production_job"]
        client=AirtableClient(settings)
        shaped=load_request(client,REQUEST_REC)
        verify_selected_photo_acceptance(shaped)
        need(read_job(shaped)==job and (shaped.get("_selected_photo_acceptance") or {}).get("request_job")==job
             and (shaped.get("_selected_photo_acceptance") or {}).get("request_notes")==r["production_notes"]
             and verify_selected_photo_job(shaped,job)==job["selected_photo_identity"],"selected_photo_checkpoint_identity_changed")
        parent=load_parent(client,shaped)
        need(parent and parent["id"]==PIN["key"] and (parent.get("fields") or {}).get("Voiceover_URL")==p["voice_url"],"shaped_narration_changed")
        need(gov.renew_worker_heavy(IDEA_REC,token),"governor_lease_lost")
        outputs=load_outputs(client,REQUEST_REC,parent)
        need(len(outputs)==6 and {int(x["fields"]["Output_ID"]) for x in outputs}==set(IDS.values())
             and read_committed_fanout(client,shaped,parent,outputs),"normal_fanout_revalidation_failed")
        cache_story(client,gov,settings,p,r,o,parent,outputs,rows,one,token)
        p2,r2,o2,d2=exact_snapshot()
        need(p2==p and r2==r and d2==d,"family_revision_changed_after_story_cache")
        p,r,o,d=p2,r2,o2,d2
        outputs=load_outputs(client,REQUEST_REC,parent)
        verify_story_cache(client,settings,parent,outputs)
        step=pick_resume_step(shaped,outputs,parent=parent,route=job["route"])
        desired=next_checkpoint(job,p["recovery"],step,with_step)
        # Verify the precise family again directly before atomic CAS. No new
        # requests, no render claims, no budget reset or owner-hold release.
        need(exact_snapshot()==(p,r,o,d),"canonical_scope_changed")
        need(local_ownerless(path,token) and gov.renew_worker_heavy(IDEA_REC,token)
             and not gov.admission_paused() and not gov.circuit_open(),"checkpoint_ownership_lost")
        write_job(client,REQUEST_REC,desired,expected_request=shaped)
        mark("VERIFIED_CONTINUATION_COMMITTED")
    finally:
        gov.release_worker_heavy(IDEA_REC,token)
        mark("PROJECTED_DB_CALLS",db_calls);mark("PROJECTED_DB_BYTES",db_bytes)
    if not local_ownerless(path):
        mark("NO_FORCED_RESUME","existing_owner");return
    # Existing API handles the ordinary governed queue. Never retry an uncertain POST.
    response=requests.post("http://127.0.0.1:3350/jobs/studio-produce/resume",headers={"X-Pipeline-Secret":secret},
                           json={"production_request_record_id":REQUEST_REC},timeout=(5,30),allow_redirects=False)
    need(response.status_code==202,"normal_resume_not_accepted")
    result=response.json()
    need(result.get("accepted") is True and result.get("queued") is True and result.get("production_request_record_id")==REQUEST_REC,"normal_resume_receipt_unverified")
    mark("GOVERNED_RESUME_ACCEPTED",N)
if __name__=="__main__":
    if "--self-test" in sys.argv:
        for n in PINS:
            configure(n);need(len(IDS)==6 and len(set(IDS.values()))==6,"fixture")
            out=[{"id":k,"output_number":v,"platform":PIN["outputs"][k]["platform"],"studio_output_type":PIN["outputs"][k]["kind"],"do_not_publish":False,"test_run_id":None,"published_at":None,"platform_post_url":None,"output_status":"In Production","review_status":"Pending Review","render_status":PIN["outputs"][k]["render"],"auto_publish_enabled":False} for k,v in IDS.items()]
            dest=[{"platform_output_id":k} for k in IDS]
            assert scope(out,dest,[]) and not scope(out,dest,[{}])
            assert not scope([{**out[0],"render_status":"Rendering"},*out[1:]],dest,[])
            job={"job_id":JOB,"step":"escalated","route":"uploaded:photo_sequence","error":"voiceover_claim_or_attempt_reconciliation_required","selected_photo_identity":{"a":"b"},"heal":{"resume_count":3,"max_resumes":3,"last_step":"audio","recovery_class":"unknown_technical_failure","selected_photo_escalation":{"status":"acknowledged","owner":"quality_agent","reason":"technical_recovery_exhausted"}}}
            stage={"state":"committed","audio_sha256":"a","new_timeline_sha256":"b","committed_at":"now"}
            nxt=next_checkpoint(job,stage,"stamp",lambda j,step,**kw:{**j,"step":step,**kw})
            assert nxt["heal"]["resume_count"]==3 and nxt["heal"]["selected_photo_escalation"]==job["heal"]["selected_photo_escalation"]
        mark("SELFTEST")
    else:
        fails=[]
        for n in ("2670",):
            configure(n)
            try:main()
            except Exception as e:
                reason=str(e)
                mark("STOP",n+"_"+(reason if re.fullmatch(r"[a-z_]+",reason) else type(e).__name__))
                fails.append(n)
        need(not fails,"incomplete_exact_continuations")
        mark("ALL_RESUMED")
