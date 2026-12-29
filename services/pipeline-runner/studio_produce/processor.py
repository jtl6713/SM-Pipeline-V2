from __future__ import annotations

import logging
import random
import threading
import time
from typing import Any

from airtable.client import AirtableClient
from studio_produce.constants import STEP_LABELS, TERMINAL_STEPS
from studio_produce import workload_governor as governor
from studio_produce import global_coordinator
from studio_produce.context import load_outputs, load_parent, load_request, load_slides, read_job, write_job, write_job_if_changed
from studio_produce.job import derive_route, is_finished_route, job_is_stale, job_is_terminal, new_job, next_step, utc_now, with_step
from studio_produce.selected_photo_identity import (
    SelectedPhotoJobConflict, bind_selected_photo_job, verify_selected_photo_job,
    same_selected_photo_attempt, verify_selected_photo_acceptance,
    needs_selected_photo_acceptance,
)
from studio_produce.selected_photo_recovery import (
    blocked_selected_photo_job, selected_photo_resume_reason, prepare_selected_photo_resume,
)
from studio_produce.steps import STEP_HANDLERS, DurableFanoutWait, DurableRenderWait, StoryReconciliationWait, PreparedRecoveryWait, StepBlocked, StepWait, pick_resume_step, render_progress_detail
from vibe_cut import is_vibe_cut_notes

logger = logging.getLogger("pipeline-runner.studio-produce")

_RUNNING: set[str] = set()
_LOCK = threading.Lock()
MAX_WALL_SECONDS = 12 * 60
MAX_LOOPS = 200
MAX_ATTEMPTS = 24
WAIT_BACKOFF_SECONDS = (5, 15, 30, 60)


def wait_interval(streak: int, *, jitter: float | None = None) -> float:
    """Bounded adaptive delay with 0-10 percent stagger across simultaneous jobs."""
    base = WAIT_BACKOFF_SECONDS[min(max(1, streak) - 1, len(WAIT_BACKOFF_SECONDS) - 1)]
    spread = random.uniform(0, 0.10) if jitter is None else max(0.0, min(0.10, jitter))
    return base * (1.0 + spread)



def _write_owned_job(client, request, job):
    if needs_selected_photo_acceptance(request):
        return write_job(client, request["id"], job, expected_request=request)
    return write_job(client, request["id"], job)


def _write_owned_job_if_changed(client, request, previous, desired):
    if needs_selected_photo_acceptance(request):
        return write_job_if_changed(client, request["id"], previous, desired, expected_request=request)
    return write_job_if_changed(client, request["id"], previous, desired)


def corrected_story_job_candidate(request, job, parent, outputs, client=None):
    """One bounded re-admission for corrected Story-only work.

    Completed siblings stay read-only. Paid failures require an exact durable
    recovery receipt before admission; the existing cached-only render guard
    still verifies bytes, voice, duration, holds and output revision.
    """
    from render.fields import field_str, field, first_linked_id
    from studio_produce.story_voiceover import (
        STORY_MISSING_SENTENCE, STORY_CACHE_ERRORS, story_sentence_recovery_candidate,
        matching_story_claims, story_text_for_output, story_seconds, fingerprint, RECEIPT,
    )
    from studio_produce.shared_render import reservation_only_render_candidate

    if (not parent or not parent.get("id") or not outputs
            or not job.get("job_id") or job.get("step") != "render"
            or job.get("paused") or job.get("error") or not job_is_stale(job)
            or field_str(request,"Request_Status") != "Promoted"
            or field_str(request,"Test_Run_ID")
            or len({row.get("id") for row in outputs}) != len(outputs)):
        return False
    unfinished = []
    paid = []
    for row in outputs:
        if not row.get("id") or first_linked_id(field(row,"Content_Item")) != parent["id"]:
            return False
        if (field_str(row,"Render_Status") == "Rendered"
                and field_str(row,"Output_Status") in {"Ready for Review","Approved for Publishing","Published"}
                and field_str(row,"Final_File_URL") and field_str(row,"Studio_Preview_URL")):
            continue
        err=field_str(row,"Remotion_Error_Message")
        cached=err in STORY_CACHE_ERRORS
        if ((err!=STORY_MISSING_SENTENCE and not cached)
                or not story_sentence_recovery_candidate(row,parent,cached_only=cached)):
            return False
        candidate = {**row,"fields":{**row.get("fields",{}),"Render_Status":"Ready for Render"}}
        if not reservation_only_render_candidate(candidate, allow_unscheduled_story_recovery=cached):
            return False
        unfinished.append(row)
        if cached:
            paid.append(row)
    if paid:
        # Do not mix a previously paid recovery with a new synthesis.
        if client is None or len(paid)!=len(unfinished):
            return False
        from p2.elevenlabs_client import resolve_content_voice_id
        from studio_produce.story_generation_claim import load_receipted_story_recovery, verified_cached_provenance
        from render.fields import parse_json_field
        try:
            voice=resolve_content_voice_id(parent,client=client)
            for row in paid:
                text=story_text_for_output(row,parent)
                cap=story_seconds(row)
                digest=fingerprint(parent["id"],voice,text,cap)
                url=f"https://media.chicagoshining.com/studio/previews/story-voiceover/{parent['id']}/{digest}.mp3"
                claims=matching_story_claims(client,parent,row["id"],digest,url)
                known={c["sha256"] for c in claims if c.get("sha256")}
                if known:
                    if len(known)!=1 or not verified_cached_provenance(client,parent,claims,
                        voice_id=voice,text=text,frames=round(cap*30),fingerprint=digest,audio_sha256=next(iter(known))):
                        return False
                    continue
                durable=load_receipted_story_recovery(client,parent,claims,voice_id=voice,text=text,
                    frames=round(cap*30),fingerprint=digest)
                owner=next((r for r in paid if r["id"]==durable.identity["output_record_id"]),None)
                if (owner is None or (parse_json_field(field(owner,RECEIPT)) or {})!=claims[0]
                        or story_text_for_output(owner,parent)!=text or story_seconds(owner)!=cap):
                    return False
        except Exception:
            # An incomplete or unavailable receipt is not recovery authority.
            return False
    return bool(unfinished)


# One release-specific replay of the four exhausted jobs diagnosed in #3094.
# The normal governed resume path retains job identity and retry history.
SEED_MIRROR_RECOVERY_4386 = {
    "recmUR0lU9XleGpVr": ("spj-ba9deb959f23", "rec8Xt0TsQ5Jzoygw", "recSpBBGpCzGeERcP"),
    "recaXpL3eQKuzcpqh": ("spj-1f1689873c19", "reccUuDpdM0MTq81Y", "recEN0QRUrTdLAd6y"),
    "recKpFezNn1iYQRES": ("spj-30cdc16e3938", "recZKRmouIEq2zftN", "recefjAsjiLS874DD"),
    "recwtqi8H2qbd4nV7": ("spj-479da8579df1", "recCN8epXGAGfWaPy", "recGj6WeOE3DEo4yo"),
}
SEED_MIRROR_OLD_ERROR = "Outputs are stamped but none are eligible for R3/R4/letter"


def seed_mirror_recovery_scope(request, job):
    scope = SEED_MIRROR_RECOVERY_4386.get(request.get("id"))
    return (scope if scope and job.get("job_id") == scope[0]
            and job.get("step") == "escalated"
            and job.get("error") == SEED_MIRROR_OLD_ERROR
            and not (job.get("heal") or {}).get("youtube_seed_recovery_4386_at")
            else None)


def seed_mirror_recovery_candidate(request, job, parent, outputs):
    from render.fields import field, field_str, first_linked_id
    from studio_produce.shared_render import reservation_only_render_candidate
    scope = seed_mirror_recovery_scope(request, job)
    if (not scope or job.get("paused") or needs_selected_photo_acceptance(request)
            or job.get("route") != "uploaded:photo_sequence"
            or field_str(request, "Request_Status") != "Promoted"
            or field_str(request, "Test_Run_ID")
            or field_str(request, "Studio_Master_Asset_Status") != "Ready"
            or field_str(request, "Studio_Variant_Status") != "Ready"
            or field_str(request, "Studio_Output_Plan_Status") != "Ready"
            or not parent or parent.get("id") != scope[1]
            or first_linked_id(field(request, "Promoted_Content_Item")) != scope[1]
            or len(outputs) != 6 or len({row.get("id") for row in outputs}) != 6):
        return False
    target = None
    for row in outputs:
        if first_linked_id(field(row, "Content_Item")) != scope[1]:
            return False
        if row.get("id") == scope[2]:
            target = row
        elif (field_str(row, "Render_Status") != "Rendered"
                or field_str(row, "Output_Status") not in {"Ready for Review", "Approved for Publishing", "Published"}
                or not field_str(row, "Final_File_URL")
                or not field_str(row, "Studio_Preview_URL")):
            return False
    return bool(target and field_str(target, "Platform") == "YouTube"
                and field_str(target, "Studio_Output_Type") == "Short"
                and field_str(target, "YouTube_Scheduled_Publish_At")
                and reservation_only_render_candidate(target))


def reconcile_idle_parked_family(request_id: str) -> str:
    """Existing bounded stamp or corrected-Story admission, without enqueue fallback.

    The idle dispatcher may inspect only an already parked logical job.
    A refusal or concurrent state change never creates a new producer job.
    """
    if (not governor.enabled() or governor.recovery_read_only_active()
            or governor.admission_paused() or governor.circuit_open()
            or governor.maintenance_requested()
            or governor.producer_queue_state(request_id) != "paused"):
        return "not_eligible"
    from studio_produce.parked_stamp_recovery import SCOPE, ordinary_committed_stamp_candidate
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from supabase_pipeline import studio_write_source
    if request_id in SCOPE:
        return "special_scope_requires_existing_path"
    client = AirtableClient()
    if studio_write_source(client._settings) != "supabase":
        return "canonical_authority_unavailable"
    request = load_request(client, request_id)
    job = read_job(request)
    # Completed approved families must not repeat narration, rendering or publication.
    # Use the existing idle governor lane and exact saved-plan proof only.
    from studio_produce import parked_completed_recovery as completed
    if completed.allowed_job(job):
        settlement = completed.reconcile(client, request_id, request)
        if settlement != "not_completed":
            return settlement
    from studio_produce import prepared_parked_recovery as prepared
    versioned=needs_selected_photo_acceptance(request)
    if (request.get("id") != request_id
            or (versioned and not prepared.claremont_selected_identity(request,job))
            or job.get("step") not in {"stamp", "render"} or not job.get("job_id")
            or job.get("paused") or job.get("error") or not job_is_stale(job)):
        return "not_ordinary_parked_checkpoint"
    parent = load_parent(client, request)
    outputs = load_outputs(client, request_id, parent, True) if parent else []
    from studio_produce import prepared_parked_recovery as prepared
    prepared_scope = prepared.scoped_job(request,job)
    from studio_produce import wabash_native_recovery as wabash
    wabash_scope = wabash.scoped_job(request,job)
    if not outputs or not all(row.get("id") for row in outputs):
        return "family_incomplete"
    stamp = job["step"] == "stamp"
    if prepared_scope:
        candidate = bool(prepared.prove_family(client,request,job,parent,outputs,admission=True))
    elif wabash_scope and stamp:
        candidate = wabash.candidate(client,request,job,parent,outputs)
    elif stamp:
        candidate = ordinary_committed_stamp_candidate(client, request, job, parent, outputs)
    else:
        # Same existing watchdog admission predicate; no generic replay of
        # durable claims, no new retry budget, no forced resume or new producer.
        candidate = corrected_story_job_candidate(request, job, parent, outputs, client)
    if not candidate:
        return "canonical_candidate_refused"
    # Do not permit a new logical job to inherit the old admission proof.
    latest = load_request(client, request_id)
    if (latest.get("id") != request_id or read_job(latest) != job
            or latest.get("fields") != request.get("fields")):
        return "request_changed"
    # Recheck render authority, including original paid-recovery ownership,
    # after the potentially slow first preflight. A stale view must not rearm.
    fresh_parent = load_parent(client, latest)
    fresh_outputs = load_outputs(client, request_id, fresh_parent, True) if fresh_parent else []
    if (not fresh_parent or fresh_parent != parent
            or not all(row.get("id") for row in fresh_outputs)
            or {row["id"] for row in fresh_outputs} != {row["id"] for row in outputs}
            or len(fresh_outputs) != len(outputs)):
        return "family_changed"
    if ({row["id"]: row for row in fresh_outputs} != {row["id"]: row for row in outputs}
            or not (prepared.prove_family(client,latest,job,fresh_parent,fresh_outputs,admission=True)
                    if prepared_scope else wabash.candidate(client,latest,job,fresh_parent,fresh_outputs)
                    if wabash_scope else ordinary_committed_stamp_candidate(client,latest,job,fresh_parent,fresh_outputs)
                    if stamp else corrected_story_job_candidate(latest, job, fresh_parent, fresh_outputs, client))):
        return "family_changed"
    final_request = load_request(client, request_id)
    if (final_request.get("id") != request_id or read_job(final_request) != job
            or final_request.get("fields") != latest.get("fields")):
        return "request_changed"
    if prepared_scope and not stamp:
        from studio_produce import queued_gallery_recovery as gallery
        if gallery.scoped_job(request,job):
            return governor.rearm_parked_story_job(request_id,job["job_id"],gallery_cover_reconciliation=True)
    if prepared_scope and not stamp:
        from studio_produce import queued_brickell_recovery as brickell, queued_governors_recovery as governors
        if governors.scoped_job(request,job):
            revision=governors.admission_revision(job)
            if revision is None:
                return "canonical_candidate_refused"
            return governor.rearm_parked_story_job(request_id,job["job_id"],committed_render=True,source_revision=revision)
        if brickell.scoped_job(request,job) or prepared.claremont_scoped(request,job):
            return governor.rearm_parked_story_job(request_id,job["job_id"],committed_render=True)
    return governor.rearm_parked_story_job(request_id, job["job_id"], committed_stamp=stamp)


def start_job(
    production_request_record_id: str, *, resume: bool = False, _governed_prepare: bool = False,
) -> dict[str, Any]:
    request_id = str(production_request_record_id or "").strip()
    if not request_id.startswith("rec"):
        raise ValueError("production_request_record_id is required")
    if governor.enabled() and not _governed_prepare:
        # No canonical write is permitted before the durable producer claim.
        # This read-only preflight preserves the existing terminal rejection.
        governor.database_path()
        if governor.circuit_open():
            created = _launch(request_id, resume=resume)
            return {
                "accepted": True, "already_running": not created,
                "queued": True, "deferred_due_to_database_circuit": True,
                "job": {}, "production_request_record_id": request_id,
            }
        client = AirtableClient()
        request = load_request(client, request_id)
        job = read_job(request)
        if needs_selected_photo_acceptance(request):
            verify_selected_photo_acceptance(request)
            reason = selected_photo_resume_reason(job, resume=resume)
            if reason:
                return {"accepted": False, "reason": reason, "job": job, "production_request_record_id": request_id}
        fields = request.get("fields") or {}
        notes = " ".join(str(fields.get(name) or "") for name in (
            "Production_Notes", "Production_Request_Notes",
            "Production_Config_Notes", "Output_Notes",
        ))
        vibe = is_vibe_cut_notes(notes)
        if job_is_terminal(job) and not resume and not (
            vibe and is_finished_route(str(job.get("route") or ""))
        ):
            return {
                "accepted": False, "reason": "terminal", "job": job,
                "production_request_record_id": request_id,
            }

        # Ordinary watchdog pulses used to return accepted/already_running for
        # a parked governor row without ever making it runnable. Reconcile
        # only stale render jobs with newly valid, unheld Story-only work.
        if not resume and governor.producer_queue_state(request_id) == "paused":
            reason = "producer_parked_requires_reconciliation"
            if job.get("step")=="render":
                from studio_produce import queued_gallery_recovery as gallery, queued_brickell_recovery as brickell, queued_governors_recovery as governors
                from studio_produce import prepared_parked_recovery as prepared
                if gallery.scoped_job(request,job) or brickell.scoped_job(request,job) or governors.scoped_job(request,job) or prepared.claremont_scoped(request,job):
                    reason=reconcile_idle_parked_family(request_id)
                    if reason=="rearmed":
                        _ensure_service_dispatcher()
                        return {"accepted":True,"already_running":False,"queued":True,
                                "recovery":("gallery_cover_reconciliation_rearmed" if gallery.scoped_job(request,job) else "prepared_family_rearmed"),"job":job,
                                "production_request_record_id":request_id}
                    return {"accepted":False,"already_running":False,"queued":False,
                            "reason":reason,"job":job,"production_request_record_id":request_id}
            if (not needs_selected_photo_acceptance(request) and job.get("step") == "render"
                    and job.get("job_id") and not job.get("paused") and not job.get("error")
                    and job_is_stale(job)):
                parent = load_parent(client,request)
                outputs = load_outputs(client,request_id,parent) if parent else []
                if corrected_story_job_candidate(request,job,parent,outputs,client):
                    reason = governor.rearm_parked_story_job(request_id,job["job_id"])
                    if reason == "rearmed":
                        _ensure_service_dispatcher()
                        return {"accepted":True,"already_running":False,"queued":True,
                                "recovery":"corrected_story_rearmed","job":job,
                                "production_request_record_id":request_id}
            if job.get("step") == "stamp":
                from studio_produce import prepared_parked_recovery as prepared, wabash_native_recovery as wabash
                if wabash.scoped_job(request,job):
                    reason = reconcile_idle_parked_family(request_id)
                    if reason == "rearmed":
                        _ensure_service_dispatcher()
                        return {"accepted":True,"already_running":False,"queued":True,
                                "recovery":"committed_stamp_rearmed","job":job,
                                "production_request_record_id":request_id}
                    return {"accepted":False,"already_running":False,"queued":False,
                            "reason":reason,"job":job,"production_request_record_id":request_id}
                if prepared.scoped_job(request,job):
                    reason = reconcile_idle_parked_family(request_id)
                    if reason == "rearmed":
                        _ensure_service_dispatcher()
                        return {"accepted":True,"already_running":False,"queued":True,
                                "recovery":"prepared_family_rearmed","job":job,
                                "production_request_record_id":request_id}
                    return {"accepted":False,"already_running":False,"queued":False,
                            "reason":reason,"job":job,"production_request_record_id":request_id}
                from studio_produce.parked_stamp_recovery import (
                    SCOPE, committed_stamp_candidate,
                )
                # Ordinary reconciliation owns its own exact initial read
                # and independent recheck. Only the special path uses these rows.
                if request_id in SCOPE:
                    parent = load_parent(client,request)
                    outputs = load_outputs(client,request_id,parent) if parent else []
                    candidate = committed_stamp_candidate(client,request,job,parent,outputs)
                else:
                    reason = reconcile_idle_parked_family(request_id)
                    if reason == "rearmed":
                        _ensure_service_dispatcher()
                        return {"accepted":True,"already_running":False,"queued":True,
                                "recovery":"committed_stamp_rearmed","job":job,
                                "production_request_record_id":request_id}
                    candidate = False
                if candidate:
                    reason = governor.rearm_parked_story_job(
                        request_id,job["job_id"],committed_stamp=True)
                    if reason == "rearmed":
                        _ensure_service_dispatcher()
                        return {"accepted":True,"already_running":False,"queued":True,
                                "recovery":"committed_stamp_rearmed","job":job,
                                "production_request_record_id":request_id}
            # A concurrent genuine admission wins; do not reset its claim.
            if governor.producer_queue_state(request_id) == "paused":
                return {"accepted":False,"already_running":False,"queued":False,
                        "reason":reason,"job":job,"production_request_record_id":request_id}
        created = _launch(request_id, resume=resume)
        return {
            "accepted": True, "already_running": not created, "queued": True,
            "job": job, "production_request_record_id": request_id,
        }
    client = AirtableClient()
    request = load_request(client, request_id)
    verify_selected_photo_acceptance(request)
    job = read_job(request)
    versioned = needs_selected_photo_acceptance(request)
    if versioned:
        reason = selected_photo_resume_reason(job, resume=resume)
        if reason:
            return {"accepted": False, "reason": reason, "job": job, "production_request_record_id": request_id}
    fields = request.get("fields") or {}
    notes = " ".join(
        str(fields.get(name) or "")
        for name in ("Production_Notes", "Production_Request_Notes", "Production_Config_Notes", "Output_Notes")
    )
    vibe_cut = is_vibe_cut_notes(notes)
    if job_is_terminal(job) and not resume and not (
        vibe_cut and is_finished_route(str((job or {}).get("route") or ""))
    ):
        return {"accepted": False, "reason": "terminal", "job": job, "production_request_record_id": request_id}
    if job and (job.get("job_id") or "selected_photo_identity" in job):
        bound = bind_selected_photo_job(request, job)
        if bound != job:
            _write_owned_job(client, request, bound)
            job = bound
    # A durable wake of an already routed job only needs the request receipt.
    # Load the family only for new routing, route correction, or terminal resume.
    needs_family = (not job or not job.get("job_id") or not job.get("route")
                    or (vibe_cut and is_finished_route(str(job.get("route") or "")))
                    or (resume and job_is_terminal(job)))
    parent = load_parent(client, request) if needs_family else None
    outputs = load_outputs(client, request_id, parent) if needs_family else []
    if not job or not job.get("job_id"):
        route = derive_route(fields, outputs)
        job = bind_selected_photo_job(request, new_job(route=route, step="themes"))
        _write_owned_job(client, request, job)
    elif vibe_cut and is_finished_route(str(job.get("route") or "")):
        # Older Workers mis-classified single-master Vibe Cuts as finished passthrough.
        route = derive_route(fields, outputs)
        heal = dict(job.get("heal") or {}) if isinstance(job.get("heal"), dict) else {}
        heal["vibe_cut_passthrough_cleared_at"] = utc_now()
        heal["resume_count"] = 0
        job = with_step(
            {**job, "route": route, "error": None, "heal": heal},
            "themes",
            error=None,
        )
        _write_owned_job(client, request, job)
    elif resume and job_is_terminal(job):
        route = job.get("route") or derive_route(fields, outputs)
        if vibe_cut and is_finished_route(str(route or "")):
            route = derive_route(fields, outputs)
        release_recovery = seed_mirror_recovery_scope(request, job)
        if release_recovery and not seed_mirror_recovery_candidate(request, job, parent, outputs):
            return {"accepted": False, "reason": "seed_mirror_recovery_scope_changed",
                    "job": job, "production_request_record_id": request_id}
        # Preserve every sibling and route straight to render, which rechecks
        # committed destinations and all ordinary launch fences.
        step = "render" if release_recovery else pick_resume_step(request, outputs, parent=parent, route=route)
        heal = dict(job.get("heal") or {}) if isinstance(job.get("heal"), dict) else {}
        if release_recovery:
            heal["youtube_seed_recovery_4386_at"] = utc_now()
        if versioned:
            decision = prepare_selected_photo_resume(job)
            if decision.get("step") == "blocked":
                _write_owned_job(client, request, decision)
                return {"accepted": False, "reason": "selected_photo_recovery_exhausted",
                        "job": decision, "production_request_record_id": request_id}
            heal = decision["heal"]
        # Manual/agent resume after escalate clears the escalation latch but keeps history.
        if str(job.get("step") or "") == "escalated":
            heal["escalated_at"] = None
            heal["cleared_at"] = utc_now()
        job = with_step({**job, "route": route, "error": None, "heal": heal}, step, error=None)
        job["error"] = None
        _write_owned_job(client, request, job)
    elif not job.get("route"):
        job = {**job, "route": derive_route(fields, outputs)}
        _write_owned_job(client, request, job)
    if _governed_prepare:
        return {
            "accepted": True, "prepared": True, "job": job,
            "production_request_record_id": request_id,
        }
    launched = _launch(request_id)
    return {
        "accepted": True,
        "already_running": not launched,
        "job": job,
        "production_request_record_id": request_id,
    }


def resume_job(production_request_record_id: str) -> dict[str, Any]:
    return start_job(production_request_record_id, resume=True)


def _launch(request_id: str, *, resume: bool = False) -> bool:
    if governor.enabled():
        created = governor.enqueue(request_id, resume=resume)
        _ensure_service_dispatcher()
        return created
    with _LOCK:
        if request_id in _RUNNING:
            return False
        _RUNNING.add(request_id)
    thread = threading.Thread(target=_run_safe, args=(request_id,), daemon=True, name=f"studio-produce-{request_id}")
    thread.start()
    return True


def _run_governed(request_id: str, token: str) -> None:
    """Locally claimed producer; optionally require a second cross-host fence."""
    requeue = False
    progressed = False
    maintenance_yield = False
    downstream_wait = False
    try:
        if not governor.job_valid(request_id, token):
            return
        # Global coordination is OFF unless explicitly activated on the
        # Windows service. Denied or unconfirmed RPC never prepares a job.
        with global_coordinator.producer_lease(request_id) as global_guard:
            with governor.job_heartbeat(request_id, token) as stopped:
                if not governor.job_valid(request_id, token) or global_guard.lost.is_set():
                    requeue = True
                    return
                resume_requested = governor.claimed_resume_requested(request_id, token)
                prepared = start_job(request_id, resume=resume_requested, _governed_prepare=True)
                if not prepared.get("accepted"):
                    return
                outcome = _run(
                    request_id, lease_token=token, heartbeat_stopped=stopped,
                    global_lease_stopped=global_guard.lost,
                )
                maintenance_yield = outcome == "maintenance_yield"
                downstream_wait = outcome == "downstream_wait"
                requeue = outcome in {"yielded", "yielded_progressed", "maintenance_yield", "downstream_wait"}
                progressed = outcome in {"yielded_progressed", "completed_progressed"}
                if global_guard.lost.is_set():
                    # Never claim global recovery success after a lost fence.
                    requeue = True
                    progressed = False
                    downstream_wait = False
                elif progressed:
                    global_guard.mark_progress()
    except SelectedPhotoJobConflict:
        # A stale or ambiguous revision is not permission to overwrite the
        # current canonical job (including through generic crash handling).
        logger.warning("selected-photo producer identity requires reconciliation request=%s", request_id)
    except Exception as error:
        if isinstance(error, (governor.AdmissionDeferred,
                              global_coordinator.GlobalAdmissionUnavailable)):
            logger.info("studio producer deferred by local/global workload admission")
            requeue = True
        elif governor.is_database_overload(error) or governor.circuit_open():
            logger.warning("studio producer requeued on database outage request=%s", request_id)
            governor.trip_database_circuit()
            requeue = True
        else:
            logger.exception("studio governed producer crashed request=%s", request_id)
            try:
                if not governor.job_valid(request_id, token):
                    # Another owner may already have reclaimed this lease.
                    # Never write its job state from the stale worker.
                    return
                client = AirtableClient()
                request = load_request(client, request_id)
                if needs_selected_photo_acceptance(request):
                    # Unknown crash ownership cannot authorize a selected-photo
                    # status write. Keep the durable job for reconciliation.
                    requeue = True
                    return
                write_job(client, request_id, with_step(read_job(request), "blocked", error="Studio production job crashed"))
            except Exception:
                logger.exception("unable to persist governed producer failure; retaining job request=%s", request_id)
                requeue = True
    finally:
        if downstream_wait:
            governor.finish_job(request_id, token, requeue=True, downstream_wait=True)
        else:
            governor.finish_job(request_id, token, requeue=requeue, progressed=progressed, maintenance_yield=maintenance_yield)


def _run_safe(request_id: str) -> None:
    try:
        _run(request_id)
    except SelectedPhotoJobConflict:
        logger.warning("selected-photo producer identity requires reconciliation request=%s", request_id)
    except Exception:
        logger.exception("studio produce job crashed request=%s", request_id)
        try:
            client = AirtableClient()
            request = load_request(client, request_id)
            if needs_selected_photo_acceptance(request):
                return
            job = with_step(read_job(request), "blocked", error="Studio production job crashed")
            write_job(client, request_id, job)
        except Exception:
            logger.exception("studio produce failed to persist crash request=%s", request_id)
    finally:
        with _LOCK:
            _RUNNING.discard(request_id)


# One failed read used to stop a set for good (#5787). These steps only read
# before they act, so they can start over. Narration keeps its own paid claim.
RETRY_BRIEF_READ_STEPS = frozenset({"ingest", "queue_crops", "crops", "stamp", "render"})


def brief_read_failure(exc: BaseException) -> bool:
    """A Supabase read that failed, never a write whose result is unknown."""
    text = str(exc)
    return text.startswith(("Supabase record lookup unsupported or unavailable",
                            "Supabase list query unsupported or unavailable"))


def load_stage_family(client, request_id, request, step):
    """Stage-local read budget; never prefetch unused media or receipt JSON."""
    if step in {"queue_crops", "crops"}:
        # These handlers use the live request and transfer queue only.
        return None, [], []
    parent = load_parent(client, request)
    if step == "images":
        # C2 loads its own linked slides after its finished/uploaded checks.
        return parent, [], []
    if step == "ingest":
        return parent, [], load_slides(client, parent)
    outputs = load_outputs(client, request_id, parent)
    if step == "audio":
        return parent, outputs, []
    # Themes, stamp and render retain their existing complete family contract.
    return parent, outputs, load_slides(client, parent)


def _run(
    request_id: str, *, lease_token: str | None = None,
    heartbeat_stopped: threading.Event | None = None,
    global_lease_stopped: threading.Event | None = None,
) -> str | None:
    client = AirtableClient()
    started = time.monotonic()
    advanced = False
    wait_streak = 0
    last_step = None
    selected_attempt = None
    for _ in range(MAX_LOOPS):
        if lease_token and (
            (heartbeat_stopped is not None and heartbeat_stopped.is_set())
            or (global_lease_stopped is not None and global_lease_stopped.is_set())
            or not governor.job_valid(request_id, lease_token)
            or governor.circuit_open()
        ):
            return "yielded_progressed" if advanced else "yielded"
        if lease_token and governor.maintenance_requested():
            # Do not start another stage or sleep through a requested drain.
            # The currently executing handler still reaches its safe boundary.
            return "maintenance_yield"
        if time.monotonic() - started >= MAX_WALL_SECONDS:
            logger.info("studio produce yielding request=%s after wall clock", request_id)
            return "yielded_progressed" if advanced else "yielded"
        request = load_request(client, request_id)
        verify_selected_photo_acceptance(request)
        job = read_job(request)
        identity = verify_selected_photo_job(request, job)
        if selected_attempt is not None and (identity, job.get("job_id")) != selected_attempt:
            raise SelectedPhotoJobConflict("selected-photo job identity changed during execution")
        if identity is not None:
            selected_attempt = (identity, job.get("job_id"))
        step = str(job.get("step") or "themes").strip()
        def blocked(error):
            if identity is not None:
                return blocked_selected_photo_job(job, error)
            return with_step(job, "blocked", error=error)
        if step != last_step:
            wait_streak = 0
            last_step = step
        if step in TERMINAL_STEPS:
            return "completed_progressed" if advanced else None
        if int(job.get("attempt") or 1) > MAX_ATTEMPTS:
            _write_owned_job(client, request, blocked(f"Step {step} exceeded {MAX_ATTEMPTS} attempts"))
            return
        # Avoid writing a timestamp-only state on each handler invocation.
        job = with_step(job, step, detail=job.get("detail") or STEP_LABELS.get(step, step), bump_attempt=False)
        handler = STEP_HANDLERS.get(step)
        if not handler:
            _write_owned_job(client, request, blocked(f"Unknown step {step}"))
            return
        # Each ordinary handler receives only the family it actually consumes.
        # No cross-iteration cache: stamp/render and scoped recovery keep their
        # live exact reads, including nested theme preparation within stamp.
        parent, outputs, slides = load_stage_family(client, request_id, request, step)
        ctx = {
            "request_id": request_id,
            "request": request,
            "parent": parent,
            "outputs": outputs,
            "slides": slides,
            "job": job,
            # Repair adapters may mutate only while this existing producer's
            # local and global lease fences remain valid. No second producer.
            "producer_lease_valid": lambda: bool(lease_token
                and governor.job_valid(request_id, lease_token)
                and not governor.circuit_open()
                and not governor.maintenance_requested()
                and not (heartbeat_stopped and heartbeat_stopped.is_set())
                and not (global_lease_stopped and global_lease_stopped.is_set())),
        }
        probe_epoch = governor.half_open_probe_epoch(request_id, lease_token) if lease_token else None

        def assert_current_attempt():
            # Readback is a pre-write fence, not a cross-row transaction.
            # Legacy jobs incur no new reads. A fenced selected-photo owner
            # must never stamp progress or failure on a replacement revision.
            if identity is None:
                return
            if lease_token and (not governor.job_valid(request_id, lease_token)
                    or (heartbeat_stopped and heartbeat_stopped.is_set())
                    or (global_lease_stopped and global_lease_stopped.is_set())):
                raise SelectedPhotoJobConflict("selected-photo producer lease lost")
            fresh = load_request(client, request_id)
            verify_selected_photo_acceptance(fresh)
            if not same_selected_photo_attempt(request, job, fresh, read_job(fresh)):
                raise SelectedPhotoJobConflict("selected-photo producer attempt changed")

        try:
            nxt = handler(client, ctx)
        except StepWait as exc:
            if global_lease_stopped is not None and global_lease_stopped.is_set():
                return "yielded_progressed" if advanced else "yielded"
            assert_current_attempt()
            _write_owned_job_if_changed(client, request, read_job(request), with_step(job, step, detail=str(exc.detail), bump_attempt=False))
            if (lease_token and probe_epoch is None and isinstance(exc, (DurableRenderWait, DurableFanoutWait))
                    and governor.job_valid(request_id, lease_token)
                    and not (heartbeat_stopped and heartbeat_stopped.is_set())
                    and not (global_lease_stopped and global_lease_stopped.is_set())):
                return "downstream_wait"
            if (lease_token and isinstance(exc, (StoryReconciliationWait, PreparedRecoveryWait))
                    and governor.job_valid(request_id, lease_token)
                    and not (heartbeat_stopped and heartbeat_stopped.is_set())
                    and not (global_lease_stopped and global_lease_stopped.is_set())):
                # No progress credit or extended downstream budget for an
                # unresolved paid attempt. Preserve the normal park budget.
                return "yielded"
            wait_streak += 1
            # A render that is waiting on media cannot monopolize the sole
            # half-open probe slot. Give another FIFO request its own fenced
            # probe opportunity; ordinary durable requeue/backoff still applies.
            # Never clear the outage latch on a wait or an unchanged record.
            if probe_epoch is not None and wait_streak >= 2:
                logger.info("half-open probe yielded waiting request=%s", request_id)
                return "yielded"
            time.sleep(wait_interval(wait_streak))
            continue
        except StepBlocked as exc:
            if global_lease_stopped is not None and global_lease_stopped.is_set():
                return "yielded_progressed" if advanced else "yielded"
            assert_current_attempt()
            _write_owned_job(client, request, blocked(str(exc)))
            return
        except SelectedPhotoJobConflict:
            raise
        except Exception as exc:
            if global_lease_stopped is not None and global_lease_stopped.is_set():
                return "yielded_progressed" if advanced else "yielded"
            if governor.enabled() and (
                isinstance(exc, governor.AdmissionDeferred) or governor.is_database_overload(exc) or governor.circuit_open()
            ):
                # Do not persist a terminal Blocked status on a 522/timeout.
                # Leave the job claimed until the governed worker safely requeues.
                raise
            from studio_produce.steps import _is_transient_render_error

            brief_read = step in RETRY_BRIEF_READ_STEPS and brief_read_failure(exc)
            if brief_read or (step == "render" and _is_transient_render_error(exc)):
                logger.warning(
                    "studio produce transient request=%s step=%s error=%s",
                    request_id,
                    step,
                    exc,
                )
                assert_current_attempt()
                detail = (render_progress_detail(ctx.get("outputs") or outputs) if step == "render"
                          else "Waiting for a database read")
                _write_owned_job_if_changed(
                    client, request, read_job(request),
                    with_step(job, step, detail=detail, bump_attempt=False),
                )
                wait_streak += 1
                if probe_epoch is not None and wait_streak >= 2:
                    logger.info("half-open probe yielded transient render wait request=%s", request_id)
                    return "yielded"
                time.sleep(wait_interval(wait_streak))
                continue
            logger.exception("studio produce step failed request=%s step=%s", request_id, step)
            assert_current_attempt()
            _write_owned_job(client, request, blocked(str(exc)))
            return
        # A remote lease can be fenced while a long handler runs. Before
        # persisting its next step, require that global ownership remains live.
        if global_lease_stopped is not None and global_lease_stopped.is_set():
            return "yielded_progressed" if advanced else "yielded"
        assert_current_attempt()
        nxt = nxt or next_step(step)
        next_job = with_step(job, nxt)
        if nxt == "done" and isinstance(next_job.get("heal"), dict):
            heal = dict(next_job["heal"])
            heal["resolved_at"] = utc_now()
            heal["resume_count"] = 0
            heal["escalated_at"] = None
            if identity is not None:
                heal.pop("next_resume_at", None)
                heal.pop("selected_photo_escalation", None)
                heal.pop("recovery_class", None)
            next_job["heal"] = heal
        _write_owned_job(client, request, next_job)
        if nxt != step:
            advanced = True
            if (probe_epoch is not None and nxt not in {"blocked", "escalated"}
                    and not (heartbeat_stopped is not None and heartbeat_stopped.is_set())
                    and not (global_lease_stopped is not None and global_lease_stopped.is_set())):
                # Only a confirmed canonical transition, never a heartbeat or
                # waiting loop, certifies recovery. A newer outage wins.
                observed = read_job(load_request(client, request_id))
                if all(observed.get(k) == next_job.get(k) for k in ("job_id", "step", "updated_at")):
                    governor.confirm_half_open_progress(request_id, lease_token, probe_epoch)
        if nxt in TERMINAL_STEPS:
            return "completed_progressed" if advanced else None
    return "yielded_progressed" if advanced else "yielded"

# Only the long-lived HTTP Runner may own the background consumer. Importing
# producer helpers in a protected, temporary recovery process must never start
# a dispatcher: such a process can claim another job and exit mid-lease.
_service_dispatch_owner = False


def _ensure_service_dispatcher() -> None:
    if _service_dispatch_owner:
        governor.ensure_dispatcher(_run_governed, reconcile_idle_parked_family)


def start_service_dispatcher() -> None:
    """Called only at the actual Runner service entry point (app.main).

    An ordinary helper may enqueue durable work but must not consume it.
    Keep recovery-read-only and storage checks in the same governor.
    """
    global _service_dispatch_owner
    _service_dispatch_owner = True
    if governor.enabled():
        try:
            _ensure_service_dispatcher()
        except Exception:
            logger.exception("governed producer admission disabled: durable store unavailable")

