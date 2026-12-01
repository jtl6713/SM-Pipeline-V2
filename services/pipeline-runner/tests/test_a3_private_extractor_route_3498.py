"""No real extractor, paid calls, provider writes, or production media."""
from unittest.mock import Mock
import requests
import pytest
from a3 import frames


@pytest.fixture
def configured(monkeypatch):
    monkeypatch.setattr(frames, "_windows_host", lambda: True)
    monkeypatch.setattr(frames, "_base_url", lambda: "https://frames.chicagoshining.com")
    monkeypatch.setenv("FRAME_EXTRACTOR_PRIVATE_ENABLED", "1")
    health = {"ok": True, "service": "chicagoshining-local-frame-extractor",
              "private_only": True, "deployment_commit": frames.PRIVATE_COMMIT,
              "supports_inline_frames": True, "supports_private_scratch_ledger": True,
              "ffmpeg": True, "ffprobe": True}
    monkeypatch.setattr(frames, "_private_health", lambda: health)
    monkeypatch.setattr(frames, "_setting_int", lambda name, default: default)
    return health


def test_only_verified_local_capability_selected(configured, monkeypatch):
    assert frames._selected_url() == frames.PRIVATE_URL
    for key, value in (("private_only", False), ("deployment_commit", "unknown"),
                       ("supports_inline_frames", False), ("supports_private_scratch_ledger", False),
                       ("ffprobe", False)):
        before = configured[key]
        configured[key] = value
        assert frames._selected_url() == frames._base_url()
        configured[key] = before
    monkeypatch.setenv("FRAME_EXTRACTOR_PRIVATE_ENABLED", "0")
    assert frames._selected_url() == frames._base_url()


def test_custom_or_nonwindows_route_preserved(configured, monkeypatch):
    monkeypatch.setattr(frames, "_private_health", Mock(side_effect=AssertionError("no probe")))
    monkeypatch.setattr(frames, "_base_url", lambda: "https://custom.invalid")
    assert frames._selected_url() == "https://custom.invalid"
    monkeypatch.setattr(frames, "_base_url", lambda: "https://frames.chicagoshining.com")
    monkeypatch.setattr(frames, "_windows_host", lambda: False)
    assert frames._selected_url() == frames._base_url()


def test_private_unavailable_falls_back_before_post(configured, monkeypatch):
    monkeypatch.setattr(frames, "_private_health", Mock(side_effect=requests.Timeout))
    assert frames._selected_url() == frames._base_url()


def test_private_post_never_replayed(configured, monkeypatch):
    post = Mock(side_effect=requests.Timeout)
    monkeypatch.setattr(frames, "_post", post)
    monkeypatch.setattr(frames, "health_ok", Mock(side_effect=AssertionError("legacy probe")))
    with pytest.raises(requests.Timeout):
        frames.extract_frames({"id":"fixture","fields":{"Google Drive File ID":"test"}})
    assert post.call_count == 1
    assert post.call_args.args[0:2] == (frames.PRIVATE_URL, "extract")
    assert post.call_args.args[2]["inline_frames"] is True


def test_verified_route_marks_inline_provenance(configured, monkeypatch):
    response = Mock(content=b"fixture")
    response.json.return_value = {"ok":True,"frame_delivery":"inline"}
    post = Mock(return_value=response)
    monkeypatch.setattr(frames, "_post", post)
    record = {"id":"fixture","fields":{"Google Drive File ID":"test"}}
    result = frames.extract_frames(record)
    assert result["extractor_deployment_commit"] == frames.PRIVATE_COMMIT
    frames.image_metadata(record)
    assert post.call_args.args[:2] == (frames.PRIVATE_URL, "image-metadata")
    response.json.return_value = {"ok": True, "frame_delivery": "url"}
    with pytest.raises(RuntimeError, match="unverified delivery"):
        frames.extract_frames(record)
