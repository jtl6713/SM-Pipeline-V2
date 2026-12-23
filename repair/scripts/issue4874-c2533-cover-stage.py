"""C2533 exact covered gallery: stage a content-addressed owned original only
when the existing published sibling independently proves that same cover.
No canonical mutation, gallery build, approval, scheduled/published state,
renderer action or new generation. Existing old CDN object never overwritten.
"""
import hashlib,json,os,re,sqlite3,sys,time,threading,uuid
from pathlib import Path
from urllib.parse import urlsplit,urlunsplit
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
PID="64d28d54-26d6-4473-ae76-4eede0314eab"
PKEY="recvueaFScEYKtEoX"
RID="c905ba52-8bb6-46fd-8c74-33793405d93f"
RKEY="rectVeTkp0hXQdAPu"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"
PROFILE_REC="recF7UAn0LkMZZrWZ"
JOB="spj-4d542140d42d"
OID="b40a51e5-ceff-43bb-9ed7-2e62fcc53274"
SIBLING="94ac3a6a-a501-4c2e-9f4f-20a55f14bca7"
SIBLING_REC="recx6Yp9h45HFYEAQ"
SLIDE_REC="rec19a0e433138032"
PACKAGE_SHA="a0ba56cd5773a50bac74e8a5c5c06038689cb041b2ed9eebd8e05bb85ea627b6"
DRIVE="17A-ihGSY4GdfmHNsCkYbCtWoypbKZjm5"
COVER_ASSET="recsHSQnWk449wAFN"
RAW_SHA="b0a101dc8a6a5816d15e7a9c3358c56a4e970722e853935568df31b4d04c09a3"
NORM_SHA="295c574038b61bc3580a4e6d9d359b4ad6cd90daba67ebd90f4bcdf5391b4d75"
OLD="https://media.chicagoshining.com/studio/previews/thumbnails/"+PKEY+"/cover-4x5.png"
NEW_KEY="studio/previews/thumbnails/"+PKEY+"/cover-4x5-"+RAW_SHA+".png"
NEW="https://media.chicagoshining.com/"+NEW_KEY
KEY="SM_Studio_Native_Gallery_2873"
MAX_DB=128*1024
MAX_IMAGE=16*1024*1024
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def mark(k,v="PASS"):print("C2533_STAGE_"+k+"="+str(v),flush=True)
def sha(b):return hashlib.sha256(b).hexdigest()
def checked_sibling(s,slide,package_sha=PACKAGE_SHA):
    # Exact legacy case only: the historical Published row lacks the timestamp.
    # Independent deterministic slide approval is required; never backfill the timestamp.
    sel=s.get("selection") or {}
    clips=sel.get("selected_clips") or []
    m=sel.get(KEY) or {}
    em=s.get("marker") or {}
    rendered=s.get("rendered") or []
    need(s.get("id")==SIBLING and s.get("airtable_record_id")==SIBLING_REC
         and s.get("output_number")==13272 and s.get("content_item_id")==PID and s.get("content_profile_id")==PROFILE
         and s.get("platform")=="Instagram" and s.get("output_status")=="Published" and s.get("review_status")=="Approved"
         and s.get("published_at") and s.get("production_approved_at") is None and sel.get("authority")=="studio_owner_uploaded_exact_source"
         and sel.get("production_request_record_id")==RKEY and m.get("complete") is True and m.get("human_approval_required") is True
         and m.get("provider_writes")==0 and type(m.get("slide_count")) is int and 2<=m["slide_count"]<=10
         and len(clips)==m["slide_count"] and m.get("package_sha256")==package_sha
         and em.get("complete") is True and em.get("package_sha256")==package_sha
         and isinstance(rendered,list) and len(rendered)==len(clips),"published_sibling_not_verified")
    first=clips[0]
    need(first.get("order")==1 and first.get("is_cover") is True and first.get("google_drive_file_id")==DRIVE
         and first.get("media_asset_record_id")==COVER_ASSET and first.get("sha256")==NORM_SHA
         and isinstance(first.get("url"),str) and first["url"].startswith("https://media.chicagoshining.com/studio/previews/")
         and first["url"].endswith("/"+NORM_SHA+".jpg") and ".." not in first["url"]
         and s.get("thumbnail_url")==first["url"]
         and all(rendered[0].get(k)==first.get(k) for k in ("order","is_cover","google_drive_file_id","media_asset_record_id","sha256","url")),"published_cover_source_not_same")
    evidence=[[c.get("order"),c.get("media_asset_record_id"),c.get("google_drive_file_id"),c.get("url"),c.get("sha256")] for c in clips]
    need(sha(json.dumps(evidence,separators=(",",":")).encode())==m["package_sha256"],"published_package_digest_invalid")
    fields=slide.get("fields") or {}
    proof=fields.get(KEY) or {}
    need(slide.get("airtable_record_id")==SLIDE_REC and slide.get("current_order")==1
         and slide.get("deleted_from_carousel") is False and fields.get("PO_Output_ID")==[13272]
         and fields.get("Platform Output")==[SIBLING_REC] and fields.get("Content Item")==[PKEY]
         and fields.get("Review Status")=="Final Approved" and fields.get("Approved For Final") is True
         and fields.get("Shared_Asset_Approved") is True and fields.get("Is Cover") is True
         and fields.get("Google Drive File ID")==DRIVE and fields.get("Asset_Family_Key")==COVER_ASSET
         and fields.get("Final Image URL")==first["url"] and fields.get("Current Image URL")==first["url"]
         and proof.get("request_id")==RKEY and proof.get("package_sha256")==package_sha
         and proof.get("sha256")==NORM_SHA and proof.get("owned_media_verified") is True
         and proof.get("human_approval_required") is True,"published_slide_approval_not_verified")
    return first["url"],m["package_sha256"]
def local_ownerless(path,idea,ideakey,token):
    with sqlite3.connect(path.resolve(strict=True).as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        db.execute("PRAGMA query_only=ON");db.execute("BEGIN")
        owners=db.execute("SELECT COUNT(*) FROM producer_jobs WHERE request_id IN (?,?)",(RID,RKEY)).fetchone()[0]
        leases=db.execute("SELECT COUNT(*) FROM resource_leases WHERE lease_key IN (?,?,?,?) AND lease_until>? AND (token IS NULL OR token<>?)",(RID,RKEY,idea,ideakey,time.time(),token)).fetchone()[0]
        prior=db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(RKEY,JOB)).fetchone()[0]
        db.rollback()
    return owners==leases==prior==0
def selftest():
    clip={"order":1,"is_cover":True,"google_drive_file_id":DRIVE,"media_asset_record_id":COVER_ASSET,"sha256":NORM_SHA,"url":"https://media.chicagoshining.com/studio/previews/test/"+NORM_SHA+".jpg"}
    second={"order":2,"google_drive_file_id":"another","media_asset_record_id":"rec01234567890123","sha256":"a"*64,"url":"https://example.org/2.jpg"}
    e=[[c.get("order"),c.get("media_asset_record_id"),c.get("google_drive_file_id"),c.get("url"),c.get("sha256")] for c in (clip,second)]
    marker={"complete":True,"human_approval_required":True,"provider_writes":0,"slide_count":2,"package_sha256":sha(json.dumps(e,separators=(",",":")).encode())}
    package=marker["package_sha256"]
    sibling={"id":SIBLING,"airtable_record_id":SIBLING_REC,"output_number":13272,"content_item_id":PID,"content_profile_id":PROFILE,"platform":"Instagram","output_status":"Published","review_status":"Approved","production_approved_at":None,"published_at":"t","thumbnail_url":clip["url"],"rendered":[clip,second],"marker":marker,"selection":{"authority":"studio_owner_uploaded_exact_source","production_request_record_id":RKEY,"selected_clips":[clip,second],KEY:marker}}
    slide={"airtable_record_id":SLIDE_REC,"current_order":1,"deleted_from_carousel":False,"fields":{"PO_Output_ID":[13272],"Platform Output":[SIBLING_REC],"Content Item":[PKEY],"Review Status":"Final Approved","Approved For Final":True,"Shared_Asset_Approved":True,"Is Cover":True,"Google Drive File ID":DRIVE,"Asset_Family_Key":COVER_ASSET,"Final Image URL":clip["url"],"Current Image URL":clip["url"],KEY:{"request_id":RKEY,"package_sha256":package,"sha256":NORM_SHA,"owned_media_verified":True,"human_approval_required":True}}}
    assert checked_sibling(sibling,slide,package)[0]==clip["url"]
    for wrong in (dict(sibling,output_number=13273),dict(sibling,id=OID),dict(sibling,published_at=None),dict(sibling,thumbnail_url=OLD),dict(sibling,marker={}),dict(sibling,rendered=[dict(clip,is_cover=False),second]),dict(sibling,selection={**sibling["selection"],"selected_clips":[dict(clip,sha256="b"*64),second]}),dict(sibling,selection={**sibling["selection"],KEY:dict(marker,package_sha256="c"*64)})):
        try:checked_sibling(wrong,slide,package)
        except RuntimeError:pass
        else:raise AssertionError("unsafe_sibling_accepted")
    for wrong in (dict(slide,airtable_record_id="other"),dict(slide,deleted_from_carousel=True),dict(slide,fields={**slide["fields"],"Review Status":"Pending Review"}),dict(slide,fields={**slide["fields"],"Approved For Final":False}),dict(slide,fields={**slide["fields"],"Shared_Asset_Approved":False}),dict(slide,fields={**slide["fields"],"Final Image URL":OLD}),dict(slide,fields={**slide["fields"],KEY:{**slide["fields"][KEY],"package_sha256":"f"*64}})):
        try:checked_sibling(sibling,wrong,package)
        except RuntimeError:pass
        else:raise AssertionError("unsafe_slide_accepted")
    assert NEW!=OLD and NEW.endswith(RAW_SHA+".png")
    print("C2533_STAGE_SELFTEST=PASS")
def main():
    import requests
    from dotenv import dotenv_values
    from PIL import Image
    import io
    os.environ["PORT"]="3350";sys.path.insert(0,str(ROOT))
    from config import load_settings
    from studio_produce import workload_governor as gov
    from studio_produce.native_gallery import _cover_jpeg,_stale_native_preapproval
    from supabase_pipeline import supabase_configured,studio_write_source
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    settings=load_settings();env=dotenv_values(ROOT/".env")
    need(supabase_configured(settings) and settings["supabase_url"]==PROJECT and studio_write_source(settings)=="supabase"
         and str(env.get("SUPABASE_URL") or "").strip().rstrip("/")==PROJECT and gov.enabled(),"authority_gate")
    secret=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip();need(secret,"canonical_credential_missing")
    session=requests.Session();session.trust_env=False
    db_calls=db_bytes=0
    def bounded(url,params,headers,cap,ok=(200,)):
        with session.get(url,params=params,headers=headers,stream=True,timeout=(5,30),allow_redirects=False) as response:
            need(response.status_code in ok,"http_"+str(response.status_code))
            b=bytearray()
            for c in response.iter_content(65536):
                need(len(b)+len(c)<=cap,"response_bound");b.extend(c)
            return response.status_code,bytes(b)
    def read(table,query,limit):
        nonlocal db_calls,db_bytes
        need(db_calls<10 and db_bytes<MAX_DB,"db_budget")
        db_calls+=1
        mark("READ_TABLE",table)
        _,data=bounded(PROJECT+"/rest/v1/"+table,{**query,"limit":limit},{"apikey":secret,"Authorization":"Bearer "+secret,"Accept":"application/json"},MAX_DB-db_bytes)
        db_bytes+=len(data);r=json.loads(data)
        need(isinstance(r,list) and len(r)<=limit,"canonical_result")
        return r
    def one(table,query):
        r=read(table,query,2);need(len(r)==1,"canonical_identity");return r[0]
    def request():
        row=one("production_requests",{"id":"eq."+RID,"select":"id,airtable_record_id,idea_candidate_id,promoted_content_item_id,request_status,variant_status,updated_at,production_job"})
        j=row.get("production_job") or {}
        need(row["airtable_record_id"]==RKEY and row["promoted_content_item_id"]==PID and row["request_status"]=="Promoted" and row["variant_status"]=="Ready"
             and j.get("job_id")==JOB and j.get("step")=="escalated" and j.get("error")=="Recovery fanout cover Drive and CDN bytes differ"
             and not j.get("lease_token") and not j.get("paused") and j.get("heal",{}).get("resume_count")==5,"request_scope_changed")
        return row
    initial=request();idea=initial["idea_candidate_id"]
    need(isinstance(idea,str) and re.fullmatch(r"[a-f0-9-]{36}",idea),"idea_identity")
    i=one("idea_candidates",{"id":"eq."+idea,"select":"id,airtable_record_id,status,hold:payload->>Studio_Hold_At,content_profile_id"})
    ideakey=i["airtable_record_id"]
    need(re.fullmatch(r"rec[A-Za-z0-9]{14}",ideakey) and i["status"]=="Promoted" and i["content_profile_id"]==PROFILE and not i["hold"],"idea_scope_changed")
    path=gov.database_path().resolve(strict=True);token=str(uuid.uuid4())
    def health():return not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open()
    for n in range(8):
        need(health() and local_ownerless(path,idea,ideakey,token),"owner_or_governor_changed")
        denial=[]
        try:
            if gov.claim_worker_heavy(ideakey,token,denial=denial):break
        except sqlite3.OperationalError as exc:
            need(isinstance(getattr(exc,"sqlite_errorcode",None),int) and exc.sqlite_errorcode&255 in (sqlite3.SQLITE_BUSY,sqlite3.SQLITE_LOCKED),"sqlite_nonretryable")
        if n==7:raise RuntimeError("capacity_wait_expired")
        mark("CAPACITY_WAIT",n+1);time.sleep(20)
    mark("GOVERNOR_ADMITTED")
    stop=threading.Event();lost=threading.Event()
    def beat():
        while not stop.wait(20):
            try:
                if not gov.renew_worker_heavy(ideakey,token):lost.set();return
            except Exception:lost.set();return
    thread=threading.Thread(target=beat,daemon=True);thread.start()
    def guard():
        need(not lost.is_set() and health() and local_ownerless(path,idea,ideakey,token) and gov.renew_worker_heavy(ideakey,token),"lease_lost")
    try:
        guard();need(request()==initial,"request_revision_changed")
        p=one("content_items",{"id":"eq."+PID,"select":"id,airtable_record_id,content_number,content_title,content_profile_id,production_request_id,updated_at,thumbnail_url,cover_drive:extras->>Thumbnail_Google_Drive_File_ID,cover_status:extras->>Thumbnail_Status"})
        need(p["airtable_record_id"]==PKEY and p["content_number"]==2533 and p["content_title"]=="Santa Monica Carousel Charm"
             and p["content_profile_id"]==PROFILE and p["production_request_id"]==RID and p["thumbnail_url"]==OLD and p["cover_drive"]==DRIVE and p["cover_status"]=="Not Needed","parent_cover_scope_changed")
        o=one("platform_outputs",{"id":"eq."+OID,"select":"id,output_number,content_item_id,content_profile_id,platform,studio_output_type,platform_output_type,output_status,render_status,review_status,publish_status,publish_retry_eligible,do_not_publish,auto_publish_enabled,production_approved_at,published_at,studio_scheduled_at,scheduled_post_date,youtube_scheduled_publish_at,platform_post_url,platform_publish_response,publish_asset_url,platform_publish_response_text,remotion_job_id,final_file_url,studio_preview_url,publish_hold_reason,publish_hold_source,publish_hold_set_at,test_run_id,updated_at,selected_assets,error_messages"})
        need(o["output_number"]==13273 and o["content_item_id"]==PID and o["content_profile_id"]==PROFILE
             and o["platform"]=="Facebook" and o["studio_output_type"]=="Multi-Image Post" and o["platform_output_type"]=="Facebook Photo Set" and o["render_status"]=="Native Photo Route" and _stale_native_preapproval(o)
             and not any(o.get(k) for k in ("published_at","production_approved_at","studio_scheduled_at","scheduled_post_date","youtube_scheduled_publish_at","platform_post_url","platform_publish_response","remotion_job_id","final_file_url","studio_preview_url","publish_hold_reason","publish_hold_source","publish_hold_set_at","test_run_id"))
             and o.get("do_not_publish") is False and o.get("auto_publish_enabled") is False,"target_scope_changed")
        sel=o["selected_assets"];need(sel.get("authority")=="studio_owner_uploaded_exact_source" and sel.get("production_request_record_id")==RKEY and len(sel.get("selected_clips") or [])==3 and not sel.get(KEY),"target_source_changed")
        sibling=one("platform_outputs",{"id":"eq."+SIBLING,"select":"id,airtable_record_id,output_number,content_item_id,content_profile_id,platform,output_status,review_status,published_at,production_approved_at,updated_at,thumbnail_url,selection:selected_assets,rendered:render_clip_list,marker:error_messages->"+KEY})
        slide=one("carousel_slides",{"airtable_record_id":"eq."+SLIDE_REC,"select":"airtable_record_id,current_order,deleted_from_carousel,fields"})
        url,package=checked_sibling(sibling,slide);mark("PUBLISHED_SIBLING_PROVENANCE")
        links=read("production_request_outputs",{"production_request_id":"eq."+RID,"enabled":"eq.true","select":"platform_output_id,content_item_id,aspect_ratio,platform"},3)
        need(len(links)==2 and {l["platform_output_id"] for l in links}=={OID,sibling["id"]} and all(l["content_item_id"]==PID and l["aspect_ratio"]=="4:5" for l in links),"destination_scope_changed")
        claims=read("studio_render_claims_4403",{"output_id":"eq."+OID,"state":"in.(claimed,attached)","select":"output_id"},2);need(not claims,"render_claim_present")
        cat=one("media_assets",{"google_drive_file_id":"eq."+DRIVE,"select":"airtable_record_id,active,do_not_use,asset_status,asset_name,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id"})
        need(cat["airtable_record_id"]==COVER_ASSET and cat["active"] is True and cat["do_not_use"] is False and cat["asset_status"]=="Available"
             and cat["asset_name"]=="Studio generated cover "+PKEY and cat["rights"]=="Owned" and cat["profile"]==PROFILE_REC,"cover_catalog_changed")
        guard()
        _,pub=bounded(url,None,{"Accept":"image/jpeg"},MAX_IMAGE)
        need(sha(pub)==NORM_SHA,"published_cover_bytes_changed")
        drive=GoogleDriveClient()
        _,raw=bounded("https://www.googleapis.com/drive/v3/files/"+DRIVE,{"alt":"media","supportsAllDrives":"true"},{"Authorization":"Bearer "+drive.access_token()},MAX_IMAGE)
        need(len(raw)==2589167 and sha(raw)==RAW_SHA and sha(_cover_jpeg(raw))==NORM_SHA,"drive_cover_changed")
        with Image.open(io.BytesIO(raw)) as im:need(im.size==(1080,1350) and im.format=="PNG","cover_geometry");im.verify()
        guard()
        uploader=R2UploadClient()
        u=urlsplit(uploader._upload_url())
        need(u.scheme=="https" and u.hostname and not u.username and not u.password and not u.query and not u.fragment,"upload_authority")
        endpoint=urlunsplit((u.scheme,u.netloc,"/lifecycle/object","",""))
        code,body=bounded(endpoint,{"key":NEW_KEY},uploader._headers(),32768,(200,404))
        obj=json.loads(body)
        if code==200:
            need(obj.get("ok") is True and (obj.get("object") or {}).get("key")==NEW_KEY,"new_key_conflict")
        else:
            need(obj.get("ok") is False and obj.get("error")=="Not found" and obj.get("key")==NEW_KEY,"new_key_absence_unverified")
            guard()
            # One PUT only; accepted/ambiguous response is never replayed.
            with session.put(uploader._upload_url(),params={"key":NEW_KEY},data=raw,headers=uploader._headers("image/png",extra={"Content-Length":str(len(raw))}),timeout=(5,60),allow_redirects=False,stream=True) as resp:
                need(resp.status_code in (200,201),"stage_put_not_confirmed")
                b=bytearray()
                for c in resp.iter_content(4096):
                    need(len(b)+len(c)<=32768,"stage_response_bound");b.extend(c)
                result=json.loads(b);need(result.get("ok") is True,"stage_put_receipt_unverified")
        _,readback=bounded(NEW,None,{"Accept":"image/png"},MAX_IMAGE)
        need(len(readback)==len(raw) and sha(readback)==RAW_SHA and sha(_cover_jpeg(readback))==NORM_SHA,"stage_readback_mismatch")
        guard()
        proof={"parent_id":PID,"request_id":RID,"output_id":OID,"published_sibling_id":sibling["id"],"parent_revision":p["updated_at"],"request_revision":initial["updated_at"],"target_revision":o["updated_at"],"sibling_revision":sibling["updated_at"],"published_package_sha256":package,"original_cover_url":OLD,"staged_cover_url":NEW,"drive_sha256":RAW_SHA,"normalized_sha256":NORM_SHA,"drive_id":DRIVE,"bytes":len(raw),"db_calls":db_calls,"db_decoded_bytes":db_bytes,"parent_writes":0,"output_writes":0,"new_generation":0}
        print("C2533_STAGE_PROOF="+json.dumps(proof,separators=(",",":")),flush=True)
    finally:
        stop.set();thread.join(timeout=2);gov.release_worker_heavy(ideakey,token)
        mark("DB_CALLS",db_calls);mark("DB_BYTES",db_bytes)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc);mark("STOP",reason if re.fullmatch(r"[a-z_0-9]{1,80}",reason) else type(exc).__name__);sys.exit(1)
