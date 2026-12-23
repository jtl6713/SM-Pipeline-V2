"""Exact C2588 native galleries: no paid narration or video render. Ordinary cover only if original cover is confirmed absent; installed gallery builder and Factory gate."""
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time
import uuid
import threading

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
PLACEHOLDER_DRIVE="1KOcRgUEYCwFjhQjsYtE1ZiAteTwkCRgL"
EXACT_SOURCE_PLACEHOLDER="https://media.chicagoshining.com/studio/previews/item4/recC1pEFDE89XCu5f/ITEM4-VARIANT-fill-crop-v2-recC1pEFDE89XCu5f-c375afdbd81b4e5686-4x5-"+PLACEHOLDER_DRIVE+".jpg"
KEY="SM_Studio_Native_Gallery_2873"

def need(ok,reason):
    if not ok: raise RuntimeError(reason)

def mark(key,value="PASS"):
    print("GALLERY4874C_"+key+"="+str(value),flush=True)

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

def verify_job(job):
    heal=job.get("heal") or {};prior=heal.get("verified_4874_native_continuation") or {}
    need(job.get("job_id")==JOB and job.get("step") in ("blocked","escalated") and job.get("route")=="uploaded:native_still"
         and job.get("error")=="voiceover_claim_or_attempt_reconciliation_required" and not job.get("paused") and not job.get("lease_token")
         and not job.get("selected_photo_identity") and heal.get("resume_count")==heal.get("max_resumes")==5
         and ((prior.get("source_job")==JOB and prior.get("resume_count_preserved")==5 and prior.get("source_error")==job["error"])
              or (not prior and job["step"]=="escalated" and heal.get("last_step")=="blocked"
                  and heal.get("last_block_error")==job["error"] and heal.get("escalated_at")=="2026-12-23T04:42:52.535Z"
                  and heal.get("notified_at")=="2026-12-23T04:42:52.535Z")),
         "exact_native_dependency_reconciliation_changed")
def finished_checkpoint(job,markers,with_step):
    verify_job(job)
    need(set(markers)=={13440,13441} and all(m.get("complete") is True and m.get("human_approval_required") is True
            and m.get("provider_writes")==0 and m.get("slide_count")==3 and re.fullmatch("[a-f0-9]{64}",str(m.get("package_sha256"))) for m in markers.values()),
         "native_review_receipt_incomplete")
    return with_step({**job,"heal":{**job["heal"],"verified_4874_native_gallery_completion":{
          "source_job":JOB,"resume_count_preserved":5,"outputs":{str(k):v["package_sha256"] for k,v in markers.items()},
          "scope":"native_only_no_narration_required","human_approval_required":True}}},"done",error=None,detail="Both exact native photo galleries verified for Factory review")
def main():
    import requests
    from config import load_settings
    from supabase_pipeline import supabase_configured,studio_write_source
    from studio_produce import workload_governor as gov
    from studio_produce import native_gallery as ng
    from studio_produce.native_gallery import pending_gallery,_stale_native_preapproval,complete_gallery,verified_gallery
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
    from studio_produce.context import load_request,load_parent,load_outputs,read_job,read_committed_fanout
    from studio_produce.steps import _output_file_ready,_output_missing_review_cover
    from studio_produce.job import with_step
    from studio_produce.thumbnail import ensure_platform_thumbnails,is_designed_cover_url
    from render.fields import field,field_str,parse_json_field
    from airtable.constants import PLATFORM_OUTPUTS_TABLE,CONTENT_ITEMS_TABLE
    from supabase_pipeline import _rest
    from integrations.google_drive import GoogleDriveClient
    from p2.constants import THUMBNAIL_DRIVE_FOLDER_ID
    from urllib.parse import quote
    from datetime import datetime,timezone
    def one(table,params):
        rs=read(table,{**params,"limit":2});need(len(rs)==1,"exact_canonical_identity_missing");return rs[0]
    def initial_snapshot():
        r=one("production_requests",{"id":"eq."+REQUEST,"select":"id,airtable_record_id,promoted_content_item_id,idea_candidate_id,request_status,master_asset_status,output_plan_status,variant_status,production_notes,production_job,updated_at"})
        need(r.get("idea_candidate_id")==IDEA,"request_missing")
        verify_job(r["production_job"])
        i=one("idea_candidates",{"id":"eq."+IDEA,"select":"id,airtable_record_id,status,content_profile_id,hold:payload->>Studio_Hold_At"})
        need(i["airtable_record_id"]==IDEA_REC and i["status"]=="Promoted" and i["content_profile_id"]==PROFILE and not i["hold"],"idea_scope_changed")
        rows=read("platform_outputs",{"content_item_id":"eq."+PARENT,"limit":3,"order":"id.asc",
            "select":"id,airtable_record_id,output_number,platform,studio_output_type,platform_output_type,content_item_id,content_profile_id,output_status,review_status,render_status,publish_status,do_not_publish,auto_publish_enabled,test_run_id,remotion_job_id,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,platform_publish_response,publish_hold_reason,publish_hold_set_at,production_approved_at,final_file_url,studio_preview_url,selected_assets,output_caption,publish_retry_eligible,youtube_scheduled_publish_at,platform_publish_response_text,publish_asset_url,publish_hold_source,error_messages,updated_at,thumbnail_url,aspect_ratio"})
        d=read("production_request_outputs",{"production_request_id":"eq."+REQUEST,"enabled":"eq.true","limit":3,"order":"id.asc","select":"id,platform_output_id,platform,output_type,scheduled_at,updated_at"})
        claims=read("studio_render_claims_4403",{"output_id":"in.("+",".join(OUT)+")","state":"in.(claimed,attached)","select":"output_id","limit":1})
        need(len(d)==2 and {x["platform_output_id"] for x in d}==set(OUT) and not claims,"native_destinations_or_render_ownership_changed")
        scope(r,rows,pending_gallery,_stale_native_preapproval)
        need(all(len(x["selected_assets"]["selected_clips"])==2 and x["aspect_ratio"]=="4:5" for x in rows),"native_exact_source_pair_changed")
        return r,i,rows,d
    path=gov.database_path().resolve(strict=True);token=str(uuid.uuid4())
    for attempt in range(16):
        need(not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open(),"governor_health_fence")
        if not local_ownerless(path,token):
            mark("NO_FORCED_RECOVERY","existing_owner");return
        denial=[]
        try:
            if gov.claim_worker_heavy(IDEA_REC,token,denial=denial):break
        except sqlite3.OperationalError as exc:need(sqlite_busy(exc),"local_sqlite_nonretryable")
        if attempt==15:raise RuntimeError("governor_capacity_wait_expired")
        mark("CAPACITY_WAIT",attempt+1);time.sleep(20)
    mark("GOVERNOR_ADMITTED")
    stop=threading.Event();lost=threading.Event()
    def heartbeat():
        while not stop.wait(20):
            try:
                if not gov.renew_worker_heavy(IDEA_REC,token):lost.set();return
            except Exception:lost.set();return
    beat=threading.Thread(target=heartbeat,daemon=True);beat.start()
    def owned():
        need(not lost.is_set() and local_ownerless(path,token) and gov.renew_worker_heavy(IDEA_REC,token)
             and not gov.admission_paused() and not gov.circuit_open() and not gov.recovery_read_only_active(),"native_ownership_changed")
    def moment():return datetime.now(timezone.utc).isoformat()
    # Meter the installed exact native-gallery REST operations without changing its behavior.
    original_rest=ng._rest
    def metered(*args,**kwargs):
        nonlocal used
        need(used<512*1024,"native_response_budget")
        result=original_rest(*args,**kwargs);used+=len(json.dumps(result,separators=(",",":"),ensure_ascii=False).encode())
        need(used<=512*1024,"native_response_budget")
        return result
    ng._rest=metered
    try:
        owned();baseline=initial_snapshot();r=baseline[0];job=r["production_job"]
        client=AirtableClient(settings);shaped=load_request(client,REQUEST_REC)
        need(read_job(shaped)==job,"canonical_job_changed")
        parent=load_parent(client,shaped);need(parent and parent["id"]==PARENT_REC,"native_parent_changed")
        outputs=load_outputs(client,REQUEST_REC,parent)
        need(len(outputs)==2 and {int(field(x,"Output_ID")) for x in outputs}=={13440,13441}
             and all(pending_gallery(x) for x in outputs) and read_committed_fanout(client,shaped,parent,outputs),"native_fanout_or_source_changed")
        p=one("content_items",{"id":"eq."+PARENT,"select":"id,airtable_record_id,content_profile_id,production_request_id,voiceover_status,thumbnail_url,extras,updated_at"})
        e=p["extras"];receipt=e.get("studio_4874_native_voice_not_needed_v1") or {}
        need(p["airtable_record_id"]==PARENT_REC and p["content_profile_id"]==PROFILE and p["production_request_id"]==REQUEST
            and p["voiceover_status"]=="Not Needed" and not e.get("Voiceover_URL") and not e.get("Voiceover_Google_Drive_File_ID")
            and not e.get("Studio_Hold_At") and not e.get("Do_Not_Publish") and not e.get("Test_Run_ID")
            and receipt.get("source_job")==JOB and receipt.get("request_id")==REQUEST and receipt.get("outputs")==[13440,13441]
            and receipt.get("previous_status")=="Ready" and receipt.get("at")=="2026-12-23T04:41:51.028580+00:00"
            and receipt.get("original_normalization_details_sha256")=="372dcc3adce9ba165fed60eb09f6bec09459a0c0dbf88e17f27c27feaff326f9" and receipt.get("original_normalization_details_sha256")==hashlib.sha256(str(e.get("Voiceover_Normalization_Details") or "").encode()).hexdigest(),
            "native_dependency_receipt_changed")
        need(initial_snapshot()==baseline and one("content_items",{"id":"eq."+PARENT,"select":"id,airtable_record_id,content_profile_id,production_request_id,voiceover_status,thumbnail_url,extras,updated_at"})==p,
             "native_family_revision_changed")
        parent=client.get_record(CONTENT_ITEMS_TABLE,PARENT_REC)
        need(field_str(parent,"Voiceover_Status")=="Not Needed" and not field_str(parent,"Voiceover_URL"),"native_dependency_readback_failed")
        mark("NATIVE_DEPENDENCY_RECONCILED")
        # No duplicate cover: the request had no bound cover in canonical state.
        # Check exact intended filename before allowing a single ordinary cover.
        if not is_designed_cover_url(field_str(parent,"Thumbnail_URL")):
            need(not field_str(parent,"Thumbnail_Google_Drive_File_ID") and not field_str(parent,"Thumbnail_URL")
                 and all(field_str(x,"Thumbnail_URL")==EXACT_SOURCE_PLACEHOLDER and not is_designed_cover_url(field_str(x,"Thumbnail_URL")) for x in outputs)
                 and all((x["selected_assets"]["selected_clips"][0]).get("google_drive_file_id")==PLACEHOLDER_DRIVE for x in baseline[2]),"existing_cover_needs_reconciliation")
            name=(field_str(parent,"Content_ID") or parent["id"])+"_thumb_4x5.png"
            need(re.fullmatch(r"[A-Za-z0-9_-]+\.png",name) is not None,"exact_cover_filename_unverified")
            found=GoogleDriveClient().list_files(query=f"'{THUMBNAIL_DRIVE_FOLDER_ID}' in parents and name = '{name}' and trashed = false",page_size=5)
            need(not found,"existing_unbound_cover_requires_reconciliation")
            owned()
            covers=ensure_platform_thumbnails(client,shaped,parent,outputs)
            need(len(covers.get("covers") or [])==1 and covers["covers"][0]["aspect_ratio"]=="4:5"
                 and covers["covers"][0]["generated"] is True,"exact_cover_result_unverified")
            mark("ONE_ORDINARY_NATIVE_COVER")
            parent=client.get_record(CONTENT_ITEMS_TABLE,PARENT_REC)
        need(is_designed_cover_url(field_str(parent,"Thumbnail_URL")) and field_str(parent,"Thumbnail_Status")=="Generated"
             and field_str(parent,"Thumbnail_Google_Drive_File_ID") and field_str(parent,"Voiceover_Status")=="Not Needed","native_cover_unverified")
        # Original generated cover plus two existing selected photos per gallery.
        # The installed routine verifies rights, exact crop bytes, deterministic
        # slide identities, media preflight and CAS before human-review handoff.
        markers={}
        for oid,(num,*_) in OUT.items():
            owned();q=one("platform_outputs",{"id":"eq."+oid,"select":"*"})
            sel=q.get("selected_assets") or {}
            need(q["content_item_id"]==PARENT and q["content_profile_id"]==PROFILE
                 and q["output_number"]==num and sel.get("authority")==AUTH and sel.get("production_request_record_id")==REQUEST_REC
                 and len(sel.get("selected_clips") or [])==2 and _stale_native_preapproval(q),"gallery_revision_or_rights_changed")
            x=client.get_record(PLATFORM_OUTPUTS_TABLE,q["airtable_record_id"])
            need(pending_gallery(x),"ordinary_native_gallery_not_pending")
            marker=complete_gallery(client,shaped,parent,x,expected_revision=q,require_owned=owned,recover_stale_preapproval=True)
            got=client.get_record(PLATFORM_OUTPUTS_TABLE,x["id"])
            need(verified_gallery(got) and _output_file_ready(got) and not _output_missing_review_cover(got)
                 and field_str(got,"Output_Status")=="Ready for Review" and field_str(got,"Review_Status")=="Review Sent"
                 and field_str(got,"Publish_Status")=="Not Ready","native_factory_package_unverified")
            markers[num]=marker;mark("FACTORY_READY",num)
        owned();fresh=load_request(client,REQUEST_REC);actual=load_outputs(client,REQUEST_REC,parent)
        need(read_job(fresh)==job and len(actual)==2 and all(verified_gallery(x) and _output_file_ready(x)
              and not _output_missing_review_cover(x) for x in actual) and read_committed_fanout(client,fresh,parent,actual),"original_job_completion_gate")
        now=one("production_requests",{"id":"eq."+REQUEST,"select":"id,production_job,production_notes,updated_at"})
        need(now["production_job"]==job and now["production_notes"]==r["production_notes"],"job_replaced_before_completion")
        desired=finished_checkpoint(job,markers,with_step);owned()
        result=_rest(settings,"production_requests?id=eq."+REQUEST+"&updated_at=eq."+quote(now["updated_at"],safe="")+
              "&production_job->>job_id=eq."+JOB+"&select=id,production_job","PATCH",{"production_job":desired,"updated_at":moment()},prefer="return=representation")
        need(len(result)==1 and result[0]["production_job"]==desired,"native_job_completion_cas_failed")
        mark("ORIGINAL_JOB_DONE")
    finally:
        ng._rest=original_rest;stop.set();beat.join(timeout=2);gov.release_worker_heavy(IDEA_REC,token)
        mark("DECODED_BYTES",used)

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
    job={"job_id":JOB,"step":"blocked","route":"uploaded:native_still","error":"voiceover_claim_or_attempt_reconciliation_required","heal":{"resume_count":5,"max_resumes":5,"verified_4874_native_continuation":{"source_job":JOB,"resume_count_preserved":5,"source_error":"voiceover_claim_or_attempt_reconciliation_required"}}}
    proof={i:{"complete":True,"human_approval_required":True,"provider_writes":0,"slide_count":3,"package_sha256":"a"*64} for i in (13440,13441)}
    desired=finished_checkpoint(job,proof,lambda j,step,**kw:{**j,"step":step,**kw})
    assert desired["step"]=="done" and desired["heal"]["resume_count"]==5
    try:finished_checkpoint(job,{13440:proof[13440]},lambda j,s,**kw:j)
    except RuntimeError:pass
    else:raise AssertionError("unsafe_partial_completion")
    refreshed={**job,"step":"escalated","heal":{"resume_count":5,"max_resumes":5,"last_step":"blocked","last_block_error":job["error"],"escalated_at":"2026-12-23T04:42:52.535Z","notified_at":"2026-12-23T04:42:52.535Z"}}
    assert finished_checkpoint(refreshed,proof,lambda j,step,**kw:{**j,"step":step,**kw})["step"]=="done"
    try:verify_job({**refreshed,"heal":{**refreshed["heal"],"escalated_at":"different"}})
    except RuntimeError:pass
    else:raise AssertionError("unverified_escalation_allowed")
    mark("SELFTEST")

if __name__=="__main__":
    try: selftest() if "--self-test" in sys.argv else main()
    except Exception as exc:
        reason=str(exc)
        mark("STOP",reason if re.fullmatch(r"[a-z_0-9]+",reason) else type(exc).__name__)
        sys.exit(1)
