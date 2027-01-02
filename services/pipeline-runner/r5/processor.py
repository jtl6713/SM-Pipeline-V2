"""R5 processor — poll Remotion, upload final, cache preview (Make 5565333)."""

from __future__ import annotations

import json
import hashlib
from datetime import datetime, timezone
from typing import Any

from airtable.client import AirtableClient
from airtable.constants import PLATFORM_OUTPUTS_TABLE
from config import load_settings
from integrations.google_drive import GoogleDriveClient
from item4.settings import PipelineSettings
from r5.constants import COMPLETE_STATUSES, MAKE_SCENARIO_ID, MAKE_SCENARIO_NAME, MAX_RECORDS, R5_VIEW
from r5.formulas import r5_exact_output_formula, r5_production_formula
from render.fields import field_str
from render.remotion_client import RemotionClient
from render.studio_revision import render_job_revision_error
from render.settings import get_google_drive_folder_id, get_render_server_url


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _status_payload(status: dict[str, Any]) -> dict[str, Any]:
    return status.get("data") if isinstance(status.get("data"), dict) else status


def review_fields_after_successful_render(output: dict[str, Any]) -> dict[str, str]:
    """Put a remix/revision back on the review board after the new preview lands."""
    current = field_str(output, "Review_Status").lower()
    if current == "changes requested":
        return {"Review_Status": "Review Sent"}
    return {}


def output_status_after_successful_render(output: dict[str, Any]) -> str:
    review = field_str(output, "Review_Status").strip().casefold()
    current = field_str(output, "Output_Status").strip()
    if review == "approved" or current in {"Approved for Publishing", "Published"}:
        return "Approved for Publishing"
    return "Ready for Review"


def _classify_status(status: dict[str, Any]) -> str:
    payload = _status_payload(status)
    raw = str(payload.get("status") or "").strip().lower()
    if raw in COMPLETE_STATUSES:
        render_url = str(payload.get("renderUrl") or "").strip()
        if render_url:
            return "complete"
    if raw == "failed":
        return "failed"
    return "processing"


def select_outputs(
    client: AirtableClient,
    *,
    output_record_id: str | None = None,
    test_run_id: str | None = None,
    max_records: int = MAX_RECORDS,
    after_output_number: int | None = None,
) -> list[dict[str, Any]]:
    from supabase_reads import R5_DISCOVERY_FIELDS
    if output_record_id:
        formula = r5_exact_output_formula(output_record_id, test_run_id or "")
        max_records = 1
        return client.list_records(
            PLATFORM_OUTPUTS_TABLE,
            formula=formula,
            max_records=max_records,
            fields=list(R5_DISCOVERY_FIELDS),
        )
    if after_output_number is None:
        return client.list_records(
            PLATFORM_OUTPUTS_TABLE, view=R5_VIEW,
            formula=r5_production_formula(), max_records=max_records,
            fields=list(R5_DISCOVERY_FIELDS),
        )
    # Bounded keyset rotation on the canonical numeric output identifier.
    # Do not fetch the whole queue or increase the maximum per tick.
    if type(after_output_number) is not int or after_output_number < 0:
        raise ValueError("invalid R5 poll cursor")
    def page(after: int, limit: int) -> list[dict[str, Any]]:
        return client.list_records(
            PLATFORM_OUTPUTS_TABLE, view=R5_VIEW,
            formula=f"AND({r5_production_formula()},{{Output_ID}}>{after})",
            sort_field="Output_ID", sort_direction="asc", max_records=limit,
            fields=list(R5_DISCOVERY_FIELDS),
        )
    rows = page(after_output_number, max_records)
    if after_output_number and len(rows) < max_records:
        seen = {row["id"] for row in rows}
        # A short tail wraps around. Reading at most one additional page
        # prevents repeatedly skipping younger jobs behind a stuck head.
        rows.extend(row for row in page(0, max_records - len(rows))
                    if row["id"] not in seen)
    return rows


def _preview_settings(client: AirtableClient) -> tuple[str, str, str, str]:
    settings = PipelineSettings(client)
    runtime = load_settings()
    upload_url = settings.get("R2_UPLOAD_WORKER_URL") or runtime.get("r2_upload_worker_url") or ""
    upload_secret = settings.get("R2_UPLOAD_WORKER_SECRET") or runtime.get("r2_upload_worker_secret") or ""
    prefix = (
        settings.get("STUDIO_PREVIEW_R2_PREFIX")
        or runtime.get("studio_preview_r2_prefix")
        or "studio/previews"
    ).strip("/")
    public_base = settings.get("STUDIO_PREVIEW_PUBLIC_BASE_URL") or "https://media.chicagoshining.com"
    return upload_url.rstrip("/"), upload_secret, prefix, public_base.rstrip("/")


def _safe_preview_token(value: str) -> str:
    clean = "".join(ch for ch in str(value or "").strip() if ch.isalnum() or ch in {"-", "_"})
    return clean[:120]


def _upload_preview(
    client: AirtableClient,
    *,
    output_id: str,
    content: bytes,
    revision_token: str | None = None,
) -> tuple[str, str]:
    upload_url, upload_secret, prefix, public_base = _preview_settings(client)
    if not upload_url or not upload_secret:
        raise RuntimeError("R2 preview upload settings are not configured")

    token = _safe_preview_token(revision_token or "")
    key = (
        f"{prefix}/{output_id}/jobs/{token}.mp4"
        if token
        else f"{prefix}/{output_id}/current.mp4"
    )
    from integrations.r2_upload import DIRECT_PUT_MAX_BYTES, R2UploadClient

    storage = R2UploadClient(upload_url=upload_url, upload_secret=upload_secret)
    # Managed job-revision keys are create-only (412 when the object already
    # exists). Reuse the exact verify-or-upload path so a concurrent R5 retry
    # that races the first PUT treats matching bytes as success instead of
    # parking produce on "Render preview already exists".
    if token.startswith("job-") and prefix == "studio/previews":
        storage.ensure_render_preview(key, content)
        return key, f"{public_base}/{key}"

    # Long renders can exceed Cloudflare's request body limit. Use the
    # existing bounded multipart transport and preserve the exact R5
    # endpoint, credential, revision-specific key, and public preview URL.
    if len(content) > DIRECT_PUT_MAX_BYTES:
        storage.put_object(key, content, "video/mp4")
        return key, f"{public_base}/{key}"

    import requests

    response = requests.put(
        upload_url,
        params={"key": key},
        data=content,
        headers={
            "x-pipeline-secret": upload_secret,
            "Content-Type": "video/mp4",
        },
        timeout=600,
    )
    if response.status_code == 412 and "Render preview already exists" in (response.text or ""):
        # Legacy overwrite keys should not 412; if a managed fence still
        # rejected the PUT, accept only after byte-identical readback.
        storage.ensure_render_preview(key, content)
        return key, f"{public_base}/{key}"
    if not response.ok:
        raise RuntimeError(f"R2 preview upload failed ({response.status_code}): {response.text[:300]}")
    return key, f"{public_base}/{key}"


def _ensure_versioned_preview(client, *, output_id: str, content: bytes, job_id: str):
    from integrations.r2_upload import R2UploadClient

    upload_url, upload_secret, prefix, public_base = _preview_settings(client)
    if prefix != "studio/previews" or not upload_url or not upload_secret:
        raise RuntimeError("Versioned render preview storage configuration unverified")
    # Do not sanitize or truncate a versioned identity into another object's key.
    key = f"{prefix}/{output_id}/jobs/{job_id}.mp4"
    storage = R2UploadClient(upload_url=upload_url, upload_secret=upload_secret)
    proof = storage.ensure_render_preview(key, content)
    return key, f"{public_base}/{key}", proof


def _stale_completion_error(
    current: dict[str, Any],
    *,
    expected_job_id: str,
    expected_status_url: str,
) -> str | None:
    current_job = field_str(current, "Remotion_Job_ID")
    current_status_url = field_str(current, "Remotion_Status_URL")
    if expected_job_id and current_job != expected_job_id:
        return (
            f"Stale render completion: job {expected_job_id} is no longer current "
            f"(current job is {current_job})."
        )
    if expected_status_url and current_status_url != expected_status_url:
        return "Stale render completion: the Remotion status URL no longer matches the current render."
    return render_job_revision_error(current)


def _current_or_stale(
    client: AirtableClient,
    output_record_id: str,
    *,
    expected_job_id: str,
    expected_status_url: str,
    expected_selected_identity: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], str | None]:
    current = client.get_record(PLATFORM_OUTPUTS_TABLE, output_record_id)
    from studio_produce.selected_photo_render import current_render_identity, render_receipt, source_receipt
    from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
    # A selected-photo Story remix has an independently accepted scoped
    # claim, but its source lineage must still match the original package.
    from render.scoped_mix_4324 import marker as scoped_marker, attached_binding
    scoped = scoped_marker(current) or {}
    if expected_selected_identity is None and scoped.get("source_identity") is not None:
        try:
            if (scoped.get("state") not in ("attached", "completed")
                    or scoped.get("job_id") != expected_job_id
                    or current_render_identity(client, current) != scoped["source_identity"]
                    or render_receipt(current) != scoped["source_identity"]):
                return current, "Scoped Story source or job changed"
            if scoped["state"] == "attached":
                attached_binding(client, current, expected_job_id, expected_status_url)
        except Exception:
            return current, "Scoped Story source or job authority unverified"
        return current, _stale_completion_error(current, expected_job_id=expected_job_id,
                                                 expected_status_url=expected_status_url)
    # Even absent output receipts cannot downgrade a canonical selected-photo job.
    lineage = current.get("_selected_photo_lineage") or {}
    if (expected_selected_identity is not None or source_receipt(current) is not None
            or render_receipt(current) is not None or lineage.get("request_uuid")):
        try:
            identity = current_render_identity(client, current)
            if (identity != expected_selected_identity or (identity is not None and (
                    render_receipt(current) != identity
                    or not expected_job_id or not expected_status_url
                    or field_str(current, "Remotion_Job_ID") != expected_job_id
                    or field_str(current, "Remotion_Status_URL") != expected_status_url))):
                return current, "Selected-photo render completion identity changed"
        except SelectedPhotoJobConflict as exc:
            return current, str(exc)
    return current, _stale_completion_error(
        current,
        expected_job_id=expected_job_id,
        expected_status_url=expected_status_url,
    )


def stale_finalization_cleanup_fields(
    current: dict[str, Any],
    *,
    expected_job_id: str,
    drive_file_id: str,
    drive_link: str,
    preview_key: str,
    preview_url: str,
) -> dict[str, Any]:
    """Compensate only artifacts written by a stale finalizer; never clear newer URLs."""
    fields: dict[str, Any] = {}
    ours = False
    if drive_link and field_str(current, "Final_File_URL") == drive_link:
        fields["Final_File_URL"] = ""
        ours = True
    if drive_link and field_str(current, "Output_URL") == drive_link:
        fields["Output_URL"] = ""
        ours = True
    if drive_file_id and field_str(current, "Final_File_ID") == drive_file_id:
        fields["Final_File_ID"] = ""
        ours = True
    if preview_url and field_str(current, "Studio_Preview_URL") == preview_url:
        fields["Studio_Preview_URL"] = ""
        fields["Studio_Preview_Updated_At"] = ""
        ours = True
    if preview_key and field_str(current, "Studio_Preview_R2_Key") == preview_key:
        fields["Studio_Preview_R2_Key"] = ""
        ours = True
    if not ours:
        return {}

    # Keep the output fail-closed while the current creative revision wins.
    fields.update(
        {
            "Final_File_Storage_Status": "",
            "Output_Status": "In Production",
            "Publish_Status": "Not Ready",
            "Review_Status": "Changes Requested",
            "Final_File_Error_Message": "Stale render completion discarded; rerender the current creative revision.",
        }
    )
    current_job_id = field_str(current, "Remotion_Job_ID")
    if current_job_id and expected_job_id and current_job_id != expected_job_id:
        fields["Render_Status"] = "Rendering"
    return fields


def process_one_output(
    client: AirtableClient,
    output: dict[str, Any],
    *,
    dry_run: bool = False,
    expected_existing_job_id: str | None = None,
) -> dict[str, Any]:
    from studio_produce import workload_governor as governor
    kwargs = {"dry_run": dry_run}
    if expected_existing_job_id is not None:
        kwargs["expected_existing_job_id"] = expected_existing_job_id
        if not governor.enabled() and not dry_run:
            return {"processed":False,"reason":"r5_governor_required","output_record_id":output["id"]}
    if dry_run or not governor.enabled():
        return _process_one_output(client, output, **kwargs)
    try:
        # Shared by exact, batch and producer R5 calls. No competing
        # finalizer may upload while this one owns the harvest slot.
        with governor.resource_slot("r5_harvest", key=output["id"], limit=1, wait_seconds=0):
            return _process_one_output(client, output, **kwargs)
    except governor.AdmissionDeferred:
        return {"processed": False, "reason": "r5_harvest_capacity_deferred",
                "output_record_id": output["id"]}


def _exact_existing_completion_allowed(output: dict[str, Any], job_id: str, selected_identity=None) -> bool:
    """Conservative authority for harvest only; never an approval or launch gate."""
    from render.fields import field
    status_url = field_str(output, "Remotion_Status_URL")
    if selected_identity is not None:
        from render.selected_photo_harvest import exact_binding
        try:
            exact_binding(output, selected_identity, job_id, status_url)
        except (ValueError, TypeError, KeyError):
            return False
    elif status_url != f"https://render.chicagoshining.com/status/{job_id}":
        return False
    return (
        field_str(output, "Remotion_Job_ID") == job_id
        and field_str(output, "Render_Status") == "Rendering"
        and field_str(output, "Output_Status") == "In Production"
        and field_str(output, "Review_Status") not in {"Approved", "Final Approved"}
        and field(output, "Auto_Publish_Enabled") is not True
        and not any(field_str(output, name) for name in (
            "Final_File_URL", "Studio_Preview_URL", "Production_Approved_At",
            "Published_At", "Platform_Post_URL", "Platform_Post_ID", "Publish_Started_At",
            "Studio_Publish_Dispatch_At", "Publish_Locked_At"))
    )


def _process_one_output(
    client: AirtableClient,
    output: dict[str, Any],
    *,
    dry_run: bool = False,
    expected_existing_job_id: str | None = None,
) -> dict[str, Any]:
    status_url = field_str(output, "Remotion_Status_URL")
    if not status_url:
        return {
            "processed": False,
            "reason": "missing_remotion_status_url",
            "output_record_id": output["id"],
            "make_scenario_id": MAKE_SCENARIO_ID,
        }

    expected_job_id = field_str(output, "Remotion_Job_ID")
    expected_status_url = status_url
    from studio_produce.selected_photo_render import source_receipt, render_receipt
    from render.fields import field
    expected_selected_identity = source_receipt(output) or render_receipt(output)
    from render.scoped_mix_4324 import marker as initial_scoped_marker
    scoped_source = initial_scoped_marker(output) or {}
    if scoped_source.get("source_identity") is not None and scoped_source.get("state") == "attached":
        if expected_selected_identity != scoped_source["source_identity"]:
            return {"processed": False, "reason": "scoped_story_source_fenced", "output_record_id": output["id"]}
        # The old selected-photo claim is historical; use only scoped keyed
        # harvest, with source identity checked on every canonical read.
        expected_selected_identity = None
    current, stale_error = _current_or_stale(
        client,
        output["id"],
        expected_job_id=expected_job_id,
        expected_status_url=expected_status_url,
        expected_selected_identity=expected_selected_identity,
    )
    if stale_error:
        return {
            "processed": False,
            "reason": "stale_render_completion",
            "error": stale_error,
            "output_record_id": output["id"],
            "make_scenario_id": MAKE_SCENARIO_ID,
        }
    if ((source_receipt(output) is not None or render_receipt(output) is not None)
            and (source_receipt(current) != source_receipt(output) or render_receipt(current) != render_receipt(output))):
        return {"processed": False, "reason": "stale_render_completion", "output_record_id": output["id"]}
    output = current
    # Ordinary durable R4 claims must never enter the legacy unkeyed R5
    # path, including after feature-flag rollback or a renderer restart.
    from render.concurrent_claim import claim_marker
    ordinary_marker = claim_marker(output)
    # A settled historical receipt cannot own a later, independently
    # authorized creative revision. All unresolved/malformed markers fence.
    if ordinary_marker is not None and (ordinary_marker.get("state") != "settled"
            or ordinary_marker.get("job_id") == expected_job_id):
        from render.scoped_mix_4324 import marker as concurrent_scoped_marker
        if expected_selected_identity is not None or concurrent_scoped_marker(output) is not None:
            return {"processed": False, "reason": "canonical_render_claim_conflict", "output_record_id": output["id"]}
        from render.concurrent_harvest import harvest
        return harvest(client, output, RemotionClient(get_render_server_url(client)),
                       dry_run=dry_run, expected_existing_job_id=expected_existing_job_id)
    if expected_existing_job_id is not None and (
            not _exact_existing_completion_allowed(output, expected_existing_job_id, expected_selected_identity)):
        return {"processed":False,"reason":"r5_exact_completion_precondition_changed",
                "output_record_id":output["id"]}
    # An exact replay must not upload a previously finalized artifact again.
    if (field_str(output, "Render_Status") == "Rendered"
            and field_str(output, "Final_File_URL")
            and field_str(output, "Studio_Preview_URL")):
        return {"processed": False, "reason": "r5_already_finalized",
                "output_record_id": output["id"]}

    remotion = RemotionClient(get_render_server_url(client))
    keyed_binding = None
    terminal_proof = None
    from render.scoped_mix_4324 import marker as scoped_mix_marker, attached_binding
    scoped_marker = scoped_mix_marker(output)
    scoped = bool(scoped_marker and scoped_marker.get("state") != "completed")
    if scoped:
        from render.selected_photo_harvest import read_status, read_media, read_terminal_proof, KeyedRenderMissing
        if expected_selected_identity is not None:
            return {"processed": False, "reason": "scoped_mix_selected_photo_conflict", "output_record_id": output["id"]}
        try:
            keyed_binding = attached_binding(client, current, expected_job_id, status_url)
            status = read_status(keyed_binding)
        except KeyedRenderMissing:
            # The same authenticated provider key may reconcile a vanished
            # in-memory job. Never allocate a new claim or expected job.
            if dry_run or expected_existing_job_id is not None:
                return {"processed": False, "dry_run": dry_run, "reason": "scoped_mix_renderer_missing", "output_record_id": output["id"]}
            try:
                from render.scoped_mix_4324 import _receipt
                receipt = _receipt(client, keyed_binding["claim_id"])
                fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, output["id"])
                if attached_binding(client, fresh, expected_job_id, status_url) != keyed_binding:
                    raise RuntimeError("Scoped mix binding changed")
                recovered = remotion.post_selected_photo_render(receipt["payload"], keyed_binding["claim_id"],
                                                                 expected_job_id=expected_job_id)
                if recovered.get("statusUrl") != status_url or recovered.get("renderUrl") != keyed_binding["render_url"]:
                    raise RuntimeError("Scoped mix recovered job changed")
                return {"processed": False, "reason": "scoped_mix_same_job_reconciled", "output_record_id": output["id"]}
            except Exception:
                return {"processed": False, "reason": "scoped_mix_recovery_unverified", "output_record_id": output["id"]}
        except Exception:
            return {"processed": False, "reason": "scoped_mix_renderer_outcome_unverified", "output_record_id": output["id"]}
    elif expected_selected_identity is not None:
        from render.selected_photo_harvest import exact_binding, read_status, read_media, read_terminal_proof, KeyedRenderMissing
        try:
            keyed_binding = exact_binding(current, expected_selected_identity, expected_job_id, status_url)
            status = read_status(keyed_binding)
        except KeyedRenderMissing:
            if dry_run or expected_existing_job_id is not None:
                # Exact completion is harvest-only, even on an authenticated
                # absence. Normal keyed recovery retains its existing path.
                return {"processed": False, "dry_run": dry_run, "reason": "selected_photo_renderer_missing",
                        "output_record_id": output["id"]}
            from studio_produce.selected_photo_r4_launch import recover_attached_render
            from render.remotion_client import SelectedPhotoRecoveryBlocked
            from studio_produce.selected_photo_r5_outcome import commit_r5_outcome
            fresh, stale_error = _current_or_stale(
                client, output["id"], expected_job_id=expected_job_id,
                expected_status_url=expected_status_url,
                expected_selected_identity=expected_selected_identity,
            )
            if stale_error:
                return {"processed": False, "reason": "stale_render_completion", "error": stale_error,
                        "output_record_id": output["id"]}
            messages = {
                "render_recovery_legacy_claim": "QA: historical render lacks restart ownership evidence.",
                "render_recovery_subprocess_unverified": "QA: interrupted renderer subprocess outcome unverified; no duplicate launched.",
                "render_recovery_exhausted": "QA: bounded pre-render recovery attempts exhausted.",
                "render_recovery_expected_job_conflict": "QA: canonical renderer admission receipt conflicts or is missing.",
            }
            bag = (fresh.get("_selected_photo_output_snapshot") or {}).get("error_messages") or {}
            if bag.get("Final_File_Error_Message") in messages.values():
                # Continue polling for a verified terminal journal but do not
                # repeatedly POST an immutable unsafe/exhausted recovery.
                return {"processed": False, "reason": "selected_photo_recovery_requires_qa",
                        "output_record_id": output["id"]}
            try:
                recovered = recover_attached_render(client, remotion, fresh, expected_selected_identity, keyed_binding)
                return {"processed": False, "reason": "selected_photo_same_job_recovered",
                        "job_id": recovered["jobId"], "output_record_id": output["id"]}
            except SelectedPhotoRecoveryBlocked as exc:
                detail = messages.get(str(exc))
                if detail:
                    try:
                        commit_r5_outcome(client, fresh, expected_selected_identity,
                                          job_id=expected_job_id, status_url=expected_status_url,
                                          outcome="harvest_retry", message=detail)
                    except Exception:
                        return {"processed": False, "reason": "selected_photo_recovery_status_unverified",
                                "output_record_id": output["id"]}
                return {"processed": False, "reason": str(exc), "output_record_id": output["id"]}
            except Exception:
                return {"processed": False, "reason": "selected_photo_renderer_recovery_unverified",
                        "output_record_id": output["id"]}
        except Exception as exc:
            return {"processed": False, "reason": "selected_photo_renderer_outcome_unverified",
                    "error": str(exc), "output_record_id": output["id"]}
    else:
        # This is a provider GET only. Isolate a failed read so one unavailable
        # job does not abort the remaining R5 batch; no identity or status
        # mutation is authorized by an unverified provider response.
        import requests
        try:
            status = remotion.get_status(status_url)
        except (requests.RequestException, RuntimeError, ValueError) as exc:
            return {"processed": False, "reason": "renderer_status_unverified",
                    "error": type(exc).__name__, "output_record_id": output["id"]}
    if not isinstance(status, dict):
        return {"processed": False, "reason": "renderer_status_unverified",
                "output_record_id": output["id"]}
    route = _classify_status(status)
    payload = _status_payload(status)
    if payload.get("jobId") not in (None, "", expected_job_id):
        return {"processed": False,
                "reason": ("selected_photo_render_job_mismatch" if expected_selected_identity is not None
                           else "renderer_job_mismatch"), "output_record_id": output["id"]}

    preview = {
        "output_record_id": output["id"],
        "output_id": field_str(output, "Output_ID"),
        "route": route,
        "remotion_status": payload.get("status"),
        "make_scenario_id": MAKE_SCENARIO_ID,
        "make_scenario_name": MAKE_SCENARIO_NAME,
    }

    if expected_existing_job_id is not None and (
            route != "complete" or payload.get("jobId") != expected_existing_job_id):
        return {"processed":False,"reason":"r5_exact_terminal_completion_unverified",**preview}

    if dry_run:
        if expected_existing_job_id is not None and keyed_binding is not None:
            try:
                read_terminal_proof(keyed_binding, "completed")
            except Exception:
                return {"processed": False, "dry_run": True,
                        "reason": "selected_photo_terminal_proof_unverified", **preview}
        return {"processed": False, "dry_run": True, **preview}

    if route == "processing":
        return {"processed": False, "reason": "still_rendering", **preview}

    if keyed_binding is not None:
        try:
            terminal_proof = read_terminal_proof(keyed_binding, "completed" if route == "complete" else "failed")
        except Exception as exc:
            return {"processed": False, "reason": "selected_photo_terminal_proof_unverified",
                    "error": str(exc), **preview}

    def selected_outcome(current, outcome, message=""):
        from studio_produce.selected_photo_r5_outcome import commit_r5_outcome
        try:
            commit_r5_outcome(client, current, expected_selected_identity,
                              job_id=expected_job_id, status_url=expected_status_url,
                              outcome=outcome, message=message)
        except Exception as exc:
            return {"processed": False, "reason": "selected_photo_r5_outcome_unverified",
                    "error": str(exc), **preview}
        return None

    if route == "failed":
        current, stale_error = _current_or_stale(
            client,
            output["id"],
            expected_job_id=expected_job_id,
            expected_status_url=expected_status_url,
            expected_selected_identity=expected_selected_identity,
        )
        if stale_error:
            return {
                "processed": False,
                "reason": "stale_render_completion",
                "error": stale_error,
                **preview,
            }
        error = str(payload.get("error") or payload.get("message") or "Renderer reported failed status.")
        if expected_selected_identity is not None:
            uncertain = selected_outcome(current, "provider_failed", error)
            if uncertain is not None:
                return uncertain
        else:
            client.update_record(
                PLATFORM_OUTPUTS_TABLE,
                output["id"],
                {
                    "Render_Status": "Failed",
                    "Remotion_Error_Message": error,
                    "Final_File_Error_Message": f"Render failed before Google Drive upload: {error}",
                },
            )
        return {"processed": True, "route": "failed", **preview}

    render_url = str(payload.get("renderUrl") or field_str(output, "Render_Server_URL"))
    job_id = str(payload.get("jobId") or field_str(output, "Remotion_Job_ID"))
    if source_receipt(output) is not None and job_id != expected_job_id:
        return {"processed": False, "reason": "selected_photo_render_job_mismatch", **preview}

    if expected_selected_identity is not None:
        current, stale_error = _current_or_stale(
            client, output["id"], expected_job_id=expected_job_id,
            expected_status_url=expected_status_url,
            expected_selected_identity=expected_selected_identity,
        )
        if stale_error:
            return {"processed":False,"reason":"stale_render_completion","error":stale_error,**preview}
        if expected_existing_job_id is not None and not _exact_existing_completion_allowed(
                current, expected_existing_job_id, expected_selected_identity):
            return {"processed": False, "reason": "r5_exact_completion_precondition_changed", **preview}
        uncertain = selected_outcome(current, "uploading")
        if uncertain is not None:
            return uncertain
    else:
        if expected_existing_job_id is not None:
            current, stale_error = _current_or_stale(
                client, output["id"], expected_job_id=expected_job_id,
                expected_status_url=expected_status_url,
                expected_selected_identity=expected_selected_identity)
            if stale_error or not _exact_existing_completion_allowed(current, expected_existing_job_id):
                return {"processed":False,"reason":"r5_exact_completion_precondition_changed",**preview}
        client.update_record(
            PLATFORM_OUTPUTS_TABLE,
            output["id"],
            {
                "Render_Status": "Rendering",
                "Final_File_Storage_Status": "Uploading",
                "Final_File_Error_Message": "",
                "Remotion_Error_Message": "",
                "Output_Status": "In Production",
                "Output_Filename": field_str(output, "Output_Filename"),
                "Remotion_Props_JSON": (json.dumps(field(output, "Remotion_Props_JSON"))
                    if expected_selected_identity is not None and isinstance(field(output, "Remotion_Props_JSON"), dict)
                    else field_str(output, "Remotion_Props_JSON")),
                "Render_Server_URL": render_url,
                "Remotion_Job_ID": job_id,
                "Remotion_Status_URL": status_url,
            },
        )

    # Ordinary legacy R5 (including older scoped mixes without their own
    # reservation) uses one durable Drive identity. Canonically keyed R5,
    # selected-photo R5 and newer scoped/corrective reservations stay separate.
    ordinary_reservation = None
    ordinary_attempt = False
    try:
        if keyed_binding is not None:
            try:
                # Recheck the canonical binding after the Uploading CAS.
                current, stale_error = _current_or_stale(
                    client, output["id"], expected_job_id=expected_job_id,
                    expected_status_url=expected_status_url,
                    expected_selected_identity=expected_selected_identity,
                )
                if stale_error:
                    raise RuntimeError("Canonical keyed render changed")
                fresh_binding = (attached_binding(client,current,expected_job_id,expected_status_url)
                                 if scoped else exact_binding(current, expected_selected_identity, expected_job_id,expected_status_url))
                if fresh_binding != keyed_binding:
                    raise RuntimeError("Canonical keyed render binding changed")
                mp4_bytes = read_media(keyed_binding, terminal_proof)
            except Exception as exc:
                return {"processed": False, "reason": "selected_photo_render_artifact_unverified",
                        "error": str(exc), **preview}
        else:
            mp4_bytes = remotion.download_render(render_url)
        from render.media_quality import MediaContractError, MediaProbeDeferred, verify_rendered_media, RECEIPT_FIELD

        try:
            media_receipt = verify_rendered_media(output, mp4_bytes, job_id=job_id)
        except MediaProbeDeferred:
            return {"processed": False, "reason": "r5_harvest_capacity_deferred",
                    "detail": "render_media_probe_capacity", **preview}
        except MediaContractError as exc:
            current, stale_error = _current_or_stale(
                client, output["id"], expected_job_id=expected_job_id,
                expected_status_url=expected_status_url,
                expected_selected_identity=expected_selected_identity,
            )
            if stale_error:
                return {"processed": False, "reason": "stale_render_completion", "error": stale_error, **preview}
            # Keep the exact failed job for diagnosis; do not upload or admit it.
            if expected_selected_identity is not None:
                uncertain = selected_outcome(current, "media_blocked", str(exc))
                if uncertain is not None:
                    return uncertain
            else:
                client.update_record(PLATFORM_OUTPUTS_TABLE, output["id"], {
                    "Render_Status": "Blocked",
                    "Output_Status": "In Production",
                    "Final_File_Storage_Status": "",
                    "Final_File_Error_Message": str(exc),
                    "Remotion_Error_Message": str(exc),
                    RECEIPT_FIELD: "",
                }, typecast=True)
            return {"processed": False, "reason": "encoded_media_integrity_blocked",
                    "error": str(exc), **preview}
        if scoped:
            proof = json.loads(media_receipt.get(RECEIPT_FIELD) or "{}")
            artifact = (terminal_proof or {}).get("artifact") or {}
            if (proof.get("job_id") != job_id or proof.get("sha256") != artifact.get("sha256")
                    or proof.get("size_bytes") != artifact.get("size_bytes")):
                return {"processed": False, "reason": "scoped_mix_terminal_media_conflict", **preview}
        drive = GoogleDriveClient()
        folder_id = get_google_drive_folder_id(client)
        filename = field_str(output, "Output_Filename") or f"{output['id']}.mp4"
        if expected_selected_identity is not None:
            from studio_produce.selected_photo_artifact_reservation import reserve_artifact, verify_reservation_readback
            current, stale_error = _current_or_stale(
                client, output["id"], expected_job_id=expected_job_id,
                expected_status_url=expected_status_url, expected_selected_identity=expected_selected_identity,
            )
            if stale_error:
                return {"processed": False, "reason": "stale_render_completion", "error": stale_error, **preview}
            try:
                proof = json.loads(media_receipt[RECEIPT_FIELD])
                if (proof.get("job_id") != job_id or proof.get("sha256") != hashlib.sha256(mp4_bytes).hexdigest()
                        or proof.get("size_bytes") != len(mp4_bytes)):
                    raise RuntimeError("selected-photo media proof mismatch")
                args = dict(job_id=job_id, status_url=expected_status_url,
                            folder_id=folder_id, filename=filename, content=mp4_bytes)
                reservation = reserve_artifact(client, current, expected_selected_identity,
                                               allocate_id=drive.generate_file_id, **args)
                current, stale_error = _current_or_stale(
                    client, output["id"], expected_job_id=expected_job_id,
                    expected_status_url=expected_status_url, expected_selected_identity=expected_selected_identity,
                )
                if stale_error:
                    return {"processed": False, "reason": "stale_render_completion", "error": stale_error, **preview}
                verify_reservation_readback(current, expected_selected_identity, reservation, **args)
            except Exception as exc:
                # The reservation may already exist. Never create media until
                # its canonical identity has been independently read back.
                return {"processed": False, "reason": "selected_photo_artifact_reservation_unverified",
                        "error": str(exc), **preview}
            drive_file = drive.ensure_reserved_video(folder_id, filename, mp4_bytes,
                                                     reserved_id=reservation["drive_id"])
            if drive_file.get("id") != reservation["drive_id"]:
                return {"processed": False, "reason": "selected_photo_drive_receipt_unverified", **preview}
        elif scoped and (scoped_marker.get("source_identity") is not None or scoped_marker.get("corrective") is True):
            from render.scoped_mix_4324 import reserve_story_artifact
            try:
                reservation = reserve_story_artifact(
                    client, output, job_id=job_id, status_url=expected_status_url,
                    folder_id=folder_id, filename=filename, content=mp4_bytes,
                    allocate_id=drive.generate_file_id)
                drive_file = drive.ensure_reserved_video(folder_id, filename, mp4_bytes,
                                                         reserved_id=reservation["drive_id"])
                if drive_file.get("id") != reservation["drive_id"]:
                    raise RuntimeError("Scoped Story Drive ID changed")
            except Exception:
                return {"processed": False, "reason": "scoped_story_artifact_unverified", **preview}
        else:
            ordinary_attempt = True
            from r5.final_artifact_reservation import reserve_artifact, verify_reservation
            ordinary_args = dict(output_record_id=output["id"], job_id=job_id,
                                 status_url=expected_status_url, folder_id=folder_id,
                                 filename=filename, content=mp4_bytes)
            try:
                current, stale_error = _current_or_stale(
                    client, output["id"], expected_job_id=expected_job_id,
                    expected_status_url=expected_status_url, expected_selected_identity=None)
                if stale_error:
                    return {"processed": False, "reason": "stale_render_completion",
                            "error": stale_error, **preview}
                # A pre-existing unbound artifact is ambiguous, not permission
                # to create a second file. Leave it for exact reconciliation.
                if any(field_str(current, k) for k in (
                        "Final_File_ID", "Final_File_URL", "Studio_Preview_URL")):
                    return {"processed": False, "reason": "r5_existing_artifact_requires_reconciliation", **preview}
                ordinary_reservation = reserve_artifact(
                    client, allocate_id=drive.generate_file_id, **ordinary_args)
                current, stale_error = _current_or_stale(
                    client, output["id"], expected_job_id=expected_job_id,
                    expected_status_url=expected_status_url, expected_selected_identity=None)
                if stale_error:
                    return {"processed": False, "reason": "stale_render_completion",
                            "error": stale_error, **preview}
                verify_reservation(client, ordinary_reservation, **ordinary_args)
                drive_file = drive.ensure_reserved_video(
                    folder_id, filename, mp4_bytes, reserved_id=ordinary_reservation["drive_id"])
                if drive_file.get("id") != ordinary_reservation["drive_id"]:
                    return {"processed": False, "reason": "r5_drive_receipt_unverified", **preview}
            except Exception as exc:
                # Lost reservation/provider acknowledgments must not demote or
                # clear the saved job. A later exact poll reuses the same ID.
                return {"processed": False, "reason": "r5_artifact_reservation_unverified",
                        "error": str(exc), **preview}
        file_id = str(drive_file.get("id") or "")
        drive_link = f"https://drive.google.com/file/d/{file_id}/view" if file_id else ""

        current, stale_error = _current_or_stale(
            client,
            output["id"],
            expected_job_id=expected_job_id,
            expected_status_url=expected_status_url,
            expected_selected_identity=expected_selected_identity,
        )
        if stale_error:
            return {
                "processed": False,
                "reason": "stale_render_completion",
                "error": stale_error,
                "drive_file_id": file_id,
                **preview,
            }

        preview_proof = None
        if expected_selected_identity is not None:
            try:
                verify_reservation_readback(current, expected_selected_identity, reservation, **args)
                preview_key, preview_url, preview_proof = _ensure_versioned_preview(
                    client, output_id=output["id"], content=mp4_bytes, job_id=job_id,
                )
                if (preview_proof.get("schema") != "studio.r2-render-preview.1"
                        or preview_proof.get("key") != preview_key
                        or preview_proof.get("sha256") != reservation["sha256"]
                        or preview_proof.get("size_bytes") != reservation["size_bytes"]):
                    raise RuntimeError("Versioned render preview proof mismatch")
            except Exception as exc:
                # Never advance review on a missing, ambiguous, or conflicting
                # preview. Preserve Drive and the reservation for exact retry.
                return {"processed": False, "reason": "selected_photo_preview_unverified",
                        "error": str(exc), "drive_file_id": file_id, **preview}
        else:
            # Photo-sequence / non-selected-photo finals still use job-revision
            # preview keys. Prefer the idempotent ensure path when a Remotion
            # job id is present so R5 retries do not 412-block on an existing
            # matching preview (Geneva Stories / FB Reel race).
            revision = str(job_id or expected_job_id or "").strip()
            if revision.startswith("job-"):
                preview_key, preview_url, preview_proof = _ensure_versioned_preview(
                    client, output_id=output["id"], content=mp4_bytes, job_id=revision,
                )
            else:
                preview_key, preview_url = _upload_preview(
                    client,
                    output_id=output["id"],
                    content=mp4_bytes,
                    revision_token=revision or None,
                )

        current, stale_error = _current_or_stale(
            client,
            output["id"],
            expected_job_id=expected_job_id,
            expected_status_url=expected_status_url,
            expected_selected_identity=expected_selected_identity,
        )
        if stale_error:
            return {
                "processed": False,
                "reason": "stale_render_completion",
                "error": stale_error,
                "drive_file_id": file_id,
                "orphan_preview_key": preview_key,
                **preview,
            }

        # Persist exact cleanup enrollment BEFORE committing the final artifact.
        # The existing native spool verifies canonical/Drive identity afresh;
        # this intent contains no release proof and authorizes no deletion.
        native_precommit_enrolled = False
        native_preview_transition = None
        if payload.get("artifactLifecycle") == 1 and not field_str(output, "Test_Run_ID"):
            from quality_agent.artifact_release import enabled, stage_enrollment
            if enabled():
                try:
                    native_preview_transition = stage_enrollment({
                        "job_id": job_id, "filename": payload.get("filename"),
                        "output_id": output["id"], "drive_file_id": file_id,
                        "preview_key": preview_key, "final_url": drive_link,
                        "sha256": hashlib.sha256(mp4_bytes).hexdigest(),
                        "drive_md5": hashlib.md5(mp4_bytes, usedforsecurity=False).hexdigest(),
                        "size_bytes": len(mp4_bytes),
                    }, preview_receipt=(preview_proof or {}).get("native_preview_receipt"),
                        previous_preview_key=field_str(current, "Studio_Preview_R2_Key"),
                        previous_preview_url=field_str(current, "Studio_Preview_URL"))
                    native_precommit_enrolled = True
                except Exception:
                    # Final media may already be staged under an exact reservation.
                    # Preserve it for existing R5 reconciliation; do not publish
                    # an unowned completion or create another artifact.
                    return {"processed": False, "reason": "r5_cleanup_enrollment_unverified",
                            "drive_file_id": file_id, "orphan_preview_key": preview_key, **preview}

        completed_at = _now_iso()
        if media_receipt:
            proof = json.loads(media_receipt[RECEIPT_FIELD])
            proof.update(preview_url=preview_url, drive_file_id=file_id)
            if preview_proof is not None:
                proof["r2_preview_proof"] = preview_proof
            if terminal_proof is not None:
                proof["renderer_terminal_proof"] = terminal_proof
            if native_preview_transition is not None:
                # First producer observation, committed with existing final
                # media proof; not publication or release authority.
                proof["native_preview_transition"] = native_preview_transition
            media_receipt[RECEIPT_FIELD] = json.dumps(proof, separators=(",", ":"))
        if expected_selected_identity is not None:
            from studio_produce.selected_photo_finalization import commit_selected_photo_finalization
            from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
            try:
                verify_reservation_readback(current, expected_selected_identity, reservation, **args)
                if file_id != reservation["drive_id"]:
                    raise SelectedPhotoJobConflict("selected-photo finalization Drive identity changed")
                commit_selected_photo_finalization(
                    client, current, expected_selected_identity,
                    job_id=job_id, status_url=expected_status_url,
                    file_id=file_id, preview_url=preview_url, preview_key=preview_key,
                    media_proof=json.loads(media_receipt.get(RECEIPT_FIELD) or "{}"),
                )
            except Exception as exc:
                # An ambiguous RPC may have committed. Preserve the remote
                # artifact and let the next exact read reconcile it. No
                # unfenced error write or destructive compensation.
                return {"processed": False, "reason": "selected_photo_finalization_unverified",
                        "error": str(exc), "drive_file_id": file_id,
                        "orphan_preview_key": preview_key, **preview}
        else:
            if ordinary_reservation is not None:
                try:
                    verify_reservation(client, ordinary_reservation, **ordinary_args)
                    if file_id != ordinary_reservation["drive_id"]:
                        raise RuntimeError("ordinary R5 reserved Drive identity changed")
                    if preview_proof is not None and (
                            preview_proof.get("sha256") != ordinary_reservation["sha256"]
                            or preview_proof.get("size_bytes") != ordinary_reservation["size_bytes"]
                            or preview_proof.get("key") != preview_key):
                        raise RuntimeError("ordinary R5 preview identity changed")
                except Exception as exc:
                    return {"processed": False, "reason": "r5_finalization_reservation_unverified",
                            "error": str(exc), "drive_file_id": file_id,
                            "orphan_preview_key": preview_key, **preview}
            if expected_existing_job_id is not None and not _exact_existing_completion_allowed(current, expected_existing_job_id):
                return {"processed":False,"reason":"r5_exact_completion_precondition_changed",
                        "drive_file_id":file_id,"orphan_preview_key":preview_key,**preview}
            client.update_record(
                PLATFORM_OUTPUTS_TABLE,
                output["id"],
                {
                    "Final_File_Error_Message": "",
                    "Remotion_Error_Message": "",
                    "Final_File_ID": file_id,
                    "Output_Status": output_status_after_successful_render(current),
                    "Final_File_Storage_Status": "Uploaded",
                    "Output_URL": drive_link,
                    "Final_File_URL": drive_link,
                    "Studio_Preview_URL": preview_url,
                    "Studio_Preview_R2_Key": preview_key,
                    "Studio_Preview_Updated_At": completed_at,
                    "Render_Status": "Rendered",
                    **media_receipt,
                    **review_fields_after_successful_render(current),
                },
            )
    

        # Read back both finalization paths. Legacy compensation is retained.
        # Airtable does not expose compare-and-swap updates. Re-read after the
        # final artifact write so a creative edit/new R4 job that won the tiny
        # check/write race cannot be left pointing at this stale render. The
        # finalizer deliberately does not rewrite job identity fields above.
        committed, post_write_stale = _current_or_stale(
            client,
            output["id"],
            expected_job_id=expected_job_id,
            expected_status_url=expected_status_url,
            expected_selected_identity=expected_selected_identity,
        )
        if post_write_stale:
            if expected_selected_identity is not None:
                return {"processed": False, "reason": "selected_photo_finalization_readback_changed",
                        "error": post_write_stale, "drive_file_id": file_id,
                        "orphan_preview_key": preview_key, **preview}
            cleanup = stale_finalization_cleanup_fields(
                committed,
                expected_job_id=expected_job_id,
                drive_file_id=file_id,
                drive_link=drive_link,
                preview_key=preview_key,
                preview_url=preview_url,
            )
            if cleanup:
                client.update_record(
                    PLATFORM_OUTPUTS_TABLE,
                    output["id"],
                    cleanup,
                    typecast=True,
                )
            # Retain exact reserved media for reconciliation. Existing
            # selective stale-pointer compensation remains in force.
            if ordinary_reservation is None:
                try:
                    remotion.cleanup_job(job_id, filename=field_str(current, "Output_Filename") or None)
                except Exception:
                    pass
            return {
                "processed": False,
                "reason": "stale_render_completion_post_write",
                "error": post_write_stale,
                "drive_file_id": file_id,
                "orphan_preview_key": preview_key,
                "stale_artifacts_compensated": bool(cleanup),
                **preview,
            }

        if ordinary_reservation is not None:
            from render.media_quality import committed_render_receipt_matches
            if (field_str(committed, "Final_File_ID") != file_id
                    or field_str(committed, "Final_File_URL") != drive_link
                    or field_str(committed, "Studio_Preview_URL") != preview_url
                    or field_str(committed, "Studio_Preview_R2_Key") != preview_key
                    or field_str(committed, "Final_File_Storage_Status") != "Uploaded"
                    or field_str(committed, "Render_Status") != "Rendered"
                    or not committed_render_receipt_matches(committed, job_id=job_id)):
                return {"processed": False, "reason": "r5_finalization_readback_unverified",
                        "drive_file_id": file_id, **preview}

        # A release is optional housekeeping and must never reverse a durable
        # finalization. Exact canonical and provider readback is required.
        try:
            committed_identity = (field_str(committed, "Remotion_Job_ID") == job_id
                and field_str(committed, "Final_File_ID") == file_id
                and field_str(committed, "Final_File_URL") == drive_link
                and field_str(committed, "Studio_Preview_R2_Key") == preview_key
                and field_str(committed, "Final_File_Storage_Status") == "Uploaded")
            if not native_precommit_enrolled and committed_identity and preview_key and payload.get("artifactLifecycle") == 1:
                remote = drive.get_file(file_id, fields="id,size,md5Checksum,trashed")
                if (remote.get("id") == file_id and remote.get("trashed") is False
                        and str(remote.get("size")) == str(len(mp4_bytes))
                        and remote.get("md5Checksum") == hashlib.md5(mp4_bytes, usedforsecurity=False).hexdigest()):
                    release={
                        "job_id": job_id, "filename": payload.get("filename"),
                        "output_id": output["id"], "drive_file_id": file_id,
                        "preview_key": preview_key, "sha256": hashlib.sha256(mp4_bytes).hexdigest(),
                        "size_bytes": len(mp4_bytes), "canonical_readback": True, "drive_readback": True,
                    }
                    from quality_agent.artifact_release import enabled, enqueue
                    if enabled() and not field_str(output, "Test_Run_ID"):
                        enqueue({**release,"final_url":drive_link,"drive_md5":hashlib.md5(mp4_bytes,usedforsecurity=False).hexdigest()})
                    else:
                        remotion.cleanup_job(job_id,filename=str(payload.get("filename") or ""),release=release)
        except Exception:
            __import__("logging").getLogger("pipeline-runner.quality-artifact-release").warning("QA_ARTIFACT_RELEASE_3498 state=enqueue_or_readback_unverified deletion_authority=false")
    except Exception as exc:
        if ordinary_attempt:
            # The provider or canonical write may have succeeded despite a lost
            # acknowledgement. Do not fall through to legacy Failed/cleanup.
            return {"processed": False, "reason": "r5_reserved_artifact_reconciliation_required",
                    "error": str(exc), **preview}
        message = str(exc) or "Render completed, but final Google Drive upload did not complete."
        current, stale_error = _current_or_stale(
            client,
            output["id"],
            expected_job_id=expected_job_id,
            expected_status_url=expected_status_url,
            expected_selected_identity=expected_selected_identity,
        )
        if stale_error:
            if expected_selected_identity is not None:
                return {"processed":False,"reason":"stale_render_completion","error":stale_error,**preview}
            try:
                remotion.cleanup_job(job_id, filename=field_str(output, "Output_Filename") or None)
            except Exception:
                pass
            return {
                "processed": False,
                "reason": "stale_render_completion",
                "error": stale_error,
                **preview,
            }
        existing_url = field_str(current, "Final_File_URL")
        same_job = field_str(current, "Remotion_Job_ID") == job_id
        if existing_url and "404" in message.lower() and same_job:
            from render.media_quality import committed_render_receipt_matches
            if expected_selected_identity is not None:
                # A saved URL is not a new authorization to advance review.
                # Only an already committed, exact artifact is a success.
                if (field_str(current,"Render_Status") == "Rendered"
                        and committed_render_receipt_matches(current,job_id=job_id)):
                    return {"processed": True,"route":"complete",
                            "drive_file_id":field_str(current,"Final_File_ID"),
                            "studio_preview_url":field_str(current,"Studio_Preview_URL"),**preview}
                return {"processed":False,"reason":"selected_photo_finalization_requires_reconciliation",
                        "error":message,**preview}
            if not committed_render_receipt_matches(current, job_id=job_id):
                # An old URL is not evidence that the current render passed QA.
                # Do not turn an unavailable new render into a reviewable item.
                reason = "R5 final artifact unavailable; exact committed media proof missing or stale"
                if field_str(current, "Review_Status").lower() != "approved" and not (
                        field_str(current, "Published_At") or field_str(current, "Platform_Post_URL")):
                    client.update_record(PLATFORM_OUTPUTS_TABLE, output["id"], {
                        "Render_Status": "Blocked",
                        "Output_Status": "In Production",
                        "Final_File_Error_Message": reason,
                    }, typecast=True)
                return {"processed": False, "reason": "encoded_media_receipt_unverified",
                        "error": reason, **preview}
            client.update_record(
                PLATFORM_OUTPUTS_TABLE,
                output["id"],
                {
                    "Render_Status": "Rendered",
                    "Output_Status": output_status_after_successful_render(current),
                    "Final_File_Error_Message": "",
                    "Remotion_Error_Message": "",
                    **review_fields_after_successful_render(current),
                },
                typecast=True,
            )
            return {
                "processed": True,
                "route": "complete",
                "drive_file_id": field_str(current, "Final_File_ID"),
                "studio_preview_url": field_str(current, "Studio_Preview_URL"),
                **preview,
            }
        transient = any(
            needle in message.lower()
            for needle in (
                "timed out",
                "timeout",
                "connection reset",
                "connection aborted",
                "remote disconnected",
                "connectionpool",
                "temporarily unavailable",
                "404",
                "502",
                "503",
                "504",
            )
        )
        # Keep Remotion's completed job harvestable. A read-timeout while copying
        # the MP4 must not permanently mark the output Failed / Blocked.
        current, stale_error = _current_or_stale(
            client,
            output["id"],
            expected_job_id=expected_job_id,
            expected_status_url=expected_status_url,
            expected_selected_identity=expected_selected_identity,
        )
        if stale_error:
            return {
                "processed": False,
                "reason": "stale_render_completion",
                "error": stale_error,
                **preview,
            }
        if expected_selected_identity is not None:
            uncertain = selected_outcome(current, "harvest_retry" if transient else "harvest_failed", message)
            if uncertain is not None:
                return uncertain
        else:
            client.update_record(
                PLATFORM_OUTPUTS_TABLE,
                output["id"],
                {
                    "Render_Status": "Rendering" if transient else "Failed",
                    "Final_File_Error_Message": message,
                    "Output_Status": "In Production",
                },
            )
        raise

    return {
        "processed": True,
        "route": "complete",
        "drive_file_id": file_id,
        "studio_preview_url": preview_url,
        **preview,
    }


def process_one(
    *,
    output_record_id: str | None = None,
    test_run_id: str | None = None,
    dry_run: bool = False,
) -> dict[str, Any]:
    client = AirtableClient()
    if output_record_id:
        output = client.get_r5_discovery_record(output_record_id)
        output_test = field_str(output, "Test_Run_ID")
        if test_run_id and output_test != test_run_id:
            return {
                "processed": False,
                "reason": "no_rendering_platform_output",
                "make_scenario_id": MAKE_SCENARIO_ID,
            }
        if not test_run_id and output_test:
            return {
                "processed": False,
                "reason": "no_rendering_platform_output",
                "make_scenario_id": MAKE_SCENARIO_ID,
            }
        return process_one_output(client, output, dry_run=dry_run)
    return process_batch(test_run_id=test_run_id, max_runs=1, dry_run=dry_run)[0]


def process_batch(
    *,
    output_record_id: str | None = None,
    test_run_id: str | None = None,
    max_runs: int = MAX_RECORDS,
    dry_run: bool = False,
    expected_existing_job_id: str | None = None,
) -> list[dict[str, Any]]:
    if expected_existing_job_id is not None:
        import re
        if (not output_record_id or test_run_id or max_runs != 1
                or not re.fullmatch(r"job-[A-Za-z0-9-]{8,120}", expected_existing_job_id)):
            raise ValueError("exact production completion requires one output and valid existing job")
    from studio_produce import workload_governor as governor
    client = AirtableClient()

    def batch(cursor: int | None = None) -> list[dict[str, Any]]:
        kwargs = dict(output_record_id=output_record_id, test_run_id=test_run_id,
                      max_records=max(1, min(max_runs, MAX_RECORDS)))
        if cursor is not None:
            kwargs["after_output_number"] = cursor
        outputs = select_outputs(client, **kwargs)
        if not outputs:
            return [{"processed": False, "reason": "no_rendering_platform_output",
                     "make_scenario_id": MAKE_SCENARIO_ID}]
        results = []
        for row in outputs:
            kwargs = {"dry_run": dry_run}
            if expected_existing_job_id is not None:
                kwargs["expected_existing_job_id"] = expected_existing_job_id
            result = process_one_output(client, row, **kwargs)
            results.append(result)
            if cursor is not None and not dry_run:
                if result.get("reason") == "r5_harvest_capacity_deferred":
                    break  # No attempt occurred; keep this row's place.
                governor.advance_r5_poll_cursor(int(field_str(row, "Output_ID")))
        return results

    if output_record_id or not governor.enabled():
        return batch()
    if dry_run:
        return batch(governor.read_r5_poll_cursor())
    try:
        with governor.resource_slot("r5_poll_batch", limit=1, wait_seconds=0):
            return batch(governor.read_r5_poll_cursor())
    except governor.AdmissionDeferred:
        return [{"processed": False, "reason": "r5_batch_capacity_deferred"}]
