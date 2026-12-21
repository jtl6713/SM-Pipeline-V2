"""Read-only diagnosis of the exact Wabash partial-fanout admission fence."""
import json
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
REQUEST = "recYRODQWRRkZYjHG"
IDEA = "recrCk1TIg055cLtt"

def main():
    import requests
    from dotenv import dotenv_values
    conf = dotenv_values(ROOT / ".env")
    if str(conf.get("SUPABASE_URL", "")).rstrip("/") != PROJECT:
        raise RuntimeError("project_mismatch")
    key = conf.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    secret = conf.get("PIPELINE_RUNNER_SHARED_SECRET") or ""
    path = Path(str(conf.get("STUDIO_GOVERNOR_DB_PATH") or ""))
    if not key or not secret or not path.is_absolute() or not path.is_file():
        raise RuntimeError("protected_configuration_unavailable")
    with requests.Session() as session:
        session.trust_env = False
        response = session.get(PROJECT + "/rest/v1/production_requests", headers={"apikey": key, "Authorization": "Bearer " + key},
            params={"airtable_record_id": "eq." + REQUEST, "select": "airtable_record_id,request_status,production_job,publish_status,promoted_content_item_id", "limit": 2}, timeout=15, allow_redirects=False)
        response.raise_for_status()
        records = response.json()
        if not isinstance(records, list) or len(records) != 1 or records[0].get("airtable_record_id") != REQUEST:
            raise RuntimeError("request_identity_unverified")
        port = int(conf.get("PORT") or 3350)
        if not 1 <= port <= 65535:
            raise RuntimeError("invalid_runner_port")
        response = session.get("http://127.0.0.1:" + str(port) + "/admin/workload", headers={"X-Pipeline-Secret": secret}, timeout=10, allow_redirects=False)
        response.raise_for_status()
        health = response.json()
    now = time.time()
    with sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=5) as db:
        db.execute("PRAGMA query_only=ON")
        job = db.execute("SELECT state,token IS NOT NULL,lease_until,available_at,consecutive_yields,resume_requested FROM producer_jobs WHERE request_id=?", (REQUEST,)).fetchone()
        counts = dict(db.execute("SELECT state,COUNT(*) FROM producer_jobs GROUP BY state").fetchall())
        scopes = dict(db.execute("SELECT scope,COUNT(*) FROM resource_leases WHERE lease_until>? GROUP BY scope", (now,)).fetchall())
        fanout = db.execute("SELECT lease_until FROM resource_leases WHERE scope=? AND lease_key=? AND lease_until>?", ("worker_fanout_turn", "singleton", now)).fetchone()
        worker = db.execute("SELECT lease_until FROM resource_leases WHERE scope=? AND lease_key=? AND lease_until>?", ("worker_heavy", IDEA, now)).fetchone()
        circuit = db.execute("SELECT until_at FROM governor_control WHERE name='database'").fetchone()
    bag = records[0].get("publish_status") or {}
    report = {"observed_at": datetime.now(timezone.utc).isoformat(), "request": REQUEST, "write_actions": 0,
        "request_status": records[0].get("request_status"), "job_id": (records[0].get("production_job") or {}).get("job_id"),
        "last_admission_error": bag.get("Studio_Approval_Recovery_Error"), "last_attempt": bag.get("Studio_Approval_Recovery_Last_Attempt_At"),
        "governor": {k: health.get(k) for k in ("ok", "enabled", "max_jobs", "active_jobs", "active_worker_heavy", "queued_jobs", "paused_jobs", "database_circuit_phase", "admission_paused", "smv1_maintenance_active")},
        "sqlite": {"counts": counts, "active_scopes": scopes,
            "circuit": "open" if circuit and circuit[0] > now else "half_open" if circuit else "closed",
            "fanout_turn_remaining_s": round(fanout[0] - now) if fanout else None,
            "idea_worker_remaining_s": round(worker[0] - now) if worker else None,
            "request_queue": {"state": job[0], "owner_present": bool(job[1]), "lease_remaining_s": round(job[2] - now) if job[2] else None,
                "available_in_s": round(job[3] - now) if job[3] else None, "consecutive_yields": job[4], "resume_requested": bool(job[5])} if job else None}}
    if health.get("ok") is not True:
        raise RuntimeError("governor_health_unavailable")
    print("WABASH_ADMISSION_DIAGNOSTIC=" + json.dumps(report), flush=True)

if __name__ == "__main__":
    main()
