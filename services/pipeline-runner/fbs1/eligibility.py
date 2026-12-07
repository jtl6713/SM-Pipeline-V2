from __future__ import annotations

import re
from typing import Any

from asset.helpers import as_bool
from ap0.public_mp4 import is_public_publish_url
from fbs1.constants import STATUS_READY_TO_RENDER, STATUS_RENDERING, STATUS_RETRY_PENDING
from render.fields import field_str

_DRIVE_FILE_ID = re.compile(r"drive\.google\.com/file/d/([A-Za-z0-9_-]+)")


def drive_final_file_id(record: dict[str, Any]) -> str:
    """Drive file id from Final_File_ID, or the id embedded in Final_File_URL."""
    explicit = field_str(record, "Final_File_ID")
    if explicit:
        return explicit
    match = _DRIVE_FILE_ID.search(field_str(record, "Final_File_URL"))
    return match.group(1) if match else ""


def _ci(value: Any) -> str:
    return str(value or "").strip().casefold()



def hosted_finished_reel_url(record: dict[str, Any]) -> str:
    """Exact approved finished-video passthrough; never restart a provider session."""
    fields = record.get("fields", {})
    notes = field_str(record, "Output_Notes")
    final = field_str(record, "Final_File_URL")
    asset = field_str(record, "Publish_Asset_URL")
    slideshow = field_str(record, "FB_Slideshow_Public_URL")
    if not (
        _ci(field_str(record, "Platform")) == "facebook"
        and _ci(field_str(record, "Platform_Output_Type")) == "facebook reel"
        and _ci(field_str(record, "Output_Status")) == "approved for publishing"
        and _ci(field_str(record, "Review_Status")) == "approved"
        and as_bool(fields.get("Auto_Publish_Enabled"), False)
        and not as_bool(fields.get("Do_Not_Publish"), False)
        and "origin=az-finished-video" in notes and "ez-input=finished-video" in notes
        and not drive_final_file_id(record)
        and is_public_publish_url(final)
        and re.fullmatch(r"https://media\.chicagoshining\.com/studio/previews/finished-video/rec[A-Za-z0-9]{14}/[A-Za-z0-9_-]+\.mp4", final)
        and asset == final
        and (not slideshow or slideshow == final)
    ):
        return ""
    if any(field_str(record, key) for key in (
        "Platform_Post_ID", "Platform_Media_ID", "Platform_Post_URL", "Published_At",
        "FB_Slideshow_Meta_Video_ID", "FB_Slideshow_Meta_Upload_URL",
        "Publish_Locked_At", "Publish_Locked_By", "Studio_Publish_Hold_Reason",
        "Publish_Hold_Reason", "Studio_Render_Review_Hold_ID", "Studio_Review_Hold_ID",
    )):
        return ""
    if as_bool(fields.get("Studio_Render_Review_Hold_Active"), False):
        return ""
    if str(fields.get("FB_Slideshow_Attempt_Count") or "0") != "0":
        return ""
    return final


def finished_reel_preprovider_staging_failure(record: dict[str, Any]) -> bool:
    """Recover only the known missing-Drive staging failure, not a Graph retry."""
    return bool(
        hosted_finished_reel_url(record)
        and _ci(field_str(record, "FB_Slideshow_Status")) == "retry pending"
        and _ci(field_str(record, "Publish_Status")) == "failed"
        and field_str(record, "Publish_Error_Stage") in {"FBS2_DIRECT_DRIVE", "RESCUE_SKIP"}
        and field_str(record, "Publish_Asset_Error_Message")
        == "FBS2 could not stage the Facebook Reel. No Drive file id on the final file."
        and field_str(record, "FB_Slideshow_Error_Message")
        == "FBS2 direct final-MP4 staging found neither Final_File_ID nor a Drive file id in Final_File_URL."
        and str(record.get("fields", {}).get("FB_Slideshow_Attempt_Count")) == "0"
    )


def create_eligibility_reason(record: dict[str, Any]) -> str | None:
    """Return a skip reason, or None when Make FBS1 would lock the output."""
    if not str(record.get("id") or "").strip():
        return "missing_record_id"
    if _ci(field_str(record, "Platform")) != "facebook":
        return "not_facebook"
    status = field_str(record, "FB_Slideshow_Status")
    if _ci(status) == _ci(STATUS_RETRY_PENDING) and "fbs1" in _ci(field_str(record, "Publish_Error_Stage")):
        return None
    if as_bool(record.get("fields", {}).get("Do_Not_Publish"), False):
        return "do_not_publish"
    if _ci(field_str(record, "FB_Resolved_Publish_Mode")) != "slideshow reel":
        return "not_slideshow_reel"
    if _ci(status) != _ci(STATUS_READY_TO_RENDER):
        return "slideshow_status_not_ready_to_render"
    if field_str(record, "Platform_Post_ID"):
        return "already_has_platform_post"
    return None


def poll_eligibility_reason(record: dict[str, Any]) -> str | None:
    """Return a skip reason, or None when Make FBS2 would poll the Remotion job."""
    if not str(record.get("id") or "").strip():
        return "missing_record_id"
    status = field_str(record, "FB_Slideshow_Status")
    has_status_url = bool(field_str(record, "FB_Slideshow_Render_Status_URL"))
    if _ci(status) == _ci(STATUS_RENDERING) and has_status_url:
        return None
    if (
        _ci(status) == _ci(STATUS_RETRY_PENDING)
        and "fbs2" in _ci(field_str(record, "Publish_Error_Stage"))
        and has_status_url
    ):
        return None
    if _ci(status) != _ci(STATUS_RENDERING) and _ci(status) != _ci(STATUS_RETRY_PENDING):
        return "slideshow_status_not_rendering"
    if not has_status_url:
        return "missing_slideshow_status_url"
    return "fbs2_retry_stage_mismatch"


def stage_eligibility_reason(record: dict[str, Any]) -> str | None:
    """Return a skip reason, or None when Make FBS2 would stage an existing R5 MP4."""
    if not str(record.get("id") or "").strip():
        return "missing_record_id"
    if _ci(field_str(record, "Platform")) != "facebook":
        return "not_facebook"
    if _ci(field_str(record, "Platform_Output_Type")) != "facebook reel":
        return "not_facebook_reel"
    if _ci(field_str(record, "Output_Status")) != "approved for publishing":
        return "output_not_approved_for_publishing"
    if _ci(field_str(record, "Review_Status")) != "approved":
        return "review_not_approved"
    if field_str(record, "Platform_Post_ID"):
        return "already_has_platform_post"
    if as_bool(record.get("fields", {}).get("Do_Not_Publish"), False):
        return "do_not_publish"
    if hosted_finished_reel_url(record):
        status = _ci(field_str(record, "FB_Slideshow_Status"))
        if status == "retry pending" and not finished_reel_preprovider_staging_failure(record):
            return "finished_reel_retry_requires_reconciliation"
        if status not in {"", "video ready", "ready to render", "ready for assets", "retry pending"}:
            return "finished_reel_provider_state_exists"
        return None
    if "origin=az-finished-video" in field_str(record, "Output_Notes") and not drive_final_file_id(record):
        return "finished_reel_asset_or_approval_unverified"
    if not drive_final_file_id(record):
        return "missing_final_file_id"
    if field_str(record, "Publish_Asset_URL"):
        return "already_has_publish_asset"
    if field_str(record, "FB_Slideshow_Public_URL"):
        return "already_has_slideshow_public_url"
    return None
