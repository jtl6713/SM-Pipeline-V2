import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from private_scratch import PrivateScratch


def token():
    return uuid.uuid4().hex


def test_dry_run_never_creates_ledger_or_deletes(tmp_path):
    root = tmp_path / "owned"
    scratch = PrivateScratch(root)
    assert scratch.sweep()["eligible"] == []
    assert not root.exists()
    t = token()
    p = scratch.reserve(t)
    p.write_bytes(b"working copy")
    scratch.release(t, success=True)
    assert scratch.sweep()["eligible"] == [t]
    assert p.exists()


def test_exclusive_copy_cleanup_preserves_original_and_unknown(tmp_path):
    original = tmp_path / "original.mp4"
    original.write_bytes(b"source")
    scratch = PrivateScratch(tmp_path / "owned")
    t = token()
    p = scratch.reserve(t)
    p.write_bytes(original.read_bytes())
    unknown = p.parent / "unregistered.bin"
    unknown.write_bytes(b"unknown")
    scratch.release(t, success=True)
    result = scratch.sweep(dry_run=False)
    assert result["files"] == 1 and result["bytes"] == 6
    assert not p.exists()
    assert original.read_bytes() == b"source"
    assert unknown.read_bytes() == b"unknown"
    assert scratch.cleanup(t)["status"] == "already_deleted"


def test_failure_retention_and_crash_active_stay_protected(tmp_path):
    scratch = PrivateScratch(tmp_path / "owned")
    a, b = token(), token()
    active, failed = scratch.reserve(a), scratch.reserve(b)
    active.write_bytes(b"active")
    failed.write_bytes(b"failed")
    scratch.release(b, success=False)
    now = time.time()
    assert scratch.sweep(dry_run=False, now=now + 47*3600)["files"] == 0
    assert scratch.sweep(dry_run=False, now=now + 49*3600)["files"] == 1
    assert active.exists() and not failed.exists()
    assert scratch.cleanup(a, now=now + 1000*3600)["status"] == "blocked_active"


def test_changed_identity_fails_closed(tmp_path):
    scratch = PrivateScratch(tmp_path / "owned")
    t = token()
    p = scratch.reserve(t)
    p.write_bytes(b"old")
    scratch.release(t, success=True)
    p.write_bytes(b"replacement longer")
    assert scratch.cleanup(t)["status"] == "blocked_identity_changed"
    assert p.read_bytes() == b"replacement longer"
    assert scratch.report()["counts"] == {"review": 1}


def test_crash_after_unlink_is_reconciled_without_double_count(tmp_path):
    scratch = PrivateScratch(tmp_path / "owned")
    t = token()
    p = scratch.reserve(t)
    p.write_bytes(b"old")
    scratch.release(t, success=True)
    with scratch._db() as db:
        db.execute("UPDATE scratch SET state='intent' WHERE token=?", (t,))
    p.unlink()
    assert scratch.cleanup(t) == {"status": "absence_reconciled", "bytes": 0}
    assert scratch.cleanup(t)["status"] == "already_deleted"


def test_parallel_cleanup_only_one_physical_removal(tmp_path):
    scratch = PrivateScratch(tmp_path / "owned")
    t = token()
    p = scratch.reserve(t)
    p.write_bytes(b"copy")
    scratch.release(t, success=True)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: scratch.cleanup(t), range(2)))
    assert sum(r.get("bytes", 0) for r in results) == 4
    assert not p.exists()
    assert scratch.report()["counts"] == {"deleted": 1}


def test_unlink_failure_persists_intent_and_backs_off(tmp_path, monkeypatch):
    scratch = PrivateScratch(tmp_path / "owned")
    t = token()
    p = scratch.reserve(t)
    p.write_bytes(b"copy")
    scratch.release(t, success=True)
    from pathlib import Path
    original = Path.unlink
    def fail(path, *args, **kwargs):
        if path == p:
            raise PermissionError("fixture")
        return original(path, *args, **kwargs)
    monkeypatch.setattr(Path, "unlink", fail)
    now = time.time()
    assert scratch.cleanup(t, now=now)["status"] == "retry"
    assert scratch.cleanup(t, now=now+1)["status"] == "retained"
    assert p.exists()
    monkeypatch.setattr(Path, "unlink", original)
    assert scratch.cleanup(t, now=now+61)["status"] == "removed"
