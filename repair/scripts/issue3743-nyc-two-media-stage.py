#!/usr/bin/env python3
"""#3743: stage exact two NYC replacement packages, no database or provider writes.
Reuse verified sibling gallery images and original ferry photos for vertical rendition.
Do not modify the existing source or grant final creative approval.
"""
from __future__ import annotations
import hashlib, io, json, os, sys, time
from pathlib import Path
import requests
from PIL import Image, ImageOps
from dotenv import load_dotenv
WATERMARK_DRIVE_ID="1WQyd5W1__HkaEkWyC38IMErW8702Rd4u"
WATERMARK_ASSET_ID="recTnq3abS2rcsTzK"
WATERMARK_SHA256="2199893b2668e976e350631e5386e33aece14d0b96a77907538ab67bbf50b344"
WATERMARK_POSITION="bottom-right"
WATERMARK_WIDTH_RATIO=0.12
WATERMARK_MARGIN=30

PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
NYC_PROFILE = "recgtK8Z7eNADNtVy"
OUTPUTS = {10857:("rec8I104V9gQmiOxf",10856,4,"TikTok Slideshow"),
           10876:("recu4dKOY5gGme2IM",10875,8,"Facebook Photo Set")}
STORIES = {
    2221: [
        ("recNysDZ8eTEItfhA", "1po1UDleSiRaf9Jxow7wWOz4dToJo7snT", "Staten Island Ferry 1", True),
        ("recwjoNLYRtjdmn4q", "18pB-cjG___DX4gMsuQqAFV23pnGu2mkJ", "Staten Island Ferry 4", True),
        ("rec7mAEWKnxpFOeq7", "1TpzJtmtjnjHwU44ODqZtHbGKAqEH0LK1", "Staten Island Ferry 5", True),
        ("recIw5xuV40gaUxds", "1L7EBh93Ydfjd-2ClufULz6-sU3gN5hmW", "Staten Island Ferry 9", True),
    ],
    2226: [
        ("recGYENqQEAuw93yf", "1sf_xe5Ms17y7mo9ahPoQr0tZdifPxjbP", "Unisphere-2__4x5__fill-crop-v2.jpg", False),
        ("recLERZVmaGlR9CbF", "1h-CcZOXJFY7uISPVjnbYAasL3pbTtrK1", "Unisphere-3__4x5__fill-crop-v2.jpg", False),
        ("recNOK3Ns5jRdoNYU", "1CyAUYmCiyvZBFTTetQKGqTo6pFJ9P0Ew", "Unisphere-4__4x5__fill-crop-v2.jpg", False),
        ("recv8g3KYEOKoxHh7", "1hccpW_kkBgtZc4pdAUA96d-aWJ_TYo8z", "Unisphere-5__4x5__fill-crop-v2.jpg", False),
    ],
}
BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
ENV = BASE / ".env"

def _setup():
    if not ENV.is_file(): raise RuntimeError("runner_env_missing")
    load_dotenv(ENV, override=False)
    if not os.getenv("PORT"): os.environ["PORT"] = "3350"
    sys.path.insert(0, str(BASE))
    for n in ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY",
              "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN",
              "R2_UPLOAD_WORKER_URL", "R2_UPLOAD_WORKER_SECRET"):
        if not os.getenv(n): raise RuntimeError("missing_owner_credential_" + n)
    if os.environ["SUPABASE_URL"].rstrip("/") != PROJECT: raise RuntimeError("wrong_supabase_project")
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    return GoogleDriveClient(), R2UploadClient()

def _get(table, params):
    k = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    res = requests.get(PROJECT + "/rest/v1/" + table, params=params,
                       headers={"apikey": k, "Authorization": "Bearer " + k},
                       timeout=35)
    res.raise_for_status()
    return res.json()



def _load_watermark(drive):
    content,mime=drive.download_file(WATERMARK_DRIVE_ID)
    if mime!="image/png" or len(content)!=2075758:
        raise RuntimeError("watermark_file_bytes_or_mime_changed")
    sha=hashlib.sha256(content).hexdigest()
    if sha!=WATERMARK_SHA256: raise RuntimeError("watermark_checksum_mismatch")
    with Image.open(io.BytesIO(content)) as im:
        im.load()
        if im.size!=(1024,1536) or im.mode!="RGBA":
            raise RuntimeError("watermark_geometry_or_alpha_format_changed")
        mark=im.convert("RGBA")
    alpha=mark.getchannel("A").getextrema()
    if alpha!=(0,255): raise RuntimeError("watermark_transparency_missing")
    return mark


def require(condition, code):
    if not condition: raise RuntimeError(code)

def read_public(url, expected, size):
    require(url.startswith("https://media.chicagoshining.com/studio/previews/") and url.endswith(".jpg"),"bad_cdn_url")
    res=requests.get(url,timeout=40,allow_redirects=False)
    require(res.status_code==200 and res.headers.get("Content-Type","").split(";")[0]=="image/jpeg","cdn_unavailable")
    data=res.content
    require(5000<len(data)<8*1024*1024 and hashlib.sha256(data).hexdigest()==expected,"cdn_hash_mismatch")
    with Image.open(io.BytesIO(data)) as im:
        im.load()
        require(im.format=="JPEG" and im.size==size,"cdn_geometry_mismatch")
    return data

def main():
    drive,r2=_setup()
    health=requests.get("http://127.0.0.1:3350/health",timeout=20).json()
    require(health.get("ok") is True and health.get("studio_write_source")=="supabase"
        and health.get("studio_runner_output_read_source")=="supabase","wrong_runner_authority")
    profiles=_get("content_profiles",{"airtable_record_id":"eq."+NYC_PROFILE,"select":"id,market_name","limit":2})
    require(len(profiles)==1 and profiles[0]["market_name"]=="New York City","wrong_profile")
    profile=profiles[0]["id"]
    rows=_get("platform_outputs",{"output_number":"in.(10856,10857,10875,10876)",
        "select":"id,airtable_record_id,output_number,content_item_id,content_profile_id,platform_output_type,output_title,output_caption,output_status,review_status,publish_status,render_status,do_not_publish,auto_publish_enabled,selected_clip_count,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,platform_publish_response,test_run_id,selected_assets,render_clip_list,error_messages,updated_at","limit":5})
    by={x["output_number"]:x for x in rows}
    require(len(by)==4,"exact_cohort_missing")
    assets=[x for s in STORIES.values() for x in s]
    originals=_get("media_assets",{"airtable_record_id":"in.("+",".join(x[0] for x in assets)+")",
      "select":"airtable_record_id,asset_name,google_drive_file_id,media_class,active,do_not_use,asset_status,metadata","limit":9})
    library={a["airtable_record_id"]:a for a in originals}
    require(len(library)==8,"source_assets_missing")
    for rid,did,name,_ in assets:
        a=library[rid];m=a.get("metadata") or {}
        require(a["asset_name"]==name and a["google_drive_file_id"]==did and a["media_class"]=="Image"
          and a["active"] is True and a["do_not_use"] is False and a["asset_status"]=="Available"
          and m.get("rights_status")=="Owned" and m.get("content_profile_airtable_id")==NYC_PROFILE,"asset_rights_or_identity_changed")
    wm=_load_watermark(drive)
    receipts=[]
    for n,(rid,sibling,old_count,kind) in OUTPUTS.items():
        target,src=by[n],by[sibling]; bag=target["error_messages"] or {}
        repair=bag.get("SM_NYC_Creative_Copy_Repair_20261122") or {}
        hold=bag.get("SM_NYC_Sibling_Visual_QA_Hold_20261122") or {}
        require(target["airtable_record_id"]==rid and target["content_profile_id"]==profile==src["content_profile_id"]
          and target["content_item_id"]==src["content_item_id"] and target["platform_output_type"]==kind
          and target["output_status"]=="Ready for Review" and target["review_status"] in (None,"Review Sent")
          and target["render_status"]=="Native Photo Route" and target["publish_status"]=="Not Ready"
          and target["do_not_publish"] is False and target["auto_publish_enabled"] is False
          and target["selected_clip_count"]==old_count
          and not any(target.get(k) for k in ("scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","test_run_id"))
          and not any(bag.get(k) for k in ("Platform_Post_ID","Platform_Media_ID","IG_Carousel_Parent_Container_ID","Studio_Publish_Dispatch_Count","Publish_Attempt_Count","Publish_Locked_At","Publish_Started_At"))
          and repair.get("media_replacement_in_progress") is True and hold.get("source_replacement_required") is True
          and target["output_title"]==src["output_title"] and target["output_caption"]==src["output_caption"],"target_changed_"+str(n))
        qa=src["error_messages"].get("SM_NYC_AI_Creative_QA_20261122") or {}
        require(qa.get("subject_verified") is True and qa.get("caption_and_hashtag_review")=="pass" and qa.get("output_native_slides_checked")==4 and qa.get("publishing_authorized") is False,"sibling_qa_missing")
        slides=_get("carousel_slides",{"deleted_from_carousel":"eq.false","fields->PO_Output_ID":"cs."+json.dumps([sibling]),
              "select":"airtable_record_id,current_order,fields","order":"current_order.asc","limit":12})
        story=STORIES[2221 if n==10857 else 2226]
        require(len(slides)==len(story)==len(src["render_clip_list"])==4,"sibling_manifest_incomplete")
        for i,((asset,did,name,raw),s,clip) in enumerate(zip(story,slides,src["render_clip_list"]),1):
            f=s["fields"]; q=f.get("SM_NYC_AI_Creative_QA_20261122") or {}; g=f.get("SM_NYC_Shared_Small_Watermark_20261122") or {}
            url=f["Final Image URL"]; sha=q.get("verified_branded_sha256","")
            require(s["current_order"]==i and f["PO_Output_ID"]==[sibling] and f["Platform Output"]==[src["airtable_record_id"]]
              and f["Asset_Family_Key"]==asset and f["Google Drive File ID"]==did and clip["mediaAssetRecordId"]==asset
              and clip["url"]==url==g.get("verified_branded_url") and len(sha)==64 and sha==g.get("branded_sha256")
              and q.get("brand_verified") is True and q.get("source_owner_rights_verified") is True
              and q.get("publishing_authorized") is False and g.get("cdn_sha256_verified") is True,"sibling_slide_changed")
            read_public(url,sha,(1080,1350))
            if n==10857:
                blob,mime=drive.download_file(did)
                require(mime in ("image/png","image/jpeg","image/webp") and 5000<len(blob)<16000000,"ferry_source_invalid")
                with Image.open(io.BytesIO(blob)) as im:
                    im.load()
                    im=ImageOps.exif_transpose(im).convert("RGB")
                require(im.height>im.width and .50<im.width/im.height<.65,"ferry_geometry_unexpected")
                base=ImageOps.fit(im,(1080,1920),method=Image.Resampling.LANCZOS).convert("RGBA")
                width=round(1080*WATERMARK_WIDTH_RATIO);height=round(wm.height*width/wm.width)
                layer=Image.new("RGBA",base.size,(0,0,0,0))
                layer.paste(wm.resize((width,height),Image.Resampling.LANCZOS),(1080-WATERMARK_MARGIN-width,1920-WATERMARK_MARGIN-height))
                out=io.BytesIO();Image.alpha_composite(base,layer).convert("RGB").save(out,format="JPEG",quality=95,optimize=True,subsampling=0)
                data=out.getvalue();sha=hashlib.sha256(data).hexdigest()
                key=f"studio/previews/repairs/issue3743/10857/slide-{i:02d}-{sha[:16]}.jpg"
                r2.put_object(key,data,"image/jpeg")
                url="https://media.chicagoshining.com/"+key
                for attempt in range(5):
                    try: read_public(url,sha,(1080,1920));break
                    except (RuntimeError,requests.RequestException):
                        if attempt==4:raise
                        time.sleep(3)
            receipts.append({"output":n,"target_updated_at":target["updated_at"],"source_output":sibling,"source_slide_id":s["airtable_record_id"],
                "order":i,"asset_id":asset,"drive_id":did,"asset_name":name,"url":url,"sha256":sha,
                "geometry":"1080x1920" if n==10857 else "1080x1350","cdn_verified":True,"human_approval_required":True})
    require(len(receipts)==8 and len({r["url"] for r in receipts})==8,"stage_count_mismatch")
    print("NYC3743_STAGE="+json.dumps({"verified":True,"assets":receipts,"database_writes":0,"provider_writes":0,"factory_approvals":0,"source_writes":0},separators=(",",":")),flush=True)

if __name__=="__main__":
    main()
