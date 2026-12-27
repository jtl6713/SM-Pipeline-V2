"""A sibling whose share is refused renders itself instead of waiting forever."""
from unittest.mock import Mock
import pytest
from studio_produce import shared_render, steps
from studio_produce.shared_render import can_render_alone

COMMON = dict(Content_Item=["recParent"], Aspect_Ratio="9:16", Composition_ID="ChicagoShiningPhotoSequence",
              Render_Clip_List_JSON='[{"url":"https://example.com/a.jpg","durationFrames":900}]',
              Voiceover_URL="https://example.com/original.mp3", Render_Total_Frames=900,
              Asset_Selection_Status="Selected", Output_Caption="Caption")


def rows(**change):
    done = {"id": "recIG", "fields": {**COMMON, "Platform": "Instagram", "Studio_Output_Type": "Reel",
            "Output_ID": 1, "Output_Status": "Published", "Render_Status": "Rendered", "Review_Status": "Approved",
            "Final_File_URL": "https://example.com/f.mp4", "Studio_Preview_URL": "https://example.com/p.mp4"}}
    left = {"id": "recFB", "fields": {**COMMON, "Platform": "Facebook", "Studio_Output_Type": "Reel",
            "Output_ID": 2, "Output_Status": "In Production", "Render_Status": "Ready for Render",
            "Publish_Status": "Not Ready", "Do_Not_Publish": False, **change}}
    return done, left


def run(monkeypatch, left_change=None, finished_elsewhere=False):
    from r4 import processor as r4
    from t1 import processor as t1
    done, left = rows(**(left_change or {}))
    table = {row["id"]: row for row in (done, left)}
    client = Mock()
    client.get_record.side_effect = lambda _, rid: table[rid]
    plan = {"recIG": {"role": "canonical", "canonical_id": "recIG", "sibling_ids": ["recFB"]},
            "recFB": {"role": "sibling", "canonical_id": "recIG", "sibling_ids": []}}
    monkeypatch.setattr(shared_render, "build_shared_render_plan", lambda _rows: plan)

    def refuse(_client, _source, _ids):
        if finished_elsewhere:
            left["fields"].update(Render_Status="Rendered", Output_Status="Ready for Review",
                                  Final_File_URL="https://example.com/x.mp4", Studio_Preview_URL="https://example.com/x")
        return []
    monkeypatch.setattr(shared_render, "propagate_render_result", refuse)
    for name in ("_require_committed_destinations", "_prepare_pending_ai_review_copy", "copy_voiceover_to_outputs"):
        monkeypatch.setattr(steps, name, lambda *a, **k: None)
    monkeypatch.setattr("studio_produce.selected_photo_render.assert_source_receipt", lambda *a, **k: None)
    monkeypatch.setattr(steps, "is_finished", lambda _ctx: False)
    render = Mock(return_value={"processed": True})
    monkeypatch.setattr(r4, "process_one", render)
    monkeypatch.setattr(t1, "process_one", Mock(return_value={"processed": True}))
    request = {"id": "recReq", "fields": {}}
    ctx = {"request": request, "job": {"job_id": "spj-x", "step": "render"},
           "parent": {"id": "recParent", "fields": {"Voiceover_URL": COMMON["Voiceover_URL"]}}, "outputs": [done, left]}
    try:
        steps.step_render(client, ctx)
    except steps.StepWait:
        pass
    except RuntimeError as exc:
        # A complete family moves on to cover art, which has no provider here.
        assert finished_elsewhere and "image provider" in str(exc)
    return [call.kwargs["output_record_id"] for call in render.call_args_list]


def test_refused_share_renders_once_by_itself(monkeypatch):
    assert run(monkeypatch) == ["recFB"]


def test_share_that_landed_is_not_rendered_again(monkeypatch):
    assert run(monkeypatch, finished_elsewhere=True) == []


def test_held_sibling_still_waits(monkeypatch):
    assert run(monkeypatch, {"Do_Not_Publish": True, "Publish_Hold_Reason": "Owner hold"}) == []


def test_expired_tentative_date_does_not_block_rendering():
    assert can_render_alone(rows(Scheduled_Post_Date="2026-12-24T13:30:00Z",
                                 YouTube_Scheduled_Publish_At="2026-12-24T13:30:00Z")[1])


@pytest.mark.parametrize("change", [
    {"Do_Not_Publish": True}, {"Publish_Hold_Reason": "Owner"}, {"Review_Status": "Approved"},
    {"Output_Status": "Approved for Publishing"}, {"Render_Status": "Blocked"}, {"Render_Status": "Rendered"},
    {"Remotion_Job_ID": "job"}, {"Final_File_URL": "x"}, {"Studio_Preview_URL": "x"}, {"Auto_Publish_Enabled": True},
    {"Publish_Status": "Published"}, {"Platform_Post_ID": "p"}, {"Platform_Post_URL": "u"}, {"YouTube_Video_ID": "v"},
    {"Publish_Started_At": "t"}, {"Publish_Attempt_Count": 1}, {"Studio_Scheduled_At": "t"},
    {"Production_Approved_At": "t"}, {"Studio_R4_Render_Claim_4403": {"state": "claimed"}},
    {"Studio_Selected_Photo_Render_Claim": {"state": "claimed"}}])
def test_anything_owned_approved_held_or_sent_is_left_alone(change):
    assert not can_render_alone(rows(**change)[1])
