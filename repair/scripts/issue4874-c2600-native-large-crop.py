"""C2600 original two native galleries, existing cover + selected photos only. One isolated exact large-duplicate receipt resolver, existing native byte/rights/QA/Factory path; no runtime release or renderer action."""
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

PARENT="11db4475-17b4-4333-8e9a-4578de902a9f"
PARENT_REC="rect96bOfAkPDbTkB"
REQUEST="ed9c0582-acbf-45d3-8677-3240f2d8a1d4"
REQUEST_REC="recKaT7FSvWzttM5j"
JOB="spj-67bc561bef3d"
PROFILE="63c2e81b-0cd1-423d-a033-11366e69bdee"
IDEA="f6a36ef5-0464-45a8-9709-fcc5a787ec84"
IDEA_REC=""
NOTES_MD5="be028981140cd20dd85d014daf43d057"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
OUT={
"fa5c8038-d989-476a-9143-27071fba01c2":(13484,"Instagram","Carousel","Instagram Carousel"),
"53f50053-014d-4778-b16f-9bb8704b523c":(13485,"Facebook","Multi-Image Post","Facebook Photo Set")}
AUTH="studio_owner_uploaded_exact_source"
PINS=json.loads(r'''[["2c1c61ee92a1451bbd","rec3lB0T57JBJf4rz","1i3uefJVnP9TI1g_t_gRdZ7YVw3wmMjgG","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-2c1c61ee92a1451bbd-4x5-1i3uefJVnP9TI1g_t_gRdZ7YVw3wmMjgG.jpg"],["6522e16d05394903a2","recDfklM128RqeyCc","1OisQnPuL-t1lT5ripVh5paukd876oIBQ","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-6522e16d05394903a2-4x5-1OisQnPuL-t1lT5ripVh5paukd876oIBQ.jpg"],["1131635ca0b54e459a","recA350cRtbDisx56","1tC4m-_QA13-kwWoABtmefc59mUgFnLXy","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-1131635ca0b54e459a-4x5-1tC4m-_QA13-kwWoABtmefc59mUgFnLXy.jpg"],["384f19482deb41f393","recMpqSEeAQx7qWEx","1zGFWYWGsk28xjDPvOevsbjrQ9yYgk475","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-384f19482deb41f393-4x5-1zGFWYWGsk28xjDPvOevsbjrQ9yYgk475.jpg"],["af3cf1480abc440e94","reczvj9tkZkFIMhLA","10iF6Y4TmBcNMS1hN3RSBJKuK4CewYbvN","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-af3cf1480abc440e94-4x5-10iF6Y4TmBcNMS1hN3RSBJKuK4CewYbvN.jpg"],["c982854ac9db46da8b","recrDFEwScJmTNiBA","153jx6IvDDWaFUtPPOL6Au8XyZzPp84-Q","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-c982854ac9db46da8b-4x5-153jx6IvDDWaFUtPPOL6Au8XyZzPp84-Q.jpg"],["ca909913e05f4c6789","rect0cYG3ZrSR8WCX","1d_xte6UfLTcflhr6m38UpWH8hLLBY0b4","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-ca909913e05f4c6789-4x5-1d_xte6UfLTcflhr6m38UpWH8hLLBY0b4.jpg"],["bf658829731d4267a1","recnifb34j0QDldpj","1t2TTU7PuT6h02eMeTHDlCejKmvEZ59Wr","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-bf658829731d4267a1-4x5-1t2TTU7PuT6h02eMeTHDlCejKmvEZ59Wr.jpg"],["f7692fd0602748c0ad","recCfYueR0YwuWVye","1p4T48MQNPVcN709TCwXULxT67X2967Yz","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-f7692fd0602748c0ad-4x5-1p4T48MQNPVcN709TCwXULxT67X2967Yz.jpg"],["781c2666247346cf99","recooC4DkgAZYHrmd","1MuiPQ9FN1b15QZqa1h38x3eGvliBNren","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-781c2666247346cf99-4x5-1MuiPQ9FN1b15QZqa1h38x3eGvliBNren.jpg"]]''')
COVER_DRIVE="1BvLWH-W-IDMOs0WPhaSt14gTW8qdCgTA"
COVER_URL="https://media.chicagoshining.com/studio/previews/thumbnails/rect96bOfAkPDbTkB/cover-4x5.png"
LARGE_SOURCE=PINS[4][0]
EXACT_LARGE_SIZE=10826127
EXACT_LARGE_SHA="936a0faea3f663395aa6635bbf6cc926871df4a89856f39ba7dfc2fa52170fc6"
EXACT_ORIGINAL=(3876,4845)
EXACT_DRAFT=(1938,2423)
EXACT_BOX=(0.0,0.0,1938.0,2422.5)
MAX_DB=2*1024*1024
KEY="SM_Studio_Native_Gallery_2873"

def need(ok,reason):
    if not ok: raise RuntimeError(reason)

def mark(key,value="PASS"):
    print("C2600_NATIVE_"+key+"="+str(value),flush=True)

def scope(r,rows,pending,stale):
    job=r.get("production_job") or {}
    need(r.get("id")==REQUEST and r.get("airtable_record_id")==REQUEST_REC
         and r.get("promoted_content_item_id")==PARENT and r.get("request_status")=="Promoted"
         and r.get("master_asset_status")==r.get("output_plan_status")==r.get("variant_status")=="Ready"
         and job.get("job_id")==JOB and job.get("step") in ("blocked","escalated")
         and job.get("error")=="Native gallery crop identity ambiguous"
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
             and isinstance(sel.get("selected_clips"),list) and [clip_tuple(c) for c in sel["selected_clips"]]==PINS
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

def clip_tuple(c):
    return [c.get(k) for k in ("source_asset_id","media_asset_record_id","google_drive_file_id","url")]
def verify_job(job):
    heal=job.get("heal") or {}
    need(job.get("job_id")==JOB and job.get("step")=="escalated" and job.get("route")=="uploaded:native_still"
         and job.get("error")=="Native gallery crop identity ambiguous" and not job.get("paused") and not job.get("lease_token")
         and heal.get("resume_count")==heal.get("max_resumes")==5
         and heal.get("last_block_error")==job["error"],"original_crop_escalation_changed")
CROP_KEYS=("production_request_record_id","source_asset_id","source_media_asset_id","source_drive_file_id","aspect_ratio","media_asset_record_id","drive_file_id","preview_url","width","height","transfer_id","preview_r2_key","preview_artifact_lifecycle_v1","target_production_request_output_ids")
def fractional_box(original,draft,draft_result):
    # The actual original is exactly 4:5; the JPEG decoder exposes ceil(h/2)
    # pixels but reports the source-accurate fractional sampling extent.
    # Accept only the independently verified exact original and exact half-scale.
    need(original==EXACT_ORIGINAL and draft==EXACT_DRAFT and draft_result==("RGB",EXACT_BOX)
         and original[0]*1350==original[1]*1080
         and draft[0]*draft[1]<=16_000_000
         and draft[0]>=1080 and draft[1]>=1350
         and (EXACT_BOX[2]-EXACT_BOX[0])*1350==(EXACT_BOX[3]-EXACT_BOX[1])*1080,"exact_fractional_draft_unverified")
    return EXACT_BOX
def same_receipts(crops,expected):
    return isinstance(crops,list) and len(crops)==2 and all(
        all(c.get(k)==expected.get(k) for k in CROP_KEYS) for c in crops)
def finished_checkpoint(job,markers,with_step):
    verify_job(job)
    need(set(markers)=={13484,13485} and all(m.get("complete") is True and m.get("human_approval_required") is True
            and m.get("provider_writes")==0 and m.get("slide_count")==10 and re.fullmatch("[a-f0-9]{64}",str(m.get("package_sha256"))) for m in markers.values()),
         "native_review_receipt_incomplete")
    return with_step({**job,"heal":{**job["heal"],"verified_4874_native_gallery_completion":{
          "source_job":JOB,"resume_count_preserved":5,"outputs":{str(k):v["package_sha256"] for k,v in markers.items()},
          "scope":"exact_large_duplicate_crop_receipt","original_source_ids":[x[0] for x in PINS],"source_proof_run":51311869189,"human_approval_required":True}}},"done",error=None,detail="Both exact native photo galleries verified for Factory review")
def main():
    import requests
    sys.path.insert(0,str(ROOT))
    from config import load_settings
    from supabase_pipeline import supabase_configured,studio_write_source
    from studio_produce import workload_governor as gov
    from studio_produce import native_gallery as ng
    from studio_produce.native_gallery import pending_gallery,_stale_native_preapproval,complete_gallery,verified_gallery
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
    used=0;calls=0
    def read(table,params):
        nonlocal used,calls
        need(calls<100,"db_call_budget");calls+=1
        with requests.get(PROJECT+"/rest/v1/"+table,params=params,headers=headers,timeout=(5,20),allow_redirects=False,stream=True) as res:
            need(res.status_code==200,"canonical_http_"+str(res.status_code))
            raw=bytearray()
            for b in res.iter_content(16384):
                raw.extend(b)
                need(used+len(raw)<=MAX_DB,"canonical_egress_bound")
        used+=len(raw)
        data=json.loads(raw);need(isinstance(data,list),"canonical_response_invalid")
        return data
    from airtable.client import AirtableClient
    from studio_produce.context import load_request,load_parent,load_outputs,read_job,read_committed_fanout
    from studio_produce.steps import _output_file_ready,_output_missing_review_cover
    from studio_produce.job import with_step
    from studio_produce.thumbnail import is_designed_cover_url
    from render.fields import field,field_str
    from airtable.constants import PLATFORM_OUTPUTS_TABLE,CONTENT_ITEMS_TABLE
    from supabase_pipeline import _rest
    from integrations.google_drive import GoogleDriveClient
    from urllib.parse import quote
    from datetime import datetime,timezone
    def one(table,params):
        rs=read(table,{**params,"limit":2});need(len(rs)==1,"exact_canonical_identity_missing");return rs[0]
    def initial_snapshot():
        r=one("production_requests",{"id":"eq."+REQUEST,"select":"id,airtable_record_id,promoted_content_item_id,idea_candidate_id,request_status,master_asset_status,output_plan_status,variant_status,production_notes,production_job,master_assets,updated_at"})
        need(r.get("idea_candidate_id")==IDEA,"request_missing")
        verify_job(r["production_job"])
        i=one("idea_candidates",{"id":"eq."+IDEA,"select":"id,airtable_record_id,status,content_profile_id,hold:payload->>Studio_Hold_At"})
        need(i["airtable_record_id"]==IDEA_REC and i["status"]=="Promoted" and i["content_profile_id"]==PROFILE and not i["hold"],"idea_scope_changed")
        rows=read("platform_outputs",{"content_item_id":"eq."+PARENT,"limit":3,"order":"id.asc",
            "select":"id,airtable_record_id,output_number,platform,studio_output_type,platform_output_type,content_item_id,content_profile_id,output_status,review_status,render_status,publish_status,do_not_publish,auto_publish_enabled,test_run_id,remotion_job_id,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,platform_publish_response,publish_hold_reason,publish_hold_set_at,production_approved_at,final_file_url,studio_preview_url,selected_assets,output_caption,publish_retry_eligible,youtube_scheduled_publish_at,platform_publish_response_text,publish_asset_url,publish_hold_source,error_messages,updated_at,thumbnail_url,aspect_ratio"})
        d=read("production_request_outputs",{"production_request_id":"eq."+REQUEST,"enabled":"eq.true","limit":3,"order":"id.asc","select":"id,airtable_record_id,platform_output_id,content_item_id,platform,output_type,aspect_ratio,scheduled_at,updated_at"})
        claims=read("studio_render_claims_4403",{"output_id":"in.("+",".join(OUT)+")","state":"in.(claimed,attached)","select":"output_id","limit":1})
        need(len(d)==2 and {x["platform_output_id"] for x in d}==set(OUT) and not claims and all(x["content_item_id"]==PARENT and x["aspect_ratio"]=="4:5" and x["platform"]==OUT[x["platform_output_id"]][1] and x["output_type"]==OUT[x["platform_output_id"]][2] for x in d),"native_destinations_or_render_ownership_changed")
        scope(r,rows,pending_gallery,_stale_native_preapproval)
        need(all(len(x["selected_assets"]["selected_clips"])==10 and x["aspect_ratio"]=="4:5" for x in rows),"native_exact_source_pair_changed")
        return r,i,rows,d
    global IDEA_REC
    idea=one("idea_candidates",{"id":"eq."+IDEA,"select":"id,airtable_record_id,status,content_profile_id,hold:payload->>Studio_Hold_At"})
    need(idea["status"]=="Promoted" and idea["content_profile_id"]==PROFILE and not idea["hold"] and bool(re.fullmatch(r"rec[A-Za-z0-9]{14}",idea["airtable_record_id"])),"exact_idea_scope_changed")
    IDEA_REC=idea["airtable_record_id"]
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
        nonlocal used,calls
        need(calls<100,"db_call_budget");calls+=1
        need(used<MAX_DB,"native_response_budget")
        result=original_rest(*args,**kwargs);used+=len(json.dumps(result,separators=(",",":"),ensure_ascii=False).encode())
        need(used<=MAX_DB,"native_response_budget")
        return result
    ng._rest=metered
    try:
        owned();baseline=initial_snapshot();r=baseline[0];job=r["production_job"]
        client=AirtableClient(settings);shaped=load_request(client,REQUEST_REC)
        need(read_job(shaped)==job,"canonical_job_changed")
        parent=load_parent(client,shaped);need(parent and parent["id"]==PARENT_REC,"native_parent_changed")
        outputs=load_outputs(client,REQUEST_REC,parent)
        need(len(outputs)==2 and {int(field(x,"Output_ID")) for x in outputs}=={13484,13485}
             and all(pending_gallery(x) for x in outputs) and read_committed_fanout(client,shaped,parent,outputs),"native_fanout_or_source_changed")
        p=one("content_items",{"id":"eq."+PARENT,"select":"id,airtable_record_id,content_profile_id,production_request_id,voiceover_status,thumbnail_url,extras,updated_at"})
        e=p["extras"]
        need(p["airtable_record_id"]==PARENT_REC and p["content_profile_id"]==PROFILE and p["production_request_id"]==REQUEST
            and p["voiceover_status"]=="Generated" and p["thumbnail_url"]==COVER_URL
            and e.get("Thumbnail_Google_Drive_File_ID")==COVER_DRIVE and e.get("Thumbnail_Status")=="Generated"
            and not e.get("Studio_Hold_At") and not e.get("Do_Not_Publish") and not e.get("Test_Run_ID"),
            "existing_cover_or_parent_identity_changed")
        # Preflight only the exact ambiguous duplicate pair. No media/DB mutation
        # until both original placement authorizations and complete public byte
        # hash, geometry, original Drive object and installed lifecycle gates pass.
        import io
        from PIL import Image
        scope_r,scope_i,scope_rows,dests=baseline
        master=[x for x in scope_r["master_assets"] if x.get("id")==LARGE_SOURCE]
        need(len(master)==1,"large_crop_master_not_unique")
        recs=read("studio_media_transfer_queue",{"payload->>production_request_record_id":"eq."+REQUEST_REC,
                   "payload->>source_asset_id":"eq."+LARGE_SOURCE,"payload->>aspect_ratio":"eq.4:5","status":"eq.Ready",
                   "select":"payload","limit":3})
        need(len(recs)==2,"large_crop_receipt_cardinality_changed")
        crop=recs[0]["payload"]
        need(same_receipts([x["payload"] for x in recs],crop) and crop.get("preview_url")==PINS[4][3]
             and crop.get("drive_file_id")==PINS[4][2] and crop.get("source_asset_id")==LARGE_SOURCE,"exact_duplicate_crop_conflict")
        asset=one("media_assets",{"airtable_record_id":"eq."+crop["media_asset_record_id"],
            "select":"airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,file_size_bytes,metadata"})
        profile=one("content_profiles",{"id":"eq."+PROFILE,"select":"airtable_record_id"})
        need(ng._owned(asset,profile["airtable_record_id"],PINS[4][2]),"large_crop_rights_unverified")
        mark("EXACT_DUPLICATE_RECEIPT_AND_RIGHTS")
        for row in scope_rows:
            d=next(x for x in dests if x["platform_output_id"]==row["id"])
            mark("LARGE_RECEIPT_PREFLIGHT",row["output_number"])
            proof=ng._large_crop_receipt(asset,crop,row["selected_assets"]["selected_clips"][4],master[0],REQUEST_REC,d["airtable_record_id"])
            if row==scope_rows[0]:size,sha=proof
            else:need(proof==(size,sha),"large_crop_destination_proof_conflict")
        mark("BOTH_DESTINATION_LIFECYCLE_RECEIPTS")
        need((size,sha)==(EXACT_LARGE_SIZE,EXACT_LARGE_SHA) and 8*1024*1024<size<=ng.LARGE_CROP_BYTES,"large_crop_byte_scope")
        previous_decoder=ng._prepare_verified_large_body_jpeg
        def rounded_decoder(data,size,digest):
            if (size,digest)!=(EXACT_LARGE_SIZE,EXACT_LARGE_SHA):
                return previous_decoder(data,size,digest)
            need(isinstance(data,bytes) and len(data)==size and hashlib.sha256(data).hexdigest()==digest,"exact_fractional_input_sha_changed")
            with Image.open(io.BytesIO(data)) as source:
                need(source.format=="JPEG" and source.size==EXACT_ORIGINAL and source.getexif().get(274,1)==1
                     and source.width*source.height<=ng.LARGE_CROP_PIXELS,"exact_fractional_original_geometry_changed")
                source.verify()
            with Image.open(io.BytesIO(data)) as source:
                original=source.size
                result=source.draft("RGB",ng.SIZE)
                box=fractional_box(original,source.size,result)
                source.load()
                out=io.BytesIO()
                source.convert("RGB").resize(ng.SIZE,Image.Resampling.LANCZOS,box=box).save(
                    out,format="JPEG",quality=95,optimize=True)
            normalized=out.getvalue()
            ng._image_proof(normalized)
            return normalized
        ng._prepare_verified_large_body_jpeg=rounded_decoder
        mark("EXACT_FRACTIONAL_DECODER_ARMED")
        owned()
        # Existing receipt-bound SHA, not a resized or substituted image.
        raw=bytearray()
        with requests.get(PINS[4][3],stream=True,timeout=(5,60),allow_redirects=False) as res:
            need(res.status_code==200 and res.headers.get("Content-Type","").split(";")[0].lower()=="image/jpeg","large_crop_preview_unavailable")
            for chunk in res.iter_content(65536):
                need(len(raw)+len(chunk)<=size,"large_preview_byte_limit")
                raw.extend(chunk)
        need(len(raw)==size and hashlib.sha256(raw).hexdigest()==sha,"large_preview_receipt_sha_mismatch")
        ng._prepare_verified_large_body_jpeg(bytes(raw),size,sha)
        del raw
        # The ordinary gallery step performs its own Drive read/proof before
        # any actual source is staged; preflight it once here before cover or
        # other slide staging to avoid partial operations on known bad media.
        drive_raw=ng._download_verified_large_crop(GoogleDriveClient(),PINS[4][2],size,sha)
        ng._prepare_verified_large_body_jpeg(drive_raw,size,sha)
        del drive_raw
        mark("LARGE_CROP_PROOF",str(size)+":"+sha)
        previous_selector=ng._select_crop_receipt
        def exact_selector(crops,*,clip=None,request_id=None,master=None,destination=None):
            if request_id==REQUEST_REC and isinstance(clip,dict) and clip.get("source_asset_id")==LARGE_SOURCE:
                owned()
                need(clip_tuple(clip)==PINS[4] and same_receipts(crops,crop),"large_crop_receipts_changed")
                # Selection only; ordinary downstream _large_crop_receipt,
                # Drive SHA/decoder, rights, watermark/hash and QA remain intact.
                return crops[0]
            return previous_selector(crops,clip=clip,request_id=request_id,master=master,destination=destination)
        ng._select_crop_receipt=exact_selector
        need(is_designed_cover_url(field_str(parent,"Thumbnail_URL")) and field_str(parent,"Thumbnail_Google_Drive_File_ID")==COVER_DRIVE,"existing_cover_not_verified")
        mark("EXISTING_COVER")
        # Ordinary maximum ten slides: original generated cover plus first
        # nine source images unless exact content duplicate; preserve original
        # ten selected identities in the job proof.
        markers={}
        for oid,(num,*_) in OUT.items():
            owned();q=one("platform_outputs",{"id":"eq."+oid,"select":"*"})
            sel=q.get("selected_assets") or {}
            need(q["content_item_id"]==PARENT and q["content_profile_id"]==PROFILE
                 and q["output_number"]==num and sel.get("authority")==AUTH and sel.get("production_request_record_id")==REQUEST_REC
                 and [clip_tuple(c) for c in (sel.get("selected_clips") or [])]==PINS and _stale_native_preapproval(q),"gallery_revision_or_rights_changed")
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
        ng._rest=original_rest
        if "previous_selector" in locals():ng._select_crop_receipt=previous_selector
        if "previous_decoder" in locals():ng._prepare_verified_large_body_jpeg=previous_decoder
        stop.set();beat.join(timeout=2);gov.release_worker_heavy(IDEA_REC,token)
        mark("METERED_DB_CALLS",calls);mark("DECODED_BYTES",used)

def selftest():
    assert len(PINS)==10 and len({p[0] for p in PINS})==10 and LARGE_SOURCE==PINS[4][0]
    assert fractional_box(EXACT_ORIGINAL,EXACT_DRAFT,("RGB",EXACT_BOX))==EXACT_BOX
    for a,b,c in ((EXACT_ORIGINAL,(1938,2424),("RGB",EXACT_BOX)),((3876,4844),EXACT_DRAFT,("RGB",EXACT_BOX)),(EXACT_ORIGINAL,EXACT_DRAFT,("RGB",(0,0,1938,2423)))):
        try:fractional_box(a,b,c)
        except RuntimeError:pass
        else:raise AssertionError("incorrect_draft_accepted")
    a={k:"fixture" for k in CROP_KEYS}
    assert same_receipts([a,dict(a)],a)
    assert not same_receipts([a,dict(a,drive_file_id="other")],a)
    assert not same_receipts([a,dict(a,target_production_request_output_ids=["wrong"])],a)
    assert not same_receipts([a],a)
    job={"job_id":JOB,"step":"escalated","route":"uploaded:native_still","error":"Native gallery crop identity ambiguous","heal":{"resume_count":5,"max_resumes":5,"last_block_error":"Native gallery crop identity ambiguous"}}
    proof={i:{"complete":True,"human_approval_required":True,"provider_writes":0,"slide_count":10,"package_sha256":"a"*64} for i in (13484,13485)}
    done=finished_checkpoint(job,proof,lambda j,step,**kw:{**j,"step":step,**kw})
    assert done["step"]=="done" and done["heal"]["resume_count"]==5
    try:finished_checkpoint(job,{13484:proof[13484]},lambda j,s,**kw:j)
    except RuntimeError:pass
    else:raise AssertionError("unsafe_partial_completion")
    mark("SELFTEST")
if __name__=="__main__":
    try: selftest() if "--self-test" in sys.argv else main()
    except Exception as exc:
        reason=str(exc)
        mark("STOP",reason if re.fullmatch(r"[a-z_0-9]+",reason) else type(exc).__name__)
        sys.exit(1)
