"""Materialize only the missing original held City Island Meta slides.
Reprove the exact previously staged bytes under the same exclusive preparation
lease. No media upload, new producer, output, hold, approval, schedule or
provider write. Actual creative QA and original producer finalization remain
separate and mandatory. This is not Factory handoff.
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


# Frozen successful preparation receipt: run 49961820253, job 153998737115.
# Only digests are recorded here. Paths are derived from the already scoped identities.
EXPECTED_META=["f10666fb19d8ce4b2295afb4ad490ac44a7fcbdc2dd114e7a8b330d161df50fa","8e616c74c1d2a227fcd52f5e5baa2bc0649423ccaecae8d983c8ffe60b69ceac","ee1dcd1a3f1b875760e24b13c499a75c178f0e9c723f52e89c775bf13dd3f408","1672e846f1821279c16aa3e66158a7090e085f1d337e8a799da01ee91a779cab","d6345177219574b8794ae6f45efab609910e091b46de4861d739a8f2c34f3f3f","c3dd1ec5d90c2285e3cd66c6b8bc9978e9f0687675843759823d142872fe561b","150ec125155c4e7dbae9fc9a05045f69311daf45e686e49597c077418eb8522d","34054aaad1ace0dc9a4beab047748a28c2d9992ca158c3a61670f8efbff99738"]
EXPECTED_TIKTOK=["9db1abe55ebb6733835f757fb89ded1c3683e6d329c23d32f3bea7104fd07fd7","812fd328398fff08985e5f8b5f61ed239210a1ea2048eda83620094dc86d54dd","39a7862851e5eae71da98732cb3ecfe358502dfd67c48a596d3e710e28d73411","b0580fd2c83751da9bfe09bb34e18e983f0001c2c9983d6125e2a7511d092407","2bd0b409cd564a84b494816d2b5ee9efb0719aca04557347bd5655bfe053978a","04be481e640768532aa8d7317f2fc15fb8cb95ec3e2c53491a5af363d10a1a50","300dc75af1fc7823f87ef9a8bb008d3501e02259ce0b3fe070930858a1700c54","d339c35a23fef2c65106a5758e03d32d11af1c3a95f3486a7773b7fa707d8cb1"]
STAGE_RUN=49961820253

def expected_url(kind,i):
    if kind=="meta":
        return "https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/"+PARENT+"/"+EXPECTED_META[i]+".jpg"
    need(kind=="tiktok","invalid_kind")
    return "https://media.chicagoshining.com/studio/previews/lettered/"+list(TARGETS)[2]+"/"+str(i)+".jpg"

def decode(data,size,sha):
    from PIL import Image,ImageOps
    need(isinstance(data,bytes) and 0<len(data)<=MAX_BYTES,"stored_byte_budget")
    need(hashlib.sha256(data).hexdigest()==sha,"stored_digest_mismatch")
    with Image.open(io.BytesIO(data)) as im:
        need(im.format in ("JPEG","PNG") and im.size==size,"stored_geometry_mismatch")
        im.verify()
    with Image.open(io.BytesIO(data)) as im:
        im.load()
        result=ImageOps.exif_transpose(im).convert("RGB")
        need(result.size==size,"stored_orientation_mismatch")
        return result

def correlation(a,b):
    # Compare central source pixels, avoiding edge labels and small corner marks.
    # This is a lineage sanity check, not human creative approval.
    import math
    from PIL import Image,ImageOps
    def values(im):
        w,h=im.size
        return list(ImageOps.grayscale(im.crop((w//8,h//8,7*w//8,5*h//8))).resize((48,48),Image.Resampling.LANCZOS).getdata())
    x,y=values(a),values(b)
    mx,my=sum(x)/len(x),sum(y)/len(y)
    dx=[v-mx for v in x];dy=[v-my for v in y]
    denom=math.sqrt(sum(v*v for v in dx)*sum(v*v for v in dy))
    need(denom>0,"source_visual_variance_unverified")
    return sum(i*j for i,j in zip(dx,dy))/denom

def proof_fixture():
    stage_fixture()
    from PIL import Image,ImageOps
    im=Image.new("RGB",(108,135))
    im.putdata([(x*2,y,((x+y)*3)%256) for y in range(135) for x in range(108)])
    buf=io.BytesIO();im.save(buf,format="PNG");data=buf.getvalue();sha=hashlib.sha256(data).hexdigest()
    assert decode(data,(108,135),sha).size==(108,135)
    assert correlation(im,im)>0.999
    assert correlation(im,ImageOps.invert(im))<-.999
    for size,digest in [((109,135),sha),((108,135),"0"*64)]:
        try: decode(data,size,digest)
        except RuntimeError: pass
        else: raise AssertionError("invalid stored receipt accepted")
    assert len({expected_url("meta",i) for i in range(8)})==8
    assert len({expected_url("tiktok",i) for i in range(8)})==8
    print("CITY_ISLAND_STORED_PROOF_FIXTURE=PASS")

PROOF_RUN=49971085189
META_PACKAGE="d3bc4e2ac5c5650925f4e5121dbe30446e999df57a3936358fd0e553cbb1626c"
TIKTOK_PACKAGE="9b5e83ddf640f2fa8dd19f85b470c2cd322faa9fddb950d4d6ec27e0557d2b70"
MATERIALIZATION="SM_4522_Held_Original_Photo_Slide_v1"

def desired_slides(gallery,row,oid):
    need(oid in list(TARGETS)[:2],"not_exact_meta_output")
    clips,_=exact_selection(row,oid)
    prepared=[gallery._clip(c,i+1,c["media_asset_record_id"],c["google_drive_file_id"],expected_url("meta",i),EXPECTED_META[i],i==0) for i,c in enumerate(clips)]
    need([c["source_asset_id"] for c in prepared]==SOURCES,"original_plan_order")
    fingerprint=hashlib.sha256(json.dumps([[c["order"],c["media_asset_record_id"],c["google_drive_file_id"],c["url"],c["sha256"]] for c in prepared],separators=(",",":")).encode()).hexdigest()
    need(fingerprint==META_PACKAGE,"independent_package_changed")
    number=OUTPUTS[oid][0]
    slides=[]
    for c in prepared:
        n=c["order"]
        fields={"Platform Output":[oid],"PO_Output_ID":[number],"Content Item":[PARENT],
            "Slide Number":n,"Current Order":n,"Slide Name":c.get("asset_name") or f"Photo {n}",
            "Is Cover":n==1,"Deleted From Carousel":False,"Platform":row["platform"],"Aspect Ratio":"4:5",
            "Final Image URL":c["url"],"Current Image URL":c["url"],"Asset_4x5_Public_URL":c["url"],
            "Asset_4x5_Public_Status":"Ready","IG_Public_Asset_URL":c["url"],"IG_Public_Asset_Status":"Ready",
            "Google Drive File ID":c["google_drive_file_id"],"Asset_Family_Key":c["media_asset_record_id"],
            "Review Status":"Pending Review","Shared_Asset_Approved":False,"Approved For Final":False,
            gallery.KEY:{"request_id":REQUEST,"package_sha256":fingerprint,"sha256":c["sha256"],"owned_media_verified":True,"human_approval_required":True},
            MATERIALIZATION:{"request_id":REQUEST,"job_id":JOB,"source_asset_id":c["source_asset_id"],"proof_run":PROOF_RUN,
                "technical_media_only":True,"creative_approval":False,"factory_handoff":False}}
        slides.append({"airtable_record_id":gallery._slide_id(oid,n),"current_order":n,"deleted_from_carousel":False,"fields":fields})
    need(len({x["airtable_record_id"] for x in slides})==8,"slide_identity_collision")
    return slides

def missing_slides(actual,desired):
    need(isinstance(actual,list) and isinstance(desired,list),"slide_inventory_unverified")
    by_id={x["airtable_record_id"]:x for x in desired}
    seen=set()
    for row in actual:
        ident=row.get("airtable_record_id")
        need(ident in by_id and ident not in seen,"unexpected_active_slide")
        want=by_id[ident]
        need(row.get("current_order")==want["current_order"] and row.get("deleted_from_carousel") is False
            and row.get("fields")==want["fields"],"existing_slide_revision_changed")
        seen.add(ident)
    return [x for x in desired if x["airtable_record_id"] not in seen]

def slide_fixture():
    import copy
    desired=[{"airtable_record_id":str(n),"current_order":n,"deleted_from_carousel":False,
        "fields":{"Review Status":"Pending Review","Approved For Final":False}} for n in range(1,9)]
    assert missing_slides([],desired)==desired
    assert missing_slides(desired[:3],desired)==desired[3:]
    assert missing_slides(desired,desired)==[]
    altered=copy.deepcopy(desired[0]);altered["fields"]["Approved For Final"]=True
    for bad in ([altered],[desired[0],desired[0]],[{"airtable_record_id":"other"}]):
        try:missing_slides(bad,desired)
        except RuntimeError:pass
        else:raise AssertionError("unexpected or approved slide accepted")
    print("CITY_ISLAND_HELD_SLIDE_FIXTURE=PASS")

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
    def slide_inventory(oid):
        return read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+quote(json.dumps([OUTPUTS[oid][0]]))+"&select=airtable_record_id,current_order,deleted_from_carousel,fields&limit=12")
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
            actual=slide_inventory(oid)
            if oid in list(TARGETS)[:2]:
                missing_slides(actual,desired_slides(gallery,row,oid))
            else:
                need(actual==[],"unexpected_tiktok_slide_inventory")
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
            # Revalidate every original crop and rights receipt before read-only proof.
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
            # Recheck ownership and complete canonical state before reading stored bytes.
            need(snapshot()==before,"canonical_drift");owned()
            # Read the exact previous storage receipt on the same authorized,
            # protected host that successfully read the staged objects. No upload,
            # new producer, or public access-rule change is attempted after 403.
            drive=gallery.GoogleDriveClient()
            from PIL import ImageOps
            def get_bytes(url):
                need(safe_url(url),"unsafe_stored_url")
                with session.get(url,stream=True,timeout=(15,30),allow_redirects=False) as response:
                    need(response.status_code==200,"protected_stored_http_unverified")
                    data=bytearray()
                    for chunk in response.iter_content(65536):
                        data.extend(chunk);need(len(data)<=MAX_BYTES,"stored_byte_budget")
                return bytes(data)
            results={}
            for kind,oid,expected,size in (("meta",meta[0],EXPECTED_META,(1080,1350)),("tiktok",list(TARGETS)[2],EXPECTED_TIKTOK,(1080,1920))):
                clips,urls=exact_selection(rows[oid],oid)
                proof=[];prepared=[]
                for i,(clip,sha) in enumerate(zip(clips,expected)):
                    owned();url=expected_url(kind,i)
                    if kind=="tiktok":need(url==urls[i],"tiktok_storage_identity_changed")
                    stored=decode(get_bytes(url),size,sha)
                    raw,_=drive.download_file(clip["google_drive_file_id"],timeout=60)
                    need(isinstance(raw,bytes) and 0<len(raw)<=MAX_BYTES,"original_byte_budget")
                    with Image.open(io.BytesIO(raw)) as source:
                        source.load();orig=ImageOps.exif_transpose(source).convert("RGB")
                    need(orig.size==size,"original_crop_geometry_changed")
                    match=correlation(orig,stored)
                    # Independent actual-pixel sanity check only. A failure
                    # preserves the existing review/hold state for reconciliation.
                    need(match>=0.75,"source_visual_alignment_unverified")
                    if kind=="meta":
                        prepared.append(gallery._clip(clip,i+1,clip["media_asset_record_id"],clip["google_drive_file_id"],url,sha,i==0))
                    else:
                        prepared.append({**clip,"order":i+1,"url":url,"src":url,"sha256":sha})
                    proof.append(dict(order=i+1,source_asset_id=clip["source_asset_id"],sha256=sha,geometry=list(size),source_correlation=round(match,4)))
                need(len(prepared)==8 and [c["source_asset_id"] for c in prepared]==SOURCES,"original_plan_order")
                need(len({c["media_asset_record_id"] for c in prepared})==len({c["google_drive_file_id"] for c in prepared})==len({c["url"] for c in prepared})==8,"original_plan_identity")
                fingerprint=hashlib.sha256(json.dumps([[c["order"],c["media_asset_record_id"],c["google_drive_file_id"],c["url"],c["sha256"]] for c in prepared],separators=(",",":")).encode()).hexdigest()
                results[kind]={"images":proof,"proposed_package_sha256":fingerprint,"source_count":len(prepared),"generated_cover_count":0}
            need(snapshot()==before,"post_proof_drift");owned()
            need(results["meta"]["proposed_package_sha256"]==META_PACKAGE and results["tiktok"]["proposed_package_sha256"]==TIKTOK_PACKAGE,"independent_package_changed")
            plans={oid:desired_slides(gallery,rows[oid],oid) for oid in meta}
            missing=[]
            for oid,plan in plans.items():
                missing.extend(missing_slides(slide_inventory(oid),plan))
            # All sixteen deterministic identities are checked before the one
            # insert. No output is marked complete. An uncertain insert is
            # reconciled on readback, not replayed with a different identity.
            need(snapshot()==before,"pre_materialization_drift");owned()
            if missing:
                _rest(client._settings,"carousel_slides?on_conflict=airtable_record_id","POST",missing,
                      prefer="resolution=ignore-duplicates,return=representation")
            owned()
            need(snapshot()==before,"post_materialization_drift")
            counts={}
            for oid,plan in plans.items():
                actual=slide_inventory(oid)
                need(not missing_slides(actual,plan) and len(actual)==8,"held_slide_readback_incomplete")
                counts[str(OUTPUTS[oid][0])]=len(actual)
            print("CITY_ISLAND_HELD_SLIDES="+json.dumps({"request":REQUEST,"job":JOB,"stage_run":STAGE_RUN,
                "proof_run":PROOF_RUN,"meta":results["meta"],"tiktok":results["tiktok"],"materialized":counts,
                "new_slide_count_requested":len(missing),"output_writes":0,"storage_writes":0,"approval_actions":0,"provider_writes":0,
                "creative_approval":False,"factory_handoff":False,"holds_preserved":True},separators=(",",":")),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:
        proof_fixture()
        slide_fixture()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("CITY_ISLAND_HELD_SLIDES_BLOCKED="+reason,flush=True);sys.exit(1)
