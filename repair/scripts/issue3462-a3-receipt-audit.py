"""Read-only exact A3 ledger evidence for issue 3462. No paid calls or writes."""
import json
import os
from pathlib import Path
import sqlite3
import sys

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
    sys.path.insert(0, str(BASE))
    from a3.attempt_ledger import identity
    from airtable.client import AirtableClient
    from airtable.constants import MEDIA_ASSETS_TABLE
    from studio_produce import workload_governor as governor
    path = Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    if not path.is_absolute() or not path.is_file():
        raise RuntimeError("governor_db_missing")
    client = AirtableClient()
    with sqlite3.connect(path.as_uri()+"?mode=ro", uri=True, timeout=5) as db:
        attempts = {}
        for rid in IDS:
            row = db.execute("SELECT fingerprint,owner_pid,phase,updated_at,receipt FROM a3_attempts WHERE asset_id=?", (rid,)).fetchone()
            attempts[rid] = row
    for rid in IDS:
        rec = client.get_record(MEDIA_ASSETS_TABLE, rid)
        fields = rec.get("fields") or {}
        row = attempts[rid]
        receipt = json.loads(row[4]) if row and row[4] else {}
        emit("ROW", {
            "id": rid,
            "status": fields.get("Classification_Status"),
            "state": fields.get("Classification_Execution_State"),
            "marker": fields.get("Classification_Recovery_Attempt"),
            "ledger_phase": row[2] if row else "missing",
            "owner_pid": row[1] if row else None,
            "owner_definitely_exited": governor._process_definitely_exited(row[1]) if row and row[1] else None,
            "identity_matches": row[0] == identity(rec) if row else None,
            "receipt_present": bool(receipt),
            "receipt_has_visual": receipt.get("Frame_Images_Used") is True,
            "receipt_has_description": bool(receipt.get("Asset_Description")),
            "receipt_has_tags": bool(receipt.get("AI_Tags")),
            "receipt_has_keywords": bool(receipt.get("Search_Keywords")),
        })
    emit("PASS", {"read_only": True, "rows": len(IDS)})

if __name__ == "__main__":
    main()
