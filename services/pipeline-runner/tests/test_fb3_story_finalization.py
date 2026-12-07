from copy import deepcopy
from datetime import datetime, timezone

import pytest

from fb.story_finalize import finalize_saved_story, story_finalization_patch


NOW = datetime(2026, 12, 7, 5, 15, tzinfo=timezone.utc)
STAMP = "2026-12-07T02:03:00+00:00"
RID = "recvf7nObMsBvYLkW"
POST = "18006559974012077"
CONTAINER = "17914135740575604"


def fixture(platform):
    bag = {
        "Platform_Post_ID": POST,
        "Platform_Media_ID": POST if platform == "Instagram" else "4269254800044393",
        "Publish_Error_Stage": "FB3_FINALIZE",
        "Publish_Error_Message": "unsupported permalink field",
        "Output_Notes": "origin=az-finished-video; ez-input=finished-video; az-publish-mode=immediate",
    }
    if platform == "Instagram":
        bag.update(
            IG_Story_Post_ID=POST, IG_Story_Container_ID=CONTAINER,
            IG_Story_Status="Published", IG_Story_Published_At=STAMP,
            IG_Story_Response_JSON=(
                f"IG Story publish response\nContainer ID: {CONTAINER}\n"
                f"Published Story ID: {POST}\nPublish response: {{'id': '{POST}'}}"
            ),
        )
    return {
        "id": "f93fe065-fb5b-4400-9736-480c9620d58b",
        "airtable_record_id": RID, "platform": platform,
        "platform_output_type": platform + " Story",
        "output_status": "Published", "publish_status": "Publishing",
        "fb_publish_status": "Published Pending Finalize", "published_at": STAMP,
        "platform_post_url": None, "review_status": "Approved",
        "do_not_publish": False, "test_run_id": None, "publish_hold_reason": None,
        "publish_hold_set_at": None, "updated_at": STAMP,
        "error_messages": bag, "publish_retry_eligible": True,
        "publish_next_retry_at": STAMP,
        "content_profile_id": "profile", "content_item_id": "content",
    }


@pytest.mark.parametrize("platform", ["Instagram", "Facebook"])
def test_exact_receipt_status_only_no_permalink(platform):
    row = fixture(platform)
    original = deepcopy(row)
    calls = []

    def rest(settings, path, method, body=None, **kwargs):
        calls.append(method)
        if method == "PATCH":
            assert "updated_at=eq." in path
            assert "error_messages=eq." in path
            assert "published_at=eq." in path
            assert kwargs["prefer"] == "return=representation"
            assert "platform_post_url" not in body
            assert "published_at" not in body
            assert "output_status" not in body
            assert body["error_messages"]["Platform_Post_ID"] == POST
            assert body["error_messages"]["Platform_Media_ID"] == original["error_messages"]["Platform_Media_ID"]
            row.update(body)
            return [{"id": row["id"]}]
        assert method == "GET"
        return [deepcopy(row)]

    result = finalize_saved_story({}, RID, rest=rest, now=NOW)
    assert result["processed"] and result["story_receipt_finalized"]
    assert result["provider_writes"] == 0
    assert calls == ["GET", "PATCH", "GET"]
    assert row["publish_status"] == "Published"
    assert row["fb_publish_status"] == ("Published" if platform == "Facebook" else None)
    assert row["published_at"] == STAMP and row["platform_post_url"] is None
    assert row["publish_retry_eligible"] is False
    assert row["publish_next_retry_at"] is None
    assert row["error_messages"]["Output_Notes"] == original["error_messages"]["Output_Notes"]
    assert story_finalization_patch(row, NOW) is None


def test_no_write_without_proof_or_on_conflicting_ids():
    for platform, key, value, nested in [
        ("Facebook", "published_at", None, False),
        ("Facebook", "Platform_Post_ID", "", True),
        ("Facebook", "Platform_Media_ID", POST, True),
        ("Facebook", "do_not_publish", True, False),
        ("Facebook", "Publish_Locked_By", "FB3", True),
        ("Facebook", "publish_hold_reason", "hold", False),
        ("Instagram", "IG_Story_Post_ID", "123456789", True),
        ("Instagram", "IG_Story_Response_JSON", "container only", True),
        ("Instagram", "IG_Story_Status", "Publishing", True),
        ("Instagram", "platform_output_type", "Instagram Reel", False),
        ("Instagram", "Publish_Error_Stage", "OTHER", True),
    ]:
        row = fixture(platform)
        (row["error_messages"] if nested else row)[key] = value
        assert story_finalization_patch(row, NOW) is None


def test_cas_miss_does_not_retry_or_claim_published():
    row = fixture("Facebook")
    calls = []

    def rest(settings, path, method, body=None, **kwargs):
        calls.append(method)
        return [row] if method == "GET" else []

    assert finalize_saved_story({}, RID, rest=rest, now=NOW)["reason"] == "story_state_changed"
    assert calls == ["GET", "PATCH"]


@pytest.mark.parametrize("platform", ["Instagram", "Facebook"])
def test_fb3_process_routes_story_before_graph(monkeypatch, platform):
    from fb import fb3
    calls = []

    class FakeClient:
        def get_record(self, table, record_id):
            return {"id": record_id, "fields": {"Platform": platform, "Platform_Output_Type": platform + " Story", "Format": "Story"}}

    monkeypatch.setattr(fb3, "AirtableClient", FakeClient)
    monkeypatch.setattr(fb3, "load_settings", lambda: {})
    monkeypatch.setattr(fb3, "finalize_saved_story", lambda settings, record_id, **kw: calls.append(record_id) or {"processed": True, "story_receipt_finalized": True})
    monkeypatch.setattr(fb3, "FacebookPhotoClient", lambda **kw: pytest.fail("Story must not call Page-post Graph finalizer"))
    result = fb3.process_request(output_record_id=RID)
    assert result["story_receipt_finalized"]
    assert calls == [RID]
