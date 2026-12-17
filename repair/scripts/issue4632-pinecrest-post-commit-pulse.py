"""Observe original producer after verified narration commit. No provider calls, uploads, queue writes or forced resumes."""
import os,json,sys,time,sqlite3,re
from pathlib import Path
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co";REQUEST="recAPc7latcrSRAI6";REQ="ea7acfc7-938d-44df-8068-72a76aedb64d";PID="aa0ed831-ac8b-4324-8637-ac84e958e942";JOB="spj-9a15d468284b"
FAMILY={13224:"recJyehHEPGiJBE7Y",13225:"recl7NKC80xsAt2pn",13226:"recE47u9pDxfOUAnd",13227:"recV3ERJX3Lhe1YnC",13228:"recAo98Ugi8Vi8oju",13229:"rece5DXyHOWzJamru"}
VERSIONS={"2026-12-16-wabash-native-stamp-4632","2026-12-16-exact-preparation-fair-turn-4632"}
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def emit(event,**kw):print("PINECREST_PRODUCER="+json.dumps({"event":event,**kw},separators=(",",":")),flush=True)
def decision(row):
    if row is None:return "missing"
    if row[0] in ("running","queued"):return "already_admitted"
    need(row[0]=="paused" and row[1] is None and row[2] is None,"uncertain_queue_owner")
    return "paused"
def fixture():
    assert decision(None)=="missing"
    assert decision(("running","x",123,0))=="already_admitted"
    assert decision(("queued",None,None,0))=="already_admitted"
    assert decision(("paused",None,None,8))=="paused"
    try:decision(("paused","x",1,8))
    except RuntimeError:pass
    else:raise AssertionError("unsafe queue owner accepted")
    print("PINECREST_PRODUCER_FIXTURE_PASS")
def main():
    from dotenv import load_dotenv
    import requests
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from studio_produce import workload_governor as g
    need(PIPELINE_RUNNER_CODE_VERSION in VERSIONS and g.enabled() and not g.recovery_read_only_active(),"local_runner_version")
    sb={"apikey":os.environ["SUPABASE_SERVICE_ROLE_KEY"],"Authorization":"Bearer "+os.environ["SUPABASE_SERVICE_ROLE_KEY"]}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    with requests.Session() as session:
        session.trust_env=False
        def get(url,headers=None,params=None):
            r=session.get(url,headers=headers,params=params,timeout=(5,20),allow_redirects=False);need(r.status_code==200,"read_http");return r.json()
        def health():
            h=get("http://127.0.0.1:3350/health");w=get("http://127.0.0.1:3350/admin/workload",rh)
            need(h.get("version")==PIPELINE_RUNNER_CODE_VERSION and h.get("ok") is True and h.get("studio_write_source")==h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and w.get("coordination_store_id")==g.coordination_store_id() and w.get("ok") is True and w.get("enabled") is True,"live_canonical_authority")
            need(w.get("admission_paused") is False and w.get("database_circuit_phase")=="closed" and w.get("smv1_maintenance_active") is False,"governor_hard_fence")
            emit("workload",producer_active=w.get("active_jobs"),worker_active=w.get("active_worker_heavy"),runnable=w.get("runnable_queued_jobs"),reason=w.get("exact_preparation_wait_reason"))
        def rows(table,**filters):
            return get(PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":20,**{k:"eq."+str(v) for k,v in filters.items()}})
        def one(table,**filters):
            a=rows(table,**filters);need(len(a)==1,"exact_identity");return a[0]
        def proof():
            a=one("studio_4632_pinecrest_recovery_audit",parent_id=PID);rep=one("studio_4632_pinecrest_scene8_replacement",scene=8)
            p=one("content_items",id=PID);r=one("production_requests",id=REQ);outs=rows("platform_outputs",content_item_id=PID)
            need(a["state"]=="committed" and rep["state"]=="received" and len(a["evidence"]["provider_receipts"])==8 and a["evidence"]["provider_receipts"][7]==rep["receipt"] and p["voiceover_status"]=="Generated" and p["extras"]["Voiceover_URL"]==a["evidence"]["narration_receipt"]["url"],"recovered_audio_not_exact")
            need(r["airtable_record_id"]==REQUEST and r["production_job"]["job_id"]==JOB and {o["output_number"]:o["airtable_record_id"] for o in outs}==FAMILY,"original_job_family")
            need(all(o["production_approved_at"] is None and o["published_at"] is None for o in outs),"approval_boundary")
            step=r["production_job"]["step"]
            emit("canonical",step=step,ready=sum(o["output_status"]=="Ready for Review" and bool(o["final_file_url"] and o["studio_preview_url"]) for o in outs))
            return step
        def queue():
            path=g.database_path();need(path.is_file(),"coordination_store_missing")
            with sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:
                row=db.execute("SELECT state,token,lease_until,consecutive_yields FROM producer_jobs WHERE request_id=?",(REQUEST,)).fetchone()
            state=decision(row)
            emit("queue",state=row[0] if row else "missing",lease_active=bool(row and row[2] and row[2]>time.time()),lease_seconds_remaining=round(max(0,row[2]-time.time())) if row and row[2] else 0,yields=row[3] if row else 0)
            return state
        health();step=proof();state=queue()
        if step!="stamp" or state=="already_admitted":emit("observe_only",reason="already_admitted_or_checkpoint_advanced");return
        health();need(proof()=="stamp","checkpoint_advanced");state=queue()
        if state=="already_admitted":emit("observe_only",reason="concurrent_admission");return
        # Ordinary service endpoint owns all queue mutations and existing
        # one-shot eligibility checks. No force, direct SQLite edit or POST retry.
        response=session.post("http://127.0.0.1:3350/jobs/studio-produce",headers=rh,json={"production_request_record_id":REQUEST,"resume":False},timeout=60,allow_redirects=False)
        need(response.status_code in (200,202,409),"ordinary_admission_unconfirmed")
        value=response.json();reason=value.get("reason") or value.get("recovery") or "none"
        need(isinstance(reason,str) and re.fullmatch("[A-Za-z0-9_-]{1,100}",reason),"unsafe_response")
        emit("ordinary_admission_response",accepted=value.get("accepted") is True,reason=reason);queue()
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as e:emit("blocked",reason=str(e) if isinstance(e,RuntimeError) and re.fullmatch("[a-z0-9_]+",str(e)) else type(e).__name__);sys.exit(1)
