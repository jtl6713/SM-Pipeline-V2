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
SCOPE = {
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

def scoped_job(request, job):
    from studio_produce import queued_gallery_recovery as gallery, queued_brickell_recovery as brickell, queued_governors_recovery as governors
    if gallery.scoped_job(request,job) or brickell.scoped_job(request,job) or governors.scoped_job(request,job):
        return True
    scope = SCOPE.get(request.get("id"))
    return bool(scope and job.get("job_id") == scope[0])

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
    if len(by_id)!=len(outputs) or set(by_id)!=set(targets)|held:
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
        # Do not claim the held siblings completed or remove their holds.
        raise PreparedRecoveryWait("Prepared unheld cohort complete; held siblings preserved")
    # Resolve outstanding original claims before starting the next target.
    order={"harvest":0,"reconcile":1,"ready":2,"done":3}
    oid,phase=min(phases.items(),key=lambda item:order[item[1]])
    if not lease():
        raise PreparedRecoveryWait("Prepared family producer lease changed")
    if phase=="harvest":
        harvest(output_record_id=oid)
    elif phase=="reconcile":
        render(output_record_id=oid)
    else:
        row=client.get_record(PLATFORM_OUTPUTS_TABLE,oid)
        if field_str(row,"Render_Status")!="Ready for Render":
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
