"""Prepared committed families: bounded producer re-admission without restamping.

Only audited original job/parent/destination identities are enabled initially.
Never infer paid/render ownership from a Ready for Render label. All targets
must have original audio, exact fanout and canonical claim evidence; held
siblings stay outside the mutable scope. No new producer or budget reset.
"""
from render.fields import field, field_str, first_linked_id, parse_json_field
from render.concurrent_claim import claim_marker, snapshot, LEDGER, trial_enabled
from studio_produce.context import read_committed_fanout, load_request, load_parent, load_outputs, read_job
from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
from studio_produce.shared_render import reservation_only_render_candidate
from studio_produce.job import job_is_stale
from studio_produce.selected_photo_identity import needs_selected_photo_acceptance

WAIT_DETAIL = "Waiting for complete committed platform destination handoff"
LITTLE_TOKYO_REQUEST = "recUeYnYIXND2T7uu"
LITTLE_TOKYO_TARGET = "recT5B8R0r3CxTPTq"
LITTLE_TOKYO_DEFERRED = "recmyjHSI1tcZSVHW"
SCOPE = {
    # #4770 protected R3 49810628979 prepared only the Instagram destination.
    # The expired unapproved TikTok reservation is independently fenced below.
    LITTLE_TOKYO_REQUEST: ("spj-c40fa63aff10", "recNr0Y3Ek9Asz2vI",
        {LITTLE_TOKYO_TARGET: (12892,"Instagram","Reel")},
        {"recbR5zBN8nFH9krS","recSNLhF3JPdTIYKL","receF59EIzPjnG4I7","recLFZSpZn34YtgFc"}),
    # #4770 protected R3 49810628979: exact original prepared destination.
    # All five other original destinations retain their independent holds.
    "recXedpTCnqPb2tMv": ("spj-6d3c40da7e9f", "rec2OlTufD60stpRE",
        {"recdByGFn23l145Cv": (12911,"Facebook","Reel")},
        {"recJVaSJOGZcChcWZ","recgddxFxwagtJIB8","recZ7h6cHPXGrVQ2Z","reczYAqby0YHR0t6n","recpusiGAcfWCl2Pv"}),
    "recHhSHLkOSAR09e4": ("spj-c168c0e4096c", "recseVMQGPX01A1J2",
        {"recdKKRUpLGwHs8kH": (12942,"Facebook","Reel")},
        {"rec0aLm2zob5FBaME","recNyPcbSJCoxR6bS","recYD8Q6zxeCgxNIZ","recIy4iapYE4RluDL","recpG1CDeks14Hx1Z"}),
    "recflfnkoXRzanrIc": ("spj-de20a4b22fd3", "recdpHixnIdsmc0o0",
        {"rec9GpAjjAmLUtyzf": (12949,"Facebook","Reel")},
        {"reco09MwUbzCi3giz","recsSWdzE4hAgRG6q","recc8XeZnseuBvgTX","recL5JuBBfhAyG9oa","rechLmkCw7XKTUfkP"}),
    "recgEUFaGxwxHsRs4": ("spj-2471d2a047ef", "recug5lfPnuDnCq3e",
        {"recUhaSeUzK64B38d": (12987,"Instagram","Reel"),
         "recIl4kFGNnRmAaOp": (12988,"TikTok","Video Draft")},
        {"recyktwUFemvpaeoG","rec5GrEGR8woe7IsK"}),
}
HOLD = "Recovery fanout requires separate safety verification before publishing."
CLAREMONT_REQUEST="recMf10zctDgTG9EO"
CLAREMONT_JOB="spj-8bc9755a6816"
CLAREMONT_PARENT="recoen2Xxd22sbq6h"
CLAREMONT_TARGET="receMmWcDlHoD9OyN"
CLAREMONT_DONOR="recpjstxQEhwRPrPq"
CLAREMONT_SIBLINGS={"recNzxRWdKqs6sHlu":12895,"rec8FByKd8L1HTt0l":12896,"recNWxhGF67iEBe57":12897,"recPtqCZmTE99CvhS":12898,CLAREMONT_DONOR:12899}
CLAREMONT_FINGERPRINT="807354040507090ddd03422051cb704f0f10515fcbbd76fd3f99c9b8feaebd54"
CLAREMONT_SHA="ca0f1930141f3698a9a5f6b5337107d9062046988f3e35babd0e0b04ce7b1688"
CLAREMONT_URL="https://media.chicagoshining.com/studio/previews/story-voiceover/"+CLAREMONT_PARENT+"/"+CLAREMONT_FINGERPRINT+".mp3"

def claremont_scoped(request,job):
    return request.get("id")==CLAREMONT_REQUEST and job.get("job_id")==CLAREMONT_JOB

CLAREMONT_SELECTED_IDS=["recJFKVBGqCyaNyyg","reca5lObOaQTRhRsJ","recQVQOEF9BOCogEV","rec48cQTcrgidXIbi","recUh9V07EZDDgcr6","recYxGj0RDEoCeFhU","recSqvy8EC2OTeJaA","recIT6YGIs5ZhjVb0"]
CLAREMONT_SELECTION_REVISION="eb26baad-1290-4649-b716-858d3a5691a0"
CLAREMONT_PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"

def claremont_selected_identity(request,job):
    """Exact accepted versioned source; never treat a versioned job as legacy."""
    from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
    from studio_produce.selected_photo_render import request_render_identity
    if not claremont_scoped(request,job) or not needs_selected_photo_acceptance(request):
        return None
    try:
        identity=request_render_identity(request)
    except (SelectedPhotoJobConflict,KeyError,TypeError,ValueError):
        return None
    expected={"production_request_id":CLAREMONT_REQUEST,"production_job_id":CLAREMONT_JOB,
              "selection_revision":CLAREMONT_SELECTION_REVISION,"selected_ids":CLAREMONT_SELECTED_IDS,
              "content_profile_id":CLAREMONT_PROFILE}
    return identity if identity==expected else None

def _claremont_versioned_phase(row,identity,*,admission):
    from studio_produce.selected_photo_r4_launch import launch_claim,ADMISSION
    from studio_produce.selected_photo_render import render_receipt
    from render.selected_photo_harvest import exact_binding
    claim=launch_claim(row)
    if claim is None:
        return None
    if admission or not isinstance(claim,dict) or claim.get("identity")!=identity:
        return None
    snap=row.get("_selected_photo_output_snapshot") or {}
    props=snap.get("remotion_props") or {}
    marker=props.get(ADMISSION) or {}
    if (render_receipt(row)!=identity or not claim.get("claim_id")
            or marker.get("claim_id")!=claim["claim_id"]
            or claim.get("schema")!="studio.selected-photo.render-claim.1"):
        return None
    if claim.get("state")=="claimed" and not snap.get("remotion_job_id") and field_str(row,"Output_Status")=="In Production":
        return "reconcile"
    try:
        exact_binding(row,identity,field_str(row,"Remotion_Job_ID"),field_str(row,"Remotion_Status_URL"))
    except (ValueError,KeyError,TypeError):
        return None
    if (field_str(row,"Render_Status")=="Rendered" and field_str(row,"Output_Status")=="Ready for Review"
            and field_str(row,"Final_File_URL") and field_str(row,"Studio_Preview_URL")):
        return "done"
    if field_str(row,"Output_Status")=="In Production":
        return "harvest"
    return None

def _claremont_receipt(row):
    receipt=parse_json_field(field(row,"Studio_Story_Voiceover_Receipt_JSON"))
    return bool(isinstance(receipt,dict) and receipt.get("state")=="verified"
        and receipt.get("fingerprint")==CLAREMONT_FINGERPRINT and receipt.get("sha256")==CLAREMONT_SHA
        and receipt.get("url")==CLAREMONT_URL and receipt.get("seconds")==6.223
        and receipt.get("timeline_frames")==300 and receipt.get("provenance_version")==1
        and receipt.get("claim_token")=="3ce19099-df06-4ab1-93da-31f4dae2afcb")


def scoped_job(request, job):
    from studio_produce import queued_gallery_recovery as gallery, queued_brickell_recovery as brickell, queued_governors_recovery as governors
    if gallery.scoped_job(request,job) or brickell.scoped_job(request,job) or governors.scoped_job(request,job):
        return True
    if claremont_scoped(request,job):return True
    scope = SCOPE.get(request.get("id"))
    return bool(scope and job.get("job_id") == scope[0])

def holds_lifted(client, ctx):
    """True once none of the family is held; it then finishes normally.

    These scopes render one audited part and wait for the held rest. After the
    owner released the holds they waited forever (#5787). The ordinary route
    keeps every claim, narration and approval check. Families under a separate
    content correction (Claremont, Governors) keep their own route.
    """
    from studio_produce import queued_governors_recovery as governors
    request, job = ctx["request"], ctx.get("job") or {}
    if claremont_scoped(request,job) or governors.scoped_job(request,job) or job.get("step") not in {"render","stamp"}:
        return False
    def held(row):
        return (field(row,"Do_Not_Publish") is True or field_str(row,"Publish_Hold_Reason")
            or field_str(row,"Studio_Review_Hold_ID") or field_str(row,"Studio_Render_Review_Hold_ID")
            or field(row,"Studio_Render_Review_Hold_Active") is True)
    rows = ctx.get("outputs") or []
    if not rows or any(held(row) for row in rows):
        return False
    # A hold placed since the family was loaded still counts.
    return not any(held(client.get_record(PLATFORM_OUTPUTS_TABLE,row["id"])) for row in rows)

def _target_identity(row, parent, expected):
    number, platform, kind = expected
    return (field_str(row,"Output_ID")==str(number)
            and first_linked_id(field(row,"Content_Item"))==parent["id"]
            and field_str(row,"Platform")==platform
            and field_str(row,"Studio_Output_Type")==kind)

def _pristine(row, parent):
    selected = parse_json_field(field(row,"Selected_Assets_JSON"))
    clips = parse_json_field(field(row,"Render_Clip_List_JSON"))
    return bool(reservation_only_render_candidate(row)
        and field_str(row,"Asset_Selection_Status")=="Selected"
        and isinstance(selected,dict) and selected.get("selection_status")=="Selected"
        and selected.get("validation_status")=="Valid"
        and isinstance(clips,list) and clips
        and field_str(row,"Composition_ID")=="ChicagoShiningPhotoSequence"
        and field_str(row,"Voiceover_URL")==field_str(parent,"Voiceover_URL")
        and field_str(row,"Output_Caption")
        and not any(field_str(row,k) for k in (
            "Studio_Story_Voiceover_Receipt_JSON","Platform_Publish_Response",
            "Platform_Publish_Response_JSON","SM_Factory_Supabase_Approval_Receipt",
            "Studio_Selected_Photo_Render_Claim","Publish_Next_Retry_At"))
        and claim_marker(row) is None)


def prove_claremont(client,request,job,parent,outputs,*,admission=False,parity=read_committed_fanout,rest=None):
    """Original single Story; five completed siblings and paid donor are immutable."""
    from studio_produce.story_voiceover import needs_story_voiceover, story_seconds
    from studio_produce.selected_photo_render import source_receipt,current_render_identity
    from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
    from studio_produce.selected_photo_r4_launch import launch_claim
    identity=claremont_selected_identity(request,job)
    if (not identity or not claremont_scoped(request,job) or not parent or parent.get("id")!=CLAREMONT_PARENT
            or first_linked_id(field(request,"Promoted_Content_Item"))!=CLAREMONT_PARENT
            or job.get("step")!="render" or job.get("route")!="uploaded:photo_sequence"
            or job.get("paused") or job.get("error")
            or field_str(request,"Request_Status")!="Promoted" or field_str(request,"Test_Run_ID")
            or (admission and (not job_is_stale(job) or job.get("detail")!="Rendering 2/6"))
            or any(field_str(request,k)!="Ready" for k in ("Studio_Master_Asset_Status","Studio_Variant_Status","Studio_Output_Plan_Status"))):
        return None
    rows={x.get("id"):x for x in outputs}
    if len(outputs)!=6 or set(rows)!=set(CLAREMONT_SIBLINGS)|{CLAREMONT_TARGET}:return None
    for oid,num in CLAREMONT_SIBLINGS.items():
        row=rows[oid]
        if (source_receipt(row)!=identity or field_str(row,"Output_ID")!=str(num) or first_linked_id(field(row,"Content_Item"))!=CLAREMONT_PARENT
                or field_str(row,"Render_Status")!="Rendered"
                or field_str(row,"Output_Status") not in {"Ready for Review","Approved for Publishing","Published"}
                or not field_str(row,"Final_File_URL") or not field_str(row,"Studio_Preview_URL")):return None
    donor=rows[CLAREMONT_DONOR];row=rows[CLAREMONT_TARGET]
    if (not _claremont_receipt(donor) or field_str(donor,"Voiceover_URL")!=CLAREMONT_URL
            or not _target_identity(row,parent,(12900,"Instagram","Story"))
            or not needs_story_voiceover(row) or story_seconds(row)!=10
            or field_str(row,"Studio_Effective_Requested_Script")!=field_str(donor,"Studio_Effective_Requested_Script")
            or not field_str(row,"Studio_Effective_Requested_Script")
            or field(row,"Do_Not_Publish") is not False or field(row,"Auto_Publish_Enabled") is not False
            or not parity(client,request,parent,outputs)):return None
    try:
        if current_render_identity(client,row)!=identity:return None
    except (SelectedPhotoJobConflict,KeyError,TypeError,ValueError):
        return None
    selected=parse_json_field(field(row,"Selected_Assets_JSON")) or {}
    clips=parse_json_field(field(row,"Render_Clip_List_JSON")) or []
    planned=selected.get("selected_clips") or []
    if (selected.get("authority")!="studio_owner_uploaded_exact_source"
            or selected.get("production_request_record_id")!=CLAREMONT_REQUEST
            or selected.get("platform")!="Instagram" or selected.get("output_type")!="Story"
            or selected.get("selection_status")!="Selected"
            or len(planned)!=1 or len(clips)!=1 or planned[0].get("media_asset_record_id")!="recJFKVBGqCyaNyyg"
            or clips[0].get("mediaAssetRecordId")!="recJFKVBGqCyaNyyg"
            or planned[0].get("url")!=clips[0].get("url") or not clips[0].get("url")
            or clips[0].get("durationFrames")!=300
            or field_str(row,"Composition_ID")!="ChicagoShiningPhotoSequence"):return None
    if rest is None:
        from supabase_pipeline import _rest
        rest=lambda path:_rest(client._settings,path,"GET")
    claims=rest(LEDGER+"?output_id=eq.8171f47c-67d2-4fc2-8cdc-6810fe7b485a&select=claim_id,state,job_id,terminal_proof&limit=2")
    # Versioned R4 uses its own canonical claim and exact R5 finalization.
    # Never allow it to enter the unversioned ledger route or mix ownership.
    if not isinstance(claims,list) or claims or claim_marker(row) is not None:return None
    if launch_claim(row) is not None:
        if not _claremont_receipt(row) or field_str(row,"Voiceover_URL")!=CLAREMONT_URL:return None
        phase=_claremont_versioned_phase(row,identity,admission=admission)
        return {CLAREMONT_TARGET:phase} if phase else None
    if (not reservation_only_render_candidate(row)
            or any(field_str(row,k) for k in ("Scheduled_Post_Date","Publish_Next_Retry_At","SM_Factory_Supabase_Approval_Receipt",
                "Platform_Publish_Response","Platform_Publish_Response_JSON","Studio_Selected_Photo_Render_Claim"))):return None
    if _claremont_receipt(row) and field_str(row,"Voiceover_URL")==CLAREMONT_URL:
        return {CLAREMONT_TARGET:"ready"}
    if (not field_str(row,"Studio_Story_Voiceover_Receipt_JSON")
            and field_str(row,"Voiceover_URL")==field_str(parent,"Voiceover_URL")
            and field_str(row,"Voiceover_URL")):return {CLAREMONT_TARGET:"bind"}
    return None

def _little_tokyo_deferred(row,parent,rest):
    """An expired independent preapproval slot is not a hold or render grant."""
    from datetime import datetime, timezone
    if (not _target_identity(row,parent,(12893,"TikTok","Video Draft"))
            or field_str(row,"Output_Status")!="In Production"
            or field_str(row,"Render_Status") or field(row,"Do_Not_Publish") is not False
            or field(row,"Auto_Publish_Enabled") is True
            or field_str(row,"Review_Status") or field_str(row,"Publish_Status")!="Ready to Publish"
            or any(field_str(row,k) for k in (
                "Test_Run_ID","Remotion_Job_ID","Remotion_Status_URL","Render_Server_URL",
                "Final_File_URL","Studio_Preview_URL","Final_File_ID","Publish_Asset_URL",
                "Production_Approved_At","Studio_Scheduled_At","YouTube_Scheduled_Publish_At",
                "Published_At","Platform_Post_URL","Platform_Post_ID","Platform_Media_ID",
                "Publish_Hold_Reason","SM_Factory_Supabase_Approval_Receipt","Publish_Next_Retry_At",
                "Platform_Publish_Response","Platform_Publish_Response_JSON","Publish_Started_At",
                "Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At",
                "Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324",
                "Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID"))
            or field(row,"Studio_Render_Review_Hold_Active") is True
            or any(field_str(row,k) not in {"","0"} for k in ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count"))
            or claim_marker(row) is not None):
        return False
    try:
        slot=datetime.fromisoformat(field_str(row,"Scheduled_Post_Date").replace("Z","+00:00"))
        if slot != datetime(2026,12,15,6,1,tzinfo=timezone.utc) or slot>=datetime.now(timezone.utc):
            return False
    except (TypeError,ValueError):
        return False
    s=parse_json_field(field(row,"Selected_Assets_JSON"))
    if (not isinstance(s,dict) or s.get("production_request_record_id")!=LITTLE_TOKYO_REQUEST
            or s.get("production_request_output_record_id")!="rec4h9FOMKDnGtErk"
            or s.get("authority")!="studio_owner_uploaded_exact_source"
            or field_str(row,"Voiceover_URL")!=field_str(parent,"Voiceover_URL")):
        return False
    uuid=snapshot(row)["id"]
    if uuid!="20dc7cb5-ee2c-454b-b161-3676a74686fe":
        return False
    claims=rest(LEDGER+"?output_id=eq."+uuid+"&select=claim_id,state&limit=2")
    return isinstance(claims,list) and not claims


def prove_family(client, request, job, parent, outputs, *, admission=False,
                 parity=read_committed_fanout, rest=None):
    """Return per-target verified phase, or None on any unproven state.

    Initial admission requires zero prior claims for every target. Subsequent
    turns may reconcile/harvest only the original attached durable claim.
    """
    from studio_produce import queued_gallery_recovery as gallery, queued_brickell_recovery as brickell, queued_governors_recovery as governors
    if gallery.scoped_job(request,job):
        return gallery.prove_family(client,request,job,parent,outputs,admission=admission,parity=parity,rest=rest)
    if governors.scoped_job(request,job):
        return governors.prove_family(client,request,job,parent,outputs,admission=admission,parity=parity,rest=rest)
    if brickell.scoped_job(request,job):
        return brickell.prove_family(client,request,job,parent,outputs,admission=admission,parity=parity,rest=rest)
    if claremont_scoped(request,job):
        return prove_claremont(client,request,job,parent,outputs,admission=admission,parity=parity,rest=rest)
    scope = SCOPE.get(request.get("id"))
    if (not scope or not scoped_job(request,job) or not parent
            or parent.get("id")!=scope[1]
            or first_linked_id(field(request,"Promoted_Content_Item"))!=scope[1]
            or job.get("route")!="uploaded:photo_sequence"
            or job.get("step") not in {"stamp","render"}
            or job.get("paused") or job.get("error")
            or needs_selected_photo_acceptance(request)
            or field_str(request,"Request_Status")!="Promoted"
            or field_str(request,"Test_Run_ID")
            or any(field_str(request,k)!="Ready" for k in (
                "Studio_Master_Asset_Status","Studio_Variant_Status","Studio_Output_Plan_Status"))
            or not field_str(parent,"Voiceover_URL")
            or (admission and (job.get("step")!="stamp" or job.get("detail")!=WAIT_DETAIL or not job_is_stale(job)))):
        return None
    targets, held = scope[2:]
    by_id = {row.get("id"):row for row in outputs}
    deferred={LITTLE_TOKYO_DEFERRED} if request.get("id")==LITTLE_TOKYO_REQUEST else set()
    if len(by_id)!=len(outputs) or set(by_id)!=set(targets)|held|deferred:
        return None
    for oid in held:
        row = by_id[oid]
        if (first_linked_id(field(row,"Content_Item"))!=parent["id"]
                or field(row,"Do_Not_Publish") is not True
                or field(row,"Auto_Publish_Enabled") is not False
                or field_str(row,"Publish_Hold_Reason")!=HOLD
                or field_str(row,"Output_Status")!="In Production"
                or field_str(row,"Review_Status")!="Pending Review"
                or field_str(row,"Publish_Status")!="Not Ready"):
            return None
    if not parity(client,request,parent,outputs):
        return None
    if rest is None:
        from supabase_pipeline import _rest
        rest = lambda path: _rest(client._settings,path,"GET")
    if deferred and not _little_tokyo_deferred(by_id[LITTLE_TOKYO_DEFERRED],parent,rest):
        return None
    phases = {}
    for oid, expected in targets.items():
        row=by_id[oid]
        if not _target_identity(row,parent,expected):
            return None
        uuid=snapshot(row)["id"]
        claims=rest(LEDGER+"?output_id=eq."+uuid+"&select=claim_id,state,job_id,terminal_proof&limit=2")
        if not isinstance(claims,list) or len(claims)>1:
            return None
        marker=claim_marker(row)
        if not claims:
            if oid==LITTLE_TOKYO_TARGET:
                s=parse_json_field(field(row,"Selected_Assets_JSON")) or {}
                clips=parse_json_field(field(row,"Render_Clip_List_JSON")) or []
                if (uuid!="c46ad5f0-82ae-48a4-902e-c4b2a79ac172"
                        or s.get("production_request_record_id")!=LITTLE_TOKYO_REQUEST
                        or s.get("production_request_output_record_id")!="recMvhGY4v0YcLIyY"
                        or s.get("authority")!="studio_owner_uploaded_exact_source"
                        or not isinstance(clips,list) or len(clips)!=2
                        or not all(isinstance(c,dict) and c.get("url") and type(c.get("durationFrames")) is int and c["durationFrames"]>0 for c in clips)
                        or sum(c["durationFrames"] for c in clips)!=900):
                    return None
            if not _pristine(row,parent):
                return None
            phases[oid]="ready"
            continue
        if admission or job.get("step")=="stamp" or not marker:
            return None
        c=claims[0]
        if c.get("claim_id")!=marker.get("claim_id") or c.get("state")!=marker.get("state"):
            return None
        if field(row,"Do_Not_Publish") is not False or field_str(row,"Voiceover_URL")!=field_str(parent,"Voiceover_URL"):
            return None
        if (c.get("state")=="settled" and c.get("terminal_proof")
                and c.get("job_id") and c["job_id"]==field_str(row,"Remotion_Job_ID")
                and field_str(row,"Render_Status")=="Rendered"
                and field_str(row,"Output_Status") in {"Ready for Review","Approved for Publishing","Published"}
                and field_str(row,"Final_File_URL") and field_str(row,"Studio_Preview_URL")):
            phases[oid]="done"
        elif (c.get("state")=="claimed" and not c.get("job_id")
                and not field_str(row,"Remotion_Job_ID")
                and field_str(row,"Output_Status")=="In Production"):
            phases[oid]="reconcile"
        elif (c.get("state")=="attached" and c.get("job_id")
                and c["job_id"]==field_str(row,"Remotion_Job_ID")
                and field_str(row,"Output_Status")=="In Production"):
            phases[oid]="harvest"
        else:
            return None
    return phases

def fresh_proof(client, ctx, *, admission=False):
    """Point-read current request, original parent and all committed outputs."""
    request=load_request(client,ctx["request"]["id"])
    job=read_job(request)
    if (request.get("id")!=ctx["request"]["id"] or job.get("job_id")!=ctx["job"].get("job_id")
            or job.get("step")!=ctx["job"].get("step")):
        return None
    parent=load_parent(client,request)
    outputs=load_outputs(client,request["id"],parent) if parent else []
    if not all(row.get("id") for row in outputs):
        return None
    outputs=[client.get_record(PLATFORM_OUTPUTS_TABLE,row["id"]) for row in outputs]
    return prove_family(client,request,job,parent,outputs,admission=admission)

def advance_render(client,ctx):
    """One bounded ordinary stage action; no held writes or unkeyed launch."""
    from studio_produce import queued_gallery_recovery as gallery, queued_governors_recovery as governors
    if governors.scoped_job(ctx["request"],ctx.get("job") or {}):
        return governors.advance_render(client,ctx)
    if gallery.scoped_job(ctx["request"],ctx.get("job") or {}):
        return gallery.advance_render(client,ctx)
    from studio_produce.steps import DurableRenderWait, PreparedRecoveryWait
    from t1.processor import process_one as timing
    from r4.processor import process_one as render
    from r5.processor import process_one as harvest
    lease=ctx.get("producer_lease_valid")
    if not lease or not lease() or not trial_enabled():
        raise PreparedRecoveryWait("Prepared family waiting for durable producer/render authority")
    phases=fresh_proof(client,ctx)
    if not phases:
        raise PreparedRecoveryWait("Prepared family authority changed; reconciliation required")
    if all(phase=="done" for phase in phases.values()):
        if claremont_scoped(ctx["request"],ctx["job"]):
            return "done"
        if ctx["request"].get("id")==LITTLE_TOKYO_REQUEST:
            raise PreparedRecoveryWait("Prepared destination complete; independent expired reservation remains fenced")
        # Do not claim the held siblings completed or remove their holds.
        raise PreparedRecoveryWait("Prepared unheld cohort complete; held siblings preserved")
    # Resolve outstanding original claims before starting the next target.
    order={"harvest":0,"reconcile":1,"bind":2,"ready":3,"done":4}
    oid,phase=min(phases.items(),key=lambda item:order[item[1]])
    if not lease():
        raise PreparedRecoveryWait("Prepared family producer lease changed")
    if phase=="bind":
        from studio_produce.story_voiceover import ensure_story_voiceover
        if oid!=CLAREMONT_TARGET or not claremont_scoped(ctx["request"],ctx["job"]):
            raise PreparedRecoveryWait("Cached Story authority changed")
        request=load_request(client,CLAREMONT_REQUEST)
        parent=load_parent(client,request)
        row=client.get_record(PLATFORM_OUTPUTS_TABLE,oid)
        if not lease() or (fresh_proof(client,ctx) or {}).get(oid)!="bind":
            raise PreparedRecoveryWait("Cached Story binding authority changed")
        ensure_story_voiceover(client,row,parent,allow_generate=False)
        if (fresh_proof(client,ctx) or {}).get(oid)!="ready":
            raise PreparedRecoveryWait("Cached Story binding unconfirmed")
        raise DurableRenderWait("Original cached Story narration bound; ordinary timing pending")
    if phase=="harvest":
        harvest(output_record_id=oid)
    elif phase=="reconcile":
        render(output_record_id=oid)
    else:
        row=client.get_record(PLATFORM_OUTPUTS_TABLE,oid)
        if oid==LITTLE_TOKYO_TARGET and field_str(row,"Render_Status")=="Waiting in Render Queue":
            # Same ordinary queued-to-timing transition as step_render. The
            # current original producer lease and repeated zero-claim proof
            # are required; the active-claim DB fence remains authoritative.
            if not lease() or (fresh_proof(client,ctx) or {}).get(oid)!="ready":
                raise PreparedRecoveryWait("Prepared queue authority changed")
            client.update_record(PLATFORM_OUTPUTS_TABLE,oid,{"Render_Status":"Ready for Render"},typecast=True)
            row=client.get_record(PLATFORM_OUTPUTS_TABLE,oid)
            if not lease() or (fresh_proof(client,ctx) or {}).get(oid)!="ready":
                raise PreparedRecoveryWait("Prepared queue transition unconfirmed")
        if field_str(row,"Render_Status")!="Ready for Render" and not (oid==CLAREMONT_TARGET and field_str(row,"Render_Status")=="Waiting in Render Queue"):
            raise PreparedRecoveryWait("Prepared family waiting for Ready for Render")
        if field_str(row,"Timing_Status") not in {"Ready","Skipped"}:
            timing(output_record_id=oid)
        if not lease() or not trial_enabled() or (fresh_proof(client,ctx) or {}).get(oid)!="ready":
            raise PreparedRecoveryWait("Prepared family final admission proof changed")
        row=client.get_record(PLATFORM_OUTPUTS_TABLE,oid)
        if field_str(row,"Timing_Status") not in {"Ready","Skipped"}:
            raise PreparedRecoveryWait("Prepared family waiting for verified timing")
        result=render(output_record_id=oid) or {}
        if not result.get("processed") and result.get("reason")!="waiting_for_remotion_slot":
            raise PreparedRecoveryWait("Prepared family ordinary render admission deferred")
    # Existing durable downstream budget/lease release; never loop R4 inline.
    raise DurableRenderWait("Prepared family awaiting ordinary render/harvest receipt")
