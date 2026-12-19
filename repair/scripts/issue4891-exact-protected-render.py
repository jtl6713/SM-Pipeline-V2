"""Protected Ops workflow entry: one explicit exact #4891 operation.

No database credentials are loaded or used here. The authenticated loopback
Runner owns SQL, provider and renderer admission. No retry on ambiguous POST.
"""
import argparse
import json
import os
import re
from pathlib import Path
import requests
from dotenv import dotenv_values

LOCAL="http://127.0.0.1:3350"
GROUPS={"ktown-feed","ktown-story","little-tokyo-feed"}
OUTPUTS={12977,13154,13155,13156,13188,13189,13190,13191,13192}

def target_for(operation,target):
    if operation=="source_preflight" and target=="all-nine": return target
    if operation in ("stage_group","audio_launch_group") and target in GROUPS: return target
    if operation in ("launch_output","harvest_output") and re.fullmatch(r"[0-9]{5}",target) and int(target) in OUTPUTS: return int(target)
    raise ValueError("exact_operation_outside_scope")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--operation",required=True)
    parser.add_argument("--target",required=True)
    parser.add_argument("--source",required=True)
    parser.add_argument("--run-id",required=True)
    args=parser.parse_args()
    target=target_for(args.operation,args.target)
    if not re.fullmatch(r"[0-9]{1,20}",args.run_id): raise ValueError("run_identity_invalid")
    if not re.fullmatch(r"[a-f0-9]{64}",args.source): raise ValueError("source_identity_invalid")
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    secret=env.get("PIPELINE_RUNNER_SHARED_SECRET") or os.environ.get("PIPELINE_RUNNER_SHARED_SECRET")
    if not secret: raise RuntimeError("protected_runner_credential_unavailable")
    with requests.Session() as session:
        session.trust_env=False
        h=session.get(LOCAL+"/health",timeout=15,allow_redirects=False)
        h.raise_for_status();health=h.json()
        if health.get("factory_narration_4891_source")!=args.source:
            raise RuntimeError("protected_runner_source_mismatch")
        if args.operation!="source_preflight" and health.get("factory_narration_4891_enabled") is not True:
            raise RuntimeError("exact_correction_not_activated")
        if (health.get("studio_write_source")!="supabase" or health.get("supabase_pipeline_writes") is not True
                or health.get("recovery_read_only") is not False or health.get("workload_governor_enabled") is not True
                or health.get("airtable_activity",{}).get("any_activity") is not False):
            raise RuntimeError("protected_runner_health_unverified")
        headers={"X-Pipeline-Secret":secret,"X-Studio-4891-Source":args.source}
        w=session.get(LOCAL+"/admin/workload",headers=headers,timeout=15,allow_redirects=False)
        w.raise_for_status();state=w.json()
        if (state.get("enabled") is not True or state.get("database_circuit_phase")!="closed"
                or state.get("admission_paused") is not False or state.get("smv1_maintenance_active") is not False):
            raise RuntimeError("protected_governor_unavailable")
        # Exactly one authorized operation. Never resend after timeout.
        response=session.post(LOCAL+"/admin/factory/narration-4891",headers=headers,json={"operation":args.operation,"target":target},
            timeout=480,allow_redirects=False)
        if response.status_code not in (200,409): raise RuntimeError("exact_runner_operation_unconfirmed")
        result=response.json().get("result")
        if not isinstance(result,dict) or result.get("publishing_authorized") is not False:
            raise RuntimeError("exact_runner_receipt_unverified")
        # Do not print raw provider responses or payloads.
        compact={"operation":args.operation,"target":target,"status":result.get("status","staged" if result.get("accepted") is True else "deferred"),
                 "publishing_authorized":False}
        if args.operation=="source_preflight" and isinstance(result.get("reviews"),list):
            # Persist the compact evidence on the trusted local host only.
            # Public Actions receives fingerprints, never underlying media URLs.
            folder=Path.cwd()/"Services"/"pipeline-runner"/"service"/"logs"
            folder.mkdir(exist_ok=True)
            path=folder/("issue4891-source-preflight-"+args.run_id+".json")
            # Exclusive create: a fresh review must never silently overwrite
            # another run\u0027s evidence receipt. Each explicit protected run
            # gets its uniquely named immutable local proof.
            with path.open("x",encoding="utf-8") as out:
                json.dump(result["reviews"],out,indent=2)
            compact["reviewed_count"]=len(result["reviews"])
            compact["source_evidence_file"]="logs/"+path.name
        if isinstance(result.get("outputs"),list):
            compact["outputs"]=[{k:o[k] for k in ("status","revision_id","job_id") if k in o} for o in result["outputs"]]
        for k in ("revision_id","job_id"):
            if k in result: compact[k]=result[k]
        print("NARRATION_4891="+json.dumps(compact,separators=(",",":")),flush=True)
        if response.status_code!=200: raise RuntimeError("exact_operation_deferred")

if __name__=="__main__":
    try: main()
    except Exception as exc:
        message=str(exc)
        print("NARRATION_4891_BLOCKED="+(message if re.fullmatch(r"[a-z_]+",message) else type(exc).__name__),flush=True)
        raise SystemExit(1)
