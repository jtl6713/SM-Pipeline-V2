"""Regression checks for the provenance gate: ambiguous/error = fail closed."""

import io

import pytest
from PIL import Image

from a2.processor import _intake_fields
from asset.visual_screen import normalize_screen_result, screen_asset, screening_note
from studio_library.processor import ingest_studio_library_asset


def _jpeg():
    output = io.BytesIO()
    Image.new("RGB", (24, 20), "white").save(output, format="JPEG")
    return output.getvalue()


def test_clean_photo_uses_actual_pixels_and_allows_first_party_mark(monkeypatch):
    seen = []

    def model(prompt, *, image_urls, max_output_tokens):
        seen.append((prompt, image_urls, max_output_tokens))
        return {"parsed": {"decision": "clean", "indicators": [],
                           "evidence": "No embedded third-party overlays visible"}}

    monkeypatch.setattr("asset.visual_screen.classify_asset", model)
    result = screen_asset(content=_jpeg(), filename="river.jpg",
                          mime_type="image/jpeg", profile_name="ChicagoShining")
    assert result["decision"] == "clean"
    assert result["frames_checked"] == 1
    assert seen[0][1][0].startswith("data:image/jpeg;base64,")
    assert "ChicagoShining" in seen[0][0]


def test_third_party_overlay_is_held(monkeypatch):
    monkeypatch.setattr("asset.visual_screen.classify_asset", lambda *args, **kwargs: {
        "parsed": {
            "decision": "blocked", "indicators": ["watermark", "source_url"],
            "evidence": "Stock source watermark on center and footer",
        }
    })
    result = screen_asset(content=_jpeg(), filename="stock.jpg", mime_type="image/jpeg")
    assert result["decision"] == "blocked"
    assert "watermark" in screening_note(result)


def test_uncertain_overlay_requires_review(monkeypatch):
    monkeypatch.setattr("asset.visual_screen.classify_asset", lambda *args, **kwargs: {
        "parsed": {
            "decision": "review", "indicators": ["logo"],
            "evidence": "Partially obscured lower-right logo",
        }
    })
    assert screen_asset(content=_jpeg(), filename="scene.jpg")["decision"] == "review"


def test_malformed_model_results_cannot_approve():
    for raw in (
        {"decision": "clean", "indicators": ["watermark"], "evidence": "logo"},
        {"decision": "clean", "indicators": [], "evidence": ""},
        {"decision": "allow", "indicators": [], "evidence": "yes"},
        {"decision": "blocked", "indicators": [], "evidence": ""},
        {"decision": "clean", "indicators": "none", "evidence": "none"},
        None,
    ):
        assert normalize_screen_result(raw, frames_checked=1)["decision"] == "review"


def test_model_outage_requires_review(monkeypatch):
    def broken(*args, **kwargs):
        raise RuntimeError("temporary model outage")
    monkeypatch.setattr("asset.visual_screen.classify_asset", broken)
    assert screen_asset(content=_jpeg(), filename="upload.jpg")["decision"] == "review"


def test_video_sampling_is_checked(monkeypatch):
    monkeypatch.setattr("asset.visual_screen._video_jpegs",
                        lambda content, filename: [_jpeg(), _jpeg(), _jpeg()])
    seen = []
    def model(prompt, *, image_urls, max_output_tokens):
        seen.append(len(image_urls))
        return {"parsed": {"decision": "review", "indicators": ["social_handle"],
                           "evidence": "Visible social handle on frame three"}}
    monkeypatch.setattr("asset.visual_screen.classify_asset", model)
    result = screen_asset(content=b"fake-video", filename="clip.mp4")
    assert result["decision"] == "review"
    assert result["frames_checked"] == 3
    assert seen == [3]


def test_studio_refuses_suspicious_upload_before_any_drive_write(monkeypatch):
    monkeypatch.setattr("studio_library.processor.screen_asset", lambda **kwargs: {
        "decision": "blocked", "indicators": ["copyright_credit"],
        "evidence": "Third-party photographer credit", "frames_checked": 1,
    })
    monkeypatch.setattr(
        "studio_library.processor.GoogleDriveClient",
        lambda: (_ for _ in ()).throw(AssertionError("Drive must not be called")),
    )
    with pytest.raises(ValueError, match="No asset was uploaded"):
        ingest_studio_library_asset(
            content=_jpeg(), filename="bad.jpg", mime_type="image/jpeg",
            profile_name="New York Shining",
        )


def test_drive_intake_starts_visual_assets_locked():
    for name, mime in (("photo.jpg", "image/jpeg"),
                       ("clip.mp4", "video/mp4"), ("ChicagoShining Logo.png", "image/png")):
        item = {"id": "drive1", "name": name, "mimeType": mime, "size": "100"}
        assert _intake_fields(item, share_url="https://drive", batch_id="test")["Do_Not_Use"] is True
    item = {"id": "audio1", "name": "voice.mp3", "mimeType": "audio/mpeg", "size": "100"}
    assert _intake_fields(item, share_url="https://drive", batch_id="test")["Do_Not_Use"] is False


@pytest.mark.parametrize("decision,expected_hold", [
    ("clean", False), ("review", True), ("blocked", True),
])
def test_drive_intake_preserves_audited_use_hold(monkeypatch, decision, expected_hold):
    from unittest.mock import MagicMock
    from a2.processor import _intake_pass
    from asset.constants import GDRIVE_INGESTION_FOLDER
    from a2 import processor as intake

    drive = MagicMock()
    drive.list_files.return_value = [{
        "id": "driveA", "name": "River.png", "mimeType": "image/png",
        "size": "120", "parents": [GDRIVE_INGESTION_FOLDER],
    }]
    drive.share_anyone_reader.return_value = {"webViewLink": "https://drive.example/river"}
    drive.move_file.return_value = {"id": "driveA"}
    drive.download_file.return_value = (_jpeg(), "image/png")
    client = MagicMock()
    client.create_records.return_value = [{"id": "recRiver"}]

    monkeypatch.setattr(intake, "GoogleDriveClient", lambda: drive)
    monkeypatch.setattr(intake, "AirtableClient", lambda: client)
    monkeypatch.setattr(intake, "existing_intake_match", lambda *a, **kw: None)
    monkeypatch.setattr(intake, "screen_asset", lambda **kw: {
        "decision": decision,
        "indicators": ["watermark"] if decision == "blocked" else [],
        "evidence": "Visible third-party watermark" if decision == "blocked" else "Reviewed frames",
        "frames_checked": 1,
    })
    result = _intake_pass(trigger_a2b=False)
    assert result["intaken_count"] == 1
    initial_fields = client.create_records.call_args.args[1][0]
    assert initial_fields["Do_Not_Use"] is True  # no pre-scan release window
    update_fields = client.update_record.call_args.args[2]
    assert update_fields["Do_Not_Use"] is expected_hold
    if expected_hold:
        drive.share_anyone_reader.assert_not_called()
        assert update_fields["Drive_Access_Status"] == "Private"
    else:
        drive.share_anyone_reader.assert_called_once_with("driveA")
    assert "QA-ASSET-THIRD-PARTY-OVERLAY" in update_fields["Potential_Match_Notes"]
    if expected_hold:
        assert update_fields["Raw_Source_Eligibility"] in {"Needs Review", "Ineligible"}


@pytest.mark.parametrize("decision,expected_hold", [
    ("clean", False), ("review", True), ("blocked", True),
])
def test_video_folder_backfill_requires_clean_screen(monkeypatch, decision, expected_hold):
    from unittest.mock import MagicMock
    from a2b import processor as backfill
    drive = MagicMock()
    item = {
        "id": "videoDrive", "name": "Clip.mp4", "mimeType": "video/mp4",
        "size": "2000", "fileExtension": "mp4",
    }
    drive.list_files.return_value = [item]
    drive.get_file.return_value = item
    drive.download_file.return_value = (b"video", "video/mp4")
    client = MagicMock()
    client.list_records.return_value = []
    client.upsert_record.return_value = ({"id": "recVideo"}, True)
    monkeypatch.setattr(backfill, "GoogleDriveClient", lambda: drive)
    monkeypatch.setattr(backfill, "AirtableClient", lambda: client)
    monkeypatch.setattr(backfill, "screen_asset", lambda **kwargs: {
        "decision": decision, "indicators": ["watermark"] if decision == "blocked" else [],
        "evidence": "Third-party overlay" if decision == "blocked" else "Frames reviewed",
        "frames_checked": 5,
    })
    result = backfill.process_request(trigger_a3=False)
    assert result["backfill_count"] == 1
    fields = client.upsert_record.call_args.args[1]
    assert fields["Do_Not_Use"] is expected_hold
    assert "QA-ASSET-THIRD-PARTY-OVERLAY" in fields["Potential_Match_Notes"]
    if expected_hold:
        drive.share_anyone_reader.assert_not_called()
    else:
        drive.share_anyone_reader.assert_called_once_with("videoDrive")


def test_existing_photo_review_uses_full_image_and_four_crops_without_overriding_block(monkeypatch):
    from asset.visual_screen import review_existing_photo_overlay
    out=io.BytesIO()
    Image.new("RGB",(1800,1600),"white").save(out,format="JPEG")
    calls=[]
    def model(prompt, *, image_urls, max_output_tokens):
        calls.append((prompt,image_urls))
        return {"parsed":{"decision":"clean","indicators":[],
                          "evidence":"Apparent logo is a physical storefront sign in upper right."}}
    monkeypatch.setattr("asset.visual_screen.classify_asset",model)
    initial={"decision":"review","indicators":["logo"],"evidence":"uncertain logo","frames_checked":1}
    args={"content":out.getvalue(),"filename":"scene.jpg","mime_type":"image/jpeg","profile_name":"ChicagoShining"}
    result=review_existing_photo_overlay(**args,initial=initial)
    assert result["decision"]=="clean"
    assert len(calls)==1 and len(calls[0][1])==5
    assert "four overlapping crop review" in result["evidence"]
    blocked={**initial,"decision":"blocked"}
    assert review_existing_photo_overlay(**args,initial=blocked)==blocked
    outage={**initial,"indicators":[]}
    assert review_existing_photo_overlay(**args,initial=outage)==outage
    assert len(calls)==1
    monkeypatch.setattr("asset.visual_screen.classify_asset",lambda *a,**k:{"parsed":None})
    assert review_existing_photo_overlay(**args,initial=initial)["decision"]=="review"
def _reference_review_fixture(monkeypatch):
    import hashlib
    from asset import visual_screen
    source = io.BytesIO()
    Image.new("RGB", (1800, 1400), "white").save(source, format="JPEG")
    mark = io.BytesIO()
    Image.new("RGBA", (120, 80), (190, 125, 30, 255)).save(mark, format="PNG")
    content, reference = source.getvalue(), mark.getvalue()
    monkeypatch.setattr(visual_screen, "OFFICIAL_CHICAGO_MARK_SHA256",
                        hashlib.sha256(reference).hexdigest())
    visual_screen._REFERENCE_CACHE.clear()
    initial = {"decision": "review", "indicators": ["logo", "watermark"],
               "evidence": "Ambiguous small upper-left mark", "frames_checked": 1}
    return visual_screen, content, reference, initial


def test_authenticated_reference_review_requires_all_regions_and_matches(monkeypatch):
    visual, content, reference, initial = _reference_review_fixture(monkeypatch)
    calls = []
    def model(prompt, *, image_urls, max_output_tokens):
        calls.append((prompt, image_urls))
        return {"parsed": {"decision": "clean", "indicators": [],
                           "evidence": "Exact matching skyline and stars at upper left; no other overlay",
                           "official_reference_match": True, "all_source_regions_checked": True,
                           "other_overlay_visible_or_uncertain": False}}
    monkeypatch.setattr(visual, "classify_asset", model)
    args = dict(content=content, filename="test.jpg", mime_type="image/jpeg",
                initial=initial, reference=reference)
    result = visual.review_existing_photo_official_mark(**args)
    assert result["decision"] == "clean"
    assert result["official_mark_verified"] is True
    assert result["reference_sha256"] == visual.OFFICIAL_CHICAGO_MARK_SHA256
    assert len(calls) == 1 and len(calls[0][1]) == 6
    assert "Image 6" in calls[0][0]
    assert "ANY other overlay" in calls[0][0]
    assert visual.review_existing_photo_official_mark(**args) == result
    assert len(calls) == 1  # byte-bound result reused, no extra model call
    assert visual.review_existing_photo_official_mark(**{**args, "reference": b"wrong"}) == initial
    for changed in [
        {**initial, "decision": "blocked"},
        {**initial, "indicators": ["logo", "source_url"]},
        {**initial, "indicators": []},
        {**initial, "frames_checked": 3},
    ]:
        assert visual.review_existing_photo_official_mark(**{**args, "initial": changed}) == changed
    assert len(calls) == 1


@pytest.mark.parametrize("override", [
    {"official_reference_match": False},
    {"official_reference_match": "true"},
    {"all_source_regions_checked": False},
    {"other_overlay_visible_or_uncertain": True},
    {"other_overlay_visible_or_uncertain": None},
    {"indicators": ["watermark"]},
    {"evidence": ""},
])
def test_unresolved_or_contradictory_reference_never_clears_hold(monkeypatch, override):
    visual, content, reference, initial = _reference_review_fixture(monkeypatch)
    response = {"decision": "clean", "indicators": [], "evidence": "Matching mark at top left",
                "official_reference_match": True, "all_source_regions_checked": True,
                "other_overlay_visible_or_uncertain": False, **override}
    monkeypatch.setattr(visual, "classify_asset", lambda *a, **k: {"parsed": response})
    result = visual.review_existing_photo_official_mark(
        content=content, filename="test.jpg", mime_type="image/jpeg", initial=initial, reference=reference)
    assert result == initial


def test_reference_outage_keeps_hold_and_cannot_be_cached_as_clean(monkeypatch):
    visual, content, reference, initial = _reference_review_fixture(monkeypatch)
    def broken(*a, **k):
        raise RuntimeError("temporary failure")
    monkeypatch.setattr(visual, "classify_asset", broken)
    args = dict(content=content, filename="test.jpg", mime_type="image/jpeg",
                initial=initial, reference=reference)
    assert visual.review_existing_photo_official_mark(**args) == initial
    assert not visual._REFERENCE_CACHE
