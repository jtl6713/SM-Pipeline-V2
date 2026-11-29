"""Canonical, non-expiring Story paid-generation claims and provider evidence.

No retry is authorized by a missing response, a process exit, or elapsed time.
The local governor remains responsible for workload admission.
"""
from __future__ import annotations

import hashlib
import re
import uuid
from urllib.parse import quote

TABLE = "studio_story_voice_generation_claims"
_SHA = re.compile(r"[0-9a-f]{64}")
_RECORD = re.compile(r"rec[A-Za-z0-9]{14}")


def _settings(client):
    from supabase_pipeline import studio_write_source, supabase_configured
    settings = getattr(client, "_settings", {}) or {}
    if studio_write_source(settings) != "supabase" or not supabase_configured(settings):
        raise RuntimeError("Canonical Supabase Story narration authority unavailable")
    return settings


def claim_story_generation(client, *, parent_id, output_id, digest, voice_id, text, seconds):
    from supabase_pipeline import _rest
    if (not _RECORD.fullmatch(parent_id) or not _RECORD.fullmatch(output_id)
            or not _SHA.fullmatch(digest) or not voice_id or not text or not 4 <= seconds <= 15):
        raise ValueError("Invalid exact Story generation identity")
    from studio_produce.story_voiceover import fingerprint
    if fingerprint(parent_id, voice_id, text, seconds) != digest:
        raise ValueError("Story fingerprint mismatch")
    attempt = str(uuid.uuid4())
    row = {"fingerprint": digest, "parent_record_id": parent_id,
           "output_record_id": output_id, "attempt_id": attempt,
           "voice_id": voice_id, "script_sha256": hashlib.sha256(text.encode()).hexdigest(),
           "target_seconds": seconds}
    # Only the winning INSERT may start a provider request. Never turn a
    # conflict into an update; never reclaim a prior attempt automatically.
    result = _rest(_settings(client), TABLE + "?on_conflict=fingerprint", "POST",
                   row, prefer="resolution=ignore-duplicates,return=representation")
    if (not isinstance(result, list) or len(result) != 1
            or any(result[0].get(key) != value for key, value in row.items())
            or not result[0].get("claimed_at") or result[0].get("provider_receipt") is not None):
        raise RuntimeError("Story generation already claimed or insert unconfirmed")
    return attempt


def _validated_receipt(receipt, voice_id):
    if (not isinstance(receipt, dict) or receipt.get("provider") != "elevenlabs"
            or receipt.get("requested_voice_id") != voice_id
            or not _SHA.fullmatch(str(receipt.get("audio_sha256") or ""))
            or not (receipt.get("request_id") or receipt.get("history_item_id"))):
        raise RuntimeError("Story provider response identity incomplete")
    return {key: receipt.get(key) for key in
            ("provider", "requested_voice_id", "request_id", "history_item_id", "audio_sha256")}


def persist_story_provider_receipt(client, *, digest, attempt, voice_id, receipt):
    from supabase_pipeline import _rest
    value = _validated_receipt(receipt, voice_id)
    if not _SHA.fullmatch(digest) or str(uuid.UUID(attempt)) != attempt:
        raise ValueError("Invalid Story generation receipt claim")
    where = (TABLE + "?fingerprint=eq." + digest + "&attempt_id=eq." + attempt
             + "&voice_id=eq." + quote(voice_id, safe="") + "&provider_receipt=is.null")
    result = _rest(_settings(client), where, "PATCH", {"provider_receipt": value},
                   prefer="return=representation")
    if (not isinstance(result, list) or len(result) != 1
            or result[0].get("fingerprint") != digest
            or result[0].get("attempt_id") != attempt
            or result[0].get("voice_id") != voice_id
            or result[0].get("provider_receipt") != value):
        raise RuntimeError("Story provider receipt persistence unconfirmed")
    return value


def cached_story_provenance(claims, voice_id):
    """Preserve proven new receipts on sibling reuse; never invent legacy proof."""
    evidence = []
    for claim in claims:
        if "provider_receipt" not in claim:
            continue
        value = _validated_receipt(claim["provider_receipt"], voice_id)
        attempt = str(claim.get("generation_attempt") or "")
        if str(uuid.UUID(attempt)) != attempt or claim.get("requested_voice_id") != voice_id:
            raise RuntimeError("Story cached generation identity invalid")
        evidence.append({"generation_attempt": attempt, "requested_voice_id": voice_id,
                         "provider_receipt": value})
    if evidence and any(item != evidence[0] for item in evidence):
        raise RuntimeError("Conflicting Story provider receipts")
    return evidence[0] if evidence else {}
