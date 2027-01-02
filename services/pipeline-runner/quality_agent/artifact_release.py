"""Bounded local QA reconciliation of exact managed renderer release receipts.

This is NOT a deletion adapter. The renderer's authenticated release endpoint
records intent only. The spool is durable across runner deployments (logs/ is
excluded), retries are claimed transactionally, and provider reads are fresh.
"""
from __future__ import annotations
import hashlib,json,logging,os,re,sqlite3,threading,time,uuid
from pathlib import Path
from contextlib import closing

LOG=logging.getLogger("pipeline-runner.quality-artifact-release")
ROOT=Path(__file__).resolve().parents[1]/"logs"
DB=ROOT/"remotion-release-3498.sqlite3"
CANONICAL="https://vkwvscgisqsbuwagdvtb.supabase.co"
INTERVAL=300
RETRY_INTERVAL=900
BATCH_LIMIT=4
MANUAL_LIMIT=8
FAST_INTERVAL=120
MAX_OWNER_SCOPE=25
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
        and ((p.get("canonical_readback") is True and p.get("drive_readback") is True and "precommit" not in p)
             or (p.get("precommit") is True and p.get("canonical_readback") is False and p.get("drive_readback") is False)))

def confirmed_payload(p):
    """Normalize only after fresh canonical and provider verification.
    Staged identity is not evidence of commitment or release authority.
    """
    return {**{k:v for k,v in p.items() if k!="precommit"},
            "canonical_readback":True,"drive_readback":True}

def _native_preview_origin(p, receipt):
    """Persist only a native checksum/version already observed by R5.
    This is producer lineage, never a publication, dependency or deletion proof.
    """
    if receipt is None:
        return None
    if (not isinstance(receipt,dict) or receipt.get("schema")!="studio.r2-native-preview.1"
            or not re.fullmatch(r"[A-Za-z0-9_-]{1,200}",str(p.get("output_id") or ""))
            or p["output_id"]=="item4"
            or p.get("preview_key")!="studio/previews/"+p["output_id"]+"/jobs/"+p["job_id"]+".mp4"
            or receipt.get("key")!=p["preview_key"]
            or receipt.get("sha256")!=p["sha256"]
            or type(receipt.get("size_bytes")) is not int or receipt["size_bytes"]!=p["size_bytes"]
            or not isinstance(receipt.get("version"),str)
            or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,200}",receipt["version"])):
        raise ValueError("invalid_native_preview_origin")
    return json.dumps({k:receipt[k] for k in ("schema","key","version","sha256","size_bytes")},
                      sort_keys=True,separators=(",",":"))

def _previous_preview_job(p, key, url):
    # A supersession observation must come from the existing exact owner
    # precommit row, not an inventory, URL guess, or a shared Item4 object.
    if not isinstance(key,str) or len(key)>512 or not isinstance(url,str):
        return None
    if key==p["preview_key"] or url!="https://media.chicagoshining.com/"+key:
        return None
    prefix="studio/previews/"+p["output_id"]+"/jobs/"
    if not key.startswith(prefix) or p["output_id"]=="item4":
        return None
    job=key[len(prefix):-4] if key.endswith(".mp4") else ""
    if not re.fullmatch(r"job-[A-Za-z0-9_-]{1,180}",job) or job==p["job_id"]:
        return None
    return job

def _stage_preview_transition(db,p,native_origin,previous_key,previous_url,now):
    previous_job=_previous_preview_job(p,previous_key,previous_url)
    if previous_job is None or native_origin is None:
        return
    # One exact local primary-key join; no provider or application DB calls.
    # Native acknowledgement and immutable origin are provenance only, not
    # a claim that the old object's dependencies or publication are verified.
    old=db.execute("""SELECT r.payload,o.receipt,e.identity_sha256 AS origin_digest,
                       a.identity_sha256 AS ack_digest
                       FROM releases r JOIN release_preview_origin o ON o.job=r.job
                       JOIN release_enrollment_origin e ON e.job=r.job
                       JOIN release_native_ack a ON a.job=r.job
                       WHERE r.job=? AND r.state='recorded' AND e.origin='precommit_intent'""",
                   (previous_job,)).fetchone()
    reason="previous_native_lineage_missing"
    old_origin=None
    if old is not None:
        prior=json.loads(old["payload"])
        if (valid(prior) and "precommit" not in prior and prior["job_id"]==previous_job
                and prior["output_id"]==p["output_id"] and prior["preview_key"]==previous_key
                and hashlib.sha256(old["payload"].encode("utf-8")).hexdigest()==old["origin_digest"]==old["ack_digest"]):
            old_origin=json.loads(old["receipt"])
            if _native_preview_origin(prior,old_origin)!=old["receipt"]:
                raise RuntimeError("invalid_previous_preview_origin")
            reason=("awaiting_publication_dependency_proof"
                    if prior["sha256"]==p["sha256"] and prior["size_bytes"]==p["size_bytes"]
                    else "previous_preview_bytes_differ")
        else:
            reason="previous_native_lineage_mismatch"
    event={"schema":"studio.preview-transition.1","owner_id":p["output_id"],
           "previous_job_id":previous_job,"previous_key":previous_key,"previous_origin":old_origin,
           "replacement_job_id":p["job_id"],"replacement_origin":json.loads(native_origin),
           "retained_drive_file_id":p["drive_file_id"],"retained_drive_sha256":p["sha256"],
           "retained_drive_md5":p["drive_md5"],"retained_drive_size_bytes":p["size_bytes"],
           "reason":reason,"deletion_authority":False}
    raw=json.dumps(event,sort_keys=True,separators=(",",":"))
    db.execute("INSERT INTO release_preview_transition(job,event,event_sha256,created,confirmed_at) VALUES(?,?,?,?,NULL)",
               (p["job_id"],raw,hashlib.sha256(raw.encode("utf-8")).hexdigest(),now))

def stage_enrollment(p,path=DB,now=None,*,preview_receipt=None,previous_preview_key=None,previous_preview_url=None):
    """Durably enroll exact candidate before finalization, without proof flags."""
    if "precommit" in p or "canonical_readback" in p or "drive_readback" in p:
        raise ValueError("unexpected_enrollment_proof")
    return enqueue({**p,"precommit":True,"canonical_readback":False,"drive_readback":False},
            path,now,preview_receipt=preview_receipt,previous_preview_key=previous_preview_key,
            previous_preview_url=previous_preview_url)

def connection(path=DB):
    path.parent.mkdir(parents=True,exist_ok=True)
    db=sqlite3.connect(path,timeout=3)
    try:
        db.row_factory=sqlite3.Row
        db.execute("PRAGMA busy_timeout=3000")
        db.execute("CREATE TABLE IF NOT EXISTS releases(job TEXT PRIMARY KEY, payload TEXT NOT NULL, state TEXT NOT NULL, attempts INTEGER NOT NULL, next_at REAL NOT NULL, lease_until REAL NOT NULL, token TEXT, created REAL NOT NULL, updated REAL NOT NULL)")
        # Additive table in the existing spool; older runner versions ignore it.
        db.execute("CREATE TABLE IF NOT EXISTS release_outcomes(job TEXT PRIMARY KEY, reason TEXT NOT NULL, updated REAL NOT NULL)")
        # Insert-only provenance for NEW enrollments, never reconstructed from mutable outcomes.
        db.execute("CREATE TABLE IF NOT EXISTS release_enrollment_origin(job TEXT PRIMARY KEY, origin TEXT NOT NULL, identity_sha256 TEXT NOT NULL, created REAL NOT NULL)")
        # Immutable, optional provider lineage attached to the original native
        # enrollment. No historical reconstruction, queue or independent scanner.
        db.execute("CREATE TABLE IF NOT EXISTS release_preview_origin(job TEXT PRIMARY KEY, receipt TEXT NOT NULL, created REAL NOT NULL)")
        # Same native spool: first observed replacement transition and a
        # separate canonical/Drive confirmation timestamp. Never a release queue
        # or physical executor receipt. No reconstruction of old observations.
        db.execute("CREATE TABLE IF NOT EXISTS release_preview_transition(job TEXT PRIMARY KEY, event TEXT NOT NULL, event_sha256 TEXT NOT NULL, created REAL NOT NULL, confirmed_at REAL)")
        # Record-only acknowledgements from the in-process scheduled consumer.
        # Never infer these from a legacy row or treat them as physical deletion.
        db.execute("CREATE TABLE IF NOT EXISTS release_native_ack(job TEXT PRIMARY KEY, identity_sha256 TEXT NOT NULL, claimed_at REAL NOT NULL, recorded_at REAL NOT NULL, attempts INTEGER NOT NULL)")
        return db
    except BaseException:
        db.close()
        raise

def enqueue(p,path=DB,now=None,*,preview_receipt=None,previous_preview_key=None,previous_preview_url=None):
    if not valid(p):raise ValueError("invalid_release_identity")
    if preview_receipt is not None and p.get("precommit") is not True:
        raise ValueError("native_preview_requires_precommit")
    native_origin=_native_preview_origin(p,preview_receipt)
    now=time.time() if now is None else now
    raw=json.dumps(p,sort_keys=True,separators=(",",":"))
    with closing(connection(path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        inserted=db.execute("INSERT OR IGNORE INTO releases VALUES(?,?,'pending',0,?,0,NULL,?,?)",(p["job_id"],raw,now,now,now)).rowcount
        if inserted:
            db.execute("INSERT INTO release_outcomes(job,reason,updated) VALUES(?,?,?)",(p["job_id"],"enrolled_precommit" if p.get("precommit") else "enrolled_verified",now))
            # Normalizing the immutable identity makes the same digest available
            # after settlement removes precommit flags. This is intent evidence,
            # NOT evidence of canonical commitment, executor or physical absence.
            identity=json.dumps(confirmed_payload(p),sort_keys=True,separators=(",",":"))
            digest=hashlib.sha256(identity.encode("utf-8")).hexdigest()
            db.execute("INSERT INTO release_enrollment_origin(job,origin,identity_sha256,created) VALUES(?,?,?,?)",
                       (p["job_id"],"precommit_intent" if p.get("precommit") else "verified_enqueue",digest,now))
            if native_origin is not None:
                db.execute("INSERT INTO release_preview_origin(job,receipt,created) VALUES(?,?,?)",
                           (p["job_id"],native_origin,now))
                _stage_preview_transition(db,p,native_origin,previous_preview_key,previous_preview_url,now)
        if native_origin is not None:
            prior_native=db.execute("SELECT receipt FROM release_preview_origin WHERE job=?",(p["job_id"],)).fetchone()
            # Missing first-origin receipt stays missing; a retry may not
            # manufacture historical provenance. Conflicting versions fail closed.
            if prior_native is not None and prior_native["receipt"]!=native_origin:
                raise RuntimeError("conflicting_native_preview_origin")
        prior=db.execute("SELECT payload FROM releases WHERE job=?",(p["job_id"],)).fetchone()
        if prior["payload"]!=raw:
            old=json.loads(prior["payload"])
            # A retry may encounter the already verified form. Never downgrade
            # a recorded row or accept a different artifact identity.
            if not valid(old) or confirmed_payload(old)!=confirmed_payload(p):
                raise RuntimeError("conflicting_release_identity")
        if native_origin is not None and prior_native is not None:
            # Export the immutable first observation in the existing R5
            # canonical media receipt, never infer a new event on replay.
            transition=db.execute("SELECT event,event_sha256 FROM release_preview_transition WHERE job=?",
                                  (p["job_id"],)).fetchone()
            if transition is not None:
                event_raw=transition["event"]
                if (len(event_raw.encode("utf-8"))>4096
                        or hashlib.sha256(event_raw.encode("utf-8")).hexdigest()!=transition["event_sha256"]):
                    raise RuntimeError("invalid_preview_transition_digest")
                event=json.loads(event_raw)
                if (event.get("schema")!="studio.preview-transition.1"
                        or event.get("owner_id")!=p["output_id"]
                        or event.get("replacement_job_id")!=p["job_id"]
                        or event.get("replacement_origin")!=json.loads(native_origin)
                        or event.get("retained_drive_file_id")!=p["drive_file_id"]
                        or event.get("retained_drive_sha256")!=p["sha256"]
                        or event.get("retained_drive_md5")!=p["drive_md5"]
                        or event.get("retained_drive_size_bytes")!=p["size_bytes"]
                        or event.get("deletion_authority") is not False):
                    raise RuntimeError("invalid_preview_transition_identity")
                return {"schema":"studio.preview-transition-handoff.1",
                        "event_json":event_raw,"event_sha256":transition["event_sha256"],
                        "deletion_authority":False}
        return None

def claim(path=DB,now=None,eligible_jobs=None):
    now=time.time() if now is None else now
    with closing(connection(path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        # Recover expired *record-only* receipts; never retry a physical delete.
        if db.execute("SELECT 1 FROM releases WHERE state='claimed' AND lease_until>? LIMIT 1",(now,)).fetchone():return None
        scope=""
        params=[now,now]
        if eligible_jobs is not None:
            ids=sorted(set(eligible_jobs))
            if not ids:return None
            if len(ids)>MAX_OWNER_SCOPE or any(not isinstance(j,str) or not re.fullmatch(r"job-[A-Za-z0-9_-]+",j) for j in ids):raise ValueError("invalid_owner_scope")
            scope=" AND job IN ("+",".join("?" for _ in ids)+")"
            params.extend(ids)
        row=db.execute("SELECT * FROM releases WHERE ((state='pending' AND next_at<=?) OR (state='claimed' AND lease_until<=?))"+scope+" ORDER BY created,job LIMIT 1",params).fetchone()
        if not row:return None
        token=uuid.uuid4().hex
        db.execute("UPDATE releases SET state='claimed',attempts=attempts+1,token=?,lease_until=?,updated=? WHERE job=?",(token,now+LEASE,now,row["job"]))
        return (row["job"],token,row["attempts"]+1,json.loads(row["payload"]))

def settle(job,token,attempts,state,path=DB,now=None,confirmed=None,reason="unspecified",*,native_ack=False):
    now=time.time() if now is None else now
    if state not in ("recorded","protected","pending"):raise ValueError("invalid_release_state")
    if native_ack and (state!="recorded" or confirmed is None or reason!="receipt_recorded"):
        raise ValueError("invalid_native_ack")
    retry=now+min(21600,RETRY_INTERVAL*2**min(max(attempts-1,0),5))
    with closing(connection(path)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        if confirmed is not None:
            if state!="recorded" or not valid(confirmed) or confirmed.get("precommit") or confirmed["job_id"]!=job:
                raise ValueError("invalid_confirmed_release")
            row=db.execute("SELECT payload,updated,attempts FROM releases WHERE job=? AND state='claimed' AND token=? AND lease_until>?",(job,token,now)).fetchone()
            if not row:return False
            if native_ack and (row["attempts"]!=attempts or not 0<row["updated"]<=now):
                raise RuntimeError("invalid_native_claim_window")
            if confirmed_payload(json.loads(row["payload"]))!=confirmed:
                raise RuntimeError("conflicting_release_identity")
            raw=json.dumps(confirmed,sort_keys=True,separators=(",",":"))
            n=db.execute("UPDATE releases SET state=?,payload=?,next_at=?,lease_until=0,token=NULL,updated=? WHERE job=? AND state='claimed' AND token=? AND lease_until>?",(state,raw,retry,now,job,token,now)).rowcount
        else:
            n=db.execute("UPDATE releases SET state=?,next_at=?,lease_until=0,token=NULL,updated=? WHERE job=? AND state='claimed' AND token=? AND lease_until>?",(state,retry,now,job,token,now)).rowcount
        if n==1:
            if native_ack:
                digest=hashlib.sha256(raw.encode("utf-8")).hexdigest()
                db.execute("INSERT INTO release_native_ack(job,identity_sha256,claimed_at,recorded_at,attempts) VALUES(?,?,?,?,?)",
                           (job,digest,row["updated"],now,attempts))
                # The scheduled native consumer just confirmed the replacement
                # canonical/Drive identity. Keep its existing record-only proof
                # separate from the producer's immutable transition observation.
                # No publication, survivor freshness, or deletion proof implied.
                db.execute("UPDATE release_preview_transition SET confirmed_at=? WHERE job=? AND confirmed_at IS NULL AND EXISTS (SELECT 1 FROM release_enrollment_origin WHERE job=? AND origin='precommit_intent' AND identity_sha256=?)",
                           (now,job,job,digest))
            if reason not in ("unspecified","invalid_identity","canonical_pending_commit",
                              "canonical_identity_mismatch","drive_identity_mismatch",
                              "release_unverified","transport_unavailable","receipt_recorded"):
                raise ValueError("invalid_release_reason")
            db.execute("INSERT INTO release_outcomes(job,reason,updated) VALUES(?,?,?) ON CONFLICT(job) DO UPDATE SET reason=excluded.reason,updated=excluded.updated",(job,reason,now))
        return n==1

def snapshot(path=DB):
    if not path.exists():return {"pending":0,"claimed":0,"recorded":0,"protected":0}
    with closing(connection(path)) as db, db:
        out={"pending":0,"claimed":0,"recorded":0,"protected":0}
        for row in db.execute("SELECT state,count(*) n FROM releases GROUP BY state"):
            if row["state"] in out:out[row["state"]]=row["n"]
        return out

def reconcile_once(verify,release,path=DB,eligible_jobs=None,*,scheduled_consumer=False):
    item=claim(path,eligible_jobs=eligible_jobs)
    if item is None:return "idle"
    job,token,attempts,p=item
    state="pending"
    reason="transport_unavailable"
    confirmed=None
    try:
        if not valid(p):
            state,reason="protected","invalid_identity"
        else:
            outcome=verify(p)
            if outcome=="pending_commit" and p.get("precommit") is True:
                reason="canonical_pending_commit"
            elif outcome is not True:
                state,reason="protected","drive_identity_mismatch" if outcome=="drive_identity_mismatch" else "canonical_identity_mismatch"
            else:
                proof=confirmed_payload(p)
                reason="release_unverified"
                if release(proof) is True:
                    confirmed=proof
                    state,reason="recorded","receipt_recorded"
    except Exception:
        # Transport failures remain pending with bounded exponential backoff.
        pass
    return state if settle(job,token,attempts,state,path,confirmed=confirmed,reason=reason,
                           native_ack=scheduled_consumer and state=="recorded") else "claim_expired"

def production_tick(path=DB,*,eligible_jobs=None,max_items=BATCH_LIMIT,_scheduled_consumer=False):
    if not enabled() or not path.exists():return {"idle":1}
    if type(max_items) is not int or not 1<=max_items<=MANUAL_LIMIT:raise ValueError("invalid_batch_limit")
    if len(os.getenv("REMOTION_CLEANUP_TOKEN","").strip())<32:
        LOG.info("QA_ARTIFACT_RELEASE_3498 state=blocked_auth counts=%s deletion_authority=false",snapshot(path))
        return {"blocked_auth":1}
    from studio_produce import workload_governor as governor
    try:
        with governor.resource_slot("qa_artifact_release", limit=1, wait_seconds=0):
            return _production_tick_admitted(path,eligible_jobs=eligible_jobs,max_items=max_items,scheduled_consumer=_scheduled_consumer)
    except governor.AdmissionDeferred:
        # Do not claim a spool item while fenced.
        return {"deferred":1}


def projected_release_state(p,rest):
    """Exact one-row, seven scalar/JSON-key fields; never fetch the wide output.
    Typed canonical identity must be present and agree with the spool; missing
    values are protected rather than guessed from stale legacy JSON.
    """
    from urllib.parse import quote
    columns="airtable_record_id,remotion_job_id,final_file_url,final_file_storage_status,studio_preview_url,drive_id:error_messages->Final_File_ID,preview_key:error_messages->Studio_Preview_R2_Key"
    query="platform_outputs?airtable_record_id=eq."+quote(p["output_id"],safe="")+"&select="+quote(columns,safe=",>:")+"&limit=1"
    rows=rest(query)
    if not isinstance(rows,list) or len(rows)>1 or len(json.dumps(rows,separators=(",",":")).encode())>=16384:
        raise RuntimeError("release_projection_unavailable")
    if not rows:return "mismatch"
    r=rows[0]
    if not isinstance(r,dict) or not set(("airtable_record_id","remotion_job_id","final_file_url","final_file_storage_status","studio_preview_url","drive_id","preview_key")).issubset(r):
        raise RuntimeError("release_projection_incomplete")
    if r["airtable_record_id"]!=p["output_id"] or r["remotion_job_id"]!=p["job_id"]:
        return "mismatch"
    expected={"final_file_url":p["final_url"],"drive_id":p["drive_file_id"],
              "preview_key":p["preview_key"],"studio_preview_url":"https://media.chicagoshining.com/"+p["preview_key"]}
    if all(r[k]==v for k,v in expected.items()) and r["final_file_storage_status"]=="Uploaded":
        return "verified"
    # Only an exact still-current owner with no conflicting identity and no
    # committed storage status can be a precommit race. Changed owners and
    # contradictory committed metadata remain protected, not forever retried.
    if p.get("precommit") is True and r["final_file_storage_status"]!="Uploaded" and all(r[k] in (None,"",v) for k,v in expected.items()):
        return "pending_commit"
    return "mismatch"

def projected_release_matches(p,rest):
    return projected_release_state(p,rest)=="verified"

def current_due_jobs(path,health,now=None):
    """Choose only exact live completed renderer owners; old/restarted jobs
    cannot block the private-temp lane's FIFO. No remote DB scan."""
    now=time.time() if now is None else now
    rows=health.get("remotionJobs") if isinstance(health,dict) else None
    if health.get("ok") is not True or health.get("service")!="SM Pipeline V2 Remotion Render Server" or not isinstance(rows,list) or len(rows)>2000:
        raise RuntimeError("renderer_owner_population_unavailable")
    ids=[]
    for r in rows:
        j=r.get("jobId") if isinstance(r,dict) else None
        if (isinstance(j,str) and re.fullmatch(r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}",j)
            and r.get("status")=="completed" and not r.get("holdsRemotionSlot")
            and re.fullmatch(r"managed-v1-"+re.escape(j)+r"-[a-f0-9]{32}\.mp4",str(r.get("filename") or ""))):
            ids.append(j)
    if len(set(ids))!=len(ids):raise RuntimeError("duplicate_renderer_owner")
    candidates=[]
    with closing(connection(path)) as db:
        for i in range(0,len(ids),200):
            group=ids[i:i+200]
            query="SELECT job,created FROM releases WHERE ((state='pending' AND next_at<=?) OR (state='claimed' AND lease_until<=?)) AND job IN ("+",".join("?" for _ in group)+") ORDER BY created,job LIMIT ?"
            candidates.extend((r["created"],r["job"]) for r in db.execute(query,[now,now,*group,MAX_OWNER_SCOPE]))
    return [j for _,j in sorted(candidates)[:MAX_OWNER_SCOPE]]

def _production_tick_admitted(path=DB,*,eligible_jobs=None,max_items=BATCH_LIMIT,scheduled_consumer=False):
    # Fresh canonical readback; existing adapter is Supabase-only.
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from integrations.google_drive import GoogleDriveClient
    from render.remotion_client import RemotionClient
    if eligible_jobs is None:
        status=snapshot(path)
        if not (status.get("pending") or status.get("claimed")):return {"idle":1}
        eligible_jobs=current_due_jobs(path,RemotionClient("http://127.0.0.1:3333").get_health())
        if not eligible_jobs:return {"no_current_owner":1}
    client=AirtableClient()
    def verify(p):
        from supabase_reads import runner_table_read_source
        from supabase_pipeline import _rest
        if runner_table_read_source(client._settings,PLATFORM_OUTPUTS_TABLE)!="supabase":
            raise RuntimeError("release_canonical_authority_unavailable")
        canonical=projected_release_state(p,lambda query:_rest(client._settings,query,"GET"))
        if canonical!="verified":return canonical
        remote=GoogleDriveClient().get_file(p["drive_file_id"],fields="id,size,md5Checksum,sha256Checksum,trashed")
        matches=(remote.get("id")==p["drive_file_id"] and remote.get("trashed") is False
            and str(remote.get("size"))==str(p["size_bytes"])
            and remote.get("md5Checksum")==p["drive_md5"]
            and remote.get("sha256Checksum")==p["sha256"])
        return True if matches else "drive_identity_mismatch"
    def release(p):
        # Local renderer only. Never send a release credential to a dynamic URL.
        data={k:v for k,v in p.items() if k not in ("drive_md5","final_url")}
        return RemotionClient("http://127.0.0.1:3333").cleanup_job(p["job_id"],filename=p["filename"],release=data) is True
    counts={}
    for i in range(max_items):
        if i>=BATCH_LIMIT:
            # Recheck after the base batch and before each extra exact read.
            from studio_produce import workload_governor as governor
            if not fast_release_allowed(governor.snapshot()):break
        state=reconcile_once(verify,release,path,eligible_jobs=eligible_jobs,scheduled_consumer=scheduled_consumer)
        counts[state]=counts.get(state,0)+1
        # Pause on transport/authority failure or empty/contended queue.
        if state not in ("recorded","protected"):break
    LOG.info("QA_ARTIFACT_RELEASE_3498 owner=Efficiency_Agent batch=%s counts=%s deletion_authority=false",counts,snapshot(path))
    return counts

def fast_release_allowed(g):
    """Spare capacity only; no acceleration during producer, database or quota pressure."""
    return (isinstance(g,dict) and g.get("enabled") is True and g.get("admission_paused") is False
        and g.get("database_circuit_phase")=="closed" and g.get("supabase_quota_cooldown_until") is None
        and g.get("smv1_maintenance_active") is False and g.get("active_exact_preparation")==0
        and g.get("exact_preparation_waiter_pending") is False and g.get("runnable_queued_jobs")==0
        and type(g.get("combined_heavy_active")) is int and type(g.get("max_jobs")) is int
        and 0<=g["combined_heavy_active"]<g["max_jobs"])

def start_consumer():
    global _started
    if not enabled():return
    with _lock:
        if _started:return
        _started=True
    def worker():
        while True:
            pause=INTERVAL
            try:
                from studio_produce import workload_governor as governor
                # No extra database read: snapshot is the existing local SQLite governor.
                fast=fast_release_allowed(governor.snapshot())
                result=production_tick(max_items=MANUAL_LIMIT if fast else BATCH_LIMIT,_scheduled_consumer=True)
                progressed=result.get("recorded",0)+result.get("protected",0)
                if fast and progressed==MANUAL_LIMIT and fast_release_allowed(governor.snapshot()):
                    pause=FAST_INTERVAL
            except Exception:LOG.warning("QA_ARTIFACT_RELEASE_3498 state=unavailable deletion_authority=false")
            time.sleep(pause)
    threading.Thread(target=worker,name="efficiency-artifact-release-6124",daemon=True).start()

