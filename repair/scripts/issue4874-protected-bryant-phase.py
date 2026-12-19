"""Single fixed Bryant phase through authenticated local Runner, never direct SQL."""
import hashlib
import json
from pathlib import Path
import sys
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler

PHASES = {"inspect", "reserve", "crop", "preview", "rebind"}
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

def run(phase, expected_digest, root):
    from dotenv import dotenv_values
    if phase not in PHASES or len(expected_digest)!=64:
        raise ValueError("phase_scope_unverified")
    runner=root/"Services"/"pipeline-runner"/"service"
    local_source=runner/"item4"/"bryant_replacement_4874.py"
    if not local_source.is_file() or hashlib.sha256(local_source.read_bytes()).hexdigest()!=expected_digest:
        raise ValueError("runner_source_unverified")
    secret=dotenv_values(runner/".env").get("PIPELINE_RUNNER_SHARED_SECRET") or ""
    if not secret:
        raise ValueError("runner_auth_unconfigured")
    opener=build_opener(ProxyHandler({}),NoRedirect)
    req=Request("http://127.0.0.1:3350/admin/workload/bryant-replacement-4874",
                headers={"Accept":"application/json","Content-Type":"application/json","X-Pipeline-Secret":secret},
                data=json.dumps({"phase":phase}).encode(),method="POST")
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
    except Exception:
        # No response/body/credentials emitted. Inspect separate exact durable state before any later mutation.
        print("BRYANT4874_BLOCKED=phase_or_transport_unverified_no_retry",flush=True)
        sys.exit(1)
