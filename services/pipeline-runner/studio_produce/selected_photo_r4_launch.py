"""Claim an exact versioned render before submitting; never blindly replay."""
from __future__ import annotations

from uuid import uuid4
import hashlib
from datetime import datetime
import json
from render.fields import field, parse_json_field
from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
from studio_produce.context import load_request
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
from studio_produce.selected_photo_render import KEY, request_render_identity, source_receipt, render_receipt

CLAIM = "Studio_Selected_Photo_Render_Claim"
ADMISSION = "studio_selected_photo_admission_v1"


def snapshot_digest(snapshot):
    return hashlib.sha256(json.dumps(list(snapshot), ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest()


def launch_claim(output):
    row = output.get("_selected_photo_output_snapshot") or {}
    bag = row.get("error_messages") or {}
    # A malformed but nonempty claim is still a fence.
    value = bag.get(CLAIM, field(output, CLAIM))
    if value is None or value == "":
        return None
    return value


def commit_launch(client, current, identity, *, claim_id, phase, props, response=None, render_base=""):
    row = current.get("_selected_photo_output_snapshot")
    if (not isinstance(row, dict) or not row.get("id")
            or row.get("airtable_record_id") != current.get("id")
            or source_receipt(current) != identity
            or props.get(KEY) != identity or phase not in {"claim", "attach"}
            or row.get("remotion_job_id")):
        raise SelectedPhotoJobConflict("selected-photo launch exact output snapshot missing")
    claim = launch_claim(current)
    if phase == "claim":
        if claim is not None:
            raise SelectedPhotoJobConflict("selected-photo launch already claimed")
    elif (not isinstance(claim, dict) or claim.get("claim_id") != claim_id
          or claim.get("state") != "claimed" or claim.get("identity") != identity
          or row.get("remotion_props") != props or render_receipt(current) != identity):
        raise SelectedPhotoJobConflict("selected-photo launch claim changed")
    request = load_request(client, identity["production_request_id"])
    if request_render_identity(request) != identity:
        raise SelectedPhotoJobConflict("selected-photo launch authority changed")
    ctx = request.get("_selected_photo_acceptance") or {}
    req, idea = ctx.get("request_snapshot"), ctx.get("idea_payload")
    if (not isinstance(req, dict) or not isinstance(idea, dict)
            or req.get("id") != (current.get("_selected_photo_lineage") or {}).get("request_uuid")):
        raise SelectedPhotoJobConflict("selected-photo launch authority snapshot missing")
    response = response or {}
    job_id = response.get("jobId")
    status_url = response.get("statusUrl")
    if phase == "attach" and (not job_id or not status_url):
        raise SelectedPhotoJobConflict("selected-photo provider receipt incomplete")
    from supabase_pipeline import _rest
    saved = _rest(client._settings, "rpc/studio_4090_selected_photo_r4_launch", "POST", {
        "p_output_id": row["id"], "p_expected_output": row, "p_expected_request": req,
        "p_expected_idea_payload": idea, "p_identity": identity, "p_claim_id": claim_id,
        "p_phase": phase, "p_props": props, "p_job_id": job_id, "p_status_url": status_url,
        "p_render_url": (response.get("renderUrl") or render_base) if phase == "attach" else None,
    }, prefer="return=representation")
    if not isinstance(saved, list) or len(saved) != 1 or saved[0].get("output_id") != row["id"]:
        raise SelectedPhotoJobConflict("selected-photo atomic launch not confirmed")
    actual = saved[0].get("committed_output") or {}
    receipt = (actual.get("error_messages") or {}).get(CLAIM) or {}
    if (receipt.get("claim_id") != claim_id or receipt.get("identity") != identity
            or receipt.get("state") != ("claimed" if phase == "claim" else "attached")
            or actual.get("remotion_props") != props
            or (phase == "attach" and (actual.get("remotion_job_id") != job_id
                or receipt.get("status_url") != status_url or actual.get("render_status") != "Rendering"))):
        raise SelectedPhotoJobConflict("selected-photo atomic launch readback mismatch")
    return actual


def launch_versioned_render(client, remotion, current, identity, payload, render_base, *,
                            expected_snapshot, expected_revision, preview):
    from r4.processor import render_snapshot_error
    from studio_produce.selected_photo_render import render_identity_error
    claim_id = str(uuid4())
    props = {**payload, KEY: identity, ADMISSION: {"claim_id": claim_id, "snapshot_sha256": snapshot_digest(expected_snapshot)}}
    def unverified(reason):
        return {"processed": False, "reason": reason, **preview}
    if not remotion.selected_photo_admission_ready():
        return unverified("selected_photo_durable_admission_unavailable")
    try:
        # Carry the same durable group identity as ordinary R4; the canonical
        # SQL guard arbitrates before either route can submit to Remotion.
        from render.concurrent_claim import trial_enabled, _group
        if trial_enabled():
            group = _group(current)
            if group is not None:
                props[ADMISSION]["shared_group_key"] = group
        commit_launch(client, current, identity, claim_id=claim_id, phase="claim", props=props)
        fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, current["id"])
        claim = launch_claim(fresh)
        if (not isinstance(claim, dict) or claim.get("claim_id") != claim_id
                or claim.get("state") != "claimed" or claim.get("identity") != identity
                or (fresh.get("_selected_photo_output_snapshot") or {}).get("remotion_props") != props
                or render_snapshot_error(expected_snapshot, expected_revision, fresh)
                or render_identity_error(client, fresh, identity, require_saved=True)):
            return unverified("selected_photo_launch_claim_unverified")
    except Exception:
        return unverified("selected_photo_launch_claim_unverified")
    # No replay of this POST on timeout. A durable claim remains for
    # provider-side reconciliation; no destructive compensation.
    try:
        response = remotion.post_selected_photo_render(payload, claim_id)
    except Exception:
        return unverified("selected_photo_launch_requires_reconciliation")
    try:
        fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, current["id"])
        if (render_snapshot_error(expected_snapshot, expected_revision, fresh)
                or render_identity_error(client, fresh, identity, require_saved=True)):
            return unverified("selected_photo_launch_requires_reconciliation")
        commit_launch(client, fresh, identity, claim_id=claim_id, phase="attach", props=props,
                      response=response, render_base=render_base)
    except Exception:
        return unverified("selected_photo_launch_requires_reconciliation")
    return {"processed": True, **preview, "job_id": response.get("jobId")}


def reconcile_versioned_render(client, remotion, current, identity, render_base):
    """Replay only a claim explicitly created with durable provider admission.

    Older unkeyed submissions are never relabeled or resubmitted.
    """
    from r4.processor import render_snapshot_identity
    from studio_produce.selected_photo_render import render_identity_error
    result = {"processed": False, "reason": "selected_photo_launch_requires_reconciliation",
              "output_record_id": current["id"]}
    try:
        claim = launch_claim(current)
        props = (current.get("_selected_photo_output_snapshot") or {}).get("remotion_props")
        marker = props.get(ADMISSION) if isinstance(props, dict) else None
        claim_id = claim.get("claim_id") if isinstance(claim, dict) else None
        if (not claim_id or claim.get("state") != "claimed" or claim.get("identity") != identity
                or not isinstance(marker, dict) or marker.get("claim_id") != claim_id
                or marker.get("snapshot_sha256") != snapshot_digest(render_snapshot_identity(current))
                or render_identity_error(client, current, identity, require_saved=True)
                or not remotion.selected_photo_admission_ready()):
            return result
        payload = {k: v for k, v in props.items() if k not in {KEY, ADMISSION}}
        response = remotion.post_selected_photo_render(payload, claim_id)
        fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, current["id"])
        if (marker.get("snapshot_sha256") != snapshot_digest(render_snapshot_identity(fresh))
                or render_identity_error(client, fresh, identity, require_saved=True)):
            return result
        commit_launch(client, fresh, identity, claim_id=claim_id, phase="attach",
                      props=props, response=response, render_base=render_base)
        return {"processed": True, "output_record_id": current["id"], "job_id": response["jobId"]}
    except Exception:
        return result


def _matches_submission_stamp(client, row, identity):
    stamp = row.get("production_approved_at")
    if not stamp:
        return True
    try:
        request = load_request(client, identity["production_request_id"])
        if request_render_identity(request) != identity:
            return False
        snap = (request.get("_selected_photo_acceptance") or {}).get("request_snapshot") or {}
        if snap.get("request_status") != "Promoted" or "origin=prepare-to-review" not in str(snap.get("production_notes") or "").splitlines():
            return False
        submitted = (snap.get("publish_status") or {}).get("Submitted_At")
        if not isinstance(submitted, str) or "T" not in submitted:
            return False
        a = datetime.fromisoformat(str(stamp).replace("Z", "+00:00"))
        b = datetime.fromisoformat(submitted.replace("Z", "+00:00"))
        return a.tzinfo is not None and b.tzinfo is not None and a == b
    except (ValueError, TypeError, KeyError, SelectedPhotoJobConflict):
        return False


def recover_attached_render(client, remotion, current, identity, binding):
    """Resume only the exact existing canonical job, never allocate another."""
    from r4.processor import render_snapshot_identity
    from render.selected_photo_harvest import exact_binding
    from studio_produce.selected_photo_render import render_identity_error

    row = current.get("_selected_photo_output_snapshot") or {}
    bag = row.get("error_messages") or {}
    props = row.get("remotion_props") or {}
    marker = props.get(ADMISSION) or {}
    if (exact_binding(current, identity, binding["job_id"], binding["status_url"]) != binding
            or render_identity_error(client, current, identity, require_saved=True)
            or marker.get("snapshot_sha256") != snapshot_digest(render_snapshot_identity(current))
            or row.get("render_status") != "Rendering"
            or row.get("output_status") != "In Production"
            or str(row.get("review_status") or "").lower() in {"approved", "final approved"}
            or str(row.get("publish_status") or "") not in {"", "Not Ready", "Not Scheduled", "Draft", "Pending"}
            or not _matches_submission_stamp(client, row, identity)
            or bag.get("SM_Factory_Supabase_Approval_Receipt") or bag.get("Review_Decision_At")
            or any(row.get(k) for k in ("published_at", "scheduled_post_date",
                "studio_scheduled_at", "youtube_scheduled_publish_at", "auto_publish_enabled",
                "platform_post_url", "test_run_id", "publish_hold_reason", "final_file_url", "studio_preview_url"))
            or any(bag.get(k) for k in ("Final_File_ID", "Platform_Post_ID", "Platform_Media_ID",
                "Publish_Started_At", "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At", "Publish_Locked_At",
                "Studio_Selected_Photo_R5_Artifact_Reservation"))
            or any(str(bag.get(k) or "0") not in {"0", ""} for k in
                ("Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))):
        raise SelectedPhotoJobConflict("Attached render recovery authority changed")
    payload = {k: v for k, v in props.items() if k not in {KEY, ADMISSION}}
    response = remotion.post_selected_photo_render(payload, binding["claim_id"],
                                                   expected_job_id=binding["job_id"])
    if (response.get("jobId") != binding["job_id"]
            or response.get("statusUrl") != binding["status_url"]
            or response.get("renderUrl") != binding["render_url"]):
        raise SelectedPhotoJobConflict("Attached render recovery receipt changed")
    return response
