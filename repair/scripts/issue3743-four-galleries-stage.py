#!/usr/bin/env python3
"""Stage four legacy gallery repairs for fresh Factory review. No DB/provider writes."""
from __future__ import annotations
import hashlib,io,json,os,re,sys,time
from pathlib import Path
import requests
from PIL import Image,ImageOps
from dotenv import load_dotenv
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
WATERMARK_DRIVE_ID="1WQyd5W1__HkaEkWyC38IMErW8702Rd4u"
WATERMARK_ASSET_ID="recTnq3abS2rcsTzK"
WATERMARK_SHA256="2199893b2668e976e350631e5386e33aece14d0b96a77907538ab67bbf50b344"
WATERMARK_WIDTH_RATIO=0.12
WATERMARK_MARGIN=30
STORIES={
  2174:{"profile":"recT2rbKX3MF7cVFU","request":"recWwDHWDqLCt5R9x","title":"Cloud Gate Myth","assets":["rec53N2w0BB6xWwM1","recHMKbjcjwf7hrLW","recfEqcUaeH8OSKNN","recc3aUmVsJ2azXSV","recp8fTdeKHVZGHYc","recJ9uGPBSaTAQxux","recoP4hzoapMZyA6a","recXpMZ9APuThWWiA"]},
  2239:{"profile":"recgtK8Z7eNADNtVy","request":"reczvqjo1xs2jYXn0","title":"Free Skyline Ferry Hack","assets":["recNysDZ8eTEItfhA","recwjoNLYRtjdmn4q","rec7mAEWKnxpFOeq7","recIw5xuV40gaUxds","recIdbxeyZ4zCKIbb","recqVw4ijxhQvuTrD","recLCeoAMCJKbwRrx","recnDqkyqghKRxJX0"]},
}
OUTPUTS={10992:("rec1p9SOjrpxtpQkV",2239,"Instagram Carousel"),10993:("recX9tOrTfQldqs32",2239,"Facebook Photo Set"),11033:("recBlShZbe7cqtGAG",2174,"Instagram Carousel"),11034:("recHmu20eEQmX4JLq",2174,"Facebook Photo Set")}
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


def _confirm(url:str, sha:str):
    for attempt in range(5):
        try:
            res=requests.get(url,timeout=40,headers={"Cache-Control":"no-cache"})
            res.raise_for_status()
            if hashlib.sha256(res.content).hexdigest() != sha: raise RuntimeError("cdn_sha256_does_not_match")
            with Image.open(io.BytesIO(res.content)) as im:
                im.verify()
            with Image.open(io.BytesIO(res.content)) as im:
                if im.format != "JPEG" or im.size != (1080,1350): raise RuntimeError("cdn_image_invalid_geometry")
            return
        except (OSError, RuntimeError, requests.RequestException):
            if attempt == 4: raise
            time.sleep(3)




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

def _brand_photo(base_bytes, watermark):
    with Image.open(io.BytesIO(base_bytes)) as im:
        im.load()
        if im.size!=(1080,1350) or im.format!="JPEG":
            raise RuntimeError("original_4x5_geometry_or_mime_changed")
        base=im.convert("RGBA")
    width=max(1,round(1080*WATERMARK_WIDTH_RATIO))
    height=max(1,round(watermark.height*width/watermark.width))
    if width>200 or height>300: raise RuntimeError("watermark_not_corner_sized")
    mark=watermark.resize((width,height), Image.Resampling.LANCZOS)
    x=1080-WATERMARK_MARGIN-width
    y=1350-WATERMARK_MARGIN-height
    if x<0 or y<0: raise RuntimeError("watermark_corner_outside_safe_image")
    layer=Image.new("RGBA",base.size,(0,0,0,0))
    layer.paste(mark,(x,y)) # preserve original PNG alpha; do not multiply transparency twice
    composed=Image.alpha_composite(base,layer)
    # No source file overwrite; JPEG output for provider compatibility.
    out=io.BytesIO()
    composed.convert("RGB").save(out,format="JPEG",quality=95,optimize=True,subsampling=0)
    return out.getvalue(), (x,y,width,height)



def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def preflight():
    health=requests.get("http://127.0.0.1:3350/health",timeout=25).json()
    require(health.get("ok") is True and health.get("studio_write_source")=="supabase" and health.get("studio_runner_output_read_source")=="supabase","wrong_authority")
    profiles=_get("content_profiles",{"airtable_record_id":"in.("+",".join(s["profile"] for s in STORIES.values())+")","select":"id,airtable_record_id","limit":3})
    ps={p["airtable_record_id"]:p["id"] for p in profiles}
    require(len(ps)==2,"profiles_missing")
    rows=_get("platform_outputs",{"output_number":"in.("+",".join(map(str,OUTPUTS))+")","select":"id,airtable_record_id,content_number,content_item_id,content_profile_id,output_number,platform_output_type,output_title,output_status,review_status,publish_status,render_status,do_not_publish,auto_publish_enabled,selected_clip_count,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,platform_publish_response,test_run_id,selected_assets,error_messages,updated_at","limit":5})
    require(len(rows)==4,"exact_output_cohort_missing")
    for row in rows:
        n=row["output_number"];rid,content,kind=OUTPUTS[n];s=STORIES[content];bag=row["error_messages"] or {};sel=row["selected_assets"] or {}
        require(row["airtable_record_id"]==rid and row["content_number"]==content and row["content_profile_id"]==ps[s["profile"]] and row["platform_output_type"]==kind and row["output_title"]==s["title"] and row["output_status"]=="Ready for Review" and row["review_status"] is None and row["publish_status"]=="Not Ready" and row["render_status"]=="Native Photo Route" and row["do_not_publish"] is False and row["auto_publish_enabled"] is False and row["selected_clip_count"]==8 and not any(row.get(k) for k in ("scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","test_run_id")) and not any(bag.get(k) for k in ("Platform_Post_ID","Platform_Media_ID","IG_Carousel_Parent_Container_ID","Studio_Publish_Dispatch_Count","Studio_Publish_Dispatch_At","Publish_Attempt_Count","Publish_Locked_At","Publish_Locked_By","Publish_Started_At","Last_Publish_Attempt_At")) and sel.get("authority")=="studio_owner_uploaded_exact_source" and sel.get("production_request_record_id")==s["request"],"output_state_changed_"+str(n))
        pr=_get("production_requests",{"airtable_record_id":"eq."+s["request"],"select":"promoted_content_item_id,request_status","limit":2})
        require(len(pr)==1 and pr[0]["promoted_content_item_id"]==row["content_item_id"] and pr[0]["request_status"]=="Promoted","request_link_changed")
        slides=_get("carousel_slides",{"fields->PO_Output_ID":"cs."+json.dumps([n]),"deleted_from_carousel":"eq.false","select":"airtable_record_id,current_order,fields,ig_child_container_id","order":"current_order.asc","limit":12})
        require(len(slides)==8,"draft_inventory_changed")
        for i,slide in enumerate(slides,1):
            f=slide["fields"];draft=f.get("SM_Native_Gallery_Draft_Repair_2294") or {}
            require(slide["airtable_record_id"]==f"sb-native:2294:{n}:{i:02d}" and slide["current_order"]==i and f["Platform Output"]==[rid] and f["PO_Output_ID"]==[n] and draft.get("publishing_authorized") is False and f.get("Approved For Final") is not True and not slide.get("ig_child_container_id") and not f.get("FB_Photo_ID") and not f.get("IG_Child_Container_ID"),"draft_slide_changed")
    ids=[a for s in STORIES.values() for a in s["assets"]]+[WATERMARK_ASSET_ID]
    assets=_get("media_assets",{"airtable_record_id":"in.("+",".join(ids)+")","select":"airtable_record_id,asset_name,asset_role,google_drive_file_id,media_class,active,do_not_use,asset_status,metadata","limit":18})
    byid={a["airtable_record_id"]:a for a in assets}
    require(set(byid)==set(ids),"library_assets_missing")
    for content,s in STORIES.items():
        for rid in s["assets"]:
            a=byid[rid];m=a["metadata"];loc=str(m.get("location","")).lower()
            require(a["active"] is True and a["do_not_use"] is False and a["asset_status"]=="Available" and a["media_class"]=="Image" and m.get("rights_status")=="Owned" and m.get("content_profile_airtable_id")==s["profile"] and a["google_drive_file_id"] and ("millennium park" in loc if content==2174 else "new york" in loc),"source_authority_changed_"+rid)
    mark=byid[WATERMARK_ASSET_ID]
    require(mark["asset_name"]=="ChicagoShining_Watermark_Small.png" and mark["asset_role"]=="Watermark" and mark["google_drive_file_id"]==WATERMARK_DRIVE_ID and mark["active"] is True and mark["do_not_use"] is False and mark["asset_status"]=="Available" and mark["metadata"].get("rights_status")=="Owned","watermark_changed")
    return byid,{row["output_number"]:row["updated_at"] for row in rows}
def main():
    drive,r2=_setup()
    byid,versions=preflight()
    wm=_load_watermark(drive);receipts=[];seen=set()
    for content,s in STORIES.items():
        for i,rid in enumerate(s["assets"],1):
            a=byid[rid];description=str(a["metadata"].get("asset_description",""))
            # Existing branded library derivatives explicitly identify their clean master.
            master=re.search(r"Source master Drive ID: ([A-Za-z0-9_-]{15,})",description)
            require("[watermarked:" not in description or master is not None,"watermarked_master_missing")
            source_id=master.group(1) if master else a["google_drive_file_id"]
            blob,mime=drive.download_file(source_id)
            require(mime.startswith("image/") and 5000<len(blob)<16000000,"source_bytes_invalid")
            with Image.open(io.BytesIO(blob)) as raw:
                raw.load();im=ImageOps.exif_transpose(raw).convert("RGB")
            im=ImageOps.fit(im,(1080,1350),method=Image.Resampling.LANCZOS)
            jpeg=io.BytesIO();im.save(jpeg,format="JPEG",quality=92,optimize=True,subsampling=0)
            branded,rect=_brand_photo(jpeg.getvalue(),wm);sha=hashlib.sha256(branded).hexdigest()
            require(sha not in seen,"duplicate_image");seen.add(sha)
            key=f"studio/previews/repairs/issue3743/gallery-{content}/slide-{i:02d}-{sha[:16]}.jpg"
            r2.put_object(key,branded,"image/jpeg");url="https://media.chicagoshining.com/"+key
            _confirm(url,sha)
            receipts.append({"content":content,"order":i,"asset_id":rid,"drive_id":a["google_drive_file_id"],"actual_source_drive_id":source_id,"asset_name":a["asset_name"],"url":url,"sha256":sha,"geometry":"1080x1350","cdn_verified":True,"rights_status":"Owned","watermark_sha256":WATERMARK_SHA256,"human_approval_required":True})
    _,after=preflight()
    require(versions==after and len(receipts)==16,"cohort_changed_or_receipts_incomplete")
    print("GALLERY3743_STAGE="+json.dumps({"verified":True,"assets":receipts,"target_versions":versions,"database_writes":0,"provider_writes":0,"factory_approvals":0,"source_writes":0},separators=(",",":")),flush=True)
if __name__=="__main__":main()
