"""Reconcile one unapproved native gallery after a verified parent cover replacement."""
import os,json,sys,hashlib,sqlite3,re,io
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import quote
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
N=13244;OID="8aae0036-2063-4d0c-b61d-8608c985be80";O="recPBA3RCPWGz7sOm";SIB="203caba0-6702-4755-a5bf-cefa3668a712"
P="recqP7Dqw5L9VcpDW";PID="16fcc91e-3263-4b26-9eae-7d34d536fe41";R="recr8QIqrQ2bTrdBf";RID="42305cb6-5b2d-44f1-8b96-829a8a1ed01c";JOB="spj-a0670ad5a776";DEST="rec7vToEq0dT88Oug"
OLD="dafb1ed87a2fcd9847c6ed5c39ff6e4bab42112186d082e8861420fd3e65f668";NEW="87fd0fd5e18462962991c353013e8bfff532a7607e0d425cf6e9daab1dd1636e";KEY="SM_Studio_Native_Gallery_2873";AUDIT="SM_4632_Griffith_Cover_Supersession"
OLD_DRIVE="1pn97fPX3zRQqMOKGEp406BrGbqwOJwAb";NEW_DRIVE="1vq-FnAh7_gUyJdRX9sgQHsSB7qhnf8SF"
OLD_COVER="2b8cc22ff1bc8ffb9d2a7ef59304b17d9a1b1b3d601f50b258afa19162b29705";NEW_COVER="de1e103d1ca35086bc72633e91fc98fb34ab7da261885a7c7bdba0a71fee09d4"
VERSION="2026-12-17-service-owned-dispatch-4632"
CDN="https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/"+P+"/"
URL_KEYS=("Final Image URL","Current Image URL","Asset_4x5_Public_URL","IG_Public_Asset_URL")
def need(ok,why):
    if not ok:raise RuntimeError(why)
def emit(event,**kw):print("GRIFFITH_4632="+json.dumps({"event":event,**kw},separators=(",",":")),flush=True)
def fp(items):return hashlib.sha256(json.dumps(items,separators=(",",":")).encode()).hexdigest()
def marker(package,sha):return {"request_id":R,"package_sha256":package,"sha256":sha,"owned_media_verified":True,"human_approval_required":True}
def sid(i):return "rec"+hashlib.sha256(f"studio-gallery-2873:{O}:{i}".encode()).hexdigest()[:14]
def valid(f,i):
    return f.get("Platform Output")==[O] and f.get("PO_Output_ID")==[N] and f.get("Content Item")==[P] and f.get("Platform")=="Instagram" and f.get("Aspect Ratio")=="4:5" and f.get("Slide Number")==i and f.get("Current Order")==i and f.get("Is Cover") is (i==1) and f.get("Approved For Final") is False and f.get("Shared_Asset_Approved") is False and f.get("Review Status")=="Review Sent"
def replaced(f,c,prior):
    # Store the complete pre-revision fields (including old package/cover receipt)
    # on the same deterministic staged identity. Housekeeping can retain it.
    return {**f,**{k:c["url"] for k in URL_KEYS},"Google Drive File ID":c["google_drive_file_id"],"Asset_Family_Key":c["media_asset_record_id"],KEY:marker(NEW,c["sha256"]),AUDIT:{"old_package_sha256":OLD,"new_package_sha256":NEW,"source_sibling":13245,"prior_fields":prior,"human_approval_required":True}}
def fixture():
    old={k:OLD_COVER for k in URL_KEYS};old[KEY]=marker(OLD,OLD_COVER);old["Approved For Final"]=False
    c={"url":CDN+NEW_COVER+".jpg","sha256":NEW_COVER,"google_drive_file_id":NEW_DRIVE,"media_asset_record_id":"recHPRCEB1FHQRTPK"}
    f=replaced(old,c,old)
    assert f[KEY]==marker(NEW,NEW_COVER) and f[AUDIT]["prior_fields"]==old and f["Approved For Final"] is False
    assert all(f[k]==c["url"] for k in URL_KEYS) and f["Google Drive File ID"]==NEW_DRIVE
    print("GRIFFITH_4632_FIXTURE_PASS")
def main():
    from dotenv import load_dotenv
    import requests
    from PIL import Image
    need((RUNNER/".env").is_file(),"runner_env")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from studio_produce import workload_governor as g,native_gallery as gal
    from airtable.client import AirtableClient
    from supabase_pipeline import _rest,studio_write_source
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from integrations.google_drive import GoogleDriveClient
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and g.enabled() and not g.recovery_read_only_active(),"local_version")
    client=AirtableClient();cfg=client._settings;need(studio_write_source(cfg)=="supabase","canonical_authority")
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def read(path):return _rest(cfg,path,"GET")
    def one(path):
        a=read(path);need(isinstance(a,list) and len(a)==1,"identity");return a[0]
    def health():
        with requests.Session() as s:
            s.trust_env=False
            def get(path):
                a=s.get("http://127.0.0.1:3350"+path,headers=rh,timeout=(5,10),allow_redirects=False);a.raise_for_status();return a.json()
            h=get("/health");w=get("/admin/workload")
        need(h.get("version")==VERSION and h.get("ok") is True and h.get("studio_write_source")==h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and w.get("coordination_store_id")==g.coordination_store_id() and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False,"health")
    def no_owner():
        with sqlite3.connect(g.database_path().resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:
            row=db.execute("SELECT state,token,lease_until FROM producer_jobs WHERE request_id=?",(R,)).fetchone()
        need(row is None or (row[0]=="paused" and row[1] is None and row[2] is None),"target_owner_or_queue")
    selector="carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+quote("[13244]")+"&select=*&order=current_order.asc&limit=6"
    def get_output():return one("platform_outputs?id=eq."+OID+"&select=*&limit=2")
    def target_fence(o):
        return o["airtable_record_id"]==O and o["output_number"]==N and o["content_item_id"]==PID and o["platform"]=="Instagram" and o["platform_output_type"]=="Instagram Carousel" and o["output_status"]=="In Production" and o["review_status"]=="Pending Review" and o["publish_status"]=="Not Ready" and o["publish_retry_eligible"] is False and gal._safe_output(o) and not any(o.get(k) for k in ("production_approved_at","published_at","scheduled_post_date","studio_scheduled_at","platform_post_url","platform_publish_response","remotion_job_id","final_file_url","studio_preview_url")) and not (o.get("selected_assets") or {}).get(KEY)
    health()
    # Museum JPEG header inspection only; no full-resolution decode and no mutation.
    try:
        drive=GoogleDriveClient();fid="1aFTTXsvSXHOHvXNRXzw40YiYOXRGhK56"
        with g.resource_slot("transfer",key="4632-museum-header-only",limit=1,wait_seconds=10):
            m=drive.get_file(fid,fields="id,mimeType,size,trashed,modifiedTime")
            need(m["id"]==fid and m["trashed"] is False and m["mimeType"]=="image/jpeg" and int(m["size"])==14343915,"museum_meta")
            raw,_=drive.download_file(fid,timeout=60)
            need(len(raw)==14343915 and hashlib.sha256(raw).hexdigest()=="0d9fcdadac09aa6e335089982f1554581e89594a8331de85baf29922e725bc01" and m==drive.get_file(fid,fields="id,mimeType,size,trashed,modifiedTime"),"museum_hash")
            with Image.open(io.BytesIO(raw)) as image:
                w,h=image.size;fmt=image.format;ori=image.getexif().get(274,1)
                image.draft("RGB",(2160,2700))
                emit("museum_header_verified",width=w,height=h,format=fmt,orientation=ori,aspect_4x5=w*5==h*4,draft_width=image.width,draft_height=image.height)
    except Exception as exc:
        emit("museum_header_deferred",reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-z0-9_]+",str(exc)) else type(exc).__name__)
    health();no_owner()
    with g.exact_preparation_slot(wait_seconds=180) as owned:
        def guard():
            owned();no_owner()
        guard()
        o=get_output();need(target_fence(o),"target_fence")
        sib=one("platform_outputs?id=eq."+SIB+"&select=*&limit=2")
        p=one("content_items?id=eq."+PID+"&select=*&limit=2")
        r=one("production_requests?id=eq."+RID+"&select=*&limit=2")
        link=one("production_request_outputs?platform_output_id=eq."+OID+"&select=*&limit=2")
        need(p["airtable_record_id"]==P and p["production_request_id"]==RID and r["airtable_record_id"]==R and r["promoted_content_item_id"]==PID and p["content_profile_id"]==o["content_profile_id"]==sib["content_profile_id"] and r["variant_status"]=="Ready" and r["production_job"]["job_id"]==JOB and r["production_job"]["step"]=="blocked" and r["production_job"].get("error")=="Native gallery retry encountered a different or approved revision" and p["extras"]["Thumbnail_Google_Drive_File_ID"]==NEW_DRIVE,"parent_revision")
        need(link["airtable_record_id"]==DEST and link["production_request_id"]==RID and link["content_item_id"]==PID and link["platform"]=="Instagram" and link["enabled"] is True and link["aspect_ratio"]=="4:5","destination")
        ss=sib["selected_assets"];sm=ss[KEY];prepared=ss["selected_clips"];selected=o["selected_assets"];clips=selected["selected_clips"]
        need(sib["output_number"]==13245 and sib["content_item_id"]==PID and sib["platform"]=="Facebook" and sib["render_status"]=="Native Photo Route" and (sib["output_status"],sib["review_status"]) in {("Ready for Review","Review Sent"),("Approved for Publishing","Approved")} and sib["output_title"]==o["output_title"] and sib["output_caption"]==o["output_caption"] and sm==sib["error_messages"][KEY] and sm["package_sha256"]==NEW and sm["slide_count"]==5 and sm["complete"] is True and sm["human_approval_required"] is True and sm["provider_writes"]==0 and sm["skipped_exact_duplicate_sources"]==[],"new_sibling_receipt")
        need(ss["authority"]==selected["authority"]==gal.AUTHORITY and ss["production_request_record_id"]==selected["production_request_record_id"]==R and len(clips)==4 and len(prepared)==5 and sib["render_clip_list"]==prepared and fp([[c["order"],c["media_asset_record_id"],c["google_drive_file_id"],c["url"],c["sha256"]] for c in prepared])==NEW,"new_package")
        need(prepared[0]["sha256"]==NEW_COVER and prepared[0]["google_drive_file_id"]==NEW_DRIVE and prepared[0]["is_cover"] is True,"new_cover")
        crops=read("studio_media_transfer_queue?payload->>production_request_record_id=eq."+R+"&payload->>aspect_ratio=eq.4%3A5&status=eq.Ready&select=payload&limit=10")
        cm={i["payload"]["source_asset_id"]:i["payload"] for i in crops};masters={m["id"]:m for m in r["master_assets"]}
        need(len(cm)==len(crops)==len(masters)==4,"crop_inventory")
        for c,f in zip(clips,prepared[1:],strict=True):
            sid0=c["source_asset_id"];cr=cm[sid0];m=masters[sid0]
            need(f["source_asset_id"]==sid0 and c["google_drive_file_id"]==f["google_drive_file_id"]==cr["drive_file_id"] and cr["media_asset_record_id"]==f["media_asset_record_id"] and cr["source_media_asset_id"]==m["media_asset_record_id"]==c["media_asset_record_id"] and cr["source_drive_file_id"]==(m.get("source_google_drive_file_id") or m["google_drive_file_id"]) and cr["preview_url"]==c["url"] and DEST in cr["target_production_request_output_ids"],"exact_crop_lineage")
        profile=one("content_profiles?id=eq."+o["content_profile_id"]+"&select=airtable_record_id&limit=2")["airtable_record_id"]
        rows=read(selector);need(len(rows)==5,"slide_inventory")
        prior=[];desired=[];old_identities=[]
        for i,(s,c) in enumerate(zip(rows,prepared,strict=True),1):
            f=s["fields"];need(s["airtable_record_id"]==sid(i) and s["current_order"]==i and s["deleted_from_carousel"] is False and valid(f,i),"target_slide_fence")
            old=f[AUDIT]["prior_fields"] if AUDIT in f else f
            need(valid(old,i),"old_slide_fence")
            om=old[KEY];sha=om["sha256"];url=CDN+sha+".jpg"
            need(om==marker(OLD,sha) and re.fullmatch("[a-f0-9]{64}",sha) and all(old[k]==url for k in URL_KEYS),"old_slide_receipt")
            if i==1: need(sha==OLD_COVER and old["Google Drive File ID"]==OLD_DRIVE,"old_cover_identity")
            else: need(sha==c["sha256"] and old["Asset_Family_Key"]==c["media_asset_record_id"] and old["Google Drive File ID"]==c["google_drive_file_id"] and url==c["url"],"body_revision_changed")
            asset=one("media_assets?airtable_record_id=eq."+c["media_asset_record_id"]+"&select=*&limit=2")
            need(gal._owned(asset,profile,c["google_drive_file_id"]) and c["url"]==CDN+c["sha256"]+".jpg","new_rights_or_url")
            old_asset=one("media_assets?airtable_record_id=eq."+old["Asset_Family_Key"]+"&select=*&limit=2")
            need(gal._owned(old_asset,profile,old["Google Drive File ID"]),"old_rights")
            old_identities.append([i,old["Asset_Family_Key"],old["Google Drive File ID"],url,sha]);prior.append(old)
            d=replaced(old,c,old);need(f==old or f==d,"partial_revision_not_reconcilable");desired.append(d)
        need(fp(old_identities)==OLD,"old_package_fingerprint")
        need(read("studio_render_claims_4403?output_id=eq."+OID+"&select=claim_id&limit=1")==[],"render_claim")
        # Full CDN proof for the five correct current slides plus old superseded cover.
        with g.resource_slot("transfer",key="4632-griffith-revision-proof",limit=1,wait_seconds=5):
            with requests.Session() as sess:
                sess.trust_env=False
                for url,sha in [(c["url"],c["sha256"]) for c in prepared]+[(CDN+OLD_COVER+".jpg",OLD_COVER)]:
                    guard()
                    with sess.get(url,stream=True,timeout=(5,15),allow_redirects=False) as response:
                        need(response.status_code==200 and response.headers.get("Content-Type","").split(";")[0].lower()=="image/jpeg","cdn_unavailable")
                        data=bytearray()
                        for chunk in response.iter_content(65536):
                            data.extend(chunk);need(len(data)<=8*1024*1024,"cdn_limit")
                    need(gal._image_proof(bytes(data))==sha,"cdn_hash")
        guard();need(get_output()==o and read(selector)==rows and one("content_items?id=eq."+PID+"&select=*&limit=2")==p and one("production_requests?id=eq."+RID+"&select=*&limit=2")==r,"canonical_drift")
        for oldrow,d in zip(rows,desired,strict=True):
            guard();need(get_output()==o,"output_changed_during_revision")
            if oldrow["fields"]==d:continue
            now=datetime.now(timezone.utc).isoformat()
            path="carousel_slides?airtable_record_id=eq."+oldrow["airtable_record_id"]+"&updated_at=eq."+quote(oldrow["updated_at"])+"&deleted_from_carousel=eq.false&fields->>Approved%20For%20Final=eq.false&fields->>Shared_Asset_Approved=eq.false&fields->"+KEY+"->>package_sha256=eq."+OLD
            changed=_rest(cfg,path,"PATCH",{"fields":d,"updated_at":now},prefer="return=representation");need(isinstance(changed,list) and len(changed)==1 and changed[0]["fields"]==d,"slide_cas_no_blind_retry")
        guard();verified=read(selector);need(len(verified)==5 and all(v["airtable_record_id"]==sid(i) and v["fields"]==d and valid(v["fields"],i) for i,(v,d) in enumerate(zip(verified,desired,strict=True),1)),"slide_revision_readback")
        need(get_output()==o and one("content_items?id=eq."+PID+"&select=*&limit=2")==p,"output_or_parent_drift")
        at=datetime.now(timezone.utc).isoformat();mark={**sm,"prepared_at":at};package={**selected,"selected_clips":prepared,"aspect_ratio":"4:5","target_total_frames":5,"render_prep":{**selected["render_prep"],"render_total_frames":5,"render_clip_list_json":json.dumps(prepared)},KEY:mark}
        bag=dict(o["error_messages"]);sig=[O,"Instagram","Carousel","Native Photo Route",o["final_file_url"],prepared[0]["url"],prepared[0]["url"],5,o["output_caption"]]
        bag["SM_Scheduling_Approval_Preflight_v1"]={"version":1,"status":"verified","checked_at":at,"signature":json.dumps(sig,ensure_ascii=False,separators=(",",":")),"evidence":"public_media_full_bytes_and_geometry_verified","native_source_count":5,"scope":"technical_media_only","requires_human_approval":True,"scheduling_authorized":False,"publishing_authorized":False}
        bag[KEY]=mark;bag[AUDIT]={"at":at,"old_package_sha256":OLD,"new_package_sha256":NEW,"source_sibling":13245,"body_images_unchanged":4,"old_cover_sha256":OLD_COVER,"new_cover_sha256":NEW_COVER,"slides_readback":5,"new_uploads":0,"human_approval_required":True}
        body={"selected_assets":package,"render_clip_list":prepared,"selected_clip_count":5,"aspect_ratio":"4:5","thumbnail_url":prepared[0]["url"],"studio_preview_url":prepared[0]["url"],"output_status":"Ready for Review","review_status":"Review Sent","publish_status":"Not Ready","auto_publish_enabled":False,"publish_retry_eligible":False,"image_output_selected":True,"image_count":5,"asset_aspect_family":"4:5","error_messages":bag,"updated_at":at}
        path="platform_outputs?id=eq."+OID+"&updated_at=eq."+quote(o["updated_at"])+"&output_status=eq.In%20Production&review_status=eq.Pending%20Review&publish_status=eq.Not%20Ready&production_approved_at=is.null&published_at=is.null&studio_scheduled_at=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.false"
        guard();changed=_rest(cfg,path,"PATCH",body,prefer="return=representation");need(isinstance(changed,list) and len(changed)==1,"handoff_cas_no_blind_retry")
        check=get_output();need(check["output_status"]=="Ready for Review" and check["selected_assets"][KEY]==mark and check["render_clip_list"]==prepared and check["studio_preview_url"]==prepared[0]["url"] and check["production_approved_at"] is None and check["published_at"] is None and read(selector)==verified and gal.verified_gallery(client.get_record(PLATFORM_OUTPUTS_TABLE,O)),"review_gate")
        emit("griffith_instagram_review_verified",output=N,slides=5,body_images_reused=4,cover_revision_preserved=True,new_uploads=0,provider_writes=0)
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as exc:emit("blocked",reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-z0-9_]+",str(exc)) else type(exc).__name__);sys.exit(1)
