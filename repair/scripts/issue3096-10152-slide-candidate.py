"""Stage only #10152 approved slide 4 geometry correction for review; no bind, rearm, schedule or publish."""
import argparse,importlib.util,io,json,os,re,sys
from pathlib import Path
from urllib.parse import urlencode
N=10152
RID="recUtsS6GMxN8wDs3"
PROFILE="recT2rbKX3MF7cVFU"
APPROVAL="2026-11-18T20:21:20.739Z"
SLIDE="recqwvYY9pcSilJoT"
FAMILY="recJgjcRsS8OZPoeb"
DRIVE="1LmPI4QsjG10hfOLJUvuJL16C1kYDFHTe"
URL="https://media.chicagoshining.com/studio/previews/lettered/"+RID+"/3.jpg"
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def selftest():
    assert N==10152 and all(re.fullmatch(r"rec[A-Za-z0-9]{14}",v) for v in (RID,PROFILE,SLIDE,FAMILY))
    assert URL.endswith(RID+"/3.jpg")
def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    q=module("qualification",a.qualifier)
    old_request=q.request
    def read_only(path,body=None):
        q.require(body is None,"read_only_canonical")
        return old_request(path)
    q.request=read_only
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from PIL import Image,ImageOps
    import requests
    q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    health=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(health.get("ok") is True and health.get("studio_write_source")==health.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    def read():return q.one("platform_outputs",{"airtable_record_id":"eq."+RID})
    def slides():return q.request("carousel_slides?"+urlencode({"deleted_from_carousel":"eq.false","fields->PO_Output_ID":"cs."+json.dumps([N]),"select":"airtable_record_id,current_order,deleted_from_carousel,fields,ig_child_container_id,updated_at","order":"current_order.asc,airtable_record_id.asc","limit":"5"}))
    with resource_slot("recovery_media_stage",key="issue3096-10152-slide-candidate",limit=1,wait_seconds=0):
        r=read();p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        b=r.get("error_messages") or {}
        q.require(r["output_number"]==N and p["airtable_record_id"]==PROFILE and r["platform"]=="Facebook" and r["platform_output_type"]=="Facebook Photo Set" and r["render_status"]=="Native Photo Route" and r["review_status"]=="Approved" and r["output_status"]=="Approved for Publishing" and r["publish_status"]=="Ready to Schedule","original_identity_or_approval_changed")
        q.require(r.get("aspect_ratio")=="4:5" and r["selected_clip_count"]==r["image_count"]==4 and r.get("auto_publish_enabled") is False and r.get("publish_retry_eligible") is False and r.get("do_not_publish") is False and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","publish_hold_reason")),"protected_output")
        q.require(b.get("Review_Decision_At")==APPROVAL and not any(b.get(k) for k in ("Publish_Locked_By","Publish_Locked_At","Platform_Post_ID","Platform_Media_ID","FB_Post_ID")),"active_or_public_operation")
        original_slides=slides();q.require(len(original_slides)==4,"original_slide_count_changed")
        hashes=[]
        for i,s in enumerate(original_slides,1):
            f=s["fields"];url=f.get("Final Image URL")
            q.require(s["current_order"]==i==f.get("Slide Number") and f.get("Platform Output")==[RID] and f.get("PO_Output_ID")==[N] and f.get("Review Status")=="Final Approved" and f.get("Shared_Asset_Approved") is True and f.get("Asset_4x5_Public_Status")=="Ready" and url==f.get("Asset_4x5_Public_URL")==("https://media.chicagoshining.com/studio/previews/lettered/"+RID+"/"+str(i-1)+".jpg"),"original_slide_identity_changed")
            data=q.cdn(url);q.require(0<len(data)<=8*1024*1024,"bounded_image_required")
            hashes.append(q.sha(data))
            with Image.open(io.BytesIO(data)) as im:
                im.load()
                if i<4:q.require(im.size==(1080,1350),"additional_geometry_defect")
                else:
                    q.require(s["airtable_record_id"]==SLIDE and url==URL and q.drive_id(f["Asset_4x5_File_URL"])==DRIVE and f.get("Google Drive File ID") in (None,DRIVE) and f.get("Asset_Family_Key") in (None,FAMILY) and not s.get("ig_child_container_id") and not f.get("FB_Photo_ID"),"exact_slide_source_changed")
                    q.require(im.size!=(1080,1350) and im.width>0 and im.height>0,"geometry_defect_not_current")
                    original_geometry=list(im.size)
                    a0=q.one("media_assets",{"google_drive_file_id":"eq."+DRIVE},"airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,metadata")
                    q.require(a0["airtable_record_id"]==FAMILY and a0["asset_status"]=="Available" and q.owned_asset(a0,PROFILE) and a0["google_drive_file_id"]==DRIVE,"source_rights_unverified")
                    g=GoogleDriveClient();q.owner(g,DRIVE,APPROVAL)
                    raw,mime=g.download_file(DRIVE,timeout=45)
                    q.require(str(mime).startswith("image/") and 0<len(raw)<=8*1024*1024,"owned_source_invalid")
                    with Image.open(io.BytesIO(raw)) as source:source.load()
                    # Keep every original pixel's composition. Non-4:5 input is padded, never stretched/cropped.
                    image=ImageOps.contain(im.convert("RGB"),(1080,1350),Image.Resampling.LANCZOS)
                    canvas=Image.new("RGB",(1080,1350),(0,0,0));canvas.paste(image,((1080-image.width)//2,(1350-image.height)//2))
                    out=io.BytesIO();canvas.save(out,format="JPEG",quality=95,subsampling=0);candidate=out.getvalue()
        def unchanged():
            q.require(not recovery_read_only_active() and not circuit_open() and read()==r and slides()==original_slides,"canonical_revision_changed")
        unchanged();q.require(q.sha(q.cdn(URL))==hashes[3],"original_hash_changed")
        digest=q.sha(candidate);key="studio/previews/repairs/issue3096/review-gallery/"+RID+"/slide-4-"+digest+".jpg"
        R2UploadClient().put_object(key,candidate,"image/jpeg")
        candidate_url="https://media.chicagoshining.com/"+key
        actual=q.cdn(candidate_url);q.require(q.sha(actual)==digest,"candidate_readback_mismatch")
        with Image.open(io.BytesIO(actual)) as im:
            im.load();q.require(im.format=="JPEG" and im.size==(1080,1350),"candidate_geometry_invalid")
        unchanged()
        q.require(all(q.sha(q.cdn(s["fields"]["Final Image URL"]))==h for s,h in zip(original_slides,hashes)),"original_hash_changed")
        result={"output":N,"verified":True,"order":4,"slide_record_id":SLIDE,"source_url":URL,"source_sha256":hashes[3],"source_drive_id":DRIVE,"media_asset_record_id":FAMILY,"original_geometry":original_geometry,"candidate_url":candidate_url,"candidate_sha256":digest,"geometry":"1080x1350","full_composition_retained":True,"fresh_factory_review_required":True,"prior_provider_reconciliation_required":True}
        print("ISSUE3096_10152_CANDIDATE="+json.dumps({"outcomes":[result],"canonical_writes":0,"provider_writes":0,"schedule_writes":0,"storage_writes":1,"candidates_bound":False},separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--original");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
