"""Selected-photo render handoff in existing source and Remotion receipts.

No renderer-side idempotency or new queue. The canonical request and typed
output/parent lineage are checked again before accepting a marked job.
"""
from __future__ import annotations

from render.fields import field, parse_json_field
from studio_produce.context import read_job, load_request
from studio_produce.selected_photo_identity import (
    SelectedPhotoJobConflict, verify_selected_photo_acceptance,
    verify_selected_photo_job, needs_selected_photo_acceptance,
)

KEY = "selected_photo_render_identity"


def request_render_identity(request):
    if not needs_selected_photo_acceptance(request):
        return None
    verify_selected_photo_acceptance(request)
    job = read_job(request)
    identity = verify_selected_photo_job(request, job)
    idea = request["_selected_photo_acceptance"]["idea"]
    return {**identity, "production_job_id": job["job_id"],
            "content_profile_id": idea["content_profile_id"]}


def _receipt(record, name):
    value = parse_json_field(field(record, name))
    return value.get(KEY) if isinstance(value, dict) else None


def source_receipt(output):
    return _receipt(output, "Selected_Assets_JSON")


def render_receipt(output):
    return _receipt(output, "Remotion_Props_JSON")


def assert_source_receipt(request, output):
    identity = request_render_identity(request)
    if identity is not None and source_receipt(output) != identity:
        raise SelectedPhotoJobConflict("selected-photo output package identity missing or changed")


def current_render_identity(client, output):
    source = source_receipt(output)
    saved = render_receipt(output)
    lineage = output.get("_selected_photo_lineage") or {}
    if lineage.get("request_uuid") and lineage.get("canonical_authority_verified") is not True:
        raise SelectedPhotoJobConflict("canonical render request authority unavailable")
    if source is None and saved is None:
        if lineage.get("canonical_versioned"):
            raise SelectedPhotoJobConflict("canonical selected-photo output receipt missing")
        return None
    if not isinstance(source, dict) or (saved is not None and saved != source):
        raise SelectedPhotoJobConflict("selected-photo render receipt changed")
    request_id = source.get("production_request_id")
    if not isinstance(request_id, str) or not request_id.startswith("rec"):
        raise SelectedPhotoJobConflict("selected-photo render request missing")
    request = load_request(client, request_id)
    identity = request_render_identity(request)
    request_uuid = (request.get("_selected_photo_acceptance") or {}).get("request_uuid")
    if (identity is None or identity != source or not request_uuid
            or lineage.get("request_uuid") != request_uuid
            or lineage.get("output_profile") != identity["content_profile_id"]
            or lineage.get("parent_profile") != identity["content_profile_id"]):
        raise SelectedPhotoJobConflict("selected-photo render ownership changed")
    return identity


def render_identity_error(client, output, expected, *, require_saved=False):
    try:
        current = current_render_identity(client, output)
        if current != expected or (expected is not None and require_saved
                                   and render_receipt(output) != expected):
            return "Selected-photo render identity changed"
    except SelectedPhotoJobConflict as exc:
        return str(exc)
    return None
