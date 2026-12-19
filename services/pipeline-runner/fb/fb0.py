"""FB0 — verify ordered 4:5 assets and route photo vs slideshow (Make 5813436)."""

from __future__ import annotations

from typing import Any

from airtable.client import AirtableClient
from airtable.constants import CAROUSEL_SLIDES_TABLE, PLATFORM_OUTPUTS_TABLE
from asset.helpers import parse_int
from carousel.timeutil import iso_utc, stamp_minutes
from fb.assets import canonical_doubled_slide_repair, is_slideshow_route, list_ready_slides, package_revision, quoted_url_array, recover_approved_photo_count, recover_missing_photo_slides, manifest_location_mismatch, native_photo_preflight_reason
from fb.common import append_note, preview, retry_at, unlock_fields, valid_record_id
from fb.constants import (
    DEFAULT_IMAGE_STAGE_MAX_RETRIES,
    DEFAULT_MAX_PHOTOS,
    MAKE_FB0_ID,
    MAKE_FB0_NAME,
    PUBLISH_STATUS_FAILED,
    PUBLISH_STATUS_READY,
    RETRY_MINUTES,
    SLIDESHOW_STATUS_NOT_REQUIRED,
    SLIDESHOW_STATUS_READY_TO_RENDER,
    SLIDESHOW_STATUS_RETRY,
    STAGE_FB0,
    STATUS_PREPARING,
    STATUS_PREPARING_SLIDESHOW,
    STATUS_READY_FOR_PHOTO,
    STATUS_RETRY,
    STATUS_MANUAL_FALLBACK,
)
from fb.eligibility import fb0_eligibility_reason
from item4.settings import PipelineSettings
from render.fields import field, field_str


def process_request(
    *,
    output_record_id: str | None,
    test_run_id: str | None = None,
    replace_transaction_id: str | None = None,
    replace_fingerprint: str | None = None,
    dry_run: bool = False,
) -> dict[str, Any]:
    result = preview(
        stage="fb0",
        make_id=MAKE_FB0_ID,
        make_name=MAKE_FB0_NAME,
        output_record_id=output_record_id,
        test_run_id=test_run_id,
    )
    record_id = str(output_record_id or "").strip()
    if not valid_record_id(record_id):
        return {"processed": False, "reason": "missing_output_record_id", **result}

    client = AirtableClient()
    output = client.get_record(PLATFORM_OUTPUTS_TABLE, record_id)
    if test_run_id and field_str(output, "Test_Run_ID") != test_run_id:
        return {"processed": False, "reason": "test_run_mismatch", **result}

    reason = fb0_eligibility_reason(output)
    result["eligibility_reason"] = reason
    if reason:
        return {"processed": False, "reason": reason, **result}
    if manifest_location_mismatch(output):
        # Fail closed before any attempt, lock, or provider call. Stamp the
        # reason so the past-due arm can rebook. A silent skip leaves Home
        # counting the overdue row (Facebook Photo Set 10459).
        already = field_str(output, "Publish_Error_Message")
        if already != "source_location_mismatch":
            client.update_record(
                PLATFORM_OUTPUTS_TABLE,
                record_id,
                {
                    "Publish_Error_Stage": "source_location_mismatch",
                    "Publish_Error_Message": "source_location_mismatch",
                },
                typecast=True,
            )
        return {"processed": False, "reason": "source_location_mismatch", **result}
    if dry_run:
        return {"processed": False, "dry_run": True, **result}

    # #2294: do not count a Facebook Photo Set publishing attempt, reserve a
    # lock, or let FB0 silently mint assets when its exact, final-approved
    # Supabase Carousel Slides package is absent. Read-only preflight first.
    # Only V2 native photo packages carry a selected clip count or selected
    # asset manifest. The legacy pre-V2 photo route has neither and keeps its
    # historical approved-slide count reconciliation; never infer V2 approval
    # from legacy source metadata. V2 with an incomplete manifest fails closed.
    #
    # #4038: when the V2 package is present but linked slides were never
    # materialised (Past Due 10944/11045), attempt the exact approved-manifest
    # recover BEFORE fail-closed. recover_missing_photo_slides only creates
    # rows from HTTP-verified lettered 4:5 URLs; it never invents media.
    if (field_str(output, "Platform_Output_Type") == "Facebook Photo Set"
            and (field(output, "Selected_Clip_Count") is not None
                 or field(output, "Selected_Assets_JSON") is not None)):
        ready = list_ready_slides(
            client, field_str(output, "Output_ID"),
            output_record_id=record_id, max_photos=11,
        )
        preflight_reason = native_photo_preflight_reason(output, ready)
        if preflight_reason == "native_gallery_canonical_slide_count_mismatch" and not ready:
            expected = parse_int(field(output, "Selected_Clip_Count"), None)
            if expected and expected > 0:
                recovery = recover_missing_photo_slides(client, output, expected)
                result["missing_slide_recovery"] = recovery
                if recovery.get("created"):
                    ready = list_ready_slides(
                        client, field_str(output, "Output_ID"),
                        output_record_id=record_id, max_photos=11,
                    )
                    preflight_reason = native_photo_preflight_reason(output, ready)
        if preflight_reason:
            # The preflight stays non-publishing: no attempt, lock, or provider
            # call. Stamp the reason so the past-due arm can rebook the hard
            # asset hold. A silent mismatch leaves Home counting the overdue row
            # (Facebook Photo Set 10459: 16 linked slides, approved count 8).
            already = field_str(output, "Publish_Error_Message")
            if already != preflight_reason:
                client.update_record(
                    PLATFORM_OUTPUTS_TABLE,
                    record_id,
                    {
                        "Publish_Error_Stage": preflight_reason,
                        "Publish_Error_Message": preflight_reason,
                    },
                    typecast=True,
                )
            return {
                "processed": False, "reason": preflight_reason,
                "native_gallery_preflight_only": True, **result,
            }

    now = iso_utc()
    attempt = (parse_int(field(output, "Publish_Attempt_Count"), 0) or 0) + 1
    client.update_record(
        PLATFORM_OUTPUTS_TABLE,
        record_id,
        {
            "Output_Notes": append_note(output, f"FB0 shared 4:5 asset verification started at {stamp_minutes()}."),
            "FB_Publish_Status": STATUS_PREPARING,
            "Publish_Locked_At": now,
            "Publish_Locked_By": STAGE_FB0,
            "Publish_Started_At": now,
            "Publish_Error_Stage": "",
            "Publish_Attempt_Count": attempt,
            "Publish_Error_Message": "",
            "Publish_Next_Retry_At": None,
            "Publish_Retry_Eligible": False,
            "Last_Publish_Attempt_At": now,
            "Manual_Fallback_Required": False,
        },
        typecast=True,
    )

    settings = PipelineSettings(client)
    max_photos_setting, max_retries_setting = settings.get_pair("FB_MAX_PHOTOS", "FB_IMAGE_STAGE_MAX_RETRIES")
    max_photos = parse_int(max_photos_setting, DEFAULT_MAX_PHOTOS) or DEFAULT_MAX_PHOTOS
    max_retries = parse_int(max_retries_setting, DEFAULT_IMAGE_STAGE_MAX_RETRIES) or DEFAULT_IMAGE_STAGE_MAX_RETRIES
    requested = parse_int(field(output, "Image_Count"), None)
    expected = min(requested, max_photos) if requested is not None else None
    slideshow_route = is_slideshow_route(output)
    # A Facebook Photo Set remains a native multi-photo post. Previously a
    # missing resolved mode defaulted any Image_Count > 1 to a slideshow Reel.
    if (
        field_str(output, "Platform_Output_Type") == "Facebook Photo Set"
        and field_str(output, "Studio_Output_Type") == "Multi-Image Post"
        and not field_str(output, "FB_Resolved_Publish_Mode")
    ):
        client.update_record(
            PLATFORM_OUTPUTS_TABLE, record_id,
            {"FB_Resolved_Publish_Mode": "Multi-Photo Collage"},
            typecast=True,
        )
        output.setdefault("fields", {})["FB_Resolved_Publish_Mode"] = "Multi-Photo Collage"
        slideshow_route = False
        result["photo_publish_mode_repaired"] = True
    if requested is not None and requested > max_photos:
        normalize = {
            "Image_Count": expected,
            "Output_Notes": append_note(
                output,
                f"FB0 capped Facebook image count from {requested} to {expected} (FB_MAX_PHOTOS={max_photos}) at {stamp_minutes()}.",
            ),
        }
        if not slideshow_route and expected and expected > 1:
            normalize["FB_Image_Publish_Mode"] = "Multi-Photo Collage"
        client.update_record(PLATFORM_OUTPUTS_TABLE, record_id, normalize, typecast=True)

    slides = list_ready_slides(client, field_str(output, "Output_ID"), output_record_id=record_id, max_photos=max(2, max_photos * 2))
    missing_slide_recovery = {}
    if not slides and expected is not None and expected > 0:
        # Only approved, exact-source, HTTP-verified 4:5 manifest entries are
        # eligible; a different named location or missing pixels remains held.
        missing_slide_recovery = recover_missing_photo_slides(client, output, expected)
        result["missing_slide_recovery"] = missing_slide_recovery
        if missing_slide_recovery.get("created"):
            slides = list_ready_slides(
                client, field_str(output, "Output_ID"),
                output_record_id=record_id, max_photos=max(2, max_photos * 2),
            )
    # A published photo set must not be stranded because its parent Image_Count
    # was omitted at Supabase output creation. Recover only when every ordered,
    # approved public slide can be verified and no provider objects exist.
    # Preserve the intended multi-image PHOTO route rather than converting a
    # Facebook Photo Set to a slideshow simply because count > 1.
    if expected is None and (
        field_str(output, "Studio_Output_Type") == "Multi-Image Post"
        and field_str(output, "Platform_Output_Type") == "Facebook Photo Set"
    ):
        inferred = recover_approved_photo_count(slides, max_photos=max_photos)
        if inferred is not None:
            repaired = {
                "Image_Count": inferred,
                "Image_Output_Selected": True,
                "FB_Image_Publish_Mode": "Multi-Photo Collage",
                "FB_Resolved_Publish_Mode": "Multi-Photo Collage",
            }
            client.update_record(PLATFORM_OUTPUTS_TABLE, record_id, repaired, typecast=True)
            output.setdefault("fields", {}).update(repaired)
            requested = inferred
            expected = inferred
            slideshow_route = is_slideshow_route(output)
            result["approved_image_count_repaired"] = inferred
    expected_count = expected if expected is not None else 0
    recovery = canonical_doubled_slide_repair(output, slides, expected_count)
    if recovery:
        canonical, surplus, url_updates = recovery
        for row in canonical:
            changes = url_updates.get(row["id"])
            if changes:
                client.update_record(CAROUSEL_SLIDES_TABLE, row["id"], changes, typecast=True)
        for row in surplus:
            client.update_record(CAROUSEL_SLIDES_TABLE, row["id"], {
                "Deleted From Carousel": True,
                "Platform Output": [],
                # Supabase stores the former Airtable lookup value in fields.
                # Clearing only the link can leave stale PO_Output_ID and
                # the same detached row will still match FB0's FIND formula.
                "PO_Output_ID": [],
            }, typecast=True)
        # Read back from Airtable, not an assumed successful mutation: publication
        # is gated on the exact ordered set being present and approved.
        slides = list_ready_slides(client, field_str(output, "Output_ID"), output_record_id=record_id, max_photos=max(2, max_photos * 2))
        if len(slides) != expected_count or [
            row["id"] for row in slides
        ] != [row["id"] for row in canonical]:
            raise RuntimeError("QA-FB0-DOUBLE-SLIDE-SETS: post-repair linked assets not canonical")
        result["qa_duplicate_repaired"] = len(surplus)
        client.update_record(
            PLATFORM_OUTPUTS_TABLE, record_id, {
                "Output_Notes": append_note(
                    output, f"QA-FB0-DOUBLE-SLIDE-SETS repaired {len(surplus)} surplus linked slides "
                    f"from approved ordered Drive manifest at {stamp_minutes()}; original media retained."
                ),
            }, typecast=True,
        )
    actual = len(slides)
    result["slide_count"] = actual
    result["requested_image_count"] = requested
    result["expected_image_count"] = expected
    result["image_count_capped"] = bool(requested is not None and requested > max_photos)
    result["slideshow_route"] = slideshow_route

    if actual < 1 or expected is None or actual != expected or actual > max_photos:
        exhausted = attempt >= max_retries
        client.update_record(
            PLATFORM_OUTPUTS_TABLE,
            record_id,
            {
                **unlock_fields(),
                "Publish_Status": PUBLISH_STATUS_FAILED,
                "FB_Publish_Status": STATUS_MANUAL_FALLBACK if exhausted else STATUS_RETRY,
                "FB_Slideshow_Status": SLIDESHOW_STATUS_RETRY,
                "Publish_Error_Stage": "FB0_ASSETS",
                "Publish_Error_Message": f"FB0 found {actual} ready shared 4:5 assets; expected {expected}. Manifest repair: {missing_slide_recovery.get('reason', 'not_applicable')}.",
                "Publish_Next_Retry_At": None if exhausted else retry_at(RETRY_MINUTES),
                "Publish_Retry_Eligible": not exhausted,
                "Manual_Fallback_Required": exhausted,
                "FB_Slideshow_Error_Message": "FB0 did not find the expected complete ordered 4:5 asset set.",
            },
            typecast=True,
        )
        return {
            "processed": True,
            "retry": not exhausted,
            "reason": "asset_mismatch_retry_exhausted" if exhausted else "asset_mismatch",
            **result,
        }

    revision = package_revision(slides)
    urls = [field_str(slide, "Asset_4x5_Public_URL") for slide in slides if field_str(slide, "Asset_4x5_Public_URL")]
    if slideshow_route:
        client.update_record(
            PLATFORM_OUTPUTS_TABLE,
            record_id,
            {
                **unlock_fields(),
                "Output_Notes": append_note(
                    output,
                    f"FB0 v1.3 routed {actual} ordered shared 4:5 asset(s) to the Facebook Slideshow Reel path at {stamp_minutes()}.",
                ),
                "FB_Photo_Count": 0,
                "Publish_Status": PUBLISH_STATUS_READY,
                "FB_Photo_IDs_JSON": "",
                "FB_Publish_Status": STATUS_PREPARING_SLIDESHOW,
                "Asset_Set_Revision": revision,
                "Assets_Ready_Count": actual,
                "FB_Package_Revision": revision,
                "FB_Post_Fingerprint": "",
                "FB_Slideshow_Status": SLIDESHOW_STATUS_READY_TO_RENDER,
                "Publish_Error_Stage": "",
                "Publish_Error_Message": "",
                "Publish_Next_Retry_At": None,
                "Publish_Retry_Eligible": False,
                "FB_Slideshow_Assets_JSON": quoted_url_array(urls),
                "FB_Slideshow_Attempt_Count": 0,
                "FB_Slideshow_Error_Message": "",
            },
            typecast=True,
        )
        result["needs_slideshow"] = True
        result["fb_publish_status"] = STATUS_PREPARING_SLIDESHOW
        return {"processed": True, **result}

    client.update_record(
        PLATFORM_OUTPUTS_TABLE,
        record_id,
        {
            **unlock_fields(),
            "Output_Notes": append_note(
                output,
                f"FB0 verified {actual} ordered shared 4:5 asset(s) at {stamp_minutes()}.",
            ),
            "FB_Photo_Count": 0,
            "FB_Photo_IDs_JSON": "",
            "FB_Publish_Status": STATUS_READY_FOR_PHOTO,
            "Publish_Status": PUBLISH_STATUS_READY,
            "Asset_Set_Revision": revision,
            "Assets_Ready_Count": actual,
            "FB_Package_Revision": revision,
            "FB_Slideshow_Status": SLIDESHOW_STATUS_NOT_REQUIRED,
            "Publish_Error_Stage": "",
            "Publish_Error_Message": "",
            "Publish_Next_Retry_At": None,
            "Publish_Retry_Eligible": False,
            "FB_Slideshow_Assets_JSON": "",
            "FB_Slideshow_Error_Message": "",
        },
        typecast=True,
    )
    result["needs_photo_media"] = True
    result["fb_publish_status"] = STATUS_READY_FOR_PHOTO
    return {"processed": True, **result}
