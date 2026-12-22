"""Read-only exact deployed duration-contract proof for #4874. No media or DB I/O."""
import datetime,hashlib,json,os,re,stat,subprocess,sys
from pathlib import Path
COMMIT="755f3e3934e5b594562b51319e1cb0529a8c68df"
FILES={
 "src/ChicagoShiningPhotoSequence.tsx": "170a11f29d15c9dbc41b187c6aa73d68c2b28133a8bdf0057b25be0bfe4e6a5d",
 "src/Root.tsx": "865a7268376d9d52724cf614bbb777336eb26b68c32148c34c2b3d1d11f40431",
 "src/photo-sequence-frame-contract.ts": "0f24cfe364d321db97cf3a317d8e0f4abfbe6cfecff5d2088ab57cf9bd07139f",
 "photo-sequence-frame-contract.test.mjs": "dd9366cc06f07faa91ea678ae81a6d014266176b2d6a18854272577961fbf694"
}
CAPACITY_REASONS={"capacity_available","configured_capacity","cpu_pressure","memory_pressure","disk_pressure","cpu_budget","memory_failure_cooldown"}
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services")
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def renderer(h):
    cap=h.get("execution") or {}
    rec=h.get("recommendation") or {}
    need(h.get("ok") is True and h.get("mode")=="execution_reservation_trial" and cap.get("version")==1 and cap.get("enabled") is True and cap.get("configured")==3 and cap.get("exclusive") is False and rec.get("configuredCap")==3 and cap.get("reason") in CAPACITY_REASONS and rec.get("reason") in CAPACITY_REASONS,"renderer_unhealthy_or_changed")
    need(all(type(h.get(k)) is int and h[k]>=0 for k in ("active","preparing","queued")) and all(type(cap.get(k)) is int and 0<=cap[k]<=3 for k in ("reserved","available")) and all(type(rec.get(k)) is int and 0<=rec[k]<=3 for k in ("occupied","effectiveCap","available")) and cap["reserved"]+cap["available"]<=3 and rec["effectiveCap"]==rec["occupied"]+rec["available"],"renderer_capacity_contract_invalid")
    return {"reserved":cap["reserved"],"available":min(cap["available"],rec["available"]),"reason":rec["reason"]}
def workload(w):
    need(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and all(type(w.get(k)) is int and w[k]>=0 for k in ("active_jobs","queued_jobs","active_worker_heavy")),"runner_unhealthy_or_changed")
    return {k:w[k] for k in ("active_jobs","queued_jobs","active_worker_heavy")}
def renderer_token(cfg):
    need(cfg.get("version")==1 and type(cfg.get("version")) is int and isinstance(cfg.get("admission"),str) and re.fullmatch(r"[a-f0-9]{64}",cfg["admission"]) and isinstance(cfg.get("cleanup"),str) and re.fullmatch(r"[a-f0-9]{64}",cfg["cleanup"]) and cfg["admission"]!=cfg["cleanup"],"renderer_auth_config_invalid")
    return cfg["admission"]
def source(root):
    manifest=root/".smv2-deployment.json"
    need(manifest.is_file() and not manifest.is_symlink() and manifest.stat().st_size<=65536,"manifest_unavailable")
    m=json.loads(manifest.read_text(encoding="utf-8-sig"))
    need(m.get("service")=="remotion-renderer" and m.get("deployed_commit")==COMMIT,"runtime_commit_changed")
    for name,hash_value in FILES.items():
        p=root/name
        need(p.is_file() and p.resolve()==p and not p.is_symlink() and p.stat().st_size<=131072,"source_unavailable")
        need(hashlib.sha256(p.read_bytes().replace(b"\r\n",b"\n")).hexdigest()==hash_value,"source_digest_changed")
def fixture():
    h={"ok":True,"mode":"execution_reservation_trial","execution":{"version":1,"enabled":True,"configured":3,"reserved":1,"available":2,"exclusive":False,"reason":"capacity_available"},"recommendation":{"configuredCap":3,"occupied":1,"effectiveCap":3,"available":2,"reason":"capacity_available"},"active":1,"preparing":0,"queued":0}
    w={"ok":True,"enabled":True,"database_circuit_phase":"closed","admission_paused":False,"smv1_maintenance_active":False,"active_jobs":1,"queued_jobs":2,"active_worker_heavy":0}
    renderer(h); assert workload(w)["queued_jobs"]==2
    for v in ({**h,"execution":{**h["execution"],"exclusive":True}},{**h,"recommendation":{**h["recommendation"],"reason":"admission_fenced"}},{**h,"recommendation":{**h["recommendation"],"reason":"telemetry_unavailable_or_stale"}},{**h,"execution":{**h["execution"],"configured":2}},{**h,"queued":False}):
        try: renderer(v)
        except RuntimeError: pass
        else: raise AssertionError("unsafe renderer")
    for v in ({**w,"database_circuit_phase":"open"},{**w,"admission_paused":True},{**w,"active_jobs":False}):
        try: workload(v)
        except RuntimeError: pass
        else: raise AssertionError("unsafe workload")
    assert renderer_token({"version":1,"admission":"a"*64,"cleanup":"b"*64})=="a"*64
    for v in ({"version":1,"admission":"a"*64,"cleanup":"a"*64},{"version":2,"admission":"a"*64,"cleanup":"b"*64},{}):
        try: renderer_token(v)
        except RuntimeError: pass
        else: raise AssertionError("unsafe credential config")
    print("FAILED4874_DURATION_PROOF_FIXTURE_PASS")
def live_proof():
    import requests
    from dotenv import dotenv_values
    root=(ROOT/"Remotion_Renderer").resolve()
    source(root)
    runner_root=ROOT/"pipeline-runner"/"service"
    # Same credential contract as the protected #2846 deployed cutover.
    credential=runner_root/".env.remotion-housekeeping"
    meta=credential.stat()
    need(credential.is_file() and not credential.is_symlink() and not (getattr(meta,"st_file_attributes",0)&getattr(stat,"FILE_ATTRIBUTE_REPARSE_POINT",0)) and meta.st_size<=4096,"renderer_auth_config_unavailable")
    token=renderer_token(json.loads(credential.read_text(encoding="utf-8-sig")))
    secret=dotenv_values(runner_root/".env").get("PIPELINE_RUNNER_SHARED_SECRET") or ""
    need(len(secret)>=24,"workload_auth_unavailable")
    with requests.Session() as s:
        s.trust_env=False
        def get(url,phase,headers=None):
            with s.get(url,headers=headers or {},timeout=(5,12),allow_redirects=False,stream=True) as res:
                need(res.status_code==200,phase+"_unavailable")
                raw=bytearray()
                for chunk in res.iter_content(8192):
                    raw.extend(chunk); need(len(raw)<=131072,phase+"_response_over_budget")
                return json.loads(raw)
        def health():
            c=renderer(get("http://127.0.0.1:3333/internal/render-capacity","renderer_capacity",{"Authorization":"Bearer "+token}))
            raw=get("http://127.0.0.1:3350/admin/workload","runner_workload",{"X-Pipeline-Secret":secret})
            w=workload(raw)
            store_id=raw.get("coordination_store_id")
            need(isinstance(store_id,str) and re.fullmatch(r"[a-f0-9]{64}",store_id),"runner_coordination_identity_unavailable")
            return c,w,store_id
        health()
        result=subprocess.run(["node","--test","--test-reporter=tap","photo-sequence-frame-contract.test.mjs"],cwd=root,capture_output=True,text=True,timeout=30)
        need(result.returncode==0 and re.search(r"(?m)^# pass 4\s*$",result.stdout) and re.search(r"(?m)^# fail 0\s*$",result.stdout),"installed_frame_contract_failed")
        source(root); c,w,store_id=health()
    return {"renderer_commit":COMMIT,"observed_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"source_files_verified":4,"installed_contract_tests":4,"capacity":c,"workload":w,"publication_authorized":False,"render_requests":0,"direct_supabase_queries":0},store_id
def main():
    result,_=live_proof()
    print("FAILED4874_DURATION_PROOF="+json.dumps(result,separators=(",",":")),flush=True)
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:fixture()
        elif not sys.argv[1:]:main()
        else:raise RuntimeError("invalid_arguments")
    except Exception as exc:
        msg=str(exc)
        print("FAILED4874_DURATION_PROOF_BLOCKED="+(msg if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",msg) else type(exc).__name__),flush=True)
        sys.exit(1)
