"""Read-only exact managed renderer receipt and runner spool reconciliation.
No database network, provider mutation, job submission or renderer restart."""
import collections,hashlib,json,os,re,sqlite3,stat,sys,time,urllib.request
from pathlib import Path
JOB=re.compile(r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}")
LIMIT=2000
STATES={"pending","claimed","recorded","protected"}
def need(ok,why):
    if not ok:raise RuntimeError(why)
def safe(p):
    for q in (p,*p.parents):
        if not q.exists():continue
        s=q.lstat()
        need(not stat.S_ISLNK(s.st_mode) and not getattr(s,"st_file_attributes",0)&0x400,"unsafe_path")
def small_json(p):
    safe(p)
    if not p.is_file():return None
    need(p.stat().st_size<=16384,"receipt_too_large")
    return json.loads(p.read_bytes())
def valid_receipt(r,j):
    return isinstance(r,dict) and r.get("version")==1 and r.get("job_id")==j["jobId"] and r.get("filename")==j["filename"] and r.get("state")=="retained_pending_dependency_fence" and isinstance(r.get("output_id"),str) and bool(r["output_id"]) and isinstance(r.get("drive_file_id"),str) and bool(r["drive_file_id"]) and isinstance(r.get("preview_key"),str) and r["preview_key"].startswith("studio/previews/") and re.fullmatch(r"[a-f0-9]{64}",str(r.get("sha256") or "")) is not None and type(r.get("size_bytes")) is int and r["size_bytes"]>0
def absent(p):
    # A dangling symlink or reparse point is not absence.
    safe(p.parent)
    try:p.lstat()
    except FileNotFoundError:return True
    return False
def completion(root,j):
    job=j["jobId"]; private=root["private"]/job
    if not absent(private):return None
    p=root["ledger"]/(job+".complete.json")
    if absent(p):return None
    owner_path=root["ledger"]/(job+".owner.json")
    release_path=root["receipts"]/(job+".json")
    for f in (p,owner_path,release_path):
        safe(f)
        if absent(f):return None
        st=f.lstat()
        if not stat.S_ISREG(st.st_mode) or st.st_nlink!=1:return None
    done=small_json(p);owner=small_json(owner_path);receipt=small_json(release_path)
    if not isinstance(owner,dict) or not isinstance(done,dict):return None
    if not (owner.get("schema")==1 and done.get("schema")==1
        and owner.get("jobId")==job==done.get("jobId")
        and re.fullmatch(r"[a-f0-9]{32}",str(owner.get("nonce") or ""))
        and done.get("nonce")==owner["nonce"]
        and valid_receipt(receipt,j) and done.get("release_sha256")==receipt["sha256"]):return None
    n,b=done.get("files_removed"),done.get("bytes_removed")
    if not (type(n) is int and 0<=n<=20000 and type(b) is int and 0<=b<=2**53-1 and (n!=0 or b==0)):return None
    if not absent(private):return None
    return {"job_sha256":hashlib.sha256(job.encode()).hexdigest(),"files":n,"bytes":b,"receipt_mtime_ms":p.stat().st_mtime_ns//1000000}
def inspect(root,h):
    renderer=root/"Remotion_Renderer"; runner=root/"pipeline-runner"/"service"
    db=runner/"logs"/"remotion-release-3498.sqlite3"
    roots={k:renderer/v for k,v in {"private":"managed-render-temp-v1","ledger":"managed-render-temp-ledger-v1","receipts":"artifact-release-receipts-v1"}.items()}
    for p in (db,*roots.values()):safe(p)
    jobs=h.get("remotionJobs")
    need(h.get("ok") is True and h.get("service")=="SM Pipeline V2 Remotion Render Server" and isinstance(jobs,list) and len(jobs)<=LIMIT,"health_contract_or_budget")
    managed=[j for j in jobs if j.get("status")=="completed" and not j.get("holdsRemotionSlot") and isinstance(j.get("jobId"),str) and JOB.fullmatch(j["jobId"]) and re.fullmatch("managed-v1-"+re.escape(j["jobId"])+r"-[a-f0-9]{32}\.mp4",str(j.get("filename") or ""))]
    need(len({j["jobId"] for j in managed})==len(managed),"duplicate_job")
    counts=collections.Counter(); sp={}
    if db.is_file():
        with sqlite3.connect(db.as_uri()+"?mode=ro",uri=True,timeout=3) as c:
            c.execute("PRAGMA query_only=ON")
            data=c.execute("SELECT state,count(*) FROM releases GROUP BY state").fetchall()
            need(all(s in STATES for s,n in data),"unknown_spool_state")
            counts.update(dict(data))
            # Only exact managed jobs from the existing in-process owner ledger.
            for j in managed:
                r=c.execute("SELECT state,attempts,next_at,lease_until FROM releases WHERE job=?",(j["jobId"],)).fetchone()
                if r:sp[j["jobId"]]=r
    summary=collections.Counter(); samples=[]; completions=[]; absent_unverified=0
    for j in managed:
        job=j["jobId"]; private=roots["private"]/job
        safe(private)
        if absent(private):
            c=completion(roots,j)
            if c is not None:completions.append(c)
            else:absent_unverified+=1
            continue
        if not private.is_dir():continue
        summary["private_owned_directory"]+=1
        owner=small_json(roots["ledger"]/(job+".owner.json"))
        if not isinstance(owner,dict) or owner.get("jobId")!=job:
            summary["owner_unverified"]+=1;continue
        done=small_json(roots["ledger"]/(job+".complete.json"))
        intent=small_json(roots["ledger"]/(job+".intent.json"))
        receipt=small_json(roots["receipts"]/(job+".json"))
        state=sp.get(job,("missing",0,0,0))[0]
        if done:reason="completion_exists_directory_retained"
        elif intent:reason="interrupted_intent_protected"
        elif valid_receipt(receipt,j):reason="valid_receipt_wait_native"
        elif receipt is not None:reason="invalid_receipt_protected"
        else:reason="missing_receipt_"+state
        summary[reason]+=1
        if len(samples)<25:samples.append({"reason":reason,"spool_state":state})
    # No provider mutation and no attribution to a specific executor: local
    # completion evidence must still be correlated with native/Judy receipts.
    positive=sorted(completions,key=lambda c:c["job_sha256"])
    post=[c for c in positive if c["receipt_mtime_ms"]>=1798791155860]
    physical={"unique_completions":len(positive),"files":sum(c["files"] for c in positive),
        "bytes":sum(c["bytes"] for c in positive),"absent_unverified":absent_unverified,
        "post_cutover_completions":len(post),"post_cutover_files":sum(c["files"] for c in post),
        "post_cutover_bytes":sum(c["bytes"] for c in post),"post_cutover_samples":post[:25],
        "completion_set_sha256":hashlib.sha256(json.dumps(positive,sort_keys=True,separators=(",",":")).encode()).hexdigest(),
        "executor_attribution_verified":False}
    cleanup=h.get("cleanup") or {}; sweep=(cleanup.get("lastSweep") or {}).get("privateTempRelease") or {}
    return {"health_ok":True,"physical_completion":physical,"managed_completed":len(managed),"spool_exists":db.is_file(),"spool_counts":dict(counts),"private_owned":dict(summary),"sample_count":len(samples),"sweep":{k:sweep.get(k) for k in ("examined","released","blocked","files_removed","bytes_removed","reasons")},"cleanup_authorization_configured":cleanup.get("cleanupAuthorizationConfigured") is True,"native_private_enabled":cleanup.get("privateRenderTempEnabled") is True,"supabase_calls":0,"mutations":0}
def self_test():
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        root=Path(d);p=root/"Remotion_Renderer"; job="job-20270101010203-12345678-"+"a"*32; filename="managed-v1-"+job+"-"+"b"*32+".mp4"
        for name in ("managed-render-temp-v1","managed-render-temp-ledger-v1","artifact-release-receipts-v1"): (p/name).mkdir(parents=True)
        (p/"managed-render-temp-v1"/job).mkdir()
        (p/"managed-render-temp-ledger-v1"/(job+".owner.json")).write_text(json.dumps({"jobId":job}))
        h={"ok":True,"service":"SM Pipeline V2 Remotion Render Server","remotionJobs":[{"jobId":job,"filename":filename,"status":"completed"}]}
        r=inspect(root,h);assert r["private_owned"]["missing_receipt_missing"]==1 and not r["spool_exists"] and r["mutations"]==0
        private=p/"managed-render-temp-v1"/job
        assert private.is_dir()
        private.rmdir()
        ledger=p/"managed-render-temp-ledger-v1"
        owner={"schema":1,"jobId":job,"nonce":"c"*32}
        done={"schema":1,"jobId":job,"nonce":"c"*32,"release_sha256":"d"*64,"files_removed":2,"bytes_removed":123}
        receipt={"version":1,"job_id":job,"filename":filename,"state":"retained_pending_dependency_fence","output_id":"rec_test","drive_file_id":"drive_test","preview_key":"studio/previews/test.mp4","sha256":"d"*64,"size_bytes":100}
        (ledger/(job+".owner.json")).write_text(json.dumps(owner))
        (ledger/(job+".complete.json")).write_text(json.dumps(done))
        rp=p/"artifact-release-receipts-v1"/(job+".json")
        rp.write_text(json.dumps(receipt))
        v=inspect(root,h)["physical_completion"];assert v["unique_completions"]==1 and v["files"]==2 and v["bytes"]==123
        private.mkdir()
        assert inspect(root,h)["physical_completion"]["unique_completions"]==0
        private.rmdir()
        receipt["sha256"]="e"*64;rp.write_text(json.dumps(receipt))
        assert inspect(root,h)["physical_completion"]["unique_completions"]==0
    print("receipt scope fixtures passed")
def main():
    if sys.argv[1:]==["--self-test"]:self_test();return
    need(os.name=="nt" and len(sys.argv)==1,"windows_host_scope")
    req=urllib.request.Request("http://127.0.0.1:3333/health")
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=15) as r:
        need(r.status==200,"renderer_health");raw=r.read(4*1024*1024+1)
    need(len(raw)<=4*1024*1024,"health_payload_budget")
    result=inspect(Path.cwd()/"Services",json.loads(raw))
    print("EFFICIENCY6124_SPOOL="+json.dumps(result,separators=(",",":")),flush=True)
if __name__=="__main__":main()
