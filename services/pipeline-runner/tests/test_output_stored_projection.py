"""Routine Platform Output reads omit generated *_text columns; guarded RPCs still get the full row."""
from __future__ import annotations

from urllib.parse import parse_qs, urlsplit

import pytest

import supabase_pipeline as sp
import supabase_reads
from airtable.constants import PLATFORM_OUTPUTS_TABLE

SETTINGS = {"supabase_url": "https://example.supabase.co", "supabase_service_role_key": "k"}
RECORD = "rec00000000000001"


def _stored(**overrides):
    row = dict.fromkeys(sp.OUTPUT_STORED_COLUMNS)
    row.update(id="11111111-1111-4111-8111-111111111111", airtable_record_id=RECORD,
               platform="Facebook", remotion_props={"a": 1}, error_messages={}, **overrides)
    return row


def _full(row, **overrides):
    return {**row, **dict.fromkeys(sp.OUTPUT_GENERATED_COLUMNS, "copy"), **overrides}


class _Response:
    status_code, headers, text, content = 200, {}, "x", b"x"

    def __init__(self, payload):
        self._payload = payload

    def json(self):
        return self._payload


@pytest.fixture
def http(monkeypatch):
    calls, replies = [], []

    def request(method, url, **kwargs):
        calls.append((method, url, kwargs.get("json")))
        return _Response(replies.pop(0))

    monkeypatch.setattr("requests.request", request)
    return calls, replies


def _select(url):
    return parse_qs(urlsplit(url).query)["select"][0]


def test_get_record_projects_stored_columns_and_keeps_complete_snapshot(http, monkeypatch):
    monkeypatch.setenv("STUDIO_CONCURRENT_RENDER_TRIAL", "true")
    calls, replies = http
    row = _stored()
    replies.append([{**row, "content_items": None, "content_profiles": None}])
    record = supabase_reads.try_get_supabase_record(SETTINGS, PLATFORM_OUTPUTS_TABLE, RECORD)
    select = _select(calls[0][1])
    assert "*" not in select
    assert not any(name in select for name in sp.OUTPUT_GENERATED_COLUMNS)
    assert record["_render_claim_output_snapshot"] == row


def test_projection_covers_every_column_the_shaper_reads():
    used = {*supabase_reads._OUTPUT_FIELDS.values(), *sp.OUTPUT_JSON_COLUMNS.values(),
            "error_messages", "content_profile_id"}
    assert used <= set(sp.OUTPUT_STORED_COLUMNS)


def test_governors_targets_keep_full_row(http):
    from studio_produce.queued_governors_recovery import TARGETS

    calls, replies = http
    record_id = next(iter(TARGETS))
    replies.append([_full(_stored()) | {"airtable_record_id": record_id}])
    supabase_reads.try_get_supabase_record(SETTINGS, PLATFORM_OUTPUTS_TABLE, record_id)
    assert _select(calls[0][1]).startswith("*,")


@pytest.mark.parametrize("key", ["p_expected_output", "p_expected_source", "p_expected_target"])
def test_guarded_rpc_receives_full_row(http, key):
    calls, replies = http
    row = _stored()
    replies.extend([[_full(row)], {"accepted": True}])
    body = {key: row, "p_phase": "claim"}
    assert sp._rest(SETTINGS, "rpc/studio_4403_render_claim", "POST", body) == {"accepted": True}
    assert [c[0] for c in calls] == ["GET", "POST"]
    assert calls[1][2] == {key: _full(row), "p_phase": "claim"}
    assert body[key] is row


def test_changed_row_sends_the_stale_snapshot_so_the_rpc_rejects_it(http):
    calls, replies = http
    row = _stored()
    replies.extend([[_full(row, render_status="Rendering")], {"accepted": False}])
    sp._rest(SETTINGS, "rpc/studio_4403_render_claim", "POST", {"p_expected_output": row})
    assert calls[1][2]["p_expected_output"] == row


def test_missing_row_never_reaches_the_rpc(http):
    calls, replies = http
    replies.append([])
    with pytest.raises(RuntimeError):
        sp._rest(SETTINGS, "rpc/studio_4403_render_claim", "POST", {"p_expected_output": _stored()})
    assert len(calls) == 1


def test_already_full_row_is_not_read_again(http):
    calls, replies = http
    replies.append({"accepted": True})
    sp._rest(SETTINGS, "rpc/studio_4403_render_claim", "POST", {"p_expected_output": _full(_stored())})
    assert len(calls) == 1
