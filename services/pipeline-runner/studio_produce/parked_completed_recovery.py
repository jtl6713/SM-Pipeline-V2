"""Completion-only recovery for an already-approved, exact saved-plan family.
No output, media, provider, approval, schedule, hold or retry-budget writes.
Uses the same local/global producer lease, not a new queue or renderer.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

RECEIPT = "completed_parked_4874"
REQUEST = re.compile(r"rec[A-Za-z0-9]{14}")
JOB = re.compile(r"(?:spj-[a-f0-9]{12}|fpr-[a-f0-9]{32})")
RUNNER = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
# One protected execution of the exact audited cohort. The normal idle lane
# uses the same proof without a hard-coded cohort.
SCOPE = {
    "rec1q3tHRSHNxmvKR": ("spj-65d04960f04c", 6),
    "rec2vF7064QiYnv8Y": ("spj-c922fc9d514b", 3),
    "rec3hyPPD130IQbqE": ("spj-bc47988e37d0", 6),
    "rec6mqMBXUWEXOBVp": ("spj-35fd7e07e102", 3),
    "rec6z2XqfKNBebQty": ("spj-d20c8c7bcecf", 6),
    "rec9D84BnFxR2gs7r": ("spj-ec28501978b6", 6),
    "recb8pbWzuM6ZA3Zm": ("fpr-8dfc5b72a6534dd5a79be759b2424324", 6),
    "recbRFtHFnNYEYCpz": ("spj-494cd469ee82", 6),
    "recCFtow0jnViXhfz": ("spj-4fe16a9128dc", 6),
    "reccTl7lLBRnFXD23": ("spj-253bdf99def6", 6),
    "recIPX8RMfQQa1ab3": ("spj-1a4d0e997ab9", 6),
    "recIX9SD6Bks044mD": ("spj-b6df1cab4a79", 6),
    "recjV6iRvH1piiykr": ("spj-a89f30b0cc9d", 6),
    "recKqydqYcgZ5UBzL": ("spj-4ffeb796bc33", 2),
    "reclVxxgdHFqLCqVX": ("spj-935c4edef89d", 6),
    "recm0yfNyn7mka4Gi": ("spj-baebb331a025", 4),
    "recMfHh7Mti4htWBx": ("spj-10cc7721f871", 6),
    "recmwY7jYYQ2284eC": ("spj-70ddf89976ed", 3),
    "recnCyicFWKxvm0GA": ("spj-88c597496ca8", 6),
    "recZaIlfvplU4WPhv": ("spj-808372b5c2ef", 6),
    "reczmVEbyYjkCuth1": ("spj-df4692f2db57", 6),
    "recZpT0I3h9BnmdMF": ("spj-4e4172eeb8eb", 6),
}

def allowed_job(job):
    if not isinstance(job, dict) or not JOB.fullmatch(str(job.get("job_id") or "")):
        return False
    if job.get("paused") or job.get("error") or job.get("step") not in {"render", "done"}:
        return False
    try:
        at = datetime.fromisoformat(job["updated_at"].replace("Z", "+00:00"))
        return at.tzinfo is not None and (job["step"] == "done" or
            (datetime.now(timezone.utc) - at).total_seconds() >= 180)
    except (KeyError, TypeError, ValueError, AttributeError):
        return False

def proof(row, rid, job):
    """Return exact unique output UUIDs only on complete, unheld approval evidence."""
    if (not isinstance(row, dict) or row.get("airtable_record_id") != rid
            or row.get("request_status") != "Promoted" or row.get("production_job") != job
            or not row.get("id") or not row.get("updated_at") or not allowed_job(job)):
        return None
    parent, plans = row.get("parent"), row.get("plans")
    if (not isinstance(parent, dict) or not parent.get("id") or not parent.get("content_profile_id")
            or row.get("promoted_content_item_id") != parent["id"]
            or parent.get("production_request_id") != row["id"]
            or not isinstance(plans, list) or not 1 <= len(plans) <= 12):
        return None
    outputs = parent.get("outputs")
    if not isinstance(outputs, list) or len(outputs) != len(plans):
        return None
    if not all(isinstance(o, dict) and o.get("id") and o.get("airtable_record_id") for o in outputs):
        return None
    by_id = {o["id"]: o for o in outputs}
    if len(by_id) != len(outputs) or len({o["airtable_record_id"] for o in outputs}) != len(outputs):
        return None
    used, routes = set(), set()
    for p in plans:
        if not isinstance(p, dict):
            return None
        oid = p.get("platform_output_id")
        o = by_id.get(oid)
        route = (p.get("platform"), p.get("output_type"))
        if (p.get("enabled") is not True or not o or oid in used or route in routes
                or not all(isinstance(x, str) and x for x in route)
                or p.get("production_request_id") != row["id"]
                or p.get("content_item_id") != parent["id"]
                or o.get("content_item_id") != parent["id"]
                or o.get("content_profile_id") != parent["content_profile_id"]
                or (o.get("platform"), o.get("studio_output_type")) != route
                or o.get("test_run_id") is not None or o.get("do_not_publish") is not False
                or o.get("review_hold") not in (None, False, "false")
                or o.get("render_status") != "Rendered" or o.get("review_status") != "Approved"
                or o.get("output_status") not in {"Approved for Publishing", "Published"}
                or not o.get("final_file_url") or not o.get("studio_preview_url")):
            return None
        used.add(oid)
        routes.add(route)
    result = sorted(used)
    if job["step"] == "done":
        receipt = job.get(RECEIPT)
        if (not isinstance(receipt, dict) or receipt.get("schema") != 1
                or receipt.get("job_id") != job["job_id"] or receipt.get("output_ids") != result
                or receipt.get("request_id") != rid or not receipt.get("prior_job_at")):
            return None
    return result

def snapshot(client, rid):
    from supabase_pipeline import _rest
    path = ("production_requests?airtable_record_id=eq." + rid
        + "&select=id,airtable_record_id,request_status,production_job,updated_at,promoted_content_item_id,"
        + "parent:content_items!production_requests_promoted_content_item_id_fkey("
        + "id,production_request_id,content_profile_id,outputs:platform_outputs!platform_outputs_content_item_id_fkey("
        + "id,airtable_record_id,content_item_id,content_profile_id,platform,studio_output_type,test_run_id,"
        + "do_not_publish,render_status,review_status,output_status,final_file_url,studio_preview_url,"
        + "review_hold:error_messages->>Studio_Render_Review_Hold_Active)),"
        + "plans:production_request_outputs!production_request_outputs_production_request_id_fkey("
        + "enabled,production_request_id,content_item_id,platform_output_id,platform,output_type)"
        + "&plans.enabled=eq.true&plans.limit=13&parent.outputs.limit=13&limit=2")
    rows = _rest(client._settings, path, "GET")
    return rows[0] if isinstance(rows, list) and len(rows) == 1 else None

def claim(g, rid):
    """Same idle admission conditions and atomic local token as claim_next."""
    if not g.enabled() or g.admission_paused() or g.recovery_read_only_active():
        return None
    with g._connect() as db:
        g._transaction(db)
        now = time.time()
        if (g.admission_paused() or g.recovery_read_only_active()
                or db.execute("SELECT 1 FROM governor_control WHERE name='database'").fetchone()
                or g.smv1_maintenance_active(db) or g._database_probe_active(db, now)
                or g._exact_preparation_active(db, now) or g._exact_preparation_waiter(db, now)
                or g._fanout_turn_pending(db, now) or g._ready_turn_pending(db, now)
                or (g.producer_only_recovery_enabled() and g.producer_only_recovery_target() != rid)):
            db.commit()
            return None
        runnable = db.execute("SELECT 1 FROM producer_jobs WHERE state='queued' AND available_at<=? LIMIT 1",(now,)).fetchone()
        active = db.execute("SELECT COUNT(*) FROM producer_jobs WHERE state='running'").fetchone()[0]
        worker = db.execute("SELECT COUNT(*) FROM resource_leases WHERE scope='worker_heavy' AND lease_until>?",(now,)).fetchone()[0]
        if runnable or active + worker >= g.max_jobs():
            db.commit()
            return None
        token = uuid.uuid4().hex
        changed = db.execute("""UPDATE producer_jobs SET state='running',token=?,lease_until=?
            WHERE request_id=? AND state='paused' AND token IS NULL AND lease_until IS NULL
            AND consecutive_yields>=?""",(token, now+g.LEASE_SECONDS, rid, g.MAX_CONSECUTIVE_YIELDS)).rowcount
        db.commit()
        return token if changed == 1 else None

def return_to_parked(g, rid, token):
    # Failed/no-proof/ambiguous attempts do not reset the exhausted retry count.
    with g._connect() as db:
        g._transaction(db)
        db.execute("""UPDATE producer_jobs SET state='paused',token=NULL,lease_until=NULL
            WHERE request_id=? AND state='running' AND token=? AND lease_until>?""",(rid,token,time.time()))
        db.commit()

def complete_legacy_body_cas(rest,settings,fresh,job,next_job):
    body={"p_request_id":fresh["id"],"p_expected_updated_at":fresh["updated_at"],
          "p_expected_job":job,"p_next_job":next_job}
    if len(json.dumps(body,separators=(",",":")).encode())>128*1024:
        return False
    rows=rest(settings,"rpc/studio_4874_complete_parked_job_cas","POST",body,prefer="return=representation")
    return (isinstance(rows,list) and len(rows)==1 and rows[0].get("request_id")==fresh["id"]
            and rows[0].get("receipt")==next_job[RECEIPT])

def reconcile(client, rid, request=None, *, expected=None):
    from studio_produce import workload_governor as g, global_coordinator as gc
    from studio_produce.context import load_request, read_job, write_job
    from studio_produce.job import with_step
    from studio_produce.selected_photo_identity import verify_selected_photo_acceptance, verify_selected_photo_job, needs_selected_photo_acceptance
    from supabase_pipeline import _rest, studio_write_source
    from render.fields import field_str
    if (not REQUEST.fullmatch(rid) or not g.enabled() or g.recovery_read_only_active()
            or g.admission_paused() or g.circuit_open() or g.maintenance_requested()
            or g.producer_queue_state(rid) != "paused" or studio_write_source(client._settings) != "supabase"):
        return "not_eligible"
    request = request or load_request(client,rid)
    job = read_job(request)
    if request.get("id") != rid or field_str(request,"Test_Run_ID") or not allowed_job(job):
        return "not_completed"
    verify_selected_photo_acceptance(request)
    verify_selected_photo_job(request,job)
    first = snapshot(client,rid)
    outputs = proof(first,rid,job)
    if not outputs or (expected and expected != (job["job_id"],len(outputs))):
        return "not_completed"
    token = claim(g,rid)
    if not token:
        return "capacity_deferred"
    settled = False
    try:
        with gc.producer_lease(rid) as guard:
            with g.job_heartbeat(rid,token) as stopped:
                fresh_request = load_request(client,rid)
                fresh_job = read_job(fresh_request)
                verify_selected_photo_acceptance(fresh_request)
                verify_selected_photo_job(fresh_request,fresh_job)
                fresh = snapshot(client,rid)
                def valid():
                    return (g.job_valid(rid,token) and not stopped.is_set() and not guard.lost.is_set()
                        and not g.circuit_open() and not g.maintenance_requested()
                        and not g.admission_paused() and not g.recovery_read_only_active())
                if (fresh_request.get("id") != rid or field_str(fresh_request,"Test_Run_ID")
                        or fresh_job != job or proof(fresh,rid,job) != outputs
                        or first != fresh or not valid()):
                    return "changed_or_fenced"
                if job["step"] != "done":
                    next_job = with_step(job,"done",detail="Complete: exact approved saved-plan outputs verified")
                    next_job[RECEIPT] = {"schema":1,"request_id":rid,"job_id":job["job_id"],
                        "prior_job_at":job["updated_at"],"prior_attempt":job.get("attempt"),"output_ids":outputs,
                        "verified_at":next_job["updated_at"]}
                    if needs_selected_photo_acceptance(fresh_request):
                        # Native atomic CAS validates the authoritative Idea
                        # approval/selection receipt and previous job revision.
                        write_job(client,rid,next_job,expected_request=fresh_request)
                    else:
                        # Keep exact full prior job and row revision in the
                        # protected JSON body, never a potentially oversized
                        # URL. The RPC is completion-only / service-role-only.
                        if not complete_legacy_body_cas(_rest,client._settings,fresh,job,next_job):
                            return "canonical_write_unconfirmed"
                    # Exact proof after the checkpoint: no unrelated output writes.
                    after = snapshot(client,rid)
                    if proof(after,rid,next_job)!=outputs:
                        return "canonical_write_unconfirmed"
                if not valid():
                    return "lease_unconfirmed"
                guard.mark_progress()
            # Mark the local job terminal only after the canonical receipt.
        if guard.lost.is_set() or not g.job_valid(rid,token):
            settled=False
            return "lease_unconfirmed"
        g.finish_job(rid,token,progressed=True)
        if g.producer_queue_state(rid) not in (None,""):
            settled=False
            return "queue_unconfirmed"
        settled=True
        return "settled"
    finally:
        if not settled:
            return_to_parked(g,rid,token)

def selftest():
    from copy import deepcopy
    j={"job_id":"spj-123456789abc","step":"render","updated_at":"2026-01-01T00:00:00Z"}
    rid="rec1q3tHRSHNxmvKR"
    o={"id":"o","airtable_record_id":"rec01234567890123","content_item_id":"p","content_profile_id":"profile",
       "platform":"YouTube","studio_output_type":"Short","test_run_id":None,"do_not_publish":False,
       "render_status":"Rendered","review_status":"Approved","output_status":"Approved for Publishing",
       "final_file_url":"https://m/file","studio_preview_url":"https://m/preview","review_hold":None}
    p={"enabled":True,"production_request_id":"r","content_item_id":"p","platform_output_id":"o","platform":"YouTube","output_type":"Short"}
    r={"id":"r","airtable_record_id":rid,"request_status":"Promoted","production_job":j,"updated_at":"2026-01-01T00:00:00Z",
       "promoted_content_item_id":"p","parent":{"id":"p","production_request_id":"r","content_profile_id":"profile","outputs":[o]},"plans":[p]}
    assert proof(r,rid,j)==["o"]
    for k,v in (("do_not_publish",True),("review_hold","true"),("test_run_id","test"),("render_status","Rendering"),
                ("review_status","Review Sent"),("output_status","In Production"),("final_file_url",""),("studio_preview_url",""),
                ("content_profile_id","other"),("content_item_id","other"),("platform","Instagram")):
        bad=deepcopy(r);bad["parent"]["outputs"][0][k]=v
        assert proof(bad,rid,j) is None,k
    for k,v in (("enabled",False),("platform_output_id","other"),("production_request_id","other"),("output_type","Story")):
        bad=deepcopy(r);bad["plans"][0][k]=v
        assert proof(bad,rid,j) is None,k
    for key in ("outputs","plans"):
        bad=deepcopy(r);target=bad["parent"] if key=="outputs" else bad;target[key].append(deepcopy(target[key][0]))
        assert proof(bad,rid,j) is None
    done={**j,"step":"done"}
    assert proof({**r,"production_job":done},rid,done) is None
    done[RECEIPT]={"schema":1,"job_id":j["job_id"],"request_id":rid,"output_ids":["o"],"prior_job_at":j["updated_at"]}
    assert proof({**r,"production_job":done},rid,done)==["o"]
    assert len(SCOPE)==22 and sum(p[1] for p in SCOPE.values())==117
    # Real SQLite CAS, exercising the exact local claim transaction without
    # any service, network, or live database.
    import sqlite3
    from contextlib import contextmanager
    from types import SimpleNamespace
    db=sqlite3.connect(":memory:")
    db.executescript("""CREATE TABLE producer_jobs(request_id TEXT PRIMARY KEY,state TEXT,token TEXT,lease_until REAL,consecutive_yields INT,available_at REAL);
        CREATE TABLE governor_control(name TEXT);
        CREATE TABLE resource_leases(scope TEXT,lease_until REAL);
        INSERT INTO producer_jobs VALUES ('rec1q3tHRSHNxmvKR','paused',NULL,NULL,8,0);""")
    @contextmanager
    def conn():
        yield db
    no=lambda *a:False
    g=SimpleNamespace(enabled=lambda:True,admission_paused=no,recovery_read_only_active=no,
        _connect=conn,_transaction=lambda d:d.execute("BEGIN IMMEDIATE"),
        smv1_maintenance_active=no,_database_probe_active=no,_exact_preparation_active=no,
        _exact_preparation_waiter=no,_fanout_turn_pending=no,_ready_turn_pending=no,
        producer_only_recovery_enabled=no,max_jobs=lambda:2,LEASE_SECONDS=60,MAX_CONSECUTIVE_YIELDS=8)
    db.execute("INSERT INTO producer_jobs VALUES ('other','queued',NULL,NULL,0,0)");db.commit()
    assert claim(g,rid) is None
    db.execute("DELETE FROM producer_jobs WHERE request_id='other'");db.commit()
    db.execute("INSERT INTO governor_control VALUES ('database')");db.commit()
    assert claim(g,rid) is None
    db.execute("DELETE FROM governor_control");db.commit()
    token=claim(g,rid)
    assert token and claim(g,rid) is None
    return_to_parked(g,rid,"wrong-token")
    assert db.execute("SELECT state,token FROM producer_jobs").fetchone()==("running",token)
    return_to_parked(g,rid,token)
    assert db.execute("SELECT state,token,consecutive_yields FROM producer_jobs").fetchone()==("paused",None,8)
    db.close()
    calls=[]
    large={**j,"original":"x"*26000}
    nxt={**done,"original":large["original"]}
    def rpc(_settings,path,method,body,**kw):
        calls.append((path,method,body,kw))
        return [{"request_id":r["id"],"receipt":nxt[RECEIPT]}]
    assert complete_legacy_body_cas(rpc,{},r,large,nxt)
    assert len(calls)==1 and calls[0][0]=="rpc/studio_4874_complete_parked_job_cas"
    assert calls[0][1]=="POST" and calls[0][2]["p_expected_job"]==large
    assert not complete_legacy_body_cas(lambda *a,**kw:[],{},r,large,nxt)
    assert not complete_legacy_body_cas(lambda *a,**kw:[{"request_id":r["id"],"receipt":{}}],{},r,large,nxt)
    assert not complete_legacy_body_cas(rpc,{},r,{**large,"original":"x"*140000},nxt)
    assert len(calls)==1
    print("PARKED_COMPLETION_FIXTURE=PASS")

def main():
    from dotenv import load_dotenv
    if not (RUNNER/".env").is_file():
        raise RuntimeError("runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False)
    os.environ["PORT"]="3350"
    if os.getenv("SUPABASE_URL","").rstrip("/")!="https://vkwvscgisqsbuwagdvtb.supabase.co":
        raise RuntimeError("wrong_project")
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g
    from supabase_pipeline import studio_write_source
    import requests
    c=AirtableClient()
    if studio_write_source(c._settings)!="supabase":
        raise RuntimeError("canonical_authority")
    with requests.Session() as s:
        s.trust_env=False
        res=s.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},timeout=20,allow_redirects=False)
        res.raise_for_status()
        if res.json().get("coordination_store_id")!=g.coordination_store_id():
            raise RuntimeError("live_governor_mismatch")
    count=0
    for rid,expected in SCOPE.items():
        if g.circuit_open() or g.maintenance_requested() or g.admission_paused():
            break
        try:
            result=reconcile(c,rid,expected=expected)
        except Exception as exc:
            result=type(exc).__name__
        print("PARKED_JOB="+json.dumps({"request":rid,"job":expected[0],"result":result}),flush=True)
        count+=result=="settled"
    print("PARKED_JOBS_DONE="+json.dumps({"mode":"completion_only","count":count}),flush=True)

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]: selftest()
    elif not sys.argv[1:]: main()
    else: raise SystemExit("invalid_scope")
