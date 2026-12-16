"""FB2 attached_media Invalid parameter fences (already-posted vs dead media)."""

from __future__ import annotations

from typing import Any

from airtable.constants import CAROUSEL_SLIDES_TABLE
from fb.constants import PHOTO_STATUS_RETRY


def _error_parts(message: str | None, payload: Any = None) -> dict[str, str]:
    text = str(message or "")
    err: dict[str, Any] = {}
    payload_message = ""
    if isinstance(payload, dict):
        raw = payload.get("error")
        if isinstance(raw, dict):
            err = raw
        payload_message = str(payload.get("message") or "")
    return {
        "message": text,
        "graph_message": str(err.get("message") or payload_message or ""),
        "user_msg": str(err.get("error_user_msg") or err.get("error_user_title") or ""),
        "subcode": str(err.get("error_subcode") or ""),
        "code": str(err.get("code") or ""),
    }


def fb2_graph_error_blob(message: str | None, payload: Any = None) -> str:
    parts = _error_parts(message, payload)
    return " ".join(parts.values()).casefold()


def fb2_invalid_media_error(message: str | None, payload: Any = None) -> bool:
    """True when Graph rejected attached_media with Invalid parameter (any subclass)."""
    return "invalid parameter" in fb2_graph_error_blob(message, payload)


def fb2_already_posted_error(message: str | None, payload: Any = None) -> bool:
    """Graph 1366051: unpublished photo objects were already consumed by a Page post."""
    parts = _error_parts(message, payload)
    blob = fb2_graph_error_blob(message, payload)
    if parts["subcode"] == "1366051":
        return True
    return "already posted" in blob or "photos were already posted" in blob


def fb2_error_operator_message(message: str | None, payload: Any = None) -> str:
    """Prefer Graph user-facing text + subcode so Home/Desk see the real reason."""
    parts = _error_parts(message, payload)
    base = str(message or "").strip() or "FB2 Attached Media publish failed."
    detail = parts["user_msg"] or parts["graph_message"]
    sub = parts["subcode"]
    bits = [base]
    if detail and detail.casefold() not in base.casefold():
        bits.append(detail)
    if sub:
        bits.append(f"subcode={sub}")
    return " ".join(bits)


def clear_slide_unpublished_photo_ids(client: Any, slides: list[dict[str, Any]]) -> int:
    """Drop unpublished Page photo ids so FB1 recreates them. Never stamps Published."""
    cleared = 0
    for slide in slides or []:
        slide_id = str(slide.get("id") or "").strip()
        if not slide_id:
            continue
        fields = slide.get("fields") if isinstance(slide.get("fields"), dict) else {}
        photo_id = str(fields.get("FB_Photo_ID") or "").strip()
        status = str(fields.get("FB_Photo_Status") or "").strip()
        if not photo_id and status == PHOTO_STATUS_RETRY:
            continue
        client.update_record(
            CAROUSEL_SLIDES_TABLE,
            slide_id,
            {
                "FB_Photo_ID": "",
                "FB_Photo_Status": PHOTO_STATUS_RETRY,
                "FB_Photo_Created_At": None,
                "FB_Photo_Error_Message": "cleared after FB2 Invalid parameter; recreate unpublished photo",
            },
            typecast=True,
        )
        cleared += 1
    return cleared
