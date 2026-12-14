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
