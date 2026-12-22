"""Read-only exact deployed duration-contract proof for #4874. No media or DB I/O."""
import datetime,hashlib,json,os,re,subprocess,sys
from pathlib import Path
COMMIT="755f3e3934e5b594562b51319e1cb0529a8c68df"
FILES={
 "src/ChicagoShiningPhotoSequence.tsx": "170a11f29d15c9dbc41b187c6aa73d68c2b28133a8bdf0057b25be0bfe4e6a5d",
 "src/Root.tsx": "865a7268376d9d52724cf614bbb777336eb26b68c32148c34c2b3d1d11f40431",
 "src/photo-sequence-frame-contract.ts": "0f24cfe364d321db97cf3a317d8e0f4abfbe6cfecff5d2088ab57cf9bd07139f",
 "photo-sequence-frame-contract.test.mjs": "dd9366cc06f07faa91ea678ae81a6d014266176b2d6a18854272577961fbf694"
}
VERSION="2026-12-09-4403-concurrent-memory-v1"
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services")
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def renderer(h):
    cap=h.get("remotionExecutionCapacity") or {}
    need(h.get("ok") is True and h.get("version")==VERSION and (h.get("admissionFence") or {}).get("admissionClosed") is False and cap.get("enabled") is True and cap.get("configured")==3 and h.get("remotionMaxConcurrent")==3,"renderer_unhealthy_or_changed")
def workload(w):
    need(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and all(type(w.get(k)) is int and w[k]>=0 for k in ("active_jobs","queued_jobs","active_worker_heavy")),"runner_unhealthy_or_changed")
    return {k:w[k] for k in ("active_jobs","queued_jobs","active_worker_heavy")}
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
    h={"ok":True,"version":VERSION,"admissionFence":{"admissionClosed":False},"remotionExecutionCapacity":{"enabled":True,"configured":3},"remotionMaxConcurrent":3}
    w={"ok":True,"enabled":True,"database_circuit_phase":"closed","admission_paused":False,"smv1_maintenance_active":False,"active_jobs":1,"queued_jobs":2,"active_worker_heavy":0}
    renderer(h); assert workload(w)["queued_jobs"]==2
    for v in ({**h,"admissionFence":{"admissionClosed":True}},{**h,"version":"other"},{**h,"remotionMaxConcurrent":2}):
        try: renderer(v)
        except RuntimeError: pass
        else: raise AssertionError("unsafe renderer")
    for v in ({**w,"database_circuit_phase":"open"},{**w,"admission_paused":True},{**w,"active_jobs":False}):
        try: workload(v)
        except RuntimeError: pass
        else: raise AssertionError("unsafe workload")
    print("FAILED4874_DURATION_PROOF_FIXTURE_PASS")
def main():
    import requests
    from dotenv import load_dotenv
    root=(ROOT/"Remotion_Renderer").resolve()
    source(root)
    load_dotenv(ROOT/"pipeline-runner"/"service"/".env",override=False)
    secret=os.environ.get("PIPELINE_RUNNER_SHARED_SECRET","")
    need(len(secret)>=24,"workload_auth_unavailable")
    with requests.Session() as s:
        s.trust_env=False
        def get(url,headers=None):
            with s.get(url,headers=headers or {},timeout=(5,12),allow_redirects=False,stream=True) as res:
                need(res.status_code==200,"loopback_health_unavailable")
                raw=bytearray()
                for chunk in res.iter_content(8192):
                    raw.extend(chunk); need(len(raw)<=131072,"health_response_over_budget")
                return json.loads(raw)
        def health():
            renderer(get("http://127.0.0.1:3333/health"))
            return workload(get("http://127.0.0.1:3350/admin/workload",{"X-Pipeline-Secret":secret}))
        health()
        result=subprocess.run(["node","--test","--test-reporter=tap","photo-sequence-frame-contract.test.mjs"],cwd=root,capture_output=True,text=True,timeout=30)
        need(result.returncode==0 and re.search(r"(?m)^# pass 4\s*$",result.stdout) and re.search(r"(?m)^# fail 0\s*$",result.stdout),"installed_frame_contract_failed")
        source(root); w=health()
    print("FAILED4874_DURATION_PROOF="+json.dumps({"renderer_commit":COMMIT,"observed_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"source_files_verified":4,"installed_contract_tests":4,"workload":w,"publication_authorized":False,"render_requests":0,"direct_supabase_queries":0},separators=(",",":")),flush=True)
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:fixture()
        elif not sys.argv[1:]:main()
        else:raise RuntimeError("invalid_arguments")
    except Exception as exc:
        msg=str(exc)
        print("FAILED4874_DURATION_PROOF_BLOCKED="+(msg if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",msg) else type(exc).__name__),flush=True)
        sys.exit(1)
