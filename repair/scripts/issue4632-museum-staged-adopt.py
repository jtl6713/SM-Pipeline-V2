"""Complete two original Museum Free Days native reviews with receipt-bounded JPEG draft."""
import hashlib,json,os,re,sqlite3,sys
from pathlib import Path
from urllib.parse import quote
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
VERSION="2026-12-17-native-receipt-jpeg-draft-4632"
R="recv2AbHqowcp3nQr";RID="9954fe8f-4ded-4833-a786-8e52ce471216";P="recOVX4pA2c8mCDAA";PID="2fc74335-26db-4873-8516-65594d102ba9";JOB="spj-8a6add7b1917";COVER="1C2fTYg1bj_1LyE9uv8eHEGW0ExdvoRQg"
TARGETS=((13246,"recyp2jNMDdmw9VdE","07374a5e-da9c-4e36-92ba-97f84da4fd50","Instagram","Carousel"),(13247,"recNW6AbxhYDMdVEg","7f15dd46-9bfc-40c4-a946-6d3a35efdecf","Facebook","Multi-Image Post"))
BIG="recV9X6n0f7VHA0wa";SHA="0d9fcdadac09aa6e335089982f1554581e89594a8331de85baf29922e725bc01";BYTES=14343915
ERROR="Native gallery source recV9X6n0f7VHA0wa: Native gallery source image byte budget exceeded"
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def emit(event,**kw):print("MUSEUM_4632="+json.dumps({"event":event,**kw},separators=(",",":")),flush=True)
def fixture():
    assert len({r[1] for r in TARGETS})==2 and len({r[2] for r in TARGETS})==2
    assert re.fullmatch("[a-f0-9]{64}",SHA) and 8*1024*1024<BYTES<=24*1024*1024
    print("MUSEUM_4632_FIXTURE_PASS")
def main():
    from dotenv import load_dotenv
    import requests
    need((RUNNER/".env").is_file(),"runner_env")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from studio_produce import workload_governor as g,native_gallery as gal
    from airtable.client import AirtableClient
    from supabase_pipeline import _rest,studio_write_source
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and g.enabled() and not g.recovery_read_only_active(),"local_version_or_governor")
    client=AirtableClient();cfg=client._settings;need(studio_write_source(cfg)=="supabase","canonical_authority")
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
    def no_owner():
        with sqlite3.connect(g.database_path().resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:
            row=db.execute("SELECT state,token,lease_until FROM producer_jobs WHERE request_id=?",(R,)).fetchone()
        need(row is None or (row[0]=="paused" and row[1] is None and row[2] is None),"target_owner_or_queue")
    def parent_snapshot():
        p=one("content_items?id=eq."+PID+"&select=*&limit=2");r=one("production_requests?id=eq."+RID+"&select=*&limit=2");j=r["production_job"]
        need(p["airtable_record_id"]==P and p["production_request_id"]==RID and r["airtable_record_id"]==R and r["promoted_content_item_id"]==PID and r["variant_status"]=="Ready" and p["extras"]["Thumbnail_Google_Drive_File_ID"]==COVER and p["extras"]["Thumbnail_Status"]=="Generated","parent_identity")
        need(j["job_id"]==JOB and j["step"]=="blocked" and (j.get("error")==ERROR or (j.get("error") is None and (j.get("heal") or {}).get("last_block_error")==ERROR)),"original_job_checkpoint")
        return p,r
    health();no_owner()
    with g.exact_preparation_slot(wait_seconds=180) as owned:
        def guard():owned();no_owner()
        guard();p,r=parent_snapshot()
        masters={m["id"]:m for m in r["master_assets"]}
        crops=read("studio_media_transfer_queue?status=eq.Ready&payload->>production_request_record_id=eq."+R+"&payload->>aspect_ratio=eq.4%3A5&select=payload&limit=10")
        cm={c["payload"]["source_asset_id"]:c["payload"] for c in crops}
        need(len(cm)==len(crops)==len(masters)==4,"crop_inventory")
        fingerprint="5c7a2104b3b5e2164820d5dbe8efabc3cdc24a8abafdc69e2c0539abdc55b90a"
        def slides(n):
            return sorted(read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+quote(json.dumps([n]))+"&select=airtable_record_id,current_order,deleted_from_carousel,fields&limit=12"),key=lambda x:x["current_order"])
        def target(t):
            n,oid,uuid,platform,typ=t;row=one("platform_outputs?id=eq."+uuid+"&select=*&limit=2")
            link=one("production_request_outputs?platform_output_id=eq."+uuid+"&select=*&limit=2")
            need(row["airtable_record_id"]==oid and row["output_number"]==n and row["content_item_id"]==PID and row["content_profile_id"]==p["content_profile_id"] and row["platform"]==platform and row["studio_output_type"]==typ and link["content_item_id"]==PID and link["production_request_id"]==RID and link["platform"]==platform and link["enabled"] is True and link["aspect_ratio"]=="4:5","destination_identity")
            need(row["output_status"]=="In Production" and row["review_status"]=="Pending Review" and (gal._safe_output(row) or gal._stale_native_preapproval(row)) and not row["selected_assets"].get(gal.KEY),"output_fence")
            need(row["selected_assets"]["authority"]==gal.AUTHORITY and row["selected_assets"]["production_request_record_id"]==R and len(row["selected_assets"]["selected_clips"])==4 and row["output_caption"].strip(),"selection")
            need(read("studio_render_claims_4403?output_id=eq."+uuid+"&select=claim_id&limit=1")==[],"render_claim")
            return row,link
        a,la=target(TARGETS[0]);b,lb=target(TARGETS[1])
        need(a["selected_assets"]["selected_clips"]==b["selected_assets"]["selected_clips"] and a["output_title"]==b["output_title"] and a["output_caption"]==b["output_caption"],"shared_source_divergence")
        prev=slides(13246);other=slides(13247)
        need(len(prev)==5 and not other,"staged_inventory")
        profile=one("content_profiles?id=eq."+a["content_profile_id"]+"&select=airtable_record_id&limit=2")["airtable_record_id"]
        prepared=[]
        for i,s in enumerate(prev,1):
            guard();f=s["fields"];m=f[gal.KEY];aid=f["Asset_Family_Key"];did=f["Google Drive File ID"];url=f["Final Image URL"];digest=m["sha256"]
            need(s["airtable_record_id"]==gal._slide_id(TARGETS[0][1],i) and s["current_order"]==i and f["PO_Output_ID"]==[13246] and f["Platform Output"]==[TARGETS[0][1]] and f["Content Item"]==[P] and f["Current Order"]==f["Slide Number"]==i and f["Platform"]=="Instagram" and f["Aspect Ratio"]=="4:5" and f["Is Cover"]==(i==1) and f["Review Status"]=="Review Sent" and f["Approved For Final"] is False and f["Shared_Asset_Approved"] is False and f["Deleted From Carousel"] is False and m=={"request_id":R,"package_sha256":fingerprint,"sha256":digest,"owned_media_verified":True,"human_approval_required":True},"staged_slide_identity")
            need(re.fullmatch("[a-f0-9]{64}",digest) and url==gal.CDN+"studio/previews/watermarked/studio-gallery-2873/"+P+"/"+digest+".jpg" and all(f[k]==url for k in ("Current Image URL","Asset_4x5_Public_URL","IG_Public_Asset_URL")) and f["Asset_4x5_Public_Status"]==f["IG_Public_Asset_Status"]=="Ready","stage_url")
            asset=one("media_assets?airtable_record_id=eq."+aid+"&select=*&limit=2");need(gal._owned(asset,profile,did),"rights")
            if i==1:
                need(did==COVER and f["Slide Name"]=="Generated cover","cover_lineage");base={"asset_name":"Generated cover"}
            else:
                base=a["selected_assets"]["selected_clips"][i-2];sid=base["source_asset_id"];ma=masters[sid];c=cm[sid]
                need(c["media_asset_record_id"]==aid and c["drive_file_id"]==did==base["google_drive_file_id"] and c["source_media_asset_id"]==ma["media_asset_record_id"]==base["media_asset_record_id"] and c["source_drive_file_id"]==(ma.get("source_google_drive_file_id") or ma["google_drive_file_id"]) and c["preview_url"]==base["url"] and all(l["airtable_record_id"] in c["target_production_request_output_ids"] for l in (la,lb)) and f["Slide Name"]==base["asset_name"],"body_lineage")
                if aid==BIG:
                    need(all(gal._large_crop_receipt(asset,c,base,ma,R,l["airtable_record_id"])==(BYTES,SHA) for l in (la,lb)),"large_crop_receipt")
            with requests.get(url,stream=True,timeout=(5,20),allow_redirects=False) as resp:
                need(resp.status_code==200 and resp.headers.get("Content-Type","").split(";")[0].lower()=="image/jpeg","staged_http")
                data=bytearray()
                for chunk in resp.iter_content(65536):
                    data.extend(chunk);need(len(data)<=8*1024*1024,"staged_byte_budget")
            need(gal._image_proof(bytes(data))==digest,"staged_hash_geometry")
            prepared.append(gal._clip(base,i,aid,did,url,digest,i==1))
        need(len({x["sha256"] for x in prepared})==5 and hashlib.sha256(json.dumps([[c["order"],c["media_asset_record_id"],c["google_drive_file_id"],c["url"],c["sha256"]] for c in prepared],separators=(",",":")).encode()).hexdigest()==fingerprint,"package_fingerprint")
        emit("five_existing_media_verified",package_sha256=fingerprint,provider_writes=0)
        guard();health();need(parent_snapshot()==(p,r) and slides(13246)==prev and slides(13247)==[],"staged_drift")
        # The sibling's original sources, labels, title and caption are identical.
        # Only new destination-specific slide rows are written; no image regeneration,
        # no storage uploads, no provider calls, no approval.
        fields_copy=[]
        for i,s in enumerate(prev,1):
            f=dict(s["fields"]);f.update({"Platform Output":[TARGETS[1][1]],"PO_Output_ID":[13247],"Platform":"Facebook"})
            fields_copy.append({"airtable_record_id":gal._slide_id(TARGETS[1][1],i),"current_order":i,"deleted_from_carousel":False,"fields":f,"updated_at":gal._now()})
        write=lambda path,method,body,prefer="return=representation":_rest(cfg,path,method,body,prefer=prefer)
        guard();target(TARGETS[1]);need(slides(13247)==[],"sibling_slides_appeared")
        write("carousel_slides?on_conflict=airtable_record_id","POST",fields_copy,"resolution=ignore-duplicates,return=representation")
        desired=[prev,fields_copy]
        for t,expect in zip(TARGETS,desired):
            n,oid,uuid,platform,typ=t
            def verify_slides():
                checked=slides(n);need(len(checked)==5 and all(gal._same_slide(x,y) for x,y in zip(checked,expect)),"slide_readback")
            verify_slides()
            # Re-read the exact safe semantic row after the slow media audit. A
            # bounded retry is allowed ONLY after a confirmed empty CAS response,
            # and only if the source/caption/lifecycle remains the same.
            for attempt in range(3):
                guard();health();fresh,link=target(t)
                original=a if n==13246 else b
                need(fresh["selected_assets"]==original["selected_assets"] and fresh["render_clip_list"]==original["render_clip_list"] and fresh["output_caption"]==original["output_caption"] and fresh["output_title"]==original["output_title"],"source_revision_drift")
                at=gal._now();marker={"complete":True,"request_id":R,"package_sha256":fingerprint,"prepared_at":at,"slide_count":5,"human_approval_required":True,"provider_writes":0,"skipped_exact_duplicate_sources":[]}
                sel=fresh["selected_assets"];package={**sel,"selected_clips":prepared,"aspect_ratio":"4:5","target_total_frames":5,"render_prep":{**sel["render_prep"],"render_total_frames":5,"render_clip_list_json":json.dumps(prepared)},gal.KEY:marker}
                bag=dict(fresh.get("error_messages") or {});bag[gal.KEY]=marker
                sig=[oid,platform,typ,"Native Photo Route",fresh.get("final_file_url"),prepared[0]["url"],prepared[0]["url"],5,fresh["output_caption"]]
                bag["SM_Scheduling_Approval_Preflight_v1"]={"version":1,"status":"verified","checked_at":at,"signature":json.dumps(sig,ensure_ascii=False,separators=(",",":")),"evidence":"public_media_full_bytes_and_geometry_verified","native_source_count":5,"scope":"technical_media_only","requires_human_approval":True,"scheduling_authorized":False,"publishing_authorized":False}
                patch={"selected_assets":package,"render_clip_list":prepared,"selected_clip_count":5,"aspect_ratio":"4:5","thumbnail_url":prepared[0]["url"],"studio_preview_url":prepared[0]["url"],"output_caption":fresh["output_caption"],"output_status":"Ready for Review","review_status":"Review Sent","publish_status":"Not Ready","auto_publish_enabled":False,"publish_retry_eligible":False,"image_output_selected":True,"image_count":5,"asset_aspect_family":"4:5","error_messages":bag,"updated_at":at}
                if platform=="Facebook":patch["fb_image_publish_mode"]="Multi-Photo Collage"
                selector="platform_outputs?id=eq."+uuid+"&updated_at=eq."+quote(fresh["updated_at"])+"&output_status=eq.In%20Production&review_status=eq.Pending%20Review&publish_status=eq."+quote(fresh["publish_status"])+"&do_not_publish=eq.false&production_approved_at=is.null&published_at=is.null&studio_scheduled_at=is.null&scheduled_post_date=is.null&remotion_job_id=is.null&final_file_url=is.null&studio_preview_url=is.null"
                guard();result=write(selector,"PATCH",patch)
                need(isinstance(result,list) and len(result)<=1,"ambiguous_cas")
                if result:break
                verify_slides()
            else:raise RuntimeError("concurrent_cas_deferred")
            check=one("platform_outputs?id=eq."+uuid+"&select=*&limit=2")
            need(check["output_status"]=="Ready for Review" and check["review_status"]=="Review Sent" and check["publish_status"]=="Not Ready" and check["production_approved_at"] is None and check["published_at"] is None and check["selected_assets"][gal.KEY]==marker and gal.verified_gallery(client.get_record(PLATFORM_OUTPUTS_TABLE,oid)),"review_handoff")
            verify_slides();emit("museum_review_verified",output=n,slides=5,package_sha256=fingerprint,provider_writes=0,original_source_preserved=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as exc:emit("blocked",reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-z0-9_]+",str(exc)) else type(exc).__name__);sys.exit(1)
