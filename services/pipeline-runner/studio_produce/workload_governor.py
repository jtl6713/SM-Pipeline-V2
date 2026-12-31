"""Single-host, cross-process durable workload governor for incident #2670.

SQLite is local to the Windows runner host, not Supabase, so admission itself
does not add load during a database outage. All runner processes on this host
MUST use the same absolute DB path. Do not enable on multiple independent hosts
without replacing this store with a shared transactional coordinator.
"""
from __future__ import annotations

import hashlib
import logging
import os
import re
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from contextvars import ContextVar
from pathlib import Path
from typing import Callable, Iterator

logger = logging.getLogger("pipeline-runner.workload-governor")
DISPATCH_INTERVAL = 2.0
MAX_REQUEUE_DELAY_SECONDS = 15 * 60
MAX_CONSECUTIVE_YIELDS = 8
# A resumed job used to go first every time. A stuck one, or one waiting on a
# render (which adds no yield), then kept ready families waiting for hours. A
# head start still moves it up, but nothing can be passed forever (#5787).
RESUME_HEAD_START_SECONDS = 30 * 60
QUEUE_ORDER = ("available_at - CASE WHEN resume_requested=1 AND consecutive_yields=0 "
               f"THEN {RESUME_HEAD_START_SECONDS} ELSE 0 END, enqueued_at, request_id")
DOWNSTREAM_WAIT_POLL_SECONDS = 60
MAX_DOWNSTREAM_WAIT_SECONDS = 90 * 60
HEARTBEAT_INTERVAL = 30.0
LEASE_SECONDS = 20 * 60
# A dead client can leave a server-side HTTP request in flight. Preserve a
# conservative settling interval before reclaiming a proven-dead DB owner.
DB_DEAD_OWNER_GRACE_SECONDS = 120
_DB_REQUEST_SCOPES = frozenset({"supabase_read", "supabase_write"})
# Only local SMV1 resources use process-exit recovery. Never apply it to
# cross-host Worker claims or producer-job tokens.
_SMV1_LOCAL_SCOPES = frozenset({"smv1_drain", "photo_group", "transfer"})
SMV1_DEAD_OWNER_GRACE_SECONDS = 120
SMV1_MAINTENANCE_SECONDS = 1800
DEFAULT_MAX_JOBS = 2
DEFAULT_MAX_PHOTO_GROUPS = 4
DEFAULT_RATIO_WORKERS = 2

# Lightweight, exact R3 recovery uses a short, separately governed turn.
# Until ownership across all Worker and producer aliases can be proven,
# exclude active heavy work, not queued work. Never increase the heavy cap.
EXACT_PREPARATION_SCOPE = "exact_preparation"
EXACT_PREPARATION_KEY = "singleton"
EXTERNAL_R3_SCOPE = "external_r3"
CANONICAL_ADMISSION_SCOPE = "worker_canonical_admission"
CANONICAL_ADMISSION_LEASE_SECONDS = 120
EXACT_PREPARATION_COOLDOWN = 5.0
EXACT_PREPARATION_WAITER_SCOPE = "exact_preparation_waiter"
EXACT_PREPARATION_WAIT_MAX = 90.0  # demand only; never an active lease

_dispatch_lock = threading.Lock()
_dispatch_started = False

# Context is only entered by the authenticated A3 recovery worker while it
# holds a single-image governor lease. No other producer gets write access.
_A3_METADATA_WRITES = ContextVar("incident_2670_a3_metadata_writes", default=False)


class AdmissionDeferred(RuntimeError):
    """A non-destructive admission timeout: keep work queued, never mark failed."""


def enabled() -> bool:
    return os.getenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED", "").strip().lower() in {"1", "true", "yes"}


def recovery_read_only_active() -> bool:
    return os.getenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", "").strip().lower() in {
        "1", "true", "yes",
    }


def producer_only_recovery_target() -> str:
    """An explicit single request, or ALL after the bounded canary succeeds."""
    return os.getenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_TARGET", "").strip()


def producer_only_recovery_enabled() -> bool:
    """Keep the publisher HTTP fence while admitting governed Studio producers."""
    target = producer_only_recovery_target()
    allowed_target = target == "ALL" or bool(re.fullmatch(r"rec[A-Za-z0-9]{6,}", target))
    return (
        enabled() and recovery_read_only_active() and allowed_target
        and os.getenv("PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY", "").strip().lower()
        in {"1", "true", "yes"}
    )


def admission_paused() -> bool:
    """Outage fence remains for all jobs unless a scoped producer canary is enabled."""
    return recovery_read_only_active() and not producer_only_recovery_enabled()


def max_jobs() -> int:
    return _limit("STUDIO_MAX_PRODUCER_JOBS", DEFAULT_MAX_JOBS, 1, 8)


def max_photo_groups() -> int:
    return _limit("STUDIO_MAX_PHOTO_GROUPS", DEFAULT_MAX_PHOTO_GROUPS, 1, 16)


def max_ratio_workers() -> int:
    return _limit("STUDIO_MAX_RATIO_WORKERS", DEFAULT_RATIO_WORKERS, 1, 4)


def _limit(name: str, default: int, low: int, high: int) -> int:
    try:
        return max(low, min(high, int(os.getenv(name) or default)))
    except (TypeError, ValueError):
        return default


def max_db_reads() -> int:
    return _limit("STUDIO_MAX_DB_READS", 6, 1, 32)


def max_db_writes() -> int:
    return _limit("STUDIO_MAX_DB_WRITES", 3, 1, 16)


def database_path() -> Path:
    configured = os.getenv("STUDIO_GOVERNOR_DB_PATH", "").strip()
    if not configured:
        # Never silently create a production queue under a volatile TEMP folder.
        # Starting the governor requires a deliberate, persistent host path.
        raise RuntimeError("STUDIO_GOVERNOR_DB_PATH must be configured before enabling the governor")
    path = Path(configured).expanduser()
    if not path.is_absolute():
        raise ValueError("STUDIO_GOVERNOR_DB_PATH must be absolute")
    return path


def coordination_store_id() -> str:
    """Compare coordination authority across local service and Ops processes.

    Do not expose filesystem paths, credentials or lease tokens.
    """
    path = os.path.normcase(str(database_path().resolve()))
    return hashlib.sha256(path.encode("utf-8")).hexdigest()


_schema_lock = threading.Lock()
_initialized_paths: set[str] = set()


@contextmanager
def _connect() -> Iterator[sqlite3.Connection]:
    path = database_path()
    identity = str(path)
    if identity not in _initialized_paths:
        with _schema_lock:
            if identity not in _initialized_paths:
                path.parent.mkdir(parents=True, exist_ok=True)
                init = sqlite3.connect(identity, timeout=5, isolation_level=None)
                try:
                    init.execute("PRAGMA busy_timeout=5000")
                    init.execute("PRAGMA journal_mode=WAL")
                    init.execute("""CREATE TABLE IF NOT EXISTS producer_jobs (
                        request_id TEXT PRIMARY KEY, state TEXT NOT NULL,
                        token TEXT, lease_until REAL, enqueued_at REAL NOT NULL,
                        available_at REAL NOT NULL DEFAULT 0,
                        consecutive_yields INTEGER NOT NULL DEFAULT 0,
                        resume_requested INTEGER NOT NULL DEFAULT 0
                    )""")
                    # Local admission receipt only. Supabase remains the authority
                    # for content, rendering, review and publication transactions.
                    init.execute("""CREATE TABLE IF NOT EXISTS producer_story_recovery_admissions (
                        request_id TEXT NOT NULL, job_id TEXT NOT NULL,
                        admitted_at REAL NOT NULL, PRIMARY KEY (request_id, job_id)
                    )""")
                    # Separate bounded exact continuation receipt; never reset
                    # the original admission row.
                    init.execute("""CREATE TABLE IF NOT EXISTS producer_gallery_cover_recovery_admissions (
                        request_id TEXT NOT NULL, job_id TEXT NOT NULL,
                        admitted_at REAL NOT NULL, PRIMARY KEY (request_id, job_id)
                    )""")
                    # A reviewed source correction is not a replay of the original
                    # exhausted recovery. Keep both immutable admission receipts.
                    init.execute("""CREATE TABLE IF NOT EXISTS producer_source_revision_admissions (
                        request_id TEXT NOT NULL, job_id TEXT NOT NULL,
                        revision TEXT NOT NULL, admitted_at REAL NOT NULL,
                        PRIMARY KEY (request_id, job_id, revision)
                    )""")
                    # Durable, single-host cursor/cadence for ordinary parked
                    # admission reconciliation. Not a new producer queue.
                    init.execute("""CREATE TABLE IF NOT EXISTS producer_parked_scan (
                        singleton INTEGER PRIMARY KEY CHECK(singleton=1),
                        cursor TEXT NOT NULL, next_at REAL NOT NULL
                    )""")
                    existing = {row[1] for row in init.execute("PRAGMA table_info(producer_jobs)")}
                    if "available_at" not in existing:
                        init.execute("ALTER TABLE producer_jobs ADD COLUMN available_at REAL NOT NULL DEFAULT 0")
                    if "consecutive_yields" not in existing:
                        init.execute("ALTER TABLE producer_jobs ADD COLUMN consecutive_yields INTEGER NOT NULL DEFAULT 0")
                    if "resume_requested" not in existing:
                        init.execute("ALTER TABLE producer_jobs ADD COLUMN resume_requested INTEGER NOT NULL DEFAULT 0")
                    init.execute("""CREATE TABLE IF NOT EXISTS resource_leases (
                        scope TEXT NOT NULL, lease_key TEXT NOT NULL,
                        token TEXT NOT NULL, lease_until REAL NOT NULL,
                        PRIMARY KEY (scope, lease_key)
                    )""")
                    # Serialize the additive migration across runner processes.
                    # Legacy leases have no owner evidence and retain normal expiry.
                    init.execute("BEGIN IMMEDIATE")
                    try:
                        producer_columns = {row[1] for row in init.execute("PRAGMA table_info(producer_jobs)")}
                        if "downstream_wait_since" not in producer_columns:
                            init.execute("ALTER TABLE producer_jobs ADD COLUMN downstream_wait_since REAL")
                        resource_columns = {row[1] for row in init.execute("PRAGMA table_info(resource_leases)")}
                        if "owner_pid" not in resource_columns:
                            init.execute("ALTER TABLE resource_leases ADD COLUMN owner_pid INTEGER")
                        if "owner_dead_seen_at" not in resource_columns:
                            init.execute("ALTER TABLE resource_leases ADD COLUMN owner_dead_seen_at REAL")
                        init.commit()
                    except BaseException:
                        init.rollback()
                        raise
                    init.execute("""CREATE TABLE IF NOT EXISTS governor_control (
                        name TEXT PRIMARY KEY, until_at REAL NOT NULL
                    )""")
                    # Scheduling metadata only. Output identity, state and all
                    # media transactions remain in canonical Supabase.
                    init.execute("""CREATE TABLE IF NOT EXISTS r5_poll_cursor (
                        singleton INTEGER PRIMARY KEY CHECK(singleton=1),
                        output_number INTEGER NOT NULL
                    )""")
                    init.execute("""CREATE TABLE IF NOT EXISTS smv1_maintenance (
                        singleton INTEGER PRIMARY KEY CHECK(singleton=1),
                        token TEXT NOT NULL, until_at REAL NOT NULL
                    )""")
                    init.execute("""CREATE TABLE IF NOT EXISTS smv1_crop_attempts (
                        record_id TEXT PRIMARY KEY, transfer_id TEXT NOT NULL,
                        claim_at TEXT NOT NULL, owner_pid INTEGER NOT NULL, lease_token TEXT NOT NULL,
                        settled_at REAL, drive_id TEXT, media_id TEXT, digest TEXT, size INTEGER,
                        folder TEXT, filename TEXT
                    )""")
                    init.execute("""CREATE TABLE IF NOT EXISTS smv1_pending_requests (
                        request_id TEXT PRIMARY KEY, next_at REAL NOT NULL,
                        failures INTEGER NOT NULL DEFAULT 0
                    )""")
                    init.execute("""CREATE TABLE IF NOT EXISTS request_metrics (
                        minute INTEGER NOT NULL, operation TEXT NOT NULL,
                        total INTEGER NOT NULL DEFAULT 0, failures INTEGER NOT NULL DEFAULT 0,
                        latency_total_ms REAL NOT NULL DEFAULT 0,
                        latency_max_ms REAL NOT NULL DEFAULT 0,
                        PRIMARY KEY (minute, operation)
                    )""")
                    # Serialize additive schema upgrades across Windows Runner processes.
                    init.execute("BEGIN IMMEDIATE")
                    try:
                        metric_columns = {row[1] for row in init.execute("PRAGMA table_info(request_metrics)")}
                        for name, declaration in (
                            ("latency_total_ms", "REAL"), ("latency_max_ms", "REAL"),
                            ("decoded_bytes", "INTEGER"), ("decoded_known", "INTEGER"),
                            ("header_bytes", "INTEGER"), ("header_known", "INTEGER"),
                        ):
                            if name not in metric_columns:
                                init.execute(f"ALTER TABLE request_metrics ADD COLUMN {name} {declaration} NOT NULL DEFAULT 0")
                        init.commit()
                    except BaseException:
                        init.rollback()
                        raise
                    _initialized_paths.add(identity)
                finally:
                    init.close()
    db = sqlite3.connect(identity, timeout=5, isolation_level=None)
    try:
        db.execute("PRAGMA busy_timeout=5000")
        yield db
    finally:
        db.close()

def _transaction(db: sqlite3.Connection) -> None:
    db.execute("BEGIN IMMEDIATE")


def read_r5_poll_cursor() -> int:
    with _connect() as db:
        row = db.execute("SELECT output_number FROM r5_poll_cursor WHERE singleton=1").fetchone()
        return int(row[0]) if row else 0


def advance_r5_poll_cursor(output_number: int) -> None:
    if type(output_number) is not int or output_number <= 0:
        raise ValueError("invalid R5 poll cursor")
    with _connect() as db:
        db.execute("""INSERT INTO r5_poll_cursor(singleton,output_number) VALUES(1,?)
            ON CONFLICT(singleton) DO UPDATE SET output_number=excluded.output_number""",
            (output_number,))


def enqueue(request_id: str, *, resume: bool = False) -> bool:
    """Durably queue exactly once. Return True only for a new entry."""
    with _connect() as db:
        _transaction(db)
        now = time.time()
        created = db.execute(
            "INSERT OR IGNORE INTO producer_jobs(request_id,state,enqueued_at,available_at,resume_requested) VALUES(?,'queued',?,?,?)",
            (request_id, now, now, int(resume)),
        ).rowcount
        if not created and resume:
            # Only an explicitly authorized resume may unpark stalled work.
            # Never mutate a currently running claim.
            db.execute("""UPDATE producer_jobs
                SET resume_requested=1,state='queued',consecutive_yields=0,downstream_wait_since=NULL,available_at=?
                WHERE request_id=? AND state IN ('queued','paused')""", (now, request_id))
        db.commit()
    return bool(created)


def producer_queue_state(request_id: str) -> str | None:
    """Read local admission state; do not infer it from the Supabase job label."""
    with _connect() as db:
        row = db.execute("SELECT state FROM producer_jobs WHERE request_id=?", (request_id,)).fetchone()
    return str(row[0]) if row else None


def rearm_parked_story_job(request_id: str, job_id: str, *, committed_stamp=False, gallery_cover_reconciliation=False, committed_render=False, source_revision=None) -> str:
    """One atomic autonomous re-admission per existing logical producer job.

    The caller must first prove corrected, unapproved Story-only work from
    the authoritative source, or the exact audited committed stamp cohort.
    Stamp recovery additionally requires exhausted ordinary yields.
    Never unpark an active claim or override outage
    and maintenance fences. A repeated pulse cannot replenish the budget.
    """
    if not enabled() or recovery_read_only_active() or not request_id or not job_id:
        return "recovery_admission_unavailable"
    original_revision="0c94468d18bdc905b3ff7b3949a334337e8f1aa54417c8a9d57f104d8f4d1eae"
    corrective_transaction="428c9:7270f6ef44eb5e89d3f12de8745c69a9547ad9c5:0c94468d18bdc905b3ff7b3949a334337e8f1aa54417c8a9d57f104d8f4d1eae"
    if source_revision is not None and (not committed_render or committed_stamp or gallery_cover_reconciliation
            or (request_id,job_id)!=("recvKBITrNnmnU4YO","spj-bfa5227e219b")
            or source_revision not in {original_revision,corrective_transaction}):
        return "recovery_admission_unavailable"
    if committed_render and (committed_stamp or gallery_cover_reconciliation or (request_id,job_id) not in {("recKcZPfzzKG8iw92","spj-34eb24df05c1"),("recvKBITrNnmnU4YO","spj-bfa5227e219b"),("recMf10zctDgTG9EO","spj-8bc9755a6816")}):
        return "recovery_admission_unavailable"
    if gallery_cover_reconciliation and (committed_stamp or (request_id,job_id)!=("recAALQFBhRD0wZS7","spj-a78dc0e6916b")):
        return "recovery_admission_unavailable"
    with _connect() as db:
        _transaction(db)
        if (recovery_read_only_active() or admission_paused()
                or db.execute("SELECT 1 FROM governor_control WHERE name='database'").fetchone()
                or smv1_maintenance_active(db) or _database_probe_active(db, time.time())
                or _exact_preparation_active(db, time.time())):
            db.commit()
            return "recovery_admission_unavailable"
        row = db.execute("""SELECT state,token,lease_until,consecutive_yields FROM producer_jobs
            WHERE request_id=?""", (request_id,)).fetchone()
        if not row or row[0] != "paused":
            db.commit()
            return "not_parked"
        if row[1] is not None or row[2] is not None:
            db.commit()
            return "parked_claim_unverified"
        if (committed_stamp or gallery_cover_reconciliation or committed_render) and int(row[3]) < MAX_CONSECUTIVE_YIELDS:
            db.commit()
            return "stamp_recovery_yield_budget_not_exhausted"
        now = time.time()
        if source_revision is not None:
            if not db.execute("SELECT 1 FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(request_id,job_id)).fetchone():
                db.commit()
                return "recovery_admission_unavailable"
            # A corrective transaction can be admitted only after both historical
            # receipts exist; no receipt deletion, replacement, or generic replay.
            if source_revision==corrective_transaction and not db.execute(
                    "SELECT 1 FROM producer_source_revision_admissions WHERE request_id=? AND job_id=? AND revision=?",
                    (request_id,job_id,original_revision)).fetchone():
                db.commit()
                return "recovery_admission_unavailable"
            inserted=db.execute("""INSERT OR IGNORE INTO producer_source_revision_admissions
                (request_id,job_id,revision,admitted_at) VALUES(?,?,?,?)""",
                (request_id,job_id,source_revision,now)).rowcount
        elif gallery_cover_reconciliation:
            if not db.execute("SELECT 1 FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(request_id,job_id)).fetchone():
                db.commit()
                return "recovery_admission_unavailable"
            inserted=db.execute("""INSERT OR IGNORE INTO producer_gallery_cover_recovery_admissions
                (request_id,job_id,admitted_at) VALUES(?,?,?)""",(request_id,job_id,now)).rowcount
        else:
            inserted = db.execute("""INSERT OR IGNORE INTO producer_story_recovery_admissions
                (request_id,job_id,admitted_at) VALUES(?,?,?)""",
                (request_id,job_id,now)).rowcount
        if not inserted:
            db.commit()
            return "story_recovery_budget_exhausted"
        changed = db.execute("""UPDATE producer_jobs
            SET state='queued',available_at=?,consecutive_yields=0,downstream_wait_since=NULL,resume_requested=1
            WHERE request_id=? AND state='paused' AND token IS NULL AND lease_until IS NULL""",
            (now,request_id)).rowcount
        if changed != 1:
            db.rollback()
            return "parked_claim_unverified"
        db.commit()
        logger.info("producer request=%s job=%s %s recovery re-admitted",request_id,job_id,
                    "committed stamp" if committed_stamp else "corrected Story")
        return "rearmed"


def circuit_open(db: sqlite3.Connection | None = None) -> bool:
    if not enabled():
        return False
    if db is None:
        with _connect() as connection:
            return circuit_open(connection)
    row = db.execute("SELECT until_at FROM governor_control WHERE name='database'").fetchone()
    return bool(row and float(row[0]) > time.time())


def smv1_maintenance_active(db: sqlite3.Connection) -> bool:
    row = db.execute("SELECT until_at FROM smv1_maintenance WHERE singleton=1").fetchone()
    return bool(row and float(row[0]) > time.time())


def maintenance_requested() -> bool:
    """Active producers honor the drain at their next safe checkpoint."""
    with _connect() as db:
        return smv1_maintenance_active(db)


def half_open_probe_epoch(request_id: str, token: str) -> float | None:
    with _connect() as db:
        now = time.time()
        row = db.execute("""SELECT g.until_at FROM governor_control g
            WHERE g.name='database' AND g.until_at<=?
            AND EXISTS (SELECT 1 FROM producer_jobs WHERE request_id=?
                AND token=? AND state='running' AND lease_until>?)""",
            (now, request_id, token, now)).fetchone()
        return float(row[0]) if row else None


def confirm_half_open_progress(request_id: str, token: str, epoch: float) -> bool:
    """Close only the same cooled outage after a fenced canonical step readback."""
    with _connect() as db:
        _transaction(db)
        now = time.time()
        cleared = db.execute("""DELETE FROM governor_control
            WHERE name='database' AND until_at=? AND until_at<=?
            AND EXISTS (SELECT 1 FROM producer_jobs WHERE request_id=?
                AND token=? AND state='running' AND lease_until>?)""",
            (epoch, now, request_id, token, now)).rowcount
        db.commit()
        return bool(cleared)


def set_smv1_maintenance(token: str, *, begin: bool) -> bool:
    """Operator-only, token-fenced gate sharing the same admission transaction."""
    if not enabled() or not re.fullmatch(r"[a-f0-9]{32}", token):
        return False
    with _connect() as db:
        _transaction(db)
        if begin:
            if _exact_preparation_active(db, time.time()):
                db.commit()
                return False
            current = db.execute("SELECT token,until_at FROM smv1_maintenance WHERE singleton=1").fetchone()
            if current and current[1] > time.time() and current[0] != token:
                db.commit()
                return False
            db.execute("""INSERT INTO smv1_maintenance(singleton,token,until_at) VALUES(1,?,?)
                ON CONFLICT(singleton) DO UPDATE SET token=excluded.token,until_at=excluded.until_at""",
                (token, time.time()+SMV1_MAINTENANCE_SECONDS))
            changed = True
        else:
            changed = bool(db.execute("DELETE FROM smv1_maintenance WHERE singleton=1 AND token=?", (token,)).rowcount)
        db.commit()
        return changed


def trip_database_circuit(*, cooldown_seconds: float = 90) -> None:
    with _connect() as db:
        _transaction(db)
        until = time.time() + max(30.0, cooldown_seconds)
        db.execute("""INSERT INTO governor_control(name,until_at) VALUES('database',?)
            ON CONFLICT(name) DO UPDATE SET until_at=max(until_at,excluded.until_at)""", (until,))
        db.commit()
    logger.warning("database workload circuit open for at least %.0fs", cooldown_seconds)


def trip_database_quota(*, cooldown_seconds: float = 900) -> None:
    """A provider-confirmed 402 differs from transient database pressure.
    Even ordinarily allowed read probes must stop until the cooldown expires.
    Do not clear the quota latch on an unrelated successful in-flight call.
    """
    with _connect() as db:
        _transaction(db)
        until = time.time() + max(30.0, cooldown_seconds)
        for name in ("database", "database_quota"):
            db.execute("""INSERT INTO governor_control(name,until_at) VALUES(?,?)
                ON CONFLICT(name) DO UPDATE SET until_at=max(until_at,excluded.until_at)""",
                (name, until))
        db.commit()
    logger.warning("Supabase quota response: REST admission cooling down")


def is_database_overload(error: BaseException) -> bool:
    message = str(error).lower()
    if "supabase" in message and any(code in message for code in
        (" failed 402:", " 429", " 500", " 502", " 503", " 504", " 521", " 522", "timeout", "timed out")):
        return True
    return any(s in message for s in (
        "connection terminated due to connection timeout",
        "supabase connection", "http 522", "status 522", "pgrst",
        "database connection", "too many connections", "database is locked", "disk i/o error",
    ))


DATABASE_PROBE_SCOPE = "database_recovery_probe"
DATABASE_PROBE_KEY = "singleton"
DATABASE_PROBE_LEASE_SECONDS = 120


def _database_probe_active(db, now):
    return bool(db.execute("""SELECT 1 FROM resource_leases
        WHERE scope=? AND lease_key=? AND lease_until>?""",
        (DATABASE_PROBE_SCOPE, DATABASE_PROBE_KEY, now)).fetchone())


def _scope_active(db, scope: str, now: float) -> bool:
    return bool(db.execute("SELECT 1 FROM resource_leases WHERE scope=? AND lease_until>? LIMIT 1",
                           (scope, now)).fetchone())


def _exact_preparation_active(db, now: float) -> bool:
    return _scope_active(db, EXACT_PREPARATION_SCOPE, now)


def _exact_preparation_waiter(db, now: float) -> str | None:
    row = db.execute("""SELECT token FROM resource_leases
        WHERE scope=? AND lease_key=? AND lease_until>?""",
        (EXACT_PREPARATION_WAITER_SCOPE, EXACT_PREPARATION_KEY, now)).fetchone()
    return str(row[0]) if row else None


def _exact_preparation_reason(db, now: float, token: str | None = None) -> str | None:
    """Admission decision inside the shared SQLite write transaction.

    Queued jobs alone are not active owners. A bounded preparation turn
    yields to a reserved fanout and gives runnable FIFO a chance between
    turns. Open AND half-open database circuits remain hard fences.
    """
    if not enabled() or recovery_read_only_active() or admission_paused():
        return "admission_paused"
    if db.execute("SELECT 1 FROM governor_control WHERE name='database'").fetchone():
        return "database_circuit"
    if smv1_maintenance_active(db):
        return "maintenance"
    if _database_probe_active(db, now):
        return "database_probe"
    if _exact_preparation_active(db, now):
        return "preparation_owned"
    waiter = _exact_preparation_waiter(db, now)
    if waiter is not None and waiter != token:
        return "preparation_waiter"
    if db.execute("SELECT 1 FROM producer_jobs WHERE state='running' LIMIT 1").fetchone():
        return "active_producer"
    if _scope_active(db, "worker_heavy", now) or _scope_active(db, CANONICAL_ADMISSION_SCOPE, now):
        return "active_worker"
    if _scope_active(db, EXTERNAL_R3_SCOPE, now):
        return "external_r3_active"
    if _fanout_turn_pending(db, now):
        return "reserved_fanout_turn"
    if (db.execute("SELECT 1 FROM producer_jobs WHERE state='queued' AND available_at<=? LIMIT 1", (now,)).fetchone()
            and db.execute("SELECT 1 FROM governor_control WHERE name='exact_preparation_turn' AND until_at>?", (now,)).fetchone()):
        return "runnable_fifo_turn"
    return None


@contextmanager
def exact_preparation_slot(*, wait_seconds: float = 0) -> Iterator[Callable[[], None]]:
    """One bounded local preparation turn; caller checks ownership before writes.

    Uses the same transaction/heartbeat as other resource slots. The
    returned check is token-fenced and fails closed on a new outage or
    maintenance request. No producer rows, render claims or retry budgets
    are changed by this operation.
    """
    if not enabled() or recovery_read_only_active():
        raise AdmissionDeferred("exact_preparation admission paused")
    with resource_slot(EXACT_PREPARATION_SCOPE, key=EXACT_PREPARATION_KEY,
                       limit=1, wait_seconds=wait_seconds) as token:
        def require_owned() -> None:
            with _connect() as db:
                now = time.time()
                owned = bool(token and db.execute("""SELECT 1 FROM resource_leases
                    WHERE scope=? AND lease_key=? AND token=? AND lease_until>?""",
                    (EXACT_PREPARATION_SCOPE, EXACT_PREPARATION_KEY, token, now)).fetchone())
                if (not owned or not enabled() or recovery_read_only_active() or admission_paused()
                        or db.execute("SELECT 1 FROM governor_control WHERE name='database'").fetchone()
                        or smv1_maintenance_active(db) or _database_probe_active(db, now)):
                    raise AdmissionDeferred("exact_preparation ownership or health changed")
        require_owned()
        yield require_owned


def claim_idle_database_probe():
    """A cooled circuit may recover without a business job. Single flight,
    fenced against Worker/Python admission and the exact outage epoch."""
    if not enabled() or recovery_read_only_active():
        return None
    with _connect() as db:
        _transaction(db)
        now = time.time()
        row = db.execute("SELECT until_at FROM governor_control WHERE name='database'").fetchone()
        if (not row or float(row[0]) > now or recovery_read_only_active()
                or smv1_maintenance_active(db) or _database_probe_active(db, now)
                or _exact_preparation_active(db, now)
                or db.execute("SELECT 1 FROM producer_jobs WHERE state='running' AND lease_until>?", (now,)).fetchone()
                or db.execute("SELECT 1 FROM resource_leases WHERE scope='worker_heavy' AND lease_until>?", (now,)).fetchone()
                or _scope_active(db, CANONICAL_ADMISSION_SCOPE, now)):
            db.commit()
            return None
        epoch = float(row[0])
        token = uuid.uuid4().hex
        db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_key=? AND lease_until<=?",
                   (DATABASE_PROBE_SCOPE, DATABASE_PROBE_KEY, now))
        claimed = db.execute("INSERT OR IGNORE INTO resource_leases(scope,lease_key,token,lease_until) VALUES(?,?,?,?)",
                             (DATABASE_PROBE_SCOPE, DATABASE_PROBE_KEY, token, now + DATABASE_PROBE_LEASE_SECONDS)).rowcount
        db.commit()
        return (epoch, token) if claimed else None


def _finish_idle_database_probe(epoch, token, *, verified):
    """Never close or extend a new outage from a stale probe; preserve parked jobs."""
    with _connect() as db:
        _transaction(db)
        now = time.time()
        owner = db.execute("""SELECT 1 FROM resource_leases WHERE scope=?
            AND lease_key=? AND token=? AND lease_until>?""",
            (DATABASE_PROBE_SCOPE, DATABASE_PROBE_KEY, token, now)).fetchone()
        changed = False
        if owner and not recovery_read_only_active() and not smv1_maintenance_active(db):
            if verified:
                changed = bool(db.execute("DELETE FROM governor_control WHERE name='database' AND until_at=? AND until_at<=?",
                                          (epoch, now)).rowcount)
            else:
                # Bound retries even for malformed/forbidden probe responses.
                db.execute("UPDATE governor_control SET until_at=? WHERE name='database' AND until_at=?",
                           (now + 90, epoch))
        db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_key=? AND token=?",
                   (DATABASE_PROBE_SCOPE, DATABASE_PROBE_KEY, token))
        db.commit()
        return changed


def run_idle_database_probe():
    """Actual canonical REST write then independent read, only a fixed QA
    singleton, never an Idea, production request, artifact or provider."""
    claim = claim_idle_database_probe()
    if claim is None:
        return False
    epoch, token = claim
    verified = False
    try:
        from config import load_settings
        from supabase_pipeline import _rest, supabase_configured, studio_write_source
        settings = load_settings()
        if not supabase_configured(settings) or studio_write_source(settings) != "supabase":
            raise RuntimeError("canonical probe authority unavailable")
        path = "studio_runner_database_probe?id=eq.1&select=id,nonce"
        written = _rest(settings, path, "PATCH", {"nonce": token}, prefer="return=representation")
        expected = [{"id": 1, "nonce": token}]
        if written == expected:
            verified = _rest(settings, path, "GET") == expected
    except Exception:
        # No raw HTTP details, credentials, URLs or payloads in the log.
        logger.warning("idle database recovery probe unavailable; retaining circuit")
    closed = _finish_idle_database_probe(epoch, token, verified=verified)
    if closed:
        logger.info("idle database recovery probe verified canonical write/readback; circuit closed")
    return True


def claim_next() -> tuple[str, str] | None:
    """Atomic FIFO by runnable time, retaining original enqueue age and fencing."""
    # The HTTP recovery gate does not protect the autonomous dispatcher.
    # Do not read/recover/release any claims while startup is in read-only mode.
    if admission_paused():
        return None
    with _connect() as db:
        _transaction(db)
        if admission_paused():
            db.commit()
            return None
        now = time.time()
        db.execute("""UPDATE producer_jobs
            SET state=CASE WHEN consecutive_yields+1>=? THEN 'paused' ELSE 'queued' END,
                token=NULL, lease_until=NULL,
                consecutive_yields=consecutive_yields+1, available_at=?
            WHERE state='running' AND lease_until < ?""",
            (MAX_CONSECUTIVE_YIELDS, now + 60, now))
        if smv1_maintenance_active(db):
            # During a planned drain no new producer is admitted. Reclaim only
            # positively exited local owners after the existing settling grace,
            # even below resource capacity and even when no new calls arrive.
            # Live, inaccessible, reused and ownerless leases remain fenced.
            for scope in _DB_REQUEST_SCOPES:
                _reap_dead_db_owners(db, scope, now)
            _reap_dead_smv1_owners(db, now)
            db.commit()
            return None
        if (circuit_open(db) or _database_probe_active(db, now)
                or _exact_preparation_active(db, now)):
            db.commit()
            return None
        # Worker autonomous ready-production and Python producers share the
        # same SQLite admission transaction. Without this count, two Cloudflare
        # isolates could fill their own R2 claims while two Python jobs run.
        worker_active = db.execute("""SELECT COUNT(*) FROM resource_leases
            WHERE scope='worker_heavy' AND lease_until>?""", (now,)).fetchone()[0]
        active = (db.execute("SELECT COUNT(*) FROM producer_jobs WHERE state='running'")
                  .fetchone()[0] + worker_active)
        # After a circuit cooldown, probe with one producer before returning to
        # normal concurrency. A successful job finish clears the half-open latch.
        has_outage = db.execute("SELECT 1 FROM governor_control WHERE name='database'").fetchone()
        # A bounded, token-fenced exact-preparation waiter is not an active
        # claim. Drain current owners naturally, but do not refill their slots.
        # A database recovery probe always takes precedence.
        if has_outage and _scope_active(db, CANONICAL_ADMISSION_SCOPE, now):
            db.commit()
            return None
        if not has_outage and _exact_preparation_waiter(db, now):
            db.commit()
            return None
        allowed = 1 if has_outage else max_jobs()
        # A denied, authenticated fanout request may reserve the next free
        # Worker turn, not a running slot. Preserve one Python slot, the
        # global cap, and all circuit/probe/maintenance fences.
        if (not has_outage and allowed > 1 and not worker_active
                and (_fanout_turn_pending(db, now) or _ready_turn_pending(db, now))):
            allowed -= 1
        if active >= allowed:
            db.commit()
            return None
        target = producer_only_recovery_target() if producer_only_recovery_enabled() else "ALL"
        if target == "ALL":
            # An explicit resume gets a bounded head start over older waits.
            # Retain original enqueued_at for age and deterministic ties.
            row = db.execute(
                "SELECT request_id FROM producer_jobs WHERE state='queued' AND available_at<=? "
                "ORDER BY " + QUEUE_ORDER + " LIMIT 1", (now,)
            ).fetchone()
        else:
            # Never drain unrelated persisted requests during an exact-ID canary.
            row = db.execute(
                "SELECT request_id FROM producer_jobs WHERE state='queued' AND available_at<=? "
                "AND request_id=? ORDER BY " + QUEUE_ORDER + " LIMIT 1", (now, target)
            ).fetchone()
        if not row:
            db.commit()
            return None
        token = uuid.uuid4().hex
        db.execute(
            "UPDATE producer_jobs SET state='running',token=?,lease_until=? WHERE request_id=? AND state='queued'",
            (token, now + LEASE_SECONDS, row[0]),
        )
        db.commit()
    return str(row[0]), token



# Only the authenticated Cloudflare Ready-production caller may use this scope.
# The browser has no access to the shared secret or these durable leases.
WORKER_HEAVY_SCOPE = "worker_heavy"
WORKER_HEAVY_LEASE_SECONDS = 120
WORKER_HEAVY_LIMIT = 1  # Reserve at least one of the global two slots for Python.
FANOUT_TURN_SCOPE = "worker_fanout_turn"
FANOUT_TURN_KEY = "singleton"
FANOUT_TURN_SECONDS = 330  # one five-minute recovery interval plus jitter


# The ready queue backs off 90s after denial, then awaits the minute tick.
# A single expiring hint lets Python yield one refill through that tick.
# No lease, no extra slot, no extension from repeated denials.
READY_TURN_SECONDS = 155
READY_TURN_COOLDOWN = 600


def _ready_turn_pending(db, now):
    return bool(db.execute("SELECT 1 FROM governor_control WHERE name='ready_turn' AND until_at>?",
                           (now,)).fetchone())


def _fanout_turn_pending(db, now):
    return bool(db.execute("SELECT 1 FROM resource_leases WHERE scope=? AND lease_key=? AND lease_until>?",
                           (FANOUT_TURN_SCOPE, FANOUT_TURN_KEY, now)).fetchone())


def claim_worker_fanout_heavy(idea_id: str, token: str, *, denial: list[str] | None = None) -> bool:
    """Ordinary closed-circuit admission with one expiring next-turn signal."""
    return _claim_worker_heavy(idea_id, token, selected_vo=False, fanout=True, denial=denial)[0]


# One explicitly selected-photo admission checkpoint may prove a cooled
# outage when the Python queue cannot supply a canonical progress probe.
# The marker is a second, expiring SQLite lease, bound to the exact outage
# epoch and the same globally counted Worker lease/token.
WORKER_RECOVERY_SCOPE = "worker_selected_vo_recovery"


def _worker_probe_key(idea_id: str, epoch: float) -> str:
    return idea_id + ":" + float(epoch).hex()


def _worker_probe_owned(db, idea_id: str, token: str, epoch: float, now: float) -> bool:
    return bool(db.execute("""SELECT 1 FROM resource_leases h
        JOIN resource_leases p ON p.token=h.token
        WHERE h.scope=? AND h.lease_key=? AND h.token=? AND h.lease_until>?
          AND p.scope=? AND p.lease_key=? AND p.lease_until>?""",
        (WORKER_HEAVY_SCOPE, idea_id, token, now, WORKER_RECOVERY_SCOPE,
         _worker_probe_key(idea_id, epoch), now)).fetchone())


def claim_worker_heavy(idea_id: str, token: str, *, denial: list[str] | None = None) -> bool:
    return _claim_worker_heavy(idea_id, token, selected_vo=False, denial=denial)[0]


def claim_selected_vo_heavy(idea_id: str, token: str) -> tuple[bool, bool]:
    """Return (admitted, recovery checkpoint required). No other caller gets this lane."""
    return _claim_worker_heavy(idea_id, token, selected_vo=True)


def _claim_worker_heavy(idea_id: str, token: str, *, selected_vo: bool, fanout: bool = False, denial: list[str] | None = None) -> tuple[bool, bool]:
    def deny(reason: str) -> tuple[bool, bool]:
        if denial is not None:
            denial.append(reason)
        return False, False

    if not enabled():
        return deny("governor_disabled")
    if recovery_read_only_active():
        return deny("recovery_read_only")
    with _connect() as db:
        _transaction(db)
        now = time.time()
        reason = ("recovery_read_only" if recovery_read_only_active() else
                  "maintenance_active" if smv1_maintenance_active(db) else
                  "database_probe_active" if _database_probe_active(db, now) else
                  "preparation_active" if _exact_preparation_active(db, now) else None)
        if reason:
            db.commit()
            return deny(reason)
        outage = db.execute("SELECT until_at FROM governor_control WHERE name='database'").fetchone()
        epoch = float(outage[0]) if outage else None
        if epoch is not None and (epoch > now or not selected_vo):
            db.commit()
            return deny("database_circuit" if epoch > now else "probe_reserved")
        if db.execute("SELECT 1 FROM resource_leases WHERE scope=? AND lease_key=? AND lease_until>?",
                      (CANONICAL_ADMISSION_SCOPE, idea_id, now)).fetchone() or (epoch is not None and _scope_active(db, CANONICAL_ADMISSION_SCOPE, now)):
            db.commit()
            return deny("lease_conflict")
        row = db.execute("""SELECT token,lease_until FROM resource_leases
            WHERE scope=? AND lease_key=?""", (WORKER_HEAVY_SCOPE, idea_id)).fetchone()
        if row and float(row[1]) > now:
            owned = row[0] == token and (epoch is None or _worker_probe_owned(db, idea_id, token, epoch, now))
            db.commit()
            return (True, epoch is not None) if owned else deny("lease_conflict")
        if epoch is None and _exact_preparation_waiter(db, now):
            db.commit()
            return deny("preparation_waiting")
        db.execute("""DELETE FROM resource_leases WHERE scope IN (?,?) AND lease_until<=?""",
                   (WORKER_HEAVY_SCOPE, WORKER_RECOVERY_SCOPE, now))
        running = db.execute("""SELECT COUNT(*) FROM producer_jobs
            WHERE state='running' AND lease_until>?""", (now,)).fetchone()[0]
        worker_running = db.execute("""SELECT COUNT(*) FROM resource_leases
            WHERE scope=? AND lease_until>?""", (WORKER_HEAVY_SCOPE, now)).fetchone()[0]
        python_ready = db.execute("""SELECT 1 FROM producer_jobs
            WHERE state='queued' AND available_at<=? LIMIT 1""", (now,)).fetchone()
        allowed = max_jobs()
        worker_limit = min(WORKER_HEAVY_LIMIT, allowed if allowed == 1 else allowed - 1)
        if epoch is not None:
            # Python retains first opportunity. A cooled outage admits exactly
            # one probe across both producers, never ordinary heavy Work.
            if python_ready or running or worker_running:
                db.commit()
                return deny("probe_busy")
        elif (allowed == 1 and python_ready) or worker_running >= worker_limit or running + worker_running >= allowed:
            if (not fanout and not selected_vo and allowed > 1 and not worker_running
                    and running >= allowed and not _fanout_turn_pending(db, now)
                    and not producer_only_recovery_enabled()):
                db.execute("""INSERT INTO governor_control(name,until_at) VALUES('ready_turn',?)
                    ON CONFLICT(name) DO UPDATE SET until_at=excluded.until_at
                    WHERE governor_control.until_at<=?""", (now + READY_TURN_SECONDS, now - READY_TURN_COOLDOWN))
            if fanout and allowed > 1 and running + worker_running >= allowed:
                # No lease or write authority is granted here. A bounded,
                # lane-level demand signal survives a denied token's release.
                db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_key=? AND lease_until<=?",
                           (FANOUT_TURN_SCOPE, FANOUT_TURN_KEY, now))
                turn = db.execute("INSERT OR IGNORE INTO resource_leases(scope,lease_key,token,lease_until) VALUES(?,?,?,?)",
                                  (FANOUT_TURN_SCOPE, FANOUT_TURN_KEY, "pending", now + FANOUT_TURN_SECONDS))
                if turn.rowcount == 1:
                    db.commit()
                    return deny("fanout_turn_created")
            db.commit()
            return deny("producer_turn" if allowed == 1 and python_ready else
                        "global_capacity" if running + worker_running >= allowed else "worker_capacity")
        elif not fanout and allowed > 1 and _fanout_turn_pending(db, now):
            # A ready-queue claim cannot steal the reserved fanout turn.
            db.commit()
            return deny("fanout_turn_reserved")
        claimed = db.execute("""INSERT OR IGNORE INTO resource_leases
            (scope,lease_key,token,lease_until) VALUES (?,?,?,?)""",
            (WORKER_HEAVY_SCOPE, idea_id, token, now + WORKER_HEAVY_LEASE_SECONDS)).rowcount
        if claimed and epoch is None:
            # A Worker now has the opening. Start cooldown even if fanout
            # took it, never withhold a second slot after that lease exits.
            db.execute("UPDATE governor_control SET until_at=? WHERE name='ready_turn' AND until_at>?", (now, now))
        if claimed and fanout:
            db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_key=?",
                       (FANOUT_TURN_SCOPE, FANOUT_TURN_KEY))
        if claimed and epoch is not None:
            db.execute("""INSERT INTO resource_leases(scope,lease_key,token,lease_until) VALUES (?,?,?,?)""",
                       (WORKER_RECOVERY_SCOPE, _worker_probe_key(idea_id, epoch), token, now + WORKER_HEAVY_LEASE_SECONDS))
        db.commit()
        return (True, epoch is not None) if claimed else deny("lease_conflict")


def canonical_admission_enabled() -> bool:
    # Dormant until the independently reviewed metadata-only Worker caller
    # is deployed. No effect on the rendering or normal producer limits.
    return enabled() and os.getenv("STUDIO_CANONICAL_ADMISSION_ENABLED", "true").strip().lower() in {"1", "true", "yes"}


def canonical_admission_limit() -> int:
    # Reserve DB capacity for the existing native producers. A batch of ten
    # advances in bounded overlapping waves, not ten simultaneous DB writers.
    return min(_limit("STUDIO_CANONICAL_ADMISSION_MAX", 3, 1, 4), max_db_reads(), max_db_writes())


def canonical_admission_lease(action: str, idea_id: str, token: str) -> tuple[bool, str | None]:
    """Exact metadata-only lane; NOT permission to run preparation or media."""
    if (action not in {"claim", "renew", "release"} or not isinstance(idea_id, str)
            or not re.fullmatch(r"rec[A-Za-z0-9]{14}", idea_id)
            or not isinstance(token, str)
            or not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", token)):
        return False, "invalid_lease_identity"
    # Release remains allowed if the flag is disabled while owners drain.
    if not enabled():
        return False, "governor_disabled"
    with _connect() as db:
        _transaction(db)
        now = time.time()
        if action == "release":
            released = db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_key=? AND token=?",
                                  (CANONICAL_ADMISSION_SCOPE, idea_id, token)).rowcount
            db.commit()
            return bool(released), None if released else "lease_conflict"
        reason = ("canonical_admission_disabled" if not canonical_admission_enabled() else
                  "recovery_read_only" if recovery_read_only_active() or admission_paused() else
                  "maintenance_active" if smv1_maintenance_active(db) else
                  "database_probe_active" if _database_probe_active(db, now) else
                  "database_circuit" if db.execute("SELECT 1 FROM governor_control WHERE name='database'").fetchone() else
                  "preparation_active" if _exact_preparation_active(db, now) else
                  "preparation_waiting" if action == "claim" and _exact_preparation_waiter(db, now) else None)
        if reason:
            db.commit()
            return False, reason
        row = db.execute("SELECT token,lease_until FROM resource_leases WHERE scope=? AND lease_key=?",
                         (CANONICAL_ADMISSION_SCOPE, idea_id)).fetchone()
        if row and float(row[1]) > now:
            if row[0] != token:
                db.commit()
                return False, "lease_conflict"
            db.execute("UPDATE resource_leases SET lease_until=? WHERE scope=? AND lease_key=? AND token=?",
                       (now + CANONICAL_ADMISSION_LEASE_SECONDS, CANONICAL_ADMISSION_SCOPE, idea_id, token))
            db.commit()
            return True, None
        if action == "renew":
            db.commit()
            return False, "lease_conflict"
        if db.execute("SELECT 1 FROM resource_leases WHERE scope=? AND lease_key=? AND lease_until>?",
                      (WORKER_HEAVY_SCOPE, idea_id, now)).fetchone():
            db.commit()
            return False, "lease_conflict"
        db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_until<=?", (CANONICAL_ADMISSION_SCOPE, now))
        if db.execute("SELECT COUNT(*) FROM resource_leases WHERE scope=? AND lease_until>?",
                      (CANONICAL_ADMISSION_SCOPE, now)).fetchone()[0] >= canonical_admission_limit():
            db.commit()
            return False, "canonical_admission_capacity"
        admitted = db.execute("INSERT OR IGNORE INTO resource_leases(scope,lease_key,token,lease_until) VALUES(?,?,?,?)",
                              (CANONICAL_ADMISSION_SCOPE, idea_id, token, now + CANONICAL_ADMISSION_LEASE_SECONDS)).rowcount
        db.commit()
        return bool(admitted), None if admitted else "lease_conflict"


def selected_vo_probe_epoch(idea_id: str, token: str) -> float | None:
    if not enabled() or recovery_read_only_active():
        return None
    with _connect() as db:
        now = time.time()
        row = db.execute("SELECT until_at FROM governor_control WHERE name='database'").fetchone()
        if not row or float(row[0]) > now or smv1_maintenance_active(db):
            return None
        epoch = float(row[0])
        return epoch if _worker_probe_owned(db, idea_id, token, epoch, now) else None


def confirm_selected_vo_probe(idea_id: str, token: str, epoch: float) -> bool:
    """Caller must first independently verify the exact canonical checkpoint."""
    if not enabled() or recovery_read_only_active():
        return False
    with _connect() as db:
        _transaction(db)
        now = time.time()
        if recovery_read_only_active() or smv1_maintenance_active(db) or not _worker_probe_owned(db, idea_id, token, epoch, now):
            db.commit()
            return False
        cleared = db.execute("""DELETE FROM governor_control
            WHERE name='database' AND until_at=? AND until_at<=?""", (epoch, now)).rowcount
        if cleared:
            db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_key=? AND token=?",
                       (WORKER_RECOVERY_SCOPE, _worker_probe_key(idea_id, epoch), token))
        db.commit()
        return bool(cleared)


def renew_worker_heavy(idea_id: str, token: str) -> bool:
    """A probe may renew only the exact cooled epoch; a new outage fences it."""
    if not enabled() or recovery_read_only_active():
        return False
    with _connect() as db:
        _transaction(db)
        now = time.time()
        if recovery_read_only_active():
            db.commit()
            return False
        row = db.execute("SELECT until_at FROM governor_control WHERE name='database'").fetchone()
        if row:
            epoch = float(row[0])
            if epoch > now or not _worker_probe_owned(db, idea_id, token, epoch, now):
                db.commit()
                return False
            db.execute("""UPDATE resource_leases SET lease_until=?
                WHERE scope=? AND lease_key=? AND token=? AND lease_until>?""",
                (now + WORKER_HEAVY_LEASE_SECONDS, WORKER_RECOVERY_SCOPE,
                 _worker_probe_key(idea_id, epoch), token, now))
        renewed = db.execute("""UPDATE resource_leases SET lease_until=?
            WHERE scope=? AND lease_key=? AND token=? AND lease_until>?""",
            (now + WORKER_HEAVY_LEASE_SECONDS, WORKER_HEAVY_SCOPE, idea_id, token, now)).rowcount
        db.commit()
        return bool(renewed)


def release_worker_heavy(idea_id: str, token: str) -> bool:
    if not enabled():
        return False
    with _connect() as db:
        _transaction(db)
        released = db.execute("""DELETE FROM resource_leases WHERE scope=? AND lease_key=? AND token=?""",
                              (WORKER_HEAVY_SCOPE, idea_id, token)).rowcount
        db.execute("""DELETE FROM resource_leases WHERE scope=? AND lease_key LIKE ? AND token=?""",
                   (WORKER_RECOVERY_SCOPE, idea_id + ":%", token))
        db.commit()
        return bool(released)


def claimed_resume_requested(request_id: str, token: str) -> bool:
    with _connect() as db:
        row = db.execute("""SELECT resume_requested FROM producer_jobs
            WHERE request_id=? AND state='running' AND token=? AND lease_until>?""",
            (request_id, token, time.time())).fetchone()
    if row is None:
        raise RuntimeError("producer lease not owned")
    return bool(row[0])


def renew_job(request_id: str, token: str) -> bool:
    # A stale heartbeat must never revive an expired claim, even when the
    # dispatcher has not yet noticed its expiry.
    now = time.time()
    with _connect() as db:
        changed = db.execute("""UPDATE producer_jobs SET lease_until=?
            WHERE request_id=? AND state='running' AND token=? AND lease_until>?""",
            (now + LEASE_SECONDS, request_id, token, now),
        ).rowcount
    return bool(changed)


def job_valid(request_id: str, token: str) -> bool:
    with _connect() as db:
        row = db.execute("SELECT state,token,lease_until FROM producer_jobs WHERE request_id=?",
                         (request_id,)).fetchone()
    return bool(row and row[0] == "running" and row[1] == token and row[2] > time.time())


def finish_job(request_id: str, token: str, *, requeue: bool = False, progressed: bool = False, maintenance_yield: bool = False, downstream_wait: bool = False) -> None:
    """Yielded jobs are delayed and eventually parked for explicit review.

    A parked job is retained (never discarded) and can be resumed through
    a specifically authorized admission, but cannot pound Supabase forever.
    """
    with _connect() as db:
        _transaction(db)
        now = time.time()
        if requeue:
            row = db.execute(
                """SELECT consecutive_yields,downstream_wait_since FROM producer_jobs
                WHERE request_id=? AND token=? AND state='running' AND lease_until>?""",
                (request_id, token, now),
            ).fetchone()
            if row:
                wait_since = row[1]
                if downstream_wait and wait_since is None:
                    wait_since = now
                bounded_wait = bool(downstream_wait and now - wait_since < MAX_DOWNSTREAM_WAIT_SECONDS)
                if bounded_wait:
                    # Neither increment nor erase the pre-existing failure budget.
                    streak = int(row[0])
                    parked = False
                    delay = DOWNSTREAM_WAIT_POLL_SECONDS
                else:
                    streak = int(row[0]) if maintenance_yield else (1 if progressed else int(row[0]) + 1)
                    parked = streak >= MAX_CONSECUTIVE_YIELDS
                    delay = min(MAX_REQUEUE_DELAY_SECONDS, 30 * (2 ** min(streak - 1, 5)))
                    if progressed and not maintenance_yield:
                        wait_since = None
                db.execute("""UPDATE producer_jobs SET state=?,token=NULL,lease_until=NULL,
                    available_at=?,consecutive_yields=?,downstream_wait_since=?
                    WHERE request_id=? AND token=? AND state='running' AND lease_until>?""",
                    ("paused" if parked else "queued", now + delay, streak, wait_since, request_id, token, now))
                if parked:
                    logger.error("producer request=%s paused after repeated no-progress yields", request_id)
        else:
            # Do not delete a durable request if this worker's lease expired.
            # Leave it for bounded crash recovery (even before a new claim).
            deleted = db.execute(
                """DELETE FROM producer_jobs
                WHERE request_id=? AND token=? AND state='running' AND lease_until>?""",
                (request_id, token, now),
            )
            if deleted.rowcount and progressed:
                # Half-open recovery only exits after a governed job has
                # confirmed a new canonical step write. A terminal no-op
                # or a blocked/crashed job cannot certify DB recovery.
                db.execute("DELETE FROM governor_control WHERE name='database' AND until_at<=?", (time.time(),))
        db.commit()


def _heartbeat(stop: threading.Event, renew: Callable[[], bool]) -> None:
    while not stop.wait(HEARTBEAT_INTERVAL):
        try:
            if not renew():
                logger.error("workload lease ownership lost; abort at next checkpoint")
                stop.set()
        except Exception:
            logger.exception("workload lease heartbeat failed; stop at next checkpoint")
            stop.set()


@contextmanager
def job_heartbeat(request_id: str, token: str) -> Iterator[threading.Event]:
    stopped = threading.Event()
    thread = threading.Thread(target=_heartbeat, args=(stopped, lambda: renew_job(request_id, token)),
                              daemon=True, name="studio-job-lease-heartbeat")
    thread.start()
    try:
        yield stopped
    finally:
        stopped.set()
        thread.join(timeout=1)


@contextmanager
def image_classification_recovery_window() -> Iterator[None]:
    """Allow A3's own metadata writes only within a globally serialized lease.

    In recovery, only this server-owned context can permit Supabase writes.
    All other stages, dispatchers, worker hosts and provider publishers remain
    blocked by the independent HTTP gate and/or normal database circuit.
    """
    if not enabled() or not (admission_paused() or producer_only_recovery_enabled()):
        yield
        return
    with resource_slot("library_image_classify", limit=1, allow_during_recovery=True):
        token = _A3_METADATA_WRITES.set(True)
        try:
            yield
        finally:
            _A3_METADATA_WRITES.reset(token)


def _process_definitely_exited(pid: int) -> bool:
    """Local host only: unknown, inaccessible and reused live PIDs fail closed."""
    if not isinstance(pid, int) or pid <= 0 or pid == os.getpid():
        return False
    if os.name == "nt":
        # os.kill(pid, 0) is NOT a safe Windows liveness probe.
        # Wait on a process handle with zero timeout, never terminate it.
        import ctypes
        from ctypes import wintypes

        try:
            kernel = ctypes.WinDLL("kernel32", use_last_error=True)
            kernel.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
            kernel.OpenProcess.restype = wintypes.HANDLE
            kernel.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
            kernel.WaitForSingleObject.restype = wintypes.DWORD
            kernel.CloseHandle.argtypes = (wintypes.HANDLE,)
            kernel.CloseHandle.restype = wintypes.BOOL
            handle = kernel.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
            if not handle:
                # ERROR_INVALID_PARAMETER: no process with this positive PID.
                # Access denied and every other error are not death evidence.
                return ctypes.get_last_error() == 87
            try:
                return kernel.WaitForSingleObject(handle, 0) == 0
            finally:
                kernel.CloseHandle(handle)
        except (OSError, ValueError, OverflowError):
            return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return True
    except (OSError, ValueError, OverflowError):
        return False
    return False


def _reap_dead_db_owners(db: sqlite3.Connection, scope: str, now: float) -> int:
    """Reclaim only DB slots with positive local process-exit evidence.

    Called within the same SQLite admission transaction. Never reclaim
    media/producer/Worker leases or legacy DB leases lacking owner metadata.
    A reused live PID is conservative: the slot expires normally.
    """
    if scope not in _DB_REQUEST_SCOPES:
        return 0
    rows = db.execute("""SELECT lease_key,token,owner_pid,owner_dead_seen_at
        FROM resource_leases WHERE scope=? AND owner_pid IS NOT NULL""",
        (scope,)).fetchall()
    removed = 0
    for key, token, pid, dead_seen in rows:
        identity = (scope, key, token, pid)
        if not _process_definitely_exited(pid):
            # PID reuse or inconclusive evidence invalidates the observation.
            if dead_seen is not None:
                db.execute("""UPDATE resource_leases SET owner_dead_seen_at=NULL
                    WHERE scope=? AND lease_key=? AND token=? AND owner_pid=?""", identity)
            continue
        if dead_seen is None or dead_seen > now:
            # Start the settling interval at observed death, NOT acquisition.
            db.execute("""UPDATE resource_leases SET owner_dead_seen_at=?
                WHERE scope=? AND lease_key=? AND token=? AND owner_pid=?""",
                (now, *identity))
            continue
        if now - dead_seen >= DB_DEAD_OWNER_GRACE_SECONDS:
            removed += db.execute("""DELETE FROM resource_leases
                WHERE scope=? AND lease_key=? AND token=? AND owner_pid=?""",
                identity).rowcount
    return removed


def _reap_dead_smv1_owners(db: sqlite3.Connection, now: float) -> int:
    """Only positive local process-exit proof + settling grace permits removal.

    No deletion of live, unknown or legacy owners. Token CAS prevents a
    previous owner's observation from deleting a replacement claim.
    """
    removed = 0
    for scope, key, token, pid, seen in db.execute("""
        SELECT scope,lease_key,token,owner_pid,owner_dead_seen_at
        FROM resource_leases WHERE scope IN ('smv1_drain','photo_group','transfer')
        AND owner_pid IS NOT NULL AND lease_until>?""", (now,)).fetchall():
        identity = (scope,key,token,pid)
        where = " WHERE scope=? AND lease_key=? AND token=? AND owner_pid=?"
        if not _process_definitely_exited(pid):
            if seen is not None:
                db.execute("UPDATE resource_leases SET owner_dead_seen_at=NULL"+where, identity)
        elif seen is None or seen > now:
            db.execute("UPDATE resource_leases SET owner_dead_seen_at=?"+where, (now,*identity))
        elif now-seen >= SMV1_DEAD_OWNER_GRACE_SECONDS:
            removed += db.execute("DELETE FROM resource_leases"+where, identity).rowcount
    return removed


# Child scopes may finish pre-existing governed work, but DB leases themselves
# are never evidence of an admitted parent. Once the non-DB workload is quiet,
# the maintenance transaction makes the drain monotonic across processes.
_MAINTENANCE_CHILD_SCOPES = _DB_REQUEST_SCOPES | frozenset({"photo_group", "ratio", "transfer"})


def _maintenance_has_active_work(db: sqlite3.Connection, now: float, *, database_child: bool) -> bool:
    # Queued jobs and demand-only reservations are not drain owners. Preserve
    # unknown existing active resources as real work, rather than hiding them.
    if db.execute("SELECT 1 FROM producer_jobs WHERE state='running' AND lease_until>? LIMIT 1",
                  (now,)).fetchone():
        return True
    excluded = _DB_REQUEST_SCOPES | {FANOUT_TURN_SCOPE, EXACT_PREPARATION_WAITER_SCOPE}
    if not database_child:
        # Already active leaf resources may read/write to settle, but cannot
        # bootstrap fresh leaf work after their actual root has gone.
        excluded |= _MAINTENANCE_CHILD_SCOPES
    placeholders = ",".join("?" for _ in excluded)
    return bool(db.execute(f"""SELECT 1 FROM resource_leases WHERE lease_until>?
        AND scope NOT IN ({placeholders}) LIMIT 1""", (now, *sorted(excluded))).fetchone())


@contextmanager
def resource_slot(
    scope: str, *, key: str = "", limit: int = 1,
    allow_during_circuit: bool = False, allow_during_recovery: bool = False,
    wait_seconds: float | None = None,
) -> Iterator[str | None]:
    """Atomic, expiring single-host claims for photo-group and transfer work."""
    if not enabled():
        yield
        return
    recovery_read_allowed = (
        (scope == "supabase_read" and allow_during_circuit)
        or (scope in {"library_image_upload", "library_image_classify"} and allow_during_recovery)
        or (scope == "supabase_write" and _A3_METADATA_WRITES.get())
    )
    if admission_paused() and not recovery_read_allowed:
        raise AdmissionDeferred("runner recovery read-only: resource admission paused")
    token = uuid.uuid4().hex
    lease_key = key or token
    if wait_seconds is None:
        wait_seconds = 30.0 if scope.startswith("supabase_") else 60.0
    deadline = time.monotonic() + max(0.0, wait_seconds)
    waiter_published = False
    # Always clear only our token on timeout/error; process death is covered
    # by expiry. An exact waiter cannot refresh, extend or steal another turn.
    try:
        while True:
            with _connect() as db:
                _transaction(db)
                now = time.time()
                if scope in _DB_REQUEST_SCOPES and db.execute(
                        "SELECT 1 FROM governor_control WHERE name='database_quota' AND until_at>?", (now,)).fetchone():
                    raise AdmissionDeferred("Supabase quota cooldown; REST admission deferred")
                db.execute("DELETE FROM resource_leases WHERE lease_until < ?", (now,))
                active = db.execute("SELECT COUNT(*) FROM resource_leases WHERE scope=?", (scope,)).fetchone()[0]
                allowed = ((not admission_paused() or recovery_read_allowed)
                           and (allow_during_circuit or not circuit_open(db)))
                reason = None
                if scope == EXACT_PREPARATION_SCOPE:
                    reason = _exact_preparation_reason(db, now, token)
                    exact = key == EXACT_PREPARATION_KEY and limit == 1
                    allowed = allowed and reason is None and exact
                    remaining = min(EXACT_PREPARATION_WAIT_MAX, deadline - time.monotonic())
                    # A reserved fanout and post-preparation FIFO chance
                    # outrank new demand, even if other work is active.
                    fifo_cooldown = (db.execute("SELECT 1 FROM producer_jobs WHERE state='queued' AND available_at<=? LIMIT 1", (now,)).fetchone()
                        and db.execute("SELECT 1 FROM governor_control WHERE name='exact_preparation_turn' AND until_at>?", (now,)).fetchone())
                    if (exact and not waiter_published and remaining > 0
                            and reason in ("active_producer", "active_worker", "external_r3_active")
                            and not _fanout_turn_pending(db, now) and not fifo_cooldown):
                        db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_key=? AND lease_until<=?",
                                   (EXACT_PREPARATION_WAITER_SCOPE, EXACT_PREPARATION_KEY, now))
                        waiter_published = bool(db.execute("""INSERT OR IGNORE INTO resource_leases
                            (scope,lease_key,token,lease_until) VALUES(?,?,?,?)""",
                            (EXACT_PREPARATION_WAITER_SCOPE, EXACT_PREPARATION_KEY, token, now+remaining)).rowcount)
                elif scope == EXTERNAL_R3_SCOPE and (_exact_preparation_active(db, now) or _exact_preparation_waiter(db, now)):
                    reason = "preparation_owned_or_waiting"
                    allowed = False
                # This check and the lease insert share the maintenance
                # transaction. Do not wait/reacquire after the final root has
                # drained; circuit/recovery read exceptions cannot bypass it.
                # An existing child may complete its HTTP call normally.
                if smv1_maintenance_active(db) and (
                    scope not in _MAINTENANCE_CHILD_SCOPES
                    or not _maintenance_has_active_work(db, now, database_child=scope in _DB_REQUEST_SCOPES)
                ):
                    raise AdmissionDeferred(f"{scope} admission deferred: maintenance isolation")
                reaped = 0
                if allowed and scope in _SMV1_LOCAL_SCOPES:
                    reaped = _reap_dead_smv1_owners(db, now)
                    active = db.execute("SELECT COUNT(*) FROM resource_leases WHERE scope=?", (scope,)).fetchone()[0]
                if allowed and active >= limit and scope in _DB_REQUEST_SCOPES:
                    reaped = _reap_dead_db_owners(db, scope, now)
                    active -= reaped
                if allowed and active < limit:
                    claimed = db.execute("""INSERT OR IGNORE INTO resource_leases
                        (scope,lease_key,token,lease_until,owner_pid) VALUES(?,?,?,?,?)""",
                        (scope, lease_key, token, now + LEASE_SECONDS,
                         os.getpid() if scope in _DB_REQUEST_SCOPES or scope in _SMV1_LOCAL_SCOPES else None)).rowcount
                else:
                    claimed = 0
                if claimed and scope == EXACT_PREPARATION_SCOPE:
                    db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_key=? AND token=?",
                               (EXACT_PREPARATION_WAITER_SCOPE, EXACT_PREPARATION_KEY, token))
                db.commit()
            if reaped:
                logger.warning("reclaimed %s proven-dead-owner resource slot(s): %s", reaped, scope)
            if claimed:
                break
            if time.monotonic() >= deadline:
                if scope in (EXACT_PREPARATION_SCOPE, EXTERNAL_R3_SCOPE):
                    raise AdmissionDeferred(f"{scope} admission deferred: {reason or 'capacity_or_database_health'}")
                # Preserve the existing exception contract for all older callers.
                raise AdmissionDeferred(f"{scope} admission deferred; capacity or database health unavailable")
            time.sleep(min(DISPATCH_INTERVAL, max(0.0, deadline - time.monotonic())))
    finally:
        if waiter_published:
            with _connect() as db:
                _transaction(db)
                removed = db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_key=? AND token=?",
                                     (EXACT_PREPARATION_WAITER_SCOPE, EXACT_PREPARATION_KEY, token)).rowcount
                if removed:
                    db.execute("""INSERT INTO governor_control(name,until_at)
                        VALUES('exact_preparation_turn',?) ON CONFLICT(name)
                        DO UPDATE SET until_at=excluded.until_at""",
                        (time.time()+EXACT_PREPARATION_COOLDOWN,))
                db.commit()
    stopped = threading.Event()
    def _renew() -> bool:
        # Never resurrect an expired resource slot; a newer owner may be
        # preparing a fenced retry after cleanup.
        now = time.time()
        with _connect() as db:
            return bool(db.execute("""UPDATE resource_leases SET lease_until=?
                WHERE scope=? AND lease_key=? AND token=? AND lease_until>?""",
                (now + LEASE_SECONDS, scope, lease_key, token, now)).rowcount)
    # Supabase REST has a 20-second timeout; a 20-minute lease is sufficient.
    # Spawning a heartbeat thread for *every* HTTP call would itself be a
    # measurable overhead at the incident's request rates.
    renewer = None
    if not scope.startswith("supabase_"):
        renewer = threading.Thread(target=_heartbeat, args=(stopped, _renew), daemon=True,
                                   name="studio-resource-lease-heartbeat")
        renewer.start()
    try:
        yield token if scope == EXACT_PREPARATION_SCOPE else None
    finally:
        stopped.set()
        if renewer is not None:
            renewer.join(timeout=1)
        with _connect() as db:
            if scope == EXACT_PREPARATION_SCOPE:
                _transaction(db)
            released = db.execute("DELETE FROM resource_leases WHERE scope=? AND lease_key=? AND token=?",
                                  (scope, lease_key, token)).rowcount
            if scope == EXACT_PREPARATION_SCOPE:
                if released:
                    db.execute("""INSERT INTO governor_control(name,until_at)
                        VALUES('exact_preparation_turn',?) ON CONFLICT(name)
                        DO UPDATE SET until_at=excluded.until_at""",
                        (time.time()+EXACT_PREPARATION_COOLDOWN,))
                db.commit()


def resource_active(scope: str, key: str) -> bool:
    if not enabled():
        return False
    with _connect() as db:
        row = db.execute("""SELECT 1 FROM resource_leases
            WHERE scope=? AND lease_key=? AND lease_until>?""",
            (scope, key, time.time())).fetchone()
    return bool(row)


def record_db_request(method: str, *, failed: bool, latency_ms: float = 0,
                      decoded_bytes: int | None = None, header_bytes: int | None = None) -> None:
    if not enabled():
        return
    minute = int(time.time() // 60)
    operation = "read" if method.upper() in {"GET", "HEAD"} else "write"
    decoded_known = type(decoded_bytes) is int and 0 <= decoded_bytes < 10**15
    header_known = type(header_bytes) is int and 0 <= header_bytes < 10**15
    with _connect() as db:
        db.execute("""INSERT INTO request_metrics
            (minute,operation,total,failures,latency_total_ms,latency_max_ms,decoded_bytes,decoded_known,header_bytes,header_known)
            VALUES(?,?,1,?,?,?,?,?,?,?)
            ON CONFLICT(minute,operation) DO UPDATE SET
            total=total+1, failures=failures+excluded.failures,
            latency_total_ms=latency_total_ms+excluded.latency_total_ms,
            latency_max_ms=max(latency_max_ms,excluded.latency_max_ms),
            decoded_bytes=decoded_bytes+excluded.decoded_bytes, decoded_known=decoded_known+excluded.decoded_known,
            header_bytes=header_bytes+excluded.header_bytes, header_known=header_known+excluded.header_known""",
            (minute, operation, int(failed), max(0.0, latency_ms), max(0.0, latency_ms),
             decoded_bytes if decoded_known else 0, int(decoded_known), header_bytes if header_known else 0, int(header_known)))
        # Keep only 30 minutes of local counters (no request payloads or IDs).
        db.execute("DELETE FROM request_metrics WHERE minute<?", (minute - 30,))


def runner_egress_status(history: list[dict]) -> dict:
    """Local decoded-response signal, never a claim about organization billing."""
    requests = sum(row["requests"] for row in history)
    known = sum(row["decoded_response_count"] for row in history)
    decoded = sum(row["decoded_response_bytes"] or 0 for row in history)
    header_known = sum(row["reported_content_length_count"] for row in history)
    header = sum(row["reported_content_length_bytes"] or 0 for row in history)
    # The target 150 GB / 31 days ~= 100 MB / 30 min across ALL runtimes.
    # This is a conservative investigation signal when Runner alone approaches
    # the entire target; not a billed-byte cap, nor authority to stop production.
    target = 100_000_000
    severity = ("critical" if decoded >= target * .95 else
                "escalation" if decoded >= target * .85 else
                "warning" if decoded >= target * .70 else
                "within_local_signal" if known and known == requests else "unknown")
    return {"window_minutes": 30, "runtime": "runner_rest_only",
            "requests": requests, "decoded_response_count": known,
            "decoded_response_bytes": decoded if known else None,
            "reported_content_length_count": header_known,
            "reported_content_length_bytes": header if header_known else None,
            "local_investigation_threshold_bytes": target, "severity": severity,
            "organization_billed_egress": None}


def snapshot() -> dict[str, object]:
    if not enabled():
        return {"enabled": False, "recovery_read_only": admission_paused(), "admission_paused": admission_paused()}
    with _connect() as db:
        counts = db.execute("SELECT state,COUNT(*) FROM producer_jobs GROUP BY state").fetchall()
        groups = db.execute("""SELECT COUNT(*) FROM resource_leases
            WHERE scope='photo_group' AND lease_until>?""", (time.time(),)).fetchone()[0]
        queued = dict(counts)
        now = time.time()
        worker_heavy = db.execute("""SELECT COUNT(*) FROM resource_leases
            WHERE scope=? AND lease_until>?""",
            (WORKER_HEAVY_SCOPE, now)).fetchone()[0]
        active_resources = dict(db.execute("""SELECT scope, COUNT(*)
            FROM resource_leases WHERE lease_until>?
            GROUP BY scope""", (now,)).fetchall())
        permitted_resource_names = (
            "photo_group", "ratio", "transfer", "supabase_read",
            "supabase_write", "worker_heavy", "library_image_upload",
            "library_image_classify", "smv1_drain", EXACT_PREPARATION_SCOPE, EXTERNAL_R3_SCOPE,
            "parked_producer_scan", "recovery_media_stage", "recovery_idea_promotion",
            DATABASE_PROBE_SCOPE, WORKER_RECOVERY_SCOPE, CANONICAL_ADMISSION_SCOPE,
        )
        # Reservations are not active work. All other current/future scopes
        # contribute to the stop barrier; unknown names are never disclosed.
        unclassified = sum(int(count) for scope, count in active_resources.items()
                           if scope not in permitted_resource_names
                           and scope not in {FANOUT_TURN_SCOPE, EXACT_PREPARATION_WAITER_SCOPE})
        active_resources = {
            scope: int(active_resources.get(scope, 0))
            for scope in permitted_resource_names
        }
        active_resources["other_active_resources"] = unclassified
        circuit_row = db.execute("""SELECT until_at FROM governor_control
            WHERE name='database'""").fetchone()
        circuit_phase = (
            "open" if circuit_row and float(circuit_row[0]) > now
            else "half_open" if circuit_row else "closed"
        )
        history_rows = db.execute("""SELECT minute, operation, total, failures,
            latency_total_ms, latency_max_ms, decoded_bytes, decoded_known, header_bytes, header_known
            FROM request_metrics WHERE minute>=?
            ORDER BY minute DESC, operation LIMIT 60""",
            (int(now // 60) - 29,),
        ).fetchall()
        history = [
            {
                "minute_epoch": int(minute),
                "operation": operation,
                "requests": int(total),
                "failures": int(failed),
                "mean_latency_ms": round(total_ms / max(1, total), 1),
                "max_latency_ms": round(max_ms, 1),
                "decoded_response_bytes": int(decoded) if decoded_known else None,
                "decoded_response_count": int(decoded_known),
                "reported_content_length_bytes": int(header) if header_known else None,
                "reported_content_length_count": int(header_known),
            }
            for minute, operation, total, failed, total_ms, max_ms, decoded, decoded_known, header, header_known in history_rows
        ]
        rows = db.execute("""SELECT operation,SUM(total),SUM(failures),
            SUM(latency_total_ms),MAX(latency_max_ms)
            FROM request_metrics WHERE minute>=? GROUP BY operation""",
            (int(time.time() // 60)-1,)).fetchall()
        traffic = {
            operation: {
                "requests_last_two_minutes": total,
                "failures_last_two_minutes": failed,
                "mean_latency_ms": round(total_ms / max(1, total), 1),
                "max_latency_ms": round(max_ms, 1),
            }
            for operation, total, failed, total_ms, max_ms in rows
        }
        egress = runner_egress_status(history)
        return {
            "enabled": True, "scope": "single_windows_host",
            "runner_egress": egress,
            "supabase_quota_cooldown_until": (db.execute("SELECT MAX(until_at) FROM governor_control WHERE name='database_quota' AND until_at>?", (now,)).fetchone()[0]),
            "recovery_read_only": admission_paused(),
            "admission_paused": admission_paused() or circuit_open(db),
            "active_jobs": queued.get("running", 0),
            "active_worker_heavy": worker_heavy,
            "combined_heavy_active": queued.get("running", 0) + worker_heavy,
            "worker_heavy_limit": WORKER_HEAVY_LIMIT,
            "canonical_admission_enabled": canonical_admission_enabled(),
            "active_canonical_admission": active_resources[CANONICAL_ADMISSION_SCOPE],
            "canonical_admission_limit": canonical_admission_limit(),
            "queued_jobs": queued.get("queued", 0), "paused_jobs": queued.get("paused", 0),
            "runnable_queued_jobs": db.execute("SELECT COUNT(*) FROM producer_jobs WHERE state='queued' AND available_at<=?", (now,)).fetchone()[0],
            "active_exact_preparation": active_resources[EXACT_PREPARATION_SCOPE],
            "exact_preparation_waiter_pending": bool(_exact_preparation_waiter(db, now)),
            "exact_preparation_wait_reason": _exact_preparation_reason(db, now),
            "coordination_store_id": coordination_store_id(),
            "active_photo_groups": groups,
            "max_jobs": max_jobs(), "max_photo_groups": max_photo_groups(),
            "max_ratio_workers": max_ratio_workers(), "database_circuit_open": circuit_open(db),
            "database_circuit_phase": circuit_phase,
            "database_circuit_until_epoch": float(circuit_row[0]) if circuit_row else None,
            "active_resource_slots": active_resources,
            "smv1_maintenance_active": smv1_maintenance_active(db),
            "smv1_recovery_pending": db.execute("SELECT COUNT(*) FROM smv1_pending_requests WHERE failures<8").fetchone()[0],
            "smv1_recovery_parked": db.execute("SELECT COUNT(*) FROM smv1_pending_requests WHERE failures>=8").fetchone()[0],
            "max_db_reads": max_db_reads(), "max_db_writes": max_db_writes(),
            "supabase_request_metrics": traffic,
            "runner_request_history": history,  # Last 30 min; runner REST only.
            "last_recovery": None,  # No durable recovery event ledger exists yet.
            "last_admission_decisions": None,  # Do not invent history.
        }


def next_parked_reconciliation_candidate() -> str | None:
    """One round-robin parked candidate per minute when runnable work is scarce.

    No canonical reads or job changes here. The existing admission predicate
    and one-shot transaction still own every recovery decision.
    """
    if not enabled() or recovery_read_only_active() or admission_paused():
        return None
    with _connect() as db:
        _transaction(db)
        now = time.time()
        if (recovery_read_only_active() or admission_paused()
                or db.execute("SELECT 1 FROM governor_control WHERE name='database'").fetchone()
                or smv1_maintenance_active(db) or _database_probe_active(db, now)
                or _exact_preparation_active(db, now) or _exact_preparation_waiter(db, now)):
            db.commit()
            return None
        # Match claim_next's runnable-time FIFO. A queued row in retry
        # backoff has no runnable work and must not starve the read-only
        # parked preflight. No lease, retry budget or dispatch rule changes.
        runnable = db.execute("SELECT 1 FROM producer_jobs WHERE state='queued' AND available_at<=? LIMIT 1", (now,)).fetchone()
        active = db.execute("SELECT COUNT(*) FROM producer_jobs WHERE state='running'").fetchone()[0]
        worker_active = db.execute("SELECT COUNT(*) FROM resource_leases WHERE scope='worker_heavy' AND lease_until>?", (now,)).fetchone()[0]
        if runnable or active + worker_active >= max_jobs() or _fanout_turn_pending(db, now):
            db.commit()
            return None
        state = db.execute("SELECT cursor,next_at FROM producer_parked_scan WHERE singleton=1").fetchone()
        if state and float(state[1]) > now:
            db.commit()
            return None
        cursor = state[0] if state else ""
        # Rotate even after a refusal; an ambiguous first record cannot
        # starve the remaining families. The durable cursor survives restart.
        row = db.execute("""SELECT request_id FROM producer_jobs
            WHERE state='paused' AND token IS NULL AND lease_until IS NULL
            AND consecutive_yields>=? ORDER BY request_id<=?, request_id LIMIT 1""",
            (MAX_CONSECUTIVE_YIELDS, cursor)).fetchone()
        request_id = str(row[0]) if row else ""
        db.execute("""INSERT INTO producer_parked_scan(singleton,cursor,next_at) VALUES(1,?,?)
            ON CONFLICT(singleton) DO UPDATE SET cursor=excluded.cursor,next_at=excluded.next_at""",
            (request_id or cursor, now+60))
        db.commit()
        return request_id if re.fullmatch(r"rec[A-Za-z0-9]{14}",request_id) else None


def ensure_dispatcher(worker: Callable[[str, str], None],
                      reconcile_parked: Callable[[str], str] | None = None) -> None:
    global _dispatch_started
    if not enabled():
        return
    # Fail synchronously if the persistent coordination store is unavailable.
    # Never start a thread that logs storage errors every two seconds forever.
    with _connect() as db:
        db.execute("SELECT 1")
    # Deliberate staging mode: initialize durable store for diagnostics but
    # start NO background dispatcher until recovery mode is removed and the
    # service restarted. Even an old queue must not auto-resume during recovery.
    if admission_paused():
        return
    with _dispatch_lock:
        if _dispatch_started:
            return
        def _dispatch() -> None:
            parked_probe = None

            def _reconcile(candidate):
                try:
                    with resource_slot("parked_producer_scan", key="singleton", wait_seconds=0):
                        result = reconcile_parked(candidate)
                        logger.info("4632 parked producer admission result=%s", result)
                except AdmissionDeferred:
                    pass
                except Exception as exc:
                    logger.warning("4632 parked producer preflight unavailable class=%s", type(exc).__name__)

            while True:
                try:
                    # Probe after cooldown even when all real jobs are parked.
                    # The same durable lease excludes concurrent heavy admission.
                    run_idle_database_probe()
                    claim = claim_next()
                    if claim:
                        request_id, token = claim
                        threading.Thread(target=worker, args=(request_id, token), daemon=True,
                                         name=f"studio-governed-{request_id}").start()
                    elif reconcile_parked is not None and (parked_probe is None or not parked_probe.is_alive()):
                        candidate = next_parked_reconciliation_candidate()
                        if candidate:
                            # Do not block FIFO dispatch during canonical preflight.
                            # Single local thread plus cross-process resource lease.
                            parked_probe = threading.Thread(target=_reconcile, args=(candidate,),
                                daemon=True, name="studio-parked-admission-preflight")
                            parked_probe.start()
                except Exception:
                    logger.exception("workload dispatcher failed; retaining durable jobs")
                time.sleep(DISPATCH_INTERVAL)
        threading.Thread(target=_dispatch, daemon=True, name="studio-workload-dispatcher").start()
        _dispatch_started = True

