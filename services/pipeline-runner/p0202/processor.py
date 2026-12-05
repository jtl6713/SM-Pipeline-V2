"""P020-2 processor — one Ready carousel slide voiceover (Make 5893683)."""

from __future__ import annotations

from typing import Any
from uuid import uuid4
from urllib.parse import quote
from datetime import datetime, timezone

from airtable.client import AirtableClient
from airtable.constants import CAROUSEL_SLIDES_TABLE
from integrations.google_drive import GoogleDriveClient
from item4.settings import pipeline_settings
from p2.elevenlabs_client import resolve_content_voice_identity, synthesize_voiceover_by_id
from p2.narration_provenance import sha256_bytes
from p2.normalizer_client import normalize_voiceover
from p0202.constants import (
    DRIVE_DOWNLOAD_URL,
    MAKE_SCENARIO_ID,
    MAKE_SCENARIO_NAME,
    PIPELINE_SETTING_NORMALIZER_URL,
    SEARCH_FORMULA,
    VOICEOVER_DRIVE_FOLDER_ID,
)
from p0202.eligibility import eligibility_reason
from render.fields import field, field_str, linked_ids


def _order(slide: dict[str, Any]) -> str:
    value = field(slide, "Current Order")
    if value in (None, ""):
        return "0"
    return str(value).split(".")[0]


def _pick_slide(client: AirtableClient, slide_record_id: str | None) -> dict[str, Any] | None:
    if slide_record_id:
        record = client.get_record(CAROUSEL_SLIDES_TABLE, slide_record_id)
        return record
    rows = client.list_records(
        CAROUSEL_SLIDES_TABLE,
        formula=SEARCH_FORMULA,
        max_records=1,
        sort_field="Current Order",
        sort_direction="asc",
    )
    return rows[0] if rows else None


def _request_snapshot(slide: dict[str, Any] | None) -> tuple[str, str, str]:
    return (
        field_str(slide or {}, "Studio_Voice_Prep_Request_ID"),
        field_str(slide or {}, "Slide_Voiceover_Text"),
        field_str(slide or {}, "Slide_Voice_ID"),
    )


def request_identity_matches(
    original: dict[str, Any] | None,
    current: dict[str, Any] | None,
) -> bool:
    """Return true only for the same slide and exact request token/text/voice."""
    return bool(
        original
        and current
        and original.get("id") == current.get("id")
        and _request_snapshot(original) == _request_snapshot(current)
    )


def request_still_current(
    original: dict[str, Any] | None,
    current: dict[str, Any] | None,
) -> bool:
    """A completed TTS job may write only if its exact request is still current."""
    return request_identity_matches(original, current) and eligibility_reason(current) is None


def stale_completion_cleanup_fields(current: dict[str, Any] | None) -> dict[str, Any]:
    """Restore a safe pre-generation state after detecting a post-write race."""
    deleted = field(current or {}, "Deleted From Carousel") in (True, 1, "1")
    narrated = (
        bool(field_str(current or {}, "Slide_Voiceover_Text"))
        and not deleted
    )
    return {
        "Slide_Voiceover_Status": "Ready" if narrated else "Not Requested",
        "Slide_Voiceover_URL": None,
    }


CLAIM_FIELD = "Studio_Slide_Narration_Claim"


def slide_voice_identity(client, slide):
    """Resolve exact slide parent from its canonical Supabase field bag."""
    ids = linked_ids(field(slide, "Content Item"))
    other = linked_ids(field(slide, "Content_Item"))
    if other and ids and other != ids:
        raise RuntimeError("Conflicting slide content links")
    ids = ids or other
    if len(ids) != 1:
        raise RuntimeError("Exact slide content link required for narration")
    profile, voice = resolve_content_voice_identity({"id": ids[0]}, client=client)
    return ids[0], profile, voice


def _canonical_slide(client, slide_id):
    from supabase_pipeline import _rest, studio_write_source, supabase_configured
    settings = getattr(client, "_settings", {}) or {}
    if studio_write_source(settings) != "supabase" or not supabase_configured(settings):
        raise RuntimeError("Supabase slide narration authority unavailable")
    rows = _rest(settings, "carousel_slides?airtable_record_id=eq." + quote(slide_id, safe="")
                 + "&select=airtable_record_id,updated_at,fields&limit=2", "GET")
    if (not isinstance(rows, list) or len(rows) != 1 or rows[0].get("airtable_record_id") != slide_id
            or not rows[0].get("updated_at") or not isinstance(rows[0].get("fields"), dict)):
        raise RuntimeError("Exact canonical slide revision unavailable")
    return rows[0]


def _compare_and_set_slide(client, row, patch):
    """Atomic revision predicate, including full field bag so no concurrent edit is lost."""
    from supabase_pipeline import _rest, _map_carousel_slide
    settings = getattr(client, "_settings", {}) or {}
    slide_id = row["airtable_record_id"]
    mapped = _map_carousel_slide({"id": slide_id, "fields": {**row["fields"], **patch}})
    rows = _rest(settings, "carousel_slides?airtable_record_id=eq." + quote(slide_id, safe="")
                 + "&updated_at=eq." + quote(str(row["updated_at"]), safe=""),
                 "PATCH", mapped, prefer="return=representation")
    return isinstance(rows, list) and len(rows) == 1 and rows[0].get("airtable_record_id") == slide_id


def process_request(
    *,
    dry_run: bool = False,
    slide_record_id: str | None = None,
) -> dict[str, Any]:
    preview = {
        "make_scenario_id": MAKE_SCENARIO_ID,
        "make_scenario_name": MAKE_SCENARIO_NAME,
        "source": "P020-2",
        "search_formula": SEARCH_FORMULA,
    }
    client = AirtableClient()
    slide = _pick_slide(client, slide_record_id)
    if not slide:
        return {"processed": False, "reason": "no_ready_slide", **preview}
    reason = eligibility_reason(slide)
    preview.update(
        {
            "slide_record_id": slide["id"],
            "current_order": _order(slide),
            "slide_voice_id": field_str(slide, "Slide_Voice_ID"),
            "request_id": field_str(slide, "Studio_Voice_Prep_Request_ID"),
        }
    )
    if reason:
        return {"processed": False, "reason": reason, **preview}
    if dry_run:
        return {"processed": False, "dry_run": True, **preview}

    row = _canonical_slide(client, slide["id"])
    slide = {"id": slide["id"], "fields": row["fields"]}
    reason = eligibility_reason(slide)
    if reason:
        return {"processed": False, "reason": reason, **preview}
    content_id, profile_id, voice_id = slide_voice_identity(client, slide)
    request_id, text, _stored_voice = _request_snapshot(slide)
    previous = field(slide, CLAIM_FIELD)
    # An interrupted or ambiguous paid call is never blindly repeated.
    if isinstance(previous, dict) and (previous.get("state") != "verified"
            or previous.get("request_id") == request_id
            or (previous.get("voice_id") == voice_id and previous.get("script_sha256") == sha256_bytes(text.encode()))):
        return {"processed": False, "reason": "slide_narration_attempt_reconciliation_required", **preview}
    claim = {"attempt": uuid4().hex, "request_id": request_id, "content_id": content_id,
             "profile_id": profile_id, "voice_id": voice_id, "script_sha256": sha256_bytes(text.encode()),
             "state": "generating", "started_at": datetime.now(timezone.utc).isoformat()}
    if not _compare_and_set_slide(client, row, {CLAIM_FIELD: claim}):
        return {"processed": False, "reason": "slide_narration_claim_lost", **preview}

    def current_claim():
        current = _canonical_slide(client, slide["id"])
        shaped = {"id": slide["id"], "fields": current["fields"]}
        if (not request_still_current(slide, shaped)
                or field(shaped, CLAIM_FIELD) != claim
                or slide_voice_identity(client, shaped) != (content_id, profile_id, voice_id)):
            raise RuntimeError("Slide narration revision changed; reconcile exact attempt")
        return current

    settings = pipeline_settings(client)
    normalizer_url = str(settings.get(PIPELINE_SETTING_NORMALIZER_URL) or "").strip() or None
    order = _order(slide)
    raw_name = f"p0202_{slide['id']}_slide_{order}_voice.mp3"
    current_claim()
    provider_receipt = {}
    raw_mp3 = synthesize_voiceover_by_id(text, voice_id=voice_id,
                                         on_provider_receipt=provider_receipt.update)
    _norm_payload, normalized_mp3 = normalize_voiceover(
        raw_mp3, filename=raw_name, normalizer_base_url=normalizer_url)
    current_claim()
    drive = GoogleDriveClient()
    voice_file = drive.upload_and_share(
        VOICEOVER_DRIVE_FOLDER_ID, f"p0202_{slide['id']}_slide_{order}_voice_normalized.mp3",
        normalized_mp3, "audio/mpeg")
    file_id = str(voice_file.get("id") or "").strip()
    if not file_id:
        raise RuntimeError("Google Drive did not return a voiceover file id")
    url = DRIVE_DOWNLOAD_URL.format(file_id=file_id)
    actual, _ = drive.download_file(file_id)
    if actual != normalized_mp3:
        raise RuntimeError("Slide narration Drive readback mismatch")
    current = current_claim()
    receipt = {**claim, "state": "verified", "file_id": file_id, "url": url,
               "provider_receipt": provider_receipt,
               "audio_sha256": sha256_bytes(actual), "generated_at": datetime.now(timezone.utc).isoformat()}
    if not _compare_and_set_slide(client, current, {
            "Slide_Voiceover_Status": "Generated", "Slide_Voiceover_URL": url,
            "Slide_Voice_ID": voice_id, "Slide_Voice_Name": None, CLAIM_FIELD: receipt}):
        return {"processed": False, "reason": "slide_narration_commit_lost", "drive_file_id": file_id, **preview}
    return {**preview, "processed": True, "drive_file_id": file_id, "slide_voice_id": voice_id,
            "slide_voiceover_url": url}
