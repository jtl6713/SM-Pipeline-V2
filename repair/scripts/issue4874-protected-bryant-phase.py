"""Single fixed Bryant phase through authenticated local Runner, never direct SQL."""
import hashlib
import json
from pathlib import Path
import sys
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler
from urllib.error import HTTPError

PHASES = {"inspect", "reserve", "crop", "preview", "rebind", "resume"}
REQUEST = "recaiCRhEnpQKD04a"
ORIGINAL_JOB = "spj-db09a844d8f1"
ALIAS = "rec4874Bryant0001"
KEY = "ITEM4-VARIANT-fill-crop-v2-recaiCRhEnpQKD04a-394d44116a4f4e16a3-4x5-r4874-bryant-geometry-v1"
REVISION = "r4874-bryant-geometry-v1"
OUTPUTS = {"06c449ec-c9e2-4054-a3ca-6d15f2aa81ae", "5b44564f-ff7e-4532-b607-3e8f18f0c391"}
STATES = {"unreserved", "reserved_pending", "ready_uncommitted", "committed"}

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def exact(result):
    outputs = result.get("outputs")
    return (result.get("alias") == ALIAS and result.get("transfer_id") == KEY
            and result.get("revision") == REVISION and isinstance(outputs,list)
            and len(outputs) == 2 and all(isinstance(x,str) for x in outputs)
            and set(outputs) == OUTPUTS)

def validate(phase, response):
    if not isinstance(response,dict) or response.get("ok") is not True or not isinstance(response.get("result"),dict):
        raise ValueError("phase_receipt_unverified")
    r=response["result"]
    if exact(r) and r.get("phase") == "committed" and r.get("eligible") is False:
        return "committed"
    if phase == "inspect" and exact(r) and r.get("phase") in STATES and r.get("eligible") is True:
        return r["phase"]
    if phase == "reserve" and exact(r) and r.get("phase") == "reserve" and r.get("applied") is True:
        return "reserved"
    if phase in {"crop","preview"} and r.get("processed") is not False and r.get("queue_record_id")==ALIAS and r.get("transfer_id")==KEY and r.get("route") in ({"variant_pending", "variant_authority_reuse", "variant_persistent_cache_reuse"} if phase=="crop" else {"preview_pending"}):
        return "phase_returned_readback_required"
    if phase == "rebind":
        receipt,readback=r.get("receipt"),r.get("readback")
        if (isinstance(receipt,dict) and isinstance(readback,dict) and exact(receipt) and exact(readback)
                and receipt.get("phase")=="rebind" and receipt.get("applied") is True
                and readback.get("phase")=="committed" and readback.get("eligible") is False):
            return "committed"
    raise ValueError("phase_receipt_unverified")

def verify_active_worker(receipt, deployments):
    expected=receipt.get("version_id")
    items=deployments.get("result",{}).get("deployments",[])
    versions=items[0].get("versions",[]) if items else []
    if (not isinstance(expected,str) or not expected or receipt.get("core_ok") is not True
            or deployments.get("success") is not True or len(versions)!=1
            or versions[0].get("version_id")!=expected or versions[0].get("percentage")!=100):
        raise ValueError("active_worker_identity_unverified")
    return expected

def validate_resume(response):
    if (not isinstance(response,dict) or response.get("ok") is not True
            or response.get("accepted") is not True or response.get("queued") is not True
            or response.get("production_request_record_id") != REQUEST
            or not isinstance(response.get("job"),dict)
            or response["job"].get("job_id") != ORIGINAL_JOB
            or response.get("deferred_due_to_database_circuit") is True
            or not isinstance(response.get("already_running"),bool)):
        raise ValueError("original_producer_admission_unverified")
    return "already_admitted" if response["already_running"] else "original_producer_queued"

def run(phase, expected_digest, root):
    from dotenv import dotenv_values
    if phase not in PHASES or len(expected_digest)!=64:
        raise ValueError("phase_scope_unverified")
    runner=root/"Services"/"pipeline-runner"/"service"
    secret=dotenv_values(runner/".env").get("PIPELINE_RUNNER_SHARED_SECRET") or ""
    if not secret:
        raise ValueError("runner_auth_unconfigured")
    opener=build_opener(ProxyHandler({}),NoRedirect)
    if phase == "resume":
        # Exact independent committed inspection also verifies the original
        # escalated job, both outputs, production fences and repair identity.
        if run("inspect",expected_digest,root) != "committed":
            raise ValueError("committed_repair_required")
        req=Request("http://127.0.0.1:3350/jobs/studio-produce/resume",
                    headers={"Accept":"application/json","Content-Type":"application/json","X-Pipeline-Secret":secret},
                    data=json.dumps({"production_request_record_id":REQUEST}).encode(),method="POST")
        # One existing governed admission; acceptance is not Factory arrival.
        with opener.open(req,timeout=90) as res:
            raw=res.read(8193)
        if len(raw)>8192:
            raise ValueError("producer_response_too_large")
        return validate_resume(json.loads(raw))
    req=Request("http://127.0.0.1:3350/admin/workload/bryant-replacement-4874",
                headers={"Accept":"application/json","Content-Type":"application/json","X-Pipeline-Secret":secret},
                data=json.dumps({"phase":phase,"runtime_digest":expected_digest}).encode(),method="POST")
    # Exactly one local invocation. No automatic retry on timeout, failure or ambiguity.
    with opener.open(req,timeout=195) as res:
        raw=res.read(8193)
    if len(raw)>8192:
        raise ValueError("phase_response_too_large")
    return validate(phase,json.loads(raw))

if __name__=="__main__":
    try:
        if len(sys.argv)!=3:raise ValueError("phase_scope_unverified")
        phase=sys.argv[1];state=run(phase,sys.argv[2],Path.cwd())
        print("BRYANT4874_PHASE="+json.dumps({"phase":phase,"state":state,"publishing_authorized":False},separators=(",",":")),flush=True)
    except HTTPError as exc:
        # Report only fixed local endpoint safety classifications, never bodies.
        error="phase_or_transport_unverified_no_retry"
        try:
            raw=exc.read(8193)
            response=json.loads(raw) if len(raw)<=8192 else {}
            code=response.get("error") if isinstance(response,dict) else None
            if code in {"replacement_admission_deferred","replacement_runtime_identity_unverified","replacement_unconfirmed_readback_required","runner_auth_unconfigured","invalid_replacement_request"}:
                error=code
        except Exception:
            pass
        print("BRYANT4874_BLOCKED="+error,flush=True)
        sys.exit(1)
    except Exception:
        # No response/body/credentials emitted. Inspect separate exact durable state before any later mutation.
        print("BRYANT4874_BLOCKED=phase_or_transport_unverified_no_retry",flush=True)
        sys.exit(1)
