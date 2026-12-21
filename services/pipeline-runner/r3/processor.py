"""R3 processor — render prep from Selected_Assets_JSON (Make 5557966)."""

from __future__ import annotations

import re
from typing import Any, Callable

from airtable.client import AirtableClient
from airtable.constants import CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE
from r3.constants import MAKE_SCENARIO_ID, MAKE_SCENARIO_NAME, MAX_RECORDS
from r3.formulas import r3_production_formula
from r3.render_prep import build_update_fields
from render.fields import field_str, first_linked_id, parse_json_field


def select_outputs(
    client: AirtableClient,
    *,
    output_record_id: str | None = None,
    test_run_id: str | None = None,
    max_records: int = MAX_RECORDS,
    identities_only: bool = False,
) -> list[dict[str, Any]]:
    if output_record_id:
        # Exact stage calls already own a record identity. The list adapter
        # cannot translate the historical malformed exact formula; use the
        # same canonical point-read and eligibility gate as process_one.
        output = client.get_record(PLATFORM_OUTPUTS_TABLE, output_record_id)
        return [output] if (output.get("id") == output_record_id
                            and _eligible_exact_output(output, test_run_id=test_run_id)) else []
    return client.list_records(
        PLATFORM_OUTPUTS_TABLE,
        formula=r3_production_formula(),
        max_records=max_records,
        **({"fields": ["Output_ID"]} if identities_only else {}),
    )


def _eligible_exact_output(
    output: dict[str, Any],
    *,
    test_run_id: str | None = None,
) -> bool:
    fields = output.get("fields") or {}
    actual_test = field_str(output, "Test_Run_ID")
    expected_test = (test_run_id or "").strip()
    if expected_test:
        if actual_test != expected_test:
            return False
    elif actual_test:
        return False
    if field_str(output, "Asset_Selection_Status") != "Selected":
        return False
    if field_str(output, "Render_Status"):
        return False
    raw_json = fields.get("Selected_Assets_JSON")
    return bool(str(raw_json or "").strip())


def process_one(
    *,
    output_record_id: str | None = None,
    test_run_id: str | None = None,
    dry_run: bool = False,
    _require_write_owner: Callable[[], None] | None = None,
) -> dict[str, Any]:
    client = AirtableClient()
    if output_record_id:
        # Fetch by ID. Do not re-run the formula that compares Selected_Assets_JSON;
        # Airtable 422s when that long-text field is huge.
        output = client.get_record(PLATFORM_OUTPUTS_TABLE, output_record_id)
        if output.get("id") != output_record_id or not _eligible_exact_output(output, test_run_id=test_run_id):
            return {
                "processed": False,
                "reason": "no_eligible_platform_output",
                "output_record_id": output_record_id,
                "make_scenario_id": MAKE_SCENARIO_ID,
            }
    else:
        outputs = select_outputs(
            client,
            output_record_id=output_record_id,
            test_run_id=test_run_id,
            max_records=1,
        )
        if not outputs:
            return {
                "processed": False,
                "reason": "no_eligible_platform_output",
                "make_scenario_id": MAKE_SCENARIO_ID,
            }
        output = outputs[0]
    # Canonical Supabase exposes selected_assets as a typed JSON object.
    # field_str() turns that dict into Python repr, which is not JSON.
    # Accept either the canonical object or a legacy serialized object.
    raw_json = (output.get("fields") or {}).get("Selected_Assets_JSON")
    if raw_json is None or raw_json == "":
        return {
            "processed": False,
            "reason": "missing_selected_assets_json",
            "output_record_id": output["id"],
            "make_scenario_id": MAKE_SCENARIO_ID,
        }

    package = parse_json_field(raw_json)
    if not isinstance(package, dict) or not isinstance(package.get("render_prep"), dict):
        return {
            "processed": False,
            "reason": "invalid_selected_assets_json",
            "output_record_id": output["id"],
            "make_scenario_id": MAKE_SCENARIO_ID,
        }

    content_item = None
    content_item_id = first_linked_id(output.get("fields", {}).get("Content_Item"))
    if content_item_id:
        content_item = client.get_record(CONTENT_ITEMS_TABLE, content_item_id)

    update_fields = build_update_fields(output, package, content_item)
    preview = {
        "output_record_id": output["id"],
        "output_id": field_str(output, "Output_ID"),
        "selection_status": package.get("selection_status"),
        "render_status": (package.get("render_prep") or {}).get("render_status"),
        "make_scenario_id": MAKE_SCENARIO_ID,
        "make_scenario_name": MAKE_SCENARIO_NAME,
        "would_update": list(update_fields.keys()) if update_fields else [],
    }

    if dry_run:
        return {"processed": False, "dry_run": True, **preview}

    if not update_fields:
        return {
            "processed": False,
            "reason": "package_not_ready_for_render_prep",
            **preview,
        }

    # The exact-recovery adapter checks again at the final mutation
    # boundary, after point reads and package construction.
    if _require_write_owner is not None:
        _require_write_owner()
    client.update_record(PLATFORM_OUTPUTS_TABLE, output["id"], update_fields)
    return {"processed": True, "route": "render_prep", **preview}


def process_batch(
    *,
    output_record_id: str | None = None,
    test_run_id: str | None = None,
    max_runs: int = MAX_RECORDS,
    dry_run: bool = False,
    _require_write_owner: Callable[[], None] | None = None,
) -> list[dict[str, Any]]:
    client = AirtableClient()
    outputs = select_outputs(
        client,
        output_record_id=output_record_id,
        test_run_id=test_run_id,
        max_records=max_runs,
        # Each batch member is re-read and checked by process_one before use.
        identities_only=True,
    )
    if not outputs:
        return [
            {
                "processed": False,
                "reason": "no_eligible_platform_output",
                "make_scenario_id": MAKE_SCENARIO_ID,
            }
        ]

    results: list[dict[str, Any]] = []
    for output in outputs:
        ownership = ({"_require_write_owner": _require_write_owner}
                     if _require_write_owner is not None else {})
        result = process_one(
            output_record_id=output["id"],
            test_run_id=test_run_id,
            dry_run=dry_run,
            **ownership,
        )
        results.append(result)
        if dry_run:
            break
    return results


def process_governed_exact_recovery(
    output_record_id: str, *,
    validate_current: Callable[[], None],
    record_attempt: Callable[[], None],
    verify_result: Callable[[dict[str, Any]], None],
    wait_seconds: float = 0,
) -> dict[str, Any]:
    """Prepare one original package under the shared local governor turn.

    Only trusted local recovery code calls this function. Callbacks retain
    the caller's exact canonical provenance, lifecycle and durable one-shot
    marker requirements. No TTS, render admission, publication or retry.
    """
    from studio_produce import workload_governor
    if not re.fullmatch(r"rec[A-Za-z0-9]{14}", output_record_id):
        raise ValueError("exact_recovery_output_identity")
    with workload_governor.exact_preparation_slot(wait_seconds=wait_seconds) as require_owned:
        validate_current()
        previews = process_batch(output_record_id=output_record_id, max_runs=1, dry_run=True)
        if (len(previews) != 1 or previews[0].get("output_record_id") != output_record_id
                or previews[0].get("dry_run") is not True
                or previews[0].get("render_status") != "Ready for Render"
                or "Render_Status" not in previews[0].get("would_update", [])):
            raise RuntimeError("r3_dry_run_unverified")
        validate_current()
        require_owned()
        record_attempt()
        require_owned()
        def final_write_fence() -> None:
            # Canonical state may change while the actual processor reads
            # its package. Revalidate at the final write boundary too.
            validate_current()
            require_owned()
        runs = process_batch(output_record_id=output_record_id, max_runs=1, dry_run=False,
                             _require_write_owner=final_write_fence)
        if (len(runs) != 1 or runs[0].get("output_record_id") != output_record_id
                or runs[0].get("processed") is not True):
            raise RuntimeError("r3_preparation_unconfirmed")
        verify_result(runs[0])
        return runs[0]
