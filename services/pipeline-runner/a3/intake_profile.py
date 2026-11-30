"""Auto-route clean Drive photo intake using explicit, unambiguous market names.

Generic names, conflicting city labels, inactive/multiple profiles and screening
holds never acquire a default profile. Chicago uses the normal watermark path.
"""
from __future__ import annotations

import re
from a3 import attempt_ledger
from airtable.constants import CONTENT_PROFILES_TABLE, MEDIA_ASSETS_TABLE
from branding.watermark import profile_requires_watermark
from render.fields import field, field_str, first_linked_id
from studio_produce import workload_governor as governor

_MARKETS = {
    "chicago": ("chicago", "chicagoshining", "chicago shining", "geneva illinois", "woodstock illinois", "long grove illinois"),
    "los angeles": ("los angeles", "la shining"),
    "miami": ("miami", "miami shining"),
    "new york city": ("new york city", "new york", "nyc", "new york shining", "ny shining"),
}

def _normalized(text):
    return " ".join(re.findall(r"[a-z0-9]+", str(text or "").lower()))

def _market(name):
    n = _normalized(name)
    if n == "new york":
        return "new york city"
    return n

def resolve_profile(filename, profiles):
    name = _normalized(filename)
    found = {market for market, labels in _MARKETS.items()
             if any(re.search(r"(?<![a-z0-9])" + re.escape(label) + r"(?![a-z0-9])", name) for label in labels)}
    if len(found) != 1:
        return None
    market = next(iter(found))
    # Require an explicit leading location/brand, not an incidental mention.
    if not any(name == label or name.startswith(label + " ") for label in _MARKETS[market]):
        return None
    matches = [p for p in profiles if field(p, "Active") is True and
               _market(field(p, "Market_Name")) == market and
               re.fullmatch(r"rec[A-Za-z0-9]+", str(p.get("id") or ""))]
    return matches[0] if len(matches) == 1 else None

def eligible(record):
    return (
        field(record, "Active") is True
        and field(record, "Do_Not_Use") is False
        and field_str(record, "Media_Class") == "Image"
        and field_str(record, "Asset_Status") == "Available"
        and field_str(record, "Drive_Access_Status") == "Public"
        and field_str(record, "Intake_Batch_ID").endswith("-AssetIntake")
        and field_str(record, "Potential_Match_Notes").startswith("QA-ASSET-THIRD-PARTY-OVERLAY: CLEAN")
        and field_str(record, "Classification_Status") == "Needs Classification"
        and field_str(record, "Classification_Execution_State") != "review"
        and not first_linked_id(field(record, "Content_Profile"))
    )

def assign_if_unambiguous(client, record):
    if not governor.enabled() or governor.recovery_read_only_active() or not eligible(record):
        return record
    profiles = client.list_records(CONTENT_PROFILES_TABLE, max_records=100)
    if len(profiles) >= 100:
        return record
    profile = resolve_profile(field_str(record, "Asset Name"), profiles)
    if not profile:
        client.update_record(MEDIA_ASSETS_TABLE, record["id"], {"Classification_Execution_State": "unassigned"}, typecast=True)
        return record
    rid = record["id"]
    attempt = attempt_ledger.claim(record, purpose="profile")
    if attempt["action"] == "busy":
        return record
    if attempt["action"] == "review":
        client.update_record(MEDIA_ASSETS_TABLE, rid, {"Classification_Execution_State": "review"}, typecast=True)
        return record
    with attempt_ledger.bind(attempt):
        try:
            if attempt["action"] == "replay":
                fields = attempt["receipt"]
                if fields.get("Content_Profile") != [profile["id"]]:
                    return record
            else:
                fields = {"Content_Profile": [profile["id"]], "Classification_Execution_State": "queued"}
                profile_name = field_str(profile, "Profile_Name")
                if profile_requires_watermark(profile_name):
                    from studio_library.processor import watermark_existing_drive_asset
                    master = field_str(record, "Google Drive File ID")
                    if not master:
                        return record
                    # Mark any potential Drive/AI side effect before invoking the
                    # normal branding path. An ambiguous upload is not repeated.
                    attempt_ledger.before_provider()
                    result = watermark_existing_drive_asset(
                        file_id=master, filename=field_str(record, "Asset Name"),
                        mime_type=field_str(record, "MIME_Type"), profile_name=profile_name,
                    )
                    if result.get("watermarked") is not True or not result.get("google_drive_file_id"):
                        raise RuntimeError("Watermark derivative unconfirmed")
                    fields.update({
                        # Keep intake identity separate from the mutable AI description.
                        "Intake_Source_Drive_ID": field_str(record, "Intake_Source_Drive_ID") or master,
                        "Google Drive File ID": result["google_drive_file_id"],
                        "Google Drive URL": result["google_drive_url"],
                        "MIME_Type": result["mime_type"],
                        "File_Extension": str(result["filename"]).rsplit(".", 1)[-1],
                        "File_Size_Bytes": result["file_size_bytes"],
                        "Asset_Description": (field_str(record, "Asset_Description") + "\n[watermarked:" + profile_name + "] Source master Drive ID: " + master).strip(),
                    })
                attempt_ledger.persist_receipt(fields)
            fresh = client.get_record(MEDIA_ASSETS_TABLE, rid)
            if not eligible(fresh) or attempt_ledger.identity(fresh) != attempt["fingerprint"]:
                return fresh
            client.update_record(MEDIA_ASSETS_TABLE, rid, fields, typecast=True)
            attempt_ledger.transition(attempt, "receipt", "completed")
            return client.get_record(MEDIA_ASSETS_TABLE, rid)
        except Exception:
            if attempt_ledger.phase(attempt) == "provider_pending":
                attempt_ledger.transition(attempt, "provider_pending", "review")
                client.update_record(MEDIA_ASSETS_TABLE, rid, {"Classification_Execution_State": "review"}, typecast=True)
            return record
