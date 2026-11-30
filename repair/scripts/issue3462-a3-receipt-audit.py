"""Read-only exact A3 ledger evidence for issue 3462. No paid calls or writes."""
import json
import os
from pathlib import Path
import sqlite3
import requests
import hashlib

from dotenv import load_dotenv

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
IDS = (
    "recDTJlIqJ70uiNKh", "recEaYEwG1EGgLAmm", "recj9w1yA9JBHpHbC",
    "rec0BFVvmdJvMkGVk", "rec1HiWDlTlgLwHC5", "rec1vBebDFCZOyo9g",
    "rec3pjs7W61d98sJK", "rec4VsR9DHKnJioUI", "recLR0WTa8dwgWj7s",
    "recqkz326emWEJEFu", "recTAloGG8UoOK7xo", "rectV8GEI98zzoXdk",
    "recUndjKN4gM5aKYR", "recZzxTA8HyIVMMs3",
)

def emit(kind, data):
    print("A3AUDIT3462_" + kind + "=" + json.dumps(data), flush=True)

def main():
    if not (BASE / ".env").is_file():
        raise RuntimeError("runner_env_missing")
    load_dotenv(BASE / ".env", override=False)
    if os.getenv("SUPABASE_URL", "").rstrip("/") != "https://vkwvscgisqsbuwagdvtb.supabase.co":
        raise RuntimeError("wrong_project")
    # Use the same minimal requests/dotenv runtime as the successful #3437 census.
    # Do not import the runner service dependency graph in the Ops shell Python.
    path = Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    if not path.is_absolute() or not path.is_file():
        raise RuntimeError("governor_db_missing")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    response = requests.get(os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/media_assets",
        headers={"apikey": key, "Authorization": "Bearer " + key},
        params={"select": "airtable_record_id,asset_name,google_drive_file_id,mime_type,file_size_bytes,metadata",
                "airtable_record_id": "in.(" + ",".join(IDS) + ")"}, timeout=25, allow_redirects=False)
    if response.status_code != 200:
        raise RuntimeError("canonical_read_failed")
    assets = {row["airtable_record_id"]: row for row in response.json()}
    if len(assets) != len(IDS):
        raise RuntimeError("canonical_scope_incomplete")
    with sqlite3.connect(path.as_uri()+"?mode=ro", uri=True, timeout=5) as db:
        attempts = {}
        for rid in IDS:
            row = db.execute("SELECT fingerprint,owner_pid,phase,updated_at,receipt FROM a3_attempts WHERE asset_id=?", (rid,)).fetchone()
            attempts[rid] = row
    for rid in IDS:
        rec = assets[rid]
        fields = rec.get("metadata") or {}
        profile = fields.get("content_profile_airtable_id")
        fingerprint_options = {hashlib.sha256(json.dumps([rid, p, rec.get("asset_name"), rec.get("google_drive_file_id"), rec.get("mime_type"), size], sort_keys=True, default=str).encode()).hexdigest() for p in ([profile], profile) if profile for size in (rec.get("file_size_bytes"), str(rec.get("file_size_bytes") or ""))} if profile else set()
        row = attempts[rid]
        receipt = json.loads(row[4]) if row and row[4] else {}
        emit("ROW", {
            "id": rid,
            "status": fields.get("classification_status"),
            "state": fields.get("classification_execution_state"),
            "marker": fields.get("classification_recovery_attempt"),
            "ledger_phase": row[2] if row else "missing",
            "owner_pid": row[1] if row else None,
            "identity_matches_candidate_shape": row[0] in fingerprint_options if row and fingerprint_options else None,
            "receipt_present": bool(receipt),
            "receipt_has_visual": receipt.get("Frame_Images_Used") is True,
            "receipt_has_description": bool(receipt.get("Asset_Description")),
            "receipt_has_tags": bool(receipt.get("AI_Tags")),
            "receipt_has_keywords": bool(receipt.get("Search_Keywords")),
        })
    emit("PASS", {"read_only": True, "rows": len(IDS)})

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        import re
        category = str(exc) if isinstance(exc, RuntimeError) and re.fullmatch(r"[a-z_]+", str(exc)) else type(exc).__name__
        emit("ERROR", {"category": category})
        raise SystemExit(1)
