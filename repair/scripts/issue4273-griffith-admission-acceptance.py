"""Protected exact Griffith Story admission proof; no direct business writes."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
import sys
import time

import requests
from dotenv import load_dotenv

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL = "http://127.0.0.1:3350"
VERSION = "2026-12-07-parked-story-admission-4273"
REQUEST = "d37e3c40-001d-4ebb-b9dc-fbfd67341794"
REQUEST_KEY = "recfbJmLJqm1xvK95"
PARENT = "15cf463e-8958-4bbe-9be6-51a1bef5a80e"
PROFILE = "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
JOB = "spj-85194eab1903"
SOURCE = "Griffith Observatory, Griffith Park, Los Angeles, California, USA"
MISSING = "Studio Story narration integrity guard: Story needs a complete concise narration sentence"
TARGETS = {
    11450: ("rectBRLlkmxDkFj3c", "Instagram", "2026-12-08T16:50:00+00:00"),
    11451: ("recqhGzajTJynqu1p", "Facebook", "2027-01-03T11:41:00+00:00"),
}


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def timestamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def main():
    require((BASE / ".env").is_file(), "runner_environment_missing")
    load_dotenv(BASE / ".env", override=False)
    require(os.environ.get("SUPABASE_URL", "").rstrip("/") == PROJECT, "wrong_project")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb = {"apikey": key, "Authorization": "Bearer " + key}
    rh = {"X-Pipeline-Secret": os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}

    def get(url, **kwargs):
        response = requests.get(url, timeout=25, **kwargs)
        response.raise_for_status()
        return response.json()

    def rows(table, **params):
        value = get(PROJECT + "/rest/v1/" + table, headers=sb, params={"select": "*", **params})
        require(isinstance(value, list), "canonical_read_unverified")
        return value

    def one(table, ident):
        result = rows(table, id="eq." + ident, limit=2)
        require(len(result) == 1, "canonical_identity_not_unique")
        return result[0]

    def snapshot():
        req = one("production_requests", REQUEST)
        parent = one("content_items", PARENT)
        outputs = rows("platform_outputs", content_item_id="eq." + PARENT, limit=7)
        require(req.get("airtable_record_id") == REQUEST_KEY
                and req.get("request_status") == "Promoted"
                and req.get("production_job", {}).get("job_id") == JOB
                and parent.get("content_number") == 2355
                and parent.get("production_request_id") == REQUEST
                and parent.get("content_profile_id") == PROFILE
                and parent.get("extras", {}).get("Voiceover_Script") == SOURCE
                and len(outputs) == 6
                and {r["output_number"] for r in outputs} == set(range(11446, 11452))
                and all(r.get("content_profile_id") == PROFILE for r in outputs),
                "cohort_identity_changed")
        by_id = {r["output_number"]: r for r in outputs}
        for n, (key, platform, reservation) in TARGETS.items():
            row = by_id[n]
            require(row.get("airtable_record_id") == key
                    and row.get("platform") == platform
                    and row.get("platform_output_type") == platform + " Story"
                    and row.get("output_title") == SOURCE
                    and timestamp(row["scheduled_post_date"]) == timestamp(reservation),
                    "story_identity_or_reservation_changed")
        for n in range(11446, 11450):
            row = by_id[n]
            require(row.get("render_status") == "Rendered"
                    and row.get("output_status") in ("Ready for Review", "Approved for Publishing", "Published")
                    and row.get("remotion_job_id") and row.get("final_file_url") and row.get("studio_preview_url"),
                    "protected_sibling_not_complete")
        require(by_id[11447].get("output_status") == "Published", "published_sibling_changed")
        return req, parent, by_id

    def health():
        h = get(LOCAL + "/health")
        require(h.get("ok") is True and h.get("version") == VERSION
                and h.get("studio_write_source") == "supabase"
                and h.get("supabase_pipeline_writes") is True
                and h.get("workload_governor_enabled") is True
                and h.get("recovery_read_only") is False
                and h.get("airtable_activity", {}).get("any_activity") is False,
                "runner_release_or_authority_unverified")
        w = get(LOCAL + "/admin/workload", headers=rh)
        require(w.get("ok") is True and w.get("enabled") is True
                and w.get("database_circuit_phase") == "closed"
                and w.get("admission_paused") is False
                and w.get("smv1_maintenance_active") is False, "governor_unavailable")

    def admission():
        db = Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
        require(db.is_absolute() and db.is_file(), "governor_db_missing")
        with sqlite3.connect(db.resolve().as_uri() + "?mode=ro", uri=True, timeout=3) as conn:
            conn.execute("PRAGMA query_only=ON")
            q = conn.execute("SELECT state FROM producer_jobs WHERE request_id=?", (REQUEST_KEY,)).fetchone()
            exists = conn.execute("""SELECT 1 FROM producer_story_recovery_admissions
                WHERE request_id=? AND job_id=?""", (REQUEST_KEY, JOB)).fetchone()
        return (q[0] if q else "absent", bool(exists))

    def blocked(row):
        return (row.get("render_status") == "Blocked"
                and (row.get("error_messages") or {}).get("Remotion_Error_Message") == MISSING)

    def fence(row):
        bag = row.get("error_messages") or {}
        manifest = row.get("selected_assets") or {}
        selected = manifest.get("selected_clips")
        clips = row.get("render_clip_list")
        require(blocked(row) and row.get("output_status") == "In Production"
                and row.get("review_status") in (None, "", "Pending Review")
                and row.get("publish_status") in (None, "", "Not Ready", "Ready to Publish")
                and row.get("do_not_publish") is False
                and row.get("auto_publish_enabled") in (None, False)
                and timestamp(row["scheduled_post_date"]) > datetime.now(timezone.utc)
                and not any(row.get(k) for k in (
                    "test_run_id", "remotion_job_id", "final_file_id", "final_file_url",
                    "studio_preview_url", "publish_asset_url", "production_approved_at",
                    "studio_scheduled_at", "published_at", "youtube_scheduled_publish_at",
                    "platform_post_url", "platform_publish_response", "platform_publish_response_text",
                    "publish_hold_reason", "publish_attempt_count", "studio_publish_dispatch_count"))
                and not any(bag.get(k) for k in (
                    "Studio_Story_Voiceover_Receipt_JSON", "Remotion_Status_URL",
                    "Platform_Post_ID", "Platform_Media_ID", "Manual_Published_URL",
                    "Publish_Started_At", "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At",
                    "Publish_Locked_At", "IG_Story_Container_ID", "IG_Story_Post_ID",
                    "Studio_Render_Review_Hold_Active", "Studio_Render_Review_Hold_ID",
                    "Studio_Review_Hold_ID", "Publish_Hold_Reason", "Replace_Transaction_ID"))
                and all(str(bag.get(k) or "") in ("", "0") for k in (
                    "Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))
                and row.get("render_total_frames") == 300
                and manifest.get("target_total_frames") == 300
                and isinstance(selected, list) and len(selected) == 1
                and selected[0].get("media_asset_record_id") == "rec0ZRyROW5ooKmfg"
                and selected[0].get("source_asset_id") == "578b04b2d4c64010aa"
                and isinstance(clips, list) and len(clips) == 1
                and clips[0].get("mediaAssetRecordId") == "rec0ZRyROW5ooKmfg"
                and clips[0].get("durationFrames") == 300, "story_precondition_changed")

    def preserve(before, current):
        req, parent, outputs = current
        require(parent.get("extras", {}).get("Voiceover_Script") == SOURCE, "parent_script_changed")
        require(all(outputs[n] == before[n] for n in range(11446,11450)),
                "protected_sibling_drift")

    health()
    req, parent, before = snapshot()
    first, previous_receipt = admission()
    print("GRIFFITH_ADMISSION_BEFORE=" + json.dumps({
        "queue_state": first, "receipt": previous_receipt,
        "stories": {n: before[n].get("render_status") for n in TARGETS}
    }), flush=True)
    outcome = "already_processing"
    if all(before[n].get("render_status") == "Rendered" and before[n].get("remotion_job_id")
           and before[n].get("final_file_url") and before[n].get("studio_preview_url") for n in TARGETS):
        outcome = "already_rendered"
    elif first in ("queued", "running"):
        # The ordinary owner already has it. No second admission.
        pass
    elif first in ("paused", "absent"):
        job = req["production_job"]
        require(job.get("step") == "render" and not job.get("error") and not job.get("paused"),
                "parent_not_eligible")
        for n in TARGETS:
            fence(before[n])
        require(snapshot() == (req, parent, before), "canonical_preflight_drift")
        require(admission() == (first, previous_receipt), "governor_preflight_drift")
        require(not previous_receipt, "recovery_admission_already_consumed")
        # Exercise the ordinary watchdog path, not explicit resume or SQL edits.
        answer = requests.post(LOCAL + "/jobs/studio-produce", headers=rh,
                               json={"production_request_record_id": REQUEST_KEY, "resume": False},
                               timeout=30)
        payload = answer.json()
        require(answer.status_code == 202 and payload.get("accepted") is True
                and payload.get("queued") is True
                and payload.get("production_request_record_id") == REQUEST_KEY,
                "ordinary_admission_rejected")
        if first == "paused":
            require(payload.get("recovery") == "corrected_story_rearmed" or admission()[1],
                    "parked_rearm_unverified")
            require(admission()[1], "durable_rearm_receipt_missing")
        outcome = "ordinary_admission_accepted"
    else:
        raise RuntimeError("unknown_governor_state")
    # Observe actual progression, but never equate a queue acknowledgement
    # with finished narration/render/Quality Agent acceptance.
    for _ in range(12):
        current = snapshot()
        preserve(before, current)
        states = {n: current[2][n].get("render_status") for n in TARGETS}
        queue, receipt = admission()
        if not all(blocked(current[2][n]) for n in TARGETS) or outcome == "already_rendered":
            break
        if queue == "paused":
            raise RuntimeError("producer_parked_without_story_progress")
        time.sleep(10)
    current = snapshot()
    preserve(before, current)
    queue, receipt = admission()
    require(queue in ("queued","running") or not all(blocked(current[2][n]) for n in TARGETS),
            "no_admitted_or_progressing_story_work")
    print("GRIFFITH_ADMISSION_PROOF=" + json.dumps({
        "outcome": outcome, "queue_before": first, "queue_after": queue,
        "durable_rearm_receipt": receipt, "protected_siblings_unchanged": True,
        "stories": {n: {"render_status": current[2][n].get("render_status"),
                        "has_job": bool(current[2][n].get("remotion_job_id")),
                        "has_preview": bool(current[2][n].get("studio_preview_url"))} for n in TARGETS}
    }), flush=True)


if __name__ == "__main__":
    try:
        main()
        print("GRIFFITH_ADMISSION_FAILURES=0", flush=True)
    except Exception as exc:
        reason = str(exc) if isinstance(exc, RuntimeError) and str(exc).replace("_","").isalnum() else type(exc).__name__
        print("GRIFFITH_ADMISSION_BLOCKER=" + reason, flush=True)
        print("GRIFFITH_ADMISSION_FAILURES=1", flush=True)
        sys.exit(1)
