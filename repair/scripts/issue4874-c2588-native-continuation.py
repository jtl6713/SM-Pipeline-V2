"""Exact native-only C2588 continuation after escalation. No TTS, video-render submission, direct database or queue mutation."""
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time
import uuid

PARENT="4966fc08-9642-4484-b297-2f9c5eb678d2"
PARENT_REC="recmmU904TYwB02zn"
REQUEST="a8d40e3a-94a4-4625-8a6f-ccd060b8f858"
REQUEST_REC="recC1pEFDE89XCu5f"
JOB="spj-a2841f6bc91b"
PROFILE="63c2e81b-0cd1-423d-a033-11366e69bdee"
IDEA="c123e855-d028-433b-87b0-6a150a2984a9"
IDEA_REC="recIeZ24mSD3gIreN"
NOTES_MD5="e7b0e747ba40aa6107708040a87c008d"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
OUT={
"84eca426-3154-4bfa-9b81-da2b4808c18c":(13440,"Instagram","Carousel","Instagram Carousel"),
"07800030-c407-4acc-832e-ff9035cf8fad":(13441,"Facebook","Multi-Image Post","Facebook Photo Set")}
AUTH="studio_owner_uploaded_exact_source"
KEY="SM_Studio_Native_Gallery_2873"

def need(ok,reason):
    if not ok: raise RuntimeError(reason)

def mark(key,value="PASS"):
    print("NATIVE4874_"+key+"="+str(value),flush=True)

def scope(r,rows,pending,stale):
    job=r.get("production_job") or {}
    need(r.get("id")==REQUEST and r.get("airtable_record_id")==REQUEST_REC
         and r.get("promoted_content_item_id")==PARENT and r.get("request_status")=="Promoted"
         and r.get("master_asset_status")==r.get("output_plan_status")==r.get("variant_status")=="Ready"
         and job.get("job_id")==JOB and job.get("step") in ("blocked","escalated")
         and job.get("error")=="voiceover_claim_or_attempt_reconciliation_required"
         and not job.get("lease_token") and not job.get("paused")
         and hashlib.md5((r.get("production_notes") or "").encode()).hexdigest()==NOTES_MD5,
         "request_revision_or_scope_changed")
    need(len(rows)==2 and {x.get("id") for x in rows}==set(OUT),"physical_family_changed")
    for x in rows:
        expected=OUT[x["id"]]
        need((x.get("output_number"),x.get("platform"),x.get("studio_output_type"),x.get("platform_output_type"))==expected
             and x.get("content_item_id")==PARENT and x.get("content_profile_id")==PROFILE
             and x.get("output_status")=="In Production" and x.get("render_status")=="Native Photo Route"
             and x.get("review_status")=="Pending Review" and x.get("publish_status")=="Ready to Publish" and x.get("publish_retry_eligible") is True
             and x.get("do_not_publish") is False and x.get("auto_publish_enabled") is False
             and not any(x.get(k) for k in ("test_run_id","remotion_job_id","scheduled_post_date","studio_scheduled_at",
                                          "published_at","platform_post_url","platform_publish_response",
                                          "publish_hold_reason","publish_hold_set_at","production_approved_at",
                                          "final_file_url","studio_preview_url","youtube_scheduled_publish_at",
                                          "platform_publish_response_text","publish_asset_url","publish_hold_source")),
             "output_scope_changed")
        sel=x.get("selected_assets") or {}
        need(sel.get("authority")==AUTH and sel.get("production_request_record_id")==REQUEST_REC
             and isinstance(sel.get("selected_clips"),list) and 1<=len(sel["selected_clips"])<=10
             and not (sel.get(KEY) or {}).get("complete"),"original_native_manifest_unverified")
        need(bool(x.get("output_caption")),"gallery_caption_missing")
        need(stale(x),"installed_stale_preapproval_fence_refused")
        shaped={"id":x.get("airtable_record_id"),"fields":{
             "Platform":x["platform"],"Studio_Output_Type":x["studio_output_type"],
             "Platform_Output_Type":x["platform_output_type"],"Output_Status":x["output_status"],
             "Review_Status":x["review_status"],"Render_Status":x["render_status"],
             "Publish_Status":x.get("publish_status"),"Do_Not_Publish":x["do_not_publish"],
             "Publish_Retry_Eligible":x["publish_retry_eligible"],"Auto_Publish_Enabled":x["auto_publish_enabled"],
             "Error_Messages":x.get("error_messages") or {},
             "Selected_Assets_JSON":json.dumps(sel)}}
        need(pending(shaped),"installed_native_path_not_pending")
    return True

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

def next_checkpoint(job,step,with_step):
    heal=job.get("heal") or {}
    need(job.get("job_id")==JOB and job.get("step")=="escalated" and job.get("route")=="uploaded:native_still"
         and job.get("error")=="voiceover_claim_or_attempt_reconciliation_required" and not job.get("paused") and not job.get("lease_token")
         and not job.get("selected_photo_identity") and heal.get("resume_count")==heal.get("max_resumes")==5
         and heal.get("last_step")=="blocked" and heal.get("last_block_error")==job["error"]
         and not heal.get("verified_4874_native_continuation") and step=="render","exact_native_escalation_or_checkpoint_changed")
    desired=with_step({**job,"heal":{**heal,"verified_4874_native_continuation":{"source_job":JOB,"source_error":job["error"],
                     "previous_step":"escalated","resume_count_preserved":5,"authority":"owner_requested_exact_native_outputs"}}},step,error=None,
                      detail="Original native photo manifests verified; continue ordinary native render path")
    need(desired["job_id"]==JOB and desired["heal"]["resume_count"]==desired["heal"]["max_resumes"]==5,"native_history_changed")
    return desired

def main():
    import requests
    from config import load_settings
    from supabase_pipeline import supabase_configured,studio_write_source
    from studio_produce import workload_governor as gov
    from studio_produce.native_gallery import pending_gallery,_stale_native_preapproval
    from studio_produce.job import job_is_terminal
    # Child-only PORT normalization after observed healthy local Runner.
    try: settings=load_settings()
    except ValueError:
        raw=os.environ.get("PORT","3350")
        need(not re.fullmatch(r"[0-9]+",raw.strip()),"unexpected_settings_value_error")
        h=requests.get("http://127.0.0.1:3350/health",timeout=(5,10),allow_redirects=False)
        need(h.status_code==200 and h.json().get("ok") and h.json().get("studio_write_source")=="supabase","runner_health_gate")
        os.environ["PORT"]="3350"
        settings=load_settings()
    need(supabase_configured(settings) and settings["supabase_url"]==PROJECT
         and studio_write_source(settings)=="supabase" and gov.enabled()
         and not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open(),"authority_gate")
    from dotenv import dotenv_values
    env=dotenv_values(ROOT/".env")
    need(str(env.get("SUPABASE_URL") or "").strip().rstrip("/")==PROJECT,"authority_url_changed")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    need(bool(key),"canonical_credential_missing")
    headers={"apikey":key,"Authorization":"Bearer "+key,"Accept":"application/json"}
    used=0
    def read(table,params):
        nonlocal used
        with requests.get(PROJECT+"/rest/v1/"+table,params=params,headers=headers,timeout=(5,20),allow_redirects=False,stream=True) as res:
            need(res.status_code==200,"canonical_http_"+str(res.status_code))
            raw=bytearray()
            for b in res.iter_content(16384):
                raw.extend(b)
                need(used+len(raw)<=512*1024,"canonical_egress_bound")
        used+=len(raw)
        data=json.loads(raw);need(isinstance(data,list),"canonical_response_invalid")
        return data
    from airtable.client import AirtableClient
    from studio_produce.context import load_request,load_parent,load_outputs,read_job,write_job,read_committed_fanout
    from studio_produce.steps import pick_resume_step
    from studio_produce.job import with_step
    def snapshot():
        r=read("production_requests",{"id":"eq."+REQUEST,"select":"id,airtable_record_id,promoted_content_item_id,idea_candidate_id,request_status,master_asset_status,output_plan_status,variant_status,production_notes,production_job,updated_at","limit":1})
        need(len(r)==1 and r[0].get("idea_candidate_id")==IDEA,"request_missing")
        i=read("idea_candidates",{"id":"eq."+IDEA,"select":"id,airtable_record_id,status,content_profile_id,hold:payload->>Studio_Hold_At","limit":1})
        need(len(i)==1 and i[0]["airtable_record_id"]==IDEA_REC and i[0]["status"]=="Promoted" and i[0]["content_profile_id"]==PROFILE and not i[0]["hold"],"idea_scope_changed")
        rows=read("platform_outputs",{"content_item_id":"eq."+PARENT,"limit":3,"order":"id.asc",
            "select":"id,airtable_record_id,output_number,platform,studio_output_type,platform_output_type,content_item_id,content_profile_id,output_status,review_status,render_status,publish_status,do_not_publish,auto_publish_enabled,test_run_id,remotion_job_id,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,platform_publish_response,publish_hold_reason,publish_hold_set_at,production_approved_at,final_file_url,studio_preview_url,selected_assets,output_caption,publish_retry_eligible,youtube_scheduled_publish_at,platform_publish_response_text,publish_asset_url,publish_hold_source,error_messages,updated_at"})
        d=read("production_request_outputs",{"production_request_id":"eq."+REQUEST,"enabled":"eq.true","limit":3,"order":"id.asc","select":"id,platform_output_id,scheduled_at,updated_at"})
        claims=read("studio_render_claims_4403",{"output_id":"in.("+",".join(OUT)+")","state":"in.(claimed,attached)","select":"output_id","limit":1})
        need(len(d)==2 and {x["platform_output_id"] for x in d}==set(OUT) and not claims,"native_destinations_or_render_ownership_changed")
        scope(r[0],rows,pending_gallery,_stale_native_preapproval)
        need(job_is_terminal(r[0]["production_job"]),"job_not_terminal")
        return r,i,rows,d
    path=gov.database_path().resolve(strict=True);token=str(uuid.uuid4())
    for attempt in range(10):
        need(not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open(),"governor_health_fence")
        if not local_ownerless(path,token):
            mark("NO_FORCED_RESUME","existing_owner");return
        denial=[]
        try:
            if gov.claim_worker_heavy(IDEA_REC,token,denial=denial):break
        except sqlite3.OperationalError as exc:need(sqlite_busy(exc),"local_sqlite_nonretryable")
        if attempt==9:raise RuntimeError("governor_capacity_wait_expired")
        mark("CAPACITY_WAIT",attempt+1);time.sleep(20)
    mark("GOVERNOR_ADMITTED")
    try:
        baseline=snapshot();r=baseline[0][0];job=r["production_job"]
        client=AirtableClient(settings);shaped=load_request(client,REQUEST_REC)
        need(read_job(shaped)==job,"canonical_job_changed")
        parent=load_parent(client,shaped);need(parent and parent["id"]==PARENT_REC,"native_parent_changed")
        outputs=load_outputs(client,REQUEST_REC,parent)
        need(len(outputs)==2 and {int(x["fields"]["Output_ID"]) for x in outputs}=={13440,13441}
             and all(pending_gallery(x) for x in outputs) and read_committed_fanout(client,shaped,parent,outputs),"native_fanout_or_source_changed")
        step=pick_resume_step(shaped,outputs,parent=parent,route=job["route"])
        desired=next_checkpoint(job,step,with_step)
        need(snapshot()==baseline and local_ownerless(path,token) and gov.renew_worker_heavy(IDEA_REC,token)
             and not gov.admission_paused() and not gov.circuit_open(),"native_checkpoint_ownership_changed")
        write_job(client,REQUEST_REC,desired,expected_request=shaped)
        mark("VERIFIED_NATIVE_CONTINUATION_COMMITTED")
    finally:
        gov.release_worker_heavy(IDEA_REC,token)
        mark("DECODED_BYTES",used)
    if not local_ownerless(path):
        mark("NO_FORCED_RESUME","existing_owner");return
    secret=str(settings.get("pipeline_runner_shared_secret") or "").strip();need(bool(secret),"resume_credential_missing")
    response=requests.post("http://127.0.0.1:3350/jobs/studio-produce/resume",headers={"X-Pipeline-Secret":secret},
        json={"production_request_record_id":REQUEST_REC},timeout=(5,30),allow_redirects=False)
    need(response.status_code==202,"normal_resume_not_accepted")
    result=response.json()
    need(result.get("accepted") is True and result.get("queued") is True and result.get("production_request_record_id")==REQUEST_REC,"resume_receipt_invalid")
    mark("GOVERNED_RESUME_ACCEPTED")

def selftest():
    r={"id":REQUEST,"airtable_record_id":REQUEST_REC,"promoted_content_item_id":PARENT,
       "request_status":"Promoted","master_asset_status":"Ready","output_plan_status":"Ready","variant_status":"Ready",
       "production_job":{"job_id":JOB,"step":"blocked","error":"voiceover_claim_or_attempt_reconciliation_required"},
       "production_notes":"fixture"}
    rows=[]
    for ident,(number,platform,kind,mapping) in OUT.items():
        rows.append({"id":ident,"output_number":number,"platform":platform,"studio_output_type":kind,
          "platform_output_type":mapping,"content_item_id":PARENT,"content_profile_id":PROFILE,
          "output_status":"In Production","review_status":"Pending Review","render_status":"Native Photo Route",
          "publish_status":"Ready to Publish","publish_retry_eligible":True,"do_not_publish":False,"auto_publish_enabled":False,
          "selected_assets":{"authority":AUTH,"production_request_record_id":REQUEST_REC,"selected_clips":[{"source_asset_id":"one"}]},
          "output_caption":"fixture"})
    global NOTES_MD5
    NOTES_MD5=hashlib.md5(b"fixture").hexdigest()
    assert scope(r,rows,lambda x:True,lambda x:True)
    for fn in (lambda:scope(r,rows[:1],lambda x:True,lambda x:True),
               lambda:scope(r,[dict(rows[0],do_not_publish=True),rows[1]],lambda x:True,lambda x:True),
               lambda:scope(r,[dict(rows[0],selected_assets={}),rows[1]],lambda x:True,lambda x:True),
               lambda:scope(r,rows,lambda x:False,lambda x:True),
               lambda:scope(dict(r,production_job={"job_id":"new"}),rows,lambda x:True,lambda x:True),
               lambda:scope(r,rows,lambda x:True,lambda x:False)):
        try: fn()
        except RuntimeError: pass
        else: raise AssertionError("unsafe_scope_accepted")
    job={"job_id":JOB,"step":"escalated","route":"uploaded:native_still","error":"voiceover_claim_or_attempt_reconciliation_required","heal":{"resume_count":5,"max_resumes":5,"last_step":"blocked","last_block_error":"voiceover_claim_or_attempt_reconciliation_required"}}
    desired=next_checkpoint(job,"render",lambda j,step,**kw:{**j,"step":step,**kw})
    assert desired["heal"]["resume_count"]==5 and desired["heal"]["max_resumes"]==5
    for step in ("audio","stamp","done"):
        try:next_checkpoint(job,step,lambda j,s,**kw:j)
        except RuntimeError:pass
        else:raise AssertionError("unsafe_native_step")
    mark("SELFTEST")

if __name__=="__main__":
    try: selftest() if "--self-test" in sys.argv else main()
    except Exception as exc:
        reason=str(exc)
        mark("STOP",reason if re.fullmatch(r"[a-z_0-9]+",reason) else type(exc).__name__)
        sys.exit(1)
