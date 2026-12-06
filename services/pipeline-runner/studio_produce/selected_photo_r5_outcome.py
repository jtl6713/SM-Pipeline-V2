"""Atomic R5 outcome writes; an ambiguous result never authorizes fallback."""
from __future__ import annotations

from studio_produce.context import load_request
from studio_produce.selected_photo_render import request_render_identity, source_receipt, render_receipt
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict

OUTCOMES = {"uploading": "Rendering", "provider_failed": "Failed",
            "media_blocked": "Blocked", "harvest_retry": "Rendering",
            "harvest_failed": "Failed"}


def commit_r5_outcome(client, current, identity, *, job_id, status_url, outcome, message):
    row = current.get("_selected_photo_output_snapshot")
    if (outcome not in OUTCOMES or not isinstance(row, dict) or not row.get("id")
            or row.get("airtable_record_id") != current.get("id")
            or source_receipt(current) != identity or render_receipt(current) != identity
            or row.get("remotion_job_id") != job_id
            or (row.get("error_messages") or {}).get("Remotion_Status_URL") != status_url):
        raise SelectedPhotoJobConflict("selected-photo exact R5 outcome snapshot unavailable")
    request = load_request(client, identity["production_request_id"])
    if request_render_identity(request) != identity:
        raise SelectedPhotoJobConflict("selected-photo R5 outcome authority changed")
    ctx = request.get("_selected_photo_acceptance") or {}
    req, idea = ctx.get("request_snapshot"), ctx.get("idea_payload")
    if (not isinstance(req, dict) or not isinstance(idea, dict)
            or req.get("id") != (current.get("_selected_photo_lineage") or {}).get("request_uuid")):
        raise SelectedPhotoJobConflict("selected-photo R5 outcome authority snapshot missing")
    from supabase_pipeline import _rest
    saved = _rest(client._settings, "rpc/studio_4090_selected_photo_r5_outcome", "POST", {
        "p_output_id": row["id"], "p_expected_output": row, "p_expected_request": req,
        "p_expected_idea_payload": idea, "p_identity": identity, "p_job_id": job_id,
        "p_status_url": status_url, "p_outcome": outcome, "p_message": str(message or "")[:2000],
    }, prefer="return=representation")
    if not isinstance(saved, list) or len(saved) != 1 or saved[0].get("output_id") != row["id"]:
        raise SelectedPhotoJobConflict("selected-photo atomic R5 outcome lost or unverified")
    actual = saved[0].get("committed_output") or {}
    if (actual.get("render_status") != OUTCOMES[outcome]
            or actual.get("remotion_job_id") != job_id
            or actual.get("output_status") != "In Production"):
        raise SelectedPhotoJobConflict("selected-photo atomic R5 outcome readback mismatch")
    return actual
