"""Read only the exact two Chicago idea/production leasing keys.

Never emit a lease token, change a DB row, acquire a lease, or start work.
"""
import json, os, sqlite3, sys, tempfile, time
from pathlib import Path

RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
TARGETS={2663:("recInsSQeg8uYfbb9","recuiNyoH2NoyH56h"),2664:("reclVjWmg8dEgeIl0","recdAmrBOcDDm8Z6k")}

def observe(db, now):
    db.row_factory=sqlite3.Row
    db.execute("PRAGMA query_only=ON")
    result={"observed_epoch_ms":round(now*1000),"ideas":[]}
    for candidate,(idea,request) in TARGETS.items():
        worker=db.execute("SELECT lease_until FROM resource_leases WHERE scope='worker_heavy' AND lease_key=?",(idea,)).fetchone()
        producer=db.execute("SELECT state,lease_until,available_at,consecutive_yields FROM producer_jobs WHERE request_id=?",(request,)).fetchone()
        result["ideas"].append({"candidate":candidate,"worker_lease_present":worker is not None,
            "worker_lease_expires_ms":round(worker[0]*1000) if worker and worker[0] else 0,
            "worker_lease_active":bool(worker and worker[0] and worker[0]>now),
            "producer_state":producer["state"] if producer else "absent",
            "producer_lease_expires_ms":round(producer["lease_until"]*1000) if producer and producer["lease_until"] else 0,
            "producer_yields":producer["consecutive_yields"] if producer else None})
    result["active_worker_leases"]=db.execute("SELECT count(*) FROM resource_leases WHERE scope='worker_heavy' AND lease_until>?",(now,)).fetchone()[0]
    result["active_python_producers"]=db.execute("SELECT count(*) FROM producer_jobs WHERE state='running' AND lease_until>?",(now,)).fetchone()[0]
    result["due_python_producers"]=db.execute("SELECT count(*) FROM producer_jobs WHERE state='queued' AND available_at<=?",(now,)).fetchone()[0]
    circuit=db.execute("SELECT until_at FROM governor_control WHERE name='database'").fetchone()
    result["db_circuit"]="closed" if not circuit else "open" if circuit[0]>now else "half_open"
    return result

def read(path):
    path=path.resolve(strict=True)
    if not path.is_file(): raise RuntimeError("governor_store_unavailable")
    with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        db.execute("BEGIN")
        result=observe(db,time.time())
        db.rollback()
        return result

def selftest():
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/"fixture.sqlite"
        with sqlite3.connect(path) as db:
            db.executescript("CREATE TABLE resource_leases(scope,lease_key,token,lease_until); CREATE TABLE producer_jobs(request_id,state,lease_until,available_at,consecutive_yields); CREATE TABLE governor_control(name,until_at);")
            now=time.time()
            db.execute("INSERT INTO resource_leases VALUES(?,?,?,?)",("worker_heavy",TARGETS[2663][0],"secret-fixture-token",now+60))
            db.execute("INSERT INTO producer_jobs VALUES(?,?,?,?,?)",(TARGETS[2664][1],"queued",None,now-60,2))
        proof=read(path)
        assert proof["ideas"][0]["worker_lease_active"] and proof["ideas"][0]["producer_state"]=="absent"
        assert not proof["ideas"][1]["worker_lease_active"] and proof["ideas"][1]["producer_state"]=="queued"
        assert proof["active_worker_leases"]==1 and proof["due_python_producers"]==1
        assert "secret-fixture-token" not in json.dumps(proof)
    print("IDEA_LEASE_SELFTEST=PASS")

def main():
    from dotenv import load_dotenv
    if not (RUNNER/".env").is_file(): raise RuntimeError("runner_env_missing")
    load_dotenv(RUNNER/".env",override=False)
    if os.getenv("SUPABASE_URL","").rstrip("/")!="https://vkwvscgisqsbuwagdvtb.supabase.co": raise RuntimeError("wrong_project")
    path=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    if not path.is_absolute():raise RuntimeError("invalid_governor_path")
    print("IDEA_LEASE="+json.dumps(read(path),separators=(",",":")),flush=True)

if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            print("IDEA_LEASE_BLOCKED="+type(exc).__name__,flush=True);sys.exit(1)
