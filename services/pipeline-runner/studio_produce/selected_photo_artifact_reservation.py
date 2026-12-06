"""#4090: canonical artifact reservation before any Drive create."""
from __future__ import annotations

import hashlib
import re

from studio_produce.context import load_request
from studio_produce.selected_photo_render import request_render_identity, source_receipt, render_receipt
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict

KEY = "Studio_Selected_Photo_R5_Artifact_Reservation"
SCHEMA = "studio.selected-photo-r5-artifact.1"


def reservation_binding(current, identity, *, job_id, status_url, folder_id, filename, content):
    row = current.get("_selected_photo_output_snapshot")
    if (not isinstance(row, dict) or not row.get("id")
            or row.get("airtable_record_id") != current.get("id")
            or source_receipt(current) != identity or render_receipt(current) != identity
            or row.get("remotion_job_id") != job_id
            or (row.get("error_messages") or {}).get("Remotion_Status_URL") != status_url
            or row.get("final_file_storage_status") != "Uploading"):
        raise SelectedPhotoJobConflict("selected-photo artifact authority snapshot unavailable")
    return {"schema": SCHEMA, "output_id": row["id"], "identity": identity,
            "job_id": job_id, "status_url": status_url, "folder_id": folder_id,
            "filename": filename, "sha256": hashlib.sha256(content).hexdigest(),
            "size_bytes": len(content)}


def checked_reservation(value, binding):
    if (not isinstance(value, dict)
            or {k: v for k, v in value.items() if k != "drive_id"} != binding
            or not isinstance(value.get("drive_id"), str)
            or not re.fullmatch(r"[A-Za-z0-9_-]{10,200}", value["drive_id"])):
        raise SelectedPhotoJobConflict("selected-photo artifact reservation conflict")
    return value


def reserve_artifact(client, current, identity, *, job_id, status_url, folder_id,
                     filename, content, allocate_id):
    binding = reservation_binding(current, identity, job_id=job_id, status_url=status_url,
                                  folder_id=folder_id, filename=filename, content=content)
    row = current["_selected_photo_output_snapshot"]
    request = load_request(client, identity["production_request_id"])
    ctx = request.get("_selected_photo_acceptance") or {}
    req, idea = ctx.get("request_snapshot"), ctx.get("idea_payload")
    if (request_render_identity(request) != identity
            or not isinstance(req, dict) or not isinstance(idea, dict)
            or req.get("id") != (current.get("_selected_photo_lineage") or {}).get("request_uuid")):
        raise SelectedPhotoJobConflict("selected-photo artifact authority changed")
    bag = row.get("error_messages") or {}
    candidate = None
    if KEY in bag:
        checked_reservation(bag[KEY], binding)
    else:
        candidate = allocate_id()
        if not isinstance(candidate, str) or not re.fullmatch(r"[A-Za-z0-9_-]{10,200}", candidate):
            raise SelectedPhotoJobConflict("selected-photo invalid reserved Drive ID")
    from supabase_pipeline import _rest
    saved = _rest(client._settings, "rpc/studio_4090_selected_photo_r5_artifact_reserve", "POST", {
        "p_output_id": row["id"], "p_expected_output": row, "p_expected_request": req,
        "p_expected_idea_payload": idea, "p_identity": identity, "p_job_id": job_id,
        "p_status_url": status_url, "p_candidate_drive_id": candidate,
        "p_folder_id": folder_id, "p_filename": filename,
        "p_sha256": binding["sha256"], "p_size_bytes": binding["size_bytes"],
    }, prefer="return=representation")
    if not isinstance(saved, list) or len(saved) != 1 or saved[0].get("output_id") != row["id"]:
        raise SelectedPhotoJobConflict("selected-photo artifact reservation lost or unverified")
    actual = checked_reservation(saved[0].get("artifact_reservation"), binding)
    if KEY in bag and actual != bag[KEY]:
        raise SelectedPhotoJobConflict("selected-photo artifact reservation changed")
    return actual


def verify_reservation_readback(current, identity, reservation, *, job_id, status_url,
                                folder_id, filename, content):
    binding = reservation_binding(current, identity, job_id=job_id, status_url=status_url,
                                  folder_id=folder_id, filename=filename, content=content)
    actual = checked_reservation((current["_selected_photo_output_snapshot"].get("error_messages") or {}).get(KEY), binding)
    if actual != reservation:
        raise SelectedPhotoJobConflict("selected-photo artifact reservation readback changed")
    return actual
