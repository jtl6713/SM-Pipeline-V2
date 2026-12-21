"""Exact R3 entry must never depend on legacy list formula translation."""
import json
from unittest.mock import Mock
import pytest
from r3 import processor
from r3.formulas import r3_exact_output_formula
from airtable.constants import PLATFORM_OUTPUTS_TABLE
from supabase_formula import formula_to_postgrest_filter

RID = "rec00000000000001"

def record(**patch):
    fields = {"Asset_Selection_Status": "Selected", "Selected_Assets_JSON": json.dumps({
        "selection_status": "Selected", "render_prep": {
            "render_status": "Ready for Render", "output_status": "In Production",
            "validation_passed": True, "render_total_frames": 900,
            "output_filename": "original.mp4", "voiceover_url": "",
            "render_clip_list_json": '[{"url":"https://example.invalid/image.jpg","durationFrames":900}]',
        }}), "Voiceover_URL": "https://example.invalid/original.mp3"}
    return {"id": RID, "fields": {**fields, **patch}}

@pytest.mark.parametrize("typed_json", [False, True])
def test_exact_batch_dry_run_and_real_prep_use_point_read(monkeypatch, typed_json):
    client = Mock()
    row = record()
    if typed_json:
        row["fields"]["Selected_Assets_JSON"] = json.loads(row["fields"]["Selected_Assets_JSON"])
    client.get_record.return_value = row
    client.list_records.side_effect = AssertionError("exact stage must not list")
    monkeypatch.setattr(processor, "AirtableClient", lambda: client)
    dry = processor.process_batch(output_record_id=RID, dry_run=True)
    assert len(dry) == 1 and dry[0]["dry_run"] and dry[0]["output_record_id"] == RID
    assert dry[0]["render_status"] == "Ready for Render" and "Render_Status" in dry[0]["would_update"]
    client.update_record.assert_not_called()
    actual = processor.process_batch(output_record_id=RID)
    assert actual[0]["processed"] is True
    table, ident, patch = client.update_record.call_args.args
    assert (table, ident) == (PLATFORM_OUTPUTS_TABLE, RID)
    assert patch["Voiceover_URL"] == "https://example.invalid/original.mp3"
    assert patch["Render_Status"] == "Ready for Render"
    assert "Scheduled_Post_Date" not in patch and "Do_Not_Publish" not in patch
    client.list_records.assert_not_called()

@pytest.mark.parametrize("patch", [{"Test_Run_ID":"different"}, {"Render_Status":"Rendering"},
                                   {"Asset_Selection_Status":"Pending"}, {"Selected_Assets_JSON":""}])
def test_exact_batch_refuses_ineligible_without_listing_or_writing(monkeypatch, patch):
    client = Mock()
    client.get_record.return_value = record(**patch)
    monkeypatch.setattr(processor,"AirtableClient",lambda:client)
    assert processor.process_batch(output_record_id=RID)[0]["processed"] is False
    client.update_record.assert_not_called()
    client.list_records.assert_not_called()

def test_exact_selection_refuses_wrong_identity():
    client=Mock()
    client.get_record.return_value={**record(),"id":"rec00000000000002"}
    assert processor.select_outputs(client,output_record_id=RID)==[]
    client.list_records.assert_not_called()

def test_exact_legacy_diagnostic_formula_balanced_and_translates():
    for test_id in ("","test-123"):
        formula=r3_exact_output_formula(RID,test_id)
        assert formula.count("(")==formula.count(")")
        assert formula_to_postgrest_filter(PLATFORM_OUTPUTS_TABLE,formula) is not None

def test_broad_selector_unchanged():
    client=Mock()
    client.list_records.return_value=[]
    assert processor.select_outputs(client,max_records=7)==[]
    client.list_records.assert_called_once_with(PLATFORM_OUTPUTS_TABLE,formula=processor.r3_production_formula(),max_records=7)
    client.get_record.assert_not_called()


@pytest.mark.parametrize("bad", [[], "not-json", "[]", {"render_prep": []}, {"render_prep": "invalid"}, {"selection_status": "Selected"}])
def test_invalid_selected_package_never_writes(monkeypatch, bad):
    client = Mock()
    client.get_record.return_value = record(Selected_Assets_JSON=bad)
    monkeypatch.setattr(processor, "AirtableClient", lambda: client)
    for dry in (True, False):
        result = processor.process_batch(output_record_id=RID, dry_run=dry)[0]
        assert result["processed"] is False
        assert result["reason"] in ("invalid_selected_assets_json", "no_eligible_platform_output")
    client.update_record.assert_not_called()

def test_exact_recheck_refuses_changed_identity(monkeypatch):
    client = Mock()
    client.get_record.side_effect = [record(), {**record(), "id":"rec00000000000002"}]
    monkeypatch.setattr(processor, "AirtableClient", lambda: client)
    assert processor.process_batch(output_record_id=RID)[0]["processed"] is False
    client.update_record.assert_not_called()
