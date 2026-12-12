"""Read-only queue diagnostics for the two exact #4522 requests."""
import json, sqlite3, time
from pathlib import Path
from dotenv import dotenv_values
import requests

ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
conf=dotenv_values(ROOT/".env")
path=Path(str(conf.get("STUDIO_GOVERNOR_DB_PATH") or ""))
assert path.is_absolute() and path.is_file(), "governor path unavailable"
targets={11793:"recUnP9FmzQoYQfVK",11811:"recvKu5Atft7gLJlM"}
now=time.time()
with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=5) as db:
    db.execute("PRAGMA query_only=ON")
    counts=dict(db.execute("SELECT state,count(*) FROM producer_jobs GROUP BY state"))
    results=[]
    for number,rid in targets.items():
        row=db.execute("SELECT state,token IS NOT NULL,lease_until,available_at,consecutive_yields,resume_requested,enqueued_at FROM producer_jobs WHERE request_id=?",(rid,)).fetchone()
        results.append({"output":number,"state":row[0] if row else "absent","has_token":bool(row[1]) if row else False,"lease_remaining_seconds":round(row[2]-now) if row and row[2] is not None else None,"available_in_seconds":round(row[3]-now) if row else None,"yields":row[4] if row else None,"resume_requested":row[5] if row else None,"queue_age_seconds":round(now-row[6]) if row else None})
    controls=[{"name":name,"remaining_seconds":round(until-now)} for name,until in db.execute("SELECT name,until_at FROM governor_control") if until is not None]
    resources=dict(db.execute("SELECT scope,count(*) FROM resource_leases WHERE lease_until>? GROUP BY scope",(now,)))
print("MIAMI4522_DIAGNOSTIC="+json.dumps({"counts":counts,"targets":results,"controls":controls,"resources":resources}),flush=True)
