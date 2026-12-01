"""Exclusive, non-public extractor working copies (issue #3498).

A producer reserves a unique file before creation and releases it only after
all synchronous consumers are finished. A crash before release leaves an
active record, never an age-authorized deletion. No historical files, catalog
assets, or public frame URLs enter this ledger.
"""
from __future__ import annotations

import json
import os
import re
import sqlite3
import stat
import time
from contextlib import contextmanager
from pathlib import Path

_TOKEN = re.compile(r"^[a-f0-9]{32}$")


class PrivateScratch:
    def __init__(self, root: Path, *, failure_hours: float = 48):
        self.root = root
        self.failure_seconds = max(48, failure_hours) * 3600
        self.db_path = root / "ledger.sqlite3"
        self.files = root / "copies"

    def _path(self, token: str) -> Path:
        if not _TOKEN.fullmatch(token):
            raise ValueError("Invalid scratch token")
        if self.root.is_symlink() or self.files.is_symlink():
            raise RuntimeError("Unsafe scratch root")
        return self.files / (token + ".bin")

    @contextmanager
    def _db(self, *, readonly=False):
        if readonly:
            db = sqlite3.connect(self.db_path.resolve().as_uri() + "?mode=ro", uri=True, timeout=5)
        else:
            if self.root.is_symlink() or self.files.is_symlink() or self.db_path.is_symlink():
                raise RuntimeError("Unsafe scratch root")
            self.files.mkdir(parents=True, exist_ok=True)
            db = sqlite3.connect(self.db_path, timeout=5)
            db.execute("PRAGMA synchronous=FULL")
            db.execute("""CREATE TABLE IF NOT EXISTS scratch (
                token TEXT PRIMARY KEY, state TEXT NOT NULL,
                created_at REAL NOT NULL, released_at REAL,
                identity TEXT, bytes INTEGER NOT NULL DEFAULT 0,
                eligible_at REAL, attempts INTEGER NOT NULL DEFAULT 0,
                next_attempt_at REAL NOT NULL DEFAULT 0,
                outcome TEXT, cleaned_at REAL
            )""")
        db.row_factory = sqlite3.Row
        try:
            yield db
            if not readonly:
                db.commit()
        finally:
            db.close()

    @staticmethod
    def _identity(path: Path):
        try:
            s = path.lstat()
        except FileNotFoundError:
            return None
        if not stat.S_ISREG(s.st_mode) or s.st_nlink != 1:
            raise RuntimeError("Scratch identity is not an exclusive regular file")
        return [s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns]

    def reserve(self, token: str) -> Path:
        path = self._path(token)
        with self._db() as db:
            db.execute("INSERT INTO scratch(token,state,created_at) VALUES (?,'active',?)",
                       (token, time.time()))
        # The reservation is committed before creating the file. A crash
        # here leaves an active record; never guess that its owner is gone.
        with path.open("xb"):
            pass
        return path

    def release(self, token: str, *, success: bool):
        path = self._path(token)
        identity = self._identity(path)
        now = time.time()
        with self._db() as db:
            result = db.execute("""UPDATE scratch SET state=?,released_at=?,identity=?,
                bytes=?,eligible_at=? WHERE token=? AND state='active'""",
                ("released" if success else "failed", now, json.dumps(identity),
                 identity[2] if identity else 0,
                 now if success else now + self.failure_seconds, token))
            if result.rowcount != 1:
                raise RuntimeError("Scratch release ownership missing")

    def cleanup(self, token: str, *, now=None) -> dict:
        now = time.time() if now is None else now
        path = self._path(token)
        # Persist intent before the filesystem side effect. No producer may
        # acquire this token after release; reserve uses a unique primary key.
        with self._db() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM scratch WHERE token=?", (token,)).fetchone()
            if not row:
                return {"status": "unknown"}
            if row["state"] == "deleted":
                return {"status": "already_deleted", "bytes": 0}
            if row["state"] not in ("released", "failed", "intent"):
                return {"status": "blocked_" + row["state"]}
            if row["eligible_at"] > now or row["next_attempt_at"] > now:
                return {"status": "retained"}
            db.execute("UPDATE scratch SET state='intent' WHERE token=?", (token,))
        # Serialize final identity verification and unlink with other cleaners.
        # A crash after unlink leaves durable intent for absence reconciliation.
        with self._db() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM scratch WHERE token=?", (token,)).fetchone()
            if row["state"] != "intent":
                return {"status": "already_deleted" if row["state"] == "deleted" else "blocked_" + row["state"], "bytes": 0}
            if row["eligible_at"] > now or row["next_attempt_at"] > now:
                return {"status": "retained"}
            try:
                actual = self._identity(path)
                expected = json.loads(row["identity"])
                if actual is not None and actual != expected:
                    db.execute("UPDATE scratch SET state='review',outcome='identity_changed' WHERE token=?", (token,))
                    return {"status": "blocked_identity_changed"}
                if actual is not None:
                    path.unlink()
                outcome = "removed" if actual is not None else "absence_reconciled"
                db.execute("UPDATE scratch SET state='deleted',outcome=?,cleaned_at=? WHERE token=?",
                           (outcome, now, token))
                return {"status": outcome, "bytes": row["bytes"] if actual is not None else 0}
            except (OSError, RuntimeError) as exc:
                delay = min(3600, 60 * 2 ** min(row["attempts"], 6))
                db.execute("""UPDATE scratch SET attempts=attempts+1,next_attempt_at=?,
                              outcome=? WHERE token=?""",
                           (now + delay, type(exc).__name__, token))
                return {"status": "retry", "bytes": 0}

    def report(self, *, limit=50, now=None) -> dict:
        now = time.time() if now is None else now
        result = {"ok": True, "counts": {}, "bytes_by_state": {}, "eligible": [],
                  "oldest_pending_age_hours": 0, "files": 0, "bytes": 0, "errors": []}
        if not self.db_path.exists():
            return result
        if self.db_path.is_symlink():
            raise RuntimeError("Unsafe ledger path")
        with self._db(readonly=True) as db:
            for r in db.execute("SELECT state,count(*) n,sum(bytes) b,min(created_at) oldest FROM scratch GROUP BY state"):
                result["counts"][r["state"]] = r["n"]
                result["bytes_by_state"][r["state"]] = r["b"]
                if r["state"] != "deleted":
                    result["oldest_pending_age_hours"] = max(result["oldest_pending_age_hours"], (now-r["oldest"])/3600)
            result["eligible"] = [r["token"] for r in db.execute(
                """SELECT token FROM scratch WHERE state IN ('released','failed','intent')
                   AND eligible_at<=? AND next_attempt_at<=? ORDER BY released_at,token LIMIT ?""",
                (now, now, max(1, min(limit, 50))))]
        return result

    def sweep(self, *, limit=50, dry_run=True, now=None) -> dict:
        result = self.report(limit=limit, now=now)
        result["dry_run"] = dry_run
        result["outcomes"] = {}
        if dry_run:
            return result
        for token in result["eligible"]:
            outcome = self.cleanup(token, now=now)
            state = outcome["status"]
            result["outcomes"][state] = result["outcomes"].get(state, 0) + 1
            if state == "removed":
                result["files"] += 1
                result["bytes"] += outcome["bytes"]
            if state == "retry":
                result["errors"].append(token)
        result["ok"] = not result["errors"]
        return result
