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
        for n,oid,uuid,platform,typ in TARGETS:
            guard();health();need(parent_snapshot()==(p,r),"parent_drift")
            row=one("platform_outputs?id=eq."+uuid+"&select=*&limit=2")
            link=one("production_request_outputs?platform_output_id=eq."+uuid+"&select=*&limit=2")
            need(row["airtable_record_id"]==oid and row["output_number"]==n and row["content_item_id"]==PID and row["content_profile_id"]==p["content_profile_id"] and row["platform"]==platform and row["studio_output_type"]==typ and link["content_item_id"]==PID and link["production_request_id"]==RID and link["platform"]==platform and link["enabled"] is True and link["aspect_ratio"]=="4:5","destination_identity")
            if row["output_status"]=="Ready for Review" and gal.verified_gallery(client.get_record(PLATFORM_OUTPUTS_TABLE,oid)):
                emit("already_verified_no_replay",output=n);continue
            need(row["output_status"]=="In Production" and row["review_status"]=="Pending Review" and (gal._safe_output(row) or gal._stale_native_preapproval(row)) and not any(row.get(k) for k in ("production_approved_at","published_at","scheduled_post_date","studio_scheduled_at","platform_post_url","platform_publish_response","remotion_job_id","final_file_url","studio_preview_url")) and not row["selected_assets"].get(gal.KEY),"output_fence")
            need(row["selected_assets"]["authority"]==gal.AUTHORITY and row["selected_assets"]["production_request_record_id"]==R and len(row["selected_assets"]["selected_clips"])==4,"selection")
            need(read("studio_render_claims_4403?output_id=eq."+uuid+"&select=claim_id&limit=1")==[],"render_claim")
            need(read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+quote(json.dumps([n]))+"&select=airtable_record_id&limit=1")==[],"unexpected_existing_slides")
            profile=one("content_profiles?id=eq."+row["content_profile_id"]+"&select=airtable_record_id&limit=2")["airtable_record_id"]
            seen_big=0
            for clip in row["selected_assets"]["selected_clips"]:
                sid=clip["source_asset_id"];m=masters[sid];c=cm[sid]
                need(c["drive_file_id"]==clip["google_drive_file_id"] and c["source_media_asset_id"]==m["media_asset_record_id"]==clip["media_asset_record_id"] and c["source_drive_file_id"]==(m.get("source_google_drive_file_id") or m["google_drive_file_id"]) and c["preview_url"]==clip["url"] and link["airtable_record_id"] in c["target_production_request_output_ids"],"crop_lineage")
                asset=one("media_assets?airtable_record_id=eq."+c["media_asset_record_id"]+"&select=*&limit=2")
                need(gal._owned(asset,profile,c["drive_file_id"]),"rights")
                if asset["airtable_record_id"]==BIG:
                    seen_big+=1;need(gal._large_crop_receipt(asset,c,clip,m,R,link["airtable_record_id"])==(BYTES,SHA),"large_crop_receipt")
            need(seen_big==1,"large_crop_missing")
            guard()
            marker=gal.complete_gallery(client,{"id":R},{"id":P},{"id":oid},require_owned=guard,expected_revision=row,recover_stale_preapproval=True)
            check=one("platform_outputs?id=eq."+uuid+"&select=*&limit=2")
            need(check["output_status"]=="Ready for Review" and check["review_status"]=="Review Sent" and check["publish_status"]=="Not Ready" and check["production_approved_at"] is None and check["published_at"] is None and check["selected_assets"][gal.KEY]==marker and marker["slide_count"]==5 and gal.verified_gallery(client.get_record(PLATFORM_OUTPUTS_TABLE,oid)),"review_handoff")
            emit("museum_review_verified",output=n,slides=5,package_sha256=marker["package_sha256"],provider_writes=0,original_source_preserved=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as exc:emit("blocked",reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-z0-9_]+",str(exc)) else type(exc).__name__);sys.exit(1)
