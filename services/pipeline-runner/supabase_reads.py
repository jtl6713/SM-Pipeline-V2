"""Supabase-only runner records. All legacy Airtable read flags are ignored.

Allowlisted formulas/views translate to PostgREST queries. Unsupported
predicates fail explicitly and never use Airtable or fabricated empty lists.
"""

from __future__ import annotations

import logging
from typing import Any
from urllib.parse import quote

from airtable.constants import (
    CAROUSEL_SLIDES_TABLE,
    CONTENT_ITEMS_TABLE,
    CONTENT_PROFILES_TABLE,
    IDEA_BATCHES_TABLE,
    MEDIA_ASSETS_TABLE,
    MEDIA_TRANSFER_QUEUE_TABLE,
    PIPELINE_SETTINGS_TABLE,
    PLATFORM_OUTPUTS_TABLE,
    PRODUCTION_REQUESTS_TABLE,
    SOURCE_CANDIDATES_TABLE,
)
from settings_store import ENGAGEMENT_SETTINGS_TABLE, settings_source
from supabase_formula import attach_formula_filter, formula_to_postgrest_filter
from supabase_views import view_to_postgrest_filter
from supabase_pipeline import (
    CONTENT_PATCH_COLUMNS,
    OUTPUT_JSON_COLUMNS,
    OUTPUT_PATCH_COLUMNS,
    OUTPUT_STORED_COLUMNS,
    media_duration_seconds,
    _rest,
    studio_phase6_write_source,
    studio_write_source,
    supabase_configured,
)

logger = logging.getLogger("pipeline-runner.supabase-reads")

# Rendering Review kept Airtable-shaped JSON records.  The archive is retired,
# so these four durable workflow tables use the same compatibility shape while
# Supabase remains the only read authority.
_REVIEW_TABLES = {
    "tblHX3UdoNszkoquG": "rendering_review_sessions",
    "tblUkZB6SMtf9Ib6I": "rendering_review_jobs",
    "tbl7wPOAE26o2coMU": "rendering_review_attempts",
    "tblalFXUJyYg5PBrz": "rendering_review_plans",
    "tbl5sq9xBrF6bgPph": "native_gallery_jobs",
    "tbl8tuxw838DQiGKo": "rendering_review_messages",
    "tblbnKA0Cb2Mnlg5r": "rendering_review_requirements",
}

# An empty Supabase list for these tables is the answer. Output and Content
# writes already commit to Supabase, and both copies are ahead of the frozen
# Airtable archive, so a zero-row filter must not be read from Airtable again.
FALLBACK_STOPPED_TABLES: frozenset[str] = frozenset({
    PLATFORM_OUTPUTS_TABLE,
    CONTENT_ITEMS_TABLE,
    PRODUCTION_REQUESTS_TABLE,
    MEDIA_ASSETS_TABLE,
    MEDIA_TRANSFER_QUEUE_TABLE,
    PIPELINE_SETTINGS_TABLE,
    ENGAGEMENT_SETTINGS_TABLE,
    CONTENT_PROFILES_TABLE,
    CAROUSEL_SLIDES_TABLE,
    SOURCE_CANDIDATES_TABLE,
    IDEA_BATCHES_TABLE,
    *_REVIEW_TABLES.keys(),
})

# Legacy R4 expects these Airtable-named fields. Render package details are
# authoritative typed columns in Supabase; old error_messages copies are often
# missing or stale. Read them without widening the generic write mapper.
_OUTPUT_FIELDS = {
    **OUTPUT_PATCH_COLUMNS,
    "Do_Not_Publish": "do_not_publish",
    "Output_Filename": "output_filename",
    "Render_Total_Frames": "render_total_frames",
    "Publish_Hold_Reason": "publish_hold_reason",
    "Publish_Hold_Source": "publish_hold_source",
}
_CONTENT_FIELDS = dict(CONTENT_PATCH_COLUMNS)
_REQUEST_FIELDS = {
    "Production_Request_ID": "production_request_id",
    "Request_Status": "request_status",
    "Requested_Title": "requested_title",
    "Production_Notes": "production_notes",
    "Studio_Master_Asset_Status": "master_asset_status",
    "Studio_Variant_Status": "variant_status",
    "Studio_Output_Plan_Status": "output_plan_status",
    # The Worker and runner commit these as typed JSONB. If omitted from the
    # projection, the runner rereads an empty job, generates a fresh spj-* ID,
    # and loops through production while discarding the source/variant plan.
    "Studio_Master_Assets_JSON": "master_assets",
    "Studio_Output_Plan_JSON": "output_plan",
    "Studio_Variant_Manifest_JSON": "variant_manifest",
    "Studio_Production_Job_JSON": "production_job",
}
_MEDIA_FIELDS = {
    "Asset Name": "asset_name",
    "Media_Class": "media_class",
    "Asset_Role": "asset_role",
    "Asset_Status": "asset_status",
    "Active": "active",
    "Do_Not_Use": "do_not_use",
    "Studio_Favorite": "studio_favorite",
    "Google Drive File ID": "google_drive_file_id",
    "Google Drive URL": "google_drive_url",
    "MIME_Type": "mime_type",
    "File_Extension": "file_extension",
    "File_Size_Bytes": "file_size_bytes",
}


def runner_table_read_source(settings: dict | None, table_id: str) -> str:
    """Only Supabase is a valid runner read authority.

    Ignore STUDIO_RUNNER_*_READ_SOURCE and legacy write toggles. A missing
    credential or unsupported table is unavailable, never an Airtable fallback.
    """
    if not supabase_configured(settings):
        return "unavailable"
    return "supabase" if table_id in FALLBACK_STOPPED_TABLES else "unavailable"

def _columns_for(table_id: str) -> dict[str, str]:
    if table_id == PLATFORM_OUTPUTS_TABLE:
        return _OUTPUT_FIELDS
    if table_id == CONTENT_ITEMS_TABLE:
        return _CONTENT_FIELDS
    if table_id == PRODUCTION_REQUESTS_TABLE:
        return _REQUEST_FIELDS
    if table_id == MEDIA_ASSETS_TABLE:
        return _MEDIA_FIELDS
    return {}


def _supabase_table(table_id: str) -> str:
    if table_id in _REVIEW_TABLES:
        return _REVIEW_TABLES[table_id]
    if table_id == PLATFORM_OUTPUTS_TABLE:
        return "platform_outputs"
    if table_id == CONTENT_ITEMS_TABLE:
        return "content_items"
    if table_id == PRODUCTION_REQUESTS_TABLE:
        return "production_requests"
    if table_id == MEDIA_ASSETS_TABLE:
        return "media_assets"
    if table_id == MEDIA_TRANSFER_QUEUE_TABLE:
        return "studio_media_transfer_queue"
    if table_id == CAROUSEL_SLIDES_TABLE:
        return "carousel_slides"
    if table_id == SOURCE_CANDIDATES_TABLE:
        return "idea_candidates"
    if table_id == IDEA_BATCHES_TABLE:
        return "idea_batches"
    if table_id == CONTENT_PROFILES_TABLE:
        return "content_profiles"
    return ""


def _shaped(row: dict, columns: dict[str, str], requested: list[str] | None) -> dict | None:
    record_id = str(row.get("airtable_record_id") or "").strip()
    if not record_id:
        return None
    wanted = set(requested) if requested else None
    fields: dict[str, Any] = {}
    for airtable_key, column in columns.items():
        if wanted is not None and airtable_key not in wanted:
            continue
        if column not in row or row.get(column) is None:
            continue
        value = row.get(column)
        if airtable_key == "Do_Not_Publish":
            value = bool(value)
        fields[airtable_key] = value
    return {"id": record_id, "fields": fields}



# I1 title originality requires the *complete* 365-day candidate + content
# history. The legacy REGEX_MATCH/CREATED_TIME formula cannot be translated by
# the general PostgREST formula mapper. A partial first page is NOT evidence
# that a title is unique. This narrow, exact-shape adapter scans all canonical
# rows with keyset-stable ascending pagination, then applies the same
# normalized-prefix test as the legacy formula.
def _i1_title_formula_prefix(table_id: str, formula: str | None) -> tuple[str, str] | None:
    import re

    if table_id == SOURCE_CANDIDATES_TABLE:
        field, test_clause = "Candidate_Title", "{Test_Run_ID}=BLANK(),"
    elif table_id == CONTENT_ITEMS_TABLE:
        field, test_clause = "Content_Title", ""
    else:
        return None
    lead = (
        f'AND({test_clause}IS_AFTER(CREATED_TIME(),DATEADD(TODAY(),-365,"days")),'
        f'REGEX_MATCH(REGEX_REPLACE(LOWER({{{field}}}&""),"[^a-z0-9]",""),"^'
    )
    expression = str(formula or "").strip()
    if not expression.startswith(lead) or not expression.endswith('"))'):
        return None
    prefix = expression[len(lead):-3]
    if not re.fullmatch(r"[a-z0-9]{1,8}", prefix):
        return None
    return field, prefix


def _i1_title_page_scan(
    settings: dict, table: str, column: str, cutoff: str, *,
    since_updated: str | None = None,
    exclude_test_runs: bool = False,
) -> list[dict]:
    """Return every matching row, or raise. Never truncate a uniqueness scan."""
    page_size = 500
    max_pages = 100  # Fail closed rather than treating an excessive scan as complete.
    rows: list[dict] = []
    for page in range(max_pages):
        params = (
            f"{table}?select=airtable_record_id,{column}"
            f"&created_at=gte.{quote(cutoff, safe=':-T')}"
        )
        if since_updated:
            params += f"&updated_at=gte.{quote(since_updated, safe=':-T')}"
        if exclude_test_runs:
            # Airtable BLANK matches null/missing and empty Test_Run_ID.
            params += "&or=(payload->>Test_Run_ID.is.null,payload->>Test_Run_ID.eq.)"
        # created_at is immutable; updated_at allows a bounded fresh delta.
        sort = "updated_at" if since_updated else "created_at"
        params += (
            f"&order={sort}.asc,airtable_record_id.asc"
            f"&limit={page_size}&offset={page * page_size}"
        )
        try:
            payload = _rest(settings, params, "GET")
        except Exception as error:
            raise RuntimeError(
                f"Incomplete canonical Supabase I1 title history ({table} page {page}); "
                "refusing duplicate-risk generation"
            ) from error
        if not isinstance(payload, list) or len(payload) > page_size or any(
            not isinstance(row, dict)
            or not isinstance(row.get("airtable_record_id"), str)
            or not isinstance(row.get(column), str)
            for row in payload
        ):
            raise RuntimeError(
                f"Invalid canonical Supabase I1 title history ({table} page {page}); "
                "refusing duplicate-risk generation"
            )
        rows.extend(payload)
        if len(payload) < page_size:
            return rows
    raise RuntimeError(
        f"Canonical Supabase I1 title history exceeded {max_pages * page_size} "
        f"rows for {table}; refusing duplicate-risk generation"
    )


def try_list_i1_title_history(
    settings: dict | None, table_id: str, formula: str | None, *,
    max_records: int, fields: list[str] | None,
    cache: dict | None = None,
) -> list[dict] | None:
    """Exact I1 history formula, complete paginated Supabase read, no archive.

    The per-client cache is a snapshot only: each subsequent query rereads
    rows created or edited since the snapshot began, so new titles from another
    profile cannot be silently missed during a long generation run.
    """
    from datetime import datetime, timedelta, timezone
    import re

    match = _i1_title_formula_prefix(table_id, formula)
    if not match:
        return None
    field, prefix = match
    if fields != [field] or max_records != 1001:
        return None
    if runner_table_read_source(settings, table_id) != "supabase":
        raise RuntimeError("Canonical Supabase I1 title history unavailable; no Airtable fallback")
    table = _supabase_table(table_id)
    column = "candidate_title" if table_id == SOURCE_CANDIDATES_TABLE else "content_title"
    # Conservatively include an extra day for Airtable TODAY() timezone edges.
    started = datetime.now(timezone.utc)
    cutoff = (started.date() - timedelta(days=366)).isoformat() + "T00:00:00Z"
    key = (table_id, cutoff)
    entry = cache.get(key) if cache is not None else None
    if entry is None:
        history = _i1_title_page_scan(
            settings or {}, table, column, cutoff,
            exclude_test_runs=(table_id == SOURCE_CANDIDATES_TABLE),
        )
        if cache is not None:
            cache[key] = (started, history)
    else:
        snapshot_started, history = entry
        # Fresh delta includes new rows and renamed titles; never reuse the
        # cached snapshot alone to assert uniqueness across concurrent runs.
        delta_start = (snapshot_started - timedelta(seconds=2)).isoformat()
        recent = _i1_title_page_scan(
            settings or {}, table, column, cutoff,
            since_updated=delta_start,
            exclude_test_runs=(table_id == SOURCE_CANDIDATES_TABLE),
        )
        combined = {row["airtable_record_id"]: row for row in history}
        combined.update({row["airtable_record_id"]: row for row in recent})
        history = list(combined.values())
    matches = []
    for row in history:
        raw = re.sub(r"[^a-z0-9]", "", row[column].lower())
        if raw.startswith(prefix):
            matches.append({"id": row["airtable_record_id"], "fields": {field: row[column]}})
            if len(matches) >= max_records:
                break
    return matches


def try_list_supabase_records(
    settings: dict | None,
    table_id: str,
    *,
    formula: str | None = None,
    view: str | None = None,
    max_records: int = 10,
    fields: list[str] | None = None,
    sort_field: str | None = None,
    sort_direction: str = "asc",
) -> list[dict] | None:
    """Supabase-shaped compatibility rows, or None for unsupported queries."""
    from airtable.constants import MEDIA_TRANSFER_QUEUE_TABLE
    from queue_reads import try_list_queue_records
    from settings_store import list_settings

    if table_id == MEDIA_TRANSFER_QUEUE_TABLE and not view:
        return try_list_queue_records(settings, formula=formula, max_records=max_records)
    try:
        stored_settings = list_settings(settings, table_id, formula, max_records)
    except Exception as error:
        logger.warning("supabase settings read failed for %s; no Airtable fallback: %s", table_id, error)
        stored_settings = None
    if stored_settings is not None:
        return stored_settings
    if runner_table_read_source(settings, table_id) != "supabase":
        return None
    if table_id in _REVIEW_TABLES:
        # The ledger is Supabase-only and may contain thousands of archived
        # attempts. Never ignore a caller's Job_ID, Retry_Count, lease fence,
        # or output predicate while taking the first ten rows: that can hide
        # valid work or incorrectly present attempted work as queue candidates.
        # Unrecognized Airtable formulas fail closed, with no archive fallback.
        if view or sort_field:
            return None
        query_filter = None
        if formula:
            query_filter = formula_to_postgrest_filter(table_id, formula)
            if query_filter is None:
                return None
        limit = max(1, min(int(max_records or 10), 100))
        table = _supabase_table(table_id)
        path = (
            f"{table}?select=airtable_record_id,fields,created_at"
            f"&order=created_at.asc&limit={limit}"
        )
        path = attach_formula_filter(path, query_filter)
        try:
            payload = _rest(settings or {}, path, "GET")
        except Exception as error:
            logger.warning("supabase review queue read failed for %s: %s", table_id, error)
            return None
        records = [
            shaped for row in (payload if isinstance(payload, list) else [])
            if isinstance(row, dict) and (shaped := _record_from_row(row, table_id))
        ]
        if fields:
            records = [
                {"id": row["id"], "createdTime": row.get("createdTime"),
                 "fields": {key: value for key, value in row["fields"].items() if key in fields}}
                for row in records
            ]
        return records
    # Unknown views and views that use an Airtable formula field stay on Airtable.
    # A snapshotted view filter is combined with an allowlisted formula.
    # Carousel slide lists already encode readiness in the formula (PO_Output_ID
    # FIND + status predicates). Orch Ready/retry formulas encode platform and
    # lock gates the same way. An unknown Airtable view name must not force
    # Airtable when that formula translates.
    view_filter = ""
    if view:
        view_filter = view_to_postgrest_filter(table_id, view)
        if view_filter is None:
            if table_id in {CAROUSEL_SLIDES_TABLE, PLATFORM_OUTPUTS_TABLE} and formula:
                view_filter = ""
            else:
                # Unsupported view is not evidence of a zero-row result.
                return None
    formula_filter = None
    if formula:
        formula_filter = formula_to_postgrest_filter(table_id, formula)
        if formula_filter is None:
            # Unsupported formula must not be misreported as an empty query.
            return None
    if view_filter and formula_filter:
        from supabase_formula import _join_filters

        formula_filter = _join_filters("and", [view_filter, formula_filter])
        if formula_filter is None:
            return None
    elif view_filter:
        formula_filter = view_filter
    table = _supabase_table(table_id)
    if not table:
        return None
    columns = _columns_for(table_id)
    # Carousel/idea/profile lists shape from payload bags; typed-column maps may be empty.
    if not columns and table_id not in {
        CAROUSEL_SLIDES_TABLE, SOURCE_CANDIDATES_TABLE, CONTENT_PROFILES_TABLE, IDEA_BATCHES_TABLE,
    }:
        return None
    # Only these audited orchestrator shapes can bypass full receipt hydration.
    # The selected stage still reads its own authoritative exact record.
    output_dispatch_only = table_id == PLATFORM_OUTPUTS_TABLE and fields == [
        "Output_ID", "Test_Run_ID", "Replace_Transaction_ID", "Replace_Fingerprint",
    ]
    output_promote_only = table_id == PLATFORM_OUTPUTS_TABLE and fields == ["Output_ID", "Output_Notes"]
    output_sibling_display_only = (
        table_id == PLATFORM_OUTPUTS_TABLE
        and tuple(fields or ()) == _TTD_SIBLING_DISPLAY_FIELDS
    )
    if fields and columns and any(name not in columns for name in fields) and not (
        output_dispatch_only or output_promote_only or output_sibling_display_only
        or (table_id == PLATFORM_OUTPUTS_TABLE and tuple(fields or ()) == R5_DISCOVERY_FIELDS)
    ):
        return None
    order_column = "airtable_record_id"
    if sort_field:
        order_column = columns.get(sort_field) or ""
        if not order_column and table_id == MEDIA_ASSETS_TABLE and sort_field == "Intake_Date":
            order_column = "metadata->>intake_date"
        if not order_column:
            return None
    direction = "desc" if str(sort_direction or "").lower() == "desc" else "asc"
    limit = max(1, min(int(max_records or 10), 100))
    # The exact-family preflight lists identities before fetching each full
    # canonical receipt. Never transfer all JSON twice or drop the legacy
    # Output_ID fallback on rows with a null typed number.
    output_identity_only = table_id == PLATFORM_OUTPUTS_TABLE and fields == ["Output_ID"]
    select = (
        "airtable_record_id,output_number,compat_output_id:error_messages->Output_ID"
        if output_identity_only or output_dispatch_only or output_promote_only else _list_select(table_id)
    )
    if output_dispatch_only:
        select += (",test_run_id,compat_test_run_id:error_messages->Test_Run_ID,"
                   "compat_replace_transaction_id:error_messages->Replace_Transaction_ID,"
                   "compat_replace_fingerprint:error_messages->Replace_Fingerprint")
    elif output_promote_only:
        select += ",compat_output_notes:error_messages->Output_Notes"
    # Explicit small field lists must constrain the wire projection, not just
    # filter the result after downloading entire receipt bags and joins.
    # Retain the older three proof-specific shapes unchanged.
    field_projection = None
    if not (output_identity_only or output_dispatch_only or output_promote_only):
        field_projection = _explicit_field_projection(table_id, fields)
        if field_projection:
            select = field_projection[0]
    if "->>" in order_column:
        order_clause = f"{order_column}.{direction}.nullslast"
    else:
        order_clause = f"{quote(order_column, safe='')}." + direction
    path = (
        f"{table}?select={quote(select, safe='(),*')}"
        f"&order={order_clause}&limit={limit}"
    )
    path = attach_formula_filter(path, formula_filter)
    try:
        payload = _rest(settings or {}, path, "GET")
    except Exception as error:
        logger.warning("supabase runner read failed for %s; using Airtable: %s", table_id, error)
        return None
    stopped = table_id in FALLBACK_STOPPED_TABLES
    if field_projection and not isinstance(payload, list):
        return None
    if not isinstance(payload, list) or not payload:
        return [] if stopped else None
    records = []
    for row in payload:
        if not isinstance(row, dict):
            return None
        if output_identity_only or output_dispatch_only or output_promote_only:
            shaped = _shaped(row, {"Output_ID": "output_number", "Test_Run_ID": "test_run_id"}, fields)
            aliases = {
                "Output_ID": "compat_output_id",
                "Test_Run_ID": "compat_test_run_id",
                "Replace_Transaction_ID": "compat_replace_transaction_id",
                "Replace_Fingerprint": "compat_replace_fingerprint",
                "Output_Notes": "compat_output_notes",
            }
            if shaped:
                for name in fields or []:
                    value = row.get(aliases[name])
                    if name not in shaped["fields"] and value is not None:
                        shaped["fields"][name] = value
        elif field_projection:
            # An incomplete response is unavailable, never an empty match
            # or permission to retry with a full payload.
            if any(key not in row for key in field_projection[2]):
                return None
            # R5 checks both receipt envelopes and scoped authority before the
            # existing exact read; typed JSON wins over its legacy bag copy.
            projection_columns = ({**columns, **OUTPUT_JSON_COLUMNS}
                                  if table_id == PLATFORM_OUTPUTS_TABLE and tuple(fields or ()) == R5_DISCOVERY_FIELDS
                                  else columns)
            shaped = _shape_explicit_fields(row, projection_columns, field_projection[1])
        else:
            shaped = _record_from_row(row, table_id)
        # Unmarked rows are still valid when Supabase is the runner read
        # source. Skipping them forced Airtable fallback and hid Worker lean
        # stamps (TikTok_Draft_Publish_ID) after the archive freeze.
        # A table in FALLBACK_STOPPED_TABLES returns shaped rows only.
        if not shaped:
            continue
        if fields:
            shaped = {
                "id": shaped["id"],
                "fields": {key: value for key, value in shaped["fields"].items() if key in fields},
            }
        records.append(shaped)
    if not records:
        return [] if stopped else None
    return records[:limit]


# PostgREST has two FKs between content_items and production_requests
# (content_items.production_request_id and production_requests.promoted_content_item_id).
# An unqualified production_requests(...) embed returns HTTP 300 PGRST201; requests
# treats 300 as ok, try_get sees a dict payload, and every Platform Output GET
# becomes a false SupabaseRecordMiss (AP1C/AP2C 422 for live tips).
_CONTENT_ITEM_REQUEST_EMBED = (
    "content_items(airtable_record_id,content_title,production_request_id,"
    "content_profile_id,production_requests!content_items_production_request_id_fkey("
    "id,production_notes,selected_photo_identity:production_job->selected_photo_identity))"
)


# Maps exactly the compatibility bags used by _record_from_row. The output
# management projection only excludes historical audit/preflight keys, none
# of which are in _OUTPUT_FIELDS; individual mapped-key reads preserve its
# typed-first/legacy-fallback semantics without transferring the full bag.
_EXPLICIT_FIELD_BAGS = {
    PLATFORM_OUTPUTS_TABLE: "error_messages",
    CONTENT_ITEMS_TABLE: "extras",
    PRODUCTION_REQUESTS_TABLE: "publish_status",
    MEDIA_ASSETS_TABLE: "metadata",
}
# These two output values may be derived from additional data in the full
# shaper. Keep their existing complete read until a dependency-specific
# projection is audited. Linked/synthetic/unmapped fields likewise stay on
# their existing path, and exact get_record/transaction reads never use this.
_OUTPUT_PROJECTION_EXCLUDED = frozenset({"Output_Title", "FB_Resolved_Publish_Mode"})

# Initial R5 polling candidate only: neither status polling nor finalization
# can proceed until the existing full exact authority read succeeds.
R5_DISCOVERY_FIELDS = (
    "Output_ID", "Remotion_Job_ID", "Remotion_Status_URL",
    "Selected_Assets_JSON", "Remotion_Props_JSON", "Studio_Scoped_Mix_4324",
)
_R5_EXACT_DISCOVERY_FIELDS = (*R5_DISCOVERY_FIELDS, "Test_Run_ID")

# TTD3 finished-video email only: status labels, schedule and permalink.
# Recommended_Publication_At is a legacy bag key, not a typed output column.
# Do not generalize arbitrary bag-only projections into operational reads.
_TTD_SIBLING_DISPLAY_FIELDS = (
    "Platform", "Studio_Output_Type", "Format", "Platform_Output_Type",
    "Platform_Post_URL", "Publish_Status", "Scheduled_Post_Date",
    "Recommended_Publication_At", "Output_Status",
)


def _explicit_field_projection(
    table_id: str, fields: list[str] | None,
) -> tuple[str, list[tuple[str, str, str | None]], set[str]] | None:
    """Build a bounded typed + legacy JSON-key SELECT for explicit flat fields.

    JSON (not text) arrows preserve booleans, numbers, arrays and objects.
    Only known server-side mappings are allowed; no caller-supplied SQL/path.
    A null typed value retains the legacy key exactly as full shaping does.
    """
    bag = _EXPLICIT_FIELD_BAGS.get(table_id)
    columns = _columns_for(table_id)
    sibling_display = (
        table_id == PLATFORM_OUTPUTS_TABLE
        and tuple(fields or ()) == _TTD_SIBLING_DISPLAY_FIELDS
    )
    r5_discovery = table_id == PLATFORM_OUTPUTS_TABLE and tuple(fields or ()) in (
        R5_DISCOVERY_FIELDS, _R5_EXACT_DISCOVERY_FIELDS,
    )
    if not bag or not fields or len(fields) > 12 or any(
        name not in columns and not (sibling_display and name == "Recommended_Publication_At")
        and not r5_discovery
        for name in fields
    ):
        return None
    if table_id == PLATFORM_OUTPUTS_TABLE and _OUTPUT_PROJECTION_EXCLUDED.intersection(fields):
        return None
    selected = ["airtable_record_id"]
    required = {"airtable_record_id"}
    aliases: list[tuple[str, str, str | None]] = []
    for index, name in enumerate(dict.fromkeys(fields)):
        column = columns.get(name)
        if r5_discovery:
            column = OUTPUT_JSON_COLUMNS.get(name, column)
        if column is not None and column not in required:
            selected.append(column)
            required.add(column)
        alias = f"compat_explicit_{index}"
        # The known Media Asset mappings contain spaces; PostgREST's quoted
        # JSON path names preserve those exact legacy keys.
        key = f'"{name}"' if " " in name else name
        selected.append(f"{alias}:{bag}->{key}")
        required.add(alias)
        secondary = None
        if table_id == MEDIA_ASSETS_TABLE and name == "Google Drive URL":
            # The full media shaper additionally supports this lower-case key.
            secondary = f"{alias}_secondary"
            selected.append(f"{secondary}:metadata->google_drive_url")
            required.add(secondary)
        aliases.append((name, alias, secondary))
    return ",".join(selected), aliases, required


def _shape_explicit_fields(
    row: dict, columns: dict[str, str], aliases: list[tuple[str, str, str | None]],
) -> dict | None:
    shaped = _shaped(row, columns, [name for name, _, _ in aliases])
    if not shaped:
        return None
    values = shaped["fields"]
    for name, alias, secondary in aliases:
        if name in values:
            continue  # Non-null typed value wins, including False/0/"".
        value = row[alias]
        if value is not None:
            values[name] = value
        elif secondary and row[secondary]:
            values[name] = row[secondary]
    return shaped


def _list_select(table_id: str) -> str:
    if table_id in _REVIEW_TABLES:
        return "airtable_record_id,fields,created_at"
    columns = _columns_for(table_id)
    base = ",".join(["airtable_record_id", *dict.fromkeys(columns.values())])
    if table_id == PLATFORM_OUTPUTS_TABLE:
        blobs = ",".join(OUTPUT_JSON_COLUMNS.values())
        return (
            f"{base},content_profile_id,error_messages:studio_management_scan_error_messages,{blobs},"
            f"{_CONTENT_ITEM_REQUEST_EMBED},content_profiles(airtable_record_id)"
        )
    if table_id == CONTENT_ITEMS_TABLE:
        return f"{base},extras,content_profiles(airtable_record_id)"
    if table_id == PRODUCTION_REQUESTS_TABLE:
        return f"{base},publish_status"
    if table_id == MEDIA_ASSETS_TABLE:
        return f"{base},metadata"
    if table_id == CAROUSEL_SLIDES_TABLE:
        # Typed columns + jsonb bag. There is no `payload` column on carousel_slides.
        return (
            "airtable_record_id,current_order,deleted_from_carousel,"
            "ig_child_container_id,voiceover,creative_directives,fields"
        )
    if table_id == SOURCE_CANDIDATES_TABLE:
        return "airtable_record_id,candidate_title,idea_summary,status,payload"
    if table_id == IDEA_BATCHES_TABLE:
        return "airtable_record_id,batch_id,status,requested_count,generated_count,quality,content_profile_airtable_id,fields,requested_at,completed_at,created_at"
    if table_id == CONTENT_PROFILES_TABLE:
        return "airtable_record_id,profile_name,brand_name,market_name,active,platform_setup"
    return base


def _overlay_bag(fields: dict[str, Any], bag: dict, *, typed_keys: set[str] | None = None) -> None:
    """Copy bag keys into fields. Typed SoR columns must not be overwritten.

    Partial Output patches write TikTok_Draft_Status (etc.) to typed columns
    while _pack excludes them from the bag merge, so a stale bag value can
    linger. Overlay used to apply bag last and TTD2 then saw
    Ready for Delivery over live Processing (Vizcaya 4988 / SoHo 5031).
    """
    reserved = typed_keys or set()
    for key, value in bag.items():
        if not key or str(key).startswith("_") or value is None:
            continue
        if key in reserved and key in fields:
            continue
        fields[key] = value


def _linked(row: dict, key: str) -> str:
    value = row.get(key)
    if isinstance(value, dict):
        return str(value.get("airtable_record_id") or "").strip()
    return ""


def _record_from_row(row: dict, table_id: str) -> dict | None:
    if table_id in _REVIEW_TABLES:
        record_id = str(row.get("airtable_record_id") or "").strip()
        fields = row.get("fields") if isinstance(row.get("fields"), dict) else None
        if not record_id or fields is None:
            return None
        shaped = {"id": record_id, "fields": dict(fields)}
        if row.get("created_at"):
            shaped["createdTime"] = row.get("created_at")
        return shaped
    if table_id == PLATFORM_OUTPUTS_TABLE:
        bag = row.get("error_messages") if isinstance(row.get("error_messages"), dict) else {}
        columns = _OUTPUT_FIELDS
    elif table_id == CONTENT_ITEMS_TABLE:
        bag = row.get("extras") if isinstance(row.get("extras"), dict) else {}
        columns = _CONTENT_FIELDS
    elif table_id == PRODUCTION_REQUESTS_TABLE:
        bag = row.get("publish_status") if isinstance(row.get("publish_status"), dict) else {}
        columns = _REQUEST_FIELDS
    elif table_id == MEDIA_ASSETS_TABLE:
        bag = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
        columns = _MEDIA_FIELDS
    elif table_id == MEDIA_TRANSFER_QUEUE_TABLE:
        # Read ONE queue row with the same authoritative densifier as its
        # list query. A transfer in Supabase could be listed successfully but
        # get_record failed before the crop/preview step and blocked ITEM4.
        from queue_reads import _shape as shape_transfer_row

        return shape_transfer_row(row)
    elif table_id == CAROUSEL_SLIDES_TABLE:
        bag = row.get("fields") if isinstance(row.get("fields"), dict) else {}
        columns = {}
    elif table_id == SOURCE_CANDIDATES_TABLE:
        bag = row.get("payload") if isinstance(row.get("payload"), dict) else {}
        columns = {
            "Candidate_Title": "candidate_title",
            "Idea_Summary": "idea_summary",
            "Candidate_Status": "status",
        }
    elif table_id == IDEA_BATCHES_TABLE:
        bag = row.get("fields") if isinstance(row.get("fields"), dict) else {}
        columns = {
            "Batch_ID": "batch_id",
            "Status": "status",
            "Requested_Count": "requested_count",
            "Generated_Count": "generated_count",
            "Quality": "quality",
        }
    elif table_id == CONTENT_PROFILES_TABLE:
        bag = row.get("platform_setup") if isinstance(row.get("platform_setup"), dict) else {}
        columns = {
            "Profile_Name": "profile_name",
            "Brand_Name": "brand_name",
            "Market_Name": "market_name",
            "Active": "active",
        }
    else:
        return None
    # Full densify still stamps _runner_record_projection=v1. Rejecting
    # unmarked rows forced Airtable fallback; with runner output reads on
    # Supabase and Airtable archive writes frozen, that hid lean Worker
    # stamps (TikTok_Draft_Publish_ID only) and TTD2 never saw publish_id.
    # Bag first, then typed columns win — same order as Worker
    # airtableShapedOutputFromSupabase.
    record_id = str(row.get("airtable_record_id") or "").strip()
    if not record_id:
        return None
    fields: dict[str, Any] = {}
    _overlay_bag(fields, bag, typed_keys=set(columns))
    shaped = _shaped(row, columns, None) if columns else {"id": record_id, "fields": {}}
    if not shaped:
        return None
    fields.update(shaped["fields"])
    shaped = {"id": record_id, "fields": fields}
    if table_id == PLATFORM_OUTPUTS_TABLE:
        # TikTok TTD1 and YouTube YT0 require an output title. Factory
        # outputs may have a blank typed output_title even when the exact
        # linked authoritative Content Item has its approved title. Derive
        # the read-side title from the Supabase FK join only. Never override
        # a nonblank output title, change the write authority, or infer from
        # unrelated sibling outputs.
        if (
            str(shaped["fields"].get("Platform") or "").strip().casefold() in {"tiktok", "youtube"}
            and not str(shaped["fields"].get("Output_Title") or "").strip()
        ):
            parent = row.get("content_items")
            parent_title = (
                str(parent.get("content_title") or "").strip()
                if isinstance(parent, dict) else ""
            )
            if parent_title:
                shaped["fields"]["Output_Title"] = parent_title
        for airtable_key, column in OUTPUT_JSON_COLUMNS.items():
            if row.get(column) is not None:
                shaped["fields"][airtable_key] = row.get(column)
        content_id = _linked(row, "content_items")
        profile_id = _linked(row, "content_profiles")
        if content_id:
            shaped["fields"]["Content_Item"] = [content_id]
        if profile_id:
            shaped["fields"]["Content_Profile"] = [profile_id]
        # Detect versioned authority independently of mutable output receipts.
        # Use the existing typed parent FK join, not a second per-output query.
        from studio_produce.selected_photo_render import source_receipt, render_receipt
        parent = row.get("content_items")
        parent = parent if isinstance(parent, dict) else {}
        request_uuid = parent.get("production_request_id")
        linked_request = parent.get("production_requests")
        linked_request = linked_request if isinstance(linked_request, dict) else {}
        if request_uuid or source_receipt(shaped) is not None or render_receipt(shaped) is not None:
            verified = bool(request_uuid and linked_request.get("id") == request_uuid)
            marked = any(line.strip().startswith("[selected-vo-revision.1]")
                         for line in str(linked_request.get("production_notes") or "").splitlines())
            shaped["_selected_photo_lineage"] = {
                "request_uuid": request_uuid,
                "parent_profile": parent.get("content_profile_id"),
                "output_profile": row.get("content_profile_id"),
                "canonical_authority_verified": verified,
                "canonical_versioned": marked or linked_request.get("selected_photo_identity") is not None,
            }
        from publish_queue import apply_publish_queue_fields

        apply_publish_queue_fields(shaped["fields"])
    elif table_id == CONTENT_ITEMS_TABLE:
        profile_id = _linked(row, "content_profiles")
        if profile_id:
            shaped["fields"]["Content_Profile"] = [profile_id]
    elif table_id == MEDIA_ASSETS_TABLE:
        # Library densify lives in metadata (no content_profile_id FK column).
        # A3 requires Content_Profile; without this map every classify skips.
        meta = bag if isinstance(bag, dict) else {}
        # The generic metadata overlay has snake_case names; expose the
        # canonical compatibility field only when the source receipt matches.
        shaped["fields"].pop("Duration_Seconds", None)
        duration = media_duration_seconds(row)
        if duration is not None:
            shaped["fields"]["Duration_Seconds"] = duration
        profile_id = str(meta.get("content_profile_airtable_id") or "").strip()
        if profile_id.startswith("rec") and "Content_Profile" not in shaped["fields"]:
            shaped["fields"]["Content_Profile"] = [profile_id]
        if meta.get("rights_status") is not None and "Rights_Status" not in shaped["fields"]:
            shaped["fields"]["Rights_Status"] = meta.get("rights_status")
        if meta.get("asset_description") is not None and "Asset_Description" not in shaped["fields"]:
            shaped["fields"]["Asset_Description"] = meta.get("asset_description")
        if meta.get("studio_transfer_id") and "Studio_Transfer_ID" not in shaped["fields"]:
            shaped["fields"]["Studio_Transfer_ID"] = meta.get("studio_transfer_id")
        for key, metadata_key in (("Artifact_Lifecycle", "artifact_lifecycle_v1"), ("A3_Frame_Provenance", "a3_frame_provenance_v1")):
            if isinstance(meta.get(metadata_key), dict):
                shaped["fields"][key] = meta[metadata_key]
        if meta.get("google_drive_url") and "Google Drive URL" not in shaped["fields"]:
            shaped["fields"]["Google Drive URL"] = meta.get("google_drive_url")
        if meta.get("classification_status") is not None and "Classification_Status" not in shaped["fields"]:
            shaped["fields"]["Classification_Status"] = meta.get("classification_status")
        if isinstance(meta.get("classification_reconciliation_audit"), dict):
            shaped["fields"]["Classification_Reconciliation_Audit"] = meta["classification_reconciliation_audit"]
        if meta.get("classification_recovery_attempt") is not None:
            shaped["fields"]["Classification_Recovery_Attempt"] = meta["classification_recovery_attempt"]
        if meta.get("classification_execution_state") is not None:
            shaped["fields"]["Classification_Execution_State"] = meta["classification_execution_state"]
        if meta.get("drive_access_status") is not None and "Drive_Access_Status" not in shaped["fields"]:
            shaped["fields"]["Drive_Access_Status"] = meta.get("drive_access_status")
        if meta.get("raw_source_eligibility") is not None and "Raw_Source_Eligibility" not in shaped["fields"]:
            shaped["fields"]["Raw_Source_Eligibility"] = meta.get("raw_source_eligibility")
        if meta.get("exclusion_reasons") is not None and "Exclusion_Reasons" not in shaped["fields"]:
            shaped["fields"]["Exclusion_Reasons"] = meta.get("exclusion_reasons")
        if meta.get("potential_match_notes") is not None and "Potential_Match_Notes" not in shaped["fields"]:
            shaped["fields"]["Potential_Match_Notes"] = meta.get("potential_match_notes")
        if isinstance(meta.get("existing_overlay_override"), dict):
            shaped["fields"]["Existing_Overlay_Override"] = meta["existing_overlay_override"]
        if meta.get("search_keywords") is not None and "Search_Keywords" not in shaped["fields"]:
            shaped["fields"]["Search_Keywords"] = meta.get("search_keywords")
        if meta.get("ai_tags") is not None and "AI_Tags" not in shaped["fields"]:
            shaped["fields"]["AI_Tags"] = meta.get("ai_tags")
        if meta.get("location") is not None and "Location" not in shaped["fields"]:
            shaped["fields"]["Location"] = meta.get("location")
        if meta.get("topic") is not None and "Topic" not in shaped["fields"]:
            shaped["fields"]["Topic"] = meta.get("topic")
        if meta.get("subtopic") is not None and "Subtopic" not in shaped["fields"]:
            shaped["fields"]["Subtopic"] = meta.get("subtopic")
        if meta.get("shot_type") is not None and "Shot_Type" not in shaped["fields"]:
            shaped["fields"]["Shot_Type"] = meta.get("shot_type")
        if meta.get("time_of_day") is not None and "Time_Of_Day" not in shaped["fields"]:
            shaped["fields"]["Time_Of_Day"] = meta.get("time_of_day")
        if meta.get("weather") is not None and "Weather" not in shaped["fields"]:
            shaped["fields"]["Weather"] = meta.get("weather")
        if meta.get("visible_subjects") is not None and "Visible_Subjects" not in shaped["fields"]:
            shaped["fields"]["Visible_Subjects"] = meta.get("visible_subjects")
        if meta.get("manual_classification_json") is not None and "Manual_Classification_JSON" not in shaped["fields"]:
            shaped["fields"]["Manual_Classification_JSON"] = meta.get("manual_classification_json")
        if meta.get("manual_classification_audit") is not None and "Manual_Classification_Audit" not in shaped["fields"]:
            shaped["fields"]["Manual_Classification_Audit"] = meta.get("manual_classification_audit")
        if meta.get("intake_source_drive_id"):
            shaped["fields"]["Intake_Source_Drive_ID"] = meta["intake_source_drive_id"]
        if meta.get("intake_batch_id") is not None:
            shaped["fields"]["Intake_Batch_ID"] = meta["intake_batch_id"]
        if meta.get("intake_date") is not None and "Intake_Date" not in shaped["fields"]:
            shaped["fields"]["Intake_Date"] = meta.get("intake_date")
    elif table_id == SOURCE_CANDIDATES_TABLE:
        from production_mode_guard import project_typed_idea_mode
        project_typed_idea_mode(row, shaped["fields"])
        if row.get("status") is not None:
            shaped["fields"]["Candidate_Status"] = row.get("status")
    elif table_id == CONTENT_PROFILES_TABLE:
        if row.get("profile_name") is not None:
            shaped["fields"]["Profile_Name"] = row.get("profile_name")
        if row.get("brand_name") is not None:
            shaped["fields"]["Brand_Name"] = row.get("brand_name")
        if row.get("market_name") is not None:
            shaped["fields"]["Market_Name"] = row.get("market_name")
        if "Active" not in shaped["fields"]:
            shaped["fields"]["Active"] = row.get("active") is True
        elif row.get("active") is not None:
            shaped["fields"]["Active"] = bool(row.get("active"))
    elif table_id == CAROUSEL_SLIDES_TABLE:
        if row.get("current_order") is not None and "Current Order" not in shaped["fields"]:
            shaped["fields"]["Current Order"] = row.get("current_order")
        if "Deleted From Carousel" not in shaped["fields"]:
            shaped["fields"]["Deleted From Carousel"] = row.get("deleted_from_carousel") is True
        if row.get("ig_child_container_id") and "IG_Child_Container_ID" not in shaped["fields"]:
            shaped["fields"]["IG_Child_Container_ID"] = row.get("ig_child_container_id")
        voice = row.get("voiceover") if isinstance(row.get("voiceover"), dict) else {}
        if voice.get("status") is not None and "Slide_Voiceover_Status" not in shaped["fields"]:
            shaped["fields"]["Slide_Voiceover_Status"] = voice.get("status")
        if voice.get("url") is not None and "Slide_Voiceover_URL" not in shaped["fields"]:
            shaped["fields"]["Slide_Voiceover_URL"] = voice.get("url")
        if voice.get("text") is not None and "Slide_Voiceover_Text" not in shaped["fields"]:
            shaped["fields"]["Slide_Voiceover_Text"] = voice.get("text")
        directives = row.get("creative_directives")
        if isinstance(directives, dict) and directives and "Creative_Directives_JSON" not in shaped["fields"]:
            import json as _json

            shaped["fields"]["Creative_Directives_JSON"] = _json.dumps(directives)
    return shaped


class SupabaseRecordMiss(LookupError):
    """Supabase SoR answered empty for a FALLBACK_STOPPED table.

    AirtableClient must not GET the frozen archive for these misses — same
    fail-closed posture as Worker 0.10.948 Output/Content record GETs.
    """



# #5098 TTD2 is a provider status poll, not a render or mutable output snapshot.
# Include exact replacement, hold, retry, token and historical catch-up proof
# dependencies. Keep canonical link precedence and destination fallback.
_TTD2_POLL_FIELDS = (
    "Asset_Aspect_Family", "Auto_Publish_Enabled", "Brand_Name", "Content_Item",
    "Content_Profile", "Content_Profile_Name", "Do_Not_Publish", "Final_File_ID",
    "Final_File_URL", "Image_Output_Selected", "Image_Output_Type", "Image_Publish_Mode",
    "Last_Publish_Attempt_At", "Manual_Published_URL", "Market_Name", "Output_ID",
    "Output_Notes", "Output_Status", "Platform", "Platform_Output_Type",
    "Platform_Post_ID", "Platform_Post_URL", "Profile_Name", "Publish_Asset_URL",
    "Publish_Attempt_Count", "Publish_Error_Stage", "Publish_Hold_Reason", "Publish_Hold_Source",
    "Publish_Locked_At", "Publish_Locked_By", "Publish_Next_Retry_At", "Publish_Status",
    "Published_At", "Replace_Fingerprint", "Replace_Transaction_ID", "Review_Status",
    "Scheduled_Post_Date", "State_Region", "Studio_3096_Historical_MAE_Receipt", "Studio_3096_Historical_Qualification",
    "Studio_Output_Type", "Studio_Scheduled_At", "Test_Run_ID", "TikTok_Draft_Delivered_At",
    "TikTok_Draft_Email_Sent_At", "TikTok_Draft_Poll_Attempt_Count", "TikTok_Draft_Publish_ID", "TikTok_Draft_Status",
    "TikTok_Draft_Type", "TikTok_Manual_Completion_Token", "TikTok_Manual_Completion_URL",
)


def _ttd2_poll_projection() -> tuple[str, list[tuple[str, str, str | None]], set[str]]:
    selected = ["airtable_record_id"]
    required = {"airtable_record_id", "content_items", "content_profiles"}
    aliases = []
    for index, name in enumerate(_TTD2_POLL_FIELDS):
        column = _OUTPUT_FIELDS.get(name)
        if column is not None and column not in required:
            selected.append(column)
            required.add(column)
        alias = f"compat_explicit_ttd2_{index}"
        selected.append(f"{alias}:error_messages->{name}")
        required.add(alias)
        aliases.append((name, alias, None))
    selected.extend(("content_items(airtable_record_id)", "content_profiles(airtable_record_id)"))
    return ",".join(selected), aliases, required


def read_r5_discovery_record(settings: dict | None, record_id: str) -> dict:
    """One indexed preliminary R5 read; the existing full canonical fence is separate.

    Preserve exact record/test-run ownership and complete legacy/typed receipt
    envelopes. Missing fields are unavailable, never permission to poll.
    """
    record_id = str(record_id or "").strip()
    if not record_id or runner_table_read_source(settings, PLATFORM_OUTPUTS_TABLE) != "supabase":
        raise RuntimeError("R5 discovery authority unavailable")
    select, aliases, required = _explicit_field_projection(
        PLATFORM_OUTPUTS_TABLE, list(_R5_EXACT_DISCOVERY_FIELDS))
    path = (
        "platform_outputs?airtable_record_id=eq." + quote(record_id, safe="")
        + "&select=" + quote(select, safe="(),") + "&limit=1"
    )
    payload = _rest(settings or {}, path, "GET")
    if isinstance(payload, list) and not payload:
        raise SupabaseRecordMiss(PLATFORM_OUTPUTS_TABLE, record_id)
    if not isinstance(payload, list) or len(payload) != 1 or not isinstance(payload[0], dict):
        raise RuntimeError("R5 discovery authority response unavailable")
    row = payload[0]
    if row.get("airtable_record_id") != record_id or not required.issubset(row):
        raise RuntimeError("R5 discovery authority identity or projection unavailable")
    record = _shape_explicit_fields(row, {**_OUTPUT_FIELDS, **OUTPUT_JSON_COLUMNS}, aliases)
    if record is None:
        raise RuntimeError("R5 discovery authority shaping unavailable")
    return record


def read_ttd2_poll_record(settings: dict | None, record_id: str) -> dict:
    """Fresh exact TTD2 authority (one indexed GET, no wildcard or fallback).

    Only the polling stage uses this shape. Null typed columns retain the
    matching legacy JSON key. Null relationships preserve old compatibility
    fallback; missing aliases or malformed relationships are unavailable,
    not permission to poll. Never truncate any requested safety field.
    """
    record_id = str(record_id or "").strip()
    if not record_id or runner_table_read_source(settings, PLATFORM_OUTPUTS_TABLE) != "supabase":
        raise RuntimeError("TTD2 poll authority unavailable")
    select, aliases, required = _ttd2_poll_projection()
    path = (
        "platform_outputs?airtable_record_id=eq." + quote(record_id, safe="")
        + "&select=" + quote(select, safe="(),") + "&limit=1"
    )
    payload = _rest(settings or {}, path, "GET")
    if isinstance(payload, list) and not payload:
        raise SupabaseRecordMiss(PLATFORM_OUTPUTS_TABLE, record_id)
    if not isinstance(payload, list) or len(payload) != 1 or not isinstance(payload[0], dict):
        raise RuntimeError("TTD2 poll authority response unavailable")
    row = payload[0]
    if row.get("airtable_record_id") != record_id or not required.issubset(row):
        raise RuntimeError("TTD2 poll authority identity or projection unavailable")
    for key in ("content_items", "content_profiles"):
        value = row[key]
        if value is not None and (
            not isinstance(value, dict)
            or not isinstance(value.get("airtable_record_id"), str)
            or not value["airtable_record_id"].strip()
        ):
            raise RuntimeError("TTD2 poll authority relationship unavailable")
    record = _shape_explicit_fields(row, _OUTPUT_FIELDS, aliases)
    if record is None:
        raise RuntimeError("TTD2 poll authority shaping unavailable")
    for key, field_name in (("content_items", "Content_Item"), ("content_profiles", "Content_Profile")):
        linked = _linked(row, key)
        if linked:
            record["fields"][field_name] = [linked]
    return record


def try_get_supabase_record(settings: dict | None, table_id: str, record_id: str) -> dict | None:
    """One Airtable-shaped record, or None when this call must use Airtable.

    Lean Worker stamps may omit _runner_record_projection; the bag and typed
    columns are still authoritative when this table's runner read source is
    Supabase. A Supabase transport/schema error still returns None so the
    caller can use Airtable. An empty SoR miss on FALLBACK_STOPPED_TABLES
    raises SupabaseRecordMiss instead of counting an archive GET.
    """
    if runner_table_read_source(settings, table_id) != "supabase":
        return None
    record_id = str(record_id or "").strip()
    if not record_id:
        return None
    table = _supabase_table(table_id)
    if not table:
        return None
    if table_id == PLATFORM_OUTPUTS_TABLE:
        # Stored columns only: the generated *_text copies nearly double the
        # payload. _rest restores them just before a guarded compare-and-set
        # RPC. The Governors recovery hashes the whole row and reads
        # render_clip_list_text, so its exact targets keep the full read.
        from studio_produce.queued_governors_recovery import TARGETS as full_row_targets

        columns = "*" if record_id in full_row_targets else ",".join(OUTPUT_STORED_COLUMNS)
        select = f"{columns},{_CONTENT_ITEM_REQUEST_EMBED},content_profiles(airtable_record_id)"
    elif table_id == CONTENT_ITEMS_TABLE:
        # Content compatibility shaping consumes only these typed fields,
        # extras and the profile link; unlike Output/Request, no raw snapshot
        # is retained for a guarded transaction.
        select = _list_select(table_id)
    else:
        select = "*"
    path = (
        f"{table}?airtable_record_id=eq.{quote(record_id, safe='')}"
        f"&select={quote(select, safe='(),*!')}&limit=1"
    )
    try:
        payload = _rest(settings or {}, path, "GET")
    except Exception as error:
        logger.warning("supabase runner get failed for %s %s; using Airtable: %s", table_id, record_id, error)
        return None
    # PGRST201 and friends can surface as a JSON object with requests.ok=True
    # on HTTP 300; never treat that as an empty SoR miss.
    if isinstance(payload, dict) and payload.get("code"):
        logger.warning(
            "supabase runner get returned PostgREST object for %s %s code=%s; not a record miss",
            table_id,
            record_id,
            payload.get("code"),
        )
        return None
    if not isinstance(payload, list) or not payload or not isinstance(payload[0], dict):
        if table_id in FALLBACK_STOPPED_TABLES:
            logger.info(
                "supabase SoR record miss; skipping Airtable archive GET %s %s",
                table_id,
                record_id,
            )
            raise SupabaseRecordMiss(table_id, record_id)
        return None
    row = payload[0]
    record = _record_from_row(row, table_id)
    if record is not None and table_id == PLATFORM_OUTPUTS_TABLE:
        from studio_produce.selected_photo_render import source_receipt, render_receipt
        from render.concurrent_claim import trial_enabled, claim_marker
        if trial_enabled() or claim_marker(record) is not None:
            record['_render_claim_output_snapshot'] = {
                key: value for key, value in row.items()
                if key not in {'content_items', 'content_profiles'}
            }
        if source_receipt(record) is not None or render_receipt(record) is not None:
            # Full single-record GET only. Retain the exact typed snapshot
            # (not the joined projections) for the atomic R5 finalizer.
            record["_selected_photo_output_snapshot"] = {
                key: value for key, value in row.items()
                if key not in {"content_items", "content_profiles"}
            }
    if record is not None and table_id == PRODUCTION_REQUESTS_TABLE:
        # Only versioned selected-photo requests need the extra canonical
        # Idea read. Never derive ownership from the compatibility notes bag.
        from studio_produce.selected_photo_identity import needs_selected_photo_acceptance

        if needs_selected_photo_acceptance(record):
            idea_id = str(row.get("idea_candidate_id") or "")
            # production_requests has no typed profile FK. The canonical
            # Idea FK owns the profile; do not infer a second profile from
            # the old publish_status compatibility bag.
            record["_selected_photo_acceptance"] = {
                "idea": None, "request_uuid": row.get("id"), "idea_uuid": idea_id,
                "request_job": row.get("production_job"), "request_notes": row.get("production_notes"),
                "request_snapshot": row,
            }
            if idea_id:
                rows = _rest(
                    settings or {},
                    "idea_candidates?id=eq." + quote(idea_id, safe="") +
                    "&select=id,content_profile_id,status,production_mode,production_source,payload&limit=2",
                    "GET",
                )
                if (isinstance(rows, list) and len(rows) == 1
                        and isinstance(rows[0], dict) and str(rows[0].get("id")) == idea_id):
                    idea = rows[0]
                    bag = idea.get("payload") if isinstance(idea.get("payload"), dict) else {}
                    record["_selected_photo_acceptance"]["idea_payload"] = bag
                    record["_selected_photo_acceptance"]["idea"] = {
                        "content_profile_id": idea.get("content_profile_id"),
                        "status": idea.get("status"),
                        "production_mode": idea.get("production_mode"),
                        "production_source": idea.get("production_source"),
                        "hold_at": bag.get("Studio_Hold_At"),
                        "photo_wait_status": bag.get("Studio_Photo_Wait_Status"),
                        "receipt": bag.get("Studio_Selected_VO_Receipt"),
                    }
    return record
