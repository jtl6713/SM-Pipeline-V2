import copy
from unittest.mock import Mock

import pytest

from p0202 import processor as p


def fixture(monkeypatch):
    slide = {"id": "recSLIDE000000001", "fields": {
        "Content Item": ["recParent"], "Slide_Voiceover_Status": "Ready",
        "Slide_Voiceover_Text": "The river comes alive.", "Slide_Voice_ID": "stale",
        "Studio_Voice_Prep_Request_ID": "request-1",
    }}
    row = {"airtable_record_id": slide["id"], "updated_at": "revision-1",
           "fields": copy.deepcopy(slide["fields"])}
    client = Mock()
    monkeypatch.setattr(p, "AirtableClient", lambda: client)
    monkeypatch.setattr(p, "_pick_slide", lambda *_: copy.deepcopy(slide))
    monkeypatch.setattr(p, "_canonical_slide", lambda *_: copy.deepcopy(row))
    monkeypatch.setattr(p, "resolve_content_voice_identity", lambda *_a, **_k: ("profile-1", "canonical"))
    monkeypatch.setattr(p, "pipeline_settings", lambda *_: {})
    writes = []

    def cas(_client, expected, patch):
        if expected["updated_at"] != row["updated_at"]:
            return False
        writes.append(copy.deepcopy(patch))
        row["fields"].update(copy.deepcopy(patch))
        row["updated_at"] += "x"
        return True

    monkeypatch.setattr(p, "_compare_and_set_slide", cas)

    def synth(text, *, voice_id, on_provider_receipt):
        assert voice_id == "canonical"
        on_provider_receipt({"request_id": "provider-request", "history_item_id": "provider-history"})
        return b"raw"

    paid = Mock(side_effect=synth)
    monkeypatch.setattr(p, "synthesize_voiceover_by_id", paid)
    monkeypatch.setattr(p, "normalize_voiceover", lambda *_a, **_k: ({}, b"normalized"))
    drive = Mock()
    drive.upload_and_share.return_value = {"id": "drive-file"}
    drive.download_file.return_value = (b"normalized", "audio/mpeg")
    monkeypatch.setattr(p, "GoogleDriveClient", lambda: drive)
    return slide, row, writes, paid, drive


def test_slide_exact_profile_replaces_stale_snapshot_and_commits_receipt(monkeypatch):
    slide, row, writes, paid, drive = fixture(monkeypatch)
    result = p.process_request(slide_record_id=slide["id"])
    assert result["processed"] and result["slide_voice_id"] == "canonical"
    assert len(writes) == 2
    assert writes[0][p.CLAIM_FIELD]["state"] == "generating"
    receipt = writes[-1][p.CLAIM_FIELD]
    assert receipt["state"] == "verified"
    assert receipt["profile_id"] == "profile-1"
    assert receipt["voice_id"] == "canonical"
    assert receipt["provider_receipt"]["history_item_id"] == "provider-history"
    paid.assert_called_once()
    drive.download_file.assert_called_once()


def test_lost_atomic_claim_never_pays(monkeypatch):
    slide, row, writes, paid, drive = fixture(monkeypatch)
    monkeypatch.setattr(p, "_compare_and_set_slide", lambda *_: False)
    assert p.process_request(slide_record_id=slide["id"])["reason"] == "slide_narration_claim_lost"
    paid.assert_not_called()
    drive.upload_and_share.assert_not_called()


def test_ambiguous_attempt_survives_new_request_token(monkeypatch):
    slide, row, writes, paid, drive = fixture(monkeypatch)
    row["fields"][p.CLAIM_FIELD] = {"state": "generating", "request_id": "older"}
    result = p.process_request(slide_record_id=slide["id"])
    assert result["reason"] == "slide_narration_attempt_reconciliation_required"
    paid.assert_not_called()


def test_profile_change_before_paid_call_fails_closed(monkeypatch):
    slide, row, writes, paid, drive = fixture(monkeypatch)
    monkeypatch.setattr(p, "resolve_content_voice_identity",
                        Mock(side_effect=[("profile-1", "canonical"), ("profile-1", "changed")]))
    with pytest.raises(RuntimeError, match="revision changed"):
        p.process_request(slide_record_id=slide["id"])
    paid.assert_not_called()


def test_slide_parent_ambiguous_does_not_resolve_voice(monkeypatch):
    slide, row, writes, paid, drive = fixture(monkeypatch)
    row["fields"]["Content Item"] = ["recParent", "recOther"]
    with pytest.raises(RuntimeError, match="Exact slide content link"):
        p.process_request(slide_record_id=slide["id"])
    paid.assert_not_called()


def test_cas_uses_exact_supabase_revision(monkeypatch):
    import supabase_pipeline
    from urllib.parse import unquote
    client = Mock(_settings={})
    row = {"airtable_record_id": "recSlide", "updated_at": "2026-11-29T17:00:00+00:00",
           "fields": {"Slide_Voiceover_Status": "Ready"}}
    rest = Mock(return_value=[])
    monkeypatch.setattr(supabase_pipeline, "_rest", rest)
    assert not p._compare_and_set_slide(client, row, {p.CLAIM_FIELD: {"attempt": "test"}})
    args = rest.call_args.args
    assert "airtable_record_id=eq.recSlide" in args[1]
    assert "updated_at=eq.2026-11-29T17:00:00+00:00" in unquote(args[1])
    assert args[2] == "PATCH"
    assert rest.call_args.kwargs["prefer"] == "return=representation"
