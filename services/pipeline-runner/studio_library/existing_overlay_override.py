"""Protected original-photo review/preparation; no catalog release by Runner."""
from __future__ import annotations

import hashlib
import io
import re
from datetime import datetime, timezone
from urllib.parse import quote

from PIL import Image

from integrations.google_drive import GoogleDriveClient
from studio_library.processor import (
    MAX_IMAGE_BYTES, classify_library_file, _watermark_payload, drive_asset_url,
)
from branding.watermark import profile_requires_watermark
from supabase_pipeline import _rest, supabase_configured, studio_write_source, studio_phase6_write_source

_ID = re.compile(r"rec[A-Za-z0-9]+\Z")
_DRIVE = re.compile(r"[A-Za-z0-9_-]{10,256}\Z")
_SHA = re.compile(r"[a-f0-9]{64}\Z")
_PHOTO = re.compile(r"image/(jpeg|png|webp|gif|bmp|avif|x-ms-bmp)\Z", re.I)
_SCREEN = re.compile(r"^QA-ASSET-THIRD-PARTY-OVERLAY:\s*(BLOCKED|REVIEW)\s*\[[^\]]*\];", re.I)


def _now():
    return datetime.now(timezone.utc).isoformat()


def _legacy_review_intake(metadata, match):
    """Accept only dated older classified QA-review records without a batch."""
    if (str(metadata.get("intake_batch_id") or "").strip()
            or not match or match[1].upper() != "REVIEW"
            or metadata.get("classification_status") != "Classified"):
        return False
    try:
        datetime.fromisoformat(str(metadata.get("intake_date") or "").replace("Z", "+00:00"))
    except ValueError:
        return False
    return True


def _held(row, profile_id):
    m = row.get("metadata") or {}
    match = _SCREEN.match(str(m.get("potential_match_notes") or ""))
    reasons = m.get("exclusion_reasons")
    return bool(
        match and isinstance(reasons, list) and len(reasons) == 1
        and ((match[1].upper() == "BLOCKED" and reasons == ["Watermarked/Branded"])
             or (match[1].upper() == "REVIEW" and reasons[0] in {"Other", "Watermarked/Branded"}))
        and m.get("content_profile_airtable_id") == profile_id
        and row.get("active") is True and row.get("do_not_use") is True
        and row.get("asset_status") == "Available" and row.get("media_class") == "Image"
        and row.get("asset_role") == "Raw Photo" and _PHOTO.fullmatch(str(row.get("mime_type") or ""))
        and _DRIVE.fullmatch(str(row.get("google_drive_file_id") or ""))
        and 0 < int(row.get("file_size_bytes") or 0) <= MAX_IMAGE_BYTES
        and m.get("drive_access_status") == "Private"
        and m.get("rights_status") in {"Owned", "Licensed", "Public Domain", "Cleared"}
        and m.get("raw_source_eligibility") in {"Ineligible", "Needs Review"}
        and m.get("classification_status") in {"Classified", "Needs Classification", "Classification Error"}
        and (str(m.get("intake_batch_id") or "").endswith("-AssetIntake")
             or _legacy_review_intake(m, match))
        and (not m.get("intake_source_drive_id") or m["intake_source_drive_id"] == row["google_drive_file_id"])
        and not re.search(r"fill-crop|__\d+x\d+__", str(row.get("asset_name") or ""), re.I)
        and row.get("updated_at")
    )


def _read(settings, asset_id, profile_id, rest):
    if not _ID.fullmatch(str(asset_id or "")) or not _ID.fullmatch(str(profile_id or "")):
        raise ValueError("Exact asset and profile required")
    scope = ("media_assets?airtable_record_id=eq." + quote(asset_id, safe="")
             + "&metadata->>content_profile_airtable_id=eq." + quote(profile_id, safe=""))
    rows = rest(settings, scope + "&select=*&limit=2", "GET")
    if not isinstance(rows, list) or len(rows) != 1 or rows[0].get("airtable_record_id") != asset_id:
        raise ValueError("Exact asset unavailable")
    return rows[0], scope


def _cas(settings, scope, row, audit, rest):
    rows = rest(settings, scope + "&updated_at=eq." + quote(row["updated_at"], safe="") + "&select=*",
                "PATCH", {"metadata": {**row["metadata"], "existing_overlay_override": audit},
                          "updated_at": _now()}, prefer="return=representation")
    if (not isinstance(rows, list) or len(rows) != 1
            or rows[0].get("id") != row.get("id")
            or rows[0].get("do_not_use") is not True
            or rows[0].get("google_drive_file_id") != row.get("google_drive_file_id")
            or rows[0].get("metadata", {}).get("existing_overlay_override") != audit):
        raise RuntimeError("Override receipt unconfirmed; original remains held")
    return rows[0]


def _load(row, drive):
    file_id = row["google_drive_file_id"]
    meta = drive.get_file(file_id, fields="id,size,mimeType,trashed")
    if (meta.get("id") != file_id or meta.get("trashed") is True
            or int(meta.get("size") or 0) != int(row["file_size_bytes"])
            or str(meta.get("mimeType") or "").lower() != row["mime_type"].lower()):
        raise ValueError("Original identity or size changed")
    content, mime = drive.download_file(file_id)
    mime = str(mime or "").split(";")[0].strip().lower()
    if len(content) != int(row["file_size_bytes"]) or mime != row["mime_type"].lower():
        raise ValueError("Original bytes or media type changed")
    with Image.open(io.BytesIO(content)) as image:
        image.verify()
    return content, mime, hashlib.sha256(content).hexdigest()


def run_existing_overlay_override(settings, payload, *, rest=_rest, drive_factory=GoogleDriveClient,
                                  brand=_watermark_payload):
    if (not supabase_configured(settings) or studio_write_source(settings) != "supabase"
            or studio_phase6_write_source(settings) != "supabase"):
        raise ValueError("Canonical storage required")
    action = payload.get("action")
    if action not in {"review", "prepare"}:
        raise ValueError("Unknown owner override action")
    asset_id, profile_id = payload.get("asset_id"), payload.get("profile_id")
    row, scope = _read(settings, asset_id, profile_id, rest)
    m = row.get("metadata") or {}
    if not _held(row, profile_id):
        raise ValueError("Not an eligible original-photo screening hold")
    audit = m.get("existing_overlay_override")
    if action == "review":
        if audit:
            raise ValueError("An override has already been recorded; review its status")
        _, mime, digest = _load(row, drive_factory())
        return {"ok": True, "source_drive_id": row["google_drive_file_id"],
                "file_size_bytes": row["file_size_bytes"], "mime_type": mime, "sha256": digest}
    expected = str(payload.get("expected_sha256") or "")
    if (not _SHA.fullmatch(expected) or not isinstance(audit, dict)
            or audit.get("state") != "preparing" or audit.get("asset_id") != asset_id
            or audit.get("profile_id") != profile_id or audit.get("rights_confirmed") is not True
            or not str(audit.get("actor") or "").startswith("rec")
            or audit.get("source_drive_id") != row["google_drive_file_id"]
            or payload.get("source_drive_id") != row["google_drive_file_id"]
            or audit.get("source_sha256") != expected):
        raise ValueError("Exact owner-authorized claim required")
    # Resolve profile name independently through canonical compatibility read.
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_PROFILES_TABLE
    profile = AirtableClient(settings).get_record(CONTENT_PROFILES_TABLE, profile_id)
    profile_name = str((profile.get("fields") or {}).get("Profile_Name") or "").strip()
    if profile.get("id") != profile_id or not profile_name or payload.get("profile_name") != profile_name:
        raise ValueError("Profile identity changed")
    drive = drive_factory()
    content, mime, digest = _load(row, drive)
    if digest != expected:
        raise ValueError("Source revision changed")
    claimed_audit = {**audit, "state": "runner_preparing", "runner_started_at": _now()}
    claimed = _cas(settings, scope, row, claimed_audit, rest)
    spec = classify_library_file(filename=row["asset_name"], mime_type=mime)
    branded = brand(content=content, filename=row["asset_name"], mime_type=mime, profile_name=profile_name)
    if profile_requires_watermark(profile_name) and branded.get("watermarked") is not True:
        raise RuntimeError("Required branding failed before Drive upload; original remains held")
    output = bytes(branded.get("bytes") or b"")
    output_mime = str(branded.get("mime_type") or "")
    if not (0 < len(output) <= MAX_IMAGE_BYTES) or not _PHOTO.fullmatch(output_mime):
        raise ValueError("Prepared photo is not usable")
    with Image.open(io.BytesIO(output)) as image:
        image.verify()
    # Original remains private and unchanged. Only the authorized prepared copy
    # enters the normal shared-media folder. Never retry an ambiguous upload.
    uploaded = drive.upload_and_share(spec["folder_id"], branded.get("filename") or row["asset_name"],
                                      output, output_mime)
    new_id = str(uploaded.get("id") or "")
    if not _DRIVE.fullmatch(new_id) or new_id == row["google_drive_file_id"]:
        raise RuntimeError("Prepared Drive receipt is unconfirmed")
    prepared = {**claimed_audit, "state": "prepared", "prepared_drive_id": new_id,
                "prepared_sha256": hashlib.sha256(output).hexdigest(), "prepared_at": _now(),
                "prepared_mime": output_mime, "prepared_bytes": len(output),
                "watermarked": branded.get("watermarked") is True}
    _cas(settings, scope, claimed, prepared, rest)
    return {"ok": True, "source_drive_id": row["google_drive_file_id"], "source_sha256": digest,
            "google_drive_file_id": new_id, "google_drive_url": drive_asset_url(new_id),
            "file_size_bytes": len(output), "mime_type": output_mime,
            "watermarked": prepared["watermarked"],
            "provenance_screen": {"decision": "clean", "operator_override": True, "screen_executed": False}}
