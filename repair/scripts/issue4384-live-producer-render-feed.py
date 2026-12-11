"""Read-only exact Chicago production feed and adaptive capacity observation."""
import json
import re
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
TARGETS = {
    "reciG2NBfiRAiV4d7": ("2525", "85ca883a-ed62-496a-ad3c-2033d26d10e3"),
    "recBx4R7H42lDvMoQ": ("2526", "d0db48ff-d11d-4a7b-8d0d-27840601630f"),
    "rectluIyPfiT9FQ5D": ("2527", "e42f7d03-540c-4fe2-b8d5-49213623256d"),
    "recLy6kNRWWTOLiAX": ("2528", "36bcd4f6-8765-4f72-9551-949a394f9cc4"),
    "recnUDY1iCTg29uWx": ("2529", "54b23590-a1ed-477b-a04b-a3c47a091d74"),
    "recI4wAJPlE3CACd3": ("2530", "68bdbfb8-7461-44db-a3c3-285255d47872"),
    "recGH905rPAuSx1hU": ("2532", "7d831945-e171-48ea-90fa-04eb8829756c"),
}

def need(ok, reason):
    if not ok:
        raise ValueError(reason)

def pick(row, keys):
    return {k: row.get(k) for k in keys.split()}

def main():
    import requests
    from dotenv import dotenv_values
    conf = dotenv_values(ROOT / ".env")
    need(str(conf.get("SUPABASE_URL", "")).rstrip("/") == PROJECT, "wrong_project")
    key = conf.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    secret = conf.get("PIPELINE_RUNNER_SHARED_SECRET") or ""
    credential = json.loads((ROOT / ".env.remotion-housekeeping").read_text())
    admission = credential.get("admission", "")
    need(len(key) >= 32 and len(secret) >= 24 and re.fullmatch(r"[a-f0-9]{64}", admission), "credentials_unavailable")
    headers = {"apikey": key, "Authorization": "Bearer " + key}
    dbpath = Path(str(conf.get("STUDIO_GOVERNOR_DB_PATH") or ""))
    need(dbpath.is_absolute() and dbpath.is_file(), "governor_path_unavailable")

    def get(url, *, headers=None, params=None, timeout=15):
        response = requests.get(url, headers=headers, params=params, timeout=timeout, allow_redirects=False)
        need(response.status_code == 200, "observation_http_" + str(response.status_code))
        return response.json()

    def rows(table, **params):
        data = get(PROJECT + "/rest/v1/" + table, headers=headers, params=params)
        need(isinstance(data, list), "canonical_shape_failed")
        return data

    def snapshot():
        started = datetime.now(timezone.utc).isoformat()
        reqs = rows("production_requests", select="id,airtable_record_id,promoted_content_item_id,request_status,master_asset_status,output_plan_status,variant_status,production_job,updated_at",
                    id="in.(" + ",".join(v[1] for v in TARGETS.values()) + ")", limit=8)
        need(len(reqs) == 7 and all(r["airtable_record_id"] in TARGETS and r["id"] == TARGETS[r["airtable_record_id"]][1] for r in reqs), "request_scope_changed")
        parents = {r["promoted_content_item_id"]: TARGETS[r["airtable_record_id"]][0] for r in reqs if r["promoted_content_item_id"]}
        outputs = rows("platform_outputs", select="id,content_item_id,output_number,format,render_status,review_status,publish_status,remotion_job_id,final_file_url,studio_preview_url,auto_publish_enabled,published_at,updated_at",
                       content_item_id="in.(" + ",".join(parents) + ")", order="output_number.asc", limit=43) if parents else []
        need(len(outputs) <= 42 and all(o["content_item_id"] in parents for o in outputs), "output_scope_changed")
        with sqlite3.connect(dbpath.as_uri() + "?mode=ro", uri=True, timeout=5) as db:
            db.execute("PRAGMA query_only=ON")
            local = db.execute("SELECT request_id,state,token IS NOT NULL,lease_until,available_at,consecutive_yields,resume_requested FROM producer_jobs WHERE request_id IN (" + ",".join("?" for _ in TARGETS) + ")", tuple(TARGETS)).fetchall()
        need(len(local) == len({q[0] for q in local}), "duplicate_governor_identity")
        jobs = {q[0]: dict(zip(("state","token_present","lease_until","available_at","consecutive_yields","resume_requested"), q[1:])) for q in local}
        runner = get("http://127.0.0.1:3350/admin/workload", headers={"X-Pipeline-Secret": secret})
        health = get("http://127.0.0.1:3333/health")
        cap = get("http://127.0.0.1:3333/internal/render-capacity", headers={"Authorization": "Bearer " + admission})
        need(runner.get("ok") is True and runner.get("enabled") is True and health.get("ok") is True and cap.get("ok") is True, "runtime_unverified")
        need(health.get("remotionMaxConcurrent") == 3 and cap.get("execution", {}).get("configured") == 3 and cap.get("execution", {}).get("enabled") is True, "adaptive_three_unverified")
        return {"schema":"studio.4384.feed-observation.1", "read_only":True,"write_actions":0,"started_at":started,
                "finished_at":datetime.now(timezone.utc).isoformat(),
                "producer":pick(runner,"max_jobs active_jobs queued_jobs paused_jobs active_worker_heavy worker_heavy_limit database_circuit_phase admission_paused smv1_maintenance_active active_resource_slots"),
                "renderer":pick(health,"remotionMaxConcurrent remotionActiveRenders remotionInFlightJobs remotionPreparingJobs remotionQueuedRenders"),
                "execution":pick(cap["execution"],"configured enabled reserved available exclusive reason"),
                "resource_sample":pick(cap.get("sample") or {},"sampledAtUtc logicalCpu cpuBusy freeMemory totalMemory freeDisk"),
                "recommendation":pick(cap.get("recommendation") or {},"configuredCap effectiveCap occupied available reason"),
                "requests":[{"idea":TARGETS[r["airtable_record_id"]][0],"request":r["airtable_record_id"],**pick(r,"request_status master_asset_status output_plan_status variant_status updated_at"),"job":pick(r.get("production_job") or {},"job_id step percent updated_at"),"queue":jobs.get(r["airtable_record_id"],{"state":"absent"})} for r in reqs],
                "outputs":[{"idea":parents[o["content_item_id"]],**pick(o,"output_number format render_status review_status publish_status remotion_job_id updated_at auto_publish_enabled published_at"),"final_present":bool(o["final_file_url"]),"preview_present":bool(o["studio_preview_url"])} for o in outputs]}

    for i in range(3):
        print("FEED_OBSERVATION=" + json.dumps(snapshot(), separators=(",",":")), flush=True)
        if i < 2:
            time.sleep(5)

if __name__ == "__main__":
    main()
