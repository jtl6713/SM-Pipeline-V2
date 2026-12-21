from __future__ import annotations

import hashlib
import json
import re
from typing import Any

from render.fields import field, field_str, parse_json_field
from render.isolated_narration_4891 import require_ordinary_render_allowed
from render.youtube_first_frame import youtube_first_frame_enabled_for_output
from audio.voiceover_duration import voiceover_is_disabled


def _text_value(value: Any) -> str:
    if isinstance(value, list):
        for item in value:
            text = _text_value(item)
            if text:
                return text
        return ""
    if isinstance(value, dict):
        for key in ("name", "label", "value"):
            text = str(value.get(key) or "").strip()
            if text:
                return text
        return ""
    return str(value or "").strip()


def brand_text(output: dict[str, Any], content_item: dict[str, Any] | None = None) -> str:
    for record in (output, content_item or {}):
        for name in ("Brand_Text", "Brand_Name", "Profile_Name"):
            text = _text_value(field(record, name))
            if text:
                return text
    return ""


def _cover_url(output: dict[str, Any]) -> str:
    thumb = field_str(output, "Thumbnail_URL")
    clip1 = field_str(output, "Clip_1_URL")
    return thumb or clip1


def _dimensions(aspect_ratio: str) -> tuple[int, int]:
    if aspect_ratio == "16:9":
        return 1920, 1080
    if aspect_ratio == "1:1":
        return 1080, 1080
    if aspect_ratio == "4:5":
        return 1080, 1350
    return 1080, 1920


def _num(value: Any, default: float = 0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def timing_blocks_render(output: dict[str, Any]) -> bool:
    from t1.apply import music_is_enabled
    from t1.constants import DONE_STATUSES, STATUS_FAILED

    if field_str(output, "Format") == "Story" or field_str(output, "Studio_Output_Type") == "Story":
        return False
    status = field_str(output, "Timing_Status")
    if status == STATUS_FAILED:
        return True
    if not music_is_enabled(output):
        return False
    return status not in DONE_STATUSES


def attach_timing_plan(payload: dict[str, Any], output: dict[str, Any]) -> dict[str, Any]:
    plan = parse_json_field(field(output, "Timing_Timeline_JSON"))
    if isinstance(plan, dict) and plan:
        payload["timingPlan"] = plan
        payload["durationIsExplicit"] = True
    return payload


def music_start_seconds(output: dict[str, Any], content_item: dict[str, Any] | None = None) -> float:
    for record in (output, content_item or {}):
        raw = field(record, "Music_Start_Seconds")
        if raw in (None, ""):
            raw = field(record, "Studio_Effective_Music_Start_Seconds")
        try:
            if raw not in (None, "") and float(raw) >= 0:
                return float(raw)
        except (TypeError, ValueError):
            continue
    return 0.0


def _with_music_start(
    music: dict[str, Any],
    output: dict[str, Any],
    content_item: dict[str, Any] | None = None,
) -> dict[str, Any]:
    payload = dict(music or {})
    payload["startFromSeconds"] = music_start_seconds(output, content_item)
    return payload


def _music_volume(output: dict[str, Any], default_music: float) -> float:
    music_url = field_str(output, "Music_URL")
    if not music_url:
        return 0.0
    explicit = field(output, "Music_Volume")
    if explicit is not None and str(explicit).strip() != "":
        vol = _num(explicit, default_music)
        return max(vol, 0.0)
    return default_music


def _clip_list_json(output: dict[str, Any]) -> Any:
    raw = field(output, "Render_Clip_List_JSON")
    parsed = parse_json_field(raw)
    return parsed if parsed is not None else raw


def expected_clip_count(output: dict[str, Any], clips: Any = None) -> int:
    """Remotion rejects when expectedClipCount != len(clips).

    T1 / expand_without_beats can grow Render_Clip_List_JSON past Selected_Clip_Count
    (source masters). Stories skip T1, so they never hit this. Use the actual clip list.
    """
    listed = clips if clips is not None else _clip_list_json(output)
    if isinstance(listed, list) and listed:
        return len(listed)
    return int(_num(field(output, "Selected_Clip_Count"), 0))


def studio_visual_integrity_error(output: dict[str, Any], payload: dict[str, Any]) -> str | None:
    """Fail closed before Remotion when a Studio video lost its visual sequence.

    One five-second still can be intentional. An eight-second-or-longer Studio
    Reel/Short made exclusively from the same still is not a valid multi-scene
    rendering. Do not apply this to a single source VIDEO (finished video,
    trimmed source footage), nor to 10-second Story teasers.
    """
    if not field_str(output, "Output_Filename").startswith("studio-"):
        return None
    kind = field_str(output, "Studio_Output_Type") or field_str(output, "Output_Type")
    music_mode = field_str(output, "Studio_Effective_Background_Music_Mode").strip().lower()
    if music_mode in {"yes", "true", "1"}:
        music = payload.get("music") or {}
        if not isinstance(music, dict) or not str(music.get("url") or "").strip() or music.get("enabled") is False or _num(music.get("volume"), 0) <= 0:
            return "Studio render audio integrity guard: requested background music is missing or muted. Resolve the music asset before rendering."
    if kind == "Story" or field_str(output, "Format") == "Story":
        # Story-specific selected asset timing, never the parent video's speech
        # duration. Preserve explicit short duration overrides where supported.
        selected = parse_json_field(field(output, "Selected_Assets_JSON"))
        selected = selected if isinstance(selected, dict) else {}
        expected = _num(selected.get("target_total_frames"), 0)
        fps = _num(payload.get("fps"), 30)
        if expected <= 0:
            override = _num(field(output, "Video_Duration_Seconds_Override"), 0)
            expected = round((min(15, override) if override > 0 else 10) * fps)
        clips = payload.get("clips")
        if not isinstance(clips, list) or not clips:
            return "Studio Story duration integrity guard: missing clip timeline."
        actual = _num(payload.get("durationInFrames"), 0)
        clip_frames = sum(_num(clip.get("durationFrames"), 0) for clip in clips if isinstance(clip, dict))
        if fps <= 0 or expected <= 0 or actual != expected or clip_frames != expected or expected / fps > 15:
            return f"Studio Story duration integrity guard: expected {expected:g} frames, got {actual:g} (clips {clip_frames:g}). Rebuild the Story-specific package."
        return None
    clips = payload.get("clips")
    if not isinstance(clips, list) or not clips:
        return "Studio render has no valid visual clip sequence."
    sources: set[str] = set()
    all_stills = True
    for index, clip in enumerate(clips, 1):
        if not isinstance(clip, dict):
            return f"Studio render clip {index} is malformed."
        src = str(clip.get("src") or clip.get("url") or "").strip()
        if not src:
            return f"Studio render clip {index} is missing its source URL."
        media_kind = str(clip.get("mediaKind") or clip.get("media_kind") or "").lower()
        # Old manifests omit mediaKind. Recognize obvious video sources as video.
        if media_kind == "video" or any(
            src.lower().split("?", 1)[0].endswith(ext)
            for ext in (".mp4", ".mov", ".m4v", ".webm")
        ):
            all_stills = False
        key = str(
            clip.get("googleDriveFileId")
            or clip.get("mediaAssetRecordId")
            or clip.get("google_drive_file_id")
            or src
        ).strip()
        sources.add(key)
    try:
        selected_count = int(field(output, "Selected_Clip_Count") or 0)
    except (TypeError, ValueError):
        selected_count = 0
    if selected_count > len(clips):
        return (
            "Studio visual sequence is incomplete: "
            f"{selected_count} selected assets but only {len(clips)} render clips."
        )
    try:
        total_frames = int(payload.get("durationInFrames") or 0)
        fps = float(payload.get("fps") or 30)
    except (TypeError, ValueError):
        return "Studio render has invalid duration metadata."
    if all_stills and fps > 0 and total_frames / fps >= 8 and len(sources) < 2:
        return (
            "Studio visual integrity guard: long-form video contains only one "
            "distinct still image. Restore the requested image sequence before rendering."
        )
    return None


def voiceover_url(output: dict[str, Any], content_item: dict[str, Any] | None = None) -> str:
    require_ordinary_render_allowed(output)
    from studio_produce.story_voiceover import is_story
    if is_story(output):
        return field_str(output, "Voiceover_URL")
    return field_str(output, "Voiceover_URL") or field_str(content_item or {}, "Voiceover_URL")


def voiceover_is_required(output: dict[str, Any], content_item: dict[str, Any] | None = None) -> bool:
    mode = (
        field_str(output, "Studio_Effective_Voiceover_Mode")
        or field_str(content_item or {}, "Include_Voiceover")
    ).strip().lower()
    return mode in {"yes", "true", "1"}


# #4632: one owner-directed, output-local corrective narration. The original
# parent and its approved/held siblings remain immutable. Fail closed rather
# than falling back to the wrong parent transcript on a malformed revision.
LITTLE_TOKYO_NARRATION_REVISION = "Studio_Little_Tokyo_Narration_Revision_4632"
LITTLE_TOKYO_CORRECTED_TEXT = "Craving a Little Tokyo snack walk in Los Angeles? From fluffy sweets to savory street bites, this is your sign to explore Japanese flavors around the city. Save this for your next foodie stroll and tell me which snack you’re grabbing first!"
_LITTLE_TOKYO_ORIGINAL_SCRIPT_SHA = "63b52dbd672afc1ebcbc5f058e2e8a050845b081c5b93a4f76768403eceaf151"


def _little_tokyo_corrected_text(output: dict[str, Any], content_item: dict[str, Any] | None) -> str | None:
    raw = field(output, LITTLE_TOKYO_NARRATION_REVISION)
    if raw is None or raw == "":
        return None
    revision = parse_json_field(raw)
    parent = content_item or {}
    if not isinstance(revision, dict):
        raise RuntimeError("little_tokyo_narration_revision_invalid")
    receipt = revision.get("provider_receipt")
    file_id = revision.get("file_id")
    url = revision.get("voiceover_url")
    token = lambda value: isinstance(value, str) and bool(re.fullmatch(r"[A-Za-z0-9_-]{8,128}", value))
    sha = lambda value: isinstance(value, str) and bool(re.fullmatch(r"[0-9a-f]{64}", value))
    if not (
        output.get("id") == "recmyjHSI1tcZSVHW"
        and parent.get("id") == "recNr0Y3Ek9Asz2vI"
        and revision.get("output_record_id") == output["id"]
        and revision.get("parent_record_id") == parent["id"]
        and revision.get("profile_id") == "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
        and revision.get("state") == "committed"
        and revision.get("voice_id") == "hv8WzBOrsvuSUeIQGOCM"
        and revision.get("original_script_sha256") == _LITTLE_TOKYO_ORIGINAL_SCRIPT_SHA
        and hashlib.sha256(field_str(parent, "Voiceover_Script").encode()).hexdigest() == _LITTLE_TOKYO_ORIGINAL_SCRIPT_SHA
        and revision.get("text") == LITTLE_TOKYO_CORRECTED_TEXT
        and revision.get("script_sha256") == hashlib.sha256(LITTLE_TOKYO_CORRECTED_TEXT.encode()).hexdigest()
        and isinstance(receipt, dict) and receipt.get("provider") == "elevenlabs"
        and receipt.get("requested_voice_id") == revision.get("voice_id")
        and token(receipt.get("request_id")) and token(receipt.get("history_item_id"))
        and sha(receipt.get("audio_sha256")) and sha(revision.get("normalized_audio_sha256"))
        and token(file_id) and url == "https://drive.google.com/uc?id=" + file_id + "&export=download"
        and url == field_str(output, "Voiceover_URL")
    ):
        raise RuntimeError("little_tokyo_narration_revision_invalid")
    return LITTLE_TOKYO_CORRECTED_TEXT


def render_voiceover_text(output: dict[str, Any], content_item: dict[str, Any] | None = None) -> str:
    require_ordinary_render_allowed(output)
    revised = _little_tokyo_corrected_text(output, content_item)
    if revised is not None:
        return revised
    from studio_produce.story_voiceover import is_story, RECEIPT
    if is_story(output):
        receipt = parse_json_field(field(output, RECEIPT))
        return str(receipt.get("text") or "") if isinstance(receipt, dict) else ""
    return field_str(content_item or {}, "Voiceover_Script")


def duration_is_explicit(output: dict[str, Any]) -> bool:
    from studio_produce.story_voiceover import is_story
    if is_story(output):
        return True
    from studio_produce.timed_script import output_uses_authoritative_timing

    if output_uses_authoritative_timing(output):
        return True
    override = field(output, "Video_Duration_Seconds_Override")
    if override is not None and str(override).strip() != "":
        return True
    # Owner-set PR duration (Studio_Effective / request copy) must pad to full length
    # even when voiceover is shorter — otherwise Remotion collapses to VO+tail (~10s).
    effective = field(output, "Studio_Effective_Video_Duration_Seconds")
    try:
        if effective is not None and str(effective).strip() != "" and float(effective) > 0:
            return True
    except (TypeError, ValueError):
        pass
    return False


def attach_voiceover(
    payload: dict[str, Any],
    output: dict[str, Any],
    content_item: dict[str, Any] | None,
    *,
    default_voice: float,
    url: str | None = None,
) -> dict[str, Any]:
    vo = (url or voiceover_url(output, content_item)).strip()
    if not vo:
        return payload
    volume = _num(field(output, "Voiceover_Render_Volume"), default_voice)
    payload["voiceover"] = {"url": vo, "volume": volume}
    payload["voiceoverUrl"] = vo
    payload["durationIsExplicit"] = duration_is_explicit(output)
    if "voiceoverTailSeconds" not in payload:
        payload["voiceoverTailSeconds"] = _num(field(output, "Voiceover_Tail_Seconds"), 0)
    if content_item and not payload.get("voiceoverText"):
        payload["voiceoverText"] = render_voiceover_text(output, content_item)
    return payload


def _black_frame_guard(output: dict[str, Any]) -> dict[str, Any]:
    cover = _cover_url(output)
    return {
        "enabled": True,
        "fallbackFrameSeconds": 1,
        "fallbackUrl": cover,
    }


def build_p020_request(
    output: dict[str, Any],
    content_item: dict[str, Any] | None = None,
    *,
    default_music: float,
) -> dict[str, Any]:
    width, height = _dimensions(field_str(output, "Aspect_Ratio"))
    music_url = field_str(output, "Music_URL")
    music_enabled = bool(music_url)
    music_volume = _music_volume(output, default_music)
    ducked = _num(field(output, "Music_Ducked_Volume"), 0.0504)
    ducking_enabled = field(output, "Music_Ducking_Enabled") is not False
    duck_fade = int(_num(field(output, "Music_Duck_Fade_Frames"), 6))
    duck_multiplier = (ducked / music_volume) if music_volume > 0 and ducking_enabled else 0
    cover = _cover_url(output)
    total_frames = int(_num(field(output, "Render_Total_Frames"), 0))
    clips = _clip_list_json(output)
    manifest = parse_json_field(field(output, "Creative_Render_Manifest_JSON"))
    studio_revision = manifest.get("studioRevision") if isinstance(manifest, dict) else None
    payload = {
        "filename": field_str(output, "Output_Filename"),
        "compositionId": field_str(output, "Composition_ID"),
        "titleText": field_str(output, "Title_Text"),
        "brandText": brand_text(output, content_item),
        "coverUrl": cover,
        "thumbnailUrl": cover,
        "initialFramePolicy": "first_visual_frame",
        "blackFrameGuard": _black_frame_guard(output),
        "expectedClipCount": expected_clip_count(output, clips),
        "fps": 30,
        "width": width,
        "height": height,
        "durationInFrames": total_frames,
        "durationSeconds": total_frames / 30,
        "voiceoverTailSeconds": _num(field(output, "Voiceover_Tail_Seconds"), 0),
        "durationIsExplicit": duration_is_explicit(output),
        "clips": clips,
        "music": _with_music_start({
            "enabled": music_enabled,
            "url": music_url,
            "volume": music_volume,
            "duckingEnabled": ducking_enabled,
            "duckingMultiplier": duck_multiplier,
            "duckFadeFrames": duck_fade,
            "fadeInFrames": 15,
            "fadeOutFrames": 15,
            "loop": True,
        }, output),
    }
    if isinstance(studio_revision, dict):
        payload["studioRevision"] = dict(studio_revision)
    if isinstance(manifest, dict) and manifest.get("sceneVoiceoverAuthority") is True:
        payload["sceneVoiceoverAuthority"] = True
    return payload


def build_voiceover_request(
    output: dict[str, Any],
    content_item: dict[str, Any] | None,
    *,
    default_music: float,
    default_voice: float,
) -> dict[str, Any]:
    width, height = _dimensions(field_str(output, "Aspect_Ratio"))
    music_url = field_str(output, "Music_URL")
    music_volume = _music_volume(output, default_music) if music_url else 0.0
    ducked = _num(field(output, "Music_Ducked_Volume"), music_volume * 0.35)
    ducking_enabled = field(output, "Music_Ducking_Enabled") is not False
    duck_fade = int(_num(field(output, "Music_Duck_Fade_Frames"), 6))
    duck_multiplier = (ducked / music_volume) if music_volume > 0 and ducking_enabled else 0
    voice_volume = _num(field(output, "Voiceover_Render_Volume"), default_voice)
    clip_json = json.dumps(_clip_list_json(output) or [])
    spoken_disabled = "overlay" in clip_json.lower()
    cover = _cover_url(output)
    total_frames = int(_num(field(output, "Render_Total_Frames"), 0))
    clips = _clip_list_json(output)
    return {
        "filename": field_str(output, "Output_Filename"),
        "compositionId": field_str(output, "Composition_ID"),
        "titleText": field_str(output, "Title_Text"),
        "brandText": brand_text(output, content_item),
        "coverUrl": cover,
        "thumbnailUrl": cover,
        "initialFramePolicy": "first_visual_frame",
        "blackFrameGuard": _black_frame_guard(output),
        "voiceoverText": render_voiceover_text(output, content_item),
        "spokenCaptionsEnabled": not spoken_disabled,
        "spokenCaptionWordsPerPage": 4,
        "expectedClipCount": expected_clip_count(output, clips),
        "fps": 30,
        "width": width,
        "height": height,
        "durationInFrames": total_frames,
        "durationSeconds": round(total_frames / 30),
        "voiceoverTailSeconds": _num(field(output, "Voiceover_Tail_Seconds"), 0),
        "durationIsExplicit": duration_is_explicit(output),
        "clips": clips,
        "music": _with_music_start({
            "url": music_url,
            "volume": music_volume,
            "duckingEnabled": ducking_enabled,
            "duckingMultiplier": duck_multiplier,
            "duckFadeFrames": duck_fade,
            "fadeInFrames": 15,
            "fadeOutFrames": 15,
        }, output, content_item),
        "voiceover": {
            "url": voiceover_url(output, content_item),
            "volume": voice_volume,
        },
        "voiceoverUrl": voiceover_url(output, content_item),
    }


def build_no_voiceover_request(
    output: dict[str, Any],
    content_item: dict[str, Any] | None = None,
    *,
    default_music: float,
) -> dict[str, Any]:
    width, height = _dimensions(field_str(output, "Aspect_Ratio"))
    music_url = field_str(output, "Music_URL")
    music_volume = _music_volume(output, default_music) if music_url else 0.0
    cover = _cover_url(output)
    total_frames = int(_num(field(output, "Render_Total_Frames"), 0))
    clips = _clip_list_json(output)
    return {
        "filename": field_str(output, "Output_Filename"),
        "compositionId": field_str(output, "Composition_ID"),
        "titleText": field_str(output, "Title_Text"),
        "brandText": brand_text(output, content_item),
        "coverUrl": cover,
        "thumbnailUrl": cover,
        "initialFramePolicy": "first_visual_frame",
        "blackFrameGuard": _black_frame_guard(output),
        "expectedClipCount": expected_clip_count(output, clips),
        "fps": 30,
        "width": width,
        "height": height,
        "durationInFrames": total_frames,
        "durationSeconds": round(total_frames / 30),
        "clips": clips,
        "music": _with_music_start({"url": music_url, "volume": music_volume}, output),
    }


def apply_authoritative_timing(payload: dict[str, Any], output: dict[str, Any]) -> dict[str, Any]:
    """Imported scene timing wins over voiceover-tail extension and beat redistribution."""
    from studio_produce.timed_script import output_uses_authoritative_timing

    if not output_uses_authoritative_timing(output):
        return payload
    body = dict(payload)
    body["timingMode"] = "authoritative"
    body["timingSource"] = "timed_script"
    body["durationIsExplicit"] = True
    body["voiceoverTailSeconds"] = 0
    body["endHoldFrames"] = 0
    body.pop("timingPlan", None)
    return body


def attach_youtube_first_frame(
    payload: dict[str, Any],
    output: dict[str, Any],
) -> dict[str, Any]:
    """Opt-in renderer contract, including single-output canary allowlisting."""
    if not youtube_first_frame_enabled_for_output(output):
        return payload

    # No Clip_1_URL fallback: using the first source image is not the same as
    # Studio's cover. Missing covers fail explicitly when the render prepares.
    payload["youtubeFirstFrame"] = {
        "enabled": True,
        "coverUrl": field_str(output, "Thumbnail_URL"),
        "holdFrames": 21,
        "fadeFrames": 4,
    }
    return payload


def choose_render_request(
    output: dict[str, Any],
    content_item: dict[str, Any] | None,
    *,
    default_music: float,
    default_voice: float,
) -> tuple[str, dict[str, Any]]:
    revised = _little_tokyo_corrected_text(output, content_item)
    if revised is not None and voiceover_is_disabled(output, content_item):
        raise RuntimeError("little_tokyo_narration_revision_disabled")
    vo = "" if voiceover_is_disabled(output, content_item) else voiceover_url(output, content_item)
    if field_str(output, "Creative_Render_Manifest_JSON"):
        route = "p020_manifest"
        payload = build_p020_request(output, content_item, default_music=default_music)
        if vo and payload.get("sceneVoiceoverAuthority") is not True:
            attach_voiceover(
                payload,
                output,
                content_item,
                default_voice=default_voice,
                url=vo,
            )
    elif vo:
        route = "voiceover"
        payload = build_voiceover_request(
            output,
            content_item,
            default_music=default_music,
            default_voice=default_voice,
        )
    else:
        route = "no_voiceover"
        payload = build_no_voiceover_request(
            output,
            content_item,
            default_music=default_music,
        )
    return route, attach_youtube_first_frame(
        apply_authoritative_timing(attach_timing_plan(payload, output), output),
        output,
    )
