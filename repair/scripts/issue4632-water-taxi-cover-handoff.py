"""Exact Water Taxi original cover transfer, no render, generation, approval or publishing."""
import hashlib,io,json,os,re,sys
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import quote,urlparse,parse_qs,urlsplit,urlunsplit
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
VERSION="2026-12-17-native-receipt-jpeg-draft-4632"
EXPECTED_COVER_ID="1__Xxtu2hDCp9-zW8EHkmFmM8c-Gvw9x5"
EXPECTED_COVER_SHA="a521bc2950000bea05dbdea829b65ae67650efc83652003c2dd43a0d5259c6ee"
EXPECTED_CLAIM="016620cf-c587-4c7d-8f25-5e5f6c45f539"
EXPECTED_RENDER="job-20261217065647-589d54f0-fb48fe19a3c303ec4c9bdaa1c7ba790c"
EXPECTED_ARTIFACT_SHA="af898ff21ccbdf76edea02ac6508c8b74169c650f42afff82b82370c04f3280b"
CDN="https://media.chicagoshining.com/"
MAX_BYTES=16*1024*1024
# output record, parent record, original request, logical job, destination, platform, type
TARGETS={12923:("rechHw1flI2pwSdCU","recck0FtO3tTEJLi3","recllkqdZ50HeQzPc","spj-23cb346c55bb","recH5qHaRRKTSuCA3","Instagram","Reel")}
FENCES=("test_run_id","production_approved_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","studio_scheduled_at","youtube_scheduled_publish_at","publish_asset_url","publish_hold_reason","publish_hold_source")
BAG_FENCES=("Platform_Post_ID","Platform_Media_ID","Publish_Started_At","Publish_Locked_At","Studio_Publish_Dispatch_At","Publish_Attempt_Count","Studio_Publish_Attempt_Count","Studio_Publish_Dispatch_Count","Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Supabase_Approval_Receipt","SM_Factory_Held_Review_Receipt","SM_2618_Creative_QA_Hold")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def drive_id(url):
    u=urlparse(str(url or ""))
    ids=parse_qs(u.query).get("id",[])
    if u.scheme=="https" and u.netloc=="drive.google.com" and len(ids)==1 and re.fullmatch(r"[A-Za-z0-9_-]{10,}",ids[0]):
        return ids[0]
    return ""
def validate(n,o,p,r,l,c):
    oid,pid,rid,jid,did,platform,kind=TARGETS[n]
    b=o.get("error_messages") or {};e=p.get("extras") or {};j=r.get("production_job") or {}
    marker=b.get("Studio_R4_Render_Claim_4403") or {}
    need((o.get("airtable_record_id"),o.get("output_number"),o.get("platform"),o.get("studio_output_type"))==(oid,n,platform,kind)
        and p.get("airtable_record_id")==pid and r.get("airtable_record_id")==rid
        and o.get("content_item_id")==p.get("id") and p.get("production_request_id")==r.get("id")
        and r.get("promoted_content_item_id")==p.get("id") and o.get("content_profile_id")==p.get("content_profile_id")
        and r.get("request_status")=="Promoted" and j.get("job_id")==jid,"family_identity")
    need(l.get("airtable_record_id")==did and l.get("platform_output_id")==o.get("id")
        and l.get("content_item_id")==p.get("id") and l.get("production_request_id")==r.get("id")
        and l.get("enabled") is True and l.get("platform")==platform and l.get("aspect_ratio")==o.get("aspect_ratio")=="9:16","destination_identity")
    need(o.get("output_status")=="Ready for Review" and o.get("render_status")=="Rendered"
        and o.get("review_status") in (None,"")
        and o.get("publish_status") in (None,"")
        and o.get("do_not_publish") is False and not o.get("auto_publish_enabled")
        and not any(o.get(k) for k in FENCES) and not any(b.get(k) for k in BAG_FENCES)
        and o.get("final_file_url") and o.get("studio_preview_url") and str(o.get("output_caption") or "").strip(),"lifecycle_fence")
    qa=c.get("qa_receipt") or {}; terminal=c.get("terminal_proof") or {}; artifact=terminal.get("artifact") or {}
    need(c.get("output_id")==o.get("id") and c.get("state")=="settled" and c.get("claim_id")==marker.get("claim_id")==EXPECTED_CLAIM
        and c.get("job_id")==o.get("remotion_job_id")==EXPECTED_RENDER and terminal.get("status")=="completed"
        and artifact.get("sha256")==EXPECTED_ARTIFACT_SHA and c.get("qa_checked_at")
        and qa.get("status")=="technical_verified" and qa.get("preview_bytes_verified") is True
        and qa.get("creative_approval") is False and qa.get("publishing_authorized") is False
        and qa.get("claim_id")==EXPECTED_CLAIM and qa.get("job_id")==EXPECTED_RENDER
        and qa.get("output_id")==o.get("id") and qa.get("sha256")==EXPECTED_ARTIFACT_SHA,"render_qa_unverified")
    try:
        existing_schedule=datetime.fromisoformat(str(o.get("scheduled_post_date") or "").replace("Z","+00:00"))
    except ValueError:
        raise RuntimeError("schedule_changed") from None
    need(existing_schedule==datetime(2026,12,15,1,28,tzinfo=timezone.utc),"schedule_changed")
    original=drive_id(p.get("thumbnail_url"))
    need(original==EXPECTED_COVER_ID and e.get("Thumbnail_Status")=="Generated" and e.get("Thumbnail_Google_Drive_File_ID")==original
        and (o.get("thumbnail_url")==p.get("thumbnail_url") or str(o.get("thumbnail_url") or "").startswith(CDN+"studio/previews/thumbnails/"+pid+"/original-")),"original_cover_unverified")
    return original
def storage_presence(status,payload,key,size):
    # The upload Worker currently returns JSON HTTP 200 even for an exact
    # missing object. A public CDN 403/404 is NEVER authority for absence.
    need(status in (200,404) and isinstance(payload,dict),"storage_head_unavailable")
    if payload.get("ok") is False and payload.get("error")=="Not found" and payload.get("key")==key:
        return False
    obj=payload.get("object")
    need(status==200 and payload.get("ok") is True and isinstance(obj,dict)
         and obj.get("key")==key and obj.get("size")==size,"storage_head_conflict")
    return True

def ensure_original(head,public,upload,guard):
    # No mutation of a present key, even when public verification fails.
    exists=head()
    if not exists:
        guard()
        try:upload()
        except Exception:
            if not head():raise
    need(head(),"storage_create_unconfirmed")
    public()

def selftest():
    from copy import deepcopy
    for n,(oid,pid,rid,jid,did,platform,kind) in TARGETS.items():
        drive=EXPECTED_COVER_ID;url="https://drive.google.com/uc?id="+drive
        o=dict(id="o",airtable_record_id=oid,output_number=n,platform=platform,studio_output_type=kind,aspect_ratio="9:16",content_item_id="p",content_profile_id="profile",output_status="Ready for Review",render_status="Rendered",do_not_publish=False,final_file_url="final",studio_preview_url="preview",output_caption="caption",thumbnail_url=url,scheduled_post_date="2026-12-15T01:28:00+00:00",remotion_job_id=EXPECTED_RENDER,error_messages={"Studio_R4_Render_Claim_4403":{"claim_id":EXPECTED_CLAIM}})
        p=dict(id="p",airtable_record_id=pid,production_request_id="r",content_profile_id="profile",thumbnail_url=url,extras={"Thumbnail_Status":"Generated","Thumbnail_Google_Drive_File_ID":drive})
        r=dict(id="r",airtable_record_id=rid,promoted_content_item_id="p",request_status="Promoted",production_job={"job_id":jid})
        l=dict(airtable_record_id=did,platform_output_id="o",content_item_id="p",production_request_id="r",enabled=True,platform=platform,aspect_ratio="9:16")
        c=dict(output_id="o",state="settled",claim_id=EXPECTED_CLAIM,job_id=EXPECTED_RENDER,qa_checked_at="2026-12-17T07:02:56Z",terminal_proof={"status":"completed","artifact":{"sha256":EXPECTED_ARTIFACT_SHA}},qa_receipt={"status":"technical_verified","preview_bytes_verified":True,"creative_approval":False,"publishing_authorized":False,"claim_id":EXPECTED_CLAIM,"job_id":EXPECTED_RENDER,"output_id":"o","sha256":EXPECTED_ARTIFACT_SHA})
        assert validate(n,o,p,r,l,c)==drive
        for key,value in [("do_not_publish",True),("production_approved_at","approved"),("thumbnail_url","https://other.invalid"),("render_status","Rendering"),("remotion_job_id","other"),("scheduled_post_date","2026-12-15T01:29:00Z"),("review_status","Approved"),("publish_status","Ready to Publish"),("publish_status","Published"),("published_at","2026-12-17T00:00:00Z"),("platform_post_url","https://example.invalid/post")]:
            bad=deepcopy(o);bad[key]=value
            try:validate(n,bad,p,r,l,c)
            except RuntimeError:pass
            else:raise AssertionError(key)
        bad=deepcopy(c);bad["qa_receipt"]={}
        try:validate(n,o,p,r,l,bad)
        except RuntimeError:pass
        else:raise AssertionError("missing QA")
    assert not drive_id("https://drive.google.com.evil.invalid/uc?id=originalDriveFile123")
    from unittest.mock import Mock
    key="studio/previews/thumbnails/rec00000000000000/original-test.png"
    missing={"ok":False,"error":"Not found","key":key}
    present={"ok":True,"object":{"key":key,"size":42}}
    assert storage_presence(200,missing,key,42) is False
    assert storage_presence(404,missing,key,42) is False
    assert storage_presence(200,present,key,42) is True
    for status,payload in [(403,missing),(404,{"error":"Not found"}),(200,{"ok":True,"object":{"key":key,"size":41}})]:
        try:storage_presence(status,payload,key,42)
        except RuntimeError:pass
        else:raise AssertionError("ambiguous storage response")
    upload=Mock();public=Mock();guard=Mock()
    ensure_original(Mock(side_effect=[False,True]),public,upload,guard)
    upload.assert_called_once();public.assert_called_once()
    upload.reset_mock();public.reset_mock()
    ensure_original(Mock(return_value=True),public,upload,guard)
    upload.assert_not_called();public.assert_called_once()
    public.side_effect=RuntimeError("cdn_response")
    try:ensure_original(Mock(return_value=True),public,upload,guard)
    except RuntimeError:pass
    else:raise AssertionError("public verification required")
    upload.assert_not_called()
    print("ORIGINAL_COVER_FIXTURE=PASS")
def main():
    import requests
    from PIL import Image
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g
    from supabase_pipeline import _rest,studio_write_source
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import PipelineSettings
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and g.enabled(),"local_version")
    client=AirtableClient();cfg=client._settings
    need(studio_write_source(cfg)=="supabase","canonical_authority")
    def get(path):
        with requests.Session() as session:
            session.trust_env=False
            resp=session.get("http://127.0.0.1:3350"+path,headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},timeout=25,allow_redirects=False)
            resp.raise_for_status();return resp.json()
    h=get("/health");w=get("/admin/workload")
    need(h.get("version")==VERSION and h.get("ok") is True and h.get("studio_write_source")=="supabase"
        and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True
        and h.get("airtable_activity",{}).get("any_activity") is False and w.get("coordination_store_id")==g.coordination_store_id(),"live_authority")
    def guard():
        need(not g.recovery_read_only_active() and not g.admission_paused() and not g.maintenance_requested() and not g.circuit_open(),"governor_fence")
    def one(path):
        rows=_rest(cfg,path,"GET");need(isinstance(rows,list) and len(rows)==1,"canonical_identity");return rows[0]
    def state(n):
        oid,pid,rid,*_=TARGETS[n]
        o=one("platform_outputs?airtable_record_id=eq."+oid+"&select=*&limit=2")
        p=one("content_items?airtable_record_id=eq."+pid+"&select=*&limit=2")
        r=one("production_requests?airtable_record_id=eq."+rid+"&select=*&limit=2")
        l=one("production_request_outputs?platform_output_id=eq."+o["id"]+"&select=*&limit=2")
        c=one("studio_render_claims_4403?output_id=eq."+o["id"]+"&select=*&limit=2")
        validate(n,o,p,r,l,c)
        return o,p,r,l,c
    def proof(data):
        need(isinstance(data,bytes) and 0<len(data)<=MAX_BYTES,"image_size")
        with Image.open(io.BytesIO(data)) as image:
            fmt=image.format; width,height=image.size
            need(fmt in {"PNG","JPEG"} and width>0 and height>width and width*height<=16000000,"image_geometry")
            image.verify()
        with Image.open(io.BytesIO(data)) as image:image.load()
        return hashlib.sha256(data).hexdigest(),fmt
    def read_public(url,sha,fmt):
        with requests.get(url,stream=True,timeout=(5,20),allow_redirects=False) as response:
            print("ORIGINAL_COVER_HTTP="+json.dumps({"phase":"public_read","status":response.status_code,"mime_matches":response.headers.get("Content-Type","").split(";")[0].lower()==("image/png" if fmt=="PNG" else "image/jpeg")}),flush=True)
            need(response.status_code==200 and response.headers.get("Content-Type","").split(";")[0].lower()==("image/png" if fmt=="PNG" else "image/jpeg"),"cdn_response")
            data=bytearray()
            for part in response.iter_content(65536):
                data.extend(part);need(len(data)<=MAX_BYTES,"cdn_size")
        need(proof(bytes(data))==(sha,fmt),"cdn_byte_mismatch")
        return True
    # One small existing image transfer at a time; no exclusive preparation
    # slot or render capacity. The existing REST request governor remains on.
    guard()
    initial={n:state(n) for n in TARGETS}
    uploader=R2UploadClient(PipelineSettings(client));drive=GoogleDriveClient()
    staged={}
    origin=urlsplit(uploader._upload_url())
    need(origin.scheme=="https" and origin.hostname and not origin.username and not origin.password,"upload_authority")
    endpoint=urlunsplit((origin.scheme,origin.netloc,"/lifecycle/object","",""))
    def head(key,size):
        with requests.get(endpoint,params={"key":key},headers=uploader._headers(),timeout=(5,20),allow_redirects=False) as response:
            try:payload=response.json()
            except ValueError:raise RuntimeError("storage_head_unavailable") from None
            present=storage_presence(response.status_code,payload,key,size)
            print("ORIGINAL_COVER_STORAGE="+json.dumps({"present":present,"status":response.status_code}),flush=True)
            return present
    for n in TARGETS:
        before=initial[n];o,p,r,l,c=before;pid=TARGETS[n][1]
        original=validate(n,*before)
        if pid not in staged:
            guard();data,_=drive.download_file(original,timeout=60)
            sha,fmt=proof(data);need(sha==EXPECTED_COVER_SHA and fmt=="PNG","original_cover_sha_mismatch");ext="png" if fmt=="PNG" else "jpg"
            key=f"studio/previews/thumbnails/{pid}/original-{sha}.{ext}"
            url=uploader.preview_url(key);need(url==CDN+key,"cdn_namespace")
            need(state(n)==before,"canonical_drift")
            def before_upload():
                guard()
                need(state(n)==before,"canonical_drift")
            ensure_original(lambda:head(key,len(data)),lambda:read_public(url,sha,fmt),
                lambda:uploader.put_object(key,data,"image/png" if fmt=="PNG" else "image/jpeg"),before_upload)
            staged[pid]=(url,sha,fmt)
        url,sha,fmt=staged[pid]
        need(state(n)==before,"canonical_drift")
        read_public(url,sha,fmt)
        if o.get("thumbnail_url")!=url:
            need(o.get("thumbnail_url")==p.get("thumbnail_url"),"replacement_cover_refused")
            guard()
            changed=_rest(cfg,"platform_outputs?id=eq."+o["id"]+"&updated_at=eq."+quote(o["updated_at"])
                +"&do_not_publish=eq.false&production_approved_at=is.null&published_at=is.null&output_status=eq.Ready%20for%20Review&render_status=eq.Rendered",
                "PATCH",{"thumbnail_url":url,"updated_at":datetime.now(timezone.utc).isoformat()},prefer="return=representation")
            need(isinstance(changed,list) and len(changed)==1,"cover_cas_unconfirmed")
        after=state(n)
        need(after[0]=={**o,"thumbnail_url":url,"updated_at":after[0]["updated_at"]} and after[1:]==before[1:],"cover_readback_drift")
        print("ORIGINAL_COVER_4632="+json.dumps({"output":n,"status":"original_cover_cdn_verified","sha256":sha}),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__
            print("ORIGINAL_COVER_BLOCKED="+reason,flush=True);sys.exit(1)
