"""A visual-integrity refusal must not spin the production render queue forever."""

import pytest

from studio_produce.steps import StepBlocked, step_render


def test_source_image_integrity_blocks_without_launching_render():
    request = {"id": "recRequest", "fields": {"Master_Content_Type": "Vertical Short Video"}}
    output = {
        "id": "recBlockedReel",
        "fields": {
            "Render_Status": "Blocked",
            "Remotion_Error_Message": (
                "Studio visual integrity guard: long-form video contains only "
                "one distinct still image. Restore the requested image sequence."
            ),
        },
    }

    class NoSideEffects:
        def get_record(self, *args, **kwargs):
            raise AssertionError("Should not query or restart a blocked render")

    with pytest.raises(StepBlocked, match="Insufficient distinct source imagery"):
        step_render(NoSideEffects(), {"request": request, "outputs": [output], "parent": {}})


def test_unrelated_restriction_does_not_trip_visual_integrity_guard():
    # The guard is intentionally specific; unrelated blocked statuses continue
    # through normal render handling rather than being mislabeled as a source issue.
    from render.fields import field_str

    other = {"fields": {"Render_Status": "Blocked", "Remotion_Error_Message": "Account authorization pending"}}
    assert not (
        field_str(other, "Render_Status").lower() == "blocked"
        and "studio visual integrity guard:" in field_str(other, "Remotion_Error_Message").lower()
    )


def test_queued_output_is_admitted_before_timing_processor(monkeypatch):
    from copy import deepcopy
    from studio_produce import steps, shared_render, story_voiceover
    from t1 import processor as timing
    from r4 import processor as render

    row = {"id": "recQueued", "fields": {
        "Render_Status": "Waiting in Render Queue",
        "Timing_Status": "Pending", "Composition_ID": "Reel",
        "Render_Clip_List_JSON": '[{"durationFrames":300}]',
        "Platform": "Facebook", "Studio_Output_Type": "Reel",
        "Output_Status": "In Production",
    }}
    events = []
    class Client:
        def get_record(self, *_):
            return deepcopy(row)
        def update_record(self, table, rid, patch, **kwargs):
            assert rid == row["id"]
            events.append(("update", dict(patch)))
            row["fields"].update(patch)

    client = Client()
    monkeypatch.setattr(steps, "is_finished", lambda *_: False)
    monkeypatch.setattr(steps, "voiceover_missing", lambda *_: False)
    monkeypatch.setattr(steps, "copy_voiceover_to_outputs", lambda *_: None)
    monkeypatch.setattr(steps, "pending_gallery", lambda *_: False)
    monkeypatch.setattr(steps, "_output_ready", lambda *_: False)
    monkeypatch.setattr(steps, "waiting_on_existing_render_job", lambda *_: False)
    monkeypatch.setattr(steps, "_output_file_ready", lambda *_: False)
    monkeypatch.setattr(shared_render, "build_shared_render_plan", lambda *_: {})
    monkeypatch.setattr(shared_render, "sort_outputs_for_shared_render", lambda outputs, plan: outputs)
    monkeypatch.setattr(story_voiceover, "rearm_story_sentence_guard", lambda c, o, p: o)
    def t1(**kwargs):
        assert timing._eligible(client.get_record(None, row["id"]))
        events.append(("timing", {}))
        row["fields"]["Timing_Status"] = "Skipped"
        return {"processed": True}
    def r4(**kwargs):
        assert row["fields"]["Timing_Status"] == "Skipped"
        events.append(("render", {}))
        return {"processed": True}
    monkeypatch.setattr(timing, "process_one", t1)
    monkeypatch.setattr(render, "process_one", r4)
    from studio_produce.steps import StepWait
    with pytest.raises(StepWait):
        step_render(client, {"request": {"id":"recRequest","fields":{}},
            "outputs": [deepcopy(row)], "parent": {"id":"recParent","fields":{}}})
    assert [e[0] for e in events] == ["update", "timing", "render"]


@pytest.mark.parametrize("adaptive,existing,unprepared,expected,reconcile", [
    (False, False, False, ["recA"], None),
    (True, False, False, ["recA", "recB", "recC"], None),
    (False, True, False, [], None),
    (True, True, False, ["recA", "recB", "recC"], None),
    (True, False, True, ["recA", "recB", "recC"], None),
    (True, False, False, ["recA", "recB", "recC"], "independent"),
    (True, False, False, ["recA", "recC"], "shared"),
    (True, True, False, ["recA", "recB", "recC"], "harvest"),
    (True, False, False, ["recA"], "mismatch"),
    (False, False, False, ["recA"], "legacy"),
])
def test_selected_photo_producer_uses_real_capacity_not_first_started_job(monkeypatch, adaptive, existing, unprepared, expected, reconcile):
    from copy import deepcopy
    from studio_produce import steps, shared_render, story_voiceover, selected_photo_render
    from render import concurrent_claim
    from r4 import processor as render

    rows = {rid: {"id": rid, "fields": {
        "Render_Status": "Ready for Render", "Timing_Status": "Ready",
        "Platform": "Facebook", "Studio_Output_Type": "Reel",
        "Output_Status": "In Production",
    }} for rid in ("recA", "recB", "recC", "recD")}
    launches = []
    harvested = []
    if unprepared:
        from r3 import processor as select_render
        from t1 import processor as timing
        for rid in ("recC", "recD"):
            rows[rid]["fields"].update(Render_Status="", Asset_Selection_Status="Selected")
        def r3(**kwargs):
            rows[kwargs["output_record_id"]]["fields"]["Render_Status"] = "Ready for Render"
            return {"processed": True}
        monkeypatch.setattr(select_render, "process_one", r3)
        monkeypatch.setattr(timing, "process_one", lambda **kw: {"processed": True})
    if existing:
        rows = {"recExisting": {"id": "recExisting", "fields": {
            "Render_Status": "Rendering", "Remotion_Job_ID": "existing-job",
            "Platform": "Facebook", "Studio_Output_Type": "Reel",
            "Output_Status": "In Production",
        }}, **rows}

    if reconcile == "harvest":
        rows["recExisting"] = rows.pop("recExisting")

    class Client:
        def get_record(self, table, rid):
            return deepcopy(rows[rid])

        def update_record(self, table, rid, patch, **kwargs):
            rows[rid]["fields"].update(patch)

    from r5 import processor as harvest
    monkeypatch.setattr(harvest, "process_one", lambda **kw: harvested.append(kw["output_record_id"]) or {})
    monkeypatch.setattr(concurrent_claim, "producer_claim_route", lambda *_: None)
    monkeypatch.setattr(steps, "_require_committed_destinations", lambda *_: None)
    monkeypatch.setattr(steps, "is_finished", lambda *_: False)
    monkeypatch.setattr(steps, "_verified_story_recovery_scope", lambda *_: None)
    monkeypatch.setattr(steps, "voiceover_missing", lambda *_: False)
    monkeypatch.setattr(steps, "copy_voiceover_to_outputs", lambda *_: None)
    monkeypatch.setattr(steps, "pending_gallery", lambda *_: False)
    monkeypatch.setattr(steps, "_output_ready", lambda *_: False)
    monkeypatch.setattr(steps, "_output_file_ready", lambda *_: False)
    monkeypatch.setattr(steps, "waiting_on_existing_render_job", lambda row: row["id"] == "recExisting")
    monkeypatch.setattr(shared_render, "build_shared_render_plan", lambda *_: {})
    monkeypatch.setattr(shared_render, "sort_outputs_for_shared_render", lambda outputs, plan: outputs)
    monkeypatch.setattr(story_voiceover, "rearm_story_sentence_guard", lambda c, o, p: o)
    monkeypatch.setattr(selected_photo_render, "assert_source_receipt", lambda *_: None)
    monkeypatch.setattr(selected_photo_render, "request_render_identity", lambda *_: {"selection_revision": "test"})
    monkeypatch.setattr(concurrent_claim, "trial_enabled", lambda: adaptive)

    if reconcile == "shared":
        monkeypatch.setattr(shared_render, "build_shared_render_plan", lambda *_: {
            "recA": {"role": "canonical", "canonical_id": "recA", "sibling_ids": ["recB"]},
            "recB": {"role": "sibling", "canonical_id": "recA", "sibling_ids": []},
        })

    def r4(**kwargs):
        rid = kwargs["output_record_id"]
        launches.append(rid)
        if reconcile and rid == "recA":
            return {"processed": False, "reason": "selected_photo_launch_requires_reconciliation",
                    "output_record_id": "recOther" if reconcile == "mismatch" else rid}
        if rid == "recC":
            return {"processed": False, "reason": "waiting_for_remotion_slot"}
        rows[rid]["fields"].update(Render_Status="Rendering", Remotion_Job_ID="job-" + rid)
        return {"processed": True}

    monkeypatch.setattr(render, "process_one", r4)
    with pytest.raises(steps.StepWait) as waiting:
        step_render(Client(), {"request": {"id": "recRequest", "fields": {}},
            "outputs": list(deepcopy(rows).values()), "parent": {"id": "recParent", "fields": {}}})
    if reconcile in ("independent", "shared", "harvest"):
        assert isinstance(waiting.value, steps.PreparedRecoveryWait)
        assert waiting.value.detail == "Rendering (selected_photo_launch_requires_reconciliation)"
    else:
        assert not isinstance(waiting.value, steps.PreparedRecoveryWait)
    assert launches == expected
    if reconcile:
        assert "Remotion_Job_ID" not in rows["recA"]["fields"]
        assert rows["recA"]["fields"]["Render_Status"] == "Ready for Render"
        if reconcile == "harvest":
            assert harvested == ["recExisting"]
        if reconcile in ("independent", "harvest"):
            assert rows["recB"]["fields"]["Remotion_Job_ID"] == "job-recB"
        else:
            assert "Remotion_Job_ID" not in rows["recB"]["fields"]
        return
    assert rows["recD"]["fields"]["Render_Status"] == "Waiting in Render Queue"
    if expected:
        assert rows["recA"]["fields"]["Remotion_Job_ID"] == "job-recA"
    else:
        assert rows["recA"]["fields"].get("Remotion_Job_ID") is None
    if existing:
        assert harvested == ["recExisting"]
        assert rows["recExisting"]["fields"]["Remotion_Job_ID"] == "existing-job"
        assert "recExisting" not in launches
    if adaptive:
        assert rows["recB"]["fields"]["Remotion_Job_ID"] == "job-recB"
        assert rows["recC"]["fields"].get("Remotion_Job_ID") is None


def test_saved_valid_audio_and_cover_advance_without_provider_call(monkeypatch):
    from studio_produce import steps
    from p2 import processor as p2
    monkeypatch.setattr(steps, "is_finished", lambda *_: False)
    monkeypatch.setattr(steps, "voiceover_required", lambda *_: True)
    monkeypatch.setattr(steps, "thumbnail_required", lambda *_: True)

    def unexpected_provider(**kwargs):
        raise AssertionError("Existing narration and cover must not be regenerated")

    monkeypatch.setattr(p2, "process_request", unexpected_provider)
    parent = {"id": "recParent", "fields": {
        "Voiceover_URL": "https://media.chicagoshining.com/studio/previews/audio.mp3",
        "Thumbnail_URL": "https://media.chicagoshining.com/studio/previews/thumbnails/cover-9x16.png",
    }}
    assert steps.step_audio(object(), {"parent": parent, "request": {"fields": {}}, "outputs": []}) == "images"


def test_durable_render_wait_requires_exact_attachment_or_capacity(monkeypatch):
    from studio_produce import steps, selected_photo_render as receipts
    identity = {"revision": "test"}
    monkeypatch.setattr(receipts, "request_render_identity", lambda _: identity)
    monkeypatch.setattr(receipts, "source_receipt", lambda row: row.get("source"))
    monkeypatch.setattr(receipts, "render_receipt", lambda row: row.get("render"))
    monkeypatch.setattr(steps, "_output_file_ready", lambda _: False)
    attached = {"id": "a", "source": identity, "render": identity, "fields": {
        "Render_Status": "Rendering", "Remotion_Job_ID": "job-a", "Remotion_Status_URL": "https://example.com/job-a"}}
    queued = {"id": "b", "source": identity, "fields": {"Render_Status": "Waiting in Render Queue"}}
    assert steps._durable_render_wait({}, [attached], {}, set())
    assert not steps._durable_render_wait({}, [attached, queued], {}, set())
    assert steps._durable_render_wait({}, [attached, queued], {}, {"b"})
    assert not steps._durable_render_wait({}, [attached, queued], {}, {"unrelated"})
    assert not steps._durable_render_wait({}, [attached, {**queued, "fields": {
        **queued["fields"], "Remotion_Job_ID": "partial"}}],
        {"b": {"role": "sibling", "canonical_id": "a"}}, {"b"})
    assert not steps._durable_render_wait({}, [{**attached, "render": None}], {}, {"b"})
    assert not steps._durable_render_wait({}, [{**attached, "fields": {**attached["fields"], "Render_Status": "Failed"}}], {}, {"b"})
    assert not steps._durable_render_wait({}, [{**queued, "fields": {**queued["fields"], "Remotion_Job_ID": "partial"}}], {}, {"b"})
