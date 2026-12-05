"""Durable single-host A3 execution receipts, using the existing governor DB.

Only a proven dead owner or an explicitly released attempt can be reclaimed.
A new paid classification is allowed only for an explicitly audited historical
missing-receipt signature, plus the exact one-time historical video repair.
A stored classification receipt is replayable without AI. No repeated paid retry.
"""
from __future__ import annotations

import hashlib
import json
import os
import time
import uuid
from contextlib import contextmanager
from contextvars import ContextVar

from studio_produce import workload_governor as governor

_current = ContextVar("a3_attempt", default=None)


def identity(record):
    fields = record.get("fields") or {}
    return hashlib.sha256(json.dumps([
        record["id"], fields.get("Content_Profile"), fields.get("Asset Name"),
        fields.get("Google Drive File ID"), fields.get("MIME_Type"),
        fields.get("File_Size_Bytes"),
    ], sort_keys=True, default=str).encode()).hexdigest()


@contextmanager
def _db():
    with governor._connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS a3_attempts (
            asset_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, token TEXT NOT NULL,
            owner_pid INTEGER NOT NULL, phase TEXT NOT NULL,
            updated_at REAL NOT NULL, receipt TEXT
        )""")
        db.execute("""CREATE TABLE IF NOT EXISTS a3_video_repair_archive (
            asset_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, token TEXT NOT NULL,
            phase TEXT NOT NULL, archived_at REAL NOT NULL, receipt TEXT
        )""")
        yield db


def claim(record, *, purpose="classification", fresh_recovery=False):
    rid = record["id"] if purpose == "classification" else purpose + ":" + record["id"]
    fingerprint = identity(record)
    with _db() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT fingerprint, token, owner_pid, phase, receipt FROM a3_attempts WHERE asset_id=?", (rid,)).fetchone()
        phase, receipt = "preparing", None
        # A pre-upgrade Processing flag is not evidence that no provider call
        # occurred. Without the durable owner/receipt, fence it for review.
        video_repair = False
        if fresh_recovery:
            from a3.fresh_recovery import eligible, retry_eligible
            if purpose != "classification" or not eligible(record):
                db.rollback()
                return {"action": "review"}
            video_repair = retry_eligible(record)
            if video_repair and not row:
                db.rollback()
                return {"action": "review"}
        if purpose == "classification" and not fresh_recovery and not row and ((record.get("fields") or {}).get("Classification_Status") == "Processing" or (record.get("fields") or {}).get("Classification_Execution_State") == "review"):
            db.execute("INSERT INTO a3_attempts VALUES (?,?,?,?,?,?,?)",
                       (rid, fingerprint, uuid.uuid4().hex, 0, "review", time.time(), None))
            db.commit()
            return {"action": "review"}
        if row:
            old_fp, old_token, pid, old_phase, old_receipt = row
            # A lease age or a slow provider is not evidence of abandonment.
            if pid and not governor._process_definitely_exited(pid):
                db.rollback()
                return {"action": "busy"}
            # Archive the exact v1 review before the one-time, materially different
            # local-frame attempt. If the previous provider outcome was uncertain,
            # this is a new classification, not a replay or claim of prior success.
            if video_repair:
                archived = db.execute("SELECT 1 FROM a3_video_repair_archive WHERE asset_id=?", (rid,)).fetchone()
                if old_fp != fingerprint or old_receipt or (archived and old_phase != "preparing") or (not archived and old_phase != "review"):
                    db.rollback()
                    return {"action": "review"}
                if not archived:
                    db.execute("INSERT INTO a3_video_repair_archive VALUES (?,?,?,?,?,?)",
                               (rid, old_fp, old_token, old_phase, time.time(), old_receipt))
            if fresh_recovery and not video_repair and (old_phase != "preparing" or old_fp != fingerprint):
                db.rollback()
                return {"action": "review"}
            if not video_repair and old_phase in {"provider_pending", "review"}:
                db.execute("UPDATE a3_attempts SET phase='review', owner_pid=0, updated_at=? WHERE asset_id=?", (time.time(), rid))
                db.commit()
                return {"action": "review"}
            if old_fp == fingerprint and old_phase in {"receipt", "completed"}:
                phase, receipt = "receipt", old_receipt
        token = uuid.uuid4().hex
        db.execute("""INSERT INTO a3_attempts VALUES (?,?,?,?,?,?,?)
            ON CONFLICT(asset_id) DO UPDATE SET fingerprint=excluded.fingerprint,
            token=excluded.token,owner_pid=excluded.owner_pid,phase=excluded.phase,
            updated_at=excluded.updated_at,receipt=excluded.receipt""",
            (rid, fingerprint, token, os.getpid(), phase, time.time(), receipt))
        db.commit()
    return {"action": "replay" if phase == "receipt" else "run", "id": rid,
            "fingerprint": fingerprint, "token": token,
            "receipt": json.loads(receipt) if receipt else None}


def phase(attempt):
    with _db() as db:
        row = db.execute("SELECT phase FROM a3_attempts WHERE asset_id=? AND token=?", (attempt["id"], attempt["token"])).fetchone()
    if not row:
        raise RuntimeError("A3 attempt ownership lost")
    return row[0]


def transition(attempt, expected, target, receipt=None):
    with _db() as db:
        count = db.execute("""UPDATE a3_attempts SET phase=?,updated_at=?,
            receipt=COALESCE(?,receipt) WHERE asset_id=? AND token=? AND owner_pid=? AND phase=?""",
            (target,time.time(),json.dumps(receipt) if receipt is not None else None,
             attempt["id"],attempt["token"],os.getpid(),expected)).rowcount
        if count != 1:
            db.rollback()
            raise RuntimeError("A3 attempt transition rejected")
        db.commit()


@contextmanager
def bind(attempt):
    marker = _current.set(attempt)
    try:
        yield
    finally:
        _current.reset(marker)
        with _db() as db:
            db.execute("UPDATE a3_attempts SET owner_pid=0,updated_at=? WHERE asset_id=? AND token=? AND owner_pid=?",
                       (time.time(),attempt["id"],attempt["token"],os.getpid()))
            db.commit()


def before_provider():
    attempt = _current.get()
    if attempt:
        transition(attempt, "preparing", "provider_pending")


def persist_receipt(fields):
    attempt = _current.get()
    if attempt:
        prior = phase(attempt)
        if prior not in {"preparing","provider_pending"}:
            raise RuntimeError("A3 unexpected receipt phase")
        transition(attempt, prior, "receipt", fields)


def current_attempt():
    return _current.get()
