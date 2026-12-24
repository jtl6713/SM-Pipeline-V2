"""Pipeline and Engagement settings stored in engagement_settings.payload."""

from __future__ import annotations

import copy
import re
import threading
import time
from typing import Any
from urllib.parse import quote

from airtable.constants import PIPELINE_SETTINGS_TABLE

ENGAGEMENT_SETTINGS_TABLE = "tblY1wDxmrf5khAYy"


# Stable, non-secret configuration that publishing loops re-read about once a
# minute per output. Only these exact names are reused, for a few minutes.
# Never add tokens, secrets, page/account IDs, service URLs or on/off switches:
# those must be read fresh every time.
STABLE_SETTING_TTL_SECONDS = 300
_STABLE_SETTING = re.compile(
    r"(?:(?:NYC|LA|MIAMI)_)?FACEBOOK_GRAPH_API_VERSION"
    r"|PUBLISH_LOCATION_PAGE_IDS_JSON|META_PLACE_PAGE_IDS_JSON"
)
_stable_settings: dict[tuple, tuple[float, list[dict]]] = {}
_stable_settings_lock = threading.Lock()


def clear_stable_settings() -> None:
    with _stable_settings_lock:
        _stable_settings.clear()


def _stable_key(settings: dict, source: str, parsed: dict, limit: int) -> tuple | None:
    if source != "pipeline" or not parsed["active"] or not _STABLE_SETTING.fullmatch(parsed["name"]):
        return None
    return (str(settings.get("supabase_url") or ""), parsed["name"], limit)


def settings_source(table_id: str) -> str | None:
    if table_id == PIPELINE_SETTINGS_TABLE:
        return "pipeline"
    if table_id == ENGAGEMENT_SETTINGS_TABLE:
        return "engagement"
    return None


def _compact(formula: str) -> str:
    return re.sub(r"\s+", "", str(formula or ""))


def settings_filter(formula: str) -> dict | None:
    """Translate allowlisted Setting_Name formulas. Single or double quotes."""
    text = _compact(formula)
    named = re.fullmatch(r"\{Setting_Name\}=['\"]([^'\"]*)['\"]", text)
    if named:
        return {"name": named.group(1), "active": False, "prefix": "", "names": []}
    active = re.fullmatch(
        r"AND\(\{Active\}=1,\{Setting_Name\}=['\"]([^'\"]*)['\"]\)",
        text,
    )
    if active:
        return {"name": active.group(1), "active": True, "prefix": "", "names": []}
    # Bootstrap / alternate clause order.
    active_alt = re.fullmatch(
        r"AND\(\{Setting_Name\}=['\"]([^'\"]*)['\"],\{Active\}=1\)",
        text,
    )
    if active_alt:
        return {"name": active_alt.group(1), "active": True, "prefix": "", "names": []}
    if text in {
        "AND({Active}=1,FIND('A1_JOB_',{Setting_Name})=1)",
        'AND({Active}=1,FIND("A1_JOB_",{Setting_Name})=1)',
        "FIND('A1_JOB_',{Setting_Name})=1",
        'FIND("A1_JOB_",{Setting_Name})=1',
    }:
        # Prefix lists may include inactive failed_ rows (A1S job-state scan).
        return {
            "name": "",
            "active": text.startswith("AND({Active}=1,"),
            "prefix": "A1_JOB_",
            "names": [],
        }
    # RR2 Make API base+token pair.
    make_or = re.fullmatch(
        r"AND\(\{Active\}=1,OR\(\{Setting_Name\}=['\"]([^'\"]*)['\"],\{Setting_Name\}=['\"]([^'\"]*)['\"]\)\)",
        text,
    )
    if make_or:
        return {
            "name": "",
            "active": True,
            "prefix": "",
            "names": [make_or.group(1), make_or.group(2)],
        }
    return None


def _active(value: Any) -> bool:
    return value is True or value == 1 or str(value or "").strip().lower() == "true"


def _shaped(row: dict) -> dict | None:
    record_id = str(row.get("airtable_record_id") or "").strip()
    payload = row.get("payload") if isinstance(row.get("payload"), dict) else {}
    if not record_id:
        return None
    return {"id": record_id, "fields": dict(payload)}


def list_settings(settings: dict, table_id: str, formula: str | None, limit: int) -> list[dict] | None:
    from supabase_pipeline import _rest, studio_write_source, supabase_configured

    source = settings_source(table_id)
    if not source or studio_write_source(settings) != "supabase" or not supabase_configured(settings):
        return None
    parsed = settings_filter(formula or "")
    if parsed is None:
        return None
    row_limit = max(1, min(int(limit or 10), 100))
    stable_key = _stable_key(settings, source, parsed, row_limit)
    if stable_key:
        with _stable_settings_lock:
            saved = _stable_settings.get(stable_key)
        if saved and time.monotonic() < saved[0]:
            return copy.deepcopy(saved[1])
    parts = [f"payload->>source=eq.{source}", "select=airtable_record_id,payload", f"limit={row_limit}"]
    if parsed["name"]:
        parts.append(f"payload->>Setting_Name=eq.{quote(parsed['name'], safe='')}")
    if parsed["active"]:
        # Apply the active filter *before* the row limit: a duplicate inactive
        # historical setting must never hide the live canonical value.
        parts.append("payload->>Active=eq.true")
    if parsed["prefix"]:
        parts.append(f"payload->>Setting_Name=like.{quote(parsed['prefix'], safe='')}*")
    if parsed.get("names"):
        named = ",".join(
            f"payload->>Setting_Name.eq.{quote(name, safe='')}" for name in parsed["names"] if name
        )
        if named:
            parts.append(f"or=({named})")
    rows = _rest(settings, "engagement_settings?" + "&".join(parts), "GET")
    if not isinstance(rows, list):
        return None
    records = []
    for row in rows:
        shaped = _shaped(row) if isinstance(row, dict) else None
        if not shaped:
            continue
        if parsed["active"] and not _active(shaped["fields"].get("Active")):
            continue
        records.append(shaped)
    if stable_key:
        # Only a confirmed answer is reused; a failed read raised or returned above.
        with _stable_settings_lock:
            _stable_settings[stable_key] = (
                time.monotonic() + STABLE_SETTING_TTL_SECONDS, copy.deepcopy(records))
    # An empty match is the Supabase answer. Do not fall through to Airtable.
    return records


def get_setting(settings: dict, table_id: str, record_id: str) -> dict | None:
    from supabase_pipeline import _rest, studio_write_source, supabase_configured
    from supabase_reads import SupabaseRecordMiss

    source = settings_source(table_id)
    if not source or studio_write_source(settings) != "supabase" or not supabase_configured(settings):
        return None
    rows = _rest(
        settings,
        f"engagement_settings?airtable_record_id=eq.{quote(record_id, safe='')}"
        f"&payload->>source=eq.{source}&select=airtable_record_id,payload&limit=1",
        "GET",
    )
    if not isinstance(rows, list):
        return None
    if not rows:
        # Settings SoR miss must not GET the frozen Airtable archive.
        raise SupabaseRecordMiss(table_id, record_id)
    return _shaped(rows[0])


def commit_setting(settings: dict, table_id: str, record_id: str, fields: dict) -> bool:
    from supabase_pipeline import _rest, studio_write_source, supabase_configured

    source = settings_source(table_id)
    if not source or studio_write_source(settings) != "supabase" or not supabase_configured(settings):
        return False
    existing = _rest(
        settings,
        f"engagement_settings?airtable_record_id=eq.{quote(record_id, safe='')}&select=payload&limit=1",
        "GET",
    )
    prior = {}
    if isinstance(existing, list) and existing and isinstance(existing[0].get("payload"), dict):
        prior = existing[0]["payload"]
    payload = {**prior, **dict(fields or {}), "source": source}
    clear_stable_settings()
    body = {"airtable_record_id": record_id, "payload": payload}
    if isinstance(existing, list) and existing:
        saved = _rest(
            settings,
            f"engagement_settings?airtable_record_id=eq.{quote(record_id, safe='')}"
            f"&payload->>source=eq.{source}&select=airtable_record_id",
            "PATCH",
            body,
            prefer="return=representation",
        )
    else:
        saved = _rest(
            settings,
            "engagement_settings?on_conflict=airtable_record_id",
            "POST",
            [body],
            prefer="resolution=merge-duplicates,return=representation",
        )
    if not isinstance(saved, list) or len(saved) != 1 or saved[0].get("airtable_record_id") != record_id:
        raise RuntimeError(f"Supabase setting commit not confirmed for {record_id}")
    clear_stable_settings()
    return True
