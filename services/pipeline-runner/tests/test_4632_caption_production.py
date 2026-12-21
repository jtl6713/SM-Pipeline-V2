from copy import deepcopy
from unittest.mock import Mock

import pytest
from studio_produce import steps
from sai1 import processor as sai1


def fixture(parent_copy="", **row_fields):
    parent = {"id": "recParent", "fields": {"Content_Title": "Astoria bridge views", "Caption": parent_copy}}
    request = {"id": "recRequest", "fields": {"Requested_Title": "Astoria bridge views", "Caption_Mode": "AI decides"}}
    row = {"id": "recOutput", "fields": {"Output_Status": "In Production",
        "Studio_Effective_Caption_Mode": "AI decides", **row_fields}}
    records = {x["id"]: deepcopy(x) for x in (parent, row)}
    client = Mock()
    client.get_record.side_effect = lambda table, ident: deepcopy(records[ident])
    def update(table, ident, patch, **kwargs):
        records[ident]["fields"].update(patch)
        return deepcopy(records[ident])
    client.update_record.side_effect = update
    ctx = {"request": request, "parent": parent, "job": {"route": "uploaded:photo_sequence"},
           "outputs": [row], "producer_lease_valid": lambda: True}
    return client, ctx, row, records


@pytest.fixture(autouse=True)
def market(monkeypatch):
    monkeypatch.setattr(steps, "studio_market_for_request", lambda *args: "New York City")
    monkeypatch.setattr(steps, "_ordered_photo_assets", lambda *args: [])
    monkeypatch.setattr(steps, "_slide_captions", lambda *args, **kwargs: [])


def test_plain_parent_caption_propagates_even_without_hashtags(monkeypatch):
    client, ctx, row, records = fixture("Explore Astoria's bridge views.")
    generation = Mock(side_effect=AssertionError("existing parent copy needs no AI call"))
    monkeypatch.setattr(sai1, "process_request", generation)
    steps._prepare_pending_ai_review_copy(client, ctx, [row])
    assert records[row["id"]]["fields"]["Output_Caption"] == "Explore Astoria's bridge views."
    assert generation.call_count == 0


def test_resumed_stamp_generates_parent_and_destination_once(monkeypatch):
    client, ctx, row, records = fixture()
    generation = Mock(return_value={"themes": {"post_caption": "Discover Astoria's bridge views.", "hashtags": "#NYC"}})
    monkeypatch.setattr(sai1, "process_request", generation)
    steps._prepare_pending_ai_review_copy(client, ctx, [row])
    assert records["recParent"]["fields"]["Caption"] == "Discover Astoria's bridge views."
    assert "Discover Astoria" in records[row["id"]]["fields"]["Output_Caption"]
    assert "#NYC" in records[row["id"]]["fields"]["Output_Caption"]
    steps._prepare_pending_ai_review_copy(client, ctx, [row])
    assert generation.call_count == 1
    assert records[row["id"]]["fields"]["Output_Status"] == "In Production"


@pytest.mark.parametrize("guard", [
    {"Review_Status": "Approved"}, {"Do_Not_Publish": True},
    {"Remotion_Job_ID": "job"}, {"Final_File_URL": "https://example.invalid/video"},
    {"Studio_Render_Review_Hold_Active": True}, {"Production_Approved_At": "2026-12-14"},
    {"Studio_Effective_Caption_Mode": "Force exact"},
    {"Studio_Effective_Requested_Caption": "Owner words"}, {"Output_Caption": "Existing"},
    {"Render_Status": "Rendered"}, {"Output_Status": "Ready for Review"},
    {"Studio_Selected_Photo_Render_Claim": "claimed"},
])
def test_existing_render_owner_and_caption_fences_unchanged(monkeypatch, guard):
    client, ctx, row, records = fixture(**guard)
    monkeypatch.setattr(sai1, "process_request", Mock(side_effect=AssertionError("must not generate")))
    steps._prepare_pending_ai_review_copy(client, ctx, [row])
    client.update_record.assert_not_called()


def test_empty_ai_response_never_stamps_missing_caption(monkeypatch):
    client, ctx, row, records = fixture()
    monkeypatch.setattr(sai1, "process_request", Mock(return_value={"themes": {}}))
    with pytest.raises(steps.StepWait, match="generated post caption"):
        steps._prepare_pending_ai_review_copy(client, ctx, [row])
    client.update_record.assert_not_called()


def test_lost_lease_never_writes(monkeypatch):
    client, ctx, row, records = fixture("Existing plain text")
    ctx["producer_lease_valid"] = lambda: False
    with pytest.raises(steps.StepWait, match="producer lease"):
        steps._prepare_pending_ai_review_copy(client, ctx, [row])
    client.update_record.assert_not_called()


def narration_fixture(monkeypatch, **row_fields):
    client, ctx, row, records = fixture("Existing caption", **row_fields)
    ctx["request"]["fields"].update({"Production_Notes": "origin=autonomous", "Voiceover_Mode": "Yes"})
    monkeypatch.setattr(steps, "requires_committed_fanout", lambda request: True)
    monkeypatch.setattr(steps, "_require_committed_destinations", Mock())
    def produce(client, ctx, *, owned_stamp=False):
        assert owned_stamp
        records["recParent"]["fields"].update({"Voiceover_URL": "https://example.invalid/voice.mp3",
                                               "Voiceover_Script": "Explore the city today."})
    p2 = Mock(side_effect=produce)
    monkeypatch.setattr(steps, "run_voiceover_p2", p2)
    return client, ctx, row, records, p2


def test_ordinary_resumed_stamp_prepares_parent_before_story(monkeypatch):
    client, ctx, row, records, p2 = narration_fixture(monkeypatch, Render_Status="Blocked")
    steps._prepare_ordinary_stamp_narration(client, ctx)
    assert ctx["parent"]["fields"]["Voiceover_URL"]
    assert ctx["parent"]["fields"]["Voiceover_Script"]
    assert records[row["id"]]["fields"]["Output_Status"] == "In Production"
    steps._prepare_ordinary_stamp_narration(client, ctx)
    p2.assert_called_once()


@pytest.mark.parametrize("guard", [
    {"Remotion_Job_ID": "job"}, {"Voiceover_URL": "existing"},
    {"Studio_Story_Voiceover_Receipt_JSON": "paid"},
    {"Studio_Selected_Photo_Render_Claim": "claimed"},
    {"Review_Status": "Approved"}, {"Render_Status": "Rendered"},
    {"Production_Approved_At": "date"},
])
def test_parent_preparation_defers_existing_ownership(monkeypatch, guard):
    client, ctx, row, records, p2 = narration_fixture(monkeypatch, **guard)
    with pytest.raises(steps.StepWait, match="ownership reconciliation"):
        steps._prepare_ordinary_stamp_narration(client, ctx)
    p2.assert_not_called()
    client.update_record.assert_not_called()


def test_parent_preparation_requires_current_lease(monkeypatch):
    client, ctx, row, records, p2 = narration_fixture(monkeypatch)
    ctx["producer_lease_valid"] = lambda: False
    with pytest.raises(steps.StepWait, match="producer lease"):
        steps._prepare_ordinary_stamp_narration(client, ctx)
    p2.assert_not_called()


def test_parent_preparation_waits_for_persisted_audio(monkeypatch):
    client, ctx, row, records, p2 = narration_fixture(monkeypatch)
    p2.side_effect = None
    with pytest.raises(steps.StepWait, match="persisted parent narration"):
        steps._prepare_ordinary_stamp_narration(client, ctx)


def test_parent_preparation_preserves_manual_and_exact_script(monkeypatch):
    client, ctx, row, records, p2 = narration_fixture(monkeypatch)
    ctx["request"]["fields"]["Production_Notes"] = "owner initiated"
    steps._prepare_ordinary_stamp_narration(client, ctx)
    ctx["request"]["fields"].update({"Production_Notes": "origin=autonomous", "Script_Mode": "Force exact"})
    steps._prepare_ordinary_stamp_narration(client, ctx)
    p2.assert_not_called()


def reservation_fixture(**patch):
    from datetime import datetime, timedelta, timezone
    future = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()
    values = {"Do_Not_Publish": False, "Render_Status": "Ready for Render",
              "Publish_Status": "Ready to Publish", "Scheduled_Post_Date": future,
              "Review_Status": "Pending Review", "Auto_Publish_Enabled": False}
    values.update(patch)
    return fixture("Existing parent caption.", **values)


def test_preapproval_reservation_receives_copy_before_render(monkeypatch):
    client, ctx, row, records = reservation_fixture()
    before = deepcopy(row["fields"])
    generation = Mock(side_effect=AssertionError("reuse existing parent copy"))
    monkeypatch.setattr(sai1, "process_request", generation)
    steps._prepare_pending_ai_review_copy(client, ctx, [row])
    assert records[row["id"]]["fields"] == {**before, "Output_Caption": "Existing parent caption."}
    generation.assert_not_called()


@pytest.mark.parametrize("guard", [
    {"Studio_Scheduled_At": "2026-12-29T06:01:00Z"},
    {"Production_Approved_At": "2026-12-14T00:00:00Z"},
    {"Scheduled_Post_Date": "2000-01-01T00:00:00Z"},
    {"Do_Not_Publish": True}, {"Auto_Publish_Enabled": True},
    {"Platform_Post_ID": "provider"}, {"Remotion_Job_ID": "job"},
    {"Studio_Render_Review_Hold_Active": True},
    {"YouTube_Scheduled_Publish_At": "2026-12-29T06:01:00Z"},
])
def test_preapproval_caption_never_crosses_actual_publication_fence(monkeypatch, guard):
    client, ctx, row, records = reservation_fixture(**guard)
    monkeypatch.setattr(sai1, "process_request", Mock(side_effect=AssertionError("must not generate")))
    steps._prepare_pending_ai_review_copy(client, ctx, [row])
    client.update_record.assert_not_called()
