from datetime import datetime, timedelta, timezone

from p2.voiceover_claim import (
    drive_voiceover_url,
    lease_is_fresh,
    lease_text,
    script_fingerprint,
)


def test_same_script_and_voice_share_one_fingerprint():
    first = script_fingerprint("hv8WzBOrsvuSUeIQGOCM", "Golden hour at the Getty hits different.")
    second = script_fingerprint("hv8WzBOrsvuSUeIQGOCM", "  Golden hour at the Getty hits different.  ")
    other = script_fingerprint("xVQH621DS3eyBYrseRt5", "Golden hour at the Getty hits different.")
    assert first == second
    assert first != other


def test_fresh_lease_blocks_a_second_read_of_the_same_sentence():
    now = datetime(2026, 10, 14, 18, 0, tzinfo=timezone.utc)
    fingerprint = script_fingerprint("voice", "Golden hour at the Getty hits different.")
    details = lease_text(fingerprint, now=now, claim="first-reader")
    other = lease_text(fingerprint, now=now, claim="second-reader")
    assert details != other
    assert details.startswith("tts-lease:")
    assert lease_is_fresh(details, fingerprint, now=now + timedelta(minutes=5))
    assert lease_is_fresh(details, fingerprint, now=now + timedelta(minutes=21)) is False
    assert lease_is_fresh(details, "someone-else", now=now) is False
    assert lease_is_fresh("normalized audio", fingerprint, now=now) is False


def test_drive_file_becomes_the_voiceover_url_without_a_new_read():
    assert drive_voiceover_url({"webContentLink": "https://drive.example/vo.mp3"}, "file") == "https://drive.example/vo.mp3"
    assert "id=file123" in drive_voiceover_url({}, "file123")


def test_large_voiceover_claim_uses_exact_json_body_and_rejects_ambiguous_receipt(monkeypatch):
    import supabase_pipeline
    from p2.voiceover_claim import compare_and_set_content_claim
    from types import SimpleNamespace
    content_id = "rec" + "a" * 14
    fields = {"Voiceover_Script": "Exact script", "Long creative metadata": "x" * 24000}
    row = {"airtable_record_id": content_id, "content_profile_id": "profile",
           "extras": fields, "updated_at": "2026-12-09T12:00:00Z",
           "content_status": "Ready for Voiceover", "voiceover_status": "Ready"}
    client = SimpleNamespace(_settings={})
    monkeypatch.setattr(supabase_pipeline, "studio_write_source", lambda _: "supabase")
    monkeypatch.setattr(supabase_pipeline, "supabase_configured", lambda _: True)
    calls = []
    receipt = [True]
    def rest(settings, path, method, body=None, **kwargs):
        calls.append((path, method, body))
        return [row] if method == "GET" else receipt[0]
    monkeypatch.setattr(supabase_pipeline, "_rest", rest)
    lease = lease_text(script_fingerprint("voice", "Exact script"))
    item = {"id": content_id, "fields": fields}
    assert compare_and_set_content_claim(client, item, lease, "2026-12-09T12:00:01Z")
    assert calls[-1][0] == "rpc/studio_claim_content_voiceover"
    assert calls[-1][1] == "POST"
    assert calls[-1][2]["p_expected_extras"] == fields
    assert calls[-1][2]["p_expected_updated_at"] == row["updated_at"]
    assert calls[-1][2]["p_profile_id"] == row["content_profile_id"]
    for ambiguous in (False, None, [], {"ok": True}, "true"):
        receipt[0] = ambiguous
        assert not compare_and_set_content_claim(client, item, lease, "2026-12-09T12:00:01Z")
    row["extras"] = {**fields, "Voiceover_Normalization_Details": lease}
    calls.clear()
    assert not compare_and_set_content_claim(client, item, lease, "2026-12-09T12:00:01Z")
    assert len(calls) == 1
