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
            db.execute("""CREATE TABLE IF NOT EXISTS p2_preupload_recovery (
                generation TEXT PRIMARY KEY, identity TEXT NOT NULL,
                state TEXT NOT NULL CHECK(state IN ('failed_before_upload','claimed')),
                recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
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


    def mark_preupload_failure(self):
        """Call only after the original owner has unwound before Drive upload."""
        with self._connect() as db:
            db.execute("""INSERT INTO p2_preupload_recovery(generation,identity,state)
                VALUES (?,?,'failed_before_upload') ON CONFLICT(generation) DO NOTHING""",
                (self.generation, self.identity))
            db.commit()

    def claim_complete_preupload(self, spoken: dict[int, str]):
        """One exact local recovery turn, after explicit original-owner unwind.

        Return all paid evidence only when every spoken scene has one selected
        receipt and every started call has a nonambiguous receipt. Unknown,
        changed, oversized or previously claimed generations remain untouched.
        """
        if not spoken or len(spoken) > 8:
            return None
        with self._connect() as db:
            db.execute("BEGIN IMMEDIATE")
            state = db.execute("""SELECT state,identity FROM p2_preupload_recovery
                WHERE generation=?""", (self.generation,)).fetchone()
            if state != ("failed_before_upload", self.identity):
                return None
            rows = db.execute("""SELECT scene,attempt,identity,text_sha256,voice_id,speed,
                receipt,selected FROM p2_scene_attempt
                WHERE generation=? ORDER BY scene,attempt LIMIT 33""",
                (self.generation,)).fetchall()
            if not rows or len(rows) > 32:
                return None
            selected, history_ids, evidence = set(), set(), []
            for scene, attempt, identity, text_hash, voice, speed, encoded, chosen in rows:
                if (scene not in spoken or identity != self.identity or
                        text_hash != _digest(spoken[scene]) or voice != self.voice_id or
                        speed != 1.0 or not encoded):
                    return None
                receipt = json.loads(encoded)
                history_id = receipt.get("history_item_id")
                request_id = receipt.get("request_id")
                digest = receipt.get("audio_sha256")
                if (receipt.get("provider") != "elevenlabs" or
                        receipt.get("requested_voice_id") != voice or
                        not isinstance(history_id, str) or not history_id or history_id in history_ids or
                        not isinstance(request_id, str) or not request_id or
                        not isinstance(digest, str) or len(digest) != 64 or
                        any(c not in "0123456789abcdef" for c in digest)):
                    return None
                history_ids.add(history_id)
                if chosen:
                    if scene in selected:
                        return None
                    selected.add(scene)
                evidence.append({**receipt, "scene_index": scene,
                                 "scene_attempt": attempt, "selected": bool(chosen)})
            if selected != set(spoken):
                return None
            count = db.execute("""UPDATE p2_preupload_recovery SET state='claimed'
                WHERE generation=? AND identity=? AND state='failed_before_upload'""",
                (self.generation, self.identity)).rowcount
            if count != 1:
                return None
            db.commit()
            return evidence


def governed_timed_scene_journal(identity: dict, lease: str):
    from studio_produce import workload_governor
    if not workload_governor.enabled():
        return None
    # Existing persistent same-host governor directory, not a checkout or TEMP.
    path = workload_governor.database_path().with_name("p2-narration-receipts.sqlite3")
    return NarrationAttemptJournal(path, identity=identity, lease=lease)
