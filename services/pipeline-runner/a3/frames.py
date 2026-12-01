"""A3 frame extractor HTTP — Make 5569035 modules 10–12 and 20."""

from __future__ import annotations

import time
from typing import Any

import requests

from asset.helpers import parse_int, uc_download_url
from item4.settings import pipeline_settings
from render.fields import field, field_str


def _base_url() -> str:
    return pipeline_settings().get("Frame_Extractor_URL").rstrip("/")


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
    url = _base_url()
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
    health_ok()
    time.sleep(2)
    response = requests.post(f"{url}/extract", json=body, timeout=300)
    payload = response.json() if response.content else {}
    data = payload.get("data") if isinstance(payload.get("data"), dict) else payload
    return data if isinstance(data, dict) else {"raw": payload, "frames_analyzed_count": 0}


def image_metadata(record: dict[str, Any], *, timeout: int = 120) -> dict[str, Any]:
    url = _base_url()
    file_id = field_str(record, "Google Drive File ID")
    body = {
        "record_id": record.get("id"),
        "asset_name": field_str(record, "Asset Name"),
        "google_drive_file_id": file_id,
        "download_url": uc_download_url(file_id),
        "mime_type": field_str(record, "MIME_Type"),
        "file_size_mb": field(record, "File_Size_MB"),
    }
    response = requests.post(f"{url}/image-metadata", json=body, timeout=timeout)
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
        "frame_timestamps_seconds": timestamps,
        "frame_sha256": hashes,
        "selection_mode": payload.get("frame_selection_mode_used"),
        "quality": payload.get("frame_quality"),
        "max_width": payload.get("max_width"),
        "scene_threshold": payload.get("scene_threshold"),
    }
