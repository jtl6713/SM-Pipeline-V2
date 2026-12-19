from __future__ import annotations

import threading
import hashlib
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
import io

from PIL import Image
from typing import Any

from airtable.client import AirtableClient
from airtable.constants import (
    CONTENT_ITEMS_TABLE,
    CONTENT_PROFILES_TABLE,
    MEDIA_TRANSFER_QUEUE_TABLE,
    PRODUCTION_REQUESTS_TABLE,
    SOURCE_CANDIDATES_TABLE,
)
from asset.constants import GDRIVE_STUDIO_INTAKE_FOLDER
from branding.watermark import (
    brand_watermark_bytes,
    profile_requires_watermark,
    watermark_media_bytes,
    watermark_photo_bytes,
)
from integrations.google_drive import GoogleDriveClient
from integrations.r2_upload import R2UploadClient
from integrations.variant_service import VariantServiceClient, rasterize_still_bytes
from item4.clip_poster import clip_poster_bytes, is_video_preview_row, stamp_request_clip_poster
from item4.constants import BROWSER_MASTER_EXTENSIONS, STALE_PROCESSING_MS, VARIANT_RECIPE_VERSION
from item4.formulas import airtable_quote, smv1_exact_request_formula, smv1_pending_crop_formula
from item4.media_assets import ensure_media_asset
from item4.settings import PipelineSettings, field, pipeline_settings
from item4.sources import resolve_master_source
from studio_produce import workload_governor as governor
from item4 import restart_recovery


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _first_linked_id(value: Any) -> str:
    if isinstance(value, list) and value:
        first = value[0]
        if isinstance(first, dict):
            return str(first.get("id") or "").strip()
        return str(first or "").strip()
    return ""


def _production_profile(client: AirtableClient, fields: dict[str, Any]) -> tuple[str, str]:
    """Resolve Content_Profile for Item 4 masters/variants.

    Production Requests usually have no Content_Profile field. Prefer any profile
    already on the queue row, then Idea Candidate, then Promoted Content Item —
    matching Studio Worker item4ProductionProfileRecord.
    """
    direct = _first_linked_id(fields.get("Content_Profile"))
    if direct:
        try:
            profile = client.get_record(CONTENT_PROFILES_TABLE, direct)
            return direct, str(field(profile, "Profile_Name") or "").strip()
        except Exception:
            pass

    request_id = str(fields.get("Production_Request_Record_ID") or "").strip()
    if not request_id:
        return "", ""
    try:
        request_record = client.get_record(PRODUCTION_REQUESTS_TABLE, request_id)
        profile_id = _first_linked_id(field(request_record, "Content_Profile"))

        if not profile_id:
            idea_id = _first_linked_id(field(request_record, "Idea_Candidate"))
            if idea_id:
                try:
                    idea = client.get_record(SOURCE_CANDIDATES_TABLE, idea_id)
                    profile_id = _first_linked_id(field(idea, "Content_Profile"))
                except Exception:
                    pass

        if not profile_id:
            content_id = _first_linked_id(field(request_record, "Promoted_Content_Item")) or _first_linked_id(
                field(request_record, "Content Items")
            )
            if content_id:
                try:
                    content = client.get_record(CONTENT_ITEMS_TABLE, content_id)
                    profile_id = _first_linked_id(field(content, "Content_Profile"))
                except Exception:
                    pass

        if not profile_id:
            return "", ""
        profile = client.get_record(CONTENT_PROFILES_TABLE, profile_id)
        return profile_id, str(field(profile, "Profile_Name") or "").strip()
    except Exception:
        return "", ""


def _with_extension(filename: str, extension: str) -> str:
    source = Path(str(filename or "asset"))
    stem = source.stem or "asset"
    ext = str(extension or "").strip().lstrip(".")
    return f"{stem}.{ext}" if ext else source.name


def _source_master_name(filename: str) -> str:
    source = Path(str(filename or "asset"))
    return f"{source.stem or 'asset'}__source{source.suffix}"


def _media_asset_id(fields: dict[str, Any] | None) -> str:
    fields = fields or {}
    generated = fields.get("Generated_Media_Asset") or []
    if isinstance(generated, list) and generated:
        first = generated[0]
        if isinstance(first, dict):
            return str(first.get("id") or "").strip()
        return str(first or "").strip()
    return str(fields.get("Media_Asset_Record_ID") or "").strip()


def _row_has_authority(fields: dict[str, Any] | None) -> bool:
    fields = fields or {}
    drive_id = str(fields.get("Drive_File_ID") or "").strip()
    return bool(drive_id and _media_asset_id(fields))


def _is_gallery_variant(fields: dict[str, Any] | None) -> bool:
    fields = fields or {}
    return (str(fields.get("Asset_Kind") or "").strip() == "Platform Variant"
            and str(fields.get("Aspect_Ratio") or "").strip() == "4:5")


def _has_existing_gallery_identity(fields: dict[str, Any]) -> bool:
    return _is_gallery_variant(fields) and bool(
        str(fields.get("Drive_File_ID") or "").strip() or _media_asset_id(fields))


def _verify_existing_gallery_bytes(drive: GoogleDriveClient, fields: dict[str, Any]) -> None:
    """Never turn an unresolved existing artifact into a cache miss or new upload."""
    if not _is_gallery_variant(fields):
        return
    drive_id = str(fields.get("Drive_File_ID") or "").strip()
    if not drive_id:
        raise governor.AdmissionDeferred("4:5 existing artifact identity incomplete")
    try:
        data, _ = drive.download_file(drive_id)
        valid = _gallery_variant_geometry_valid(data)
    except Exception as exc:
        raise governor.AdmissionDeferred("4:5 existing artifact bytes unavailable") from exc
    if not valid:
        raise governor.AdmissionDeferred("4:5 existing artifact geometry invalid; revision-bound repair required")


def _verify_gallery_authority_reuse(drive: GoogleDriveClient, fields: dict[str, Any]) -> None:
    if not _has_existing_gallery_identity(fields):
        return
    if not _row_has_authority(fields):
        raise governor.AdmissionDeferred("4:5 existing artifact lineage incomplete; reconcile before retry")
    _verify_existing_gallery_bytes(drive, fields)


def _fail_row(
    client: AirtableClient,
    record_id: str,
    message: str,
    *,
    preview: bool = False,
    retryable: bool = False,
    existing_fields: dict[str, Any] | None = None,
) -> None:
    if preview:
        client.update_record(
            MEDIA_TRANSFER_QUEUE_TABLE,
            record_id,
            {
                "Preview_Status": "Failed",
                "Preview_Error": message[:10000],
            },
        )
        return
    current = existing_fields
    if current is None:
        try:
            record = client.get_record(MEDIA_TRANSFER_QUEUE_TABLE, record_id)
            current = record.get("fields") or {}
        except Exception:
            # No canonical read means no authority to reset or certify a row.
            return
    if _has_existing_gallery_identity(current):
        # A provider/DB exception is not positive evidence of geometry, and
        # returning a partial artifact to Pending could create another copy.
        # Preserve the existing receipt and let exact reconciliation own it.
        import logging
        logging.getLogger(__name__).warning("4:5 artifact completion requires reconciliation record=%s: %s", record_id, message)
        return
    if _row_has_authority(current):
        # A later 503/retry must not hide a crop that already landed in Drive.
        client.update_record(
            MEDIA_TRANSFER_QUEUE_TABLE,
            record_id,
            {
                "Transfer_Status": "Ready",
                "Error_Message": None,
            },
        )
        return
    # Transfer_Status choices are Pending / Processing / Drive Uploaded / Ready / Error.
    # "Failed" is not a choice; Airtable silently drops it and the row stays Processing.
    client.update_record(
        MEDIA_TRANSFER_QUEUE_TABLE,
        record_id,
        {
            "Transfer_Status": "Pending" if retryable else "Error",
            "Error_Message": message[:10000],
        },
    )


def _parse_stamp_ms(value: Any) -> int:
    text = str(value or "").strip()
    if not text:
        return 0
    try:
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        return int(datetime.fromisoformat(text).timestamp() * 1000)
    except ValueError:
        return 0


def _row_stamp_ms(row: dict) -> int:
    fields = row.get("fields") or {}
    for key in ("Last_Attempt_At", "Updated_At", "Started_At", "Created_At"):
        stamp = _parse_stamp_ms(fields.get(key))
        if stamp:
            return stamp
    return _parse_stamp_ms(row.get("createdTime"))


def requeue_stale_processing(
    client: AirtableClient,
    *,
    production_request_record_id: str | None = None,
    test_run_id: str | None = None,
) -> int:
    """Return Processing rows older than 90s to Pending so the SMV1 selector can see them."""
    clauses = ['{Transfer_Status}="Processing"', 'RECORD_ID()!="rec4874Bryant0001"']
    if production_request_record_id:
        clauses.append(
            f'{{Production_Request_Record_ID}}="{airtable_quote(production_request_record_id)}"'
        )
    if test_run_id:
        clauses.append(f'{{Test_Run_ID}}="{airtable_quote(test_run_id)}"')
    else:
        clauses.append("{Test_Run_ID}=BLANK()")
    formula = f"AND({','.join(clauses)})" if len(clauses) > 1 else clauses[0]
    rows = client.list_records(MEDIA_TRANSFER_QUEUE_TABLE, formula=formula, max_records=20)
    now_ms = int(datetime.now(timezone.utc).timestamp() * 1000)
    requeued = 0
    for row in rows:
        if str(row["id"]) == "rec4874Bryant0001":
            continue
        if governor.resource_active("transfer", str(row["id"])):
            # An active worker may legitimately need more than the old 90s timeout.
            continue
        fields = row.get("fields") or {}
        stamp = _row_stamp_ms(row)
        # Video master copies may legitimately run for tens of minutes.
        # Reclaiming them after 90s uploads duplicate Drive originals.
        recovery_age = (45 * 60 * 1000 if str(fields.get("Asset_Kind") or "") == "Master Original"
                        else STALE_PROCESSING_MS)
        if governor.enabled():
            # Never roll a potentially in-flight variant back to Pending on the
            # old 90-second timer. A crashed worker's durable resource lease
            # may take 20 minutes to expire. Allow a further recovery margin.
            recovery_age = max(recovery_age, 45 * 60 * 1000)
        # Newly journaled crops can recover after proven owner exit and the
        # transfer lease settling interval, not the legacy 45-minute timer.
        if governor.enabled() and str(fields.get("Asset_Kind") or "")=="Platform Variant":
            exact = restart_recovery.recoverable_claim(row["id"],str(fields.get("Transfer_ID") or ""),fields.get("Last_Attempt_At"))
            if exact:
                from supabase_pipeline import _rest
                status="Error" if int(fields.get("Attempt_Count") or 0)>=6 else "Pending"
                rows_changed=_rest(client._settings,
                    restart_recovery.claim_row_path(row["id"],str(fields["Transfer_ID"]),str(fields["Last_Attempt_At"]))+"&select=airtable_record_id",
                    "PATCH",{"status":status,"error_message":"Interrupted crop: exact durable receipt recovery"},prefer="return=representation")
                if isinstance(rows_changed,list) and len(rows_changed)==1 and rows_changed[0].get("airtable_record_id")==row["id"]:
                    requeued+=1
                continue
            # A live lease, unknown journal, or ambiguous reserved upload
            # cannot authorize a replay. Keep it visible for reconciliation.
            continue
        if stamp and (now_ms - stamp) < recovery_age:
            continue
        attempts = int(fields.get("Attempt_Count") or 0)
        if _has_existing_gallery_identity(fields):
            # Ungoverned stale recovery has no durable claim/byte proof.
            # Neither certify Ready nor reset an existing artifact for replay.
            continue
        if _row_has_authority(fields):
            client.update_record(
                MEDIA_TRANSFER_QUEUE_TABLE,
                row["id"],
                {
                    "Transfer_Status": "Ready",
                    "Error_Message": None,
                },
            )
        elif attempts >= 6:
            client.update_record(
                MEDIA_TRANSFER_QUEUE_TABLE,
                row["id"],
                {
                    "Transfer_Status": "Error",
                    "Error_Message": (
                        f"Parked after {attempts} stalled Processing claims so SMV1 can "
                        "drain other crops."
                    ),
                },
            )
        else:
            client.update_record(
                MEDIA_TRANSFER_QUEUE_TABLE,
                row["id"],
                {
                    "Transfer_Status": "Pending",
                    "Error_Message": (
                        "Requeued after a stalled Processing claim so SMV1 can pick the row up again."
                    ),
                },
            )
        requeued += 1
    return requeued


def is_retryable_master_error(exc: Exception) -> bool:
    message = str(exc).lower()
    if "404" in message or "not found" in message or "timed out" in message or "timeout" in message:
        return True
    if "503" in message or "resource limits" in message or "worker exceeded" in message:
        return True
    response = getattr(exc, "response", None)
    status = getattr(response, "status_code", None)
    return status in {404, 408, 429, 500, 502, 503, 504}


class TransferClaimConflict(RuntimeError):
    """A different actor already transitioned the same canonical transfer."""


def _claim_row(client: AirtableClient, record_id: str, fields: dict[str, Any]) -> str:
    attempts = int(fields.get("Attempt_Count") or 0) + 1
    patch = {
        "Transfer_Status": "Processing",
        "Attempt_Count": attempts,
        "Error_Message": None,
        "Last_Attempt_At": _now_iso(),
    }
    if governor.enabled():
        # Critical: local locks do not protect concurrent writers on other
        # hosts. Conditional PATCH is atomic at the *canonical* Supabase row.
        # No second unconditional queue upsert is allowed after this CAS.
        from supabase_pipeline import _rest

        expected = str(fields.get("Transfer_Status") or "")
        if expected not in {"Pending", "Drive Uploaded"}:
            raise TransferClaimConflict("transfer is not in a claimable status")
        if not str(record_id).startswith("rec"):
            raise RuntimeError("transfer claim has no canonical record identity")
        settings = getattr(client, "_settings", None)
        if not isinstance(settings, dict):
            raise RuntimeError("Supabase settings required for atomic transfer claim")
        if str(fields.get("Asset_Kind") or "")=="Platform Variant" and (
                expected=="Pending" or (expected=="Drive Uploaded" and _is_gallery_variant(fields))):
            restart_recovery.register_claim(record_id,str(fields.get("Transfer_ID") or ""),patch["Last_Attempt_At"])
        rows = _rest(
            settings,
            f"studio_media_transfer_queue?airtable_record_id=eq.{record_id}"
            f"&status=eq.{expected}&select=airtable_record_id",
            "PATCH",
            {
                "status": "Processing",
                "attempt_count": attempts,
                "error_message": None,
                "last_attempt_at": patch["Last_Attempt_At"],
            },
            prefer="return=representation",
        )
        if rows == []:
            raise TransferClaimConflict("canonical transfer state changed before claim")
        if not isinstance(rows, list) or len(rows) != 1 or rows[0].get("airtable_record_id") != record_id:
            raise RuntimeError("atomic transfer claim could not be verified")
        return patch["Last_Attempt_At"]
    client.update_record(MEDIA_TRANSFER_QUEUE_TABLE, record_id, patch)
    return patch["Last_Attempt_At"]


def select_eligible_rows(
    client: AirtableClient,
    *,
    production_request_record_id: str | None = None,
    test_run_id: str | None = None,
    max_records: int = 40,
    crops_only: bool = False,
) -> list[dict]:
    """Select SMV1 work. Prefer unfinished crops so Ready+Preview rows cannot starve them."""
    limit = max(1, min(int(max_records or 1), 40))
    def ordinary(formula):
        return f'AND({formula},RECORD_ID()!=\"rec4874Bryant0001\")'
    if production_request_record_id:
        crop_formula = smv1_pending_crop_formula(production_request_record_id, test_run_id or "")
        crop_rows = client.list_records(
            MEDIA_TRANSFER_QUEUE_TABLE,
            formula=ordinary(crop_formula),
            max_records=limit,
        )
        if crop_rows or crops_only:
            return crop_rows
        formula = smv1_exact_request_formula(production_request_record_id, test_run_id or "")
    else:
        from item4.constants import SMV1_PENDING_CROP_FORMULA, SMV1_PRODUCTION_FORMULA

        crop_rows = client.list_records(
            MEDIA_TRANSFER_QUEUE_TABLE,
            formula=ordinary(f'AND({{Test_Run_ID}}=BLANK(),{SMV1_PENDING_CROP_FORMULA})'),
            max_records=limit,
        )
        if crop_rows or crops_only:
            return crop_rows
        formula = SMV1_PRODUCTION_FORMULA
    return client.list_records(
        MEDIA_TRANSFER_QUEUE_TABLE,
        formula=ordinary(formula),
        max_records=limit,
    )



def select_next_row(
    client: AirtableClient,
    *,
    production_request_record_id: str | None = None,
    test_run_id: str | None = None,
) -> dict | None:
    rows = select_eligible_rows(
        client,
        production_request_record_id=production_request_record_id,
        test_run_id=test_run_id,
        max_records=1,
    )
    return rows[0] if rows else None


def group_pending_variant_rows(rows: list[dict]) -> tuple[dict[str, list[dict]], list[dict]]:
    """Group Platform Variant Pending rows by source Drive file so one download can crop all ratios."""
    groups: dict[str, list[dict]] = {}
    leftover: list[dict] = []
    for row in rows or []:
        if str(row.get("id")) == "rec4874Bryant0001":
            continue
        fields = row.get("fields") or {}
        kind = str(fields.get("Asset_Kind") or "").strip()
        status = str(fields.get("Transfer_Status") or "").strip()
        source_id = str(fields.get("Source_Drive_File_ID") or "").strip()
        if kind == "Platform Variant" and status == "Pending" and source_id:
            groups.setdefault(source_id, []).append(row)
            continue
        leftover.append(row)
    return groups, leftover


def _gravity_token(fields: dict[str, Any]) -> str:
    style = str(fields.get("Variant_Style") or "center").strip()
    return style if style else "center"


def _process_master_pending(
    client: AirtableClient,
    drive: GoogleDriveClient,
    row: dict,
    settings: PipelineSettings,
) -> dict[str, Any]:
    record_id = row["id"]
    fields = row.get("fields", {})
    transfer_id = str(fields.get("Transfer_ID") or "").strip()
    folder_id = str(fields.get("Target_Drive_Folder_ID") or "").strip()
    filename = str(fields.get("Target_File_Name") or fields.get("Source_Name") or "photo")
    if not folder_id:
        raise RuntimeError("Master queue row is missing Target_Drive_Folder_ID")

    _claim_row(client, record_id, fields)
    content, mime = resolve_master_source(fields, settings)
    profile_id, profile_name = _production_profile(client, fields)
    media_fields = dict(fields)
    if profile_id:
        media_fields["Content_Profile"] = [profile_id]

    source_drive_id = str(fields.get("Source_Drive_File_ID") or "").strip()
    watermarked = profile_requires_watermark(profile_name)
    if watermarked:
        if not source_drive_id:
            source_uploaded = drive.upload_file(
                GDRIVE_STUDIO_INTAKE_FOLDER,
                _source_master_name(filename),
                content,
                mime,
            )
            source_drive_id = str(source_uploaded.get("id") or "").strip()
            if not source_drive_id:
                raise RuntimeError("ChicagoShining source master could not be preserved in Google Drive")
            client.update_record(
                MEDIA_TRANSFER_QUEUE_TABLE,
                record_id,
                {"Source_Drive_File_ID": source_drive_id},
            )
        mark = brand_watermark_bytes(client)
        branded = watermark_media_bytes(
            content,
            mark,
            filename=filename,
            mime_type=mime,
        )
        content = bytes(branded.get("bytes") or b"")
        mime = str(branded.get("mime_type") or mime)
        filename = _with_extension(filename, str(branded.get("extension") or ""))
        media_fields.update(
            {
                "Source_MIME_Type": mime,
                "Source_Extension": str(branded.get("extension") or "").lower(),
                "Source_Size_Bytes": len(content),
                "Target_File_Name": filename,
                "Watermark_Profile": profile_name,
                "Source_Master_Drive_File_ID": source_drive_id,
            }
        )

    uploaded = drive.upload_file(folder_id, filename, content, mime)
    drive_id = str(uploaded.get("id") or "")
    drive_url = str(uploaded.get("webViewLink") or f"https://drive.google.com/file/d/{drive_id}/view")
    media_asset_id = ensure_media_asset(
        client, media_fields, drive_id, drive_url, transfer_id, kind="Master Original"
    )
    update_fields = {
        "Transfer_Status": "Ready",
        "Drive_File_ID": drive_id,
        "Drive_URL": drive_url,
        "Media_Asset_Record_ID": media_asset_id,
        "Generated_Media_Asset": [media_asset_id],
        "Completed_At": _now_iso(),
        "Error_Message": None,
        "Preview_Status": "Pending",
    }
    if source_drive_id:
        update_fields["Source_Drive_File_ID"] = source_drive_id
    if watermarked:
        update_fields["Source_MIME_Type"] = mime
        update_fields["Source_Extension"] = Path(filename).suffix.lower().lstrip(".")
        update_fields["Source_Size_Bytes"] = len(content)
        update_fields["Target_File_Name"] = filename
    client.update_record(
        MEDIA_TRANSFER_QUEUE_TABLE,
        record_id,
        update_fields,
    )
    return {
        "route": "master_pending",
        "queue_record_id": record_id,
        "transfer_id": transfer_id,
        "drive_file_id": drive_id,
        "media_asset_id": media_asset_id,
    }


def _complete_variant_upload(
    client: AirtableClient,
    drive: GoogleDriveClient,
    row: dict,
    rendered: bytes,
    *,
    airtable_lock: threading.Lock | None = None,
    source_sha256: str | None = None,
) -> dict[str, Any]:
    record_id = row["id"]
    fields = row.get("fields", {})
    transfer_id = str(fields.get("Transfer_ID") or "").strip()
    folder_id = str(fields.get("Target_Drive_Folder_ID") or "").strip()
    filename = str(fields.get("Target_File_Name") or "variant.jpg")
    ratio = str(fields.get("Aspect_Ratio") or "").strip()
    _profile_id, profile_name = _production_profile(client, fields)
    watermark_sha256 = None
    if profile_requires_watermark(profile_name):
        watermark_bytes = brand_watermark_bytes(client)
        watermark_sha256 = hashlib.sha256(watermark_bytes).hexdigest()
        rendered = watermark_photo_bytes(rendered, watermark_bytes, output_format="jpeg")
    # Native 4:5 galleries require a production-size JPEG. Do not persist a
    # target-dimension receipt for an undersized or wrong-aspect response.
    if ratio == "4:5" and not _gallery_variant_geometry_valid(rendered):
        raise RuntimeError("Platform 4:5 variant geometry invalid before upload")
    # Capture real byte identities before upload; this does not call providers.
    asset_fields = dict(fields, _artifact_receipt={
        "source_sha256": source_sha256,
        "output_sha256": hashlib.sha256(rendered).hexdigest(),
        "output_bytes": len(rendered),
        "gravity": _gravity_token(fields),
        "watermark_profile": profile_name,
        "watermark_sha256": watermark_sha256,
    })
    reserved_media_id = None
    claim_at=row.get("_smv1_claim_at")
    if governor.enabled():
        restart_recovery.read_claim(client,record_id,transfer_id,claim_at)
        uploaded,reserved_media_id = restart_recovery.reserved_upload(drive,record_id,transfer_id,folder_id,filename,rendered,claim_at=claim_at)
    else:
        uploaded = drive.upload_file(folder_id, filename, rendered, "image/jpeg")
    drive_id = str(uploaded.get("id") or "")
    drive_url = str(uploaded.get("webViewLink") or f"https://drive.google.com/file/d/{drive_id}/view")

    def _write() -> str:
        if governor.enabled():
            restart_recovery.read_claim(client,record_id,transfer_id,claim_at)
        media_asset_id = ensure_media_asset(
            client, asset_fields, drive_id, drive_url, transfer_id, kind="Platform Variant", reserved_id=reserved_media_id
        )
        patch = {
            "Transfer_Status": "Ready",
            "Drive_File_ID": drive_id,
            "Drive_URL": drive_url,
            "Media_Asset_Record_ID": media_asset_id,
            "Generated_Media_Asset": [media_asset_id],
            "Completed_At": _now_iso(),
            "Error_Message": None,
            "Preview_Status": "Pending",
        }
        if governor.enabled():
            restart_recovery.finish_claim(client,record_id,transfer_id,claim_at,patch)
        else:
            client.update_record(MEDIA_TRANSFER_QUEUE_TABLE,record_id,patch)
        return media_asset_id

    if airtable_lock:
        with airtable_lock:
            media_asset_id = _write()
    else:
        media_asset_id = _write()
    return {
        "route": "variant_pending",
        "queue_record_id": record_id,
        "transfer_id": transfer_id,
        "drive_file_id": drive_id,
        "media_asset_id": media_asset_id,
        "recipe": VARIANT_RECIPE_VERSION,
        "ratio": ratio,
    }


def _gallery_variant_geometry_valid(data: bytes) -> bool:
    """Check actual JPEG geometry against native gallery's existing floor."""
    from item4.constants import RATIO_SPECS

    spec = RATIO_SPECS["4:5"]
    try:
        with Image.open(io.BytesIO(data)) as image:
            w, h = image.size
            if (image.format != "JPEG" or image.getexif().get(274, 1) != 1
                    or w < spec["width"] or h < spec["height"]
                    or w * spec["height"] != h * spec["width"]):
                return False
            # JPEG verify() can accept truncated compressed pixel data.
            # Require a full decode before treating these bytes as usable.
            image.load()
            return True
    except (OSError, ValueError):
        return False


def _reuse_matching_frame(source: bytes, ratio: str, gravity: str) -> bytes | None:
    """Bypass remote cropping for an exact, production-sized JPEG frame.

    Keep the normal upload/watermark/media-asset finalization path. Images
    requiring dimensions, focal cropping, lettering, or format conversion
    still pass through the variant service.
    """
    from item4.constants import RATIO_SPECS

    spec = RATIO_SPECS.get(str(ratio or "").strip())
    if not spec or gravity not in {"", "center", "center_crop"}:
        return None
    try:
        with Image.open(io.BytesIO(source)) as image:
            width, height = image.size
            orientation = image.getexif().get(274, 1)
            # Avoid unnecessary upscaling of usable HD vertical originals.
            # Smaller frames and rotated source JPEGs still follow normal prep.
            if (image.format != "JPEG" or orientation != 1
                or width < 720 or height < 720
                or width * spec["height"] != height * spec["width"]):
                return None
    except (OSError, ValueError):
        return None
    # The HD shortcut was intentionally for video. Native 4:5 review
    # requires at least 1080x1350; a 720x900 original is not a finished crop.
    if str(ratio).strip() == "4:5" and not _gallery_variant_geometry_valid(source):
        return None
    return source


def _find_persistent_variant(client: AirtableClient, row: dict, drive: GoogleDriveClient | None = None) -> dict | None:
    """Reuse a completed variant from an earlier batch only with strict provenance.

    The canonical transfer queue is persistent; do not add a second mutable cache.
    Require the same immutable Drive source, source identity, recipe, settings,
    and resolved brand profile to prevent stale or cross-brand watermarks.
    """
    fields = row.get("fields") or {}
    # A reviewed immutable repair must create its own reserved artifact,
    # not bind another transfer's cached physical receipt.
    if fields.get("Transfer_ID") == "ITEM4-VARIANT-fill-crop-v2-recaiCRhEnpQKD04a-394d44116a4f4e16a3-4x5-r4874-bryant-geometry-v1":
        return None
    source = str(fields.get("Source_Drive_File_ID") or "").strip()
    ratio = str(fields.get("Aspect_Ratio") or "").strip()
    identity = str(fields.get("Source_Asset_ID") or "").strip()
    source_key = str(fields.get("Source_R2_Key") or "").strip()
    if not source or not ratio or not (identity or source_key):
        return None
    try:
        formula = (
            'AND({Asset_Kind}="Platform Variant",{Transfer_Status}="Ready",'
            f'{{Source_Drive_File_ID}}="{airtable_quote(source)}",'
            f'{{Aspect_Ratio}}="{airtable_quote(ratio)}")'
        )
        candidates = client.list_records(MEDIA_TRANSFER_QUEUE_TABLE, formula=formula, max_records=100)
        if not isinstance(candidates, list):
            raise RuntimeError("persistent variant lookup returned an invalid response")
        profile = _production_profile(client, fields)[0]
        if not profile:
            return None
        for candidate in candidates:
            other = candidate.get("fields") or {}
            if candidate.get("id") == row.get("id") or not _row_has_authority(other):
                continue
            if str(other.get("Transfer_Status") or "") != "Ready" or str(other.get("Asset_Kind") or "") != "Platform Variant":
                continue
            if str(other.get("Source_Drive_File_ID") or "").strip() != source or str(other.get("Aspect_Ratio") or "").strip() != ratio:
                continue
            if str(other.get("Test_Run_ID") or "").strip() != str(fields.get("Test_Run_ID") or "").strip():
                continue
            if str(other.get("Target_Drive_Folder_ID") or "").strip() != str(fields.get("Target_Drive_Folder_ID") or "").strip():
                continue
            if str(other.get("Source_Asset_ID") or "").strip() != identity:
                continue
            if str(other.get("Source_R2_Key") or "").strip() != source_key:
                continue
            if str(other.get("Variant_Style") or "center").strip() != str(fields.get("Variant_Style") or "center").strip():
                continue
            if str(other.get("Source_Size_Bytes") or "") != str(fields.get("Source_Size_Bytes") or ""):
                continue
            # Old, unversioned variants cannot prove their transformation recipe.
            if VARIANT_RECIPE_VERSION not in str(other.get("Target_File_Name") or ""):
                continue
            if _production_profile(client, other)[0] != profile:
                continue
            # Old Ready receipts recorded requested dimensions, not decoded
            # geometry. Only a positively read, valid 4:5 artifact is reusable.
            # An unavailable read is not a cache miss; the outer guard defers.
            if ratio == "4:5":
                if drive is None:
                    raise RuntimeError("4:5 cached variant byte authority unavailable")
                data, _ = drive.download_file(str(other["Drive_File_ID"]))
                if not _gallery_variant_geometry_valid(data):
                    continue
            return candidate
    except Exception as exc:
        # A failed canonical lookup is not a verified cache miss. Creating a
        # new physical variant here can leak an unnecessary Drive object.
        # The governed queue owns retry and admission backoff.
        if governor.enabled():
            raise governor.AdmissionDeferred("persistent variant lookup unverified") from exc
        raise
    return None


def _apply_cached_variant(client: AirtableClient, row: dict, cached: dict) -> dict:
    """Reuse finished Drive/media authority without double-watermarking it."""
    fields = row.get("fields") or {}
    prior = cached.get("fields") or {}
    drive_id = str(prior.get("Drive_File_ID") or "").strip()
    media_id = _media_asset_id(prior)
    if not drive_id or not media_id:
        raise ValueError("Incomplete cached variant authority")
    patch = {
        "Transfer_Status": "Ready",
        "Drive_File_ID": drive_id,
        "Drive_URL": prior.get("Drive_URL") or f"https://drive.google.com/file/d/{drive_id}/view",
        "Media_Asset_Record_ID": media_id,
        "Generated_Media_Asset": [media_id],
        "Completed_At": _now_iso(),
        "Error_Message": None,
        "Preview_Status": "Pending",
    }
    if governor.enabled():
        restart_recovery.finish_claim(client,row["id"],str(fields.get("Transfer_ID") or ""),row.get("_smv1_claim_at"),patch)
    else:
        client.update_record(MEDIA_TRANSFER_QUEUE_TABLE,row["id"],patch)
    return {
        "route": "variant_persistent_cache_reuse",
        "queue_record_id": row["id"],
        "transfer_id": str(fields.get("Transfer_ID") or "").strip(),
        "drive_file_id": drive_id,
        "media_asset_id": media_id,
        "recipe": VARIANT_RECIPE_VERSION,
        "ratio": str(fields.get("Aspect_Ratio") or "").strip(),
    }


def _process_variant_pending(
    client: AirtableClient,
    drive: GoogleDriveClient,
    variant: VariantServiceClient,
    row: dict,
) -> dict[str, Any]:
    record_id = row["id"]
    fields = row.get("fields", {})
    folder_id = str(fields.get("Target_Drive_Folder_ID") or "").strip()
    source_drive_id = str(fields.get("Source_Drive_File_ID") or "").strip()
    ratio = str(fields.get("Aspect_Ratio") or "").strip()
    if not folder_id or not source_drive_id or not ratio:
        raise RuntimeError("Platform variant row is missing folder, source drive id, or aspect ratio")

    # Check existing bytes before taking a claim, so invalid or unavailable
    # media cannot transition to Processing or fall through to a new upload.
    _verify_gallery_authority_reuse(drive, fields)
    if governor.enabled() and row.get("_bryant_admitted_phase") != "crop":
        # A reused/cached asset still needs a canonical claim before writing
        # Ready, otherwise it can race a concurrent crop worker.
        row["_smv1_claim_at"]=_claim_row(client, record_id, fields)
    if _row_has_authority(fields):
        patch={"Transfer_Status":"Ready","Error_Message":None}
        if governor.enabled():
            restart_recovery.finish_claim(client,record_id,str(fields.get("Transfer_ID") or ""),row.get("_smv1_claim_at"),patch,
                **({"verified_existing_drive_id": str(fields["Drive_File_ID"]).strip()} if _is_gallery_variant(fields) else {}))
        else:
            client.update_record(MEDIA_TRANSFER_QUEUE_TABLE,record_id,patch)
        return {
            "route": "variant_authority_reuse",
            "queue_record_id": record_id,
            "transfer_id": str(fields.get("Transfer_ID") or "").strip(),
            "drive_file_id": str(fields.get("Drive_File_ID") or "").strip(),
            "media_asset_id": _media_asset_id(fields),
            "recipe": VARIANT_RECIPE_VERSION,
            "ratio": ratio,
        }

    journal = restart_recovery.receipt(record_id) if governor.enabled() else None
    cached = None if journal and journal.get("drive_id") else _find_persistent_variant(client, row, drive)
    if cached:
        return _apply_cached_variant(client, row, cached)
    if not governor.enabled():
        _claim_row(client, record_id, fields)
    source_bytes, _ = drive.download_file(source_drive_id)
    source_sha256 = hashlib.sha256(source_bytes).hexdigest()
    source_ext = str(fields.get("Source_Extension") or "")
    source_bytes = rasterize_still_bytes(
        source_bytes,
        drive=drive,
        drive_id=source_drive_id,
        ext=source_ext,
    )
    gravity = _gravity_token(fields)
    rendered = _reuse_matching_frame(source_bytes, ratio, gravity)
    reused = rendered is not None
    if rendered is None:
        rendered = variant.render(
            source_bytes, ratio, gravity,
            drive=drive, drive_id=source_drive_id, ext=source_ext,
        )
    result = _complete_variant_upload(client, drive, row, rendered, source_sha256=source_sha256)
    if reused:
        result["route"] = "variant_original_frame_reuse"
    return result


def process_variant_group(
    client: AirtableClient,
    drive: GoogleDriveClient,
    variant: VariantServiceClient,
    rows: list[dict],
    *,
    airtable_lock: threading.Lock | None = None,
) -> list[dict[str, Any]]:
    """Download a master once, then crop and upload every pending ratio for that photo."""
    rows = [row for row in rows if str(row.get("id")) != "rec4874Bryant0001"]
    if not rows:
        return []
    source_drive_id = str((rows[0].get("fields") or {}).get("Source_Drive_File_ID") or "").strip()
    if not source_drive_id:
        raise RuntimeError("Platform variant group is missing Source_Drive_File_ID")

    pending_rows: list[dict] = []
    results: list[dict[str, Any]] = []
    for row in rows:
        fields = row.get("fields") or {}
        folder_id = str(fields.get("Target_Drive_Folder_ID") or "").strip()
        ratio = str(fields.get("Aspect_Ratio") or "").strip()
        if not folder_id or not ratio:
            raise RuntimeError("Platform variant row is missing folder or aspect ratio")
        _verify_gallery_authority_reuse(drive, fields)
        if _row_has_authority(fields):
            patch = {"Transfer_Status": "Ready", "Error_Message": None}
            if governor.enabled():
                try:
                    stamp=_claim_row(client,row["id"],fields)
                    restart_recovery.finish_claim(client,row["id"],str(fields.get("Transfer_ID") or ""),stamp,patch,
                        **({"verified_existing_drive_id": str(fields["Drive_File_ID"]).strip()} if _is_gallery_variant(fields) else {}))
                except TransferClaimConflict:
                    continue
            elif airtable_lock:
                with airtable_lock:
                    client.update_record(MEDIA_TRANSFER_QUEUE_TABLE, row["id"], patch)
            else:
                client.update_record(MEDIA_TRANSFER_QUEUE_TABLE, row["id"], patch)
            results.append({
                "route": "variant_authority_reuse",
                "queue_record_id": row["id"],
                "transfer_id": str(fields.get("Transfer_ID") or "").strip(),
                "drive_file_id": str(fields.get("Drive_File_ID") or "").strip(),
                "media_asset_id": _media_asset_id(fields),
                "recipe": VARIANT_RECIPE_VERSION,
                "ratio": ratio,
            })
            continue
        try:
            if airtable_lock:
                with airtable_lock:
                    row["_smv1_claim_at"]=_claim_row(client, row["id"], fields)
            else:
                row["_smv1_claim_at"]=_claim_row(client, row["id"], fields)
        except TransferClaimConflict:
            # Another owner won the canonical claim. Do not crop or fail it.
            continue
        pending_rows.append(row)

    # Persistent cross-batch lookup before any source download or variant call.
    still_pending = []
    for row in pending_rows:
        journal = restart_recovery.receipt(row["id"]) if governor.enabled() else None
        cached = None if journal and journal.get("drive_id") else _find_persistent_variant(client, row, drive)
        if cached:
            # A Ready write can commit even if the response is lost. Never
            # fall through to rendering/upload after a cache binding attempt.
            # The existing claim/recovery path must read canonical state first.
            results.append(_apply_cached_variant(client, row, cached))
        else:
            still_pending.append(row)
    pending_rows = still_pending
    if not pending_rows:
        return results

    source_bytes, _ = drive.download_file(source_drive_id)
    source_sha256 = hashlib.sha256(source_bytes).hexdigest()
    source_ext = str((pending_rows[0].get("fields") or {}).get("Source_Extension") or "")
    source_bytes = rasterize_still_bytes(
        source_bytes,
        drive=drive,
        drive_id=source_drive_id,
        ext=source_ext,
    )
    render_cache: dict[tuple[str, str, str], bytes] = {}
    render_lock = threading.Lock()

    def _crop_one(row: dict) -> dict[str, Any]:
        fields = row.get("fields") or {}
        ratio = str(fields.get("Aspect_Ratio") or "").strip()
        # Per-ratio Drive/variant clients: concurrent uploads must not share one Session.
        # Keep injected fakes (unit tests) on the caller's objects.
        local_drive = (
            GoogleDriveClient() if isinstance(drive, GoogleDriveClient) else drive
        )
        local_variant = (
            VariantServiceClient(getattr(variant, "_settings", None))
            if isinstance(variant, VariantServiceClient)
            else variant
        )
        try:
            gravity = _gravity_token(fields)
            rendered = _reuse_matching_frame(source_bytes, ratio, gravity)
            reused = rendered is not None
            # Same source + recipe + ratio + gravity must only be transformed
            # once per batch. Store unwatermarked bytes; finalization applies
            # the correct profile watermark separately for each target.
            key = (VARIANT_RECIPE_VERSION, ratio, gravity)
            if rendered is None:
                with render_lock:
                    rendered = render_cache.get(key)
                    if rendered is None:
                        rendered = local_variant.render(
                            source_bytes, ratio, gravity,
                            drive=local_drive,
                            drive_id=source_drive_id,
                            ext=str(fields.get("Source_Extension") or source_ext),
                        )
                        render_cache[key] = rendered
            result = _complete_variant_upload(
                client, local_drive, row, rendered, airtable_lock=airtable_lock,
                source_sha256=source_sha256,
            )
            if reused:
                result["route"] = "variant_original_frame_reuse"
            return result
        except governor.AdmissionDeferred:
            raise
        except Exception as exc:
            if governor.enabled():
                # Do not overwrite a Ready receipt after an ambiguous response,
                # or reset the claim of a replacement owner.
                try:
                    restart_recovery.finish_claim(client,row["id"],str(fields.get("Transfer_ID") or ""),row.get("_smv1_claim_at"),
                        {"Transfer_Status":"Pending" if is_retryable_master_error(exc) else "Error","Error_Message":str(exc)[:10000]})
                except Exception:
                    pass
                raise
            try:
                if airtable_lock:
                    with airtable_lock:
                        _fail_row(
                            client,
                            row["id"],
                            str(exc),
                            retryable=is_retryable_master_error(exc),
                            existing_fields=fields,
                        )
                else:
                    _fail_row(
                        client,
                        row["id"],
                        str(exc),
                        retryable=is_retryable_master_error(exc),
                        existing_fields=fields,
                    )
            except Exception:
                pass
            raise

    first_error: Exception | None = None
    ratio_workers = max(1, min(governor.max_ratio_workers() if governor.enabled() else 4, len(pending_rows)))
    with ThreadPoolExecutor(max_workers=ratio_workers) as pool:
        # Submit in parallel, then collect in pending_rows order so callers
        # (and hermetic assertions) see a stable ratio sequence.
        futures = [pool.submit(_crop_one, row) for row in pending_rows]
        for future in futures:
            try:
                results.append(future.result())
            except Exception as exc:
                first_error = first_error or exc
    if first_error and not results:
        raise first_error
    return results



def _process_variant_drive_uploaded(
    client: AirtableClient,
    row: dict,
    drive: GoogleDriveClient | None = None,
) -> dict[str, Any]:
    record_id = row["id"]
    fields = row.get("fields", {})
    transfer_id = str(fields.get("Transfer_ID") or "").strip()
    drive_id = str(fields.get("Drive_File_ID") or "").strip()
    drive_url = str(fields.get("Drive_URL") or f"https://drive.google.com/file/d/{drive_id}/view")
    if not drive_id:
        raise RuntimeError("Drive Uploaded variant row is missing Drive_File_ID")

    gallery = _is_gallery_variant(fields)
    if gallery:
        _verify_existing_gallery_bytes(drive or GoogleDriveClient(), fields)
        # A legacy uploaded row without an exact media receipt has ambiguous
        # creation history. Do not mint another media identity on this path.
        if not _media_asset_id(fields):
            raise governor.AdmissionDeferred("4:5 uploaded artifact media lineage incomplete")
    stamp = _claim_row(client, record_id, fields)
    if gallery:
        media_asset_id = _media_asset_id(fields)
    else:
        media_asset_id = ensure_media_asset(
            client, fields, drive_id, drive_url, transfer_id, kind="Platform Variant"
        )
    patch = {
        "Transfer_Status": "Ready",
        "Media_Asset_Record_ID": media_asset_id,
        "Generated_Media_Asset": [media_asset_id],
        "Completed_At": _now_iso(),
        "Error_Message": None,
        "Preview_Status": "Pending",
    }
    if gallery and governor.enabled():
        restart_recovery.finish_claim(client, record_id, transfer_id, stamp, patch, verified_existing_drive_id=drive_id)
    else:
        client.update_record(MEDIA_TRANSFER_QUEUE_TABLE, record_id, patch)
    return {
        "route": "variant_drive_uploaded",
        "queue_record_id": record_id,
        "transfer_id": transfer_id,
        "media_asset_id": media_asset_id,
    }


def _process_preview_pending(
    client: AirtableClient,
    drive: GoogleDriveClient,
    variant: VariantServiceClient,
    r2: R2UploadClient,
    row: dict,
) -> dict[str, Any]:
    record_id = row["id"]
    fields = row.get("fields", {})
    kind = str(fields.get("Asset_Kind") or "").strip()
    drive_id = str(fields.get("Drive_File_ID") or "").strip()
    production_request_id = str(fields.get("Production_Request_Record_ID") or "").strip()
    transfer_id = str(fields.get("Transfer_ID") or "").strip()
    ext = str(fields.get("Source_Extension") or "").lower().lstrip(".")
    if not drive_id or not production_request_id or not transfer_id:
        raise RuntimeError("Preview row is missing drive id, production request, or transfer id")

    if is_video_preview_row(fields):
        preview_bytes, content_type = clip_poster_bytes(drive, drive_id, ext)
        suffix = ".jpg"
    else:
        source_bytes, source_mime = drive.download_file(drive_id)
        if kind == "Platform Variant":
            if _is_gallery_variant(fields) and not _gallery_variant_geometry_valid(source_bytes):
                raise RuntimeError("4:5 preview artifact geometry invalid; revision-bound repair required")
            preview_bytes = source_bytes
            content_type = "image/jpeg"
            suffix = f"-{drive_id}.jpg"
        elif ext in {"heic", "heif"}:
            preview_bytes = variant.render(
                source_bytes,
                "4:5",
                "center",
                drive=drive,
                drive_id=drive_id,
                ext=ext,
            )
            content_type = "image/jpeg"
            suffix = ".jpg"
        elif ext in BROWSER_MASTER_EXTENSIONS:
            preview_bytes = source_bytes
            content_type = source_mime or f"image/{ext}"
            suffix = f".{ext}" if ext else ".jpg"
        else:
            preview_bytes = source_bytes
            content_type = source_mime or "application/octet-stream"
            suffix = f".{ext}" if ext else ".bin"

    key = r2.preview_key(production_request_id, transfer_id, suffix)
    preview_url = r2.preview_url(key)
    if not preview_bytes:
        raise RuntimeError("Empty Item4 preview cannot be marked Ready")
    uploaded = r2.put_object(key, preview_bytes, content_type)
    if (not isinstance(uploaded, dict) or uploaded.get("ok") is not True
            or uploaded.get("key") != key or uploaded.get("public_url") != preview_url
            or ("size" in uploaded and uploaded["size"] != len(preview_bytes))):
        raise RuntimeError("Item4 preview upload receipt unverified")
    # The producer knows the submitted bytes, not the full shared consumer set.
    # This is provenance only; it never permits deletion or retirement.
    lifecycle = {
        "schema_version": 1,
        "producer": "item4.preview",
        "artifact_class": "shared_derivative",
        "retention_state": "protected_pending_dependency_verification",
        "provider": "r2",
        "provider_key": key,
        "production_request_record_id": production_request_id,
        "transfer_id": transfer_id,
        "source_drive_file_id": drive_id,
        "output_sha256": hashlib.sha256(preview_bytes).hexdigest(),
        "output_bytes": len(preview_bytes),
        "content_type": content_type,
        "upload_receipt_verified": True,
        "provider_bytes_verified": False,
    }
    client.update_record(
        MEDIA_TRANSFER_QUEUE_TABLE,
        record_id,
        {
            "Preview_Status": "Ready",
            "Preview_R2_Key": key,
            "Preview_URL": preview_url,
            "Preview_Artifact_Lifecycle": lifecycle,
            "Preview_Error": None,
            "Preview_Ready_At": _now_iso(),
        },
    )
    if is_video_preview_row(fields):
        try:
            stamp_request_clip_poster(
                client,
                production_request_id,
                str(fields.get("Source_Asset_ID") or "").strip(),
                preview_url,
                key,
            )
        except Exception:
            pass
    return {
        "route": "preview_pending",
        "queue_record_id": record_id,
        "transfer_id": transfer_id,
        "preview_url": preview_url,
        "preview_r2_key": key,
    }


def process_queue_row(client: AirtableClient, row: dict, *, bryant_phase=None) -> dict[str, Any]:
    ALIAS = "rec4874Bryant0001"
    if (str(row["id"]) == ALIAS) != (bryant_phase is not None) or (bryant_phase is not None and not governor.enabled()):
        raise governor.AdmissionDeferred("protected Bryant phase required")
    if governor.enabled():
        with governor.resource_slot("transfer", key=str(row["id"]), limit=1):
            current = client.get_record(MEDIA_TRANSFER_QUEUE_TABLE, str(row["id"]))
            fields = current.get("fields") or {}
            status = str(fields.get("Transfer_Status") or "")
            preview = str(fields.get("Preview_Status") or "")
            if status not in {"Pending", "Drive Uploaded"} and not (status == "Ready" and preview == "Pending"):
                return {"processed": False, "reason": "no_longer_eligible", "queue_record_id": row["id"]}
            try:
                if bryant_phase is not None:
                    from item4.bryant_replacement_4874 import admit_media
                    stamp = admit_media(client, current, bryant_phase)
                    current["_bryant_admitted_phase"] = bryant_phase
                    if bryant_phase == "crop":
                        current["_smv1_claim_at"] = stamp
                return _process_queue_row_unlocked(client, current)
            except TransferClaimConflict:
                return {"processed": False, "reason": "claimed_elsewhere", "queue_record_id": row["id"]}
            finally:
                if str(fields.get("Asset_Kind") or "")=="Platform Variant" and (
                        status=="Pending" or (status=="Drive Uploaded" and _is_gallery_variant(fields))):
                    restart_recovery.mark_settled(str(row["id"]))
    return _process_queue_row_unlocked(client, row)


def _process_queue_row_unlocked(client: AirtableClient, row: dict) -> dict[str, Any]:
    ALIAS = "rec4874Bryant0001"
    if str(row["id"]) == ALIAS and row.get("_bryant_admitted_phase") not in {"crop","preview"}:
        raise governor.AdmissionDeferred("protected Bryant admission missing")
    settings = pipeline_settings(client)
    drive = GoogleDriveClient()
    variant = VariantServiceClient(settings)
    r2 = R2UploadClient(settings)

    fields = row.get("fields", {})
    kind = str(fields.get("Asset_Kind") or "").strip()
    transfer_status = str(fields.get("Transfer_Status") or "").strip()
    preview_status = str(fields.get("Preview_Status") or "").strip()

    if transfer_status == "Ready" and preview_status == "Pending":
        return _process_preview_pending(client, drive, variant, r2, row)

    if kind == "Master Original" and transfer_status == "Pending":
        return _process_master_pending(client, drive, row, settings)

    if kind == "Platform Variant" and transfer_status == "Pending":
        return _process_variant_pending(client, drive, variant, row)

    if kind == "Platform Variant" and transfer_status == "Drive Uploaded":
        return _process_variant_drive_uploaded(client, row, drive)

    raise RuntimeError(
        f"Unsupported SMV1 queue state: kind={kind}, transfer={transfer_status}, preview={preview_status}"
    )


def _assert_test_mode_boundary(client: AirtableClient, record_id: str, test_run_id: str) -> None:
    quoted = record_id.replace("'", "\\'")
    rows = client.list_records(
        MEDIA_TRANSFER_QUEUE_TABLE,
        formula=f"{{Production_Request_Record_ID}}='{quoted}'",
        max_records=100,
    )
    for candidate in rows:
        row_test = str(field(candidate, "Test_Run_ID") or "").strip()
        if row_test != test_run_id:
            raise RuntimeError("SMV1 Test Mode queue contains a blank or mismatched Test_Run_ID")


def process_one(
    *,
    production_request_record_id: str | None = None,
    test_run_id: str | None = None,
) -> dict[str, Any]:
    restart_recovery.remember_request(production_request_record_id,test_run_id)
    try:
        with governor.resource_slot("smv1_drain",limit=1,wait_seconds=0):
            return _process_one_admitted(production_request_record_id=production_request_record_id,test_run_id=test_run_id)
    except governor.AdmissionDeferred:
        return {"processed":False,"reason":"governor_admission_deferred"}


def _process_one_admitted(
    *,
    production_request_record_id: str | None = None,
    test_run_id: str | None = None,
) -> dict[str, Any]:
    client = AirtableClient()
    if production_request_record_id and test_run_id:
        _assert_test_mode_boundary(client, production_request_record_id, test_run_id)

    requeue_stale_processing(
        client,
        production_request_record_id=production_request_record_id,
        test_run_id=test_run_id,
    )

    row = select_next_row(
        client,
        production_request_record_id=production_request_record_id,
        test_run_id=test_run_id,
    )
    if not row:
        return {"processed": False, "reason": "no_eligible_queue_row"}

    try:
        result = process_queue_row(client, row)
        return {"processed": True, **result}
    except governor.AdmissionDeferred:
        return {"processed": False, "reason": "governor_admission_deferred"}
    except Exception as exc:
        message = str(exc)
        preview = (
            str(field(row, "Transfer_Status") or "") == "Ready"
            and str(field(row, "Preview_Status") or "") == "Pending"
        )
        if not (governor.enabled() and str(field(row,"Asset_Kind") or "")=="Platform Variant" and not preview):
            try:
                _fail_row(
                    client,
                    row["id"],
                    message,
                    preview=preview,
                    retryable=not preview and is_retryable_master_error(exc),
                )
            except Exception:
                pass
        raise


def process_drain(
    *,
    production_request_record_id: str | None = None,
    test_run_id: str | None = None,
    photo_workers: int = 8,
    max_followup: int = 8,
    _recovery_dispatch: bool = False,
) -> dict[str, Any]:
    """Admit one drain before doing any queue reads or launching photo groups.

    Browser polling, cron and direct runner callers may overlap. The durable
    runner-wide admission slot coalesces overlap without waiting or changing
    the existing photo-group, transfer or database limits.
    """
    tracked = restart_recovery.remember_request(production_request_record_id,test_run_id)
    with governor.resource_slot("smv1_drain", limit=1, wait_seconds=0):
        result = _process_drain_admitted(
            production_request_record_id=production_request_record_id,
            test_run_id=test_run_id,
            photo_workers=photo_workers,
            max_followup=max_followup,
        )
        # Only the restart consumer retires a durable hint, after exact
        # canonical readback. Ordinary browser/cron pulses need no extra read.
        if tracked and _recovery_dispatch:
            client=AirtableClient()
            rid=airtable_quote(production_request_record_id)
            outstanding=client.list_records(MEDIA_TRANSFER_QUEUE_TABLE,
                formula=f'AND({{Production_Request_Record_ID}}="{rid}",{{Test_Run_ID}}=BLANK(),OR({{Transfer_Status}}="Pending",{{Transfer_Status}}="Processing",{{Transfer_Status}}="Drive Uploaded"))',
                max_records=1)
            if not isinstance(outstanding,list):
                raise RuntimeError("SMV1 exact queue readback unavailable")
            if not outstanding:
                restart_recovery.finish_request(production_request_record_id)
            else:
                restart_recovery.defer_request(production_request_record_id,progressed=bool(result.get("processed_count")))
        return result


def _process_drain_admitted(
    *,
    production_request_record_id: str | None = None,
    test_run_id: str | None = None,
    photo_workers: int = 8,
    max_followup: int = 8,
) -> dict[str, Any]:
    """Process pending variant photos in parallel (one Drive download per photo).

    Unfinished Platform Variant crops are selected before Ready+Preview rows so
    preview uploads cannot fill the Airtable window and stall the last crops.
    Leftover preview/master rows run in parallel and no longer abort the drain.
    """
    client = AirtableClient()
    if production_request_record_id and test_run_id:
        _assert_test_mode_boundary(client, production_request_record_id, test_run_id)

    requeue_stale_processing(
        client,
        production_request_record_id=production_request_record_id,
        test_run_id=test_run_id,
    )

    airtable_lock = threading.Lock()
    results: list[dict[str, Any]] = []
    settings = pipeline_settings(client)
    groups: dict[str, list[dict]] = {}

    def _run_group(group_rows: list[dict]) -> list[dict[str, Any]]:
        with governor.resource_slot("photo_group", limit=governor.max_photo_groups()):
            if not governor.enabled():
                # Retain the original batching optimization when no lease is required.
                current_rows = [
                    row for row in group_rows
                    if str((row.get("fields") or {}).get("Transfer_Status") or "") == "Pending"
                ]
                if not current_rows:
                    return []
                return process_variant_group(
                    client, GoogleDriveClient(), VariantServiceClient(settings),
                    current_rows, airtable_lock=airtable_lock,
                )

            # The transfer limit is scope-wide, not per key. Holding one
            # transfer while requesting the next at limit=1 self-deadlocks
            # multi-ratio photos before their canonical Pending->Processing CAS.
            # Process one exact transfer at a time; never raise the cap or
            # drop the unique per-transfer fence. Retain completed receipts
            # if a later sibling fails or must defer.
            group_results: list[dict[str, Any]] = []
            for selected in sorted(group_rows, key=lambda row: str(row["id"])):
                record_id = str(selected["id"])
                try:
                    with governor.resource_slot("transfer", key=record_id, limit=1):
                        current = client.get_record(MEDIA_TRANSFER_QUEUE_TABLE, record_id)
                        if str((current.get("fields") or {}).get("Transfer_Status") or "") != "Pending":
                            continue
                        try:
                            group_results.extend(process_variant_group(
                                client, GoogleDriveClient(), VariantServiceClient(settings),
                                [current], airtable_lock=airtable_lock,
                            ))
                        finally:
                            restart_recovery.mark_settled(record_id)
                except Exception:
                    if not group_results:
                        raise
                    # Preserve verified earlier successes; defer the remainder
                    # to the normal durable queue and keep the error visible.
                    import logging
                    logging.getLogger(__name__).exception(
                        "SMV1 transfer group partially completed; remaining work deferred"
                    )
                    break
            return group_results

    def _safe_leftover(row: dict) -> dict[str, Any] | None:
        try:
            return process_queue_row(client, row)
        except governor.AdmissionDeferred:
            # Resource scarcity is not evidence of a bad or failed asset.
            return {"processed": False, "route": "governor_admission_deferred"}
        except Exception as exc:
            preview = (
                str(field(row, "Transfer_Status") or "") == "Ready"
                and str(field(row, "Preview_Status") or "") == "Pending"
            )
            if not (governor.enabled() and str(field(row,"Asset_Kind") or "")=="Platform Variant" and not preview):
                try:
                    _fail_row(
                        client,
                        row["id"],
                        str(exc),
                        preview=preview,
                        retryable=not preview and is_retryable_master_error(exc),
                    )
                except Exception:
                    pass
            return {
                "processed": False,
                "route": "leftover_error",
                "queue_record_id": row.get("id"),
                "error": str(exc),
            }

    # Prefer crop waves first; one final wave accepts previews/masters.
    for wave in range(5):
        crops_only = wave < 4
        rows = select_eligible_rows(
            client,
            production_request_record_id=production_request_record_id,
            test_run_id=test_run_id,
            max_records=40,
            crops_only=crops_only,
        )
        if not rows:
            if crops_only:
                continue
            if results:
                break
            return {"processed": False, "reason": "no_eligible_queue_row", "processed_count": 0}

        groups, leftover = group_pending_variant_rows(rows)
        if not groups and not leftover:
            if crops_only:
                continue
            break

        workers = max(1, min(int(photo_workers or 1), governor.max_photo_groups() if governor.enabled() else 10, max(1, len(groups) or 1)))
        if groups:
            with ThreadPoolExecutor(max_workers=workers) as pool:
                futures = [pool.submit(_run_group, group_rows) for group_rows in groups.values()]
                first_error: Exception | None = None
                for future in as_completed(futures):
                    try:
                        results.extend(future.result() or [])
                    except Exception as exc:
                        first_error = first_error or exc
                if first_error and not results:
                    raise first_error

        # Defer leftover (previews) while unfinished crop groups still exist.
        if crops_only and groups:
            leftover = []

        if leftover:
            leftover_workers = max(1, min(6, len(leftover)))
            with ThreadPoolExecutor(max_workers=leftover_workers) as pool:
                futures = [pool.submit(_safe_leftover, row) for row in leftover]
                for future in as_completed(futures):
                    row_result = future.result()
                    if row_result:
                        results.append(row_result)

    followup = 0
    while followup < max(0, int(max_followup or 0)):
        nxt = _process_one_admitted(
            production_request_record_id=production_request_record_id,
            test_run_id=test_run_id,
        )
        if not nxt.get("processed"):
            break
        results.append(nxt)
        followup += 1

    return {
        "processed": bool(results),
        "processed_count": len(results),
        "route": "variant_drain",
        "photo_groups": len(groups),
        "results": results,
    }
