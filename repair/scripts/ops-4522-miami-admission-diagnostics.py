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
    running=[{"request_id":rid,"lease_remaining_seconds":round(lease-now) if lease is not None else None,"queue_age_seconds":round(now-enqueued),"yields":yields} for rid,lease,enqueued,yields in db.execute("SELECT request_id,lease_until,enqueued_at,consecutive_yields FROM producer_jobs WHERE state='running'")]
project="https://vkwvscgisqsbuwagdvtb.supabase.co"
assert str(conf.get("SUPABASE_URL","")).rstrip("/")==project
key=conf.get("SUPABASE_SERVICE_ROLE_KEY")
assert key
for item in running:
    response=requests.get(project+"/rest/v1/production_requests",headers={"apikey":key,"Authorization":"Bearer "+key},params={"airtable_record_id":"eq."+item["request_id"],"select":"production_job,request_status,updated_at","limit":2},timeout=15,allow_redirects=False)
    if response.status_code==200 and len(response.json())==1:
        record=response.json()[0]; job=record.get("production_job") or {}
        item.update({"request_status":record.get("request_status"),"job_step":job.get("step"),"job_updated_at":job.get("updated_at"),"job_percent":job.get("percent")})
print("MIAMI4522_DIAGNOSTIC="+json.dumps({"counts":counts,"targets":results,"controls":controls,"resources":resources,"running":running}),flush=True)
