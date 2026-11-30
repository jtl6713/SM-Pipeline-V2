"""Exact issue 3462 recovery: commit three existing visual receipts, zero AI calls."""
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import re
import requests
from dotenv import load_dotenv

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
TARGETS = {
    "recDTJlIqJ70uiNKh": ("Chicago River 11", "1GHuaX5xYgMAT4eLlYc_l07ZSvK7AsMew", 6034416, "recT2rbKX3MF7cVFU"),
    "recEaYEwG1EGgLAmm": ("Chicago Speakeasy 2", "1DjdYFfocTjTjvJa6jitRfS3AOZYUzVh2", 4078373, "recT2rbKX3MF7cVFU"),
    "recj9w1yA9JBHpHbC": ("Garment District 9", "1rgDU9by_4tNyy0A5Qw1CWEKJLafY2LkI", 5393684, "recgtK8Z7eNADNtVy"),
}
DESCRIPTIVE = (
    "Topic", "Subtopic", "Location", "Orientation", "Aspect_Ratio",
    "Visible_Subjects", "Mood", "Weather", "Season", "Time_Of_Day", "Shot_Type",
    "Movement", "AI_Tags", "Search_Keywords", "Asset_Description", "Quality_Score",
    "Usefulness_Score", "Metadata_Used", "Frame_Images_Used", "Frames_Analyzed_Count",
    "Evidence_From_Metadata", "Evidence_From_Frames", "Visual_Details_Not_In_Metadata",
)
REASONS = {"legacy_attempt_outcome_unverified", "provider_timeout_outcome_unverified", "canonical_commit_unverified"}
SELECT = "id,airtable_record_id,asset_name,google_drive_file_id,mime_type,file_size_bytes,media_class,asset_role,asset_status,active,do_not_use,metadata"

def require(ok, category):
    if not ok:
        raise RuntimeError(category)

def emit(kind, data):
    print("A3COMMIT3462_" + kind + "=" + json.dumps(data), flush=True)

def rest(method, headers, params, body=None):
    res = requests.request(method, PROJECT + "/rest/v1/media_assets", headers=headers,
        params=params, json=body, timeout=25, allow_redirects=False)
    require(res.status_code == 200, "canonical_request_failed_" + str(res.status_code))
    return res.json()

def get(headers, rid):
    rows = rest("GET", headers, {"select": SELECT, "airtable_record_id": "eq." + rid, "limit": 2})
    require(len(rows) == 1, "canonical_identity_not_unique")
    return rows[0]

def identity_guard(row, rid):
    name, source, size, profile = TARGETS[rid]
    m = row["metadata"]
    require((row["asset_name"], row["google_drive_file_id"], row["file_size_bytes"], m.get("content_profile_airtable_id")) == (name,source,size,profile)
            and row["mime_type"] == "image/jpeg" and row["media_class"] == "Image"
            and row["active"] is True and row["do_not_use"] is False and row["asset_status"] == "Available"
            and m.get("rights_status") in ("Owned","Licensed")
            and (m.get("classification_reconciliation_audit") or {}).get("reason") in REASONS
            and m.get("classification_recovery_attempt") == "fresh_visual_v1"
            and not any(word in str(m.get("potential_match_notes") or "").lower() for word in ("policy rejection","content policy","screening hold","overlay: hold","overlay: review")), "canonical_identity_or_hold_changed")
    return {hashlib.sha256(json.dumps([rid,p,name,source,"image/jpeg",s],sort_keys=True,default=str).encode()).hexdigest()
            for p in ([profile],profile) for s in (size,str(size))}

def expected(receipt):
    require(isinstance(receipt,dict) and set(receipt) <= set(DESCRIPTIVE) | {"Classification_Status","Classification_Recovery_Attempt"}
            and receipt.get("Classification_Status") == "Classified"
            and receipt.get("Classification_Recovery_Attempt") == "fresh_visual_v1"
            and receipt.get("Frame_Images_Used") is True and receipt.get("Frames_Analyzed_Count") == 1
            and all(isinstance(receipt.get(k),str) and receipt[k].strip() for k in ("AI_Tags","Search_Keywords","Asset_Description")), "receipt_incomplete")
    return {**{k.lower():receipt[k] for k in DESCRIPTIVE if k in receipt},
            "classification_status":"Classified","classification_execution_state":"completed"}

def main():
    require((BASE / ".env").is_file(),"runner_env_missing")
    load_dotenv(BASE / ".env", override=False)
    require(os.getenv("SUPABASE_URL","").rstrip("/") == PROJECT,"wrong_project")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers = {"apikey":key,"Authorization":"Bearer "+key,"Prefer":"return=representation"}
    path = Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    require(path.is_absolute() and path.is_file(),"governor_db_missing")
    with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=5) as db:
        records = {}
        for rid in TARGETS:
            row = get(headers,rid)
            fingerprints = identity_guard(row,rid)
            attempt = db.execute("SELECT fingerprint,owner_pid,phase,receipt FROM a3_attempts WHERE asset_id=?", (rid,)).fetchone()
            require(attempt and attempt[0] in fingerprints and attempt[1] == 0 and attempt[2] in ("receipt","completed") and attempt[3],"durable_receipt_not_confirmed")
            patch = expected(json.loads(attempt[3]))
            meta = row["metadata"]
            complete = all(meta.get(k) == v for k,v in patch.items())
            require(complete or (attempt[2] == "receipt" and meta.get("classification_status") == "Processing" and meta.get("classification_execution_state") == "active"),"unexpected_canonical_state")
            records[rid] = (row,patch,hashlib.sha256(attempt[3].encode()).hexdigest(),complete)
    # All three exact receipts validated before any metadata-only CAS.
    for rid,(row,patch,digest,complete) in records.items():
        if not complete:
            prior = row["metadata"]
            next_meta = {**prior,**patch,"classification_receipt_recovery_audit":{
                "issue":3462,"at":datetime.now(timezone.utc).isoformat(),"receipt_sha256":digest,"provider_recalled":False}}
            rows = rest("PATCH",headers,{"id":"eq."+row["id"],"airtable_record_id":"eq."+rid,
                "google_drive_file_id":"eq."+row["google_drive_file_id"],"active":"eq.true","do_not_use":"eq.false",
                "asset_status":"eq.Available","metadata":"eq."+json.dumps(prior,separators=(",",":"))},
                {"metadata":next_meta})
            if len(rows) != 1:
                # An independent normal receipt replay may have won the CAS.
                current = get(headers,rid)
                require(all(current["metadata"].get(k)==v for k,v in patch.items()),"metadata_cas_conflict")
        final = get(headers,rid)
        identity_guard(final,rid)
        require(all(final["metadata"].get(k)==v for k,v in patch.items()),"canonical_readback_failed")
        require(all(final[k]==row[k] for k in row if k!="metadata"),"non_metadata_changed")
        require(all(final["metadata"].get(k)==v for k,v in row["metadata"].items() if k not in patch and k!="classification_receipt_recovery_audit"),"unrelated_metadata_changed")
        emit("COMMITTED",{"id":rid,"visual":True,"provider_called":False,"receipt_preserved":True})
    emit("PASS",{"classified":len(TARGETS),"provider_calls":0,"source_changes":0})

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        category = str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_0-9]+",str(exc)) else type(exc).__name__
        emit("ERROR",{"category":category})
        raise SystemExit(1)
