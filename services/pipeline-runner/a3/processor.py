"""A3 processor — classify Media Assets (Make 5569035)."""

from __future__ import annotations

from typing import Any
from concurrent.futures import ThreadPoolExecutor

from a3.constants import MAKE_SCENARIO_ID, MAKE_SCENARIO_NAME, VIDEO_NO_FRAMES_NOTES
from a3.frames import extract_frames, image_metadata, extract_authenticated_frames, inline_frame_provenance
from a3.images import classification_image_url
from a3.metadata_merge import merge_photo_metadata_fields, sanitize_classification_fields, reconcile_raw_photo_eligibility, respect_owner_overlay_override, verified_owner_overlay_receipt, preserve_branding_receipt
from a3.openai_classify import classify_asset as _provider_classify_asset
from a3 import attempt_ledger, fresh_recovery
from quality_agent.signatures import detect_a3_historical_classification
from studio_produce import workload_governor
from a3.prompt import audio_prompt, image_prompt, video_frames_prompt, video_metadata_prompt
from airtable.client import AirtableClient
from airtable.constants import CONTENT_PROFILES_TABLE, MEDIA_ASSETS_TABLE
from asset.chain import daisy_payload, trigger_next
from asset.constants import A3_CLASSIFY_VIEW, A3_DRAIN_MAX_PASSES, A3_MAX_RECORDS
from asset.helpers import as_bool, join_list, parse_int, uc_download_url
from asset.routing import a3_mime_route, a3_needs_jpeg_preview, audio_role_fallback
from render.fields import field, field_str, first_linked_id


def _as_list(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    text = str(value or "").strip()
    return [text] if text else []


def _classification_fields(parsed: dict[str, Any], *, overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    fields: dict[str, Any] = {
        "Media_Class": parsed.get("Media_Class"),
        "Asset_Role": parsed.get("Asset_Role"),
        "Raw_Source_Eligibility": parsed.get("Raw_Source_Eligibility"),
        # Never saved, even if the model returns it (owner decision, Jan 1 2027).
        "Exclusion_Reasons": [reason for reason in _as_list(parsed.get("Exclusion_Reasons")) if reason.casefold() != "low quality"],
        "Classification_Status": parsed.get("Classification_Status") or "Classified",
        "Topic": parsed.get("Topic"),
        "Subtopic": parsed.get("Subtopic"),
        "Location": parsed.get("Location"),
        "Orientation": parsed.get("Orientation"),
        "Aspect_Ratio": parsed.get("Aspect_Ratio"),
        "Visible_Subjects": join_list(parsed.get("Visible_Subjects")),
        "Mood": parsed.get("Mood"),
        "Weather": parsed.get("Weather"),
        "Season": parsed.get("Season"),
        "Time_Of_Day": parsed.get("Time_Of_Day"),
        "Shot_Type": parsed.get("Shot_Type"),
        "Movement": parsed.get("Movement"),
        "AI_Tags": join_list(parsed.get("AI_Tags")),
        "Search_Keywords": join_list(parsed.get("Search_Keywords")),
        "Asset_Description": parsed.get("Asset_Description"),
        "Quality_Score": parsed.get("Quality_Score"),
        "Usefulness_Score": parsed.get("Usefulness_Score"),
        "Metadata_Used": parsed.get("Metadata_Used"),
        "Frame_Images_Used": parsed.get("Frame_Images_Used"),
        "Frames_Analyzed_Count": parsed.get("Frames_Analyzed_Count"),
        "Evidence_From_Metadata": parsed.get("Evidence_From_Metadata"),
        "Evidence_From_Frames": parsed.get("Evidence_From_Frames"),
        "Visual_Details_Not_In_Metadata": parsed.get("Visual_Details_Not_In_Metadata"),
    }
    if overrides:
        fields.update(overrides)
    return {key: value for key, value in fields.items() if value is not None}


def normalize_record_ids(value: Any) -> list[str]:
    if value is None or value is False:
        return []
    if isinstance(value, str):
        items = [value]
    elif isinstance(value, (list, tuple, set)):
        items = list(value)
    else:
        items = [value]
    ids: list[str] = []
    for item in items:
        text = str(item or "").strip()
        if text.startswith("rec") and text not in ids:
            ids.append(text)
    return ids


def _frame_urls(payload: dict[str, Any]) -> tuple[int, list[str], list[str]]:
    count = parse_int(payload.get("frames_analyzed_count"), 0) or 0
    frames = payload.get("frames") or []
    unique = payload.get("unique_frames") or []
    if isinstance(frames, dict):
        keys = sorted(frames.keys(), key=lambda key: int(key) if str(key).isdigit() else str(key))
        frames = [frames[key] for key in keys]
    if not isinstance(frames, list):
        frames = []
    if not isinstance(unique, list):
        unique = []
    urls = [str(item).strip() for item in frames if str(item).strip()]
    unique_urls = [str(item).strip() for item in unique if str(item).strip()]
    return count, unique_urls, urls


def content_profile_id(record: dict[str, Any]) -> str | None:
    return first_linked_id(field(record, "Content_Profile"))


def attach_content_profile(client: AirtableClient, record: dict[str, Any]) -> dict[str, Any]:
    profile_id = content_profile_id(record)
    enriched = dict(record)
    if not profile_id:
        enriched["_content_profile"] = None
        return enriched
    try:
        enriched["_content_profile"] = client.get_record(CONTENT_PROFILES_TABLE, profile_id)
    except Exception:
        enriched["_content_profile"] = None
    return enriched


def classify_asset(*args, **kwargs):
    attempt_ledger.before_provider()
    return _provider_classify_asset(*args, **kwargs)


def _held(record):
    return field(record, "Do_Not_Use") is True or field(record, "Active") is False


def _commit_classification(client, record, fields):
    attempt = attempt_ledger.current_attempt()
    if fresh_recovery.in_progress(record):
        fields = fresh_recovery.replacement_fields(fields, field_str(record, "Classification_Recovery_Attempt"))
    fields = sanitize_classification_fields(fields)
    if attempt:
        # Keep the provider result durable even if the canonical source changed.
        # Branding is reconciled from the latest matching object at each write,
        # including replay, rather than being owned by the classification receipt.
        attempt_ledger.persist_receipt(fields)
    latest = client.get_record(MEDIA_ASSETS_TABLE, record["id"])
    if _held(latest) or field_str(latest, "Google Drive File ID") != field_str(record, "Google Drive File ID"):
        raise RuntimeError("A3 asset identity changed before commit")
    if attempt and (attempt_ledger.identity(latest) != attempt["fingerprint"] or (fresh_recovery.in_progress(record) and not fresh_recovery.in_progress(latest))):
        raise RuntimeError("A3 asset identity or screening changed before commit")
    fields = preserve_branding_receipt(fields, latest)
    final = dict(fields)
    final["Classification_Execution_State"] = (
        "completed" if final.get("Classification_Status") == "Classified" else "failed"
    )
    client.update_record(MEDIA_ASSETS_TABLE, record["id"], final, typecast=True)
    if attempt:
        attempt_ledger.transition(attempt, "receipt", "completed")


def _classify_one(client: AirtableClient, record: dict[str, Any]) -> dict[str, Any]:
    # Read current canonical state, not a potentially stale queue snapshot.
    fresh = client.get_record(MEDIA_ASSETS_TABLE, record["id"])
    rid = fresh["id"]
    if _held(fresh):
        return {"id": rid, "status": "skipped_held"}
    start_fresh = detect_a3_historical_classification(fresh) is not None
    resume_fresh = fresh_recovery.in_progress(fresh)
    recovery = start_fresh or resume_fresh
    if field_str(fresh, "Classification_Recovery_Attempt") in {fresh_recovery.MARKER, fresh_recovery.VIDEO_REPAIR_MARKER} and field_str(fresh, "Classification_Status") != "Classified" and not recovery:
        return {"id": rid, "status": "review", "error": "Fresh recovery already attempted or source changed"}
    if recovery and (not workload_governor.enabled() or workload_governor.recovery_read_only_active()):
        return {"id": rid, "status": "review", "error": "Fresh classification requires normal durable mode"}
    if field_str(fresh, "Classification_Execution_State") == "review" and not start_fresh:
        return {"id": rid, "status": "review", "error": "Prior outcome requires review; no automatic retry"}
    if field_str(fresh, "Studio_Transfer_ID").startswith("ITEM4-VARIANT-"):
        return {"id": rid, "status": "skipped_generated_variant"}
    if not recovery and not content_profile_id(fresh):
        from a3.intake_profile import assign_if_unambiguous
        fresh = assign_if_unambiguous(client, fresh)
        if not content_profile_id(fresh):
            # Preserve screening evidence and any ambiguous branding receipt.
            # A legacy Processing flag may represent an earlier provider call.
            # Do not reset it merely because a profile is absent now.
            return {"id": rid, "status": "skipped_no_profile", "error": "Content_Profile is required before A3"}
    if field_str(fresh, "Classification_Status") == "Classified":
        return {"id": rid, "status": "already_classified"}
    # All production A3 entrypoints share this cross-process durable governor.
    if not workload_governor.enabled():
        return _classify_without_ledger(client, fresh)
    attempt = attempt_ledger.claim(fresh, fresh_recovery=start_fresh)
    if attempt["action"] == "busy":
        return {"id": rid, "status": "already_running"}
    if attempt["action"] == "review":
        client.update_record(MEDIA_ASSETS_TABLE, rid, {
            "Classification_Status": "Classification Error",
            "Classification_Execution_State": "review",
        }, typecast=True)
        return {"id": rid, "status": "review", "error": "Prior provider outcome unconfirmed; no automatic paid retry"}
    with attempt_ledger.bind(attempt):
        try:
            if attempt["action"] == "replay":
                latest = client.get_record(MEDIA_ASSETS_TABLE, rid)
                if _held(latest) or attempt_ledger.identity(latest) != attempt["fingerprint"] or (recovery and not fresh_recovery.in_progress(latest)):
                    return {"id": rid, "status": "skipped_changed"}
                fields = preserve_branding_receipt(sanitize_classification_fields(dict(attempt["receipt"])), latest)
                fields["Classification_Execution_State"] = "completed" if fields.get("Classification_Status") == "Classified" else "failed"
                client.update_record(MEDIA_ASSETS_TABLE, rid, fields, typecast=True)
                attempt_ledger.transition(attempt, "receipt", "completed")
                return {"id": rid, "status": "classified" if fields["Classification_Execution_State"] == "completed" else "unsupported", "replayed": True}
            active_fields = {"Classification_Status": "Processing", "Classification_Execution_State": "active"}
            if start_fresh:
                active_fields["Classification_Recovery_Attempt"] = fresh_recovery.next_marker(fresh)
            client.update_record(MEDIA_ASSETS_TABLE, rid, active_fields, typecast=True)
            if recovery and not fresh_recovery.in_progress(client.get_record(MEDIA_ASSETS_TABLE, rid)):
                raise RuntimeError("Fresh recovery marker not confirmed")
            return _classify_one_body(client, fresh)
        except Exception as exc:
            current = attempt_ledger.phase(attempt)
            if recovery:
                import logging
                logging.getLogger(__name__).warning("A3_FRESH_RECOVERY_FAILURE asset=%s phase=%s error_type=%s", rid, current, type(exc).__name__)
            if current == "provider_pending":
                attempt_ledger.transition(attempt, current, "review")
                client.update_record(MEDIA_ASSETS_TABLE, rid, {
                    "Classification_Status": "Classification Error",
                    "Classification_Execution_State": "review",
                }, typecast=True)
            elif current == "preparing":
                if recovery:
                    attempt_ledger.transition(attempt, current, "review")
                    client.update_record(MEDIA_ASSETS_TABLE, rid, {
                        "Classification_Status": "Classification Error",
                        "Classification_Execution_State": "review",
                        "Classification_Recovery_Attempt": fresh_recovery.next_marker(fresh) if start_fresh else field_str(fresh, "Classification_Recovery_Attempt"),
                    }, typecast=True)
                else:
                    client.update_record(MEDIA_ASSETS_TABLE, rid, {
                        "Classification_Status": "Needs Classification",
                        "Classification_Execution_State": "queued",
                    }, typecast=True)
            # A stored receipt survives failure to commit; next sweep replays it.
            return {"id": rid, "status": "error", "error": "A3 attempt interrupted; durable outcome retained"}


def _classify_without_ledger(client, record):
    client.update_record(MEDIA_ASSETS_TABLE, record["id"], {
        "Classification_Status": "Processing", "Classification_Execution_State": "active",
    })
    try:
        return _classify_one_body(client, record)
    except Exception as exc:
        client.update_record(MEDIA_ASSETS_TABLE, record["id"], {
            "Classification_Status": "Classification Error", "Classification_Execution_State": "failed",
        }, typecast=True)
        return {"id": record["id"], "status": "error", "error": str(exc)}


def _classify_one_body(client: AirtableClient, record: dict[str, Any]) -> dict[str, Any]:
    fresh = attach_content_profile(client, client.get_record(MEDIA_ASSETS_TABLE, record["id"]))
    recovery = fresh_recovery.in_progress(fresh)
    if field_str(fresh, "Classification_Recovery_Attempt") in {fresh_recovery.MARKER, fresh_recovery.VIDEO_REPAIR_MARKER} and not recovery:
        raise RuntimeError("Fresh recovery source or screening changed")
    if not content_profile_id(fresh) and not recovery:
        return {
            "id": fresh["id"],
            "status": "skipped_no_profile",
            "error": "Content_Profile is required before A3",
        }
    if _held(fresh):
        return {"id": fresh["id"], "status": "skipped_held"}
    attempt = attempt_ledger.current_attempt()
    if attempt and attempt_ledger.identity(fresh) != attempt["fingerprint"]:
        return {"id": fresh["id"], "status": "skipped_changed"}
    if recovery:
        fresh = fresh_recovery.prompt_record(fresh)
    route = a3_mime_route(field_str(fresh, "MIME_Type"))
    if route == "audio":
        result = classify_asset(audio_prompt(fresh), max_output_tokens=4000)
        parsed = result["parsed"]
        fields = _classification_fields(
            parsed,
            overrides={
                "Media_Class": "Audio",
                "Raw_Source_Eligibility": "Not Applicable",
                "Asset_Role": audio_role_fallback(str(parsed.get("Asset_Role") or ""), field_str(fresh, "Asset Name")),
                "Metadata_Used": True,
                "Frame_Images_Used": False,
                "Frames_Analyzed_Count": 0,
                "Classification_Status": "Classified",
            },
        )
        _commit_classification(client, fresh, fields)
        return {"id": fresh["id"], "route": route, "status": "classified"}
    if route == "unsupported":
        _commit_classification(
            client,
            fresh,
            {
                "Media_Class": "Other",
                "Asset_Role": "Other",
                "Raw_Source_Eligibility": "Needs Review",
                "Exclusion_Reasons": ["Other"],
                "Classification_Status": "Classification Error",
                "Potential_Match_Notes": (
                    f"A3 could not classify this asset because MIME_Type={field_str(fresh, 'MIME_Type')} "
                    f"and Media_Class={field_str(fresh, 'Media_Class')} did not route as video, image/graphic, or audio. "
                    "Check MIME type, Media_Class, Asset_Role, and Google Drive metadata."
                ),
            },
        )
        return {"id": fresh["id"], "route": route, "status": "unsupported"}
    if route == "image":
        override = field(fresh, "Existing_Overlay_Override")
        if isinstance(override, dict) and override.get("state") == "completed":
            import hashlib
            from integrations.google_drive import GoogleDriveClient
            receipt = verified_owner_overlay_receipt(fresh)
            valid = False
            if receipt:
                content, _ = GoogleDriveClient().download_file(receipt["prepared_drive_id"])
                valid = (len(content) == int(receipt["prepared_bytes"])
                         and hashlib.sha256(content).hexdigest() == receipt["prepared_sha256"])
            if not valid:
                _commit_classification(client, fresh, {
                    "Do_Not_Use": True,
                    "Raw_Source_Eligibility": "Needs Review",
                    "Classification_Status": "Classification Error",
                    "Potential_Match_Notes": "QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW [none]; prepared source no longer matches owner override receipt",
                })
                return {"id": fresh["id"], "route": route, "status": "review"}
        meta = {}
        if not a3_needs_jpeg_preview(
            field_str(fresh, "MIME_Type"),
            field_str(fresh, "Asset Name"),
            field_str(fresh, "File_Extension"),
        ):
            try:
                meta = image_metadata(fresh, timeout=8) if recovery else image_metadata(fresh)
            except Exception as exc:
                meta = {"error": str(exc)}
        meta = sanitize_classification_fields(meta)
        image_url = classification_image_url(fresh)
        if recovery and not image_url:
            raise RuntimeError("Fresh recovery requires actual image evidence")
        result = classify_asset(image_prompt(fresh, image_metadata=meta), image_urls=[image_url], max_output_tokens=4500)
        fields = _classification_fields(
            result["parsed"],
            overrides={"Frame_Images_Used": True, "Frames_Analyzed_Count": 1, "Classification_Status": "Classified"},
        )
        fields = merge_photo_metadata_fields(fields, meta, field_str(fresh, "Asset Name"))
        fields = respect_owner_overlay_override(fields, fresh)
        fields = reconcile_raw_photo_eligibility(fields)
        _commit_classification(client, fresh, fields)
        return {"id": fresh["id"], "route": route, "status": "classified"}

    extractor: dict[str, Any] = {}
    try:
        extractor = extract_authenticated_frames(fresh) if recovery else extract_frames(fresh)
    except Exception as exc:
        extractor = {"error": str(exc), "frames_analyzed_count": 0}
    count, unique_urls, urls = _frame_urls(extractor)
    if count > 0 and urls:
        # Inline bytes belong only in image inputs, never in the text prompt.
        inline = recovery or any(url.startswith("data:") for url in unique_urls + urls)
        result = classify_asset(
            video_frames_prompt(fresh, frames_analyzed=count, unique_frames=[f"Representative frame {i+1}" for i in range(len(unique_urls))] if inline else unique_urls, frames=[f"Representative frame {i+1}" for i in range(len(urls))] if inline else urls),
            image_urls=urls[:8],
            max_output_tokens=5000,
        )
        fields = _classification_fields(
            result["parsed"],
            overrides={"Frame_Images_Used": True, "Frames_Analyzed_Count": min(count, len(urls), 8), "Classification_Status": "Classified"},
        )
        if not recovery:
            provenance = inline_frame_provenance(fresh, extractor, unique_urls)
            if provenance is not None:
                fields["A3_Frame_Provenance"] = provenance
        _commit_classification(client, fresh, fields)
        return {"id": fresh["id"], "route": "video_frames", "status": "classified", "frames": count}
    if recovery:
        raise RuntimeError("Fresh recovery requires actual video frame evidence")
    result = classify_asset(video_metadata_prompt(fresh, extractor_payload=extractor), max_output_tokens=4000)
    fields = _classification_fields(
        result["parsed"],
        overrides={
            "Frame_Images_Used": False,
            "Frames_Analyzed_Count": 0,
            "Classification_Status": "Classified",
            "Potential_Match_Notes": VIDEO_NO_FRAMES_NOTES,
        },
    )
    _commit_classification(client, fresh, fields)
    return {"id": fresh["id"], "route": "video_metadata", "status": "classified", "frames": 0}


def process_request(
    *,
    dry_run: bool = False,
    trigger_a4: bool = True,
    wait_for_next: bool = True,
    test_run_id: str | None = None,
    max_records: int | None = None,
    drain: bool = False,
    record_ids: Any = None,
) -> dict[str, Any]:
    preview: dict[str, Any] = {
        "make_scenario_id": MAKE_SCENARIO_ID,
        "make_scenario_name": MAKE_SCENARIO_NAME,
        "test_run_id": test_run_id,
    }
    client = AirtableClient()
    limit = parse_int(max_records, A3_MAX_RECORDS) or A3_MAX_RECORDS
    targeted = normalize_record_ids(record_ids)

    def _load_rows() -> list[dict[str, Any]]:
        return [
            row
            for row in client.list_records(
                MEDIA_ASSETS_TABLE,
                view=A3_CLASSIFY_VIEW,
                max_records=limit,
                sort_field="Intake_Date",
                sort_direction="asc",
            )
            if content_profile_id(row)
        ]

    classified: list[dict[str, Any]] = []
    if targeted:
        rows: list[dict[str, Any]] = []
        for record_id in targeted:
            try:
                rows.append(client.get_record(MEDIA_ASSETS_TABLE, record_id))
            except Exception as exc:
                classified.append({"id": record_id, "status": "missing", "error": str(exc)})
                # Targeted Studio uploads stamp Processing before the pulse. A miss
                # must not leave the card stuck on Classifying.
                try:
                    client.update_record(
                        MEDIA_ASSETS_TABLE,
                        record_id,
                        {
                            "Classification_Status": "Classification Error",
                            "Potential_Match_Notes": f"A3 could not load asset: {exc}"[:1500],
                        },
                        typecast=True,
                    )
                except Exception:
                    pass
        preview["candidate_ids"] = [row["id"] for row in rows]
        preview["requested_ids"] = targeted
        preview["routes"] = [
            {"id": row["id"], "mime": field_str(row, "MIME_Type"), "route": a3_mime_route(field_str(row, "MIME_Type"))}
            for row in rows
        ]
        if dry_run:
            return {"processed": False, "dry_run": True, **preview}
        # Ordinary interactive uploads keep priority. Only exact historical stills
        # may use the bounded parallel lane; videos remain serial to protect FFmpeg.
        fast_stills, historical_videos = [], []
        for row in rows:
            if (workload_governor.enabled() and not workload_governor.recovery_read_only_active()
                    and (fresh_recovery.eligible(row) or fresh_recovery.in_progress(row))):
                if a3_mime_route(field_str(row, "MIME_Type")) == "image":
                    fast_stills.append(row)
                else:
                    historical_videos.append(row)
            else:
                classified.append(_classify_one(client, row))
        if fast_stills:
            def classify_still(row):
                try:
                    return _classify_one(AirtableClient(), row)
                except Exception as exc:
                    return {"id": row["id"], "status": "error", "error": type(exc).__name__}
            with ThreadPoolExecutor(max_workers=3) as pool:
                classified.extend(pool.map(classify_still, fast_stills))
        for row in historical_videos:
            classified.append(_classify_one(client, row))
        preview["classified"] = classified
        preview["classify_passes"] = 1
        classified_ok = [
            item
            for item in classified
            if item.get("status") in {"classified", "already_classified"}
        ]
        if not classified_ok:
            if any(item.get("status") == "skipped_no_profile" for item in classified) and not any(
                item.get("status") == "missing" for item in classified
            ):
                return {
                    "processed": False,
                    "reason": "content_profile_required",
                    "classified_count": 0,
                    **preview,
                }
            if all(item.get("status") == "missing" for item in classified):
                return {
                    "processed": False,
                    "reason": "record_not_found",
                    "classified_count": 0,
                    **preview,
                }
        return {
            "processed": True,
            "classified_count": len(classified_ok),
            "a4": None,
            **preview,
        }

    rows = _load_rows()
    preview["candidate_ids"] = [row["id"] for row in rows]
    preview["routes"] = [
        {"id": row["id"], "mime": field_str(row, "MIME_Type"), "route": a3_mime_route(field_str(row, "MIME_Type"))}
        for row in rows
    ]
    if dry_run:
        return {"processed": False, "dry_run": True, **preview}

    passes = 0
    while True:
        passes += 1
        batch = rows if passes == 1 else _load_rows()
        if not batch:
            break
        for row in batch:
            classified.append(_classify_one(client, row))
        if not drain or passes >= A3_DRAIN_MAX_PASSES:
            break
    preview["classified"] = classified
    preview["classify_passes"] = passes
    next_result = None
    if trigger_a4:
        from a4.processor import process_request as process_a4

        next_result = trigger_next(
            "a4",
            daisy_payload("a4"),
            python_call=lambda: process_a4(dry_run=False, test_run_id=test_run_id),
            wait=as_bool(wait_for_next, True),
        )
    return {
        "processed": True,
        "classified_count": len(classified),
        "a4": next_result,
        **preview,
    }
