"""A2 processor — Drive ingestion folder intake + MIME routing (Make 5531974)."""

from __future__ import annotations

import logging
import re
import threading
from typing import Any

from a2.constants import MAKE_SCENARIO_ID, MAKE_SCENARIO_NAME
from a2.dedupe import intake_duplicate_formulas, existing_drive_id, parent_ids, processed_residue_action
from airtable.client import AirtableClient
from airtable.constants import MEDIA_ASSETS_TABLE
from asset.chain import daisy_payload, trigger_next
from asset.constants import (
    A2_DRAIN_MAX_PASSES,
    A2_DRIVE_PAGE_SIZE,
    GDRIVE_FOLDERS,
    GDRIVE_INGESTION_FOLDER,
    MAX_FILE_BYTES,
)
from asset.helpers import as_bool, drive_video_duration_seconds, parse_bytes
from asset.routing import a2_route_fields, classify_intake_file
from asset.visual_screen import media_requires_screen, screen_asset, screening_note
from audio.leading_silence import STATUS_FAILED, apply_drive_leading_silence, is_voiceover_audio
from audio.wav_to_mp3 import apply_drive_wav_to_mp3
from carousel.timeutil import chicago_now, iso_ms
from integrations.google_drive import GoogleDriveClient

logger = logging.getLogger(__name__)

_INTAKE_LOCK = threading.Lock()


def existing_intake_record(
    client: AirtableClient,
    *,
    file_id: str,
    name: str,
    size: int | None,
) -> dict[str, Any] | None:
    match = existing_intake_match(client, file_id=file_id, name=name, size=size)
    return match[0] if match else None


def existing_intake_match(
    client: AirtableClient,
    *,
    file_id: str,
    name: str,
    size: int | None,
) -> tuple[dict[str, Any], str] | None:
    fields = ["Asset Name", "Google Drive File ID", "File_Size_Bytes"]
    for formula, reason in intake_duplicate_formulas(file_id, name, size):
        rows = client.list_records(
            MEDIA_ASSETS_TABLE,
            formula=formula,
            max_records=1,
            fields=fields,
        )
        if rows:
            return rows[0], reason
    return None


def unknown_airtable_fields(exc: BaseException) -> list[str]:
    chunks = [str(exc)]
    response = getattr(exc, "response", None)
    if response is not None:
        chunks.append(str(getattr(response, "text", "") or ""))
    return re.findall(r'Unknown field name:\s*"([^"]+)"', "\n".join(chunks), flags=re.I)


def create_intake_records(client: AirtableClient, fields: dict[str, Any]) -> list[dict[str, Any]]:
    pending = dict(fields)
    for _attempt in range(5):
        try:
            return client.create_records(MEDIA_ASSETS_TABLE, [pending], typecast=True)
        except Exception as exc:
            dropped = [name for name in unknown_airtable_fields(exc) if name in pending]
            if not dropped:
                raise
            for name in dropped:
                pending.pop(name, None)
            logger.warning("A2 retrying intake without unknown Airtable fields: %s", ", ".join(dropped))
    return client.create_records(MEDIA_ASSETS_TABLE, [pending], typecast=True)


def _intake_fields(file: dict[str, Any], *, share_url: str, batch_id: str) -> dict[str, Any]:
    fields = {
        "Asset Name": str(file.get("name") or "").strip(),
        "Google Drive File ID": str(file.get("id") or ""),
        "Intake_Source_Drive_ID": str(file.get("id") or ""),
        "Google Drive URL": share_url,
        "MIME_Type": str(file.get("mimeType") or ""),
        "File_Extension": str(file.get("fileExtension") or ""),
        "File_Size_Bytes": parse_bytes(file.get("size")),
        "Intake_Status": "Created",
        "Intake_Date": iso_ms(),
        "Intake_Batch_ID": batch_id,
        "Classification_Status": "Needs Classification",
        "Active": True,
        # Fail closed while the visual preflight is pending.
        "Do_Not_Use": media_requires_screen(str(file.get("name") or ""), str(file.get("mimeType") or ""), classify_intake_file(str(file.get("name") or ""), str(file.get("mimeType") or ""))),
        "Capture_Source": "Self Filmed",
        "Rights_Status": "Owned",
        "Drive_Access_Status": "Public",
        "Asset_Status": "Available",
    }
    duration = drive_video_duration_seconds(file)
    if duration:
        fields["Duration_Seconds"] = duration
    return fields


def _drive_parents(item: dict[str, Any]) -> list[str]:
    return parent_ids(item.get("parents"))


def _existing_file_parents(drive: GoogleDriveClient, record: dict[str, Any] | None) -> list[str]:
    drive_id = existing_drive_id(record)
    if not drive_id:
        return []
    try:
        meta = drive.get_file(drive_id, fields="id,parents")
        return parent_ids(meta.get("parents"))
    except Exception:
        logger.exception("A2 could not read Drive parents for existing asset %s", drive_id)
        raise


def _annotate_ingestion_route(
    item: dict[str, Any],
    *,
    match: tuple[dict[str, Any], str] | None = None,
    existing_parents: list[str] | None = None,
) -> dict[str, Any]:
    record, reason = match if match else (None, None)
    return {
        "id": item.get("id"),
        "name": item.get("name"),
        "mime": item.get("mimeType"),
        "route": classify_intake_file(str(item.get("name") or ""), str(item.get("mimeType") or "")),
        "size": parse_bytes(item.get("size")),
        "parents": _drive_parents(item),
        "existing_media_asset_id": str((record or {}).get("id") or "") or None,
        "existing_drive_id": existing_drive_id(record) or None,
        "existing_parents": list(existing_parents or []),
        "duplicate_reason": reason,
    }


def _clear_processed_residue(
    drive: GoogleDriveClient,
    item: dict[str, Any],
    *,
    existing: dict[str, Any],
    reason: str,
) -> str:
    leftover_id = str(item.get("id") or "").strip()
    action = processed_residue_action(
        leftover_id=leftover_id,
        leftover_parents=_drive_parents(item),
        existing_drive_id=existing_drive_id(existing),
        existing_parents=_existing_file_parents(drive, existing),
        duplicate_reason=reason,
    )
    if action == "remove_ingestion_parent":
        drive.remove_parent(leftover_id, GDRIVE_INGESTION_FOLDER)
        return action
    if action == "trash_leftover":
        drive.trash_file(leftover_id)
        return action
    if action == "retry_move":
        route = classify_intake_file(str(item.get("name") or ""), str(item.get("mimeType") or ""))
        dest = GDRIVE_FOLDERS[route]
        drive.move_file(leftover_id, dest, remove_parent_id=GDRIVE_INGESTION_FOLDER)
        return action
    logger.warning("A2 processed leftover %s has no safe heal action", leftover_id)
    return action


def _list_ingestion_files(drive: GoogleDriveClient) -> list[dict[str, Any]]:
    return drive.list_files(
        query=f"'{GDRIVE_INGESTION_FOLDER}' in parents and trashed = false",
        page_size=A2_DRIVE_PAGE_SIZE,
        fields="files(id,name,mimeType,size,fileExtension,webContentLink,webViewLink,createdTime,modifiedTime,parents,videoMediaMetadata)",
    )


def _preview_base(*, test_run_id: str | None = None) -> dict[str, Any]:
    return {
        "make_scenario_id": MAKE_SCENARIO_ID,
        "make_scenario_name": MAKE_SCENARIO_NAME,
        "intake_batch_id": chicago_now().strftime("%Y-%m-%d-%H") + "-AssetIntake",
        "test_run_id": test_run_id,
    }


def _start_oversize_compression() -> dict[str, Any]:
    from a1s.processor import process_request as process_a1s

    return process_a1s()


def _daisy_a2b(*, wait_for_next: bool, test_run_id: str | None) -> dict[str, Any]:
    from a2b.processor import process_request as process_a2b

    return trigger_next(
        "a2b",
        daisy_payload("a2b"),
        python_call=lambda: process_a2b(
            dry_run=False,
            trigger_a3=False,
            wait_for_next=wait_for_next,
            drain=True,
            test_run_id=test_run_id,
        ),
        wait=as_bool(wait_for_next, True),
    )


def _intake_pass(
    *,
    trigger_a2b: bool = False,
    wait_for_next: bool = True,
    test_run_id: str | None = None,
) -> dict[str, Any]:
    preview = _preview_base(test_run_id=test_run_id)
    drive = GoogleDriveClient()
    files = _list_ingestion_files(drive)
    preview["file_ids"] = [str(item.get("id") or "") for item in files]
    preview["files_found"] = bool(files)

    intaken: list[str] = []
    skipped_oversize: list[str] = []
    skipped_existing: list[str] = []
    skipped_errors: list[str] = []
    if files:
        client = AirtableClient()
        batch_id = str(preview["intake_batch_id"])
        for item in files:
            file_id = str(item.get("id") or "")
            name = str(item.get("name") or "")
            mime = str(item.get("mimeType") or "")
            size = parse_bytes(item.get("size"))
            try:
                existing_match = existing_intake_match(client, file_id=file_id, name=name, size=size)
                if existing_match:
                    existing, reason = existing_match
                    skipped_existing.append(file_id)
                    if file_id:
                        try:
                            _clear_processed_residue(drive, item, existing=existing, reason=reason)
                        except Exception:
                            logger.exception(
                                "A2 failed to clear processed leftover %s (%s)",
                                name,
                                file_id,
                            )
                            skipped_errors.append(file_id)
                    continue
                if size > MAX_FILE_BYTES:
                    skipped_oversize.append(file_id)
                    continue
                route = classify_intake_file(name, mime)
                screen = None
                if media_requires_screen(name, mime, route):
                    # Preflight BEFORE sharing the original publicly or moving it.
                    try:
                        source_bytes, _source_mime = drive.download_file(file_id)
                        screen = screen_asset(
                            content=source_bytes, filename=name,
                            mime_type=mime or _source_mime,
                        )
                    except Exception:
                        logger.exception("A2 visual provenance scan failed for %s", file_id)
                        screen = {
                            "decision": "review",
                            "indicators": [],
                            "evidence": "Visual screen could not inspect the source",
                            "frames_checked": 0,
                        }
                approved_visual = screen is None or screen["decision"] == "clean"
                shared = drive.share_anyone_reader(file_id) if approved_visual else {}
                share_url = str(shared.get("webContentLink") or shared.get("webViewLink") or "")
                created = create_intake_records(
                    client,
                    _intake_fields(item, share_url=share_url, batch_id=batch_id),
                )
                record_id = created[0]["id"] if created else ""
                dest = GDRIVE_FOLDERS[route]
                moved = drive.move_file(file_id, dest, remove_parent_id=GDRIVE_INGESTION_FOLDER)
                moved_id = str(moved.get("id") or file_id)
                overlay = a2_route_fields(route, name, moved_id)
                if screen is not None:
                    overlay["Do_Not_Use"] = not approved_visual
                    overlay["Potential_Match_Notes"] = screening_note(screen)
                    if not approved_visual:
                        overlay["Drive_Access_Status"] = "Private"
                        overlay["Raw_Source_Eligibility"] = (
                            "Ineligible" if screen["decision"] == "blocked" else "Needs Review"
                        )
                        overlay["Exclusion_Reasons"] = (
                            ["Watermarked/Branded"] if screen["indicators"] else ["Other"]
                        )
                if route == "audio":
                    try:
                        converted = apply_drive_wav_to_mp3(drive, moved_id, filename=name, mime_type=mime)
                        if converted.changed:
                            name = converted.filename
                            mime = converted.mime_type
                            overlay["Asset Name"] = name
                            overlay["MIME_Type"] = converted.mime_type
                            overlay["File_Extension"] = "mp3"
                            overlay["File_Size_Bytes"] = converted.file_size_bytes
                            size = converted.file_size_bytes
                    except Exception:
                        pass
                if route == "audio" and not is_voiceover_audio(filename=name, role=str(overlay.get("Asset_Role") or "")):
                    try:
                        silence = apply_drive_leading_silence(drive, moved_id, filename=name, mime_type=mime)
                        overlay.update(silence.airtable_fields())
                        if silence.content:
                            overlay["File_Size_Bytes"] = len(silence.content)
                            size = len(silence.content)
                    except Exception:
                        overlay["Leading_Silence_Status"] = STATUS_FAILED
                        overlay["Leading_Silence_Removed_Seconds"] = 0
                client.update_record(MEDIA_ASSETS_TABLE, record_id, overlay, typecast=True)
                # Intake notification emails are intentionally disabled.
                intaken.append(record_id)
            except Exception:
                logger.exception("A2 intake failed for %s (%s); continuing remaining files", name, file_id)
                if file_id:
                    skipped_errors.append(file_id)

    preview["intaken_ids"] = intaken
    preview["skipped_oversize_ids"] = skipped_oversize
    preview["skipped_existing_ids"] = skipped_existing
    preview["skipped_error_ids"] = skipped_errors
    next_result = None
    if trigger_a2b:
        next_result = _daisy_a2b(wait_for_next=wait_for_next, test_run_id=test_run_id)
    return {
        "processed": True,
        "files_found": bool(files),
        "intaken_count": len(intaken),
        "skipped_oversize_count": len(skipped_oversize),
        "skipped_existing_count": len(skipped_existing),
        "skipped_error_count": len(skipped_errors),
        "a2b": next_result,
        **preview,
    }


def _merge_pass(total: dict[str, Any], result: dict[str, Any]) -> None:
    total["intaken_ids"].extend(result.get("intaken_ids") or [])
    total["skipped_oversize_ids"].extend(result.get("skipped_oversize_ids") or [])
    total["skipped_existing_ids"].extend(result.get("skipped_existing_ids") or [])
    total["skipped_error_ids"].extend(result.get("skipped_error_ids") or [])
    total["file_ids"] = list(result.get("file_ids") or [])
    total["files_found"] = bool(total["files_found"] or result.get("files_found"))
    total["intake_passes"] = int(total.get("intake_passes") or 0) + 1


def drain_until_idle(
    *,
    trigger_a2b: bool = True,
    wait_for_next: bool = True,
    test_run_id: str | None = None,
) -> dict[str, Any]:
    preview = _preview_base(test_run_id=test_run_id)
    total: dict[str, Any] = {
        **preview,
        "intaken_ids": [],
        "skipped_oversize_ids": [],
        "skipped_existing_ids": [],
        "skipped_error_ids": [],
        "file_ids": [],
        "files_found": False,
        "intake_passes": 0,
        "compression_started": False,
        "a1s": None,
        "a2b": None,
    }
    started_a1s = False
    for _pass in range(A2_DRAIN_MAX_PASSES):
        result = _intake_pass(trigger_a2b=False, wait_for_next=False, test_run_id=test_run_id)
        _merge_pass(total, result)
        if result.get("skipped_oversize_count") and not started_a1s:
            try:
                total["a1s"] = _start_oversize_compression()
                started_a1s = True
                total["compression_started"] = True
            except Exception:
                logger.exception("A2 drain could not start oversized compression")
        if result.get("intaken_count"):
            continue
        if result.get("skipped_error_count"):
            logger.warning(
                "A2 drain retrying after leftover/intake errors (pass errors=%s existing=%s)",
                result.get("skipped_error_count"),
                result.get("skipped_existing_count"),
            )
            continue
        break
    if trigger_a2b:
        total["a2b"] = _daisy_a2b(wait_for_next=True, test_run_id=test_run_id)
    return {
        "processed": True,
        "drained": True,
        "files_found": bool(total["files_found"]),
        "intaken_count": len(total["intaken_ids"]),
        "skipped_oversize_count": len(total["skipped_oversize_ids"]),
        "skipped_existing_count": len(total["skipped_existing_ids"]),
        "skipped_error_count": len(total["skipped_error_ids"]),
        **total,
    }


def process_request(
    *,
    dry_run: bool = False,
    trigger_a2b: bool = True,
    wait_for_next: bool = True,
    test_run_id: str | None = None,
    drain: bool = False,
    wait: bool = False,
) -> dict[str, Any]:
    preview = _preview_base(test_run_id=test_run_id)
    if dry_run:
        drive = GoogleDriveClient()
        files = _list_ingestion_files(drive)
        preview["file_ids"] = [str(item.get("id") or "") for item in files]
        preview["files_found"] = bool(files)
        client = AirtableClient() if files else None
        routes = []
        for item in files:
            file_id = str(item.get("id") or "")
            name = str(item.get("name") or "")
            size = parse_bytes(item.get("size"))
            match = None
            existing_parents: list[str] = []
            if client:
                try:
                    match = existing_intake_match(client, file_id=file_id, name=name, size=size)
                    if match:
                        existing_parents = _existing_file_parents(drive, match[0])
                except Exception:
                    logger.exception("A2 dry-run could not annotate duplicate for %s (%s)", name, file_id)
                    raise
            routes.append(_annotate_ingestion_route(item, match=match, existing_parents=existing_parents))
        preview["routes"] = routes
        return {"processed": False, "dry_run": True, **preview}

    if drain:
        if not _INTAKE_LOCK.acquire(blocking=False):
            files = []
            try:
                files = _list_ingestion_files(GoogleDriveClient())
            except Exception:
                logger.exception("A2 could not list ingestion folder while intake already running")
            return {
                "processed": False,
                "reason": "intake_already_running",
                "intaken_count": 0,
                "skipped_oversize_count": 0,
                "skipped_existing_count": 0,
                "files_found": bool(files),
                "file_ids": [str(item.get("id") or "") for item in files],
                **preview,
            }
        drive = GoogleDriveClient()
        try:
            files = _list_ingestion_files(drive)
        except Exception:
            _INTAKE_LOCK.release()
            raise
        preview["file_ids"] = [str(item.get("id") or "") for item in files]
        preview["files_found"] = bool(files)

        def _run() -> None:
            try:
                drain_until_idle(
                    trigger_a2b=False,
                    wait_for_next=False,
                    test_run_id=test_run_id,
                )
            except Exception:
                logger.exception("A2 intake drain failed")
            finally:
                _INTAKE_LOCK.release()
            if trigger_a2b:
                try:
                    _daisy_a2b(wait_for_next=True, test_run_id=test_run_id)
                except Exception:
                    logger.exception("A2 drain could not daisy-chain A2B")

        thread = threading.Thread(target=_run, daemon=True, name="a2-intake-drain")
        thread.start()
        if wait:
            thread.join()
        return {
            "processed": True,
            "draining": True,
            "files_found": bool(files),
            "intaken_count": 0,
            "skipped_oversize_count": 0,
            "skipped_existing_count": 0,
            **preview,
        }

    acquired = _INTAKE_LOCK.acquire(blocking=True, timeout=15 * 60)
    if not acquired:
        return {
            "processed": False,
            "reason": "intake_already_running",
            "intaken_count": 0,
            "skipped_oversize_count": 0,
            "skipped_existing_count": 0,
            "files_found": False,
            **preview,
        }
    try:
        return _intake_pass(
            trigger_a2b=trigger_a2b,
            wait_for_next=wait_for_next,
            test_run_id=test_run_id,
        )
    finally:
        _INTAKE_LOCK.release()
