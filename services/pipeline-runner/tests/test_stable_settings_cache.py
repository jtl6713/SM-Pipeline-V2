"""Only stable, non-secret settings are reused between publishing passes."""
from __future__ import annotations

import pytest

import settings_store
from airtable.constants import PIPELINE_SETTINGS_TABLE

SETTINGS = {
    "supabase_url": "https://example.supabase.co",
    "supabase_service_role_key": "k",
    "studio_write_source": "supabase",
}


def _formula(name):
    return f"AND({{Active}}=1,{{Setting_Name}}='{name}')"


@pytest.fixture
def reads(monkeypatch):
    settings_store.clear_stable_settings()
    calls, state = [], {"value": "v25.0", "now": 1000.0, "rows": None}

    def rest(_settings, path, method, body=None, *, prefer=None):
        calls.append((method, path))
        if method != "GET":
            return [{"airtable_record_id": "rec00000000000001"}]
        if state["rows"] is not None:
            return state["rows"]
        return [{"airtable_record_id": "rec00000000000001",
                 "payload": {"Active": True, "Setting_Value": state["value"]}}]

    monkeypatch.setattr("supabase_pipeline._rest", rest)
    monkeypatch.setattr("supabase_pipeline.studio_write_source", lambda _s=None: "supabase")
    monkeypatch.setattr("supabase_pipeline.supabase_configured", lambda _s=None: True)
    monkeypatch.setattr(settings_store.time, "monotonic", lambda: state["now"])
    yield calls, state
    settings_store.clear_stable_settings()


def _read(name, settings=SETTINGS):
    return settings_store.list_settings(settings, PIPELINE_SETTINGS_TABLE, _formula(name), 1)


@pytest.mark.parametrize("name", [
    "FACEBOOK_GRAPH_API_VERSION", "NYC_FACEBOOK_GRAPH_API_VERSION",
    "PUBLISH_LOCATION_PAGE_IDS_JSON", "META_PLACE_PAGE_IDS_JSON",
])
def test_stable_setting_is_read_once_until_it_expires(reads, name):
    calls, state = reads
    first = _read(name)
    state["value"] = "v26.0"
    assert _read(name) == first and len(calls) == 1
    state["now"] += settings_store.STABLE_SETTING_TTL_SECONDS
    assert _read(name)[0]["fields"]["Setting_Value"] == "v26.0"
    assert len(calls) == 2


@pytest.mark.parametrize("name", [
    "META_GRAPH_API_ACCESS_TOKEN", "NYC_FACEBOOK_PAGE_ACCESS_TOKEN", "NYC_FACEBOOK_PAGE_ID",
    "INSTAGRAM_BUSINESS_ACCOUNT_ID", "TIKTOK_PIPELINE_SECRET", "R2_UPLOAD_WORKER_SECRET",
    "TIKTOK_WORKER_BASE_URL", "AI_API_PREFERRED_PROVIDER", "FACEBOOK_GRAPH_API_VERSION_TOKEN",
])
def test_secrets_identities_and_switches_are_always_fresh(reads, name):
    calls, _ = reads
    _read(name), _read(name)
    assert len(calls) == 2


def test_confirmed_empty_answer_is_reused_but_a_failed_read_is_not(reads):
    calls, state = reads
    state["rows"] = "unavailable"
    assert _read("META_PLACE_PAGE_IDS_JSON") is None
    state["rows"] = []
    assert _read("META_PLACE_PAGE_IDS_JSON") == []
    assert _read("META_PLACE_PAGE_IDS_JSON") == []
    assert len(calls) == 2


def test_callers_cannot_change_the_saved_answer(reads):
    _read("FACEBOOK_GRAPH_API_VERSION")[0]["fields"]["Setting_Value"] = "changed"
    assert _read("FACEBOOK_GRAPH_API_VERSION")[0]["fields"]["Setting_Value"] == "v25.0"


def test_projects_do_not_share_answers(reads):
    calls, _ = reads
    _read("FACEBOOK_GRAPH_API_VERSION")
    _read("FACEBOOK_GRAPH_API_VERSION", {**SETTINGS, "supabase_url": "https://other.supabase.co"})
    assert len(calls) == 2


def test_a_setting_write_clears_saved_answers(reads):
    _, state = reads
    _read("FACEBOOK_GRAPH_API_VERSION")
    state["value"] = "v26.0"
    settings_store.commit_setting(SETTINGS, PIPELINE_SETTINGS_TABLE, "rec00000000000001", {"Setting_Value": "v26.0"})
    assert _read("FACEBOOK_GRAPH_API_VERSION")[0]["fields"]["Setting_Value"] == "v26.0"
