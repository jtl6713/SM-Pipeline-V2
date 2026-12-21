"""Protected Runner integration candidate for #4891; deliberately unmounted.

No CLI, scheduler, HTTP route, or ambient job discovery. A future protected
coordinator must supply exact staged revision IDs. The durable protected
source-review table is the only evidence authority. Merely importing this module never queries production or calls providers.
"""
from __future__ import annotations

import math
from typing import Callable
from render.isolated_narration_audio_4891 import AudioOps, MAX_BYTES, deferred, run_audio_cohort, sha, uuid_ok


def inspect_reserved_file(drive, folder: str, file_id: str, filename: str, owned: Callable,
                          *, not_found: Callable[[Exception],bool]) -> dict | None:
    owned()
    try:
        meta=drive.get_file(file_id,fields="id,name,parents,trashed,mimeType,size")
    except Exception as exc:
        if not_found(exc):
            return None
        raise
    if (meta.get("id")!=file_id or meta.get("name")!=filename or meta.get("parents")!=[folder]
            or meta.get("trashed") is not False or meta.get("mimeType")!="audio/mpeg"
            or not 32<=int(meta.get("size",0))<=MAX_BYTES):
        raise RuntimeError("reserved Drive metadata mismatch")
    owned()
    audio,mime=drive.download_file(file_id,timeout=60)
    if mime.split(";")[0]!="audio/mpeg" or len(audio)!=int(meta["size"]):
        raise RuntimeError("reserved Drive bytes mismatch")
    owned()
    permissions=drive.list_file_permissions(file_id)
    public=[p for p in permissions if p.get("type")=="anyone"]
    if any(p.get("role")!="reader" for p in public):
        raise RuntimeError("excessive Drive access")
    return {"file_id":file_id,"filename":filename,"audio":audio,"permission_verified":bool(public)}


def ensure_reserved_file(drive, folder: str, file_id: str, filename: str, audio: bytes,
                         owned: Callable, *, not_found: Callable[[Exception],bool]) -> dict:
    def inspect():
        return inspect_reserved_file(drive,folder,file_id,filename,owned,not_found=not_found)
    current=inspect()
    if current is None:
        owned()
        # A timeout after create leaves the same reserved ID for reconciliation.
        # Never generate a new ID or overwrite a file with different bytes.
        uploaded=drive.upload_file(folder,filename,audio,"audio/mpeg",reserved_id=file_id)
        if uploaded.get("id")!=file_id:
            raise RuntimeError("Drive returned a different reserved identifier")
        current=inspect()
    if current is None or sha(current["audio"])!=sha(audio):
        raise RuntimeError("reserved Drive content conflict")
    if not current["permission_verified"]:
        owned()
        drive.share_anyone_reader(file_id)
        current=inspect()
    if current is None or not current["permission_verified"] or sha(current["audio"])!=sha(audio):
        raise RuntimeError("exact Drive verification failed")
    return current


def governed_shared_audio(*, settings: dict, claim_id: str, revisions: list[str],
                          profile_id: str, content_item_id: str, voice_id: str, narration: str) -> dict:
    """Call only from the future protected exact correction coordinator.

    Read trusted independent QA receipts via one exact canonical RPC.
    This function is unmounted until protected receipt installation and
    downstream R4 binding exist.
    """
    if (not isinstance(revisions,list) or not 1<=len(revisions)<=9
            or not all(uuid_ok(v) for v in revisions) or len(set(revisions))!=len(revisions)
            or not all(uuid_ok(v) for v in (claim_id,profile_id,content_item_id))):
        return deferred("invalid_exact_source_cohort",claim_id)
    import requests
    from studio_produce import workload_governor as governor
    from supabase_pipeline import _rest, supabase_configured, studio_write_source
    from integrations.google_drive import GoogleDriveClient
    from p2 import constants
    from p2.elevenlabs_client import synthesize_voiceover_by_id
    from p2.normalizer_client import normalize_voiceover
    from studio_produce.story_history_recovery import download_receipted_history, mpeg_audio
    from audio.voiceover_duration import probe_audio_duration_bytes
    from audio.speech_activity import is_quiet_speech, probe_max_volume_db

    normalizer=settings.get(constants.PIPELINE_SETTING_NORMALIZER_URL) or settings.get("voiceover_normalizer_url")
    if (not supabase_configured(settings) or studio_write_source(settings)!="supabase" or not normalizer
            or (constants.ELEVENLABS_MODEL_ID, constants.ELEVENLABS_OUTPUT_FORMAT,
                constants.NORMALIZER_TARGET_LUFS, constants.NORMALIZER_TRUE_PEAK_DBTP,
                constants.NORMALIZER_TARGET_LRA, constants.NORMALIZER_OUTPUT_BITRATE_KBPS)
              !=("eleven_multilingual_v2","mp3_44100_128","-16","-1.5","7","128")):
        return deferred("canonical_write_source_or_policy_unverified",claim_id)
    try:
        with governor.exact_preparation_slot(wait_seconds=0) as owned:
            owned()
            proofs=_rest(settings,"rpc/studio_4891_source_proofs","POST",{"p_revisions":revisions},prefer="return=representation")
            if (not isinstance(proofs,list) or len(proofs)!=len(revisions)
                    or any(not isinstance(p,dict) for p in proofs)
                    or {p.get("revision_id") for p in proofs}!=set(revisions)):
                return deferred("trusted_exact_source_reviews_missing",claim_id)
            drive=GoogleDriveClient()
            folder=constants.VOICEOVER_DRIVE_FOLDER_ID
            def missing(exc):
                return isinstance(exc,requests.HTTPError) and exc.response is not None and exc.response.status_code==404
            def rpc(name,payload):
                owned()
                # Fixed, exact, compact state RPCs, no full-table reads.
                if name not in {"studio_4891_reserve_audio","studio_4891_audio_receipt","studio_4891_advance_audio"}:
                    raise ValueError("unexpected audio RPC")
                reply=_rest(settings,"rpc/"+name,"POST",payload,prefer="return=representation")
                if not isinstance(reply,dict):
                    raise RuntimeError("compact narration RPC result missing")
                return reply
            def validate(raw):
                if not mpeg_audio(raw):
                    raise ValueError("invalid MPEG narration")
                duration=probe_audio_duration_bytes(raw)
                peak=probe_max_volume_db(raw)
                if peak is None or not math.isfinite(peak) or peak<-18 or is_quiet_speech(raw):
                    raise ValueError("narration speech evidence failed")
                return duration
            def normalize(raw,name):
                owned()
                _,normalized=normalize_voiceover(raw,filename=name,normalizer_base_url=normalizer)
                return normalized
            def inspect(file,name):
                return inspect_reserved_file(drive,folder,file,name,owned,not_found=missing)
            def ensure(file,name,raw):
                return ensure_reserved_file(drive,folder,file,name,raw,owned,not_found=missing)
            return run_audio_cohort(claim_id=claim_id,revisions=revisions,profile_id=profile_id,content_item_id=content_item_id,
                voice_id=voice_id,narration=narration,source_proofs=proofs,
                ops=AudioOps(rpc,owned,synthesize_voiceover_by_id,download_receipted_history,
                             normalize,validate,drive.generate_file_id,inspect,ensure))
    except Exception:
        return deferred("protected_preparation_unconfirmed",claim_id)
