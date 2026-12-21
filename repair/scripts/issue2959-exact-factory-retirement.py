"""One protected owner-approved exact-output retirement invocation. No SQL, scans, provider or media I/O."""
import json, os, sys
from pathlib import Path

PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
NUMBERS={12977,13154,13155,13156,13188,13189,13190,13191,13192}

def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def checked(data,apply):
    require(isinstance(data,dict) and data.get("schema")=="studio.factory-exact-retirement.1"
            and data.get("apply") is apply and isinstance(data.get("outputs"),list),"receipt_shape")
    out=data["outputs"]
    require(len(out)<=9 and len({x.get("record_id") for x in out})==len(out)
            and all(x.get("output_number") in NUMBERS and isinstance(x.get("record_id"),str)
                    and x.get("disposition") in ("eligible","blocked","retired","already_retired") for x in out),"receipt_identity")
    require(len({x["output_number"] for x in out})==len(out),"duplicate_output")
    if not apply:
        require({x["output_number"] for x in out}==NUMBERS
                and all(x["disposition"]!="retired" for x in out),"incomplete_inspection")
    return out

def select_expected(rows):
    eligible={x["record_id"]:x["expected_updated_at"] for x in rows if x["disposition"]=="eligible"}
    require(all(isinstance(v,str) and v for v in eligible.values()),"missing_version")
    return eligible

def selftest():
    rows=[{"output_number":i,"record_id":"rec"+str(i),"disposition":"eligible" if i==13188 else "blocked",
           "expected_updated_at":"2026-12-19T16:00:00Z" if i==13188 else None} for i in NUMBERS]
    data={"schema":"studio.factory-exact-retirement.1","apply":False,"outputs":rows}
    assert select_expected(checked(data,False))=={"rec13188":"2026-12-19T16:00:00Z"}
    try:
        checked(dict(data,outputs=rows[:-1]),False)
    except RuntimeError:
        pass
    else:
        raise AssertionError("partial inspection accepted")
    print("FACTORY_RETIRE_FIXTURE_PASS")

def main(apply):
    import requests
    from dotenv import load_dotenv
    load_dotenv(RUNNER/".env",override=False)
    require(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"canonical_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    secret=os.environ["PIPELINE_RUNNER_SHARED_SECRET"]
    require(len(key)>=32 and len(secret)>=24,"credential_unverified")
    with requests.Session() as s:
        s.trust_env=False
        def health():
            h=s.get("http://127.0.0.1:3350/health",timeout=10,allow_redirects=False).json()
            w=s.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":secret},timeout=10,allow_redirects=False)
            require(w.status_code==200 and h.get("factory_narration_4891_enabled") is False,"correction_lease_unverified")
            d=w.json()
            require(d.get("ok") is True and d.get("enabled") is True and d.get("database_circuit_phase")=="closed"
                    and d.get("admission_paused") is False and d.get("smv1_maintenance_active") is False
                    and all(type(d.get(k)) is int and d[k]==0 for k in ("active_jobs","queued_jobs","active_worker_heavy")),"runner_not_idle")
        def rpc(do_apply,expected):
            r=s.post(PROJECT+"/rest/v1/rpc/studio_factory_exact_retire_2959",
                     headers={"apikey":key,"Authorization":"Bearer "+key},json={"p_apply":do_apply,"p_expected":expected},
                     timeout=20,allow_redirects=False)
            require(r.status_code==200,"retirement_rpc_unconfirmed")
            require(len(r.content)<=16384,"receipt_response_budget")
            return checked(r.json(),do_apply)
        health()
        prior=rpc(False,{})
        print("FACTORY_RETIRE_INSPECT="+json.dumps(prior,separators=(",",":")),flush=True)
        if not apply:
            return
        expected=select_expected(prior)
        if not expected:
            print("FACTORY_RETIRE_RESULT="+json.dumps({"applied":0,"outputs":prior},separators=(",",":")),flush=True)
            return
        health()
        receipt=rpc(True,expected)
        require({x["record_id"] for x in receipt}==set(expected),"apply_membership_changed")
        # No speculative replay on ambiguous ACK. Fresh independent readback.
        final=rpc(False,{})
        verified={x["record_id"] for x in final if x["disposition"]=="already_retired"}
        stated={x["record_id"] for x in receipt if x["disposition"] in ("retired","already_retired")}
        require(stated<=verified,"retirement_readback_unverified")
        print("FACTORY_RETIRE_RESULT="+json.dumps({"applied":sum(x["disposition"]=="retired" for x in receipt),
             "outputs":final},separators=(",",":")),flush=True)

if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:selftest()
        elif sys.argv[1:]==["--inspect"]:main(False)
        elif sys.argv[1:]==["--apply-owner-discard"]:main(True)
        else:raise RuntimeError("unexpected_arguments")
    except Exception as exc:
        msg=str(exc)
        print("FACTORY_RETIRE_BLOCKED="+(msg if isinstance(exc,RuntimeError) and msg.replace("_","").isalnum() else type(exc).__name__),flush=True)
        sys.exit(1)
