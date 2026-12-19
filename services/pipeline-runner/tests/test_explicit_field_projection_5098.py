"""#5098: explicit list projections retain compatibility semantics at the wire."""
import json
from urllib.parse import parse_qs, urlsplit

import pytest

import supabase_reads as reads
from airtable.constants import CONTENT_ITEMS_TABLE, MEDIA_ASSETS_TABLE, PLATFORM_OUTPUTS_TABLE, PRODUCTION_REQUESTS_TABLE
from tests.test_supabase_pipeline_writes import _settings


def _wire_projection(full_row, select):
    """Fixture model of PostgREST typed and aliased JSON key selection."""
    result = {}
    for term in select.split(","):
        if ":" not in term:
            result[term] = full_row.get(term)
            continue
        alias, path = term.split(":", 1)
        bag, key = path.split("->", 1)
        value = full_row.get(bag)
        result[alias] = value.get(key.strip('"')) if isinstance(value, dict) else None
    return result


@pytest.mark.parametrize("fields", [
    ["Google Drive File ID"],  # A2B exact/batch lookup; A1S catalog identity.
    ["Asset Name", "Google Drive File ID", "File_Size_Bytes"],  # A2 dedupe.
    ["Asset Name", "Google Drive URL", "Active", "Do_Not_Use", "File_Size_Bytes", "MIME_Type"],
])
def test_media_explicit_fields_one_wire_read_and_full_shape_parity(monkeypatch, fields):
    row = {
        "airtable_record_id": "recAsset1",
        "asset_name": "canonical name",
        "google_drive_file_id": None,
        "google_drive_url": None,
        "file_size_bytes": 0,
        "active": False,
        "do_not_use": True,
        "mime_type": None,
        "metadata": {
            "Asset Name": "stale name",
            "Google Drive File ID": "legacy-drive",
            "google_drive_url": "legacy-url",
            "File_Size_Bytes": 100,
            "Active": True,
            "Do_Not_Use": False,
            "MIME_Type": "video/mp4",
            "unrequested_history": "x" * 100_000,
        },
    }
    full = reads._record_from_row(row, MEDIA_ASSETS_TABLE)
    expected = {k: v for k, v in full["fields"].items() if k in fields}
    calls = []

    def rest(_settings, path, method):
        assert method == "GET"
        query = parse_qs(urlsplit(path).query)
        select = query["select"][0]
        assert query["limit"] == ["7"]
        assert query["order"] == ["airtable_record_id.asc"]
        assert "metadata" not in select.split(",")
        assert "*" not in select
        projected = _wire_projection(row, select)
        assert len(json.dumps(projected)) < 1000
        calls.append(select)
        return [projected]

    monkeypatch.setattr(reads, "_rest", rest)
    records = reads.try_list_supabase_records(
        _settings(), MEDIA_ASSETS_TABLE, fields=fields, max_records=7)
    assert records == [{"id": row["airtable_record_id"], "fields": expected}]
    assert len(calls) == 1


def test_output_hold_fields_keep_typed_and_legacy_authority_without_blobs(monkeypatch):
    fields = ["Publish_Status", "Publish_Hold_Reason", "Publish_Hold_Source", "Do_Not_Publish"]
    row = {
        "airtable_record_id": "recOutput5098",
        "publish_status": "Not Ready",
        "publish_hold_reason": "",
        "publish_hold_source": None,
        "do_not_publish": False,
        "error_messages": {
            "Publish_Status": "Ready to Publish",
            "Publish_Hold_Reason": "stale",
            "Publish_Hold_Source": "legacy-owner",
            "Do_Not_Publish": True,
            "unrequested_history": "x" * 100_000,
        },
    }
    full = reads._record_from_row(row, PLATFORM_OUTPUTS_TABLE)
    expected = {k: v for k, v in full["fields"].items() if k in fields}
    calls = []

    def rest(_settings, path, method):
        assert method == "GET"
        query = parse_qs(urlsplit(path).query)
        select = query["select"][0]
        assert "creative_render_manifest" not in select
        assert "content_items(" not in select
        assert "error_messages" not in select.split(",")
        assert "publish_hold_reason" in select and "publish_hold_source" in select
        calls.append(select)
        return [_wire_projection(row, select)]

    monkeypatch.setattr(reads, "_rest", rest)
    assert reads.try_list_supabase_records(
        _settings(), PLATFORM_OUTPUTS_TABLE, fields=fields,
    ) == [{"id": row["airtable_record_id"], "fields": expected}]
    assert len(calls) == 1
    assert expected == {
        "Publish_Status": "Not Ready", "Publish_Hold_Reason": "",
        "Publish_Hold_Source": "legacy-owner", "Do_Not_Publish": False,
    }


@pytest.mark.parametrize("table,fields,row", [
    (CONTENT_ITEMS_TABLE, ["Content_ID", "Content_Status"],
     {"airtable_record_id": "recContent", "content_number": 0, "content_status": None,
      "extras": {"Content_ID": 42, "Content_Status": "Needs Assets", "unused": "x" * 50_000}}),
    (PRODUCTION_REQUESTS_TABLE, ["Request_Status", "Studio_Output_Plan_JSON"],
     {"airtable_record_id": "recRequest", "request_status": "Submitted", "output_plan": None,
      "publish_status": {"Request_Status": "Stale", "Studio_Output_Plan_JSON": {"ok": True},
                         "unused": "x" * 50_000}}),
])
def test_other_flat_mapped_fields_preserve_json_types(monkeypatch, table, fields, row):
    full = reads._record_from_row(row, table)
    calls = []

    def rest(_settings, path, _method):
        select = parse_qs(urlsplit(path).query)["select"][0]
        calls.append(select)
        projected = _wire_projection(row, select)
        assert len(json.dumps(projected)) < 1000
        return [projected]

    monkeypatch.setattr(reads, "_rest", rest)
    assert reads.try_list_supabase_records(_settings(), table, fields=fields) == [
        {"id": row["airtable_record_id"], "fields": {k: v for k, v in full["fields"].items() if k in fields}}
    ]
    assert len(calls) == 1


@pytest.mark.parametrize("response", [
    {"code": "PGRST", "message": "unverified"},
    [{"airtable_record_id": "recAsset", "google_drive_file_id": None}],
])
def test_incomplete_projected_response_fails_closed_no_full_retry(monkeypatch, response):
    calls = []
    def rest(_settings, path, _method):
        calls.append(path)
        return response
    monkeypatch.setattr(reads, "_rest", rest)
    assert reads.try_list_supabase_records(
        _settings(), MEDIA_ASSETS_TABLE, fields=["Google Drive File ID"],
    ) is None
    assert len(calls) == 1


@pytest.mark.parametrize("fields", [None, [], ["Output_Title"], ["FB_Resolved_Publish_Mode"],
                                   ["Output_ID", "Unsupported_Field"]])
def test_unproven_or_dependency_derived_fields_do_not_use_narrow_projection(fields):
    assert reads._explicit_field_projection(PLATFORM_OUTPUTS_TABLE, fields) is None


def test_callsite_identity_and_status_only():
    from a1s.processor import _catalog_source_ids
    from c8.processor import _find_existing
    from unittest.mock import Mock

    catalog = Mock()
    catalog.list_records.return_value = [
        {"id": "recMedia", "fields": {"Google Drive File ID": "drive-one"}}
    ]
    assert _catalog_source_ids(catalog, 100) == {"drive-one": "recMedia"}
    assert catalog.list_records.call_args.kwargs["fields"] == ["Google Drive File ID"]

    gallery = Mock()
    existing = {"id": "recOutput", "fields": {"Publish_Status": "Not Ready"}}
    gallery.list_records.return_value = [existing]
    assert _find_existing(
        gallery, content_id=1, platform="Instagram", ratio="4:5", test_run_id="",
    ) == existing
    assert gallery.list_records.call_args.kwargs["fields"] == ["Publish_Status"]
