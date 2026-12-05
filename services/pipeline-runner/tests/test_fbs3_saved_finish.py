"""Hermetic #11011 regression. No real database, credentials or provider writes."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from fbs3 import saved_finish as sf

NOW = datetime(2026, 12, 5, 22, 0, tzinfo=timezone.utc)
RID = "recABCDEFGHIJKLMN"
VID = "1195650126128785"
PROFILE = "63c2e81b-0cd1-423d-a033-11366e69bdee"


def pending():
    return {"id": VID, "permalink_url": "/reel/" + VID, "status": {
        "video_status": "upload_complete", "uploading_phase": {"status": "complete"},
        "processing_phase": {"status": "not_started"}, "publishing_phase": {"status": "not_started"}}}


def complete():
    result = pending()
    result["status"]["video_status"] = "ready"
    result["status"]["processing_phase"]["status"] = "complete"
    result["status"]["publishing_phase"]["status"] = "complete"
    return result


@pytest.fixture
def harness(monkeypatch):
    due = (NOW - timedelta(hours=1)).isoformat()
    row = {"airtable_record_id": RID, "output_number": 123, "content_profile_id": PROFILE,
           "platform": "Facebook", "platform_output_type": "Facebook Reel",
           "output_status": "Approved for Publishing", "review_status": "Approved", "render_status": "Rendered",
           "publish_status": "Failed", "publish_method": "Automated", "auto_publish_enabled": True,
           "do_not_publish": False, "publish_retry_eligible": True, "publish_next_retry_at": due,
           "scheduled_post_date": due, "studio_scheduled_at": due, "updated_at": due,
           "publish_asset_url": "https://media.chicagoshining.com/publish/reel.mp4",
           "output_title": "", "output_caption": "Washington Square Arch " + "history " * 60,
           "output_hashtags": "#NYC", "error_messages": {
               "FB_Slideshow_Meta_Video_ID": VID, "FB_Slideshow_Status": "Retry Pending",
               "Publish_Error_Stage": "FBS3_FINISH", "Publish_Error_Message": "original failure",
               "FB_Slideshow_Attempt_Count": 1, "Publish_Attempt_Count": 1, "Studio_Publish_Dispatch_Count": 1,
               "FB_Slideshow_Response_JSON": "{'error': {'code': 100, 'error_subcode': 1363143}}",
               "SM_Factory_Supabase_Approval_Receipt": {"authority": "supabase", "scheduled": True,
                   "published": False, "output_record_id": RID, "output_number": 123,
                   "scheduled_for": due, "profile_record_id": "recPROFILE1234567", "request_id": "approval-1"},
               "unrelated": "preserved"}}
    store = {"row": row, "writes": [], "conflict": False}
    graph = Mock()
    graph.finish.return_value = {"success": True}
    graph.video_status.return_value = (200, pending())
    def rest(settings, path, method, body=None, **kwargs):
        if method == "GET":
            assert path.startswith("platform_outputs?airtable_record_id=eq." + RID)
            return [deepcopy(store["row"])]
        assert method == "PATCH" and path.startswith("platform_outputs?airtable_record_id=eq." + RID)
        assert "&updated_at=eq." in path and "&do_not_publish=eq.false" in path
        assert "&error_messages-%3E%3EFB_Slideshow_Meta_Video_ID=eq." + VID in path
        if store["conflict"]:
            return []
        store["writes"].append(deepcopy(body))
        store["row"].update(deepcopy(body))
        return [deepcopy(store["row"])]
    monkeypatch.setattr(sf, "_rest", rest)
    monkeypatch.setattr(sf, "_graph", lambda *_: graph)
    monkeypatch.setattr(sf, "_now", lambda: NOW)
    client = SimpleNamespace(_settings={"supabase_url": "https://test.invalid", "supabase_service_role_key": "fixture"})
    return client, store, graph


def test_original_uploaded_permalink_not_published():
    assert sf.pending_finish(pending(), VID)
    assert not sf.published(pending(), VID)
    assert sf.published(complete(), VID)
    assert not sf.published(complete(), "different")
    assert not sf.pending_finish({"id": VID, "status": "unknown"}, VID)


def test_finish_only_and_verified_finalization(harness):
    client, store, graph = harness
    result = sf.process_saved_finish(client, RID)
    assert result["needs_poll"]
    graph.finish.assert_called_once()
    args = graph.finish.call_args.kwargs
    assert args["video_id"] == VID
    assert len(args["title"].encode("utf-8")) <= 80
    assert args["description"].startswith(store["row"]["output_caption"].strip())
    graph.start_session.assert_not_called()
    graph.upload_mp4.assert_not_called()
    graph.download_mp4.assert_not_called()
    assert store["row"]["error_messages"][sf.MARKER]["state"] == "finish_attempted_no_replay"
    assert store["row"]["error_messages"]["unrelated"] == "preserved"
    assert not store["row"]["publish_retry_eligible"]
    assert not sf.process_saved_finish(client, RID)["processed"]
    graph.finish.assert_called_once()
    graph.video_status.return_value = (200, complete())
    assert sf.poll_saved_finish(client, RID)["permalink"].endswith(VID + "/")
    assert store["row"]["publish_status"] == "Published"
    assert store["row"]["error_messages"]["FB_Slideshow_Attempt_Count"] == 2
    graph.finish.assert_called_once()


@pytest.mark.parametrize("change", [{"do_not_publish": True}, {"auto_publish_enabled": False},
    {"publish_hold_set_at": NOW.isoformat()}, {"review_status": "Changes Requested"},
    {"publish_retry_eligible": False}, {"publish_next_retry_at": (NOW + timedelta(days=1)).isoformat()},
    {"test_run_id": "test"}, {"platform_output_type": "Facebook Story"}])
def test_denied_before_any_provider_or_write(harness, change):
    client, store, graph = harness
    store["row"].update(change)
    assert not sf.process_saved_finish(client, RID)["processed"]
    assert not store["writes"]
    assert not graph.mock_calls


def test_claim_race_no_finish(harness):
    client, store, graph = harness
    store["conflict"] = True
    assert not sf.process_saved_finish(client, RID)["processed"]
    graph.finish.assert_not_called()


def test_dry_run_no_provider_or_writes(harness):
    client, store, graph = harness
    assert sf.process_saved_finish(client, RID, dry_run=True)["dry_run"]
    assert not graph.mock_calls
    assert not store["writes"]


def test_uncertain_finish_never_replayed(harness, monkeypatch):
    client, store, graph = harness
    graph.finish.side_effect = TimeoutError()
    assert sf.process_saved_finish(client, RID)["needs_poll"]
    assert not sf.process_saved_finish(client, RID)["processed"]
    for i in range(sf.MAX_CHECKS):
        monkeypatch.setattr(sf, "_now", lambda i=i: NOW + timedelta(minutes=3 * i))
        sf.poll_saved_finish(client, RID)
    graph.finish.assert_called_once()
    assert store["row"]["publish_status"] == "Failed"
    assert not store["row"]["publish_retry_eligible"]
    assert store["row"]["error_messages"][sf.MARKER]["state"] == "needs_review_no_replay"


def test_already_published_is_reconciled_not_replayed(harness):
    client, store, graph = harness
    graph.video_status.return_value = (200, complete())
    assert sf.process_saved_finish(client, RID)["permalink"].endswith(VID + "/")
    graph.finish.assert_not_called()
    assert store["row"]["publish_status"] == "Published"


def test_missing_owner_evidence_bounded_without_finish(harness, monkeypatch):
    client, store, graph = harness
    monkeypatch.setattr(sf, "_graph", Mock(side_effect=ValueError("unknown owner")))
    for i in range(3):
        monkeypatch.setattr(sf, "_now", lambda i=i: NOW + timedelta(minutes=6 * i))
        sf.process_saved_finish(client, RID)
    assert store["row"]["error_messages"][sf.MARKER]["state"] == "needs_review_no_replay"
    assert not store["row"]["publish_retry_eligible"]
    graph.finish.assert_not_called()


def test_unknown_failure_not_auto_finished(harness):
    client, store, graph = harness
    store["row"]["error_messages"]["FB_Slideshow_Response_JSON"] = '{"error":{"code":100,"error_subcode":1}}'
    assert not sf.process_saved_finish(client, RID)["processed"]
    graph.finish.assert_not_called()
    assert store["row"]["publish_status"] == "Failed"
    assert not store["row"]["publish_retry_eligible"]
