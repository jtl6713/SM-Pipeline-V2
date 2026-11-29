"""Versioned P2 narration evidence; unreceipted media is never implicitly verified."""
from __future__ import annotations

import hashlib
import json
from typing import Any

MARKER = "\n[runner-narration-v1] "


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def timeline_hash(timeline: dict | None) -> str:
    return sha256_bytes(json.dumps(timeline, sort_keys=True, separators=(",", ":"),
                                  ensure_ascii=False).encode("utf-8"))


def narration_identity(content_id: str, profile_id: str, voice_id: str,
                       script: str, timeline: dict | None) -> dict:
    return {"content_id": content_id, "profile_id": profile_id, "voice_id": voice_id,
            "script_sha256": sha256_bytes(script.encode("utf-8")),
            "timeline_sha256": timeline_hash(timeline)}


def encode_receipt(details: str, identity: dict, *, file_id: str, url: str,
                   audio: bytes, generated_at: str, attempt: str,
                   provider_receipts: list[dict] | None = None) -> str:
    if not all(identity.values()) or not all((file_id, url, audio, generated_at, attempt)):
        raise ValueError("Incomplete narration provenance")
    receipt = {**identity, "version": 1, "file_id": file_id, "url": url,
               "audio_sha256": sha256_bytes(audio), "generated_at": generated_at,
               "attempt": attempt, "provider": "elevenlabs",
               "provider_receipts": list(provider_receipts or [])}
    return details.split(MARKER, 1)[0] + MARKER + json.dumps(receipt, sort_keys=True, separators=(",", ":"))


def read_receipt(details: str) -> dict:
    if MARKER not in details:
        return {}
    try:
        value = json.loads(details.split(MARKER, 1)[1])
    except (ValueError, TypeError):
        return {}
    return value if isinstance(value, dict) and value.get("version") == 1 else {}


def receipt_matches(receipt: dict, identity: dict, *, file_id: str,
                    url: str, audio: bytes) -> bool:
    return (bool(file_id and url and audio and receipt.get("attempt") and receipt.get("generated_at"))
            and receipt.get("version") == 1 and receipt.get("provider") == "elevenlabs"
            and all(receipt.get(key) == value for key, value in identity.items())
            and receipt.get("file_id") == file_id and receipt.get("url") == url
            and receipt.get("audio_sha256") == sha256_bytes(audio))
