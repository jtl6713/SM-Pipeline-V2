"""Owned Studio native gallery completion; canonical Supabase, no provider calls.

The producer owns the same durable request as its video siblings. This builds
an exact review package, never a human approval. Keep original masters/crops.
"""
from __future__ import annotations

import hashlib
import io
import json
import re
from datetime import datetime, timezone
from urllib.parse import quote

from PIL import Image, ImageOps
import requests

from airtable.constants import MEDIA_ASSETS_TABLE
from branding.watermark import apply_watermark_bytes, brand_watermark_bytes
from integrations.google_drive import GoogleDriveClient
from integrations.r2_upload import R2UploadClient
from lettering.compositor import letter_jpeg_bytes, overlay_text_for_clip
from render.fields import field, field_str, parse_json_field
from supabase_pipeline import _rest

KEY = "SM_Studio_Native_Gallery_2873"
AUTHORITY = "studio_owner_uploaded_exact_source"
REC = re.compile(r"rec[A-Za-z0-9]{14}\Z")
CDN = "https://media.chicagoshining.com/"
TYPES = {"Instagram Carousel", "Facebook Photo Set"}
SIZE = (1080, 1350)
FANOUT_HOLD = "Recovery fanout requires separate safety verification before publishing."
FANOUT_RECEIPT = "SM_4522_Fanout_Media_Verification"


def _fanout_fields(fields):
    if fields.get("Do_Not_Publish") is not True or fields.get("Publish_Hold_Reason") != FANOUT_HOLD:
        return False
    return not any(v for k,v in fields.items() if k not in ("Publish_Hold_Reason","Publish_Hold_Source","Publish_Hold_Set_At","Publish_Hold_Actor") and re.search(
        r"(^|_)(hold|held|fence|rehold|re_hold)(_|$)|copyright|legal.?block|rights.?block|false_changes_requested_recovery", k, re.I))


def _fanout_hold(row):
    bag = row.get("error_messages") or {}
    return (row.get("do_not_publish") is True and row.get("publish_hold_source") == "pipeline"
            and row.get("publish_hold_reason") == FANOUT_HOLD and bool(row.get("publish_hold_set_at"))
            and _fanout_fields({**bag, "Do_Not_Publish": True})
            and row.get("auto_publish_enabled") is False and not row.get("publish_retry_eligible")
            and not any(row.get(k) for k in ("scheduled_post_date","publish_asset_url","platform_publish_response_text"))
            and not any(v for k,v in bag.items() if re.search(
                r"(attempt|dispatch|retry)_count$|(_container_id|_media_id|_post_id|_publish_id)$|publish_(started|locked)_at|_dispatch_at$|approval_receipt",k,re.I))
            and not bag.get(FANOUT_RECEIPT))



def meta_gallery(platform, output_type, mapping=""):
    return (platform == "Instagram" and (mapping == "Instagram Carousel" or output_type == "Carousel")
            or platform == "Facebook" and (mapping == "Facebook Photo Set" or output_type in {"Photo Set", "Multi-Image Post"}))


def owned_gallery(output):
    selected = parse_json_field(field(output, "Selected_Assets_JSON"))
    return (meta_gallery(field_str(output, "Platform"), field_str(output, "Studio_Output_Type"),
                         field_str(output, "Platform_Output_Type"))
            and isinstance(selected, dict) and selected.get("authority") == AUTHORITY)


def native_review_manifest_ready(output):
    """Structural proof only; Factory retains the linked-media and approval gates."""
    selected = parse_json_field(field(output, "Selected_Assets_JSON"))
    rendered = parse_json_field(field(output, "Render_Clip_List_JSON"))
    try:
        count = int(field(output, "Selected_Clip_Count") or 0)
    except (TypeError, ValueError):
        return False
    if not isinstance(selected, dict) or not isinstance(rendered, list):
        return False
    clips = selected.get("selected_clips")
    if not isinstance(clips, list) or len(clips) != count or len(rendered) != count or count < 1:
        return False
    def identity(clip):
        if not isinstance(clip, dict):
            return None
        try:
            order = int(clip.get("order") or 0)
        except (TypeError, ValueError):
            return None
        return (order, str(clip.get("media_asset_record_id") or clip.get("mediaAssetRecordId") or ""),
                str(clip.get("google_drive_file_id") or clip.get("googleDriveFileId") or ""),
                str(clip.get("url") or clip.get("src") or ""))
    tuples = [identity(c) for c in clips]
    if tuples != [identity(c) for c in rendered] or any(
            not t or t[0] != i or not REC.fullmatch(t[1]) or not re.fullmatch(r"[A-Za-z0-9_-]{15,}",t[2])
            or not t[3].startswith(CDN + "studio/previews/") or ".." in t[3]
            for i,t in enumerate(tuples,1)):
        return False
    return all(len({t[k] for t in tuples}) == count for k in (1,2,3))


def verified_gallery(output):
    if not owned_gallery(output) or not native_review_manifest_ready(output):
        return False
    selected = parse_json_field(field(output, "Selected_Assets_JSON"))
    marker = selected.get(KEY)
    return (isinstance(marker, dict) and marker.get("complete") is True
            and marker.get("human_approval_required") is True and marker.get("provider_writes") == 0
            and marker.get("slide_count") == len(selected["selected_clips"])
            and 2 <= marker["slide_count"] <= 10
            and bool(re.fullmatch(r"[0-9a-f]{64}", str(marker.get("package_sha256") or ""))))


def selected_body(clips):
    """A generated cover occupies slot one; no overflow warning or blocking."""
    return list(clips[:9])


def _stale_preapproval_record(output):
    """Airtable-shaped twin of the stale native preapproval fence."""
    selected = parse_json_field(field(output, "Selected_Assets_JSON")) or {}
    bag = field(output, "Error_Messages") or output.get("error_messages") or {}
    if not isinstance(bag, dict):
        bag = {}
    return (field_str(output, "Output_Status") == "In Production"
            and field_str(output, "Review_Status") == "Pending Review"
            and field_str(output, "Publish_Status") == "Ready to Publish"
            and field(output, "Publish_Retry_Eligible") is True
            and field(output, "Auto_Publish_Enabled") is not True
            and field(output, "Do_Not_Publish") is not True
            and not any(field(output, k) for k in (
                "Production_Approved_At", "Scheduled_Post_Date", "Studio_Scheduled_At",
                "YouTube_Scheduled_Publish_At", "Published_At", "Platform_Post_URL",
                "Platform_Publish_Response", "Publish_Asset_URL", "Final_File_URL",
                "Studio_Preview_URL", "Remotion_Job_ID", "Publish_Hold_Reason", "Publish_Hold_Source"))
            and not (isinstance(selected, dict) and selected.get(KEY))
            and not any(v for k, v in bag.items() if re.search(r"approval|publish|scheduled|render_claim|hold", k, re.I)))


def pending_gallery(output):
    publish = field_str(output, "Publish_Status")
    if (field_str(output, "Output_Status") not in {"In Production", "Ready for Review"}
            or field_str(output, "Render_Status") != "Native Photo Route"
            or (field(output, "Do_Not_Publish") is True and not _fanout_fields(output.get("fields") or {}))
            or field_str(output, "Review_Status") not in {"", "Pending", "Review Sent", "Pending Review"}
            or (publish not in {"", "Not Ready"} and not _stale_preapproval_record(output))):
        return False
    selected = parse_json_field(field(output, "Selected_Assets_JSON"))
    return (meta_gallery(field_str(output, "Platform"), field_str(output, "Studio_Output_Type"),
                         field_str(output, "Platform_Output_Type"))
            and isinstance(selected, dict) and selected.get("authority") == AUTHORITY
            and isinstance(selected.get("selected_clips"), list)
            and not (isinstance(selected.get(KEY), dict) and selected[KEY].get("complete") is True))


def _one(rows):
    if not isinstance(rows, list) or len(rows) != 1:
        raise RuntimeError("Native gallery exact canonical identity unavailable")
    return rows[0]


def _now():
    return datetime.now(timezone.utc).isoformat()


def _slide_id(output_id, order):
    return "rec" + hashlib.sha256(f"studio-gallery-2873:{output_id}:{order}".encode()).hexdigest()[:14]


def _owned(asset, profile, drive):
    return (asset.get("active") is True and asset.get("do_not_use") is False
            and asset.get("asset_status") == "Available" and asset.get("google_drive_file_id") == drive
            and asset.get("metadata", {}).get("rights_status") in {"Owned", "Licensed", "Public Domain"}
            and asset.get("metadata", {}).get("content_profile_airtable_id") == profile)


def _safe_output(row):
    bag = row.get("error_messages") or {}
    return (row.get("platform_output_type") in TYPES
            and row.get("output_status") in {"In Production", "Ready for Review"}
            and row.get("render_status") == "Native Photo Route"
            and row.get("review_status") in {None, "", "Review Sent", "Pending", "Pending Review"}
            and row.get("publish_status") in {None, "", "Not Ready"}
            and (row.get("do_not_publish") is False or _fanout_hold(row)) and not row.get("auto_publish_enabled")
            and not any(row.get(k) for k in ("test_run_id", "studio_scheduled_at", "youtube_scheduled_publish_at",
                    "published_at", "platform_post_url", "platform_publish_response"))
            and not any(bag.get(k) for k in ("Studio_Render_Review_Hold_Active", "Factory_Review_Handoff_Safety_Hold_At",
                    "SM_2618_Creative_QA_Hold", "Platform_Post_ID", "Platform_Media_ID", "IG_Carousel_Parent_Container_ID",
                    "Publish_Locked_At", "Publish_Started_At", "Studio_Publish_Dispatch_At",
                    "Publish_Attempt_Count", "Studio_Publish_Attempt_Count", "Studio_Publish_Dispatch_Count")))


def _cover_jpeg(data):
    # Do not crop lettering from a portrait cover. Preserve the entire design.
    with Image.open(io.BytesIO(data)) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
        contained = ImageOps.contain(image, SIZE, Image.Resampling.LANCZOS)
        canvas = Image.new("RGB", SIZE, (15, 24, 37))
        canvas.paste(contained, ((SIZE[0]-contained.width)//2, (SIZE[1]-contained.height)//2))
        out = io.BytesIO()
        canvas.save(out, format="JPEG", quality=94)
        return out.getvalue()


def _image_proof(data):
    if not isinstance(data, bytes) or not 0 < len(data) <= 8 * 1024 * 1024:
        raise RuntimeError("Native gallery image byte budget exceeded")
    with Image.open(io.BytesIO(data)) as image:
        if image.format != "JPEG" or image.size != SIZE:
            raise RuntimeError("Native gallery image geometry mismatch")
        image.verify()
    return hashlib.sha256(data).hexdigest()


def _prepare_body_jpeg(data):
    """Normalize a verified high-resolution 4:5 JPEG for review, not its source.

    Some older crop receipts report 1080x1350 while the exact owned Drive
    bytes are 2160x2700. A resize of a matching aspect is safe; a wrong
    aspect, undersized source, non-JPEG or corrupt image is not.
    """
    if not isinstance(data, bytes) or not 0 < len(data) <= 8 * 1024 * 1024:
        raise RuntimeError("Native gallery source image byte budget exceeded")
    with Image.open(io.BytesIO(data)) as source:
        width, height = source.size
        if (source.format != "JPEG" or width * SIZE[1] != height * SIZE[0]
                or width < SIZE[0] or height < SIZE[1]
                or width * height > 16_000_000):
            raise RuntimeError(f"Native gallery source geometry invalid: {source.format} {width}x{height}")
        source.verify()
    with Image.open(io.BytesIO(data)) as source:
        # The exact crop is already oriented. Reject rotated EXIF rather than
        # silently changing the effective crop or letter/watermark positions.
        if source.getexif().get(274, 1) != 1:
            raise RuntimeError("Native gallery source orientation invalid")
        source.load()
        if source.size == SIZE:
            _image_proof(data)
            return data
        out = io.BytesIO()
        source.convert("RGB").resize(SIZE, Image.Resampling.LANCZOS).save(
            out, format="JPEG", quality=95, optimize=True)
    normalized = out.getvalue()
    _image_proof(normalized)
    return normalized



LARGE_CROP_BYTES = 24 * 1024 * 1024
LARGE_CROP_PIXELS = 84_000_000
DRAFT_PIXELS = 16_000_000


def _large_crop_receipt(asset, crop, clip, master, rid, destination):
    """Only allow the larger input budget for exact hash-bound Item 4 bytes."""
    meta=asset.get("metadata") or {}
    proof=meta.get("artifact_lifecycle_v1") or {}
    preview=crop.get("preview_artifact_lifecycle_v1") or {}
    size=proof.get("output_bytes")
    sha=proof.get("output_sha256")
    drive=crop.get("drive_file_id")
    source=master.get("source_google_drive_file_id") or master.get("google_drive_file_id")
    aid=master.get("media_asset_record_id")
    sid=clip.get("source_asset_id")
    tid=crop.get("transfer_id")
    if not (type(size) is int and 8*1024*1024 < size <= LARGE_CROP_BYTES
            and asset.get("file_size_bytes")==size and re.fullmatch(r"[a-f0-9]{64}",str(sha or ""))
            and proof.get("producer")=="item4.platform_variant" and proof.get("provider")=="google_drive"
            and proof.get("schema_version")==1 and proof.get("recipe_version")=="fill-crop-v2"
            and proof.get("aspect_ratio")==crop.get("aspect_ratio")=="4:5"
            and proof.get("target_dimensions")=={"width":1080,"height":1350}
            and crop.get("width")==1080 and crop.get("height")==1350
            and proof.get("transfer_id")==meta.get("studio_transfer_id")==tid=="ITEM4-VARIANT-fill-crop-v2-"+rid+"-"+str(sid)+"-4x5"
            and isinstance(drive,str) and re.fullmatch(r"[A-Za-z0-9_-]{15,}",drive)
            and proof.get("provider_file_id")==asset.get("google_drive_file_id")==clip.get("google_drive_file_id")==drive
            and crop.get("production_request_record_id")==rid and asset.get("airtable_record_id")==crop.get("media_asset_record_id")
            and source and aid and sid and master.get("id")==sid==crop.get("source_asset_id")==proof.get("source_asset_identity")
            and source==crop.get("source_drive_file_id")==proof.get("source_drive_file_id")
            and aid==crop.get("source_media_asset_id")==proof.get("source_media_asset_id")==clip.get("media_asset_record_id")
            and clip.get("url")==crop.get("preview_url") and destination in (crop.get("target_production_request_output_ids") or [])
            and preview.get("schema_version")==1 and preview.get("producer")=="item4.preview" and preview.get("provider")=="r2"
            and preview.get("transfer_id")==tid and preview.get("production_request_record_id")==rid
            and preview.get("source_drive_file_id")==drive and preview.get("provider_key")==crop.get("preview_r2_key")
            and preview.get("content_type")=="image/jpeg" and preview.get("upload_receipt_verified") is True
            and preview.get("output_bytes")==size and preview.get("output_sha256")==sha):
        raise RuntimeError("Native gallery large crop provenance unverified")
    return size,sha


def _download_verified_large_crop(drive, fid, size, sha):
    """Bound provider reads before buffering, verify exact bytes and revision."""
    fields="id,mimeType,size,trashed,modifiedTime"
    before=drive.get_file(fid,fields=fields)
    if (before.get("id")!=fid or before.get("trashed") is not False or before.get("mimeType")!="image/jpeg"
            or str(before.get("size"))!=str(size)):
        raise RuntimeError("Native gallery large crop Drive metadata differs")
    received=bytearray()
    with requests.get("https://www.googleapis.com/drive/v3/files/"+fid,
                      params={"alt":"media","supportsAllDrives":"true"},
                      headers={"Authorization":"Bearer "+drive.access_token()},
                      stream=True,timeout=(5,60),allow_redirects=False) as response:
        if response.status_code!=200 or response.headers.get("Content-Type","").split(";")[0].lower()!="image/jpeg":
            raise RuntimeError("Native gallery large crop Drive read failed")
        for chunk in response.iter_content(65536):
            if len(received)+len(chunk)>size:
                raise RuntimeError("Native gallery large crop byte budget exceeded")
            received.extend(chunk)
    data=bytes(received)
    if len(data)!=size or hashlib.sha256(data).hexdigest()!=sha or drive.get_file(fid,fields=fields)!=before:
        raise RuntimeError("Native gallery large crop Drive receipt mismatch")
    return data


def _verified_draft_extent(original, draft_size, draft_result, mode):
    """JPEG decoder subsampling can round the buffer up by one sample.

    Validate Pillow's reported source sampling extent against the original
    exact 4:5 geometry and a legal JPEG decoder scale. Never infer an aspect
    from rounding alone, or accept a shifted/cropped decoder box.
    """
    ow, oh = original
    w, h = draft_size
    if (w * h > DRAFT_PIXELS or w < SIZE[0] or h < SIZE[1]
            or ow * oh > LARGE_CROP_PIXELS or ow < SIZE[0] or oh < SIZE[1]
            or ow * SIZE[1] != oh * SIZE[0]):
        raise RuntimeError("Native gallery large crop decoder draft budget or geometry invalid")
    # No decoder transform is safe only when the entire original is already
    # within the ordinary decoded pixel budget.
    if draft_result is None:
        if draft_size == original:
            return None
        raise RuntimeError("Native gallery large crop decoder draft extent invalid")
    if (not isinstance(draft_result, tuple) or len(draft_result) != 2
            or draft_result[0] != mode):
        raise RuntimeError("Native gallery large crop decoder draft extent invalid")
    box = draft_result[1]
    if (not isinstance(box, tuple) or len(box) != 4
            or any(type(v) not in (int, float) for v in box)):
        raise RuntimeError("Native gallery large crop decoder draft extent invalid")
    for scale in (1, 2, 4, 8):
        expected_size = ((ow + scale - 1) // scale, (oh + scale - 1) // scale)
        expected_box = (0, 0, ow / scale, oh / scale)
        if draft_size == expected_size and box == expected_box:
            # Retain the prior resize path for exact integer geometry, so
            # existing content-addressed gallery bytes remain unchanged.
            return None if expected_box == (0, 0, w, h) else expected_box
    raise RuntimeError("Native gallery large crop decoder draft extent invalid")


def _prepare_verified_large_body_jpeg(data, size, sha):
    """Decode a verified matching-aspect JPEG using decoder-level subsampling.

    Full input geometry remains bounded. The decoder is asked to downsample
    before load, and its resulting dimensions must independently fit the
    ordinary 16M-pixel budget; no uncapped full-resolution pixel allocation.
    Decoder rounding can pad the buffer; the exact fractional sampling box
    preserves the full original 4:5 composition without including that padding.
    Original Drive bytes and exact crop are never changed.
    """
    if not isinstance(data,bytes) or not 0<len(data)==size<=LARGE_CROP_BYTES or hashlib.sha256(data).hexdigest()!=sha:
        raise RuntimeError("Native gallery large crop byte receipt mismatch")
    with Image.open(io.BytesIO(data)) as source:
        original=source.size
        w,h=original
        if (source.format!="JPEG" or w*SIZE[1]!=h*SIZE[0] or w<SIZE[0] or h<SIZE[1]
                or w*h>LARGE_CROP_PIXELS or source.getexif().get(274,1)!=1):
            raise RuntimeError("Native gallery large crop geometry or orientation invalid")
        source.verify()
    with Image.open(io.BytesIO(data)) as source:
        if source.size != original or source.format != "JPEG":
            raise RuntimeError("Native gallery large crop original geometry changed")
        draft_result=source.draft("RGB",SIZE)
        draft_size=source.size
        box=_verified_draft_extent(original,draft_size,draft_result,source.mode)
        source.load()
        if source.size != draft_size:
            raise RuntimeError("Native gallery large crop decoder draft extent changed")
        out=io.BytesIO()
        decoded=source.convert("RGB")
        # Preserve existing exact integer-draft bytes (no new resize arguments).
        if box is None:
            resized=decoded.resize(SIZE,Image.Resampling.LANCZOS)
        else:
            resized=decoded.resize(SIZE,Image.Resampling.LANCZOS,box=box)
        resized.save(out,format="JPEG",quality=95,optimize=True)
    normalized=out.getvalue()
    _image_proof(normalized)
    return normalized


def _stale_native_preapproval(row):
    """Exact unapproved native route; a stale label is not publish authority."""
    bag=row.get("error_messages") or {}
    return (row.get("output_status")=="In Production" and row.get("review_status")=="Pending Review"
            and row.get("publish_status")=="Ready to Publish" and row.get("publish_retry_eligible") is True
            and row.get("auto_publish_enabled") is False and row.get("do_not_publish") is False
            and _safe_output({**row,"publish_status":"Not Ready"})
            and not any(row.get(k) for k in ("production_approved_at","scheduled_post_date","studio_scheduled_at",
                    "youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response",
                    "platform_publish_response_text","publish_asset_url","final_file_url","studio_preview_url","remotion_job_id",
                    "publish_hold_reason","publish_hold_source"))
            and not (row.get("selected_assets") or {}).get(KEY)
            and not any(v for k,v in bag.items() if re.search(r"approval|publish|scheduled|render_claim|hold",k,re.I)))


def _stage(uploader, data, parent_id):
    sha = _image_proof(data)
    key = f"studio/previews/watermarked/studio-gallery-2873/{parent_id}/{sha}.jpg"
    url = uploader.preview_url(key)
    if url != CDN + key:
        raise RuntimeError("Unexpected native gallery CDN namespace")
    # Immutable content address: same sibling bytes share the same object.
    uploader.put_object(key, data, "image/jpeg")
    with requests.get(url, stream=True, timeout=(5, 15), allow_redirects=False) as response:
        if response.status_code != 200 or response.headers.get("Content-Type", "").split(";")[0].lower() != "image/jpeg":
            raise RuntimeError("Native gallery CDN image unavailable")
        received = bytearray()
        for part in response.iter_content(65536):
            received.extend(part)
            if len(received) > 8 * 1024 * 1024:
                raise RuntimeError("Native gallery CDN byte budget exceeded")
    if _image_proof(bytes(received)) != sha:
        raise RuntimeError("Native gallery CDN image hash mismatch")
    return url, sha


def _clip(base, order, asset, drive, url, sha, cover=False):
    # Still manifests use both compatibility spellings for existing publishers.
    return {**base, "id": f"studio-gallery-{order}", "order": order, "url": url, "src": url,
            "media_asset_record_id": asset, "mediaAssetRecordId": asset,
            "google_drive_file_id": drive, "googleDriveFileId": drive,
            "aspect_ratio": "4:5", "media_kind": "photo", "mediaKind": "photo",
            "startFrame": order-1, "durationFrames": 1, "overlay": None, "caption": "",
            "watermarked": True, "lettered": True, "is_cover": cover, "sha256": sha}


def _crop_preview_geometry_ok(crop):
    """A superseded undersized crop must not keep a later verified crop ambiguous."""
    url = str((crop or {}).get("preview_url") or "")
    if not url.startswith(CDN + "studio/previews/") or ".." in url:
        return False
    try:
        with requests.get(url, stream=True, timeout=(5, 15), allow_redirects=False) as response:
            if response.status_code != 200 or response.headers.get("Content-Type", "").split(";")[0].lower() != "image/jpeg":
                return False
            received = bytearray()
            for part in response.iter_content(65536):
                received.extend(part)
                if len(received) > 8 * 1024 * 1024:
                    return False
        with Image.open(io.BytesIO(bytes(received))) as image:
            width, height = image.size
            return (image.format == "JPEG" and width * SIZE[1] == height * SIZE[0]
                    and width >= SIZE[0] and height >= SIZE[1])
    except (OSError, ValueError, requests.RequestException):
        return False


def _source_bound_crop(crop, clip, master):
    """A platform clip can identify the original, not the derived media row."""
    if not isinstance(master, dict):
        return False
    drive = master.get("source_google_drive_file_id") or master.get("google_drive_file_id")
    return bool(drive and crop.get("source_drive_file_id") == drive
                and clip["source_asset_id"] == master.get("id") == crop.get("source_asset_id")
                and master.get("media_asset_record_id") == clip["media_asset_record_id"] == crop.get("source_media_asset_id")
                and REC.fullmatch(str(crop.get("media_asset_record_id") or ""))
                and crop.get("width") == 1080 and crop.get("height") == 1350)


def _select_crop_receipt(crops, *, clip=None, request_id=None, master=None, destination=None):
    if not isinstance(crops, list) or not crops:
        raise RuntimeError("Native gallery crop receipts unavailable")
    if len(crops) == 1:
        return crops[0]
    verified = [crop for crop in crops if _crop_preview_geometry_ok(crop)]
    # Different valid revisions can have identical geometry. Only the stored
    # platform selection may disambiguate them. Never choose by queue order.
    if (len(verified) > 1 and isinstance(clip, dict) and REC.fullmatch(str(request_id or ""))
            and clip.get("source") == "studio_platform_variant" and clip.get("media_kind") == "photo"
            and clip.get("aspect_ratio") == "4:5" and clip.get("source_asset_id")
            and REC.fullmatch(str(clip.get("media_asset_record_id") or ""))
            and clip.get("google_drive_file_id") and clip.get("url")
            and clip.get("src", clip["url"]) == clip["url"]):
        verified = [c for c in verified
                    if c.get("production_request_record_id") == request_id
                    and c.get("source_asset_id") == clip["source_asset_id"]
                    and c.get("aspect_ratio") == "4:5"
                    and (c.get("media_asset_record_id") == clip["media_asset_record_id"]
                         or _source_bound_crop(c, clip, master))
                    and c.get("drive_file_id") == clip["google_drive_file_id"]
                    and c.get("preview_url") == clip["url"]]
        if len(verified) > 1 and all(_source_bound_crop(c, clip, master) for c in verified):
            # Use an exact placement when available. Repeated receipts can
            # represent one derivative. Never combine conflicting files or
            # fabricate a lifecycle receipt for the large-file verifier.
            if REC.fullmatch(str(destination or "")):
                scoped = [c for c in verified if isinstance(c.get("target_production_request_output_ids"), list)
                          and destination in c["target_production_request_output_ids"]]
                if scoped:
                    verified = scoped
            if len(verified) > 1:
                keys = ("production_request_record_id","source_asset_id","source_media_asset_id",
                        "source_drive_file_id","aspect_ratio","media_asset_record_id","drive_file_id",
                        "preview_url","width","height","transfer_id","preview_r2_key","preview_artifact_lifecycle_v1")
                if all(all(c.get(k) == verified[0].get(k) for k in keys) for c in verified):
                    # Identical input evidence; do not combine destination grants.
                    if all(c.get("target_production_request_output_ids") == verified[0].get("target_production_request_output_ids")
                           for c in verified):
                        return verified[0]
    if len(verified) != 1:
        raise RuntimeError("Native gallery crop identity ambiguous")
    return verified[0]


def _identical_large_preview_candidate(crops, *, clip, request_id, master, destination):
    """Select only repeated receipts for one exact declared large derivative.

    This does not accept the media. It avoids the ordinary 8 MiB geometry
    probe for identical large receipts, deferring authorization and full
    hash/geometry verification to the canonical large-crop path.
    """
    if (not isinstance(crops, list) or len(crops) < 2
            or not all(isinstance(c, dict) for c in crops)
            or not isinstance(clip, dict) or not REC.fullmatch(str(request_id or ""))
            or (destination is not None and not REC.fullmatch(str(destination)))
            or clip.get("source") != "studio_platform_variant" or clip.get("media_kind") != "photo"
            or clip.get("aspect_ratio") != "4:5" or not clip.get("source_asset_id")
            or not REC.fullmatch(str(clip.get("media_asset_record_id") or ""))
            or not clip.get("url") or clip.get("src", clip["url"]) != clip["url"]):
        return None
    first = crops[0]
    keys = ("production_request_record_id","source_asset_id","source_media_asset_id",
            "source_drive_file_id","aspect_ratio","media_asset_record_id","drive_file_id",
            "preview_url","width","height","transfer_id","preview_r2_key","preview_artifact_lifecycle_v1",
            "target_production_request_output_ids")
    if not all(all(c.get(k) == first.get(k) for k in keys) for c in crops):
        return None
    drive = first.get("drive_file_id")
    sid = clip["source_asset_id"]
    tid = "ITEM4-VARIANT-fill-crop-v2-"+request_id+"-"+str(sid)+"-4x5"
    grant = first.get("target_production_request_output_ids")
    key = first.get("preview_r2_key")
    preview = first.get("preview_artifact_lifecycle_v1")
    if (not _source_bound_crop(first,clip,master)
            or first.get("production_request_record_id") != request_id or first.get("aspect_ratio") != "4:5"
            or not isinstance(sid,str) or not re.fullmatch(r"[A-Za-z0-9_-]+",sid)
            or not isinstance(drive,str) or not re.fullmatch(r"[A-Za-z0-9_-]{15,}",drive)
            or drive != clip.get("google_drive_file_id")
            or not isinstance(grant,list) or not grant or not all(REC.fullmatch(str(d)) for d in grant)
            or (destination is not None and destination not in grant)
            or first.get("transfer_id") != tid
            or key != f"studio/previews/item4/{request_id}/{tid}-{drive}.jpg"
            or first.get("preview_url") != CDN+key or clip["url"] != CDN+key
            or not isinstance(preview,dict)
            or preview.get("schema_version") != 1 or preview.get("producer") != "item4.preview"
            or preview.get("provider") != "r2" or preview.get("transfer_id") != tid
            or preview.get("production_request_record_id") != request_id or preview.get("source_drive_file_id") != drive
            or preview.get("provider_key") != key or preview.get("content_type") != "image/jpeg"
            or preview.get("upload_receipt_verified") is not True
            or type(preview.get("output_bytes")) is not int
            or not 8*1024*1024 < preview["output_bytes"] <= LARGE_CROP_BYTES
            or not re.fullmatch(r"[a-f0-9]{64}",str(preview.get("output_sha256") or ""))):
        return None
    return first


def _gallery_crop_selection(crops, *, clip, request_id, master, destination):
    deferred = _identical_large_preview_candidate(crops,clip=clip,request_id=request_id,master=master,destination=destination)
    if deferred is not None:
        # The caller MUST use the canonical large-crop gate and full preview
        # hash; this is a candidate, not a technical acceptance receipt.
        return deferred, True
    return _select_crop_receipt(crops,clip=clip,request_id=request_id,master=master,destination=destination), False


def _verify_large_crop_preview(crop, size, sha):
    """Verify one immutable preview with a streaming hash (no large buffer)."""
    key = crop.get("preview_r2_key")
    url = crop.get("preview_url")
    if (not isinstance(key,str) or not re.fullmatch(r"studio/previews/item4/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.jpg",key)
            or url != CDN+key or type(size) is not int or not 8*1024*1024 < size <= LARGE_CROP_BYTES
            or not re.fullmatch(r"[a-f0-9]{64}",str(sha or ""))):
        raise RuntimeError("Native gallery large crop preview provenance unverified")
    measured=0
    digest=hashlib.sha256()
    with requests.get(url,stream=True,timeout=(5,60),allow_redirects=False) as response:
        if response.status_code != 200 or response.headers.get("Content-Type","").split(";")[0].lower() != "image/jpeg":
            raise RuntimeError("Native gallery large crop preview read failed")
        for part in response.iter_content(65536):
            measured += len(part)
            if measured > size:
                raise RuntimeError("Native gallery large crop preview byte budget exceeded")
            digest.update(part)
    if measured != size or digest.hexdigest() != sha:
        raise RuntimeError("Native gallery large crop preview receipt mismatch")


def _verified_cdn_bytes(url, sha):
    if not isinstance(url, str) or not url.startswith(CDN + "studio/previews/") or ".." in url:
        raise RuntimeError("Native gallery slide URL is outside the owned preview namespace")
    with requests.get(url, stream=True, timeout=(5, 15), allow_redirects=False) as response:
        if response.status_code != 200 or response.headers.get("Content-Type", "").split(";")[0].lower() != "image/jpeg":
            raise RuntimeError("Native gallery CDN image unavailable")
        received = bytearray()
        for part in response.iter_content(65536):
            received.extend(part)
            if len(received) > 8 * 1024 * 1024:
                raise RuntimeError("Native gallery CDN byte budget exceeded")
    data = bytes(received)
    if _image_proof(data) != sha:
        raise RuntimeError("Native gallery CDN image hash mismatch")
    return data


def _adopt_existing_review_slides(existing, oid, rid, pid):
    """Finish an already written unapproved review package without regenerating it.

    A later cover or crop identity change must not rewrite Review Sent slides.
    """
    if not isinstance(existing, list) or not 2 <= len(existing) <= 10:
        return None
    ordered = sorted(existing, key=lambda slide: int(slide.get("current_order") or 0))
    prepared, fingerprint = [], None
    for index, slide in enumerate(ordered, 1):
        fields = slide.get("fields") or {}
        marker = fields.get(KEY) or {}
        sha = str(marker.get("sha256") or "")
        url = str(fields.get("Final Image URL") or "")
        drive = str(fields.get("Google Drive File ID") or "")
        asset = str(fields.get("Asset_Family_Key") or "")
        package = str(marker.get("package_sha256") or "")
        if (slide.get("airtable_record_id") != _slide_id(oid, index)
                or slide.get("current_order") != index
                or slide.get("deleted_from_carousel") is not False
                or fields.get("Platform Output") != [oid]
                or fields.get("Content Item") != [pid]
                or fields.get("Approved For Final") is not False
                or fields.get("Shared_Asset_Approved") is not False
                or fields.get("Review Status") not in {"Review Sent", "Pending Review", "Pending"}
                or marker.get("request_id") != rid
                or marker.get("owned_media_verified") is not True
                or marker.get("human_approval_required") is not True
                or not re.fullmatch(r"[0-9a-f]{64}", sha)
                or not re.fullmatch(r"[0-9a-f]{64}", package)
                or not REC.fullmatch(asset)
                or not re.fullmatch(r"[A-Za-z0-9_-]{15,}", drive)
                or fields.get("Current Image URL") != url
                or not url.endswith("/" + sha + ".jpg")):
            return None
        if fingerprint is None:
            fingerprint = package
        elif fingerprint != package:
            return None
        _verified_cdn_bytes(url, sha)
        prepared.append(_clip({"asset_name": fields.get("Slide Name") or ("Generated cover" if index == 1 else f"Photo {index}")},
                              index, asset, drive, url, sha, index == 1))
    recomputed = hashlib.sha256(json.dumps([[c["order"], c["media_asset_record_id"], c["google_drive_file_id"], c["url"], c["sha256"]]
                                            for c in prepared], separators=(",", ":")).encode()).hexdigest()
    if recomputed != fingerprint or len({c["url"] for c in prepared}) != len(prepared):
        return None
    return prepared, fingerprint


def _same_slide(actual, desired):
    f = actual.get("fields") or {}
    return (actual.get("airtable_record_id") == desired["airtable_record_id"]
            and actual.get("deleted_from_carousel") is False
            and actual.get("current_order") == desired["current_order"]
            and all(f.get(k) == v for k, v in desired["fields"].items() if k not in
                    {"Review Status", "Approved For Final", "Shared_Asset_Approved"} )
            and f.get("Approved For Final") is False and f.get("Shared_Asset_Approved") is False)


LEGACY_HOLD = "SM_Native_Gallery_Preflight_Hold_2294"
LEGACY_DRAFT = "SM_Native_Gallery_Draft_Repair_2294"
LEGACY_RETIRED = "SM_Native_Gallery_Legacy_Superseded_2873"


def _legacy_candidate(row, clips):
    """Only an exact unapproved legacy inventory can be migrated.

    Never infer approval from a historical draft or remove an independent hold.
    """
    bag = row.get("error_messages") or {}
    proof = bag.get(LEGACY_HOLD)
    return (isinstance(proof, dict) and proof.get("issue_number") == 2294
            and proof.get("verification_status") == "not_yet_verified"
            and proof.get("publishing_authorized") is False
            and 2 <= len(clips) <= 9
            and row.get("selected_clip_count") == len(clips)
            and row.get("auto_publish_enabled") is False
            and not any(row.get(k) for k in ("scheduled_post_date", "publish_asset_url",
                      "platform_publish_response_text", "publish_retry_eligible"))
            and not any(bag.get(k) for k in ("SM_Factory_Supabase_Approval_Receipt",
                      "SM_Factory_Held_Review_Receipt", "Platform_Publish_Response",
                      "FB_Photo_ID", "IG_Child_Container_ID")))


def _legacy_id(number, order):
    return f"sb-native:2294:{number}:{order:02d}"


def _legacy_draft_matches(slide, clip, oid, number, order):
    f = slide.get("fields") or {}
    proof = f.get(LEGACY_DRAFT) or {}
    # A retired row retains its original source/order/receipt. No new receipt
    # or existing slide approval can be manufactured by this predicate.
    return (slide.get("airtable_record_id") == _legacy_id(number, order)
            and slide.get("current_order") == order and bool(slide.get("id"))
            and bool(slide.get("updated_at"))
            and f.get("Platform Output") == [oid] and f.get("PO_Output_ID") == [number]
            and f.get("Slide Number") == order
            and f.get("Final Image URL") == (clip.get("url") or clip.get("src"))
            and f.get("Asset_4x5_Public_URL") == f.get("Final Image URL")
            and str(f.get("Final Image URL") or "").startswith(CDN + "studio/previews/")
            and f.get("Asset_Family_Key") == clip.get("media_asset_record_id")
            and f.get("Google Drive File ID") == clip.get("google_drive_file_id")
            and f.get("Approved For Final") is False and f.get("Shared_Asset_Approved") is False
            and f.get("Review Status") == "Pending Review"
            and f.get("Asset_4x5_Public_Status") == "Ready"
            and not any(f.get(k) for k in ("FB_Photo_ID", "IG_Child_Container_ID", "Platform_Post_ID"))
            and proof.get("output_number") == number and proof.get("slide_order") == order
            and proof.get("source_asset") == clip.get("media_asset_record_id")
            and proof.get("variant_drive_file_id") == clip.get("google_drive_file_id")
            and proof.get("publishing_authorized") is False
            and proof.get("final_creative_approved") is False)


def _load_legacy_drafts(read, row, clips):
    expected = [_legacy_id(row["output_number"], i) for i in range(1, len(clips)+1)]
    rows = read("carousel_slides?airtable_record_id=in.(" + ",".join(quote(x) for x in expected)
                + ")&select=id,airtable_record_id,current_order,deleted_from_carousel,fields,updated_at&limit=10")
    if not isinstance(rows, list) or len(rows) != len(expected):
        raise RuntimeError("Legacy gallery exact draft inventory unavailable")
    by_id = {s["airtable_record_id"]: s for s in rows}
    if set(by_id) != set(expected):
        raise RuntimeError("Legacy gallery draft identity mismatch")
    ordered = [by_id[x] for x in expected]
    for i, (s, c) in enumerate(zip(ordered, clips), 1):
        if not _legacy_draft_matches(s, c, row["airtable_record_id"], row["output_number"], i):
            raise RuntimeError("Legacy gallery draft source or human approval changed")
        if s.get("deleted_from_carousel") is not False:
            retired = s.get("fields", {}).get(LEGACY_RETIRED) or {}
            if (s.get("deleted_from_carousel") is not True
                    or retired.get("output_record_id") != row["airtable_record_id"]
                    or retired.get("request_id") != row["selected_assets"]["production_request_record_id"]
                    or retired.get("human_approval_required") is not True):
                raise RuntimeError("Legacy gallery deletion not owned by this recovery")
    return ordered


def _retire_legacy_drafts(read, write, row, drafts, request_id, fingerprint):
    """Retire only exact old unapproved rows, retaining immutable history.

    A partial interruption is recoverable by the same package SHA. Never
    reactivate or retire another revision, or create duplicate active slides.
    """
    receipt = {"output_record_id": row["airtable_record_id"], "request_id": request_id,
               "package_sha256": fingerprint, "human_approval_required": True,
               "provider_writes": 0}
    if any(d.get("deleted_from_carousel") is True and d["fields"].get(LEGACY_RETIRED) != receipt for d in drafts):
        raise RuntimeError("Legacy gallery retirement belongs to a different package")
    for draft in drafts:
        f = draft["fields"]
        if draft.get("deleted_from_carousel") is True:
            continue
        latest = _one(read("platform_outputs?airtable_record_id=eq." + row["airtable_record_id"]
                           + "&select=*&limit=2"))
        if latest.get("updated_at") != row.get("updated_at") or not _safe_output(latest):
            raise RuntimeError("Legacy gallery output revision changed before retirement")
        changed = write("carousel_slides?id=eq." + quote(str(draft["id"]))
                        + "&airtable_record_id=eq." + quote(draft["airtable_record_id"])
                        + "&updated_at=eq." + quote(draft["updated_at"])
                        + "&deleted_from_carousel=eq.false", "PATCH",
                        {"deleted_from_carousel": True, "fields": {**f,
                         "Deleted From Carousel": True, LEGACY_RETIRED: receipt}, "updated_at": _now()})
        if not isinstance(changed, list) or len(changed) != 1:
            raise RuntimeError("Legacy gallery retirement CAS unverified")


def _legacy_caption(client, request, parent, row):
    caption = str(row.get("output_caption") or "")
    if caption.strip():
        return caption
    bag = row.get("error_messages") or {}
    if bag.get("Studio_Effective_Caption_Mode") != "AI decides":
        raise RuntimeError("Legacy gallery missing user-controlled caption")
    from studio_produce.steps import studio_market_for_request, theme_title, caption_locked
    from sai1.processor import process_request
    from p3.helpers import caption_with_hashtags
    if caption_locked(request):
        raise RuntimeError("Legacy gallery requires exact user caption")
    title = theme_title(request, parent)
    if not title:
        raise RuntimeError("Legacy gallery caption subject unavailable")
    result = process_request(title=title, market=studio_market_for_request(client, request, parent),
        covered_text="Unverified scene/season: write destination-planning copy, not claims about what the selected photos depict or current operating details.",
        needed=0, total=0)
    themes = result.get("themes") or {}
    text = str(themes.get("post_caption") or "").strip()
    if not result.get("processed") or not text or text.casefold() == title.strip().casefold():
        raise RuntimeError("Legacy gallery AI caption unavailable")
    return caption_with_hashtags(text, str(themes.get("hashtags") or ""))


# Only the three reviewed original Drive covers. A URL alone never proves
# ownership. Preserve the native rights, image, staging and review checks.
_DIRECT_GALLERY_4874 = {
    13320: ("recy1NldLtACSaXZa", "recHNFhAxGvyA7bGn", "reca8r2iH81fDLnxy", "recrODWPGzHMumVoT", "Instagram", "Carousel", "1s7oK_YqKiM9vlxT88XevoZNJbHVnZtuz"),
    13321: ("recrtCOxnjvQHgvTH", "recHNFhAxGvyA7bGn", "reca8r2iH81fDLnxy", "recUtu9JaM11LyaMB", "Facebook", "Multi-Image Post", "1s7oK_YqKiM9vlxT88XevoZNJbHVnZtuz"),
    13428: ("reclceXeO6pvckWqO", "rec9EZBnVSDmYpBVT", "recEvOpnxNkx8XbBn", "rec6VnkkWiunMiGOa", "Instagram", "Carousel", "1gguZmvneCtFs8dxrlvzUkveAKyXt8JWy"),
}


def _verified_direct_gallery(read, row, rid, pid, request_row, parent_row):
    n = row.get("output_number")
    scope = _DIRECT_GALLERY_4874.get(n)
    if not scope or not _stale_native_preapproval(row):
        return False
    oid, request, parent, dest, platform, kind, drive = scope
    extra = parent_row.get("extras") or {}
    selected = row.get("selected_assets") or {}
    if (row.get("airtable_record_id") != oid or request != rid or parent != pid
            or not request_row.get("id") or not parent_row.get("id")
            or parent_row.get("production_request_id") != request_row["id"]
            or row.get("content_item_id") != parent_row["id"]
            or row.get("platform") != platform or row.get("studio_output_type") != kind
            or selected.get("authority") != AUTHORITY or selected.get("production_request_record_id") != rid
            or selected.get("production_request_output_record_id") != (None if n == 13428 else dest)
            or extra.get("Thumbnail_Status") != "Generated"
            or extra.get("Thumbnail_Google_Drive_File_ID") != drive
            or parent_row.get("thumbnail_url") != "https://drive.google.com/uc?id="+drive+"&export=download"):
        return False
    links = read(f"production_request_outputs?platform_output_id=eq.{row['id']}&select=airtable_record_id,production_request_id,content_item_id,platform,output_type,enabled,aspect_ratio&limit=2")
    return (isinstance(links, list) and len(links) == 1 and isinstance(links[0], dict)
            and links[0].get("enabled") is True and links[0].get("airtable_record_id") == dest
            and links[0].get("production_request_id") == request_row["id"]
            and links[0].get("content_item_id") == parent_row["id"]
            and links[0].get("platform") == platform and links[0].get("output_type") == kind
            and links[0].get("aspect_ratio") == "4:5")


def complete_gallery(client, request, parent, output, *, require_owned=None, expected_revision=None, exact_original_drive_cover=None, recover_stale_preapproval=False):
    """Rebuild exact unapproved owner-uploaded gallery; retry uses fixed slide IDs."""
    cfg = client._settings
    def guard():
        if require_owned is not None:
            require_owned()
    def read(path):
        return _rest(cfg, path, "GET")
    def write(path, method, body, prefer="return=representation"):
        guard()
        return _rest(cfg, path, method, body, prefer=prefer)
    oid, pid, rid = output["id"], parent["id"], request["id"]
    if not all(REC.fullmatch(x) for x in (oid, pid, rid)):
        raise RuntimeError("Native gallery identity invalid")
    row = _one(read(f"platform_outputs?airtable_record_id=eq.{oid}&select=*&limit=2"))
    stale_preapproval = _stale_native_preapproval(row) and (
        require_owned is None
        or bool(recover_stale_preapproval and expected_revision is not None))
    if not _safe_output(row) and not stale_preapproval:
        raise RuntimeError("Native gallery not an unapproved safe production output")
    fanout = _fanout_hold(row)
    if require_owned is not None and (expected_revision is None or row != expected_revision or fanout or row.get("do_not_publish") is not False):
        raise RuntimeError("Native gallery governed exact revision changed")
    guard()
    selected = row.get("selected_assets") or {}
    if selected.get("authority") != AUTHORITY or selected.get("production_request_record_id") != rid:
        raise RuntimeError("Native gallery original selection not verified")
    parent_row = _one(read(f"content_items?airtable_record_id=eq.{pid}&select=id,content_profile_id,production_request_id,thumbnail_url,extras&limit=2"))
    request_row = _one(read(f"production_requests?airtable_record_id=eq.{rid}&select=id,promoted_content_item_id,master_assets,variant_status&limit=2"))
    if (parent_row["id"] != row.get("content_item_id") or request_row.get("promoted_content_item_id") != parent_row["id"]
            or parent_row.get("content_profile_id") != row.get("content_profile_id")
            or request_row.get("variant_status") != "Ready"):
        raise RuntimeError("Native gallery request/content/profile ownership mismatch")
    if fanout:
        link = _one(read(f"production_request_outputs?platform_output_id=eq.{row['id']}&select=production_request_id,content_item_id,platform,enabled,aspect_ratio&limit=2"))
        if (link.get("production_request_id") != request_row["id"] or link.get("content_item_id") != parent_row["id"]
                or link.get("platform") != row.get("platform") or link.get("enabled") is not True or link.get("aspect_ratio") != "4:5"
                or parent_row.get("production_request_id") != request_row["id"]):
            raise RuntimeError("Recovery fanout exact destination ownership unverified")
    profile = _one(read(f"content_profiles?id=eq.{row['content_profile_id']}&select=airtable_record_id&limit=2"))["airtable_record_id"]
    if not REC.fullmatch(profile):
        raise RuntimeError("Native gallery profile invalid")
    number = row["output_number"]
    selector = ("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."
                + quote(json.dumps([number])) + "&select=airtable_record_id,current_order,deleted_from_carousel,fields&limit=12")
    existing = read(selector)
    clips = selected.get("selected_clips")
    if not isinstance(clips, list) or not clips or not isinstance(existing, list):
        raise RuntimeError("Native gallery selected photos or slides unavailable")
    legacy = _legacy_candidate(row, clips)
    drafts = _load_legacy_drafts(read, row, clips) if legacy else []
    legacy_ids = {s["airtable_record_id"] for s in drafts if s.get("deleted_from_carousel") is False}
    if not legacy_ids.issubset({s["airtable_record_id"] for s in existing}):
        raise RuntimeError("Legacy gallery active inventory changed")
    existing = [s for s in existing if s["airtable_record_id"] not in legacy_ids]
    if any((s.get("fields") or {}).get(KEY, {}).get("request_id") != rid
           or s.get("airtable_record_id") != _slide_id(oid,s.get("current_order")) for s in existing):
        raise RuntimeError("Existing gallery belongs to another review revision")
    caption = _legacy_caption(client, request, parent, row) if legacy else str(row.get("output_caption") or "")
    if not caption.strip():
        raise RuntimeError("Native gallery caption unavailable")
    adopted = None if legacy else _adopt_existing_review_slides(existing, oid, rid, pid)
    if adopted:
        prepared, fingerprint = adopted
        skipped_duplicates = []
        slides = list(existing)
    else:
        target_body = len(selected_body(clips))
        # Walk selected sources in order; only skip byte-identical final images.
        # Preserve the original inventory and never pull unrelated assets.
        sources = request_row.get("master_assets") or []
        source_ids = {str(s.get("id")) for s in sources if isinstance(s, dict)}
        source_catalog = {str(s.get("id")):s for s in sources if isinstance(s,dict)}
        crop_rows = read(f"studio_media_transfer_queue?payload->>production_request_record_id=eq.{rid}"
                         "&payload->>aspect_ratio=eq.4%3A5&status=eq.Ready&select=payload&limit=100")
        if not isinstance(crop_rows, list):
            raise RuntimeError("Native gallery crop receipts unavailable")
        grouped_crops = {}
        for crop_row in crop_rows:
            crop = crop_row["payload"]
            grouped_crops.setdefault(str(crop.get("source_asset_id")), []).append(crop)
        selected_sources = {c["source_asset_id"]: c for c in clips
                            if isinstance(c, dict) and isinstance(c.get("source_asset_id"), str)}
        crop_map = {}
        deferred_large_sources = set()
        for key, crops in grouped_crops.items():
            if key not in selected_sources:
                continue
            crop, deferred_large = _gallery_crop_selection(crops,clip=selected_sources[key],request_id=rid,
                master=source_catalog.get(key),destination=selected.get("production_request_output_record_id"))
            crop_map[key] = crop
            if deferred_large:
                deferred_large_sources.add(key)
        cover_drive = (parent_row.get("extras") or {}).get("Thumbnail_Google_Drive_File_ID")
        cover_url = str(parent_row.get("thumbnail_url") or "")
        cover_status = (parent_row.get("extras") or {}).get("Thumbnail_Status")
        recovered_cover = cover_status == "Not Needed" and bool((parent_row.get("extras") or {}).get("Thumbnail_Prompt"))
        # Exact guarded original Drive identity still needs the same decoder,
        # rights checks and staged public full-byte hash proof.
        exact_drive = bool(require_owned is not None and expected_revision is not None
            and not fanout and exact_original_drive_cover
            and cover_drive == exact_original_drive_cover
            and cover_status == "Generated"
            and cover_url == "https://drive.google.com/uc?id="+cover_drive+"&export=download")
        if not exact_drive and stale_preapproval and require_owned is None and not fanout:
            exact_drive = _verified_direct_gallery(read, row, rid, pid, request_row, parent_row)
        if (not cover_drive or (not cover_url.startswith(CDN + "studio/previews/thumbnails/" + pid + "/") and not exact_drive)
                or (cover_status != "Generated" and not recovered_cover)):
            raise RuntimeError("Native gallery generated cover provenance missing")
        drive = GoogleDriveClient()
        uploader = R2UploadClient()
        watermark = brand_watermark_bytes(client)
        cover_raw, _ = drive.download_file(cover_drive, timeout=60)
        if len(cover_raw) > 16 * 1024 * 1024:
            raise RuntimeError("Native cover byte budget exceeded")
        if recovered_cover:
            with requests.get(cover_url, stream=True, timeout=(5, 15), allow_redirects=False) as response:
                if response.status_code != 200 or not response.headers.get("Content-Type", "").lower().startswith("image/"):
                    raise RuntimeError("Recovery fanout designed cover CDN unavailable")
                received = bytearray()
                for part in response.iter_content(65536):
                    received.extend(part)
                    if len(received) > 16 * 1024 * 1024:
                        raise RuntimeError("Recovery fanout cover byte budget exceeded")
            if hashlib.sha256(_cover_jpeg(bytes(received))).digest() != hashlib.sha256(_cover_jpeg(cover_raw)).digest():
                raise RuntimeError("Recovery fanout cover Drive and CDN bytes differ")
        prior_cover = read("media_assets?google_drive_file_id=eq."+quote(cover_drive)
                           +"&select=airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,metadata&limit=2")
        if not isinstance(prior_cover, list) or len(prior_cover)>1:
            raise RuntimeError("Native cover media identity ambiguous")
        if prior_cover:
            if not _owned(prior_cover[0], profile, cover_drive):
                raise RuntimeError("Existing cover rights or profile unverified")
            cover_id = prior_cover[0]["airtable_record_id"]
        else:
            guard()
            cover_asset, _ = client.upsert_record(MEDIA_ASSETS_TABLE, {
                "Asset Name": f"Studio generated cover {pid}", "Google Drive File ID": cover_drive,
                "Media_Class": "Image", "Asset_Status": "Available", "Active": True, "Do_Not_Use": False,
                "Rights_Status": "Owned", "Content_Profile": [profile],
            }, merge_field="Google Drive File ID")
            cover_id = cover_asset["id"]
            stored_cover = _one(read(f"media_assets?airtable_record_id=eq.{cover_id}&select=airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,metadata&limit=2"))
            if not _owned(stored_cover, profile, cover_drive):
                raise RuntimeError("Native cover media authority not verified")
        ids = [cover_id]
        prepared = []
        guard()
        url, sha = _stage(uploader, _cover_jpeg(cover_raw), pid)
        prepared.append(_clip({"asset_name":"Generated cover"}, 1, cover_id, cover_drive, url, sha, True))
        skipped_duplicates = []
        seen_sources = set()
        source_hashes = set()
        final_hashes = {sha}
        for clip in clips:
            if len(prepared) == target_body + 1:
                break
            if not isinstance(clip, dict) or clip.get("media_kind") != "photo" or not clip.get("source_asset_id"):
                raise RuntimeError("Native gallery must contain exact selected stills")
            source_id = clip["source_asset_id"]
            if source_id in seen_sources:
                raise RuntimeError("Native gallery duplicate source identity")
            seen_sources.add(source_id)
            crop = crop_map.get(source_id) or {}
            asset_id, drive_id = crop.get("media_asset_record_id"), crop.get("drive_file_id")
            if (source_id not in source_ids or not REC.fullmatch(str(asset_id or ""))
                    or not drive_id or crop.get("width") != 1080 or crop.get("height") != 1350):
                raise RuntimeError("Native gallery crop ownership or geometry not verified")
            asset = _one(read(f"media_assets?airtable_record_id=eq.{asset_id}&select=airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,file_size_bytes,metadata&limit=2"))
            if not _owned(asset, profile, drive_id):
                raise RuntimeError("Native gallery source is unavailable or rights unverified")
            if (legacy or fanout) and drive_id != clip.get("google_drive_file_id"):
                raise RuntimeError("Legacy gallery crop Drive provenance changed")
            try:
                receipt_bytes=(asset.get("metadata") or {}).get("artifact_lifecycle_v1",{}).get("output_bytes")
                if (source_id in deferred_large_sources
                        or type(receipt_bytes) is int and receipt_bytes>8*1024*1024
                        or type(asset.get("file_size_bytes")) is int and asset["file_size_bytes"]>8*1024*1024):
                    target=_one(read(f"production_request_outputs?platform_output_id=eq.{row['id']}&select=airtable_record_id,production_request_id,content_item_id,platform,enabled,aspect_ratio&limit=2"))
                    if (target.get("production_request_id")!=request_row["id"] or target.get("content_item_id")!=parent_row["id"]
                            or target.get("platform")!=row.get("platform") or target.get("enabled") is not True or target.get("aspect_ratio")!="4:5"):
                        raise RuntimeError("Native gallery large crop destination unverified")
                    size,digest=_large_crop_receipt(asset,crop,clip,source_catalog[source_id],rid,target["airtable_record_id"])
                    guard()
                    if source_id in deferred_large_sources:
                        if selected.get("production_request_output_record_id") not in (None,target["airtable_record_id"]):
                            raise RuntimeError("Native gallery large crop selected destination changed")
                        # The preview and Drive are independently hash-bound to
                        # identical source bytes. Decode the Drive only once.
                        _verify_large_crop_preview(crop,size,digest)
                        guard()
                    raw=_download_verified_large_crop(drive,drive_id,size,digest)
                    body=_prepare_verified_large_body_jpeg(raw,size,digest)
                else:
                    raw, _ = drive.download_file(drive_id, timeout=60)
                    body = _prepare_body_jpeg(raw)
            except (RuntimeError, OSError, ValueError) as exc:
                raise RuntimeError(f"Native gallery source {asset_id}: {exc}") from exc
            # Different Drive IDs can carry identical source bytes (#10430).
            # Check the already-normalized source before per-slide text or branding
            # changes its final hash. No additional network or decoder work.
            source_sha = hashlib.sha256(body).hexdigest()
            if source_sha in source_hashes:
                skipped_duplicates.append({"source_asset_id": source_id, "sha256": source_sha,
                                           "reason": "duplicate_pre_lettering_source"})
                continue
            source_hashes.add(source_sha)
            jpeg = letter_jpeg_bytes(body, overlay_text_for_clip(clip, str(row.get("output_title") or "")))
            final = apply_watermark_bytes(jpeg, watermark, output_format="jpeg")
            # Exact final JPEG hash, not filename or a fuzzy similarity guess.
            final_sha = hashlib.sha256(final).hexdigest()
            if asset_id in ids:
                raise RuntimeError("Native gallery duplicate media asset identity")
            if final_sha in final_hashes:
                skipped_duplicates.append({"source_asset_id": source_id, "sha256": final_sha})
                continue
            guard()
            url, sha = _stage(uploader, final, pid)
            if sha != final_sha:
                raise RuntimeError("Native gallery staged final SHA mismatch")
            final_hashes.add(sha)
            prepared.append(_clip(clip, len(prepared)+1, asset_id, drive_id, url, sha))
            ids.append(asset_id)
        if fanout and (skipped_duplicates or len(prepared) != len(clips)+1):
            raise RuntimeError("Recovery fanout must preserve every selected source in exact order")
        unique_count = target_body + 1 - len(skipped_duplicates)
        if len(prepared) != target_body + 1 and not (
                not fanout and skipped_duplicates and len(prepared) == unique_count and 2 <= len(prepared) <= 10):
            raise RuntimeError(f"Native gallery insufficient distinct verified images: {len(prepared)} of {target_body+1}; {len(skipped_duplicates)} exact duplicates")
        if len(set(ids)) != len(ids) or len({c["url"] for c in prepared}) != len(prepared):
            raise RuntimeError("Native gallery identity or final URL collision")
        fingerprint = hashlib.sha256(json.dumps([[c["order"],c["media_asset_record_id"],c["google_drive_file_id"],c["url"],c["sha256"]]
                                                 for c in prepared], separators=(",",":")).encode()).hexdigest()
        slides = []
        for c in prepared:
            n = c["order"]
            fields = {"Platform Output":[oid], "PO_Output_ID":[number], "Content Item":[pid],
                      "Slide Number":n, "Current Order":n, "Slide Name":c.get("asset_name") or f"Photo {n}",
                      "Is Cover":n == 1, "Deleted From Carousel":False, "Platform":row["platform"], "Aspect Ratio":"4:5",
                      "Final Image URL":c["url"], "Current Image URL":c["url"], "Asset_4x5_Public_URL":c["url"],
                      "Asset_4x5_Public_Status":"Ready", "IG_Public_Asset_URL":c["url"], "IG_Public_Asset_Status":"Ready",
                      "Google Drive File ID":c["google_drive_file_id"], "Asset_Family_Key":c["media_asset_record_id"],
                      "Review Status":"Review Sent", "Shared_Asset_Approved":False, "Approved For Final":False,
                      KEY:{"request_id":rid,"package_sha256":fingerprint,"sha256":c["sha256"],
                           "owned_media_verified":True,"human_approval_required":True}}
            slides.append({"airtable_record_id":_slide_id(oid,n),"current_order":n,"deleted_from_carousel":False,
                           "fields":fields,"updated_at":_now()})
        desired = {s["airtable_record_id"]:s for s in slides}
        if any(s["airtable_record_id"] not in desired or not _same_slide(s, desired[s["airtable_record_id"]]) for s in existing):
            raise RuntimeError("Native gallery retry encountered a different or approved revision")
        missing = [s for s in slides if s["airtable_record_id"] not in {e["airtable_record_id"] for e in existing}]
        if legacy:
            if skipped_duplicates or len(prepared) != len(clips)+1:
                raise RuntimeError("Legacy gallery exact source order cannot be preserved")
            _retire_legacy_drafts(read, write, row, drafts, rid, fingerprint)
        if missing:
            write("carousel_slides?on_conflict=airtable_record_id","POST",missing,
                  "resolution=ignore-duplicates,return=representation")
        verified = read(selector)
        if not isinstance(verified,list) or len(verified)!=len(slides) or any(
                s.get("airtable_record_id") not in desired or not _same_slide(s,desired[s["airtable_record_id"]]) for s in verified):
            raise RuntimeError("Native gallery persisted slide readback incomplete")
    at = _now()
    marker = {"complete":True,"request_id":rid,"package_sha256":fingerprint,"prepared_at":at,
              "slide_count":len(prepared),"human_approval_required":True,"provider_writes":0,
              "skipped_exact_duplicate_sources":skipped_duplicates}
    package = {**selected, "selected_clips":prepared, "aspect_ratio":"4:5", "target_total_frames":len(prepared),
               "render_prep":{**(selected.get("render_prep") or {}),"render_total_frames":len(prepared),
                              "render_clip_list_json":json.dumps(prepared)}, KEY:marker}
    bag = dict(row.get("error_messages") or {})
    # The full media byte check above is stronger than the ordinary technical
    # header probe. Use its exact signature so siblings do not wait on cron.
    sig = [oid,row["platform"],row.get("studio_output_type"),"Native Photo Route",
           row.get("final_file_url"),prepared[0]["url"],prepared[0]["url"],len(prepared),caption]
    bag["SM_Scheduling_Approval_Preflight_v1"] = {
        "version":1,"status":"verified","checked_at":at,
        "signature":json.dumps(sig,ensure_ascii=False,separators=(",",":")),
        "evidence":"public_media_full_bytes_and_geometry_verified",
        "native_source_count":len(prepared),"scope":"technical_media_only",
        "requires_human_approval":True,"scheduling_authorized":False,"publishing_authorized":False,
    }
    bag[KEY] = marker
    if legacy:
        bag[LEGACY_HOLD] = {**bag[LEGACY_HOLD], "verification_status":"verified_for_human_review",
                            "reconciled_at":at, "package_sha256":fingerprint,
                            "publishing_authorized":False}
    release = {}
    hold_filter = "&do_not_publish=eq.false"
    if fanout:
        bag[FANOUT_RECEIPT] = {"at":at,"request_id":rid,"package_sha256":fingerprint,
                               "original_reason":bag.pop("Publish_Hold_Reason"),"original_set_at":row["publish_hold_set_at"],
                               "human_approval_required":True,"provider_writes":0,"publishing_authorized":False}
        release = {"do_not_publish":False,"publish_retry_eligible":False,
                   "publish_hold_release_actor":"pipeline-native-gallery-4522",
                   "publish_hold_release_note":"Owned source, exact linked review inventory and final media verified; fresh Factory approval required.",
                   "image_output_selected":True,"image_count":len(prepared),"asset_aspect_family":"4:5",
                   **({"fb_image_publish_mode":"Multi-Photo Collage"} if row.get("platform")=="Facebook" else {})}
        hold_filter = "&do_not_publish=eq.true&publish_hold_set_at=eq."+quote(row["publish_hold_set_at"])
    if stale_preapproval:
        hold_filter += "&publish_status=eq.Ready%20to%20Publish&review_status=eq.Pending%20Review&production_approved_at=is.null&publish_retry_eligible=eq.true"
    # CAS on exact output revision. No approval, schedule or publication.
    changed = write(f"platform_outputs?id=eq.{row['id']}&updated_at=eq."+quote(row["updated_at"])
                    +hold_filter+"&published_at=is.null&studio_scheduled_at=is.null",
                    "PATCH",{"selected_assets":package,"render_clip_list":prepared,"selected_clip_count":len(prepared),
                             "aspect_ratio":"4:5","thumbnail_url":prepared[0]["url"],"studio_preview_url":prepared[0]["url"],
                             "output_caption":caption,
                             "output_status":"Ready for Review","review_status":"Review Sent","publish_status":"Not Ready",
                             "auto_publish_enabled":False,"publish_retry_eligible":False,
                             "image_output_selected":True,"image_count":len(prepared),"asset_aspect_family":"4:5",
                             **({"fb_image_publish_mode":"Multi-Photo Collage"} if row.get("platform")=="Facebook" else {}),
                             "error_messages":bag,"updated_at":at,**release})
    if not isinstance(changed,list) or len(changed)!=1:
        from studio_produce.workload_governor import AdmissionDeferred
        raise AdmissionDeferred("Native gallery changed during production; retry safely")
    check = _one(read(f"platform_outputs?airtable_record_id=eq.{oid}&select=selected_assets,selected_clip_count,error_messages,output_status,do_not_publish,auto_publish_enabled,review_status,publish_status&limit=2"))
    if (check.get("selected_clip_count") != len(slides) or check.get("error_messages",{}).get(KEY) != marker
            or check.get("output_status") != "Ready for Review" or check.get("review_status") != "Review Sent"
            or check.get("publish_status") != "Not Ready" or check.get("auto_publish_enabled") is not False):
        raise RuntimeError("Native gallery output readback failed")
    if fanout and (check.get("do_not_publish") is not False or check.get("auto_publish_enabled") is not False
                   or check.get("review_status") != "Review Sent" or check.get("publish_status") != "Not Ready"
                   or check.get("error_messages", {}).get(FANOUT_RECEIPT) != bag[FANOUT_RECEIPT]):
        raise RuntimeError("Recovery fanout release readback failed")
    return marker
