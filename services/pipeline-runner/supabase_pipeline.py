"""Phase 5 second half: pipeline-runner Output and Content Item writes.

Airtable remains the write source of truth unless STUDIO_WRITE_SOURCE=supabase.
Make.com is retired. This client is the writer the Studio Worker cannot see.

Default: after a successful Airtable create/update of Platform Outputs or
Content Items, upsert the returned row into Supabase. Supabase errors are
logged and do not fail the Airtable write.

STUDIO_WRITE_SOURCE=supabase: Output and Content Item updates and creates
commit to Supabase first. Airtable is then a best-effort legacy export.
STUDIO_PHASE6_WRITE_SOURCE=supabase: Production Request, Media Asset, and
transfer-queue updates and creates do the same. A successful Airtable create
still returns Airtable's rec id. A failed Airtable create keeps the Supabase
row. A Phase 6 create uses the minted Supabase id when Airtable identity fields are absent.
"""

from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any
from urllib.parse import quote

from config import production_mode_capture_enabled

from airtable.constants import (
    CAROUSEL_SLIDES_TABLE,
    CONTENT_ITEMS_TABLE,
    IDEA_BATCHES_TABLE,
    MEDIA_ASSETS_TABLE,
    MEDIA_TRANSFER_QUEUE_TABLE,
    PLATFORM_OUTPUTS_TABLE,
    PRODUCTION_REQUESTS_TABLE,
    SOURCE_CANDIDATES_TABLE,
)

logger = logging.getLogger("pipeline-runner.supabase")

OUTPUT_EXCLUDE = {
    "Selected_Assets_JSON",
    "Creative_Render_Manifest_JSON",
    "Render_Clip_List_JSON",
    "Remotion_Props_JSON",
    "Platform_Publish_Response_JSON",
    "Insights_Platform_Metrics_JSON",
}

OUTPUT_JSON_COLUMNS = {
    "Selected_Assets_JSON": "selected_assets",
    "Creative_Render_Manifest_JSON": "creative_render_manifest",
    "Render_Clip_List_JSON": "render_clip_list",
    "Remotion_Props_JSON": "remotion_props",
    "Platform_Publish_Response_JSON": "platform_publish_response",
    "Insights_Platform_Metrics_JSON": "insights_metrics",
}

# Every stored platform_outputs column. The table also has GENERATED columns
# (selected_assets_text, render_clip_list_text, remotion_props_text, ...) that
# repeat the JSON columns as text and make up almost half of a wide row, so
# routine record reads must not transfer them.
OUTPUT_STORED_COLUMNS = (
    "id", "airtable_record_id", "output_number", "content_item_id", "content_profile_id", "platform",
    "format", "platform_output_type", "studio_output_type", "aspect_ratio", "output_status",
    "render_status", "review_status", "publish_status", "publish_method", "do_not_publish",
    "test_run_id", "output_title", "output_caption", "output_hashtags", "thumbnail_url",
    "final_file_url", "publish_asset_url", "studio_preview_url", "platform_post_url",
    "scheduled_post_date", "studio_scheduled_at", "youtube_scheduled_publish_at", "published_at",
    "remotion_job_id", "selected_clip_count", "selected_assets", "remotion_props", "render_clip_list",
    "creative_render_manifest", "platform_publish_response", "insights_metrics", "error_messages",
    "created_at", "updated_at", "output_filename", "render_total_frames", "final_file_storage_status",
    "render_heal_fields", "publish_next_retry_at", "youtube_stage", "tiktok_draft_status",
    "auto_publish_enabled", "tiktok_draft_type", "asset_aspect_family", "image_count",
    "image_output_selected", "fb_publish_status", "fb_image_publish_mode",
    "studio_effective_voiceover_mode", "studio_effective_background_music_mode",
    "publish_retry_eligible", "ig_carousel_status", "ig_carousel_next_retry_at",
    "ig_carousel_child_count", "ig_carousel_children_ready_count", "assets_ready_count",
    "asset_set_revision", "tiktok_9x16_ready_count", "fb_resolved_publish_mode",
    "content_item_airtable_id", "content_number", "production_approved_at", "publish_hold_reason",
    "publish_hold_source", "publish_hold_actor", "publish_hold_set_at", "publish_hold_release_note",
    "publish_hold_release_actor", "publish_hold_released_at",
)
_OUTPUT_STORED_SET = frozenset(OUTPUT_STORED_COLUMNS)
OUTPUT_GENERATED_COLUMNS = frozenset({
    "selected_assets_text", "creative_render_manifest_text", "render_clip_list_text",
    "remotion_props_text", "platform_publish_response_text", "insights_metrics_text",
    "production_request_output_text", "home_failure_candidate",
})
_EXPECTED_OUTPUT_KEYS = ("p_expected_output", "p_expected_source", "p_expected_target")

RUNNER_RECORD_PROJECTION = "v1"

TYPED_OUTPUT = {
    "Output_ID", "Platform", "Format", "Platform_Output_Type", "Studio_Output_Type", "Aspect_Ratio",
    "Output_Status", "Render_Status", "Review_Status", "Publish_Status", "Publish_Method",
    "Do_Not_Publish", "Test_Run_ID", "Output_Title", "Output_Caption", "Output_Hashtags",
    "Thumbnail_URL", "Final_File_URL", "Final_File_Storage_Status", "Publish_Asset_URL", "Studio_Preview_URL", "Platform_Post_URL",
    "Scheduled_Post_Date", "Studio_Scheduled_At", "YouTube_Scheduled_Publish_At", "Published_At",
    "Remotion_Job_ID", "Selected_Clip_Count", "Content_Item", "Content_Profile",
    "Publish_Next_Retry_At", "YouTube_Stage", "TikTok_Draft_Status", "Auto_Publish_Enabled",
    "TikTok_Draft_Type", "Asset_Aspect_Family", "Image_Count", "Image_Output_Selected",
    "FB_Publish_Status", "FB_Image_Publish_Mode", "Studio_Effective_Voiceover_Mode",
    "Studio_Effective_Background_Music_Mode", "Publish_Retry_Eligible", "IG_Carousel_Status",
    "IG_Carousel_Next_Retry_At", "IG_Carousel_Child_Count", "IG_Carousel_Children_Ready_Count",
    "Assets_Ready_Count", "Asset_Set_Revision", "TikTok_9x16_Ready_Count", "FB_Resolved_Publish_Mode",
}

TYPED_CONTENT = {
    "Content_ID", "Content_Title", "Content_Status", "Primary_Location",
    "Voiceover_Status", "Thumbnail_URL", "Created_At", "Content_Profile",
}

OUTPUT_PATCH_COLUMNS = {
    "Output_ID": "output_number",
    "Platform": "platform",
    "Format": "format",
    "Platform_Output_Type": "platform_output_type",
    "Studio_Output_Type": "studio_output_type",
    "Aspect_Ratio": "aspect_ratio",
    "Output_Status": "output_status",
    "Render_Status": "render_status",
    "Review_Status": "review_status",
    "Publish_Status": "publish_status",
    "Publish_Method": "publish_method",
    "Output_Title": "output_title",
    "Output_Caption": "output_caption",
    "Output_Hashtags": "output_hashtags",
    "Thumbnail_URL": "thumbnail_url",
    "Final_File_URL": "final_file_url",
    "Final_File_Storage_Status": "final_file_storage_status",
    "Publish_Asset_URL": "publish_asset_url",
    "Studio_Preview_URL": "studio_preview_url",
    "Platform_Post_URL": "platform_post_url",
    "Scheduled_Post_Date": "scheduled_post_date",
    "Studio_Scheduled_At": "studio_scheduled_at",
    "YouTube_Scheduled_Publish_At": "youtube_scheduled_publish_at",
    "Published_At": "published_at",
    "Remotion_Job_ID": "remotion_job_id",
    "Selected_Clip_Count": "selected_clip_count",
    # Sparse R3 writes must populate the same typed columns R4 filters on.
    "Output_Filename": "output_filename",
    "Render_Total_Frames": "render_total_frames",
    "Test_Run_ID": "test_run_id",
    "Publish_Next_Retry_At": "publish_next_retry_at",
    "YouTube_Stage": "youtube_stage",
    "TikTok_Draft_Status": "tiktok_draft_status",
    "Auto_Publish_Enabled": "auto_publish_enabled",
    "TikTok_Draft_Type": "tiktok_draft_type",
    "Asset_Aspect_Family": "asset_aspect_family",
    "Image_Count": "image_count",
    "Image_Output_Selected": "image_output_selected",
    "FB_Publish_Status": "fb_publish_status",
    "FB_Image_Publish_Mode": "fb_image_publish_mode",
    "Studio_Effective_Voiceover_Mode": "studio_effective_voiceover_mode",
    "Studio_Effective_Background_Music_Mode": "studio_effective_background_music_mode",
    "Publish_Retry_Eligible": "publish_retry_eligible",
    "IG_Carousel_Status": "ig_carousel_status",
    "IG_Carousel_Next_Retry_At": "ig_carousel_next_retry_at",
    "IG_Carousel_Child_Count": "ig_carousel_child_count",
    "IG_Carousel_Children_Ready_Count": "ig_carousel_children_ready_count",
    "Assets_Ready_Count": "assets_ready_count",
    "Asset_Set_Revision": "asset_set_revision",
    "TikTok_9x16_Ready_Count": "tiktok_9x16_ready_count",
    "FB_Resolved_Publish_Mode": "fb_resolved_publish_mode",
}

CONTENT_PATCH_COLUMNS = {
    "Content_ID": "content_number",
    "Content_Title": "content_title",
    "Content_Status": "content_status",
    "Primary_Location": "primary_location",
    "Voiceover_Status": "voiceover_status",
    "Thumbnail_URL": "thumbnail_url",
    # Created_At is write-once: never patch an existing content timestamp.
}


def supabase_configured(settings: dict | None) -> bool:
    settings = settings or {}
    return bool(str(settings.get("supabase_url") or "").strip() and str(settings.get("supabase_service_role_key") or "").strip())


def studio_write_source(settings: dict | None) -> str:
    """The Airtable source selector is retired; valid Supabase credentials are the only authority."""
    return "supabase" if supabase_configured(settings) else "unavailable"


def table_kind(table_id: str) -> str:
    """Output and Content Item only. The transfer queue is not part of STUDIO_WRITE_SOURCE."""
    if table_id == PLATFORM_OUTPUTS_TABLE:
        return "output"
    if table_id == CONTENT_ITEMS_TABLE:
        return "content"
    return ""


def legacy_export_enabled(settings: dict | None, table_id: str) -> bool:
    return studio_write_source(settings) == "supabase" and bool(table_kind(table_id))


def side_table_kind(table_id: str) -> str:
    """Side tables under STUDIO_WRITE_SOURCE=supabase (not Output/Content/Phase6)."""
    table = str(table_id or "")
    if table == CAROUSEL_SLIDES_TABLE:
        return "slides"
    if table == SOURCE_CANDIDATES_TABLE:
        return "ideas"
    if table == IDEA_BATCHES_TABLE:
        return "idea_batches"
    if table in {
        "tblHX3UdoNszkoquG", "tblUkZB6SMtf9Ib6I",
        "tbl7wPOAE26o2coMU", "tblalFXUJyYg5PBrz",
        "tbl5sq9xBrF6bgPph",
        "tbl8tuxw838DQiGKo", "tblbnKA0Cb2Mnlg5r",
    }:
        return "review_records"
    return ""


def side_table_export_enabled(settings: dict | None, table_id: str) -> bool:
    """Carousel Slides (and later ideas) commit to Supabase and skip Airtable export."""
    return studio_write_source(settings) == "supabase" and bool(side_table_kind(table_id))


def studio_phase6_write_source(settings: dict | None) -> str:
    """All Phase 6 writes require Supabase, regardless of stale Airtable rollback flags."""
    return "supabase" if supabase_configured(settings) else "unavailable"


def phase6_table_kind(table_id: str) -> str:
    return {
        PRODUCTION_REQUESTS_TABLE: "request",
        MEDIA_ASSETS_TABLE: "media",
        MEDIA_TRANSFER_QUEUE_TABLE: "queue",
    }.get(str(table_id or ""), "")


def phase6_legacy_export_enabled(settings: dict | None, table_id: str) -> bool:
    return studio_phase6_write_source(settings) == "supabase" and bool(phase6_table_kind(table_id))


def _select(value: Any) -> Any:
    if value is None or value == "":
        return None
    if isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, dict) and value.get("name") is not None:
        return value.get("name")
    return None


def _first_link(value: Any) -> str | None:
    if isinstance(value, list) and value:
        row = value[0]
        if isinstance(row, str):
            return row
        if isinstance(row, dict):
            return row.get("id")
    return None


def _pack(fields: dict, typed: set[str], exclude: set[str] | None = None) -> dict:
    bag = {}
    for key, value in (fields or {}).items():
        if not key or key in typed or (exclude and key in exclude):
            continue
        if value is None or value == "":
            continue
        bag[key] = value
    return bag


def _ready(record: dict, kind: str) -> bool:
    fields = record.get("fields") if isinstance(record, dict) else None
    if not record.get("id") or not isinstance(fields, dict):
        return False
    if kind == "output":
        return fields.get("Output_ID") is not None or fields.get("Platform") is not None
    return (
        fields.get("Content_ID") is not None
        or fields.get("Content_Title") is not None
        or fields.get("Content_Status") is not None
    )


# #2670: local sampled endpoint attribution. No extra network, parsing, body
# copy, query values, user IDs or credentials. Cap logs even during an outage.
from threading import Lock as _EgressLock
_egress_lock = _EgressLock()
_egress_minute = -1
_egress_emitted = 0
# Unsampled, finite-purpose aggregate; flushed by ordinary next-minute traffic.
# A stopped process or unflushed minute is unknown, not zero usage.
_egress_totals = {}
_EGRESS_SUMMARY_CAP = 32
_EGRESS_ENDPOINTS = frozenset({
    "platform_outputs", "production_requests", "content_items", "content_profiles",
    "idea_candidates", "idea_batches", "media_assets", "engagement_settings", "production_request_outputs",
    "studio_media_transfer_queue", "studio_media_transfer_targets", "rpc",
    "rendering_review_jobs", "carousel_slides", "studio_side_effect_outbox",
})


def _egress_route(path, method):
    """Classify known read shapes; never return URL, filter values or IDs."""
    from urllib.parse import parse_qs

    route, _, query = path.lstrip("/").partition("?")
    endpoint = route.split("/", 1)[0]
    endpoint = endpoint if endpoint in _EGRESS_ENDPOINTS else "other"
    params = parse_qs(query)
    select = params.get("select", [None])[0]
    exact_id = "airtable_record_id" in params
    if method != "GET":
        purpose = "mutation"
    elif endpoint == "platform_outputs":
        if exact_id and select in {
            "do_not_publish",
            "do_not_publish,auto_publish_enabled,publish_retry_eligible,scheduled_post_date,studio_scheduled_at",
        }:
            purpose = "hold_preservation"
        elif exact_id and select == "error_messages":
            purpose = "receipt_merge_read"
        elif exact_id and (select is None or "*" in select):
            purpose = "exact_output_authority"
        elif select and "studio_management_scan_error_messages" in select:
            purpose = "management_receipt_list"
        elif select and ("compat_explicit_" in select or "compat_output_id" in select):
            purpose = "lean_output_projection"
        else:
            purpose = "other_output_read"
    elif endpoint == "idea_batches" and exact_id and select in {"fields", "fields,updated_at"}:
        purpose = "idea_batch_snapshot"
    elif endpoint == "idea_candidates" and exact_id:
        purpose = "idea_identity_check" if select == "airtable_record_id" else "idea_payload_merge_read"
    elif endpoint in {"content_items", "media_assets", "engagement_settings", "studio_media_transfer_queue"}:
        if exact_id and select in {"extras", "metadata", "payload"}:
            purpose = "receipt_merge_read"
        elif select and "compat_explicit_" in select:
            purpose = "lean_field_projection"
        else:
            purpose = "other_read"
    else:
        purpose = "other_read"
    return endpoint, select, purpose


def _sample_egress(path, method, response, decoded_bytes, header_bytes):
    import random
    import time
    import hashlib
    global _egress_minute, _egress_emitted, _egress_totals
    if os.getenv("STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED", "").lower() == "false":
        return
    endpoint, select, purpose = _egress_route(path, method)
    large = decoded_bytes is not None and decoded_bytes >= 1024 * 1024
    minute = int(time.time() // 60)
    previous = None
    sample = large or random.random() < .01
    with _egress_lock:
        if minute != _egress_minute:
            if _egress_totals:
                previous = (_egress_minute, _egress_totals)
            _egress_minute, _egress_emitted, _egress_totals = minute, 0, {}
        group = (endpoint, purpose)
        if group not in _egress_totals and len(_egress_totals) >= _EGRESS_SUMMARY_CAP - 1:
            group = ("other", "overflow")
        totals = _egress_totals.setdefault(group, {
            "completed_responses": 0, "decoded_response_bytes": 0,
            "unknown_decoded_bytes": 0, "http_error_responses": 0,
            "large_responses": 0,
        })
        totals["completed_responses"] += 1
        if decoded_bytes is None:
            totals["unknown_decoded_bytes"] += 1
        else:
            totals["decoded_response_bytes"] += decoded_bytes
        if response.status_code < 200 or response.status_code >= 300:
            totals["http_error_responses"] += 1
        if large:
            totals["large_responses"] += 1
        sample = sample and _egress_emitted < 20
        if sample:
            _egress_emitted += 1
    if previous:
        window, groups = previous
        logger.info("SUPABASE_EGRESS_LANE_SUMMARY_5098 %s", json.dumps({
            "schema": 1, "runtime": "pipeline-runner",
            "minute_start_unix": window * 60,
            "groups": [
                {"endpoint": ep, "purpose": lane, **totals}
                for (ep, lane), totals in sorted(groups.items())
            ],
        }))
    if not sample:
        return
    projection = ("implicit-all" if select is None else
                  ("wildcard:" if "*" in select else "projected:") +
                  hashlib.sha256(select[:2048].encode()).hexdigest()[:8])
    logger.info("SUPABASE_EGRESS_SAMPLE_2670 %s", json.dumps({
        "schema": 1, "runtime": "pipeline-runner", "endpoint": endpoint,
        "method": method if method in {"GET", "HEAD", "POST", "PATCH", "PUT", "DELETE"} else "other",
        "status": response.status_code, "projection": projection, "purpose": purpose,
        "decoded_response_bytes": decoded_bytes, "reported_content_length": header_bytes,
        "sample_reason": "large" if large else "random", "random_fraction": .01,
        "per_process_minute_cap": 20,
    }))


def _full_expected_output(settings: dict, row: dict) -> dict:
    """Add the generated columns a compare-and-set RPC needs to a stored-column row.

    The guarded RPCs require to_jsonb(platform_outputs) to equal the expected
    row exactly, generated columns included. Generated columns are functions of
    stored ones, so when every stored value still equals what the caller read,
    the full row is the caller's snapshot. Otherwise return the original row:
    the RPC then rejects it as changed, exactly as it rejects any stale snapshot.
    """
    rows = _rest(settings, f"platform_outputs?id=eq.{quote(str(row['id']), safe='')}&select=*&limit=2", "GET")
    if not isinstance(rows, list) or len(rows) != 1 or not isinstance(rows[0], dict):
        raise RuntimeError("canonical output snapshot unavailable")
    full = rows[0]
    if any(key not in full or full[key] != value for key, value in row.items()):
        return row
    unknown = set(full) - _OUTPUT_STORED_SET - OUTPUT_GENERATED_COLUMNS
    if unknown:
        logger.warning("platform_outputs has columns missing from OUTPUT_STORED_COLUMNS: %s", sorted(unknown))
    return full


def _with_full_expected_outputs(settings: dict, path: str, method: str, body: Any) -> Any:
    if method != "POST" or not path.lstrip("/").startswith("rpc/") or not isinstance(body, dict):
        return body
    replaced = {
        key: _full_expected_output(settings, body[key])
        for key in _EXPECTED_OUTPUT_KEYS
        if isinstance(body.get(key), dict) and body[key].keys() == _OUTPUT_STORED_SET
    }
    return {**body, **replaced} if replaced else body


def _rest(settings: dict, path: str, method: str, body: Any = None, *, prefer: str | None = None) -> Any:
    body = _with_full_expected_outputs(settings, path, method, body)
    import requests
    import time
    from studio_produce import workload_governor as governor

    base = str(settings.get("supabase_url") or "").strip().rstrip("/")
    key = str(settings.get("supabase_service_role_key") or "").strip()
    if prefer is None:
        prefer = "return=representation" if method == "GET" else "return=minimal"

    def _metric(failed: bool, latency_ms: float, response=None) -> None:
        # Telemetry must never turn an otherwise successful canonical write into
        # a retryable failure that could duplicate external side effects.
        try:
            decoded_bytes = None
            header_bytes = None
            if response is not None:
                content = getattr(response, "content", None)
                if isinstance(content, bytes):
                    decoded_bytes = len(content)
                headers = getattr(response, "headers", {}) or {}
                value = headers.get("content-length")
                if isinstance(value, str) and value.isascii() and value.isdigit() and len(value) <= 15:
                    header_bytes = int(value)
            governor.record_db_request(method, failed=failed, latency_ms=latency_ms,
                                       decoded_bytes=decoded_bytes, header_bytes=header_bytes)
            if response is not None:
                _sample_egress(path, method, response, decoded_bytes, header_bytes)
        except Exception:
            logger.warning("governor request-metrics update failed", exc_info=True)

    scope = "supabase_read" if method.upper() in {"GET", "HEAD"} else "supabase_write"
    limit = governor.max_db_reads() if scope == "supabase_read" else governor.max_db_writes()
    with governor.resource_slot(scope, limit=limit, allow_during_circuit=(scope == "supabase_read")):
        started = time.monotonic()
        try:
            response = requests.request(
                method,
                f"{base}/rest/v1/{path.lstrip('/')}",
                headers={
                    "apikey": key,
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                    "Prefer": prefer,
                },
                json=body,
                timeout=20,
            )
        except requests.RequestException:
            _metric(True, (time.monotonic() - started) * 1000)
            if governor.enabled():
                governor.trip_database_circuit()
            raise

    elapsed_ms = (time.monotonic() - started) * 1000
    # requests.ok is true for 3xx (including PostgREST PGRST201 HTTP 300).
    # Only 2xx are successful record payloads.
    if response.status_code < 200 or response.status_code >= 300:
        _metric(True, elapsed_ms, response)
        if governor.enabled() and response.status_code == 402:
            governor.trip_database_quota(cooldown_seconds=900)
        elif governor.enabled() and response.status_code in {429, 500, 502, 503, 504, 521, 522}:
            governor.trip_database_circuit()
        detail = (response.text or "")[:400]
        raise RuntimeError(f"Supabase {method} {path} failed {response.status_code}: {detail}")
    _metric(False, elapsed_ms, response)
    if governor.enabled() and elapsed_ms >= 8000:
        # Slow successful calls are an early capacity warning, not a failure.
        # Preserve the successful result; reduce *future* heavy admissions.
        governor.trip_database_circuit(cooldown_seconds=60)
    if not response.text:
        return None
    return response.json()

def _outbox_missing(error: BaseException) -> bool:
    text = str(error)
    return any(token in text for token in ("PGRST205", "schema cache", "does not exist", "Could not find the table", "404"))


def mint_record_id() -> str:
    """Stand-in rec id used only until Airtable returns one, or if that export fails."""
    import secrets
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
    return "rec" + "".join(secrets.choice(alphabet) for _ in range(14))


def _profile_uuid(settings: dict, airtable_id: str | None) -> str | None:
    if not airtable_id:
        return None
    rows = _rest(
        settings,
        f"content_profiles?airtable_record_id=eq.{airtable_id}&select=id,airtable_record_id&limit=1",
        "GET",
    )
    if isinstance(rows, list) and rows and rows[0].get("id"):
        return rows[0]["id"]
    return None


def _content_uuid(settings: dict, airtable_id: str | None) -> str | None:
    if not airtable_id:
        return None
    rows = _rest(
        settings,
        f"content_items?airtable_record_id=eq.{airtable_id}&select=id,airtable_record_id&limit=1",
        "GET",
    )
    if isinstance(rows, list) and rows and rows[0].get("id"):
        return rows[0]["id"]
    return None


def _json_column(value: Any) -> Any:
    if isinstance(value, (dict, list)):
        return value
    if isinstance(value, str):
        text = value.strip()
        if text[:1] in "[{":
            try:
                parsed = json.loads(text)
            except Exception:
                return None
            if isinstance(parsed, (dict, list)):
                return parsed
    return None


def _projection_bag(bag: dict, links: dict[str, str], *, complete: bool) -> dict:
    """Mark a full Airtable record. A partial body must not set this marker."""
    if not complete:
        return bag
    marked = dict(bag)
    marked["_runner_record_projection"] = RUNNER_RECORD_PROJECTION
    marked["_airtable_links"] = links
    return marked


def _positive_render_frames(value: Any) -> int | None:
    """Only positive integral frame counts can make an R4 render eligible."""
    try:
        frames = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return int(frames) if frames.is_integer() and frames > 0 else None


def _output_row(record: dict, profile_uuid: str, content_uuid: str | None) -> dict:
    from publish_queue import fb_resolved_publish_mode

    fields = record.get("fields") or {}
    content_airtable_id = _first_link(fields.get("Content_Item"))
    profile_airtable_id = _first_link(fields.get("Content_Profile"))
    links: dict[str, str] = {}
    complete = True
    if content_airtable_id:
        if content_uuid:
            links["Content_Item"] = content_airtable_id
        else:
            complete = False
    if profile_airtable_id:
        if profile_uuid:
            links["Content_Profile"] = profile_airtable_id
        else:
            complete = False
    bag = _pack(fields, TYPED_OUTPUT, OUTPUT_EXCLUDE)
    for airtable_key in OUTPUT_JSON_COLUMNS:
        if airtable_key not in fields:
            continue
        if _json_column(fields.get(airtable_key)) is None and fields.get(airtable_key) not in (None, ""):
            bag[airtable_key] = fields.get(airtable_key)
    row = {
        "airtable_record_id": record["id"],
        "output_number": fields.get("Output_ID"),
        "content_item_id": content_uuid if content_airtable_id else None,
        **({"content_item_airtable_id": content_airtable_id} if "Content_Item" in fields else {}),
        "content_profile_id": profile_uuid,
        "platform": _select(fields.get("Platform")) or "Unknown",
        "format": _select(fields.get("Format")),
        "platform_output_type": _select(fields.get("Platform_Output_Type")),
        "studio_output_type": _select(fields.get("Studio_Output_Type")),
        "aspect_ratio": _select(fields.get("Aspect_Ratio")),
        "output_status": _select(fields.get("Output_Status")),
        "render_status": _select(fields.get("Render_Status")),
        "review_status": _select(fields.get("Review_Status")),
        "publish_status": _select(fields.get("Publish_Status")),
        "publish_method": _select(fields.get("Publish_Method")),
        "do_not_publish": bool(fields.get("Do_Not_Publish")),
        "test_run_id": fields.get("Test_Run_ID") or None,
        "output_title": fields.get("Output_Title") or None,
        "output_caption": fields.get("Output_Caption") or None,
        "output_hashtags": fields.get("Output_Hashtags") or None,
        "thumbnail_url": fields.get("Thumbnail_URL") or None,
        "final_file_url": fields.get("Final_File_URL") or None,
        "publish_asset_url": fields.get("Publish_Asset_URL") or None,
        "studio_preview_url": fields.get("Studio_Preview_URL") or None,
        "platform_post_url": fields.get("Platform_Post_URL") or None,
        "scheduled_post_date": fields.get("Scheduled_Post_Date") or None,
        "studio_scheduled_at": fields.get("Studio_Scheduled_At") or None,
        "youtube_scheduled_publish_at": fields.get("YouTube_Scheduled_Publish_At") or None,
        "published_at": fields.get("Published_At") or None,
        "remotion_job_id": fields.get("Remotion_Job_ID") or None,
        "selected_clip_count": fields.get("Selected_Clip_Count"),
        **({"output_filename": str(fields.get("Output_Filename") or "").strip() or None}
           if "Output_Filename" in fields else {}),
        **({"render_total_frames": _positive_render_frames(fields.get("Render_Total_Frames"))}
           if "Render_Total_Frames" in fields else {}),
        "error_messages": _projection_bag(bag, links, complete=complete),
    }
    optional = {
        "Final_File_Storage_Status": ("final_file_storage_status", "select"),
        "Publish_Next_Retry_At": ("publish_next_retry_at", "time"),
        "YouTube_Stage": ("youtube_stage", "select"),
        "TikTok_Draft_Status": ("tiktok_draft_status", "select"),
        "Auto_Publish_Enabled": ("auto_publish_enabled", "bool"),
        "TikTok_Draft_Type": ("tiktok_draft_type", "select"),
        "Asset_Aspect_Family": ("asset_aspect_family", "select"),
        "Image_Count": ("image_count", "raw"),
        "Image_Output_Selected": ("image_output_selected", "bool"),
        "FB_Publish_Status": ("fb_publish_status", "select"),
        "FB_Image_Publish_Mode": ("fb_image_publish_mode", "select"),
        "Studio_Effective_Voiceover_Mode": ("studio_effective_voiceover_mode", "select"),
        "Studio_Effective_Background_Music_Mode": ("studio_effective_background_music_mode", "select"),
        "Publish_Retry_Eligible": ("publish_retry_eligible", "bool"),
        "IG_Carousel_Status": ("ig_carousel_status", "select"),
        "IG_Carousel_Next_Retry_At": ("ig_carousel_next_retry_at", "time"),
        "IG_Carousel_Child_Count": ("ig_carousel_child_count", "raw"),
        "IG_Carousel_Children_Ready_Count": ("ig_carousel_children_ready_count", "raw"),
        "Assets_Ready_Count": ("assets_ready_count", "raw"),
        "Asset_Set_Revision": ("asset_set_revision", "text"),
        "TikTok_9x16_Ready_Count": ("tiktok_9x16_ready_count", "raw"),
    }
    for airtable_key, (column, kind) in optional.items():
        if airtable_key not in fields:
            continue
        value = fields.get(airtable_key)
        if kind == "bool":
            value = bool(value)
        elif kind == "select":
            value = _select(value)
        elif kind == "time":
            value = value or None
        elif kind == "text":
            value = value or None
        row[column] = value
    if any(key in fields for key in (
        "FB_Image_Publish_Mode", "Studio_Effective_Voiceover_Mode",
        "Studio_Effective_Background_Music_Mode", "Image_Count",
    )):
        row["fb_resolved_publish_mode"] = fb_resolved_publish_mode(fields)
    elif "FB_Resolved_Publish_Mode" in fields:
        row["fb_resolved_publish_mode"] = _select(fields.get("FB_Resolved_Publish_Mode"))
    for airtable_key, column in OUTPUT_JSON_COLUMNS.items():
        if airtable_key not in fields:
            continue
        parsed = _json_column(fields.get(airtable_key))
        if parsed is not None:
            row[column] = parsed
    return row


def _content_row(record: dict, profile_uuid: str) -> dict:
    fields = record.get("fields") or {}
    profile_airtable_id = _first_link(fields.get("Content_Profile"))
    links: dict[str, str] = {}
    complete = True
    if profile_airtable_id:
        if profile_uuid:
            links["Content_Profile"] = profile_airtable_id
        else:
            complete = False
    return {
        "airtable_record_id": record["id"],
        "content_number": fields.get("Content_ID"),
        "content_title": fields.get("Content_Title") or None,
        "content_status": _select(fields.get("Content_Status")),
        "content_profile_id": profile_uuid,
        "primary_location": fields.get("Primary_Location") or None,
        "voiceover_status": _select(fields.get("Voiceover_Status")),
        "thumbnail_url": fields.get("Thumbnail_URL") or None,
        # Omit unknown creation time rather than sending explicit JSON null;
        # the database owns the timestamp default and keeps it immutable.
        **({"created_at": fields.get("Created_At") or record.get("createdTime")}
           if fields.get("Created_At") or record.get("createdTime") else {}),
        "extras": _projection_bag(_pack(fields, TYPED_CONTENT), links, complete=complete),
    }


def _partial_patch(record: dict, kind: str) -> dict:
    fields = record.get("fields") or {}
    columns = OUTPUT_PATCH_COLUMNS if kind == "output" else CONTENT_PATCH_COLUMNS
    body = {}
    for airtable_key, column in columns.items():
        if airtable_key not in fields:
            continue
        value = fields.get(airtable_key)
        if airtable_key in {
            "Platform", "Format", "Platform_Output_Type", "Studio_Output_Type", "Aspect_Ratio",
            "Output_Status", "Render_Status", "Review_Status", "Publish_Status", "Publish_Method",
            "Final_File_Storage_Status", "Content_Status", "Voiceover_Status",
            "YouTube_Stage", "TikTok_Draft_Status", "TikTok_Draft_Type", "Asset_Aspect_Family",
            "FB_Publish_Status", "FB_Image_Publish_Mode", "Studio_Effective_Voiceover_Mode",
            "Studio_Effective_Background_Music_Mode", "IG_Carousel_Status", "FB_Resolved_Publish_Mode",
        }:
            value = _select(value)
        elif airtable_key in {"Auto_Publish_Enabled", "Image_Output_Selected", "Publish_Retry_Eligible", "Do_Not_Publish"}:
            value = bool(value)
        elif airtable_key == "Output_Filename":
            value = str(value or "").strip() or None
        elif airtable_key == "Render_Total_Frames":
            value = _positive_render_frames(value)
        elif value == "":
            value = None
        body[column] = value
    if kind == "output" and "Do_Not_Publish" in fields:
        body["do_not_publish"] = bool(fields.get("Do_Not_Publish"))
    return body


def _merge_json_bag(settings: dict, table: str, record_id: str, column: str, patch: dict) -> dict:
    """Merge a sparse jsonb patch. Never replace the whole bag with partial fields."""
    # A failed read is not an empty record. Replacing the bag here discards
    # upload job IDs and deduplication keys and can cause repeat publication.
    existing = _rest(
        settings,
        f"{table}?airtable_record_id=eq.{record_id}&select={column}&limit=1",
        "GET",
    )
    if not isinstance(existing, list):
        raise RuntimeError("Invalid Supabase bag readback; refusing partial merge")
    prior: dict[str, Any] = {}
    if existing:
        value = existing[0].get(column)
        if value is not None and not isinstance(value, dict):
            raise RuntimeError("Invalid Supabase bag; refusing partial merge")
        prior = dict(value or {})
    merged = {**prior, **(patch or {})}
    # Explicit empty string clears a bag key (TTD2 auto-reinit clears publish id).
    for key, value in list((patch or {}).items()):
        if value == "":
            merged.pop(key, None)
    return merged


def _partial_output_delta(record: dict) -> tuple[dict, dict]:
    """Return sparse bag delta and JSON-column patch without database I/O."""
    fields = record.get("fields") or {}
    body: dict[str, Any] = {}
    bag = _pack(fields, TYPED_OUTPUT, OUTPUT_EXCLUDE)
    # Empty-string clears must reach the merge even though _pack skips them.
    for key, value in fields.items():
        if key in TYPED_OUTPUT or key in OUTPUT_EXCLUDE:
            continue
        # #3096: stage unlock_fields() explicitly supplies None for the lock
        # clock and empty owner. Do not drop that explicit clear in _pack.
        # Only clear this lifecycle field; absent keys and provider IDs remain.
        if value == "" or (key == "Publish_Locked_At" and value is None):
            bag[key] = ""
    # Typed columns are SoR. Drop stale bag copies whenever a typed field is
    # patched, or TTD2 keeps reading Ready for Delivery over Processing.
    for key in fields:
        if key in TYPED_OUTPUT:
            bag[key] = ""
    for airtable_key, column in OUTPUT_JSON_COLUMNS.items():
        if airtable_key not in fields:
            continue
        parsed = _json_column(fields.get(airtable_key))
        if parsed is not None:
            body[column] = parsed
        elif fields.get(airtable_key) in (None, ""):
            body[column] = None
    return bag, body


def _partial_output_bag_and_json(settings: dict, record: dict) -> dict:
    """Existing sparse writer retains its legacy merge until each lane migrates."""
    bag, body = _partial_output_delta(record)
    if bag:
        body["error_messages"] = _merge_json_bag(
            settings, "platform_outputs", record["id"], "error_messages", bag
        )
    return body


def commit_ttd1_atomic_receipt(settings: dict, record_id: str, fields: dict, *,
                               expected_lock_at: str, expected_prior_publish_id: str) -> None:
    """Candidate exact TTD1 accepted receipt writer; no GET or fallback.

    Only call after the protected SQL release and fenced stage integration.
    A missing/ambiguous acknowledgement is not permission to initialize again.
    """
    import re

    if not re.fullmatch(r"rec[A-Za-z0-9]{14}", record_id or "") or not expected_lock_at:
        raise ValueError("Missing exact TTD1 receipt identity")
    record = {"id": record_id, "fields": fields}
    bag, json_columns = _partial_output_delta(record)
    typed = {**_partial_patch(record, "output"), **json_columns}
    payload = {
        "p_record_id": record_id,
        "p_expected_lock_at": expected_lock_at,
        "p_expected_prior_publish_id": expected_prior_publish_id or "",
        "p_typed": typed,
        "p_delta": bag,
    }
    receipt = _rest(settings, "rpc/studio_commit_ttd1_receipt_5098", "POST",
                    payload, prefer="return=representation")
    if receipt != {"committed": True}:
        raise RuntimeError("TTD1 exact atomic receipt not confirmed")

def commit_ttd2_atomic_receipt(settings: dict, record_id: str, fields: dict, *,
                              expected_lock_at: str, expected_publish_id: str) -> None:
    """Commit a single fenced poll receipt, never retry a lost acknowledgment."""
    import re

    if (not re.fullmatch(r"rec[A-Za-z0-9]{14}", record_id or "")
            or not expected_lock_at or not expected_publish_id):
        raise ValueError("Missing exact TTD2 receipt identity")
    record = {"id": record_id, "fields": fields}
    bag, json_columns = _partial_output_delta(record)
    payload = {
        "p_record_id": record_id,
        "p_expected_lock_at": expected_lock_at,
        "p_expected_publish_id": expected_publish_id,
        "p_typed": {**_partial_patch(record, "output"), **json_columns},
        "p_delta": bag,
    }
    receipt = _rest(settings, "rpc/studio_commit_ttd2_receipt_5098", "POST",
                    payload, prefer="return=representation")
    if receipt != {"committed": True}:
        raise RuntimeError("TTD2 exact atomic receipt not confirmed")


def commit_fb2_atomic_receipt(settings: dict, record_id: str, fields: dict, *,
                             expected_lock_at: str, expected_fingerprint: str,
                             operation: str) -> None:
    """FB2 prepared/accepted exact receipt; no fallback or transport replay."""
    import re
    if (not re.fullmatch(r"rec[A-Za-z0-9]{14}", record_id or "") or not expected_lock_at
            or operation not in ("prepare", "accepted") or expected_fingerprint is None):
        raise ValueError("Missing exact FB2 receipt identity")
    record = {"id": record_id, "fields": fields}
    bag, json_columns = _partial_output_delta(record)
    body = {"p_record_id":record_id,"p_expected_lock_at":expected_lock_at,
            "p_expected_fingerprint":expected_fingerprint,"p_operation":operation,
            "p_typed":{**_partial_patch(record,"output"),**json_columns},"p_delta":bag}
    receipt = _rest(settings,"rpc/studio_commit_fb2_receipt_5098","POST",body,
                    prefer="return=representation")
    if receipt != {"committed":True}:
        raise RuntimeError("FB2 exact atomic receipt not confirmed")


def commit_fb_followup_atomic_receipt(settings: dict, record_id: str, fields: dict, *,
                                      stage: str, expected_lock_at: str,
                                      expected_post_id: str, expected_fingerprint: str,
                                      expected_fb_state: str, expected_publish_status: str) -> None:
    """Commit exact FB2R/FB3 result once; no full bag GET, fallback or replay."""
    import re
    if not re.fullmatch(r"rec[A-Za-z0-9]{14}", record_id or "") or stage not in ("FB2R", "FB3") or not expected_lock_at:
        raise ValueError("Missing exact Facebook followup identity")
    record = {"id": record_id, "fields": fields}
    bag, json_columns = _partial_output_delta(record)
    payload = {
        "p_record_id": record_id, "p_stage": stage, "p_expected_lock_at": expected_lock_at,
        "p_expected_post_id": expected_post_id, "p_expected_fingerprint": expected_fingerprint,
        "p_expected_fb_state": expected_fb_state, "p_expected_publish_status": expected_publish_status,
        "p_typed": {**_partial_patch(record, "output"), **json_columns}, "p_delta": bag,
    }
    receipt = _rest(settings, "rpc/studio_commit_fb_followup_5098", "POST", payload,
                    prefer="return=representation")
    if receipt != {"committed": True}:
        raise RuntimeError("Facebook exact followup receipt not confirmed")


def _partial_content_extras(settings: dict, record: dict) -> dict:
    fields = record.get("fields") or {}
    extras = _pack(fields, TYPED_CONTENT)
    for key, value in fields.items():
        if key in TYPED_CONTENT:
            continue
        if value == "":
            extras[key] = ""
    if not extras:
        return {}
    return {
        "extras": _merge_json_bag(settings, "content_items", record["id"], "extras", extras),
    }


def _queue_target_ids(value: Any) -> list[str]:
    items = value if isinstance(value, list) else ([] if value in (None, "") else [value])
    ids: list[str] = []
    for item in items:
        if isinstance(item, dict):
            item = item.get("id")
        text = str(item or "").strip()
        if text.startswith("rec") and text not in ids:
            ids.append(text)
    return ids


def _queue_text(value: Any) -> str | None:
    if isinstance(value, list):
        value = value[0] if value else None
    if isinstance(value, dict):
        value = value.get("id") or value.get("name")
    text = str(value or "").strip()
    return text or None


def _queue_row(record: dict) -> dict:
    """Scalar queue metadata only. Drive file ids, never file bytes or source URLs."""
    fields = record.get("fields") or {}
    row: dict[str, Any] = {}
    if "Transfer_Status" in fields:
        row["status"] = _select(fields.get("Transfer_Status"))
    if "Error_Message" in fields:
        row["error_message"] = _queue_text(fields.get("Error_Message"))
    if "Preview_Error" in fields:
        row["preview_error"] = _queue_text(fields.get("Preview_Error"))
    if "Attempt_Count" in fields and fields.get("Attempt_Count") not in (None, ""):
        try:
            row["attempt_count"] = int(fields.get("Attempt_Count"))
        except (TypeError, ValueError):
            pass
    if "Last_Attempt_At" in fields and _queue_text(fields.get("Last_Attempt_At")):
        row["last_attempt_at"] = _queue_text(fields.get("Last_Attempt_At"))
    payload: dict[str, Any] = {}
    for airtable_key, column in (
        ("Transfer_ID", "transfer_id"),
        ("Production_Request_Record_ID", "production_request_record_id"),
        ("Asset_Kind", "asset_kind"),
        ("Source_Asset_ID", "source_asset_id"),
        ("Source_Name", "source_name"),
        ("Source_MIME_Type", "source_mime_type"),
        ("Source_Extension", "source_extension"),
        ("Source_Drive_File_ID", "source_drive_file_id"),
        ("Source_Media_Asset", "source_media_asset_id"),
        ("Generated_Media_Asset", "generated_media_asset_id"),
        ("Aspect_Ratio", "aspect_ratio"),
        ("Target_Drive_Folder_ID", "target_drive_folder_id"),
        ("Target_File_Name", "target_file_name"),
        ("Variant_Style", "variant_style"),
        ("Drive_File_ID", "drive_file_id"),
        ("Drive_URL", "drive_url"),
        ("Media_Asset_Record_ID", "media_asset_record_id"),
        ("Preview_Status", "preview_status"),
        ("Preview_R2_Key", "preview_r2_key"),
        ("Preview_URL", "preview_url"),
        ("Test_Run_ID", "test_run_id"),
    ):
        if airtable_key not in fields:
            continue
        value = _queue_text(fields.get(airtable_key))
        if airtable_key in {"Source_Media_Asset", "Generated_Media_Asset"} and value and not value.startswith("rec"):
            continue
        if value:
            payload[column] = value
    if _queue_text(fields.get("Asset_Kind")) == "Master Original":
        for key, name in (("Source_R2_Key", "source_r2_key"), ("Source_URL", "source_url")):
            value = _queue_text(fields.get(key))
            if value:
                payload[name] = value
    for airtable_key, column in (("Width", "width"), ("Height", "height"), ("Source_Size_Bytes", "source_size_bytes"), ("Source_Order", "source_order")):
        if airtable_key not in fields or fields.get(airtable_key) in (None, ""):
            continue
        try:
            payload[column] = int(fields.get(airtable_key))
        except (TypeError, ValueError):
            pass
    if isinstance(fields.get("Preview_Artifact_Lifecycle"), dict):
        payload["preview_artifact_lifecycle_v1"] = fields["Preview_Artifact_Lifecycle"]
    if "Target_Production_Request_Outputs" in fields:
        payload["target_production_request_output_ids"] = _queue_target_ids(
            fields.get("Target_Production_Request_Outputs")
        )
    if payload:
        row["payload"] = payload
    return row


def _merge_queue_payload(settings: dict, record_id: str, patch_payload: dict[str, Any] | None) -> dict[str, Any] | None:
    """Partial queue updates must not wipe densified Phase 6 payload keys."""
    if not patch_payload:
        return None
    prior: dict[str, Any] = {}
    try:
        existing = _rest(
            settings,
            f"studio_media_transfer_queue?airtable_record_id=eq.{record_id}&select=payload&limit=1",
            "GET",
            prefer="return=representation",
        ) or []
        row0 = existing[0] if isinstance(existing, list) and existing else None
        if isinstance(row0, dict) and isinstance(row0.get("payload"), dict):
            prior = dict(row0["payload"])
    except Exception as error:
        logger.warning("supabase queue payload merge read failed for %s: %s", record_id, error)
    return {**prior, **patch_payload}


def _mirror_queue_targets(settings: dict, record: dict) -> None:
    """Join rows only. production_request_outputs anchors are Airtable ids, not a read cutover."""
    fields = record.get("fields") or {}
    if "Target_Production_Request_Outputs" not in fields or not record.get("id"):
        return
    output_ids = _queue_target_ids(fields.get("Target_Production_Request_Outputs"))
    queue_rows = _rest(
        settings,
        f"studio_media_transfer_queue?airtable_record_id=eq.{record['id']}&select=id&limit=1",
        "GET",
    )
    if not isinstance(queue_rows, list) or not queue_rows or not queue_rows[0].get("id"):
        return
    transfer_id = queue_rows[0]["id"]
    output_uuids: list[str] = []
    if output_ids:
        _rest(
            settings,
            "production_request_outputs?on_conflict=airtable_record_id",
            "POST",
            [{"airtable_record_id": airtable_id} for airtable_id in output_ids],
            prefer="resolution=merge-duplicates,return=minimal",
        )
        listed = _rest(
            settings,
            "production_request_outputs?airtable_record_id=in.("
            + ",".join(output_ids)
            + ")&select=id,airtable_record_id",
            "GET",
        )
        by_airtable = {
            row.get("airtable_record_id"): row.get("id")
            for row in (listed or [])
            if isinstance(row, dict)
        }
        output_uuids = [by_airtable[airtable_id] for airtable_id in output_ids if by_airtable.get(airtable_id)]
    _rest(
        settings,
        f"studio_media_transfer_targets?transfer_id=eq.{transfer_id}",
        "DELETE",
        prefer="return=minimal",
    )
    if not output_uuids:
        return
    _rest(
        settings,
        "studio_media_transfer_targets?on_conflict=transfer_id,production_request_output_id",
        "POST",
        [
            {"transfer_id": transfer_id, "production_request_output_id": output_uuid}
            for output_uuid in output_uuids
        ],
        prefer="resolution=merge-duplicates,return=minimal",
    )


def _mirror_queue(settings: dict, record: dict) -> None:
    row = _queue_row(record)
    if not row or not record.get("id"):
        return
    if isinstance(row.get("payload"), dict):
        merged = _merge_queue_payload(settings, str(record["id"]), row["payload"])
        if merged is not None:
            row["payload"] = merged
    _rest(
        settings,
        "studio_media_transfer_queue?on_conflict=airtable_record_id",
        "POST",
        [{"airtable_record_id": record["id"], **row}],
        prefer="resolution=merge-duplicates,return=minimal",
    )
    _enqueue_outbox(settings, "queue", record, "PATCH")
    try:
        _mirror_queue_targets(settings, record)
    except Exception as error:
        logger.warning("supabase transfer target write-through failed for %s: %s", record.get("id"), error)


# The Phase 5 outbox has no deployed consumer (incident #2670). It is disabled
# by default; enable explicitly only after a consumer and table are verified.
# A missing-table failure disables further attempts until this process restarts.
_OUTBOX_TABLE_MISSING = False


def _enqueue_outbox(settings: dict, kind: str, record: dict, mutation: str) -> None:
    global _OUTBOX_TABLE_MISSING
    if os.getenv("STUDIO_SIDE_EFFECT_OUTBOX_ENABLED", "").strip().lower() not in {"1", "true", "yes"}:
        return
    if _OUTBOX_TABLE_MISSING:
        return
    fields = record.get("fields") or {}
    if kind == "output":
        payload = {
            "output_status": fields.get("Output_Status"),
            "publish_status": fields.get("Publish_Status"),
            "review_status": fields.get("Review_Status"),
            "render_status": fields.get("Render_Status"),
        }
        table = "platform_outputs"
    elif kind == "queue":
        payload = {
            "status": _select(fields.get("Transfer_Status")),
            "source_drive_file_id": _queue_text(fields.get("Source_Drive_File_ID")),
        }
        table = "studio_media_transfer_queue"
    elif kind == "request":
        payload = {
            "production_request_id": fields.get("Production_Request_ID"),
            "request_status": _select(fields.get("Request_Status")),
        }
        table = "production_requests"
    elif kind == "media":
        payload = {
            "asset_name": _queue_text(fields.get("Asset Name")),
            "google_drive_file_id": _queue_text(fields.get("Google Drive File ID")),
        }
        table = "media_assets"
    else:
        payload = {
            "content_status": fields.get("Content_Status"),
            "voiceover_status": fields.get("Voiceover_Status"),
        }
        table = "content_items"
    try:
        _rest(settings, "studio_side_effect_outbox", "POST", [{
            "airtable_table": table,
            "airtable_record_id": record["id"],
            "mutation": mutation,
            "payload": payload,
            "status": "pending",
        }])
    except Exception as error:
        if _outbox_missing(error):
            _OUTBOX_TABLE_MISSING = True
            logger.warning("supabase optional outbox unavailable; suppressing further attempts")
            return
        logger.warning("supabase outbox insert failed for %s: %s", record.get("id"), error)


def _mirror_one(settings: dict, kind: str, record: dict, *, partial: bool) -> None:
    if not _ready(record, kind) and partial:
        # TTD1 and other stage patches often omit Platform/Output_ID. Typed
        # columns alone used to land while bag fields like TikTok_Draft_Publish_ID
        # were dropped, leaving Processing rows that TTD2 cannot poll.
        body = _partial_patch(record, kind)
        if kind == "output":
            body.update(_partial_output_bag_and_json(settings, record))
        else:
            body.update(_partial_content_extras(settings, record))
        if not body:
            return
        table = "platform_outputs" if kind == "output" else "content_items"
        _rest(settings, f"{table}?airtable_record_id=eq.{record['id']}", "PATCH", body)
        _enqueue_outbox(settings, kind, record, "PATCH")
        return
    if not _ready(record, kind):
        return
    fields = record.get("fields") or {}
    profile_uuid = _profile_uuid(settings, _first_link(fields.get("Content_Profile")))
    if kind == "output":
        if not profile_uuid:
            body = _partial_patch(record, "output")
            if "Scheduled_Post_Date" in fields:
                body["scheduled_post_date"] = fields.get("Scheduled_Post_Date") or None
            if "Studio_Scheduled_At" in fields:
                body["studio_scheduled_at"] = fields.get("Studio_Scheduled_At") or None
            if "YouTube_Scheduled_Publish_At" in fields:
                body["youtube_scheduled_publish_at"] = fields.get("YouTube_Scheduled_Publish_At") or None
            body.update(_partial_output_bag_and_json(settings, record))
            if body:
                _rest(settings, f"platform_outputs?airtable_record_id=eq.{record['id']}", "PATCH", body)
        elif partial:
            # Sparse upsert would replace error_messages. Patch present columns + merge bag.
            body = _partial_patch(record, "output")
            body.update(_partial_output_bag_and_json(settings, record))
            if profile_uuid and "Content_Profile" in fields:
                body["content_profile_id"] = profile_uuid
            content_uuid = _content_uuid(settings, _first_link(fields.get("Content_Item")))
            if content_uuid and "Content_Item" in fields:
                body["content_item_id"] = content_uuid
            if body:
                _rest(settings, f"platform_outputs?airtable_record_id=eq.{record['id']}", "PATCH", body)
        else:
            content_uuid = _content_uuid(settings, _first_link(fields.get("Content_Item")))
            _rest(
                settings,
                "platform_outputs?on_conflict=airtable_record_id",
                "POST",
                [_preserve_existing_native_gallery_hold(
                    settings, _output_row(record, profile_uuid, content_uuid)
                )],
                prefer="resolution=merge-duplicates,return=minimal",
            )
    else:
        if not profile_uuid:
            body = _partial_patch(record, "content")
            body.update(_partial_content_extras(settings, record))
            if body:
                _rest(settings, f"content_items?airtable_record_id=eq.{record['id']}", "PATCH", body)
        elif partial:
            body = _partial_patch(record, "content")
            body.update(_partial_content_extras(settings, record))
            if profile_uuid and "Content_Profile" in fields:
                body["content_profile_id"] = profile_uuid
            if body:
                _rest(settings, f"content_items?airtable_record_id=eq.{record['id']}", "PATCH", body)
        else:
            _rest(
                settings,
                "content_items?on_conflict=airtable_record_id",
                "POST",
                [_content_row(record, profile_uuid)],
                prefer="resolution=merge-duplicates,return=minimal",
            )
    _enqueue_outbox(settings, kind, record, "PATCH")


_REQUEST_STATUSES = {"Draft", "Ready", "Submitted", "Promoted", "Cancelled"}


def _request_row(record: dict) -> dict:
    fields = record.get("fields") or {}
    row: dict[str, Any] = {}
    if "Production_Request_ID" in fields and fields.get("Production_Request_ID") is not None:
        row["production_request_id"] = str(fields.get("Production_Request_ID"))
    if "Request_Status" in fields:
        raw = _select(fields.get("Request_Status")) or "Draft"
        row["request_status"] = raw if raw in _REQUEST_STATUSES else "Draft"
    if "Requested_Title" in fields:
        row["requested_title"] = _queue_text(fields.get("Requested_Title"))
    if "Production_Notes" in fields:
        row["production_notes"] = _queue_text(fields.get("Production_Notes"))
    if "Studio_Variant_Status" in fields:
        row["variant_status"] = _select(fields.get("Studio_Variant_Status"))
    if "Studio_Output_Plan_Status" in fields:
        row["output_plan_status"] = _select(fields.get("Studio_Output_Plan_Status"))
    if "Studio_Master_Asset_Status" in fields:
        row["master_asset_status"] = _select(fields.get("Studio_Master_Asset_Status"))
    # Keep the durable plan and manifest in their typed JSONB columns.
    # Production steps modify these after ingest/crop; silently dropping
    # their updates makes subsequent reads appear incomplete.
    for key, column, empty in (
        ("Studio_Master_Assets_JSON", "master_assets", []),
        ("Studio_Output_Plan_JSON", "output_plan", {}),
        ("Studio_Variant_Manifest_JSON", "variant_manifest", {}),
    ):
        if key not in fields:
            continue
        raw = fields[key]
        if raw in (None, ""):
            row[column] = empty
        elif isinstance(raw, (dict, list)):
            row[column] = raw
        else:
            try:
                parsed = json.loads(str(raw))
            except (ValueError, TypeError):
                raise ValueError(f"Invalid JSON for {key}; refusing to discard production data")
            if not isinstance(parsed, type(empty)):
                raise ValueError(f"Invalid JSON shape for {key}; refusing to discard production data")
            row[column] = parsed
    if "Studio_Production_Job_JSON" in fields:
        # studio-produce writes only this field when a step advances. Dropping it
        # left Promoted jobs at "themes" forever: the runner re-read the old step
        # and never reached audio, images, or render.
        raw_job = fields.get("Studio_Production_Job_JSON")
        if raw_job in (None, ""):
            row["production_job"] = {}
        elif isinstance(raw_job, dict):
            row["production_job"] = raw_job
        else:
            text = str(raw_job).strip()
            try:
                parsed = json.loads(text) if text else {}
            except json.JSONDecodeError:
                parsed = {"raw": text[:2000]}
            row["production_job"] = parsed if isinstance(parsed, dict) else {"raw": text[:2000]}
    return row


def _mirror_request(settings: dict, record: dict) -> None:
    row = _request_row(record)
    if not row or not record.get("id"):
        return
    if row.get("production_request_id") is not None and row.get("request_status") is not None:
        _rest(
            settings,
            "production_requests?on_conflict=airtable_record_id",
            "POST",
            [{"airtable_record_id": record["id"], **row}],
            prefer="resolution=merge-duplicates,return=minimal",
        )
    else:
        _rest(
            settings,
            f"production_requests?airtable_record_id=eq.{record['id']}",
            "PATCH",
            row,
            prefer="return=minimal",
        )
    _enqueue_outbox(settings, "request", record, "PATCH")


def media_duration_seconds(row: dict) -> float | None:
    """Return catalog duration, rejecting a stale or inconsistent probe receipt.

    Legacy ingest durations without a probe remain compatible. A receipt tied
    to another Drive identity must never authorize a replacement asset.
    """
    import math

    meta = row.get("metadata")
    if not isinstance(meta, dict):
        return None
    try:
        duration = float(meta.get("duration_seconds") or 0)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(duration) or duration <= 0:
        return None
    proof = meta.get("music_duration_probe_v1")
    if proof is not None:
        if not isinstance(proof, dict) or not row.get("google_drive_file_id") or proof.get("drive_file_id") != row.get("google_drive_file_id"):
            return None
        try:
            measured = float(proof.get("duration_seconds") or 0)
        except (TypeError, ValueError):
            return None
        if not math.isfinite(measured) or measured <= 0 or abs(measured - duration) > 0.05:
            return None
    return duration


def _media_row(record: dict) -> dict:
    """Scalar Media Asset metadata. Drive id and URL only; never file bytes.

    Library extras and studio CDN URLs densify into media_assets.metadata so
    Worker music list reads can leave Airtable. google_drive_url still drops
    media.chicagoshining.com; the raw URL is kept under metadata.
    """
    fields = record.get("fields") or {}
    row: dict[str, Any] = {}
    if "Asset Name" in fields:
        name = _queue_text(fields.get("Asset Name"))
        if name:
            row["asset_name"] = name
    for airtable_key, column in (
        ("Media_Class", "media_class"),
        ("Media Class", "media_class"),
        ("Asset_Role", "asset_role"),
        ("Asset Role", "asset_role"),
        ("Asset_Status", "asset_status"),
        ("Asset Status", "asset_status"),
    ):
        if airtable_key in fields and column not in row:
            row[column] = _select(fields.get(airtable_key))
    for airtable_key, column in (
        ("Active", "active"),
        ("Do_Not_Use", "do_not_use"),
        ("Studio_Favorite", "studio_favorite"),
    ):
        if airtable_key in fields:
            row[column] = bool(fields.get(airtable_key))
    if "Google Drive File ID" in fields:
        drive_id = _queue_text(fields.get("Google Drive File ID"))
        if drive_id:
            row["google_drive_file_id"] = drive_id
    if "Google Drive URL" in fields:
        url = _queue_text(fields.get("Google Drive URL"))
        if url and not url.lower().startswith("https://media.chicagoshining.com/"):
            row["google_drive_url"] = url
    if "MIME_Type" in fields:
        mime = _queue_text(fields.get("MIME_Type"))
        if mime:
            row["mime_type"] = mime
    if "File_Extension" in fields:
        extension = _queue_text(fields.get("File_Extension"))
        if extension:
            row["file_extension"] = extension
    if "File_Size_Bytes" in fields and fields.get("File_Size_Bytes") not in (None, ""):
        try:
            row["file_size_bytes"] = int(fields.get("File_Size_Bytes"))
        except (TypeError, ValueError):
            pass
    meta: dict[str, Any] = {}
    if "Rights_Status" in fields:
        meta["rights_status"] = _select(fields.get("Rights_Status")) or _queue_text(fields.get("Rights_Status"))
    if "Asset_Description" in fields:
        meta["asset_description"] = _queue_text(fields.get("Asset_Description"))
    if "Studio_Transfer_ID" in fields:
        meta["studio_transfer_id"] = _queue_text(fields.get("Studio_Transfer_ID"))
    for key, metadata_key in (("Artifact_Lifecycle", "artifact_lifecycle_v1"), ("A3_Frame_Provenance", "a3_frame_provenance_v1")):
        if isinstance(fields.get(key), dict):
            meta[metadata_key] = fields[key]
    if "Added_At" in fields:
        added = _queue_text(fields.get("Added_At"))
        meta["added_at"] = added if added is not None else fields.get("Added_At")
    if "Google Drive URL" in fields:
        raw_url = _queue_text(fields.get("Google Drive URL"))
        if raw_url:
            meta["google_drive_url"] = raw_url
    if "Content_Profile" in fields:
        meta["content_profile_airtable_id"] = _first_link(fields.get("Content_Profile"))
    if "Classification_Status" in fields:
        meta["classification_status"] = _select(fields.get("Classification_Status")) or _queue_text(
            fields.get("Classification_Status")
        )
    if "Classification_Recovery_Attempt" in fields:
        meta["classification_recovery_attempt"] = _queue_text(fields.get("Classification_Recovery_Attempt"))
        # The fresh result's visual evidence and optional descriptors must
        # survive the compatibility write. Do not touch unrelated metadata.
        if fields.get("Classification_Status") == "Classified":
            for key in (
                "Orientation", "Aspect_Ratio", "Mood", "Season", "Movement",
                "Quality_Score", "Usefulness_Score", "Metadata_Used",
                "Frame_Images_Used", "Frames_Analyzed_Count",
                "Evidence_From_Metadata", "Evidence_From_Frames",
                "Visual_Details_Not_In_Metadata",
            ):
                if key in fields:
                    meta[key.lower()] = fields[key]
    if "Classification_Execution_State" in fields:
        meta["classification_execution_state"] = _queue_text(fields.get("Classification_Execution_State"))
    if "Drive_Access_Status" in fields:
        meta["drive_access_status"] = _select(fields.get("Drive_Access_Status")) or _queue_text(
            fields.get("Drive_Access_Status")
        )
    if "Raw_Source_Eligibility" in fields:
        meta["raw_source_eligibility"] = _select(fields.get("Raw_Source_Eligibility")) or _queue_text(
            fields.get("Raw_Source_Eligibility")
        )
    if "Exclusion_Reasons" in fields:
        raw = fields.get("Exclusion_Reasons")
        if raw in (None, ""):
            meta["exclusion_reasons"] = None
        elif isinstance(raw, list):
            meta["exclusion_reasons"] = [
                _select(item) or _queue_text(item) for item in raw if (_select(item) or _queue_text(item))
            ]
        else:
            one = _select(raw) or _queue_text(raw)
            meta["exclusion_reasons"] = [one] if one else None
    if "Potential_Match_Notes" in fields:
        meta["potential_match_notes"] = _queue_text(fields.get("Potential_Match_Notes"))
    if "Search_Keywords" in fields:
        meta["search_keywords"] = _queue_text(fields.get("Search_Keywords"))
    if "AI_Tags" in fields:
        meta["ai_tags"] = _queue_text(fields.get("AI_Tags"))
    if "Location" in fields:
        meta["location"] = _queue_text(fields.get("Location"))
    if "Topic" in fields:
        meta["topic"] = _queue_text(fields.get("Topic"))
    if "Subtopic" in fields:
        meta["subtopic"] = _queue_text(fields.get("Subtopic"))
    if "Shot_Type" in fields:
        meta["shot_type"] = _queue_text(fields.get("Shot_Type"))
    if "Time_Of_Day" in fields:
        meta["time_of_day"] = _queue_text(fields.get("Time_Of_Day"))
    if "Weather" in fields:
        meta["weather"] = _queue_text(fields.get("Weather"))
    if "Visible_Subjects" in fields:
        meta["visible_subjects"] = _queue_text(fields.get("Visible_Subjects"))
    if "Manual_Classification_JSON" in fields:
        raw = fields.get("Manual_Classification_JSON")
        if raw in (None, ""):
            meta["manual_classification_json"] = None
        elif isinstance(raw, (dict, list)):
            meta["manual_classification_json"] = raw
        else:
            meta["manual_classification_json"] = _queue_text(raw)
    if "Manual_Classification_Audit" in fields:
        raw = fields.get("Manual_Classification_Audit")
        if raw in (None, ""):
            meta["manual_classification_audit"] = None
        elif isinstance(raw, (dict, list)):
            meta["manual_classification_audit"] = raw
        else:
            meta["manual_classification_audit"] = _queue_text(raw)
    if "Intake_Source_Drive_ID" in fields:
        source_drive_id = _queue_text(fields.get("Intake_Source_Drive_ID"))
        if source_drive_id:
            meta["intake_source_drive_id"] = source_drive_id
    if "Intake_Batch_ID" in fields:
        meta["intake_batch_id"] = _queue_text(fields.get("Intake_Batch_ID"))
    if "Intake_Date" in fields:
        intake = _queue_text(fields.get("Intake_Date"))
        meta["intake_date"] = intake if intake is not None else fields.get("Intake_Date")
    if meta:
        row["metadata"] = meta
    return row


def _merge_media_metadata(settings: dict, record_id: str, patch_meta: dict) -> dict:
    prior: dict[str, Any] = {}
    try:
        existing = _rest(
            settings,
            f"media_assets?airtable_record_id=eq.{record_id}&select=metadata&limit=1",
            "GET",
        )
        if isinstance(existing, list) and existing and isinstance(existing[0].get("metadata"), dict):
            prior = existing[0]["metadata"]
    except Exception:
        prior = {}
    return {**prior, **patch_meta}


def _mirror_media(settings: dict, record: dict) -> None:
    row = _media_row(record)
    if not row or not record.get("id"):
        return
    if row.get("metadata"):
        row["metadata"] = _merge_media_metadata(settings, record["id"], row["metadata"])
    if row.get("asset_name"):
        _rest(
            settings,
            "media_assets?on_conflict=airtable_record_id",
            "POST",
            [{"airtable_record_id": record["id"], **row}],
            prefer="resolution=merge-duplicates,return=minimal",
        )
    else:
        _rest(
            settings,
            f"media_assets?airtable_record_id=eq.{record['id']}",
            "PATCH",
            row,
            prefer="return=minimal",
        )
    _enqueue_outbox(settings, "media", record, "PATCH")


def _preserve_existing_native_gallery_hold(settings: dict, row: dict) -> dict:
    """Never clear an existing DNP hold through a generic full-row upsert.

    #2294: a partial projection silently defaults missing Do_Not_Publish to
    False. Hold release is a separate authorized lifecycle action, never an
    incidental effect of branding, rendering, or a mirror refresh.
    """
    record_id = str(row.get("airtable_record_id") or "")
    if not record_id:
        raise RuntimeError("native_gallery_hold_identity_missing")
    # The only effect of a positive hold read is to write these exact five
    # protective values. When ALL are explicitly present and already match
    # (and no outgoing provider/schedule evidence is present), either hold
    # result yields the identical write. Do not spend a read on that no-op.
    # Any missing, ambiguous, or potentially hold-clearing value still
    # requires a fresh authoritative read; never cache hold authority.
    if (
        row.get("do_not_publish") is True
        and row.get("auto_publish_enabled") is False
        and row.get("publish_retry_eligible") is False
        and all(key in row and row[key] is None for key in (
            "scheduled_post_date", "studio_scheduled_at",
            "youtube_scheduled_publish_at", "published_at", "platform_post_url",
        ))
    ):
        return row
    existing = _rest(
        settings,
        f"platform_outputs?airtable_record_id=eq.{record_id}"
        "&select=do_not_publish&limit=1",
        "GET",
    )
    if not isinstance(existing, list) or len(existing) > 1:
        raise RuntimeError("native_gallery_hold_readback_unavailable")
    if existing and existing[0].get("do_not_publish") is True:
        row = dict(row)
        row["do_not_publish"] = True
        row["auto_publish_enabled"] = False
        row["publish_retry_eligible"] = False
        row["scheduled_post_date"] = None
        row["studio_scheduled_at"] = None
    return row


def _mirror_create_one(settings: dict, kind: str, record: dict) -> None:
    """Insert an Output or Content Item before Airtable has minted its id."""
    fields = record.get("fields") or {}
    if kind == "output":
        profile_uuid = _profile_uuid(settings, _first_link(fields.get("Content_Profile")))
        content_uuid = _content_uuid(settings, _first_link(fields.get("Content_Item")))
        row = _preserve_existing_native_gallery_hold(
            settings, _output_row(record, profile_uuid, content_uuid)
        )
        _rest(
            settings,
            "platform_outputs?on_conflict=airtable_record_id",
            "POST",
            [row],
            prefer="resolution=merge-duplicates,return=minimal",
        )
    else:
        profile_uuid = _profile_uuid(settings, _first_link(fields.get("Content_Profile")))
        row = _content_row(record, profile_uuid)
        _rest(
            settings,
            "content_items?on_conflict=airtable_record_id",
            "POST",
            [row],
            prefer="resolution=merge-duplicates,return=minimal",
        )
    _enqueue_outbox(settings, kind, record, "POST")


def _with_phase6_create_identity(kind: str, record: dict) -> dict:
    """A minted Supabase id is enough to insert. Missing Airtable fields get defaults."""
    fields = dict(record.get("fields") or {})
    minted = str(record.get("id") or "")
    if kind == "request":
        if fields.get("Production_Request_ID") in (None, ""):
            fields["Production_Request_ID"] = minted
        if not fields.get("Request_Status"):
            fields["Request_Status"] = "Draft"
    elif kind == "media":
        if not str(fields.get("Asset Name") or "").strip():
            fields["Asset Name"] = f"Untitled {minted}"
    elif kind == "queue" and not _queue_row({"fields": fields}):
        fields["Transfer_Status"] = "Pending"
    return {**record, "fields": fields}


def phase6_create_identity(kind: str, record: dict) -> bool:
    """True only when the body can insert a new Phase 6 row, not patch one."""
    if kind == "request":
        row = _request_row(record)
        return row.get("production_request_id") is not None and row.get("request_status") is not None
    if kind == "media":
        return bool(_media_row(record).get("asset_name"))
    if kind == "queue":
        return bool(_queue_row(record))
    return False


def commit_phase6_creates(settings: dict | None, table_id: str, records: list[dict]) -> bool:
    if studio_phase6_write_source(settings) != "supabase":
        return False
    kind = phase6_table_kind(table_id)
    rows = [record for record in (records or []) if isinstance(record, dict)]
    if not kind or not supabase_configured(settings) or not rows:
        return False
    prepared = [_with_phase6_create_identity(kind, record) for record in rows]
    if any(not record.get("id") or not phase6_create_identity(kind, record) for record in prepared):
        return False
    for record in prepared:
        if kind == "request":
            _mirror_request(settings or {}, record)
        elif kind == "media":
            _mirror_media(settings or {}, record)
        else:
            _mirror_queue(settings or {}, record)
    return True


def release_phase6_minted_ids(settings: dict | None, table_id: str, record_ids: list[str]) -> None:
    kind = phase6_table_kind(table_id)
    table = {
        "request": "production_requests",
        "media": "media_assets",
        "queue": "studio_media_transfer_queue",
    }.get(kind, "")
    ids = [str(record_id) for record_id in record_ids or [] if record_id]
    if not table or not ids or not supabase_configured(settings):
        return
    try:
        _rest(settings or {}, f"{table}?airtable_record_id=in.({','.join(ids)})", "DELETE")
    except Exception as error:
        logger.warning("supabase phase6 minted-id release failed for %s: %s", table, error)


def commit_minted_creates(settings: dict | None, table_id: str, records: list[dict]) -> bool:
    kind = table_kind(table_id)
    if kind not in ("output", "content") or not supabase_configured(settings):
        return False
    for record in records or []:
        if not isinstance(record, dict) or not record.get("id"):
            return False
        _mirror_create_one(settings or {}, kind, record)
    return True


def release_minted_record_ids(settings: dict | None, table_id: str, record_ids: list[str]) -> None:
    kind = table_kind(table_id)
    ids = [str(record_id) for record_id in record_ids or [] if record_id]
    if kind not in ("output", "content") or not ids or not supabase_configured(settings):
        return
    table = "platform_outputs" if kind == "output" else "content_items"
    try:
        _rest(settings or {}, f"{table}?airtable_record_id=in.({','.join(ids)})", "DELETE")
    except Exception as error:
        logger.warning("supabase minted-id release failed for %s: %s", table, error)


def _checkbox_on(value: Any) -> bool:
    if value is True or value == 1:
        return True
    if isinstance(value, str) and value.strip().lower() in {"1", "true", "yes", "checked"}:
        return True
    return False


def _parse_creative_directives(raw: Any) -> dict:
    if isinstance(raw, dict):
        return raw
    text = str(raw or "").strip()
    if not text:
        return {}
    try:
        parsed = json.loads(text)
    except (TypeError, ValueError, json.JSONDecodeError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _map_carousel_slide(record: dict) -> dict | None:
    record_id = str(record.get("id") or "").strip()
    if not record_id:
        return None
    fields = record.get("fields") if isinstance(record.get("fields"), dict) else {}
    order_raw = fields.get("Current Order")
    try:
        order = float(order_raw) if order_raw is not None and order_raw != "" else None
    except (TypeError, ValueError):
        order = None
    return {
        "airtable_record_id": record_id,
        "current_order": int(order) if order is not None and order == int(order) else order,
        "deleted_from_carousel": _checkbox_on(fields.get("Deleted From Carousel")),
        "ig_child_container_id": str(fields.get("IG_Child_Container_ID") or "").strip() or None,
        "voiceover": {
            "status": fields.get("Slide_Voiceover_Status"),
            "text": fields.get("Slide_Voiceover_Text"),
            "url": fields.get("Slide_Voiceover_URL"),
            "duration_seconds": fields.get("Slide_Voiceover_Duration_Seconds"),
            "voice_id": fields.get("Slide_Voice_ID"),
            "voice_name": fields.get("Slide_Voice_Name"),
            "voice": fields.get("Slide_Voice"),
            "prep_request_id": fields.get("Studio_Voice_Prep_Request_ID"),
        },
        "creative_directives": _parse_creative_directives(fields.get("Creative_Directives_JSON")),
        "fields": dict(fields),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


def commit_carousel_slides(settings: dict | None, records: list[dict], *, partial: bool = True) -> dict:
    """Commit Carousel Slide PATCH/POST rows to Supabase; skip Airtable archive export."""
    if not side_table_export_enabled(settings, CAROUSEL_SLIDES_TABLE):
        return {"ok": False, "reason": "disabled"}
    if not records:
        return {"ok": False, "reason": "no_records"}
    cfg = settings or {}
    saved = 0
    for record in records:
        if not isinstance(record, dict) or not record.get("id"):
            continue
        record_id = str(record["id"])
        patch_fields = dict(record.get("fields") or {})
        prior: dict[str, Any] = {}
        if partial:
            existing = _rest(
                cfg,
                f"carousel_slides?airtable_record_id=eq.{record_id}"
                "&select=fields,current_order,deleted_from_carousel,ig_child_container_id,"
                "voiceover,creative_directives&limit=1",
                "GET",
                prefer="return=representation",
            ) or []
            row0 = existing[0] if isinstance(existing, list) and existing else None
            if isinstance(row0, dict) and isinstance(row0.get("fields"), dict):
                prior = dict(row0["fields"])
        merged = {**prior, **patch_fields}
        mapped = _map_carousel_slide({"id": record_id, "fields": merged})
        if not mapped:
            continue
        _rest(
            cfg,
            "carousel_slides?on_conflict=airtable_record_id",
            "POST",
            [mapped],
            prefer="resolution=merge-duplicates,return=minimal",
        )
        saved += 1
    return {"ok": saved == len(records), "kind": "slides", "count": saved}


def _first_record_link(value: Any) -> str | None:
    if isinstance(value, list) and value:
        item = value[0]
        if isinstance(item, str) and item.startswith("rec"):
            return item
        if isinstance(item, dict) and str(item.get("id") or "").startswith("rec"):
            return str(item["id"])
    return None


def commit_idea_batches(settings: dict | None, records: list[dict], *, partial: bool = True, _append_idea_id: str | None = None) -> dict:
    """Commit Idea Batch rows to Supabase. Airtable is not written."""
    if not side_table_export_enabled(settings, IDEA_BATCHES_TABLE):
        return {"ok": False, "reason": "disabled"}
    if not records:
        return {"ok": False, "reason": "no_records"}
    cfg = settings or {}
    saved = 0
    for record in records:
        if not isinstance(record, dict) or not record.get("id"):
            continue
        record_id = str(record["id"])
        patch_fields = dict(record.get("fields") or {})
        prior: dict[str, Any] = {}
        row0 = None
        if partial:
            projection = "fields,updated_at" if _append_idea_id else "fields"
            existing = _rest(
                cfg,
                f"idea_batches?airtable_record_id=eq.{record_id}&select={projection}&limit=1",
                "GET",
                prefer="return=representation",
            )
            if _append_idea_id and (
                not isinstance(existing, list) or len(existing) > 1
                or (existing and (
                    not isinstance(existing[0], dict)
                    or not isinstance(existing[0].get("fields"), dict)
                    or not existing[0].get("updated_at")
                ))
            ):
                raise RuntimeError("Idea batch append inventory unavailable; refusing overwrite")
            row0 = existing[0] if isinstance(existing, list) and existing else None
            if isinstance(row0, dict) and isinstance(row0.get("fields"), dict):
                prior = dict(row0["fields"])
        merged = {**prior, **patch_fields}
        if _append_idea_id:
            links = [item for item in (merged.get("Idea Candidates") or []) if isinstance(item, str)]
            if _append_idea_id not in links:
                links.append(_append_idea_id)
            merged["Idea Candidates"] = links
            merged["Generated_Count"] = len(links)
        profile_id = _first_record_link(merged.get("Content_Profile"))
        body = {
            "airtable_record_id": record_id,
            "batch_id": merged.get("Batch_ID") or None,
            "status": merged.get("Status") or None,
            "requested_count": merged.get("Requested_Count"),
            "generated_count": merged.get("Generated_Count") if merged.get("Generated_Count") is not None else 0,
            "quality": merged.get("Quality") or None,
            "content_profile_airtable_id": profile_id,
            "fields": merged,
            "requested_at": merged.get("Requested_At") or None,
            "completed_at": merged.get("Completed_At") or None,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        if _append_idea_id and row0:
            receipt = _rest(
                cfg,
                f"idea_batches?airtable_record_id=eq.{quote(record_id, safe='')}"
                f"&updated_at=eq.{quote(str(row0['updated_at']), safe='')}"
                "&select=airtable_record_id,updated_at",
                "PATCH", body, prefer="return=representation",
            )
            if (not isinstance(receipt, list) or len(receipt) != 1
                    or not isinstance(receipt[0], dict)
                    or receipt[0].get("airtable_record_id") != record_id
                    or not receipt[0].get("updated_at")):
                raise RuntimeError("Idea batch revision changed or append unverified; reload")
        elif _append_idea_id:
            # Do not merge-overwrite a concurrently created batch.
            _rest(cfg, "idea_batches", "POST", [body], prefer="return=minimal")
        else:
            _rest(
                cfg,
                "idea_batches?on_conflict=airtable_record_id",
                "POST",
                [body],
                prefer="resolution=merge-duplicates,return=minimal",
            )
        saved += 1
    return {"ok": saved == len(records), "kind": "idea_batches", "count": saved}


def _append_idea_to_batch(settings: dict, batch_id: str, idea_id: str) -> None:
    # One authoritative snapshot, not a full read followed by another full read.
    commit_idea_batches(settings, [{"id": batch_id, "fields": {}}], partial=True,
                        _append_idea_id=idea_id)


def _new_candidate_photo_watch(fields: dict, *, source=None, creating=False, existing=None):
    """Match Worker suggestion-only defaults; never initialize from an edit or replay."""
    if not creating or existing != [] or fields.get("Test_Run_ID") or "Studio_Candidate_Photo_Watch" in fields:
        return None
    if source not in (None, "", "idea") or fields.get("Candidate_Status") not in ("Generated", "Sent for Review", "Tune Requested", "On Hold"):
        return None
    if any(fields.get(k) for k in ("Promoted_Content_Record_ID", "Content Items", "Production Requests", "Production_Request")):
        return None
    import re
    notes = "\n".join(str(fields.get(k) or "") for k in ("Candidate_Title", "Idea_Summary", "Required_Assets", "Production_Config_Notes", "Required_Asset_Checklist"))
    if re.search(r"\[story-first|\[automatic-ez-|origin\s*=\s*(?:az-finished-video|scripted-short|vibe-cut)|ez-input\s*=\s*vibe-cut", notes, re.I):
        return None
    kind = fields.get("Production_Content_Type") or ""
    eligible = kind in ("Carousel", "Photo Set", "Feed Post") or (kind == "Vertical Short Video" and fields.get("Studio_Photo_Wait_Status") in ("Waiting", "Needs new media"))
    if not kind:
        eligible = fields.get("Asset_Readiness") == "Needs new media" or bool(re.search(r"shining beyond downtown|no (?:pre)?existing[- ]library (?:dependencies|assets|photos)|new (?:original|authentic) (?:photos|images) only", notes, re.I))
    if not eligible:
        return None
    return {"enabled": True, "started_at": datetime.now(timezone.utc).isoformat(), "last_scan_at": None, "status": "waiting", "match_ids": []}


class IdeaWriteNotStarted(RuntimeError):
    """The governor refused admission before any Idea write left this runner."""


@contextmanager
def _before_idea_write(saved: int) -> Iterator[None]:
    """Name an admission refusal only while no Idea write has been sent.

    ``resource_slot`` refuses before ``_rest`` opens its request, so nothing
    reached Supabase. A timeout, HTTP error or bad receipt stays ambiguous.
    """
    from studio_produce.workload_governor import AdmissionDeferred
    try:
        yield
    except AdmissionDeferred as error:
        if saved:
            raise
        raise IdeaWriteNotStarted(str(error)) from error


def commit_idea_candidates(settings: dict | None, records: list[dict], *, partial: bool = True, creating: bool = False) -> dict:
    """Commit Idea Candidates to Supabase and link them on their batch."""
    if not side_table_export_enabled(settings, SOURCE_CANDIDATES_TABLE):
        return {"ok": False, "reason": "disabled"}
    if not records:
        return {"ok": False, "reason": "no_records"}
    cfg = settings or {}
    saved = 0
    for record in records:
        if not isinstance(record, dict) or not record.get("id"):
            continue
        record_id = str(record["id"])
        patch_fields = dict(record.get("fields") or {})
        mode = patch_fields.pop("Studio_Production_Mode", None)
        source = patch_fields.pop("Studio_Production_Source", None)
        # Only a search or profile whose Ideas wait for the user's tick may start
        # one as "manual". The marker is stored with the Idea, so background photo
        # jobs leave it alone until the tick turns its mode to automatic (#6221).
        waits_for_tick = patch_fields.pop("Studio_Waits_For_Tick", None) is True
        if waits_for_tick and creating:
            patch_fields["Studio_Waits_For_Tick"] = True
        capturing = creating and production_mode_capture_enabled(settings.get("supabase_url", "")) and (mode is not None or source is not None)
        if capturing and (mode != ("manual" if waits_for_tick else "automatic") or source != "idea"):
            raise RuntimeError("Invalid I1 Production mode capture")
        # Even a full snapshot must preserve the independently owned watch.
        # A missing inventory response is not evidence that an Idea is new.
        prior: dict[str, Any] = {}
        # Capture rejects any existing identity; never download its full payload.
        projection = "airtable_record_id" if capturing else "airtable_record_id,payload,updated_at"
        with _before_idea_write(saved):
            existing = _rest(
                cfg,
                f"idea_candidates?airtable_record_id=eq.{record_id}&select={projection}&limit=2",
                "GET",
                prefer="return=representation",
            )
        if capturing and (not isinstance(existing, list) or existing):
            raise RuntimeError("I1 mode capture requires a new Idea identity")
        if not isinstance(existing, list) or len(existing) > 1:
            raise RuntimeError("I1 Idea identity/watch inventory unavailable")
        row0 = existing[0] if existing else None
        if isinstance(row0, dict) and isinstance(row0.get("payload"), dict):
            prior = dict(row0["payload"])
        elif existing:
            raise RuntimeError("I1 Idea payload unavailable")
        merged = {**prior, **patch_fields} if partial or creating else dict(patch_fields)
        merged.pop("Studio_Production_Mode", None)
        merged.pop("Studio_Production_Source", None)
        # The dedicated Vibe insert receipt is immutable even across full snapshots.
        merged.pop("Studio_Vibe_Intake_Receipt", None)
        if "Studio_Vibe_Intake_Receipt" in prior:
            merged["Studio_Vibe_Intake_Receipt"] = prior["Studio_Vibe_Intake_Receipt"]
        merged.pop("Studio_Candidate_Photo_Watch", None)
        if "Studio_Candidate_Photo_Watch" in prior:
            merged["Studio_Candidate_Photo_Watch"] = prior["Studio_Candidate_Photo_Watch"]
        watch = _new_candidate_photo_watch(patch_fields, source=source, creating=creating, existing=existing)
        if watch:
            merged["Studio_Candidate_Photo_Watch"] = watch
        profile_id = _first_record_link(merged.get("Content_Profile"))
        body = {
            "airtable_record_id": record_id,
            "candidate_title": merged.get("Candidate_Title") or None,
            "idea_summary": merged.get("Idea_Summary") or None,
            "status": merged.get("Candidate_Status") or None,
            "payload": merged,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        with _before_idea_write(saved):
            profile_uuid = _profile_uuid(cfg, profile_id)
        if profile_uuid:
            body["content_profile_id"] = profile_uuid
        if capturing:
            body.update(production_mode=mode, production_source=source)
            receipt = _rest(
                cfg, "idea_candidates?select=airtable_record_id,production_mode,production_source",
                "POST", [body], prefer="return=representation",
            )
            row = receipt[0] if isinstance(receipt, list) and len(receipt) == 1 else None
            if not isinstance(row, dict) or row.get("airtable_record_id") != record_id or row.get("production_mode") != mode or row.get("production_source") != source:
                # Never retry the insert on an ambiguous receipt.
                raise RuntimeError(f"I1 Production mode receipt unverified for {record_id}")
        elif row0:
            # The candidate watch/scanner owns the same JSONB payload. Never
            # overwrite its newer revision with this earlier snapshot.
            from urllib.parse import quote
            revision = row0.get("updated_at")
            if row0.get("airtable_record_id") != record_id or not revision:
                raise RuntimeError("I1 Idea revision unavailable; reload")
            with _before_idea_write(saved):
                receipt = _rest(
                    cfg, f"idea_candidates?airtable_record_id=eq.{quote(record_id, safe='')}"
                    f"&updated_at=eq.{quote(str(revision), safe='')}&select=airtable_record_id,updated_at",
                    "PATCH", body, prefer="return=representation",
                )
            if (not isinstance(receipt, list) or len(receipt) != 1 or
                    receipt[0].get("airtable_record_id") != record_id or
                    not receipt[0].get("updated_at")):
                raise RuntimeError("I1 Idea revision changed or write unverified; reload")
        else:
            # Even a concurrent insert of a previously missing row must not
            # merge-overwrite a watch set by the winning writer.
            _rest(cfg, "idea_candidates", "POST", [body], prefer="return=minimal")
        batch_id = _first_record_link(merged.get("Idea_Batch"))
        if batch_id:
            _append_idea_to_batch(cfg, batch_id, record_id)
        saved += 1
    return {"ok": saved == len(records), "kind": "ideas", "count": saved}


def mirror_airtable_records(settings: dict | None, table_id: str, records: list[dict], *, partial: bool = False) -> dict:
    """Mirror Output, Content Item, request, media, transfer-queue, or slide rows. Never raises."""
    table = str(table_id or "")
    kind = {
        MEDIA_TRANSFER_QUEUE_TABLE: "queue",
        PRODUCTION_REQUESTS_TABLE: "request",
        MEDIA_ASSETS_TABLE: "media",
        CAROUSEL_SLIDES_TABLE: "slides",
        SOURCE_CANDIDATES_TABLE: "ideas",
        IDEA_BATCHES_TABLE: "idea_batches",
        "tblHX3UdoNszkoquG": "review_records",
        "tblUkZB6SMtf9Ib6I": "review_records",
        "tbl7wPOAE26o2coMU": "review_records",
        "tblalFXUJyYg5PBrz": "review_records",
        "tbl5sq9xBrF6bgPph": "review_records",
    }.get(table) or table_kind(table)
    if not kind:
        return {"skipped": True, "reason": "table"}
    if not supabase_configured(settings):
        return {"skipped": True, "reason": "supabase_not_configured"}
    if kind == "slides":
        try:
            return commit_carousel_slides(settings, records or [], partial=partial)
        except Exception as error:
            logger.warning("supabase slides write-through failed: %s", error)
            return {"ok": False, "kind": "slides", "count": 0, "error": type(error).__name__}
    if kind == "ideas":
        try:
            return commit_idea_candidates(settings, records or [], partial=partial)
        except Exception as error:
            logger.warning("supabase idea write-through failed: %s", error)
            return {"ok": False, "kind": "ideas", "count": 0, "error": type(error).__name__,
                    "write_not_started": isinstance(error, IdeaWriteNotStarted)}
    if kind == "idea_batches":
        try:
            return commit_idea_batches(settings, records or [], partial=partial)
        except Exception as error:
            logger.warning("supabase idea batch write-through failed: %s", error)
            return {"ok": False, "kind": "idea_batches", "count": 0, "error": type(error).__name__}
    if kind == "review_records":
        names = {
            "tblHX3UdoNszkoquG": "rendering_review_sessions",
            "tblUkZB6SMtf9Ib6I": "rendering_review_jobs",
            "tbl7wPOAE26o2coMU": "rendering_review_attempts",
            "tblalFXUJyYg5PBrz": "rendering_review_plans",
            "tbl5sq9xBrF6bgPph": "native_gallery_jobs",
            "tbl8tuxw838DQiGKo": "rendering_review_messages",
            "tblbnKA0Cb2Mnlg5r": "rendering_review_requirements",
        }
        target = names.get(table)
        saved = 0
        try:
            for record in records or []:
                record_id = str(record.get("id") or "").strip()
                patch = record.get("fields") if isinstance(record.get("fields"), dict) else None
                if not record_id or patch is None:
                    continue
                merged = dict(patch)
                if partial:
                    prior = _rest(
                        settings or {},
                        f"{target}?airtable_record_id=eq.{quote(record_id, safe='')}&select=fields&limit=1",
                        "GET",
                    )
                    if isinstance(prior, list) and prior and isinstance(prior[0].get("fields"), dict):
                        merged = {**prior[0]["fields"], **patch}
                _rest(
                    settings or {}, f"{target}?on_conflict=airtable_record_id", "POST",
                    [{"airtable_record_id": record_id, "fields": merged,
                      "updated_at": datetime.now(timezone.utc).isoformat()}],
                    prefer="resolution=merge-duplicates,return=minimal",
                )
                saved += 1
            return {"ok": saved == len(records or []), "kind": kind, "count": saved}
        except Exception as error:
            logger.warning("supabase review-record write failed: %s", error)
            return {"ok": False, "kind": kind, "count": saved, "error": type(error).__name__}
    mirrored = 0
    for record in records or []:
        if not isinstance(record, dict) or not record.get("id"):
            continue
        try:
            if kind == "queue":
                _mirror_queue(settings or {}, record)
            elif kind == "request":
                _mirror_request(settings or {}, record)
            elif kind == "media":
                _mirror_media(settings or {}, record)
            else:
                _mirror_one(settings or {}, kind, record, partial=partial)
            mirrored += 1
        except Exception as error:
            logger.warning("supabase %s write-through failed for %s: %s", kind, record.get("id"), error)
    return {"ok": True, "kind": kind, "count": mirrored}
