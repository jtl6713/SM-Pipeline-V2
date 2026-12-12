"""Exact, durable output-only mix admission. No parent or sibling mutation.

The authenticated host-local renderer ledger already binds a UUID claim to an
immutable body. Reuse that generic contract, not selected-photo ownership.
"""
from __future__ import annotations

import json
import re

KEY = "Studio_Scoped_Mix_4324"
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")


def marker(output):
    value = (output.get("fields") or {}).get(KEY)
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except (ValueError, TypeError):
            return {"state": "invalid"}
    return value if isinstance(value, dict) else ({"state": "invalid"} if value else None)


def isolated(output):
    # Permanent isolation also after QA. A later shared render may not overwrite
    # this independently revised platform or distribute its private mix.
    return marker(output) is not None


def _rest(client, path, method="GET", body=None):
    from supabase_pipeline import _rest as canonical_rest
    return canonical_rest(client._settings, path, method, body, prefer="return=representation")


def _one(rows):
    if not isinstance(rows, list) or len(rows) != 1:
        raise RuntimeError("Scoped mix canonical row unavailable")
    return rows[0]


def _output(client, record_id):
    if not re.fullmatch(r"rec[A-Za-z0-9]{14}", record_id):
        raise RuntimeError("Scoped mix output identity invalid")
    return _one(_rest(client, "platform_outputs?airtable_record_id=eq." + record_id + "&select=*&limit=2"))


def _receipt(client, revision):
    if not UUID.fullmatch(revision):
        raise RuntimeError("Scoped mix revision identity invalid")
    return _one(_rest(client, "factory_scoped_mix_4324?revision_id=eq." + revision + "&select=*&limit=2"))


def _cas(client, revision, row, phase, payload, response=None):
    response = response or {}
    result = _rest(client, "rpc/studio_4324_scoped_mix_launch", "POST", {
        "p_revision": revision, "p_expected": row, "p_phase": phase,
        "p_payload": payload, "p_job": response.get("jobId"),
        "p_status": response.get("statusUrl"), "p_render": response.get("renderUrl"),
    })
    if not isinstance(result, dict) or result.get("accepted") is not True or result.get("revision_id") != revision:
        raise RuntimeError("Scoped mix atomic launch unconfirmed")


def _mix_payload(payload, receipt):
    """R4's generated payload remains the original source/timing package.
    Explicitly apply the same scoped mix across P020 and older video builders."""
    payload = {**payload}
    music = dict(payload.get("music") or {})
    mix = receipt["mix"]
    if music.get("url"):
        music.update(volume=mix["music"], duckingEnabled=mix["ducking"],
                     duckingMultiplier=(mix["ducked"] / mix["music"] if mix["ducking"] and mix["music"] else 0),
                     duckFadeFrames=mix["fade"])
        payload["music"] = music
    if isinstance(payload.get("voiceover"), dict):
        payload["voiceover"] = {**payload["voiceover"], "volume": mix["voice"]}
    return payload


def corrective_payload(row, receipt):
    """Historical video correction: exact immutable plan, not parent rebuild."""
    correction = (receipt.get("mix") or {}).get("corrective")
    if not isinstance(correction, dict):
        return None
    plan = correction.get("plan") or {}
    body = plan.get("payload")
    live = (row.get("error_messages") or {}).get(KEY) or {}
    required = plan.get("required_audio") or {}
    if (live.get("corrective") is not True
            or live.get("revision_id") != receipt.get("revision_id")
            or plan.get("revision_id") != receipt.get("revision_id")
            or plan.get("output_record_id") != receipt.get("output_record_id")
            or plan.get("expected_job_id") != receipt.get("previous_job")
            or plan.get("actor") != receipt.get("actor")
            or row.get("selected_assets") != correction.get("selected_assets")
            or row.get("studio_effective_voiceover_mode") != ("Yes" if required.get("voiceover") is True else "No")
            or row.get("studio_effective_background_music_mode") != ("Yes" if required.get("music") is True else "No")
            or not isinstance(body, dict) or body.get("filename") != row.get("output_filename")
            or body.get("clips") != row.get("render_clip_list")
            or body.get("durationInFrames") != row.get("render_total_frames")
            or body.get("studio_selected_photo_admission_v1")
            or live.get("source_identity")
            or receipt.get("source_snapshot") is not None):
        raise RuntimeError("Corrective Remix frozen source or plan changed")
    return body


def selected_story_source_matches(row, receipt):
    """Canonical source snapshot is produced only by the atomic acceptance RPC."""
    if (receipt.get("mix") or {}).get("corrective") is not None:
        try:
            return corrective_payload(row, receipt) is not None
        except RuntimeError:
            return False
    if ((row.get("error_messages") or {}).get(KEY) or {}).get("corrective"):
        return False
    snapshot = receipt.get("source_snapshot")
    if snapshot is None:
        return not (row.get("error_messages") or {}).get(KEY, {}).get("source_identity")
    live = (row.get("error_messages") or {}).get(KEY) or {}
    identity = snapshot.get("identity") if isinstance(snapshot, dict) else None
    props = snapshot.get("props") if isinstance(snapshot, dict) else None
    return (isinstance(identity, dict) and isinstance(props, dict)
            and row.get("studio_output_type") == "Story"
            and live.get("source_identity") == identity
            and live.get("previous_claim_id") == snapshot.get("prior_claim_id")
            and (row.get("selected_assets") or {}).get("selected_photo_render_identity") == identity
            and props.get("selected_photo_render_identity") == identity
            and not (row.get("error_messages") or {}).get("Studio_Selected_Photo_Render_Claim"))


def _selected_story_payload(row, receipt):
    if not selected_story_source_matches(row, receipt):
        raise RuntimeError("Scoped Story source identity changed")
    # Copy the exact old source/timing/narration package, not the old admission
    # claim or shared group. The new revision owns its own provider job.
    source = dict(receipt["source_snapshot"]["props"])
    source.pop("studio_selected_photo_admission_v1", None)
    source["filename"] = row["output_filename"]
    return _mix_payload(source, receipt)


def launch_scoped_mix(client, remotion, output, payload=None, *, rest_output=_output, rest_receipt=_receipt, commit=_cas):
    """Create or recover only this exact UUID/payload. Never unkeyed POST."""
    record_id = output["id"]
    result = {"processed": False, "output_record_id": record_id, "reason": "scoped_mix_launch_unconfirmed"}
    try:
        m = marker(output)
        revision = str((m or {}).get("revision_id") or "")
        row = rest_output(client, record_id)
        receipt = rest_receipt(client, revision)
        live = (row.get("error_messages") or {}).get(KEY) or {}
        if (receipt.get("output_id") != row.get("id") or receipt.get("output_record_id") != record_id
                or live.get("revision_id") != revision or live.get("state") != receipt.get("state")
                or receipt.get("state") not in ("accepted", "claimed")
                or row.get("render_status") != "Ready for Render" or row.get("remotion_job_id")
                or row.get("do_not_publish") is not True or row.get("publish_hold_source") != "factory-scoped-mix-4324"
                or row.get("publish_status") != "Not Ready" or row.get("auto_publish_enabled") is True
                or not selected_story_source_matches(row, receipt)):
            return result
        if not remotion.selected_photo_admission_ready():
            return {**result, "reason": "scoped_mix_keyed_renderer_unavailable"}
        if receipt["state"] == "accepted":
            if (receipt.get("mix") or {}).get("corrective") is not None:
                body = corrective_payload(row, receipt)
            elif receipt.get("source_snapshot") is not None:
                body = _selected_story_payload(row, receipt)
            else:
                if not isinstance(payload, dict) or payload.get("filename") != row.get("output_filename"):
                    return result
                body = _mix_payload(payload, receipt)
            commit(client, revision, row, "claim", body)
            receipt = rest_receipt(client, revision)
            row = rest_output(client, record_id)
            if receipt.get("state") != "claimed" or receipt.get("payload") != body or (row.get("error_messages") or {}).get(KEY, {}).get("state") != "claimed":
                return result
        else:
            body = receipt.get("payload")
        if not isinstance(body, dict) or body.get("filename") != row.get("output_filename"):
            return result
        if receipt.get("source_snapshot") is not None and body != _selected_story_payload(row, receipt):
            return result
        if (receipt.get("mix") or {}).get("corrective") is not None and body != corrective_payload(row, receipt):
            return result
        # The local renderer verifies claim+canonical payload, including across
        # process restart. No newly allocated claim on transport failure.
        response = remotion.post_selected_photo_render(body, revision)
        row = rest_output(client, record_id)
        commit(client, revision, row, "attach", body, response)
        return {"processed": True, "output_record_id": record_id, "job_id": response["jobId"], "route": "scoped_mix"}
    except Exception:
        return result


def attached_binding(client, output, job_id, status_url, *, rest_output=_output, rest_receipt=_receipt):
    """Harvest only the exact scoped provider journal and immutable input."""
    from render.selected_photo_harvest import validate_binding
    m = marker(output) or {}
    revision = str(m.get("revision_id") or "")
    row = rest_output(client, output["id"])
    receipt = rest_receipt(client, revision)
    bag = row.get("error_messages") or {}
    live = bag.get(KEY) or {}
    if (receipt.get("output_id") != row.get("id")
            or receipt.get("output_record_id") != output["id"]
            or receipt.get("revision_id") != revision
            or live.get("revision_id") != revision
            or live.get("state") != "attached" or receipt.get("state") != "attached"
            or live.get("job_id") != job_id or receipt.get("job_id") != job_id
            or row.get("remotion_job_id") != job_id or receipt.get("status_url") != status_url
            or bag.get("Remotion_Status_URL") != status_url
            or row.get("remotion_props") != receipt.get("payload")
            or not selected_story_source_matches(row, receipt)
            or (receipt.get("source_snapshot") is not None
                and receipt.get("payload") != _selected_story_payload(row, receipt))
            or ((receipt.get("mix") or {}).get("corrective") is not None
                and receipt.get("payload") != corrective_payload(row, receipt))
            or row.get("do_not_publish") is not True
            or row.get("publish_hold_source") != "factory-scoped-mix-4324"
            or row.get("publish_status") != "Not Ready" or row.get("auto_publish_enabled") is True):
        raise RuntimeError("Scoped mix attached job authority conflicts")
    render_url = str(bag.get("Render_Server_URL") or "")
    binding = {"job_id": job_id, "claim_id": revision, "status_url": status_url,
               "render_url": render_url, "filename": render_url.rsplit("/", 1)[-1]}
    validate_binding(binding)
    return binding


def reserve_story_artifact(client, output, *, job_id, status_url, folder_id, filename, content, allocate_id):
    """Persist one exact Drive ID before creating media; reconcile lost acknowledgments."""
    import hashlib
    binding = attached_binding(client, output, job_id, status_url)
    row = _output(client, output["id"])
    receipt = _receipt(client, binding["claim_id"])
    corrective = (receipt.get("mix") or {}).get("corrective") is not None
    if ((receipt.get("source_snapshot") is None and not corrective) or not selected_story_source_matches(row, receipt)
            or row.get("remotion_job_id") != job_id or receipt.get("job_id") != job_id
            or receipt.get("payload") != row.get("remotion_props")):
        raise RuntimeError("Scoped Story artifact authority changed")
    expected = {"job_id": job_id, "folder_id": folder_id, "filename": filename,
                "sha256": hashlib.sha256(content).hexdigest(), "size_bytes": len(content)}
    prior = receipt.get("artifact_reservation")
    candidate = None if prior is not None else allocate_id()
    rpc = "rpc/studio_2593_reserve_corrective_artifact" if corrective else "rpc/studio_4324_reserve_story_mix_artifact"
    saved = _rest(client, rpc, "POST", {
        "p_revision": binding["claim_id"], "p_expected": row,
        "p_candidate": candidate, "p_binding": expected,
    })
    actual = _receipt(client, binding["claim_id"]).get("artifact_reservation")
    if (not isinstance(saved, dict) or saved.get("accepted") is not True
            or saved.get("reservation") != actual or not isinstance(actual, dict)
            or {k: v for k, v in actual.items() if k != "drive_id"} != expected
            or not re.fullmatch(r"[A-Za-z0-9_-]{10,200}", str(actual.get("drive_id") or ""))
            or (prior is not None and prior != actual)):
        raise RuntimeError("Scoped Story artifact reservation unverified")
    if attached_binding(client, output, job_id, status_url) != binding:
        raise RuntimeError("Scoped Story artifact binding changed")
    return actual
