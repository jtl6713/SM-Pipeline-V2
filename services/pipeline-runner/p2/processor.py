"""P2 processor — voiceover + thumbnail generation (Make 5530955)."""

from __future__ import annotations

from datetime import datetime, timezone
import math
from typing import Any

from airtable.client import AirtableClient
from airtable.constants import CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE, PRODUCTION_REQUESTS_TABLE
from audio.voiceover_duration import (
    DURATION_EPSILON_SECONDS,
    MIN_VOICEOVER_SECONDS,
    VoiceoverTooShort,
    probe_audio_duration_bytes,
    validate_voiceover_for_owner_cap,
)
from branding.watermark import apply_watermark_bytes, brand_watermark_bytes
from config import load_settings
from integrations.google_drive import GoogleDriveClient
from item4.settings import pipeline_settings
from p2.constants import (
    MAKE_SCENARIO_ID,
    MAKE_SCENARIO_NAME,
    PIPELINE_SETTING_NORMALIZER_URL,
    THUMBNAIL_DRIVE_FOLDER_ID,
    VOICEOVER_DRIVE_FOLDER_ID,
)
from p2.elevenlabs_client import resolve_content_voice_identity, synthesize_voiceover_by_id
from p2.narration_provenance import encode_receipt, narration_identity, read_receipt, receipt_matches, timeline_hash
from p2.voiceover_claim import (
    compare_and_set_content_claim,
    content_tts_lock,
    drive_voiceover_url,
    LEASE_PREFIX,
    lease_is_fresh,
    lease_matches,
    lease_text,
    script_fingerprint,
)
from p2.formulas import (
    p2_exact_content_formula,
    recheck_silent_thumbnail,
    recheck_voiceover_and_thumbnail,
    recheck_voiceover_only,
)
from p2.normalizer_client import normalization_details, normalize_voiceover
from p2.stale_clears import stale_media_run_clears
from p2.thumbnail_client import generate_thumbnail_png
from studio_produce.closeup_direction import cover_closeup_guidance
from studio_produce.creative_guidance import load_profile_creative_guidance, creative_prompt_suffix
from render.fields import field_str, first_linked_id, linked_ids


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _required_video_seconds_for_voiceover(measured_seconds: float, tail_seconds: float) -> float:
    """Return a frame-aligned minimum duration that preserves narration plus tail."""
    return math.ceil((max(0.0, measured_seconds) + max(0.0, tail_seconds)) * 30.0) / 30.0


def _extend_video_duration_for_voiceover(
    client: AirtableClient,
    item: dict[str, Any],
    request: dict[str, Any] | None,
    measured_seconds: float,
) -> float:
    """Extend non-Story production targets instead of rejecting long synthesized narration."""
    required = _required_video_seconds_for_voiceover(measured_seconds, 0)

    current_content = float((item.get("fields") or {}).get("Content_Duration") or 0)
    if required > current_content:
        client.update_record(
            CONTENT_ITEMS_TABLE,
            item["id"],
            {"Content_Duration": required},
            typecast=True,
        )

    if request:
        current_request = float((request.get("fields") or {}).get("Video_Duration_Seconds") or 0)
        if required > current_request:
            client.update_record(
                PRODUCTION_REQUESTS_TABLE,
                request["id"],
                {"Video_Duration_Seconds": required},
                typecast=True,
            )

    for output_id in linked_ids((item.get("fields") or {}).get("Platform Outputs")):
        output = client.get_record(PLATFORM_OUTPUTS_TABLE, output_id)
        output_type = (
            field_str(output, "Studio_Output_Type")
            or field_str(output, "Output_Type")
            or field_str(output, "Format")
        ).lower()
        if "story" in output_type:
            continue
        mode = field_str(output, "Studio_Effective_Voiceover_Mode").strip().lower()
        if mode in {"no", "false", "0"}:
            continue
        client.update_record(
            PLATFORM_OUTPUTS_TABLE,
            output_id,
            {
                "Studio_Effective_Video_Duration_Seconds": required,
                "Target_Final_Length": required,
                "Voiceover_Duration_Seconds": round(measured_seconds, 3),
                "Studio_Effective_Voiceover_Duration_Seconds": round(measured_seconds, 3),
            },
            typecast=True,
        )
    return required


def _persist_measured_timed_script(
    client: AirtableClient,
    *,
    item: dict[str, Any],
    request: dict[str, Any] | None,
    timeline: dict[str, Any],
    measured_seconds: float,
) -> None:
    """Write measured scene windows back so stamp/R4 use real TTS lengths."""
    from studio_produce.timed_script import notes_with_timed_script

    total = round(float(timeline.get("duration_seconds") or measured_seconds), 3)
    spoken = round(float(measured_seconds), 3)
    if request:
        notes = field_str(request, "Production_Notes")
        patch: dict[str, Any] = {
            "Production_Notes": notes_with_timed_script(notes, timeline),
            "Video_Duration_Seconds": total,
            "Voiceover_Duration_Seconds": spoken,
            "Voiceover_Tail_Seconds": 0,
        }
        client.update_record(PRODUCTION_REQUESTS_TABLE, request["id"], patch, typecast=True)
    client.update_record(
        CONTENT_ITEMS_TABLE,
        item["id"],
        {
            "Content_Duration": total,
            "Voiceover_Duration_Seconds": spoken,
        },
        typecast=True,
    )
    for output_id in linked_ids((item.get("fields") or {}).get("Platform Outputs")):
        output = client.get_record(PLATFORM_OUTPUTS_TABLE, output_id)
        output_type = (
            field_str(output, "Studio_Output_Type")
            or field_str(output, "Output_Type")
            or field_str(output, "Format")
        ).lower()
        if "story" in output_type:
            continue
        client.update_record(
            PLATFORM_OUTPUTS_TABLE,
            output_id,
            {
                "Studio_Effective_Video_Duration_Seconds": total,
                "Target_Final_Length": total,
                "Voiceover_Duration_Seconds": spoken,
                "Studio_Effective_Voiceover_Duration_Seconds": spoken,
                "Studio_Effective_Voiceover_Tail_Seconds": 0,
            },
            typecast=True,
        )


def _narration_request(client: AirtableClient, item: dict[str, Any]) -> dict[str, Any] | None:
    """Resolve both canonical and legacy request links; never discard an authored timeline."""
    fields = item.get("fields") or {}
    ids = set(linked_ids(fields.get("Production_Request")) + linked_ids(fields.get("Production Requests")))
    if len(ids) > 1:
        raise ValueError("Ambiguous production request for narration")
    from studio_produce.timed_script import timed_script_from_request

    parent_notes = field_str(item, "Production_Request_Notes")
    parent_has_timeline = any(marker in parent_notes.lower() for marker in ("[timed-script]", "[story-first-production.1]"))
    if not ids:
        if parent_has_timeline:
            raise ValueError("Authored scene narration requires a linked production request")
        return None
    request_id = next(iter(ids))
    request = client.get_record(PRODUCTION_REQUESTS_TABLE, request_id)
    if request.get("id") != request_id:
        raise ValueError("Narration request identity mismatch")
    owners = linked_ids((request.get("fields") or {}).get("Promoted_Content_Item"))
    if owners and owners != [item["id"]]:
        raise ValueError("Narration request belongs to another content item")
    if parent_has_timeline and not timed_script_from_request(request):
        raise ValueError("Authored scene narration missing from linked production request")
    return request


def _load_content_item(
    client: AirtableClient,
    *,
    content_item_record_id: str,
    test_run_id: str | None,
) -> dict[str, Any] | None:
    formula = p2_exact_content_formula(content_item_record_id, test_run_id or "")
    rows = client.list_records(CONTENT_ITEMS_TABLE, formula=formula, max_records=1)
    return rows[0] if rows else None


def _recheck(client: AirtableClient, formula: str) -> dict[str, Any] | None:
    rows = client.list_records(CONTENT_ITEMS_TABLE, formula=formula, max_records=1)
    return rows[0] if rows else None


def _trigger_p3(*, content_record_id: str, test_run_id: str, source: str) -> dict[str, Any]:
    settings = load_settings()
    if str(settings.get("stage_backend_p3") or "python") == "disabled":
        return {"backend": "python", "source": source, "skipped": "p3_disabled"}
    from p3.processor import process_request as process_p3

    result = process_p3(
        content_item_record_id=content_record_id,
        test_run_id=test_run_id or None,
    )
    return {"backend": "python", "source": source, **result}


def _voiceover_fields_ready(item: dict[str, Any]) -> bool:
    return (
        field_str(item, "Content_Status") == "Ready for Voiceover"
        and field_str(item, "Script_Status") == "Generated"
        and field_str(item, "Voiceover_Status") == "Ready"
        and bool(field_str(item, "Voiceover_Script"))
    )


def build_new_p2_thumbnail_prompt(
    item: dict[str, Any],
    prompt: str,
    *,
    aspect_ratio: str = "9:16",
    creative_guidance: dict[str, Any] | None = None,
) -> str:
    """Apply close-up composition only to NEW P2 AI thumbnail generation.

    Existing media and previously generated thumbnail URLs never qualify.
    P2 does not need to mutate the saved Thumbnail_Prompt to use this.
    """
    suffix = creative_prompt_suffix(creative_guidance, mode="thumbnail")
    if field_str(item, "Thumbnail_URL"):
        return prompt + suffix
    identity = str(item.get("id") or field_str(item, "Content_ID") or "").strip()
    composition = cover_closeup_guidance(
        market=field_str(item, "Market_Name"),
        creation_key=f"p2|{identity}|{aspect_ratio}" if identity else "",
    )
    return prompt + ("\n\n" + composition if composition else "") + suffix


def item_wants_ai_thumbnail(item: dict[str, Any]) -> bool:
    if field_str(item, "Include_Thumbnail") == "No":
        return False
    if field_str(item, "Thumbnail_URL"):
        return False
    return bool(field_str(item, "Thumbnail_Prompt"))


def can_commit_generated_media(item: dict[str, Any], *, generated_thumb: bool) -> bool:
    if field_str(item, "Do_Not_Produce") in {"1", "true", "True", "checked"}:
        return False
    if field_str(item, "Voiceover_URL"):
        return False
    if generated_thumb and field_str(item, "Thumbnail_URL"):
        return False
    return True


def _route_for_item(item: dict[str, Any]) -> str | None:
    if _voiceover_fields_ready(item):
        return "voiceover"
    if (
        field_str(item, "Thumbnail_Status") == "Ready"
        and field_str(item, "Thumbnail_Prompt")
        and not field_str(item, "Thumbnail_URL")
        and field_str(item, "Include_Voiceover") == "No"
    ):
        return "silent_thumbnail"
    return None


def _commit_existing_voiceover(
    client: AirtableClient,
    item: dict[str, Any],
    link: str,
    file_id: str,
) -> None:
    client.update_record(
        CONTENT_ITEMS_TABLE,
        item["id"],
        {
            "Voiceover_URL": link,
            "Voiceover_Status": "Generated",
            "Voiceover_Google_Drive_File_ID": file_id,
            "Voiceover_Normalization_Details": field_str(item, "Voiceover_Normalization_Details"),
        },
        typecast=True,
    )


def _reuse_verified_voiceover(client, drive, item, file_id):
    """Only reattach a paid file when the current exact identity and bytes agree."""
    from studio_produce.timed_script import timed_script_from_request

    result = {"processed": False, "reason": "voiceover_provenance_reconciliation_required",
              "skipped_tts": True, "content_item_record_id": item["id"]}
    try:
        profile, voice = resolve_content_voice_identity(item, client=client)
        timeline = timed_script_from_request(_narration_request(client, item))
        identity = narration_identity(item["id"], profile, voice,
                                      field_str(item, "Voiceover_Script"), timeline)
        receipt = read_receipt(field_str(item, "Voiceover_Normalization_Details"))
        if not receipt or receipt.get("file_id") != file_id:
            return result
        meta = drive.get_file(file_id)
        if meta.get("trashed"):
            return result
        link = drive_voiceover_url(meta, file_id)
        audio, _ = drive.download_file(file_id)
        if not receipt_matches(receipt, identity, file_id=file_id, url=link, audio=audio):
            return result
        fresh = client.get_record(CONTENT_ITEMS_TABLE, item["id"])
        if (resolve_content_voice_identity(fresh, client=client) != (profile, voice)
                or field_str(fresh, "Voiceover_Script") != field_str(item, "Voiceover_Script")
                or timeline_hash(timed_script_from_request(_narration_request(client, fresh))) != timeline_hash(timeline)
                or field_str(fresh, "Voiceover_Google_Drive_File_ID") != file_id
                or field_str(fresh, "Voiceover_Normalization_Details") != field_str(item, "Voiceover_Normalization_Details")
                or field_str(fresh, "Voiceover_URL") not in ("", link)):
            return result
        if not field_str(fresh, "Voiceover_URL"):
            _commit_existing_voiceover(client, fresh, link, file_id)
        return {**result, "processed": True, "reason": "voiceover_reused_verified_drive_file",
                "voiceover_drive_file_id": file_id}
    except Exception as exc:
        return {**result, "error": str(exc)}


def _preview(item: dict[str, Any], *, route: str | None) -> dict[str, Any]:
    return {
        "content_item_record_id": item["id"],
        "content_id": field_str(item, "Content_ID"),
        "route": route,
        "content_status": field_str(item, "Content_Status"),
        "voiceover_status": field_str(item, "Voiceover_Status"),
        "thumbnail_status": field_str(item, "Thumbnail_Status"),
        "include_voiceover": field_str(item, "Include_Voiceover"),
    }


def process_request(
    *,
    content_item_record_id: str | None = None,
    test_run_id: str | None = None,
    dry_run: bool = False,
    trigger_p3: bool = True,
) -> dict[str, Any]:
    if not content_item_record_id:
        return {
            "processed": False,
            "reason": "missing_content_item_record_id",
            "make_scenario_id": MAKE_SCENARIO_ID,
        }

    client = AirtableClient()
    item = _load_content_item(client, content_item_record_id=content_item_record_id, test_run_id=test_run_id)
    if not item:
        return {
            "processed": False,
            "reason": "content_item_not_found",
            "content_item_record_id": content_item_record_id,
            "make_scenario_id": MAKE_SCENARIO_ID,
        }

    clears = stale_media_run_clears(item)
    if clears and not dry_run:
        client.update_record(CONTENT_ITEMS_TABLE, item["id"], clears, typecast=True)
        item = client.get_record(CONTENT_ITEMS_TABLE, item["id"])

    # The early Drive recovery path must not bypass canonical voice and byte proof.
    if not dry_run and field_str(item, "Voiceover_Google_Drive_File_ID") and not field_str(item, "Voiceover_URL"):
        with content_tts_lock(item["id"]):
            item = client.get_record(CONTENT_ITEMS_TABLE, item["id"])
            existing_file = field_str(item, "Voiceover_Google_Drive_File_ID")
            if existing_file:
                return _reuse_verified_voiceover(client, GoogleDriveClient(), item, existing_file)

    settings_store = pipeline_settings(client)
    normalizer_url = settings_store.get(PIPELINE_SETTING_NORMALIZER_URL)
    route = _route_for_item(item)
    if route == "voiceover" and not normalizer_url:
        return {
            "processed": False,
            "reason": "missing_voiceover_normalizer_url",
            "make_scenario_id": MAKE_SCENARIO_ID,
            **_preview(item, route=route),
        }
    if not route:
        return {
            "processed": False,
            "reason": "no_eligible_p2_route",
            "make_scenario_id": MAKE_SCENARIO_ID,
            **_preview(item, route=None),
        }

    preview = {
        "processed": False,
        "make_scenario_id": MAKE_SCENARIO_ID,
        "make_scenario_name": MAKE_SCENARIO_NAME,
        **_preview(item, route=route),
    }
    if dry_run:
        return {"dry_run": True, **preview}

    drive = GoogleDriveClient()
    content_id = field_str(item, "Content_ID") or item["id"]
    test_run = field_str(item, "Test_Run_ID")

    def _branded_thumbnail(prompt: str, *, aspect_ratio: str = "9:16") -> bytes:
        guidance = load_profile_creative_guidance(client, item)
        enhanced = build_new_p2_thumbnail_prompt(
            item, prompt, aspect_ratio=aspect_ratio, creative_guidance=guidance,
        )
        raw = generate_thumbnail_png(enhanced, aspect_ratio=aspect_ratio)
        return apply_watermark_bytes(raw, brand_watermark_bytes(client), output_format="png")

    if route == "silent_thumbnail":
        png_bytes = _branded_thumbnail(field_str(item, "Thumbnail_Prompt"))
        thumb_file = drive.upload_and_share(
            THUMBNAIL_DRIVE_FOLDER_ID,
            f"{content_id}_thumb.png",
            png_bytes,
            "image/png",
        )
        rechecked = _recheck(client, recheck_silent_thumbnail(item["id"]))
        if not rechecked:
            return {
                **preview,
                "reason": "silent_thumbnail_recheck_failed",
                "thumbnail_drive_file_id": thumb_file.get("id"),
            }
        client.update_record(
            CONTENT_ITEMS_TABLE,
            rechecked["id"],
            {
                "Thumbnail_URL": thumb_file.get("webContentLink"),
                "Content_Status": "Thumbnail Ready",
                "Thumbnail_Status": "Generated",
                "Thumbnail_Google_Drive_File_ID": thumb_file.get("id"),
            },
            typecast=True,
        )
        p3 = _trigger_p3(
            content_record_id=rechecked["id"],
            test_run_id=test_run,
            source="P2 silent-thumbnail branch (python)",
        ) if trigger_p3 else {"skipped": "owned_producer_handoff"}
        return {
            "processed": True,
            "route": "silent_thumbnail",
            "thumbnail_drive_file_id": thumb_file.get("id"),
            "p3_trigger": p3,
            **_preview(item, route=route),
        }

    request = _narration_request(client, item)
    from p2.timed_script_voiceover import synthesize_timed_script_voiceover
    from studio_produce.timed_script import (
        speech_speed_for_timeline,
        timed_script_from_request,
    )

    timeline = timed_script_from_request(request)
    measured_timeline = None
    segment_seconds: list[float] = []
    from p2.voiceover_floor import lengthen_voiceover_script, speak_until_minimum

    with content_tts_lock(item["id"]):
        item = client.get_record(CONTENT_ITEMS_TABLE, item["id"])
        profile_id, voice_id = resolve_content_voice_identity(item, client=client)
        spoken_script = field_str(item, "Voiceover_Script")
        request = _narration_request(client, item)
        timeline = timed_script_from_request(request)
        existing_file = field_str(item, "Voiceover_Google_Drive_File_ID")
        if existing_file or field_str(item, "Voiceover_URL"):
            return {**preview, **_reuse_verified_voiceover(client, drive, item, existing_file)}
        expected_timeline_hash = timeline_hash(timeline)
        fingerprint = script_fingerprint(voice_id, spoken_script)
        original_lease = field_str(item, "Voiceover_Normalization_Details").strip()
        recovered_receipts = None
        if lease_is_fresh(original_lease, fingerprint):
            return {
                **preview,
                "processed": False,
                "reason": "voiceover_already_in_flight",
                "skipped_tts": True,
            }
        if lease_matches(original_lease, fingerprint) and timeline and timeline.get("segments"):
            # Only explicitly unwound pre-upload work is eligible. Lease age
            # alone is never proof of nonexecution or authority to recover.
            from p2.narration_attempt_journal import governed_timed_scene_journal
            from studio_produce.timed_script import normalize_timeline
            normalized = normalize_timeline(timeline)
            spoken = {i: str(scene.get("voiceover_text") or "").strip()
                      for i, scene in enumerate([s for s in (normalized or {}).get("segments") or []
                                                if isinstance(s, dict)], 1)
                      if isinstance(scene, dict) and scene.get("silent") is not True
                      and str(scene.get("voiceover_text") or "").strip()}
            if _voiceover_fields_ready(item):
                recovery_journal = governed_timed_scene_journal(
                    narration_identity(item["id"], profile_id, voice_id, spoken_script, timeline),
                    original_lease)
                if recovery_journal is not None:
                    recovered_receipts = recovery_journal.claim_complete_preupload(spoken)
        if recovered_receipts:
            lease = original_lease
        else:
            if original_lease.startswith(LEASE_PREFIX):
                return {**preview, "processed": False, "reason": "voiceover_claim_or_attempt_reconciliation_required",
                        "skipped_tts": True}
            lease = lease_text(fingerprint)
            if not compare_and_set_content_claim(client, item, lease, _now_iso()):
                return {**preview, "processed": False, "reason": "voiceover_claim_or_attempt_reconciliation_required",
                        "skipped_tts": True}
        claimed = client.get_record(CONTENT_ITEMS_TABLE, item["id"])
        if field_str(claimed, "Voiceover_URL") or field_str(claimed, "Voiceover_Google_Drive_File_ID"):
            return {**preview, **_reuse_verified_voiceover(client, drive, claimed,
                field_str(claimed, "Voiceover_Google_Drive_File_ID"))}
        if field_str(claimed, "Voiceover_Normalization_Details").strip() != lease:
            return {
                **preview,
                "processed": False,
                "reason": "voiceover_already_in_flight",
                "skipped_tts": True,
            }
        item = claimed
        source_script = spoken_script

        def assert_current_voice_claim() -> None:
            fresh = client.get_record(CONTENT_ITEMS_TABLE, item["id"])
            if (resolve_content_voice_identity(fresh, client=client) != (profile_id, voice_id)
                    or timeline_hash(timed_script_from_request(_narration_request(client, fresh))) != expected_timeline_hash
                    or field_str(fresh, "Voiceover_Script") != source_script
                    or field_str(fresh, "Voiceover_Normalization_Details").strip() != lease
                    or field_str(fresh, "Voiceover_URL")
                    or field_str(fresh, "Voiceover_Google_Drive_File_ID")
                    or (recovered_receipts and not _voiceover_fields_ready(fresh))):
                raise RuntimeError("Narration profile, script or generation claim changed; reconcile exact attempt")

        provider_receipts = list(recovered_receipts or [])
        scene_attempt = None
        scene_journal = None

        def begin_scene_attempt(scene: int, attempt: int) -> None:
            nonlocal scene_attempt
            scene_attempt = (scene, attempt)

        def select_scene_attempt(scene: int, attempt: int, audio: bytes) -> None:
            if scene_journal is not None:
                scene_journal.select(scene, attempt, audio=audio)
            for receipt in provider_receipts:
                if (receipt.get("scene_index"), receipt.get("scene_attempt")) == (scene, attempt):
                    receipt["selected"] = True

        def synthesize_current(text: str, *, voice_id: str, speed: float = 1.0) -> bytes:
            if recovered_receipts:
                raise RuntimeError("Receipt-only continuation cannot synthesize narration")
            assert_current_voice_claim()
            position = scene_attempt
            if scene_journal is not None:
                if position is None:
                    raise RuntimeError("Missing timed narration attempt identity")
                scene_journal.start(*position, text=text, voice_id=voice_id, speed=speed)

            def record_provider_receipt(receipt: dict) -> None:
                if position is not None:
                    if scene_journal is not None:
                        scene_journal.record(*position, receipt)
                    receipt = {**receipt, "scene_index": position[0], "scene_attempt": position[1],
                               "selected": False}
                provider_receipts.append(receipt)

            return synthesize_voiceover_by_id(text, voice_id=voice_id, speed=speed,
                                             on_provider_receipt=record_provider_receipt)

        def read_recovered_scene(scene: int, text: str) -> bytes:
            from p2.elevenlabs_client import recover_selected_history_audio
            matches = [receipt for receipt in provider_receipts
                       if receipt.get("scene_index") == scene and receipt.get("selected") is True]
            if len(matches) != 1:
                raise RuntimeError("Exact selected narration scene unavailable")
            assert_current_voice_claim()
            return recover_selected_history_audio(matches[0], text=text, voice_id=voice_id)

        if timeline and timeline.get("segments"):
            from p2.narration_attempt_journal import governed_timed_scene_journal
            scene_journal = governed_timed_scene_journal(
                narration_identity(item["id"], profile_id, voice_id, source_script, timeline), lease)
            # Per-scene TTS + measured durations. One pass per scene, then the
            # file is saved before any later thumbnail or duration work.
            scene_normalization_payloads: list[dict[str, Any]] = []
            balanced_scene_lufs: list[float] | None = None

            def _normalize_timed_scene(raw: bytes, scene_index: int, _text: str) -> bytes:
                payload, leveled = normalize_voiceover(
                    raw,
                    filename=f"{content_id}_voice_scene_{scene_index:02d}.mp3",
                    normalizer_base_url=normalizer_url,
                )
                scene_normalization_payloads.append(payload)
                return leveled

            def _balance_timed_scenes(parts: list[bytes]) -> list[bytes]:
                nonlocal balanced_scene_lufs
                levels = [float(payload["metrics"]["output_integrated_lufs"])
                          for payload in scene_normalization_payloads]
                if len(levels) != len(parts) or not all(math.isfinite(level) for level in levels):
                    raise RuntimeError("Timed-script normalization metrics incomplete")
                if max(levels) - min(levels) <= 6.0:
                    return parts
                # The ordinary normalizer may preserve an excessive scene-to-scene
                # spread even after its per-scene pass. Correct already-generated
                # clips only, independently remeasure them, and retain the QA gate.
                from p2.scene_loudness_balance import balance_original_scenes
                balanced, balanced_scene_lufs, _ = balance_original_scenes(parts)
                return balanced

            try:
                raw_mp3, measured_timeline, segment_seconds = synthesize_timed_script_voiceover(
                    timeline,
                    voice_id=voice_id,
                    synthesize=synthesize_current,
                    normalize_segment=_normalize_timed_scene,
                    balance_segments=_balance_timed_scenes,
                    on_scene_attempt=begin_scene_attempt,
                    on_scene_selected=select_scene_attempt,
                    recovered_scene_audio=read_recovered_scene if recovered_receipts else None,
                )
                norm_payload, normalized_mp3 = normalize_voiceover(
                    raw_mp3,
                    filename=f"{content_id}_voice.mp3",
                    normalizer_base_url=normalizer_url,
                )
                measured_seconds = probe_audio_duration_bytes(normalized_mp3)
            except Exception:
                # Explicit owner unwind before any Drive upload. A failed
                # receipt-only turn is never rearmed automatically.
                if scene_journal is not None and not recovered_receipts:
                    scene_journal.mark_preupload_failure()
                raise
        else:
            speed = speech_speed_for_timeline(timeline)

            def _synthesize(script: str) -> bytes:
                return synthesize_current(script, voice_id=voice_id, speed=speed)

            def _normalize(raw: bytes):
                return normalize_voiceover(
                    raw,
                    filename=f"{content_id}_voice.mp3",
                    normalizer_base_url=normalizer_url,
                )

            normalized_mp3, measured_seconds, spoken_script, norm_payload = speak_until_minimum(
                spoken_script,
                synthesize=_synthesize,
                normalize=_normalize,
                probe=probe_audio_duration_bytes,
                lengthen=lengthen_voiceover_script,
            )
        if measured_seconds + DURATION_EPSILON_SECONDS < MIN_VOICEOVER_SECONDS:
            raise VoiceoverTooShort(
                f"Voiceover is {measured_seconds:.3f}s. Spoken audio must be at least "
                f"{MIN_VOICEOVER_SECONDS:.0f} seconds. Not saved."
            )
        cap_error = None
        if measured_timeline and segment_seconds:
            raw_sum = sum(segment_seconds) or measured_seconds
            scale = measured_seconds / raw_sum if raw_sum > 0 else 1.0
            scaled = [max(1.0, seconds * scale) for seconds in segment_seconds]
            drift = measured_seconds - sum(scaled)
            scaled[-1] = max(1.0, scaled[-1] + drift)
            from studio_produce.timed_script import apply_measured_durations

            measured_timeline = apply_measured_durations(measured_timeline or timeline, scaled) or measured_timeline
            scene_detail = ",".join(f"{seconds:.2f}" for seconds in scaled)
            scene_lufs = []
            for payload in scene_normalization_payloads:
                metrics = payload.get("metrics") or {}
                value = metrics.get("output_integrated_lufs")
                try:
                    scene_lufs.append(float(value))
                except (TypeError, ValueError):
                    continue
            if balanced_scene_lufs is not None:
                scene_lufs = balanced_scene_lufs
            if len(scene_lufs) >= 2:
                spread = max(scene_lufs) - min(scene_lufs)
                if spread > 6.0:
                    raise RuntimeError(
                        f"Timed-script scene loudness spread is {spread:.2f} LU after normalization; "
                        "refusing to save a voiceover with inconsistent scene levels."
                    )
                loudness_detail = f"; scene LUFS spread {spread:.2f}"
            else:
                loudness_detail = ""
            norm_details_extra = (
                f" | Timed-script VO-driven scenes [{scene_detail}]s"
                f" | Per-scene loudness normalization applied{loudness_detail}"
            )
        else:
            norm_details_extra = ""
            if not timeline:
                cap_error = validate_voiceover_for_owner_cap(
                    voiceover_seconds=measured_seconds,
                    content_item=item,
                    request=request,
                )
        assert_current_voice_claim()
        voice_file = drive.upload_and_share(
            VOICEOVER_DRIVE_FOLDER_ID,
            f"{content_id}_voice_normalized.mp3",
            normalized_mp3,
            "audio/mpeg",
        )
        norm_details = (
            f"{normalization_details(norm_payload)} | Audio duration {measured_seconds:.3f}s"
            f"{norm_details_extra}"
        )
        sent_at = _now_iso()
        want_thumbnail = item_wants_ai_thumbnail(item)
        # Save the paid file before thumbnail or duration patches. A later
        # failure must not leave Voiceover_URL blank, or the next pass buys
        # the same sentence again.
        voice_link = voice_file.get("webContentLink") or drive_voiceover_url(voice_file, voice_file.get("id") or "")
        if not voice_file.get("id") or not voice_link:
            raise RuntimeError("Narration Drive upload did not return a durable file identity")
        assert_current_voice_claim()
        # An audio-quality refusal or a failed upload must not publish provisional
        # measured scene windows to the canonical request or its destinations.
        # The original lease remains the duplicate-paid-generation fence.
        if measured_timeline and segment_seconds:
            _persist_measured_timed_script(
                client,
                item=item,
                request=request,
                timeline=measured_timeline,
                measured_seconds=measured_seconds,
            )
            expected_timeline_hash = timeline_hash(measured_timeline)
            assert_current_voice_claim()
        final_timeline = measured_timeline or timeline
        norm_details = encode_receipt(norm_details,
            narration_identity(item["id"], profile_id, voice_id, spoken_script, final_timeline),
            file_id=voice_file.get("id") or "", url=voice_link, audio=normalized_mp3,
            generated_at=sent_at, attempt=lease, provider_receipts=provider_receipts)
        # The id and URL land first. A later thumbnail or duration failure
        # must still leave a file the next pass can reuse.
        client.update_record(
            CONTENT_ITEMS_TABLE,
            item["id"],
            {
                "Voiceover_URL": voice_link,
                "Voiceover_Status": "Generated",
                "Voiceover_Google_Drive_File_ID": voice_file.get("id"),
                "Voiceover_Normalization_Details": norm_details,
                "Voiceover_Script": spoken_script,
            },
            typecast=True,
        )
        voice_fields: dict[str, Any] = {
            "Voiceover_Normalized_At": sent_at,
            "Voiceover_Render_Volume": "1",
            "Voiceover_Normalization_Status": "Normalized",
            "Voiceover_Normalization_Details": norm_details,
            "Voiceover_Duration_Seconds": round(measured_seconds, 3),
        }
        if not want_thumbnail:
            voice_fields["Content_Status"] = "Thumbnail Ready"
            voice_fields["Thumbnail_Status"] = "Not Needed"
        if spoken_script and spoken_script != field_str(item, "Voiceover_Script"):
            voice_fields["Voiceover_Script"] = spoken_script
        client.update_record(CONTENT_ITEMS_TABLE, item["id"], voice_fields, typecast=True)
        if cap_error:
            _extend_video_duration_for_voiceover(client, item, request, measured_seconds)

        thumb_file: dict[str, Any] | None = None
        thumb_error = ""
        if want_thumbnail:
            try:
                png_bytes = _branded_thumbnail(field_str(item, "Thumbnail_Prompt"))
                thumb_file = drive.upload_and_share(
                    THUMBNAIL_DRIVE_FOLDER_ID,
                    f"{content_id}_thumb.png",
                    png_bytes,
                    "image/png",
                )
                client.update_record(
                    CONTENT_ITEMS_TABLE,
                    item["id"],
                    {
                        "Thumbnail_URL": thumb_file.get("webContentLink"),
                        "Content_Status": "Thumbnail Ready",
                        "Thumbnail_Status": "Generated",
                        "Thumbnail_Google_Drive_File_ID": thumb_file.get("id"),
                    },
                    typecast=True,
                )
            except Exception as exc:
                thumb_error = str(exc)
        p3_source = (
            "P-series daisy chain (python)"
            if want_thumbnail
            else "P2 optional-thumbnail branch (python)"
        )
        p3 = _trigger_p3(content_record_id=item["id"], test_run_id=test_run, source=p3_source) if trigger_p3 else {"skipped": "owned_producer_handoff"}
        return {
            "processed": True,
            "route": "voiceover_thumbnail" if want_thumbnail else "voiceover_only",
            "voiceover_drive_file_id": voice_file.get("id"),
            "thumbnail_drive_file_id": (thumb_file or {}).get("id"),
            "thumbnail_error": thumb_error or None,
            "p3_trigger": p3,
            **_preview(item, route=route),
        }
