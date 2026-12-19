"""Regression: TikTok handoff claims must prevent duplicate Gmail side effects."""
from unittest.mock import Mock
from ttd import ttd3


def _output():
    return {"id": "recABCDEFGHIJKLMN", "fields": {
        "Platform": "TikTok",
        "Output_ID": 1234,
        "Output_Title": "Lakefront Trail Explained",
        "TikTok_Draft_Type": "Video",
        "TikTok_Draft_Publish_ID": "pub-123",
        "TikTok_Draft_Delivered_At": "2026-11-14T00:00:00Z",
        "TikTok_Draft_Status": "Delivered to Inbox",
        "Manual_Completion_Status": "Manual Required",
        "TikTok_Manual_Completion_URL": "https://example.org/complete",
    }}


def test_claim_replay_never_sends(monkeypatch):
    client = Mock()
    client._settings = {"supabase_url": "https://db.example", "supabase_service_role_key": "key", "pipeline_runner_shared_secret": "unit-test-secret"}
    client.get_record.return_value = _output()
    monkeypatch.setattr(ttd3, "AirtableClient", lambda: client)
    monkeypatch.setattr(ttd3, "ttd3_eligibility_reason", lambda output: None)
    monkeypatch.setattr(ttd3, "PipelineSettings", lambda client: Mock(get=lambda key: "https://example.org/hooks/ttd4" if key == "TTD4_WEBHOOK_URL" else None))
    monkeypatch.setattr(ttd3, "_rest", lambda *args, **kwargs: False)
    sender = Mock()
    monkeypatch.setattr(ttd3, "GmailClient", lambda: sender)
    result = ttd3.process_request(output_record_id="recABCDEFGHIJKLMN")
    assert result["reason"] == "email_claim_already_exists"
    sender.send_text.assert_not_called()
    client.update_record.assert_not_called()


def test_claim_backend_failure_fails_closed(monkeypatch):
    client = Mock()
    client._settings = {"supabase_url": "https://db.example", "supabase_service_role_key": "key", "pipeline_runner_shared_secret": "unit-test-secret"}
    client.get_record.return_value = _output()
    monkeypatch.setattr(ttd3, "AirtableClient", lambda: client)
    monkeypatch.setattr(ttd3, "ttd3_eligibility_reason", lambda output: None)
    monkeypatch.setattr(ttd3, "PipelineSettings", lambda client: Mock(get=lambda key: "https://example.org/hooks/ttd4" if key == "TTD4_WEBHOOK_URL" else None))
    def fail(*args, **kwargs):
        raise RuntimeError("database unavailable")
    monkeypatch.setattr(ttd3, "_rest", fail)
    sender = Mock()
    monkeypatch.setattr(ttd3, "GmailClient", lambda: sender)
    result = ttd3.process_request(output_record_id="recABCDEFGHIJKLMN")
    assert result["reason"] == "email_claim_failed"
    sender.send_text.assert_not_called()


def _setup_handoff(monkeypatch):
    from ap0 import public_cover
    client = Mock()
    client._settings = {"supabase_url": "https://db.example", "supabase_service_role_key": "key",
                        "pipeline_runner_shared_secret": "unit-test-secret"}
    output = _output()
    output["fields"].update({"Publish_Status": "Ready to Publish",
        "TikTok_Draft_Status": "Draft Delivered — Manual Action Required",
        "Manual_Completion_Status": "Required"})
    client.get_record.return_value = output
    monkeypatch.setattr(ttd3, "AirtableClient", lambda: client)
    monkeypatch.setattr(ttd3, "ttd3_eligibility_reason", lambda output: None)
    monkeypatch.setattr(ttd3, "PipelineSettings", lambda client: Mock(get=lambda key:
        "https://example.org/hooks/ttd4" if key == "TTD4_WEBHOOK_URL" else None))
    monkeypatch.setattr(ttd3, "resolve_publish_location", lambda *a, **kw: None)
    monkeypatch.setattr(ttd3, "profile_display_name", lambda *a, **kw: "Synthetic")
    monkeypatch.setattr(ttd3, "handoff_email_subject", lambda *a, **kw: "Test")
    monkeypatch.setattr(ttd3, "handoff_email_text", lambda *a, **kw: "Test body")
    monkeypatch.setattr(ttd3, "is_az_finished_video", lambda *a, **kw: False)
    monkeypatch.setattr(public_cover, "ensure_public_cover_url", lambda *a, **kw: None)
    sender = Mock()
    monkeypatch.setattr(ttd3, "GmailClient", lambda: sender)
    return client, sender


def test_exact_prepare_and_accepted_receipt_no_generic_update(monkeypatch):
    client, sender = _setup_handoff(monkeypatch)
    sender.send_text.return_value = {"id": "gmail-test"}
    calls = []
    def rest(settings, route, method, payload, **kwargs):
        calls.append((route, method, payload, kwargs))
        return True if len(calls) == 1 else {"committed": True}
    monkeypatch.setattr(ttd3, "_rest", rest)
    result = ttd3.process_request(output_record_id="recABCDEFGHIJKLMN")
    assert result["email_sent"] is True
    assert [c[0] for c in calls] == ["rpc/studio_prepare_ttd3_handoff_5098", "rpc/studio_commit_ttd3_handoff_5098"]
    assert all(c[1] == "POST" and c[3]["prefer"] == "return=representation" for c in calls)
    assert all(calls[1][2][k] == v for k, v in calls[0][2].items())
    assert calls[1][2]["p_gmail_id"] == "gmail-test" and calls[1][2]["p_success"] is True
    assert "p_note" in calls[1][2] and "Output_Notes" not in calls[1][2]
    sender.send_text.assert_called_once()
    client.update_record.assert_not_called()


def test_ambiguous_provider_failure_committed_without_replay(monkeypatch):
    client, sender = _setup_handoff(monkeypatch)
    sender.send_text.side_effect = TimeoutError("unknown send outcome")
    calls = []
    def rest(settings, route, method, payload, **kwargs):
        calls.append(payload)
        return True if len(calls) == 1 else {"committed": True}
    monkeypatch.setattr(ttd3, "_rest", rest)
    result = ttd3.process_request(output_record_id="recABCDEFGHIJKLMN")
    assert result["manual_reconciliation_required"] and not result["retry"]
    assert len(calls) == 2 and calls[1]["p_success"] is False and calls[1]["p_retry_at"]
    sender.send_text.assert_called_once()
    client.update_record.assert_not_called()


def test_accepted_receipt_lost_ack_no_fallback_and_claim_prevents_resend(monkeypatch):
    import pytest
    client, sender = _setup_handoff(monkeypatch)
    sender.send_text.return_value = {"id": "gmail-test"}
    calls = []
    def rest(settings, route, method, payload, **kwargs):
        calls.append(route)
        if len(calls) == 1:
            return True
        if len(calls) == 2:
            raise TimeoutError("lost result ack")
        return False
    monkeypatch.setattr(ttd3, "_rest", rest)
    with pytest.raises(TimeoutError):
        ttd3.process_request(output_record_id="recABCDEFGHIJKLMN")
    assert ttd3.process_request(output_record_id="recABCDEFGHIJKLMN")["reason"] == "email_claim_already_exists"
    assert len(calls) == 3
    sender.send_text.assert_called_once()
    client.update_record.assert_not_called()
