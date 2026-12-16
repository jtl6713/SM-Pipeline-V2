"""FB2 attached_media Invalid parameter — permanent media fence helpers."""

from __future__ import annotations

from typing import Any

from airtable.constants import CAROUSEL_SLIDES_TABLE
from fb.constants import PHOTO_STATUS_RETRY


def fb2_invalid_media_error(message: str | None, payload: Any = None) -> bool:
    """True when Graph rejected attached_media with a non-retryable Invalid parameter."""
    text = str(message or "")
    parts = [text]
    if isinstance(payload, dict):
        err = payload.get("error") if isinstance(payload.get("error"), dict) else {}
        parts.extend(
            [
                err.get("message"),
                err.get("error_user_msg"),
                err.get("error_user_title"),
                payload.get("message"),
            ]
        )
    blob = " ".join(str(part or "") for part in parts).casefold()
    return "invalid parameter" in blob


def fb_photo_ids_look_corrupted(ids: list[str] | None) -> bool:
    """Detect JS Number precision loss: every Meta id ends in 000 (10911 class)."""
    cleaned = [str(item or "").strip() for item in (ids or []) if str(item or "").strip()]
    if len(cleaned) < 2:
        return False
    return all(item.endswith("000") and item.isdigit() and len(item) >= 15 for item in cleaned)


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
