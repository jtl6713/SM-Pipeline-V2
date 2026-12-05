"""Owner-authorized exact six clean Chicago photos; audited normal A3 API only.
No A4, publishing, direct DB writes, hold changes or blind retries.
Read-only ledger census distinguishes old Processing flags from actual attempts.
"""
import json
import os
from pathlib import Path
import re
import sqlite3
import time
from collections import Counter

import requests
from dotenv import load_dotenv

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
CHICAGO = "recT2rbKX3MF7cVFU"
TARGETS = {
    "rec3hFL1ZXeWqMnLr": ("Long Grove Illinois 02.JPG", "1y06SBoawM-GvOjmdRqQUOZKrJjM7fUSD"),
    "recfQhIoXBztOoguq": ("Long Grove Illinois 04.JPG", "1ikZJMNDp8mEyHYCCjJNscL0nDPhX4Qab"),
    "recdEG50pcTAcmqCs": ("Long Grove Illinois 05.JPG", "1RtMW-dLqORk-H_HGLyt-hMrCO10n9362"),
    "recM4gF5VW2nSkEXa": ("Long Grove Illinois 06.WEBP", "1nFJzv6N1pjOdQJ6GOPnsuvkwNB1IjIfI"),
    "recWfToNprd9MhyrS": ("Woodstock Illinois 04.JPG", "1vxhQl-hlPi0n_9RZ3RdBGRpe-A_HEUi8"),
    "rectoUpg6w1d4hdY9": ("Woodstock Illinois 08.JPG", "1zA-dDhTg3Fri9SJnoEM493QRGt8S1y3D"),
}
SELECT = "airtable_record_id,asset_name,google_drive_file_id,media_class,asset_role,asset_status,active,do_not_use,metadata"

def require(ok, code):
    if not ok:
        raise RuntimeError(code)

def evidence(kind, value):
    print("CLASSIFY3437_" + kind + "=" + json.dumps(value), flush=True)

def canonical(params):
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    res = requests.get(PROJECT + "/rest/v1/media_assets",
        headers={"apikey":key,"Authorization":"Bearer "+key},
        params={"select":SELECT, **params}, timeout=25, allow_redirects=False)
    require(res.status_code == 200, "canonical_read_failed")
    rows = res.json()
    require(isinstance(rows,list), "canonical_shape")
    return rows

def row_for(rid):
    rows = canonical({"airtable_record_id":"eq."+rid, "limit":2})
    require(len(rows)==1, "exact_asset_missing_or_duplicate")
    row = rows[0]
    m = row.get("metadata") or {}
    name, source = TARGETS[rid]
    require(row["asset_name"].lower()==name.lower() and m.get("intake_source_drive_id")==source
        and m.get("intake_batch_id")=="2026-11-29-22-AssetIntake"
        and row.get("active") is True and row.get("do_not_use") is False
        and row.get("media_class")=="Image" and row.get("asset_role")=="Raw Photo"
        and row.get("asset_status")=="Available" and m.get("drive_access_status")=="Public"
        and str(m.get("potential_match_notes") or "").startswith("QA-ASSET-THIRD-PARTY-OVERLAY: CLEAN")
        and m.get("content_profile_airtable_id") in (None,"",CHICAGO), "asset_identity_or_screening_changed")
    return row

def complete(row):
    m = row["metadata"]
    return (m.get("content_profile_airtable_id")==CHICAGO and
        m.get("classification_status")=="Classified" and
        m.get("classification_execution_state")=="completed" and
        bool(m.get("ai_tags") or m.get("search_keywords")) and
        row["google_drive_file_id"]!=m["intake_source_drive_id"])

def ledger_census():
    path = Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    require(path.is_absolute() and path.is_file(), "governor_db_missing")
    rows = canonical({"metadata->>classification_status":"in.(Processing,Needs Classification,Classification Error)", "limit":1000})
    require(len(rows)<1000,"audit_truncated")
    with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=5) as db:
        present=db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='a3_attempts'").fetchone()
        attempts={a:(p,pid,bool(receipt)) for a,p,pid,receipt in db.execute("SELECT asset_id,phase,owner_pid,receipt FROM a3_attempts")} if present else {}
    counts=Counter()
    for row in rows:
        m=row.get("metadata") or {}
        attempt=attempts.get(row["airtable_record_id"])
        status=m.get("classification_status")
        state=attempt[0] if attempt else "no_ledger"
        counts[(status,state)]+=1
    evidence("LEDGER", [{"status":s,"phase":p,"count":n} for (s,p),n in sorted(counts.items())])

def main():
    require((BASE/".env").is_file(), "runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    require(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15,allow_redirects=False)
    require(h.status_code==200,"health_http")
    health=h.json()
    require(health.get("ok") is True and health.get("a3_durable_attempts") is True
        and health.get("workload_governor_enabled") is True and health.get("recovery_read_only") is False
        and health.get("supabase_pipeline_writes") is True
        and (health.get("airtable_activity") or {}).get("any_activity") is False,"runner_gate_closed")
    evidence("HEALTH",{"durable":True,"normal_mode":True,"supabase_only":True})
    ledger_census()
    # Validate all six before admitting even the first one.
    for rid in TARGETS:
        row_for(rid)
    for rid in TARGETS:
        row=row_for(rid)
        if not complete(row):
            m=row["metadata"]
            require(m.get("classification_execution_state")!="review" and m.get("classification_status")!="Classification Error","prior_outcome_requires_review")
            # Never issue a second request if an earlier request is active.
            if m.get("classification_status")!="Processing":
                require(m.get("classification_status")=="Needs Classification","unexpected_classification_state")
                res=requests.post("http://127.0.0.1:3350/stages/a3",
                    headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},
                    json={"extra":{"record_ids":[rid],"background":True,"trigger_a4":False,"wait_for_next":False,"drain":False,"max_records":1}},
                    timeout=30,allow_redirects=False)
                require(res.status_code in (200,202),"admission_not_confirmed")
                payload=res.json()
                evidence("ADMISSION",{"asset":rid,"http":res.status_code,"status":payload.get("status")})
                require(payload.get("status") in ("ok","skipped","deferred"),"admission_rejected")
            for _ in range(40):
                row=row_for(rid)
                if complete(row):
                    break
                m=row["metadata"]
                require(m.get("classification_execution_state")!="review" and m.get("classification_status")!="Classification Error","classification_requires_review")
                time.sleep(3)
        require(complete(row),"terminal_receipt_missing")
        evidence("ASSET",{"id":rid,"assigned":True,"classified":True,"durable":True,"derivative_changed":True})
    ledger_census()
    evidence("PASS",{"classified":len(TARGETS),"no_hold_changes":True})

if __name__=="__main__":
    try:
        main()
    except Exception as e:
        evidence("ERROR",{"category":str(e) if isinstance(e,RuntimeError) and re.fullmatch(r"[a-z_]+",str(e)) else type(e).__name__})
        raise SystemExit(1)
