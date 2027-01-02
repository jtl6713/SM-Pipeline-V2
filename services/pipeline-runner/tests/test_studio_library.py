from asset.constants import GDRIVE_PHOTOS_FOLDER, GDRIVE_STUDIO_INTAKE_FOLDER, GDRIVE_VIDEO_FOLDER
from studio_library.processor import (
    classify_library_file,
    ingest_studio_library_asset,
    probe_library_video_duration,
    rename_studio_library_asset,
    watermark_existing_drive_asset,
)
from asset.helpers import drive_video_duration_seconds
from branding.watermark import profile_requires_watermark


def test_classify_library_photo_and_clip():
    photo = classify_library_file(filename="riverwalk.jpg", mime_type="image/jpeg")
    assert photo["kind"] == "image"
    assert photo["media_class"] == "Image"
    assert photo["folder_id"] == GDRIVE_STUDIO_INTAKE_FOLDER
    assert photo["folder_id"] != GDRIVE_PHOTOS_FOLDER
    clip = classify_library_file(filename="take.mov", mime_type="video/quicktime")
    assert clip["kind"] == "video"
    assert clip["asset_role"] == "Raw Footage"
    assert clip["folder_id"] == GDRIVE_VIDEO_FOLDER


def test_classify_library_rejects_audio():
    try:
        classify_library_file(filename="bed.mp3", mime_type="audio/mpeg")
    except ValueError as exc:
        assert "supported" in str(exc)
        return
    raise AssertionError("audio should not classify as a library still or clip")


def test_drive_video_duration_seconds_from_metadata():
    assert drive_video_duration_seconds({"videoMediaMetadata": {"durationMillis": "42100"}}) == 42
    assert drive_video_duration_seconds({"videoMediaMetadata": {}}) is None
    assert drive_video_duration_seconds({}) is None


def test_probe_library_video_duration_skips_empty():
    assert probe_library_video_duration(b"", "clip.mp4") is None


def test_rename_studio_library_asset_calls_drive(monkeypatch):
    class _Drive:
        def rename_file(self, file_id, name):
            return {"id": file_id, "name": name}

    monkeypatch.setattr("studio_library.processor.GoogleDriveClient", lambda: _Drive())
    result = rename_studio_library_asset(file_id="drive1", filename="Oak Street Beach.jpg")
    assert result["ok"] is True
    assert result["google_drive_file_id"] == "drive1"
    assert result["filename"] == "Oak Street Beach.jpg"


def test_rename_studio_library_asset_requires_file_id():
    try:
        rename_studio_library_asset(file_id="", filename="x.jpg")
    except ValueError as exc:
        assert "google_drive_file_id" in str(exc)
        return
    raise AssertionError("empty file id should fail")


def test_chicagoshining_profile_requires_watermark_only_for_chicago_brand():
    assert profile_requires_watermark("ChicagoShining") is True
    assert profile_requires_watermark("ChicagoShining - Chicago") is True
    assert profile_requires_watermark("New York Shining") is False
    assert profile_requires_watermark("Miami Shining") is False
    assert profile_requires_watermark("LA Shining") is False


def test_chicago_library_ingest_preserves_source_and_catalogs_watermarked_derivative(monkeypatch):
    monkeypatch.setattr("studio_library.processor.screen_asset", lambda **_kwargs: {
        "decision": "clean", "indicators": [],
        "evidence": "No overlays found", "frames_checked": 1,
    })
    calls = []

    class _Drive:
        def upload_file(self, folder_id, filename, content, mime_type):
            calls.append(("source", folder_id, filename, content, mime_type))
            return {"id": "sourceDrive1", "webViewLink": "https://drive/source"}

        def upload_and_share(self, folder_id, filename, content, mime_type):
            calls.append(("derived", folder_id, filename, content, mime_type))
            return {"id": "wmDrive1", "webViewLink": "https://drive/wm"}

        def get_file(self, *_args, **_kwargs):
            return {}

    monkeypatch.setattr("studio_library.processor.GoogleDriveClient", lambda: _Drive())
    monkeypatch.setattr(
        "studio_library.processor._watermark_payload",
        lambda **_kwargs: {
            "bytes": b"watermarked-photo",
            "filename": "riverwalk.jpg",
            "mime_type": "image/jpeg",
            "watermarked": True,
            "extension": "jpg",
        },
    )

    result = ingest_studio_library_asset(
        content=b"original-photo",
        filename="riverwalk.jpg",
        mime_type="image/jpeg",
        profile_name="ChicagoShining",
    )

    assert result["watermarked"] is True
    assert result["google_drive_file_id"] == "wmDrive1"
    assert result["source_google_drive_file_id"] == "sourceDrive1"
    assert calls[0][0] == "source"
    assert calls[0][1] == GDRIVE_STUDIO_INTAKE_FOLDER
    assert "__source" in calls[0][2]
    assert calls[1][0] == "derived"


def test_chicago_library_ingest_can_skip_source_master_on_hot_path(monkeypatch):
    monkeypatch.setattr("studio_library.processor.screen_asset", lambda **_kwargs: {
        "decision": "clean", "indicators": [],
        "evidence": "No overlays found", "frames_checked": 1,
    })
    calls = []

    class _Drive:
        def upload_file(self, folder_id, filename, content, mime_type):
            calls.append(("source", folder_id, filename, content, mime_type))
            return {"id": "sourceDrive1", "webViewLink": "https://drive/source"}

        def upload_and_share(self, folder_id, filename, content, mime_type):
            calls.append(("derived", folder_id, filename, content, mime_type))
            return {"id": "wmDrive1", "webViewLink": "https://drive/wm"}

        def get_file(self, *_args, **_kwargs):
            return {}

    monkeypatch.setattr("studio_library.processor.GoogleDriveClient", lambda: _Drive())
    monkeypatch.setattr(
        "studio_library.processor._watermark_payload",
        lambda **_kwargs: {
            "bytes": b"watermarked-photo",
            "filename": "riverwalk.jpg",
            "mime_type": "image/jpeg",
            "watermarked": True,
            "extension": "jpg",
        },
    )

    result = ingest_studio_library_asset(
        content=b"original-photo",
        filename="riverwalk.jpg",
        mime_type="image/jpeg",
        profile_name="ChicagoShining",
        skip_source_master=True,
    )

    assert result["watermarked"] is True
    assert result["google_drive_file_id"] == "wmDrive1"
    assert result["source_google_drive_file_id"] is None
    assert result["source_master_deferred"] is True
    assert calls == [("derived", GDRIVE_STUDIO_INTAKE_FOLDER, "riverwalk.jpg", b"watermarked-photo", "image/jpeg")]


def test_existing_chicago_asset_gets_watermarked_derivative(monkeypatch):
    monkeypatch.setattr("studio_library.processor.screen_asset", lambda **_kwargs: {
        "decision": "clean", "indicators": [],
        "evidence": "No overlays found", "frames_checked": 1,
    })
    class _Drive:
        def download_file(self, file_id):
            assert file_id == "rawDrive1"
            return b"original", "image/jpeg"

        def upload_and_share(self, folder_id, filename, content, mime_type):
            assert content == b"watermarked"
            return {"id": "wmDrive2", "webViewLink": "https://drive/wm2"}

    monkeypatch.setattr("studio_library.processor.GoogleDriveClient", lambda: _Drive())
    monkeypatch.setattr(
        "studio_library.processor._watermark_payload",
        lambda **_kwargs: {
            "bytes": b"watermarked",
            "filename": "old-photo.jpg",
            "mime_type": "image/jpeg",
            "watermarked": True,
            "extension": "jpg",
        },
    )

    result = watermark_existing_drive_asset(
        file_id="rawDrive1",
        filename="old-photo.jpg",
        mime_type="image/jpeg",
        profile_name="ChicagoShining",
    )
    assert result["watermarked"] is True
    assert result["google_drive_file_id"] == "wmDrive2"
    assert result["source_google_drive_file_id"] == "rawDrive1"


def test_brand_watermark_bytes_prefers_authenticated_drive(monkeypatch):
    from branding import watermark as watermark_module

    watermark_module._BRAND_WATERMARK_CACHE["bytes"] = b""
    watermark_module._BRAND_WATERMARK_CACHE["at"] = 0.0

    class _Airtable:
        def list_records(self, *_args, **_kwargs):
            return [{
                "id": "recWatermark",
                "fields": {
                    "Google Drive File ID": "driveWatermark1",
                    "Google Drive URL": "https://drive.google.com/uc?export=download&id=driveWatermark1",
                },
            }]

    class _Drive:
        def download_file(self, file_id):
            assert file_id == "driveWatermark1"
            return b"official-watermark", "image/png"

    monkeypatch.setattr(watermark_module, "GoogleDriveClient", lambda: _Drive())
    monkeypatch.setattr(
        watermark_module.requests,
        "get",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(AssertionError("public URL should not be used")),
    )

    assert watermark_module.brand_watermark_bytes(_Airtable()) == b"official-watermark"
    # Second call must use the in-process cache (no second Airtable/Drive hit).
    assert watermark_module.brand_watermark_bytes(_Airtable()) == b"official-watermark"


def test_brand_watermark_bytes_falls_back_to_known_drive_id(monkeypatch):
    from branding import watermark as watermark_module

    watermark_module._BRAND_WATERMARK_CACHE["bytes"] = b""
    watermark_module._BRAND_WATERMARK_CACHE["at"] = 0.0

    class _Airtable:
        def list_records(self, *_args, **_kwargs):
            return []

    class _Drive:
        def download_file(self, file_id):
            assert file_id == watermark_module.FALLBACK_SMALL_WATERMARK_DRIVE_ID
            return b"fallback-watermark", "image/png"

    monkeypatch.setattr(watermark_module, "GoogleDriveClient", lambda: _Drive())
    assert watermark_module.brand_watermark_bytes(_Airtable()) == b"fallback-watermark"


def test_chicago_library_ingest_defers_when_watermark_unavailable(monkeypatch):
    monkeypatch.setattr("studio_library.processor.screen_asset", lambda **_kwargs: {
        "decision": "clean", "indicators": [],
        "evidence": "No overlays found", "frames_checked": 1,
    })
    calls = []

    class _Drive:
        def upload_and_share(self, folder_id, filename, content, mime_type):
            calls.append((folder_id, filename, content, mime_type))
            return {"id": "rawDrive1", "webViewLink": "https://drive/raw"}

    monkeypatch.setattr("studio_library.processor.GoogleDriveClient", lambda: _Drive())
    monkeypatch.setattr(
        "studio_library.processor.brand_watermark_bytes",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(RuntimeError("C6 watermark asset view returned no active branding watermark")),
    )

    result = ingest_studio_library_asset(
        content=b"original-photo",
        filename="riverwalk.jpg",
        mime_type="image/jpeg",
        profile_name="ChicagoShining",
        skip_source_master=True,
    )
    assert result["watermarked"] is False
    assert result["watermark_deferred"] is True
    assert result["google_drive_file_id"] == "rawDrive1"
    assert calls and calls[0][2] == b"original-photo"


def test_chicago_library_ingest_honors_overlay_hold_override(monkeypatch):
    def _unwanted_rescreen(**_kwargs):
        raise AssertionError("Explicit operator override must not re-run AI screening")

    monkeypatch.setattr("studio_library.processor.screen_asset", _unwanted_rescreen)
    calls = []

    class _Drive:
        def upload_and_share(self, folder_id, filename, content, mime_type):
            calls.append((folder_id, filename, content, mime_type))
            return {"id": "overrideDrive1", "webViewLink": "https://drive/override"}

    monkeypatch.setattr("studio_library.processor.GoogleDriveClient", lambda: _Drive())
    monkeypatch.setattr(
        "studio_library.processor._watermark_payload",
        lambda **_kwargs: {
            "bytes": b"watermarked-photo",
            "filename": "images-1.jpg",
            "mime_type": "image/jpeg",
            "watermarked": True,
            "extension": "jpg",
        },
    )

    result = ingest_studio_library_asset(
        content=b"original-photo",
        filename="images (1).jpg",
        mime_type="image/jpeg",
        profile_name="ChicagoShining",
        skip_source_master=True,
        override_overlay_hold=True,
    )
    assert result["google_drive_file_id"] == "overrideDrive1"
    assert result["provenance_screen"]["decision"] == "clean"
    assert result["provenance_screen"]["operator_override"] is True
    assert result["provenance_screen"]["screen_executed"] is False
    assert result["provenance_screen"]["frames_checked"] == 0
    assert result["provenance_screen"]["original_decision"] == "not_rechecked"
    assert "OPERATOR_OVERRIDE" in result["provenance_screen"]["evidence"]
    assert calls


def test_async_library_ingest_job_completes(monkeypatch):
    import time
    from studio_library import async_jobs

    monkeypatch.setattr(
        "studio_library.processor.ingest_studio_library_asset",
        lambda **_kwargs: {
            "ok": True,
            "google_drive_file_id": "driveAsync1",
            "google_drive_url": "https://drive.google.com/uc?export=download&id=driveAsync1",
        },
    )
    job_id = async_jobs.start_library_ingest_job(
        content=b"photo-bytes",
        filename="pier.jpg",
        mime_type="image/jpeg",
        profile_name="ChicagoShining",
        skip_source_master=True,
    )
    deadline = time.time() + 2
    job = None
    while time.time() < deadline:
        job = async_jobs.get_library_ingest_job(job_id)
        if job and job.get("status") in {"ok", "error"}:
            break
        time.sleep(0.05)
    assert job is not None
    assert job["status"] == "ok"
    assert job["result"]["google_drive_file_id"] == "driveAsync1"


def test_async_override_upload_reuses_identical_processing_and_completed_job(monkeypatch):
    import threading
    import time
    from studio_library import async_jobs

    started = threading.Event()
    release = threading.Event()
    calls = []

    def _ingest(**kwargs):
        calls.append(kwargs)
        started.set()
        assert release.wait(timeout=2), "test must release the processing job"
        return {
            "ok": True,
            "google_drive_file_id": "overrideIdempotent1",
            "google_drive_url": "https://drive.google.com/file/d/overrideIdempotent1/view",
        }

    monkeypatch.setattr("studio_library.processor.ingest_studio_library_asset", _ingest)
    params = {
        "content": b"override-idempotency-unique-photo-payload",
        "filename": "Garment-District-14.webp",
        "mime_type": "image/webp",
        "profile_name": "New York Shining",
        "skip_source_master": True,
        "override_overlay_hold": True,
    }
    first = async_jobs.start_library_ingest_job(**params)
    try:
        assert started.wait(timeout=1)
        same_pending = async_jobs.start_library_ingest_job(**params)
        assert same_pending == first
    finally:
        release.set()
    deadline = time.time() + 2
    while time.time() < deadline:
        result = async_jobs.get_library_ingest_job(first)
        if result and result["status"] == "ok":
            break
        time.sleep(0.02)
    assert result["status"] == "ok"
    assert result["result"]["google_drive_file_id"] == "overrideIdempotent1"
    assert "_fingerprint" not in result
    same_complete = async_jobs.start_library_ingest_job(**params)
    assert same_complete == first
    assert len(calls) == 1
    # Distinct bytes must create a distinct job, not silently reuse Drive media.
    different = async_jobs.start_library_ingest_job(
        **{**params, "content": b"different-image-content"}
    )
    assert different != first


def test_existing_confirmed_official_mark_preserves_exact_bytes_and_source_lineage(monkeypatch):
    import hashlib
    from studio_library import processor
    source = b"exact existing branded original"
    reference = b"authenticated mark"
    initial = {"decision": "review", "indicators": ["watermark"],
               "evidence": "Ambiguous corner mark", "frames_checked": 1}
    monkeypatch.setattr(processor, "screen_asset", lambda **kw: initial)
    monkeypatch.setattr(processor, "_official_mark_reference", lambda: reference)
    def review(**kw):
        assert kw["content"] == source and kw["reference"] == reference
        return {"decision": "clean", "official_mark_verified": True,
                "reference_sha256": hashlib.sha256(reference).hexdigest(),
                "source_sha256": hashlib.sha256(source).hexdigest()}
    monkeypatch.setattr(processor, "review_existing_photo_official_mark", review)
    monkeypatch.setattr(processor, "_watermark_payload", lambda **kw: (
        _ for _ in ()).throw(AssertionError("do not apply a second mark")))
    calls = []
    class Drive:
        def download_file(self, file_id):
            assert file_id == "sourceDrive"
            return source, "image/jpeg"
        def upload_and_share(self, folder, filename, content, mime):
            assert content == source
            calls.append((folder, filename, mime))
            return {"id": "derivedDrive"}
    monkeypatch.setattr(processor, "GoogleDriveClient", Drive)
    result = processor.watermark_existing_drive_asset(
        file_id="sourceDrive", filename="old.jpg", mime_type="image/jpeg", profile_name="ChicagoShining")
    assert result["watermarked"] and result["existing_first_party_mark_verified"]
    assert result["source_google_drive_file_id"] == "sourceDrive"
    assert result["google_drive_file_id"] == "derivedDrive"
    assert result["source_sha256"] == hashlib.sha256(source).hexdigest()
    assert len(calls) == 1


def test_official_mark_hold_is_not_cleared_by_generic_crop_review(monkeypatch):
    import pytest
    from studio_library import processor
    initial = {"decision": "review", "indicators": ["logo"],
               "evidence": "Ambiguous corner mark", "frames_checked": 1}
    monkeypatch.setattr(processor, "screen_asset", lambda **kw: initial)
    monkeypatch.setattr(processor, "_official_mark_reference", lambda: b"authenticated mark")
    monkeypatch.setattr(processor, "review_existing_photo_official_mark", lambda **kw: initial)
    monkeypatch.setattr(processor, "review_existing_photo_overlay", lambda **kw: (
        _ for _ in ()).throw(AssertionError("official-mark hold cannot use crop review")))
    class Drive:
        def download_file(self, file_id):
            assert file_id == "sourceDrive"
            return b"held-photo", "image/jpeg"
        def upload_and_share(self, *args):
            raise AssertionError("hold cannot upload")
    monkeypatch.setattr(processor, "GoogleDriveClient", Drive)
    with pytest.raises(ValueError, match="third-party overlay review"):
        processor.watermark_existing_drive_asset(
            file_id="sourceDrive", filename="old.jpg", mime_type="image/jpeg",
            profile_name="ChicagoShining")


def test_non_logo_review_can_use_detailed_crop_review(monkeypatch):
    from studio_library import processor
    initial = {"decision": "review", "indicators": ["source_url"],
               "evidence": "Ambiguous scene text", "frames_checked": 1}
    cleaned = {"decision": "clean", "indicators": [],
               "evidence": "Detailed full-photo + four overlapping crop review: physical sign",
               "frames_checked": 1}
    monkeypatch.setattr(processor, "screen_asset", lambda **kw: initial)
    monkeypatch.setattr(processor, "eligible_official_mark_review", lambda *a, **k: False)
    monkeypatch.setattr(processor, "review_existing_photo_overlay", lambda **kw: cleaned)
    monkeypatch.setattr(processor, "_watermark_payload", lambda **kw: {
        "bytes": b"branded", "filename": "old.jpg", "mime_type": "image/jpeg", "watermarked": True})
    class Drive:
        def download_file(self, file_id):
            return b"held-photo", "image/jpeg"
        def upload_and_share(self, folder, filename, content, mime):
            assert content == b"branded"
            return {"id": "derivedDrive"}
    monkeypatch.setattr(processor, "GoogleDriveClient", Drive)
    result = processor.watermark_existing_drive_asset(
        file_id="sourceDrive", filename="old.jpg", mime_type="image/jpeg",
        profile_name="ChicagoShining")
    assert result["google_drive_file_id"] == "derivedDrive"


def test_existing_true_block_never_downloads_reference_or_uploads(monkeypatch):
    import pytest
    from studio_library import processor
    class Drive:
        def download_file(self, file_id):
            assert file_id == "sourceDrive"
            return b"blocked", "image/jpeg"
        def upload_and_share(self, *args):
            raise AssertionError("hold cannot upload")
    monkeypatch.setattr(processor, "GoogleDriveClient", Drive)
    monkeypatch.setattr(processor, "screen_asset", lambda **kw: {
        "decision": "blocked", "indicators": ["watermark"], "evidence": "Stock mark", "frames_checked": 1})
    monkeypatch.setattr(processor, "_official_mark_reference", lambda: (
        _ for _ in ()).throw(AssertionError("no reference on true block")))
    with pytest.raises(ValueError, match="third-party overlay review"):
        processor.watermark_existing_drive_asset(
            file_id="sourceDrive", filename="old.jpg", mime_type="image/jpeg", profile_name="ChicagoShining")


def test_official_reference_identity_is_checked_and_reused(monkeypatch):
    import hashlib
    import pytest
    from studio_library import processor
    data = b"pinned reference bytes"
    calls = []
    class Drive:
        def download_file(self, file_id):
            calls.append(file_id)
            return data, "image/png"
    monkeypatch.setattr(processor, "GoogleDriveClient", Drive)
    monkeypatch.setattr(processor, "OFFICIAL_CHICAGO_MARK_SHA256", hashlib.sha256(data).hexdigest())
    processor._official_mark_reference.cache_clear()
    try:
        assert processor._official_mark_reference() == data
        assert processor._official_mark_reference() == data
        assert calls == [processor.OFFICIAL_CHICAGO_MARK_DRIVE_ID]
        processor._official_mark_reference.cache_clear()
        monkeypatch.setattr(processor, "OFFICIAL_CHICAGO_MARK_SHA256", "0"*64)
        with pytest.raises(ValueError, match="identity unverified"):
            processor._official_mark_reference()
    finally:
        processor._official_mark_reference.cache_clear()
