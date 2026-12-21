"""Supabase-only read contracts; legacy source flags never restore Airtable."""

import requests
import pytest

from airtable.client import AirtableClient
from airtable.constants import CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE
from tests.test_supabase_pipeline_writes import Response, _settings


def _client(**extra):
    return AirtableClient(settings=_settings(**extra))


def test_default_output_list_uses_supabase_without_airtable(monkeypatch):
    seen = []
    monkeypatch.setattr(requests, "get", lambda *_a, **_k: (_ for _ in ()).throw(AssertionError("Airtable")))
    def fake_request(method, url, *, headers, json, timeout):
        seen.append((method, url))
        return Response([{"airtable_record_id": "recOutput1", "platform": "Instagram", "error_messages": {"_runner_record_projection": "v1"}}])
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client().list_records(PLATFORM_OUTPUTS_TABLE, max_records=5)
    assert rows[0]["id"] == "recOutput1"
    assert seen and all("supabase.co" in url for _method, url in seen)

def test_write_sor_missing_supabase_does_not_invent_empty_list(monkeypatch):
    monkeypatch.setattr(requests, "get", lambda *_a, **_k: (_ for _ in ()).throw(AssertionError("Airtable")))
    monkeypatch.setattr(requests, "request", lambda *_a, **_k: (_ for _ in ()).throw(RuntimeError("Supabase unavailable")))
    with pytest.raises(RuntimeError, match="Supabase list query"):
        _client(studio_write_source="supabase").list_records(PLATFORM_OUTPUTS_TABLE)

def test_output_flag_reads_supabase_and_keeps_the_airtable_id(monkeypatch):
    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable list")

    def fake_request(method, url, *, headers, json, timeout):
        assert method == "GET"
        assert "platform_outputs" in url
        assert "output_number" in url
        return Response([{
            "airtable_record_id": "recOutput9",
            "output_number": 9,
            "platform": "Instagram",
            "do_not_publish": False,
            "error_messages": {"_runner_record_projection": "v1"},
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client(studio_runner_output_read_source="supabase").list_records(
        PLATFORM_OUTPUTS_TABLE, max_records=5,
    )
    assert rows == [{
        "id": "recOutput9",
        "fields": {
            "Output_ID": 9,
            "Platform": "Instagram",
            "Do_Not_Publish": False,
            "FB_Resolved_Publish_Mode": "Single Photo",
            "YouTube_Action_Due_Now": 0,
            "TikTok_Draft_Action_Due_Now": 0,
            "FB_Action_Due_Now": 0,
            "IG_Carousel_Due_Now": 1,
            "IG_Carousel_All_Children_Ready": 0,
            "Assets_Need_Resolution": 1,
            "TTD0_Asset_Route_Ready": 0,
        },
    }]


def test_unmarked_list_uses_supabase_when_runner_reads_supabase(monkeypatch):
    airtable = []

    def fake_get(url, *, headers, params, timeout):
        airtable.append(url)
        return Response({"records": [{"id": "recOutput1", "fields": {"Platform": "TikTok"}}]})

    def fake_request(method, url, *, headers, json, timeout):
        if "order=output_number" in url:
            return Response([])
        return Response([{
            "airtable_record_id": "recOutput1",
            "platform": "Instagram",
            "error_messages": {
                "TikTok_Draft_Publish_ID": "v_inbox_url~v2.lean-stamp",
                "Output_Notes": "lean",
            },
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    client = _client(studio_runner_output_read_source="supabase")
    unmarked = client.list_records(PLATFORM_OUTPUTS_TABLE, max_records=5)
    assert unmarked[0]["fields"]["Platform"] == "Instagram"
    assert unmarked[0]["fields"]["TikTok_Draft_Publish_ID"] == "v_inbox_url~v2.lean-stamp"
    assert airtable == []
    empty = client.list_records(PLATFORM_OUTPUTS_TABLE, max_records=5, sort_field="Output_ID")
    assert empty == []
    assert airtable == []


def test_stale_content_flag_does_not_restore_airtable_reads(monkeypatch):
    seen = []
    monkeypatch.setattr(requests, "get", lambda *_a, **_k: (_ for _ in ()).throw(AssertionError("Airtable")))
    def fake_request(method, url, *, headers, json, timeout):
        seen.append(url)
        if "platform_outputs" in url:
            return Response([{"airtable_record_id": "recOutputIg", "platform": "Instagram", "error_messages": {"_runner_record_projection": "v1"}}])
        if "content_items" in url:
            return Response([{"airtable_record_id": "recContent1", "content_title": "Pier", "error_messages": {"_runner_record_projection": "v1"}}])
        raise AssertionError(url)
    monkeypatch.setattr(requests, "request", fake_request)
    client = _client(studio_runner_output_read_source="supabase", studio_runner_content_read_source="airtable")
    outputs = client.list_records(PLATFORM_OUTPUTS_TABLE, formula='{Platform}="Instagram"', max_records=2)
    contents = client.list_records(CONTENT_ITEMS_TABLE, max_records=2)
    assert outputs[0]["id"] == "recOutputIg"
    assert contents[0]["id"] == "recContent1"
    assert len(seen) == 2

def test_unsupported_view_fails_closed_instead_of_reading_airtable(monkeypatch):
    monkeypatch.setattr(requests, "get", lambda *_a, **_k: (_ for _ in ()).throw(AssertionError("Airtable")))
    def fake_request(method, url, *, headers, json, timeout):
        return Response([{"airtable_record_id": "recRetry1", "platform": "TikTok", "publish_next_retry_at": "2020-01-01T00:00:00Z", "error_messages": {"_runner_record_projection": "v1"}}])
    monkeypatch.setattr(requests, "request", fake_request)
    client = _client(studio_runner_output_read_source="supabase")
    rows = client.list_records(PLATFORM_OUTPUTS_TABLE, formula='IS_BEFORE({Publish_Next_Retry_At},NOW())', max_records=2)
    assert rows[0]["id"] == "recRetry1"
    with pytest.raises(RuntimeError, match="Supabase list query"):
        client.list_records(PLATFORM_OUTPUTS_TABLE, view="Ready Queue", max_records=2)

def test_unsupported_view_fails_explicitly_when_airtable_retired(monkeypatch):
    """An untranslatable view must not become a fabricated empty result."""

    def fake_get(*_a, **_k):
        raise AssertionError("airtable list")

    def fake_request(method, url, *, headers, json, timeout):
        return Response([{
            "airtable_record_id": "recRetry1",
            "platform": "TikTok",
            "publish_next_retry_at": "2020-01-01T00:00:00Z",
            "error_messages": {"_runner_record_projection": "v1"},
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    client = _client(
        studio_write_source="supabase",
        studio_runner_output_read_source="supabase",
    )
    with pytest.raises(RuntimeError, match="Supabase list query"):
        client.list_records(PLATFORM_OUTPUTS_TABLE, view="Ready Queue")


def test_snapshotted_view_reads_supabase(monkeypatch):
    seen = []

    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable list")

    def fake_request(method, url, *, headers, json, timeout):
        seen.append(url)
        return Response([{
            "airtable_record_id": "recRender1",
            "render_status": "Rendering",
            "error_messages": {"_runner_record_projection": "v1", "Remotion_Status_URL": "https://render.example/job"},
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client(studio_runner_output_read_source="supabase").list_records(
        PLATFORM_OUTPUTS_TABLE,
        view="R5 - Rendering Jobs to Poll",
        formula="{Test_Run_ID}=BLANK()",
        max_records=5,
    )
    assert rows[0]["id"] == "recRender1"
    assert "render_status.eq.Rendering" in seen[0]
    assert "test_run_id" in seen[0]


def test_produce_content_number_find_reads_supabase(monkeypatch):
    seen = []

    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable list")

    def fake_request(method, url, *, headers, json, timeout):
        seen.append(url)
        return Response([{
            "airtable_record_id": "recOutput102",
            "output_number": 12,
            "error_messages": {"_runner_record_projection": "v1"},
            "content_items": {"airtable_record_id": "recContent1023456"},
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client(studio_runner_output_read_source="supabase").list_records(
        PLATFORM_OUTPUTS_TABLE,
        formula='FIND(",102,", "," & ARRAYJOIN({Content_Item}) & ",")>0',
        max_records=50,
        sort_field="Output_ID",
        sort_direction="desc",
    )
    assert rows[0]["id"] == "recOutput102"
    assert "content_number.eq.102" in seen[0]
    assert "and=" in seen[0]


def test_or_formula_reads_supabase(monkeypatch):
    seen = []

    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable list")

    def fake_request(method, url, *, headers, json, timeout):
        seen.append(url)
        return Response([{
            "airtable_record_id": "recOutputOr",
            "platform": "TikTok",
            "error_messages": {"_runner_record_projection": "v1"},
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client(studio_runner_output_read_source="supabase").list_records(
        PLATFORM_OUTPUTS_TABLE,
        formula='OR({Platform}="TikTok",{Platform}="Instagram")',
        max_records=5,
    )
    assert rows[0]["id"] == "recOutputOr"
    assert "or(platform.eq.TikTok,platform.eq.Instagram)" in seen[0]


def test_r4_style_formula_reads_supabase(monkeypatch):
    seen = []

    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable list")

    def fake_request(method, url, *, headers, json, timeout):
        seen.append(url)
        return Response([{
            "airtable_record_id": "recReady1",
            "render_status": "Ready for Render",
            "final_file_url": None,
            "remotion_job_id": None,
            "test_run_id": None,
            "error_messages": {
                "_runner_record_projection": "v1",
                "Composition_ID": "Main",
                "Output_Filename": "out.mp4",
                "Render_Clip_List_JSON": "[]",
                "Render_Total_Frames": 120,
            },
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    formula = (
        'AND({Test_Run_ID}=BLANK(),AND({Render_Status}="Ready for Render",'
        '{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",'
        '{Render_Total_Frames}>0,{Final_File_URL}="",{Remotion_Job_ID}=""))'
    )
    rows = _client(studio_runner_output_read_source="supabase").list_records(
        PLATFORM_OUTPUTS_TABLE, formula=formula, max_records=5,
    )
    assert rows[0]["id"] == "recReady1"
    assert "render_status.eq.Ready" in seen[0]
    assert "error_messages->>Composition_ID" in seen[0]
    assert "render_total_frames.gt.0" in seen[0]
    assert "output_filename" in seen[0]
    assert "render_clip_list_text" in seen[0]


def test_get_record_uses_a_marked_projection_and_keeps_links(monkeypatch):
    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable get")

    def fake_request(method, url, *, headers, json, timeout):
        assert method == "GET"
        assert "airtable_record_id=eq.recOutput9" in url
        assert "content_items" in url
        return Response([{
            "airtable_record_id": "recOutput9",
            "platform": "Instagram",
            "output_number": 9,
            "selected_assets": {"clips": [1]},
            "error_messages": {
                "_runner_record_projection": "v1",
                "_airtable_links": {"Content_Item": "recContent9"},
                "Output_Notes": "keep",
            },
            "content_items": {"airtable_record_id": "recContent9"},
            "content_profiles": {"airtable_record_id": "recProfile9"},
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    row = _client(studio_runner_output_read_source="supabase").get_record(
        PLATFORM_OUTPUTS_TABLE, "recOutput9",
    )
    assert row["id"] == "recOutput9"
    assert row["fields"]["Platform"] == "Instagram"
    assert row["fields"]["Output_Notes"] == "keep"
    assert row["fields"]["Selected_Assets_JSON"] == {"clips": [1]}
    assert row["fields"]["Content_Item"] == ["recContent9"]
    assert row["fields"]["Content_Profile"] == ["recProfile9"]
    assert "_runner_record_projection" not in row["fields"]


def test_exact_r4_get_uses_authoritative_typed_filename_frames_and_clips(monkeypatch):
    """A complete Supabase render package must be R4-eligible without legacy bag copies."""
    from r4.processor import _eligible_exact_output

    def fake_get(*_args, **_kwargs):
        raise AssertionError("frozen Airtable archive read forbidden")

    def fake_request(method, url, *, headers, json, timeout):
        assert method == "GET"
        assert "airtable_record_id=eq.recR4typed" in url
        return Response([{
            "airtable_record_id": "recR4typed",
            "platform": "YouTube",
            "output_status": "In Production",
            "render_status": "Ready for Render",
            "output_filename": "studio-typed-youtube-short.mp4",
            "render_total_frames": 900,
            "publish_hold_reason": "Canonical hold",
            "render_clip_list": [
                {"url": "https://media.chicagoshining.com/a.jpg"},
                {"url": "https://media.chicagoshining.com/b.jpg"},
            ],
            "remotion_job_id": None,
            "final_file_url": None,
            "test_run_id": None,
            "error_messages": {
                "Composition_ID": "ChicagoShiningPhotoSequence",
                # A stale archived bag must not override typed values.
                "Output_Filename": "stale-file.mp4",
                "Render_Total_Frames": 30,
                "Publish_Hold_Reason": "Stale archived reason",
            },
            "content_items": {"airtable_record_id": "recParent"},
            "content_profiles": {"airtable_record_id": "recProfile"},
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    row = _client(studio_write_source="supabase", studio_runner_output_read_source="supabase").get_record(
        PLATFORM_OUTPUTS_TABLE, "recR4typed",
    )
    assert row["fields"]["Output_Filename"] == "studio-typed-youtube-short.mp4"
    assert row["fields"]["Render_Total_Frames"] == 900
    assert row["fields"]["Publish_Hold_Reason"] == "Canonical hold"
    assert len(row["fields"]["Render_Clip_List_JSON"]) == 2
    assert _eligible_exact_output(row) is True
    row["fields"]["Remotion_Job_ID"] = "job-existing"
    assert _eligible_exact_output(row) is False


def test_unmarked_get_uses_supabase_bag_when_runner_reads_supabase(monkeypatch):
    airtable = []

    def fake_get(url, *, headers, timeout):
        airtable.append(url)
        return Response({"id": "recOutput1", "fields": {"Platform": "TikTok"}})

    def fake_request(*_args, **_kwargs):
        return Response([{
            "airtable_record_id": "recOutput1",
            "platform": "TikTok",
            "tiktok_draft_status": "Processing",
            "error_messages": {
                "TikTok_Draft_Publish_ID": "v_inbox_url~v2.lean-stamp",
            },
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    unmarked = _client(studio_runner_output_read_source="supabase").get_record(
        PLATFORM_OUTPUTS_TABLE, "recOutput1",
    )
    assert unmarked["fields"]["Platform"] == "TikTok"
    assert unmarked["fields"]["TikTok_Draft_Status"] == "Processing"
    assert unmarked["fields"]["TikTok_Draft_Publish_ID"] == "v_inbox_url~v2.lean-stamp"
    assert airtable == []


def test_typed_tiktok_status_wins_over_stale_bag(monkeypatch):
    """TTD1 stamps typed Processing; bag can still say Ready for Delivery."""

    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable get")

    def fake_request(*_args, **_kwargs):
        return Response([{
            "airtable_record_id": "recDOmhbY27l8SNCj",
            "platform": "TikTok",
            "tiktok_draft_status": "Processing",
            "publish_status": "Publishing",
            "error_messages": {
                "TikTok_Draft_Status": "Ready for Delivery",
                "Publish_Status": "Ready to Publish",
                "TikTok_Draft_Publish_ID": "v_inbox_url~v2.7707663202070415391",
            },
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    row = _client(studio_runner_output_read_source="supabase").get_record(
        PLATFORM_OUTPUTS_TABLE, "recDOmhbY27l8SNCj",
    )
    assert row["fields"]["TikTok_Draft_Status"] == "Processing"
    assert row["fields"]["Publish_Status"] == "Publishing"
    assert row["fields"]["TikTok_Draft_Publish_ID"] == "v_inbox_url~v2.7707663202070415391"


def test_partial_supabase_output_patch_does_not_claim_full_airtable_snapshot(monkeypatch):
    seen = []
    monkeypatch.setattr(requests, "patch", lambda *_a, **_k: (_ for _ in ()).throw(AssertionError("Airtable")))
    def fake_request(method, url, *, headers, json, timeout):
        seen.append((method, url, json))
        if "studio_side_effect_outbox" in url:
            return Response('{"code":"PGRST205"}', status_code=404)
        if method == "GET" and "platform_outputs" in url and "error_messages" in url:
            return Response([{"error_messages": {}}])
        return Response("")
    monkeypatch.setattr(requests, "request", fake_request)
    row = _client(studio_write_source="supabase").update_record(
        PLATFORM_OUTPUTS_TABLE, "recOutput1", {"Publish_Status": "Scheduled"}
    )
    assert row["fields"] == {"Publish_Status": "Scheduled"}
    patches = [r for r in seen if r[0] == "PATCH" and "platform_outputs" in r[1]]
    assert len(patches) == 1
    assert patches[0][2]["publish_status"] == "Scheduled"
    assert patches[0][2]["error_messages"] == {}

def test_supabase_read_failure_never_falls_back_to_airtable(monkeypatch):
    monkeypatch.setattr(requests, "get", lambda *_a, **_k: (_ for _ in ()).throw(AssertionError("Airtable")))
    monkeypatch.setattr(requests, "request", lambda *_a, **_k: (_ for _ in ()).throw(RuntimeError("Supabase unavailable")))
    with pytest.raises(RuntimeError, match="Supabase list query"):
        _client(studio_runner_output_read_source="supabase").list_records(PLATFORM_OUTPUTS_TABLE)

def test_due_now_formula_lists_supabase(monkeypatch):
    seen = []

    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable list")

    def fake_request(method, url, *, headers, json, timeout):
        seen.append(url)
        return Response([{
            "airtable_record_id": "recYt1",
            "platform": "YouTube",
            "auto_publish_enabled": True,
            "do_not_publish": False,
            "publish_status": "Ready to Publish",
            "youtube_stage": "Upload",
            "error_messages": {"_runner_record_projection": "v1", "YouTube_Action_Due_Now": "0"},
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client(studio_runner_output_read_source="supabase").list_records(
        PLATFORM_OUTPUTS_TABLE, formula="{YouTube_Action_Due_Now}=1", max_records=2,
    )
    assert "platform.eq.YouTube" in seen[0]
    assert rows[0]["fields"]["YouTube_Action_Due_Now"] == 1


def test_empty_output_list_stays_on_supabase(monkeypatch):
    import supabase_reads
    from airtable.constants import (
        CAROUSEL_SLIDES_TABLE,
        MEDIA_ASSETS_TABLE,
        MEDIA_TRANSFER_QUEUE_TABLE,
        PIPELINE_SETTINGS_TABLE,
        PRODUCTION_REQUESTS_TABLE,
    )
    from settings_store import ENGAGEMENT_SETTINGS_TABLE

    assert PLATFORM_OUTPUTS_TABLE in supabase_reads.FALLBACK_STOPPED_TABLES
    assert CONTENT_ITEMS_TABLE in supabase_reads.FALLBACK_STOPPED_TABLES
    assert PRODUCTION_REQUESTS_TABLE in supabase_reads.FALLBACK_STOPPED_TABLES
    assert MEDIA_ASSETS_TABLE in supabase_reads.FALLBACK_STOPPED_TABLES
    assert MEDIA_TRANSFER_QUEUE_TABLE in supabase_reads.FALLBACK_STOPPED_TABLES
    assert PIPELINE_SETTINGS_TABLE in supabase_reads.FALLBACK_STOPPED_TABLES
    assert ENGAGEMENT_SETTINGS_TABLE in supabase_reads.FALLBACK_STOPPED_TABLES
    from airtable.constants import CONTENT_PROFILES_TABLE

    assert CONTENT_PROFILES_TABLE in supabase_reads.FALLBACK_STOPPED_TABLES
    assert CAROUSEL_SLIDES_TABLE in supabase_reads.FALLBACK_STOPPED_TABLES

    def fake_get(url, *, headers, params, timeout):
        raise AssertionError("airtable list")

    def fake_request(method, url, *, headers, json, timeout):
        return Response([])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client(studio_runner_output_read_source="supabase").list_records(PLATFORM_OUTPUTS_TABLE)
    assert rows == []


def test_output_get_miss_skips_airtable_archive(monkeypatch):
    """Supabase SoR miss must not GET the frozen Airtable archive (Worker 948 parity)."""

    def fake_get(url, *, headers, timeout):
        raise AssertionError(f"airtable get {url}")

    def fake_request(method, url, *, headers, json, timeout):
        return Response([])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    try:
        _client(studio_runner_output_read_source="supabase").get_record(
            PLATFORM_OUTPUTS_TABLE, "recMissingArchive1",
        )
        raise AssertionError("expected HTTPError 404")
    except requests.HTTPError as err:
        assert getattr(err.response, "status_code", None) == 404


def test_media_and_request_lists_leave_hard_airtable_return(monkeypatch):
    from airtable.constants import MEDIA_ASSETS_TABLE, PRODUCTION_REQUESTS_TABLE
    import supabase_reads

    assert supabase_reads.runner_table_read_source(
        _settings(studio_phase6_write_source="supabase"), MEDIA_ASSETS_TABLE,
    ) == "supabase"
    assert supabase_reads.runner_table_read_source(
        _settings(studio_phase6_write_source="supabase"), PRODUCTION_REQUESTS_TABLE,
    ) == "supabase"
    assert supabase_reads.runner_table_read_source(_settings(), MEDIA_ASSETS_TABLE) == "supabase"

    seen = []

    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable list")

    def fake_request(method, url, *, headers, json, timeout):
        seen.append(url)
        if "media_assets" in url:
            return Response([{
                "airtable_record_id": "recMedia00000001",
                "asset_name": "Pier",
                "google_drive_file_id": "drive-1",
                "metadata": {"studio_transfer_id": "t1"},
            }])
        return Response([{
            "airtable_record_id": "recRequest000001",
            "production_request_id": "12",
            "request_status": "Ready",
            "publish_status": {},
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    client = _client(studio_phase6_write_source="supabase")
    media = client.list_records(
        MEDIA_ASSETS_TABLE, formula='{Google Drive File ID}="drive-1"', max_records=1,
    )
    request = client.list_records(
        PRODUCTION_REQUESTS_TABLE, formula='{Request_Status}="Ready"', max_records=1,
    )
    assert media[0]["id"] == "recMedia00000001"
    assert media[0]["fields"]["Google Drive File ID"] == "drive-1"
    assert request[0]["fields"]["Request_Status"] == "Ready"
    assert any("google_drive_file_id.eq.drive-1" in url for url in seen)
    assert any("request_status.eq.Ready" in url for url in seen)


def test_media_shapes_content_profile_from_metadata(monkeypatch):
    """A3 needs Content_Profile; library densify stores it only in metadata."""
    from airtable.constants import MEDIA_ASSETS_TABLE

    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable get")

    def fake_request(method, url, *, headers, json, timeout):
        assert "media_assets" in url
        return Response([{
            "airtable_record_id": "recEaYEwG1EGgLAmm",
            "asset_name": "Chicago Speakeasy 1",
            "mime_type": "image/jpeg",
            "metadata": {
                "content_profile_airtable_id": "recT2rbKX3MF7cVFU",
                "classification_status": "Needs Classification",
                "potential_match_notes": "QA note",
                "search_keywords": "speakeasy,jazz",
                "asset_description": "Dim speakeasy bar",
            },
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    row = _client(studio_phase6_write_source="supabase").get_record(
        MEDIA_ASSETS_TABLE, "recEaYEwG1EGgLAmm",
    )
    assert row["fields"]["Content_Profile"] == ["recT2rbKX3MF7cVFU"]
    assert row["fields"]["Classification_Status"] == "Needs Classification"
    assert row["fields"]["Potential_Match_Notes"] == "QA note"
    assert row["fields"]["Search_Keywords"] == "speakeasy,jazz"
    assert row["fields"]["Asset_Description"] == "Dim speakeasy bar"


def test_carousel_po_output_list_reads_supabase(monkeypatch):
    from airtable.constants import CAROUSEL_SLIDES_TABLE

    seen = []

    def fake_get(*_args, **_kwargs):
        raise AssertionError("airtable list")

    def fake_request(method, url, *, headers, json, timeout):
        seen.append(url)
        return Response([{
            "airtable_record_id": "recSlide1",
            "current_order": 1,
            "deleted_from_carousel": False,
            "fields": {
                "PO_Output_ID": [9172],
                "Shared_Asset_Approved": True,
                "Asset_4x5_Public_Status": "Ready",
                "Asset_4x5_Public_URL": "https://media.example/slide.jpg",
            },
        }])

    monkeypatch.setattr(requests, "get", fake_get)
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client(studio_write_source="supabase").list_records(
        CAROUSEL_SLIDES_TABLE,
        formula=(
            'AND(FIND("9172",ARRAYJOIN({PO_Output_ID}))>0,'
            '{Shared_Asset_Approved}=1,{Asset_4x5_Public_Status}="Ready",'
            '{Asset_4x5_Public_URL}!=BLANK())'
        ),
        view="FB0 — Ready 4x5 Facebook Slides",
        max_records=10,
    )
    assert rows[0]["id"] == "recSlide1"
    assert rows[0]["fields"]["PO_Output_ID"] == [9172]
    from urllib.parse import unquote
    seen_url = unquote(seen[0])
    assert 'fields->>PO_Output_ID.eq."[9172]"' in seen_url
    assert "fields->>PO_Output_ID.eq.9172" in seen_url
    assert "fields->>PO_Output_ID.like.*9172*" not in seen_url
    assert "carousel_slides?" in seen[0]


def test_carousel_slide_patch_skips_airtable_archive(monkeypatch):
    """Under STUDIO_WRITE_SOURCE=supabase, slide PATCH must not hit Airtable."""
    from airtable.constants import CAROUSEL_SLIDES_TABLE

    seen = []

    def fake_patch(url, *, headers, json, timeout):
        raise AssertionError(f"airtable patch {url}")

    def fake_request(method, url, *, headers, json, timeout, prefer=None):
        seen.append((method, url, json))
        if method == "GET" and "carousel_slides" in url:
            return Response([{
                "airtable_record_id": "recSlidePatch1",
                "fields": {"PO_Output_ID": [1], "Current Order": 2},
                "current_order": 2,
                "deleted_from_carousel": False,
            }])
        if method == "POST" and "carousel_slides" in url:
            return Response("")
        raise AssertionError(f"unexpected {method} {url}")

    monkeypatch.setattr(requests, "patch", fake_patch)
    monkeypatch.setattr(requests, "request", fake_request)
    out = _client(studio_write_source="supabase").update_record(
        CAROUSEL_SLIDES_TABLE,
        "recSlidePatch1",
        {"C3 Review Email Sent At": "2026-11-15T10:00:00Z"},
    )
    assert out["id"] == "recSlidePatch1"
    posts = [row for row in seen if row[0] == "POST" and "carousel_slides" in row[1]]
    assert posts, seen
    body = posts[0][2][0]
    assert body["airtable_record_id"] == "recSlidePatch1"
    assert body["fields"]["C3 Review Email Sent At"] == "2026-11-15T10:00:00Z"
    assert body["fields"]["PO_Output_ID"] == [1]


def test_archive_closed_blocks_network_egress_and_uncommitted_success(monkeypatch):
    from airtable.constants import MEDIA_ASSETS_TABLE
    def boom(*_a, **_k):
        raise AssertionError("all HTTP prohibited")
    for method in ("get", "patch", "post", "delete", "request"):
        monkeypatch.setattr(requests, method, boom)
    client = _client(studio_write_source="supabase", studio_phase6_write_source="supabase")
    with pytest.raises(RuntimeError, match="Supabase list query"):
        client.list_records(MEDIA_ASSETS_TABLE, formula='{Bogus_Field}="x"')
    with pytest.raises(RuntimeError, match="Supabase"):
        client.update_record(MEDIA_ASSETS_TABLE, "recMediaNuke00001", {"Active": True})


def test_issue2464_ttd0_reads_four_ready_9x16_slides_without_airtable(monkeypatch):
    """Regression: live 9941/10015 had four ready originals but zero TTD0 rows."""
    from airtable.constants import CAROUSEL_SLIDES_TABLE
    from ttd.assets import list_ready_slides, slide_formula
    seen_urls = []

    def forbid_airtable(*_args, **_kwargs):
        raise AssertionError("Airtable archive egress forbidden under Supabase SoR")

    def fake_supabase(method, url, *, headers, json, timeout):
        assert method == "GET"
        assert "carousel_slides" in url
        assert "Asset_9x16_Public_Status" in url
        assert "Asset_9x16_Public_URL" in url
        seen_urls.append(url)
        return Response([
            {
                "airtable_record_id": f"recTTD0Verified{i:02d}",
                "current_order": i,
                "deleted_from_carousel": False,
                "fields": {
                    "PO_Output_ID": [9941],
                    "Slide Number": i,
                    "Current Order": i,
                    "Asset_9x16_Public_Status": "Ready",
                    "Asset_9x16_Public_URL":
                        f"https://media.chicagoshining.com/studio/previews/lettered/recdjiDsU4dTBmFea/{i-1}.jpg",
                    "Review Status": "Final Approved",
                    "Shared_Asset_Approved": True,
                    "Platform Output": ["recdjiDsU4dTBmFea"],
                },
            }
            for i in (1, 2, 3, 4)
        ])

    monkeypatch.setattr(requests, "get", forbid_airtable)
    monkeypatch.setattr(requests, "request", fake_supabase)
    client = _client(studio_write_source="supabase")
    assert "Asset_9x16_Public_Status" in slide_formula("9941")
    assert len(list_ready_slides(client, "9941")) == 4
    assert len(seen_urls) == 1
    assert client.list_records(
        CAROUSEL_SLIDES_TABLE, formula=slide_formula("9941"), max_records=10
    )[0]["fields"]["Asset_9x16_Public_Status"] == "Ready"



def test_selected_photo_request_get_uses_exact_typed_idea_fk(monkeypatch):
    from airtable.constants import PRODUCTION_REQUESTS_TABLE
    from studio_produce.selected_photo_identity import verify_selected_photo_acceptance
    request_id = "rec00000000000001"
    revision = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
    ids = ["rec00000000000002", "rec00000000000003"]
    idea_id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab"
    profile_id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaac"
    seen = []

    def fake_request(method, url, *, headers, json, timeout):
        seen.append(url)
        assert method == "GET"
        if "production_requests?" in url:
            return Response([{
                "airtable_record_id": request_id, "request_status": "Promoted",
                "idea_candidate_id": idea_id,
                "production_notes": f"[selected-vo-intake.1] {','.join(ids)}\n[selected-vo-revision.1] {revision}",
                "publish_status": {"Idea_Candidate": ["recWrong"]},
            }])
        assert f"idea_candidates?id=eq.{idea_id}" in url
        return Response([{
            "id": idea_id, "content_profile_id": profile_id, "status": "Promoted",
            "production_mode": None, "production_source": "idea", "payload": {
                "Studio_Selected_VO_Receipt": {
                    "schema": "studio.selected-vo.1", "request_id": request_id,
                    "selection_revision": revision, "selected_ids": ids,
                    "actor_id": "rec00000000000004", "accepted_at": "2026-12-06T00:00:00Z",
                },
            },
        }])

    monkeypatch.setattr(requests, "request", fake_request)
    item = _client().get_record(PRODUCTION_REQUESTS_TABLE, request_id)
    verify_selected_photo_acceptance(item)
    assert len(seen) == 2



def test_render_output_detects_canonical_revision_without_output_receipt(monkeypatch):
    from studio_produce.selected_photo_render import current_render_identity
    from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
    seen = []
    def fake_request(method, url, *, headers, json, timeout):
        assert method == "GET"
        seen.append(url)
        return Response([{
            "airtable_record_id": "recOutput1", "content_profile_id": "profile-a",
            "content_items": {
                "airtable_record_id": "recParent1", "content_profile_id": "profile-a",
                "production_request_id": "request-a",
                "production_requests": {"id": "request-a", "production_notes":
                    "[selected-vo-revision.1] aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"},
            },
        }])
    monkeypatch.setattr(requests, "request", fake_request)
    client = _client()
    output = client.get_record(PLATFORM_OUTPUTS_TABLE, "recOutput1")
    assert output["_selected_photo_lineage"]["canonical_versioned"]
    with pytest.raises(SelectedPhotoJobConflict, match="receipt missing"):
        current_render_identity(client, output)
    assert len(seen) == 1


def test_output_identity_only_list_projects_no_full_json_or_manifest(monkeypatch):
    from urllib.parse import parse_qs, urlsplit
    seen = []
    def fake_request(method, url, *, headers, json, timeout):
        seen.append(parse_qs(urlsplit(url).query))
        return Response([
            {"airtable_record_id": "recTyped", "output_number": 7, "compat_output_id": 99},
            {"airtable_record_id": "recLegacy", "output_number": None, "compat_output_id": 8},
            {"airtable_record_id": "recMissing", "output_number": None, "compat_output_id": None},
        ])
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client().list_records(PLATFORM_OUTPUTS_TABLE, fields=["Output_ID"], max_records=5,
                                  sort_field="Output_ID", sort_direction="desc")
    assert rows == [
        {"id": "recTyped", "fields": {"Output_ID": 7}},
        {"id": "recLegacy", "fields": {"Output_ID": 8}},
        {"id": "recMissing", "fields": {}},
    ]
    assert len(seen) == 1
    assert seen[0]["select"] == ["airtable_record_id,output_number,compat_output_id:error_messages->Output_ID"]
    assert seen[0]["limit"] == ["5"]
    assert seen[0]["order"] == ["output_number.desc"]


def test_publish_discovery_only_transfers_dispatch_fields_and_promote_notes(monkeypatch):
    from urllib.parse import parse_qs, urlsplit
    seen = []
    def fake_request(method, url, *, headers, json, timeout):
        seen.append(parse_qs(urlsplit(url).query))
        return Response([
            {"airtable_record_id": "recTyped", "output_number": 7, "compat_output_id": 99,
             "test_run_id": "typed-run", "compat_test_run_id": "stale-run",
             "compat_replace_transaction_id": "tx", "compat_replace_fingerprint": "fp",
             "compat_output_notes": "previous note"},
            {"airtable_record_id": "recLegacy", "compat_output_id": 8,
             "compat_test_run_id": "legacy-run"},
        ])
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client().list_records(PLATFORM_OUTPUTS_TABLE,
        fields=["Output_ID", "Test_Run_ID", "Replace_Transaction_ID", "Replace_Fingerprint"], max_records=2)
    assert rows == [
        {"id": "recTyped", "fields": {"Output_ID": 7, "Test_Run_ID": "typed-run",
                                    "Replace_Transaction_ID": "tx", "Replace_Fingerprint": "fp"}},
        {"id": "recLegacy", "fields": {"Output_ID": 8, "Test_Run_ID": "legacy-run"}},
    ]
    notes = _client().list_records(PLATFORM_OUTPUTS_TABLE, fields=["Output_ID", "Output_Notes"], max_records=2)
    assert notes[0]["fields"] == {"Output_ID": 7, "Output_Notes": "previous note"}
    assert notes[1]["fields"] == {"Output_ID": 8}
    assert len(seen) == 2
    assert seen[0]["select"] == [
        "airtable_record_id,output_number,compat_output_id:error_messages->Output_ID,"
        "test_run_id,compat_test_run_id:error_messages->Test_Run_ID,"
        "compat_replace_transaction_id:error_messages->Replace_Transaction_ID,"
        "compat_replace_fingerprint:error_messages->Replace_Fingerprint"
    ]
    assert seen[1]["select"] == [
        "airtable_record_id,output_number,compat_output_id:error_messages->Output_ID,"
        "compat_output_notes:error_messages->Output_Notes"
    ]
    assert all(q["limit"] == ["2"] for q in seen)


def test_content_exact_get_projects_only_compatibility_fields(monkeypatch):
    from urllib.parse import parse_qs, urlsplit
    seen = []
    def fake_request(method, url, *, headers, json, timeout):
        seen.append(parse_qs(urlsplit(url).query))
        return Response([{
            "airtable_record_id": "recContent", "content_number": 42,
            "content_title": "Canonical", "extras": {"Hashtags": "#Chicago", "Content_Title": "stale"},
            "content_profiles": {"airtable_record_id": "recProfile"},
        }])
    monkeypatch.setattr(requests, "request", fake_request)
    row = _client().get_record(CONTENT_ITEMS_TABLE, "recContent")
    assert row["fields"]["Content_Title"] == "Canonical"
    assert row["fields"]["Hashtags"] == "#Chicago"
    assert row["fields"]["Content_Profile"] == ["recProfile"]
    assert len(seen) == 1
    assert seen[0]["select"] == [
        "airtable_record_id,content_number,content_title,content_status,primary_location,voiceover_status,thumbnail_url,extras,content_profiles(airtable_record_id)"
    ]
    assert seen[0]["limit"] == ["1"]


def test_ttd3_sibling_display_only_transfers_status_and_schedule(monkeypatch):
    """A same-family display read cannot transfer or authorize provider receipts."""
    import json
    from urllib.parse import parse_qs, urlsplit
    from supabase_reads import _record_from_row, _TTD_SIBLING_DISPLAY_FIELDS
    from ttd.package import sibling_platform_outputs, sibling_status_text, sibling_status_line

    seen = []
    content_id = "rec0123456789ABCD"
    current = {"id": "recCurrent", "fields": {"Content_Item": [content_id]}}
    # Exact old management shaper semantics: typed values win when non-null;
    # legacy fallback, format fallback, and recommended date remain intact.
    fixtures = [
        {"airtable_record_id": "recCurrent", "platform": "TikTok"},
        {"airtable_record_id": "recLive", "platform": "YouTube", "studio_output_type": "Short",
         "format": "Video", "platform_output_type": "Other", "platform_post_url": "https://example.com/live",
         "publish_status": "Published privately", "error_messages": {"Platform": "stale", "Publish_Status": "Failed"}},
        {"airtable_record_id": "recScheduled", "platform": None, "studio_output_type": None,
         "format": "Carousel", "error_messages": {"Platform": "Instagram",
         "Recommended_Publication_At": "2026-12-20T15:00:00Z", "Output_Status": "Ready for Review"}},
        {"airtable_record_id": "recBlocked", "platform": "Facebook", "studio_output_type": "",
         "format": None, "platform_output_type": "Photo", "publish_status": None,
         "output_status": "Blocked", "error_messages": {}},
    ]
    from supabase_reads import _OUTPUT_FIELDS
    projected = []
    for fixture in fixtures:
        fixture.setdefault("error_messages", {})["unneeded_provider_receipt"] = "x" * 32768
        narrow = {"airtable_record_id": fixture["airtable_record_id"]}
        for idx, name in enumerate(_TTD_SIBLING_DISPLAY_FIELDS):
            column = _OUTPUT_FIELDS.get(name)
            if column is not None:
                narrow[column] = fixture.get(column)
            narrow[f"compat_explicit_{idx}"] = fixture["error_messages"].get(name)
        projected.append(narrow)
    def fake_request(method, url, *, headers, json, timeout):
        assert method == "GET"
        seen.append(parse_qs(urlsplit(url).query))
        return Response(projected)
    monkeypatch.setattr(requests, "request", fake_request)
    rows = sibling_platform_outputs(_client(), current)
    expected = [_record_from_row(row, PLATFORM_OUTPUTS_TABLE) for row in fixtures[1:]]
    assert [x["id"] for x in rows] == [x["id"] for x in expected]
    assert [sibling_status_text(x) for x in rows] == [sibling_status_text(x) for x in expected]
    assert [sibling_status_line(x) for x in rows] == [sibling_status_line(x) for x in expected]
    assert all(set(row["fields"]) <= set(_TTD_SIBLING_DISPLAY_FIELDS) for row in rows)
    assert len(seen) == 1
    q = seen[0]
    assert q["limit"] == ["20"]
    assert q["order"] == ["airtable_record_id.asc"]
    assert f"content_item_airtable_id.eq.{content_id}" in str(q)
    select = q["select"][0]
    assert "compat_explicit_7:error_messages->Recommended_Publication_At" in select
    assert "content_items(" not in select and "content_profiles(" not in select
    assert "studio_management_scan_error_messages" not in select and "*" not in select
    assert "error_messages" not in select.split(",")
    assert len(json.dumps(projected).encode()) < len(json.dumps(fixtures).encode()) / 10
    # Idle/no linked parent: no request, even if a previous call had siblings.
    assert sibling_platform_outputs(_client(), {"id": "recNoParent", "fields": {}}) == []
    assert len(seen) == 1


def test_ttd3_sibling_display_incomplete_result_is_not_a_full_read_fallback(monkeypatch):
    from ttd.package import sibling_platform_outputs
    seen = []
    def fake_request(method, url, *, headers, json, timeout):
        seen.append(url)
        return Response([{"airtable_record_id": "recSibling", "platform": "Instagram"}])
    monkeypatch.setattr(requests, "request", fake_request)
    with pytest.raises(RuntimeError, match="Supabase list query"):
        sibling_platform_outputs(_client(), {"id": "recCurrent", "fields": {
            "Content_Item": ["rec0123456789ABCD"],
        }})
    assert len(seen) == 1


@pytest.mark.parametrize("typed", [None, {}, False, '{"selected_photo_render_identity":{"rev":2}}'])
def test_r5_discovery_preserves_initial_fences_and_omits_unrelated_payload(monkeypatch, typed):
    from urllib.parse import parse_qs, urlparse
    from supabase_reads import R5_DISCOVERY_FIELDS
    from supabase_reads import _record_from_row
    from studio_produce.selected_photo_render import source_receipt, render_receipt
    from render.scoped_mix_4324 import marker
    names = list(R5_DISCOVERY_FIELDS)
    legacy = {"Output_ID": 39, "Remotion_Job_ID": "legacy-job",
              "Remotion_Status_URL": "https://render/status/legacy-job",
              "Selected_Assets_JSON": {"selected_photo_render_identity": {"rev": 1}},
              "Remotion_Props_JSON": '{"selected_photo_render_identity":{"rev":1}}',
              "Studio_Scoped_Mix_4324": '{"state":"attached","source_identity":{"rev":1}}',
              "Unrelated": "x" * 300000}
    full = {"airtable_record_id": "recR5", "output_number": None,
            "remotion_job_id": "typed-job", "selected_assets": typed,
            "remotion_props": typed, "error_messages": legacy,
            "creative_render_manifest": {"large": "y" * 300000}}
    expected = _record_from_row(full, PLATFORM_OUTPUTS_TABLE)
    projected = {k: full[k] for k in ("airtable_record_id", "output_number",
                 "remotion_job_id", "selected_assets", "remotion_props")}
    projected.update({f"compat_explicit_{i}": legacy[name] for i, name in enumerate(names)})
    urls = []
    def fake_request(method, url, *, headers, json, timeout):
        urls.append(url)
        select = parse_qs(urlparse(url).query)["select"][0]
        assert "creative_render_manifest" not in select and "content_items(" not in select
        assert "error_messages:studio_management" not in select
        assert "selected_assets" in select and "remotion_props" in select
        assert "compat_explicit_5:error_messages->Studio_Scoped_Mix_4324" in select
        return Response([projected])
    monkeypatch.setattr(requests, "request", fake_request)
    rows = _client().list_records(PLATFORM_OUTPUTS_TABLE, fields=names, max_records=5)
    assert len(urls) == 1
    actual = rows[0]
    assert actual["fields"] == {key: expected["fields"][key] for key in names}
    assert source_receipt(actual) == source_receipt(expected)
    assert render_receipt(actual) == render_receipt(expected)
    assert marker(actual) == marker(expected)
    assert len(str(projected)) < len(str(full)) / 100


def test_r5_discovery_missing_fence_alias_fails_closed(monkeypatch):
    from supabase_reads import R5_DISCOVERY_FIELDS
    monkeypatch.setattr(requests, "request", lambda *_a, **_k: Response([{"airtable_record_id": "recR5"}]))
    with pytest.raises(RuntimeError, match="Supabase list query"):
        _client().list_records(PLATFORM_OUTPUTS_TABLE, fields=list(R5_DISCOVERY_FIELDS))


def test_r5_exact_preliminary_read_preserves_test_identity_and_receipts(monkeypatch):
    from urllib.parse import parse_qs, urlparse
    from supabase_reads import _R5_EXACT_DISCOVERY_FIELDS, _record_from_row
    legacy = {"Output_ID": 7, "Remotion_Job_ID": "legacy", "Remotion_Status_URL": "https://render/status/j",
              "Selected_Assets_JSON": '{"selected_photo_render_identity":{"rev":1}}',
              "Remotion_Props_JSON": {"selected_photo_render_identity": {"rev":1}},
              "Studio_Scoped_Mix_4324": {"state":"attached"}, "Test_Run_ID": "legacy-test"}
    raw = {"airtable_record_id": "recExact", "output_number": 9, "remotion_job_id": "new",
           "selected_assets": None, "remotion_props": {}, "test_run_id": None, "error_messages": legacy}
    projected = {key: raw[key] for key in raw if key != "error_messages"}
    projected.update({f"compat_explicit_{i}": legacy[name] for i, name in enumerate(_R5_EXACT_DISCOVERY_FIELDS)})
    calls = []
    def fake_request(method, url, *, headers, json, timeout):
        calls.append(url)
        params = parse_qs(urlparse(url).query)
        assert params["airtable_record_id"] == ["eq.recExact"] and params["limit"] == ["1"]
        assert "*" not in params["select"][0] and "content_items(" not in params["select"][0]
        return Response([projected])
    monkeypatch.setattr(requests, "request", fake_request)
    expected = _record_from_row(raw, PLATFORM_OUTPUTS_TABLE)["fields"]
    actual = _client().get_r5_discovery_record("recExact")
    assert actual["fields"] == {name: expected[name] for name in _R5_EXACT_DISCOVERY_FIELDS}
    assert len(calls) == 1


@pytest.mark.parametrize("payload", [[{"airtable_record_id":"wrong"}], [{"airtable_record_id":"recExact"}], {}])
def test_r5_exact_preliminary_read_rejects_malformed_or_wrong_shape(monkeypatch, payload):
    monkeypatch.setattr(requests, "request", lambda *_a, **_k: Response(payload))
    with pytest.raises(RuntimeError, match="R5 discovery authority"):
        _client().get_r5_discovery_record("recExact")


def test_r5_exact_preliminary_missing_record_is_404(monkeypatch):
    monkeypatch.setattr(requests, "request", lambda *_a, **_k: Response([]))
    with pytest.raises(requests.HTTPError) as exc:
        _client().get_r5_discovery_record("recExact")
    assert exc.value.response.status_code == 404
