"""A3 frame extractor HTTP — Make 5569035 modules 10–12 and 20."""

from __future__ import annotations

import logging
import os
import time
from typing import Any

import requests

from asset.helpers import parse_int, uc_download_url
from item4.settings import pipeline_settings
from render.fields import field, field_str


LOGGER = logging.getLogger(__name__)
PRIVATE_URL = "http://127.0.0.1:3372"
PRIVATE_COMMIT = "695627e66c84472c9af2010d0f27a717f9ab69cf"
LEGACY_WINDOWS_ENDPOINTS = frozenset({
    "https://frames.chicagoshining.com", "http://127.0.0.1:3334", "http://localhost:3334",
})


def _base_url() -> str:
    return pipeline_settings().get("Frame_Extractor_URL").rstrip("/")


def _windows_host() -> bool:
    return os.name == "nt"


def _private_health():
    # Direct loopback only, never use inherited proxy configuration or redirects.
    with requests.Session() as session:
        session.trust_env = False
        response = session.get(f"{PRIVATE_URL}/health", timeout=2, allow_redirects=False)
        if response.status_code != 200:
            return {}
        return response.json()


def _selected_url() -> str:
    legacy = _base_url()
    if (not _windows_host() or legacy not in LEGACY_WINDOWS_ENDPOINTS
            or os.environ.get("FRAME_EXTRACTOR_PRIVATE_ENABLED", "1") != "1"):
        return legacy
    try:
        h = _private_health()
        if (h.get("ok") is True and h.get("service") == "chicagoshining-local-frame-extractor"
                and h.get("private_only") is True
                and h.get("deployment_commit") == PRIVATE_COMMIT
                and h.get("supports_inline_frames") is True
                and h.get("supports_private_scratch_ledger") is True
                and h.get("ffmpeg") is True and h.get("ffprobe") is True):
            LOGGER.info("A3 private extractor capability verified: %s", PRIVATE_COMMIT)
            return PRIVATE_URL
    except (requests.RequestException, ValueError, TypeError, AttributeError):
        pass
    # Only before sending an extraction request. Preserve current production
    # availability, but flag legacy fallback as a prevention gap.
    LOGGER.warning("A3 private extractor unavailable/unverified; using configured legacy route")
    return legacy


def _post(url: str, route: str, body: dict, timeout: int):
    if url == PRIVATE_URL:
        with requests.Session() as session:
            session.trust_env = False
            # Never replay ambiguous private POSTs against the legacy service.
            return session.post(f"{url}/{route}", json=body, timeout=timeout, allow_redirects=False)
    return requests.post(f"{url}/{route}", json=body, timeout=timeout)


def _setting_int(name: str, default: int) -> int:
    return parse_int(pipeline_settings().get(name), default) or default


def health_ok() -> bool:
    url = _base_url()
    if not url:
        return False
    response = requests.get(f"{url}/health", timeout=30)
    response.raise_for_status()
    return True


def extract_frames(record: dict[str, Any]) -> dict[str, Any]:
    url = _selected_url()
    file_id = field_str(record, "Google Drive File ID")
    body = {
        "record_id": record.get("id"),
        "asset_name": field_str(record, "Asset Name"),
        "google_drive_file_id": file_id,
        "frame_selection_mode": "hybrid",
        "inline_frames": True,
        "download_url": uc_download_url(file_id),
        "mime_type": field_str(record, "MIME_Type"),
        "file_size_mb": field(record, "File_Size_MB"),
        "frame_count": _setting_int("A3_Frame_Extraction_Count", 5),
        "frame_quality": _setting_int("A3_Frame_Quality", 72),
        "max_width": _setting_int("Default_Frame_Width", 1280),
        "slot_count": _setting_int("A3_Frame_Slot_Count", 8),
    }
    if url != PRIVATE_URL:
        health_ok()
        time.sleep(2)
    response = _post(url, "extract", body, 300)
    payload = response.json() if response.content else {}
    data = payload.get("data") if isinstance(payload.get("data"), dict) else payload
    if url == PRIVATE_URL and isinstance(data, dict) and data.get("ok") is True:
        if data.get("frame_delivery") != "inline":
            raise RuntimeError("Private extractor returned unverified delivery")
        data["extractor_deployment_commit"] = PRIVATE_COMMIT
    return data if isinstance(data, dict) else {"raw": payload, "frames_analyzed_count": 0}


def image_metadata(record: dict[str, Any], *, timeout: int = 120) -> dict[str, Any]:
    url = _selected_url()
    file_id = field_str(record, "Google Drive File ID")
    body = {
        "record_id": record.get("id"),
        "asset_name": field_str(record, "Asset Name"),
        "google_drive_file_id": file_id,
        "download_url": uc_download_url(file_id),
        "mime_type": field_str(record, "MIME_Type"),
        "file_size_mb": field(record, "File_Size_MB"),
    }
    response = _post(url, "image-metadata", body, timeout)
    payload = response.json() if response.content else {}
    data = payload.get("data") if isinstance(payload.get("data"), dict) else payload
    return data if isinstance(data, dict) else {"raw": payload}


def extract_authenticated_frames(record: dict[str, Any]) -> dict[str, Any]:
    """Fresh recovery: sample actual source bytes locally, no public Drive URL.

    Bound file size, command time, sample count and temporary storage. Never
    return a metadata-only success or send Drive credentials to the AI provider.
    """
    import base64
    import json
    import math
    import subprocess
    import tempfile
    from pathlib import Path
    from audio.leading_silence import ffmpeg_bin, ffprobe_bin
    from integrations.google_drive import GoogleDriveClient

    file_id = field_str(record, "Google Drive File ID")
    if not file_id:
        raise RuntimeError("Missing video source identity")
    drive = GoogleDriveClient()
    info = drive.get_file(file_id, fields="id,size,mimeType,trashed")
    if info.get("id") != file_id or info.get("trashed") is True:
        raise RuntimeError("Video source identity unavailable")
    size = int(info.get("size") or 0)
    if not 0 < size <= 512 * 1024 * 1024:
        raise RuntimeError("Video source exceeds bounded local sampling size")
    with tempfile.TemporaryDirectory(prefix="a3-fresh-") as directory:
        path = Path(directory) / "source.video"
        drive.download_file_to_path(file_id, str(path), timeout=90)
        if path.stat().st_size != size:
            raise RuntimeError("Incomplete video download")
        probe = subprocess.run(
            [ffprobe_bin(), "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
            capture_output=True, check=True, timeout=15,
        )
        duration = float(json.loads(probe.stdout)["format"]["duration"])
        if not math.isfinite(duration) or duration <= 0:
            raise RuntimeError("Video duration unavailable")
        frames = []
        for fraction in (0.12, 0.35, 0.60, 0.85):
            result = subprocess.run(
                [ffmpeg_bin(), "-v", "error", "-ss", str(duration * fraction), "-i", str(path),
                 "-map", "0:v:0", "-frames:v", "1", "-vf",
                 "scale=960:960:force_original_aspect_ratio=decrease", "-threads", "1",
                 "-c:v", "mjpeg", "-q:v", "5", "-f", "image2pipe", "pipe:1"],
                capture_output=True, timeout=20, check=False,
            )
            data = result.stdout
            if result.returncode == 0 and data.startswith(b"\xff\xd8") and data.endswith(b"\xff\xd9") and len(data) <= 2_000_000:
                frames.append("data:image/jpeg;base64," + base64.b64encode(data).decode("ascii"))
        if not frames:
            raise RuntimeError("Authenticated video source yielded no decodable frames")
        return {"frames_analyzed_count": len(frames), "frames": frames, "unique_frames": frames}


def inline_frame_provenance(record: dict[str, Any], payload: dict[str, Any], unique_frames: list[str]) -> dict[str, Any] | None:
    """Store bounded evidence in the existing A3 receipt, never frame bytes.

    Old extractor URL responses and historical recovery cases retain their
    current behavior. No source version is claimed without provider evidence.
    """
    import base64
    import hashlib
    import math

    timestamps = payload.get("frame_timestamps_seconds")
    if payload.get("frame_delivery") != "inline" or not isinstance(timestamps, list):
        return None
    if not 0 < len(unique_frames) == len(timestamps) <= 8:
        return None
    if any(isinstance(t, bool) or not isinstance(t, (int, float)) or not math.isfinite(t) or t < 0 for t in timestamps):
        return None
    hashes = []
    try:
        for frame in unique_frames:
            prefix = "data:image/jpeg;base64,"
            if not frame.startswith(prefix) or len(frame) > 2_666_700:
                return None
            raw = base64.b64decode(frame[len(prefix):], validate=True)
            if not raw.startswith(b"\xff\xd8") or not raw.endswith(b"\xff\xd9"):
                return None
            hashes.append(hashlib.sha256(raw).hexdigest())
    except (ValueError, TypeError):
        return None
    return {
        "schema_version": 1,
        "producer": "frame-extractor.inline",
        "artifact_class": "in_memory_a3_samples",
        "source_drive_file_id": field_str(record, "Google Drive File ID"),
        "source_provider_version": None,
        "extractor_deployment_commit": PRIVATE_COMMIT if payload.get("extractor_deployment_commit") == PRIVATE_COMMIT else None,
        "frame_timestamps_seconds": timestamps,
        "frame_sha256": hashes,
        "selection_mode": payload.get("frame_selection_mode_used"),
        "quality": payload.get("frame_quality"),
        "max_width": payload.get("max_width"),
        "scene_threshold": payload.get("scene_threshold"),
    }
