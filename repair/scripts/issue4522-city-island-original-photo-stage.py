"""Stage only the existing City Island originals, without new producer admission.
No database, slide, review, hold, schedule, or provider mutation. The protected
preparation slot excludes competing producer work; immutable R2 content hashes
are read back for later independent QA and original-producer finalization.
"""
import hashlib, io, json, os, re, sqlite3, sys
from pathlib import Path
from urllib.parse import urlsplit

RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
REQUEST="recJ0BBYDZLaHt6G0"
JOB="spj-ab503b18e497"
OUTPUTS={"recoo8bWtLko8elOf":(11909,1080,1350),"rec4wxLKQ0VtZjAo5":(12002,1080,1350),"rec9OpzooM8plOWAg":(12004,1080,1920)}
SOURCES=["e8f77b9c00c8414081","ec80efc6234c439594","ce114157d13e496daa","3ce788bca777474fae","04e53f56ab2c4cd3a8","941fc65dcabb4d2c99","48e59366f37f48e49e","70efaebe4690496fbd"]
MAX_BYTES=20*1024*1024
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def safe_url(url):
    p=urlsplit(str(url))
    return p.scheme=="https" and p.netloc=="media.chicagoshining.com" and p.path.startswith("/studio/previews/") and ".." not in p.path and not p.query and not p.fragment
def parse(value):
    return json.loads(value) if isinstance(value,str) else value
def clips_of(fields):
    selected=parse(fields.get("Selected_Assets_JSON"))
    need(isinstance(selected,dict),"selection_absent")
    clips=selected.get("selected_clips")
    need(isinstance(clips,list) and len(clips)==8,"selection_count")
    need([int(c.get("order",0)) for c in clips]==list(range(1,9)),"selection_order")
    need(selected.get("authority")=="studio_owner_uploaded_exact_source" and selected.get("production_request_record_id")==REQUEST,"selection_authority")
    need([c.get("source_asset_id") for c in clips]==SOURCES and all(c.get("media_kind")=="photo" for c in clips),"source_identity")
    urls=[c.get("url") or c.get("src") for c in clips]
    need(all(safe_url(u) for u in urls) and len(set(urls))==8,"selection_url")
    return clips,urls
def selftest():
    clips=[{"order":i,"source_asset_id":SOURCES[i-1],"media_kind":"photo","url":f"https://media.chicagoshining.com/studio/previews/a/{i}.jpg"} for i in range(1,9)]
    def fixture(cs):return {"Selected_Assets_JSON":{"authority":"studio_owner_uploaded_exact_source","production_request_record_id":REQUEST,"selected_clips":cs}}
    assert len(clips_of(fixture(clips))[1])==8
    for bad in (clips[:-1],list(reversed(clips)),[dict(c,url="https://other.example/a.jpg") for c in clips]):
        try:clips_of(fixture(bad))
        except RuntimeError:pass
        else:raise AssertionError("invalid selection accepted")
    print("CITY_ISLAND_FIXTURE=PASS")

from urllib.parse import quote

PARENT="recAXUfUCbt9VWvhp"
PARENT_UUID="8becb054-6751-40be-ac01-79015a134706"
REQUEST_UUID="773aae0c-89eb-443d-b738-19f63a05b3e3"
RETIRED="recuY71cqPtUJKH4W"
TARGETS={
    "recoo8bWtLko8elOf":("f8d13bcd-14ed-4305-ba44-dd9ee10368b5","recGHymjMOVmcBTdm","Instagram","Carousel","Instagram Carousel","4:5"),
    "rec4wxLKQ0VtZjAo5":("c87b2170-9566-4297-b687-64414d4ae382","recG0TMItfE3pjNON","Facebook","Multi-Image Post","Facebook Photo Set","4:5"),
    "rec9OpzooM8plOWAg":("94047ac9-4833-4b9d-9c82-d75eb8478676","recunFk2ueUpwVv7j","TikTok","Multi-Photo","TikTok Slideshow","9:16"),
}
HOLD="Recovery fanout requires separate safety verification before publishing."
FORBIDDEN=("production_approved_at","test_run_id","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","publish_asset_url","remotion_job_id","final_file_url")
def exact_selection(row,oid):
    uid,dest,platform,kind,mapping,ratio=TARGETS[oid]
    num,*_=OUTPUTS[oid]
    need((row.get("id"),row.get("airtable_record_id"),row.get("output_number"),row.get("content_item_id"),row.get("platform"),row.get("studio_output_type"),row.get("platform_output_type"))==(uid,oid,num,PARENT_UUID,platform,kind,mapping),"output_identity")
    need(row.get("output_status")=="In Production" and row.get("render_status")=="Native Photo Route" and row.get("review_status")=="Pending Review" and row.get("publish_status")=="Not Ready" and row.get("do_not_publish") is True and row.get("publish_hold_source")=="pipeline" and row.get("publish_hold_reason")==HOLD and row.get("auto_publish_enabled") is False and row.get("publish_retry_eligible") is not True and not any(row.get(k) for k in FORBIDDEN) and row.get("selected_clip_count")==8,"output_fence")
    selected=row.get("selected_assets")
    clips,urls=clips_of({"Selected_Assets_JSON":selected})
    need(selected.get("production_request_output_record_id")==dest and selected.get("aspect_ratio")==ratio and selected.get("platform")==platform and selected.get("output_type")==kind and selected.get("selection_status")=="Selected" and selected.get("validation_status")=="Valid","destination_selection")
    need(all(c.get("aspect_ratio")==ratio and c.get("media_asset_record_id") and c.get("google_drive_file_id") for c in clips),"variant_identity")
    need(all((c.get("lettered") is True and c.get("watermarked") is True) if ratio=="9:16" else not c.get("lettered") and not c.get("watermarked") for c in clips),"unexpected_preparation")
    return clips,urls

def stage_fixture():
    selftest()
    oid=next(iter(TARGETS))
    uid,dest,platform,kind,mapping,ratio=TARGETS[oid]
    clips=[dict(order=i,source_asset_id=SOURCES[i-1],media_kind="photo",url=f"https://media.chicagoshining.com/studio/previews/a/{i}.jpg",aspect_ratio=ratio,media_asset_record_id=f"rec{i:014d}",google_drive_file_id=f"drive_{i:020d}") for i in range(1,9)]
    row=dict(id=uid,airtable_record_id=oid,output_number=OUTPUTS[oid][0],content_item_id=PARENT_UUID,platform=platform,studio_output_type=kind,platform_output_type=mapping,output_status="In Production",render_status="Native Photo Route",review_status="Pending Review",publish_status="Not Ready",do_not_publish=True,publish_hold_source="pipeline",publish_hold_reason=HOLD,auto_publish_enabled=False,selected_clip_count=8,selected_assets=dict(authority="studio_owner_uploaded_exact_source",production_request_record_id=REQUEST,production_request_output_record_id=dest,aspect_ratio=ratio,platform=platform,output_type=kind,selection_status="Selected",validation_status="Valid",selected_clips=clips))
    assert len(exact_selection(row,oid)[0])==8
    for bad in ({**row,"do_not_publish":False},{**row,"production_approved_at":"now"},{**row,"selected_assets":{**row["selected_assets"],"selected_clips":clips+[clips[0]]}},{**row,"selected_assets":{**row["selected_assets"],"selected_clips":list(reversed(clips))}}):
        try:exact_selection(bad,oid)
        except RuntimeError:pass
        else:raise AssertionError("unsafe stage accepted")
    print("CITY_ISLAND_STAGE_FIXTURE=PASS")

def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g, native_gallery as gallery
    from studio_produce.context import load_request,load_parent,load_outputs,read_job,read_committed_fanout
    from supabase_pipeline import studio_write_source,_rest
    client=AirtableClient();need(studio_write_source(client._settings)=="supabase","canonical_authority")
    def read(path):return _rest(client._settings,path,"GET")
    def one(path):
        rows=read(path);need(isinstance(rows,list) and len(rows)==1,"canonical_identity");return rows[0]
    def local_state():
        path=g.database_path();need(path.is_file(),"coordination_store_missing")
        with sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:
            row=db.execute("SELECT state,token,lease_until,consecutive_yields FROM producer_jobs WHERE request_id=?",(REQUEST,)).fetchone()
        need(row is not None and row[0]=="paused" and row[1] is None and row[2] is None,"original_producer_not_parked")
        return row
    def snapshot():
        local_state()
        req=one("production_requests?id=eq."+REQUEST_UUID+"&select=*&limit=2")
        p=one("content_items?id=eq."+PARENT_UUID+"&select=*&limit=2")
        j=req.get("production_job") or {}
        need(req.get("airtable_record_id")==REQUEST and req.get("request_status")=="Promoted" and req.get("promoted_content_item_id")==PARENT_UUID and j.get("job_id")==JOB and j.get("step")=="themes" and not j.get("error") and all(req.get(k)=="Ready" for k in ("master_asset_status","variant_status","output_plan_status")),"original_request")
        need(p.get("airtable_record_id")==PARENT and p.get("production_request_id")==REQUEST_UUID and not p.get("thumbnail_url") and (p.get("extras") or {}).get("Thumbnail_Status")=="Not Needed","parent_cover_intent")
        need({str(a.get("id")) for a in req.get("master_assets",[]) if isinstance(a,dict)}==set(SOURCES),"master_inventory")
        retired=one("platform_outputs?airtable_record_id=eq."+RETIRED+"&select=*&limit=2")
        need(retired.get("content_item_id")==PARENT_UUID and retired.get("output_status")=="Skipped" and retired.get("do_not_publish") is True and retired.get("auto_publish_enabled") is False,"retired_reel")
        shaped=load_request(client,REQUEST);parent=load_parent(client,shaped);outputs=load_outputs(client,REQUEST,parent)
        need(read_job(shaped).get("job_id")==JOB and parent.get("id")==PARENT and {x.get("id") for x in outputs}==set(TARGETS) and read_committed_fanout(client,shaped,parent,outputs),"reciprocal_family")
        rows={}
        for oid,(uid,dest,platform,kind,mapping,ratio) in TARGETS.items():
            row=one("platform_outputs?id=eq."+uid+"&select=*&limit=2")
            exact_selection(row,oid)
            need(row.get("content_profile_id")==p.get("content_profile_id") and gallery._fanout_hold(row),"exact_hold")
            link=one("production_request_outputs?platform_output_id=eq."+uid+"&select=*&limit=2")
            need(link.get("airtable_record_id")==dest and link.get("production_request_id")==REQUEST_UUID and link.get("content_item_id")==PARENT_UUID and link.get("platform")==platform and link.get("enabled") is True and link.get("aspect_ratio")==ratio,"reciprocal_destination")
            need(read("studio_render_claims_4403?output_id=eq."+uid+"&select=claim_id&limit=1")==[],"existing_render_claim")
            need(read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+quote(json.dumps([OUTPUTS[oid][0]]))+"&select=airtable_record_id&limit=1")==[],"existing_slide_inventory")
            rows[oid]=row
        return req,p,retired,rows
    with requests.Session() as session:
        session.trust_env=False
        headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
        def local_get(path):
            res=session.get("http://127.0.0.1:3350"+path,headers=headers,timeout=25,allow_redirects=False);res.raise_for_status();return res.json()
        def health():
            h=local_get("/health");w=local_get("/admin/workload")
            need(h.get("version")==PIPELINE_RUNNER_CODE_VERSION and h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and w.get("coordination_store_id")==g.coordination_store_id(),"live_authority")
        health()
        with g.exact_preparation_slot(wait_seconds=90) as owned:
            health();owned();before=snapshot();req,p,retired,rows=before
            profile=one("content_profiles?id=eq."+str(p["content_profile_id"])+"&select=airtable_record_id&limit=2")["airtable_record_id"]
            crops=read("studio_media_transfer_queue?payload->>production_request_record_id=eq."+REQUEST+"&status=eq.Ready&select=payload&limit=100")
            need(isinstance(crops,list),"crop_receipts")
            cmap={}
            for entry in crops:
                c=entry["payload"];key=(c.get("source_asset_id"),c.get("aspect_ratio"))
                if key[0] in SOURCES and key[1] in {"4:5","9:16"}:
                    need(key not in cmap,"ambiguous_crop");cmap[key]=c
            # Validate every original Drive/rights receipt before any upload.
            for oid,row in rows.items():
                clips,_=exact_selection(row,oid);ratio=TARGETS[oid][-1];_,width,height=OUTPUTS[oid]
                for c in clips:
                    crop=cmap.get((c["source_asset_id"],ratio)) or {}
                    asset_id=c["media_asset_record_id"];drive_id=c["google_drive_file_id"]
                    need(crop.get("media_asset_record_id")==asset_id and crop.get("drive_file_id")==drive_id and crop.get("width")==width and crop.get("height")==height,"crop_provenance")
                    a=one("media_assets?airtable_record_id=eq."+asset_id+"&select=airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,metadata&limit=2")
                    need(gallery._owned(a,profile,drive_id),"owned_crop")
            meta=list(TARGETS)[:2]
            need(rows[meta[0]]["selected_assets"]["selected_clips"]==rows[meta[1]]["selected_assets"]["selected_clips"] and rows[meta[0]]["output_title"]==rows[meta[1]]["output_title"],"meta_source_divergence")
            # Recheck ownership and complete canonical state before staging.
            need(snapshot()==before,"canonical_drift");owned()
            drive=gallery.GoogleDriveClient();uploader=gallery.R2UploadClient();watermark=gallery.brand_watermark_bytes(client)
            prepared=[];source_hashes=set();final_hashes=set()
            clips,_=exact_selection(rows[meta[0]],meta[0])
            for c in clips:
                owned()
                raw,_=drive.download_file(c["google_drive_file_id"],timeout=60)
                body=gallery._prepare_body_jpeg(raw)
                source_sha=hashlib.sha256(body).hexdigest();need(source_sha not in source_hashes,"duplicate_original_bytes");source_hashes.add(source_sha)
                jpeg=gallery.letter_jpeg_bytes(body,gallery.overlay_text_for_clip(c,rows[meta[0]]["output_title"]))
                final=gallery.apply_watermark_bytes(jpeg,watermark,output_format="jpeg")
                sha=gallery._image_proof(final);need(sha not in final_hashes,"duplicate_final_bytes");final_hashes.add(sha)
                prepared.append((c,final,sha))
            need(len(prepared)==8 and snapshot()==before,"staging_preconditions_changed")
            # Content-addressed stage is idempotent; no manifest, slide, output,
            # approval or hold is written here. No generated cover.
            result=[]
            for c,final,sha in prepared:
                owned()
                url,actual=gallery._stage(uploader,final,PARENT)
                need(actual==sha and safe_url(url),"stage_readback")
                result.append(dict(order=c["order"],source_asset_id=c["source_asset_id"],url=url,sha256=sha))
            tt=list(TARGETS)[2];ttclips,tturls=exact_selection(rows[tt],tt);ttresult=[]
            for c,url in zip(ttclips,tturls):
                owned()
                with session.get(url,stream=True,timeout=(15,30),allow_redirects=False) as response:
                    need(response.status_code==200,"tiktok_media_http");data=bytearray()
                    for chunk in response.iter_content(65536):
                        data.extend(chunk);need(len(data)<=MAX_BYTES,"media_too_large")
                with Image.open(io.BytesIO(data)) as im:
                    im.load();need(im.size==(1080,1920) and im.format in ("JPEG","PNG"),"tiktok_geometry")
                ttresult.append(dict(order=c["order"],source_asset_id=c["source_asset_id"],url=url,sha256=hashlib.sha256(data).hexdigest()))
            need(len({x["sha256"] for x in ttresult})==8 and snapshot()==before,"post_stage_drift")
            owned()
            print("CITY_ISLAND_STAGED="+json.dumps({"request":REQUEST,"job":JOB,"meta":result,"tiktok":ttresult,"database_writes":0,"approval_actions":0,"provider_writes":0},separators=(",",":")),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:stage_fixture()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("CITY_ISLAND_STAGE_BLOCKED="+reason,flush=True);sys.exit(1)
