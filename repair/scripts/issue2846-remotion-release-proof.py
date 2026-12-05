"""Protected read-only production release proof, no customer work or restart."""
import hashlib,json,re,subprocess,sys
import requests
from pathlib import Path
from urllib.request import Request,build_opener,HTTPRedirectHandler
from urllib.error import HTTPError
EXPECTED_COMMIT="bdcee89a4a93136e7addf0e35d98637b55304eb8"
EXPECTED_ARCHIVE="9b978b330d2bd8f60bb5e9a23f29d4a07728a40581c42c6d328bcc36000c1c22"
VERSION="2026-12-04-2853-render-retry-v2"
FILES=("render-server.js","render-retry-policy.js","render-retry-policy.test.js","terminal-status-handoff.js")
LOCAL="http://127.0.0.1:3333"
PUBLIC="https://render.chicagoshining.com"
PHASE="init"
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*a,**kw):return None
OPENER=build_opener(NoRedirect)
def need(ok,code):
    if not ok:raise RuntimeError(code)
def get(url):
    with requests.get(url,headers={"Cache-Control":"no-cache"},timeout=(5,15),allow_redirects=False,stream=True) as response:
        if response.status_code!=200:raise RuntimeError("http_"+str(response.status_code))
        raw=bytearray()
        for chunk in response.iter_content(65536):
            raw.extend(chunk)
            need(len(raw)<=32*1024*1024,"response_too_large")
        return json.loads(raw)
def digest(p):
    h=hashlib.sha256()
    with p.open("rb") as handle:
        for chunk in iter(lambda:handle.read(1024*1024),b""):h.update(chunk)
    return h.hexdigest()
def main():
    global PHASE
    PHASE='source_manifest'
    need(len(sys.argv)==5 and all(re.fullmatch("[a-f0-9]{64}",x) for x in sys.argv[1:]),"expected_source_hashes_missing")
    root=(Path.cwd()/"Services"/"Remotion_Renderer").resolve()
    manifest=json.loads((root/".smv2-deployment.json").read_text(encoding="utf-8-sig"))
    need(manifest.get("service")=="remotion-renderer" and manifest.get("deployed_commit")==EXPECTED_COMMIT,"deployment_manifest_mismatch")
    for name,expected in zip(FILES,sys.argv[1:]):
        p=root/name
        need(p.is_file() and not p.is_symlink() and p.resolve()==p,"source_identity_unverified")
        b=p.read_bytes().replace(b"\r\n",b"\n")
        need(hashlib.sha256(b).hexdigest()==expected,"runtime_source_hash_mismatch")
    for origin in (LOCAL,):
        PHASE='local_health'
        h=get(origin+"/health")
        c=h.get("cleanup",{})
        f=h.get("admissionFence",{})
        need(h.get("ok") is True and h.get("version")==VERSION and c.get("artifactLifecycleV1") is True
            and c.get("privateRenderTempEnabled") is True and c.get("cleanupAuthorizationConfigured") is True
            and f.get("admissionClosed") is False,"live_runtime_or_admission_unverified")
    PHASE='archive'
    p=root/"render-props"/"terminal-status-handoff-v1.json"
    need(p.is_file() and not p.is_symlink() and p.resolve()==p and p.stat().st_size<=32*1024*1024 and digest(p)==EXPECTED_ARCHIVE,"archive_digest_mismatch")
    snap=json.loads(p.read_bytes())
    need(snap.get("schema")==1 and len(snap.get("jobs",[]))==5 and len(snap.get("evidence",[]))==5,"archive_count_mismatch")
    evidence={x["jobId"]:x for x in snap["evidence"]}
    done=failed=refs=0
    for old in snap["jobs"]:
        PHASE='local_terminal_status'
        ident=old["jobId"]
        need(re.fullmatch(r"job-[A-Za-z0-9_-]{8,150}",ident),"archive_job_id_invalid")
        new=get(LOCAL+"/status/"+ident)
        need(new==old and new.get("found") is True and new.get("status") in ("completed","failed") and not new.get("childPid") and not new.get("holdsRemotionSlot"),"restored_terminal_receipt_mismatch")
        e=evidence[ident]; refs+=len(e["canonical_ids"])
        if old["status"]=="completed":
            done+=1
            name=old["filename"]
            need(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,240}\.mp4",name) and ".." not in name,"artifact_name_invalid")
            PHASE="artifact_hash"
            file=root/"out"/name
            need(file.is_file() and not file.is_symlink() and file.resolve()==file and file.stat().st_size==e["artifact"]["bytes"] and digest(file)==e["artifact"]["sha256"],"restored_artifact_mismatch")
        else:failed+=1
    need((done,failed,refs)==(3,2,3),"exact_archive_inventory_mismatch")
    # Invoke actual installed policy tests; no live renderer requests or customer data.
    PHASE="installed_policy_test"
    p=subprocess.run(["node","--test","--test-reporter=tap","render-retry-policy.test.js"],cwd=root,capture_output=True,text=True,timeout=30)
    print("REMOTION2846_INSTALLED_TEST_SUMMARY="+json.dumps({"exit_code":p.returncode,"tap_pass":bool(re.search(r"(?m)^# pass 5\s*$",p.stdout)),"tap_fail_zero":bool(re.search(r"(?m)^# fail 0\s*$",p.stdout))}),flush=True)
    need(p.returncode==0 and re.search(r"(?m)^# pass 5\s*$",p.stdout) and re.search(r"(?m)^# fail 0\s*$",p.stdout),"deployed_retry_policy_tests_failed")
    print("REMOTION2846_RELEASE_PROOF="+json.dumps({"deployed_commit":EXPECTED_COMMIT,"version":VERSION,"local_health":True,"source_files_verified":4,"local_admission_open":True,"archived_statuses_restored":5,"completed_artifacts_verified":done,"failed_receipts_preserved":failed,"settled_canonical_refs":refs,"archive_sha256":EXPECTED_ARCHIVE,"runtime_retry_tests_passed":5,"customer_mutations":0}),flush=True)
if __name__=="__main__":
    try:main()
    except Exception as exc:
        code=str(exc)
        print("REMOTION2846_RELEASE_ERROR="+PHASE+":"+(code if isinstance(exc,RuntimeError) and re.fullmatch("[a-z_0-9]{1,100}",code) else type(exc).__name__),flush=True)
        sys.exit(1)
