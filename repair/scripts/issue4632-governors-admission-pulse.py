"""One normal admission pulse for the exact deployed Governors Island continuation.
No forced resume, queue edits, capacity override, media/provider writes or retries.
"""
import json,os,re,sys,sqlite3
from pathlib import Path
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
VERSION="2026-12-16-governors-corrective-transaction-4632"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
REQUEST="recvKBITrNnmnU4YO"
JOB="spj-bfa5227e219b"
RESULTS={"rearmed","already_admitted","not_parked","canonical_candidate_refused","family_changed","request_changed","not_eligible","story_recovery_budget_exhausted","recovery_admission_unavailable","parked_claim_unverified","stamp_recovery_yield_budget_not_exhausted","not_ordinary_parked_checkpoint","family_incomplete","canonical_authority_unavailable","producer_parked_requires_reconciliation"}
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def decision(row,original,revision,corrective,minimum):
    if row is None:return "not_parked"
    need(original==1 and revision==1 and corrective in (0,1),"historical_receipts_unverified")
    if row[0] in ("queued","running"):
        need(corrective==1,"active_corrective_receipt_unverified")
        return "already_admitted"
    if corrective:return "story_recovery_budget_exhausted"
    need(row[0]=="paused" and row[1] is None and row[2] is None and row[3]>=minimum,"parked_authority_unverified")
    return "eligible"
def selftest():
    assert decision(("paused",None,None,8),1,1,0,8)=="eligible"
    assert decision(("paused",None,None,8),1,1,1,8)=="story_recovery_budget_exhausted"
    assert decision(("running","token",1,0),1,1,1,8)=="already_admitted"
    assert decision(None,1,1,0,8)=="not_parked"
    for args in ((("paused","token",None,8),1,1,0,8),
                 (("paused",None,None,7),1,1,0,8),
                 (("paused",None,None,8),0,1,0,8),
                 (("paused",None,None,8),1,0,0,8),
                 (("running","token",1,0),1,1,0,8)):
        try:decision(*args)
        except RuntimeError:pass
        else:raise AssertionError("unsafe admission")
    print("GOVERNORS_PULSE_FIXTURE=PASS")
def main():
    import requests
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g,queued_governors_recovery as governors
    from studio_produce.context import load_request,load_parent,load_outputs,read_job
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from supabase_pipeline import studio_write_source
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and g.enabled() and not g.recovery_read_only_active(),"local_version")
    client=AirtableClient();need(studio_write_source(client._settings)=="supabase","canonical_authority")
    headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    with requests.Session() as session:
        session.trust_env=False
        def get(path):
            res=session.get("http://127.0.0.1:3350"+path,headers=headers,timeout=25,allow_redirects=False);res.raise_for_status();return res.json()
        def health():
            h=get("/health");w=get("/admin/workload")
            need(h.get("version")==VERSION and h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and w.get("coordination_store_id")==g.coordination_store_id(),"live_authority")
            need(w.get("exact_preparation_wait_reason") not in {"database_circuit","database_probe","maintenance","admission_paused","preparation_owned"},"governor_hard_fence")
        def queue():
            path=g.database_path()
            need(path.is_file(),"coordination_store_missing")
            with sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:
                row=db.execute("SELECT state,token,lease_until,consecutive_yields FROM producer_jobs WHERE request_id=?",(REQUEST,)).fetchone()
                original=db.execute("SELECT count(*) FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(REQUEST,JOB)).fetchone()[0]
                revision=db.execute("SELECT count(*) FROM producer_source_revision_admissions WHERE request_id=? AND job_id=? AND revision=?",(REQUEST,JOB,governors.CANDIDATE)).fetchone()[0]
                corrective=db.execute("SELECT count(*) FROM producer_source_revision_admissions WHERE request_id=? AND job_id=? AND revision=?",(REQUEST,JOB,governors.CORRECTIVE_TRANSACTION)).fetchone()[0]
            return decision(row,original,revision,corrective,g.MAX_CONSECUTIVE_YIELDS)
        def proof():
            r=load_request(client,REQUEST);j=read_job(r);p=load_parent(client,r)
            need(j.get("job_id")==JOB and j.get("step")=="render" and governors.admission_revision(j)==governors.CORRECTIVE_TRANSACTION,"original_checkpoint_changed")
            rows=load_outputs(client,REQUEST,p) if p else []
            need(all(x.get("id") for x in rows),"family_incomplete")
            rows=[client.get_record(PLATFORM_OUTPUTS_TABLE,x["id"]) for x in rows]
            return bool(governors.prove_family(client,r,j,p,rows,admission=True))
        health();state=queue()
        if state!="eligible":
            print("GOVERNORS_PULSE="+json.dumps({"result":state}),flush=True);return
        if not proof():
            print("GOVERNORS_PULSE="+json.dumps({"result":"canonical_candidate_refused"}),flush=True);return
        health();state=queue()
        if state!="eligible":
            print("GOVERNORS_PULSE="+json.dumps({"result":state}),flush=True);return
        # The live endpoint repeats the exact corrected-checkpoint proof and atomic one-shot
        # rearm; no direct SQLite writes or forced resume. Never retry a POST.
        res=session.post("http://127.0.0.1:3350/jobs/studio-produce",headers=headers,
            json={"production_request_record_id":REQUEST,"resume":False},timeout=90,allow_redirects=False)
        need(res.status_code==202,"admission_http_unconfirmed")
        value=res.json()
        need(value.get("ok") is True,"admission_response_unverified")
        if value.get("recovery")=="prepared_family_rearmed" and value.get("accepted") is True:
            result="rearmed"
        elif value.get("accepted") is True and queue()=="already_admitted":
            result="already_admitted"
        else:
            result=value.get("reason")
            need(result in RESULTS,"admission_response_unverified")
        print("GOVERNORS_PULSE="+json.dumps({"result":result}),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("GOVERNORS_PULSE_BLOCKED="+reason,flush=True);sys.exit(1)
