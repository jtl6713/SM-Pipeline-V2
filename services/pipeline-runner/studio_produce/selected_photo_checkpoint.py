"""Atomic selected-photo checkpoint writes; no fallback to generic PATCH."""
from __future__ import annotations

from copy import deepcopy

from studio_produce.selected_photo_identity import (
    SelectedPhotoJobConflict, verify_selected_photo_acceptance,
    verify_selected_photo_job,
)


def commit_selected_photo_checkpoint(client, request_id, expected_request, next_job):
    if not isinstance(expected_request, dict) or expected_request.get("id") != request_id:
        raise SelectedPhotoJobConflict("selected-photo atomic checkpoint missing expected request")
    verify_selected_photo_acceptance(expected_request)
    verify_selected_photo_job(expected_request, next_job)
    ctx = expected_request.get("_selected_photo_acceptance") or {}
    idea = ctx.get("idea") or {}
    previous = ctx.get("request_job")
    notes = ctx.get("request_notes")
    if (not ctx.get("request_uuid") or not ctx.get("idea_uuid")
            or not isinstance(previous, dict) or not isinstance(notes, str)):
        raise SelectedPhotoJobConflict("selected-photo atomic checkpoint authority missing")
    body = {
        "p_request_id": ctx["request_uuid"],
        "p_expected_notes": notes,
        "p_expected_job": previous,
        "p_expected_idea_id": ctx["idea_uuid"],
        "p_expected_profile_id": idea["content_profile_id"],
        "p_expected_receipt": idea["receipt"],
        "p_next_job": next_job,
    }
    from supabase_pipeline import _rest

    # The RPC locks and validates both rows in the same transaction. A zero-row
    # result or unavailable RPC is never permission to use an unfenced write.
    rows = _rest(client._settings, "rpc/studio_4090_selected_photo_job_cas",
                 "POST", body, prefer="return=representation")
    if (not isinstance(rows, list) or len(rows) != 1
            or rows[0].get("request_id") != ctx["request_uuid"]
            or rows[0].get("production_job") != next_job
            or not rows[0].get("updated_at")):
        raise SelectedPhotoJobConflict("selected-photo atomic checkpoint lost or unverified")
    # Multiple start/resume writes must use the confirmed updated snapshot.
    ctx["request_job"] = deepcopy(next_job)
    expected_request.setdefault("fields", {})["Studio_Production_Job_JSON"] = deepcopy(next_job)
    return {"id": request_id, "fields": {"Studio_Production_Job_JSON": deepcopy(next_job)}}
