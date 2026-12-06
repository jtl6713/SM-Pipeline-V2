"""Commit a verified shared artifact without starting a second provider job."""
from __future__ import annotations

from render.fields import field_str
from render.media_quality import committed_render_receipt_matches, render_contract
from studio_produce.context import load_request
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
from studio_produce.selected_photo_render import request_render_identity, source_receipt, render_receipt


def commit_shared_render(client, source, target, identity):
    src = source.get("_selected_photo_output_snapshot")
    dst = target.get("_selected_photo_output_snapshot")
    if (not isinstance(src, dict) or not isinstance(dst, dict)
            or not src.get("id") or not dst.get("id") or src["id"] == dst["id"]
            or src.get("airtable_record_id") != source.get("id")
            or dst.get("airtable_record_id") != target.get("id")
            or source_receipt(source) != identity or render_receipt(source) != identity
            or source_receipt(target) != identity
            or not src.get("content_item_id")
            or src.get("content_item_id") != dst.get("content_item_id")):
        raise SelectedPhotoJobConflict("shared render exact snapshots unavailable")
    job_id = field_str(source, "Remotion_Job_ID")
    if (not job_id or render_contract(source) is None
            or not committed_render_receipt_matches(source, job_id=job_id)):
        raise SelectedPhotoJobConflict("shared render committed media proof missing")
    request = load_request(client, identity["production_request_id"])
    if request_render_identity(request) != identity:
        raise SelectedPhotoJobConflict("shared render canonical authority changed")
    ctx = request.get("_selected_photo_acceptance") or {}
    req = ctx.get("request_snapshot")
    idea = ctx.get("idea_payload")
    if (not isinstance(req, dict) or not isinstance(idea, dict)
            or req.get("id") != (source.get("_selected_photo_lineage") or {}).get("request_uuid")
            or req.get("id") != (target.get("_selected_photo_lineage") or {}).get("request_uuid")):
        raise SelectedPhotoJobConflict("shared render authority snapshot missing")
    from supabase_pipeline import _rest
    saved = _rest(client._settings, "rpc/studio_4090_selected_photo_share_render", "POST", {
        "p_source_id": src["id"], "p_target_id": dst["id"],
        "p_expected_source": src, "p_expected_target": dst,
        "p_expected_request": req, "p_expected_idea_payload": idea, "p_identity": identity,
    }, prefer="return=representation")
    if not isinstance(saved, list) or len(saved) != 1 or saved[0].get("output_id") != dst["id"]:
        raise SelectedPhotoJobConflict("shared render atomic checkpoint lost or unverified")
    actual = saved[0].get("committed_output") or {}
    props = actual.get("remotion_props") or {}
    bag = actual.get("error_messages") or {}
    if (actual.get("render_status") != "Rendered"
            or actual.get("output_status") != "Ready for Review"
            or actual.get("remotion_job_id") not in (None, "")
            or actual.get("final_file_url") != src.get("final_file_url")
            or actual.get("studio_preview_url") != src.get("studio_preview_url")
            or bag.get("Final_File_ID") != (src.get("error_messages") or {}).get("Final_File_ID")
            or props.get("shared_render_source_output_id") != src["id"]
            or props.get("shared_render_source_job_id") != job_id):
        raise SelectedPhotoJobConflict("shared render atomic readback mismatch")
    return actual
