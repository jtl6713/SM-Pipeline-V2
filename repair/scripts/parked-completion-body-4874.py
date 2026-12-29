"""One protected completion-only continuation of the final historical parked job.
Uses installed producer proof/claim/heartbeat/global lease, no service changes.
No rendering, media/provider action, output writes, schedule/approval/hold edits,
or local retry counter reset. The canonical service-role RPC is independently
validated before one exact write; after uncertain response no replay is allowed.
"""
from __future__ import annotations
import hashlib, json, os, re, sys
from pathlib import Path

RID="recb8pbWzuM6ZA3Zm"
JOB="fpr-8dfc5b72a6534dd5a79be759b2424324"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
RPC="rpc/studio_4874_complete_parked_job_cas"
RECEIPT="completed_parked_4874"

def exact_body(fresh,job,next_job,outputs):
    if (not isinstance(fresh,dict) or fresh.get("airtable_record_id")!=RID
            or not re.fullmatch(r"[0-9a-f-]{36}",str(fresh.get("id") or ""))
            or fresh.get("request_status")!="Promoted" or fresh.get("production_job")!=job
            or not fresh.get("updated_at") or job.get("job_id")!=JOB or job.get("step")!="render"
            or job.get("paused") or job.get("error") or job.get(RECEIPT)
            or job.get("selected_photo_identity") is not None or not 1<=len(outputs)<=12
            or len(outputs)!=6 or len(set(outputs))!=6 or outputs!=sorted(outputs)
            or next_job.get("job_id")!=JOB or next_job.get("step")!="done"
            or next_job.get(RECEIPT,{}).get("output_ids")!=outputs):
        return None
    body={"p_request_id":fresh["id"],"p_expected_updated_at":fresh["updated_at"],
          "p_expected_job":job,"p_next_job":next_job}
    if len(json.dumps(body,separators=(",",":")).encode())>128*1024:return None
    return body

def confirmed(rows,fresh,next_job):
    return (isinstance(rows,list) and len(rows)==1
            and rows[0].get("request_id")==fresh["id"]
            and rows[0].get("receipt")==next_job[RECEIPT])

def run(client):
    from studio_produce import workload_governor as g, global_coordinator as gc
    from studio_produce import parked_completed_recovery as existing
    if hashlib.sha256(Path(existing.__file__).read_text(encoding="utf-8").rstrip("\n").encode()).hexdigest()!="d0e9dea426d48ff58920f1a8a00478b5c784df37591a695873c120f19f6cffe5":return "installed_proof_revision_unverified"
    from studio_produce.context import load_request, read_job
    from studio_produce.job import with_step
    from studio_produce.parked_completed_recovery import allowed_job,proof,snapshot,claim,return_to_parked
    from studio_produce.selected_photo_identity import verify_selected_photo_acceptance,verify_selected_photo_job,needs_selected_photo_acceptance
    from supabase_pipeline import _rest,studio_write_source
    from render.fields import field_str
    if (not g.enabled() or g.recovery_read_only_active() or g.admission_paused()
        or g.circuit_open() or g.maintenance_requested() or g.producer_queue_state(RID)!="paused"
        or studio_write_source(client._settings)!="supabase"):return "not_eligible"
    request=load_request(client,RID);job=read_job(request)
    if (request.get("id")!=RID or field_str(request,"Test_Run_ID") or not allowed_job(job)
        or job.get("job_id")!=JOB or needs_selected_photo_acceptance(request)):return "not_completed_or_versioned"
    verify_selected_photo_acceptance(request);verify_selected_photo_job(request,job)
    first=snapshot(client,RID);outputs=proof(first,RID,job)
    if not outputs or len(outputs)!=6:return "not_completed"
    token=claim(g,RID)
    if not token:return "capacity_deferred"
    settled=False
    try:
        with gc.producer_lease(RID) as guard:
            with g.job_heartbeat(RID,token) as stopped:
                fresh_request=load_request(client,RID);fresh_job=read_job(fresh_request)
                verify_selected_photo_acceptance(fresh_request);verify_selected_photo_job(fresh_request,fresh_job)
                fresh=snapshot(client,RID)
                def valid():
                    return (g.job_valid(RID,token) and not stopped.is_set() and not guard.lost.is_set()
                        and not g.circuit_open() and not g.maintenance_requested()
                        and not g.admission_paused() and not g.recovery_read_only_active())
                if (fresh_request.get("id")!=RID or field_str(fresh_request,"Test_Run_ID")
                    or needs_selected_photo_acceptance(fresh_request) or fresh_job!=job
                    or proof(fresh,RID,job)!=outputs or first!=fresh or not valid()):return "changed_or_fenced"
                if job["step"]!="done":
                    next_job=with_step(job,"done",detail="Complete: exact approved saved-plan outputs verified")
                    next_job[RECEIPT]={"schema":1,"request_id":RID,"job_id":JOB,
                        "prior_job_at":job["updated_at"],"prior_attempt":job.get("attempt"),
                        "output_ids":outputs,"verified_at":next_job["updated_at"]}
                    body=exact_body(fresh,job,next_job,outputs)
                    if body is None or not valid():return "body_scope_unverified"
                    # The full expected document is in the request body, not URL.
                    # One mutation only; no replay after an ambiguous result.
                    rows=_rest(client._settings,RPC,"POST",body,prefer="return=representation")
                    if not confirmed(rows,fresh,next_job):return "canonical_write_unconfirmed"
                    after=snapshot(client,RID)
                    if proof(after,RID,next_job)!=outputs:return "canonical_readback_unconfirmed"
                if not valid():return "lease_unconfirmed"
                guard.mark_progress()
            # Canonical receipt confirmed before marking local terminal.
        if guard.lost.is_set() or not g.job_valid(RID,token):return "lease_unconfirmed"
        g.finish_job(RID,token,progressed=True)
        if g.producer_queue_state(RID) not in (None,""):return "queue_unconfirmed"
        settled=True
        return "settled"
    finally:
        if not settled:return_to_parked(g,RID,token)

def selftest():
    outputs=["00000000-0000-0000-0000-"+str(i).zfill(12) for i in range(6)]
    job={"job_id":JOB,"step":"render","updated_at":"2026-12-01T00:00:00Z","original":"x"*26000}
    fresh={"id":"00000000-0000-0000-0000-000000000099","airtable_record_id":RID,"request_status":"Promoted","updated_at":"2026-12-01T00:00:00Z","production_job":job}
    next_job={**job,"step":"done",RECEIPT:{"output_ids":outputs}}
    body=exact_body(fresh,job,next_job,outputs)
    assert body and body["p_expected_job"]==job and body["p_next_job"]==next_job
    assert "?" not in RPC and confirmed([{"request_id":fresh["id"],"receipt":next_job[RECEIPT]}],fresh,next_job)
    assert not confirmed([],fresh,next_job) and not confirmed([{"request_id":fresh["id"],"receipt":{}}],fresh,next_job)
    assert exact_body({**fresh,"airtable_record_id":"other"},job,next_job,outputs) is None
    assert exact_body(fresh,job,next_job,outputs[:-1]) is None
    assert exact_body(fresh,job,next_job,outputs[::-1]) is None
    assert exact_body(fresh,job,next_job,outputs[:5]+outputs[:1]) is None
    assert exact_body(fresh,{**job,"paused":True},next_job,outputs) is None
    print("FINAL_PARKED_BODY_FIXTURE=PASS")

def main():
    from dotenv import load_dotenv
    if not (RUNNER/".env").is_file():raise RuntimeError("runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False)
    os.environ["PORT"]="3350"
    if os.getenv("SUPABASE_URL","").rstrip("/")!="https://vkwvscgisqsbuwagdvtb.supabase.co":raise RuntimeError("wrong_project")
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g
    from supabase_pipeline import studio_write_source
    import requests
    client=AirtableClient()
    if studio_write_source(client._settings)!="supabase":raise RuntimeError("canonical_authority")
    with requests.Session() as s:
        s.trust_env=False
        res=s.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},timeout=20,allow_redirects=False)
        res.raise_for_status()
        if res.json().get("coordination_store_id")!=g.coordination_store_id():raise RuntimeError("live_governor_mismatch")
    try:result=run(client)
    except Exception as exc:result=type(exc).__name__
    print("FINAL_PARKED_BODY="+json.dumps({"request":RID,"job":JOB,"result":result,"settled":result=="settled"}),flush=True)

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:selftest()
    elif not sys.argv[1:]:main()
    else:raise SystemExit("invalid_scope")
