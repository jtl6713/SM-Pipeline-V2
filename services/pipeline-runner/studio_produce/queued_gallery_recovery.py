"""Scoped legacy native gallery continuation under the ORIGINAL producer lease.

No exclusive preparation window, new producer, paid media generation, hold
release or publishing. Original one-shot markers remain authoritative.
"""
import json, os
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import quote
from render.fields import field_str
from studio_produce.context import read_committed_fanout
from studio_produce.job import job_is_stale
from studio_produce.selected_photo_identity import needs_selected_photo_acceptance
from studio_produce import native_gallery as gallery

RUNNER=Path(__file__).resolve().parents[1]
JOB="spj-a78dc0e6916b"
WAIT_DETAIL="Waiting for complete committed platform destination handoff"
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
    need(request.get("request_status")=="Promoted" and all(request.get(k)=="Ready" for k in ("master_asset_status","variant_status","output_plan_status")) and job.get("job_id")=="spj-a78dc0e6916b" and job.get("step") in {"stamp","render"} and not job.get("paused") and not job.get("error"),"producer_changed")
    need(link.get("airtable_record_id")==dest and link.get("platform_output_id")==oid and link.get("production_request_id")==REQUEST_UUID and link.get("content_item_id")==PARENT_UUID and link.get("enabled") is True and link.get("platform")==platform and link.get("aspect_ratio")=="4:5","destination_changed")
    need(row.get("output_status")=="In Production" and row.get("render_status")=="Native Photo Route" and row.get("review_status")=="Pending Review" and row.get("publish_status")=="Ready to Publish" and row.get("publish_retry_eligible") is True and row.get("auto_publish_enabled") is False and row.get("do_not_publish") is False and not any(row.get(k) for k in FENCES) and not any(b.get(k) for k in BAG_FENCES) and claims==[],"lifecycle_fence")
    clips=s.get("selected_clips")
    need(s.get("authority")=="studio_owner_uploaded_exact_source" and s.get("production_request_record_id")==REQUEST and s.get("production_request_output_record_id")==dest and s.get("selection_status")=="Selected" and s.get("validation_status")=="Valid" and s.get("aspect_ratio")=="4:5" and isinstance(clips,list) and len(clips)==6 and all(isinstance(x,dict) and x.get("media_kind")=="photo" and x.get("source_asset_id") for x in clips) and len({x["source_asset_id"] for x in clips})==6 and row.get("output_caption") and row.get("thumbnail_url"),"source_unverified")
    need(parent.get("thumbnail_url") and (parent.get("extras") or {}).get("Thumbnail_Status")=="Generated" and (parent.get("extras") or {}).get("Thumbnail_Google_Drive_File_ID"),"cover_unverified")

def scoped_job(request,job):
    return request.get("id")==REQUEST and job.get("job_id")==JOB

def marker_path(n,root=None):
    return (root if root is not None else RUNNER)/("issue4632-coconut-gallery-"+str(n)+"-once.json")

def one(read,path):
    rows=read(path)
    need(isinstance(rows,list) and len(rows)==1,"identity_unverified")
    return rows[0]

def canonical_family(read):
    p=one(read,"content_items?id=eq."+PARENT_UUID+"&select=*&limit=2")
    r=one(read,"production_requests?id=eq."+REQUEST_UUID+"&select=*&limit=2")
    h=one(read,"platform_outputs?airtable_record_id=eq."+HELD+"&select=*&limit=2")
    need(h.get("airtable_record_id")==HELD and h.get("output_number")==13159
         and h.get("content_item_id")==PARENT_UUID and h.get("do_not_publish") is True
         and h.get("auto_publish_enabled") is False and h.get("publish_hold_source")=="pipeline"
         and h.get("publish_hold_reason")==gallery.FANOUT_HOLD
         and h.get("output_status")=="In Production" and h.get("review_status")=="Pending Review"
         and h.get("publish_status")=="Not Ready","held_sibling_changed")
    return p,r,h

def target_state(read,n):
    oid=TARGETS[n][0]
    row=one(read,"platform_outputs?id=eq."+oid+"&select=*&limit=2")
    link=one(read,"production_request_outputs?platform_output_id=eq."+oid+"&select=*&limit=2")
    claims=read("studio_render_claims_4403?output_id=eq."+oid+"&select=claim_id&limit=1")
    slides=read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+quote(json.dumps([n]))+"&select=airtable_record_id,current_order,fields&limit=8")
    return row,link,claims,slides

def done(row,link,claims,slides,output,n):
    oid,rid,platform,kind,mapping,dest=TARGETS[n]
    marker=(row.get("selected_assets") or {}).get(gallery.KEY)
    return bool((row.get("id"),row.get("airtable_record_id"),row.get("output_number"),
        row.get("content_item_id"),row.get("platform"),row.get("studio_output_type"),row.get("platform_output_type"))==
        (oid,rid,n,PARENT_UUID,platform,kind,mapping)
        and link.get("airtable_record_id")==dest and link.get("platform_output_id")==oid
        and link.get("production_request_id")==REQUEST_UUID and link.get("content_item_id")==PARENT_UUID
        and link.get("enabled") is True and link.get("platform")==platform and link.get("aspect_ratio")=="4:5"
        and claims==[] and row.get("do_not_publish") is False
        and row.get("render_status")=="Native Photo Route"
        and row.get("output_status") in {"Ready for Review","Approved for Publishing","Published"}
        and isinstance(marker,dict) and marker.get("request_id")==REQUEST
        and marker.get("slide_count")==7 and (row.get("error_messages") or {}).get(gallery.KEY)==marker
        and gallery.verified_gallery(output)
        and isinstance(slides,list) and len(slides)==7
        and {s.get("current_order") for s in slides}==set(range(1,8))
        and all(s.get("airtable_record_id")==gallery._slide_id(rid,s.get("current_order"))
            and (s.get("fields") or {}).get(gallery.KEY,{}).get("package_sha256")==marker.get("package_sha256")
            and (s.get("fields") or {}).get(gallery.KEY,{}).get("request_id")==REQUEST for s in slides))

def prove_family(client,request,job,parent,outputs,*,admission=False,parity=read_committed_fanout,rest=None):
    if (not scoped_job(request,job) or not parent or parent.get("id")!=PARENT
        or job.get("route")!="uploaded:photo_sequence" or job.get("step") not in {"stamp","render"}
        or job.get("paused") or job.get("error") or needs_selected_photo_acceptance(request)
        or field_str(request,"Test_Run_ID")
        or (admission and (job.get("step")!="stamp" or job.get("detail")!=WAIT_DETAIL or not job_is_stale(job)))):
        return None
    by_id={x.get("id"):x for x in outputs}
    if len(by_id)!=len(outputs) or set(by_id)!={HELD,*[x[1] for x in TARGETS.values()]}:
        return None
    if not parity(client,request,parent,outputs):
        return None
    if rest is None:
        from supabase_pipeline import _rest
        rest=lambda path:_rest(client._settings,path,"GET")
    try:
        p,r,h=canonical_family(rest)
        j=r.get("production_job") or {}
        need(j.get("job_id")==JOB and j.get("step")==job.get("step"),"producer_changed")
        phases={}
        for n,(_,rid,*_) in TARGETS.items():
            row,link,claims,slides=target_state(rest,n)
            present=os.path.lexists(marker_path(n))
            if not admission and job.get("step")=="render" and done(row,link,claims,slides,by_id[rid],n):
                phases[rid]="done"
            else:
                need(not present,"prior_attempt_reconciliation_required")
                validate(n,row,p,r,link,claims)
                need(slides==[],"prior_slide_inventory")
                phases[rid]="ready"
        return phases
    except (RuntimeError,TypeError,KeyError,ValueError):
        return None

def advance_render(client,ctx):
    from studio_produce.steps import PreparedRecoveryWait, DurableRenderWait
    from studio_produce.prepared_parked_recovery import fresh_proof
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from supabase_pipeline import _rest
    lease=ctx.get("producer_lease_valid")
    def owned():
        if not lease or not lease():
            raise PreparedRecoveryWait("Native gallery original producer lease changed")
    owned()
    phases=fresh_proof(client,ctx)
    if not phases:
        raise PreparedRecoveryWait("Native gallery original attempt requires reconciliation")
    if all(phase=="done" for phase in phases.values()):
        raise PreparedRecoveryWait("Native gallery unheld cohort complete; held sibling preserved")
    n=next(n for n,v in TARGETS.items() if phases[v[1]]=="ready")
    oid,rid,*_=TARGETS[n]
    cfg=client._settings
    def read(path):return _rest(cfg,path,"GET")
    def state():
        p,r,h=canonical_family(read)
        row,link,claims,slides=target_state(read,n)
        validate(n,row,p,r,link,claims)
        need((r.get("production_job") or {}).get("step")=="render" and slides==[],"canonical_drift")
        return row,p,r,h,link
    try:
        before=state()
        marker=marker_path(n)
        need(not os.path.lexists(marker),"prior_attempt_reconciliation_required")
        need((fresh_proof(client,ctx) or {}).get(rid)=="ready" and state()==before,"canonical_drift")
        owned()
        with marker.open("x",encoding="utf-8") as stream:
            json.dump({"output":n,"job_id":JOB,"at":datetime.now(timezone.utc).isoformat()},stream)
            stream.flush();os.fsync(stream.fileno())
        owned()
        changed=_rest(cfg,"platform_outputs?id=eq."+oid+"&updated_at=eq."+quote(before[0]["updated_at"])
            +"&do_not_publish=eq.false&auto_publish_enabled=eq.false&production_approved_at=is.null"
            +"&publish_status=eq.Ready%20to%20Publish&review_status=eq.Pending%20Review",
            "PATCH",{"publish_status":"Not Ready","publish_retry_eligible":False,"updated_at":datetime.now(timezone.utc).isoformat()},prefer="return=representation")
        need(isinstance(changed,list) and len(changed)==1,"normalization_unconfirmed")
        def current():return one(read,"platform_outputs?id=eq."+oid+"&select=*&limit=2")
        row=current()
        expected={**before[0],"publish_status":"Not Ready","publish_retry_eligible":False,"updated_at":row.get("updated_at")}
        need(row==expected and gallery._safe_output(row),"normalized_revision_unverified")
        def guard():
            owned()
            p,r,h=canonical_family(read)
            need(p==before[1] and r==before[2] and h==before[3] and current()==expected,"canonical_drift")
            owned()
        guard()
        output=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
        need(gallery.pending_gallery(output),"gallery_route_unverified")
        receipt=gallery.complete_gallery(client,ctx["request"],ctx["parent"],output,
            require_owned=guard,expected_revision=expected)
        owned()
        final=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
        row,link,claims,slides=target_state(read,n)
        need(receipt.get("complete") is True and receipt.get("slide_count")==7
            and done(row,link,claims,slides,final,n) and canonical_family(read)[2]==before[3],"gallery_completion_unconfirmed")
    except PreparedRecoveryWait:
        raise
    except (RuntimeError,ValueError,TypeError,KeyError,OSError):
        # An existing marker or partial normalization is never permission for
        # another attempt. Retain the original durable checkpoint for review.
        raise PreparedRecoveryWait("Native gallery attempt requires exact reconciliation") from None
    raise DurableRenderWait("Native gallery exact review package verified")
