"""Owner-uploaded Story sentence preparation, without weakening existing gates."""
import json
from copy import deepcopy
from datetime import datetime, timedelta, timezone

import pytest

from studio_produce import story_voiceover as story


def package(title, platform="Instagram", suffix=True):
    parent = {"id": "recAAAAAAAAAAAAAA", "fields": {
        "Content_Title": title,
        "Voiceover_Script": title + (" Take a closer look at the scene and notice the details that stand out." if suffix else ""),
    }}
    url = "https://media.chicagoshining.com/studio/previews/item4/request/photo.jpg"
    clip = {"media_asset_record_id": "recBBBBBBBBBBBBBB", "url": url,
            "caption": title, "media_kind": "photo", "durationFrames": 300}
    manifest = {"authority": "studio_owner_uploaded_exact_source",
                "schema_version": "studio.source-selection.2",
                "output_type": "Story", "platform": platform,
                "target_total_frames": 300, "selected_clips": [clip]}
    actual = {"mediaAssetRecordId": clip["media_asset_record_id"], "url": url,
              "caption": title, "media_kind": "photo", "durationFrames": 300}
    row = {"id": "recCCCCCCCCCCCCCC", "fields": {
        "Content_Item": [parent["id"]], "Output_Title": title,
        "Platform": platform, "Studio_Output_Type": "Story",
        "Output_Filename": "studio-story.mp4", "Studio_Effective_Voiceover_Mode": "Yes",
        "Output_Status": "In Production", "Review_Status": "Pending Review",
        "Render_Status": "Blocked", "Publish_Status": "Ready to Publish",
        "Do_Not_Publish": False, "Auto_Publish_Enabled": False,
        "Composition_ID": "ChicagoShiningPhotoSequence", "Render_Total_Frames": 300,
        "Remotion_Error_Message": story.STORY_MISSING_SENTENCE,
        "Scheduled_Post_Date": (datetime.now(timezone.utc)+timedelta(days=1)).isoformat(),
        "Selected_Assets_JSON": json.dumps(manifest), "Render_Clip_List_JSON": json.dumps([actual]),
    }}
    return row, parent


@pytest.mark.parametrize("title", [
    "Chicago, Kinzie Street Bridge / Chicago River",
    "Corona Del Mar State Beach, Newport Beach, California",
    "Hollywood Sign, Griffith Park, Los Angeles, California",
    "Miami Design District, Miami, Florida",
    "New York, Brooklyn Bridge, East River",
])
@pytest.mark.parametrize("platform", ["Instagram", "Facebook"])
def test_source_bound_fallback_is_eligible_for_existing_recovery(title, platform):
    row, parent = package(title, platform, suffix=False)
    before = deepcopy((row, parent))
    expected = "Take a look at " + title.replace(" / ", " and ") + "."
    assert story.story_text_for_output(row, parent) == expected
    assert story.story_sentence_recovery_candidate(row, parent)
    assert (row, parent) == before


def test_known_title_plus_generic_suffix_can_be_repaired():
    row, parent = package("Corona Del Mar State Beach, Newport Beach, California")
    assert story.story_text_for_output(row, parent) == "Take a look at Corona Del Mar State Beach, Newport Beach, California."


@pytest.mark.parametrize("key,value", [
    ("Output_Title", "Different city"), ("Do_Not_Publish", True),
    ("Review_Status", "Approved"), ("Auto_Publish_Enabled", True),
    ("Remotion_Job_ID", "job-owned"), ("Platform_Post_ID", "post-owned"),
    ("Studio_Render_Review_Hold_Active", True), ("Publish_Attempt_Count", 1),
    ("Scheduled_Post_Date", "2020-01-01T00:00:00Z"),
])
def test_fallback_preserves_existing_ownership_fences(key, value):
    row, parent = package("Chicago, Kinzie Street Bridge / Chicago River", suffix=False)
    row["fields"][key] = value
    with pytest.raises(story.StoryVoiceoverError):
        story.story_text_for_output(row, parent)
    assert not story.story_sentence_recovery_candidate(row, parent)


def test_fallback_refuses_unverified_source_and_arbitrary_script():
    row, parent = package("Chicago, Kinzie Street Bridge / Chicago River", suffix=False)
    for key, value in [("caption", "Wrong city"), ("mediaAssetRecordId", "recDDDDDDDDDDDDDD"),
                       ("url", "https://example.com/unverified.jpg"), ("durationFrames", 299)]:
        bad = deepcopy(row)
        clip = json.loads(bad["fields"]["Render_Clip_List_JSON"])
        clip[0][key] = value
        bad["fields"]["Render_Clip_List_JSON"] = json.dumps(clip)
        assert not story.story_sentence_recovery_candidate(bad, parent)
    parent["fields"]["Voiceover_Script"] = "Unrelated incomplete narration"
    assert not story.story_sentence_recovery_candidate(row, parent)
