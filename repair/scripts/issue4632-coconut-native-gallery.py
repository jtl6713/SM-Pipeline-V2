"""Exact Coconut Grove native review recovery. No provider dispatch or held writes."""
import json, os, re, sys, time
from contextlib import contextmanager
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import quote

RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
VERSION="2026-12-15-prepared-parked-admission-4632"
REQUEST="recAALQFBhRD0wZS7"
PARENT="rec4ZqbPRZn6qyuRy"
PARENT_UUID="9c3d95a2-8f47-49bf-8995-a889157d0dc7"
REQUEST_UUID="f40579b4-48f4-4f96-b228-fbe8b7454f09"
HELD="recOUKWAdFNB2ewxv"
TARGETS={
 12883:("d6669bba-77d3-44b7-bdcd-a036627b0d5f","rec1ghxD65kFkQErw","Instagram","Carousel","Instagram Carousel","reck1bEhBiLEynzHi"),
 12884:("4989f20b-53b1-4336-889d-44390260c5de","recJFoaB58uSwOHIv","Facebook","Multi-Image Post","Facebook Photo Set","recEDdRUfKBQ5zwME"),
}
FENCES=("test_run_id","production_approved_at","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","remotion_job_id","final_file_url","publish_asset_url","publish_hold_reason","publish_hold_source")
BAG_FENCES=("Platform_Post_ID","Platform_Media_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At","Publish_Attempt_Count","Studio_Publish_Attempt_Count","Studio_Publish_Dispatch_Count","IG_Carousel_Parent_Container_ID","Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Supabase_Approval_Receipt","SM_Factory_Held_Review_Receipt","SM_2618_Creative_QA_Hold","Studio_R4_Render_Claim_4403","Studio_Selected_Photo_Render_Claim","SM_Studio_Native_Gallery_2873")
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def validate(n,row,parent,request,link,claims):
    oid,rid,platform,kind,mapping,dest=TARGETS[n]
    s=row.get("selected_assets") or {}; b=row.get("error_messages") or {}; job=request.get("production_job") or {}
    need((row.get("id"),row.get("airtable_record_id"),row.get("output_number"),row.get("content_item_id"),row.get("platform"),row.get("studio_output_type"),row.get("platform_output_type"))==(oid,rid,n,PARENT_UUID,platform,kind,mapping),"identity_changed")
    need(parent.get("id")==PARENT_UUID and parent.get("airtable_record_id")==PARENT and parent.get("production_request_id")==REQUEST_UUID and row.get("content_profile_id")==parent.get("content_profile_id") and request.get("id")==REQUEST_UUID and request.get("airtable_record_id")==REQUEST and request.get("promoted_content_item_id")==PARENT_UUID,"family_changed")
    need(request.get("request_status")=="Promoted" and all(request.get(k)=="Ready" for k in ("master_asset_status","variant_status","output_plan_status")) and job.get("job_id")=="spj-a78dc0e6916b" and job.get("step")=="stamp" and not job.get("paused") and not job.get("error"),"producer_changed")
    need(link.get("airtable_record_id")==dest and link.get("platform_output_id")==oid and link.get("production_request_id")==REQUEST_UUID and link.get("content_item_id")==PARENT_UUID and link.get("enabled") is True and link.get("platform")==platform and link.get("aspect_ratio")=="4:5","destination_changed")
    need(row.get("output_status")=="In Production" and row.get("render_status")=="Native Photo Route" and row.get("review_status")=="Pending Review" and row.get("publish_status")=="Ready to Publish" and row.get("publish_retry_eligible") is True and row.get("auto_publish_enabled") is False and row.get("do_not_publish") is False and not any(row.get(k) for k in FENCES) and not any(b.get(k) for k in BAG_FENCES) and claims==[],"lifecycle_fence")
    clips=s.get("selected_clips")
    need(s.get("authority")=="studio_owner_uploaded_exact_source" and s.get("production_request_record_id")==REQUEST and s.get("production_request_output_record_id")==dest and s.get("selection_status")=="Selected" and s.get("validation_status")=="Valid" and s.get("aspect_ratio")=="4:5" and isinstance(clips,list) and len(clips)==6 and all(isinstance(x,dict) and x.get("media_kind")=="photo" and x.get("source_asset_id") for x in clips) and len({x["source_asset_id"] for x in clips})==6 and row.get("output_caption") and row.get("thumbnail_url"),"source_unverified")
    need(parent.get("thumbnail_url") and (parent.get("extras") or {}).get("Thumbnail_Status")=="Generated" and (parent.get("extras") or {}).get("Thumbnail_Google_Drive_File_ID"),"cover_unverified")
CAPACITY_REASONS={"active_producer","active_worker","external_r3_active","reserved_fanout_turn","runnable_fifo_turn","preparation_owned","database_circuit","database_probe","maintenance","admission_paused",None}
def capacity_summary(workload):
    reason=workload.get("exact_preparation_wait_reason")
    need(reason in CAPACITY_REASONS,"capacity_reason_unverified")
    keys=("queued_jobs","runnable_queued_jobs","active_jobs","active_worker_heavy","active_exact_preparation")
    counts={k:workload.get(k) for k in keys}
    need(all(type(v) is int and v>=0 for v in counts.values()) and counts["runnable_queued_jobs"]<=counts["queued_jobs"] and counts["active_exact_preparation"]<=1,"capacity_counts_unverified")
    return {"reason":reason,**counts}

def marker_absent(marker):
    return not os.path.lexists(marker)

def selftest():
    import copy
    n=12883; oid,rid,platform,kind,mapping,dest=TARGETS[n]
    o=dict(id=oid,airtable_record_id=rid,output_number=n,content_item_id=PARENT_UUID,platform=platform,studio_output_type=kind,platform_output_type=mapping,content_profile_id="profile",output_status="In Production",render_status="Native Photo Route",review_status="Pending Review",publish_status="Ready to Publish",publish_retry_eligible=True,auto_publish_enabled=False,do_not_publish=False,output_caption="caption",thumbnail_url="cover",selected_assets=dict(authority="studio_owner_uploaded_exact_source",production_request_record_id=REQUEST,production_request_output_record_id=dest,selection_status="Selected",validation_status="Valid",aspect_ratio="4:5",selected_clips=[dict(media_kind="photo",source_asset_id=str(i)) for i in range(6)]))
    p=dict(id=PARENT_UUID,airtable_record_id=PARENT,production_request_id=REQUEST_UUID,content_profile_id="profile",thumbnail_url="cover",extras=dict(Thumbnail_Status="Generated",Thumbnail_Google_Drive_File_ID="drive"))
    r=dict(id=REQUEST_UUID,airtable_record_id=REQUEST,promoted_content_item_id=PARENT_UUID,request_status="Promoted",master_asset_status="Ready",variant_status="Ready",output_plan_status="Ready",production_job=dict(job_id="spj-a78dc0e6916b",step="stamp"))
    l=dict(airtable_record_id=dest,platform_output_id=oid,production_request_id=REQUEST_UUID,content_item_id=PARENT_UUID,enabled=True,platform=platform,aspect_ratio="4:5")
    validate(n,o,p,r,l,[])
    for k,v in [("do_not_publish",True),("production_approved_at","at"),("scheduled_post_date","at"),("platform_post_url","post"),("publish_retry_eligible",False),("output_status","Ready for Review")]:
        bad=copy.deepcopy(o);bad[k]=v
        try: validate(n,bad,p,r,l,[])
        except RuntimeError: pass
        else: raise AssertionError(k)
    try: validate(n,o,p,r,l,[{"claim_id":"existing"}])
    except RuntimeError: pass
    else: raise AssertionError("prior claim")
    from tempfile import TemporaryDirectory
    with TemporaryDirectory() as tmp:
        path=Path(tmp)/"attempt.json"
        assert marker_absent(path)
        path.write_text("{}")
        assert not marker_absent(path)
    counts=dict(queued_jobs=2,runnable_queued_jobs=1,active_jobs=1,active_worker_heavy=0,active_exact_preparation=0,exact_preparation_wait_reason="active_producer")
    assert capacity_summary(counts)["reason"]=="active_producer"
    for invalid in ({**counts,"active_jobs":True},{**counts,"exact_preparation_wait_reason":"unknown"},{**counts,"runnable_queued_jobs":3}):
        try: capacity_summary(invalid)
        except RuntimeError: pass
        else: raise AssertionError("invalid capacity sample")
    print("COCONUT_GALLERY_FIXTURE=PASS")
def main():
    import requests
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g, native_gallery as gallery
    from studio_produce.context import load_request,load_parent,load_outputs,read_committed_fanout
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from supabase_pipeline import _rest,studio_write_source
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and g.enabled() and not g.recovery_read_only_active(),"local_version")
    client=AirtableClient();need(studio_write_source(client._settings)=="supabase","canonical_authority")
    cfg=client._settings
    def get(path):
        with requests.Session() as session:
            session.trust_env=False
            resp=session.get("http://127.0.0.1:3350"+path,headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},timeout=25,allow_redirects=False);resp.raise_for_status();return resp.json()
    def health():
        h=get("/health");w=get("/admin/workload")
        need(h.get("version")==VERSION and h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and w.get("coordination_store_id")==g.coordination_store_id(),"live_authority")
        return w
    def read(path):return _rest(cfg,path,"GET")
    def one(path):
        rows=read(path);need(isinstance(rows,list) and len(rows)==1,"identity_unverified");return rows[0]
    def state(n):
        oid,rid,*_=TARGETS[n]
        o=one("platform_outputs?id=eq."+oid+"&select=*&limit=2")
        p=one("content_items?id=eq."+PARENT_UUID+"&select=*&limit=2")
        r=one("production_requests?id=eq."+REQUEST_UUID+"&select=*&limit=2")
        l=one("production_request_outputs?platform_output_id=eq."+oid+"&select=*&limit=2")
        validate(n,o,p,r,l,read("studio_render_claims_4403?output_id=eq."+oid+"&select=claim_id&limit=1"))
        return o,p,r,l
    def held():
        row=one("platform_outputs?airtable_record_id=eq."+HELD+"&select=*&limit=2")
        need(row.get("content_item_id")==PARENT_UUID and row.get("do_not_publish") is True and row.get("auto_publish_enabled") is False,"held_sibling_changed")
        return row
    def family():
        r=load_request(client,REQUEST);p=load_parent(client,r);rows=load_outputs(client,REQUEST,p)
        need(p and p.get("id")==PARENT and len(rows)==3 and {x.get("id") for x in rows}=={HELD,*[x[1] for x in TARGETS.values()]} and read_committed_fanout(client,r,p,rows),"fanout_unverified")
        return r,p
    health()
    markers={n:RUNNER/("issue4632-coconut-gallery-"+str(n)+"-once.json") for n in TARGETS}
    for n,marker in markers.items():
        print("COCONUT_GALLERY_MARKER="+json.dumps({"output":n,"present":not marker_absent(marker)}),flush=True)
    # Reconcile the previous attempt before any new mutation. Never delete
    # or replace the original exclusive marker.
    need(all(marker_absent(m) for m in markers.values()),"prior_attempt_reconciliation_required")
    capacity_deadline=time.monotonic()+90
    unresolved=[]
    @contextmanager
    def bounded_turn(n,marker,baseline,held_baseline):
        # Catch only a confirmed pre-marker capacity refusal. Any lost
        # ownership or failure after the intent is written is ambiguous.
        from contextlib import ExitStack
        with ExitStack() as stack:
            try:
                owned=stack.enter_context(g.exact_preparation_slot(wait_seconds=max(0,capacity_deadline-time.monotonic())))
            except g.AdmissionDeferred:
                need(marker_absent(marker) and state(n)==baseline and held()==held_baseline,"prior_attempt_reconciliation_required")
                print("COCONUT_GALLERY_CAPACITY="+json.dumps({"output":n,**capacity_summary(health())}),flush=True)
                unresolved.append(n)
                yield None
                return
            yield owned
    for n in TARGETS:
        oid,rid,*_=TARGETS[n]
        marker=markers[n]
        baseline=state(n);held_baseline=held()
        with bounded_turn(n,marker,baseline,held_baseline) as owned:
            if owned is None:
                continue
            health();owned()
            before=state(n);h=held();r,p=family()
            need(before==baseline and h==held_baseline and marker_absent(marker),"canonical_drift")
            slides=read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+quote(json.dumps([n]))+"&select=airtable_record_id&limit=1")
            need(slides==[],"prior_slide_inventory")
            need(state(n)==before and held()==h,"canonical_drift");owned()
            with marker.open("x",encoding="utf-8") as stream:
                json.dump({"output":n,"at":datetime.now(timezone.utc).isoformat()},stream);stream.flush();os.fsync(stream.fileno())
            # Normalize only an exact unapproved legacy label. Do not pretend
            # this is a completed review package; ordinary gallery completion
            # still has to verify bytes, rights, linked slides and final CAS.
            owned()
            changed=_rest(cfg,"platform_outputs?id=eq."+oid+"&updated_at=eq."+quote(before[0]["updated_at"])+"&do_not_publish=eq.false&auto_publish_enabled=eq.false&production_approved_at=is.null&publish_status=eq.Ready%20to%20Publish&review_status=eq.Pending%20Review","PATCH",{"publish_status":"Not Ready","publish_retry_eligible":False,"updated_at":datetime.now(timezone.utc).isoformat()},prefer="return=representation")
            need(isinstance(changed,list) and len(changed)==1,"normalization_unconfirmed")
            current=one("platform_outputs?id=eq."+oid+"&select=*&limit=2")
            expected={**before[0],"publish_status":"Not Ready","publish_retry_eligible":False,"updated_at":current.get("updated_at")}
            need(current==expected and held()==h and gallery._safe_output(current),"normalized_revision_unverified")
            r,p=family();owned()
            output=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
            need(gallery.pending_gallery(output),"gallery_route_unverified")
            original_rest=gallery._rest;original_upsert=client.upsert_record
            def fenced_rest(*args,**kwargs):
                method=args[2] if len(args)>2 else kwargs.get("method","GET")
                if method!="GET":owned()
                return original_rest(*args,**kwargs)
            def fenced_upsert(*args,**kwargs):
                owned();return original_upsert(*args,**kwargs)
            gallery._rest=fenced_rest;client.upsert_record=fenced_upsert
            try: receipt=gallery.complete_gallery(client,r,p,output)
            finally: gallery._rest=original_rest;client.upsert_record=original_upsert
            owned()
            final=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
            need(receipt.get("complete") is True and receipt.get("slide_count")==7 and receipt.get("provider_writes")==0 and receipt.get("human_approval_required") is True and gallery.verified_gallery(final) and held()==h,"gallery_completion_unconfirmed")
            print("COCONUT_GALLERY_4632="+json.dumps({"output":n,"slides":7,"status":"review_package_verified"}),flush=True)
    need(not unresolved,"capacity_deferred_before_attempt")
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("COCONUT_GALLERY_BLOCKED="+reason,flush=True);sys.exit(1)
