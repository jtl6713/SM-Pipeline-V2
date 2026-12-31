"""Exact receipt-only continuation is not a paid replay authorization."""
import hashlib
import json
import sqlite3

import pytest

from p2.narration_attempt_journal import NarrationAttemptJournal


def journal(tmp_path, lease="old", timeline="exact"):
    return NarrationAttemptJournal(tmp_path / "journal.sqlite3", identity={
        "content_id": "recContent", "profile_id": "recProfile", "voice_id": "voice",
        "script_sha256": "script", "timeline_sha256": timeline}, lease=lease)


def paid(j, scene, text, raw, attempt=1, selected=True):
    j.start(scene, attempt, text=text, voice_id="voice", speed=1.0)
    j.record(scene, attempt, {"provider": "elevenlabs", "requested_voice_id": "voice",
        "request_id": f"request{scene}-{attempt}", "history_item_id": f"history{scene}-{attempt}",
        "audio_sha256": hashlib.sha256(raw).hexdigest()})
    if selected:
        j.select(scene, attempt, audio=raw)


def test_explicit_preupload_unwind_and_one_claim(tmp_path):
    j = journal(tmp_path)
    paid(j, 1, "one", b"old", selected=False)
    paid(j, 1, "one", b"one", attempt=2)
    paid(j, 3, "three", b"three")  # deliberate silent scene 2
    spoken = {1: "one", 3: "three"}
    assert j.claim_complete_preupload(spoken) is None
    j.mark_preupload_failure()
    assert journal(tmp_path, timeline="changed").claim_complete_preupload(spoken) is None
    assert j.claim_complete_preupload({1: "changed", 3: "three"}) is None
    assert j.claim_complete_preupload({1: "one"}) is None
    evidence = journal(tmp_path).claim_complete_preupload(spoken)
    assert [(r["scene_index"], r["scene_attempt"], r["selected"]) for r in evidence] == [
        (1, 1, False), (1, 2, True), (3, 1, True)]
    j.mark_preupload_failure()  # cannot rearm a claimed recovery
    assert journal(tmp_path).claim_complete_preupload(spoken) is None


def test_ambiguous_or_incomplete_receipts_do_not_claim(tmp_path):
    j = journal(tmp_path)
    paid(j, 1, "one", b"one")
    j.start(2, 1, text="two", voice_id="voice", speed=1.0)
    j.mark_preupload_failure()
    assert j.claim_complete_preupload({1: "one", 2: "two"}) is None
    assert j.claim_complete_preupload({1: "one"}) is None
    assert journal(tmp_path, lease="other").claim_complete_preupload({1: "one"}) is None
    with sqlite3.connect(j.path) as db:
        assert db.execute("SELECT state FROM p2_preupload_recovery").fetchone() == ("failed_before_upload",)


def test_exact_history_audio_and_negative_proof(monkeypatch):
    from p2 import elevenlabs_client as e
    raw = b"fixture-audio"
    receipt = {"provider": "elevenlabs", "requested_voice_id": "voice",
               "request_id": "request", "history_item_id": "history",
               "audio_sha256": hashlib.sha256(raw).hexdigest()}
    meta = {"history_item_id": "history", "request_id": "request", "voice_id": "voice",
            "text": "exact scene", "model_id": e.ELEVENLABS_MODEL_ID,
            "source": "TTS", "content_type": "audio/mpeg"}
    calls = []
    class Response:
        status_code = 200
        def __init__(self, body): self.body = body
        def __enter__(self): return self
        def __exit__(self, *args): pass
        def iter_content(self, **kwargs): yield self.body
    def get(url, **kwargs):
        calls.append(url)
        assert kwargs["allow_redirects"] is False and kwargs["stream"] is True
        return Response(raw if url.endswith("/audio") else json.dumps(meta).encode())
    monkeypatch.setattr(e, "load_settings", lambda: {"elevenlabs_api_key": "test"})
    monkeypatch.setattr(e.requests, "get", get)
    monkeypatch.setattr(e.requests, "post", lambda *a, **k: pytest.fail("paid POST forbidden"))
    assert e.recover_selected_history_audio(receipt, text="exact scene", voice_id="voice") == raw
    assert calls == ["https://api.elevenlabs.io/v1/history/history",
                     "https://api.elevenlabs.io/v1/history/history/audio"]
    calls.clear()
    with pytest.raises(RuntimeError, match="metadata"):
        e.recover_selected_history_audio(receipt, text="changed", voice_id="voice")
    assert len(calls) == 1
    calls.clear()
    with pytest.raises(RuntimeError, match="digest"):
        e.recover_selected_history_audio({**receipt, "audio_sha256": "0"*64},
                                         text="exact scene", voice_id="voice")
    assert len(calls) == 2


def test_selected_audio_bypasses_paid_and_quiet_retry_with_silent_hold(monkeypatch):
    from p2 import timed_script_voiceover as t
    segments = [{"voiceover_text": "one"}, {"silent": True, "hold_seconds": 2},
                {"voiceover_text": "three"}]
    timeline = {"segments": segments}
    monkeypatch.setattr(t, "normalize_timeline", lambda x: x)
    monkeypatch.setattr(t, "silence_mp3_bytes", lambda _: b"silence")
    monkeypatch.setattr(t, "probe_audio_duration_bytes", lambda _: 10.0)
    monkeypatch.setattr(t, "apply_measured_durations", lambda timeline, _: timeline)
    monkeypatch.setattr(t, "concat_mp3_bytes", lambda parts: b"|".join(parts))
    monkeypatch.setattr(t, "MIN_VOICEOVER_SECONDS", 1.0)
    seen = []
    def recover(index, text):
        seen.append((index, text))
        return text.encode()
    result, _, durations = t.synthesize_timed_script_voiceover(timeline, voice_id="voice",
        synthesize=lambda *a, **k: pytest.fail("paid synthesis not allowed"),
        recovered_scene_audio=recover,
        is_quiet_segment=lambda _: pytest.fail("paid retry probe not allowed"))
    assert seen == [(1, "one"), (3, "three")]
    assert result == b"one|silence|three" and durations == [10.0]*3
