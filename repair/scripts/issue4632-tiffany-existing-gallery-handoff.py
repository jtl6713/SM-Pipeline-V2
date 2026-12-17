"""Reconcile only Tiffany's already staged Facebook native package; no new media or approval."""
import os,json,sys,hashlib,sqlite3,re,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import quote
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
N=13243;OID="3d466b00-0475-4bb6-bf81-e9d097c74edf";O="reckVubLsU1ZKEglO"
SIB="88ae0fac-b63d-4436-8053-6faebdfd5651";P="rec6uqT6d6pa9185u";PID="40012187-586d-4e13-af40-c3f924a9c850";R="recdAmrBOcDDm8Z6k";RID="9885fcd8-554b-4bbc-a6e4-e907ce61ec5b";JOB="spj-1e27498f29b6";DEST="recHVcW4oUZ6HvanI"
PACKAGE="84dae88d490c5e050428a1163e240928ccebb21b547acfe33a26a5b1c27687ef";KEY="SM_Studio_Native_Gallery_2873"
VERSIONS={"2026-12-16-wabash-native-stamp-4632","2026-12-16-exact-preparation-fair-turn-4632"}
CDN="https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/"+P+"/"
FENCES=("test_run_id","production_approved_at","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","remotion_job_id","final_file_url","publish_asset_url","publish_hold_reason","publish_hold_source")
BAG_FENCES=("Platform_Post_ID","Platform_Media_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At","Publish_Attempt_Count","Studio_Publish_Attempt_Count","Studio_Publish_Dispatch_Count","IG_Carousel_Parent_Container_ID","Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Supabase_Approval_Receipt","SM_Factory_Held_Review_Receipt","SM_2618_Creative_QA_Hold","Studio_R4_Render_Claim_4403","Studio_Selected_Photo_Render_Claim",KEY)
def need(ok,why):
    if not ok:raise RuntimeError(why)
def emit(event,**kw):print("TIFFANY_4632="+json.dumps({"event":event,**kw},separators=(",",":")),flush=True)
def fp(clips):
    return hashlib.sha256(json.dumps([[c["order"],c["media_asset_record_id"],c["google_drive_file_id"],c["url"],c["sha256"]] for c in clips],separators=(",",":")).encode()).hexdigest()
def slide_ok(s,c):
    f=s.get("fields") or {};m=f.get(KEY) or {};i=c["order"]
    sid="rec"+hashlib.sha256(f"studio-gallery-2873:{O}:{i}".encode()).hexdigest()[:14]
    return s.get("airtable_record_id")==sid and s.get("current_order")==i and s.get("deleted_from_carousel") is False and f.get("Platform Output")==[O] and f.get("PO_Output_ID")==[N] and f.get("Content Item")==[P] and f.get("Platform")=="Facebook" and f.get("Aspect Ratio")=="4:5" and f.get("Slide Number")==i and f.get("Current Order")==i and f.get("Is Cover")== (i==1) and f.get("Approved For Final") is False and f.get("Shared_Asset_Approved") is False and f.get("Review Status")=="Review Sent" and f.get("Google Drive File ID")==c["google_drive_file_id"] and f.get("Asset_Family_Key")==c["media_asset_record_id"] and all(f.get(k)==c["url"] for k in ("Final Image URL","Current Image URL","Asset_4x5_Public_URL","IG_Public_Asset_URL")) and m=={"request_id":R,"package_sha256":PACKAGE,"sha256":c["sha256"],"owned_media_verified":True,"human_approval_required":True}
def crop_lineage(crop,master,original):
    source_id=master.get("source_google_drive_file_id") or master.get("google_drive_file_id")
    return bool(source_id and crop.get("source_drive_file_id")==source_id and crop.get("source_media_asset_id")==master.get("media_asset_record_id")==original.get("media_asset_record_id") and crop.get("preview_url")==original.get("url") and DEST in crop.get("target_production_request_output_ids",[]))
def fixture():
    c={"order":2,"media_asset_record_id":"recFixture000000","google_drive_file_id":"fixture-drive","url":"https://example.test/a.jpg","sha256":"a"*64}
    f={"Platform Output":[O],"PO_Output_ID":[N],"Content Item":[P],"Platform":"Facebook","Aspect Ratio":"4:5","Slide Number":2,"Current Order":2,"Is Cover":False,"Approved For Final":False,"Shared_Asset_Approved":False,"Review Status":"Review Sent","Google Drive File ID":c["google_drive_file_id"],"Asset_Family_Key":c["media_asset_record_id"],KEY:{"request_id":R,"package_sha256":PACKAGE,"sha256":c["sha256"],"owned_media_verified":True,"human_approval_required":True},**{k:c["url"] for k in ("Final Image URL","Current Image URL","Asset_4x5_Public_URL","IG_Public_Asset_URL")}}
    s={"airtable_record_id":"rec"+hashlib.sha256(f"studio-gallery-2873:{O}:2".encode()).hexdigest()[:14],"current_order":2,"deleted_from_carousel":False,"fields":f}
    assert slide_ok(s,c)
    for k,v in (("Approved For Final",True),("Google Drive File ID","other"),("Content Item",["other"]),("Final Image URL","other")):
        assert not slide_ok({**s,"fields":{**f,k:v}},c)
    assert fp([c])!=fp([{**c,"url":"other"}])
    # A sibling approval is evidence only: target slide approval remains forbidden.
    assert not slide_ok({**s,"fields":{**f,"Shared_Asset_Approved":True}},c)
    master={"google_drive_file_id":"watermarked","source_google_drive_file_id":"original","media_asset_record_id":"master"}
    original={"media_asset_record_id":"master","url":"https://example.test/crop.jpg"}
    crop={"source_drive_file_id":"original","source_media_asset_id":"master","preview_url":original["url"],"target_production_request_output_ids":[DEST]}
    assert crop_lineage(crop,master,original)
    assert not crop_lineage({**crop,"source_drive_file_id":"different"},master,original)
    assert not crop_lineage({**crop,"source_media_asset_id":"different"},master,original)
    assert not crop_lineage({**crop,"target_production_request_output_ids":[]},master,original)
    print("TIFFANY_4632_FIXTURE_PASS")
def main():
    from dotenv import load_dotenv
    import requests
    need((RUNNER/".env").is_file(),"runner_env")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from studio_produce import workload_governor as g,native_gallery as gal
    from render.fields import parse_json_field
    from airtable.client import AirtableClient
    from supabase_pipeline import _rest,studio_write_source
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    new_version="2026-12-17-service-owned-dispatch-4632"
    if PIPELINE_RUNNER_CODE_VERSION==new_version:
        # Deployment status alone is insufficient; verify exact reviewed local modules.
        expected={"config.py":"1c0c5a37d8b2dd3d0e5e36252bc225066661bb02","studio_produce/native_gallery.py":"3bece59a226555dd2ecbaaba56a8c6ad53f25d17","studio_produce/workload_governor.py":"e25504531d284721f076e12dc2c625ff7c4d4875","supabase_pipeline.py":"20277c2f0d74b0131ccdaad3bd259e27cd13c529","render/fields.py":"6b8d39737a2c674066a951cc727dd581f0d31ffe","airtable/client.py":"a1b256b9fb808ee0b12a9a99a9e2d28c0c48d6dc","studio_produce/constants.py":"f9660d5d1618de486c1978cb96d35d718aa8fcf0"}
        for path,sha in expected.items():
            raw=(RUNNER/path).read_bytes()
            need(any(hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()==sha for data in (raw,raw.replace(b"\r\n",b"\n"))),"local_source_drift")
    need(PIPELINE_RUNNER_CODE_VERSION in VERSIONS|{new_version},"local_version")
    need(g.enabled() and not g.recovery_read_only_active(),"local_governor_or_read_only")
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
        need(h.get("version")==PIPELINE_RUNNER_CODE_VERSION and h.get("ok") is True and h.get("studio_write_source")==h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and w.get("coordination_store_id")==g.coordination_store_id() and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False,"health")
        return w
    selector="carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+quote(json.dumps([N]))+"&select=*&order=current_order.asc&limit=6"
    def snapshot():
        o=one("platform_outputs?id=eq."+OID+"&select=*&limit=2");sib=one("platform_outputs?id=eq."+SIB+"&select=*&limit=2")
        p=one("content_items?id=eq."+PID+"&select=*&limit=2");r=one("production_requests?id=eq."+RID+"&select=*&limit=2")
        l=one("production_request_outputs?platform_output_id=eq."+OID+"&select=*&limit=2")
        need(o["airtable_record_id"]==O and o["output_number"]==N and o["content_item_id"]==PID and o["platform"]=="Facebook" and o["studio_output_type"]=="Multi-Image Post" and o["platform_output_type"]=="Facebook Photo Set","output_identity")
        need(p["airtable_record_id"]==P and p["production_request_id"]==RID and r["airtable_record_id"]==R and r["promoted_content_item_id"]==PID and p["content_profile_id"]==o["content_profile_id"]==sib["content_profile_id"] and r["request_status"]=="Promoted" and r["variant_status"]=="Ready","parent_identity")
        need(l["airtable_record_id"]==DEST and l["production_request_id"]==RID and l["content_item_id"]==PID and l["platform"]=="Facebook" and l["enabled"] is True and l["aspect_ratio"]=="4:5","destination_identity")
        job=r["production_job"]
        need(job["job_id"]==JOB and job["step"]=="blocked" and job.get("error")=="Supabase mutation not confirmed for tblrlPeboBthkplH0","job_checkpoint")
        b=o.get("error_messages") or {};sel=o.get("selected_assets") or {};sbase=sib.get("selected_assets") or {};marker=sbase.get(KEY) or {};prepared=sbase.get("selected_clips") or []
        need(o["output_status"]=="In Production" and o["render_status"]=="Native Photo Route" and o["review_status"]=="Pending Review" and o["publish_status"]=="Ready to Publish" and o["publish_retry_eligible"] is True and o["do_not_publish"] is False and o["auto_publish_enabled"] is False and not any(o.get(k) for k in FENCES) and not any(b.get(k) for k in BAG_FENCES) and not o.get("studio_preview_url") and not sel.get(KEY),"lifecycle_fence")
        need(sib["content_item_id"]==PID and sib["output_number"]==13242 and sib["platform"]=="Instagram" and (sib["output_status"],sib["review_status"]) in {("Ready for Review","Review Sent"),("Approved for Publishing","Approved")} and sib["render_status"]=="Native Photo Route" and sib["output_title"]==o["output_title"] and sib["output_caption"]==o["output_caption"] and marker==sib["error_messages"][KEY] and marker.get("complete") is True and marker.get("human_approval_required") is True and marker.get("provider_writes")==0 and marker.get("request_id")==R and marker.get("slide_count")==5 and marker.get("package_sha256")==PACKAGE and marker.get("skipped_exact_duplicate_sources")==[],"sibling_receipt")
        clips=sel.get("selected_clips") or []
        need(sel.get("authority")==sbase.get("authority")==gal.AUTHORITY and sel.get("production_request_record_id")==R and sbase.get("production_request_record_id")==R and len(clips)==4 and len(prepared)==5 and fp(prepared)==PACKAGE and sib["render_clip_list"]==prepared,"exact_source_receipt")
        need(prepared[0]["is_cover"] is True and prepared[0]["google_drive_file_id"]==p["extras"]["Thumbnail_Google_Drive_File_ID"] and o["thumbnail_url"]==p["thumbnail_url"],"cover_identity")
        crop_rows=read("studio_media_transfer_queue?payload->>production_request_record_id=eq."+R+"&payload->>aspect_ratio=eq.4%3A5&status=eq.Ready&select=payload&limit=10")
        crops={i["payload"]["source_asset_id"]:i["payload"] for i in crop_rows}
        masters={i["id"]:i for i in r["master_assets"]}
        need(len(crops)==len(crop_rows)==4 and len(masters)==4,"crop_inventory")
        profile=one("content_profiles?id=eq."+o["content_profile_id"]+"&select=airtable_record_id&limit=2")["airtable_record_id"]
        for original,final in zip(clips,prepared[1:],strict=True):
            sid=original["source_asset_id"];crop=crops[sid];master=masters[sid]
            need(final["source_asset_id"]==sid and original["google_drive_file_id"]==final["google_drive_file_id"]==crop["drive_file_id"] and crop["media_asset_record_id"]==final["media_asset_record_id"] and crop_lineage(crop,master,original) and crop["width"]==1080 and crop["height"]==1350 and original["media_kind"]=="photo" and final["media_kind"]=="photo","original_crop_drift")
        assets=[]
        for i,c in enumerate(prepared,1):
            need(c["order"]==i and c["url"]==CDN+c["sha256"]+".jpg" and re.fullmatch("[a-f0-9]{64}",c["sha256"]),"content_address")
            asset=one("media_assets?airtable_record_id=eq."+c["media_asset_record_id"]+"&select=*&limit=2")
            need(gal._owned(asset,profile,c["google_drive_file_id"]),"rights_or_profile")
            assets.append(asset)
        slides=read(selector)
        need(len(slides)==5 and all(slide_ok(s,c) for s,c in zip(slides,prepared,strict=True)),"target_slide_receipt")
        need(read("studio_render_claims_4403?output_id=eq."+OID+"&select=claim_id&limit=1")==[],"render_claim")
        return o,sib,p,r,l,crop_rows,assets,slides
    def no_target_owner():
        with sqlite3.connect(g.database_path().resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:
            row=db.execute("SELECT state,token,lease_until FROM producer_jobs WHERE request_id=?",(R,)).fetchone()
        need(row is None or (row[0]=="paused" and row[1] is None and row[2] is None),"target_producer_owned_or_queued")
    # This is an already-staged metadata reconciliation, not preparation:
    # no crop/letter/cover generation, writes to media or producer admission.
    # _rest uses ordinary supabase_read/supabase_write governor slots; the
    # five immutable CDN readbacks use the existing transfer limit. Reject
    # any unrelated target-owner race before CAS, and leave other owners alone.
    health();no_target_owner()
    before=snapshot();o,sib=before[:2];prepared=sib["selected_assets"]["selected_clips"]
    with g.resource_slot("transfer",key="4632-tiffany-existing-cdn-proof",limit=1,wait_seconds=5):
        with requests.Session() as s:
            s.trust_env=False
            for c in prepared:
                no_target_owner()
                with s.get(c["url"],stream=True,timeout=(5,15),allow_redirects=False) as response:
                    need(response.status_code==200 and response.headers.get("Content-Type","").split(";")[0].lower()=="image/jpeg","cdn_media_unavailable")
                    data=bytearray()
                    for chunk in response.iter_content(65536):
                        data.extend(chunk);need(len(data)<=8*1024*1024,"cdn_byte_limit")
                need(gal._image_proof(bytes(data))==c["sha256"],"cdn_hash_or_geometry")
                emit("slide_verified",slide=c["order"],sha256=c["sha256"])
    health();no_target_owner();need(snapshot()==before,"canonical_drift")
    at=datetime.now(timezone.utc).isoformat()
    marker={**sib["selected_assets"][KEY],"prepared_at":at}
    selected=o["selected_assets"]
    package={**selected,"selected_clips":prepared,"aspect_ratio":"4:5","target_total_frames":5,"render_prep":{**(selected.get("render_prep") or {}),"render_total_frames":5,"render_clip_list_json":json.dumps(prepared)},KEY:marker}
    bag=dict(o["error_messages"]);sig=[O,"Facebook","Multi-Image Post","Native Photo Route",o["final_file_url"],prepared[0]["url"],prepared[0]["url"],5,o["output_caption"]]
    bag["SM_Scheduling_Approval_Preflight_v1"]={"version":1,"status":"verified","checked_at":at,"signature":json.dumps(sig,ensure_ascii=False,separators=(",",":")),"evidence":"public_media_full_bytes_and_geometry_verified","native_source_count":5,"scope":"technical_media_only","requires_human_approval":True,"scheduling_authorized":False,"publishing_authorized":False}
    bag[KEY]=marker
    bag["SM_4632_Existing_Native_Package_Handoff"]={"at":at,"source_sibling":13242,"package_sha256":PACKAGE,"slides_readback":5,"provider_writes":0,"new_uploads":0,"human_approval_required":True}
    body={"selected_assets":package,"render_clip_list":prepared,"selected_clip_count":5,"aspect_ratio":"4:5","thumbnail_url":prepared[0]["url"],"studio_preview_url":prepared[0]["url"],"output_status":"Ready for Review","review_status":"Review Sent","publish_status":"Not Ready","auto_publish_enabled":False,"publish_retry_eligible":False,"image_output_selected":True,"image_count":5,"asset_aspect_family":"4:5","fb_image_publish_mode":"Multi-Photo Collage","error_messages":bag,"updated_at":at}
    path="platform_outputs?id=eq."+OID+"&updated_at=eq."+quote(o["updated_at"])+"&output_status=eq.In%20Production&review_status=eq.Pending%20Review&publish_status=eq.Ready%20to%20Publish&production_approved_at=is.null&published_at=is.null&studio_scheduled_at=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.false"
    no_target_owner();changed=_rest(cfg,path,"PATCH",body,prefer="return=representation");need(isinstance(changed,list) and len(changed)==1,"handoff_unconfirmed_no_retry")
    check=one("platform_outputs?id=eq."+OID+"&select=*&limit=2")
    need(check["output_status"]=="Ready for Review" and check["selected_assets"][KEY]==marker and check["render_clip_list"]==prepared and check["studio_preview_url"]==prepared[0]["url"] and check["production_approved_at"] is None and check["published_at"] is None and check["publish_status"]=="Not Ready" and read(selector)==before[-1],"handoff_readback")
    final=client.get_record(PLATFORM_OUTPUTS_TABLE,O);need(gal.verified_gallery(final),"native_review_gate")
    emit("review_package_verified",output=N,slides=5,uploads=0,provider_writes=0)
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as exc:emit("blocked",reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-z0-9_]+",str(exc)) else type(exc).__name__);sys.exit(1)
