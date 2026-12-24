"""An I3 approval refused before its first write says so; anything later does not."""
import pytest
import requests

import supabase_pipeline as sp
from airtable.client import AirtableClient
from config import StageRequest
from i3 import processor
from stages import i3 as stage
from studio_produce.workload_governor import AdmissionDeferred

IDEA = "recABCDEF12345678"
SETTINGS = {"supabase_url": "https://x.test", "supabase_service_role_key": "k"}
ROW = {"airtable_record_id": IDEA, "payload": {"Candidate_Title": "T"}, "updated_at": "2026-12-24T00:00:00Z"}


def wire(monkeypatch, fail_on=None, error=None, receipt=None):
    calls = []

    def rest(_settings, path, method, body=None, *, prefer=None):
        calls.append(method)
        if method == fail_on:
            raise error
        if method == "GET":
            return [ROW]
        return [{"airtable_record_id": IDEA, "updated_at": "later"}] if receipt is None else receipt

    monkeypatch.setattr(sp, "_rest", rest)
    monkeypatch.setattr(sp, "side_table_export_enabled", lambda *_a: True)
    client = AirtableClient.__new__(AirtableClient)
    client._settings = SETTINGS
    for name, value in (("_legacy_export", False), ("_phase6_export", False),
                        ("_side_table_export", True), ("_archive_closed", True)):
        monkeypatch.setattr(client, name, lambda *_a, _v=value: _v, raising=False)
    monkeypatch.setattr("settings_store.commit_setting", lambda *_a: False)
    monkeypatch.setattr(client, "get_record", lambda *_a: {"id": IDEA, "fields": {"Candidate_Status": "Approved"}})
    monkeypatch.setattr(processor, "AirtableClient", lambda: client)
    monkeypatch.setattr(processor, "explicit_manual_idea", lambda _c: False)
    i4 = []
    monkeypatch.setattr(processor, "_trigger_i4", lambda *_a, **_k: i4.append(1) or {"content_item_id": IDEA})
    return calls, i4


def run():
    return stage.run(StageRequest.from_dict({"extra": {
        "record_id": IDEA, "action": "video_submit", "production_platforms": "Instagram",
        "production_content_type": "Vertical Short Video"}}))


@pytest.mark.parametrize("method", ["GET", "PATCH"])
def test_refused_admission_is_attested_and_never_reaches_i4(monkeypatch, method):
    _calls, i4 = wire(monkeypatch, method, AdmissionDeferred("supabase_write admission deferred"))
    result = run()
    assert result.status == "error"
    assert result.details["handoff_not_started"] is True
    assert i4 == []


@pytest.mark.parametrize("error", [
    requests.Timeout("read timed out"), RuntimeError("Supabase PATCH idea failed 503: upstream")])
def test_ambiguous_write_is_never_attested(monkeypatch, error):
    _calls, i4 = wire(monkeypatch, "PATCH", error)
    result = run()
    assert result.status == "error" and "handoff_not_started" not in result.details and i4 == []


def test_unverified_receipt_is_never_attested(monkeypatch):
    wire(monkeypatch, receipt=[])
    result = run()
    assert result.status == "error" and "handoff_not_started" not in result.details


def test_same_refusal_inside_i4_is_never_attested(monkeypatch):
    calls, _i4 = wire(monkeypatch)

    def i4_refused(*_a, **_k):
        raise sp.IdeaWriteNotStarted("supabase_write admission deferred")

    monkeypatch.setattr(processor, "_trigger_i4", i4_refused)
    result = run()
    assert "PATCH" in calls
    assert result.status == "error" and "handoff_not_started" not in result.details


def test_success_is_unchanged(monkeypatch):
    calls, i4 = wire(monkeypatch)
    result = run()
    assert result.status == "ok" and i4 == [1] and calls.count("PATCH") == 1
    assert "handoff_not_started" not in result.details


def test_refusal_after_a_committed_write_stays_ambiguous():
    with pytest.raises(AdmissionDeferred):
        with sp._before_idea_write(1):
            raise AdmissionDeferred("late")
