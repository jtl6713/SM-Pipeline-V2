"""Store Studio Asset Manager uploads in Drive Studio Intake / video folders. No R2."""

from __future__ import annotations

import tempfile
import hashlib
from functools import lru_cache
from pathlib import Path
from typing import Any

from airtable.client import AirtableClient
from asset.constants import GDRIVE_STUDIO_INTAKE_FOLDER, GDRIVE_VIDEO_FOLDER
from asset.helpers import drive_video_duration_seconds
from branding.watermark import brand_watermark_bytes, profile_requires_watermark, watermark_media_bytes
from integrations.google_drive import GoogleDriveClient
from asset.visual_screen import (
    screen_asset, screening_note, review_existing_photo_overlay,
    eligible_official_mark_review, review_existing_photo_official_mark,
    OFFICIAL_CHICAGO_MARK_DRIVE_ID, OFFICIAL_CHICAGO_MARK_SHA256,
)

MAX_IMAGE_BYTES = 25 * 1024 * 1024
MAX_VIDEO_BYTES = 200 * 1024 * 1024
DRIVE_DOWNLOAD_URL = "https://drive.google.com/uc?export=download&id={file_id}"

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".gif"}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".m4v", ".webm"}


def drive_asset_url(file_id: str) -> str:
    return DRIVE_DOWNLOAD_URL.format(file_id=file_id)


def _filename_with_extension(filename: str, extension: str) -> str:
    source = Path(str(filename or "asset"))
    stem = source.stem or "asset"
    ext = str(extension or "").strip().lstrip(".")
    return f"{stem}.{ext}" if ext else source.name


def _source_filename(filename: str) -> str:
    source = Path(str(filename or "asset"))
    stem = source.stem or "asset"
    return f"{stem}__source{source.suffix}"


def _watermark_payload(
    *,
    content: bytes,
    filename: str,
    mime_type: str,
    profile_name: str,
) -> dict[str, Any]:
    if not profile_requires_watermark(profile_name):
        return {
            "bytes": content,
            "filename": filename,
            "mime_type": mime_type,
            "watermarked": False,
        }
    try:
        mark = brand_watermark_bytes(AirtableClient())
        branded = watermark_media_bytes(
            content,
            mark,
            filename=filename,
            mime_type=mime_type,
        )
        return {
            **branded,
            "filename": _filename_with_extension(filename, str(branded.get("extension") or "")),
        }
    except Exception as exc:  # noqa: BLE001 — never park Asset Manager on branding miss
        # Prefer branded when possible; still catalog the clean source so Joseph
        # can upload Speakeasy photos while C6/Drive watermark is repaired.
        return {
            "bytes": content,
            "filename": filename,
            "mime_type": mime_type,
            "watermarked": False,
            "watermark_deferred": True,
            "watermark_error": str(exc)[:300],
        }


def classify_library_file(*, filename: str, mime_type: str = "") -> dict[str, Any]:
    name = str(filename or "asset").strip() or "asset"
    mime = str(mime_type or "").strip().lower()
    lower = name.lower()
    ext = ""
    if "." in lower:
        ext = f".{lower.rsplit('.', 1)[-1]}"
    if mime.startswith("video/") or ext in VIDEO_EXTENSIONS:
        return {
            "kind": "video",
            "media_class": "Video",
            "asset_role": "Raw Footage",
            "folder_id": GDRIVE_VIDEO_FOLDER,
            "max_bytes": MAX_VIDEO_BYTES,
            "mime_type": mime or "video/mp4",
        }
    if mime.startswith("image/") or ext in IMAGE_EXTENSIONS:
        return {
            "kind": "image",
            "media_class": "Image",
            "asset_role": "Other",
            "folder_id": GDRIVE_STUDIO_INTAKE_FOLDER,
            "max_bytes": MAX_IMAGE_BYTES,
            "mime_type": mime or "image/jpeg",
        }
    raise ValueError(f"{name} is not a supported photo or video clip")


def probe_library_video_duration(content: bytes, filename: str) -> int | None:
    if not content:
        return None
    suffix = Path(str(filename or "clip.mp4")).suffix.lower() or ".mp4"
    if suffix not in VIDEO_EXTENSIONS:
        suffix = ".mp4"
    try:
        from audio.leading_silence import _probe_duration
    except Exception:
        return None
    path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as handle:
            handle.write(content)
            path = Path(handle.name)
        seconds = float(_probe_duration(path) or 0)
        if seconds > 0:
            return max(1, int(round(seconds)))
    except Exception:
        return None
    finally:
        if path is not None:
            path.unlink(missing_ok=True)
    return None


def ingest_studio_library_asset(
    *,
    content: bytes,
    filename: str,
    mime_type: str = "",
    profile_name: str = "",
    skip_source_master: bool = False,
    override_overlay_hold: bool = False,
) -> dict[str, Any]:
    payload = content or b""
    if not payload:
        raise ValueError("File is empty")
    spec = classify_library_file(filename=filename, mime_type=mime_type)
    if len(payload) > spec["max_bytes"]:
        raise ValueError(f"{filename or 'File'} exceeds the upload limit")

    # An authenticated operator may override an earlier visual-overlay hold.
    # Do not run the slow AI visual check a second time for that explicit retry:
    # the effective "clean" decision is an operator release, NOT a new AI verdict.
    # Keep a distinct audit receipt so skipped screening is never misreported.
    if override_overlay_hold:
        screen = {
            "signature": "QA-ASSET-THIRD-PARTY-OVERLAY",
            "decision": "clean",
            "operator_override": True,
            "original_decision": "not_rechecked",
            "screen_executed": False,
            "frames_checked": 0,
            "indicators": [],
            "evidence": (
                "OPERATOR_OVERRIDE; prior hold manually released by Studio operator; "
                "repeat AI visual screening intentionally skipped"
            ),
        }
    else:
        # Ordinary intake stays fail-closed and screens BEFORE any Drive write.
        screen = screen_asset(
            content=payload, filename=filename, mime_type=spec["mime_type"],
            profile_name=profile_name,
        )
        if screen["decision"] != "clean":
            raise ValueError(
                f"Asset held for third-party overlay review ({screen['decision']}): "
                f"{screening_note(screen)}. No asset was uploaded. "
                "Use a clean source or override the overlay hold from Asset Manager "
                "if Studio misread scene text as a third-party credit."
            )

    duration = probe_library_video_duration(payload, filename) if spec["kind"] == "video" else None
    drive = GoogleDriveClient()
    source_file_id = ""
    source_web_view_link = ""
    branded = _watermark_payload(
        content=payload,
        filename=filename or "asset",
        mime_type=spec["mime_type"],
        profile_name=profile_name,
    )
    # Chicago branding used to upload the unwatermarked source AND the branded
    # derivative in one Worker→runner round trip (screen + OpenAI + two Drive
    # puts). Cloudflare routinely killed that with an empty 502/504 before the
    # catalog stamp, so Asset Manager showed "Drive/pipeline timeout" after
    # 100% sent. Skip the source put on the hot path; Studio can archive the
    # source master afterward without blocking the library confirm.
    source_master_deferred = bool(branded.get("watermarked") and skip_source_master)
    if branded.get("watermarked") and not skip_source_master:
        source_uploaded = drive.upload_file(
            GDRIVE_STUDIO_INTAKE_FOLDER,
            _source_filename(filename or "asset"),
            payload,
            spec["mime_type"],
        )
        source_file_id = str(source_uploaded.get("id") or "").strip()
        source_web_view_link = str(source_uploaded.get("webViewLink") or "").strip()
        if not source_file_id:
            raise RuntimeError("Google Drive source-master upload did not return a file id")

    output_bytes = bytes(branded.get("bytes") or payload)
    output_filename = str(branded.get("filename") or filename or "asset")
    output_mime = str(branded.get("mime_type") or spec["mime_type"])
    uploaded = drive.upload_and_share(spec["folder_id"], output_filename, output_bytes, output_mime)
    file_id = str(uploaded.get("id") or "").strip()
    if not file_id:
        raise RuntimeError("Google Drive upload did not return a file id")
    if spec["kind"] == "video" and not duration:
        try:
            meta = drive.get_file(file_id, fields="id,videoMediaMetadata")
            duration = drive_video_duration_seconds(meta)
        except Exception:
            duration = None
    return {
        "ok": True,
        "kind": spec["kind"],
        "media_class": spec["media_class"],
        "asset_role": spec["asset_role"],
        "google_drive_file_id": file_id,
        "google_drive_url": drive_asset_url(file_id),
        "web_view_link": uploaded.get("webViewLink") or f"https://drive.google.com/file/d/{file_id}/view",
        "folder_id": spec["folder_id"],
        "filename": output_filename,
        "mime_type": output_mime,
        "file_size_bytes": len(output_bytes),
        "duration_seconds": duration,
        "watermarked": bool(branded.get("watermarked")),
        "watermark_profile": profile_name if branded.get("watermarked") else None,
        "watermark_deferred": bool(branded.get("watermark_deferred")),
        "watermark_error": branded.get("watermark_error"),
        "source_google_drive_file_id": source_file_id or None,
        "source_google_drive_url": (
            drive_asset_url(source_file_id) if source_file_id else None
        ),
        "source_web_view_link": source_web_view_link or None,
        "source_filename": filename or "asset",
        "source_file_size_bytes": len(payload),
        "source_master_deferred": source_master_deferred,
        "provenance_screen": screen,
    }


@lru_cache(maxsize=1)
def _official_mark_reference() -> bytes:
    """Use authenticated Drive and a content pin; no extra catalog read."""
    mark, mime = GoogleDriveClient().download_file(OFFICIAL_CHICAGO_MARK_DRIVE_ID)
    if (str(mime).lower() != "image/png" or not mark or len(mark) > 4 * 1024 * 1024
            or hashlib.sha256(mark).hexdigest() != OFFICIAL_CHICAGO_MARK_SHA256):
        raise ValueError("Official Chicago mark reference identity unverified")
    return mark


def watermark_existing_drive_asset(
    *,
    file_id: str,
    filename: str,
    mime_type: str = "",
    profile_name: str = "",
) -> dict[str, Any]:
    drive_id = str(file_id or "").strip()
    if not drive_id:
        raise ValueError("google_drive_file_id is required")
    if not profile_requires_watermark(profile_name):
        return {
            "ok": True,
            "skipped": True,
            "watermarked": False,
            "google_drive_file_id": drive_id,
        }
    content, detected_mime = GoogleDriveClient().download_file(drive_id)
    effective_mime = str(mime_type or detected_mime or "application/octet-stream")
    screen = screen_asset(
        content=content, filename=filename, mime_type=effective_mime,
        profile_name=profile_name,
    )
    if eligible_official_mark_review(screen, effective_mime):
        try:
            screen = review_existing_photo_official_mark(
                content=content, filename=filename, mime_type=effective_mime,
                initial=screen, reference=_official_mark_reference(),
            )
        except Exception:
            # Missing/changed reference is not permission to use the source.
            pass
    elif screen["decision"] == "review":
        # Crop review may clear a non-logo hold. An official-mark review that
        # stays held must not fall through to this looser second look.
        screen = review_existing_photo_overlay(content=content, filename=filename,
            mime_type=effective_mime, profile_name=profile_name, initial=screen)
    if screen["decision"] != "clean":
        raise ValueError(
            f"Asset held for third-party overlay review ({screen['decision']}): "
            f"{screening_note(screen)}. No branded derivative was created."
        )
    spec = classify_library_file(filename=filename or "asset", mime_type=effective_mime)
    if screen.get("official_mark_verified") is True:
        # Already contains the independently verified official mark. The normal
        # derivative upload preserves every source byte rather than drawing a
        # second logo; the actual original Drive identity remains its lineage.
        branded = {"bytes": content, "filename": filename or "asset",
                   "mime_type": effective_mime, "watermarked": True}
    else:
        branded = _watermark_payload(
            content=content,
            filename=filename or "asset",
            mime_type=effective_mime,
            profile_name=profile_name,
        )
    if branded.get("watermarked") is not True:
        raise RuntimeError("Required watermark could not be applied; derivative not uploaded")
    output_bytes = bytes(branded.get("bytes") or b"")
    output_filename = str(branded.get("filename") or filename or "asset")
    output_mime = str(branded.get("mime_type") or effective_mime)
    uploaded = GoogleDriveClient().upload_and_share(
        spec["folder_id"],
        output_filename,
        output_bytes,
        output_mime,
    )
    output_id = str(uploaded.get("id") or "").strip()
    if not output_id:
        raise RuntimeError("Google Drive watermarked derivative upload did not return a file id")
    return {
        "ok": True,
        "watermarked": True,
        "watermark_profile": profile_name,
        "google_drive_file_id": output_id,
        "google_drive_url": drive_asset_url(output_id),
        "web_view_link": uploaded.get("webViewLink") or f"https://drive.google.com/file/d/{output_id}/view",
        "filename": output_filename,
        "mime_type": output_mime,
        "file_size_bytes": len(output_bytes),
        "source_google_drive_file_id": drive_id,
        "existing_first_party_mark_verified": screen.get("official_mark_verified") is True,
        **({"overlay_reference_sha256": screen["reference_sha256"],
            "source_sha256": screen["source_sha256"]} if screen.get("official_mark_verified") is True else {}),
    }


def trash_studio_library_asset(*, file_id: str) -> dict[str, Any]:
    drive_id = str(file_id or "").strip()
    if not drive_id:
        raise ValueError("google_drive_file_id is required")
    drive = GoogleDriveClient()
    try:
        result = drive.trash_file(drive_id)
    except Exception as exc:
        status = getattr(getattr(exc, "response", None), "status_code", 0)
        message = str(exc).lower()
        if status in (404, 410) or "404" in message or "not found" in message:
            return {
                "ok": True,
                "google_drive_file_id": drive_id,
                "trashed": True,
                "already_gone": True,
            }
        raise
    return {
        "ok": True,
        "google_drive_file_id": drive_id,
        "trashed": bool(result.get("trashed")),
    }


def rename_studio_library_asset(*, file_id: str, filename: str) -> dict[str, Any]:
    drive_id = str(file_id or "").strip()
    name = str(filename or "").strip()
    if not drive_id:
        raise ValueError("google_drive_file_id is required")
    if not name:
        raise ValueError("filename is required")
    drive = GoogleDriveClient()
    result = drive.rename_file(drive_id, name)
    return {
        "ok": True,
        "google_drive_file_id": drive_id,
        "filename": str(result.get("name") or name),
    }
