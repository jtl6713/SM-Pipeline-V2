"""Atomic successful finalization of an already verified versioned render.

Do not create provider artifacts here, retry ambiguous RPCs, or fall back to
generic PATCH. Use exact snapshots from canonical single-record reads.
"""
from __future__ import annotations

from studio_produce.context import load_request
from studio_produce.selected_photo_render import request_render_identity, source_receipt, render_receipt
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict


def commit_selected_photo_finalization(client, current, identity, *,
                                        job_id, status_url, file_id, preview_url,
                                        preview_key, media_proof):
    row = current.get("_selected_photo_output_snapshot")
    if (not isinstance(row, dict) or not row.get("id")
            or row.get("airtable_record_id") != current.get("id")
            or source_receipt(current) != identity or render_receipt(current) != identity
            or row.get("remotion_job_id") != job_id
            or (row.get("error_messages") or {}).get("Remotion_Status_URL") != status_url):
        raise SelectedPhotoJobConflict("selected-photo exact output snapshot unavailable")
    request = load_request(client, identity["production_request_id"])
    if request_render_identity(request) != identity:
        raise SelectedPhotoJobConflict("selected-photo render authority changed")
    ctx = request.get("_selected_photo_acceptance") or {}
    req = ctx.get("request_snapshot")
    idea = ctx.get("idea_payload")
    if (not isinstance(req, dict) or not isinstance(idea, dict)
            or req.get("id") != (current.get("_selected_photo_lineage") or {}).get("request_uuid")
            or not isinstance(media_proof, dict) or media_proof.get("job_id") != job_id
            or media_proof.get("drive_file_id") != file_id or media_proof.get("preview_url") != preview_url):
        raise SelectedPhotoJobConflict("selected-photo render finalization authority or proof missing")
    from supabase_pipeline import _rest
    saved = _rest(client._settings, "rpc/studio_4090_selected_photo_render_finalize", "POST", {
        "p_output_id": row["id"], "p_expected_output": row, "p_expected_request": req,
        "p_expected_idea_payload": idea, "p_identity": identity, "p_job_id": job_id,
        "p_status_url": status_url, "p_file_id": file_id, "p_preview_url": preview_url,
        "p_preview_key": preview_key, "p_media_proof": media_proof,
    }, prefer="return=representation")
    if not isinstance(saved, list) or len(saved) != 1 or saved[0].get("output_id") != row["id"]:
        raise SelectedPhotoJobConflict("selected-photo atomic finalization lost or unverified")
    committed = saved[0].get("committed_output") or {}
    bag = committed.get("error_messages") or {}
    if (committed.get("remotion_job_id") != job_id
            or committed.get("render_status") != "Rendered"
            or committed.get("output_status") != "Ready for Review"
            or committed.get("final_file_url") != f"https://drive.google.com/file/d/{file_id}/view"
            or committed.get("studio_preview_url") != preview_url
            or bag.get("Final_File_ID") != file_id or bag.get("Studio_Preview_R2_Key") != preview_key):
        raise SelectedPhotoJobConflict("selected-photo atomic finalization readback mismatch")
    return committed
