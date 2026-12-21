"""Bounded Griffith original Facebook review production and read-only Museum source proof."""
import hashlib,io,json,os,re,sqlite3,sys
from pathlib import Path
from urllib.parse import quote
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
G="recr8QIqrQ2bTrdBf"; GC="recqP7Dqw5L9VcpDW"; FB="reciGETvmBM6bniaT"; FID="203caba0-6702-4755-a5bf-cefa3668a712"
GJ="spj-a0670ad5a776"; OLD="1pn97fPX3zRQqMOKGEp406BrGbqwOJwAb"; NEW="1vq-FnAh7_gUyJdRX9sgQHsSB7qhnf8SF"
M="recv2AbHqowcp3nQr"; MA="recV9X6n0f7VHA0wa"; MD="1aFTTXsvSXHOHvXNRXzw40YiYOXRGhK56"
MS="0d9fcdadac09aa6e335089982f1554581e89594a8331de85baf29922e725bc01"; MB=14343915
VERSION="2026-12-17-service-owned-dispatch-4632"
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def emit(event,**kw):
    print("NATIVE_4632="+json.dumps({"event":event,**kw},separators=(",",":")),flush=True)
def verify_download(meta, data, fid, limit, expected_sha=None):
    need(meta.get("id")==fid and meta.get("trashed") is False and meta.get("mimeType") in {"image/png","image/jpeg"} and str(meta.get("size")).isdigit() and 0<int(meta["size"])<=limit,"drive_metadata")
    need(len(data)==int(meta["size"]),"drive_byte_count")
    sha=hashlib.sha256(data).hexdigest()
    need(expected_sha is None or sha==expected_sha,"drive_receipt_hash")
    return sha
def fixture():
    data=b"fixture";sha=hashlib.sha256(data).hexdigest();m={"id":"x","trashed":False,"mimeType":"image/jpeg","size":str(len(data))}
    assert verify_download(m,data,"x",10,sha)==sha
    for bad in [{**m,"size":"8"},{**m,"trashed":True},{**m,"id":"y"}]:
        try: verify_download(bad,data,"x",10,sha)
        except RuntimeError: pass
        else: raise AssertionError("accepted bad receipt")
    print("NATIVE_4632_FIXTURE_PASS")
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
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and g.enabled() and not g.recovery_read_only_active(),"local_version_or_governor")
    cfg=(client:=AirtableClient())._settings;need(studio_write_source(cfg)=="supabase","canonical_authority")
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def read(path):return _rest(cfg,path,"GET")
    def one(path):
        a=read(path);need(isinstance(a,list) and len(a)==1,"identity");return a[0]
    def health():
        with requests.Session() as sess:
            sess.trust_env=False
            def get(path):
                a=sess.get("http://127.0.0.1:3350"+path,headers=rh,timeout=(5,10),allow_redirects=False);a.raise_for_status();return a.json()
            h=get("/health");w=get("/admin/workload")
        need(h.get("version")==VERSION and h.get("ok") is True and h.get("studio_write_source")==h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and w.get("coordination_store_id")==g.coordination_store_id() and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False,"health")
    def no_owner(rid):
        with sqlite3.connect(g.database_path().resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:
            row=db.execute("SELECT state,token,lease_until FROM producer_jobs WHERE request_id=?",(rid,)).fetchone()
        need(row is None or (row[0]=="paused" and row[1] is None and row[2] is None),"target_owner_or_queue")
    drive=GoogleDriveClient()
    def read_drive(fid,limit,sha=None):
        before=drive.get_file(fid,fields="id,mimeType,size,trashed,modifiedTime")
        need(before.get("id")==fid and before.get("trashed") is False and str(before.get("size")).isdigit() and 0<int(before["size"])<=limit,"drive_metadata")
        data,mime=drive.download_file(fid,timeout=60)
        digest=verify_download(before,data,fid,limit,sha)
        need(before==drive.get_file(fid,fields="id,mimeType,size,trashed,modifiedTime"),"drive_revision_drift")
        with Image.open(io.BytesIO(data)) as img:
            info={"format":img.format,"width":img.width,"height":img.height,"orientation":img.getexif().get(274,1),"sha256":digest,"bytes":len(data)}
            need(img.width*img.height<=48_000_000,"audit_pixel_limit")
            img.verify()
        return data,info
    health()
    # Read-only byte/geometry evidence, under normal transfer limits. No media rewrite.
    try:
        asset=one("media_assets?airtable_record_id=eq."+MA+"&select=*&limit=2")
        crop=one("studio_media_transfer_queue?status=eq.Ready&payload->>production_request_record_id=eq."+M+"&payload->>media_asset_record_id=eq."+MA+"&select=payload&limit=2")["payload"]
        proof=asset["metadata"]["artifact_lifecycle_v1"]
        need(asset["active"] is True and asset["do_not_use"] is False and asset["asset_status"]=="Available" and asset["google_drive_file_id"]==crop["drive_file_id"]==proof["provider_file_id"]==MD and asset["metadata"]["rights_status"]=="Owned" and proof["output_sha256"]==MS and proof["output_bytes"]==MB and proof["transfer_id"]==crop["transfer_id"] and crop["preview_artifact_lifecycle_v1"]["output_sha256"]==MS,"museum_receipt")
        with g.resource_slot("transfer",key="4632-museum-exact-source-proof",limit=1,wait_seconds=10):
            data,info=read_drive(MD,24*1024*1024,MS)
        emit("museum_source_verified",**info)
    except Exception as exc:
        emit("museum_audit_deferred",reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-z0-9_]+",str(exc)) else type(exc).__name__)
    # Need current/previous cover evidence even if actual distinct; do not mutate prior slides here.
    try:
        p=one("content_items?airtable_record_id=eq."+GC+"&select=*&limit=2")
        need(p["extras"]["Thumbnail_Google_Drive_File_ID"]==NEW and p["extras"]["Thumbnail_Status"]=="Generated","griffith_cover_revision")
        with g.resource_slot("transfer",key="4632-griffith-original-cover-proof",limit=1,wait_seconds=10):
            old,old_info=read_drive(OLD,16*1024*1024);new,new_info=read_drive(NEW,16*1024*1024)
            a=gal._cover_jpeg(old);b=gal._cover_jpeg(new)
            emit("griffith_cover_verified",old=old_info,new=new_info,old_normalized_sha256=gal._image_proof(a),new_normalized_sha256=gal._image_proof(b),identical=a==b)
    except Exception as exc:
        emit("griffith_cover_audit_deferred",reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-z0-9_]+",str(exc)) else type(exc).__name__)
    # Exact original request, existing Facebook output without any staged slides.
    health();no_owner(G)
    with g.exact_preparation_slot(wait_seconds=180) as owned:
        def guard():
            owned();no_owner(G)
        guard()
        row=one("platform_outputs?id=eq."+FID+"&select=*&limit=2")
        parent=one("content_items?airtable_record_id=eq."+GC+"&select=*&limit=2")
        req=one("production_requests?airtable_record_id=eq."+G+"&select=*&limit=2")
        link=one("production_request_outputs?platform_output_id=eq."+FID+"&select=*&limit=2")
        need(row["airtable_record_id"]==FB and row["output_number"]==13245 and row["platform"]=="Facebook" and row["platform_output_type"]=="Facebook Photo Set" and row["output_status"]=="In Production" and row["review_status"]=="Pending Review" and row["publish_status"]=="Not Ready" and row["publish_retry_eligible"] is False and gal._safe_output(row),"griffith_output_fence")
        need(row["content_item_id"]==parent["id"]==req["promoted_content_item_id"] and parent["production_request_id"]==req["id"]==link["production_request_id"] and link["content_item_id"]==parent["id"] and link["platform"]=="Facebook" and link["enabled"] is True and link["aspect_ratio"]=="4:5" and parent["content_profile_id"]==row["content_profile_id"],"griffith_identity")
        need(req["production_job"]["job_id"]==GJ and req["production_job"]["step"]=="blocked" and req["production_job"].get("error")=="Native gallery retry encountered a different or approved revision" and req["variant_status"]=="Ready" and parent["extras"]["Thumbnail_Google_Drive_File_ID"]==NEW,"griffith_checkpoint")
        need(not any(row.get(k) for k in ("production_approved_at","published_at","scheduled_post_date","studio_scheduled_at","platform_post_url","platform_publish_response","remotion_job_id","final_file_url","studio_preview_url")) and not (row.get("selected_assets") or {}).get(gal.KEY),"griffith_no_prior_handoff")
        need(read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+quote("[13245]")+"&select=airtable_record_id&limit=1")==[],"griffith_existing_slides")
        need(read("studio_render_claims_4403?output_id=eq."+FID+"&select=claim_id&limit=1")==[],"griffith_render_claim")
        clips=row["selected_assets"]["selected_clips"]
        masters={m["id"]:m for m in req["master_assets"]}
        crops=read("studio_media_transfer_queue?status=eq.Ready&payload->>production_request_record_id=eq."+G+"&payload->>aspect_ratio=eq.4%3A5&select=payload&limit=10")
        cm={i["payload"]["source_asset_id"]:i["payload"] for i in crops}
        need(len(clips)==len(masters)==len(crops)==len(cm)==4,"griffith_exact_inventory")
        for clip in clips:
            sid=clip["source_asset_id"];c=cm[sid];m=masters[sid]
            need(c["drive_file_id"]==clip["google_drive_file_id"] and c["source_media_asset_id"]==m["media_asset_record_id"]==clip["media_asset_record_id"] and c["source_drive_file_id"]==(m.get("source_google_drive_file_id") or m["google_drive_file_id"]) and c["preview_url"]==clip["url"] and link["airtable_record_id"] in c["target_production_request_output_ids"],"griffith_crop_lineage")
        guard()
        marker=gal.complete_gallery(client,{"id":G},{"id":GC},{"id":FB},require_owned=guard,expected_revision=row)
        check=one("platform_outputs?id=eq."+FID+"&select=*&limit=2")
        need(check["output_status"]=="Ready for Review" and check["review_status"]=="Review Sent" and check["publish_status"]=="Not Ready" and check["production_approved_at"] is None and check["published_at"] is None and check["selected_assets"][gal.KEY]==marker and marker["slide_count"]==5 and gal.verified_gallery(client.get_record(PLATFORM_OUTPUTS_TABLE,FB)),"griffith_handoff")
        emit("griffith_facebook_review_verified",output=13245,slides=5,package_sha256=marker["package_sha256"],provider_writes=0)
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as exc:
            emit("blocked",reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-z0-9_]+",str(exc)) else type(exc).__name__);sys.exit(1)
