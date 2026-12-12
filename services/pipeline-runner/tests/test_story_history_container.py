"""Paid Story history may arrive in a different MP3 container. No new synthesis."""
import hashlib

import pytest

from studio_produce.story_generation_claim import prepare_receipted_story_recovery
from studio_produce.story_history_recovery import download_receipted_history, mpeg_audio


class _Claim:
    def __init__(self, digest):
        self.provider_receipt = {"audio_sha256": digest}
        self.normalized_sha256 = None
        self.state = "failed"

    def _transition(self, state, normalized_sha256=None):
        self.state = state
        self.normalized_sha256 = normalized_sha256


def _mpeg():
    return b"ID3" + b"\x00" * 1100


def test_short_or_non_mpeg_body_is_not_a_container():
    assert mpeg_audio(b"ID3" + b"\x00" * 20) is False
    assert mpeg_audio(b"nope" * 400) is False
    assert mpeg_audio(_mpeg()) is True


def test_prepare_rejects_a_different_body_without_a_verified_container():
    claim = _Claim("a" * 64)
    with pytest.raises(RuntimeError, match="exact receipt"):
        prepare_receipted_story_recovery(claim, _mpeg(), b"normalized", history_container_verified=False)
    with pytest.raises(RuntimeError, match="exact receipt"):
        prepare_receipted_story_recovery(claim, b"wrong", b"normalized", history_container_verified=True)


def test_prepare_binds_a_metadata_matched_mpeg_container():
    claim = _Claim("b" * 64)
    digest = prepare_receipted_story_recovery(
        claim, _mpeg(), b"normalized", history_container_verified=True)
    assert digest == hashlib.sha256(b"normalized").hexdigest()
    assert claim.state == "prepared"
    assert claim.provider_receipt["audio_sha256"] == "b" * 64


class _Response:
    def __init__(self, status, payload=None, body=b""):
        self.status_code = status
        self._payload = payload
        self._body = body

    def json(self):
        return self._payload

    def iter_content(self, chunk_size=65536):
        yield self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def test_download_keeps_metadata_matched_mpeg_when_response_hash_differs(monkeypatch):
    body = _mpeg()
    meta = {
        "history_item_id": "history123",
        "request_id": "request-123",
        "text": "Heading to The Loop?",
        "voice_id": "voice-id",
        "model_id": "eleven_multilingual_v2",
        "source": "TTS",
    }
    calls = []

    def fake_get(url, headers=None, timeout=None, stream=False, allow_redirects=None):
        calls.append(stream)
        if stream:
            return _Response(200, body=body)
        return _Response(200, payload=meta)

    monkeypatch.setattr(
        "studio_produce.story_history_recovery.load_settings",
        lambda: {"elevenlabs_api_key": "test-key"},
    )
    monkeypatch.setattr("studio_produce.story_history_recovery.requests.get", fake_get)
    receipt = {
        "provider": "elevenlabs",
        "requested_voice_id": "voice-id",
        "request_id": "request-123",
        "history_item_id": "history123",
        "audio_sha256": "c" * 64,
    }
    assert download_receipted_history(receipt, "Heading to The Loop?", "voice-id") == body
    assert calls == [False, True]


def test_download_still_refuses_a_non_mpeg_hash_mismatch(monkeypatch):
    meta = {
        "history_item_id": "history123",
        "request_id": "request-123",
        "text": "Heading to The Loop?",
        "voice_id": "voice-id",
        "model_id": "eleven_multilingual_v2",
        "source": "TTS",
    }

    def fake_get(url, headers=None, timeout=None, stream=False, allow_redirects=None):
        if stream:
            return _Response(200, body=b"not-audio" * 8)
        return _Response(200, payload=meta)

    monkeypatch.setattr(
        "studio_produce.story_history_recovery.load_settings",
        lambda: {"elevenlabs_api_key": "test-key"},
    )
    monkeypatch.setattr("studio_produce.story_history_recovery.requests.get", fake_get)
    receipt = {
        "provider": "elevenlabs",
        "requested_voice_id": "voice-id",
        "request_id": "request-123",
        "history_item_id": "history123",
        "audio_sha256": "d" * 64,
    }
    with pytest.raises(RuntimeError, match="checksum changed"):
        download_receipted_history(receipt, "Heading to The Loop?", "voice-id")
