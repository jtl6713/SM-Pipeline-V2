"""Two stops that retries could never clear (#5787)."""
import json

import pytest

from studio_produce import steps, story_voiceover as story

PHOTO = {"id": "a", "name": "Photo", "order": 1, "google_drive_file_id": "d", "media_asset_record_id": "recAAAAAAAAAAAAAA"}


def request(status, manifest):
    return {"id": "rec12345678901234", "fields": {
        "Studio_Master_Assets_JSON": json.dumps([PHOTO]), "Studio_Variant_Status": status,
        "Studio_Variant_Manifest_JSON": json.dumps(manifest)}}


@pytest.mark.parametrize("status,manifest,expected", [
    ("None", {}, True),
    ("Preparing", {"plan_target_count": 14, "plan_ready_count": 9}, True),
    ("Ready", {}, False),
    # The cropping step sends these on to packaging; sending them back would loop.
    ("Preparing", {"plan_target_count": 14, "plan_ready_count": 14}, False),
    ("Preparing", {"plan_complete": True}, False),
])
def test_only_unfinished_crops_go_back(status, manifest, expected):
    assert steps.crops_unfinished(request(status, manifest)) is expected


def test_no_photos_is_still_a_block():
    assert steps.crops_unfinished({"id": "r", "fields": {"Studio_Variant_Status": "None"}}) is False


@pytest.mark.parametrize("status,manifest", [("None", {}), ("Ready", {"plan_complete": True})])
def test_stamp_returns_to_crops_or_still_blocks(monkeypatch, status, manifest):
    row = request(status, manifest)
    out = {"id": "recCCCCCCCCCCCCCC", "fields": {}}

    class Client:
        def get_record(self, table, rid):
            return out if rid == out["id"] else row

    for name in ("_require_committed_destinations", "_prepare_pending_ai_review_copy", "_prepare_ordinary_stamp_narration"):
        monkeypatch.setattr(steps, name, lambda *a, **k: None)
    monkeypatch.setattr(steps, "stamp_outputs", lambda *a: {"stamped": 0, "missing": [out["id"]], "total": 1})
    ctx = {"request": row, "job": {}, "parent": None, "outputs": [out]}
    if status == "Ready":
        with pytest.raises(steps.StepBlocked, match="missing a complete source package"):
            steps.step_stamp(Client(), ctx)
    else:
        assert steps.step_stamp(Client(), ctx) == "queue_crops"


LONG = ("In Chicago\u2019s north suburbs, the Long Grove Covered Bridge sets a timeless scene, "
        "perfect for a quiet pause over Buffalo Creek.")


def pair(script=LONG, recorded="7.291", url="https://drive.google.com/x"):
    parent = {"id": "recAAAAAAAAAAAAAA", "fields": {"Voiceover_Script": script,
              "Voiceover_Duration_Seconds": recorded, "Voiceover_URL": url}}
    row = {"id": "recCCCCCCCCCCCCCC", "fields": {"Content_Item": [parent["id"]], "Render_Total_Frames": 300,
           "Studio_Output_Type": "Story", "Output_Filename": "studio-story.mp4", "Studio_Effective_Voiceover_Mode": "Yes"}}
    return row, parent


def test_recorded_one_sentence_script_that_fits_is_used():
    assert len(LONG.split()) == 21
    assert story.story_text_for_output(*pair()) == LONG


@pytest.mark.parametrize("change", [
    {"recorded": "9.4"}, {"recorded": "0"}, {"recorded": ""}, {"url": ""},
    {"script": LONG + " " + LONG}, {"script": "word " * 26 + "end."}, {"script": LONG[:-1]},
])
def test_anything_unproven_stays_blocked(change):
    with pytest.raises(story.StoryVoiceoverError):
        story.story_text_for_output(*pair(**change))
