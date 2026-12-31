"""One ElevenLabs read per script. Later passes reuse the file they already paid for."""

from __future__ import annotations

import hashlib
import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

LEASE_PREFIX = "tts-lease:"
LEASE_TTL = timedelta(minutes=20)
_LOCKS: dict[str, threading.Lock] = {}
_LOCKS_GUARD = threading.Lock()


def content_tts_lock(content_item_id: str) -> threading.Lock:
    key = str(content_item_id or "").strip() or "unknown"
    with _LOCKS_GUARD:
        lock = _LOCKS.get(key)
        if lock is None:
            lock = threading.Lock()
            _LOCKS[key] = lock
        return lock


def script_fingerprint(voice_id: str, text: str) -> str:
    body = f"{str(voice_id or '').strip()}\n{' '.join(str(text or '').split())}"
    return hashlib.sha256(body.encode("utf-8")).hexdigest()[:16]


def lease_text(fingerprint: str, *, now: datetime | None = None, claim: str | None = None) -> str:
    """tts-lease:{epoch_ms}:{claim}:{fingerprint}. The claim makes two racers distinguishable."""
    moment = now or datetime.now(timezone.utc)
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    epoch_ms = int(moment.timestamp() * 1000)
    token = str(claim or uuid.uuid4().hex[:12]).strip() or uuid.uuid4().hex[:12]
    return f"{LEASE_PREFIX}{epoch_ms}:{token}:{fingerprint}"


def _lease_parts(details: str) -> tuple[int, str, str] | None:
    raw = str(details or "").strip()
    if not raw.startswith(LEASE_PREFIX):
        return None
    rest = raw[len(LEASE_PREFIX):]
    epoch_text, sep, tail = rest.partition(":")
    claim, sep2, token = tail.partition(":")
    if not sep or not sep2 or not claim or not token or not epoch_text.isdigit():
        return None
    return int(epoch_text), claim, token


def lease_matches(details: str, fingerprint: str) -> bool:
    parts = _lease_parts(details)
    return bool(parts and parts[2] == fingerprint)


def lease_is_fresh(details: str, fingerprint: str, *, now: datetime | None = None) -> bool:
    """True when this exact script is already being spoken and the lease has not expired."""
    parts = _lease_parts(details)
    if not parts:
        return False
    epoch_ms, _claim, token = parts
    if token != fingerprint:
        return False
    started = datetime.fromtimestamp(epoch_ms / 1000, tz=timezone.utc)
    moment = now or datetime.now(timezone.utc)
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment - started <= LEASE_TTL


def drive_voiceover_url(file_meta: dict[str, Any] | None, file_id: str) -> str:
    meta = file_meta or {}
    link = str(meta.get("webContentLink") or meta.get("webViewLink") or "").strip()
    if link:
        return link
    cleaned = str(file_id or "").strip()
    if not cleaned:
        return ""
    return f"https://drive.google.com/uc?id={cleaned}&export=download"


def compare_and_set_content_claim(client, item, lease: str, started_at: str) -> bool:
    """Atomically claim the canonical row, not a process-local last-writer-wins lock."""
    from urllib.parse import quote
    from render.fields import field_str
    from supabase_pipeline import _rest, studio_write_source, supabase_configured

    settings = getattr(client, "_settings", {}) or {}
    if studio_write_source(settings) != "supabase" or not supabase_configured(settings):
        raise RuntimeError("Canonical Supabase narration claim authority unavailable")
    content_id = str(item.get("id") or "")
    if not content_id:
        raise RuntimeError("Exact content identity required")
    base = "content_items?airtable_record_id=eq." + quote(content_id, safe="")
    rows = _rest(settings, base + "&select=airtable_record_id,content_profile_id,extras,updated_at,content_status,voiceover_status&limit=2", "GET")
    if not isinstance(rows, list) or len(rows) != 1:
        raise RuntimeError("Exact content claim revision unavailable")
    row = rows[0]
    extras = row.get("extras")
    if (row.get("airtable_record_id") != content_id or not isinstance(extras, dict)
            or not row.get("updated_at") or not row.get("content_profile_id")):
        raise RuntimeError("Invalid canonical content claim revision")
    # Extras contain the voiceover URL, script, file pointer and generation lease.
    for key in ("Voiceover_Normalization_Details", "Voiceover_Script",
                "Voiceover_URL", "Voiceover_Google_Drive_File_ID"):
        if str(extras.get(key) or "").strip() != field_str(item, key).strip():
            return False
    if extras.get("Voiceover_URL") or extras.get("Voiceover_Google_Drive_File_ID"):
        return False
    if str(row.get("content_status") or "") != "Ready for Voiceover" or str(row.get("voiceover_status") or "") != "Ready":
        return False
    if str(extras.get("Voiceover_Normalization_Details") or "").startswith(LEASE_PREFIX):
        # Expiry cannot prove that the earlier provider call did not occur.
        return False
    # Preserve the entire JSONB compare-and-set, but pass it in a POST body.
    # Long timed scripts and creative directives can exceed URL limits before
    # PostgREST sees a PATCH. An ambiguous RPC response never authorizes TTS.
    result = _rest(settings, "rpc/studio_claim_content_voiceover", "POST", {
        "p_content_record_id": content_id,
        "p_profile_id": row["content_profile_id"],
        "p_expected_updated_at": row["updated_at"],
        "p_expected_extras": extras,
        "p_lease": lease,
        "p_started_at": started_at,
    }, prefer="return=representation")
    return result is True
