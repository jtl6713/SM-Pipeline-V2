"""Status-only finalization of an already published Story, with canonical CAS.

The Story provider writers persist Output_Status=Published, Published_At and
their exact post/media IDs only after successful publication. A Page-post
permalink is not required for a Story. Never call Graph from this path.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from urllib.parse import quote

from supabase_pipeline import _rest

SELECT = (
    "id,airtable_record_id,platform,platform_output_type,output_status,"
    "publish_status,fb_publish_status,published_at,platform_post_url,"
    "review_status,do_not_publish,test_run_id,publish_hold_reason,"
    "publish_hold_set_at,updated_at,error_messages,publish_retry_eligible,"
    "publish_next_retry_at,content_profile_id,content_item_id"
)


def _id(value):
    return isinstance(value, str) and bool(re.fullmatch(r"\d{6,30}", value))


def _time(value):
    try:
        t = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return t if t.tzinfo else None
    except (ValueError, TypeError):
        return None


def story_finalization_patch(row, now):
    """Require durable native publication evidence, not a mere upload ID."""
    bag = row.get("error_messages")
    if not isinstance(bag, dict):
        return None
    platform = row.get("platform")
    if (platform, row.get("platform_output_type")) not in {
        ("Facebook", "Facebook Story"), ("Instagram", "Instagram Story")
    }:
        return None
    stamp = _time(row.get("published_at"))
    if (
        row.get("output_status") != "Published"
        or row.get("publish_status") != "Publishing"
        or row.get("fb_publish_status") != "Published Pending Finalize"
        or bag.get("Publish_Error_Stage") != "FB3_FINALIZE"
        or not stamp or stamp > now
        or row.get("review_status") != "Approved"
        or row.get("do_not_publish") is not False
        or row.get("test_run_id") or row.get("publish_hold_reason")
        or row.get("publish_hold_set_at")
        or not row.get("content_profile_id") or not row.get("content_item_id")
        or bag.get("Publish_Locked_By") or bag.get("Publish_Locked_At")
        or bag.get("Replace_Transaction_ID") or bag.get("Replace_Fingerprint")
        or bag.get("Studio_Render_Review_Hold_Active")
        or bag.get("Studio_Render_Review_Hold_ID")
    ):
        return None
    post, media = bag.get("Platform_Post_ID"), bag.get("Platform_Media_ID")
    if not _id(post) or not _id(media):
        return None
    if platform == "Instagram":
        # The native AP1-IGS poll result records the actual publish response,
        # distinct from the earlier container creation response.
        container = bag.get("IG_Story_Container_ID")
        response = str(bag.get("IG_Story_Response_JSON") or "")
        if (
            post != media or post != bag.get("IG_Story_Post_ID")
            or not _id(container) or container == post
            or bag.get("IG_Story_Status") != "Published"
            or _time(bag.get("IG_Story_Published_At")) != stamp
            or f"Container ID: {container}" not in response
            or f"Published Story ID: {post}" not in response
            or not re.search(r"Publish response: \{'id': '" + re.escape(post) + r"'\}", response)
        ):
            return None
    elif post == media:
        # Native Facebook Story finish requires a post ID, not just video_id.
        return None
    evidence = {
        "version": "native-story-finalization-v1", "platform": platform,
        "post_id": post, "media_id": media,
        "published_at": row["published_at"], "provider_writes": 0,
        "source": "persisted_native_story_publication",
        "finalized_at": now.isoformat(),
    }
    updated = dict(bag)
    updated.update(
        Publish_Error_Stage="", Publish_Error_Message="",
        Publish_Locked_By="", Publish_Locked_At=None,
        Studio_Native_Story_Finalization_Receipt=evidence,
    )
    # Typed fields are canonical. Remove the FB3 state from Instagram rather
    # than stamping it with a Facebook-specific terminal status.
    return {
        "publish_status": "Published",
        "fb_publish_status": "Published" if platform == "Facebook" else None,
        "publish_retry_eligible": False, "publish_next_retry_at": None,
        "updated_at": now.isoformat(), "error_messages": updated,
    }


def _filter(key, value):
    if value is None:
        return key + "=is.null"
    if isinstance(value, (dict, list, bool)):
        value = json.dumps(value, separators=(",", ":"), ensure_ascii=False)
    return key + "=eq." + quote(str(value), safe="")


def finalize_saved_story(settings, record_id, *, rest=_rest, now=None, dry_run=False):
    """Read, exact CAS, readback; never replay, create, or change media."""
    now = now or datetime.now(timezone.utc)
    if not re.fullmatch(r"rec[A-Za-z0-9]{14}", str(record_id)):
        return {"processed": False, "reason": "story_identity_invalid"}
    query = "platform_outputs?airtable_record_id=eq." + record_id + "&select=" + SELECT
    rows = rest(settings, query + "&limit=2", "GET")
    if not isinstance(rows, list) or len(rows) != 1:
        return {"processed": False, "reason": "story_identity_unverified"}
    row = rows[0]
    if row.get("airtable_record_id") != record_id or not row.get("id") or not row.get("updated_at"):
        return {"processed": False, "reason": "story_identity_unverified"}
    patch = story_finalization_patch(row, now)
    if patch is None:
        return {"processed": False, "reason": "story_receipt_not_eligible"}
    if dry_run:
        return {"processed": False, "dry_run": True, "eligible": True}
    keys = SELECT.split(",")
    if any(key not in row for key in keys):
        return {"processed": False, "reason": "story_projection_incomplete"}
    selector = "platform_outputs?" + "&".join(_filter(key, row[key]) for key in keys)
    if len(selector) > 16000:
        return {"processed": False, "reason": "story_cas_too_large"}
    written = rest(settings, selector + "&select=id", "PATCH", patch, prefer="return=representation")
    if not isinstance(written, list) or len(written) != 1 or written[0].get("id") != row["id"]:
        return {"processed": False, "reason": "story_state_changed"}
    fresh = rest(settings, query + "&limit=2", "GET")
    if not isinstance(fresh, list) or len(fresh) != 1:
        return {"processed": False, "reason": "story_readback_unverified"}
    observed = fresh[0]
    if (observed.get("id") != row["id"]
        or any(observed.get(k) != row.get(k) for k in (
            "published_at", "platform_post_url", "platform", "platform_output_type",
            "content_profile_id", "content_item_id", "output_status"))
        or any(observed.get(k) != patch[k] for k in (
            "publish_status", "fb_publish_status", "publish_retry_eligible", "publish_next_retry_at"))
        or observed.get("error_messages", {}).get("Studio_Native_Story_Finalization_Receipt")
        != patch["error_messages"]["Studio_Native_Story_Finalization_Receipt"]):
        return {"processed": False, "reason": "story_readback_unverified"}
    return {"processed": True, "published": True, "story_receipt_finalized": True, "provider_writes": 0}
