"""Merge embedded photo metadata, smart filenames, and A3 AI tags onto Media Assets."""

from __future__ import annotations

import logging
import re
from pathlib import Path
from typing import Any

from asset.helpers import join_list

_FILENAME_STOPWORDS = {
    "a", "an", "the",
    "img", "image", "photo", "pic", "jpeg", "jpg", "png", "webp", "heic", "dsc", "copy", "final",
}


def sanitize_classification_fields(value: Any) -> Any:
    """Remove PostgreSQL-incompatible NULs, preserving all other evidence."""
    def clean(item: Any) -> Any:
        if isinstance(item, str):
            return item.replace("\x00", "")
        if isinstance(item, list):
            return [clean(child) for child in item]
        if isinstance(item, dict):
            return {key: clean(child) for key, child in item.items()}
        return item

    result = clean(value)
    if result != value:
        logging.getLogger(__name__).warning("QA_A3_EMBEDDED_NUL_RECEIPT_3462 normalized classification evidence")
    return result


def parse_filename_metadata(name: str) -> dict[str, Any]:
    raw = str(name or "").replace("\x00", "").strip()
    stem = Path(raw).stem if raw else ""
    phrase = re.sub(r"[_\-]+", " ", stem).strip()
    phrase = re.sub(r"\s+", " ", phrase)
    tokens: list[str] = []
    for part in re.split(r"[\s_\-]+", stem):
        token = re.sub(r"[^a-z0-9]+", "", part.lower())
        if len(token) < 2 or token in _FILENAME_STOPWORDS:
            continue
        if token not in tokens:
            tokens.append(token)
    return {
        "filename": raw,
        "filename_phrase": phrase,
        "filename_tokens": tokens,
    }


def split_list(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    text = str(value or "").strip()
    if not text:
        return []
    return [part.strip() for part in text.split(",") if part.strip()]


def unique_preserve_order(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        cleaned = re.sub(r"\s+", " ", str(item or "").replace("\x00", "")).strip()
        if not cleaned:
            continue
        key = cleaned.casefold()
        if key in seen:
            continue
        seen.add(key)
        out.append(cleaned)
    return out


def authoritative_metadata_terms(meta: dict[str, Any] | None, asset_name: str) -> tuple[list[str], list[str], str]:
    payload = sanitize_classification_fields(meta) if isinstance(meta, dict) else {}
    filename = parse_filename_metadata(str(payload.get("filename") or asset_name or ""))
    phrase = str(payload.get("filename_phrase") or filename.get("filename_phrase") or "").strip()
    filename_tokens = [
        str(item).strip()
        for item in (payload.get("filename_tokens") or filename.get("filename_tokens") or [])
        if str(item).strip()
    ]
    embedded_keywords = [
        str(item).strip()
        for item in (payload.get("keywords") or [])
        if str(item).strip()
    ]
    description = str(payload.get("description") or "").strip()
    if not description:
        descriptions = payload.get("descriptions") or []
        if isinstance(descriptions, list) and descriptions:
            description = str(descriptions[0] or "").strip()

    search_terms: list[str] = []
    ai_terms: list[str] = []
    if phrase:
        search_terms.append(phrase)
        ai_terms.append(phrase)
    search_terms.extend(filename_tokens)
    search_terms.extend(embedded_keywords)
    ai_terms.extend(filename_tokens)
    ai_terms.extend(embedded_keywords)
    return unique_preserve_order(search_terms), unique_preserve_order(ai_terms), description


def merge_photo_metadata_fields(
    fields: dict[str, Any],
    meta: dict[str, Any] | None,
    asset_name: str,
) -> dict[str, Any]:
    merged = sanitize_classification_fields(dict(fields))
    meta = sanitize_classification_fields(meta)
    search_authority, ai_authority, embedded_description = authoritative_metadata_terms(meta, asset_name)

    merged["Search_Keywords"] = join_list(
        unique_preserve_order(search_authority + split_list(merged.get("Search_Keywords")))
    )
    merged["AI_Tags"] = join_list(
        unique_preserve_order(ai_authority + split_list(merged.get("AI_Tags")))
    )

    if embedded_description:
        current_description = str(merged.get("Asset_Description") or "").strip()
        if not current_description:
            merged["Asset_Description"] = embedded_description
        elif embedded_description.casefold() not in current_description.casefold():
            merged["Asset_Description"] = f"{embedded_description} {current_description}".strip()

    evidence_parts: list[str] = []
    phrase = parse_filename_metadata(asset_name).get("filename_phrase") or ""
    if phrase:
        evidence_parts.append(f"Smart filename: {phrase}")
    if search_authority:
        evidence_parts.append(f"Metadata keywords: {', '.join(search_authority[:24])}")
    if embedded_description:
        evidence_parts.append(f"Embedded description: {embedded_description[:240]}")
    if isinstance(meta, dict) and meta.get("sources"):
        evidence_parts.append(f"Metadata sources: {', '.join(str(item) for item in meta.get('sources') or [])}")
    if isinstance(meta, dict) and meta.get("error"):
        evidence_parts.append(f"Embedded metadata unavailable: {meta.get('error')}")

    prior_evidence = str(merged.get("Evidence_From_Metadata") or "").strip()
    if evidence_parts:
        merged_evidence = "; ".join(evidence_parts)
        merged["Evidence_From_Metadata"] = f"{merged_evidence}; {prior_evidence}".strip("; ").strip()
    merged["Metadata_Used"] = True
    return merged


def reconcile_raw_photo_eligibility(fields: dict[str, Any]) -> dict[str, Any]:
    """Never persist Eligible with a hard photo exclusion. Preserve the evidence.

    This does not adjudicate visual evidence or clear any reason/hold; conflicting
    provider outputs need review. Low Quality alone remains a manual choice.
    """
    result = dict(fields)
    if str(result.get("Asset_Role") or "").strip().casefold() != "raw photo":
        return result
    if str(result.get("Raw_Source_Eligibility") or "").strip().casefold() != "eligible":
        return result
    reasons = split_list(result.get("Exclusion_Reasons"))
    if any(reason.casefold() != "low quality" for reason in reasons):
        result["Raw_Source_Eligibility"] = "Needs Review"
        logging.getLogger(__name__).warning("QA_A3_RAW_PHOTO_EXCLUSION_CONFLICT_3780 reasons=%s", reasons)
    return result


def verified_owner_overlay_receipt(record: dict[str, Any]) -> dict | None:
    current = record.get("fields") or {}
    receipt = current.get("Existing_Overlay_Override")
    if not isinstance(receipt, dict) or receipt.get("state") != "completed":
        return None
    prepared = str(receipt.get("prepared_drive_id") or "")
    if (not prepared or prepared != str(current.get("Google Drive File ID") or "")
            or receipt.get("asset_id") != record.get("id")
            or receipt.get("rights_confirmed") is not True
            or receipt.get("profile_id") not in (current.get("Content_Profile") or [])
            or current.get("Do_Not_Use") is True or current.get("Active") is False
            or str(current.get("Rights_Status") or "") not in {"Owned", "Licensed", "Public Domain", "Cleared"}
            or str(receipt.get("prepared_bytes") or "") != str(current.get("File_Size_Bytes") or "")
            or not re.fullmatch(r"[a-f0-9]{64}", str(receipt.get("prepared_sha256") or ""))
            or not str(current.get("Potential_Match_Notes") or "").startswith(
                "QA-ASSET-THIRD-PARTY-OVERLAY: OPERATOR_OVERRIDE; prepared_drive_id=" + prepared + ";")):
        return None
    return receipt


def respect_owner_overlay_override(fields: dict[str, Any], record: dict[str, Any]) -> dict[str, Any]:
    """Keep the exact reviewed overlay advisory and original branding receipt."""
    receipt = verified_owner_overlay_receipt(record)
    if not receipt or fields.get("Asset_Role") != "Raw Photo":
        return fields
    result = dict(fields)
    # The prompt can describe the previously reviewed overlay, but must never
    # use it alone to create another exclusion. Other exclusions remain.
    reasons = split_list(fields.get("Exclusion_Reasons"))
    remaining = [r for r in reasons if r.casefold() != "watermarked/branded"]
    eligibility = fields.get("Raw_Source_Eligibility")
    if eligibility == "Eligible" or (eligibility == "Needs Review" and reasons
            and not remaining):
        result["Exclusion_Reasons"] = remaining
        result["Raw_Source_Eligibility"] = "Eligible"
    if receipt.get("watermarked") is True:
        current = record.get("fields") or {}
        prior = str(current.get("Asset_Description") or "")
        marker = re.search(r"\[watermarked:[^\]]+\] Source master Drive ID: [A-Za-z0-9_-]+", prior)
        if marker and marker.group(0).endswith(str(receipt.get("source_drive_id") or "")):
            description = str(result.get("Asset_Description") or "")
            if marker.group(0) not in description:
                result["Asset_Description"] = (description + "\n" + marker.group(0)).strip()
    return result


# Branding is storage provenance, not an AI-authored description. Retain only
# the exact canonical receipt for the same Drive object; never let a model
# response manufacture, replace or duplicate it.
_WATERMARK_RECEIPT = re.compile(r"^\[watermarked:ChicagoShining[^\]\r\n]*\] (?:Source master Drive ID: [A-Za-z0-9_-]+|Source master deferred after branded Drive confirm\.)$", re.I)
_WATERMARK_FRAGMENT = re.compile(r"\[watermarked:[^\]\r\n]*\](?:\s+Source master Drive ID:\s*[A-Za-z0-9_-]+|\s+Source master deferred after branded Drive confirm\.)?", re.I)


def preserve_branding_receipt(fields: dict[str, Any], current: dict[str, Any]) -> dict[str, Any]:
    if "Asset_Description" not in fields:
        return fields
    prior = current.get("fields") or {}
    drive_id = str(prior.get("Google Drive File ID") or "").strip()
    if "Google Drive File ID" in fields and str(fields["Google Drive File ID"] or "").strip() != drive_id:
        raise RuntimeError("Classification cannot replace the canonical media master")
    receipts = list(dict.fromkeys(line.strip() for line in str(prior.get("Asset_Description") or "").splitlines() if _WATERMARK_RECEIPT.fullmatch(line.strip())))
    if len(receipts) > 1:
        raise RuntimeError("Conflicting canonical branding receipts require reconciliation")
    receipt = receipts[0] if drive_id and receipts else ""
    if receipt and receipt.endswith("Source master Drive ID: " + drive_id):
        raise RuntimeError("Branding provenance points to its own derivative")
    description = _WATERMARK_FRAGMENT.sub("", str(fields.get("Asset_Description") or "")).strip()
    return {**fields, "Asset_Description": "\n".join(part for part in (description, receipt) if part)}
