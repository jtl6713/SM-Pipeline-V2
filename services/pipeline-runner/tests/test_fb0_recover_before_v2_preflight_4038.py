"""#4038: FB0 must recover missing linked slides before V2 preflight fail-closed.

Past Due Facebook Photo Sets 10944/11045 carry complete selected+render
manifests but zero carousel_slides. The V2 native preflight used to return
native_gallery_canonical_slide_count_mismatch without ever calling
recover_missing_photo_slides (which lives later in the success path).
"""

from __future__ import annotations

import json

from fb import assets, fb0

OUTPUT_REC = "recwDSpKwLjjwcV0a"


def _clips():
    return [
        {
            "order": i,
            "url": f"https://media.chicagoshining.com/studio/previews/lettered/{OUTPUT_REC}/{i-1}.jpg",
            "src": f"https://media.chicagoshining.com/studio/previews/lettered/{OUTPUT_REC}/{i-1}.jpg",
            "assetName": f"Wynwood-Walls-{i}__4x5__fill-crop-v2.jpg",
            # Drive id ≥15 chars; media asset id is rec + exactly 14.
            "googleDriveFileId": f"1SampleDriveImg{i:02d}abcdefghij",
            "mediaAssetRecordId": f"recSampleAsst{i:02d}AB",
        }
        for i in range(1, 5)
    ]


def _output():
    clips = _clips()
    return {
        "id": OUTPUT_REC,
        "fields": {
            "Platform": "Facebook",
            "Platform_Output_Type": "Facebook Photo Set",
            "Studio_Output_Type": "Multi-Image Post",
            "Output_ID": "10944",
            "Output_Title": "Wynwood Walls Color Hunt",
            "Review_Status": "Approved",
            "Output_Status": "Approved for Publishing",
            "Auto_Publish_Enabled": True,
            "Image_Output_Selected": True,
            "Image_Count": 4,
            "Selected_Clip_Count": 4,
            "FB_Publish_Status": "Ready for Assets",
            "FB_Image_Publish_Mode": "Multi-Photo Collage",
            "Selected_Assets_JSON": json.dumps({"selected_clips": clips}),
            "Render_Clip_List_JSON": json.dumps(clips),
            "Publish_Attempt_Count": 0,
        },
    }


class _Client:
    def __init__(self, output):
        self.output = output
        self.created = []
        self.updates = []

    def get_record(self, *_a, **_k):
        return self.output

    def list_records(self, *_a, **_k):
        return list(self.created)

    def create_records(self, _table, rows, **_k):
        self.created = [{"id": f"recSlide{i:04d}ABCDEF", "fields": dict(row)}
                        for i, row in enumerate(rows, start=1)]
        return self.created

    def update_record(self, _table, _rec, fields, **_k):
        self.updates.append(fields)
        self.output.setdefault("fields", {}).update(fields)
        return {"fields": fields}


def test_fb0_recovers_zero_slides_before_v2_preflight(monkeypatch):
    rec = _output()
    client = _Client(rec)
    calls = {"list": 0}

    def list_ready(*_a, **_k):
        calls["list"] += 1
        # First preflight sees zero slides; after recover, return created rows.
        return list(client.created)

    monkeypatch.setattr(fb0, "AirtableClient", lambda: client)
    monkeypatch.setattr(fb0, "list_ready_slides", list_ready)
    monkeypatch.setattr(assets, "list_ready_slides", list_ready)
    monkeypatch.setattr(fb0, "fb0_eligibility_reason", lambda _o: None)
    monkeypatch.setattr(fb0, "manifest_location_mismatch", lambda _o: False)
    monkeypatch.setattr(
        fb0, "PipelineSettings",
        lambda _c: type("S", (), {"get": lambda _s, k: {"FB_MAX_PHOTOS": 10, "FB_IMAGE_STAGE_MAX_RETRIES": 3}.get(k), "get_pair": lambda self, first, second: (self.get(first), self.get(second))})(),
    )
    monkeypatch.setattr(assets, "verify_public_4x5_image", lambda _url: True)

    result = fb0.process_request(output_record_id=OUTPUT_REC)

    assert result.get("missing_slide_recovery", {}).get("created") == 4
    assert result.get("native_gallery_preflight_only") is not True
    assert result.get("reason") != "native_gallery_canonical_slide_count_mismatch"
    assert len(client.created) == 4
    assert all(row["fields"].get("Approved For Final") is True for row in client.created)
    # Continued past preflight into the attempt/lock write.
    assert any(u.get("FB_Publish_Status") == "Preparing Assets" or u.get("Publish_Locked_By") == "FB0"
               or u.get("FB_Publish_Status") == "Ready for Photo Media" for u in client.updates)


def test_fb0_still_fail_closed_when_manifest_recovery_ineligible(monkeypatch):
    rec = _output()
    rec["fields"]["Render_Clip_List_JSON"] = json.dumps(_clips()[:2])  # incomplete
    client = _Client(rec)
    monkeypatch.setattr(fb0, "AirtableClient", lambda: client)
    monkeypatch.setattr(fb0, "list_ready_slides", lambda *_a, **_k: [])
    monkeypatch.setattr(fb0, "fb0_eligibility_reason", lambda _o: None)
    monkeypatch.setattr(fb0, "manifest_location_mismatch", lambda _o: False)

    result = fb0.process_request(output_record_id=OUTPUT_REC)

    assert result["processed"] is False
    assert result["native_gallery_preflight_only"] is True
    assert result["reason"] in {
        "native_gallery_canonical_slide_count_mismatch",
        "native_gallery_selected_render_manifest_missing_or_inconsistent",
    }
    assert client.created == []
    assert client.updates == [{
        "Publish_Error_Stage": result["reason"],
        "Publish_Error_Message": result["reason"],
    }]
    assert "Publish_Attempt_Count" not in client.updates[0]
    assert "Publish_Locked_By" not in client.updates[0]
