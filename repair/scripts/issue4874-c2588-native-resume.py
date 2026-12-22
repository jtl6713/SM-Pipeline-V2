"""#4874: exact C2588 original native-photo producer continuation.
No narration generation, render submission, provider publishing, or manual state write.
Only resume if both physical native outputs have original owned pending manifests.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time

PARENT="4966fc08-9642-4484-b297-2f9c5eb678d2"
PARENT_REC="recmmU904TYwB02zn"
REQUEST="a8d40e3a-94a4-4625-8a6f-ccd060b8f858"
REQUEST_REC="recC1pEFDE89XCu5f"
JOB="spj-a2841f6bc91b"
PROFILE="63c2e81b-0cd1-423d-a033-11366e69bdee"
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
    print("NATIVE2588_"+key+"="+str(value),flush=True)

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

def local_idle(gov):
    path=gov.database_path().resolve(strict=True)
    with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        rows=db.execute("SELECT request_id,state,token,lease_until FROM producer_jobs WHERE request_id IN (?,?)",(REQUEST_REC,REQUEST)).fetchall()
        leases=db.execute("SELECT COUNT(*) FROM resource_leases WHERE lease_key IN (?,?) AND lease_until>?",(REQUEST_REC,REQUEST,time.time())).fetchone()[0]
        db.rollback()
    # Explicit resume is documented to enqueue an absent or idle paused row;
    # never modify active, queued, ambiguous UUID or leased local work.
    need(not leases and (not rows or len(rows)==1 and rows[0][0]==REQUEST_REC and rows[0][1]=="paused"
         and not rows[0][2] and not rows[0][3]),"existing_local_producer_owner")
    mark("LOCAL_STATE","paused" if rows else "absent")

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
    r=read("production_requests",{"id":"eq."+REQUEST,"select":"id,airtable_record_id,promoted_content_item_id,request_status,master_asset_status,output_plan_status,variant_status,production_notes,production_job","limit":1})
    need(len(r)==1,"request_missing")
    rows=read("platform_outputs",{"content_item_id":"eq."+PARENT,"limit":3,
        "select":"id,airtable_record_id,output_number,platform,studio_output_type,platform_output_type,content_item_id,content_profile_id,output_status,review_status,render_status,publish_status,do_not_publish,auto_publish_enabled,test_run_id,remotion_job_id,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,platform_publish_response,publish_hold_reason,publish_hold_set_at,production_approved_at,final_file_url,studio_preview_url,selected_assets,output_caption,publish_retry_eligible,youtube_scheduled_publish_at,platform_publish_response_text,publish_asset_url,publish_hold_source,error_messages"})
    mark("READS",2);mark("ROWS",len(r)+len(rows));mark("DECODED_BYTES",used)
    scope(r[0],rows,pending_gallery,_stale_native_preapproval)
    need(job_is_terminal(r[0]["production_job"]),"job_not_terminal")
    mark("BOTH_NATIVE_PENDING")
    local_idle(gov)
    need(not gov.admission_paused() and not gov.circuit_open(),"resume_fence_changed")
    secret=str(settings.get("pipeline_runner_shared_secret") or "").strip()
    need(bool(secret),"resume_credential_missing")
    # A durable one-time marker makes a transport timeout ambiguous, never a replay.
    marker=ROOT/".native-c2588-spj-a2841f6bc91b-4874-resume-once"
    with marker.open("x",encoding="utf-8") as out: out.write("original-native-resume\n")
    response=requests.post("http://127.0.0.1:3350/jobs/studio-produce/resume",
        headers={"X-Pipeline-Secret":secret},json={"production_request_record_id":REQUEST_REC,"resume":True},
        timeout=(5,30),allow_redirects=False)
    need(response.status_code==202,"normal_resume_not_accepted")
    result=response.json()
    need(result.get("accepted") is True and result.get("queued") is True
         and result.get("production_request_record_id")==REQUEST_REC,"resume_receipt_invalid")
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
    mark("SELFTEST")

if __name__=="__main__":
    try: selftest() if "--self-test" in sys.argv else main()
    except Exception as exc:
        reason=str(exc)
        mark("STOP",reason if re.fullmatch(r"[a-z_0-9]+",reason) else type(exc).__name__)
        sys.exit(1)
