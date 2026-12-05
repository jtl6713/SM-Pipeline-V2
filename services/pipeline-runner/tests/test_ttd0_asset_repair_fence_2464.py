"""P1 #2464: a missing ordered 9:16 photo set is an asset repair, not a retry loop."""
from __future__ import annotations

from ttd import ttd0


def test_ttd0_zero_ready_slides_parks_without_timed_retry(monkeypatch):
    record_id = "recABCDEFGHIJKLMN"
    output = {
        "id": record_id,
        "fields": {
            "Platform": "TikTok",
            "Output_ID": "9941",
            "Auto_Publish_Enabled": True,
            "Do_Not_Publish": False,
            "TikTok_Draft_Status": "Ready for Assets",
            "Publish_Attempt_Count": 4,
            "Image_Output_Selected": True,
            "Image_Publish_Mode": "TikTok Draft",
            "Asset_Aspect_Family": "9:16",
            "Image_Output_Type": "Photo Carousel",
            "Image_Count": 4,
        },
    }

    class FakeClient:
        def __init__(self):
            self.updates = []

        def get_record(self, table_id, requested_id):
            assert requested_id == record_id
            return output

        def update_record(self, table_id, requested_id, fields, **kwargs):
            assert requested_id == record_id
            self.updates.append(dict(fields))
            return {"id": requested_id, "fields": dict(fields)}

    client = FakeClient()
    monkeypatch.setattr(ttd0, "AirtableClient", lambda: client)
    monkeypatch.setattr(ttd0, "PipelineSettings", lambda _: type("Settings", (), {"get": lambda self, key: None})())
    monkeypatch.setattr(ttd0, "list_ready_slides", lambda *_args, **_kwargs: [])

    result = ttd0.process_request(output_record_id=record_id)

    assert result["processed"] is True
    assert result["reason"] == "asset_repair_required"
    assert result["retry"] is False
    assert result["needs_asset_repair"] is True
    assert result["slide_count"] == 0
    assert result["expected_image_count"] == 4

    assert len(client.updates) == 2
    started, parked = client.updates
    assert started["Publish_Attempt_Count"] == 5  # history preserved, never reset
    assert parked["Publish_Status"] == "Failed"
    assert parked["TikTok_Draft_Status"] == "Needs Asset Repair"
    assert parked["Publish_Error_Stage"] == "TTD0_ASSETS"
    assert parked["Publish_Next_Retry_At"] is None
    assert parked["Publish_Retry_Eligible"] is False
    assert parked["TikTok_Draft_Assets_JSON"] == ""
    assert "explicitly rearmed" in parked["Output_Notes"]
    # There is no TikTok create/upload callback in this path.


def test_ttd0_existing_dnp_hold_prohibits_any_write(monkeypatch):
    output = {"id": "recABCDEFGHIJKLMN", "fields": {
        "Platform": "TikTok", "Auto_Publish_Enabled": False,
        "Do_Not_Publish": True, "TikTok_Draft_Status": "Retry Pending",
        "Publish_Error_Stage": "TTD0_ASSETS", "Publish_Retry_Eligible": False,
    }}

    class FakeClient:
        def get_record(self, *_args):
            return output

        def update_record(self, *_args, **_kwargs):
            raise AssertionError("a held output must never be mutated by TTD0")

    monkeypatch.setattr(ttd0, "AirtableClient", FakeClient)
    result = ttd0.process_request(output_record_id=output["id"])
    assert result["processed"] is False
    assert result["reason"] == "auto_publish_disabled"


def test_ttd0_needs_asset_repair_never_auto_retries():
    from ttd.eligibility import ttd0_eligibility_reason

    output = {"id": "recABCDEFGHIJKLMN", "fields": {
        "Platform": "TikTok",
        "Auto_Publish_Enabled": True,
        "Do_Not_Publish": False,
        "TikTok_Draft_Status": "Needs Asset Repair",
        "Publish_Error_Stage": "TTD0_ASSETS",
        "Publish_Retry_Eligible": False,
    }}
    assert ttd0_eligibility_reason(output) == "tiktok_asset_repair_required"
    # A verified source-asset fix, not a timer, returns this exact job to TTD0.
    output["fields"]["TikTok_Draft_Status"] = "Ready for Assets"
    assert ttd0_eligibility_reason(output) is None


def test_ttd0_missing_route_parks_once_and_preserves_attempt_history(monkeypatch):
    record = {
        "id": "recABCDEFGHIJKLMN",
        "fields": {
            "Platform": "TikTok", "Platform_Output_Type": "TikTok Slideshow",
            "Output_ID": "5439", "Auto_Publish_Enabled": True,
            "Do_Not_Publish": False, "TikTok_Draft_Status": "Ready for Assets",
            "Publish_Attempt_Count": 701,
        },
    }

    class FakeClient:
        def __init__(self):
            self.updates = []

        def get_record(self, *_args):
            return record

        def update_record(self, _table, rid, fields, **_kwargs):
            assert rid == record["id"]
            self.updates.append(dict(fields))
            record["fields"].update(fields)
            return record

    client = FakeClient()
    monkeypatch.setattr(ttd0, "AirtableClient", lambda: client)
    monkeypatch.setattr(ttd0, "PipelineSettings", lambda _: type("Settings", (), {"get": lambda self, key: None})())
    first = ttd0.process_request(output_record_id=record["id"])
    assert first["processed"] is True
    assert first["reason"] == "route_repair_required"
    assert first["retry"] is False
    assert first["needs_asset_repair"] is True
    assert first["quality_signature"] == "QA-TT-MISSING-ROUTE-v1"
    assert first["quality_signature_details"]["auto_repair_safe"] is False
    assert client.updates[0]["Publish_Attempt_Count"] == 702
    parked = client.updates[1]
    assert parked["Publish_Error_Stage"] == "TTD0_ROUTE"
    assert parked["TikTok_Draft_Status"] == "Needs Asset Repair"
    assert parked["Publish_Retry_Eligible"] is False
    assert parked["Publish_Next_Retry_At"] is None
    assert "QA-TT-MISSING-ROUTE-v1" in parked["Output_Notes"]
    assert "Publish_Attempt_Count" not in parked
    for _ in range(10):
        again = ttd0.process_request(output_record_id=record["id"])
        assert again["processed"] is False
        assert again["reason"] == "tiktok_asset_repair_required"
    assert len(client.updates) == 2
    assert record["fields"]["Publish_Attempt_Count"] == 702


def test_missing_route_signature_does_not_classify_valid_routes():
    from quality_agent.signatures import detect_tiktok_missing_route

    for photo, video in ((True, False), (False, True), (True, True)):
        assert detect_tiktok_missing_route(photo_route=photo, video_route=video) is None
