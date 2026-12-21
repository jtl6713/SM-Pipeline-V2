"""Read-only live producer/feed observation for the exact #4384 cohort."""
import json
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
TARGETS = {
    "2525": ("reciG2NBfiRAiV4d7", "85ca883a-ed62-496a-ad3c-2033d26d10e3"),
    "2526": ("recBx4R7H42lDvMoQ", "d0db48ff-d11d-4a7b-8d0d-27840601630f"),
    "2527": ("rectluIyPfiT9FQ5D", "e42f7d03-540c-4fe2-b8d5-49213623256d"),
    "2528": ("recLy6kNRWWTOLiAX", "36bcd4f6-8765-4f72-9551-949a394f9cc4"),
    "2529": ("recnUDY1iCTg29uWx", "54b23590-a1ed-477b-a04b-a3c47a091d74"),
    "2530": ("recI4wAJPlE3CACd3", "68bdbfb8-7461-44db-a3c3-285255d47872"),
    "2532": ("recGH905rPAuSx1hU", "7d831945-e171-48ea-90fa-04eb8829756c"),
}

def need(ok, reason):
    if not ok:
        raise ValueError(reason)

def main():
    import requests
    from dotenv import dotenv_values
    conf = dotenv_values(ROOT / ".env")
    need(str(conf.get("SUPABASE_URL", "")).rstrip("/") == PROJECT, "wrong_project")
    key = conf.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    secret = conf.get("PIPELINE_RUNNER_SHARED_SECRET") or ""
    need(len(key) >= 32 and bool(secret), "credentials_unavailable")
    headers = {"apikey": key, "Authorization": "Bearer " + key}
    path = Path(str(conf.get("STUDIO_GOVERNOR_DB_PATH") or ""))
    need(path.is_absolute() and path.is_file(), "governor_path_unavailable")
    port = int(conf.get("PORT") or 3350)
    need(1 <= port <= 65535, "runner_port_invalid")

    def rows(table, **params):
        response = requests.get(PROJECT + "/rest/v1/" + table, headers=headers,
                                params=params, timeout=15, allow_redirects=False)
        need(response.status_code == 200, "canonical_read_http_" + str(response.status_code))
        data = response.json()
        need(isinstance(data, list), "canonical_shape_failed")
        return data

    def local_health(url, extra=None):
        try:
            with requests.Session() as session:
                session.trust_env = False
                response = session.get(url, headers=extra or {}, timeout=6, allow_redirects=False)
            if response.status_code != 200:
                return {"ok": False, "http": response.status_code}
            data = response.json()
            return data if isinstance(data, dict) else {"ok": False}
        except Exception:
            return {"ok": False}

    ids = [x[1] for x in TARGETS.values()]
    records = [x[0] for x in TARGETS.values()]
    before = rows("production_requests", select="id,airtable_record_id,request_status,master_asset_status,output_plan_status,variant_status,production_job,promoted_content_item_id,updated_at", id="in.(" + ",".join(ids) + ")", limit=8)
    need(len(before) == 7 and {r["id"] for r in before} == set(ids), "request_scope_changed")
    for r in before:
        need((r["airtable_record_id"], r["id"]) in TARGETS.values(), "request_identity_changed")
    stamp = time.time()
    with sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=5) as db:
        db.execute("PRAGMA query_only=ON")
        local = db.execute("SELECT request_id,state,token IS NOT NULL,lease_until,available_at,consecutive_yields,resume_requested FROM producer_jobs WHERE request_id IN (?,?,?,?,?,?,?)", records).fetchall()
        counts = dict(db.execute("SELECT state,COUNT(*) FROM producer_jobs GROUP BY state").fetchall())
        resources = dict(db.execute("SELECT scope,COUNT(*) FROM resource_leases WHERE lease_until>? GROUP BY scope", (stamp,)).fetchall())
        circuit = db.execute("SELECT until_at FROM governor_control WHERE name='database'").fetchone()
    governor = local_health("http://127.0.0.1:" + str(port) + "/admin/workload", {"X-Pipeline-Secret": secret})
    renderer = local_health("http://127.0.0.1:3333/health")
    cap = renderer.get("remotionExecutionCapacity") or {}
    need(isinstance(cap, dict), "renderer_capacity_shape")
    after = rows("production_requests", select="id,airtable_record_id,request_status,master_asset_status,output_plan_status,variant_status,production_job,promoted_content_item_id,updated_at", id="in.(" + ",".join(ids) + ")", limit=8)
    need(len(after) == 7 and {r["id"] for r in after} == set(ids), "request_scope_changed")
    by_record = {r[0]: r for r in local}
    before_map = {r["id"]: r for r in before}
    report = {"observed_at": datetime.now(timezone.utc).isoformat(), "write_actions": 0,
        "governor_runtime": {k: governor.get(k) for k in ("ok","enabled","max_jobs","active_jobs","active_worker_heavy","queued_jobs","paused_jobs","database_circuit_phase","admission_paused","smv1_maintenance_active","max_db_reads","max_db_writes")},
        "governor_sqlite": {"counts": counts, "worker_heavy": resources.get("worker_heavy", 0),
            "circuit": "open" if circuit and circuit[0] > stamp else "half_open" if circuit else "closed"},
        "renderer": {"ok": renderer.get("ok"), "maximum": renderer.get("remotionMaxConcurrent"),
            "capacity": {k: cap.get(k) for k in ("version","enabled","configured","effective","reserved","available","exclusive")},
            "admission_closed": (renderer.get("admissionFence") or {}).get("admissionClosed")},
        "families": []}
    parents = [r["promoted_content_item_id"] for r in after if r.get("promoted_content_item_id")]
    outputs = rows("platform_outputs", select="output_number,content_item_id,render_status,review_status,publish_status,remotion_job_id,auto_publish_enabled,production_approved_at,published_at,final_file_url,studio_preview_url", content_item_id="in.(" + ",".join(parents) + ")", limit=43) if parents else []
    need(len(outputs) <= 42, "output_scope_changed")
    for n, (record, uid) in TARGETS.items():
        r = next(r for r in after if r["id"] == uid)
        job = r.get("production_job") or {}
        q = by_record.get(record)
        children = [o for o in outputs if o["content_item_id"] == r.get("promoted_content_item_id")]
        need(len(children) <= 6, "family_output_scope_changed")
        report["families"].append({"idea": n, "request": record, "job": job.get("job_id"),
            "step": job.get("step"), "job_updated": job.get("updated_at"), "plan": r["output_plan_status"],
            "variants": r["variant_status"], "changed_during_sample": before_map[uid] != r,
            "queue_state": q[1] if q else "absent", "token_present": bool(q[2]) if q else False,
            "lease_remaining_s": round(q[3] - stamp) if q and q[3] is not None else None,
            "available_in_s": round(q[4] - stamp) if q and q[4] is not None else None,
            "consecutive_yields": q[5] if q else None, "resume_requested": bool(q[6]) if q else False,
            "outputs": [{"number": o["output_number"], "render": o["render_status"], "review": o["review_status"],
                "job": o["remotion_job_id"], "final_present": bool(o["final_file_url"]),
                "preview_present": bool(o["studio_preview_url"]), "publish": o["publish_status"],
                "auto_publish": o["auto_publish_enabled"], "approved": bool(o["production_approved_at"]),
                "published": bool(o["published_at"])} for o in children]})
    print("PRODUCER_FEED_OBSERVATION=" + json.dumps(report), flush=True)
    need(governor.get("ok") is True and renderer.get("ok") is True, "runtime_health_unverified")

if __name__ == "__main__":
    main()
