"""Read-only local governor lease and parked-scan evidence; no queue mutation."""
import json, os, sqlite3, sys, time, tempfile
from pathlib import Path
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
TARGETS={
  "recjhtrlC274jC7k5":2477,"recU4nBGtdQDgVc2P":2482,
  "recUeYnYIXND2T7uu":2461,"recdqBe6v5fzDwRJu":2464,
  "recXedpTCnqPb2tMv":2466,"recllkqdZ50HeQzPc":2476,
  "recHhSHLkOSAR09e4":2490,"recflfnkoXRzanrIc":2491,
  "recgEUFaGxwxHsRs4":2494,
  "recvKBITrNnmnU4YO":2505,
}
def observe(db,now):
    db.row_factory=sqlite3.Row
    db.execute("PRAGMA query_only=ON")
    rows=db.execute("""SELECT request_id,state,token IS NOT NULL AS owned,lease_until,
        enqueued_at,available_at,consecutive_yields,resume_requested
        FROM producer_jobs WHERE state IN ('running','queued','paused') LIMIT 1001""").fetchall()
    if len(rows)>1000:raise RuntimeError("bounded_queue_exceeded")
    scan=db.execute("SELECT cursor,next_at FROM producer_parked_scan WHERE singleton=1").fetchone()
    counts={}
    for row in rows:counts[row["state"]]=counts.get(row["state"],0)+1
    active=[]
    candidates=[]
    for r in rows:
        rid=r["request_id"]
        if not isinstance(rid,str) or not __import__("re").fullmatch(r"rec[A-Za-z0-9]{14}",rid):continue
        data={"request_id":rid,"state":r["state"],"owned":bool(r["owned"]),
            "lease_seconds_left":round(r["lease_until"]-now) if r["lease_until"] is not None else None,
            "age_seconds":round(now-r["enqueued_at"]),"yields":r["consecutive_yields"],
            "resume_requested":bool(r["resume_requested"])}
        if r["state"]=="running":active.append(data)
        if rid in TARGETS:
            admissions=db.execute("SELECT COUNT(*),MAX(admitted_at) FROM producer_story_recovery_admissions WHERE request_id=?",(rid,)).fetchone()
            candidates.append({**data,"content":TARGETS[rid],"admission_count":admissions[0],"last_admission_age_seconds":round(now-admissions[1]) if admissions[1] is not None else None})
    revision_table=db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='producer_source_revision_admissions'").fetchone()
    governors=db.execute("SELECT state,token IS NOT NULL,lease_until,consecutive_yields,available_at FROM producer_jobs WHERE request_id=?",("recvKBITrNnmnU4YO",)).fetchone()
    original=db.execute("SELECT count(*) FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",("recvKBITrNnmnU4YO","spj-bfa5227e219b")).fetchone()[0]
    revision=db.execute("SELECT count(*) FROM producer_source_revision_admissions WHERE request_id=? AND job_id=? AND revision=?",("recvKBITrNnmnU4YO","spj-bfa5227e219b","0c94468d18bdc905b3ff7b3949a334337e8f1aa54417c8a9d57f104d8f4d1eae")).fetchone()[0] if revision_table else None
    exact={"state":governors[0] if governors else "absent","owned":bool(governors and governors[1]),"lease_present":bool(governors and governors[2] is not None),"yields":governors[3] if governors else None,"available_in_seconds":round(governors[4]-now) if governors else None,"original_receipts":original,"revision_receipts":revision}
    return {"governors":exact,"counts":counts,"running":active,"target_families":sorted(candidates,key=lambda x:x["content"]),
            "scan_due_seconds":round(scan["next_at"]-now) if scan else None,
            "scan_cursor_is_target":scan["cursor"] in TARGETS if scan else None,
            "scan_row_present":bool(scan),
            "parked_scan_lease_active":bool(db.execute("SELECT 1 FROM resource_leases WHERE scope='parked_producer_scan' AND lease_until>? LIMIT 1",(now,)).fetchone())}
def read(path):
    path=path.resolve(strict=True)
    if not path.is_file():raise RuntimeError("database_unavailable")
    with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        db.execute("BEGIN")
        result=observe(db,time.time())
        db.rollback()
        return result
def selftest():
    with tempfile.TemporaryDirectory() as tmp:
        p=Path(tmp)/"fixture.sqlite"
        with sqlite3.connect(p) as db:
            db.executescript("""CREATE TABLE producer_jobs(request_id text,state text,token text,lease_until real,enqueued_at real,available_at real,consecutive_yields int,resume_requested int);
            CREATE TABLE producer_parked_scan(singleton int,cursor text,next_at real);
            CREATE TABLE producer_story_recovery_admissions(request_id text,job_id text,admitted_at real);
            CREATE TABLE resource_leases(scope text,lease_until real);""")
            now=time.time();rid=next(iter(TARGETS))
            db.execute("INSERT INTO producer_jobs VALUES(?,?,?,?,?,?,?,?)",(rid,"running","secret-test-token",now+100,now-200,now,8,1))
            db.execute("INSERT INTO producer_parked_scan VALUES(1,?,?)",(rid,now+60))
            db.execute("INSERT INTO producer_story_recovery_admissions VALUES(?,?,?)",(rid,"job-secret",now-100))
        result=read(p)
        assert result["governors"]=={"state":"absent","owned":False,"lease_present":False,"yields":None,"available_in_seconds":None,"original_receipts":0,"revision_receipts":None}
        assert result["counts"]=={"running":1} and result["running"][0]["owned"]
        assert result["target_families"][0]["admission_count"]==1 and result["scan_cursor_is_target"]
        assert "secret-test-token" not in json.dumps(result) and "job-secret" not in json.dumps(result)
    print("GOVERNOR_4632_SELFTEST=PASS")
def main():
    from dotenv import load_dotenv
    if not (RUNNER/".env").is_file():raise RuntimeError("runner_env_missing")
    load_dotenv(RUNNER/".env",override=False)
    if os.getenv("SUPABASE_URL","").rstrip("/")!="https://vkwvscgisqsbuwagdvtb.supabase.co":raise RuntimeError("wrong_project")
    p=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    if not p.is_absolute():raise RuntimeError("invalid_database_path")
    print("GOVERNOR_4632="+json.dumps(read(p),separators=(",",":")),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            print("GOVERNOR_4632_BLOCKED="+type(exc).__name__,flush=True);sys.exit(1)
