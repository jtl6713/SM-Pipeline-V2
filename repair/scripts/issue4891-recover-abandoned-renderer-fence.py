"""One exact 4891 cleanup of the maintenance lease abandoned by a timed-out Ops job.
Uses the existing authenticated loopback CAS end endpoint, never SQLite writes.
The renderer's independently expiring gate must already be open. No publishing.
"""
import datetime as dt
from contextlib import closing
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import sys
import time
from urllib.request import Request,build_opener,ProxyHandler,HTTPRedirectHandler

JOB="87468aa0-d96c-43ce-9094-836f7c889010"
START="2026-12-19T07:17:22.125Z"
FINISH="2026-12-19T07:22:22.531Z"
UNTIL=1797666452.9514153
OLD="43abd5b7240f56ecda4e7118ace04458aa9a2c36"
CHECKPOINT="2d7f0f5ed8adfa9238d3cd278418cb82d6e3a7b70685b6ff33634d3a26a57929"
LEGACY="6ecef1180b348caac48c39b2bc15bad54624989234124b70c396b0b8afcedd1f"
COUNTERS=("remotionActiveRenders","remotionInFlightJobs","remotionPreparingJobs","remotionQueuedRenders")
OWNER=re.compile(r"[a-f0-9]{32}\Z")

def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def seconds(x):return dt.datetime.fromisoformat(x.replace("Z","+00:00")).timestamp()
def audit_valid(entries):
    found=[(at,j) for at,j in entries if j.get("jobId")==JOB]
    return (len(found)==2 and found[0][0]==START and found[0][1].get("event")=="start"
      and found[1][0]==FINISH and found[1][1].get("event")=="finish"
      and found[1][1].get("status")=="failed" and found[1][1].get("exitCode")==1
      and 300<=seconds(FINISH)-seconds(START)<=303
      and seconds(START)<UNTIL-1800<seconds(FINISH))
def render_safe(h):
    return (isinstance(h,dict) and h.get("ok") is True and h.get("version")=="2026-12-09-4403-concurrent-memory-v1"
      and h.get("remotionMaxConcurrent")==3 and h.get("remotionExecutionCapacity",{}).get("configured")==3
      and h.get("admissionFence",{}).get("admissionClosed") is False
      and h.get("admissionFence",{}).get("activeAcceptedOperations")==0
      and all(type(h.get(k)) is int and h[k]==0 for k in COUNTERS))
def workload_safe(w):
    slots=w.get("active_resource_slots",{})
    return (w.get("ok") is True and w.get("enabled") is True and w.get("active_jobs")==0
      and all(type(slots.get(k)) is int and slots[k]==0 for k in ("worker_heavy","smv1_drain","photo_group","transfer","ratio")))
def recover(*,audit,manifest,checkpoint_sha,legacy_sha,renderer,workload,lease,end,now):
    need(audit_valid(audit),"audit_identity_unverified")
    need(manifest==OLD and checkpoint_sha==CHECKPOINT and legacy_sha==LEGACY,"archive_or_runtime_identity_changed")
    need(render_safe(renderer()),"renderer_fence_not_open_or_active")
    w=workload();need(workload_safe(w),"runner_workload_unverified")
    row=lease()
    if row is None:
        need(w.get("smv1_maintenance_active") is False,"absent_lease_disagrees")
        return "already_absent"
    token,until=row
    need(type(until) in (int,float) and until==UNTIL,"other_maintenance_lease")
    if until<=now():
        need(w.get("smv1_maintenance_active") is False,"expired_lease_disagrees")
        return "expired"
    need(w.get("smv1_maintenance_active") is True and isinstance(token,str) and OWNER.fullmatch(token),"exact_active_owner_unverified")
    need(end(token) is True,"maintenance_end_not_confirmed")
    # Same local state read and independent authenticated workload readback.
    after=workload()
    need(lease() is None and workload_safe(after) and after.get("smv1_maintenance_active") is False,"maintenance_release_unverified")
    need(render_safe(renderer()),"renderer_post_cleanup_unverified")
    return "released"

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*a,**k):return None

def main():
    from dotenv import dotenv_values
    root=Path.cwd()
    renderer_root=root/"Services"/"Remotion_Renderer"
    runner=root/"Services"/"pipeline-runner"/"service"
    audit_path=root/"Deployment Logs"/"Local Services"/"ops-shell-audit.log"
    need(renderer_root.is_dir() and runner.is_dir() and audit_path.is_file(),"runtime_layout_invalid")
    with audit_path.open("rb") as f:
        f.seek(max(0,audit_path.stat().st_size-2*1024*1024));raw=f.read()
    entries=[]
    for line in raw.splitlines():
        if JOB.encode() not in line:continue
        m=re.fullmatch(rb"\[([^]]+)\] (.*)",line)
        if m:entries.append((m[1].decode(),json.loads(m[2])))
    cfg=dotenv_values(runner/".env")
    secret=cfg.get("PIPELINE_RUNNER_SHARED_SECRET") or ""
    db_path=Path(cfg.get("STUDIO_GOVERNOR_DB_PATH") or "")
    need(secret and db_path.is_absolute() and db_path.is_file(),"local_governor_credentials_unverified")
    def lease():
        with closing(sqlite3.connect(db_path.as_uri()+"?mode=ro",uri=True,timeout=2)) as db:
            return db.execute("SELECT token,until_at FROM smv1_maintenance WHERE singleton=1").fetchone()
    opener=build_opener(ProxyHandler({}),NoRedirect)
    def local(port,path,body=None):
        headers={"Accept":"application/json"}
        if port==3350:headers["X-Pipeline-Secret"]=secret
        if body is not None:headers["Content-Type"]="application/json"
        with opener.open(Request(f"http://127.0.0.1:{port}"+path,headers=headers,
           data=json.dumps(body).encode() if body is not None else None),timeout=15) as res:
            raw=res.read(4000001)
        need(len(raw)<=4000000,"loopback_response_size")
        return json.loads(raw)
    def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
    def end(token):
        return local(3350,"/admin/workload/smv1-maintenance",{"action":"end","token":token}).get("ok") is True
    def workload():return local(3350,"/admin/workload")
    def renderer():return local(3333,"/health")
    manifest=json.loads((renderer_root/".smv2-deployment.json").read_bytes())["deployed_commit"]
    status=recover(audit=entries,manifest=manifest,
        checkpoint_sha=digest(renderer_root/"render-props"/"terminal-handoff-durable-v2.json"),
        legacy_sha=digest(renderer_root/"render-props"/"terminal-status-handoff-4403.json"),
        renderer=renderer,workload=workload,lease=lease,end=end,now=time.time)
    print("REMOTION4891_FENCE_RECOVERY="+json.dumps({"status":status,"job":JOB,"publishing_authorized":False},separators=(",",":")),flush=True)

if __name__=="__main__":
    try:main()
    except RuntimeError as exc:
        # Never log owner tokens, arbitrary exception/body or environment data.
        reason=str(exc)
        print("REMOTION4891_FENCE_BLOCKED="+(reason if re.fullmatch(r"[a-z_]{1,80}",reason) else "unclassified"),flush=True);sys.exit(1)
    except Exception:
        print("REMOTION4891_FENCE_BLOCKED=local_transport_or_state_unverified",flush=True);sys.exit(1)
