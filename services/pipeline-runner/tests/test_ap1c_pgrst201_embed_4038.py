"""#4038: Platform Output GETs must disambiguate content_items→production_requests.

Unqualified production_requests(...) embeds return PostgREST PGRST201 (HTTP 300).
requests treats 300 as ok; the runner then raised a false SupabaseRecordMiss and
AP1C/AP2C returned 422 for live tips (8128/1076).
"""

from __future__ import annotations

from pathlib import Path

import supabase_reads


ROOT = Path(__file__).resolve().parents[1]


def test_content_item_request_embed_disambiguates_fk() -> None:
    embed = supabase_reads._CONTENT_ITEM_REQUEST_EMBED
    assert "production_requests!content_items_production_request_id_fkey(" in embed
    assert "production_requests(id," not in embed


def test_list_and_get_selects_use_disambiguated_embed() -> None:
    from airtable.constants import PLATFORM_OUTPUTS_TABLE

    listed = supabase_reads._list_select(PLATFORM_OUTPUTS_TABLE)
    assert supabase_reads._CONTENT_ITEM_REQUEST_EMBED in listed
    assert "error_messages:studio_management_scan_error_messages" in listed
    assert ",error_messages," not in listed
    source = (ROOT / "supabase_reads.py").read_text(encoding="utf-8")
    assert 'select = f"{columns},{_CONTENT_ITEM_REQUEST_EMBED},content_profiles(airtable_record_id)"' in source
    assert source.count("_CONTENT_ITEM_REQUEST_EMBED") >= 3
    assert "production_requests(id,production_notes,selected_photo_identity" not in source


def test_rest_rejects_http_300() -> None:
    source = (ROOT / "supabase_pipeline.py").read_text(encoding="utf-8")
    assert "response.status_code < 200 or response.status_code >= 300" in source
