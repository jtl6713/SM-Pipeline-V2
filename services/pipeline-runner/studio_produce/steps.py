from __future__ import annotations

import json
import logging
import re
from typing import Any

from airtable.client import AirtableClient
from studio_produce.constants import CAROUSEL_SLIDES_TABLE, CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE, PRODUCTION_REQUESTS_TABLE
from item4.processor import process_drain as process_smv1_drain
from p3.helpers import caption_with_hashtags
from render.fields import field, field_str, first_linked_id
from studio_produce.context import (
    expected_photo_count,
    master_assets,
    requires_committed_fanout,
    read_committed_fanout,
    slide_image_url,
    variant_manifest,
)
from studio_produce.job import finished_origin_kind, is_finished_route, parse_json, utc_now
from studio_produce.queue import (
    outstanding_count,
    persist_variant_manifest,
    rebuild_variant_manifest,
    reconcile_master_authority,
    required_ratios,
    upsert_master_queue,
    upsert_variant_queue,
)
from studio_produce.stamp import directive_yes, is_native_photo, stamp_outputs
from studio_produce.native_gallery import pending_gallery, complete_gallery, owned_gallery, verified_gallery, native_review_manifest_ready
from studio_produce.thumbnail import is_designed_cover_url, needs_grid_cover
from vibe_cut import is_vibe_cut_notes

logger = logging.getLogger("pipeline-runner.studio-produce")


class StepBlocked(RuntimeError):
    pass


class StepWait(RuntimeError):
    def __init__(self, detail: str):
        super().__init__(detail)
        self.detail = detail


class DurableRenderWait(StepWait):
    """Exact downstream ownership or explicit admission refusal, not failure."""


class DurableFanoutWait(StepWait):
    """Committed I3/I4 destinations are not yet available; yield heavy capacity."""


class PreparedRecoveryWait(StepWait):
    """Bounded yield for a prepared family whose ownership/progress is unresolved."""


class StoryReconciliationWait(StepWait):
    """A paid narration attempt needs reconciliation; use ordinary bounded yield."""


def _only_story_attempt_reconciliation(outputs):
    from studio_produce.story_voiceover import is_story
    from render.concurrent_claim import claim_marker
    pending = [row for row in outputs if not _output_file_ready(row)]
    guards = {
        "Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt",
        "Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation",
    }
    return bool(pending and all(
        is_story(row) and field_str(row, "Render_Status") == "Blocked"
        and field_str(row, "Remotion_Error_Message") in guards
        and not any(field_str(row, k) for k in ("Remotion_Job_ID", "Remotion_Status_URL", "Final_File_URL", "Studio_Preview_URL"))
        and claim_marker(row) is None
        for row in pending))


def _durable_render_wait(request, outputs, shared_plan, capacity_wait_ids):
    from studio_produce.selected_photo_render import (
        request_render_identity, source_receipt, render_receipt,
    )
    identity = request_render_identity(request)
    if identity is None:
        return False
    by_id = {row["id"]: row for row in outputs}

    def waiting(row):
        if source_receipt(row) != identity:
            return False
        status = field_str(row, "Render_Status")
        job_id = field_str(row, "Remotion_Job_ID")
        status_url = field_str(row, "Remotion_Status_URL")
        if job_id or status_url:
            return bool(status.lower() == "rendering" and job_id and status_url
                        and render_receipt(row) == identity)
        return bool(row["id"] in capacity_wait_ids and status in {"Ready for Render", "Waiting in Render Queue"})

    pending = [row for row in outputs if not _output_file_ready(row)]
    if not pending:
        return False
    for row in pending:
        meta = shared_plan.get(row["id"]) or {}
        if source_receipt(row) != identity:
            return False
        if (meta.get("role") == "sibling" and not field_str(row, "Remotion_Job_ID")
                and not field_str(row, "Remotion_Status_URL")):
            canonical = by_id.get(meta.get("canonical_id"))
            if canonical is None or not waiting(canonical):
                return False
        elif not waiting(row):
            return False
    return True


CONTENT_PROFILES_TABLE = "tblNYg2QB0BmmVACy"


def studio_market_for_request(client, request, parent):
    """Resolve the actual selected content market; never silently default to Chicago."""
    profile_id = (
        first_linked_id(field(parent or {}, "Content_Profile"))
        or first_linked_id(field(request, "Content_Profile"))
    )
    if not profile_id:
        raise StepBlocked("SAI1 city missing: Content Profile is required")
    profile = client.get_record(CONTENT_PROFILES_TABLE, profile_id)
    market = field_str(profile, "Market_Name").strip()
    if not market:
        raise StepBlocked("SAI1 city missing: Content Profile Market_Name is empty")
    return market


def source_kind(route: str) -> str:
    return str(route or "").split(":", 1)[0] or "uploaded"


def _request_notes_text(request: dict[str, Any] | None) -> str:
    fields = (request or {}).get("fields") or request or {}
    if not isinstance(fields, dict):
        return ""
    return " ".join(
        str(fields.get(name) or "")
        for name in ("Production_Notes", "Production_Request_Notes", "Production_Config_Notes", "Output_Notes")
    )


def is_finished(ctx: dict[str, Any]) -> bool:
    # Vibe Cut must never take the finished-file passthrough shortcut, even when
    # an older Worker stamped route=finished-video:passthrough on a single master.
    if is_vibe_cut_notes(_request_notes_text(ctx.get("request"))):
        return False
    route = str((ctx.get("job") or {}).get("route") or "")
    if is_finished_route(route):
        return True
    return bool(finished_origin_kind((ctx.get("request") or {}).get("fields") or {}))


def caption_locked(request: dict[str, Any]) -> bool:
    return "force exact" in field_str(request, "Caption_Mode").lower()


def script_locked(request: dict[str, Any]) -> bool:
    if "force exact" in field_str(request, "Script_Mode").lower():
        return True
    from studio_produce.timed_script import timed_script_from_request

    return timed_script_from_request(request) is not None


def exact_requested_script(request: dict[str, Any]) -> str:
    from studio_produce.timed_script import exact_voiceover_text, timed_script_from_request

    timeline = timed_script_from_request(request)
    if timeline:
        # Suggested-still descriptions stay out of narration even if Script_Mode was left on AI decides.
        return exact_voiceover_text(timeline)
    if not script_locked(request):
        return ""
    return field_str(request, "Requested_Script").strip()


def enforce_exact_voiceover_script(
    client: AirtableClient,
    request: dict[str, Any],
    parent: dict[str, Any],
) -> dict[str, Any]:
    """Make Force exact script the canonical P2 input before any AI script generation."""
    exact = exact_requested_script(request)
    if not exact:
        return parent

    current = field_str(parent, "Voiceover_Script").strip()
    stale_audio = bool(field_str(parent, "Voiceover_URL")) and current != exact
    patch: dict[str, Any] = {}
    if current != exact:
        patch["Voiceover_Script"] = exact
    if field_str(parent, "Script_Status") != "Generated":
        patch["Script_Status"] = "Generated"
    if stale_audio:
        patch.update({
            "Voiceover_URL": None,
            "Voiceover_Google_Drive_File_ID": None,
            "Voiceover_Normalization_Status": None,
            "Voiceover_Normalization_Details": None,
            "Voiceover_Normalized_At": None,
            "Voiceover_Duration_Seconds": None,
        })
    if field_str(parent, "Voiceover_Status") != "Ready" or stale_audio:
        patch["Voiceover_Status"] = "Ready"
    if field_str(parent, "Content_Status") != "Ready for Voiceover" or stale_audio:
        patch["Content_Status"] = "Ready for Voiceover"
    if patch:
        client.update_record(CONTENT_ITEMS_TABLE, parent["id"], patch, typecast=True)
        parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    return parent


def voiceover_required(request: dict[str, Any], parent: dict[str, Any] | None) -> bool:
    status = field_str(parent or {}, "Voiceover_Status")
    if status in {"Not Needed", "Skipped"}:
        return False
    return directive_yes(field_str(request, "Voiceover_Mode"))


def voiceover_missing(request: dict[str, Any], parent: dict[str, Any] | None) -> bool:
    """True when the request wants narration but the parent has no Voiceover_URL yet."""
    if not parent:
        return False
    if finished_origin_kind((request or {}).get("fields") or {}):
        return False
    return voiceover_required(request, parent) and not field_str(parent, "Voiceover_URL")


def rearm_voiceover_parent(client: AirtableClient, request: dict[str, Any], parent: dict[str, Any]) -> dict[str, Any]:
    """Put the Content Item back on the P2 voiceover selector.

    P2 only runs when Content_Status is "Ready for Voiceover", Script_Status is
    "Generated", Voiceover_Status is "Ready", and a script exists. Cover staging
    (Worker or thumbnail.py) used to overwrite Content_Status with "Thumbnail
    Ready" while Voiceover_URL was still blank, which silently switched P2 off
    and left R4 returning waiting_for_voiceover forever (Output 432).
    """
    parent = enforce_exact_voiceover_script(client, request, parent)
    if not field_str(parent, "Voiceover_Script"):
        ensure_voiceover_script(client, request, parent)
        parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    patch: dict[str, Any] = {}
    if field_str(parent, "Script_Status") != "Generated" and field_str(parent, "Voiceover_Script"):
        patch["Script_Status"] = "Generated"
    if field_str(parent, "Voiceover_Status") not in {"Ready", "Generated"}:
        patch["Voiceover_Status"] = "Ready"
    if field_str(parent, "Content_Status") != "Ready for Voiceover":
        patch["Content_Status"] = "Ready for Voiceover"
    if patch:
        client.update_record(CONTENT_ITEMS_TABLE, parent["id"], patch, typecast=True)
        parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    return parent


def run_voiceover_p2(client: AirtableClient, ctx: dict[str, Any], *,
                     owned_stamp: bool = False) -> dict[str, Any]:
    """Re-arm the parent and run P2. Returns the refreshed parent once Voiceover_URL exists.

    Raises StepWait while P2 is still working and StepBlocked when P2 refuses the item.
    """
    from p2.processor import process_request

    request = ctx["request"]
    if owned_stamp and not (ctx.get("producer_lease_valid") and ctx["producer_lease_valid"]()):
        raise StepWait("Waiting for exact committed stamp producer lease")
    parent = rearm_voiceover_parent(client, request, ctx["parent"])
    ctx["parent"] = parent
    if owned_stamp and not ctx["producer_lease_valid"]():
        raise StepWait("Waiting for exact committed stamp producer lease")
    result = process_request(
        content_item_record_id=parent["id"],
        test_run_id=field_str(request, "Test_Run_ID") or None,
        **({"trigger_p3": False} if owned_stamp else {}),
    )
    refreshed = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    ctx["parent"] = refreshed
    if not field_str(refreshed, "Voiceover_URL"):
        # P2 found an existing same-script TTS lease. This is a deliberate
        # duplicate-generation fence, not a production error. Retain the audio
        # step and wait for the first owner to save or expire its lease.
        # Never clear the claim or burn the Studio self-heal retry budget.
        if result.get("reason") == "voiceover_already_in_flight":
            raise StepWait("Waiting for existing voiceover lease")
        if result.get("processed"):
            raise StepWait("Waiting for voiceover")
        raise StepBlocked(result.get("reason") or "P2 did not generate voiceover")
    return refreshed


def _mutable_narration_output(output: dict[str, Any], parent_id: str) -> bool:
    """Only unapproved, unpublished and not-yet-rendered generated video rows."""
    from studio_produce.story_voiceover import is_story
    if is_story(output) or _output_type(output) not in RENDERED_VIDEO_OUTPUTS:
        return False
    if first_linked_id(field(output, "Content_Item")) != parent_id:
        return False
    if field_str(output, "Studio_Effective_Voiceover_Mode").strip().lower() in {"no", "false", "0"}:
        return False
    if field_str(output, "Review_Status").lower() == "approved":
        return False
    if field_str(output, "Output_Status") != "In Production":
        return False
    if field_str(output, "Render_Status").lower() in {"rendering", "rendered", "waiting in render queue"}:
        return False
    return not any(field_str(output, key) for key in (
        "Remotion_Job_ID", "Final_File_URL", "Production_Approved_At", "Published_At",
        "Scheduled_Post_Date", "Studio_Scheduled_At", "YouTube_Scheduled_Publish_At",
        "Platform_Post_ID", "Platform_Media_ID", "Platform_Post_URL", "Publish_Started_At",
        "Studio_Publish_Dispatch_At", "Publish_Locked_At",
    ))


def copy_voiceover_to_outputs(client: AirtableClient, parent: dict[str, Any], outputs: list[dict[str, Any]]) -> int:
    vo = field_str(parent or {}, "Voiceover_URL")
    parent_id = (parent or {}).get("id")
    if not vo or not parent_id:
        return 0
    copied = 0
    from p2.narration_provenance import read_receipt
    from p2.voiceover_claim import content_tts_lock
    from p2.processor import _reuse_verified_voiceover
    from integrations.google_drive import GoogleDriveClient

    # Keep already-completed/historical packages untouched. New verified
    # narration can replace a stale pointer only before any render or approval.
    candidates = [row for row in (outputs or [])
                  if _mutable_narration_output(row, parent_id)
                  and field_str(row, "Voiceover_URL") != vo]
    if not candidates:
        return 0
    with content_tts_lock(parent_id):
        live = client.get_record(CONTENT_ITEMS_TABLE, parent_id)
        if field_str(live, "Voiceover_URL") != vo:
            raise StepWait("Narration parent revision changed before output propagation")
        receipt = read_receipt(field_str(live, "Voiceover_Normalization_Details"))
        if not receipt:
            raise StepBlocked("Narration provenance reconciliation required before output propagation")
        result = _reuse_verified_voiceover(client, GoogleDriveClient(), live,
                                           field_str(live, "Voiceover_Google_Drive_File_ID"))
        if not result.get("processed"):
            raise StepBlocked("Narration identity or bytes changed before output propagation")
        for output in candidates:
            fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, output["id"])
            if not _mutable_narration_output(fresh, parent_id):
                raise StepWait("Output ownership changed before narration propagation")
            if field_str(fresh, "Voiceover_URL") == vo:
                output.setdefault("fields", {})["Voiceover_URL"] = vo
                continue
            if field_str(fresh, "Voiceover_URL") != field_str(output, "Voiceover_URL"):
                raise StepWait("Output narration changed before propagation")
            client.update_record(PLATFORM_OUTPUTS_TABLE, fresh["id"], {"Voiceover_URL": vo}, typecast=True)
            output.setdefault("fields", {})["Voiceover_URL"] = vo
            copied += 1
    return copied


RENDERED_VIDEO_OUTPUTS = {
    "Reel",
    "Short",
    "Video Draft",
    "Standard Video",
    "Slideshow Reel",
    "Slideshow Video",
}


def _output_type(row: dict[str, Any]) -> str:
    record = row if isinstance(row, dict) and "fields" in row else {"fields": row or {}}
    return field_str(record, "Studio_Output_Type") or field_str(record, "Output_Type")


def has_rendered_video(request: dict[str, Any] | None = None, outputs: list[dict[str, Any]] | None = None) -> bool:
    for row in outputs or []:
        if _output_type(row) in RENDERED_VIDEO_OUTPUTS:
            return True
    plan = parse_json(field(request or {}, "Studio_Output_Plan_JSON"), {}) or {}
    for item in plan.get("items") or []:
        kind = str((item or {}).get("output_type") or (item or {}).get("studio_output_type") or "").strip()
        if kind in RENDERED_VIDEO_OUTPUTS:
            return True
    return False


def thumbnail_required(request: dict[str, Any], outputs: list[dict[str, Any]] | None = None) -> bool:
    if has_rendered_video(request, outputs):
        return True
    mode = field_str(request, "Thumbnail_Mode")
    return mode not in {"No", "Use Photo Frame", "Photo Frame", "Use photo frame"}


def _home_finished_request(request: dict[str, Any]) -> bool:
    return ("origin=az-finished-video" in _request_notes_text(request).lower()
            and finished_origin_kind((request or {}).get("fields") or request or {}) == "finished-video")


def _finished_metadata_writable(output: dict[str, Any]) -> bool:
    # Never modify a destination after approval, provider dispatch or a receipt.
    return (
        field_str(output, "Review_Status") != "Approved"
        and field_str(output, "Output_Status") not in {"Approved for Publishing", "Published"}
        and field_str(output, "Publish_Status") not in {"Publishing", "Published"}
        and field_str(output, "Do_Not_Publish").lower() not in {"true", "yes", "1"}
        and not any(field_str(output, name) for name in (
            "Published_At", "Platform_Post_URL", "Platform_Post_ID", "Instagram_Media_ID",
            "Facebook_Post_ID", "TikTok_Post_ID", "TikTok_Video_ID", "YouTube_Video_ID",
            "Publish_Started_At", "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At",
            "IG_Story_Container_ID", "IG_Story_Post_ID"))
        and all(field_str(output, name) in {"", "0"} for name in (
            "Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))
    )


def _finished_caption_pending(request: dict[str, Any], outputs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not _home_finished_request(request):
        return []
    return [row for row in outputs if _finished_metadata_writable(row)
            and not field_str(row, "Output_Caption").strip()]


def _prepare_finished_captions(client: AirtableClient, request: dict[str, Any],
                               parent: dict[str, Any], outputs: list[dict[str, Any]]) -> None:
    targets = _finished_caption_pending(request, outputs)
    if not targets:
        return
    themes = {}
    if not field_str(parent, "Caption").strip():
        if caption_locked(request):
            caption = field_str(request, "Requested_Caption").strip()
            if not caption:
                raise StepWait("Waiting for exact finished-video caption")
            themes = {"post_caption": caption}
        else:
            title = theme_title(request, parent).strip()
            market = studio_market_for_request(client, request, parent)
            # An opaque camera filename is not a subject. Keep the fallback
            # profile-specific, and never invent an event or landmark.
            if not title or re.fullmatch(r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}(?:\\.[A-Za-z0-9]+)?", title):
                themes = {"post_caption": f"A moment from our {market} collection. Follow along for more."}
            else:
                from sai1.processor import process_request
                themes = (process_request(title=title, covered_text="(none)", needed=0,
                                          total=1, market=market).get("themes") or {})
    # Finished-video caption repair has its own exact metadata eligibility;
    # do not apply generated-render ownership restrictions to imported bytes.
    apply_caption(client, parent, targets, themes)
    if any(not field_str(client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]), "Output_Caption").strip()
           for row in targets):
        raise StepWait("Waiting for finished-video caption preparation")


def pick_resume_step(
    request: dict[str, Any],
    outputs: list[dict[str, Any]] | None = None,
    parent: dict[str, Any] | None = None,
    route: str | None = None,
) -> str:
    rows = outputs or []
    if _finished_caption_pending(request, rows):
        return "stamp"
    # A terminal legacy producer may still have missing native associations.
    if any(pending_gallery(row) for row in rows):
        return "render"
    if rows and all(_output_file_ready(row) for row in rows):
        if requires_committed_fanout(request) or any(_output_missing_review_cover(row) for row in rows):
            # Even already-ready files need the authoritative destination gate.
            return "stamp"
        return "done"
    # Narration is a render input. Resuming at stamp/render with no Voiceover_URL
    # makes R4 return waiting_for_voiceover on every loop.
    if not is_finished_route(route or "") and voiceover_missing(request, parent):
        return "audio"
    if any(field_str(row, "Remotion_Job_ID") or field_str(row, "Render_Status").lower() == "rendering"
            or (field_str(row,"Render_Status")=="Waiting in Render Queue"
                and field(row,"Studio_QA_Terminal_Render_Retry_v1")) for row in rows):
        return "render"
    if any(field_str(row, "Asset_Selection_Status") == "Selected" for row in rows):
        return "stamp"
    manifest = variant_manifest(request)
    if manifest.get("plan_complete") or field_str(request, "Studio_Variant_Status") == "Ready":
        return "stamp"
    if master_assets(request):
        return "queue_crops"
    return "themes"


def theme_title(request: dict[str, Any], parent: dict[str, Any] | None) -> str:
    return (
        field_str(request, "Requested_Title")
        or field_str(parent or {}, "Content_Title")
        or field_str(parent or {}, "Hook")
    )


def drain_smv1(request_id: str, test_run_id: str | None, max_runs: int = 8) -> int:
    result = process_smv1_drain(
        production_request_record_id=request_id,
        test_run_id=test_run_id or None,
        photo_workers=8,
        max_followup=max(1, min(max_runs, 20)),
    )
    return int(result.get("processed_count") or 0)


def persist_masters(client: AirtableClient, request_id: str, assets: list[dict[str, Any]]) -> dict[str, Any]:
    return client.update_record(
        PRODUCTION_REQUESTS_TABLE,
        request_id,
        {
            "Studio_Master_Assets_JSON": json.dumps(assets),
            "Studio_Master_Asset_Count": len(assets),
            "Studio_Master_Asset_Status": "Uploading",
            "Studio_Variant_Status": "None",
            "Studio_Variant_Manifest_JSON": None,
            "Studio_Item4_State": "Assets Ready",
            "Updated_At": utc_now(),
        },
        typecast=True,
    )


def apply_caption(client: AirtableClient, parent: dict[str, Any], outputs: list[dict[str, Any]], themes: dict[str, Any], *, market: str = "", preserve_parent: bool = False, seed_request: dict[str, Any] | None = None) -> None:
    generated_caption = str(themes.get("post_caption") or "").strip()
    generated_hashtags = str(themes.get("hashtags") or "").strip()
    parent_caption = field_str(parent, "Caption") or generated_caption
    parent_hashtags = field_str(parent, "Hashtags") or generated_hashtags
    from sai1.processor import strip_foreign_market_hashtags
    if market:
        generated_hashtags = strip_foreign_market_hashtags(generated_hashtags, market)
        generated_caption = strip_foreign_market_hashtags(generated_caption, market)
        parent_caption = strip_foreign_market_hashtags(parent_caption, market)
        parent_hashtags = strip_foreign_market_hashtags(parent_hashtags, market)
    if not parent_caption and not parent_hashtags:
        return

    parent_patch: dict[str, Any] = {}
    if generated_caption and not field_str(parent, "Caption"):
        parent_patch["Caption"] = generated_caption
    if generated_hashtags and not field_str(parent, "Hashtags"):
        parent_patch["Hashtags"] = generated_hashtags
    if parent_patch and not preserve_parent:
        client.update_record(CONTENT_ITEMS_TABLE, parent["id"], parent_patch, typecast=True)

    from studio_produce.wabash_native_recovery import seed as wabash_seed
    for output in outputs:
        if market and (not _finished_metadata_writable(output)
                       or field_str(output, "Production_Approved_At")
                       or field_str(output, "Remotion_Job_ID")
                       or field_str(output, "Final_File_URL")
                       or (field_str(output, "Studio_Preview_URL") and not (seed_request and wabash_seed(seed_request, output)))
                       or field_str(output, "Studio_Story_Voiceover_Receipt_JSON")
                       or field_str(output, "Studio_Selected_Photo_Render_Claim")
                       or field_str(output, "Studio_Scheduled_At")
                       or field_str(output, "Studio_Effective_Caption_Mode").lower().startswith("force exact")):
            continue
        output_caption = field_str(output, "Output_Caption") or parent_caption
        output_hashtags = field_str(output, "Output_Hashtags") or parent_hashtags
        if market:
            output_caption = strip_foreign_market_hashtags(output_caption, market)
            output_hashtags = strip_foreign_market_hashtags(output_hashtags, market)
        patch: dict[str, Any] = {}
        canonical_caption = caption_with_hashtags(output_caption, output_hashtags)
        if canonical_caption and canonical_caption != field_str(output, "Output_Caption"):
            patch["Output_Caption"] = canonical_caption
        if (market and output_hashtags != field_str(output, "Output_Hashtags")) or (output_hashtags and not field_str(output, "Output_Hashtags")):
            patch["Output_Hashtags"] = output_hashtags
        if patch:
            client.update_record(PLATFORM_OUTPUTS_TABLE, output["id"], patch, typecast=True)


def apply_voiceover_script(
    client: AirtableClient,
    parent: dict[str, Any],
    themes: dict[str, Any] | None,
    *,
    locked: bool = False,
) -> None:
    # Timed Script / Force exact narration is already on the parent. Theme
    # generation must not replace those words with an AI script.
    if locked:
        return
    script = str((themes or {}).get("voiceover_script") or "").strip()
    if not script or field_str(parent, "Voiceover_URL"):
        return
    client.update_record(
        CONTENT_ITEMS_TABLE,
        parent["id"],
        {
            "Voiceover_Script": script,
            "Script_Status": "Generated",
            "Voiceover_Status": "Ready",
            "Content_Status": "Ready for Voiceover",
        },
        typecast=True,
    )
    parent.setdefault("fields", {})["Voiceover_Script"] = script
    parent["fields"]["Script_Status"] = "Generated"
    parent["fields"]["Voiceover_Status"] = "Ready"
    parent["fields"]["Content_Status"] = "Ready for Voiceover"


def seed_ai_slides(
    client: AirtableClient,
    request: dict[str, Any],
    parent: dict[str, Any],
    slides: list[dict[str, Any]],
    needed: int,
    themes: dict[str, Any] | None,
) -> list[dict[str, Any]]:
    live = [row for row in slides if not field(row, "Deleted From Carousel")]
    covering = [row for row in live if not slide_image_url(row) or not any(
        str(asset.get("carousel_slide_id") or "") == row["id"] for asset in master_assets(request)
    )]
    missing = max(0, needed - len(covering))
    created = []
    title = theme_title(request, parent) or field_str(request, "Production_Request_ID") or "Untitled"
    caption = field_str(request, "Requested_Caption")
    for index in range(missing):
        theme = ((themes or {}).get("slides") or [None])[index] if themes else None
        theme = theme if isinstance(theme, dict) else {}
        number = len(live) + len(created) + 1
        prompt = str(theme.get("image_prompt") or "").strip() or (
            f'Photorealistic {studio_market_for_request(client, request, parent)} travel photograph, complementary to "{title}". '
            + (f"Context: {caption[:400]}" if caption else "")
            + " No logos, no watermarks, no burned-in text."
        )
        fields = {
            "Slide Name": str(theme.get("caption") or f"Studio AI {number}"),
            "Slide Number": number,
            "Current Order": number,
            "AI Prompt": prompt,
            "Image Generation Mode": "Make AI Generated",
            "Image Source": "Make AI Generated",
            "Content Item": [parent["id"]],
        }
        if theme.get("caption"):
            fields["Studio_Slide_Caption"] = theme["caption"]
        created.extend(client.create_records(CAROUSEL_SLIDES_TABLE, [fields], typecast=True))
    if created:
        pin_ids = [row["id"] for row in live + created]
        client.update_record(CONTENT_ITEMS_TABLE, parent["id"], {"Carousel Slides": pin_ids}, typecast=True)
    apply_voiceover_script(client, parent, themes, locked=script_locked(request))
    return live + created


def _ordered_photo_assets(request: dict[str, Any]) -> list[dict[str, Any]] | None:
    """Photo masters in slide order. None when any master is footage."""
    from studio_produce.media import asset_is_video

    assets = master_assets(request)
    if any(asset_is_video(asset) for asset in assets):
        return None
    return sorted(assets, key=lambda item: int(item.get("order") or 0))


def _normalize_label_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(value or "").lower())


def _is_placeholder_slide_label(value: str) -> bool:
    return bool(re.fullmatch(
        r"(?:photo|image|still|slide|clip|video)\s*(?:#|no\.?|number)?\s*\d+",
        str(value or "").strip(),
        flags=re.I,
    ))


def _asset_name_keys(asset: dict[str, Any]) -> set[str]:
    keys: set[str] = set()
    for field_name in ("name", "file_name", "filename", "asset_name", "library_asset_name"):
        raw = str(asset.get(field_name) or "").strip()
        if not raw:
            continue
        without_extension = re.sub(r"\.(?:jpe?g|png|gif|webp|heic|heif|mp4|mov|m4v|webm)$", "", raw, flags=re.I)
        for value in (raw, without_extension):
            key = _normalize_label_key(value)
            if key:
                keys.add(key)
    return keys


def _slide_captions(assets: list[dict[str, Any]], *, title: str = "") -> list[str]:
    """Semantic labels for SAI1 context; never expose internal asset filenames.

    Only a genuine descriptive slide caption may become public-caption context.
    Blank captions, Photo N placeholders, and captions equal to the package
    title are omitted instead of falling back to name/file_name/filename.
    """
    captions = []
    title_key = _normalize_label_key(title)
    for asset in assets:
        caption = str(asset.get("caption") or "").strip()
        caption_key = _normalize_label_key(caption)
        if (
            caption
            and not _is_placeholder_slide_label(caption)
            and caption_key
            and caption_key != title_key
            and caption_key not in _asset_name_keys(asset)
        ):
            captions.append(caption)
    return captions

def ensure_slide_voiceover_timeline(
    client: AirtableClient,
    request: dict[str, Any],
    parent: dict[str, Any],
    themes: dict[str, Any] | None = None,
    *,
    total: int | None = None,
) -> None:
    """Store per-still timing only for explicit per-slide narration.

    Operator timed scripts are left alone. Ordinary continuous narration must
    stay a single TTS track; photo timing is distributed under that measured
    audio. Footage and finished video keep the media file's length.
    """
    from studio_produce.timed_script import (
        SLIDE_VOICEOVER_SOURCE,
        exact_voiceover_text,
        notes_with_timed_script,
        slide_lines_from_themes,
        strip_timed_script_directive,
        timed_script_from_request,
        timeline_from_slide_lines,
    )

    if not parent or not voiceover_required(request, parent):
        return
    if finished_origin_kind((request or {}).get("fields") or {}):
        return
    if field_str(parent, "Voiceover_URL"):
        return
    existing = timed_script_from_request(request)
    if existing and existing.get("source") != SLIDE_VOICEOVER_SOURCE:
        return
    photos = _ordered_photo_assets(request)
    if photos is None:
        return
    intended = max(0, int(total or 0))
    count = max(len(photos), expected_photo_count(request, photos), intended)
    if count < 1:
        return

    # Ordinary narration is one continuous spoken track. Do not manufacture a
    # timed-script scene per photo: when photos outnumber words/sentences that
    # path turns words into isolated TTS clips and empty photo slots into
    # silence (Content 322/325). Timed-script mode is reserved for an operator
    # timed script or an explicit one-line-per-slide narration list.
    raw_slide_voiceovers = (themes or {}).get("slide_voiceovers") if isinstance(themes, dict) else None
    explicit_slide_voiceovers = isinstance(raw_slide_voiceovers, list) and len(raw_slide_voiceovers) == count
    if not explicit_slide_voiceovers:
        if existing and existing.get("source") == SLIDE_VOICEOVER_SOURCE:
            notes = strip_timed_script_directive(field_str(request, "Production_Notes"))
            # The old slide-voiceover path forced the tail to zero. Once that
            # stale auto timeline is removed and narration returns to the
            # continuous-voiceover path, restore the configured/default tail
            # instead of propagating the stale zero into every platform output.
            try:
                restored_tail = float(field(parent, "Voiceover_Tail_Seconds") or 0)
            except (TypeError, ValueError):
                restored_tail = 0.0
            if restored_tail <= 0:
                restored_tail = 2.0
            patch = {
                "Production_Notes": notes,
                "Voiceover_Tail_Seconds": restored_tail,
            }
            client.update_record(
                PRODUCTION_REQUESTS_TABLE,
                request["id"],
                patch,
                typecast=True,
            )
            request.setdefault("fields", {}).update(patch)
        return

    lines = slide_lines_from_themes(themes, count)
    if len(lines) != count:
        return
    timeline = timeline_from_slide_lines(lines, photos)
    if not timeline:
        return
    notes = notes_with_timed_script(field_str(request, "Production_Notes"), timeline)
    client.update_record(
        PRODUCTION_REQUESTS_TABLE,
        request["id"],
        {"Production_Notes": notes, "Voiceover_Tail_Seconds": 0},
        typecast=True,
    )
    request.setdefault("fields", {})["Production_Notes"] = notes
    request["fields"]["Voiceover_Tail_Seconds"] = 0
    joined = exact_voiceover_text(timeline)
    if joined and not field_str(parent, "Voiceover_Script"):
        apply_voiceover_script(client, parent, {"voiceover_script": joined}, locked=False)


def voiceover_from_existing_caption(parent: dict[str, Any]) -> str:
    """Last-resort narration grounded in existing creator-facing copy.

    Only used for a voiceover-required, unlocked script when SAI1 has returned
    no narration even after its bounded correction attempt. Never invent
    locations, change visuals, or waive the final Factory review.
    """
    caption = field_str(parent, "Caption").strip()
    if not caption:
        return ""
    # Remove metadata and audience engagement instructions inappropriate for
    # spoken narration. Avoid making a video read hashtags or URLs aloud.
    caption = re.sub(r"https?://\S+", " ", caption)
    caption = re.sub(r"(?<!\w)#[A-Za-z0-9_]+", " ", caption)
    caption = re.sub(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]", "", caption)
    caption = re.sub(r"\s+", " ", caption).strip()
    if not caption:
        return ""
    sentences = re.split(r"(?<=[.!?])\s+", caption)
    approved = []
    total_len = 0
    for sentence in sentences:
        cleaned = sentence.strip()
        if re.match(
            r"(?i)^(save this|tag (?:a |your )?friend|follow (?:us|for)|"
            r"comment (?:below|with)|tell us|share this|drop a comment)\b",
            cleaned,
        ):
            continue
        # Avoid splitting a sentence mid-word to satisfy the narration budget.
        if total_len + len(cleaned) > 460:
            break
        approved.append(cleaned)
        total_len += len(cleaned) + 1
    narration = " ".join(approved).strip()
    # A single title, a list of tags, or a one-word label is not voiceover.
    return narration if len(narration.split()) >= 8 else ""


def ensure_voiceover_script(client: AirtableClient, request: dict[str, Any], parent: dict[str, Any], themes: dict[str, Any] | None = None) -> dict[str, Any]:
    """SAI1 for voiceover script when uploaded photos skipped themes (caption already set)."""
    parent = enforce_exact_voiceover_script(client, request, parent)
    exact = exact_requested_script(request)
    if exact:
        ensure_slide_voiceover_timeline(client, request, parent, themes)
        return themes or {}
    if field_str(parent, "Voiceover_URL") or field_str(parent, "Voiceover_Script"):
        ensure_slide_voiceover_timeline(client, request, parent, themes)
        return themes or {}
    if themes and str(themes.get("voiceover_script") or "").strip():
        apply_voiceover_script(client, parent, themes)
        ensure_slide_voiceover_timeline(client, request, parent, themes)
        return themes
    from sai1.processor import process_request

    title = theme_title(request, parent)
    if not title:
        raise StepBlocked("No title available for voiceover script")
    photos = _ordered_photo_assets(request) or []
    covered = _slide_captions(photos, title=title)
    result = process_request(
        title=title,
        covered_text="\n".join(f"{index + 1}. {text}" for index, text in enumerate(covered)) or "(none)",
        needed=0,
        total=max(1, len(covered)),
        market=studio_market_for_request(client, request, parent),
    )
    next_themes = result.get("themes") or {}
    if not str(next_themes.get("voiceover_script") or "").strip() and not script_locked(request):
        # P2 rearm uses this helper too; it must not block indefinitely on
        # the same silent SAI1 result that the initial Studio step recovered.
        existing_copy = voiceover_from_existing_caption(parent)
        if existing_copy:
            next_themes = {
                **next_themes,
                "voiceover_script": existing_copy,
                "slide_voiceovers": [],
            }
    if not str(next_themes.get("voiceover_script") or "").strip():
        raise StepBlocked(result.get("reason") or "SAI1 did not return a voiceover script")
    apply_voiceover_script(client, parent, next_themes)
    ensure_slide_voiceover_timeline(client, request, parent, next_themes, total=max(1, len(covered)))
    return next_themes


def step_themes(client: AirtableClient, ctx: dict[str, Any]) -> str:
    request = ctx["request"]
    parent = ctx["parent"]
    route = source_kind(ctx["job"].get("route"))
    if is_finished(ctx):
        if not parent:
            raise StepBlocked("Finished files need a promoted Content Item before the 3D thumbnail can be generated")
        if not caption_locked(request) and not field_str(parent, "Caption"):
            from sai1.processor import process_request

            title = theme_title(request, parent) or field_str(request, "Production_Request_ID") or "Untitled"
            result = process_request(
                title=title,
                covered_text="(none)",
                needed=0,
                total=1,
                market=studio_market_for_request(client, request, parent),
            )
            themes = result.get("themes") or {}
            apply_caption(client, parent, ctx["outputs"], themes)
            parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
            ctx["parent"] = parent
        from studio_produce.thumbnail import ensure_platform_thumbnails

        ensure_platform_thumbnails(client, request, parent, ctx.get("outputs") or [])
        ctx["parent"] = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
        return "ingest"
    if not parent:
        if route == "uploaded":
            return "audio"
        raise StepBlocked("Production Request has no promoted Content Item")
    assets = master_assets(request)
    # Check inherited copy before it can be reused for captions or narration.
    # This is a contextual confirmation, not authority to overwrite owner copy.
    if any(field_str(parent, name) for name in ("Caption", "Hashtags", "Voiceover_Script")):
        from studio_produce.inherited_copy_alignment import assess_inherited_copy, review_inherited_copy
        try:
            market = studio_market_for_request(client, request, parent)
        except StepBlocked:
            market = ""  # Unknown is advisory; existing profile checks remain in force.
        result = assess_inherited_copy(
            market=market, title=theme_title(request, parent), parent=parent, assets=assets,
            reviewer=review_inherited_copy,
        )
        if result.get("reason") == "review_unavailable":
            logger.warning("Creative alignment review unavailable for request=%s; evidence remains unverified", request.get("id"))
        if result["status"] == "confirmed_mismatch":
            raise StepBlocked("Creative location mismatch in inherited " + result["field"]
                + "; reconcile the selected profile and copy before production. " + result["reason"])
    expected = expected_photo_count(request, assets)
    needed = max(0, expected - len(assets)) if route in {"ai", "mixed"} else 0
    parent = enforce_exact_voiceover_script(client, request, parent)
    ctx["parent"] = parent
    need_caption = not caption_locked(request) and not field_str(parent, "Caption")
    need_script = voiceover_required(request, parent) and not field_str(parent, "Voiceover_Script") and not field_str(parent, "Voiceover_URL")
    photos = _ordered_photo_assets(request)
    slide_total = (len(photos) if photos is not None else len(assets)) + needed
    if not needed and not need_caption and not need_script:
        # Existing parent copy may have bypassed SAI1 entirely. Clean only
        # uncommitted output metadata, not the owner source or approved siblings.
        if not caption_locked(request) and (field_str(parent, "Caption") or field_str(parent, "Hashtags")):
            apply_caption(client, parent, ctx["outputs"], {}, market=studio_market_for_request(client, request, parent), preserve_parent=True)
        ensure_slide_voiceover_timeline(client, request, parent, total=slide_total)
        return "audio"
    from sai1.processor import process_request

    title = theme_title(request, parent)
    if not title:
        raise StepBlocked("No title available for slide themes")
    covered = _slide_captions(
        photos if photos is not None else sorted(assets, key=lambda item: int(item.get("order") or 0)),
        title=title,
    )
    result = process_request(
        title=title,
        covered_text="\n".join(f"{index + 1}. {text}" for index, text in enumerate(covered)) or "(none)",
        needed=needed,
        total=max(slide_total, len(covered) + needed),
        market=studio_market_for_request(client, request, parent),
    )
    if needed and not result.get("processed"):
        raise StepBlocked(result.get("reason") or "SAI1 did not return slide themes")
    themes = result.get("themes") or {}
    if needed:
        slides = ctx["slides"]
        ctx["slides"] = seed_ai_slides(client, request, parent, slides, needed, themes)
    else:
        apply_voiceover_script(client, parent, themes, locked=script_locked(request))
    if not caption_locked(request):
        apply_caption(client, parent, ctx["outputs"], themes, market=studio_market_for_request(client, request, parent))
    if script_locked(request):
        parent = enforce_exact_voiceover_script(client, request, parent)
        ctx["parent"] = parent
    ensure_slide_voiceover_timeline(
        client,
        request,
        ctx.get("parent") or parent,
        themes,
        total=max(slide_total, len(covered) + needed),
    )
    if need_script and not field_str(parent, "Voiceover_Script") and not field_str(ctx.get("parent") or parent, "Voiceover_Script"):
        parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
        ctx["parent"] = parent
        if not field_str(parent, "Voiceover_Script") and not script_locked(request):
            # Some SAI1 responses have every slide silent, including after
            # the retry. Use only the existing creator-facing caption as a
            # bounded, reviewable fallback. Nothing reaches scheduling here.
            existing_copy = voiceover_from_existing_caption(parent)
            if existing_copy:
                apply_voiceover_script(
                    client, parent, {"voiceover_script": existing_copy}, locked=False
                )
                # Clear any SAI1-created all-silent slide timeline so P2
                # synthesizes one continuous spoken track, not silence.
                ensure_slide_voiceover_timeline(
                    client,
                    request,
                    parent,
                    {},
                    total=max(slide_total, len(covered) + needed),
                )
        if not field_str(parent, "Voiceover_Script"):
            raise StepBlocked("SAI1 did not return a voiceover script")
    return "audio"


def step_audio(client: AirtableClient, ctx: dict[str, Any]) -> str:
    if is_finished(ctx):
        return "ingest"
    parent = ctx["parent"]
    request = ctx["request"]
    if not parent:
        return "images"
    want_voice = voiceover_required(request, parent)
    want_thumb = thumbnail_required(request, ctx.get("outputs"))
    has_voice = bool(field_str(parent, "Voiceover_URL"))
    has_thumb = is_designed_cover_url(field_str(parent, "Thumbnail_URL"))
    if (not want_voice or has_voice) and (not want_thumb or has_thumb):
        return "images"
    if want_voice and not has_voice:
        # P2 requires Ready for Voiceover + Generated script + Ready VO status.
        parent = rearm_voiceover_parent(client, request, parent)
        ctx["parent"] = parent
        patch = {}
        if want_thumb and not field_str(parent, "Thumbnail_URL") and field_str(parent, "Thumbnail_Status") != "Ready":
            patch["Thumbnail_Status"] = "Ready"
        elif field_str(parent, "Thumbnail_Status") in {"", "Not Started", "None"} and not want_thumb:
            patch["Thumbnail_Status"] = "Not Needed"
        if patch:
            client.update_record(CONTENT_ITEMS_TABLE, parent["id"], patch, typecast=True)
            parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
            ctx["parent"] = parent
    from p2.processor import process_request

    result = process_request(
        content_item_record_id=parent["id"],
        test_run_id=field_str(request, "Test_Run_ID") or None,
    )
    refreshed = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    ctx["parent"] = refreshed
    still_voice = want_voice and not field_str(refreshed, "Voiceover_URL")
    still_thumb = want_thumb and not is_designed_cover_url(field_str(refreshed, "Thumbnail_URL"))
    if still_voice:
        # A fresh TTS claim is expected while another P2 instance is creating
        # the exact narration. Retrying through the wait path preserves the
        # 20-minute lease and avoids 5 false Blocked/Needs Attention cycles.
        if result.get("reason") == "voiceover_already_in_flight":
            raise StepWait("Waiting for existing voiceover lease")
        if result.get("processed"):
            raise StepWait("Waiting for voiceover")
        raise StepBlocked(result.get("reason") or "P2 did not generate voiceover")
    if still_thumb:
        # Native grid cover: generate 3D block-letter after VO when P2 skipped thumb.
        from studio_produce.thumbnail import ensure_platform_thumbnails

        try:
            ensure_platform_thumbnails(client, request, refreshed, ctx.get("outputs") or [])
            refreshed = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
            ctx["parent"] = refreshed
        except Exception as exc:
            if result.get("reason") == "no_eligible_p2_route":
                raise StepBlocked(f"Thumbnail required but not generated: {exc}") from exc
            raise StepWait("Waiting for thumbnail")
        if not is_designed_cover_url(field_str(refreshed, "Thumbnail_URL")):
            raise StepWait("Waiting for thumbnail")
    return "images"


def step_images(client: AirtableClient, ctx: dict[str, Any]) -> str:
    if is_finished(ctx) or source_kind(ctx["job"].get("route")) == "uploaded":
        return "ingest"
    parent = ctx["parent"]
    if not parent:
        return "ingest"
    from carousel.parent import load_linked_slides

    slides = load_linked_slides(client, parent)
    ctx["slides"] = slides
    missing = [row for row in slides if not slide_image_url(row) and not field(row, "Deleted From Carousel")]
    if not missing:
        return "ingest"
    from c2.processor import process_request

    result = process_request(
        content_item_record_id=parent["id"],
        test_run_id=field_str(ctx["request"], "Test_Run_ID") or None,
        trigger_c3=False,
    )
    slides = load_linked_slides(client, parent)
    ctx["slides"] = slides
    still = [row for row in slides if not slide_image_url(row) and not field(row, "Deleted From Carousel")]
    if still:
        if result.get("reason") == "already_running":
            raise StepWait("C2 is already generating images")
        raise StepBlocked(result.get("reason") or f"{len(still)} slide(s) still missing an image URL")
    return "ingest"


def step_ingest(client: AirtableClient, ctx: dict[str, Any]) -> str:
    request = ctx["request"]
    parent = ctx["parent"]
    request_id = ctx["request_id"]
    assets = master_assets(request)
    if is_finished(ctx):
        if not assets:
            raise StepBlocked("Upload the finished file before review")
        upsert_master_queue(client, request_id, assets, test_run_id=field_str(request, "Test_Run_ID"))
        drain_smv1(request_id, field_str(request, "Test_Run_ID"), max_runs=max(2, len(assets) + 2))
        client.update_record(
            PRODUCTION_REQUESTS_TABLE,
            request_id,
            {
                "Studio_Variant_Status": "Not Needed",
                "Studio_Variant_Error": None,
                "Updated_At": utc_now(),
            },
            typecast=True,
        )
        ctx["request"] = client.get_record(PRODUCTION_REQUESTS_TABLE, request_id)
        return "stamp"
    expected = expected_photo_count(request, assets)
    slides = ctx.get("slides") or []
    if parent and not slides:
        from carousel.parent import load_linked_slides

        slides = load_linked_slides(client, parent)
        ctx["slides"] = slides
    next_assets = list(assets)
    for slide in slides:
        if len(next_assets) >= expected > 0:
            break
        url = slide_image_url(slide)
        if not url:
            continue
        if any(str(asset.get("carousel_slide_id") or "") == slide["id"] for asset in next_assets):
            continue
        next_assets.append({
            "id": f"ai{slide['id'].replace('rec', '')[:16]}",
            "order": len(next_assets) + 1,
            "name": f"studio-ai-{len(next_assets) + 1}.jpg",
            "mime_type": "image/jpeg",
            "source_format": "JPG",
            "url": url,
            "source": "studio_ai",
            "carousel_slide_id": slide["id"],
            "caption_mode": "ai",
            "caption": field_str(slide, "Studio_Slide_Caption"),
        })
    if len(next_assets) > len(assets):
        request = persist_masters(client, request_id, next_assets)
        ctx["request"] = request
        assets = next_assets
    if expected and len(assets) < expected:
        waiting = [row for row in slides if not slide_image_url(row)]
        if waiting:
            raise StepWait(f"Waiting for {expected - len(assets)} AI image(s) before ingest")
        raise StepBlocked(f"Need {expected} source photo(s); only {len(assets)} ingested")
    if assets:
        upsert_master_queue(client, request_id, assets, test_run_id=field_str(request, "Test_Run_ID"))
        drain_smv1(request_id, field_str(request, "Test_Run_ID"), max_runs=max(2, len(assets) + 2))
        request = reconcile_master_authority(client, request_id, client.get_record(PRODUCTION_REQUESTS_TABLE, request_id))
        ctx["request"] = request
    return "queue_crops"


def step_queue_crops(client: AirtableClient, ctx: dict[str, Any]) -> str:
    if is_finished(ctx):
        return "stamp"
    request_id = ctx["request_id"]
    request = reconcile_master_authority(client, request_id, client.get_record(PRODUCTION_REQUESTS_TABLE, request_id))
    ctx["request"] = request
    assets = master_assets(request)
    if not assets:
        raise StepBlocked("No Studio master photos to crop")
    missing = [
        asset for asset in assets
        if not str(asset.get("google_drive_file_id") or "").strip() or not str(asset.get("media_asset_record_id") or "").strip()
    ]
    if missing:
        upsert_master_queue(client, request_id, assets, test_run_id=field_str(request, "Test_Run_ID"))
        drained = drain_smv1(request_id, field_str(request, "Test_Run_ID"), max_runs=max(2, len(missing) + 2))
        request = reconcile_master_authority(client, request_id, client.get_record(PRODUCTION_REQUESTS_TABLE, request_id))
        ctx["request"] = request
        assets = master_assets(request)
        missing = [
            asset for asset in assets
            if not str(asset.get("google_drive_file_id") or "").strip() or not str(asset.get("media_asset_record_id") or "").strip()
        ]
        if missing:
            if drained:
                raise StepWait(f"{len(missing)} master(s) still missing Drive authority")
            raise StepBlocked(f"{missing[0].get('name') or 'Master photo'} is missing Drive authority")
    plan = parse_json(field(request, "Studio_Output_Plan_JSON"), {}) or {}
    ratios = required_ratios(plan)
    upsert_variant_queue(
        client,
        request_id,
        assets,
        ratios,
        test_run_id=field_str(request, "Test_Run_ID"),
        plan=plan,
    )
    from studio_produce.context import load_queue_rows

    rows = load_queue_rows(client, request_id)
    manifest = rebuild_variant_manifest(request_id, assets, ratios, rows, plan=plan)
    persist_variant_manifest(client, request_id, manifest)
    ctx["request"] = client.get_record(PRODUCTION_REQUESTS_TABLE, request_id)
    return "crops"


def step_crops(client: AirtableClient, ctx: dict[str, Any]) -> str:
    if is_finished(ctx):
        return "stamp"
    from studio_produce.context import load_queue_rows

    request_id = ctx["request_id"]
    request = ctx["request"]
    assets = master_assets(request)
    plan = parse_json(field(request, "Studio_Output_Plan_JSON"), {}) or {}
    ratios = required_ratios(plan)
    drain_smv1(request_id, field_str(request, "Test_Run_ID"), max_runs=8)
    rows = load_queue_rows(client, request_id)
    manifest = rebuild_variant_manifest(request_id, assets, ratios, rows, plan=plan)
    persist_variant_manifest(client, request_id, manifest)
    ctx["request"] = client.get_record(PRODUCTION_REQUESTS_TABLE, request_id)
    ready = int(manifest.get("plan_ready_count") or 0)
    target = int(manifest.get("plan_target_count") or 0)
    if manifest.get("plan_complete") or (target and ready >= target):
        return "stamp"
    outstanding = outstanding_count(rows)
    if outstanding:
        raise StepWait(f"Cropping {ready}/{target or manifest.get('target_count') or 0}")
    raise StepBlocked("Platform crops finished without a complete plan-ready manifest")


def _require_committed_destinations(client: AirtableClient, ctx: dict[str, Any]) -> None:
    request = ctx["request"]
    retired: set[str] = set()
    if requires_committed_fanout(request) and not read_committed_fanout(
        client, request, ctx.get("parent"), ctx.get("outputs") or [], retired=retired
    ):
        raise DurableFanoutWait("Waiting for complete committed platform destination handoff")
    if retired:
        # Finish only the posts that are still wanted; never touch retired ones.
        ctx["outputs"] = [row for row in ctx["outputs"] if row.get("id") not in retired]


def _ventanita_review_copy(client, ctx, targets):
    """Fill absent review metadata only, without replacing existing media."""
    from studio_produce.parked_stamp_recovery import VENTANITA_SIBLINGS, VENTANITA_HOLD, PUBLISH_ONLY_HOLD
    from studio_produce.thumbnail import is_designed_cover_url
    parent = ctx["parent"]
    caption = field_str(parent, "Caption")
    tags = field_str(parent, "Hashtags")
    cover = field_str(parent, "Thumbnail_URL")
    if not caption or not is_designed_cover_url(cover):
        raise StepWait("Waiting for Ventanita review caption and cover")
    for row in ctx["outputs"]:
        if row["id"] not in targets | {VENTANITA_SIBLINGS[11874]}:
            continue
        if not ctx["producer_lease_valid"]():
            raise StepWait("Waiting for exact committed stamp producer lease")
        fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"])
        sibling = fresh["id"] == VENTANITA_SIBLINGS[11874]
        if (first_linked_id(field(fresh,"Content_Item")) != parent["id"]
                or field_str(fresh,"Output_Status") != ("Ready for Review" if sibling else "In Production")
                or field_str(fresh,"Review_Status") not in {"","Pending Review","Review Sent"}
                or field_str(fresh,"Publish_Status") not in {"","Not Ready","Ready to Publish"}
                or field(fresh,"Auto_Publish_Enabled") is True
                or field(fresh,"Studio_Render_Review_Hold_Active") is True
                or any(field_str(fresh,k) for k in ("Production_Approved_At","Scheduled_Post_Date",
                    "Studio_Scheduled_At","YouTube_Scheduled_Publish_At","Published_At","Platform_Post_URL",
                    "Platform_Post_ID","Platform_Media_ID","Platform_Publish_Response_JSON",
                    "Publish_Started_At","SM_Factory_Held_Review_Receipt","Factory_Review_Handoff_Safety_Hold_At"))
                or (field(fresh,"Do_Not_Publish") is True and (
                    field_str(fresh,"Publish_Hold_Source") != "pipeline"
                    or field_str(fresh,"Publish_Hold_Reason") != (PUBLISH_ONLY_HOLD if sibling else VENTANITA_HOLD)))):
            raise StepWait("Ventanita review metadata ownership changed")
        if sibling and (field(fresh,"Do_Not_Publish") is not True
                or field_str(fresh,"Render_Status") != "Rendered"
                or not field_str(fresh,"Final_File_URL")):
            raise StepWait("Ventanita reviewed sibling media changed")
        patch = {}
        if not field_str(fresh,"Output_Caption"):
            if (field_str(fresh,"Studio_Effective_Requested_Caption")
                    or field_str(fresh,"Studio_Effective_Caption_Mode").lower().startswith("force exact")):
                raise StepWait("Ventanita caption authority changed")
            patch["Output_Caption"] = caption_with_hashtags(caption, field_str(fresh,"Output_Hashtags") or tags)
        if tags and not field_str(fresh,"Output_Hashtags"):
            patch["Output_Hashtags"] = tags
        if sibling and not field_str(fresh,"Thumbnail_URL"):
            patch["Thumbnail_URL"] = cover
        if patch:
            client.update_record(PLATFORM_OUTPUTS_TABLE, fresh["id"], patch, typecast=True)


def _chicago_storyboard_review_copy(client, ctx):
    """Fill only missing review metadata for the two original Story artifacts."""
    from studio_produce.parked_stamp_recovery import CHICAGO_STORIES, chicago_storyboard_targets
    from studio_produce.thumbnail import is_designed_cover_url
    parent = ctx["parent"]
    caption = field_str(parent, "Caption")
    tags = field_str(parent, "Hashtags")
    cover = field_str(parent, "Thumbnail_URL")
    if not caption or not is_designed_cover_url(cover):
        raise StepWait("Waiting for Chicago storyboard review caption and cover")
    for oid, expected_job in CHICAGO_STORIES.values():
        if not ctx["producer_lease_valid"]():
            raise StepWait("Waiting for exact committed stamp producer lease")
        fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, oid)
        if (first_linked_id(field(fresh,"Content_Item")) != parent["id"]
                or field_str(fresh,"Remotion_Job_ID") != expected_job
                or field_str(fresh,"Render_Status") != "Rendered"
                or field_str(fresh,"Output_Status") != "Ready for Review"
                or not field_str(fresh,"Final_File_URL") or not field_str(fresh,"Studio_Preview_URL")
                or field(fresh,"Do_Not_Publish") is not False
                or field(fresh,"Auto_Publish_Enabled") is True
                or field_str(fresh,"Review_Status") not in {"","Pending Review","Review Sent"}
                or field(fresh,"Studio_Render_Review_Hold_Active") is True
                or any(field_str(fresh,k) for k in ("Production_Approved_At","Scheduled_Post_Date",
                    "Studio_Scheduled_At","YouTube_Scheduled_Publish_At","Published_At",
                    "Platform_Post_URL","Platform_Post_ID","Platform_Media_ID",
                    "Platform_Publish_Response_JSON","Publish_Started_At","Publish_Hold_Reason",
                    "Studio_Publish_Dispatch_At","Publish_Locked_At","IG_Story_Container_ID","IG_Story_Post_ID"))):
            raise StepWait("Chicago storyboard Story review ownership changed")
        patch = {}
        if not field_str(fresh,"Output_Caption"):
            if (field_str(fresh,"Studio_Effective_Requested_Caption")
                    or field_str(fresh,"Studio_Effective_Caption_Mode").lower().startswith("force exact")):
                raise StepWait("Chicago storyboard caption authority changed")
            patch["Output_Caption"] = caption_with_hashtags(caption, field_str(fresh,"Output_Hashtags") or tags)
        if tags and not field_str(fresh,"Output_Hashtags"):
            patch["Output_Hashtags"] = tags
        if not field_str(fresh,"Thumbnail_URL"):
            patch["Thumbnail_URL"] = cover
        if patch:
            client.update_record(PLATFORM_OUTPUTS_TABLE, oid, patch, typecast=True)


def _prepare_pending_ai_review_copy(client: AirtableClient, ctx: dict[str, Any], rows: list[dict[str, Any]]) -> None:
    """Ensure ordinary AI-decides copy even if a durable resume skipped themes.

    Use the existing SAI1 and caption writer, never change an owned render,
    approved/held destination, exact caption, or finished passthrough. No
    render/approval transition is part of this metadata checkpoint.
    """
    request, parent = ctx["request"], ctx.get("parent")
    if not parent or is_finished(ctx) or caption_locked(request):
        return

    from studio_produce.shared_render import reservation_only_render_candidate
    from studio_produce.wabash_native_recovery import seed as wabash_seed

    def eligible(row):
        # An unapproved future MAE seed can already carry a legacy schedule
        # or Ready to Publish label. The independent render path explicitly
        # allows that reservation; its missing copy must not skip preparation.
        # Reuse the existing predicate rather than weakening real schedule,
        # approval, provider, or held-output fences.
        if (field_str(row, "Scheduled_Post_Date")
                or field_str(row, "YouTube_Scheduled_Publish_At")
                or field_str(row, "Publish_Status") == "Ready to Publish"):
            if not reservation_only_render_candidate(row) and not wabash_seed(request, row):
                return False
        return (
            field_str(row, "Studio_Effective_Caption_Mode").lower() == "ai decides"
            and field_str(row, "Output_Status") == "In Production"
            and not field_str(row, "Output_Caption").strip()
            and _finished_metadata_writable(row)
            and not any(field_str(row, name) for name in (
                "Studio_Effective_Requested_Caption", "Production_Approved_At",
                "Remotion_Job_ID", "Remotion_Status_URL", "Final_File_URL",
                "Studio_Story_Voiceover_Receipt_JSON",
                "Studio_Selected_Photo_Render_Claim", "Studio_Scheduled_At",
                "Studio_Render_Review_Hold_Active", "Factory_Review_Handoff_Safety_Hold_At",
                "SM_Factory_Held_Review_Receipt",
            ))
            and (not field_str(row, "Studio_Preview_URL") or wabash_seed(request, row))
            and field(row, "Auto_Publish_Enabled") is not True
            and not field_str(row, "Publish_Hold_Reason")
            and field_str(row, "Render_Status") not in {"Rendering", "Rendered", "Failed", "Blocked"}
        )

    pending = [row for row in rows if eligible(row)]
    if not pending:
        return
    lease = ctx.get("producer_lease_valid")
    if lease and not lease():
        raise StepWait("Waiting for existing producer lease for caption preparation")
    parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    pending = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in pending]
    pending = [row for row in pending if eligible(row)]
    if not pending:
        return
    market = studio_market_for_request(client, request, parent)
    themes = {}
    if not field_str(parent, "Caption").strip():
        from sai1.processor import process_request
        title = theme_title(request, parent).strip()
        if not title:
            raise StepWait("Waiting for caption source title")
        photos = _ordered_photo_assets(request)
        assets = photos if photos is not None else master_assets(request)
        covered = _slide_captions(assets, title=title)
        result = process_request(
            title=title, covered_text="\\n".join(f"{i + 1}. {s}" for i, s in enumerate(covered)) or "(none)",
            needed=0, total=max(1, len(assets)), market=market,
        )
        themes = result.get("themes") or {}
        if not str(themes.get("post_caption") or "").strip():
            raise StepWait("Waiting for generated post caption")
    if lease and not lease():
        raise StepWait("Waiting for existing producer lease for caption preparation")
    parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    pending = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in pending]
    pending = [row for row in pending if eligible(row)]
    if not pending:
        return
    apply_caption(client, parent, pending, themes, market=market, seed_request=request)
    ctx["parent"] = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    if not field_str(ctx["parent"], "Caption").strip():
        raise StepWait("Waiting for persisted parent post caption")
    if any(eligible(client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"])) for row in pending):
        raise StepWait("Waiting for persisted platform post caption")


def _prepare_ordinary_stamp_narration(client: AirtableClient, ctx: dict[str, Any]) -> None:
    """Resume ordinary committed automatic work before stamping an empty narration.

    Use the existing P2 owner and deduplication, never a second producer.
    This is not authority to replace an existing script/audio or repair a
    sibling with a paid Story receipt or active render.
    """
    request, parent = ctx["request"], ctx.get("parent")
    if (not parent or is_finished(ctx) or script_locked(request)
            or field_str(request, "Production_Notes").strip() != "origin=autonomous"
            or field_str(request, "Test_Run_ID")
            or not requires_committed_fanout(request)
            or not voiceover_missing(request, parent)):
        return
    lease = ctx.get("producer_lease_valid")
    if not lease or not lease():
        raise StepWait("Waiting for committed producer lease before narration preparation")
    parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    outputs = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in ctx["outputs"]]
    ctx["parent"], ctx["outputs"] = parent, outputs
    if not voiceover_missing(request, parent):
        return
    # Preserve a previously authored script; P2 reuses it. Fail closed if
    # any destination already owns narration/render or has left production.
    from studio_produce.wabash_native_recovery import seed as wabash_seed
    if not outputs or any(
        field_str(row, "Output_Status") != "In Production"
        or field_str(row, "Review_Status") == "Approved"
        or field_str(row, "Publish_Status") in {"Publishing", "Published"}
        or field_str(row, "Render_Status") in {"Rendering", "Rendered", "Failed"}
        or any(field_str(row, key) for key in (
            "Production_Approved_At", "Published_At", "Platform_Post_URL",
            "Platform_Post_ID", "Platform_Media_ID", "Publish_Started_At",
            "Remotion_Job_ID", "Remotion_Status_URL", "Final_File_URL",
            "Studio_Story_Voiceover_Receipt_JSON",
            "Studio_Selected_Photo_Render_Claim", "Voiceover_URL",
            "Studio_Render_Review_Hold_Active", "Factory_Review_Handoff_Safety_Hold_At",
            "SM_Factory_Held_Review_Receipt"))
        or (field_str(row, "Studio_Preview_URL") and not wabash_seed(request, row))
        for row in outputs
    ):
        raise StepWait("Waiting for existing narration or render ownership reconciliation")
    _require_committed_destinations(client, ctx)
    if not lease():
        raise StepWait("Waiting for committed producer lease before narration preparation")
    run_voiceover_p2(client, ctx, owned_stamp=True)
    ctx["parent"] = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    if not lease() or not field_str(ctx["parent"], "Voiceover_URL"):
        raise StepWait("Waiting for persisted parent narration before stamp")
    ctx["outputs"] = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in outputs]


def crops_unfinished(request: dict[str, Any]) -> bool:
    """True when packaging failed because the photo crops were never finished.

    Packaging again cannot help, so go back and make them (#5787). The cropping
    step only returns here once its count is full, so an unfilled count is also
    what keeps this from going round in circles.
    """
    if not master_assets(request) or field_str(request, "Studio_Variant_Status") == "Ready":
        return False
    crops = parse_json(field(request, "Studio_Variant_Manifest_JSON"), {}) or {}
    target = int(crops.get("plan_target_count") or 0)
    return not crops.get("plan_complete") and (not target or int(crops.get("plan_ready_count") or 0) < target)


def step_stamp(client: AirtableClient, ctx: dict[str, Any]) -> str:
    from studio_produce import prepared_parked_recovery as prepared
    if (prepared.scoped_job(ctx["request"],ctx.get("job") or {})
            and not prepared.holds_lifted(client,ctx)):
        lease=ctx.get("producer_lease_valid")
        if not lease or not lease() or not prepared.fresh_proof(client,ctx):
            raise PreparedRecoveryWait("Prepared family stamp authority unverified")
        # Already prepared by ordinary R3; do not restamp held siblings.
        return "render"
    _require_committed_destinations(client, ctx)
    if not ctx.get("outputs"):
        raise StepBlocked("No Platform Outputs found for this Production Request")
    # These exact pre-recovery handoffs were parked before parent preparation.
    # Reuse the existing theme/P2 stages under the original producer lease;
    # do not stamp a new Story with a missing parent script.
    from studio_produce.parked_stamp_recovery import scope_matches, committed_stamp_candidate, ventanita_targets, chicago_storyboard_targets
    chicago_targets = chicago_storyboard_targets(ctx["request"],ctx["job"],ctx.get("parent"),ctx["outputs"])
    scoped_targets = chicago_targets or ventanita_targets(ctx['request'],ctx['job'],ctx.get('parent'),ctx['outputs'])
    if (scope_matches(ctx["request"],ctx["job"],ctx.get("parent"))
            and any(field_str(row,"Render_Status") != "Rendered" for row in ctx["outputs"])):
        if not (ctx.get("producer_lease_valid") and ctx["producer_lease_valid"]()):
            raise StepWait("Waiting for exact committed stamp producer lease")
        if not committed_stamp_candidate(client,ctx["request"],ctx["job"],ctx["parent"],
                                         ctx["outputs"],admission=False):
            raise StepWait("Waiting for exact committed stamp recovery ownership")
        parent = ctx["parent"]
        if voiceover_missing(ctx["request"],parent) or (not caption_locked(ctx["request"])
                                                         and not field_str(parent,"Caption")):
            # Preserve completed siblings even if old parent copy is absent.
            pending = [row for row in ctx["outputs"] if field_str(row,"Render_Status") != "Rendered"]
            original = ctx["outputs"]
            ctx["outputs"] = pending
            try:
                step_themes(client,ctx)
                ctx["parent"] = client.get_record(CONTENT_ITEMS_TABLE,parent["id"])
                if voiceover_missing(ctx["request"],ctx["parent"]):
                    # P3's separate output enrichment is not the owner of
                    # this already committed fanout. Continue through stamp.
                    run_voiceover_p2(client,ctx,owned_stamp=True)
            finally:
                ctx["outputs"] = original
            ctx["outputs"] = [client.get_record(PLATFORM_OUTPUTS_TABLE,row["id"]) for row in original]
            if (not ctx["producer_lease_valid"]() or not committed_stamp_candidate(
                    client,ctx["request"],ctx["job"],ctx["parent"],ctx["outputs"],admission=False)):
                raise StepWait("Waiting for exact committed stamp recovery ownership")
    if _finished_caption_pending(ctx["request"], ctx["outputs"]):
        if not ctx.get("parent") or (not requires_committed_fanout(ctx["request"]) and not read_committed_fanout(
                client, ctx["request"], ctx.get("parent"), ctx["outputs"])):
            raise StepWait("Waiting for complete committed platform destination handoff")
        _prepare_finished_captions(client, ctx["request"], ctx["parent"], ctx["outputs"])
        ctx["parent"] = client.get_record(CONTENT_ITEMS_TABLE, ctx["parent"]["id"])
        ctx["outputs"] = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in ctx["outputs"]]
    if is_finished(ctx) and finished_origin_kind((ctx.get("request") or {}).get("fields") or ctx.get("request") or {}) == "finished-video":
        from studio_produce.public_preview import ensure_finished_preview_masters

        ctx["request"] = ensure_finished_preview_masters(client, ctx["request"])
    cover_only = all(_output_file_ready(row) for row in ctx["outputs"])
    if ctx.get("parent") and (
        is_finished(ctx)
        or thumbnail_required(ctx["request"], ctx.get("outputs"))
        or any(_output_missing_review_cover(row) for row in ctx["outputs"])
    ):
        from studio_produce.thumbnail import ensure_platform_thumbnails

        cover_rows = ctx.get("outputs") or []
        if scoped_targets:
            cover_rows = [row for row in cover_rows if row["id"] in scoped_targets]
        if _home_finished_request(ctx["request"]):
            cover_rows = [row for row in cover_rows if _finished_metadata_writable(row)]
        if cover_rows:
            ensure_platform_thumbnails(client, ctx["request"], ctx["parent"], cover_rows)
        ctx["parent"] = client.get_record(CONTENT_ITEMS_TABLE, ctx["parent"]["id"])
        ctx["outputs"] = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in ctx["outputs"]]
    if cover_only:
        if any(_output_missing_review_cover(row) for row in ctx["outputs"]):
            raise StepWait("Waiting for thumbnail")
        return "done"
    if scoped_targets:
        if not committed_stamp_candidate(client,ctx["request"],ctx["job"],ctx["parent"],
                                         ctx["outputs"],admission=False):
            raise StepWait("Waiting for exact committed stamp recovery ownership")
        if chicago_targets:
            _chicago_storyboard_review_copy(client,ctx)
        else:
            _ventanita_review_copy(client,ctx,scoped_targets)
        ctx["outputs"] = [client.get_record(PLATFORM_OUTPUTS_TABLE,row["id"]) for row in ctx["outputs"]]
    stamp_rows = [row for row in ctx["outputs"] if not scoped_targets or row["id"] in scoped_targets]
    _prepare_pending_ai_review_copy(client, ctx, stamp_rows)
    _prepare_ordinary_stamp_narration(client, ctx)
    # Always use current rows after either checkpoint, not the pre-P2 snapshot.
    stamp_rows = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in stamp_rows]
    result = stamp_outputs(client, ctx["request"], stamp_rows, ctx["parent"])
    if result["missing"]:
        if not is_finished(ctx) and not scoped_targets and crops_unfinished(ctx["request"]):
            return "queue_crops"
        raise StepBlocked(f"{len(result['missing'])} output(s) are missing a complete source package")
    if is_finished(ctx):
        return "done"
    return "render"


def _output_file_ready(output: dict[str, Any]) -> bool:
    if pending_gallery(output):
        return False
    status = field_str(output, "Output_Status")
    if status == "Ready for Review" and field(output, "Do_Not_Publish") is not True:
        platform = field_str(output, "Platform")
        mapping = field_str(output, "Platform_Output_Type")
        from studio_produce.native_gallery import meta_gallery
        selected = parse_json(field(output, "Selected_Assets_JSON"), {}) or {}
        # Never let a sparse manifest or an ordinary unverified native gallery
        # satisfy the parent completion test by status/preview URL alone.
        if (field_str(output, "Render_Status") == "Native Photo Route"
                and (owned_gallery(output) or field(output, "Production_Request_Output"))
                and isinstance(selected, dict)
                and selected.get("authority") != "studio_finished_passthrough"):
            if meta_gallery(platform, field_str(output, "Studio_Output_Type"), mapping):
                return verified_gallery(output)
            if platform == "TikTok" and mapping == "TikTok Slideshow":
                return native_review_manifest_ready(output) and (
                    field(output, "Image_Output_Selected") is True
                    and field_str(output, "Asset_Aspect_Family") == "9:16"
                    and str(field(output, "Image_Count")) == str(field(output, "Selected_Clip_Count"))
                    and field_str(output, "TikTok_Draft_Type") ==
                    ("Single Photo" if str(field(output, "Selected_Clip_Count")) == "1" else "Photo Carousel")
                    and field_str(output, "Image_Publish_Mode") == "TikTok Draft")
    if status in {"Ready for Review", "Approved for Publishing", "Published"}:
        if field_str(output, "Final_File_URL") or field_str(output, "Studio_Preview_URL"):
            return True
        if field_str(output, "Render_Status") == "Native Photo Route":
            return True
    return False


def _output_missing_review_cover(output: dict[str, Any]) -> bool:
    if not needs_grid_cover(output):
        return False
    return not is_designed_cover_url(field_str(output, "Thumbnail_URL"))


def _output_ready(output: dict[str, Any]) -> bool:
    return _output_file_ready(output)


def render_progress_detail(outputs: list[dict[str, Any]] | None = None) -> str:
    rows = [row for row in (outputs or []) if row]
    total = len(rows)
    if total <= 0:
        return "Rendering"
    ready = sum(1 for row in rows if _output_ready(row))
    return f"Rendering {ready}/{total}"


def _is_transient_render_error(exc: BaseException) -> bool:
    text = str(exc or "").lower()
    needles = (
        "timed out",
        "timeout",
        "temporarily unavailable",
        "connection reset",
        "connection aborted",
        "remote disconnected",
        "connectionpool",
        "read timed out",
        "503",
        "502",
        "504",
        # Timing Engine empty/non-JSON 200 used to park the whole produce job
        # (Chicago Content 454 / Expecting value: line 1 column 1).
        "expecting value",
        "timing engine returned empty",
        "timing engine returned non-json",
    )
    return any(n in text for n in needles)


def _is_delay_render_failure(output: dict[str, Any]) -> bool:
    text = " ".join(
        (
            field_str(output, "Remotion_Error_Message"),
            field_str(output, "Final_File_Error_Message"),
        )
    ).lower()
    needles = (
        "delayrender",
        "delay-render",
        "request closed",
        "could not extract frame",
        "exit code 1",
    )
    return any(needle in text for needle in needles)


def _requeue_failed_render(client: AirtableClient, output_id: str) -> None:
    # Park in the waiting queue so Pipeline shows "Waiting in render queue"
    # instead of another immediate "Trying Again" / Rendering stamp. Worker
    # admit promotes the head of the line when the Remotion slot is free.
    client.update_record(
        PLATFORM_OUTPUTS_TABLE,
        output_id,
        {
            "Render_Status": "Waiting in Render Queue",
            "Remotion_Job_ID": "",
            "Remotion_Status_URL": "",
            "Remotion_Error_Message": "",
            "Final_File_Error_Message": "",
            "Remotion_Props_JSON": "",
        },
        typecast=True,
    )


def waiting_on_existing_render_job(output: dict[str, Any]) -> bool:
    """A queued label must not cause a second R4 launch for a known Remotion job."""
    return (
        field_str(output, "Render_Status") in {"Ready for Render", "Waiting in Render Queue"}
        and bool(field_str(output, "Remotion_Job_ID"))
        and bool(field_str(output, "Remotion_Status_URL"))
    )


# Exact protected inventory 46161305343. Existing five finished siblings
# are never passed to render, shared propagation, or thumbnail regeneration.
_EXACT_3159_CACHE_SCOPES = {
    "recyGAoFNARh8msjb": ("spj-df966d390fcf", "rec7Pz6dVvZpnDMjT", "recLzYh6rylP7ghEy",
        {"reca0sGK6zAqbjB2z", "reczznW0ZqbaSXcdS", "recse6A8NtKbGvTKp", "rec6trCDSrCbcLpoX", "recXHofND6ZV8Zt3m"}),
    "recv3RruCzNtq4bes": ("spj-847eb830f431", "recm83Z4R3CdpgQrI", "recRyS2Gsy8uh10ND",
        {"rec4z6GbCVC2ZOQ9k", "rec6ljYtGgeZntLIC", "recgLHhzj6GETHT5r", "recDg9Z5w2bVsViCg", "recSD98TJ66ys0Yin"}),
}


def _exact_3159_cache_scope(ctx):
    job_id, parent_id, target, siblings = _EXACT_3159_CACHE_SCOPES[ctx["request_id"]]
    from studio_produce.story_voiceover import RECEIPT, exact_3159_cache_receipt, needs_story_voiceover
    from render.fields import parse_json_field
    rows = {row["id"]: row for row in ctx.get("outputs") or []}
    row = rows.get(target)
    if (set(rows) != siblings | {target} or len(ctx.get("outputs") or []) != 6
            or (ctx.get("job") or {}).get("job_id") != job_id
            or (ctx.get("parent") or {}).get("id") != parent_id or not row
            or not field_str(ctx.get("parent") or {}, "Voiceover_URL")
            or not needs_story_voiceover(row)
            or first_linked_id(field(row, "Content_Item")) != parent_id
            or not exact_3159_cache_receipt(row, parent_id, parse_json_field(field(row, RECEIPT)) or {})
            or field_str(row, "Review_Status") not in {"", "Pending Review", "Review Sent"}
            or field_str(row, "Publish_Status") != "Not Ready"
            or field_str(row, "Output_Status") not in {"In Production", "Ready for Review"}
            or field_str(row, "Render_Status") not in {"Blocked", "Ready for Render", "Waiting in Render Queue", "Rendering", "Rendered"}
            or (field_str(row, "Render_Status") != "Blocked"
                and (parse_json_field(field(row, RECEIPT)) or {}).get("state") != "verified")
            or any(field_str(row, key) for key in (
                "Scheduled_Post_Date", "Studio_Scheduled_At", "YouTube_Scheduled_Publish_At",
                "Production_Approved_At", "Published_At", "Platform_Post_URL", "Manual_Published_URL",
                "Platform_Post_ID", "Platform_Media_ID", "Publish_Started_At", "Last_Publish_Attempt_At",
                "Studio_Publish_Dispatch_At", "Publish_Locked_At", "IG_Story_Container_ID", "IG_Story_Post_ID"))
            or any(field_str(row, key) not in {"", "0"} for key in ("Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))
            or any(not _output_file_ready(rows[s]) or field_str(rows[s], "Output_Status") != "Approved for Publishing"
                   or field_str(rows[s], "Review_Status") != "Approved" or _output_missing_review_cover(rows[s]) for s in siblings)):
        raise StepBlocked("Exact cached Story recovery identity, receipt or approved sibling package changed")
    return target


# Two exact held history pairs from authenticated inventory 46161305343.
_EXACT_3159_HISTORY_SCOPES = {
    "rec9iM9aQBPhA1e2q": ("spj-6d4027b5f68c", "reccVyNLdmJJeI8hG",
        {"recTGV5aRLO8ozQPN", "recDq8zXGSpvm0GIH", "recsWGXZRJPhud1YK", "recU8UApFqpBbWWED"}),
    "recuuGJr8rUO5ZV4r": ("spj-6503040975b2", "recG0b34XYwYWggTp",
        {"rec9QBtII1D3mQize", "rec6ZCHaBK3OPtzOd", "rec6guUOaK2BWOI5U", "recWLv9LxG1Pq4p5O"}),
}


def _exact_3159_history_scope(ctx):
    from studio_produce.story_history_recovery import HISTORY_RECOVERY
    from studio_produce.story_voiceover import RECEIPT, needs_story_voiceover, STORY_CACHE_ERRORS
    from render.fields import parse_json_field
    job_id, parent_id, siblings = _EXACT_3159_HISTORY_SCOPES[ctx["request_id"]]
    evidence = HISTORY_RECOVERY[parent_id]
    targets = frozenset(evidence["outputs"])
    rows = {r["id"]:r for r in ctx.get("outputs") or []}
    if (set(rows) != siblings | targets or len(ctx.get("outputs") or []) != 6
            or (ctx.get("job") or {}).get("job_id") != job_id
            or (ctx.get("parent") or {}).get("id") != parent_id
            or not field_str(ctx.get("parent") or {}, "Voiceover_URL")
            or any(not _output_file_ready(rows[s]) or field_str(rows[s], "Output_Status") != "Approved for Publishing"
                   or field_str(rows[s], "Review_Status") != "Approved" or _output_missing_review_cover(rows[s]) for s in siblings)):
        raise StepBlocked("Exact history Story parent or approved sibling package changed")
    digest = evidence["fingerprint"]
    url = f"https://media.chicagoshining.com/studio/previews/story-voiceover/{parent_id}/{digest}.mp3"
    receipts = []
    for ident in targets:
        row = rows[ident]
        r = parse_json_field(field(row, RECEIPT)) or {}
        state = field_str(row, "Render_Status")
        if (not needs_story_voiceover(row) or first_linked_id(field(row,"Content_Item")) != parent_id
                or field(row,"Do_Not_Publish") is not True or field(row,"Auto_Publish_Enabled") is not False
                or field_str(row,"Review_Status") not in {"","Pending Review","Review Sent"}
                or field_str(row,"Publish_Status") != "Not Ready"
                or field_str(row,"Output_Status") not in {"In Production","Ready for Review"}
                or state not in {"Blocked","Ready for Render","Waiting in Render Queue","Rendering","Rendered"}
                or any(field_str(row,k) for k in ("Scheduled_Post_Date","Studio_Scheduled_At","YouTube_Scheduled_Publish_At",
                    "Production_Approved_At","Published_At","Platform_Post_URL","Manual_Published_URL","Platform_Post_ID",
                    "Platform_Media_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At",
                    "Publish_Locked_At","IG_Story_Container_ID","IG_Story_Post_ID"))
                or any(field_str(row,k) not in {"","0"} for k in ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count"))
                or not isinstance(r,dict)
                or (state=="Blocked" and field_str(row,"Remotion_Error_Message") not in STORY_CACHE_ERRORS)
                or (r and (r.get("fingerprint")!=digest or r.get("url")!=url
                           or r.get("state") not in {"failed","verified"}))
                or (r.get("state")=="failed" and r.get("sha256"))
                or (r.get("state")=="verified" and (r.get("history_original_sha256")!=evidence["sha256"]
                    or r.get("history_created_at")!=evidence["created_at"]
                    or not re.fullmatch(r"[a-f0-9]{64}",str(r.get("sha256") or ""))))
                or (state!="Blocked" and r.get("state")!="verified")):
            raise StepBlocked("Exact audited history Story receipt or publication fence changed")
        if r: receipts.append(r)
    if not receipts or len({r["sha256"] for r in receipts if r.get("sha256")})>1:
        raise StepBlocked("Exact audited history claim missing or ambiguous")
    return targets


# Exact held storage cohort from protected inventory 46161305343. Only the
# two unfinished Stories may enter rendering; completed siblings are read-only.
_EXACT_3159_STORAGE_SCOPES = {
    "recB4H2MSi6b0zhqz": ("spj-240011e02b18", "rec98yS7Pl7tAAqih",
        {"recZVRMvmIYwTwKTd", "recvUWDcO2Y2L0MK1"},
        {"recazCj6ItHH0TuOl", "recXN5AI6V4kQ98Xo", "recqHtw90LTcFhXfJ", "recPRFkZmeQ3FvLOi"}),
    "recLprSXgeNbgKABG": ("spj-b8cba2008c3b", "recbjg7rXQCiA6DzY",
        {"recONsGlBKsE8VTdP", "recKwClsbFCOJaKbC"},
        {"recDpIhU2YQzjNX8a", "recXr2l859AnZkK1f", "recEyaTmyn4m2YBzg", "recvLW8Slruf38vHE"}),
    "recqfMGjV1CnCP5CB": ("spj-507e47315148", "rec0gE5IoTuSoqy5E",
        {"receOfwtyngfyCboh", "recgCPmQEWy5cA5Nw"},
        {"recZ4VQiZwDFdV3ES", "rec0MgDWDbnFMMv1R", "recv2FiOR2Cirmjq2", "recCdUyGSbCgELtlD"}),
    "recKEr3ODsfNktfRr": ("spj-7312a08e15ed", "rec1LmWHV6VvfdXp0",
        {"recv8TRI6cYAwF1AF", "recqIuVlct8IMs56a"},
        {"recB1EBNPlsSH2wic", "recdpFoKZso5MJvqP", "recdQfNKS3NDaeu5a", "recmCasHl2KczFhHh"}),
    "recmnzwPSdKUYTioL": ("spj-36974e5ee4a9", "recKTD3ZnQpNxxvgH",
        {"reczMVFz209yngV1H", "recCypRwiZF4xHMgE"},
        {"recWAZYeW0AjXRzfU", "recjZ3rO1mKOtCkw6", "rec5Uan8VDPoYosN5", "reclg0bUmZ4FujelK"}),
    "recA97cVeskb9KQBm": ("spj-204c783abd6c", "recQnOwB4Qg9FHIup",
        {"reclCt4yPUBDhPR9Y", "recfrU5PjR5d5VwsR"},
        {"recdO6F0E2rIsoUu6", "recNSZat1EbYwKHYP", "rectAMY2i0IqdJijk", "rec14ac9uFPpXEwJ4"}),
    "rec2yYRS9aVFeK1r3": ("spj-ecee66d967b7", "recrUkXlSXxtwztFU",
        {"recRHAB4dpThNs7TT", "recewgpHg6l7SI344"},
        {"recNKpKKQOdo7ttQM", "recKoUN5ybT1Bycrm", "recdhHruzJ1MuTlXP", "rec0p3ccFHUeGLP0u"}),
    "reci9P7UQXRVFtuTM": ("spj-fc821999471c", "recsusqK58K0eP6z3",
        {"recihZZobVTvXDuer", "rec5wWC93FYeXiqRR"},
        {"recA47MByJcYZ84sk", "recqbTgXsFDUiH77C", "rec3ryKwcQbNcODCb", "recf2NMDrZMXhQXA1"}),
    "recenOlc16BzYh6XV": ("spj-485602388fb9", "recs0vBdT1jmUIWL0",
        {"recBOQEGqk0lgF4HF", "reckFi5S3Ynrxxggl"},
        {"rec67KnX39WE2FEAS", "recrYAgLe1h1HIWzs", "recfUmaVUQZIllhgA", "reccS9JI9e5j0nKUp"}),
}


def _storage_stories_still_held(ctx):
    """Use the audited route unless both Stories are present and released."""
    from studio_produce.story_voiceover import still_held_storage
    targets = _EXACT_3159_STORAGE_SCOPES[ctx["request_id"]][2]
    found = [row for row in ctx.get("outputs") or [] if row.get("id") in targets]
    return len(found) != len(targets) or any(still_held_storage(row) for row in found)


def _exact_3159_storage_scope(ctx):
    from studio_produce.story_voiceover import (
        HELD_STORAGE_RECOVERY, RECEIPT, storage_recovery_error,
        held_storage_identity, needs_story_voiceover,
    )
    from render.fields import parse_json_field
    job_id, parent_id, targets, siblings = _EXACT_3159_STORAGE_SCOPES[ctx["request_id"]]
    parent = ctx.get("parent") or {}
    rows = {r["id"]: r for r in ctx.get("outputs") or []}
    if (set(rows) != targets | siblings or len(ctx.get("outputs") or []) != 6
            or (ctx.get("job") or {}).get("job_id") != job_id
            or parent.get("id") != parent_id or not field_str(parent, "Voiceover_URL")
            or any(not _output_file_ready(rows[s])
                   or field_str(rows[s], "Output_Status") != "Approved for Publishing"
                   or field_str(rows[s], "Review_Status") != "Approved"
                   or _output_missing_review_cover(rows[s]) for s in siblings)):
        raise StepBlocked("Exact storage Story identity or approved sibling package changed")
    checksums = set()
    for ident in targets:
        row = rows[ident]
        state = field_str(row, "Render_Status")
        receipt = parse_json_field(field(row, RECEIPT)) or {}
        mapped = HELD_STORAGE_RECOVERY.get(ident)
        if (not mapped or mapped[0] != parent_id
                or not needs_story_voiceover(row) or first_linked_id(field(row, "Content_Item")) != parent_id
                or not held_storage_identity(row, parent)
                or field_str(row, "Output_Status") not in {"In Production", "Ready for Review"}
                or state not in {"Blocked", "Ready for Render", "Waiting in Render Queue", "Rendering", "Rendered"}
                or (state == "Blocked" and field_str(row, "Remotion_Error_Message") != storage_recovery_error(row))
                or not isinstance(receipt, dict)
                or (receipt and (receipt.get("fingerprint") != mapped[1]
                    or receipt.get("url") != f"https://media.chicagoshining.com/studio/previews/story-voiceover/{parent_id}/{mapped[1]}.mp3"
                    or receipt.get("state") != "verified"
                    or not re.fullmatch(r"[a-f0-9]{64}", str(receipt.get("sha256") or ""))))
                or (state in {"Rendering", "Rendered"} and not receipt)):
            raise StepBlocked("Exact held storage Story receipt or publication fence changed")
        if receipt:
            checksums.add(receipt["sha256"])
    if len(checksums) > 1:
        raise StepBlocked("Exact storage sibling narration checksums disagree")
    return frozenset(targets)


def _exact_highline_reserved_scope(ctx):
    """Preserve the four approved siblings and only resume the two Stories."""
    from studio_produce.story_history_recovery import HISTORY_RECOVERY
    from studio_produce.story_voiceover import (
        HIGHLINE_RESERVED_PARENT, HIGHLINE_RESERVED_DATES, HIGHLINE_RESERVED_CAPTION,
        RECEIPT, reserved_highline_identity, STORY_CACHE_ERRORS,
    )
    from render.fields import parse_json_field
    targets = frozenset(HIGHLINE_RESERVED_DATES)
    siblings = {"recmqUkG1NuYaz9eP", "recGIjeCCyQ2ixNkK", "recmsFqaDm0ptCk6K", "recf4ViS94t18AAtq"}
    rows = {row["id"]: row for row in ctx.get("outputs") or []}
    parent = ctx.get("parent") or {}
    if (set(rows) != targets | siblings or len(ctx.get("outputs") or []) != 6
            or (ctx.get("job") or {}).get("job_id") != "spj-a595651785f9"
            or parent.get("id") != HIGHLINE_RESERVED_PARENT
            or not field_str(parent,"Voiceover_URL")
            or any(not _output_file_ready(rows[s])
                or field_str(rows[s],"Output_Status") != "Approved for Publishing"
                or field_str(rows[s],"Review_Status") != "Approved"
                or _output_missing_review_cover(rows[s]) for s in siblings)):
        raise StepBlocked("Reserved High Line exact parent or approved sibling package changed")
    evidence = HISTORY_RECOVERY[HIGHLINE_RESERVED_PARENT]
    digest = evidence["fingerprint"]
    url = f"https://media.chicagoshining.com/studio/previews/story-voiceover/{HIGHLINE_RESERVED_PARENT}/{digest}.mp3"
    completed = "recGWbCjBIVt7B7nG"
    protected = rows[completed]
    if (field_str(protected,"Review_Status") == "Approved"
            and field_str(protected,"Output_Status") in {"Approved for Publishing","Published"}
            and _output_file_ready(protected)
            and field_str(protected,"Render_Status") == "Rendered"
            and field_str(protected,"Studio_Media_Contract_Receipt_JSON")
            and field_str(protected,"Remotion_Job_ID") == "job-20261204195426-6d7cfd8c-2225221675b89fb30d1b3c255aacc786"):
        proof = parse_json_field(field(protected,RECEIPT)) or {}
        if (proof.get("state") != "verified" or proof.get("fingerprint") != digest
                or proof.get("sha256") != "3a1e8cd7779295a4c726eb1518a1ff23118934d8070460f521781df51d947b1c"
                or proof.get("history_original_sha256") != evidence["sha256"]):
            raise StepBlocked("Approved High Line Story narration changed")
        targets = targets - {completed}
    checksums = set()
    seen = 0
    for ident in targets:
        row = rows[ident]
        state = field_str(row,"Render_Status")
        receipt = parse_json_field(field(row,RECEIPT)) or {}
        if (not reserved_highline_identity(row,parent)
                or state not in {"Blocked","Ready for Render","Waiting in Render Queue","Rendering","Rendered"}
                or (state == "Blocked" and field_str(row,"Remotion_Error_Message") not in STORY_CACHE_ERRORS)
                or not isinstance(receipt,dict)
                or (receipt and (receipt.get("fingerprint") != digest or receipt.get("url") != url
                                 or receipt.get("state") not in {"failed","prepared","verified"}))
                or (receipt.get("state") == "failed" and (ident != "recGWbCjBIVt7B7nG" or receipt.get("sha256")))
                or (receipt.get("state") in {"prepared","verified"} and (
                    receipt.get("history_original_sha256") != evidence["sha256"]
                    or receipt.get("history_created_at") != evidence["created_at"]
                    or not re.fullmatch(r"[a-f0-9]{64}",str(receipt.get("sha256") or ""))))
                or (state != "Blocked" and (receipt.get("state") != "verified"
                    or field_str(row,"Publish_Status") != "Not Ready"
                    or field_str(row,"Output_Caption").replace("\\n","\n") != HIGHLINE_RESERVED_CAPTION))):
            raise StepBlocked("Reserved High Line exact Story source or publication fence changed")
        if receipt:
            seen += 1
        if receipt.get("sha256"):
            checksums.add(receipt["sha256"])
    if not seen or len(checksums)>1:
        raise StepBlocked("Reserved High Line original narration receipt missing or ambiguous")
    return targets


def _verified_story_recovery_scope(ctx: dict[str, Any]) -> str | frozenset[str] | None:
    """Exact #3159 probe: render only the held Story, not approved siblings.

    The existing parent job remains the canonical, governed unit. Preserve
    finished sibling packages and their schedules while proving its render
    step can genuinely complete. Do not widen to a different revision.
    """
    if ctx.get("request_id") == "recrGxlPy9WgeIGGu":
        return _exact_highline_reserved_scope(ctx)
    if ctx.get("request_id") == "recWz4cmYNpDuxbsy":
        from studio_produce.story_voiceover import GANTRY_OUTPUT, gantry_story_identity, RECEIPT
        from render.fields import parse_json_field
        rows = ctx.get("outputs") or []
        if (len(rows)!=1 or rows[0].get("id")!=GANTRY_OUTPUT
                or (ctx.get("job") or {}).get("job_id")!="spj-fc7ae4feb567"
                or not gantry_story_identity(rows[0],ctx.get("parent") or {})
                or field_str(rows[0],"Render_Status") not in {"Ready for Render","Waiting in Render Queue","Rendering","Rendered","Failed"}):
            raise StepBlocked("Exact surviving Gantry Story recovery scope changed")
        if field_str(rows[0],"Render_Status") in {"Rendering","Rendered","Failed"}:
            receipt=parse_json_field(field(rows[0],RECEIPT)) or {}
            if receipt.get("state")!="verified" or not receipt.get("sha256") or not receipt.get("claim_token"):
                raise StepBlocked("Gantry Story source-bound narration proof missing")
        return GANTRY_OUTPUT

    if ctx.get("request_id") in _EXACT_3159_STORAGE_SCOPES and _storage_stories_still_held(ctx):
        return _exact_3159_storage_scope(ctx)
    if ctx.get("request_id") in _EXACT_3159_HISTORY_SCOPES:
        return _exact_3159_history_scope(ctx)
    if ctx.get("request_id") in _EXACT_3159_CACHE_SCOPES:
        return _exact_3159_cache_scope(ctx)
    if (ctx.get("request_id") != "recEDPsqJlxaGHCyO"
            or (ctx.get("job") or {}).get("job_id") != "spj-854f9cd1bdf8"):
        return None
    target = "recoheiAMq2vG48V3"
    rows = {row["id"]: row for row in ctx.get("outputs") or []}
    row = rows.get(target)
    if not row or field(row, "Do_Not_Publish") is not True:
        raise StepBlocked("Exact held Story recovery hold or identity changed")
    from studio_produce.story_voiceover import RECEIPT, needs_story_voiceover
    from render.fields import parse_json_field
    receipt = parse_json_field(field(row, RECEIPT)) or {}
    expected = {"recmeqaimrNohhz3y", "recXKsz1oxOy8ooUn", "recgtoz6TcTHKgg00",
                "recVBua7DyEmUQs8X", "reccgtEdV1EKo4Hlp", target}
    if (set(rows) != expected or len(ctx.get("outputs") or []) != 6
            or (ctx.get("parent") or {}).get("id") != "rec9qS53G7HDoyCL5"
            or (ctx.get("job") or {}).get("job_id") != "spj-854f9cd1bdf8"
            or not needs_story_voiceover(row)
            or not isinstance(receipt, dict) or receipt.get("state") != "verified"
            or receipt.get("fingerprint") != "0454c4863049a512c784d2964e74a587387baa5665a2753a1bb8f5b3c501c18d"
            or receipt.get("sha256") != "e6d305b08797e5c83f5ee30104384e702573cfe0d352a8a078f6eee6df1982fb"
            or field(row, "Auto_Publish_Enabled") is not False
            or field_str(row, "Review_Status") == "Approved"
            or field_str(row, "Output_Status") not in {"In Production", "Ready for Review"}
            or field_str(row, "Render_Status") not in {"Blocked", "Ready for Render", "Waiting in Render Queue", "Rendering", "Rendered"}
            or any(field_str(row, key) for key in (
                "Scheduled_Post_Date", "Studio_Scheduled_At", "YouTube_Scheduled_Publish_At",
                "Production_Approved_At", "Published_At", "Platform_Post_URL",
                "Platform_Post_ID", "Platform_Media_ID", "Publish_Started_At",
                "Studio_Publish_Dispatch_At", "Publish_Locked_At"))
            or not field_str(ctx.get("parent") or {}, "Voiceover_URL")
            or any(not _output_file_ready(sibling)
                   or field_str(sibling, "Output_Status") != "Approved for Publishing"
                   or field_str(sibling, "Review_Status") != "Approved"
                   or _output_missing_review_cover(sibling)
                   for ident, sibling in rows.items() if ident != target)):
        raise StepBlocked("Exact held Story recovery identity or approved sibling package changed")
    return target


def _repair_failed_story_terminal(client, ctx, output):
    from studio_produce.story_voiceover import needs_story_voiceover
    if not needs_story_voiceover(output):
        return False
    from studio_produce.verified_story_terminal_retry import rearm, RetryNotProven, SIGNATURE
    try:
        receipt=rearm(client,ctx,output)
    except RetryNotProven as exc:
        raise StepBlocked(SIGNATURE+": "+str(exc)) from exc
    return receipt.get("route")!="harvest_existing"


def step_render(client: AirtableClient, ctx: dict[str, Any]) -> str:
    from studio_produce import prepared_parked_recovery as prepared
    if (prepared.scoped_job(ctx["request"],ctx.get("job") or {})
            and not prepared.holds_lifted(client,ctx)):
        return prepared.advance_render(client,ctx)
    _require_committed_destinations(client, ctx)
    if is_finished(ctx):
        return "done"
    from r3.processor import process_one as process_r3
    from r4.processor import process_one as process_r4
    from r5.processor import process_one as process_r5
    from t1.processor import process_one as process_t1
    from lettering.processor import process_one as process_letter

    if not ctx.get("outputs"):
        raise StepBlocked("No Platform Outputs found for this Production Request")
    # R4's visual-integrity refusal is terminal until the source plan changes.
    # Previously blocked outputs fell through the loop as "remaining", leaving
    # requests in endless "Rendering 0/N" even though re-rendering one source
    # still cannot produce a legitimate long-form sequence.
    for output in ctx["outputs"]:
        if (
            field_str(output, "Render_Status").lower() == "blocked"
            and "studio visual integrity guard:" in field_str(output, "Remotion_Error_Message").lower()
        ):
            raise StepBlocked(
                "Insufficient distinct source imagery for the requested video. "
                "Replace or add relevant source assets, regenerate the output plan, "
                "then resume production. Do not reuse the same still or bypass "
                "the visual-integrity guard."
            )
    exact_story = _verified_story_recovery_scope(ctx)
    exact_targets = {exact_story} if isinstance(exact_story,str) else exact_story
    from studio_produce.parked_stamp_recovery import ventanita_targets, chicago_storyboard_targets
    chicago_targets = chicago_storyboard_targets(ctx["request"],ctx.get("job") or {},ctx.get("parent"),ctx["outputs"])
    scoped_targets = chicago_targets or ventanita_targets(ctx["request"],ctx.get("job") or {},ctx.get("parent"),ctx["outputs"])
    exact_targets = scoped_targets or exact_targets
    if voiceover_missing(ctx["request"], ctx.get("parent")):
        # R4 refuses to start without narration. Generate it here instead of
        # looping on "Rendering 0/N" with no Remotion job.
        run_voiceover_p2(client, ctx)
    render_rows = [row for row in ctx["outputs"] if not exact_targets or row["id"] in exact_targets]
    _prepare_pending_ai_review_copy(client, ctx, render_rows)
    copy_voiceover_to_outputs(client, ctx.get("parent") or {}, render_rows)
    from studio_produce.shared_render import (
        build_shared_render_plan,
        propagate_render_result,
        sort_outputs_for_shared_render,
        can_render_alone,
        reservation_only_render_candidate,
    )

    test_run_id = field_str(ctx["request"], "Test_Run_ID") or None
    shared_plan = build_shared_render_plan(render_rows)
    ordered_outputs = sort_outputs_for_shared_render(render_rows, shared_plan)
    remaining = []
    prelaunch_waits = []
    transient = False
    started_r4 = False
    busy_rendering = any(
        field_str(row, "Render_Status").lower() == "rendering" and field_str(row, "Remotion_Job_ID")
        for row in ctx["outputs"]
    )
    from studio_produce.selected_photo_render import assert_source_receipt, request_render_identity
    from render.concurrent_claim import producer_claim_route, rearm_verified_failure, trial_enabled
    # Versioned selected-photo launches already use their own durable keyed
    # R4 reservation, and the renderer is authoritative for adaptive capacity.
    # Preserve the old one-at-a-time producer guard for legacy/test/held recovery.
    adaptive_selected = bool(not test_run_id and not exact_targets and trial_enabled()
                             and request_render_identity(ctx["request"]) is not None)
    capacity_deferred = False
    capacity_wait_ids = set()

    unresolved_launches = set()

    def note_admission(result, output_id):
        nonlocal started_r4, busy_rendering, capacity_deferred
        result = result or {}
        if result.get("processed"):
            started_r4 = True
            busy_rendering = True
        elif (adaptive_selected and result.get("processed") is False
              and result.get("reason") == "selected_photo_launch_requires_reconciliation"
              and result.get("output_record_id") == output_id):
            # An ambiguous keyed POST is never a new launch authorization.
            # Fence its entire group but let independent ready work use R4.
            unresolved_launches.add(output_id)
        elif result.get("reason") == "waiting_for_remotion_slot":
            busy_rendering = True
            capacity_deferred = True
            capacity_wait_ids.add(output_id)
        elif result.get("reason") in {
            "waiting_for_voiceover", "waiting_for_story_voiceover",
            "story_voiceover_blocked", "waiting_for_timing",
            "stale_render_package", "unfetchable_render_source",
        }:
            prelaunch_waits.append(result["reason"])
        elif result.get("reason"):
            raise StepWait(f"Rendering ({result.get('reason')})")
        elif not result.get("processed"):
            prelaunch_waits.append("unverified_render_admission")

    for output in ordered_outputs:
        if unresolved_launches:
            route = shared_plan.get(output["id"]) or {}
            ready = field_str(output, "Render_Status") in ("Ready for Render", "Waiting in Render Queue")
            if (output["id"] in unresolved_launches or route.get("role") == "sibling"
                    or route.get("canonical_id") in unresolved_launches
                    or not (ready or waiting_on_existing_render_job(output))):
                continue
        fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, output["id"])
        assert_source_receipt(ctx["request"], fresh)
        if (unresolved_launches and not waiting_on_existing_render_job(fresh)
                and field_str(fresh, "Render_Status") not in ("Ready for Render", "Waiting in Render Queue")):
            continue
        # Native companion galleries must finish their real linked review
        # package before the shared producer can call this output complete.
        if pending_gallery(fresh):
            complete_gallery(client, ctx["request"], ctx["parent"], fresh)
            continue
        meta = shared_plan.get(fresh["id"], {"role": "solo", "canonical_id": fresh["id"], "sibling_ids": []})
        # Claim identity takes precedence over both a stale shared plan and
        # legacy failed/queued labels. Never let a timeout handler erase a
        # keyed attempt or launch a fresh one. Other independent outputs can
        # still progress; the exact failed attempt is left for audited recovery.
        claim_route = producer_claim_route(fresh)
        if claim_route:
            try:
                if claim_route == "reconcile":
                    result = process_r4(output_record_id=fresh["id"], test_run_id=test_run_id) or {}
                    if result.get("processed"):
                        started_r4 = True
                        busy_rendering = True
                elif claim_route == "terminal":
                    recovered = rearm_verified_failure(client, fresh)
                    if recovered.get("processed"):
                        prelaunch_waits.append("canonical_failed_claim_rearmed")
                elif claim_route == "harvest":
                    process_r5(output_record_id=fresh["id"], test_run_id=test_run_id)
                    harvested = client.get_record(PLATFORM_OUTPUTS_TABLE, fresh["id"])
                    if _output_ready(harvested):
                        if meta.get("role") == "canonical" and meta.get("sibling_ids"):
                            propagate_render_result(client, harvested, meta["sibling_ids"])
                        continue
            except Exception as exc:
                if not _is_transient_render_error(exc):
                    raise
                transient = True
            remaining.append(fresh["id"])
            prelaunch_waits.append("canonical_render_claim_" + claim_route)
            continue
        if meta.get("role") == "sibling":
            canonical = client.get_record(PLATFORM_OUTPUTS_TABLE, meta["canonical_id"])
            if _output_ready(fresh):
                continue
            if _output_ready(canonical):
                reused = propagate_render_result(client, canonical, [fresh["id"]]) or []
                if fresh["id"] in reused:
                    continue
                fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, fresh["id"])
                if _output_ready(fresh):
                    continue
                if can_render_alone(fresh):
                    # Waiting cannot make this share succeed. Give the
                    # sibling its own ordinary render below.
                    meta = {"role": "solo", "canonical_id": fresh["id"], "sibling_ids": []}
                else:
                    # A held or changed sibling did not complete. Preserve its
                    # identity and yield rather than launching another render.
                    prelaunch_waits.append("shared_render_checkpoint_deferred")
            if meta.get("role") == "sibling":
                remaining.append(fresh["id"])
                continue
        if _output_ready(fresh):
            if meta.get("role") == "canonical" and meta.get("sibling_ids"):
                propagate_render_result(client, fresh, meta["sibling_ids"])
            continue
        # Recheck only the precise stale missing-sentence guard when fresh
        # creator narration now qualifies. All other blocks, including paid
        # attempt receipts, stay fenced; R4 retains its normal validation.
        from studio_produce.story_voiceover import rearm_story_sentence_guard, needs_story_voiceover
        fresh = rearm_story_sentence_guard(client, fresh, ctx.get("parent"))
        render_status = field_str(fresh, "Render_Status")
        native = is_native_photo(
            field_str(fresh, "Platform"),
            field_str(fresh, "Studio_Output_Type") or field_str(fresh, "Output_Type"),
            field_str(fresh, "Platform_Output_Type"),
        )
        try:
            # A pre-existing Remotion job wins over a stale queue label.
            # Reconcile/harvest by exact job before any new render is allowed.
            if render_status.lower()=="failed" and _repair_failed_story_terminal(client,ctx,fresh):
                remaining.append(fresh["id"])
                continue
            if waiting_on_existing_render_job(fresh):
                process_r5(output_record_id=fresh["id"], test_run_id=test_run_id)
                harvested = client.get_record(PLATFORM_OUTPUTS_TABLE, fresh["id"])
                if _output_ready(harvested):
                    if meta.get("role") == "canonical" and meta.get("sibling_ids"):
                        propagate_render_result(client, harvested, meta["sibling_ids"])
                    continue
                if field_str(harvested, "Render_Status").lower() == "failed":
                    if _repair_failed_story_terminal(client,ctx,harvested):
                        remaining.append(harvested["id"])
                        continue
                    if not exact_story and not needs_story_voiceover(harvested) and _is_delay_render_failure(harvested):
                        _requeue_failed_render(client, harvested["id"])
                        remaining.append(harvested["id"])
                        continue
                    raise StepBlocked(
                        "Existing Remotion job failed; investigate before retrying "
                        + field_str(harvested, "Remotion_Job_ID")
                    )
                remaining.append(fresh["id"])
                continue
            if native or render_status == "Native Photo Route":
                if render_status != "Native Photo Route":
                    remaining.append(fresh["id"])
                    continue
                from studio_produce.native_gallery import meta_gallery
                if (meta_gallery(field_str(fresh, "Platform"), field_str(fresh, "Studio_Output_Type"),
                                 field_str(fresh, "Platform_Output_Type"))
                        and (owned_gallery(fresh) or field(fresh, "Production_Request_Output"))
                        and field(fresh, "Do_Not_Publish") is not True
                        and not is_finished(ctx)):
                    # A missing exact manifest is a production repair, never a
                    # reason to fall through into the generic lettering route.
                    if not verified_gallery(fresh):
                        raise StepBlocked("Native gallery requires verified exact selection and linked final media")
                    continue
                process_letter(output_record_id=fresh["id"], test_run_id=test_run_id)
                if field_str(fresh, "Output_Status") != "Ready for Review":
                    client.update_record(
                        PLATFORM_OUTPUTS_TABLE,
                        fresh["id"],
                        {"Output_Status": "Ready for Review", "Render_Status": "Native Photo Route"},
                        typecast=True,
                    )
                continue
            # Failed + Remotion_Job_ID usually means harvest timed out after Remotion
            # already finished — keep polling R5 instead of abandoning the package.
            if render_status.lower() in {"rendering", "failed"} and field_str(fresh, "Remotion_Job_ID"):
                if not exact_story and not needs_story_voiceover(fresh) and render_status.lower() == "failed" and _is_delay_render_failure(fresh):
                    _requeue_failed_render(client, fresh["id"])
                    remaining.append(fresh["id"])
                    continue
                result = process_r5(output_record_id=fresh["id"], test_run_id=test_run_id)
                harvested = client.get_record(PLATFORM_OUTPUTS_TABLE, fresh["id"])
                if result.get("processed") and _output_ready(harvested):
                    if meta.get("role") == "canonical" and meta.get("sibling_ids"):
                        propagate_render_result(client, harvested, meta["sibling_ids"])
                    continue
                if field_str(harvested, "Render_Status").lower()=="failed" and _repair_failed_story_terminal(client,ctx,harvested):
                    remaining.append(harvested["id"])
                    continue
                if not exact_story and not needs_story_voiceover(harvested) and field_str(harvested, "Render_Status").lower() == "failed" and _is_delay_render_failure(harvested):
                    _requeue_failed_render(client, harvested["id"])
                    remaining.append(harvested["id"])
                    continue
                remaining.append(fresh["id"])
                continue
            if render_status in {"Ready for Render", "Waiting in Render Queue"}:
                if meta.get("reservation_only") and not reservation_only_render_candidate(fresh):
                    raise StepBlocked("Queued independent render publication or reservation fence changed")
                # A partial provider identity is not authority to launch a
                # replacement. Preserve it for exact reconciliation by QA.
                if field_str(fresh, "Remotion_Job_ID") or field_str(fresh, "Remotion_Status_URL"):
                    remaining.append(fresh["id"])
                    continue
                if capacity_deferred or ((busy_rendering or started_r4) and not adaptive_selected):
                    if capacity_deferred:
                        capacity_wait_ids.add(fresh["id"])
                    if render_status != "Waiting in Render Queue":
                        client.update_record(
                            PLATFORM_OUTPUTS_TABLE,
                            fresh["id"],
                            {"Render_Status": "Waiting in Render Queue"},
                            typecast=True,
                        )
                    remaining.append(fresh["id"])
                    continue
                # T1 accepts only Ready for Render, never Waiting in Render
                # Queue. Admit the exact output before asking T1 to prepare it.
                # Shared siblings were excluded above. In the versioned trial,
                # R4 independently rechecks capacity and reserves an exact claim.
                if render_status == "Waiting in Render Queue":
                    client.update_record(
                        PLATFORM_OUTPUTS_TABLE,
                        fresh["id"],
                        {"Render_Status": "Ready for Render"},
                        typecast=True,
                    )
                    fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, fresh["id"])
                    if field_str(fresh, "Render_Status") != "Ready for Render":
                        remaining.append(fresh["id"])
                        continue
                timing = field_str(fresh, "Timing_Status")
                if timing not in {"Ready", "Skipped"}:
                    process_t1(output_record_id=fresh["id"], test_run_id=test_run_id)
                    fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, fresh["id"])
                # Heal clip/timeline frame drift before Remotion sees the payload.
                try:
                    from t1.slice import sync_clip_durations_to_timeline
                    from render.fields import parse_json_field

                    clips = parse_json_field(field(fresh, "Render_Clip_List_JSON"))
                    timeline = parse_json_field(field(fresh, "Timing_Timeline_JSON"))
                    if isinstance(clips, list) and isinstance(timeline, dict):
                        synced = sync_clip_durations_to_timeline(clips, timeline)
                        before = sum(int((c or {}).get("durationFrames") or 0) for c in clips)
                        after = sum(int((c or {}).get("durationFrames") or 0) for c in synced)
                        if after and after != before:
                            import json as _json

                            client.update_record(
                                PLATFORM_OUTPUTS_TABLE,
                                fresh["id"],
                                {
                                    "Render_Clip_List_JSON": _json.dumps(synced, separators=(",", ":")),
                                    "Render_Total_Frames": after,
                                },
                            )
                            fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, fresh["id"])
                except Exception:
                    pass
                if meta.get("reservation_only"):
                    fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, fresh["id"])
                    if not reservation_only_render_candidate(fresh):
                        raise StepBlocked("Queued independent render publication or reservation fence changed")
                note_admission(process_r4(output_record_id=fresh["id"], test_run_id=test_run_id), fresh["id"])
                remaining.append(fresh["id"])
                continue
            if field_str(fresh, "Asset_Selection_Status") == "Selected" and not render_status:
                process_r3(output_record_id=fresh["id"], test_run_id=test_run_id)
                process_t1(output_record_id=fresh["id"], test_run_id=test_run_id)
                if adaptive_selected:
                    fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, fresh["id"])
                    assert_source_receipt(ctx["request"], fresh)
                    if (field_str(fresh, "Remotion_Job_ID") or field_str(fresh, "Remotion_Status_URL")
                            or field_str(fresh, "Render_Status") != "Ready for Render"):
                        remaining.append(fresh["id"])
                        continue
                    if meta.get("reservation_only") and not reservation_only_render_candidate(fresh):
                        raise StepBlocked("Queued independent render publication or reservation fence changed")
                    if capacity_deferred:
                        client.update_record(PLATFORM_OUTPUTS_TABLE, fresh["id"],
                                             {"Render_Status": "Waiting in Render Queue"}, typecast=True)
                        capacity_wait_ids.add(fresh["id"])
                    else:
                        note_admission(process_r4(output_record_id=fresh["id"], test_run_id=test_run_id), fresh["id"])
                else:
                    process_r4(output_record_id=fresh["id"], test_run_id=test_run_id)
                remaining.append(fresh["id"])
                continue
            remaining.append(fresh["id"])
        except Exception as exc:
            if _is_transient_render_error(exc):
                transient = True
                remaining.append(fresh["id"])
                continue
            raise
    if unresolved_launches:
        # Do not infer completion or propagate any unresolved media. Avoid
        # two full family re-reads on this still-pending path.
        # Release the governed producer immediately. An ambiguous launch has
        # no verified downstream owner, so retain the ordinary retry budget.
        raise PreparedRecoveryWait("Rendering (selected_photo_launch_requires_reconciliation)")
    ctx["outputs"] = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in ctx["outputs"]]
    # Rebuild after T1/R5 mutations so a Pending YouTube Short that was solo at
    # plan time can still inherit the Instagram Final_File_URL.
    if exact_story and _verified_story_recovery_scope(ctx) != exact_story:
        raise StepBlocked("Exact held Story recovery scope changed")
    shared_plan = build_shared_render_plan([row for row in ctx["outputs"] if not exact_targets or row["id"] in exact_targets])
    for output in ctx["outputs"]:
        meta = shared_plan.get(output["id"]) or {}
        if meta.get("role") != "sibling" or _output_ready(output):
            continue
        canonical = next((row for row in ctx["outputs"] if row.get("id") == meta.get("canonical_id")), None)
        if canonical and _output_ready(canonical):
            reused = propagate_render_result(client, canonical, [output["id"]]) or []
            if output["id"] not in reused:
                remaining.append(output["id"])
                prelaunch_waits.append("shared_render_checkpoint_deferred")
    ctx["outputs"] = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in ctx["outputs"]]
    if all(_output_file_ready(row) for row in ctx["outputs"]):
        if exact_story and any(_output_missing_review_cover(row) for row in ctx["outputs"]):
            raise StepBlocked("Exact Story recovery cannot rewrite approved sibling covers")
        cover_rows = [row for row in ctx["outputs"] if not scoped_targets or row["id"] in scoped_targets]
        if any(_output_missing_review_cover(row) for row in cover_rows) and ctx.get("parent"):
            from studio_produce.thumbnail import ensure_platform_thumbnails

            ensure_platform_thumbnails(client, ctx["request"], ctx["parent"], cover_rows)
            ctx["parent"] = client.get_record(CONTENT_ITEMS_TABLE, ctx["parent"]["id"])
            ctx["outputs"] = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in ctx["outputs"]]
        if chicago_targets and any(not field_str(row,"Output_Caption") or _output_missing_review_cover(row)
                                   for row in ctx["outputs"]):
            raise StepWait("Waiting for complete Chicago storyboard review packages")
        if not any(_output_missing_review_cover(row) for row in ctx["outputs"] if not scoped_targets or row["id"] in scoped_targets):
            return "done"
    if remaining or transient:
        detail = render_progress_detail(ctx["outputs"])
        if prelaunch_waits:
            detail += " (" + ", ".join(sorted(set(prelaunch_waits))) + ")"
        if (not test_run_id and not exact_targets and not transient and not started_r4
                and not busy_rendering and not prelaunch_waits
                and not adaptive_selected and _only_story_attempt_reconciliation(ctx["outputs"])):
            raise StoryReconciliationWait(detail + " (exact paid Story narration reconciliation required)")
        if (adaptive_selected and not transient and not prelaunch_waits
                and _durable_render_wait(ctx["request"], ctx["outputs"], shared_plan, capacity_wait_ids)):
            raise DurableRenderWait(detail)
        raise StepWait(detail)
    raise StepBlocked("Outputs are stamped but none are eligible for R3/R4/letter")


STEP_HANDLERS = {
    "themes": step_themes,
    "audio": step_audio,
    "images": step_images,
    "ingest": step_ingest,
    "queue_crops": step_queue_crops,
    "crops": step_crops,
    "stamp": step_stamp,
    "render": step_render,
}
