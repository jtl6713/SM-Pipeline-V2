import pytest
from p2.narration_provenance import encode_receipt, narration_identity, read_receipt, receipt_matches


def identity():
    return narration_identity("content-1", "profile-1", "voice-1", "Script", {"segments": [{"text": "Script"}]})


def receipt():
    return read_receipt(encode_receipt("Normalized", identity(), file_id="drive-1",
        url="https://example.test/audio", audio=b"audio", generated_at="2026-11-29T12:00:00Z", attempt="claim-1"))


def matches(value, expected=None, **changes):
    args = {"file_id": "drive-1", "url": "https://example.test/audio", "audio": b"audio", **changes}
    return receipt_matches(value, expected or identity(), **args)


def test_receipt_requires_exact_identity_and_bytes():
    assert matches(receipt())


@pytest.mark.parametrize("key", ["content_id", "profile_id", "voice_id", "script_sha256", "timeline_sha256"])
def test_stale_identity_cannot_reuse(key):
    assert not matches(receipt(), {**identity(), key: "changed"})


@pytest.mark.parametrize("change", [{"file_id": "other"}, {"url": "https://example.test/other"}, {"audio": b"tampered"}])
def test_wrong_file_url_or_bytes_cannot_reuse(change):
    assert not matches(receipt(), **change)


@pytest.mark.parametrize("details", ["", "Normalized", "Reused paid file", "tts-lease:123:abc:xyz",
    "Normalized\n[runner-narration-v1] broken"])
def test_legacy_or_invalid_receipt_is_not_proof(details):
    assert not matches(read_receipt(details))


def test_incomplete_receipt_cannot_be_created():
    with pytest.raises(ValueError):
        encode_receipt("Normalized", identity(), file_id="", url="url", audio=b"audio",
                       generated_at="now", attempt="claim")
