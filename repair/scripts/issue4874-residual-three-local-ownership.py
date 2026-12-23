"""One-time #4874: exact local ownership evidence for three unresolved requests.
Read-only SQLite, no Supabase/provider traffic, no enqueue, no lease manipulation.
Legacy and UUID request keys are checked; this is not an Idea-key lease census.
"""
import json
import os
import re
import sqlite3
import sys
import tempfile
import time
from pathlib import Path

RUNNER = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
SCOPE = (
    (2631, "recDJ8b2NKgdmICtS", "f7d26d23-97be-42d9-a93b-32291e327a30", "spj-7a8dad10fb77"),
    (2636, "recBwoWP680A5gUYg", "7a3f52cd-726f-45a8-abe6-ad339b1ad6ae", "spj-e62fe89e05da"),
    (2638, "recWJauEgnWyZeG5r", "60227231-3899-4a7d-a627-7be546f1a4cc", "spj-f7b5f4e21896"),
)


def owner(db, key, now):
    rows = db.execute(
        "SELECT state, token IS NOT NULL, lease_until, consecutive_yields, resume_requested "
        "FROM producer_jobs WHERE request_id=? LIMIT 2", (key,)
    ).fetchall()
    if len(rows) > 1:
        raise RuntimeError("nonunique_request_owner")
    if not rows:
        return {"state": "absent", "owned": False, "lease_present": False, "lease_active": False,
                "yields": None, "resume_requested": False}
    state, owned, until, yields, resume = rows[0]
    return {"state": state if isinstance(state, str) and re.fullmatch(r"[a-z_]{1,32}", state) else "unknown",
            "owned": bool(owned), "lease_present": until is not None,
            "lease_active": bool(until and float(until) > now),
            "yields": int(yields) if yields is not None else None, "resume_requested": bool(resume)}


def read(path, now=None):
    path = path.resolve(strict=True)
    if not path.is_file():
        raise RuntimeError("db_missing")
    now = time.time() if now is None else now
    with sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=3) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        proof = []
        for content, legacy, uuid, job in SCOPE:
            proof.append({
                "content": content,
                "legacy_request": owner(db, legacy, now),
                "uuid_request": owner(db, uuid, now),
                "active_request_key_resource_leases": db.execute(
                    "SELECT COUNT(*) FROM resource_leases WHERE lease_key IN (?,?) AND lease_until>?",
                    (legacy, uuid, now)).fetchone()[0],
                "prior_exact_story_recovery_admissions": db.execute(
                    "SELECT COUNT(*) FROM producer_story_recovery_admissions WHERE request_id IN (?,?) AND job_id=?",
                    (legacy, uuid, job)).fetchone()[0]
            })
        db.rollback()
    return {"scope": "three_exact_request_pairs_only", "supabase_calls": 0, "local_sqlite_reads": 12, "requests": proof}


def selftest():
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "fixture.sqlite"
        with sqlite3.connect(path) as db:
            db.executescript("CREATE TABLE producer_jobs(request_id TEXT PRIMARY KEY,state TEXT,token TEXT,lease_until REAL,consecutive_yields INTEGER,resume_requested INTEGER);"
                             "CREATE TABLE resource_leases(lease_key TEXT,lease_until REAL);"
                             "CREATE INDEX lease_key ON resource_leases(lease_key,lease_until);"
                             "CREATE TABLE producer_story_recovery_admissions(request_id TEXT,job_id TEXT);"
                             "CREATE INDEX admission_key ON producer_story_recovery_admissions(request_id,job_id);")
            db.execute("INSERT INTO producer_jobs VALUES(?,?,?,?,?,?)", (SCOPE[0][1],"running","secret-token",101,2,1))
            db.execute("INSERT INTO producer_jobs VALUES(?,?,?,?,?,?)", (SCOPE[1][2],"paused",None,None,0,0))
            db.execute("INSERT INTO producer_jobs VALUES(?,?,?,?,?,?)", ("foreign","running","foreign-secret",999,1,1))
            db.execute("INSERT INTO resource_leases VALUES(?,?)", (SCOPE[0][2],101))
            db.execute("INSERT INTO resource_leases VALUES(?,?)", (SCOPE[2][2],99))
            db.execute("INSERT INTO producer_story_recovery_admissions VALUES(?,?)", (SCOPE[2][1],SCOPE[2][3]))
        before = path.read_bytes()
        proof = read(path,100)
        a,b,c = proof["requests"]
        assert [x["content"] for x in proof["requests"]] == [2631,2636,2638]
        assert a["legacy_request"]["lease_active"] and a["active_request_key_resource_leases"] == 1
        assert b["uuid_request"]["state"] == "paused" and not b["uuid_request"]["owned"]
        assert c["legacy_request"]["state"] == "absent" and c["active_request_key_resource_leases"] == 0
        assert c["prior_exact_story_recovery_admissions"] == 1
        assert "secret" not in json.dumps(proof) and path.read_bytes() == before
        assert proof["supabase_calls"] == 0 and proof["local_sqlite_reads"] == 12
    print("RESIDUAL_4874_SELFTEST=PASS")


def main():
    from dotenv import load_dotenv
    if not (RUNNER / ".env").is_file():
        raise RuntimeError("runner_env_missing")
    load_dotenv(RUNNER / ".env", override=False)
    if os.getenv("SUPABASE_URL", "").rstrip("/") != "https://vkwvscgisqsbuwagdvtb.supabase.co":
        raise RuntimeError("wrong_project")
    path = Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    if not path.is_absolute():
        raise RuntimeError("invalid_database_path")
    print("RESIDUAL_4874=" + json.dumps(read(path), separators=(",",":")), flush=True)


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        selftest()
    else:
        try:
            main()
        except Exception as exc:
            print("RESIDUAL_4874_BLOCKED=" + type(exc).__name__, flush=True)
            sys.exit(1)
