"""#4056: finish an already uploaded Reel once, under a canonical durable claim.

Only the proven title-rejection signature is automatically resumed. All
uncertain states remain visible; neither a lost response nor an expired lock
authorizes another finish. This module never starts a session or uploads media.
"""
from __future__ import annotations

import ast
import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import quote
from uuid import uuid4

from fbs3.graph import FacebookReelClient, FacebookReelError
from fbs3.caption import reel_description
from item4.settings import PipelineSettings
from publish.destinations import destination_value
from supabase_pipeline import _rest, supabase_configured, studio_write_source

MARKER = "QA_FBS3_Saved_Finish_v1"
LOCK = "FBS3-SAVED-FINISH"
VERIFY_STAGE = "FBS3_FINISH_VERIFY_ONLY"
MAX_CHECKS = 8
MARKETS = {"Chicago": "chicago", "Los Angeles": "la", "Miami": "miami", "New York City": "nyc"}
COLUMNS = (
    "airtable_record_id,output_number,content_profile_id,platform,platform_output_type,"
    "output_status,review_status,render_status,publish_status,publish_method,"
    "auto_publish_enabled,do_not_publish,test_run_id,published_at,platform_post_url,"
    "publish_hold_set_at,publish_hold_reason,publish_retry_eligible,publish_next_retry_at,"
    "scheduled_post_date,studio_scheduled_at,publish_asset_url,output_title,"
    "output_caption,output_hashtags,error_messages,updated_at"
)


def _now():
    return datetime.now(timezone.utc)


def _time(value):
    try:
        result = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return result if result.tzinfo else None
    except (TypeError, ValueError):
        return None


def _bag(row):
    return row.get("error_messages") or {}


def _phase(data, name):
    status = data.get("status")
    value = status.get(name) if isinstance(status, dict) else None
    return value.get("status") if isinstance(value, dict) else value


def pending_finish(data, video_id):
    return (str(data.get("id") or "") == video_id
            and isinstance(data.get("status"), dict)
            and data["status"].get("video_status") == "upload_complete"
            and _phase(data, "uploading_phase") == "complete"
            and _phase(data, "processing_phase") == "not_started"
            and _phase(data, "publishing_phase") == "not_started")


def published(data, video_id):
    return (str(data.get("id") or "") == video_id
            and _phase(data, "publishing_phase") == "complete"
            and bool(str(data.get("permalink_url") or "").strip()))


def title_rejection(bag):
    raw = bag.get("FB_Slideshow_Response_JSON")
    if isinstance(raw, str):
        if len(raw) > 20000:
            return False
        try:
            raw = json.loads(raw)
        except ValueError:
            try:
                raw = ast.literal_eval(raw)
            except (ValueError, SyntaxError):
                return False
    error = raw.get("error") if isinstance(raw, dict) else None
    return (isinstance(error, dict) and str(error.get("code")) == "100"
            and str(error.get("error_subcode")) == "1363143")


def _base(record_id):
    if not re.fullmatch(r"rec[A-Za-z0-9]{14}", record_id):
        raise ValueError("invalid_output_identity")
    return "platform_outputs?airtable_record_id=eq." + quote(record_id, safe="")


def _read(settings, record_id):
    rows = _rest(settings, _base(record_id) + "&select=" + COLUMNS + "&limit=2", "GET")
    if not isinstance(rows, list) or len(rows) != 1 or rows[0].get("airtable_record_id") != record_id:
        raise ValueError("canonical_output_unavailable")
    row = rows[0]
    if not row.get("updated_at") or not isinstance(row.get("error_messages"), dict):
        raise ValueError("canonical_revision_unavailable")
    return row


def _cas(settings, row, changes, bag):
    # Exact revision and state are compared atomically. Do not put the full
    # potentially huge metadata bag (or approved copy) in an HTTP query string.
    where = (_base(row["airtable_record_id"])
             + "&updated_at=eq." + quote(str(row["updated_at"]), safe="")
             + "&content_profile_id=eq." + quote(str(row["content_profile_id"]), safe="")
             + "&publish_status=eq." + quote(str(row["publish_status"]), safe="")
             + "&do_not_publish=eq.false&auto_publish_enabled=eq.true"
             + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
             + "&published_at=is.null&publish_hold_set_at=is.null"
             + "&error_messages-%3E%3EFB_Slideshow_Meta_Video_ID=eq." + quote(_video(row), safe="")
             + "&error_messages-%3E%3EPublish_Error_Stage=eq." + quote(str(_bag(row)["Publish_Error_Stage"]), safe=""))
    patch = {**changes, "error_messages": bag, "updated_at": _now().isoformat()}
    result = _rest(settings, where + "&select=" + COLUMNS, "PATCH", patch, prefer="return=representation")
    if (not isinstance(result, list) or len(result) != 1
            or result[0].get("airtable_record_id") != row["airtable_record_id"]
            or result[0].get("error_messages") != bag):
        raise ValueError("canonical_claim_or_write_unconfirmed")
    return result[0]


def _approved(row, now):
    b = _bag(row)
    due = _time(row.get("scheduled_post_date"))
    receipt = b.get("SM_Factory_Supabase_Approval_Receipt")
    return (row.get("platform") == "Facebook" and row.get("platform_output_type") == "Facebook Reel"
            and row.get("output_status") == "Approved for Publishing"
            and row.get("review_status") == "Approved" and row.get("render_status") == "Rendered"
            and row.get("publish_method") == "Automated"
            and row.get("auto_publish_enabled") is True and row.get("do_not_publish") is False
            and not row.get("test_run_id") and not row.get("published_at") and not row.get("platform_post_url")
            and not row.get("publish_hold_set_at") and not row.get("publish_hold_reason")
            and not any(b.get(key) for key in ("Studio_Render_Review_Hold_Active", "Studio_Render_Review_Hold_ID",
                                              "Studio_Review_Hold_ID", "Studio_Review_Hold_Owner", "Studio_Render_Review_Hold_Owner"))
            and due is not None and due <= now and _time(row.get("studio_scheduled_at")) == due
            and str(row.get("publish_asset_url") or "").startswith("https://media.chicagoshining.com/publish/")
            and isinstance(receipt, dict) and receipt.get("authority") == "supabase"
            and receipt.get("scheduled") is True and receipt.get("published") is False
            and receipt.get("output_record_id") == row["airtable_record_id"]
            and str(receipt.get("output_number")) == str(row.get("output_number"))
            and bool(receipt.get("request_id")) and _time(receipt.get("scheduled_for")) == due)


def _video(row):
    b = _bag(row)
    video_id = str(b.get("FB_Slideshow_Meta_Video_ID") or "")
    if not re.fullmatch(r"\d{6,30}", video_id):
        raise ValueError("saved_video_identity_invalid")
    if any(b.get(key) and str(b[key]) != video_id for key in ("Platform_Post_ID", "Platform_Media_ID")):
        raise ValueError("saved_video_identity_conflict")
    return video_id


def _graph(client, settings, row, video_id):
    profile_id = str(row.get("content_profile_id") or "")
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", profile_id):
        raise ValueError("profile_identity_invalid")
    profiles = _rest(settings, "content_profiles?id=eq." + quote(profile_id, safe="")
                     + "&select=id,airtable_record_id,market_name,active&limit=2", "GET")
    if not isinstance(profiles, list) or len(profiles) != 1:
        raise ValueError("profile_unavailable")
    profile = profiles[0]
    theme = MARKETS.get(profile.get("market_name"))
    if (profile.get("id") != profile_id or profile.get("active") is not True or not theme
            or _bag(row)["SM_Factory_Supabase_Approval_Receipt"].get("profile_record_id") != profile.get("airtable_record_id")):
        raise ValueError("profile_receipt_mismatch")
    conflict = _rest(settings, "platform_outputs?airtable_record_id=neq." + quote(row["airtable_record_id"], safe="")
                     + "&or=(error_messages-%3E%3EFB_Slideshow_Meta_Video_ID.eq." + video_id
                     + ",error_messages-%3E%3EPlatform_Post_ID.eq." + video_id
                     + ",error_messages-%3E%3EPlatform_Media_ID.eq." + video_id + ")&select=airtable_record_id&limit=1", "GET")
    if conflict != []:
        raise ValueError("duplicate_or_unverified_video_owner")
    config = PipelineSettings(client)
    page = destination_value(config, "FACEBOOK_PAGE_ID", theme)
    token = destination_value(config, "FACEBOOK_PAGE_ACCESS_TOKEN", theme)
    version = destination_value(config, "FACEBOOK_GRAPH_API_VERSION", theme) or "v25.0"
    if not re.fullmatch(r"\d{5,25}", page) or not token or not re.fullmatch(r"v\d+\.\d+", version):
        raise ValueError("owner_config_unavailable")
    graph = FacebookReelClient(page_id=page, token=token, version=version)
    if not graph.verify_page_owner():
        raise ValueError("page_owner_unverified")
    return graph


def _status(graph, video_id):
    code, data = graph.video_status(video_id)
    if not (200 <= code < 300 and isinstance(data, dict) and str(data.get("id") or "") == video_id):
        raise ValueError("provider_video_unverified")
    return data


def _published_write(settings, row, video_id, marker):
    bag = {**_bag(row), MARKER: {**marker, "state": "provider_publishing_complete", "verified_at": _now().isoformat()},
           "Platform_Post_ID": video_id, "FB_Slideshow_Status": "Published",
           "Publish_Error_Stage": "", "Publish_Error_Message": "", "FB_Slideshow_Error_Message": "",
           "Publish_Locked_By": "", "Publish_Locked_At": None, "Publish_Started_At": None,
           "Manual_Fallback_Required": False, "FB_Slideshow_Last_Checked_At": _now().isoformat()}
    permalink = "https://www.facebook.com/reel/" + video_id + "/"
    _cas(settings, row, {"publish_status": "Published", "output_status": "Published",
                         "fb_publish_status": "Published", "published_at": _now().isoformat(),
                         "platform_post_url": permalink, "publish_retry_eligible": False,
                         "publish_next_retry_at": None}, bag)
    return {"processed": True, "video_id": video_id, "permalink": permalink}


def _park(settings, row, marker, reason, *, rate_limited=False):
    bag = {**_bag(row), MARKER: {**marker, "state": "needs_review_no_replay", "reason": reason},
           "FB_Slideshow_Status": "Failed", "Publish_Error_Stage": "FBS3_RATE_LIMIT" if rate_limited else VERIFY_STAGE,
           "Publish_Error_Message": reason, "Publish_Locked_By": "", "Publish_Locked_At": None,
           "Publish_Started_At": None, "Manual_Fallback_Required": True}
    _cas(settings, row, {"publish_status": "Failed", "fb_publish_status": "Failed",
                         "publish_retry_eligible": False, "publish_next_retry_at": None}, bag)
    return {"processed": False, "reason": reason, "saved_session_no_replay": True}


def process_saved_finish(client, record_id, *, dry_run=False):
    """Handle exact saved FBS3 finish retries; no public test calls."""
    settings = getattr(client, "_settings", {}) or {}
    if studio_write_source(settings) != "supabase" or not supabase_configured(settings):
        return {"processed": False, "reason": "saved_session_authority_unavailable"}
    try:
        row = _read(settings, record_id)
        b = _bag(row)
        now = _now()
        if not _approved(row, now):
            return {"processed": False, "reason": "saved_session_approval_or_hold_unverified"}
        video_id = _video(row)
        retry_at = _time(row.get("publish_next_retry_at"))
        if (b.get(MARKER) or b.get("Publish_Error_Stage") != "FBS3_FINISH"
                or b.get("FB_Slideshow_Status") != "Retry Pending" or row.get("publish_status") != "Failed"
                or row.get("publish_retry_eligible") is not True or not retry_at or retry_at > now
                or b.get("Publish_Locked_By") or b.get("Publish_Locked_At") or b.get("Publish_Started_At")):
            return {"processed": False, "reason": "saved_session_retry_not_admitted"}
        if dry_run:
            return {"processed": False, "dry_run": True, "resume": True, "video_id": video_id}
        try:
            graph = _graph(client, settings, row, video_id)
            remote = _status(graph, video_id)
        except Exception:
            # Bounded pre-claim reads, not a provider attempt. Preserve the original
            # actionable stage until the read budget is exhausted.
            check = int(b.get("QA_FBS3_Saved_Finish_Precheck_Count") or 0) + 1
            if check >= 3:
                return _park(settings, row, {"video_id": video_id, "precheck_count": check},
                             "saved_session_owner_or_remote_unverified")
            _cas(settings, row, {"publish_next_retry_at": (now + timedelta(minutes=5)).isoformat()},
                 {**b, "QA_FBS3_Saved_Finish_Precheck_Count": check})
            return {"processed": False, "reason": "saved_session_precheck_deferred"}
        if published(remote, video_id):
            return _published_write(settings, row, video_id, {"state": "already_published", "video_id": video_id})
        if not pending_finish(remote, video_id) or not title_rejection(b):
            # No automatic replay for an unrecognized provider failure or phase.
            return _park(settings, row, {"video_id": video_id, "prior_stage": b.get("Publish_Error_Stage"),
                                         "prior_error": b.get("Publish_Error_Message")},
                         "saved_session_requires_provider_review")
        if not 1 <= int(b.get("FB_Slideshow_Attempt_Count") or 0) < 3:
            return _park(settings, row, {"video_id": video_id}, "saved_session_attempt_budget_exhausted")
        title_source = next((str(v).strip() for v in (row.get("output_title"), b.get("Title_Text"), row.get("output_caption")) if str(v or "").strip()), "Facebook Reel")
        title = " ".join(str(title_source).split()).encode("utf-8")[:80].decode("utf-8", errors="ignore").strip() or "Facebook Reel"
        description = reel_description({"fields": {"Output_Caption": row.get("output_caption"), "Output_Hashtags": row.get("output_hashtags")}})
        if not description:
            return _park(settings, row, {"video_id": video_id}, "saved_session_caption_unavailable")
        marker = {"state": "claimed_no_replay", "claim_id": uuid4().hex, "video_id": video_id,
                  "claimed_at": now.isoformat(), "checks": 0, "prior_stage": b.get("Publish_Error_Stage"),
                  "prior_error": b.get("Publish_Error_Message"), "prior_response": b.get("FB_Slideshow_Response_JSON")}
        claim_bag = {**b, MARKER: marker, "Publish_Locked_By": LOCK, "Publish_Locked_At": now.isoformat(),
                     "FB_Slideshow_Status": "Reel Processing", "Publish_Error_Stage": VERIFY_STAGE,
                     "FB_Slideshow_Attempt_Count": int(b["FB_Slideshow_Attempt_Count"]) + 1,
                     "Publish_Attempt_Count": int(b.get("Publish_Attempt_Count") or 0) + 1,
                     "Studio_Publish_Dispatch_Count": int(b.get("Studio_Publish_Dispatch_Count") or 0) + 1}
        claimed = _cas(settings, row, {"publish_retry_eligible": False,
                                       "publish_next_retry_at": (now + timedelta(minutes=3)).isoformat()}, claim_bag)
        # A crash after claim is GET-only forever. Never expire into a resend.
        fresh = _read(settings, record_id)
        if fresh != claimed or not _approved(fresh, _now()) or not pending_finish(_status(graph, video_id), video_id):
            return {"processed": False, "reason": "saved_finish_claim_drift_no_replay"}
        result = "uncertain"
        try:
            response = graph.finish(video_id=video_id, title=title, description=description)
            result = "accepted" if response.get("success") is True else "uncertain"
        except FacebookReelError as exc:
            error = (exc.payload or {}).get("error") or {}
            if str(error.get("code")) == "368" or str(error.get("error_subcode")) == "1390008":
                return _park(settings, fresh, marker, "saved_finish_rate_limit_requires_review", rate_limited=True)
            if str(exc.status_code).isdigit() and 400 <= int(exc.status_code) < 500:
                return _park(settings, fresh, marker, "saved_finish_rejected_no_replay")
        except Exception:
            pass  # Ambiguous transport outcome; GET-only reconciliation follows.
        receipt = {**marker, "state": "finish_attempted_no_replay", "finish_result": result}
        _cas(settings, fresh, {"publish_status": "Publishing", "fb_publish_status": "Publishing Slideshow Reel",
                               "publish_retry_eligible": False, "publish_next_retry_at": _now().isoformat()},
             {**claim_bag, MARKER: receipt, "Publish_Locked_By": "", "Publish_Locked_At": None})
        return {"processed": True, "needs_poll": True, "video_id": video_id,
                "saved_session_finish_attempted": True}
    except Exception:
        return {"processed": False, "reason": "saved_session_verification_or_claim_unavailable_no_replay"}


def poll_saved_finish(client, record_id, *, dry_run=False):
    """GET-only, bounded reconciliation of a durable finish claim (including crash)."""
    settings = getattr(client, "_settings", {}) or {}
    if not supabase_configured(settings):
        return {"processed": False, "reason": "saved_finish_poll_authority_unavailable"}
    try:
        row = _read(settings, record_id)
        b = _bag(row)
        marker = b.get(MARKER)
        now = _now()
        if not isinstance(marker, dict) or marker.get("state") not in ("claimed_no_replay", "finish_attempted_no_replay"):
            return {"processed": False, "reason": "saved_finish_poll_not_admitted"}
        if not _approved(row, now) or b.get("Publish_Error_Stage") != VERIFY_STAGE:
            return {"processed": False, "reason": "saved_finish_poll_approval_or_state_changed"}
        video_id = _video(row)
        if marker.get("video_id") != video_id or not marker.get("claim_id"):
            return {"processed": False, "reason": "saved_finish_poll_identity_conflict"}
        lock_at = _time(b.get("Publish_Locked_At"))
        if b.get("Publish_Locked_By") and (b.get("Publish_Locked_By") != LOCK or not lock_at or now < lock_at + timedelta(minutes=3)):
            return {"processed": False, "reason": "saved_finish_claim_active"}
        retry_at = _time(row.get("publish_next_retry_at"))
        if retry_at and retry_at > now:
            return {"processed": False, "reason": "saved_finish_poll_cooldown"}
        if dry_run:
            return {"processed": False, "dry_run": True, "video_id": video_id}
        checks = int(marker.get("checks") or 0)
        try:
            remote = _status(_graph(client, settings, row, video_id), video_id)
        except Exception:
            remote = {}
        if published(remote, video_id):
            return _published_write(settings, row, video_id, marker)
        if checks + 1 >= MAX_CHECKS or _phase(remote, "publishing_phase") == "error" or _phase(remote, "processing_phase") == "error":
            return _park(settings, row, {**marker, "checks": checks + 1}, "saved_finish_publication_unconfirmed_no_replay")
        _cas(settings, row, {"publish_retry_eligible": False, "publish_next_retry_at": (now + timedelta(minutes=2)).isoformat()},
             {**b, MARKER: {**marker, "checks": checks + 1}, "Publish_Locked_By": "", "Publish_Locked_At": None})
        return {"processed": True, "still_processing": True, "video_id": video_id}
    except Exception:
        return {"processed": False, "reason": "saved_finish_poll_unavailable_no_replay"}
