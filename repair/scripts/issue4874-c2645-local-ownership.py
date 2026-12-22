"""Exact C2645 local queue owner evidence; no Supabase or provider reads."""
import json, os, sqlite3, sys, time, tempfile
from pathlib import Path
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
REQUEST="recNWDMB2dIIKChtH"
UUID="311b34ad-457f-4c72-be2a-b7792212a89c"
IDEA="recJq5yUAnn4zV3xz"
JOB="spj-054854ccfada"
def observe(db,now):
    db.execute("PRAGMA query_only=ON")
    def owner(key):
        row=db.execute("SELECT state,token IS NOT NULL,lease_until,consecutive_yields,resume_requested FROM producer_jobs WHERE request_id=?",(key,)).fetchone()
        return {"state":row[0] if row else "absent","owned":bool(row and row[1]),
                "lease_present":bool(row and row[2] is not None),"lease_active":bool(row and row[2] and float(row[2])>now),
                "yields":row[3] if row else None,"resume_requested":bool(row and row[4])}
    leases=db.execute("SELECT COUNT(*) FROM resource_leases WHERE lease_key IN (?,?,?) AND lease_until>?",(REQUEST,UUID,IDEA,now)).fetchone()[0]
    admission=db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(REQUEST,JOB)).fetchone()[0]
    return {"content":2645,"legacy_request":owner(REQUEST),"uuid_request":owner(UUID),"active_exact_resource_leases":leases,"prior_recovery_admissions":admission}
def read(p):
    p=p.resolve(strict=True)
    if not p.is_file():raise RuntimeError("db_missing")
    with sqlite3.connect(p.as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        db.execute("BEGIN")
        value=observe(db,time.time())
        db.rollback()
        return value
def selftest():
    with tempfile.TemporaryDirectory() as tmp:
        p=Path(tmp)/"fixture.sqlite"
        with sqlite3.connect(p) as db:
            db.executescript("CREATE TABLE producer_jobs(request_id text,state text,token text,lease_until real,consecutive_yields int,resume_requested int); CREATE TABLE resource_leases(lease_key text,lease_until real); CREATE TABLE producer_story_recovery_admissions(request_id text,job_id text);")
            db.execute("INSERT INTO producer_jobs VALUES(?,?,?,?,?,?)",(UUID,"running","secret",time.time()+100,1,1))
        v=read(p)
        assert v["legacy_request"]["state"]=="absent" and v["uuid_request"]["lease_active"]
        assert "secret" not in json.dumps(v)
    print("GOVERNOR_2645_SELFTEST=PASS")
def main():
    from dotenv import load_dotenv
    if not (RUNNER/".env").is_file():raise RuntimeError("runner_env_missing")
    load_dotenv(RUNNER/".env",override=False)
    if os.getenv("SUPABASE_URL","").rstrip("/")!="https://vkwvscgisqsbuwagdvtb.supabase.co":raise RuntimeError("wrong_project")
    path=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    if not path.is_absolute():raise RuntimeError("invalid_database_path")
    print("GOVERNOR_2645="+json.dumps(read(path),separators=(",",":")),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            print("GOVERNOR_2645_BLOCKED="+type(exc).__name__,flush=True);sys.exit(1)
