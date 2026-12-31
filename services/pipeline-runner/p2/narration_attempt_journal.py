"""Local paid P2 attempt evidence, never canonical mutation authority.

The existing Supabase claim remains authoritative. A started row without a
receipt is ambiguous, not proof of nonexecution or authorization to retry.
"""
from __future__ import annotations

import hashlib
import json
import sqlite3
from contextlib import closing
from pathlib import Path


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


class NarrationAttemptJournal:
    def __init__(self, path: Path, *, identity: dict, lease: str):
        required = ("content_id", "profile_id", "voice_id", "script_sha256", "timeline_sha256")
        if not path.is_absolute() or not lease or not all(identity.get(k) for k in required):
            raise ValueError("Exact persistent narration journal identity required")
        self.path = path
        self.generation = _digest(lease)
        self.voice_id = identity["voice_id"]
        self.identity = json.dumps(identity, sort_keys=True, separators=(",", ":"))
        with self._connect() as db:
            db.execute("""CREATE TABLE IF NOT EXISTS p2_scene_attempt (
              generation TEXT NOT NULL, scene INTEGER NOT NULL, attempt INTEGER NOT NULL,
              identity TEXT NOT NULL, text_sha256 TEXT NOT NULL, voice_id TEXT NOT NULL,
              speed REAL NOT NULL, receipt TEXT, selected INTEGER NOT NULL DEFAULT 0,
              started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
              receipt_received_at TEXT, selected_at TEXT,
              PRIMARY KEY (generation, scene, attempt)
            )""")
            db.commit()

    def _connect(self):
        db = sqlite3.connect(self.path, timeout=5)
        db.execute("PRAGMA synchronous=FULL")
        return closing(db)

    def start(self, scene: int, attempt: int, *, text: str, voice_id: str, speed: float):
        if scene < 1 or attempt < 1 or not text or voice_id != self.voice_id:
            raise ValueError("Exact spoken scene attempt required")
        with self._connect() as db:
            # A duplicate start is never permission to pay again.
            db.execute("""INSERT INTO p2_scene_attempt
                          (generation,scene,attempt,identity,text_sha256,voice_id,speed)
                          VALUES (?,?,?,?,?,?,?)""",
                       (self.generation, scene, attempt, self.identity, _digest(text),
                        voice_id, speed))
            db.commit()

    def record(self, scene: int, attempt: int, receipt: dict):
        fields = ("provider", "requested_voice_id", "request_id", "history_item_id", "audio_sha256")
        payload = {k: receipt.get(k) for k in fields}
        audio_hash = str(payload["audio_sha256"] or "")
        if (payload["provider"] != "elevenlabs" or len(audio_hash) != 64
                or any(c not in "0123456789abcdef" for c in audio_hash)):
            raise ValueError("Invalid narration provider receipt")
        encoded = json.dumps(payload, sort_keys=True, separators=(",", ":"))
        with self._connect() as db:
            count = db.execute("""UPDATE p2_scene_attempt SET receipt=?, receipt_received_at=CURRENT_TIMESTAMP
                WHERE generation=? AND scene=? AND attempt=? AND identity=?
                AND voice_id=? AND receipt IS NULL""",
                (encoded, self.generation, scene, attempt, self.identity,
                 payload["requested_voice_id"])).rowcount
            if count != 1:
                raise RuntimeError("Narration receipt conflicts with exact started attempt")
            db.commit()

    def select(self, scene: int, attempt: int, *, audio: bytes):
        digest = hashlib.sha256(audio).hexdigest()
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("""SELECT receipt FROM p2_scene_attempt
                WHERE generation=? AND scene=? AND attempt=? AND identity=?""",
                (self.generation, scene, attempt, self.identity)).fetchone()
            if not row or not row[0] or json.loads(row[0]).get("audio_sha256") != digest:
                raise RuntimeError("Selected narration audio has no matching exact provider receipt")
            prior = db.execute("""SELECT attempt FROM p2_scene_attempt
                WHERE generation=? AND scene=? AND selected=1""",
                (self.generation, scene)).fetchone()
            if prior and prior[0] != attempt:
                raise RuntimeError("A different paid scene attempt is already selected")
            db.execute("""UPDATE p2_scene_attempt SET selected=1, selected_at=COALESCE(selected_at,CURRENT_TIMESTAMP)
                WHERE generation=? AND scene=? AND attempt=?""",
                (self.generation, scene, attempt))
            db.commit()


def governed_timed_scene_journal(identity: dict, lease: str):
    from studio_produce import workload_governor
    if not workload_governor.enabled():
        return None
    # Existing persistent same-host governor directory, not a checkout or TEMP.
    path = workload_governor.database_path().with_name("p2-narration-receipts.sqlite3")
    return NarrationAttemptJournal(path, identity=identity, lease=lease)
