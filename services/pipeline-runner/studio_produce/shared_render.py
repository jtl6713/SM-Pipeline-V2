"""One Remotion render shared across equivalent 9:16 vertical short outputs."""

from __future__ import annotations

import hashlib
import json
from typing import Any

from render.fields import field, field_str, parse_json_field
from render.scoped_mix_4324 import isolated as scoped_mix_isolated
from render.youtube_first_frame import youtube_first_frame_enabled_for_output
from r5.processor import review_fields_after_successful_render
from studio_produce.constants import PLATFORM_OUTPUTS_TABLE, STORY_OUTPUT_TYPES
from studio_produce.stamp import is_native_photo

SHARED_RENDER_OUTPUT_TYPES = frozenset({"Reel", "Short", "Video Draft"})
CANONICAL_PLATFORM_ORDER = ("Instagram", "Facebook", "YouTube", "TikTok")
# Joined-MP3 encoder padding is a few frames, not a different edit.
SHARED_RENDER_PADDING_FRAMES = 15


def _is_exact_vibe_remount(output: dict[str, Any]) -> bool:
    """Allow only genuine multi-cut Vibe sources, never a finished passthrough.

    The exact render-clip JSON is hashed for Vibe outputs, because ordinary
    shared-render normalization intentionally ignores source video in/out
    offsets. That normalization is not safe for two different beat cuts of
    the same original video.
    """
    notes = field_str(output, "Output_Notes").lower()
    if "vibe cut" not in notes or "remounting music montage" not in notes:
        return False
    raw = field_str(output, "Render_Clip_List_JSON")
    try:
        clips = json.loads(raw)
    except (ValueError, TypeError):
        return False
    return (
        isinstance(clips, list)
        and len(clips) >= 2
        and all(isinstance(clip, dict)
                and str(clip.get("mediaKind") or clip.get("media_kind") or "").lower() == "video"
                for clip in clips)
    )


def is_shared_render_eligible(output: dict[str, Any]) -> bool:
    if scoped_mix_isolated(output):
        return False
    # A pipeline narration or fanout recovery hold is a publication fence, not
    # permission to inherit a different output's durable render claim.
    # Match the existing exact recovery hold; let ordinary T1/R4/R5
    # validate an independent render without altering any hold.
    if (field(output, "Do_Not_Publish") is True
            and field_str(output, "Publish_Hold_Source") == "pipeline"
            and field_str(output, "Publish_Hold_Reason") in {
                "Voiceover URL missing; repair before rendering.",
                "Recovery fanout requires separate safety verification before publishing.",
            }):
        return False
    notes = field_str(output, "Output_Notes").lower()
    # A true finished-video passthrough is platform-specific; do not share.
    # Vibe Cut remounts are newly edited multi-cut videos, despite the legacy
    # finished-video marker in their stamped Output_Notes.
    if "finished passthrough" in notes:
        return False
    if "ez-input=finished-video" in notes and not _is_exact_vibe_remount(output):
        return False
    if field_str(output, "Render_Status") == "Rendered" and not field_str(output, "Composition_ID"):
        return False
    ratio = field_str(output, "Aspect_Ratio").replace("x", ":")
    if ratio != "9:16":
        return False
    output_type = field_str(output, "Studio_Output_Type") or field_str(output, "Output_Type")
    if output_type in STORY_OUTPUT_TYPES or output_type not in SHARED_RENDER_OUTPUT_TYPES:
        return False
    platform = field_str(output, "Platform")
    # A YouTube-specific encoded cover must not be inherited from an IG/FB
    # canonical render or propagated to other platforms. This deliberately
    # isolates only opted-in Shorts while preserving shared rendering otherwise.
    if youtube_first_frame_enabled_for_output(output):
        return False
    mapping = field_str(output, "Platform_Output_Type")
    if is_native_photo(platform, output_type, mapping):
        return False
    if field_str(output, "Render_Status") == "Native Photo Route":
        return False
    return True


def _normalized_clip_key(raw: str, *, ignore_duration: bool = False) -> str:
    text = str(raw or "").strip()
    if not text:
        return ""
    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        return hashlib.sha256(text.encode("utf-8")).hexdigest()
    if isinstance(payload, list):
        normalized = []
        from studio_produce.timed_script import clip_is_authoritative

        for clip in payload:
            if not isinstance(clip, dict):
                continue
            overlay = clip.get("overlay") if isinstance(clip.get("overlay"), dict) else None
            overlay_text = ""
            if overlay:
                overlay_text = str(overlay.get("text") or "").strip()
            row = {
                "url": str(clip.get("url") or clip.get("src") or "").strip(),
                # Ignore per-output durationFrames — T1 can extend one sibling while others
                # still carry a stale stamp total and must stay in the same shared render.
                "overlay": overlay_text,
            }
            if clip_is_authoritative(clip):
                row["timingMode"] = "authoritative"
                # Same stills and the same voiceover file are one video. A few frames of
                # joined-MP3 encoder padding must not start a second Remotion render.
                # Without a voiceover URL, scene length is the clock and stays in the key.
                if not ignore_duration:
                    try:
                        row["durationFrames"] = int(clip.get("durationFrames") or 0)
                    except (TypeError, ValueError):
                        row["durationFrames"] = 0
            normalized.append(row)
        return hashlib.sha256(json.dumps(normalized, sort_keys=True).encode("utf-8")).hexdigest()
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()


def _authoritative_clips(output: dict[str, Any]) -> bool:
    from studio_produce.timed_script import clips_use_authoritative_timing

    raw = field_str(output, "Render_Clip_List_JSON")
    try:
        payload = json.loads(raw) if raw else None
    except json.JSONDecodeError:
        return False
    return clips_use_authoritative_timing(payload if isinstance(payload, list) else [])


def _frame_total(output: dict[str, Any]) -> int:
    raw = field_str(output, "Render_Clip_List_JSON")
    try:
        payload = json.loads(raw) if raw else None
    except json.JSONDecodeError:
        payload = None
    if isinstance(payload, list):
        total = 0
        counted = False
        for clip in payload:
            if not isinstance(clip, dict):
                continue
            try:
                frames = int(clip.get("durationFrames") or 0)
            except (TypeError, ValueError):
                frames = 0
            if frames > 0:
                total += frames
                counted = True
        if counted:
            return total
    try:
        stored = int(field(output, "Render_Total_Frames") or 0)
    except (TypeError, ValueError):
        stored = 0
    return stored


def render_equivalence_key(output: dict[str, Any], *, ignore_duration: bool = False) -> str | None:
    if not is_shared_render_eligible(output):
        return None
    voiceover = field_str(output, "Voiceover_URL")
    raw_clips = field_str(output, "Render_Clip_List_JSON")
    clip_key = (
        hashlib.sha256(raw_clips.encode("utf-8")).hexdigest()
        if _is_exact_vibe_remount(output)
        else _normalized_clip_key(raw_clips, ignore_duration=ignore_duration and bool(voiceover))
    )
    if not clip_key:
        return None
    # Do not key on Timing_Status, Timing_Timeline_JSON, or Render_Total_Frames.
    # T1 often marks Instagram Ready + writes the timeline while YouTube/TikTok
    # still sit at Pending with the pre-T1 frame total (Content 484 / Output 2448).
    # Those rows are the same 9:16 short and must share one Remotion render.
    # A few frames of joined-MP3 padding are handled by ignore_duration +
    # _padding_clusters, not by putting the frame total back in this key.
    parts = [
        clip_key,
        field_str(output, "Composition_ID"),
        field_str(output, "Music_URL"),
        voiceover,
        field_str(output, "Studio_Effective_Voiceover_Mode"),
        field_str(output, "Studio_Effective_Background_Music_Mode"),
        str(field(output, "Music_Volume") or ""),
        str(field(output, "Music_Ducked_Volume") or ""),
        str(field(output, "Voiceover_Render_Volume") or ""),
        str(field(output, "Voiceover_Volume") or ""),
        str(field(output, "Music_Ducking_Enabled") or ""),
        str(field(output, "Music_Duck_Fade_Frames") or ""),
        field_str(output, "Creative_Render_Manifest_JSON"),
        str(field(output, "Video_Duration_Seconds_Override") or ""),
    ]
    return "|".join(parts)


def pick_canonical(outputs: list[dict[str, Any]]) -> dict[str, Any]:
    def rank(row: dict[str, Any]) -> tuple[int, str]:
        platform = field_str(row, "Platform")
        try:
            order = CANONICAL_PLATFORM_ORDER.index(platform)
        except ValueError:
            order = len(CANONICAL_PLATFORM_ORDER)
        return order, field_str(row, "Output_ID")

    return sorted(outputs, key=rank)[0]


def _padding_clusters(rows: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    """Keep stamps that differ only by joined-MP3 padding in one render."""
    ordered = sorted(rows, key=_frame_total)
    clusters: list[list[dict[str, Any]]] = []
    current: list[dict[str, Any]] = []
    anchor: int | None = None
    for row in ordered:
        total = _frame_total(row)
        if anchor is None or total - anchor <= SHARED_RENDER_PADDING_FRAMES:
            current.append(row)
            if anchor is None:
                anchor = total
            continue
        clusters.append(current)
        current = [row]
        anchor = total
    if current:
        clusters.append(current)
    return clusters


def _durable_shared_owner(output: dict[str, Any]) -> bool:
    """Keep the persisted owner, not a newly preferred platform, in its group.

    Applies even after trial rollback. Selected-photo claims carry an explicit
    shared group in their admission props; older independent jobs stay solo.
    """
    from render.concurrent_claim import claim_marker
    ordinary = claim_marker(output)
    if ordinary is not None:
        if ordinary.get("state") != "settled":
            return True
        return bool(ordinary.get("job_id") and ordinary["job_id"] == field_str(output, "Remotion_Job_ID"))
    props = parse_json_field(field(output, "Remotion_Props_JSON"))
    selected = parse_json_field(field(output, "Studio_Selected_Photo_Render_Claim"))
    admission = props.get("studio_selected_photo_admission_v1") if isinstance(props, dict) else None
    return bool(isinstance(admission, dict) and isinstance(selected, dict)
                and admission.get("shared_group_key") and admission.get("claim_id")
                and admission["claim_id"] == selected.get("claim_id")
                and selected.get("state") in {"claimed", "attached"})


def has_unreconciled_renderer_job(output: dict[str, Any]) -> bool:
    """An admitted or ambiguous provider job must keep its own identity until R5."""
    from render.concurrent_claim import claim_marker
    claim = claim_marker(output)
    if claim is not None and claim.get('state') != 'settled':
        return True
    selected = parse_json_field(field(output, "Studio_Selected_Photo_Render_Claim"))
    if isinstance(selected, dict) and selected.get("state") == "claimed":
        return True
    if not (field_str(output, "Remotion_Job_ID") or field_str(output, "Remotion_Status_URL")):
        return False
    return not (
        field_str(output, "Render_Status") == "Rendered"
        and bool(field_str(output, "Final_File_URL") or field_str(output, "Studio_Preview_URL"))
    )


def reservation_only_render_candidate(output: dict[str, Any], *, allow_unscheduled_story_recovery: bool = False) -> bool:
    """Pre-approval MAE placeholders are not permission to share over a fence.

    A never-launched, unheld output with only a future requested schedule or
    pre-approval publish label may take its ordinary independent R4 path.
    Approved packages, provider activity, actual schedules and holds remain
    immutable. This predicate grants no approval or scheduling authority.
    """
    from datetime import datetime, timezone
    if (field_str(output, "Output_Status") != "In Production"
            or field_str(output, "Render_Status") not in {"Ready for Render", "Waiting in Render Queue"}
            or field_str(output, "Review_Status") not in {"", "Pending Review"}
            or field_str(output, "Publish_Status") not in {"", "Not Ready", "Ready to Publish"}
            or field(output, "Auto_Publish_Enabled") is True
            or field(output, "Do_Not_Publish") is not False
            or any(field_str(output, name) for name in (
                "Test_Run_ID", "Remotion_Job_ID", "Remotion_Status_URL", "Final_File_URL",
                "Studio_Preview_URL", "Final_File_ID", "Publish_Asset_URL", "Production_Approved_At",
                "Studio_Scheduled_At", "Published_At",
                "Platform_Post_ID", "Platform_Media_ID", "Platform_Post_URL", "Publish_Started_At",
                "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At", "Publish_Locked_At",
                "Studio_Render_Review_Hold_ID", "Studio_Render_Review_Hold_Owner",
                "Studio_Review_Hold_ID", "Studio_Review_Hold_Owner", "Studio_Render_Review_Session_ID",
                "Publish_Hold_Reason", "Replace_Transaction_ID"))
            or field(output, "Studio_Render_Review_Hold_Active") is True
            or any(field_str(output, name) not in {"", "0"} for name in (
                "Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))):
        return False
    scheduled = field_str(output, "Scheduled_Post_Date")
    youtube_mirror = field_str(output, "YouTube_Scheduled_Publish_At")
    # The atomic Platform Output seed reservation mirrors the requested slot
    # into both YouTube clocks before approval. It must remain immutable, but
    # it does not prohibit rendering the never-launched, unapproved media.
    # Never accept a standalone, mismatched, expired or non-Short mirror.
    if youtube_mirror:
        if (field_str(output, "Platform") != "YouTube"
                or (field_str(output, "Studio_Output_Type") or field_str(output, "Output_Type")) != "Short"
                or not scheduled
                or any(field_str(output, key) for key in (
                    "YouTube_Video_ID", "YouTube_Upload_ID",
                    "Platform_Publish_Response_JSON"))):
            return False
        try:
            mirror_instant = datetime.fromisoformat(youtube_mirror.replace("Z", "+00:00"))
            seed_instant = datetime.fromisoformat(scheduled.replace("Z", "+00:00"))
            if (mirror_instant.tzinfo is None or seed_instant.tzinfo is None
                    or mirror_instant != seed_instant):
                return False
        except ValueError:
            return False
    if scheduled:
        try:
            instant = datetime.fromisoformat(scheduled.replace("Z", "+00:00"))
            if instant.tzinfo is None or instant <= datetime.now(timezone.utc):
                return False
        except ValueError:
            return False
    # The ordinary parked-Story admission also supports exact unscheduled
    # preapproval recovery. This opt-in is not used by shared-render planning.
    # All existing ownership and publishing fences above remain mandatory.
    unscheduled_story = (
        allow_unscheduled_story_recovery
        and not scheduled and not youtube_mirror
        and field_str(output, "Studio_Output_Type") == "Story"
        and field_str(output, "Publish_Status") == "Not Ready"
        and field(output, "Auto_Publish_Enabled") is False
    )
    return bool(scheduled or field_str(output, "Publish_Status") == "Ready to Publish" or unscheduled_story)


def can_render_alone(output: dict[str, Any]) -> bool:
    """A sibling that could not take the shared file may render its own.

    Sharing refuses a target with a tentative date, a source that rendered
    outside the group, or a source already approved. Those never change by
    waiting (#5787). Only a never-launched, unapproved, unheld output
    qualifies; R4 still reserves its own exact claim. No date is changed.
    """
    from render.concurrent_claim import claim_marker
    return bool(
        field_str(output, "Output_Status") == "In Production"
        and field_str(output, "Render_Status") in {"Ready for Render", "Waiting in Render Queue"}
        and field_str(output, "Review_Status") in {"", "Pending Review"}
        and field_str(output, "Publish_Status") in {"", "Not Ready", "Ready to Publish"}
        and field(output, "Auto_Publish_Enabled") is not True
        and field(output, "Do_Not_Publish") is not True
        and field(output, "Studio_Render_Review_Hold_Active") is not True
        and claim_marker(output) is None
        and not any(field_str(output, name) for name in (
            "Studio_Selected_Photo_Render_Claim", "Remotion_Job_ID", "Remotion_Status_URL",
            "Final_File_URL", "Final_File_ID", "Studio_Preview_URL", "Test_Run_ID",
            "Production_Approved_At", "Studio_Scheduled_At", "Published_At", "Publish_Asset_URL",
            "Platform_Post_ID", "Platform_Media_ID", "Platform_Post_URL", "YouTube_Video_ID",
            "Publish_Started_At", "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At",
            "Publish_Locked_At", "Publish_Hold_Reason", "Studio_Review_Hold_ID",
            "Studio_Render_Review_Hold_ID", "Studio_Scoped_Mix_4324"))
        and all(field_str(output, name) in {"", "0"} for name in (
            "Publish_Attempt_Count", "Studio_Publish_Dispatch_Count")))


def _needs_independent_fanout_reel(row, source):
    """A settled sibling cannot donate its claim across a protected publish hold."""
    from render.concurrent_claim import claim_marker
    claim = claim_marker(source)
    if not (claim and claim.get("state") == "settled" and claim.get("job_id")
            and claim["job_id"] == field_str(source, "Remotion_Job_ID")
            and field_str(source, "Render_Status") == "Rendered"
            and field_str(source, "Output_Status") in {"Approved for Publishing", "Published"}
            and (field_str(source, "Final_File_URL") or field_str(source, "Studio_Preview_URL"))):
        return False
    return (
        field_str(row, "Platform") == "Facebook" and field_str(row, "Studio_Output_Type") == "Reel"
        and field_str(row, "Output_Status") == "In Production"
        and field_str(row, "Render_Status") == "Waiting in Render Queue"
        and field(row, "Do_Not_Publish") is True and field(row, "Auto_Publish_Enabled") is False
        and field_str(row, "Publish_Hold_Source") == "pipeline"
        and field_str(row, "Publish_Hold_Reason") == "Recovery fanout requires separate safety verification before publishing."
        and field_str(row, "Publish_Status") == "Not Ready"
        and field_str(row, "Review_Status") in {"", "Pending"}
        and claim_marker(row) is None
        and not any(field_str(row, k) for k in (
            "Studio_Selected_Photo_Render_Claim", "Remotion_Job_ID", "Remotion_Status_URL",
            "Final_File_URL", "Studio_Preview_URL", "Test_Run_ID", "Production_Approved_At",
            "Scheduled_Post_Date", "Studio_Scheduled_At", "YouTube_Scheduled_Publish_At",
            "Published_At", "Platform_Post_ID", "Platform_Media_ID", "Platform_Post_URL",
            "Publish_Started_At", "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At", "Publish_Locked_At"))
        and all(field_str(row, k) in {"", "0"} for k in ("Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))
    )


def build_shared_render_plan(outputs: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    plan: dict[str, dict[str, Any]] = {}
    grouped: dict[str, list[dict[str, Any]]] = {}
    voiced: dict[str, list[dict[str, Any]]] = {}
    for row in outputs or []:
        if not row or not row.get("id"):
            continue
        # Never demote an already admitted job to a shared-render sibling.
        # Rebuild the plan after R5 harvests it, not before.
        if has_unreconciled_renderer_job(row) and not _durable_shared_owner(row):
            plan[row["id"]] = {"role": "solo", "canonical_id": row["id"], "sibling_ids": []}
            continue
        if reservation_only_render_candidate(row):
            plan[row["id"]] = {"role": "solo", "canonical_id": row["id"], "sibling_ids": [],
                               "reservation_only": True}
            continue
        if field_str(row, "Voiceover_URL") and _authoritative_clips(row):
            content_key = render_equivalence_key(row, ignore_duration=True)
            if content_key:
                voiced.setdefault(content_key, []).append(row)
                continue
        key = render_equivalence_key(row)
        if not key:
            plan[row["id"]] = {"role": "solo", "canonical_id": row["id"], "sibling_ids": []}
            continue
        grouped.setdefault(key, []).append(row)

    for rows in voiced.values():
        for cluster in _padding_clusters(rows):
            grouped.setdefault(f"voice:{id(cluster)}", []).extend(cluster)

    for group in grouped.values():
        if len(group) < 2:
            row = group[0]
            plan[row["id"]] = {"role": "solo", "canonical_id": row["id"], "sibling_ids": []}
            continue
        owners = [row for row in group if _durable_shared_owner(row)]
        active_owners = [row for row in owners if has_unreconciled_renderer_job(row)]
        canonical = pick_canonical(active_owners or owners or group)
        canonical_id = canonical["id"]
        # Never demote another independently admitted job, even if old data
        # contains multiple owners. Only unowned siblings follow the leader.
        other_owned = {row["id"] for row in group if row["id"] != canonical_id
                       and has_unreconciled_renderer_job(row)}
        # Propagation refuses a held target. Keep the approved owner immutable
        # and route an unclaimed recovery Reel through ordinary T1/R4/R5 once.
        if not active_owners:
            other_owned.update(row["id"] for row in group if row["id"] != canonical_id
                               and _needs_independent_fanout_reel(row, canonical))
        for owner_id in other_owned:
            plan[owner_id] = {"role": "solo", "canonical_id": owner_id, "sibling_ids": []}
        sibling_ids = [row["id"] for row in group if row["id"] != canonical_id and row["id"] not in other_owned]
        plan[canonical_id] = {"role": "canonical", "canonical_id": canonical_id, "sibling_ids": sibling_ids}
        for sibling_id in sibling_ids:
            plan[sibling_id] = {"role": "sibling", "canonical_id": canonical_id, "sibling_ids": []}

    for row in outputs or []:
        row_id = row.get("id")
        if row_id and row_id not in plan:
            plan[row_id] = {"role": "solo", "canonical_id": row_id, "sibling_ids": []}
    return plan


def sort_outputs_for_shared_render(outputs: list[dict[str, Any]], plan: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    # A shared-render leader must precede its own dependents, not every
    # independent Story. One render admission per producer tick means that
    # global canonical-first ordering can starve the Story lane.
    def stable_key(row: dict[str, Any]) -> tuple[int, str, str]:
        raw = field_str(row, "Output_ID")
        try:
            number = int(raw)
        except (ValueError, TypeError):
            number = 2**63 - 1
        return number, raw, str(row.get("id") or "")

    owned, mains, stories, siblings = [], [], [], []
    for row in sorted(outputs or [], key=stable_key):
        role = plan.get(row.get("id") or "", {}).get("role")
        if has_unreconciled_renderer_job(row):
            owned.append(row)
        elif role == "sibling":
            siblings.append(row)
        elif (field_str(row, "Studio_Output_Type") or field_str(row, "Output_Type")) in STORY_OUTPUT_TYPES:
            stories.append(row)
        else:
            mains.append(row)

    # Interleave independent work, retaining completed rows in their lanes so
    # rebuilding the plan on the next tick does not reset to all mains first.
    # This changes only visit order, not render eligibility, claims or capacity.
    independent = []
    for index in range(max(len(mains), len(stories))):
        if index < len(mains):
            independent.append(mains[index])
        if index < len(stories):
            independent.append(stories[index])
    return owned + independent + siblings


def propagate_fields_from_source(source: dict[str, Any]) -> dict[str, Any]:
    fields: dict[str, Any] = {
        "Final_File_URL": field_str(source, "Final_File_URL") or None,
        "Final_File_ID": field_str(source, "Final_File_ID") or None,
        "Output_URL": field_str(source, "Output_URL") or None,
        "Studio_Preview_URL": field_str(source, "Studio_Preview_URL") or None,
        "Studio_Preview_R2_Key": field_str(source, "Studio_Preview_R2_Key") or None,
        "Studio_Preview_Updated_At": field_str(source, "Studio_Preview_Updated_At") or None,
        "Render_Status": "Rendered",
        "Output_Status": "Ready for Review",
        "Final_File_Storage_Status": field_str(source, "Final_File_Storage_Status") or "Uploaded",
        "Final_File_Error_Message": "",
        "Remotion_Error_Message": "",
        "Remotion_Job_ID": "",
        "Remotion_Status_URL": "",
        "Remotion_Props_JSON": "",
        "Render_Server_URL": field_str(source, "Render_Server_URL") or None,
        **review_fields_after_successful_render(source),
    }
    # A shared artifact carries its original byte-level receipt, never a
    # fabricated new proof or approval. The same public preview is retained.
    proof = field_str(source, "Studio_Media_Contract_Receipt_JSON")
    if proof:
        fields["Studio_Media_Contract_Receipt_JSON"] = proof
    clip_json = field_str(source, "Render_Clip_List_JSON")
    if clip_json:
        fields["Render_Clip_List_JSON"] = clip_json
    total_frames = field(source, "Render_Total_Frames")
    if total_frames not in (None, ""):
        fields["Render_Total_Frames"] = total_frames
    timing_json = field_str(source, "Timing_Timeline_JSON")
    if timing_json:
        fields["Timing_Timeline_JSON"] = timing_json
    timing_status = field_str(source, "Timing_Status")
    if timing_status:
        fields["Timing_Status"] = timing_status
    return fields


def _commit_durable_shared_render(client, source, target):
    from render.concurrent_claim import snapshot, _group, _rest, claim_marker
    from render.media_quality import committed_render_receipt_matches, render_contract
    try:
        src, dst = snapshot(source), snapshot(target)
        group = _group(source)
        job_id = field_str(source, "Remotion_Job_ID")
        if (not group or group != _group(target) or render_contract(source) is None
                or not committed_render_receipt_matches(source, job_id=job_id)):
            return False
        result = _rest(client, "rpc/studio_4403_share_render", "POST", {
            "p_source_id": src["id"], "p_target_id": dst["id"],
            "p_expected_source": src, "p_expected_target": dst, "p_group_key": group,
        })
        actual = result.get("output") if isinstance(result, dict) else None
        provenance = (actual.get("error_messages") or {}).get("Studio_Shared_Render_Receipt_4403") if isinstance(actual, dict) else None
        return bool(result.get("accepted") is True and isinstance(actual, dict)
                    and actual.get("id") == dst["id"] and actual.get("render_status") == "Rendered"
                    and actual.get("output_status") == "Ready for Review"
                    and actual.get("publish_status") == dst.get("publish_status")
                    and actual.get("final_file_url") == src.get("final_file_url")
                    and actual.get("studio_preview_url") == src.get("studio_preview_url")
                    and isinstance(provenance, dict) and provenance.get("source_output_id") == src["id"]
                    and provenance.get("source_claim_id") == claim_marker(source).get("claim_id")
                    and provenance.get("source_job_id") == job_id
                    and provenance.get("publishing_authorized") is False)
    except Exception:
        # An ambiguous CAS must not fall back to a legacy PATCH.
        return False


def propagate_render_result(client, source: dict[str, Any], sibling_ids: list[str]) -> list[str]:
    if not sibling_ids or scoped_mix_isolated(source):
        return []
    fields = propagate_fields_from_source(source)
    updated: list[str] = []
    for sibling_id in sibling_ids:
        if not sibling_id or sibling_id == source.get("id"):
            continue
        # A finished approved/scheduled package is immutable to production
        # continuation. Re-read the target, not just the initial grouping:
        # a reviewer may approve it after the shared plan was constructed.
        target = client.get_record(PLATFORM_OUTPUTS_TABLE, sibling_id)
        if not isinstance(target, dict) or target.get("id") != sibling_id:
            raise RuntimeError("Shared render sibling identity unavailable")
        if scoped_mix_isolated(target):
            continue
        if (field_str(target, "Review_Status") in {"Approved", "Final Approved"}
                or field_str(target, "Output_Status") in {"Approved for Publishing", "Published"}
                or field_str(target, "Publish_Status") in {"Ready to Schedule", "Ready to Publish", "Published"}
                or field(target, "Auto_Publish_Enabled") is True
                or any(field_str(target, key) for key in (
                    "Scheduled_Post_Date", "Studio_Scheduled_At",
                    "YouTube_Scheduled_Publish_At", "Published_At", "Platform_Post_ID",
                    "Platform_Media_ID", "Platform_Post_URL", "Publish_Started_At",
                    "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At", "Publish_Locked_At"))
                or any(field_str(target, key) not in {"", "0"} for key in (
                    "Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))):
            continue
        if (field_str(target, "Render_Status") == "Rendered"
                and (field_str(target, "Final_File_URL") or field_str(target, "Studio_Preview_URL"))):
            continue
        # The target can acquire a provider job after the original plan was
        # built. Propagation would otherwise clear its job and status URL.
        if has_unreconciled_renderer_job(target):
            continue
        live_source = client.get_record(PLATFORM_OUTPUTS_TABLE, source["id"])
        if not isinstance(live_source, dict) or live_source.get("id") != source["id"]:
            raise RuntimeError("Shared render source identity unavailable")
        if scoped_mix_isolated(live_source):
            return updated
        # A persisted owner can finish between plan construction and reuse.
        # Never copy its old revision, unverified bytes or a newly held target.
        from render.concurrent_claim import claim_marker
        if claim_marker(source) is not None or claim_marker(live_source) is not None:
            receipt = claim_marker(live_source) or {}
            if (receipt.get("state") != "settled" or not receipt.get("job_id")
                    or receipt["job_id"] != field_str(live_source, "Remotion_Job_ID")
                    or field_str(live_source, "Render_Status") != "Rendered"
                    or not field_str(live_source, "Studio_Media_Contract_Receipt_JSON")
                    or not field_str(live_source, "Final_File_URL")
                    or not field_str(live_source, "Studio_Preview_URL")
                    or propagate_fields_from_source(live_source) != fields
                    or field(target, "Do_Not_Publish") is True
                    or any(field_str(target, key) for key in (
                        "Publish_Hold_Reason", "Studio_Review_Hold_ID", "Studio_Render_Review_Hold_ID",
                        "Studio_Review_Hold_Owner", "Studio_Render_Review_Hold_Owner"))):
                continue
            fresh_plan = build_shared_render_plan([live_source, target])
            if fresh_plan.get(target["id"], {}).get("canonical_id") != live_source["id"]:
                continue
        from studio_produce.selected_photo_render import current_render_identity, render_receipt, source_receipt
        from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
        target_identity = current_render_identity(client, target)
        source_lineage = source.get("_selected_photo_lineage") or {}
        if (source_receipt(source) is not None or render_receipt(source) is not None
                or source_lineage.get("canonical_versioned") or source_lineage.get("request_uuid")
                or target_identity is not None):
            canonical = client.get_record(PLATFORM_OUTPUTS_TABLE, source["id"])
            identity = current_render_identity(client, canonical)
            if (identity != target_identity or source_receipt(source) != identity
                    or propagate_fields_from_source(canonical) != fields
                    or field_str(canonical, "Remotion_Job_ID") != field_str(source, "Remotion_Job_ID")):
                raise SelectedPhotoJobConflict("shared render selected-photo identity changed")
            if identity is not None:
                if render_receipt(canonical) != identity:
                    raise SelectedPhotoJobConflict("shared render canonical provider receipt missing")
                # The earlier shared plan is not authority after a remix or
                # other creative change. Recompute with both fresh outputs.
                fresh_plan = build_shared_render_plan([canonical, target])
                if (fresh_plan.get(canonical["id"], {}).get("canonical_id")
                        != fresh_plan.get(target["id"], {}).get("canonical_id")
                        or not fresh_plan.get(target["id"], {}).get("canonical_id")):
                    raise SelectedPhotoJobConflict("shared render equivalence changed")
                from studio_produce.selected_photo_shared_finalization import commit_shared_render
                commit_shared_render(client, canonical, target, identity)
                updated.append(sibling_id)
                continue
        if claim_marker(source) is not None or claim_marker(live_source) is not None:
            if _commit_durable_shared_render(client, live_source, target):
                updated.append(sibling_id)
            continue
        client.update_record(PLATFORM_OUTPUTS_TABLE, sibling_id, fields, typecast=True)
        updated.append(sibling_id)
    return updated
