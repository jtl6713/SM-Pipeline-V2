from studio_produce.shared_render import (
    build_shared_render_plan,
    is_shared_render_eligible,
    pick_canonical,
    propagate_fields_from_source,
    render_equivalence_key,
)


def _output(**fields):
    return {"id": fields.pop("id"), "fields": fields}


def test_shared_render_eligibility():
    reel = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", Aspect_Ratio="9:16")
    story = _output(id="recST", Platform="Instagram", Studio_Output_Type="Story", Aspect_Ratio="9:16")
    finished = _output(
        id="recFIN",
        Platform="Instagram",
        Studio_Output_Type="Reel",
        Aspect_Ratio="9:16",
        Output_Notes="origin=az-finished-video; ez-input=finished-video. Finished passthrough.",
        Render_Status="Rendered",
    )
    assert is_shared_render_eligible(reel) is True
    assert is_shared_render_eligible(story) is False
    assert is_shared_render_eligible(finished) is False


def test_pick_canonical_prefers_instagram():
    rows = [
        _output(id="recTT", Platform="TikTok", Studio_Output_Type="Video Draft", Aspect_Ratio="9:16", Output_ID="4"),
        _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", Aspect_Ratio="9:16", Output_ID="1"),
        _output(id="recYT", Platform="YouTube", Studio_Output_Type="Short", Aspect_Ratio="9:16", Output_ID="3"),
    ]
    assert pick_canonical(rows)["id"] == "recIG"


def test_build_shared_render_plan_groups_equivalent_outputs():
    clip = '[{"url":"https://media.chicagoshining.com/a.jpg","durationFrames":90,"overlay":{"enabled":true,"text":"Hi","position":"lower-third"}}]'
    common = {
        "Aspect_Ratio": "9:16",
        "Composition_ID": "ChicagoShiningPhotoSequence",
        "Render_Total_Frames": 900,
        "Render_Clip_List_JSON": clip,
        "Music_URL": "https://media.chicagoshining.com/music.mp3",
        "Voiceover_URL": "https://media.chicagoshining.com/vo.mp3",
        "Music_Volume": 0.6,
        "Music_Ducked_Volume": 0.0504,
        "Voiceover_Render_Volume": 1,
        "Timing_Status": "Ready",
    }
    ig = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", Output_ID="1", **common)
    fb = _output(id="recFB", Platform="Facebook", Studio_Output_Type="Reel", Output_ID="2", **common)
    yt = _output(id="recYT", Platform="YouTube", Studio_Output_Type="Short", Output_ID="3", **common)
    tt = _output(id="recTT", Platform="TikTok", Studio_Output_Type="Video Draft", Output_ID="4", **common)
    plan = build_shared_render_plan([ig, fb, yt, tt])
    assert plan["recIG"]["role"] == "canonical"
    assert plan["recFB"]["role"] == "sibling"
    assert plan["recYT"]["role"] == "sibling"
    assert plan["recTT"]["role"] == "sibling"
    assert set(plan["recIG"]["sibling_ids"]) == {"recFB", "recYT", "recTT"}


def test_stale_duration_frames_still_share_one_render():
    short_clip = '[{"url":"https://media.chicagoshining.com/a.jpg","durationFrames":75,"overlay":{"text":"A"}}]'
    long_clip = '[{"url":"https://media.chicagoshining.com/a.jpg","durationFrames":122,"overlay":{"text":"A"}}]'
    common = {
        "Aspect_Ratio": "9:16",
        "Composition_ID": "ChicagoShiningPhotoSequence",
        "Music_URL": "https://media.chicagoshining.com/music.mp3",
        "Voiceover_URL": "https://media.chicagoshining.com/vo.mp3",
        "Music_Volume": 0.6,
        "Timing_Status": "Ready",
        "Timing_Timeline_JSON": '{"duration_frames":1460,"duration_seconds":48.6667}',
    }
    ig = _output(
        id="recIG",
        Platform="Instagram",
        Studio_Output_Type="Reel",
        Output_ID="1",
        Render_Total_Frames=1460,
        Render_Clip_List_JSON=long_clip,
        **common,
    )
    yt = _output(
        id="recYT",
        Platform="YouTube",
        Studio_Output_Type="Short",
        Output_ID="3",
        Render_Total_Frames=900,
        Render_Clip_List_JSON=short_clip,
        **common,
    )
    assert render_equivalence_key(ig) == render_equivalence_key(yt)
    plan = build_shared_render_plan([ig, yt])
    assert plan["recIG"]["role"] == "canonical"
    assert plan["recYT"]["role"] == "sibling"


def test_pending_timing_sibling_still_shares_one_render():
    """Content 484: IG Ready+timeline while YouTube still Pending/900 must share."""
    clip = '[{"url":"https://media.chicagoshining.com/a.jpg","durationFrames":17,"overlay":{"text":"Hi"}}]'
    common = {
        "Aspect_Ratio": "9:16",
        "Composition_ID": "ChicagoShiningPhotoSequence",
        "Music_URL": "https://drive.google.com/uc?export=download&id=music",
        "Music_Volume": 0.6,
        "Creative_Render_Manifest_JSON": '{"v":1}',
    }
    ig = _output(
        id="recIG",
        Platform="Instagram",
        Studio_Output_Type="Reel",
        Output_ID="2443",
        Timing_Status="Ready",
        Timing_Timeline_JSON='{"duration_frames":810,"duration_seconds":27}',
        Render_Total_Frames=810,
        Render_Clip_List_JSON=clip,
        **common,
    )
    yt = _output(
        id="recYT",
        Platform="YouTube",
        Studio_Output_Type="Short",
        Output_ID="2448",
        Timing_Status="Pending",
        Render_Total_Frames=900,
        Render_Clip_List_JSON=clip,
        **common,
    )
    assert render_equivalence_key(ig) == render_equivalence_key(yt)
    plan = build_shared_render_plan([ig, yt])
    assert plan["recIG"]["role"] == "canonical"
    assert plan["recYT"]["role"] == "sibling"


def test_encoder_padding_frames_share_one_voiceover_render():
    common = {
        "Aspect_Ratio": "9:16",
        "Composition_ID": "ChicagoShiningPhotoSequence",
        "Music_URL": "https://media.chicagoshining.com/music.mp3",
        "Voiceover_URL": "https://drive.google.com/uc?id=same-voice&export=download",
        "Music_Volume": 0.6,
        "Timing_Status": "Skipped",
    }
    long_clip = '[{"url":"https://media.chicagoshining.com/ferry.jpg","durationFrames":1654,"timingMode":"authoritative","timingSource":"timed_script"}]'
    short_clip = '[{"url":"https://media.chicagoshining.com/ferry.jpg","durationFrames":1651,"timingMode":"authoritative","timingSource":"timed_script"}]'
    ig = _output(
        id="recIG",
        Platform="Instagram",
        Studio_Output_Type="Reel",
        Output_ID="1601",
        Render_Total_Frames=1654,
        Render_Clip_List_JSON=long_clip,
        **common,
    )
    yt = _output(
        id="recYT",
        Platform="YouTube",
        Studio_Output_Type="Short",
        Output_ID="1606",
        Render_Total_Frames=1651,
        Render_Clip_List_JSON=short_clip,
        **common,
    )
    tt = _output(
        id="recTT",
        Platform="TikTok",
        Studio_Output_Type="Video Draft",
        Output_ID="1605",
        Render_Total_Frames=1651,
        Render_Clip_List_JSON=short_clip,
        **common,
    )
    story = _output(
        id="recST",
        Platform="Instagram",
        Studio_Output_Type="Story",
        Output_ID="1602",
        Render_Total_Frames=300,
        Render_Clip_List_JSON=short_clip,
        **common,
    )
    assert render_equivalence_key(ig) != render_equivalence_key(yt)
    plan = build_shared_render_plan([yt, tt, ig, story])
    assert plan["recIG"]["role"] == "canonical"
    assert set(plan["recIG"]["sibling_ids"]) == {"recYT", "recTT"}
    assert plan["recST"]["role"] == "solo"


def test_different_voiceover_file_does_not_share_a_render():
    clip = '[{"url":"https://media.chicagoshining.com/ferry.jpg","durationFrames":1654,"timingMode":"authoritative"}]'
    base = {
        "Aspect_Ratio": "9:16",
        "Composition_ID": "ChicagoShiningPhotoSequence",
        "Render_Total_Frames": 1654,
        "Render_Clip_List_JSON": clip,
        "Music_URL": "https://media.chicagoshining.com/music.mp3",
        "Timing_Status": "Skipped",
    }
    ig = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", Voiceover_URL="https://example.com/a.mp3", **base)
    yt = _output(id="recYT", Platform="YouTube", Studio_Output_Type="Short", Voiceover_URL="https://example.com/b.mp3", **base)
    assert render_equivalence_key(ig) != render_equivalence_key(yt)


def test_different_music_volume_splits_groups():
    clip = '[{"url":"https://media.chicagoshining.com/a.jpg","durationFrames":90}]'
    base = {
        "Aspect_Ratio": "9:16",
        "Composition_ID": "ChicagoShiningPhotoSequence",
        "Render_Total_Frames": 900,
        "Render_Clip_List_JSON": clip,
        "Music_URL": "https://media.chicagoshining.com/music.mp3",
        "Voiceover_URL": "https://media.chicagoshining.com/vo.mp3",
        "Timing_Status": "Ready",
    }
    ig = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", Music_Volume=0.6, **base)
    fb = _output(id="recFB", Platform="Facebook", Studio_Output_Type="Reel", Music_Volume=0.4, **base)
    assert render_equivalence_key(ig) != render_equivalence_key(fb)
    plan = build_shared_render_plan([ig, fb])
    assert plan["recIG"]["role"] == "solo"
    assert plan["recFB"]["role"] == "solo"


def test_propagate_fields_from_source():
    source = _output(
        id="recIG",
        Final_File_URL="https://drive.google.com/file/d/abc/view",
        Final_File_ID="abc",
        Output_URL="https://drive.google.com/file/d/abc/view",
        Studio_Preview_URL="https://media.chicagoshining.com/studio/previews/recIG/current.mp4",
        Studio_Preview_R2_Key="studio/previews/recIG/current.mp4",
        Render_Status="Rendered",
        Output_Status="Ready for Review",
    )
    fields = propagate_fields_from_source(source)
    assert fields["Final_File_ID"] == "abc"
    assert fields["Render_Status"] == "Rendered"
    assert fields["Remotion_Job_ID"] == ""


def test_youtube_first_frame_canary_does_not_inherit_instagram_render(monkeypatch):
    """The YouTube MP4 must be independent when exact canary rendering is on."""
    monkeypatch.setenv("YOUTUBE_FIRST_FRAME_MODE", "canary")
    monkeypatch.setenv("YOUTUBE_FIRST_FRAME_CANARY_OUTPUT_IDS", "recYT")
    common = dict(
        Aspect_Ratio="9:16",
        Composition_ID="ChicagoShiningPhotoSequence",
        Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]',
    )
    ig = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", **common)
    yt = _output(id="recYT", Platform="YouTube", Studio_Output_Type="Short", **common)
    fb = _output(id="recFB", Platform="Facebook", Studio_Output_Type="Reel", **common)
    assert is_shared_render_eligible(yt) is False
    plan = build_shared_render_plan([ig, fb, yt])
    assert plan["recYT"]["role"] == "solo"
    assert plan["recYT"]["canonical_id"] == "recYT"
    assert plan["recIG"]["canonical_id"] == "recIG"
    assert plan["recFB"]["role"] == "sibling"
    monkeypatch.setenv("YOUTUBE_FIRST_FRAME_CANARY_OUTPUT_IDS", "not-this-output")
    assert is_shared_render_eligible(yt) is True


def test_global_youtube_first_frame_isolation_and_platform_unaffected(monkeypatch):
    monkeypatch.setenv("YOUTUBE_FIRST_FRAME_MODE", "all")
    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]')
    yt = _output(id="recYT", Platform="YouTube", Studio_Output_Type="Short", **common)
    ig = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", **common)
    fb = _output(id="recFB", Platform="Facebook", Studio_Output_Type="Reel", **common)
    assert is_shared_render_eligible(yt) is False
    assert is_shared_render_eligible(ig) is True
    assert is_shared_render_eligible(fb) is True
    plan = build_shared_render_plan([ig, fb, yt])
    assert plan["recYT"]["role"] == "solo"
    assert plan["recFB"]["role"] == "sibling"
    assert plan["recIG"]["role"] == "canonical"
    monkeypatch.setenv("YOUTUBE_FIRST_FRAME_MODE", "off")
    assert build_shared_render_plan([ig, fb, yt])["recYT"]["role"] == "sibling"


def test_multicut_vibe_remount_shares_only_exact_identical_video_edits():
    import json

    notes = "origin=ez-wizard; ez-input=finished-video. Vibe Cut — remounting music montage."
    clips = [
        {"id": "source-1", "url": "https://drive.google.com/file/d/source/view",
         "mediaKind": "video", "inSeconds": 7.171, "outSeconds": 8.1043, "durationFrames": 28},
        {"id": "source-2", "url": "https://drive.google.com/file/d/source/view",
         "mediaKind": "video", "inSeconds": 3.152, "outSeconds": 4.0853, "durationFrames": 28},
    ]
    common = dict(
        Aspect_Ratio="9:16",
        Composition_ID="ChicagoShiningPhotoSequence",
        Render_Clip_List_JSON=json.dumps(clips),
        Output_Notes=notes,
        Music_Volume=0,
        Timing_Status="Skipped",
    )
    ig = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", Output_ID="1", **common)
    fb = _output(id="recFB", Platform="Facebook", Studio_Output_Type="Reel", Output_ID="2", **common)
    tt = _output(id="recTT", Platform="TikTok", Studio_Output_Type="Video Draft", Output_ID="3", **common)
    yt = _output(id="recYT", Platform="YouTube", Studio_Output_Type="Short", Output_ID="4", **common)
    assert all(is_shared_render_eligible(row) for row in [ig, fb, tt, yt])
    plan = build_shared_render_plan([ig, fb, tt, yt])
    assert plan["recIG"]["role"] == "canonical"
    assert set(plan["recIG"]["sibling_ids"]) == {"recFB", "recTT", "recYT"}

    # Same file and overlays but different source cut ranges must not share
    # even though the old generic normalizer would collapse both timelines.
    changed = json.loads(json.dumps(clips))
    changed[0]["inSeconds"] = 1.234
    other = _output(
        id="recAlternate", Platform="Facebook", Studio_Output_Type="Reel",
        **{**common, "Render_Clip_List_JSON": json.dumps(changed)}
    )
    assert render_equivalence_key(other) != render_equivalence_key(ig)
    assert build_shared_render_plan([ig, other])["recIG"]["role"] == "solo"


def test_vibe_shared_render_never_exempts_finished_passthrough_or_single_clip():
    import json
    clips = [
        {"url": "https://example.com/v.mp4", "mediaKind": "video", "inSeconds": 0, "durationFrames": 28},
        {"url": "https://example.com/v.mp4", "mediaKind": "video", "inSeconds": 2, "durationFrames": 28},
    ]
    base = dict(Platform="Instagram", Studio_Output_Type="Reel", Aspect_Ratio="9:16",
                Render_Clip_List_JSON=json.dumps(clips))
    normal = _output(id="recFinished", Output_Notes="ez-input=finished-video", **base)
    fake = _output(id="recOneCut",
                   Output_Notes="ez-input=finished-video. Vibe Cut — remounting music montage.",
                   **{**base, "Render_Clip_List_JSON": json.dumps(clips[:1])})
    passthrough = _output(
        id="recPass",
        Output_Notes="ez-input=finished-video. Vibe Cut — remounting music montage. finished passthrough.",
        **base,
    )
    assert is_shared_render_eligible(normal) is False
    assert is_shared_render_eligible(fake) is False
    assert is_shared_render_eligible(passthrough) is False


def test_propagation_preserves_approved_siblings_and_still_repairs_pending():
    from unittest.mock import Mock
    from studio_produce.shared_render import propagate_render_result

    source = _output(id="recSource", Final_File_URL="https://media.chicagoshining.com/render.mp4")
    rows = {
        "recApproved": _output(id="recApproved", Output_Status="Approved for Publishing", Review_Status="Approved"),
        "recReviewDrift": _output(id="recReviewDrift", Output_Status="Ready for Review", Review_Status="Approved"),
        "recScheduled": _output(id="recScheduled", Studio_Scheduled_At="2026-12-01T01:00:00Z"),
        "recAttempt": _output(id="recAttempt", Publish_Attempt_Count=1),
        "recCompleted": _output(id="recCompleted", Render_Status="Rendered", Final_File_URL="https://media.chicagoshining.com/own.mp4"),
        "recPending": _output(id="recPending", Render_Status="Waiting in Render Queue"),
    }
    client = Mock()
    client.get_record.side_effect = lambda _table, ident: source if ident == source["id"] else rows[ident]
    assert propagate_render_result(client, source, list(rows)) == ["recPending"]
    assert client.update_record.call_count == 1
    assert client.update_record.call_args.args[1] == "recPending"


def test_propagation_fails_closed_when_live_sibling_identity_is_wrong():
    import pytest
    from unittest.mock import Mock
    from studio_produce.shared_render import propagate_render_result

    source = _output(id="recSource", Final_File_URL="https://media.chicagoshining.com/render.mp4")
    client = Mock()
    client.get_record.return_value = _output(id="recOther")
    with pytest.raises(RuntimeError, match="sibling identity"):
        propagate_render_result(client, source, ["recExpected"])
    client.update_record.assert_not_called()


def test_exact_storage_scope_excludes_all_four_approved_siblings(monkeypatch):
    import json
    import pytest
    from studio_produce import steps, story_voiceover

    rid = "recLprSXgeNbgKABG"
    job, parent_id, targets, siblings = steps._EXACT_3159_STORAGE_SCOPES[rid]
    monkeypatch.setattr(steps, "_output_missing_review_cover", lambda _: False)
    parent = _output(id=parent_id, Voiceover_URL="https://example.test/parent.mp3")
    rows = [_output(id=i, Output_Status="Approved for Publishing", Review_Status="Approved",
                    Render_Status="Rendered", Final_File_URL="https://example.test/approved.mp4")
            for i in siblings]
    stories = [_output(id=i, Content_Item=[parent_id], Studio_Output_Type="Story",
        Studio_Effective_Voiceover_Mode="Yes", Output_Filename="studio-story.mp4",
        Output_Status="In Production", Render_Status="Blocked",
        Remotion_Error_Message=story_voiceover.STORY_STORAGE_GUARD, Do_Not_Publish=True,
        Auto_Publish_Enabled=False, Publish_Status="Not Ready") for i in targets]
    ctx = {"request_id":rid, "job":{"job_id":job}, "parent":parent, "outputs":rows+stories}
    assert steps._verified_story_recovery_scope(ctx) == frozenset(targets)
    stories[0]["fields"]["Render_Status"] = "Ready for Render"
    assert steps._verified_story_recovery_scope(ctx) == frozenset(targets)
    ident = stories[0]["id"]
    digest = story_voiceover.HELD_STORAGE_RECOVERY[ident][1]
    stories[0]["fields"][story_voiceover.RECEIPT] = json.dumps({
        "state":"verified", "fingerprint":digest, "sha256":"a"*64,
        "url":f"https://media.chicagoshining.com/studio/previews/story-voiceover/{parent_id}/{digest}.mp3"})
    stories[0]["fields"]["Render_Status"] = "Rendering"
    assert steps._verified_story_recovery_scope(ctx) == frozenset(targets)
    rows[0]["fields"]["Output_Status"] = "Ready for Review"
    with pytest.raises(steps.StepBlocked, match="approved sibling"):
        steps._verified_story_recovery_scope(ctx)


def test_released_storage_stories_leave_the_audited_route():
    from studio_produce import steps, story_voiceover

    rid = "recKEr3ODsfNktfRr"
    job, parent_id, targets, siblings = steps._EXACT_3159_STORAGE_SCOPES[rid]
    stories = [_output(id=i, Content_Item=[parent_id], Studio_Output_Type="Story",
                       Output_Status="In Production", Render_Status="Ready for Render",
                       Do_Not_Publish=False, Publish_Status="Not Ready") for i in sorted(targets)]
    ctx = {"request_id": rid, "job": {"job_id": job}, "parent": _output(id=parent_id), "outputs": stories}
    assert not any(story_voiceover.still_held_storage(row) for row in stories)
    assert steps._verified_story_recovery_scope(ctx) is None
    # One Story still on hold, or a missing one, keeps the audited route.
    stories[0]["fields"]["Do_Not_Publish"] = True
    assert steps._storage_stories_still_held(ctx)
    stories[0]["fields"].update(Do_Not_Publish=False, Publish_Hold_Reason="Owner hold")
    assert steps._storage_stories_still_held(ctx)
    stories[0]["fields"]["Publish_Hold_Reason"] = ""
    assert steps._storage_stories_still_held({**ctx, "outputs": stories[1:]})
    assert not story_voiceover.still_held_storage(_output(id="recOther", Do_Not_Publish=True))


def test_admitted_job_never_becomes_a_shared_sibling_and_is_polled_first():
    from studio_produce.shared_render import sort_outputs_for_shared_render

    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]')
    ig = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel",
                 Output_ID="1", **common)
    fb = _output(id="recFB", Platform="Facebook", Studio_Output_Type="Reel",
                 Output_ID="2", **common)
    active = _output(id="recTT", Platform="TikTok", Studio_Output_Type="Video Draft",
                     Output_ID="3", Render_Status="Rendering", Remotion_Job_ID="job-existing",
                     Remotion_Status_URL="https://render.example/status/job-existing", **common)
    rows = [ig, fb, active]
    plan = build_shared_render_plan(rows)
    assert plan["recTT"]["role"] == "solo"
    assert plan["recIG"]["sibling_ids"] == ["recFB"]
    assert sort_outputs_for_shared_render(rows, plan)[0]["id"] == "recTT"
    active["fields"].update(Render_Status="Rendered", Final_File_URL="https://example.com/complete.mp4")
    assert build_shared_render_plan(rows)["recTT"]["role"] == "sibling"


def test_live_job_or_partial_identity_prevents_shared_propagation():
    from unittest.mock import Mock
    from studio_produce.shared_render import propagate_render_result

    source = _output(id="recSource", Final_File_URL="https://example.com/complete.mp4")
    rows = {
        "recActive": _output(id="recActive", Render_Status="Rendering", Remotion_Job_ID="job-owned"),
        "recPartial": _output(id="recPartial", Render_Status="Waiting in Render Queue",
                              Remotion_Status_URL="https://render.example/status/job-owned"),
        "recPending": _output(id="recPending", Render_Status="Waiting in Render Queue"),
    }
    client = Mock()
    client.get_record.side_effect = lambda _table, ident: source if ident == source["id"] else rows[ident]
    assert propagate_render_result(client, source, list(rows)) == ["recPending"]
    assert client.update_record.call_count == 1
    assert client.update_record.call_args.args[1] == "recPending"


def test_ready_queue_label_with_existing_job_reconciles_before_r4():
    from studio_produce.steps import waiting_on_existing_render_job

    for status in ("Ready for Render", "Waiting in Render Queue"):
        row = _output(id="recActive", Render_Status=status, Remotion_Job_ID="job-owned",
                      Remotion_Status_URL="https://render.example/status/job-owned")
        assert waiting_on_existing_render_job(row)


def test_reserved_unapproved_output_gets_independent_path_without_unfencing_sharing():
    from datetime import datetime, timedelta, timezone
    from unittest.mock import Mock
    from studio_produce.shared_render import reservation_only_render_candidate, propagate_render_result
    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]')
    source = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel",
                     Render_Status="Rendered", Output_Status="Approved for Publishing",
                     Final_File_URL="https://example.com/complete.mp4", **common)
    pending = _output(id="recTT", Platform="TikTok", Studio_Output_Type="Video Draft",
                      Render_Status="Waiting in Render Queue", Output_Status="In Production",
                      Do_Not_Publish=False, Publish_Status="Ready to Publish",
                      Scheduled_Post_Date=(datetime.now(timezone.utc)+timedelta(days=7)).isoformat(), **common)
    assert reservation_only_render_candidate(pending)
    assert build_shared_render_plan([source,pending])["recTT"]["reservation_only"]
    client=Mock()
    client.get_record.return_value=pending
    assert propagate_render_result(client,source,["recTT"])==[]
    client.update_record.assert_not_called()
    for name,value in (("Review_Status","Approved"),("Auto_Publish_Enabled",True),
                       ("Do_Not_Publish",True),("Studio_Scheduled_At","2026-12-01T00:00:00Z"),
                       ("Platform_Post_ID","post"),("Publish_Attempt_Count",1),
                       ("Remotion_Job_ID","job-owned"),("Studio_Preview_URL","https://example.com/old.mp4"),
                       ("Scheduled_Post_Date","2000-01-01T00:00:00Z")):
        changed={"id":pending["id"],"fields":{**pending["fields"],name:value}}
        assert not reservation_only_render_candidate(changed), name


def test_story_render_admission_interleaves_independent_work_for_all_four_profiles():
    from studio_produce.shared_render import sort_outputs_for_shared_render

    for profile in ("Chicago", "LA", "NYC", "Miami"):
        specs = [
            ("main1", "Instagram", "Reel", "9", "canonical"),
            ("dependent", "Facebook", "Reel", "10", "sibling"),
            ("main2", "YouTube", "Short", "11", "solo"),
            ("main3", "TikTok", "Video Draft", "12", "solo"),
            ("story1", "Instagram", "Story", "13", "solo"),
            ("story2", "Facebook", "Story", "14", "solo"),
        ]
        rows = [_output(id=ident, Platform=platform, Studio_Output_Type=kind,
                        Output_ID=number, Content_Profile=[profile],
                        Render_Status="Waiting in Render Queue")
                for ident, platform, kind, number, _ in specs]
        plan = {ident: {"role": role} for ident, _, _, _, role in specs}
        plan["main1"]["sibling_ids"] = ["dependent"]
        plan["dependent"]["canonical_id"] = "main1"

        def order():
            return [r["id"] for r in sort_outputs_for_shared_render(rows[::-1], plan)]

        assert order() == ["main1", "story1", "main2", "story2", "main3", "dependent"]
        # The first completed main must not reset the Story to the back of
        # the queue on a subsequent producer tick.
        rows[0]["fields"].update(Render_Status="Rendered", Final_File_URL="https://example.com/main.mp4")
        assert order()[1] == "story1"
        # Existing exact renderer ownership, even with a stale queue label,
        # always precedes any new launch.
        rows[3]["fields"]["Remotion_Status_URL"] = "https://example.com/jobs/owned"
        assert order()[0] == "main3"
        assert order().index("main1") < order().index("dependent")


def test_story_only_and_main_only_admission_use_numeric_stable_order():
    from studio_produce.shared_render import sort_outputs_for_shared_render

    for kind in ("Story", "Reel"):
        rows = [_output(id="b", Studio_Output_Type=kind, Output_ID="10"),
                _output(id="a", Studio_Output_Type=kind, Output_ID="9")]
        assert [r["id"] for r in sort_outputs_for_shared_render(rows, {})] == ["a", "b"]


def test_youtube_seed_schedule_mirror_admits_only_independent_unapproved_render():
    from datetime import datetime, timedelta, timezone
    from unittest.mock import Mock
    from studio_produce.shared_render import reservation_only_render_candidate, propagate_render_result

    seed = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]')
    source = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel",
                     Render_Status="Rendered", Output_Status="Approved for Publishing",
                     Final_File_URL="https://example.com/complete.mp4", **common)
    pending = _output(id="recYT", Platform="YouTube", Studio_Output_Type="Short",
                      Render_Status="Waiting in Render Queue", Output_Status="In Production",
                      Do_Not_Publish=False, Scheduled_Post_Date=seed,
                      YouTube_Scheduled_Publish_At=seed, **common)
    assert reservation_only_render_candidate(pending)
    assert build_shared_render_plan([source, pending])["recYT"] == {
        "role": "solo", "canonical_id": "recYT", "sibling_ids": [], "reservation_only": True,
    }
    client = Mock()
    client.get_record.return_value = pending
    assert propagate_render_result(client, source, ["recYT"]) == []
    client.update_record.assert_not_called()
    for name, value in (
        ("Review_Status", "Approved"),
        ("Output_Status", "Approved for Publishing"),
        ("Auto_Publish_Enabled", True),
        ("Do_Not_Publish", True),
        ("Studio_Scheduled_At", seed),
        ("Production_Approved_At", seed),
        ("Platform_Post_ID", "post"),
        ("YouTube_Video_ID", "video"),
        ("YouTube_Upload_ID", "upload"),
        ("Platform_Publish_Response_JSON", '{"id":"existing"}'),
        ("Publish_Attempt_Count", 1),
        ("Remotion_Job_ID", "owned"),
        ("Remotion_Status_URL", "https://example.com/owned"),
        ("Final_File_URL", "https://example.com/existing.mp4"),
        ("Scheduled_Post_Date", ""),
        ("YouTube_Scheduled_Publish_At", "invalid"),
        ("YouTube_Scheduled_Publish_At", "2000-01-01T00:00:00Z"),
        ("Platform", "Facebook"),
        ("Studio_Output_Type", "Reel"),
    ):
        changed = {"id": pending["id"], "fields": {**pending["fields"], name: value}}
        assert not reservation_only_render_candidate(changed), name
    expired = "2000-01-01T00:00:00Z"
    changed = {"id": pending["id"], "fields": {**pending["fields"],
               "Scheduled_Post_Date": expired, "YouTube_Scheduled_Publish_At": expired}}
    assert not reservation_only_render_candidate(changed)


def test_4403_durable_owner_survives_shared_plan_rebuild_and_platform_preference():
    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]')
    ig = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", **common)
    fb = _output(id="recFB", Platform="Facebook", Studio_Output_Type="Reel", **common)
    tt = _output(id="recTT", Platform="TikTok", Studio_Output_Type="Video Draft",
                 Studio_R4_Render_Claim_4403={"state":"claimed","claim_id":"exact"}, **common)
    for status in ("Ready for Render", "Waiting in Render Queue", "Failed"):
        tt["fields"]["Render_Status"] = status
        plan = build_shared_render_plan([ig, fb, tt])
        assert plan["recTT"]["role"] == "canonical"
        assert plan["recIG"]["canonical_id"] == "recTT"
        assert plan["recFB"]["role"] == "sibling"
    tt["fields"].update(Render_Status="Rendered", Remotion_Job_ID="job-exact",
                        Final_File_URL="https://example.com/exact.mp4",
                        Studio_R4_Render_Claim_4403={"state":"settled","job_id":"job-exact"})
    assert build_shared_render_plan([ig, fb, tt])["recIG"]["canonical_id"] == "recTT"
    # Two historical active owners must each retain their provider identity.
    fb["fields"]["Studio_R4_Render_Claim_4403"] = {"state":"attached","claim_id":"other"}
    tt["fields"]["Studio_R4_Render_Claim_4403"] = {"state":"attached","claim_id":"exact"}
    tt["fields"]["Render_Status"] = "Rendering"
    plan = build_shared_render_plan([ig, fb, tt])
    assert plan["recTT"]["role"] == "solo"
    assert plan["recFB"]["role"] == "canonical"
    assert plan["recIG"]["canonical_id"] == "recFB"


def test_4403_selected_photo_pending_group_is_owner_before_provider_attachment():
    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]')
    ig = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", **common)
    fb = _output(id="recFB", Platform="Facebook", Studio_Output_Type="Reel",
                 Studio_Selected_Photo_Render_Claim={"state":"claimed","claim_id":"exact"},
                 Remotion_Props_JSON={"studio_selected_photo_admission_v1":{"claim_id":"exact","shared_group_key":"parent|composition|9:16"}},
                 **common)
    plan = build_shared_render_plan([ig, fb])
    assert plan["recFB"]["role"] == "canonical"
    assert plan["recIG"]["canonical_id"] == "recFB"


def test_4403_durable_shared_source_requires_fresh_receipt_and_matching_target():
    from unittest.mock import Mock
    from studio_produce.shared_render import propagate_render_result
    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]')
    source = _output(id="recFB", Platform="Facebook", Studio_Output_Type="Reel", **common,
        Render_Status="Rendered", Remotion_Job_ID="job-exact",
        Studio_R4_Render_Claim_4403={"state":"settled","job_id":"job-exact"},
        Final_File_URL="https://example.com/exact.mp4", Studio_Preview_URL="https://example.com/preview.mp4",
        Studio_Media_Contract_Receipt_JSON='{"version":1}')
    target = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", **common)
    client = Mock()
    client.get_record.side_effect = lambda _table, ident: source if ident == source["id"] else target
    for changes in ({"Do_Not_Publish":True}, {"Music_URL":"https://example.com/different.mp3"},
                    {"Studio_Review_Hold_ID":"operator"}):
        target["fields"].update(changes)
        assert propagate_render_result(client,source,[target["id"]]) == []
        for key in changes:
            del target["fields"][key]
    client.update_record.assert_not_called()


def test_4403_durable_share_never_falls_back_on_unverified_atomic_checkpoint(monkeypatch):
    from unittest.mock import Mock
    from studio_produce import shared_render
    from studio_produce import selected_photo_render
    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]')
    source = _output(id="recFB", Platform="Facebook", Studio_Output_Type="Reel", **common,
        Render_Status="Rendered", Remotion_Job_ID="job-exact",
        Studio_R4_Render_Claim_4403={"state":"settled","job_id":"job-exact"},
        Final_File_URL="https://example.com/exact.mp4", Studio_Preview_URL="https://example.com/preview.mp4",
        Studio_Media_Contract_Receipt_JSON='{"version":1}')
    target = _output(id="recIG", Platform="Instagram", Studio_Output_Type="Reel", **common)
    client = Mock()
    client.get_record.side_effect = lambda _table, ident: source if ident == source["id"] else target
    monkeypatch.setattr(selected_photo_render,"current_render_identity",lambda *a:None)
    commit=Mock(return_value=False)
    monkeypatch.setattr(shared_render,"_commit_durable_shared_render",commit)
    assert shared_render.propagate_render_result(client,source,[target["id"]]) == []
    commit.assert_called_once_with(client,source,target)
    client.update_record.assert_not_called()

def test_narration_repair_held_reels_do_not_wait_on_completed_tiktok():
    from copy import deepcopy
    from unittest.mock import Mock
    from studio_produce.shared_render import propagate_render_result

    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]',
                  Voiceover_URL="https://example.com/verified.mp3")
    source = _output(id="recggwvhfSKio0Hwc", Output_ID=11895, Platform="TikTok",
        Studio_Output_Type="Video Draft", Render_Status="Rendered",
        Output_Status="Ready for Review", Remotion_Job_ID="job-exact",
        Studio_R4_Render_Claim_4403={"state":"settled","job_id":"job-exact"},
        Final_File_URL="https://example.com/exact.mp4",
        Studio_Preview_URL="https://example.com/preview.mp4",
        Studio_Media_Contract_Receipt_JSON='{"version":1}', **common)
    hold = dict(Do_Not_Publish=True, Publish_Hold_Source="pipeline",
        Publish_Hold_Reason="Voiceover URL missing; repair before rendering.",
        Auto_Publish_Enabled=False, Publish_Status="Not Ready",
        Output_Status="In Production", Render_Status="Ready for Render")
    ig = _output(id="recW2VkcH90JzQfg3", Output_ID=11879, Platform="Instagram",
                 Studio_Output_Type="Reel", **hold, **common)
    fb = _output(id="recMOhu5hzfwlsEpa", Output_ID=11880, Platform="Facebook",
                 Studio_Output_Type="Reel", **hold, **common)
    rows = [source, ig, fb]
    before = deepcopy(rows)
    plan = build_shared_render_plan(rows)
    for row in rows:
        assert plan[row["id"]]["role"] == "solo"
        assert plan[row["id"]]["canonical_id"] == row["id"]
    assert rows == before
    client = Mock()
    by_id = {r["id"]: r for r in rows}
    client.get_record.side_effect = lambda _table, ident: by_id[ident]
    assert propagate_render_result(client, source, [ig["id"], fb["id"]]) == []
    client.update_record.assert_not_called()
    # Unheld equivalent outputs keep the existing sharing behavior.
    for row in (ig, fb):
        row["fields"].update(Do_Not_Publish=False, Publish_Hold_Source="",
                             Publish_Hold_Reason="")
    assert render_equivalence_key(ig) == render_equivalence_key(fb)
    assert render_equivalence_key(ig) is not None


def test_waiting_held_fanout_reel_uses_own_render_without_copying_a_settled_job():
    from copy import deepcopy
    from studio_produce.shared_render import _needs_independent_fanout_reel
    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/frame.jpg","durationFrames":900}]',
                  Voiceover_URL="https://example.com/original.mp3", Studio_Output_Type="Reel")
    target = _output(id="fb", Platform="Facebook", Output_Status="In Production", Render_Status="Waiting in Render Queue",
                     Do_Not_Publish=True, Auto_Publish_Enabled=False, Publish_Status="Not Ready", Publish_Hold_Source="pipeline",
                     Publish_Hold_Reason="Recovery fanout requires separate safety verification before publishing.", **common)
    for status in ("Approved for Publishing", "Published"):
        source = _output(id="ig", Platform="Instagram", Output_Status=status, Render_Status="Rendered",
                         Final_File_URL="https://example.com/file.mp4", Remotion_Job_ID="original",
                         Studio_R4_Render_Claim_4403={"state":"settled","job_id":"original"}, **common)
        before = deepcopy([source, target])
        plan = build_shared_render_plan([target, source])
        assert plan["fb"] == {"role":"solo", "canonical_id":"fb", "sibling_ids":[]}
        assert not plan["ig"]["sibling_ids"]
        assert [source, target] == before
        for change in ({"Publish_Hold_Source":"owner"}, {"Publish_Hold_Reason":"Music duration not verified"},
                       {"Review_Status":"Approved"}, {"Studio_Scheduled_At":"date"}, {"Auto_Publish_Enabled":True},
                       {"Platform_Post_ID":"post"}, {"Studio_R4_Render_Claim_4403":{"state":"claimed"}},
                       {"Remotion_Job_ID":"another"}, {"Studio_Preview_URL":"existing"}, {"Publish_Attempt_Count":1}):
            assert not _needs_independent_fanout_reel(_output(id="fb", **{**target["fields"], **change}), source)
        assert not _needs_independent_fanout_reel(target, _output(id="ig", **{**source["fields"],"Remotion_Job_ID":"changed"}))
        normal = _output(id="fb", **{**target["fields"],"Do_Not_Publish":False,"Publish_Hold_Source":"","Publish_Hold_Reason":""})
        assert build_shared_render_plan([source, normal])["fb"]["role"] == "sibling"

def test_recovery_fanout_tiktok_renders_independently_without_clearing_hold():
    from copy import deepcopy
    common = dict(Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
                  Render_Clip_List_JSON='[{"url":"https://example.com/still.jpg","durationFrames":90}]',
                  Voiceover_URL="https://example.com/verified.mp3",
                  Do_Not_Publish=True, Publish_Hold_Source="pipeline",
                  Publish_Hold_Reason="Recovery fanout requires separate safety verification before publishing.",
                  Auto_Publish_Enabled=False, Publish_Status="Not Ready")
    rows = [_output(id="rec11111111111111", Platform="Instagram", Studio_Output_Type="Reel",
                    Output_Status="Ready for Review", Render_Status="Rendered", **common),
            _output(id="rec22222222222222", Platform="TikTok", Studio_Output_Type="Video Draft",
                    Output_Status="In Production", Render_Status="Ready for Render", **common)]
    before = deepcopy(rows)
    plan = build_shared_render_plan(rows)
    for row in rows:
        assert plan[row["id"]]["role"] == "solo"
        assert plan[row["id"]]["canonical_id"] == row["id"]
    assert rows == before
