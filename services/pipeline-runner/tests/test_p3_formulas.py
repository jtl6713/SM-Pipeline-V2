from p3.formulas import (
    p3_duplicate_output_formula,
    p3_legacy_item_formula,
    p3_legacy_recheck_formula,
    p3_mapping_formula,
    p3_seeded_outputs_formula,
    p3_studio_parent_formula,
)
from p3.helpers import (
    build_studio_enrichment_fields,
    csv_has,
    mapping_matches,
    parent_mark_fields,
    parent_media_ready,
    resolve_effective_formats,
    resolve_effective_platforms,
    studio_asset_selection_status,
    studio_output_status,
)


def test_studio_parent_formula_pins_record_and_package_gates():
    formula = p3_studio_parent_formula("recP3PARENT", "wave4")
    assert 'RECORD_ID()="recP3PARENT"' in formula
    assert '{Test_Run_ID}="wave4"' in formula
    assert "{Production_Request}!=BLANK()" in formula
    assert "NOT({Studio_Is_Output_Work_Item})" in formula
    assert '{Content_Status}="Thumbnail Ready"' in formula
    assert '{Include_Voiceover}="No"' in formula


def test_legacy_item_formula_accepts_child_work_items():
    formula = p3_legacy_item_formula("recLEGACY")
    assert 'RECORD_ID()="recLEGACY"' in formula
    assert "{Production_Request}=BLANK()" in formula
    assert "{Studio_Is_Output_Work_Item}=TRUE()" in formula


def test_seeded_outputs_formula_uses_content_id():
    formula = p3_seeded_outputs_formula("95")
    assert 'FIND(",95,",' in formula
    assert '{Output_Status}="Planned"' in formula
    assert '{Output_Status}="In Production"' in formula
    assert "{Production_Request_Output}!=BLANK()" in formula


def test_mapping_formula_treats_youtube_shorts_as_youtube():
    formula = p3_mapping_formula("YouTube Shorts,TikTok", "Vertical Short Video")
    assert '{Platform}="YouTube"' in formula
    assert "YouTube Shorts" in formula
    assert "Vertical Short Video" in formula


def test_duplicate_and_recheck_formulas():
    assert 'FIND(",95,",' in p3_duplicate_output_formula("95", "Instagram", "Reel")
    recheck = p3_legacy_recheck_formula("recRECHECK")
    assert 'RECORD_ID()="recRECHECK"' in recheck
    assert '{Script_Status}="Generated"' in recheck
    assert "NOT({Do_Not_Produce})" in recheck


def test_native_photo_stays_ready_for_review():
    assert studio_output_status("Multi-Photo") == "Ready for Review"
    assert studio_output_status("Carousel") == "Ready for Review"
    assert studio_output_status("Multi-Image Post") == "Ready for Review"
    assert studio_asset_selection_status("Carousel") == ""
    assert studio_output_status("Reel") == "In Production"
    assert studio_asset_selection_status("Reel") == "Selected"


def test_studio_enrichment_copies_parent_package():
    parent = {
        "fields": {
            "Content_ID": 95,
            "Content_Title": "Rainy Chicago",
            "Caption": "Parent caption",
            "Hashtags": "#chicago",
            "Thumbnail_URL": "https://example.com/thumb.png",
            "Voiceover_URL": "https://example.com/vo.mp3",
        }
    }
    output = {
        "fields": {
            "Studio_Output_Type": "Reel",
            "Studio_Effective_Requested_Title": "Requested title",
            "Studio_Effective_Requested_Caption": "",
            "Output_Notes": "seeded",
        }
    }
    fields = build_studio_enrichment_fields(parent, output)
    assert fields["Output_Title"] == "Requested title"
    assert fields["Output_Caption"] == "Parent caption\n\n#chicago"
    assert fields["Output_Hashtags"] == "#chicago"
    assert fields["Thumbnail_URL"] == "https://example.com/thumb.png"
    assert fields["Voiceover_URL"] == "https://example.com/vo.mp3"
    assert fields["Output_Status"] == "In Production"
    assert fields["Asset_Selection_Status"] == "Selected"
    assert "STUDIO_P3_REMOTION_HANDOFF_V4" in fields["Output_Notes"]


def test_studio_enrichment_skips_media_when_mode_is_no():
    parent = {
        "fields": {
            "Content_ID": 95,
            "Content_Title": "Silent",
            "Caption": "Caption",
            "Thumbnail_URL": "https://example.com/thumb.png",
            "Voiceover_URL": "https://example.com/vo.mp3",
        }
    }
    output = {
        "fields": {
            "Studio_Output_Type": "Carousel",
            "Studio_Effective_Thumbnail_Mode": "No",
            "Studio_Effective_Voiceover_Mode": "No",
        }
    }
    fields = build_studio_enrichment_fields(parent, output)
    assert fields["Thumbnail_URL"] == "https://example.com/thumb.png"
    assert fields["Voiceover_URL"] == ""
    assert fields["Output_Status"] == "Ready for Review"


def test_parent_media_ready_respects_per_output_modes():
    parent = {"fields": {"Caption": "Ready", "Thumbnail_URL": "", "Voiceover_URL": ""}}
    assert parent_media_ready(parent, thumbnail_mode="No", voiceover_mode="No") is True
    assert parent_media_ready(parent, thumbnail_mode="Yes", voiceover_mode="No") is False


def test_parent_mark_fields_match_make_field_ids():
    studio = parent_mark_fields()
    assert studio == {
        "Review_Status": "Ready for Review",
        "Render_Status": "Not Ready",
        "Content_Status": "Assets Matched",
    }
    legacy = parent_mark_fields(source_authority_ready=False)
    assert legacy["Content_Status"] == "Needs Assets"


def test_effective_platform_and_format_resolution():
    item = {
        "fields": {
            "Studio_Target_Platform": "Instagram",
            "Content_Type": "Reel",
        }
    }
    assert resolve_effective_platforms(item) == "Instagram"
    assert resolve_effective_formats(item) == "Vertical Short Video"
    source = {"fields": {"Production_Target_Platforms": ["YouTube Shorts"], "Production_Content_Type": "Longform"}}
    child = {"fields": {}}
    assert resolve_effective_platforms(child, source) == "YouTube Shorts"
    assert resolve_effective_formats(child, source) == "Longform Video"


def test_mapping_matches_youtube_shorts_alias():
    mapping = {"fields": {"Active": True, "Platform": "YouTube", "Format": "Vertical Short Video"}}
    assert mapping_matches(mapping, "YouTube Shorts", "Vertical Short Video") is True
    assert mapping_matches(mapping, "TikTok", "Vertical Short Video") is False
    assert csv_has("Instagram,TikTok", "TikTok") is True


def test_p3_missing_cover_is_not_legacy_route(monkeypatch):
    from unittest.mock import Mock
    from airtable.constants import CONTENT_ITEMS_TABLE
    from p3 import processor
    from p3.formulas import p3_studio_owner_formula
    from supabase_formula import formula_to_postgrest_filter

    pid = "rechRAYB6Q2SnftqJ"
    parent = {"id": pid, "fields": {
        "Production_Request": ["recqvPmwhrKK1ueg3"],
        "Content_ID": 2429, "Content_Status": "Thumbnail Ready",
        "Caption": "Venetian Pool", "Include_Voiceover": "Yes",
        "Voiceover_URL": "https://example.com/saved.mp3",
        "Include_Thumbnail": "Yes",
    }}
    client = Mock()
    owner_formula = p3_studio_owner_formula(pid)
    assert "production_request_id.not.is.null" in formula_to_postgrest_filter(
        CONTENT_ITEMS_TABLE, owner_formula)
    # Exact incident: first selector succeeds but returns no eligible row
    # because the cover is not present. Legacy selector cannot be translated.
    assert formula_to_postgrest_filter(CONTENT_ITEMS_TABLE,
                                       p3_legacy_item_formula(pid)) is None
    def read(table, *, formula, max_records, view):
        assert table == CONTENT_ITEMS_TABLE and max_records == 1 and view is None
        if formula == p3_studio_parent_formula(pid):
            return []
        if formula == owner_formula:
            return [parent]
        raise AssertionError("unexpected legacy query")
    client.list_records.side_effect = read
    monkeypatch.setattr(processor, "AirtableClient", lambda: client)
    result = processor.process_request(content_item_record_id=pid)
    assert result["processed"] is False
    assert result["reason"] == "studio_parent_not_yet_eligible"
    assert result["route"] == "studio_parent"
    assert client.list_records.call_count == 2
    client.update_record.assert_not_called()
    client.create_records.assert_not_called()


def test_p3_ready_studio_and_actual_legacy_route_remain_available(monkeypatch):
    from unittest.mock import Mock
    from p3 import processor
    pid = "rechRAYB6Q2SnftqJ"
    row = {"id": pid, "fields": {}}
    client = Mock()
    monkeypatch.setattr(processor, "AirtableClient", lambda: client)
    studio = Mock(return_value={"route": "studio"})
    legacy = Mock(return_value={"route": "legacy"})
    monkeypatch.setattr(processor, "_process_studio_parent", studio)
    monkeypatch.setattr(processor, "_process_legacy", legacy)
    client.list_records.return_value = [row]
    assert processor.process_request(content_item_record_id=pid) == {"route": "studio"}
    studio.assert_called_once_with(client, row, dry_run=False)
    client.list_records.side_effect = [[], [], [row]]
    assert processor.process_request(content_item_record_id=pid) == {"route": "legacy"}
    legacy.assert_called_once_with(client, row, dry_run=False)
