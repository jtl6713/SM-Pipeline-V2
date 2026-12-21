"""Protected, single-invocation retirement of five reviewed K-Town revisions."""
import hashlib, json, os, sys
from pathlib import Path
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
RENDER=ROOT/"Remotion_Renderer"
RUNNER=ROOT/"pipeline-runner"/"service"
ATTACHED="1a6c7049-f695-40d8-97df-36986b9c53d0"
BOUND="4e53508c-a715-42c2-873b-53abd1e91370"
JOB="job-20261219042124-4aa06b7d-c433638d455d3b6b8462f7922c80d6e8"
NUMBERS=set(range(13188,13193))
def require(value, reason):
    if not value: raise RuntimeError(reason)
def file_for(root,kind,identity):
    folder=root/kind
    require(folder.is_dir() and not folder.is_symlink() and folder.resolve()==folder,"unsafe_receipt_directory")
    return folder/(hashlib.sha256(identity.encode()).hexdigest()+".json")
def read_receipt(path):
    require(path.is_file() and not path.is_symlink() and path.stat().st_size<=4096 and path.resolve()==path,"unsafe_receipt")
    return json.loads(path.read_text(encoding="utf-8"))
def evidence(root):
    admission=read_receipt(file_for(root,"selected-photo-render-admission-v1",ATTACHED))
    terminal=read_receipt(file_for(root,"selected-photo-terminal-journal-v1",JOB))
    absent=file_for(root,"selected-photo-render-admission-v1",BOUND)
    require(not os.path.lexists(absent),"bound_admission_exists")
    require(admission.get("schema")==1 and admission.get("claim")==ATTACHED and admission.get("jobId")==JOB
            and terminal.get("schema")==1 and terminal.get("claim")==ATTACHED and terminal.get("jobId")==JOB
            and terminal.get("status")=="completed" and terminal.get("filename")==admission.get("filename")
            and terminal.get("admissionDigest")==admission.get("digest"),"terminal_identity_unverified")
    return terminal
def validate(result):
    require(result.get("schema")=="studio.ktown-discard.1","receipt_shape")
    rows=result.get("outputs",[])
    require(len(rows)==5 and {r.get("output_number") for r in rows}==NUMBERS
            and all(r.get("disposition") in ("retired","already_retired") for r in rows),"retirement_result")
    return rows
def selftest():
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        root=Path(td).resolve()
        for d in ("selected-photo-render-admission-v1","selected-photo-terminal-journal-v1"):
            (root/d).mkdir()
        a={"schema":1,"claim":ATTACHED,"jobId":JOB,"filename":"test","digest":"d"}
        t={"schema":1,"claim":ATTACHED,"jobId":JOB,"filename":"test","admissionDigest":"d","status":"completed"}
        file_for(root,"selected-photo-render-admission-v1",ATTACHED).write_text(json.dumps(a))
        file_for(root,"selected-photo-terminal-journal-v1",JOB).write_text(json.dumps(t))
        assert evidence(root)==t
        file_for(root,"selected-photo-render-admission-v1",BOUND).write_text("{}")
        try: evidence(root)
        except RuntimeError as e: assert str(e)=="bound_admission_exists"
        else: raise AssertionError("accepted bound admission")
    assert len(validate({"schema":"studio.ktown-discard.1","outputs":[{"output_number":n,"disposition":"retired"} for n in NUMBERS]}))==5
    print("KTOWN_DISCARD_FIXTURE_PASS")
def main():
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
            h=s.get("http://127.0.0.1:3350/health",timeout=10,allow_redirects=False)
            w=s.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":secret},timeout=10,allow_redirects=False)
            require(h.status_code==200 and w.status_code==200 and h.json().get("factory_narration_4891_enabled") is False,"correction_lease_unverified")
            d=w.json()
            require(d.get("ok") is True and d.get("enabled") is True and d.get("database_circuit_phase")=="closed"
                    and d.get("admission_paused") is False and d.get("smv1_maintenance_active") is False
                    and all(type(d.get(k)) is int and d[k]==0 for k in ("active_jobs","queued_jobs","active_worker_heavy")),"runner_not_idle")
        def rpc(name,body):
            r=s.post(PROJECT+"/rest/v1/rpc/"+name,headers={"apikey":key,"Authorization":"Bearer "+key},json=body,timeout=20,allow_redirects=False)
            require(r.status_code==200 and len(r.content)<=16384,"rpc_unconfirmed")
            return r.json()
        health()
        proof=evidence(RENDER)
        health()
        require(evidence(RENDER)==proof,"host_evidence_changed")
        result=rpc("studio_2959_discard_ktown_revisions",{"p_evidence":{"schema":"studio.ktown-discard-host.1",
            "correction_disabled":True,"runner_idle":True,"bound_admission_absent":True,"terminal":proof}})
        rows=validate(result)
        # Independent existing nine-ID receipt, no scan, replay or media transfer.
        readback=rpc("studio_factory_exact_retire_2959",{"p_apply":False,"p_expected":{}})
        check=[r for r in readback.get("outputs",[]) if r.get("output_number") in NUMBERS]
        require(readback.get("schema")=="studio.factory-exact-retirement.1" and len(check)==5
                and {r["output_number"] for r in check}==NUMBERS and all(r.get("disposition")=="already_retired" for r in check),"retirement_readback_unverified")
        print("KTOWN_DISCARD_RESULT="+json.dumps({"outputs":rows,"verified":True},separators=(",",":")),flush=True)
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]: selftest()
        elif sys.argv[1:]==["--apply-owner-discard"]: main()
        else: raise RuntimeError("unexpected_arguments")
    except Exception as exc:
        msg=str(exc)
        print("KTOWN_DISCARD_BLOCKED="+(msg if isinstance(exc,RuntimeError) and msg.replace("_","").isalnum() else type(exc).__name__),flush=True)
        sys.exit(1)
