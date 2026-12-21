"""Read actual exact-preparation reason before invoking only the original single-attempt script."""
import json,os,runpy,sys,time
from pathlib import Path
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
REASONS={"admission_paused","database_circuit","maintenance","database_probe","preparation_owned","active_producer","active_worker","external_r3_active","reserved_fanout_turn","runnable_fifo_turn"}
def report(w):
    if w.get("ok") is not True or w.get("enabled") is not True or "exact_preparation_wait_reason" not in w:raise RuntimeError("unverified_workload")
    reason=w["exact_preparation_wait_reason"]
    if reason is not None and reason not in REASONS:raise RuntimeError("unknown_preparation_reason")
    resources=w.get("active_resource_slots")
    if not isinstance(resources,dict) or type(resources.get("transfer")) is not int or resources["transfer"]<0:raise RuntimeError("unverified_transfer_capacity")
    counts={"active_transfer":resources["transfer"]}
    for k in ("active_jobs","active_worker_heavy","runnable_queued_jobs","active_exact_preparation","combined_heavy_active","worker_heavy_limit"):
        v=w.get(k)
        if type(v) is int and v>=0:counts[k]=v
    return {"reason":reason,"admission_paused":w.get("admission_paused") is True,"database_circuit_phase":w.get("database_circuit_phase") if w.get("database_circuit_phase") in ("closed","open","half_open") else "unknown","smv1_maintenance_active":w.get("smv1_maintenance_active") is True,**counts}
def eligible(row):return row["reason"] is None and row["active_transfer"]==0 and not row["admission_paused"] and row["database_circuit_phase"]=="closed" and not row["smv1_maintenance_active"]
if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:
        a=report({"ok":True,"enabled":True,"exact_preparation_wait_reason":"active_producer","active_jobs":1,"database_circuit_phase":"closed","active_resource_slots":{"transfer":0}})
        assert not eligible(a) and a["reason"]=="active_producer"
        a=report({"ok":True,"enabled":True,"exact_preparation_wait_reason":None,"database_circuit_phase":"closed","active_resource_slots":{"transfer":0}})
        assert eligible(a)
        assert not eligible({**a,"active_transfer":1})
        for bad in ({},{"transfer":-1},{"transfer":"0"}):
            try:report({"ok":True,"enabled":True,"exact_preparation_wait_reason":None,"active_resource_slots":bad});raise AssertionError("invalid transfer count accepted")
            except RuntimeError:pass
        try:report({"ok":True,"enabled":True});raise AssertionError("missing reason")
        except RuntimeError:pass
        print("PINECREST_ADMISSION_GATE_FIXTURE_PASS")
    else:
        from dotenv import load_dotenv
        import requests
        load_dotenv(RUNNER/".env",override=False)
        if not os.environ.get("PIPELINE_RUNNER_SHARED_SECRET"):raise RuntimeError("runner_credential_unavailable")
        with requests.Session() as session:
            session.trust_env=False
            for n in range(7):
                r=session.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},timeout=(5,10),allow_redirects=False)
                r.raise_for_status()
                row=report(r.json())
                print("PINECREST_PREPARATION_STATUS="+json.dumps(row,separators=(",",":")),flush=True)
                if eligible(row):
                    print("PINECREST_PREPARATION_READY",flush=True)
                    original=sys.argv[1]
                    sys.argv=[original]
                    runpy.run_path(original,run_name="__main__")
                    break
                if n<6:time.sleep(5)
            else:
                print('PINECREST_PREPARATION_NOT_READY',flush=True)
