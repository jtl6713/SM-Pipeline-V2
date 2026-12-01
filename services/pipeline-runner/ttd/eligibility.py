from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from asset.helpers import as_bool
from render.fields import field_str
from ttd.constants import (
    IMAGE_PUBLISH_MODE,
    MANUAL_REQUIRED,
    STAGE_CAPACITY,
    STAGE_TTD0,
    STAGE_TTD1,
    STAGE_TTD2,
    STAGE_TTD3,
    STATUS_DELIVERED,
    STATUS_MANUAL_RECEIVED,
    STATUS_PROCESSING,
    STATUS_READY_FOR_ASSETS,
    STATUS_READY_FOR_DELIVERY,
    STATUS_NEEDS_ASSET_REPAIR,
    STATUS_RETRY,
    STATUS_WAITING_FOR_SCHEDULE,
    TIKTOK_INBOX_LEAD_MINUTES,
)


def _ci(value: Any) -> str:
    return str(value or "").strip().casefold()


def replace_mismatch(
    record: dict[str, Any],
    *,
    replace_transaction_id: str | None = None,
    replace_fingerprint: str | None = None,
) -> bool:
    return (
        str(replace_transaction_id or "").strip() != field_str(record, "Replace_Transaction_ID")
        or str(replace_fingerprint or "").strip() != field_str(record, "Replace_Fingerprint")
    )


def error_stage_starts(record: dict[str, Any], prefix: str) -> bool:
    return _ci(field_str(record, "Publish_Error_Stage")).startswith(_ci(prefix))


def is_retry_for(record: dict[str, Any], prefix: str) -> bool:
    return _ci(field_str(record, "TikTok_Draft_Status")) == _ci(STATUS_RETRY) and error_stage_starts(record, prefix)


def _scheduled_ms(record: dict[str, Any]) -> int | None:
    raw = field_str(record, "Scheduled_Post_Date")
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp() * 1000)
    except (TypeError, ValueError):
        return None


def _retry_not_due(record: dict[str, Any]) -> bool:
    raw = field_str(record, "Publish_Next_Retry_At")
    if not raw:
        return False
    try:
        retry = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if retry.tzinfo is None:
            retry = retry.replace(tzinfo=timezone.utc)
        return retry > datetime.now(timezone.utc)
    except (TypeError, ValueError):
        return False


def _retry_attempt_ceiling_reached(record: dict[str, Any], *, limit: int = 5) -> bool:
    """Fence a repeatedly failed stage until a verified repair explicitly rearms it.

    The current attempt counter spans stages, so this is deliberately
    conservative and only applies while the record is Retry Pending.
    An invalid nonblank counter must not allow unlimited provider retries.
    """
    raw = field_str(record, "Publish_Attempt_Count").strip()
    if not raw:
        return False
    try:
        return int(raw) >= limit
    except ValueError:
        return True


def _inbox_lead_hold(record: dict[str, Any]) -> str | None:
    if tiktok_inbox_is_due(record):
        return None
    return "tiktok_draft_before_inbox_lead_window"


# #3466 owner-requested one-time early inbox delivery, not public posting.
# These five original-approved media packages have a committed MAE reservation
# from qualification run 46456972397. No generic force/retry switch.
_CATCHUP_SCOPE = {
    "recd1eWOYqgcw16Xi": (5656, "recgtK8Z7eNADNtVy", "2027-01-07T16:30:00Z"),
    "recj68KLCbQR8fYlF": (6089, "recF7UAn0LkMZZrWZ", "2027-01-15T00:30:00Z"),
    "recSBiHi3AQrDo1Ni": (6215, "recT2rbKX3MF7cVFU", "2027-01-12T17:30:00Z"),
    "recKv9Rvbmka8uOYH": (6281, "recF7UAn0LkMZZrWZ", "2027-01-14T19:30:00Z"),
    "recfdkm8vv4Hqt58j": (6682, "recpNlNn6U6eq0M9r", "2027-01-06T10:30:00Z"),
}
_CATCHUP_START = int(datetime(2026, 11, 30, 16, 0, tzinfo=timezone.utc).timestamp()*1000)
_CATCHUP_END = int(datetime(2026, 12, 1, 6, 0, tzinfo=timezone.utc).timestamp()*1000)


def _catchup_inbox_due(record: dict[str, Any], now: int) -> bool:
    import json
    rid = str(record.get("id") or "")
    scope = _CATCHUP_SCOPE.get(rid)
    fields = record.get("fields") or {}
    if not scope or not _CATCHUP_START <= now < _CATCHUP_END:
        return False
    number, profile, scheduled = scope
    if (str(fields.get("Output_ID") or "") != str(number)
        or fields.get("Content_Profile") != [profile]
        or field_str(record, "Platform") != "TikTok"
        or field_str(record, "Platform_Output_Type") != "TikTok Video"
        or field_str(record, "Review_Status") != "Approved"
        or field_str(record, "Output_Status") != "Approved for Publishing"
        or field_str(record, "TikTok_Draft_Status") not in {"Ready for Assets", "Ready for Delivery", "Processing"}
        or field_str(record, "Publish_Status") not in {"Ready to Publish", "Publishing"}
        or not as_bool(fields.get("Auto_Publish_Enabled"), False)
        or as_bool(fields.get("Do_Not_Publish"), False)
        or any(field_str(record, k) for k in ("Publish_Hold_Reason", "Published_At", "Platform_Post_URL", "Platform_Post_ID", "Test_Run_ID", "Manual_Published_URL", "TikTok_Draft_Delivered_At", "TikTok_Draft_Email_Sent_At"))):
        return False
    def obj(key):
        value = fields.get(key)
        return json.loads(value) if isinstance(value, str) else value
    def ms(value):
        return int(datetime.fromisoformat(str(value).replace("Z", "+00:00")).timestamp()*1000)
    try:
        proof = obj("Studio_3096_Historical_Qualification")
        receipt = obj("Studio_3096_Historical_MAE_Receipt")
        slot = ms(scheduled)
        return bool(
            proof["version"] == "3096-historical-qualification-v1"
            and proof["workflow_run"] == "46456972397"
            and proof["source_commit"] == "6210e046b036d96887ef5e7c23003ec6e2c58a44"
            and proof["scope_source"] == "rolling_canonical_overdue"
            and proof["output_record_id"] == rid and proof["profile_record_id"] == profile
            and proof["technical"]["full_decode"] is True
            and proof["technical"]["geometry_duration_audio"] is True
            and proof["technical"]["source_ownership"] is True
            and ms(proof["original_scheduled_at"]) < ms(proof["checked_at"]) <= now
            and receipt["version"] == "3096-historical-mae-v1"
            and receipt["state"] == "committed" and receipt["output_record_id"] == rid
            and receipt["profile_record_id"] == profile and receipt["platform"] == "TikTok"
            and receipt["output_type"] == "TikTok Video"
            and receipt["qualification_run"] == proof["workflow_run"]
            and receipt["qualification_commit"] == proof["source_commit"]
            and receipt["reservation_id"] == rid + "::" + receipt["owner_operation_id"]
            and isinstance(receipt["fencing_generation"], int) and receipt["fencing_generation"] > 0
            and ms(receipt["scheduled_for"]) == slot == _scheduled_ms(record)
            and ms(fields["Studio_Scheduled_At"]) == slot
        )
    except (ValueError, TypeError, KeyError, AttributeError, OverflowError):
        return False


def tiktok_inbox_is_due(
    record: dict[str, Any],
    *,
    now_ms: int | None = None,
    lead_minutes: int = TIKTOK_INBOX_LEAD_MINUTES,
) -> bool:
    scheduled_ms = _scheduled_ms(record)
    if scheduled_ms is None:
        return True
    now = now_ms if now_ms is not None else int(datetime.now(timezone.utc).timestamp() * 1000)
    return scheduled_ms <= now + (lead_minutes * 60 * 1000) or _catchup_inbox_due(record, now)


def ttd0_eligibility_reason(record: dict[str, Any]) -> str | None:
    if not str(record.get("id") or "").strip():
        return "missing_record_id"
    if _ci(field_str(record, "Platform")) != "tiktok":
        return "not_tiktok"
    if not as_bool(record.get("fields", {}).get("Auto_Publish_Enabled"), False):
        return "auto_publish_disabled"
    if as_bool(record.get("fields", {}).get("Do_Not_Publish"), False):
        return "do_not_publish"
    if field_str(record, "TikTok_Draft_Publish_ID"):
        return "already_has_draft_publish_id"
    if field_str(record, "Platform_Post_ID"):
        return "already_has_platform_post"
    status = _ci(field_str(record, "TikTok_Draft_Status"))
    if status == _ci(STATUS_NEEDS_ASSET_REPAIR):
        return "tiktok_asset_repair_required"
    if status == _ci(STATUS_WAITING_FOR_SCHEDULE):
        return "tiktok_draft_waiting_for_schedule"
    if status == _ci(STATUS_READY_FOR_ASSETS):
        if not tiktok_inbox_is_due(record):
            return "tiktok_draft_before_inbox_lead_window"
        return None
    if is_retry_for(record, STAGE_TTD0):
        # The stage has already proved its approved 9:16 image set incomplete.
        # No further TTD0 invocation can prepare missing images; only a
        # verified upstream asset repair may explicitly rearm Ready for Assets.
        # Old route failures predate the repair-required state. An explicit
        # verified rearm must enter Ready for Assets, not Retry Pending.
        if error_stage_starts(record, "TTD0_ROUTE"):
            return "tiktok_asset_repair_required"
        if (
            error_stage_starts(record, "TTD0_ASSETS")
            and record.get("fields", {}).get("Publish_Retry_Eligible") is False
        ):
            return "tiktok_asset_repair_required"
        if _retry_attempt_ceiling_reached(record):
            return "tiktok_draft_retry_limit_reached"
        if _retry_not_due(record):
            return "tiktok_retry_backoff"
        if not tiktok_inbox_is_due(record):
            return "tiktok_draft_before_inbox_lead_window"
        return None
    return "tiktok_draft_not_ready_for_assets"


def ttd1_eligibility_reason(
    record: dict[str, Any],
    *,
    replace_transaction_id: str | None = None,
    replace_fingerprint: str | None = None,
) -> str | None:
    if not str(record.get("id") or "").strip():
        return "missing_record_id"
    if _ci(field_str(record, "Platform")) != "tiktok":
        return "not_tiktok"
    if field_str(record, "TikTok_Draft_Publish_ID"):
        return "already_has_draft_publish_id"
    if not as_bool(record.get("fields", {}).get("Auto_Publish_Enabled"), False):
        return "auto_publish_disabled"
    if as_bool(record.get("fields", {}).get("Do_Not_Publish"), False):
        return "do_not_publish"
    if replace_mismatch(
        record,
        replace_transaction_id=replace_transaction_id,
        replace_fingerprint=replace_fingerprint,
    ):
        return "replace_address_mismatch"
    status = _ci(field_str(record, "TikTok_Draft_Status"))
    if status in {_ci(STATUS_READY_FOR_DELIVERY), _ci(STATUS_WAITING_FOR_SCHEDULE)}:
        return _inbox_lead_hold(record) or ("tiktok_retry_backoff" if _retry_not_due(record) else None)
    if is_retry_for(record, STAGE_TTD1) or is_retry_for(record, STAGE_CAPACITY):
        if _retry_attempt_ceiling_reached(record):
            return "tiktok_draft_retry_limit_reached"
        return _inbox_lead_hold(record) or ("tiktok_retry_backoff" if _retry_not_due(record) else None)
    return "tiktok_draft_not_ready_for_delivery"


def ttd2_eligibility_reason(
    record: dict[str, Any],
    *,
    replace_transaction_id: str | None = None,
    replace_fingerprint: str | None = None,
) -> str | None:
    if not str(record.get("id") or "").strip():
        return "missing_record_id"
    if _ci(field_str(record, "Platform")) != "tiktok":
        return "not_tiktok"
    if not field_str(record, "TikTok_Draft_Publish_ID"):
        return "missing_draft_publish_id"
    if as_bool(record.get("fields", {}).get("Do_Not_Publish"), False):
        return "do_not_publish"
    if replace_mismatch(
        record,
        replace_transaction_id=replace_transaction_id,
        replace_fingerprint=replace_fingerprint,
    ):
        return "replace_address_mismatch"
    status = _ci(field_str(record, "TikTok_Draft_Status"))
    if status == _ci(STATUS_PROCESSING) or is_retry_for(record, STAGE_TTD2):
        return _inbox_lead_hold(record) or ("tiktok_retry_backoff" if _retry_not_due(record) else None)
    return "tiktok_draft_not_processing"


def ttd3_eligibility_reason(record: dict[str, Any]) -> str | None:
    if not str(record.get("id") or "").strip():
        return "missing_record_id"
    if _ci(field_str(record, "Platform")) != "tiktok":
        return "not_tiktok"
    if as_bool(record.get("fields", {}).get("Do_Not_Publish"), False):
        return "do_not_publish"
    if not field_str(record, "TikTok_Draft_Delivered_At"):
        return "missing_delivered_at"
    if field_str(record, "TikTok_Draft_Email_Sent_At"):
        return "email_already_sent"
    if not field_str(record, "TikTok_Manual_Completion_URL"):
        return "missing_completion_url"
    if _ci(field_str(record, "Manual_Completion_Status")) != _ci(MANUAL_REQUIRED):
        return "manual_completion_not_required"
    status = _ci(field_str(record, "TikTok_Draft_Status"))
    if status in {_ci(STATUS_DELIVERED), _ci(STATUS_MANUAL_RECEIVED)} or is_retry_for(record, STAGE_TTD3):
        return None
    return "tiktok_draft_not_ready_for_email"


def ttd4_form_eligibility_reason(
    record: dict[str, Any], *, token: str, signing_secret: str = ""
) -> str | None:
    record_id = str(record.get("id") or "").strip()
    if not record_id:
        return "missing_record_id"
    offered = str(token or "").strip()
    # NEVER accept a missing credential, even when the stored field is empty.
    if not offered:
        return "token_mismatch"
    stored = field_str(record, "TikTok_Manual_Completion_Token")
    publish_id = field_str(record, "TikTok_Draft_Publish_ID")
    from ttd.package import completion_token_material, hash_completion_token, stable_completion_token
    import hmac

    valid_stored = bool(stored and hmac.compare_digest(offered, stored))
    legacy_stable = (
        hash_completion_token(completion_token_material(record_id, publish_id))
        if publish_id else ""
    )
    valid_legacy = bool(legacy_stable and hmac.compare_digest(offered, legacy_stable))
    valid_signed = False
    if publish_id and signing_secret:
        signed = stable_completion_token(record_id, publish_id, secret=signing_secret)
        valid_signed = hmac.compare_digest(offered, signed)
    if not (valid_stored or valid_legacy or valid_signed):
        return "token_mismatch"
    if _ci(field_str(record, "Publish_Status")) == "published":
        return "already_published"
    # Do_Not_Publish prohibits initiating or re-sending platform content.
    # It must not stop an owner from recording a post already made manually.
    if _ci(field_str(record, "Manual_Completion_Status")) != _ci(MANUAL_REQUIRED):
        return "do_not_publish" if as_bool(record.get("fields", {}).get("Do_Not_Publish"), False) else "manual_completion_not_required"
    return None
