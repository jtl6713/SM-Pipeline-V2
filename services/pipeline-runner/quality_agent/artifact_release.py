"""Bounded local QA reconciliation of exact managed renderer release receipts.

This is NOT a deletion adapter. The renderer's authenticated release endpoint
records intent only. The spool is durable across runner deployments (logs/ is
excluded), retries are claimed transactionally, and provider reads are fresh.
"""
from __future__ import annotations
import json,logging,os,re,sqlite3,threading,time,uuid
from pathlib import Path
from contextlib import closing

LOG=logging.getLogger("pipeline-runner.quality-artifact-release")
ROOT=Path(__file__).resolve().parents[1]/"logs"
DB=ROOT/"remotion-release-3498.sqlite3"
CANONICAL="https://vkwvscgisqsbuwagdvtb.supabase.co"
INTERVAL=900
LEASE=300
_started=False
_lock=threading.Lock()

def enabled():
    return os.name=="nt" and os.getenv("SUPABASE_URL","").rstrip("/")==CANONICAL and os.getenv("QA_RENDER_RELEASE_RECONCILE","1")=="1"

def valid(p):
    if not isinstance(p,dict):return False
    job=p.get("job_id")
    return (isinstance(job,str) and re.fullmatch(r"job-[A-Za-z0-9_-]+",job) is not None
        and re.fullmatch(r"managed-v1-"+re.escape(job)+r"-[a-f0-9]{32}\.mp4",str(p.get("filename") or "")) is not None
        and re.fullmatch(r"[A-Za-z0-9_-]{10,200}",str(p.get("drive_file_id") or "")) is not None
        and isinstance(p.get("output_id"),str) and bool(p["output_id"])
        and isinstance(p.get("preview_key"),str) and p["preview_key"].startswith("studio/previews/")
        and isinstance(p.get("final_url"),str) and p["final_url"].startswith("https://drive.google.com/")
        and re.fullmatch(r"[a-f0-9]{64}",str(p.get("sha256") or "")) is not None
        and re.fullmatch(r"[a-f0-9]{32}",str(p.get("drive_md5") or "")) is not None
        and type(p.get("size_bytes")) is int and p["size_bytes"]>0
        and p.get("canonical_readback") is True and p.get("drive_readback") is True)

def connection(path=DB):
    path.parent.mkdir(parents=True,exist_ok=True)
    db=sqlite3.connect(path,timeout=3)
    try:
        db.row_factory=sqlite3.Row
        db.execute("PRAGMA busy_timeout=3000")
        db.execute("CREATE TABLE IF NOT EXISTS releases(job TEXT PRIMARY KEY, payload TEXT NOT NULL, state TEXT NOT NULL, attempts INTEGER NOT NULL, next_at REAL NOT NULL, lease_until REAL NOT NULL, token TEXT, created REAL NOT NULL, updated REAL NOT NULL)")
        return db
    except BaseException:
        db.close()
        raise

def enqueue(p,path=DB,now=None):
    if not valid(p):raise ValueError("invalid_release_identity")
    now=time.time() if now is None else now
    raw=json.dumps(p,sort_keys=True,separators=(",",":"))
    with closing(connection(path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("INSERT OR IGNORE INTO releases VALUES(?,?,'pending',0,?,0,NULL,?,?)",(p["job_id"],raw,now,now,now))
        prior=db.execute("SELECT payload FROM releases WHERE job=?",(p["job_id"],)).fetchone()
        if prior["payload"]!=raw:raise RuntimeError("conflicting_release_identity")

def claim(path=DB,now=None):
    now=time.time() if now is None else now
    with closing(connection(path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        # Recover expired *record-only* receipts; never retry a physical delete.
        if db.execute("SELECT 1 FROM releases WHERE state='claimed' AND lease_until>? LIMIT 1",(now,)).fetchone():return None
        row=db.execute("SELECT * FROM releases WHERE (state='pending' AND next_at<=?) OR (state='claimed' AND lease_until<=?) ORDER BY created,job LIMIT 1",(now,now)).fetchone()
        if not row:return None
        token=uuid.uuid4().hex
        db.execute("UPDATE releases SET state='claimed',attempts=attempts+1,token=?,lease_until=?,updated=? WHERE job=?",(token,now+LEASE,now,row["job"]))
        return (row["job"],token,row["attempts"]+1,json.loads(row["payload"]))

def settle(job,token,attempts,state,path=DB,now=None):
    now=time.time() if now is None else now
    if state not in ("recorded","protected","pending"):raise ValueError("invalid_release_state")
    retry=now+min(21600,INTERVAL*2**min(max(attempts-1,0),5))
    with closing(connection(path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        n=db.execute("UPDATE releases SET state=?,next_at=?,lease_until=0,token=NULL,updated=? WHERE job=? AND state='claimed' AND token=? AND lease_until>?",(state,retry,now,job,token,now)).rowcount
        return n==1

def snapshot(path=DB):
    if not path.exists():return {"pending":0,"claimed":0,"recorded":0,"protected":0}
    with closing(connection(path)) as db, db:
        out={"pending":0,"claimed":0,"recorded":0,"protected":0}
        for row in db.execute("SELECT state,count(*) n FROM releases GROUP BY state"):
            if row["state"] in out:out[row["state"]]=row["n"]
        return out

def reconcile_once(verify,release,path=DB):
    item=claim(path)
    if item is None:return "idle"
    job,token,attempts,p=item
    state="pending"
    try:
        if not valid(p):state="protected"
        elif verify(p) is not True:state="protected"
        elif release(p) is True:state="recorded"
    except Exception:
        # Transport failures remain pending with bounded exponential backoff.
        pass
    return state if settle(job,token,attempts,state,path) else "claim_expired"

def production_tick():
    if not enabled() or not DB.exists():return
    if len(os.getenv("REMOTION_CLEANUP_TOKEN","").strip())<32:
        LOG.info("QA_ARTIFACT_RELEASE_3498 state=blocked_auth counts=%s deletion_authority=false",snapshot())
        return
    from studio_produce import workload_governor as governor
    try:
        with governor.resource_slot("qa_artifact_release", limit=1, wait_seconds=0):
            return _production_tick_admitted()
    except governor.AdmissionDeferred:
        # Do not claim a spool item while fenced.
        return


def _production_tick_admitted():
    # Fresh canonical readback; existing adapter is Supabase-only.
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from integrations.google_drive import GoogleDriveClient
    from render.fields import field_str
    from render.remotion_client import RemotionClient
    client=AirtableClient()
    def verify(p):
        row=client.get_record(PLATFORM_OUTPUTS_TABLE,p["output_id"])
        if not (field_str(row,"Remotion_Job_ID")==p["job_id"]
            and field_str(row,"Final_File_ID")==p["drive_file_id"]
            and field_str(row,"Final_File_URL")==p["final_url"]
            and field_str(row,"Studio_Preview_R2_Key")==p["preview_key"]
            and field_str(row,"Final_File_Storage_Status")=="Uploaded"):
            return False
        remote=GoogleDriveClient().get_file(p["drive_file_id"],fields="id,size,md5Checksum,sha256Checksum,trashed")
        return (remote.get("id")==p["drive_file_id"] and remote.get("trashed") is False
            and str(remote.get("size"))==str(p["size_bytes"])
            and remote.get("md5Checksum")==p["drive_md5"]
            and remote.get("sha256Checksum")==p["sha256"])
    def release(p):
        # Local renderer only. Never send a release credential to a dynamic URL.
        data={k:v for k,v in p.items() if k not in ("drive_md5","final_url")}
        return RemotionClient("http://127.0.0.1:3333").cleanup_job(p["job_id"],filename=p["filename"],release=data) is True
    state=reconcile_once(verify,release)
    LOG.info("QA_ARTIFACT_RELEASE_3498 state=%s counts=%s deletion_authority=false",state,snapshot())

def start_consumer():
    global _started
    if not enabled():return
    with _lock:
        if _started:return
        _started=True
    def worker():
        while True:
            try:production_tick()
            except Exception:LOG.warning("QA_ARTIFACT_RELEASE_3498 state=unavailable deletion_authority=false")
            time.sleep(INTERVAL)
    threading.Thread(target=worker,name="qa-artifact-release-3498",daemon=True).start()

