#!/usr/bin/env python3
"""#3743: stage a new correctly titled 9:16 cover from the verified ferry image.
Immutable CDN derivative only; no production record, approval, or provider writes.
"""
import hashlib,io,json,os,sys,time
from pathlib import Path
import requests
from PIL import Image,ImageDraw,ImageFont
from dotenv import load_dotenv
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
NYC_PROFILE="recgtK8Z7eNADNtVy"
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
    _,r2=_setup()
    health=requests.get("http://127.0.0.1:3350/health",timeout=20).json()
    require(health.get("ok") is True and health.get("studio_write_source")=="supabase" and health.get("studio_runner_output_read_source")=="supabase","runner_authority")
    rows=_get("platform_outputs",{"airtable_record_id":"eq.rec8I104V9gQmiOxf","select":"output_number,content_profile_id,platform_output_type,output_title,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,platform_publish_response,error_messages,updated_at","limit":2})
    profiles=_get("content_profiles",{"airtable_record_id":"eq."+NYC_PROFILE,"select":"id","limit":2})
    require(len(rows)==len(profiles)==1,"missing_target")
    t=rows[0];bag=t["error_messages"]
    require(t["output_number"]==10857 and t["content_profile_id"]==profiles[0]["id"] and t["platform_output_type"]=="TikTok Slideshow" and t["output_title"]=="Free Ferry Views or a Liberty Island Visit?" and t["output_status"]=="Ready for Review" and t["review_status"]=="Review Sent" and t["publish_status"]=="Not Ready" and t["do_not_publish"] is False and t["auto_publish_enabled"] is False and not any(t.get(k) for k in ("scheduled_post_date","studio_scheduled_at","published_at","platform_post_url","platform_publish_response")) and bag.get("SM_NYC_Creative_Copy_Repair_20261122",{}).get("media_replacement_in_progress") is True,"target_changed")
    source="https://media.chicagoshining.com/studio/previews/repairs/issue3743/10857/slide-01-9b6ce7a00b84b86e.jpg"
    source_sha="9b6ce7a00b84b86ef729e67c2de6fe394e59ab5e12c628e9ad6ed44ccab27df7"
    data=read_public(source,source_sha,(1080,1920))
    with Image.open(io.BytesIO(data)) as im:
        base=im.convert("RGBA")
    layer=Image.new("RGBA",base.size,(0,0,0,0));d=ImageDraw.Draw(layer)
    # Localized overlay within the central safe area; do not obscure the footer watermark.
    d.rounded_rectangle((82,220,998,565),radius=28,fill=(8,19,36,222),outline=(255,255,255,170),width=3)
    font_path=Path(os.environ.get("WINDIR","C:/Windows"))/"Fonts"/"arialbd.ttf"
    require(font_path.is_file(),"cover_font_unavailable")
    lines=[("FREE FERRY VIEWS",(255,220,82,255)),("OR LIBERTY ISLAND?",(255,255,255,255))]
    for i,(line,color) in enumerate(lines):
        size=84
        while size>=44:
            font=ImageFont.truetype(str(font_path),size)
            box=d.textbbox((0,0),line,font=font,stroke_width=2)
            if box[2]-box[0]<=850:break
            size-=2
        require(size>=44,"title_overflow")
        d.text((540,310+i*120),line,font=font,fill=color,anchor="mm",stroke_width=2,stroke_fill=(0,0,0,255))
    out=io.BytesIO();Image.alpha_composite(base,layer).convert("RGB").save(out,format="PNG",optimize=True)
    blob=out.getvalue();sha=hashlib.sha256(blob).hexdigest()
    key=f"studio/previews/thumbnails/issue3743-10857-{sha[:16]}/cover-9x16.png"
    url="https://media.chicagoshining.com/"+key
    r2.put_object(key,blob,"image/png")
    for attempt in range(5):
        try:
            res=requests.get(url,timeout=40,allow_redirects=False)
            require(res.status_code==200 and res.headers.get("Content-Type","").split(";")[0]=="image/png","cover_unavailable")
            require(hashlib.sha256(res.content).hexdigest()==sha,"cover_hash_mismatch")
            with Image.open(io.BytesIO(res.content)) as im:
                im.load();require(im.format=="PNG" and im.size==(1080,1920),"cover_geometry")
            break
        except (RuntimeError,requests.RequestException):
            if attempt==4:raise
            time.sleep(3)
    print("NYC3743_COVER="+json.dumps({"verified":True,"output":10857,"url":url,"sha256":sha,"geometry":"1080x1920","source_sha256":source_sha,"database_writes":0,"provider_writes":0,"factory_approvals":0},separators=(",",":")),flush=True)
if __name__=="__main__":main()
