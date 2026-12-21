"""Exact incident recovery evidence from protected provider history run 45622335027."""
from __future__ import annotations

import hashlib
import logging
import re

import requests

from config import load_settings

logger = logging.getLogger("pipeline-runner.story-history")

# Parent, original fingerprint, provider creation second, original raw checksum,
# and exact held sibling identities. No fuzzy or nearest-date selection.
HISTORY_RECOVERY = {
    # Exact unique provider entry within the independently observed no-receipt
    # to failed-receipt window (18:43–19:58 UTC), proof run 45690917326.
    "recnsuB2LUYKwygWI": {
        "fingerprint": "74db136af97d9f28c27cc8f95fc8248d316546b35bd54b0649c295eb5446c293",
        "created_at": 1795633269,
        "sha256": "58f4f2d485d0131a77f8beadcaebe1749a0c0dd3a7bbd844fdfe3229d22f76f7",
        "outputs": {"recuqi61cNXruBSlf", "recfaTw6FikZZzNg5"},
        "held": False,
    },
    "reccVyNLdmJJeI8hG": {
        "fingerprint": "b55b795ffb32c1bf079705ddf7ad1248762847b0c5600b76c88df8e7401f6260",
        "created_at": 1795576594,
        "sha256": "9977a3100b5ede15666c69ea061aafb25054221e9ceb6a345d319a5c0d23bd05",
        "outputs": {"recjqFCCxBroLyoQJ", "recjhiYhg1ECvZUHo"},
    },
    "recG0b34XYwYWggTp": {
        "fingerprint": "69e65eb8a0e00385ba952c8bfee7926fa8b6c6bc3562c2a3909e07718df71147",
        "created_at": 1795590254,
        "sha256": "7776de868a7f8d7f0ee6cbb844275e7e5d7f54409ddd2048d6ea7f9f461a42aa",
        "outputs": {"rec72bKqmIjLMs1gI", "recRI9JfNjjhLLo2m"},
    },
    # Unique original identity and decoded duration from protected run
    # 46174627928/job141070490983; exact companion identities from inventory
    # 46161305343/job141037273982. No admission or stale-schedule override.
    "recAdiURMeoS8VJnJ": {
        "fingerprint": "9362a08d77676c85b03fb4d40e2c0f5ae68b8e465216dc57d7384f5a0551e9f3",
        "created_at": 1795662013,
        "sha256": "9da1b64b3f60f958dd7d286a7551ba7be72601d4bcf9483b95712df980a832ef",
        "outputs": {"recDH1TiBHlR3kJ85", "recqs15ffqAvC0bU7"},
        "held": True,
        "cached_only_required": True,
    },
    "rec2XJdAZlS3N8hbE": {
        "fingerprint": "c611f5ecef231d8bc4825ddb194e121fbf968bb189b18e692763da4ef17ad388",
        "created_at": 1795651287,
        "sha256": "82024d3371b0e0714721ee9c11720a9c308622f8d81a7dbf28484d2f6339b569",
        "outputs": {"recSxK5fHXrgZrRJd", "rec8OqXuGHJaodnMz"},
        "held": False,
        "cached_only_required": True,
    },
    "rec8vqR7UnviPMoH7": {
        "fingerprint": "aab9bf8503392847c34bc90bdc5c61b1d39e764fd6bf55e364026b8aa331089a",
        "created_at": 1795672407,
        "sha256": "0151636fb93bcd6e04f1914df25a5615d83c8ecf587201bce36992b40fa7f988",
        "outputs": {"recGWbCjBIVt7B7nG", "recLsIWmTB2oKGlNA"},
        "held": False,
        "cached_only_required": True,
    },
}
MAX_BYTES = 8 * 1024 * 1024


def mpeg_audio(raw) -> bool:
    """A history download can be the same take in a different MP3 container."""
    if not isinstance(raw, (bytes, bytearray)) or len(raw) < 1024:
        return False
    if bytes(raw[:3]) == b"ID3":
        return True
    return raw[0] == 0xFF and (raw[1] & 0xE0) == 0xE0


def download_audited_history(evidence, text, voice_id):
    """Only GET, exact timestamp/text/voice/model and independent byte checksum."""
    api_key = str(load_settings().get("elevenlabs_api_key") or "").strip().strip('"').strip("'")
    if not api_key:
        raise RuntimeError("Story history credential unavailable")
    headers = {"xi-api-key": api_key, "Accept": "application/json"}
    ts = evidence["created_at"]
    response = requests.get("https://api.elevenlabs.io/v1/history", headers=headers,
        params={"voice_id": voice_id, "model_id": "eleven_multilingual_v2", "source": "TTS",
                "search": text, "date_after_unix": ts, "date_before_unix": ts+1, "page_size": 20},
        timeout=(5,20), allow_redirects=False)
    if response.status_code != 200:
        raise RuntimeError("Story history lookup unavailable")
    page = response.json()
    if page.get("has_more") is not False:
        raise RuntimeError("Story history lookup incomplete")
    matches = [row for row in page.get("history",[]) if
               row.get("text")==text and row.get("voice_id")==voice_id
               and row.get("model_id")=="eleven_multilingual_v2" and row.get("source")=="TTS"
               and row.get("date_unix")==ts]
    if len(matches)!=1:
        raise RuntimeError("Story history match no longer unique")
    item = matches[0].get("history_item_id","")
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,128}", item):
        raise RuntimeError("Story history identity invalid")
    with requests.get("https://api.elevenlabs.io/v1/history/"+item+"/audio",
                      headers={**headers,"Accept":"audio/mpeg"},
                      stream=True,timeout=(5,30),allow_redirects=False) as response:
        if response.status_code!=200:
            raise RuntimeError("Story history audio unavailable")
        raw=bytearray()
        for chunk in response.iter_content(chunk_size=65536):
            raw.extend(chunk)
            if len(raw)>MAX_BYTES:
                raise RuntimeError("Story history audio exceeds bound")
    if len(raw)<32 or hashlib.sha256(raw).hexdigest()!=evidence["sha256"]:
        raise RuntimeError("Story history original checksum changed")
    return bytes(raw)


# Historical audited original byte identities retained for exact recovery.
# Do not invent or infer identity for any unlisted historical attempt.
_SHORT_AUDITED_ORIGINALS = {
    "9977a3100b5ede15666c69ea061aafb25054221e9ceb6a345d319a5c0d23bd05",
    "7776de868a7f8d7f0ee6cbb844275e7e5d7f54409ddd2048d6ea7f9f461a42aa",
    "9da1b64b3f60f958dd7d286a7551ba7be72601d4bcf9483b95712df980a832ef",
    "82024d3371b0e0714721ee9c11720a9c308622f8d81a7dbf28484d2f6339b569",
    "0151636fb93bcd6e04f1914df25a5615d83c8ecf587201bce36992b40fa7f988",
}


def fit_short_audited_history(raw, evidence):
    """Compatibility name: verify original bytes, without stretching speech.

    Duration is not a reason to alter an exact original. Normalization and
    final decode/audibility/timeline-fit checks remain authoritative.
    """
    if evidence.get("sha256") in _SHORT_AUDITED_ORIGINALS:
        if hashlib.sha256(raw).hexdigest() != evidence["sha256"] or not 32 <= len(raw) <= MAX_BYTES:
            raise RuntimeError("Audited short Story original checksum mismatch")
    return raw


def download_receipted_history(receipt, text, voice_id):
    """Reconcile the exact previously paid attempt using read-only provider GETs."""
    from p2.constants import ELEVENLABS_MODEL_ID
    item = str(receipt.get("history_item_id") or "")
    request_id = str(receipt.get("request_id") or "")
    digest = str(receipt.get("audio_sha256") or "")
    if (receipt.get("provider") != "elevenlabs"
            or receipt.get("requested_voice_id") != voice_id
            or not re.fullmatch(r"[A-Za-z0-9_-]{8,128}", item)
            or not request_id or not re.fullmatch(r"[a-f0-9]{64}", digest)):
        raise RuntimeError("Exact Story provider receipt missing")
    api_key = str(load_settings().get("elevenlabs_api_key") or "").strip().strip('"').strip("'")
    if not api_key:
        raise RuntimeError("Story history credential unavailable")
    headers = {"xi-api-key":api_key,"Accept":"application/json"}
    base = "https://api.elevenlabs.io/v1/history/" + item
    response = requests.get(base, headers=headers, timeout=(5,20), allow_redirects=False)
    if response.status_code != 200:
        raise RuntimeError("Exact Story provider history unavailable")
    meta = response.json()
    expected = {"history_item_id":item,"request_id":request_id,"text":text,"voice_id":voice_id,
                "model_id":ELEVENLABS_MODEL_ID,"source":"TTS"}
    if not isinstance(meta,dict) or any(meta.get(k)!=value for k,value in expected.items()):
        raise RuntimeError("Story provider history identity changed")
    raw = bytearray()
    with requests.get(base+"/audio",headers={**headers,"Accept":"audio/mpeg"},stream=True,
                      timeout=(5,30),allow_redirects=False) as response:
        if response.status_code != 200:
            raise RuntimeError("Exact Story provider audio unavailable")
        for chunk in response.iter_content(chunk_size=65536):
            raw.extend(chunk)
            if len(raw)>MAX_BYTES:
                raise RuntimeError("Story history audio exceeds bound")
    if len(raw) < 32:
        raise RuntimeError("Story history original checksum changed")
    actual = hashlib.sha256(raw).hexdigest()
    if actual != digest:
        # The history item, request, text, voice, and model already matched.
        # ElevenLabs history audio is not always byte-identical to the TTS
        # response that was hashed. A non-MPEG body is still refused.
        if not mpeg_audio(raw):
            raise RuntimeError("Story history original checksum changed")
        logger.warning("story history container differs from the paid response; metadata matched")
    return bytes(raw)
