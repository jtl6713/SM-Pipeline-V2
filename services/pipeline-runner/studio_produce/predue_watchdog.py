"""Independent #3159 qualification catch-up on the canonical Windows Runner.

No GitHub Actions dispatch, remote script download, scheduling or provider calls.
The exact previously reviewed qualification code is packaged from the protected
deployment's isolated Git worktree. It owns the same cross-process resource
lease as the GitHub/Ops invocation and rechecks durable heartbeat after admission.
An unknown prior mutation is never automatically replayed.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import subprocess
import sys
import threading
import time
from pathlib import Path

logger = logging.getLogger("pipeline-runner.predue-watchdog")
ROOT = Path(__file__).resolve().parents[1]
PACKAGE = "qualification_runtime"
CORE = "issue3096-historical-qualify.py"
AUDIT = "issue3159-predue-evidence.py"
MANIFEST = "source-manifest.json"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
FLAG = "STUDIO_3159_LOCAL_QUALIFICATION_CATCHUP_ENABLED"
INTERVAL_SECONDS = 15 * 60
PROCESS_TIMEOUT_SECONDS = 15 * 60
_START_LOCK = threading.Lock()
_STARTED = False

def activation_requested(root=ROOT, *, environ=None, platform=None):
    """Protected release opt-in; an explicit host override always wins.

    This startup probe does not authorize work. Every execution still checks
    the exact deployed commit, managed files and source hashes in load_package.
    """
    env = os.environ if environ is None else environ
    platform = os.name if platform is None else platform
    if platform != "nt" or env.get("SUPABASE_URL", "").rstrip("/") != PROJECT:
        return False
    if FLAG in env:
        return env[FLAG] == "true"
    try:
        with (Path(root) / PACKAGE / MANIFEST).open("rb") as handle:
            raw = handle.read(16385)
        if len(raw) > 16384:
            return False
        manifest = json.loads(raw.decode("utf-8-sig"))
        return (isinstance(manifest, dict) and manifest.get("schema_version") == 1
                and manifest.get("qualification_enabled") is True
                and manifest.get("local_catchup_enabled") is True)
    except (OSError, ValueError, TypeError):
        return False


def enabled():
    return activation_requested()

def load_package(root):
    root=Path(root).resolve()
    directory=root/PACKAGE
    manifest=json.loads((directory/MANIFEST).read_text(encoding="utf-8-sig"))
    deployed=json.loads((root/".smv2-deployment.json").read_text(encoding="utf-8-sig"))
    commit=manifest.get("source_commit")
    managed={str(x).replace(chr(92),"/") for x in deployed.get("managed_files",[])}
    expected={PACKAGE+"/"+name for name in (CORE,AUDIT,MANIFEST)}
    if (manifest.get("schema_version")!=1 or manifest.get("qualification_enabled") is not True
        or not isinstance(commit,str) or not re.fullmatch(r"[a-f0-9]{40}",commit)
        or deployed.get("service")!="pipeline-runner" or deployed.get("deployed_commit")!=commit
        or not expected<=managed or set(manifest.get("sha256",{}))!={CORE,AUDIT}):
        raise ValueError("qualification_deployment_unverified")
    for name in (CORE,AUDIT):
        file=directory/name
        if file.resolve().parent!=directory.resolve() or not 0<file.stat().st_size<=1024*1024:
            raise ValueError("qualification_source_path_invalid")
        digest=hashlib.sha256(file.read_bytes()).hexdigest()
        if manifest["sha256"][name]!=digest:
            raise ValueError("qualification_source_hash_mismatch")
    return directory,commit

def local_run_id(now_ns):
    # Reserved numeric namespace, distinct from real Actions workflow IDs.
    # A new execution uses a fresh ID; the previous mutation is never replayed.
    value=str(9*10**19+now_ns//100)
    if not re.fullmatch(r"9[0-9]{19}",value):
        raise ValueError("local_execution_identity_invalid")
    return value

def run_once(root=ROOT, *, process=subprocess.run, clock_ns=time.time_ns):
    directory,commit=load_package(root)
    run=local_run_id(clock_ns())
    root=Path(root).resolve()
    if root.name.lower()!="service" or root.parent.name.lower()!="pipeline-runner" or root.parent.parent.name.lower()!="services":
        raise ValueError("qualification_runner_layout_invalid")
    result=process([sys.executable,"-u",str(directory/AUDIT),"--core",str(directory/CORE),
                    "--commit",commit,"--run",run,"--qualify-predue","--durable-heartbeat","--catch-up"],
                   cwd=root.parents[2],capture_output=True,text=True,timeout=PROCESS_TIMEOUT_SECONDS,
                   check=False)
    if result.returncode!=0:
        return {"status":"execution_failed_no_replay","exit_code":result.returncode,"local_run":run}
    lines=result.stdout.splitlines()
    skips=[x for x in lines if x.startswith("ISSUE3159_LOCAL_CATCHUP=")]
    evidence=[x for x in lines if x.startswith("ISSUE3159_PREDUE_EVIDENCE=")]
    if len(skips)==1 and not evidence:
        row=json.loads(skips[0].split("=",1)[1])
        allowed={"fresh","running","partial_cooldown","stalled_requires_reconciliation",
                 "unconfirmed_requires_reconciliation","invalid_heartbeat"}
        if row.get("status")=="not_admitted" and row.get("reason") in allowed:
            return {"status":"not_admitted","reason":row["reason"]}
    if len(evidence)!=1 or skips:
        return {"status":"execution_unconfirmed_no_replay","local_run":run}
    row=json.loads(evidence[0].split("=",1)[1])
    outcomes=row.get("outcomes")
    selected=row.get("selected")
    writes=row.get("qualification_writes")
    if (row.get("workflow_run")!=run or row.get("source_commit")!=commit
        or row.get("publication_authorized") is not False or row.get("provider_writes")!=0
        or row.get("schedule_writes")!=0 or not isinstance(outcomes,list)
        or type(selected) is not int or not 0<=len(outcomes)<=selected<=12
        or type(writes) is not int or writes!=row.get("output_writes")
        or writes!=sum(isinstance(o,dict) and o.get("qualification_state")=="committed" for o in outcomes)
        or any(not isinstance(o,dict) or o.get("qualification_state")=="unconfirmed" for o in outcomes)):
        return {"status":"execution_unconfirmed_no_replay","local_run":run}
    return {"status":"complete" if len(outcomes)==selected else "partial",
            "local_run":run,"source_commit":commit,"selected":selected,"inspected":len(outcomes),
            "qualification_writes":writes}

def _loop():
    # Deployment records the manifest only after health verification. Never
    # race a just-started service against its still-old deployment record.
    time.sleep(60)
    while enabled():
        try:
            outcome=run_once()
            logger.info("3159_LOCAL_QUALIFICATION_CATCHUP %s",json.dumps(outcome,separators=(",",":")))
        except subprocess.TimeoutExpired:
            logger.warning("3159_LOCAL_QUALIFICATION_CATCHUP execution_timeout_no_replay")
        except Exception as exc:
            # Never emit child stderr, credentials, paths or arbitrary response bodies.
            logger.warning("3159_LOCAL_QUALIFICATION_CATCHUP deferred class=%s",type(exc).__name__)
        time.sleep(INTERVAL_SECONDS)

def start_consumer():
    global _STARTED
    if not enabled():
        return False
    with _START_LOCK:
        if _STARTED:
            return False
        _STARTED=True
        threading.Thread(target=_loop,name="3159-local-qualification-watchdog",daemon=True).start()
        return True
