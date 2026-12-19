"""Protected Ops workflow entry: one explicit exact #4891 operation.

No database credentials are loaded or used here. The authenticated loopback
Runner owns SQL, provider and renderer admission. No retry on ambiguous POST.
"""
import argparse
import json
import os
import re
import uuid
from datetime import datetime,timezone,timedelta
from pathlib import Path
import requests
from dotenv import dotenv_values

LOCAL="http://127.0.0.1:3350"
GROUPS={"ktown-feed","ktown-story","little-tokyo-feed"}
OUTPUTS={12977,13154,13155,13156,13188,13189,13190,13191,13192}

def target_for(operation,target):
    if operation in ("source_preflight","activate_lease","deactivate_lease") and target=="all-nine": return target
    if operation in ("stage_group","audio_launch_group") and target in GROUPS: return target
    if operation in ("launch_output","harvest_output") and re.fullmatch(r"[0-9]{5}",target) and int(target) in OUTPUTS: return int(target)
    raise ValueError("exact_operation_outside_scope")

def write_lease(args,enabled):
    folder=Path.cwd()/"Services"/"pipeline-runner"/"service"/"logs"
    if not folder.is_dir() or folder.is_symlink(): raise RuntimeError("activation_lease_directory_invalid")
    now=datetime.now(timezone.utc)
    lease={"schema":"studio.4891-execution-lease.1","scope":"exact-la-nine","source_sha256":args.source,
        "manifest_sha256":args.manifest_sha if enabled else "0"*64,"review_run_id":args.run_id,
        "issued_at":now.isoformat(),"expires_at":(now+timedelta(hours=2) if enabled else now).isoformat(),
        "enabled":enabled,"publishing_authorized":False}
    # History is unique per approved workflow run; a lost ACK is reconciled
    # using this receipt, never by creating a second lease implicitly.
    audit=folder/("issue4891-execution-lease-"+args.run_id+".json")
    with audit.open("x",encoding="utf-8") as out:
        json.dump(lease,out,separators=(",",":"))
        out.flush();os.fsync(out.fileno())
    active=folder/"issue4891-active-lease.json"
    tmp=folder/("issue4891-lease-"+uuid.uuid4().hex+".tmp")
    try:
        with tmp.open("x",encoding="utf-8") as out:
            json.dump(lease,out,separators=(",",":"))
            out.flush();os.fsync(out.fileno())
        os.replace(tmp,active)
    finally:
        if tmp.exists(): tmp.unlink()
    return lease

def verify_lease(session,args,lease):
    verified=session.get(LOCAL+"/health",timeout=15,allow_redirects=False)
    verified.raise_for_status()
    check=verified.json()
    if check.get("factory_narration_4891_enabled") is not lease["enabled"] or check.get("factory_narration_4891_source")!=args.source:
        raise RuntimeError("activation_health_readback_unverified")
    print("NARRATION_4891="+json.dumps({"operation":args.operation,"target":"all-nine",
        "status":"activated" if lease["enabled"] else "deactivated","expires_at":lease["expires_at"],
        "publishing_authorized":False},separators=(",",":")),flush=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--operation",required=True)
    parser.add_argument("--target",required=True)
    parser.add_argument("--source",required=True)
    parser.add_argument("--run-id",required=True)
    parser.add_argument("--manifest-sha",default="")
    args=parser.parse_args()
    target=target_for(args.operation,args.target)
    if not re.fullmatch(r"[0-9]{1,20}",args.run_id): raise ValueError("run_identity_invalid")
    if not re.fullmatch(r"[a-f0-9]{64}",args.source): raise ValueError("source_identity_invalid")
    if args.operation=="activate_lease":
        if not re.fullmatch(r"[a-f0-9]{64}",args.manifest_sha): raise ValueError("reviewed_manifest_sha_invalid")
    elif args.manifest_sha: raise ValueError("unexpected_manifest_sha")
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    secret=env.get("PIPELINE_RUNNER_SHARED_SECRET") or os.environ.get("PIPELINE_RUNNER_SHARED_SECRET")
    if not secret: raise RuntimeError("protected_runner_credential_unavailable")
    with requests.Session() as session:
        session.trust_env=False
        h=session.get(LOCAL+"/health",timeout=15,allow_redirects=False)
        h.raise_for_status();health=h.json()
        if health.get("factory_narration_4891_source")!=args.source:
            raise RuntimeError("protected_runner_source_mismatch")
        if args.operation=="deactivate_lease":
            # Cleanup does not require healthy database/governor admission.
            verify_lease(session,args,write_lease(args,False))
            return
        if args.operation=="activate_lease":
            if health.get("factory_narration_4891_enabled") is not False:
                raise RuntimeError("exact_activation_already_active_or_unknown")
        elif args.operation!="source_preflight" and health.get("factory_narration_4891_enabled") is not True:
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
        if args.operation=="activate_lease":
            verify_lease(session,args,write_lease(args,True))
            return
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
