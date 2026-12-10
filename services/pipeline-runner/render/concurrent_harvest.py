"""#4403 ordinary keyed R5 harvest. Never upload a replacement Drive ID."""
from __future__ import annotations

import hashlib
import json
from render.concurrent_claim import (
    MARKER, snapshot, claim_marker, binding_from_output, _read_claim, _rest, _fresh,
)
from render.fields import field_str
from render.media_quality import MediaProbeDeferred
from render.selected_photo_harvest import (
    read_status, read_terminal_proof, read_media, KeyedRenderMissing,
)


def _harvest_rpc(client, output, binding, phase, *, proof=None, reservation=None, media=None, key=None, url=None):
    row = snapshot(output)
    if binding_from_output(output) != binding:
        raise RuntimeError("canonical_harvest_binding_changed")
    result = _rest(client, "rpc/studio_4403_render_harvest", "POST", {
        "p_output_id": row["id"], "p_claim_id": binding["claim_id"],
        "p_expected_output": row, "p_phase": phase, "p_terminal_proof": proof,
        "p_reservation": reservation, "p_media_proof": media,
        "p_preview_key": key, "p_preview_url": url,
    })
    c = result.get("claim") if isinstance(result, dict) else None
    actual = result.get("output") if isinstance(result, dict) else None
    expected_state = "settled" if phase in {"finalize", "fail"} else "attached"
    if (not isinstance(result, dict) or result.get("accepted") is not True
            or not isinstance(c, dict) or not isinstance(actual, dict)
            or c.get("claim_id") != binding["claim_id"] or c.get("job_id") != binding["job_id"]
            or c.get("output_id") != row["id"] or c.get("state") != expected_state
            or actual.get("id") != row["id"] or actual.get("remotion_job_id") != binding["job_id"]):
        raise RuntimeError("canonical_harvest_rpc_unverified")
    if phase in {"reserve", "finalize"} and c.get("artifact_reservation") != reservation:
        raise RuntimeError("canonical_artifact_reservation_conflict")
    if phase in {"finalize", "fail"} and c.get("terminal_proof") != proof:
        raise RuntimeError("canonical_terminal_settlement_conflict")
    return c


def _read_bound_claim(client, output, binding):
    c = _read_claim(client, output)
    if (not c or c.get("state") != "attached" or c.get("claim_id") != binding["claim_id"]
            or c.get("job_id") != binding["job_id"] or c.get("status_url") != binding["status_url"]
            or c.get("render_url") != binding["render_url"] or c.get("payload") != snapshot(output).get("remotion_props")):
        raise RuntimeError("canonical_harvest_claim_conflict")
    return c


def _checked_preview(proof, key, artifact):
    if proof != {"schema": "studio.r2-render-preview.1", "key": key,
                 "sha256": artifact["sha256"], "size_bytes": artifact["size_bytes"]}:
        raise RuntimeError("canonical_preview_readback_conflict")


def _reservation(claim, artifact, folder, filename, allocate):
    basis = {"folder_id": folder, "filename": filename, **artifact}
    prior = claim.get("artifact_reservation")
    if prior is not None:
        if not isinstance(prior, dict) or {k:v for k,v in prior.items() if k != "drive_id"} != basis:
            raise RuntimeError("canonical_artifact_identity_conflict")
        return prior
    return {**basis, "drive_id": allocate()}


def _harvest_complete(client, output, binding, claim, terminal, *, fresh, rpc, download, verify_media,
                      drive, folder, ensure_preview):
    artifact = terminal["artifact"]
    data = download(binding, terminal)
    if hashlib.sha256(data).hexdigest() != artifact["sha256"] or len(data) != artifact["size_bytes"]:
        raise RuntimeError("canonical_render_bytes_conflict")
    receipt = verify_media(output, data, job_id=binding["job_id"])
    proof = json.loads(receipt.get("Studio_Media_Contract_Receipt_JSON") or "{}")
    if (proof.get("job_id") != binding["job_id"] or proof.get("sha256") != artifact["sha256"]
            or proof.get("size_bytes") != artifact["size_bytes"]
            or not isinstance(proof.get("contract"), dict) or not isinstance(proof.get("encoded"), dict)):
        raise RuntimeError("canonical_encoded_media_proof_missing")
    filename = field_str(output, "Output_Filename")
    reservation = _reservation(claim, artifact, folder, filename, drive.generate_file_id)
    current = fresh(client, output)
    rpc(client, current, binding, "reserve", proof=terminal, reservation=reservation)
    current = fresh(client, output)
    persisted = rpc(client, current, binding, "verify")
    if persisted.get("artifact_reservation") != reservation:
        raise RuntimeError("canonical_artifact_reservation_readback_conflict")
    stored = drive.ensure_reserved_video(folder, filename, data, reserved_id=reservation["drive_id"])
    if stored.get("id") != reservation["drive_id"]:
        raise RuntimeError("canonical_drive_readback_conflict")
    current = fresh(client, output)
    verified = rpc(client, current, binding, "verify")
    if verified.get("artifact_reservation") != reservation:
        raise RuntimeError("canonical_artifact_reservation_changed")
    key, url, preview_proof = ensure_preview(client, output_id=output["id"], content=data, job_id=binding["job_id"])
    _checked_preview(preview_proof, key, artifact)
    proof.update(drive_file_id=reservation["drive_id"], preview_url=url, r2_preview_proof=preview_proof,
                 renderer_terminal_proof=terminal)
    current = fresh(client, output)
    rpc(client, current, binding, "finalize", proof=terminal, reservation=reservation, media=proof, key=key, url=url)
    current = fresh(client, output)
    row = snapshot(current)
    bag = row.get("error_messages") or {}
    if (binding_from_output(current) != binding or claim_marker(current).get("state") != "settled"
            or row.get("render_status") != "Rendered" or row.get("output_status") != "Ready for Review"
            or row.get("final_file_url") != f"https://drive.google.com/file/d/{reservation['drive_id']}/view"
            or row.get("studio_preview_url") != url or bag.get("Studio_Preview_R2_Key") != key):
        raise RuntimeError("canonical_harvest_final_readback_conflict")
    # Existing independent artifact-release queue; no deletion authority or
    # publication is created by R5. QA remains a separate consumer.
    try:
        from quality_agent.artifact_release import enabled, enqueue
        if enabled():
            enqueue({"job_id": binding["job_id"], "filename": binding["filename"],
                     "output_id": output["id"], "drive_file_id": reservation["drive_id"],
                     "preview_key": key, "sha256": artifact["sha256"], "size_bytes": artifact["size_bytes"],
                     "canonical_readback": True, "drive_readback": True,
                     "final_url": row["final_file_url"],
                     "drive_md5": hashlib.md5(data, usedforsecurity=False).hexdigest()})
    except Exception:
        pass
    return {"processed": True, "route": "complete", "output_record_id": output["id"],
            "drive_file_id": reservation["drive_id"], "studio_preview_url": url}


def harvest(client, output, remotion, *, dry_run=False, expected_existing_job_id=None):
    result = {"processed": False, "output_record_id": output["id"],
              "reason": "canonical_render_harvest_requires_reconciliation"}
    try:
        from studio_produce import workload_governor as governor
        marker = claim_marker(output)
        if marker and marker.get("state") == "settled":
            return {**result, "reason": "canonical_render_already_settled"}
        if not dry_run and not governor.enabled():
            return {**result, "reason": "r5_governor_required"}
        binding = binding_from_output(output)
        if expected_existing_job_id and expected_existing_job_id != binding["job_id"]:
            return {**result, "reason": "canonical_render_job_mismatch"}
        claim = _read_bound_claim(client, output, binding)
        try:
            status = read_status(binding)["status"]
        except KeyedRenderMissing:
            if dry_run or expected_existing_job_id is not None:
                return {**result, "reason": "canonical_renderer_missing"}
            current = _fresh(client, output)
            c = _harvest_rpc(client, current, binding, "verify")
            if c.get("payload") != claim["payload"]:
                return result
            response = remotion.post_selected_photo_render(claim["payload"], binding["claim_id"],
                                                            expected_job_id=binding["job_id"])
            if (response.get("jobId") != binding["job_id"] or response.get("statusUrl") != binding["status_url"]
                    or response.get("renderUrl") != binding["render_url"]):
                return result
            return {**result, "reason": "canonical_same_job_reconciled"}
        if status not in {"completed", "failed"}:
            return {**result, "reason": "still_rendering"}
        if expected_existing_job_id and status != "completed":
            return {**result, "reason": "r5_exact_terminal_completion_unverified"}
        terminal = read_terminal_proof(binding, status)
        if dry_run:
            return {**result, "dry_run": True, "reason": "canonical_terminal_proof_verified", "status": status}
        if status == "failed":
            current = _fresh(client, output)
            _harvest_rpc(client, current, binding, "fail", proof=terminal)
            current = _fresh(client, output)
            if binding_from_output(current) != binding or claim_marker(current).get("state") != "settled" or snapshot(current).get("render_status") != "Failed":
                return result
            return {"processed": True, "route": "failed", "output_record_id": output["id"]}
        from integrations.google_drive import GoogleDriveClient
        from render.settings import get_google_drive_folder_id
        from render.media_quality import verify_rendered_media
        from r5.processor import _ensure_versioned_preview
        return _harvest_complete(client, output, binding, claim, terminal, fresh=_fresh, rpc=_harvest_rpc,
                                 download=read_media, verify_media=verify_rendered_media, drive=GoogleDriveClient(),
                                 folder=get_google_drive_folder_id(client), ensure_preview=_ensure_versioned_preview)
    except MediaProbeDeferred:
        return {**result, "reason": "r5_harvest_capacity_deferred",
                "detail": "render_media_probe_capacity"}
    except Exception:
        # Do not clear identity, allocate a replacement job, or turn a DB/Drive
        # timeout into a provider failure. The same claim remains recoverable.
        return result
