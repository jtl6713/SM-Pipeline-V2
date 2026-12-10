"""Exact read-only reconciliation of two named producer checkpoints and LA resume marker."""
import json
import sqlite3
from pathlib import Path

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
TARGETS = (
    ("Buckingham", "rec6z2XqfKNBebQty", "1c387494-0e9f-4a8f-81c6-a2c57b348a08", "cf8da04a-9fe7-4dd4-b16b-f939229075dd", "spj-d20c8c7bcecf", "render"),
    ("LA", "recI4VVjfuoQLk1tO", "ac943592-d4c9-4df4-8b58-0576a6ce46a3", "281ebc55-f695-4492-a1b6-9477ae90d5d2", "spj-3ca53bcaeaaf", "stamp"),
)

def need(ok, reason):
    if not ok:
        raise ValueError(reason)

def main():
    import requests
    from dotenv import dotenv_values
    conf = dotenv_values(ROOT / ".env")
    need(str(conf.get("SUPABASE_URL", "")).rstrip("/") == PROJECT, "wrong_project")
    key = conf.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    need(len(key) >= 32, "credentials_unavailable")
    headers = {"apikey": key, "Authorization": "Bearer " + key}

    def rows(table, **params):
        resp = requests.get(PROJECT + "/rest/v1/" + table, headers=headers, params=params, timeout=20, allow_redirects=False)
        need(resp.status_code == 200, "canonical_read_http_" + str(resp.status_code))
        data = resp.json()
        need(isinstance(data, list), "canonical_shape_failed")
        return data

    def observe(target):
        name, record, request_id, parent_id, job_id, step = target
        report = {"family": name, "request": record, "job": job_id, "observation": "unverified", "write_actions": 0}
        try:
            def parent():
                data = rows("production_requests", select="id,airtable_record_id,promoted_content_item_id,request_status,production_job,updated_at", id="eq." + request_id, limit=2)
                need(len(data) == 1, "parent_identity_failed")
                return data[0]

            def children():
                return rows("platform_outputs", select="id,output_number,content_item_id,render_status,output_status,review_status,publish_status,final_file_url,studio_preview_url,remotion_job_id,do_not_publish,auto_publish_enabled,publish_retry_eligible,updated_at,test_run_id", content_item_id="eq." + parent_id, order="output_number.asc", limit=8)

            before = parent()
            job = before["production_job"]
            need(before["airtable_record_id"] == record and before["promoted_content_item_id"] == parent_id and before["request_status"] == "Promoted" and job["job_id"] == job_id, "parent_identity_changed")
            outputs = children()
            need(len(outputs) == 6 and len({r["id"] for r in outputs}) == 6 and all(not r.get("test_run_id") for r in outputs), "destination_scope_changed")
            if name == "LA":
                need([r["output_number"] for r in outputs] == [11506,11507,11646,11647,11648,11649], "la_output_scope_changed")
            path = Path(str(conf.get("STUDIO_GOVERNOR_DB_PATH") or ""))
            need(path.is_absolute() and path.is_file(), "governor_path_unavailable")
            marker = ROOT / ".issue3094-la-2365-resume-v1"
            marker_before = marker.exists() if name == "LA" else None
            with sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=5) as db:
                db.execute("PRAGMA query_only=ON")
                q = db.execute("SELECT state,token IS NOT NULL,lease_until IS NOT NULL,consecutive_yields,resume_requested FROM producer_jobs WHERE request_id=?", (record,)).fetchall()
            need(len(q) <= 1, "duplicate_governor_identity")
            need(parent() == before and children() == outputs, "revision_changed")
            if name == "LA":
                need(marker.exists() == marker_before, "marker_changed")
            report.update(observation="verified", parent_step=job.get("step"), expected_step=step, parent_percent=job.get("percent"), parent_updated_at=before["updated_at"], governor_state=q[0][0] if q else "absent", token_present=bool(q[0][1]) if q else False, lease_present=bool(q[0][2]) if q else False, consecutive_yields=q[0][3] if q else None, resume_requested=bool(q[0][4]) if q else False, prior_resume_marker_present=marker_before, outputs=[{"number":r["output_number"],"render":r["render_status"],"review":r["review_status"],"publish":r["publish_status"],"final_present":bool(r["final_file_url"]),"preview_present":bool(r["studio_preview_url"]),"job_present":bool(r["remotion_job_id"]),"held":r["do_not_publish"],"auto_publish":r["auto_publish_enabled"],"retry":r["publish_retry_eligible"]} for r in outputs])
        except Exception as exc:
            report["reason"] = str(exc) if isinstance(exc, ValueError) and str(exc).replace("_", "").isalnum() else type(exc).__name__
        print("EXACT_RECOVERY_OBSERVATION=" + json.dumps(report), flush=True)

    for target in TARGETS:
        observe(target)

if __name__ == "__main__":
    main()
