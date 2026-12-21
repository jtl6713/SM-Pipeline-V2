"""Exact original Brickell render continuation; ordinary producer and claim ledger.

No new queue, forced resume, shared artifact adoption, restamp, TTS or hold
release. The old external intent remains immutable. The normal R4 claim CAS
and R5 terminal receipt remain the only media authority.
"""
import json
import os
import stat
from datetime import datetime
from pathlib import Path
from render.fields import field_str
from studio_produce.context import read_committed_fanout
from studio_produce.job import job_is_stale
from studio_produce.selected_photo_identity import needs_selected_photo_acceptance

ROOT=Path(__file__).resolve().parents[1]
REQUEST="recKcZPfzzKG8iw92"
JOB="spj-34eb24df05c1"
PARENT="rechaknRQ5pojxelb"
PARENT_UUID="45f8af46-964d-42d9-a801-3488bd08f9bb"
REQUEST_UUID="661b0503-d593-4338-8172-5b84eb980b78"
TARGET="rec3eGAQQbjKTb80W"
GROUP=PARENT_UUID+"|e62f8b57cd025a6e6528f73743da219c9476cad50ca08936b6a7a5ffd5557e16|9:16"
HELD="recyhJOvyunoiQdT5"
SOURCE="reciRmbRz7NDhy2QM"
PREVIOUS="recJnqY2m0hdas5PJ"
SCOPE={
 SOURCE:(12920,"996c0ae9-64b5-4572-826a-a1400b702fc9","recxrB4LWEPp5BbWI","46b8683b-93ca-45de-a1c8-84d7cdb28f25"),
 HELD:(12921,"07bf0042-c018-44bc-94bf-a8a7b061cd8d","rec4mKWC61PfREIPf",None),
 PREVIOUS:(12990,"44631a2d-265a-4438-866f-12de12489534","recRRNGZTf3o9vSC2","19c826c0-e2b3-4773-8063-42c97aae1f17"),
 TARGET:(12991,"f1968de6-24b9-4ab8-8a71-879661bef1af","recIBparv0UUoyeTy",None),
 "recL2Qptmmr9ZJboj":(12992,"7ab5b0ef-dc30-4927-912f-98e7295c7d52","rec2Hk0dunQwnd6XB","bcae042a-d9a7-40c8-9778-897cd2ed03d5"),
 "recmlfxTkLAHiEwKR":(12993,"13c00f8d-3376-4523-9f1e-885d339012d7","recBrJtILRWvyH8DY","e66d4e70-09b4-479d-9fe2-c28fcce7fa44"),
}
HOLD="Recovery fanout requires separate safety verification before publishing."
FENCES=("test_run_id","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_asset_url","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source")
BAG_FENCES=("Platform_Post_ID","Platform_Media_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At","YouTube_Video_ID","YouTube_Upload_ID","Publish_Attempt_Count","Studio_Publish_Dispatch_Count","Studio_Render_Review_Hold_Active","Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324","SM_Factory_Supabase_Approval_Receipt")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def instant(value):
    t=datetime.fromisoformat(str(value).replace("Z","+00:00"))
    need(t.tzinfo is not None,"unverified_time")
    return t
def scoped_job(request,job):
    return request.get("id")==REQUEST and job.get("job_id")==JOB
def original_intent():
    path=ROOT/"issue4632-brickell-r4-12991-once.json"
    st=path.lstat()
    need(stat.S_ISREG(st.st_mode) and not path.is_symlink() and st.st_nlink==1 and 0<st.st_size<=1024,"original_intent_unverified")
    with path.open("rb") as f:data=f.read(1025)
    need(len(data)<=1024,"original_intent_unverified")
    m=json.loads(data)
    need(isinstance(m,dict) and set(m)=={"output","at"} and m["output"]==12991
        and instant("2026-12-15T20:06:55Z")<=instant(m["at"])<=instant("2026-12-15T20:07:13Z"),"original_intent_identity")
    return data
def ready_phase(row,claims,active):
    original_intent()
    need(not os.path.lexists(ROOT/"issue4632-brickell-r4-12991-cleared-group-once.json"),"external_continuation_ambiguous")
    bag=row.get("error_messages") or {}
    need(not claims and active==[] and instant(row.get("updated_at"))==instant("2026-12-14T14:36:55.556Z")
        and row.get("render_status")=="Ready for Render" and row.get("output_status")=="In Production"
        and row.get("review_status") in (None,"") and row.get("publish_status")=="Not Ready"
        and row.get("auto_publish_enabled") is False and row.get("do_not_publish") is False
        and not any(row.get(k) for k in FENCES+("remotion_job_id","remotion_props","final_file_url","studio_preview_url"))
        and not any(bag.get(k) not in (None,"",0,False,"0","false","null") for k in BAG_FENCES+("Studio_R4_Render_Claim_4403","Remotion_Status_URL","Remotion_Error_Message")),"original_ready_fence")
    return {TARGET:"ready"}
def one(read,path):
    rows=read(path)
    need(isinstance(rows,list) and len(rows)==1,"identity_unverified")
    return rows[0]
def prove_family(client,request,job,parent,outputs,*,admission=False,parity=read_committed_fanout,rest=None):
    if (not scoped_job(request,job) or not parent or parent.get("id")!=PARENT
            or job.get("route")!="uploaded:photo_sequence" or job.get("step")!="render"
            or job.get("paused") or job.get("error") or needs_selected_photo_acceptance(request)
            or field_str(request,"Test_Run_ID") or (admission and (not job_is_stale(job)
                or job.get("detail")!="Rendering 3/6 (shared_render_checkpoint_deferred)"))):
        return None
    by_id={x.get("id"):x for x in outputs}
    if set(by_id)!=set(SCOPE) or len(by_id)!=len(outputs) or not parity(client,request,parent,outputs):
        return None
    if rest is None:
        from supabase_pipeline import _rest
        rest=lambda path:_rest(client._settings,path,"GET")
    try:
        p=one(rest,"content_items?id=eq."+PARENT_UUID+"&select=*&limit=2")
        r=one(rest,"production_requests?id=eq."+REQUEST_UUID+"&select=*&limit=2")
        j=r.get("production_job") or {}
        need(p.get("id")==PARENT_UUID and p.get("airtable_record_id")==PARENT and p.get("production_request_id")==REQUEST_UUID
            and r.get("airtable_record_id")==REQUEST and r.get("promoted_content_item_id")==PARENT_UUID
            and r.get("request_status")=="Promoted" and all(r.get(k)=="Ready" for k in ("master_asset_status","variant_status","output_plan_status"))
            and j.get("job_id")==JOB and j.get("step")=="render" and not j.get("paused") and not j.get("error"),"family_changed")
        rows={};ledgers={}
        for rid,(number,oid,dest,claim_id) in SCOPE.items():
            o=one(rest,"platform_outputs?id=eq."+oid+"&select=*&limit=2")
            l=one(rest,"production_request_outputs?platform_output_id=eq."+oid+"&select=*&limit=2")
            need((o.get("id"),o.get("airtable_record_id"),o.get("output_number"),o.get("content_item_id"),o.get("content_profile_id"))==(oid,rid,number,PARENT_UUID,p.get("content_profile_id"))
                and l.get("airtable_record_id")==dest and l.get("platform_output_id")==oid and l.get("production_request_id")==REQUEST_UUID and l.get("content_item_id")==PARENT_UUID and l.get("enabled") is True,"destination_changed")
            c=rest("studio_render_claims_4403?output_id=eq."+oid+"&select=*&limit=2")
            need(isinstance(c,list) and len(c)<=1,"claim_inventory")
            if rid==HELD:
                need(o.get("do_not_publish") is True and o.get("auto_publish_enabled") is False
                     and o.get("publish_hold_reason")==HOLD and o.get("publish_hold_source")=="pipeline"
                     and o.get("output_status")=="In Production" and o.get("publish_status")=="Not Ready"
                     and c==[],"held_sibling_changed")
            elif rid!=TARGET:
                need(o.get("do_not_publish") is False and o.get("output_status") in ("Approved for Publishing","Published")
                    and o.get("render_status")=="Rendered" and o.get("final_file_url") and o.get("studio_preview_url")
                    and (o.get("error_messages") or {}).get("SM_Factory_Supabase_Approval_Receipt")
                    and len(c)==1 and c[0].get("claim_id")==claim_id and c[0].get("output_id")==oid
                    and c[0].get("state")=="settled" and c[0].get("job_id")==o.get("remotion_job_id")
                    and (c[0].get("terminal_proof") or {}).get("status")=="completed"
                    and (c[0].get("qa_receipt") or {}).get("status")=="technical_verified","approved_sibling_unverified")
            else:
                need(o.get("platform")=="YouTube" and o.get("studio_output_type")=="Short"
                    and o.get("aspect_ratio")==l.get("aspect_ratio")=="9:16" and l.get("platform")=="YouTube","target_route_changed")
            rows[rid]=o;ledgers[rid]=c
        o=rows[TARGET];src=rows[SOURCE];b=o.get("error_messages") or {};sb=src.get("error_messages") or {};s=o.get("selected_assets") or {}
        need(ledgers[PREVIOUS][0].get("group_key")==GROUP,"previous_group_changed")
        need(o.get("output_caption") and o["output_caption"]==src.get("output_caption")
            and isinstance(o.get("render_clip_list"),list) and len(o["render_clip_list"])==4 and o["render_clip_list"]==src.get("render_clip_list")
            and s.get("authority")=="studio_owner_uploaded_exact_source" and s.get("production_request_record_id")==REQUEST
            and s.get("selection_status")=="Selected" and b.get("Asset_Selection_Status")=="Selected"
            and b.get("Composition_ID")=="ChicagoShiningPhotoSequence" and b.get("Timing_Status")==sb.get("Timing_Status")=="Skipped"
            and str(b.get("Render_Total_Frames"))=="900" and b.get("Voiceover_URL")
            and b["Voiceover_URL"]==sb.get("Voiceover_URL")== (p.get("extras") or {}).get("Voiceover_URL")
            and b.get("Music_URL")==sb.get("Music_URL"),"original_package_changed")
        claims=ledgers[TARGET]
        if not claims:
            from urllib.parse import quote
            active=rest("studio_render_claims_4403?group_key=eq."+quote(GROUP,safe="")+"&state=in.(claimed,attached)&select=claim_id,state&limit=2")
            return ready_phase(o,claims,active)
        if admission:return None
        c=claims[0];marker=b.get("Studio_R4_Render_Claim_4403")
        need(isinstance(marker,dict) and c.get("claim_id")==marker.get("claim_id") and c.get("state")==marker.get("state")
            and c.get("output_id")==SCOPE[TARGET][1] and o.get("do_not_publish") is False,"claim_identity_changed")
        if c.get("state")=="settled" and (c.get("terminal_proof") or {}).get("status")=="completed" and c.get("job_id")==o.get("remotion_job_id") and o.get("render_status")=="Rendered" and o.get("output_status") in ("Ready for Review","Approved for Publishing","Published") and o.get("final_file_url") and o.get("studio_preview_url"):
            return {TARGET:"done"}
        need(o.get("output_status")=="In Production" and o.get("auto_publish_enabled") is False and not any(o.get(k) for k in FENCES) and not any(b.get(k) not in (None,"",0,False,"0","false","null") for k in BAG_FENCES),"claimed_target_fence")
        if c.get("state")=="claimed" and not c.get("job_id") and not o.get("remotion_job_id"):
            return {TARGET:"reconcile"}
        if c.get("state")=="attached" and c.get("job_id") and c["job_id"]==o.get("remotion_job_id"):
            return {TARGET:"harvest"}
        return None
    except (RuntimeError,KeyError,TypeError,ValueError,OSError):
        return None
