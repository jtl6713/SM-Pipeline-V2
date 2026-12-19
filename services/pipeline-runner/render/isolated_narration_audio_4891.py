"""Exact cohort narration audio generation for #4891 (unmounted).
One paid call only after a newly acknowledged durable reservation. Resume
previously received audio with exact ElevenLabs history, never another TTS POST.
No output/parent writes or render launch in this module.
"""
from __future__ import annotations

import hashlib
import re
import uuid
from dataclasses import dataclass
from typing import Any, Callable
import math

POLICY = "eleven_multilingual_v2/mp3_44100_128/speed1/-16lufs/-1.5dbtp/lra7/v1"
MAX_BYTES = 16 * 1024 * 1024
STATES = ("provider_reserved", "provider_received", "upload_reserved", "committed")
TOKEN = re.compile(r"[A-Za-z0-9_-]{8,128}\Z")
DRIVE_ID = re.compile(r"[A-Za-z0-9_-]{10,200}\Z")
HEX = re.compile(r"[a-f0-9]{64}\Z")

def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

def uuid_ok(value: Any) -> bool:
    try:
        return isinstance(value,str) and str(uuid.UUID(value)) == value
    except (ValueError, AttributeError):
        return False

def valid_audio(raw: Any) -> bool:
    return isinstance(raw,bytes) and 32 <= len(raw) <= MAX_BYTES

def valid_provider(receipt: Any, voice: str) -> bool:
    return (isinstance(receipt,dict) and set(receipt)=={"provider","requested_voice_id","request_id","history_item_id","audio_sha256"}
        and receipt.get("provider")=="elevenlabs" and receipt.get("requested_voice_id")==voice
        and all(isinstance(receipt.get(k),str) and TOKEN.fullmatch(receipt[k]) for k in ("request_id","history_item_id"))
        and isinstance(receipt.get("audio_sha256"),str) and bool(HEX.fullmatch(receipt["audio_sha256"])))

def valid_upload(receipt: Any) -> bool:
    return (isinstance(receipt,dict) and set(receipt)=={"file_id","history_sha256","audio_sha256","duration_seconds","bytes","normalizer_policy"}
        and isinstance(receipt.get("file_id"),str) and bool(DRIVE_ID.fullmatch(receipt["file_id"]))
        and all(isinstance(receipt.get(k),str) and HEX.fullmatch(receipt[k]) for k in ("history_sha256","audio_sha256"))
        and type(receipt.get("bytes")) is int and 32<=receipt["bytes"]<=MAX_BYTES
        and type(receipt.get("duration_seconds")) in (int,float) and math.isfinite(receipt["duration_seconds"])
        and 1<=receipt["duration_seconds"]<=120 and receipt.get("normalizer_policy")==POLICY)

def deferred(reason: str, claim_id: str | None = None) -> dict:
    return {"status":"deferred","reason":reason,"claim_id":claim_id,
            "creative_corrected":False,"render_queued":False,"publishing_authorized":False}

@dataclass(frozen=True)
class AudioOps:
    rpc: Callable[[str,dict],dict|None]
    owned: Callable[[],None]
    synthesize: Callable[...,bytes]
    history: Callable[[dict,str,str],bytes]
    normalize: Callable[[bytes,str],bytes]
    validate_audio: Callable[[bytes],float]
    reserve_drive_id: Callable[[],str]
    # Inspection must return None only for definitive 404. Other errors defer.
    inspect_drive: Callable[[str,str],dict|None]
    ensure_drive: Callable[[str,str,bytes],dict]

def run_audio_cohort(*, claim_id: str, revisions: list[str], profile_id: str, content_item_id: str,
                     voice_id: str, narration: str, source_proofs: list[dict], ops: AudioOps) -> dict:
    if not (uuid_ok(claim_id) and uuid_ok(profile_id) and uuid_ok(content_item_id)
        and isinstance(revisions,list) and 1<=len(revisions)<=9
        and all(uuid_ok(v) for v in revisions) and len(set(revisions))==len(revisions)
        and isinstance(voice_id,str) and TOKEN.fullmatch(voice_id)
        and isinstance(narration,str) and narration.strip()==narration and 1<=len(narration.encode("utf-8"))<=4000
        and isinstance(source_proofs,list) and len(source_proofs)==len(revisions)):
        raise ValueError("invalid exact narration cohort")
    revisions=sorted(revisions)
    if sorted(str(x.get("revision_id")) for x in source_proofs if isinstance(x,dict))!=revisions:
        raise ValueError("source proofs do not match exact cohort")
    script_sha=sha(narration.encode("utf-8"))
    active_claim=claim_id
    def refresh() -> dict:
        ops.owned()
        row=ops.rpc("studio_4891_audio_receipt",{"p_claim":active_claim,"p_revisions":revisions})
        if not isinstance(row,dict) or row.get("verified") is not True or row.get("claim_id")!=active_claim:
            raise RuntimeError("audio_receipt_unverified")
        identity={"profile_id":profile_id,"content_item_id":content_item_id,"voice_id":voice_id,
                  "script_sha256":script_sha,"policy":POLICY}
        if any(row.get(k)!=v for k,v in identity.items()) or row.get("state") not in STATES:
            raise RuntimeError("audio_identity_changed")
        return row
    def advance(phase: str,payload: dict, field: str) -> dict:
        ops.owned()
        result=ops.rpc("studio_4891_advance_audio",{"p_claim":active_claim,"p_revisions":revisions,
                    "p_phase":phase,"p_payload":payload})
        if not isinstance(result,dict) or result.get("accepted") is not True:
            raise RuntimeError("audio_transition_unconfirmed")
        row=refresh()
        if row.get(field)!=payload or STATES.index(row["state"])<STATES.index(phase):
            raise RuntimeError("audio_transition_readback_unconfirmed")
        return row
    def inspected(raw: Any, filename: str, upload: dict) -> bool:
        return (isinstance(raw,dict) and raw.get("file_id")==upload["file_id"] and raw.get("filename")==filename
                and raw.get("permission_verified") is True and valid_audio(raw.get("audio"))
                and len(raw["audio"])==upload["bytes"] and sha(raw["audio"])==upload["audio_sha256"])
    def checked(raw: bytes) -> float:
        if not valid_audio(raw):
            raise RuntimeError("audio_bytes_invalid")
        seconds=ops.validate_audio(raw)
        if type(seconds) not in (int,float) or not math.isfinite(seconds) or not 1<=seconds<=120:
            raise RuntimeError("audio_duration_invalid")
        return float(seconds)
    def normalized(provider: dict, filename: str) -> tuple[bytes,str,float]:
        ops.owned()
        history=ops.history(provider,narration,voice_id)
        before=checked(history)
        ops.owned()
        raw=ops.normalize(history,filename)
        duration=checked(raw)
        if abs(duration-before)>max(1.0,before*.05):
            raise RuntimeError("normalization_timing_changed")
        return raw,sha(history),round(duration,3)
    try:
        ops.owned()
        reserve=ops.rpc("studio_4891_reserve_audio",{"p_claim":claim_id,"p_revisions":revisions,
                         "p_voice":voice_id,"p_script_sha256":script_sha,"p_proofs":source_proofs})
        if not isinstance(reserve,dict) or reserve.get("accepted") is not True or not uuid_ok(reserve.get("claim_id")):
            return deferred("audio_reservation_refused_or_unconfirmed",active_claim)
        active_claim=reserve["claim_id"]
        row=refresh()
        # An existing provider_reserved row might already have paid externally.
        # Never rearm after a timeout, crash, lost ACK or missing provider receipt.
        if row["state"]=="provider_reserved":
            if reserve.get("new_paid_reservation") is not True or active_claim!=claim_id:
                return deferred("provider_attempt_unresolved_no_retry",active_claim)
            receipt_box=[]
            def on_receipt(receipt):
                if receipt_box or not valid_provider(receipt,voice_id):
                    raise RuntimeError("provider_receipt_invalid_or_duplicate")
                receipt_box.append(advance("provider_received",receipt,"provider_receipt"))
            ops.owned()
            raw=ops.synthesize(narration,voice_id=voice_id,speed=1.0,on_provider_receipt=on_receipt)
            if not receipt_box or not valid_audio(raw) or sha(raw)!=receipt_box[0]["provider_receipt"]["audio_sha256"]:
                return deferred("paid_response_receipt_unconfirmed_no_retry",active_claim)
            checked(raw)
            row=receipt_box[0]
        provider=row.get("provider_receipt")
        if not valid_provider(provider,voice_id):
            return deferred("provider_receipt_invalid_no_retry",active_claim)
        filename="factory-narration-4891-"+active_claim+".mp3"
        normalized_bytes=None
        if row["state"]=="provider_received":
            normalized_bytes, history_sha, duration=normalized(provider,filename)
            ops.owned()
            file_id=ops.reserve_drive_id()
            upload={"file_id":file_id,"history_sha256":history_sha,"audio_sha256":sha(normalized_bytes),
                    "duration_seconds":duration,"bytes":len(normalized_bytes),"normalizer_policy":POLICY}
            if not valid_upload(upload):
                return deferred("normalized_receipt_invalid_no_retry",active_claim)
            row=advance("upload_reserved",upload,"upload_receipt")
        upload=row.get("upload_receipt")
        if not valid_upload(upload):
            return deferred("upload_reservation_invalid_no_retry",active_claim)
        ops.owned()
        observed=ops.inspect_drive(upload["file_id"],filename)
        if row["state"]=="committed":
            # Already verified audio may be shared by new compatible staged
            # members only with a fresh read of the exact reserved Drive file.
            expected={"file_id":upload["file_id"],"audio_sha256":upload["audio_sha256"],
                      "drive_verified":True,"permission_verified":True}
            if row.get("committed_receipt")!=expected or not inspected(observed,filename,upload):
                return deferred("committed_audio_readback_unverified",active_claim)
        elif row["state"]=="upload_reserved":
            if observed is not None and (not isinstance(observed,dict)
                or observed.get("file_id")!=upload["file_id"] or observed.get("filename")!=filename
                or not valid_audio(observed.get("audio")) or sha(observed["audio"])!=upload["audio_sha256"]
                or len(observed["audio"])!=upload["bytes"]):
                return deferred("reserved_drive_identity_conflict_no_retry",active_claim)
            if observed is None or not inspected(observed,filename,upload):
                if observed is not None:
                    normalized_bytes=observed["audio"]
                elif normalized_bytes is None:
                    normalized_bytes, history_sha, duration=normalized(provider,filename)
                    if history_sha!=upload["history_sha256"] or duration!=float(upload["duration_seconds"]):
                        return deferred("normalized_reconstruction_changed_no_retry",active_claim)
                if not valid_audio(normalized_bytes) or sha(normalized_bytes)!=upload["audio_sha256"] or len(normalized_bytes)!=upload["bytes"]:
                    return deferred("normalized_reconstruction_changed_no_retry",active_claim)
                ops.owned()
                observed=ops.ensure_drive(upload["file_id"],filename,normalized_bytes)
            if not inspected(observed,filename,upload):
                return deferred("drive_readback_unverified_no_retry",active_claim)
            row=advance("committed",{"file_id":upload["file_id"],"audio_sha256":upload["audio_sha256"],
                       "drive_verified":True,"permission_verified":True},"committed_receipt")
        else:
            return deferred("audio_phase_unresolved",active_claim)
        return {"status":"audio_committed","claim_id":active_claim,"member_count":len(revisions),
                "file_id":upload["file_id"],"audio_sha256":upload["audio_sha256"],
                "creative_corrected":False,"render_queued":False,"publishing_authorized":False}
    except Exception:
        # Never emit provider response bodies, API keys, scripts, or credentials.
        # A later explicit invocation can reconcile only the durable receipt.
        return deferred("audio_operation_unconfirmed_no_blind_retry",active_claim)
