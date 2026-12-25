"""TikTok's "too many unposted drafts" refusal must not use up a post's tries."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ttd import ttd1
from ttd.eligibility import ttd1_eligibility_reason

RECORD = "recABCDEFGHIJKLMN"
REFUSAL = {"ok": False, "error": "TikTok video draft failed [spam_risk_too_many_pending_share]"}


class Client:
    def __init__(self):
        self.fields = {"Platform": "TikTok", "Auto_Publish_Enabled": True, "TikTok_Draft_Status": "Ready for Delivery",
                       "Publish_Attempt_Count": 1, "Output_Notes": "kept"}

    def update_record(self, _table, _record_id, fields):
        self.fields.update(fields)

    def record(self):
        return {"id": RECORD, "fields": dict(self.fields)}


def fail(client, *, status=400, body=REFUSAL, capacity=True):
    attempt = client.fields["Publish_Attempt_Count"] + 1  # process_request counts the try first
    client.fields["Publish_Attempt_Count"] = attempt
    ttd1._init_failure(client, client.record(), RECORD, {}, status_code=status, body=body,
                       stage="TTD_CAPACITY" if capacity else "TTD1_VIDEO_INIT", message="m", capacity=capacity, attempt=attempt)


def test_waits_for_room_for_as_long_as_it_takes():
    client = Client()
    for _ in range(48):
        fail(client)
        assert client.fields["TikTok_Draft_Status"] == "Retry Pending"
        assert client.fields["Publish_Retry_Eligible"] is True
        assert ttd1_eligibility_reason(client.record()) == "tiktok_retry_backoff"
        client.fields["Publish_Next_Retry_At"] = None
        assert ttd1_eligibility_reason(client.record()) is None
    assert client.fields["Publish_Attempt_Count"] == 1
    assert client.fields["Output_Notes"] == "kept"


def test_count_never_reaches_zero():
    client = Client()
    client.fields["Publish_Attempt_Count"] = 0
    fail(client)
    assert client.fields["Publish_Attempt_Count"] == 1


@pytest.mark.parametrize("body,capacity", [({"error": "invalid_param"}, False), ({"error": "review pending"}, True)])
def test_other_failures_still_stop_after_five(body, capacity):
    client = Client()
    for _ in range(4):
        fail(client, body=body, capacity=capacity)
    client.fields["Publish_Next_Retry_At"] = None
    assert ttd1_eligibility_reason(client.record()) == "tiktok_draft_retry_limit_reached"


def test_server_error_with_the_same_words_is_never_retried():
    client = Client()
    fail(client, status=502)
    assert client.fields["TikTok_Draft_Status"] == "Manual Fallback"
    assert client.fields["Publish_Retry_Eligible"] is False
