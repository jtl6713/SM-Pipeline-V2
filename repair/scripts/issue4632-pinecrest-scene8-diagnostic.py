"""Read-only acoustic check of the one previously receipted Pinecrest scene.

Only provider-history and canonical-ledger GETs are permitted. No TTS, media
upload, record change, producer admission, approval, or publication occurs.
"""
import array
import hashlib
import json
import math
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
SCENE = "Before you head out, snap the sign—proof you found Miami’s serene side."
VOICE = "hv8WzBOrsvuSUeIQGOCM"
HISTORY = "Aj12Gyu35H8LBDedrvzH"
REQUEST = "a5VBY0sQxiJAALrCxXVL"


def main():
    import requests
    from dotenv import load_dotenv
    assert (ROOT / ".env").is_file(), "runner_environment_missing"
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT))
    load_dotenv(ROOT / ".env", override=False)
    assert os.getenv("SUPABASE_URL", "").rstrip("/") == PROJECT, "wrong_project"
    from config import load_settings
    from audio.leading_silence import ffmpeg_bin
    from audio.speech_activity import probe_max_volume_db
    from audio.voiceover_duration import probe_audio_duration_bytes

    token = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    api_key = str(load_settings().get("elevenlabs_api_key") or "").strip().strip('"').strip("'")
    assert api_key, "history_credential_missing"
    with requests.Session() as session:
        session.trust_env = False
        row = session.get(PROJECT + "/rest/v1/studio_4632_pinecrest_scene_recovery",
            headers={"apikey": token, "Authorization": "Bearer " + token},
            params={"scene": "eq.8", "select": "scene,state,receipt", "limit": "2"}, timeout=30)
        row.raise_for_status()
        rows = row.json()
        assert len(rows) == 1 and rows[0]["state"] == "received", "receipt_missing"
        rec = rows[0]["receipt"]
        assert rec["history_item_id"] == HISTORY and rec["request_id"] == REQUEST, "wrong_receipt"
        assert rec["text_sha256"] == hashlib.sha256(SCENE.encode()).hexdigest(), "wrong_text"
        h = {"xi-api-key": api_key}
        meta = session.get("https://api.elevenlabs.io/v1/history/" + HISTORY, headers=h, timeout=30)
        meta.raise_for_status()
        m = meta.json()
        assert (m.get("history_item_id") == HISTORY and m.get("request_id") == REQUEST
                and m.get("text") == SCENE and m.get("voice_id") == VOICE
                and m.get("model_id") == "eleven_multilingual_v2" and m.get("source") == "TTS"), "history_mismatch"
        def audio():
            response = session.get("https://api.elevenlabs.io/v1/history/" + HISTORY + "/audio",
                headers={**h, "Accept": "audio/mpeg"}, timeout=60)
            response.raise_for_status()
            assert 1024 <= len(response.content) <= 8 * 1024 * 1024, "audio_size"
            return response.content
        raw = audio()
        assert raw == audio(), "history_audio_changed"
    seconds = probe_audio_duration_bytes(raw)
    peak = probe_max_volume_db(raw)
    assert peak is not None and math.isfinite(peak), "audio_probe_failed"
    p = subprocess.run([ffmpeg_bin(), "-hide_banner", "-nostats", "-loglevel", "error", "-i", "pipe:0",
        "-vn", "-ac", "1", "-ar", "16000", "-t", "20", "-f", "s16le", "pipe:1"],
        input=raw, capture_output=True, timeout=30)
    assert p.returncode == 0 and len(p.stdout) >= 32000, "pcm_decode_failed"
    samples = array.array("h")
    samples.frombytes(p.stdout)
    if sys.byteorder != "little": samples.byteswap()
    frames = [samples[i:i + 640] for i in range(0, len(samples) - 639, 640)]
    rms = [math.sqrt(sum(v * v for v in f) / len(f)) for f in frames]
    mx = max(rms)
    db = lambda x: 20 * math.log10(max(x, 1) / 32768)
    active = [f for f, level in zip(frames, rms) if level >= mx * .12] if mx else []
    voiced = 0
    for frame in active:
        f = frame[::2]
        mean = sum(f) / len(f)
        x = [v - mean for v in f]
        best = 0
        for lag in range(27, 101, 2):
            a, b = x[:-lag], x[lag:]
            norm = math.sqrt(sum(v * v for v in a) * sum(v * v for v in b))
            if norm: best = max(best, sum(v * w for v, w in zip(a, b)) / norm)
        if best >= .62: voiced += 1
    result = {"mode": "read_only_zero_tts", "scene": 8, "seconds": round(seconds, 3),
        "peak_db": round(peak, 2), "rms_db": round(db(math.sqrt(sum(v * v for v in samples) / len(samples))), 2),
        "active_frames": len(active), "voiced_frames": voiced,
        "dynamic_db": round(db(mx) - db(sorted(rms)[len(rms) // 10]), 2),
        "history_sha256": hashlib.sha256(raw).hexdigest(), "receipt_sha256": rec["audio_sha256"]}
    print("PINECREST_SCENE8_DIAGNOSTIC=" + json.dumps(result, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        detail = str(exc) if re.fullmatch(r"[a-z0-9_]+", str(exc)) else type(exc).__name__
        print("PINECREST_SCENE8_ERROR=" + json.dumps({"reason": detail}), flush=True)
        sys.exit(1)
