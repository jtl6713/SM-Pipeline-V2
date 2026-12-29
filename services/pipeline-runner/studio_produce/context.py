from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any

from render.fields import field, field_str, first_linked_id, linked_ids
from studio_produce.constants import (
    CONTENT_ITEMS_TABLE,
    JOB_FIELD,
    MEDIA_TRANSFER_QUEUE_TABLE,
    PLATFORM_OUTPUTS_TABLE,
    PRODUCTION_REQUESTS_TABLE,
)
from studio_produce.job import parse_job, parse_json

if TYPE_CHECKING:
    from airtable.client import AirtableClient


def load_request(client: AirtableClient, record_id: str) -> dict[str, Any]:
    return client.get_record(PRODUCTION_REQUESTS_TABLE, record_id)


def load_parent(client: AirtableClient, request: dict[str, Any]) -> dict[str, Any] | None:
    parent_id = first_linked_id(field(request, "Promoted_Content_Item"))
    if not parent_id:
        # Some Studio submissions populate the inverse Content Items link
        # before the canonical Promoted_Content_Item link. Only accept an
        # unambiguous parent; never guess among multiple linked contents.
        candidates = linked_ids(field(request, "Content Items"))
        if len(candidates) == 1:
            parent_id = candidates[0]
    if not parent_id:
        return None
    return client.get_record(CONTENT_ITEMS_TABLE, parent_id)


def outputs_formula(request_id: str, parent_id: str | None = None, content_id: str | int | None = None) -> str:
    if content_id not in (None, ""):
        return f'FIND(",{content_id},", "," & ARRAYJOIN({{Content_Item}}) & ",")>0'
    if parent_id:
        return f'FIND("{parent_id}", ARRAYJOIN({{Content_Item}}))'
    return f'FIND("{request_id}", ARRAYJOIN({{Production_Request_Output}}))'


def _parent_output_ids(parent: dict[str, Any] | None) -> list[str]:
    if not parent:
        return []
    return linked_ids(field(parent, "Platform Outputs")) or linked_ids(field(parent, "Platform_Outputs"))



# #4522: do not count or stamp the single retired video artifact after an
# owner-authorized, audited format correction. Unknown extras stay visible.
_CITY_REQUEST = "773aae0c-89eb-443d-b738-19f63a05b3e3"
_CITY_PARENT = "8becb054-6751-40be-ac01-79015a134706"
_CITY_RETIRED = "d9a296c4-38c9-424b-adeb-430d094005c1"
_CITY_SCHEMA = "studio.city-island-format-recovery.1"


def _city_retirement_proof(receipt, proof):
    return (isinstance(receipt, dict) and isinstance(proof, dict)
            and all(receipt.get(k) == proof.get(k) == v for k, v in {
                "schema": _CITY_SCHEMA, "request_id": _CITY_REQUEST,
                "content_id": _CITY_PARENT, "retired_output_id": _CITY_RETIRED,
            }.items()))


def _city_retired_native(row, request, parent):
    return (request.get("id") == _CITY_REQUEST and parent.get("id") == _CITY_PARENT
            and parent.get("production_request_id") == _CITY_REQUEST
            and row.get("id") == _CITY_RETIRED and row.get("airtable_record_id") == "recuY71cqPtUJKH4W"
            and row.get("output_number") == 11908 and row.get("content_item_id") == _CITY_PARENT
            and row.get("content_profile_id") == parent.get("content_profile_id")
            and row.get("platform") == "Instagram" and row.get("studio_output_type") == "Reel"
            and _city_retirement_proof((request.get("publish_status") or {}).get("City_Island_4522_Recovery"),
                                       (row.get("error_messages") or {}).get("Studio_4522_Retirement"))
            and row.get("output_status") == "Skipped" and row.get("do_not_publish") is True
            and row.get("publish_status") == "Not Ready" and row.get("review_status") == "Pending Review"
            and row.get("auto_publish_enabled") is False and row.get("publish_retry_eligible") is False
            and not any(row.get(k) for k in ("scheduled_post_date", "studio_scheduled_at",
                "youtube_scheduled_publish_at", "published_at", "platform_post_url",
                "remotion_job_id", "render_status", "final_file_url", "publish_asset_url"))
            and row.get("platform_publish_response") is None)


def _active_city_outputs(client, request_id, parent, rows):
    if request_id != "recJ0BBYDZLaHt6G0" or (parent or {}).get("id") != "recAXUfUCbt9VWvhp":
        return rows
    if not any(o.get("id") == "recuY71cqPtUJKH4W" for o in rows):
        return rows
    # Verify the exact typed record and its receipt, rather than trusting
    # compatibility-only field aliases. A failed read leaves the extra row.
    from supabase_pipeline import _rest
    try:
        snapshot = _rest(client._settings,
            "production_requests?id=eq." + _CITY_REQUEST
            + "&select=id,publish_status,parent:content_items!content_items_production_request_id_fkey("
            + "id,production_request_id,content_profile_id,outputs:platform_outputs!platform_outputs_content_item_id_fkey("
            + "id,airtable_record_id,output_number,content_item_id,content_profile_id,platform,studio_output_type,"
            + "error_messages,output_status,do_not_publish,publish_status,review_status,auto_publish_enabled,"
            + "publish_retry_eligible,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,"
            + "published_at,platform_post_url,platform_publish_response,remotion_job_id,render_status,final_file_url,publish_asset_url))"
            + "&limit=2", "GET")
        if not isinstance(snapshot, list) or len(snapshot) != 1:
            return rows
        request = snapshot[0]
        parents = request.get("parent")
        if not isinstance(parents, list) or len(parents) != 1:
            return rows
        canonical = parents[0]
        retired = [o for o in canonical.get("outputs", []) if _city_retired_native(o, request, canonical)]
        if len(retired) == 1:
            return [o for o in rows if o.get("id") != "recuY71cqPtUJKH4W"]
    except Exception:
        pass
    return rows


def load_outputs(
    client: AirtableClient,
    request_id: str,
    parent: dict[str, Any] | None = None,
    exact: bool = False,
) -> list[dict[str, Any]]:
    """Return the family; when exact is required, hydrate each member once."""
    if parent is None:
        parent = load_parent(client, client.get_record(PRODUCTION_REQUESTS_TABLE, request_id))
    ids = _parent_output_ids(parent)
    if ids:
        rows = [client.get_record(PLATFORM_OUTPUTS_TABLE, record_id) for record_id in ids]
        rows.sort(key=lambda row: int(field(row, "Output_ID") or 0), reverse=True)
        return _active_city_outputs(client, request_id, parent, rows)
    content_id = field(parent, "Content_ID") if parent else None
    parent_id = (parent or {}).get("id")
    rows = client.list_records(
        PLATFORM_OUTPUTS_TABLE,
        formula=outputs_formula(request_id, parent_id, content_id),
        max_records=50,
        sort_field="Output_ID",
        sort_direction="desc",
        **({"fields": ["Output_ID"]} if exact else {}),
    )
    # The compatibility list projection deliberately omits the full typed
    # render-claim snapshot. The six audited parked stamp jobs need that
    # snapshot for their existing no-prior-attempt gate, just as the linked
    # parent branch above already supplies through single-record reads.
    from studio_produce.parked_stamp_recovery import SCOPE
    scope = SCOPE.get(request_id)
    scoped_exact = (scope and parent_id == scope[1] and len(rows) == 6
            and len({row.get("id") for row in rows}) == 6
            and all(row.get("id") for row in rows)
            and {str(field(row, "Output_ID")) for row in rows} == {str(n) for n in scope[2]})
    if (exact and all(row.get("id") for row in rows)) or scoped_exact:
        rows = [client.get_record(PLATFORM_OUTPUTS_TABLE, row["id"]) for row in rows]
    return _active_city_outputs(client, request_id, parent, rows)


def load_queue_rows(client: AirtableClient, request_id: str) -> list[dict[str, Any]]:
    return client.list_records(
        MEDIA_TRANSFER_QUEUE_TABLE,
        formula=f'{{Production_Request_Record_ID}}="{request_id}"',
        max_records=100,
    )


def load_slides(client: AirtableClient, parent: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not parent:
        return []
    from carousel.parent import load_linked_slides

    return load_linked_slides(client, parent)


def master_assets(request: dict[str, Any]) -> list[dict[str, Any]]:
    parsed = parse_json(field(request, "Studio_Master_Assets_JSON"), [])
    return [item for item in parsed if isinstance(item, dict) and item.get("id")] if isinstance(parsed, list) else []


def expected_photo_count(request: dict[str, Any], assets: list[dict[str, Any]] | None = None) -> int:
    rows = assets if assets is not None else master_assets(request)
    count = len(rows)
    notes = str(field(request, "Production_Notes") or "")
    manual = _note_count(notes, r"ez-manual=(\d+)")
    ai = _note_count(notes, r"ez-ai=(\d+)")
    mode = field_str(request, "Carousel_Image_Mode")
    exact = int(field(request, "Carousel_Slide_Count_Exact") or 0)
    plan = parse_json(field(request, "Studio_Output_Plan_JSON"), {}) or {}
    plan_count = int(plan.get("source_asset_count") or 0)
    # Never use the number of assets that happened to arrive as proof that a
    # larger, explicit Studio request is complete. A partially populated master
    # list must not stamp a one-image movie (Output 3129 defect class).
    # Notes may contain only ez-manual or only ez-ai, not necessarily both.
    requested = manual + ai
    if mode == "Make AI Generated" or count == 0:
        requested = max(requested, exact)
    return max(count, requested, plan_count)


def _note_count(notes: str, pattern: str) -> int:
    import re

    match = re.search(pattern, notes, re.I)
    if not match:
        return 0
    try:
        value = int(match.group(1))
    except (TypeError, ValueError):
        return 0
    return value if value > 0 else 0


def slide_image_url(slide: dict[str, Any]) -> str:
    return (
        field_str(slide, "Final Image URL")
        or field_str(slide, "AI Image URL")
        or field_str(slide, "Current Image URL")
    )


def variant_manifest(request: dict[str, Any]) -> dict[str, Any]:
    parsed = parse_json(field(request, "Studio_Variant_Manifest_JSON"), {}) or {}
    return parsed if isinstance(parsed, dict) else {}


def read_job(request: dict[str, Any]) -> dict[str, Any]:
    return parse_job(field(request, JOB_FIELD))


def write_job(client: AirtableClient, request_id: str, job: dict[str, Any], *,
              expected_request: dict[str, Any] | None = None) -> dict[str, Any]:
    import json
    from studio_produce.selected_photo_identity import needs_selected_photo_acceptance
    if ("selected_photo_identity" in job or
            (expected_request is not None and needs_selected_photo_acceptance(expected_request))):
        from studio_produce.selected_photo_checkpoint import commit_selected_photo_checkpoint
        return commit_selected_photo_checkpoint(client, request_id, expected_request, job)

    return client.update_record(
        PRODUCTION_REQUESTS_TABLE,
        request_id,
        {JOB_FIELD: json.dumps(job)},
    )

def job_write_required(previous: dict[str, Any], desired: dict[str, Any], *, heartbeat_seconds: int = 60) -> bool:
    """Ignore timestamp-only changes until a bounded liveness heartbeat is due."""
    for key in set(previous or {}) | set(desired or {}):
        if key != "updated_at" and (previous or {}).get(key) != (desired or {}).get(key):
            return True
    stamp = str((previous or {}).get("updated_at") or "")
    try:
        last = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
        if last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        return (datetime.now(timezone.utc) - last).total_seconds() >= heartbeat_seconds
    except ValueError:
        return True


def write_job_if_changed(
    client: AirtableClient, request_id: str, previous: dict[str, Any], desired: dict[str, Any],
    *, expected_request: dict[str, Any] | None = None,
) -> bool:
    if not job_write_required(previous, desired):
        return False
    if expected_request is not None:
        write_job(client, request_id, desired, expected_request=expected_request)
    else:
        write_job(client, request_id, desired)
    return True


def requires_committed_fanout(request: dict[str, Any]) -> bool:
    """Submitted and Item4-planned jobs may never infer completion from a subset."""
    plan = parse_json(field(request, "Studio_Output_Plan_JSON"), {}) or {}
    return field_str(request, "Request_Status") == "Submitted" or (
        isinstance(plan, dict) and plan.get("schema_version") == "item4.output-plan.1"
    )


def _retired_ids(outputs: list, plans: list) -> set[str]:
    """Skipped posts whose plan row is no longer enabled: the owner retired them."""
    planned = {p.get("platform_output_id") for p in plans if isinstance(p, dict)}
    return {o.get("airtable_record_id") for o in outputs if isinstance(o, dict)
            and o.get("output_status") == "Skipped" and o.get("id") not in planned
            and o.get("airtable_record_id")}


def committed_fanout_ready(row: dict, parent_id: str, output_ids: list[str],
                           retired: set[str] | None = None) -> bool:
    """Check one native snapshot, not compatibility counters or a job's success flag."""
    if not isinstance(row, dict) or row.get("request_status") != "Promoted":
        return False
    parent = row.get("parent")
    plans = row.get("plans")
    if not isinstance(parent, dict) or not isinstance(plans, list) or not 1 <= len(plans) <= 100:
        return False
    if (not row.get("id") or not parent.get("id") or
            row.get("promoted_content_item_id") != parent["id"] or
            parent.get("production_request_id") != row["id"] or
            parent.get("airtable_record_id") != parent_id or not parent.get("content_profile_id")):
        return False
    outputs = parent.get("outputs")
    if not isinstance(outputs, list):
        return False
    outputs = [o for o in outputs if not isinstance(o, dict) or not _city_retired_native(o, row, parent)]
    # City Island keeps its own exact retirement proof above.
    gone = set() if row["id"] == _CITY_REQUEST else _retired_ids(outputs, plans)
    outputs = [o for o in outputs if not isinstance(o, dict) or o.get("airtable_record_id") not in gone]
    output_ids = [i for i in output_ids if i not in gone]
    if retired is not None:
        retired.update(gone)
    if len(outputs) != len(plans):
        return False
    by_id = {o.get("id"): o for o in outputs if isinstance(o, dict)}
    if len(by_id) != len(outputs) or None in by_id:
        return False
    seen = set()
    record_ids = set()
    for plan in plans:
        if not isinstance(plan, dict) or plan.get("enabled") is not True:
            return False
        oid = plan.get("platform_output_id")
        output = by_id.get(oid)
        if (not output or oid in seen or plan.get("production_request_id") != row["id"] or
                plan.get("content_item_id") != parent["id"] or
                output.get("content_item_id") != parent["id"] or
                output.get("content_profile_id") != parent["content_profile_id"] or
                output.get("platform") != plan.get("platform") or
                output.get("studio_output_type") != plan.get("output_type") or
                not output.get("airtable_record_id")):
            return False
        seen.add(oid)
        record_ids.add(output["airtable_record_id"])
    return len(record_ids) == len(plans) == len(output_ids) and record_ids == set(output_ids)


def read_committed_fanout(client: AirtableClient, request: dict, parent: dict | None,
                          outputs: list[dict], *, rest=None, retired: set[str] | None = None) -> bool:
    """Bounded single PostgREST statement; no render/publish or ownership writes."""
    import re
    request_id = str(request.get("id") or "")
    parent_id = str((parent or {}).get("id") or "")
    if not all(re.fullmatch(r"rec[A-Za-z0-9]{14}", x) for x in (request_id, parent_id)):
        return False
    if field_str(request, "Request_Status") != "Promoted":
        return False
    if rest is None:
        from supabase_pipeline import _rest
        rest = lambda path: _rest(client._settings, path, "GET")
    path = (
        "production_requests?airtable_record_id=eq." + request_id
        + "&select=id,request_status,promoted_content_item_id,publish_status,"
        + "parent:content_items!production_requests_promoted_content_item_id_fkey("
        + "id,airtable_record_id,production_request_id,content_profile_id,"
        + "outputs:platform_outputs!platform_outputs_content_item_id_fkey("
        + "id,airtable_record_id,content_item_id,content_profile_id,platform,studio_output_type,"
        + "output_number,error_messages,output_status,do_not_publish,publish_status,review_status,auto_publish_enabled,"
        + "publish_retry_eligible,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,"
        + "published_at,platform_post_url,platform_publish_response,remotion_job_id,render_status,final_file_url,publish_asset_url)),"
        + "plans:production_request_outputs!production_request_outputs_production_request_id_fkey("
        + "enabled,production_request_id,content_item_id,platform_output_id,platform,output_type)"
        + "&plans.enabled=eq.true&plans.limit=101&parent.outputs.limit=" + ("102" if request_id == "recJ0BBYDZLaHt6G0" else "101") + "&limit=2"
    )
    rows = rest(path)
    return isinstance(rows, list) and len(rows) == 1 and committed_fanout_ready(
        rows[0], parent_id, [str(o.get("id") or "") for o in outputs], retired
    )
