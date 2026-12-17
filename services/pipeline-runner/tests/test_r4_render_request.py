from r4.constants import R4_CLEAR_FIELDS
from r4.formulas import r4_exact_output_formula, r4_production_formula
from r4.processor import (
    _eligible_exact_output,
    repair_studio_stream_render_sources,
    render_snapshot_error,
    render_snapshot_identity,
    render_watermark_url,
    stale_r4_launch_cleanup_fields,
)
from r4.render_request import brand_text, choose_render_request, expected_clip_count, voiceover_is_required


def test_r4_production_formula_requires_render_package():
    formula = r4_production_formula()
    assert '{Render_Status}="Ready for Render"' in formula
    assert "{Render_Total_Frames}>0" in formula
    assert '{Studio_Output_Type}!="Story"' not in formula
    assert '{Format}!="Story"' not in formula
    assert '{Final_File_URL}=""' in formula
    assert '{Remotion_Job_ID}=""' in formula


def test_r4_exact_output_formula_pins_record():
    formula = r4_exact_output_formula("recR4TEST", "")
    assert 'RECORD_ID()="recR4TEST"' in formula
    assert "{Test_Run_ID}=BLANK()" in formula
    assert "Render_Clip_List_JSON" not in formula


def test_r4_clear_fields_null_select_instead_of_empty_string():
    assert R4_CLEAR_FIELDS["Final_File_Storage_Status"] is None


def test_r4_exact_eligibility_requires_ready_package():
    output = {
        "fields": {
            "Render_Status": "Ready for Render",
            "Composition_ID": "ChicagoShiningPhotoSequence",
            "Output_Filename": "out.mp4",
            "Render_Clip_List_JSON": "[{}]",
            "Render_Total_Frames": 450,
        }
    }
    assert _eligible_exact_output(output) is True
    output["fields"]["Render_Status"] = "Rendering"
    assert _eligible_exact_output(output) is False


def test_r4_exact_ready_record_never_relaunches_existing_job_or_final_media():
    ready = {
        "fields": {
            "Render_Status": "Ready for Render",
            "Composition_ID": "ChicagoShiningPhotoSequence",
            "Output_Filename": "studio-story.mp4",
            "Render_Clip_List_JSON": '[{"url":"https://example.com/a.jpg"}]',
            "Render_Total_Frames": 300,
            "Studio_Output_Type": "Story",
        }
    }
    assert _eligible_exact_output(ready) is True
    ready["fields"]["Remotion_Job_ID"] = "job-existing"
    assert _eligible_exact_output(ready) is False
    del ready["fields"]["Remotion_Job_ID"]
    ready["fields"]["Final_File_URL"] = "https://drive.google.com/file/d/finished/view"
    assert _eligible_exact_output(ready) is False
    assert '{Final_File_URL}=""' in r4_exact_output_formula("recEXACT", "")
    assert '{Remotion_Job_ID}=""' in r4_exact_output_formula("recEXACT", "")


def test_r4_no_voiceover_request_dimensions():
    output = {
        "fields": {
            "Output_Filename": "test.mp4",
            "Composition_ID": "ChicagoShiningVertical",
            "Title_Text": "Title",
            "Brand_Text": "Brand",
            "Aspect_Ratio": "9:16",
            "Render_Total_Frames": 90,
            "Selected_Clip_Count": 2,
            "Render_Clip_List_JSON": "[]",
            "Music_URL": "",
        }
    }
    route, payload = choose_render_request(output, None, default_music=0.35, default_voice=1.0)
    assert route == "no_voiceover"
    assert payload["width"] == 1080
    assert payload["height"] == 1920
    assert payload["durationInFrames"] == 90


def _photo_output(**fields):
    base = {
        "Output_Filename": "test.mp4",
        "Composition_ID": "ChicagoShiningPhotoSequence",
        "Title_Text": "Title",
        "Brand_Text": "Brand",
        "Aspect_Ratio": "9:16",
        "Render_Total_Frames": 900,
        "Selected_Clip_Count": 1,
        "Render_Clip_List_JSON": "[]",
        "Music_URL": "",
    }
    base.update(fields)
    return {"fields": base}


def test_r4_uses_parent_voiceover_when_output_blank():
    output = _photo_output()
    parent = {"fields": {"Voiceover_URL": "https://example.com/vo.mp3", "Voiceover_Script": "hello"}}
    route, payload = choose_render_request(output, parent, default_music=0.35, default_voice=1.0)
    assert route == "voiceover"
    assert payload["voiceover"]["url"] == "https://example.com/vo.mp3"
    assert payload["voiceoverUrl"] == "https://example.com/vo.mp3"
    assert payload["durationIsExplicit"] is False


def test_r4_voiceover_without_content_item_does_not_crash():
    output = _photo_output(Voiceover_URL="https://example.com/output-vo.mp3")
    route, payload = choose_render_request(output, None, default_music=0.35, default_voice=1.0)
    assert route == "voiceover"
    assert payload["voiceover"]["url"] == "https://example.com/output-vo.mp3"


def test_r4_voiceover_required_when_effective_mode_is_yes():
    output = _photo_output(Studio_Effective_Voiceover_Mode="Yes")
    assert voiceover_is_required(output, None) is True
    parent = {"fields": {"Include_Voiceover": "Yes"}}
    assert voiceover_is_required(_photo_output(), parent) is True
    assert voiceover_is_required(_photo_output(Studio_Effective_Voiceover_Mode="No"), parent) is False


def test_r4_explicit_no_voiceover_ignores_parent_url_and_story_timing_failure():
    from r4.render_request import timing_blocks_render

    output = _photo_output(
        Studio_Effective_Voiceover_Mode="No",
        Studio_Output_Type="Story",
        Format="Story",
        Timing_Status="Failed",
        Voiceover_URL="https://example.com/inherited.mp3",
        Render_Total_Frames=150,
    )
    parent = {"fields": {"Voiceover_URL": "https://example.com/parent.mp3", "Include_Voiceover": "Yes"}}
    assert timing_blocks_render(output) is False
    route, payload = choose_render_request(output, parent, default_music=0.35, default_voice=1.0)
    assert route == "no_voiceover"
    assert "voiceover" not in payload
    assert "voiceoverUrl" not in payload


def test_r4_voiceover_route_passes_music_ducking_controls():
    output = _photo_output(
        Voiceover_URL="https://example.com/output-vo.mp3",
        Music_URL="https://example.com/music.mp3",
        Music_Volume=0.6,
        Music_Ducked_Volume=0.18,
        Music_Ducking_Enabled=True,
        Music_Duck_Fade_Frames=6,
    )
    route, payload = choose_render_request(output, None, default_music=0.35, default_voice=1.0)
    assert route == "voiceover"
    assert payload["music"]["volume"] == 0.6
    assert payload["music"]["duckingEnabled"] is True
    assert payload["music"]["duckingMultiplier"] == 0.3
    assert payload["music"]["duckFadeFrames"] == 6


def test_r4_music_start_seconds_pass_through():
    output = _photo_output(Music_URL="https://example.com/track.mp3", Music_Start_Seconds=12.5)
    route, payload = choose_render_request(output, None, default_music=0.35, default_voice=1.0)
    assert route == "no_voiceover"
    assert payload["music"]["startFromSeconds"] == 12.5


def test_r4_expected_clip_count_follows_expanded_clip_list():
    clips = [{"url": f"https://cdn/{i}.jpg"} for i in range(28)]
    output = _photo_output(
        Selected_Clip_Count=20,
        Render_Clip_List_JSON=__import__("json").dumps(clips),
    )
    assert expected_clip_count(output) == 28
    route, payload = choose_render_request(output, None, default_music=0.35, default_voice=1.0)
    assert route == "no_voiceover"
    assert payload["expectedClipCount"] == 28
    assert len(payload["clips"]) == 28
    empty = _photo_output(Selected_Clip_Count=2, Render_Clip_List_JSON="[]")
    assert expected_clip_count(empty) == 2


def test_r4_p020_merges_parent_voiceover():
    output = _photo_output(Creative_Render_Manifest_JSON="{}")
    parent = {"fields": {"Voiceover_URL": "https://example.com/parent-vo.mp3"}}
    route, payload = choose_render_request(output, parent, default_music=0.35, default_voice=1.0)
    assert route == "p020_manifest"
    assert payload["voiceover"]["url"] == "https://example.com/parent-vo.mp3"
    assert payload["voiceoverUrl"] == "https://example.com/parent-vo.mp3"


def test_r4_p020_uses_reduced_ducked_music_default():
    output = _photo_output(
        Creative_Render_Manifest_JSON="{}",
        Music_URL="https://example.com/music.mp3",
        Music_Volume=0.6,
    )
    route, payload = choose_render_request(output, None, default_music=0.21, default_voice=1.0)
    assert route == "p020_manifest"
    assert payload["music"]["volume"] == 0.6
    assert payload["music"]["duckingMultiplier"] == 0.084

def test_r4_adds_official_watermark_for_every_remotion_render(monkeypatch):
    class _Client:
        def __init__(self, profile_name):
            self.profile_name = profile_name

        def get_record(self, _table, _record_id):
            return {"id": "recPROFILE", "fields": {"Profile_Name": self.profile_name}}

    monkeypatch.setattr("r4.processor.brand_watermark_url", lambda _client: "https://example.com/chicago-watermark.png")

    output = {"fields": {"Content_Profile": ["recPROFILE"]}}
    assert render_watermark_url(_Client("ChicagoShining - Chicago"), output, None) == (
        "https://example.com/chicago-watermark.png"
    )
    assert render_watermark_url(_Client("NYC - New York City"), output, None) == (
        "https://example.com/chicago-watermark.png"
    )
    assert render_watermark_url(_Client("Miami - Miami"), output, None) == (
        "https://example.com/chicago-watermark.png"
    )


def test_r4_brand_text_falls_back_to_content_profile_brand():
    output = _photo_output()
    output["fields"].pop("Brand_Text", None)
    parent = {"fields": {"Brand_Name": ["ChicagoShining"], "Profile_Name": "ChicagoShining"}}
    route, payload = choose_render_request(output, parent, default_music=0.35, default_voice=1.0)
    assert route == "no_voiceover"
    assert payload["brandText"] == "ChicagoShining"
    assert brand_text(output, parent) == "ChicagoShining"


def test_r4_explicit_output_brand_wins_over_parent_brand():
    output = _photo_output(Brand_Text="NewYorkShining")
    parent = {"fields": {"Brand_Name": ["ChicagoShining"]}}
    route, payload = choose_render_request(output, parent, default_music=0.35, default_voice=1.0)
    assert route == "no_voiceover"
    assert payload["brandText"] == "NewYorkShining"




class _RepairClient:
    def __init__(self):
        self.updates = []

    def get_record(self, table, record_id):
        assert table == "tblSITCujCsJTNcDe"
        assert record_id == "recVIDEO1234567890"
        return {
            "id": record_id,
            "fields": {
                "Google Drive File ID": "drive123",
                "Google Drive URL": "https://drive.google.com/uc?export=download&id=drive123",
            },
        }

    def update_record(self, table, record_id, fields, **kwargs):
        self.updates.append((table, record_id, fields))
        return {"id": record_id, "fields": fields}


def test_r4_repairs_studio_relative_stream_url_before_remotion():
    import json

    client = _RepairClient()
    output = {
        "id": "recOUTPUT123456789",
        "fields": {
            "Render_Clip_List_JSON": json.dumps([
                {
                    "mediaAssetRecordId": "recVIDEO1234567890",
                    "url": "/api/media-assets/recVIDEO1234567890/stream",
                    "src": "/api/media-assets/recVIDEO1234567890/stream",
                },
                {
                    "mediaAssetRecordId": "recPUBLIC123456789",
                    "url": "https://media.chicagoshining.com/publish/already-public.mp4",
                    "src": "https://media.chicagoshining.com/publish/already-public.mp4",
                },
            ])
        },
    }

    repaired, unresolved = repair_studio_stream_render_sources(client, output)

    assert repaired == 1
    assert unresolved == []
    clips = json.loads(output["fields"]["Render_Clip_List_JSON"])
    assert clips[0]["url"] == "https://drive.google.com/uc?export=download&id=drive123"
    assert clips[0]["src"] == clips[0]["url"]
    assert clips[0]["googleDriveFileId"] == "drive123"
    assert clips[1]["url"].startswith("https://media.chicagoshining.com/")
    assert client.updates


def test_r4_p020_carries_studio_revision_contract_to_remotion_props():
    import json

    contract = {
        "visualRevision": 4,
        "visualSequenceHash": "vt1-current",
        "scriptRevision": 9,
        "scriptHash": "vs1-current",
    }
    output = _photo_output(
        Creative_Render_Manifest_JSON=json.dumps({"studioRevision": contract}),
    )
    route, payload = choose_render_request(output, None, default_music=0.35, default_voice=1.0)
    assert route == "p020_manifest"
    assert payload["studioRevision"] == contract


def test_r4_scene_authority_suppresses_legacy_global_voiceover_even_when_url_exists():
    import json

    contract = {
        "visualRevision": 4,
        "visualSequenceHash": "vt1-silent",
        "scriptRevision": 9,
        "scriptHash": "vs1-silent",
    }
    output = _photo_output(
        Voiceover_URL="https://example.com/legacy-global.mp3",
        Creative_Render_Manifest_JSON=json.dumps({
            "sceneVoiceoverAuthority": True,
            "studioRevision": contract,
        }),
    )
    route, payload = choose_render_request(output, None, default_music=0.35, default_voice=1.0)
    assert route == "p020_manifest"
    assert payload["sceneVoiceoverAuthority"] is True
    assert "voiceoverUrl" not in payload
    assert "voiceover" not in payload



def test_r4_immutable_snapshot_rejects_revision_or_package_change():
    import json

    contract = {
        "visualRevision": 4,
        "visualSequenceHash": "vt1-current",
        "scriptRevision": 9,
        "scriptHash": "vs1-current",
    }
    settings = {
        "visual_timeline": {"revision": 4, "sequence_hash": "vt1-current"},
        "visual_script": {"revision": 9, "script_hash": "vs1-current"},
    }
    output = _photo_output(
        Creative_Render_Manifest_JSON=json.dumps({"studioRevision": contract}),
        Studio_Creative_Settings_JSON=json.dumps(settings),
        Render_Clip_List_JSON='[{"sceneId":"scene-a","sourceInMs":1000,"sourceOutMs":4000}]',
    )
    snapshot = render_snapshot_identity(output)
    assert render_snapshot_error(snapshot, contract, output) is None

    newer_script = _photo_output(**output["fields"])
    newer_settings = json.loads(newer_script["fields"]["Studio_Creative_Settings_JSON"])
    newer_settings["visual_script"] = {"revision": 10, "script_hash": "vs1-new"}
    newer_script["fields"]["Studio_Creative_Settings_JSON"] = json.dumps(newer_settings)
    assert "stale" in render_snapshot_error(snapshot, contract, newer_script).lower()

    changed_package = _photo_output(**output["fields"])
    changed_package["fields"]["Render_Clip_List_JSON"] = (
        '[{"sceneId":"scene-a","sourceInMs":1250,"sourceOutMs":4250}]'
    )
    error = render_snapshot_error(snapshot, contract, changed_package)
    assert error
    assert "render package changed" in error.lower()


def test_r4_post_write_compensation_clears_only_its_own_job():
    current = _photo_output(
        Remotion_Job_ID="job-old",
        Remotion_Status_URL="https://render/status/job-old",
        Remotion_Props_JSON='{"studioRevision":{"visualRevision":1}}',
        Render_Server_URL="https://render/job-old",
        Render_Status="Rendering",
    )
    cleanup = stale_r4_launch_cleanup_fields(
        current,
        launched_job_id="job-old",
        error="stale render snapshot",
    )
    assert cleanup["Remotion_Job_ID"] == ""
    assert cleanup["Remotion_Status_URL"] == ""
    assert cleanup["Remotion_Props_JSON"] == ""
    assert cleanup["Render_Status"] == "Ready for Render"

    newer = _photo_output(
        Remotion_Job_ID="job-new",
        Remotion_Status_URL="https://render/status/job-new",
        Render_Status="Rendering",
    )
    assert stale_r4_launch_cleanup_fields(
        newer,
        launched_job_id="job-old",
        error="stale render snapshot",
    ) == {}


def test_studio_render_guard_rejects_long_one_image_movie():
    from r4.render_request import studio_visual_integrity_error
    output = {"fields": {"Output_Filename": "studio-100-instagram-reel.mp4", "Studio_Output_Type": "Reel", "Selected_Clip_Count": 1}}
    one = {"durationInFrames": 900, "fps": 30, "clips": [{"src": "https://media.example/one.jpg", "mediaKind": "photo"}]}
    assert "one distinct still" in studio_visual_integrity_error(output, one)
    repeated = {**one, "clips": [one["clips"][0], {**one["clips"][0], "id": "second"}]}
    assert "one distinct still" in studio_visual_integrity_error(output, repeated)


def test_studio_render_guard_allows_diverse_stills_and_single_footage():
    from r4.render_request import studio_visual_integrity_error
    output = {"fields": {"Output_Filename": "studio-100-instagram-reel.mp4", "Studio_Output_Type": "Reel", "Selected_Clip_Count": 2}}
    two = {"durationInFrames": 900, "fps": 30, "clips": [
        {"src": "https://media.example/one.jpg", "mediaKind": "photo"},
        {"src": "https://media.example/two.jpg", "mediaKind": "photo"},
    ]}
    assert studio_visual_integrity_error(output, two) is None
    assert "incomplete" in studio_visual_integrity_error(output, {**two, "clips": two["clips"][:1]})
    one_video = {**two, "clips": [{"src": "https://media.example/clip.mp4", "mediaKind": "video"}]}
    output["fields"]["Selected_Clip_Count"] = 1
    assert studio_visual_integrity_error(output, one_video) is None
    # A single-still Story is legitimate, but must carry its own 10s timeline.
    assert studio_visual_integrity_error(
        {**output, "fields": {**output["fields"], "Studio_Output_Type": "Story"}},
        {**two, "durationInFrames": 300, "clips": [{**two["clips"][0], "durationFrames": 300}]},
    ) is None


def test_studio_render_guard_rejects_missing_sources_but_allows_legacy_render():
    from r4.render_request import studio_visual_integrity_error
    output = {"fields": {"Output_Filename": "studio-100-instagram-reel.mp4", "Studio_Output_Type": "Reel"}}
    payload = {"durationInFrames": 900, "fps": 30, "clips": [{"src": ""}, {"src": "https://cdn/two.jpg"}]}
    assert "missing its source" in studio_visual_integrity_error(output, payload)
    assert studio_visual_integrity_error(
        {"fields": {"Output_Filename": "legacy-reel.mp4"}}, payload
    ) is None


def test_2970_story_rejects_parent_reel_duration_and_missing_music():
    from r4.render_request import studio_visual_integrity_error

    story = {"fields": {
        "Output_Filename": "studio-riverwalk-instagram-story.mp4",
        "Studio_Output_Type": "Story",
        "Studio_Effective_Background_Music_Mode": "Yes",
        "Selected_Assets_JSON": '{"target_total_frames":300}',
    }}
    payload = {
        "fps": 30, "durationInFrames": 1257,
        "clips": [{"src": "https://media.example/first.jpg", "durationFrames": 300}],
        "music": {"url": "https://media.example/song.mp3", "volume": 0.6},
    }
    assert "Story duration integrity guard" in studio_visual_integrity_error(story, payload)
    payload["durationInFrames"] = 300
    assert studio_visual_integrity_error(story, payload) is None
    payload["music"]["volume"] = 0
    assert "audio integrity guard" in studio_visual_integrity_error(story, payload)
    payload["music"] = {"url": "", "volume": 0.6}
    assert "audio integrity guard" in studio_visual_integrity_error(story, payload)
    story["fields"]["Studio_Effective_Background_Music_Mode"] = "No"
    assert studio_visual_integrity_error(story, payload) is None


def test_2970_voiceover_healing_never_extends_story(monkeypatch):
    from audio import voiceover_duration as vd

    monkeypatch.setattr(vd, "measured_voiceover_seconds", lambda *a, **kw: 41.889)
    story = {"fields": {
        "Studio_Output_Type": "Story",
        "Studio_Effective_Voiceover_Mode": "Yes",
        "Voiceover_URL": "https://media.example/long.mp3",
        "Render_Clip_List_JSON": '[{"durationFrames":300,"startFrame":0}]',
    }}
    assert vd.extend_render_clips_to_cover_voiceover(story, probe=False) is None


def test_little_tokyo_corrected_narration_is_output_local_and_fail_closed():
    import copy, hashlib, pytest
    from r4.render_request import (
        LITTLE_TOKYO_CORRECTED_TEXT, LITTLE_TOKYO_NARRATION_REVISION,
        render_voiceover_text,
    )
    original = "Craving a Little Tokyo snack walk in Chicago? From fluffy sweets to savory street bites, this is your sign to explore Japanese flavors around the city. Save this for your next foodie stroll and tell me which snack you’re grabbing first!"
    parent = {"id": "recNr0Y3Ek9Asz2vI", "fields": {"Voiceover_Script": original, "Voiceover_URL": "old"}}
    url = "https://drive.google.com/uc?id=verified_output_local_file&export=download"
    output = _photo_output(Voiceover_URL=url, Studio_Effective_Voiceover_Mode="Yes")
    output["id"] = "recmyjHSI1tcZSVHW"
    receipt = {"state": "committed", "output_record_id": output["id"], "parent_record_id": parent["id"],
               "profile_id": "aa4b857d-e588-46aa-97ba-77cdd3c25dff", "voice_id": "hv8WzBOrsvuSUeIQGOCM",
               "original_script_sha256": hashlib.sha256(original.encode()).hexdigest(),
               "text": LITTLE_TOKYO_CORRECTED_TEXT,
               "script_sha256": hashlib.sha256(LITTLE_TOKYO_CORRECTED_TEXT.encode()).hexdigest(),
               "provider_receipt": {"provider": "elevenlabs", "requested_voice_id": "hv8WzBOrsvuSUeIQGOCM",
                                    "request_id": "request123", "history_item_id": "history123", "audio_sha256": "a"*64},
               "normalized_audio_sha256": "b"*64, "file_id": "verified_output_local_file", "voiceover_url": url}
    output["fields"][LITTLE_TOKYO_NARRATION_REVISION] = receipt
    route, payload = choose_render_request(output, parent, default_music=.35, default_voice=1)
    assert route == "voiceover" and payload["voiceoverText"] == LITTLE_TOKYO_CORRECTED_TEXT and payload["voiceoverUrl"] == url
    assert "Los Angeles" in payload["voiceoverText"] and "Chicago?" not in payload["voiceoverText"]
    sibling = _photo_output()
    sibling["id"] = "recT5B8R0r3CxTPTq"
    assert render_voiceover_text(sibling, parent) == original
    for updates in ({"state":"reserved"}, {"output_record_id":"different"}, {"voiceover_url":"other"},
                    {"script_sha256":"f"*64}, {"provider_receipt":{}}, {"original_script_sha256":"0"*64}):
        wrong = copy.deepcopy(output)
        wrong["fields"][LITTLE_TOKYO_NARRATION_REVISION].update(updates)
        with pytest.raises(RuntimeError, match="little_tokyo_narration_revision_invalid"):
            choose_render_request(wrong, parent, default_music=.35, default_voice=1)
        assert render_snapshot_identity(output) != render_snapshot_identity(wrong)
    wrong = copy.deepcopy(output); wrong["id"] = sibling["id"]
    with pytest.raises(RuntimeError, match="little_tokyo_narration_revision_invalid"):
        choose_render_request(wrong, parent, default_music=.35, default_voice=1)
    wrong = copy.deepcopy(output); wrong["fields"]["Voiceover_URL"] = ""
    with pytest.raises(RuntimeError, match="little_tokyo_narration_revision_invalid"):
        choose_render_request(wrong, parent, default_music=.35, default_voice=1)
