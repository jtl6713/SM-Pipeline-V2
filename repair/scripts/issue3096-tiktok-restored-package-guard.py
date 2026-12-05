"""Read-only exact restored TikTok slideshow package verification for #3096.

This module has no database, provider, or scheduling side effects. It deliberately
does not authorize dispatch. Integration requires canonical owner/Drive lookup,
a current output lease, reservation and initial-fence checks in the publisher.
"""
import hashlib
import io
import re
from PIL import Image

def verify_original_package(row, slides, sources):
    """sources: ordered (public_bytes, owned_original_drive_bytes) tuples.
    Caller must independently establish current profile ownership and retrieve
    both byte streams from the exact saved URL and Drive ID without redirects
    to an untrusted host. No inferred replacement or lettering is allowed.
    """
    def require(ok, reason):
        if not ok:
            raise ValueError(reason)
    bag = row.get("error_messages") or {}
    receipt = bag.get("Studio_3096_TikTok_Original_Links_v1") or {}
    require(row.get("platform") == "TikTok" and row.get("platform_output_type") == "TikTok Slideshow"
            and row.get("render_status") == "Native Photo Route"
            and row.get("review_status") == "Approved"
            and row.get("output_status") == "Approved for Publishing"
            and row.get("publish_method") == "Automated"
            and row.get("auto_publish_enabled") is True
            and row.get("do_not_publish") is False
            and row.get("publish_retry_eligible") is not False
            and not any(row.get(k) for k in ("publish_hold_reason", "test_run_id",
                "published_at", "platform_post_url", "platform_publish_response",
                "platform_publish_response_text", "tiktok_draft_status")),
            "not_untouched_approved_native_photo")
    require(receipt.get("version") == "3096-tiktok-original-links-v1"
            and receipt.get("creative_changed") is False
            and receipt.get("qualification_required") is True
            and receipt.get("provider_writes") == 0
            and receipt.get("original_approval_at") == bag.get("Review_Decision_At")
            and bool(receipt.get("original_approval_at")),
            "original_approval_restoration_missing")
    require(not any(bag.get(k) for k in ("TikTok_Draft_Publish_ID",
        "TikTok_Draft_Response_JSON", "Publish_Locked_By", "Publish_Locked_At",
        "Publish_Started_At", "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At",
        "Studio_Publish_Dispatch_Count", "Studio_Render_Review_Hold_Active",
        "Manual_Fallback_Required")), "saved_provider_or_hold_evidence")
    require((bag.get("SM_2618_Creative_QA_Hold") or {}).get("publishing_permitted") is not False,
            "creative_hold")
    original = receipt.get("sources") or []
    clips = (row.get("selected_assets") or {}).get("selected_clips") or []
    render = row.get("render_clip_list") or []
    linked = bag.get("Carousel Slides") or []
    n = row.get("selected_clip_count")
    require(isinstance(n, int) and 2 <= n <= 10 and
            len(original) == len(clips) == len(render) == len(slides) == len(linked) == len(sources) == n,
            "exact_package_count")
    require(len(set(linked)) == n, "duplicate_slide_link")
    def identity(clip):
        return (clip.get("order"), clip.get("mediaAssetRecordId") or clip.get("media_asset_record_id"),
                clip.get("googleDriveFileId") or clip.get("google_drive_file_id"),
                clip.get("url") or clip.get("src"))
    hashes, seen_urls, seen_families = [], set(), set()
    for i, (o, c, v, s, pair) in enumerate(zip(original, clips, render, slides, sources), 1):
        f = s.get("fields") or {}
        url, family, fid, digest = (o.get(k) for k in ("url", "family", "drive_id", "sha"))
        require(o.get("order") == i and identity(c) == identity(v) == (i, family, fid, url)
                and isinstance(url, str) and url.startswith("https://media.chicagoshining.com/")
                and isinstance(family, str) and bool(re.fullmatch(r"rec[A-Za-z0-9]{14}", family))
                and isinstance(fid, str) and bool(re.fullmatch(r"[A-Za-z0-9_-]+", fid))
                and isinstance(digest, str) and bool(re.fullmatch(r"[a-f0-9]{64}", digest))
                and url not in seen_urls and family not in seen_families,
                "original_asset_identity_or_order_changed")
        require(s.get("airtable_record_id") == linked[i-1] and s.get("current_order") == i
                and s.get("deleted_from_carousel") is False
                and f.get("PO_Output_ID") == [row.get("output_number")]
                and f.get("Platform Output") == [row.get("airtable_record_id")]
                and f.get("Slide Number") == i and f.get("Current Order") == i
                and f.get("Asset_Family_Key") == family and f.get("Google Drive File ID") == fid
                and f.get("Final Image URL") == f.get("Asset_9x16_Public_URL") == url
                and f.get("Asset_9x16_Public_Status") == "Ready"
                and f.get("Review Status") == "Final Approved"
                and f.get("Approved For Final") is True and f.get("Shared_Asset_Approved") is True,
                "linked_slide_approval_or_identity_changed")
        proof = f.get("Studio_3096_Original_Approval_Restoration") or {}
        require(proof.get("sha256") == digest and proof.get("drive_public_identical") is True
                and proof.get("creative_changed") is False
                and proof.get("original_output_record") == row.get("airtable_record_id")
                and proof.get("original_approval_at") == receipt.get("original_approval_at")
                and proof.get("source_workflow") == receipt.get("source_workflow"),
                "slide_proof_changed")
        public, drive = pair
        require(isinstance(public, bytes) and isinstance(drive, bytes)
                and 0 < len(public) <= 20 * 1024 * 1024 and public == drive
                and hashlib.sha256(public).hexdigest() == digest, "exact_original_bytes_changed")
        with Image.open(io.BytesIO(public)) as im:
            require(im.format == "JPEG" and im.size == (1080, 1920), "invalid_native_photo_geometry")
            im.verify()
        with Image.open(io.BytesIO(public)) as im:
            im.load()
        hashes.append(digest)
        seen_urls.add(url)
        seen_families.add(family)
    return hashes
