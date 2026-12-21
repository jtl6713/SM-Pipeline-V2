"""TTD3 — send the TikTok draft handoff email (Make 5806570)."""

from __future__ import annotations

from typing import Any

from supabase_pipeline import _rest, supabase_configured

from airtable.client import AirtableClient
from airtable.constants import CONTENT_PROFILES_TABLE, PLATFORM_OUTPUTS_TABLE
from carousel.timeutil import iso_utc, stamp_minutes
from integrations.gmail import PURPOSE_TIKTOK_HANDOFF, GmailClient
from item4.settings import PipelineSettings
from publish.location import resolve_publish_location
from render.fields import field, field_str, first_linked_id
from ttd.assets import list_ready_slides
from ttd.common import preview, response_json, retry_at, valid_record_id
from ttd.constants import (
    DEFAULT_EMAIL_TO,
    EMAIL_RETRY_MINUTES,
    MAKE_TTD3_ID,
    MAKE_TTD3_NAME,
)
from ttd.eligibility import ttd3_eligibility_reason
from ttd.package import (
    completion_url,
    handoff_email_text,
    handoff_email_subject,
    stable_completion_token,
    is_az_finished_video,
    profile_display_name,
    sibling_platform_outputs,
)


def process_request(
    *,
    output_record_id: str | None,
    test_run_id: str | None = None,
    replace_transaction_id: str | None = None,
    replace_fingerprint: str | None = None,
    dry_run: bool = False,
) -> dict[str, Any]:
    result = preview(
        stage="ttd3",
        make_id=MAKE_TTD3_ID,
        make_name=MAKE_TTD3_NAME,
        output_record_id=output_record_id,
        test_run_id=test_run_id,
    )
    record_id = str(output_record_id or "").strip()
    if not valid_record_id(record_id):
        return {"processed": False, "reason": "missing_output_record_id", **result}

    client = AirtableClient()
    output = client.get_record(PLATFORM_OUTPUTS_TABLE, record_id)
    if test_run_id and field_str(output, "Test_Run_ID") != test_run_id:
        return {"processed": False, "reason": "test_run_mismatch", **result}

    reason = ttd3_eligibility_reason(output)
    result["eligibility_reason"] = reason
    if reason:
        return {"processed": False, "reason": reason, **result}

    settings = PipelineSettings(client)
    to_addr = settings.get("TIKTOK_DRAFT_EMAIL_TO") or DEFAULT_EMAIL_TO
    result["email_to"] = to_addr
    if dry_run:
        return {"processed": False, "dry_run": True, **result}

    # Quality Coach release gate: no email, claim, or side effect may be
    # generated from an incomplete Supabase Platform Output projection.
    # In particular never send "TikTok Draft #" or a shared unknown cover.
    from ttd.handoff_quality import validate_handoff_metadata
    metadata_errors = validate_handoff_metadata(output)
    if metadata_errors:
        return {"processed": False, "reason": "handoff_metadata_incomplete",
                "quality_errors": metadata_errors, **result}

    # Unique Postgres claim serializes concurrent runner processes.
    publish_id = field_str(output, "TikTok_Draft_Publish_ID")
    if not publish_id:
        return {"processed": False, "reason": "missing_draft_publish_id", **result}
    signing_secret = str((getattr(client, "_settings", {}) or {}).get("pipeline_runner_shared_secret") or "").strip()
    if not signing_secret:
        return {"processed": False, "reason": "missing_completion_signing_secret", **result}
    signed_token = stable_completion_token(record_id, publish_id, secret=signing_secret)
    signed_url = completion_url(settings.get("TTD4_WEBHOOK_URL"), record_id, signed_token)
    if not signed_url:
        return {"processed": False, "reason": "missing_completion_url", **result}
    if not supabase_configured(client._settings):
        return {"processed": False, "reason": "email_claim_store_unavailable", **result}
    now = iso_utc()
    fence = {
        "p_record_id": record_id, "p_publish_id": publish_id,
        "p_expected_publish_status": field_str(output, "Publish_Status"),
        "p_expected_draft_status": field_str(output, "TikTok_Draft_Status"),
        "p_clock": now, "p_signed_token": signed_token, "p_signed_url": signed_url,
    }
    try:
        claim = _rest(client._settings, "rpc/studio_prepare_ttd3_handoff_5098", "POST",
                      fence, prefer="return=representation")
        if claim is not True and claim is not False:
            raise RuntimeError("TTD3 preparation receipt unconfirmed")
    except Exception as exc:
        # A lost acknowledgement may mean the permanent claim committed.
        # Never proceed to Gmail or repeat the preparation on this invocation.
        return {"processed": False, "reason": "email_claim_failed",
                "claim_error": str(exc), **result}
    if claim is False:
        return {"processed": False, "reason": "email_claim_already_exists", **result}

    def commit_result(**fields):
        receipt = _rest(client._settings, "rpc/studio_commit_ttd3_handoff_5098", "POST",
                        {**fence, **fields}, prefer="return=representation")
        if receipt != {"committed": True}:
            raise RuntimeError("TTD3 handoff result acknowledgement unconfirmed")
    output = {
        **output,
        "fields": {**output.get("fields", {}),
                   "TikTok_Manual_Completion_Token": signed_token,
                   "TikTok_Manual_Completion_URL": signed_url},
    }

    profile: dict[str, Any] | None = None
    profile_id = first_linked_id(field(output, "Content_Profile"))
    if profile_id:
        try:
            profile = client.get_record(CONTENT_PROFILES_TABLE, profile_id)
        except Exception as exc:
            result["profile_lookup_error"] = str(exc)
    result["profile_name"] = profile_display_name(output, profile)

    subject = handoff_email_subject(output, profile=profile)
    location = resolve_publish_location(client, output, settings=settings)
    result["location"] = location.as_dict() if location else None
    siblings: list[dict] = []
    if is_az_finished_video(output):
        try:
            siblings = sibling_platform_outputs(client, output)
            result["sibling_count"] = len(siblings)
        except Exception as exc:
            result["sibling_error"] = str(exc)
    try:
        from ap0.public_cover import ensure_public_cover_url

        public_cover = ensure_public_cover_url(client, output)
        if public_cover:
            result["cover_url"] = public_cover
    except Exception as exc:
        result["cover_stage_error"] = str(exc)
    asset_slides: list[dict[str, Any]] = []
    if field_str(output, "TikTok_Draft_Type").casefold() != "video":
        try:
            asset_slides = list_ready_slides(client, field_str(output, "Output_ID"))
            result["asset_link_count"] = len(asset_slides)
        except Exception as exc:
            result["asset_links_error"] = str(exc)
    text_body = handoff_email_text(
        output,
        location=location,
        siblings=siblings,
        profile=profile,
        asset_slides=asset_slides,
    )
    result["subject"] = subject
    try:
        result["email_format"] = "text/plain"
        send = GmailClient().send_text(
            to=to_addr,
            subject=subject,
            text_body=text_body,
            purpose=PURPOSE_TIKTOK_HANDOFF,
        )
        if send.get("skipped"):
            raise RuntimeError("TTD3 Gmail send was blocked by the operational-email allowlist")
        result["gmail_id"] = send.get("id")
        if not result["gmail_id"]:
            raise RuntimeError("TTD3 Gmail acceptance identity unconfirmed")
    except Exception as exc:
        commit_result(p_success=False, p_gmail_id=None,
            p_note=f"TTD3_EMAIL runtime failure at {stamp_minutes()}. {exc}",
            p_retry_at=retry_at(EMAIL_RETRY_MINUTES),
            p_error_message=f"TTD3_EMAIL runtime failure. {exc}",
            p_response_json=response_json(
                {"runtime_error_type": type(exc).__name__, "runtime_error_message": str(exc)}))
        return {"processed": True, "retry": False, "manual_reconciliation_required": True, **result}

    # Do not catch and retry a failed/ambiguous accepted-receipt write.
    # The permanent claim survives; a subsequent invocation cannot resend.
    commit_result(p_success=True, p_gmail_id=result["gmail_id"],
        p_note=f"TTD3 handoff email sent as text/plain at {stamp_minutes()}.",
        p_retry_at=None, p_error_message=None, p_response_json=None)
    result["email_sent"] = True
    return {"processed": True, **result}
