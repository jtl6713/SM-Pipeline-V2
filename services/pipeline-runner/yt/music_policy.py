"""#6177: new YouTube upload admission; never interfere with saved-job polling."""
from __future__ import annotations

import json
import math
import re
import unicodedata
from typing import Any

RISK_IDS = {"rectJvatjcniq3ufW", "recGi7dAEYQpjJE1Y", "rec2Tv0guQNHkcACP"}
RISK_NAMES = {
    "i follow rivers", "i follow rivers the magician remix", "i follow rivers the magician remix lykke li",
    "paro speed up speed up", "paro speed up speed up nej", "paro speed up", "paro speed up nej",
    "calm down", "calm down rema selena gomez", "clocking in", "clocking in tran van thanh",
}


def _norm(value: Any) -> str:
    value = re.sub(r"_\d+$", "", unicodedata.normalize("NFKC", str(value or "").lower()))
    return " ".join("".join(c if c.isalnum() else " " for c in value).split())


def _obj(value: Any) -> dict:
    try:
        parsed = json.loads(value) if isinstance(value, str) else value
        return parsed if isinstance(parsed, dict) else {}
    except (ValueError, TypeError):
        return {}


def _positive(value: Any) -> float:
    try:
        n = float(value)
        return n if n > 0 and math.isfinite(n) else 0
    except (TypeError, ValueError):
        return 0


def _id(value: Any) -> str:
    if isinstance(value, list):
        return _id(value[0]) if value else ""
    if isinstance(value, dict):
        value = value.get("id")
    return str(value or "").strip()


def youtube_short_music_release_issue(record: dict) -> str | None:
    fields = record.get("fields") or {}
    snapshot = _obj(fields.get("Studio_Output_Directives_JSON"))
    if _norm(fields.get("Platform")) != "youtube" or _norm(
        fields.get("Studio_Output_Type") or fields.get("Format") or snapshot.get("output_type")
    ) not in {"short", "shorts", "youtube short", "youtube shorts"}:
        return None
    music = _obj(snapshot.get("preferred_music"))
    selected = _id(fields.get("Selected_Music_Media_Asset_ID"))
    preferred = _id(fields.get("Preferred_Music_Media_Asset_ID"))
    if any(i in RISK_IDS for i in (selected, preferred, _id(music.get("record_id")))) or _norm(music.get("name")) in RISK_NAMES:
        return "youtube_short_music_claim_risk_6177"
    proof = _obj(fields.get("Studio_Media_Contract_Receipt_JSON"))
    encoded = _obj(proof.get("encoded"))
    contract = _obj(proof.get("contract"))
    frames = _positive(fields.get("Render_Total_Frames"))
    preview = fields.get("Studio_Preview_URL")
    final = str(fields.get("Final_File_URL") or "")
    drive_id = str(proof.get("drive_file_id") or "")
    valid = (
        proof.get("version") == 1 and re.fullmatch(r"[a-f0-9]{64}", str(proof.get("sha256") or ""))
        and preview and proof.get("preview_url") == preview and drive_id and f"/{drive_id}/" in final
        and _positive(encoded.get("duration_seconds")) and _positive(encoded.get("encoded_frames"))
        and _positive(contract.get("fps")) and (not frames or frames == _positive(contract.get("frames")))
    )
    if not valid:
        planned = max(_positive(snapshot.get("video_duration_seconds")), _positive(fields.get("Studio_Effective_Video_Duration_Seconds")), frames / 30)
        if snapshot.get("youtube_shorts_music_policy_version") == 1 or planned > 60 or selected or preferred or music.get("record_id"):
            return "youtube_short_music_missing_encoded_proof_6177"
        return None
    actual = max(_positive(encoded.get("duration_seconds")), _positive(encoded.get("encoded_frames")) / _positive(contract.get("fps")))
    if actual <= 60:
        return None
    required = _obj(contract.get("required_audio"))
    if type(encoded.get("audio_streams")) is int and encoded["audio_streams"] == 0 and required.get("music") is False and required.get("voiceover") is False:
        return None
    return "youtube_short_music_long_audio_clearance_6177"
