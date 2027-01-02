"""Fail-closed visual provenance screen for newly ingested Studio images and clips.

Checks *visible overlays* only, not underlying rights or image metadata.
Raw media is never modified. An uncertain/failed scan requires review.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import logging
import subprocess
import tempfile
from pathlib import Path
from collections import OrderedDict
from threading import Lock
from time import monotonic
from typing import Any

from PIL import Image, ImageOps, UnidentifiedImageError

from a3.openai_classify import classify_asset

logger = logging.getLogger(__name__)
SIGNATURE = "QA-ASSET-THIRD-PARTY-OVERLAY"
MAX_FRAMES = 5
MAX_IMAGE_PIXELS = 90_000_000
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

_PROMPT = """You are the Studio library's visual provenance preflight.
Analyze EVERY supplied frame/photo for *visibly embedded third-party overlays*.
Return only JSON: {"decision":"clean|review|blocked",
"indicators":["watermark|logo|copyright_credit|source_url|social_handle|contact_detail|qr_code|other"],
"evidence":"brief visual evidence, including approximate location in frame"}.

BLOCKED: an unmistakable third-party stock-photo/video watermark, creator/studio mark,
embedded copyright/photographer/source credit, publisher/website URL, social account
handle, phone/email/contact overlay, QR code or third-party branded corner bug.
REVIEW: similar but ambiguous/partially obscured overlays, or uncertainty about
the text/logo. CLEAN: confidently no disallowed overlay visible in the supplied media.
Third-party names *in the pictured environment* (store signs, billboards,
street signs, building facades, vehicle brands) are NOT overlays.
Ordinary scene text is not an overlay. Marketing/promotional copy that is the
subject of the photo (slogans, event titles, "have you ever been here", menu
boards, posters as pictured content) is scene text — NOT a photographer credit,
stock watermark, corner bug, or third-party rights overlay.
Do not flag first-party ChicagoShining, New York Shining, Los Angeles Shining,
Miami Shining, or Shining Cities marks. These marks are allowed solely for this
visual-overlay check, not as proof of rights.
Do not infer overlays from the file name or unseen frames. Do not claim to
have checked the entire video; these are representative samples.
When uncertain choose review, not clean. No removal or editing of any marks."""

_ALLOWED_INDICATORS = {
    "watermark", "logo", "copyright_credit", "source_url",
    "social_handle", "contact_detail", "qr_code", "other",
}


def _review(reason: str, frames: int = 0) -> dict[str, Any]:
    return {
        "signature": SIGNATURE, "decision": "review",
        "indicators": [], "evidence": str(reason)[:300],
        "frames_checked": frames,
    }


def normalize_screen_result(raw: Any, *, frames_checked: int) -> dict[str, Any]:
    """Never turn a malformed or contradictory model response into approval."""
    if not isinstance(raw, dict):
        return _review("Invalid visual-screen response", frames_checked)
    decision = str(raw.get("decision") or "").strip().lower()
    indicators = raw.get("indicators")
    if decision not in {"clean", "review", "blocked"} or not isinstance(indicators, list):
        return _review("Invalid visual-screen decision", frames_checked)
    if len(indicators) > 12 or any(str(tag) not in _ALLOWED_INDICATORS for tag in indicators):
        return _review("Invalid visual-screen indicator", frames_checked)
    indicators = list(dict.fromkeys(str(tag) for tag in indicators))
    evidence = str(raw.get("evidence") or "").strip()[:300]
    if decision == "clean" and (indicators or not evidence):
        return _review("Contradictory or unexplained clean screen", frames_checked)
    if decision == "blocked" and (not indicators or not evidence):
        return _review("Missing evidence for blocked screen", frames_checked)
    return {
        "signature": SIGNATURE, "decision": decision,
        "indicators": indicators, "evidence": evidence,
        "frames_checked": frames_checked,
    }


def media_requires_screen(filename: str, mime_type: str, route: str = "") -> bool:
    """Catch mislabeled octet-stream photos and intended branding assets too."""
    ext = Path(str(filename or "")).suffix.lower()
    mime = str(mime_type or "").lower()
    return (
        route == "branding"
        or mime.startswith(("image/", "video/"))
        or ext in {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif",
                   ".gif", ".avif", ".mp4", ".mov", ".m4v", ".webm"}
    )


def _photo_jpeg(data: bytes, filename: str = "") -> bytes:
    try:
        with Image.open(io.BytesIO(data)) as source:
            source.seek(0)
            image = ImageOps.exif_transpose(source)
            if image.width * image.height > MAX_IMAGE_PIXELS:
                raise ValueError("Image dimensions exceed safe visual-screen limit")
            image.thumbnail((1280, 1280))
            if image.mode != "RGB":
                image = image.convert("RGB")
            output = io.BytesIO()
            image.save(output, format="JPEG", quality=78)
            return output.getvalue()
    except (UnidentifiedImageError, OSError):
        # Pillow may lack HEIC/HEIF/AVIF codecs on a runner; ffmpeg is bundled.
        if Path(filename or "").suffix.lower() not in {".heic", ".heif", ".avif"}:
            raise
        with tempfile.TemporaryDirectory(prefix="studio-image-screen-") as folder:
            source = Path(folder) / ("source" + Path(filename).suffix.lower())
            source.write_bytes(data)
            frame = subprocess.run(
                ["ffmpeg", "-hide_banner", "-loglevel", "error",
                 "-i", str(source), "-frames:v", "1", "-vf",
                 "scale='min(1280,iw)':-2", "-f", "image2pipe",
                 "-vcodec", "mjpeg", "-"],
                capture_output=True, timeout=45, check=True,
            )
            if not frame.stdout:
                raise ValueError("HEIC image could not be decoded for screen")
            return frame.stdout


def _video_jpegs(content: bytes, filename: str) -> list[bytes]:
    suffix = Path(filename).suffix.lower()
    if suffix not in {".mp4", ".mov", ".m4v", ".webm"}:
        suffix = ".mp4"
    with tempfile.TemporaryDirectory(prefix="studio-visual-screen-") as folder:
        path = Path(folder) / ("source" + suffix)
        path.write_bytes(content)
        duration_probe = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
            capture_output=True, text=True, timeout=30, check=True,
        )
        duration = float((duration_probe.stdout or "").strip())
        if not 0 < duration < 24 * 3600:
            raise ValueError("Video duration could not be verified")
        offsets = sorted({round(min(max(0, duration - 0.05), duration * p), 2)
                          for p in (0.02, 0.25, 0.5, 0.75, 0.95)})
        samples = []
        for position in offsets[:MAX_FRAMES]:
            frame = subprocess.run(
                ["ffmpeg", "-hide_banner", "-loglevel", "error", "-ss", str(position),
                 "-i", str(path), "-frames:v", "1",
                 "-vf", "scale='min(960,iw)':-2",
                 "-f", "image2pipe", "-vcodec", "mjpeg", "-"],
                capture_output=True, timeout=45, check=True,
            )
            if frame.stdout:
                samples.append(frame.stdout)
        return samples


def review_existing_photo_overlay(*, content: bytes, filename: str, mime_type: str,
                                  profile_name: str, initial: dict[str, Any]) -> dict[str, Any]:
    """Resolve ambiguous first-pass photo evidence without masking any pixels.

    This is a second, higher-resolution review, not a rights or hold override.
    Explicit third-party blocks and unavailable/invalid initial screens stay held.
    """
    if (initial.get("decision") != "review" or initial.get("frames_checked") != 1
            or not initial.get("indicators") or not initial.get("evidence")
            or not str(mime_type or "").lower().startswith("image/")):
        return initial
    try:
        with Image.open(io.BytesIO(content)) as src:
            im=ImageOps.exif_transpose(src).convert("RGB")
            w,h=im.size
            if w*h>MAX_IMAGE_PIXELS or min(w,h)<512:
                return initial
            # Four overlapping quadrants preserve every pixel in the frame.
            # Higher-resolution crops reveal small marks lost in the overview.
            crops=[(0,0,(w*3+3)//5,(h*3+3)//5),
                   (w*2//5,0,w,(h*3+3)//5),
                   (0,h*2//5,(w*3+3)//5,h),
                   (w*2//5,h*2//5,w,h)]
            samples=[_photo_jpeg(content,filename)]
            for bounds in crops:
                tile=im.crop(bounds)
                tile.thumbnail((1600,1600))
                out=io.BytesIO()
                tile.save(out,format="JPEG",quality=92)
                samples.append(out.getvalue())
        prompt=(_PROMPT+"\nIndependent detailed review of ONE photo: image 1 is the full overview; "
                "images 2–5 are overlapping top-left, top-right, bottom-left and bottom-right crops. "
                "Examine the whole image and all crops. Resolve any ambiguous visible overlay with "
                "specific location and actual text or scene context. A clean answer must explicitly "
                "explain why the apparent mark is an allowed first-party mark or physical scene content, "
                "or why no overlay exists. Never assume an illegible mark is first-party. "
                "Any disallowed or unresolved mark remains blocked/review. "
                "Profile context: "+str(profile_name or "Unspecified")[:100])
        result=classify_asset(prompt,image_urls=[
            "data:image/jpeg;base64,"+base64.b64encode(b).decode("ascii") for b in samples],
            max_output_tokens=550)
        detailed=normalize_screen_result(result.get("parsed"),frames_checked=1)
        if detailed["decision"]=="clean":
            detailed["evidence"]=("Detailed full-photo + four overlapping crop review: "+
                                  detailed["evidence"])[:300]
        return detailed
    except Exception as exc:
        logger.warning("%s detailed review unavailable: %s",SIGNATURE,type(exc).__name__)
        return initial

# Exact authenticated official small Chicago watermark, independently confirmed
# from its Drive metadata. A changed file is not a trusted reference by default.
OFFICIAL_CHICAGO_MARK_DRIVE_ID = "1WQyd5W1__HkaEkWyC38IMErW8702Rd4u"
OFFICIAL_CHICAGO_MARK_SHA256 = "2199893b2668e976e350631e5386e33aece14d0b96a77907538ab67bbf50b344"
_REFERENCE_CACHE: OrderedDict[str, tuple[float, dict[str, Any]]] = OrderedDict()
_REFERENCE_CACHE_LOCK = Lock()
_REFERENCE_REVIEW_TTL = 1800.0
_REFERENCE_REVIEW_MAX = 32


def eligible_official_mark_review(initial: dict[str, Any], mime_type: str) -> bool:
    """Only an existing, single-photo ambiguous logo/watermark is eligible."""
    indicators = initial.get("indicators")
    return (
        initial.get("decision") == "review"
        and initial.get("frames_checked") == 1
        and isinstance(indicators, list) and bool(indicators)
        and all(tag in {"logo", "watermark"} for tag in indicators)
        and bool(str(initial.get("evidence") or "").strip())
        and str(mime_type or "").lower() in {"image/jpeg", "image/png", "image/webp"}
    )


def _detail_jpeg(image: Image.Image, size: int = 1440) -> bytes:
    image = image.copy()
    image.thumbnail((size, size))
    stream = io.BytesIO()
    image.convert("RGB").save(stream, format="JPEG", quality=90)
    return stream.getvalue()


def review_existing_photo_official_mark(*, content: bytes, filename: str,
                                        mime_type: str, initial: dict[str, Any],
                                        reference: bytes) -> dict[str, Any]:
    """Reference-aware second look, not an ownership or rights override.

    Requires the exact pinned reference plus all-photo independent coverage.
    Cache only byte-bound visual results, never authorization or owner state.
    The original block, other overlay types, or unresolved evidence stay held.
    """
    if not eligible_official_mark_review(initial, mime_type):
        return initial
    if not content or len(content) > 25 * 1024 * 1024 or not reference or len(reference) > 4 * 1024 * 1024:
        return initial
    if hashlib.sha256(reference).hexdigest() != OFFICIAL_CHICAGO_MARK_SHA256:
        return initial
    source_sha = hashlib.sha256(content).hexdigest()
    key = source_sha + ":" + OFFICIAL_CHICAGO_MARK_SHA256
    with _REFERENCE_CACHE_LOCK:
        cached = _REFERENCE_CACHE.get(key)
        if cached and monotonic() - cached[0] < _REFERENCE_REVIEW_TTL:
            _REFERENCE_CACHE.move_to_end(key)
            return dict(cached[1]) if cached[1].get("official_mark_verified") is True else initial
    try:
        with Image.open(io.BytesIO(content)) as source:
            if getattr(source, "n_frames", 1) != 1 or source.format not in {"JPEG", "PNG", "WEBP"}:
                return initial
            if source.width * source.height > MAX_IMAGE_PIXELS or min(source.size) < 512:
                return initial
            photo = ImageOps.exif_transpose(source).convert("RGB")
            w, h = photo.size
            # Overview and overlapping quadrants cover the entire photo, including
            # other possible disallowed marks. No masking/removal of any pixels.
            samples = [_detail_jpeg(photo, 1280)]
            for box in [(0, 0, (3*w+4)//5, (3*h+4)//5),
                        (2*w//5, 0, w, (3*h+4)//5),
                        (0, 2*h//5, (3*w+4)//5, h),
                        (2*w//5, 2*h//5, w, h)]:
                samples.append(_detail_jpeg(photo.crop(box)))
        with Image.open(io.BytesIO(reference)) as mark:
            if mark.width * mark.height > MAX_IMAGE_PIXELS or getattr(mark, "n_frames", 1) != 1:
                return initial
            ref = mark.convert("RGBA")
            ref.thumbnail((768, 768))
            # Put transparent official artwork on a neutral field; reference is
            # clearly a separate image, never a claim about the source pixels.
            field = Image.new("RGBA", ref.size, (36, 36, 36, 255))
            field.alpha_composite(ref)
            samples.append(_detail_jpeg(field, 768))

        prompt = (_PROMPT + "\nYou are comparing ONE existing ChicagoShining photo to a trusted official reference. "
                  "Images 1–5 are the full source and four overlapping top-left, top-right, bottom-left, "
                  "bottom-right crops. Image 6 is ONLY the independently authenticated official small "
                  "ChicagoShining mark reference. Inspect all five source images for ANY other overlay. "
                  "An allowed source mark must visibly match the actual specific shape, design, and "
                  "details of image 6; a corner position, gold color, brand name or profile alone "
                  "does NOT identify it. Never infer a match from the file name or expected profile. "
                  "If the source mark is illegible, altered, a conflicting logo, or any additional "
                  "disallowed/uncertain mark exists, return review/blocked. A clean result must "
                  "describe the distinctive matching visual details and mark location, and confirm "
                  "that no other disallowed or uncertain overlay appears in the source. "
                  "Return the normal JSON fields PLUS exact booleans: "
                  "\"official_reference_match\", \"all_source_regions_checked\", \"other_overlay_visible_or_uncertain\". "
                  "Only return official_reference_match=true if the exact logo is visibly present. "
                  "This checks a visible overlay only; it does not certify media ownership or licensing.")
        result = classify_asset(
            prompt,
            image_urls=["data:image/jpeg;base64," + base64.b64encode(x).decode("ascii") for x in samples],
            max_output_tokens=650,
        )
        raw = result.get("parsed")
        normalized = normalize_screen_result(raw, frames_checked=1)
        verified = (isinstance(raw, dict) and normalized["decision"] == "clean"
                    and raw.get("official_reference_match") is True
                    and raw.get("all_source_regions_checked") is True
                    and raw.get("other_overlay_visible_or_uncertain") is False)
        if verified:
            normalized.update({
                "official_mark_verified": True,
                "reference_sha256": OFFICIAL_CHICAGO_MARK_SHA256,
                "source_sha256": source_sha,
                "evidence": ("Authenticated official reference; complete source review: "
                             + normalized["evidence"])[:300],
            })
        elif normalized["decision"] == "blocked":
            # A second review may strengthen a hold; it never weakens an
            # unsupported, malformed, or ambiguous result.
            return normalized
        else:
            normalized = initial
        # Keep only a small timed result per exact bytes, with no media or DB
        # writes. Model/transport exceptions never enter the cache.
        if isinstance(raw, dict) and normalized["decision"] in {"clean", "review"}:
            with _REFERENCE_CACHE_LOCK:
                _REFERENCE_CACHE[key] = (monotonic(), dict(normalized))
                _REFERENCE_CACHE.move_to_end(key)
                while len(_REFERENCE_CACHE) > _REFERENCE_REVIEW_MAX:
                    _REFERENCE_CACHE.popitem(last=False)
        return normalized
    except Exception as exc:
        logger.warning("%s official-reference review unavailable: %s", SIGNATURE, type(exc).__name__)
        return initial


def screen_asset(*, content: bytes, filename: str, mime_type: str = "",
                 profile_name: str = "") -> dict[str, Any]:
    """Screen a new source upload before sharing/cataloging it.

    Every unsupported format, sampling error, model failure, or ambiguous result
    returns review rather than allowing the file into the production library.
    """
    mime = str(mime_type or "").lower()
    extension = Path(filename or "").suffix.lower()
    is_video = mime.startswith("video/") or extension in {".mp4", ".mov", ".m4v", ".webm"}
    is_image = mime.startswith("image/") or extension in {
        ".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".gif", ".avif",
    }
    if not content or not (is_video or is_image):
        return _review("Missing or unsupported visual media")
    try:
        frames = _video_jpegs(content, filename) if is_video else [_photo_jpeg(content, filename)]
        if not frames:
            return _review("No usable visual frames could be sampled")
        images = ["data:image/jpeg;base64," + base64.b64encode(frame).decode("ascii")
                  for frame in frames]
        result = classify_asset(
            _PROMPT + "\nProfile for first-party mark context: " + str(profile_name or "Unspecified")[:100],
            image_urls=images,
            max_output_tokens=550,
        )
        return normalize_screen_result(result.get("parsed"), frames_checked=len(frames))
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError,
            UnidentifiedImageError) as exc:
        logger.warning("%s screen requires review for %s: %s", SIGNATURE, filename, type(exc).__name__)
        return _review("Visual screening unavailable or inconclusive")
    except Exception:
        logger.exception("%s unexpected visual screening error for %s", SIGNATURE, filename)
        return _review("Visual screening unavailable or inconclusive")


def screening_note(result: dict[str, Any]) -> str:
    """Human-readable audit detail in existing Airtable metadata, bounded in size."""
    return (
        f"{SIGNATURE}: {result.get('decision', 'review').upper()} "
        f"[{', '.join(result.get('indicators') or []) or 'none'}]; "
        f"{str(result.get('evidence') or '')[:250]}; "
        f"frames_checked={int(result.get('frames_checked') or 0)}"
    )[:450]
