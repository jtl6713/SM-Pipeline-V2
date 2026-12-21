"""#4403 ordinary R4: one immutable canonical claim, then one keyed renderer POST.

Existing selected-photo/scoped-mix contracts retain their own authority.
Trial off by default. Ambiguous claims never allocate a replacement token.
"""
from __future__ import annotations

import hashlib
import os
import re
from uuid import uuid4, UUID
from render.fields import field, field_str, parse_json_field
from airtable.constants import PLATFORM_OUTPUTS_TABLE

MARKER = "Studio_R4_Render_Claim_4403"
LEDGER = "studio_render_claims_4403"


# Exact owner-approved production source release; explicit override wins.
def trial_enabled():
    override = os.getenv("STUDIO_CONCURRENT_RENDER_TRIAL")
    if override is not None:
        return override.lower() == "true"
    return os.getenv("SUPABASE_URL", "").strip().rstrip("/") == "https://vkwvscgisqsbuwagdvtb.supabase.co"


def claim_marker(output):
    raw = field(output, MARKER)
    if raw is None or raw == "":
        return None
    parsed = parse_json_field(raw)
    return parsed if isinstance(parsed, dict) else {"state": "invalid"}


def producer_claim_route(output):
    """A durable claim outranks legacy status labels, even after trial rollback.

    A settled failed attempt is evidence, not permission to clear its job ID.
    A later independently authorized revision can use its own job identity.
    """
    marker = claim_marker(output)
    if marker is None:
        return None
    state = marker.get("state")
    if state == "claimed":
        return "reconcile"
    if state == "attached":
        return "harvest"
    if state != "settled":
        return "fenced"
    job_id = field_str(output, "Remotion_Job_ID")
    if not marker.get("job_id"):
        return "fenced"
    if job_id == marker["job_id"] and field_str(output, "Render_Status") != "Rendered":
        return "terminal"
    return None


def _uuid(value):
    try:
        return str(UUID(str(value))) == value
    except (TypeError, ValueError, AttributeError):
        return False


def snapshot(output):
    row = output.get("_render_claim_output_snapshot")
    if (not isinstance(row, dict) or not _uuid(row.get("id"))
            or row.get("airtable_record_id") != output.get("id")):
        raise RuntimeError("canonical_render_snapshot_unverified")
    return row


def _rest(client, path, method="GET", body=None):
    from supabase_pipeline import _rest as canonical_rest
    return canonical_rest(client._settings, path, method, body, prefer="return=representation")


def _read_claim(client, output, *, rest=_rest):
    row = snapshot(output)
    m = claim_marker(output)
    if m and m.get("state") != "settled":
        token = m.get("claim_id")
        if not _uuid(token):
            raise RuntimeError("render_claim_marker_unverified")
        path = f"{LEDGER}?claim_id=eq.{token}&output_id=eq.{row['id']}&select=*&limit=2"
    else:
        path = f"{LEDGER}?output_id=eq.{row['id']}&state=in.(claimed,attached)&select=*&limit=2"
    records = rest(client, path)
    if not isinstance(records, list) or len(records) > 1:
        raise RuntimeError("render_claim_lookup_unverified")
    if not records:
        if m and m.get("state") != "settled":
            raise RuntimeError("render_claim_missing")
        return None
    c = records[0]
    if (not isinstance(c, dict) or c.get("output_id") != row["id"]
            or not _uuid(c.get("claim_id")) or c.get("state") not in {"claimed", "attached"}
            or not isinstance(c.get("payload"), dict)
            or (m and m.get("state") != "settled" and m.get("claim_id") != c["claim_id"])):
        raise RuntimeError("render_claim_identity_conflict")
    return c


def _commit(client, output, *, claim_id, group_key, payload, phase, response=None, proof=None, rest=_rest):
    row = snapshot(output)
    response = response or {}
    result = rest(client, "rpc/studio_4403_render_claim", "POST", {
        "p_output_id": row["id"], "p_claim_id": claim_id, "p_expected_output": row,
        "p_group_key": group_key, "p_payload": payload, "p_phase": phase,
        "p_job_id": response.get("jobId"), "p_status_url": response.get("statusUrl"),
        "p_render_url": response.get("renderUrl"), "p_terminal_proof": proof,
    })
    c = result.get("claim") if isinstance(result, dict) else None
    if (not isinstance(result, dict) or result.get("accepted") is not True or not isinstance(c, dict)
            or c.get("claim_id") != claim_id or c.get("output_id") != row["id"]
            or c.get("group_key") != group_key or c.get("payload") != payload
            or c.get("state") != {"claim": "claimed", "attach": "attached", "settle": "settled"}[phase]):
        raise RuntimeError("canonical_render_claim_unconfirmed")
    if phase != "claim" and (c.get("job_id") != response.get("jobId")
            or c.get("status_url") != response.get("statusUrl") or c.get("render_url") != response.get("renderUrl")):
        raise RuntimeError("canonical_render_receipt_conflict")
    if phase == "settle" and c.get("terminal_proof") != proof:
        raise RuntimeError("canonical_render_terminal_proof_conflict")
    return c


def _group(output):
    # A verified different creative revision cannot inherit or contend with
    # the held original wrong-location artifact. Keep one open claim per
    # corrected source group and the global renderer capacity unchanged.
    from studio_produce import queued_governors_recovery as governors
    if output.get("id") in governors.TARGETS:
        if not governors.revised(snapshot(output)):
            raise RuntimeError("governors_source_revision_unverified")
        return governors.GROUP
    # Same content and composition grouping as Worker's queue; isolated
    # first-frame / scoped / finished-video / Story work keeps its own identity.
    from studio_produce.shared_render import is_shared_render_eligible, reservation_only_render_candidate
    if not is_shared_render_eligible(output) or reservation_only_render_candidate(output):
        return None
    parent = snapshot(output).get("content_item_id")
    composition = field_str(output, "Composition_ID")
    if not _uuid(parent) or not composition:
        raise RuntimeError("shared_render_group_unverified")
    return parent + "|" + hashlib.sha256(composition.encode()).hexdigest() + "|9:16"


def _fresh(client, output):
    return client.get_record(PLATFORM_OUTPUTS_TABLE, output["id"])


def _send_and_attach(client, remotion, output, claim, *, commit=_commit, fresh=_fresh):
    token = claim["claim_id"]
    body = claim["payload"]
    group = claim.get("group_key")
    # Revalidate the exact persisted payload and current source/holds
    # immediately before POST. The renderer may replay an existing receipt.
    current = fresh(client, output)
    commit(client, current, claim_id=token, group_key=group, payload=body, phase="claim")
    response = remotion.post_selected_photo_render(body, token)
    current = fresh(client, output)
    commit(client, current, claim_id=token, group_key=group, payload=body, phase="attach", response=response)
    current = fresh(client, output)
    binding = binding_from_output(current)
    if binding["claim_id"] != token or binding["job_id"] != response["jobId"]:
        raise RuntimeError("canonical_render_attach_readback_conflict")
    if snapshot(current).get("remotion_props") != body:
        raise RuntimeError("canonical_render_payload_readback_conflict")
    return response


def launch(client, remotion, output, payload, *, preview=None, commit=_commit, fresh=_fresh, read_claim=_read_claim, group_for=_group):
    result = {**(preview or {}), "processed": False, "output_record_id": output["id"],
              "reason": "canonical_render_launch_requires_reconciliation"}
    try:
        if not trial_enabled() or not remotion.selected_photo_admission_ready():
            return {**result, "reason": "canonical_render_trial_unavailable"}
        current = output
        old = read_claim(client, current)
        if old is not None:
            # Only the original persisted body is ever used for replay.
            if old["state"] != "claimed" or old["payload"] != payload:
                return result
            claim = old
        else:
            claim = commit(client, current, claim_id=str(uuid4()), group_key=group_for(current),
                           payload=payload, phase="claim")
        response = _send_and_attach(client, remotion, current, claim, commit=commit, fresh=fresh)
        return {**(preview or {}), "processed": True, "output_record_id": output["id"], "job_id": response["jobId"]}
    except Exception:
        return result


def reconcile(client, remotion, output, *, commit=_commit, fresh=_fresh, read_claim=_read_claim):
    result = {"processed": False, "output_record_id": output["id"],
              "reason": "canonical_render_launch_requires_reconciliation"}
    try:
        if not trial_enabled() or not remotion.selected_photo_admission_ready():
            return {**result, "reason": "canonical_render_trial_unavailable"}
        claim = read_claim(client, output)
        if not claim or claim["state"] != "claimed":
            return result
        response = _send_and_attach(client, remotion, output, claim, commit=commit, fresh=fresh)
        return {"processed": True, "output_record_id": output["id"], "job_id": response["jobId"]}
    except Exception:
        return result


def binding_from_output(output):
    from render.selected_photo_harvest import validate_binding
    row = snapshot(output)
    m = claim_marker(output)
    bag = row.get("error_messages")
    if (not isinstance(m, dict) or m.get("state") not in {"attached", "settled"}
            or not isinstance(bag, dict) or bag.get(MARKER) != m
            or m.get("job_id") != row.get("remotion_job_id")
            or m.get("status_url") != bag.get("Remotion_Status_URL")):
        raise RuntimeError("canonical_render_binding_unverified")
    url = bag.get("Render_Server_URL")
    binding = {"claim_id": m.get("claim_id"), "job_id": m.get("job_id"), "status_url": m.get("status_url"),
               "render_url": url, "filename": str(url or "").rsplit("/", 1)[-1]}
    validate_binding(binding)
    return binding


def rearm_verified_failure(client, output, *, rest=_rest, fresh=_fresh):
    """Existing Producer/Becky continuation: reserve, never dispatch a retry."""
    result = {"processed": False, "reason": "canonical_failed_claim_recovery_deferred"}
    if not trial_enabled() or os.getenv("STUDIO_CONCURRENT_RENDER_RECOVERY", "").lower() != "true":
        return result
    try:
        from studio_produce import workload_governor as governor
        if not governor.enabled():
            return result
        with governor.resource_slot("render_failed_rearm_4403", limit=1, wait_seconds=0):
            current = fresh(client, output)
            if producer_claim_route(current) != "terminal" or field_str(current, "Render_Status") != "Failed":
                return result
            old = claim_marker(current)
            row = snapshot(current)
            token = str(uuid4())
            saved = rest(client, "rpc/studio_4403_rearm_failed_render", "POST", {
                "p_output_id": row["id"], "p_old_claim_id": old["claim_id"],
                "p_new_claim_id": token, "p_expected_output": row,
            })
            new = saved.get("claim") if isinstance(saved, dict) else None
            if (not isinstance(new, dict) or saved.get("accepted") is not True
                    or new.get("claim_id") != token or new.get("retry_of") != old["claim_id"]
                    or new.get("output_id") != row["id"] or new.get("state") != "claimed"
                    or new.get("payload") != row.get("remotion_props")):
                return result
            current = fresh(client, output)
            if claim_marker(current) != {"claim_id":token,"state":"claimed"} or snapshot(current).get("remotion_job_id"):
                return result
            return {"processed": True, "reason": "canonical_failed_claim_rearmed", "claim_id": token}
    except Exception:
        # Ambiguous commit is recovered only through the persisted new token.
        return result
