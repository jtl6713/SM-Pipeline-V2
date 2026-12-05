import app as frame_app


def test_cleanup_rejects_unsafe_job_id():
    client = frame_app.app.test_client()
    response = client.post("/cleanup/..")
    assert response.status_code == 400
    assert response.get_json()["ok"] is False


def test_legacy_cleanup_retains_unverified_files(tmp_path, monkeypatch):
    frames = tmp_path / "frames"
    work = tmp_path / "work"
    job = frames / "recABC_deadbeef"
    job.mkdir(parents=True)
    (job / "frame_01.jpg").write_bytes(b"jpeg")
    monkeypatch.setattr(frame_app, "FRAME_DIR", frames)
    monkeypatch.setattr(frame_app, "WORK_DIR", work)
    client = frame_app.app.test_client()
    first = client.post("/cleanup/recABC_deadbeef")
    assert first.status_code == 200
    payload = first.get_json()
    assert payload["ok"] is False
    assert payload["retained"] is True
    assert payload["frames"]["removed"] is False
    assert (job / "frame_01.jpg").read_bytes() == b"jpeg"
    second = client.post("/cleanup/recABC_deadbeef")
    assert second.status_code == 200
    assert second.get_json()["frames"]["removed"] is False
    assert second.get_json()["duplicate_safe"] is True


def test_cleanup_report_skips_active(tmp_path, monkeypatch):
    frames = tmp_path / "frames"
    work = tmp_path / "work"
    frames.mkdir()
    work.mkdir()
    stale = frames / "stale_job"
    stale.mkdir()
    (stale / "frame.jpg").write_bytes(b"x")
    import os

    os.utime(stale, (1_700_000_000, 1_700_000_000))
    monkeypatch.setattr(frame_app, "FRAME_DIR", frames)
    monkeypatch.setattr(frame_app, "WORK_DIR", work)
    monkeypatch.setattr(frame_app, "_active_jobs", {"stale_job"})
    client = frame_app.app.test_client()
    report = client.get("/cleanup/report").get_json()
    assert "stale_job" in report["frames"]["skipped_active"]
    assert stale.exists()


def test_inline_samples_never_write_public_frames(tmp_path, monkeypatch):
    from types import SimpleNamespace
    frames = tmp_path / "frames"
    work = tmp_path / "work"
    frames.mkdir()
    work.mkdir()
    original = tmp_path / "original.mp4"
    original.write_bytes(b"original")
    monkeypatch.setattr(frame_app, "FRAME_DIR", frames)
    monkeypatch.setattr(frame_app, "WORK_DIR", work)
    monkeypatch.setattr(frame_app, "download_file", lambda url, path: path.write_bytes(original.read_bytes()))
    monkeypatch.setattr(frame_app, "ffprobe_duration_seconds", lambda path: 12)
    monkeypatch.setattr(frame_app, "select_timestamps", lambda **kwargs: ([1, 3], "hybrid"))
    calls = []
    def fake_run(command, **kwargs):
        calls.append(command)
        assert command[-1] == "pipe:1"
        return SimpleNamespace(returncode=0, stdout=b"\xff\xd8jpeg\xff\xd9")
    monkeypatch.setattr(frame_app.subprocess, "run", fake_run)
    result = frame_app.app.test_client().post("/extract", json={
        "download_url": "https://fixture.invalid/source", "record_id": "fixture",
        "inline_frames": True, "slot_count": 8,
    }).get_json()
    assert result["ok"] and result["frame_delivery"] == "inline"
    assert result["frames_analyzed_count"] == len(calls) == 2
    assert result["frame_timestamps_seconds"] == [1, 3]
    assert len(result["frames"]) == 8
    assert all(v.startswith("data:image/jpeg;base64,") for v in result["frames"])
    assert not list(frames.iterdir())
    assert not list(work.iterdir())
    assert frame_app._private_scratch().report()["counts"] == {"deleted": 1}
    assert original.read_bytes() == b"original"


def test_inline_failure_leaves_no_public_frames(tmp_path, monkeypatch):
    from types import SimpleNamespace
    frames = tmp_path / "frames"
    work = tmp_path / "work"
    frames.mkdir()
    work.mkdir()
    monkeypatch.setattr(frame_app, "FRAME_DIR", frames)
    monkeypatch.setattr(frame_app, "WORK_DIR", work)
    monkeypatch.setattr(frame_app, "download_file", lambda url, path: path.write_bytes(b"fixture"))
    monkeypatch.setattr(frame_app, "ffprobe_duration_seconds", lambda path: 12)
    monkeypatch.setattr(frame_app, "select_timestamps", lambda **kwargs: ([1], "hybrid"))
    monkeypatch.setattr(frame_app.subprocess, "run", lambda *args, **kwargs: SimpleNamespace(returncode=1, stdout=b""))
    result = frame_app.app.test_client().post("/extract", json={
        "download_url": "https://fixture.invalid/source", "inline_frames": True,
    }).get_json()
    assert not result["ok"]
    assert not result["frames"]
    assert not list(frames.iterdir())
    assert not list(work.iterdir())
    assert frame_app._private_scratch().report()["counts"] == {"failed": 1}
    assert not frame_app._private_scratch().report()["eligible"]


def test_legacy_url_delivery_uses_opaque_confined_job_token(tmp_path, monkeypatch):
    from pathlib import Path
    frames = tmp_path / "frames"
    work = tmp_path / "work"
    frames.mkdir()
    work.mkdir()
    monkeypatch.setattr(frame_app, "FRAME_DIR", frames)
    monkeypatch.setattr(frame_app, "WORK_DIR", work)
    monkeypatch.setattr(frame_app, "download_file", lambda url, path: path.write_bytes(b"fixture"))
    monkeypatch.setattr(frame_app, "ffprobe_duration_seconds", lambda path: 12)
    monkeypatch.setattr(frame_app, "select_timestamps", lambda **kwargs: ([1], "hybrid"))
    def fake_run(command):
        path = Path(command[-1])
        assert path.parent.parent == frames
        path.write_bytes(b"jpeg")
    monkeypatch.setattr(frame_app, "run_cmd", fake_run)
    client = frame_app.app.test_client()
    result = client.post("/extract", json={
        "download_url": "https://fixture.invalid/source", "record_id": "../../outside",
        "slot_count": 1,
    }).get_json()
    assert result["ok"] and result["frame_delivery"] == "url"
    assert result["record_id"] == "../../outside"
    token = result["job_id"]
    assert len(token) == 32 and all(c in "0123456789abcdef" for c in token)
    assert result["frames"][0].endswith(f"/frames/{token}/frame_01.jpg")
    assert (frames / token / "frame_01.jpg").read_bytes() == b"jpeg"
    assert not list(work.iterdir())
    assert not (tmp_path / "outside").exists()

def test_image_metadata_private_copy_and_untrusted_record_id(tmp_path, monkeypatch):
    from PIL import Image
    original = tmp_path / "source.jpg"
    Image.new("RGB", (16, 16), (25, 50, 75)).save(original)
    before = original.read_bytes()
    work = tmp_path / "work"
    work.mkdir()
    monkeypatch.setattr(frame_app, "WORK_DIR", work)
    monkeypatch.setattr(frame_app, "download_file", lambda url, path: path.write_bytes(before))
    result = frame_app.app.test_client().post("/image-metadata", json={
        "download_url": "https://fixture.invalid/source", "record_id": "../../outside",
        "asset_name": "source.jpg",
    }).get_json()
    assert result["ok"] and result["width"] == 16
    assert result["record_id"] == "../../outside"
    assert frame_app._private_scratch().report()["counts"] == {"deleted": 1}
    assert not list(work.iterdir())
    assert original.read_bytes() == before


def test_image_metadata_failure_retains_private_diagnostics(tmp_path, monkeypatch):
    work = tmp_path / "work"
    work.mkdir()
    monkeypatch.setattr(frame_app, "WORK_DIR", work)
    monkeypatch.setattr(frame_app, "download_file", lambda url, path: path.write_bytes(b"invalid image"))
    result = frame_app.app.test_client().post("/image-metadata", json={
        "download_url": "https://fixture.invalid/source", "record_id": "fixture",
    }).get_json()
    assert result["ok"] is False
    assert frame_app._private_scratch().report()["counts"] == {"failed": 1}
    assert not frame_app._private_scratch().report()["eligible"]
    assert not list(work.iterdir())

def test_private_listener_disallows_public_frame_delivery(tmp_path, monkeypatch):
    frames = tmp_path / "frames"
    frames.mkdir()
    (frames / "protected.jpg").write_bytes(b"fixture")
    monkeypatch.setattr(frame_app, "PRIVATE_ONLY", True)
    monkeypatch.setattr(frame_app, "FRAME_DIR", frames)
    monkeypatch.setattr(frame_app, "download_file", lambda *args: (_ for _ in ()).throw(AssertionError("download forbidden")))
    client = frame_app.app.test_client()
    assert client.get("/health").get_json()["private_only"] is True
    assert client.get("/frames/protected.jpg").status_code == 404
    assert client.post("/extract", json={"download_url": "https://fixture.invalid/source"}).status_code == 400
    assert (frames / "protected.jpg").read_bytes() == b"fixture"
