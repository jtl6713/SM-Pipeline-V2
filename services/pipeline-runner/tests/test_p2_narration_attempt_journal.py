"""Paid P2 receipts survive process interruption without authorizing a retry."""
import hashlib
import json
import sqlite3

import pytest

from p2.narration_attempt_journal import NarrationAttemptJournal


def _journal(tmp_path, lease="original"):
    return NarrationAttemptJournal(tmp_path / "receipts.sqlite3",
        identity={"content_id": "recExact", "profile_id": "recProfile",
                  "script_sha256": "script", "timeline_sha256": "timeline", "voice_id": "voice"},
        lease=lease)


def _receipt(audio, voice="voice"):
    return {"provider": "elevenlabs", "requested_voice_id": voice,
            "request_id": "request", "history_item_id": "history",
            "audio_sha256": hashlib.sha256(audio).hexdigest(),
            "ignored": "not stored"}


def _rows(journal):
    with sqlite3.connect(journal.path) as db:
        return db.execute("SELECT scene, attempt, receipt, selected FROM p2_scene_attempt ORDER BY scene, attempt").fetchall()


def test_interrupted_paid_attempts_and_selection_are_durable(tmp_path):
    j = _journal(tmp_path)
    j.start(1, 1, text="scene one", voice_id="voice", speed=1.0)
    j.record(1, 1, _receipt(b"first"))
    j.start(1, 2, text="scene one", voice_id="voice", speed=1.0)
    j.record(1, 2, _receipt(b"second"))
    j.select(1, 1, audio=b"first")
    j.start(2, 1, text="scene two", voice_id="voice", speed=1.0)
    reopened = _journal(tmp_path)
    rows = _rows(reopened)
    assert [(r[0], r[1], r[3]) for r in rows] == [(1, 1, 1), (1, 2, 0), (2, 1, 0)]
    assert json.loads(rows[0][2]) == {k: v for k, v in _receipt(b"first").items() if k != "ignored"}
    assert rows[2][2] is None
    with pytest.raises(sqlite3.IntegrityError):
        reopened.start(2, 1, text="scene two", voice_id="voice", speed=1.0)
    with pytest.raises(RuntimeError):
        reopened.select(1, 2, audio=b"second")
    with pytest.raises(RuntimeError):
        reopened.select(2, 1, audio=b"unknown")


def test_wrong_voice_audio_duplicate_and_generation_are_fenced(tmp_path):
    j = _journal(tmp_path)
    j.start(1, 1, text="one", voice_id="voice", speed=1.0)
    with pytest.raises(RuntimeError):
        j.record(1, 1, _receipt(b"raw", voice="other"))
    j.record(1, 1, _receipt(b"raw"))
    with pytest.raises(RuntimeError):
        j.record(1, 1, _receipt(b"replacement"))
    with pytest.raises(RuntimeError):
        j.select(1, 1, audio=b"replacement")
    j.select(1, 1, audio=b"raw")
    other = _journal(tmp_path, "another")
    with pytest.raises(RuntimeError):
        other.select(1, 1, audio=b"raw")
    other.start(1, 1, text="new", voice_id="voice", speed=1.0)
    assert len(_rows(j)) == 2


def test_quiet_scene_selects_exact_loudest_attempt_not_last():
    from p2.timed_script_voiceover import _synthesize_spoken_scene
    starts, selected = [], []
    raw = iter([b"louder", b"quieter"])
    output = _synthesize_spoken_scene("scene", voice_id="voice", scene_index=3,
        synthesize=lambda *a, **k: next(raw), is_quiet=lambda _: True,
        probe_volume=lambda b: -40 if b == b"louder" else -60,
        max_attempts=2, on_scene_attempt=lambda *a: starts.append(a),
        on_scene_selected=lambda *a: selected.append(a))
    assert starts == [(3, 1), (3, 2)]
    assert selected == [(3, 1, b"louder")]
    assert output == b"louder"


def test_quiet_scene_selects_first_nonquiet_attempt():
    from p2.timed_script_voiceover import _synthesize_spoken_scene
    selected = []
    raw = iter([b"quiet", b"good"])
    output = _synthesize_spoken_scene("scene", voice_id="voice", scene_index=1,
        synthesize=lambda *a, **k: next(raw), is_quiet=lambda b: b == b"quiet",
        probe_volume=lambda _: -20, max_attempts=3,
        on_scene_selected=lambda *a: selected.append(a))
    assert selected == [(1, 2, b"good")]
    assert output == b"good"
