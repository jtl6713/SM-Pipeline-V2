"""Bounded native exact spool drain using reviewed producer authority.
No renderer restart; never construct or invent a release receipt."""
import importlib.util,json,os,re,sqlite3,sys,time
from pathlib import Path
from urllib.request import build_opener,ProxyHandler
def require(ok,why):
    if not ok:raise RuntimeError(why)
def module(name,path):
    s=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def main():
    require(os.name=="nt" and len(sys.argv)==3,"host_scope")
    root=Path.cwd()/"Services";run=root/"pipeline-runner"/"service";renderer=root/"Remotion_Renderer";db=run/"logs"/"remotion-release-3498.sqlite3"
    sys.path.insert(0,str(run))
    from dotenv import load_dotenv
    load_dotenv(run/".env",override=False)
    # Same private Windows configuration loader as native Runner startup.
    # Never print or transfer the credential, never create or rotate it.
    from quality_agent.housekeeping_config import configure_runner
    require(configure_runner(run),"persistent_housekeeping_credential_unavailable")
    m=module("exact_release_reviewed",sys.argv[1]);audit=module("exact_audit",sys.argv[2])
    from studio_produce import workload_governor as governor
    require(m.enabled() and governor.enabled() and db.is_file(),"existing_governor_or_spool_unavailable")
    with build_opener(ProxyHandler({})).open("http://127.0.0.1:3333/health",timeout=15) as resp:
        b=resp.read(4*1024*1024+1)
    require(len(b)<=4*1024*1024,"health_budget")
    h=json.loads(b);require(h.get("ok") is True and h.get("service")=="SM Pipeline V2 Remotion Render Server","renderer_identity")
    cleanup=h.get("cleanup") or {};require(cleanup.get("privateRenderTempEnabled") is True and cleanup.get("cleanupAuthorizationConfigured") is True,"renderer_authority")
    jobs=h.get("remotionJobs");require(isinstance(jobs,list) and len(jobs)<=2000,"job_scope")
    roots={k:renderer/v for k,v in {"private":"managed-render-temp-v1","ledger":"managed-render-temp-ledger-v1","receipts":"artifact-release-receipts-v1"}.items()}
    for p in (db,*roots.values()):audit.safe(p)
    eligible={}
    with sqlite3.connect(db.as_uri()+"?mode=ro",uri=True,timeout=3) as c:
        c.execute("PRAGMA query_only=ON")
        for j in jobs:
            if len(eligible)>=25:break
            job=j.get("jobId")
            if j.get("status")!="completed" or j.get("holdsRemotionSlot") or not isinstance(job,str) or not audit.JOB.fullmatch(job):continue
            if not re.fullmatch("managed-v1-"+re.escape(job)+r"-[a-f0-9]{32}\.mp4",str(j.get("filename") or "")):continue
            private=roots["private"]/job;audit.safe(private)
            if not private.is_dir():continue
            owner=audit.small_json(roots["ledger"]/(job+".owner.json"))
            if not isinstance(owner,dict) or owner.get("jobId")!=job or not re.fullmatch(r"[a-f0-9]{32}",str(owner.get("nonce") or "")):continue
            if any(audit.small_json(p) is not None for p in (roots["ledger"]/(job+".complete.json"),roots["ledger"]/(job+".intent.json"),roots["receipts"]/(job+".json"))):continue
            row=c.execute("SELECT payload,state,next_at FROM releases WHERE job=?",(job,)).fetchone()
            if not row or row[1]!="pending" or row[2]>time.time():continue
            payload=json.loads(row[0]);require(m.valid(payload) and payload["job_id"]==job and payload["filename"]==j["filename"],"spooled_identity")
            eligible[job]=(j,owner,payload)
    before=m.snapshot(db)
    result=m.production_tick(db,eligible_jobs=list(eligible),max_items=8) if eligible else {"idle":1}
    after=m.snapshot(db);files=0;size=0;completed=0;empty=0
    for job,(j,owner,payload) in eligible.items():
        done=audit.small_json(roots["ledger"]/(job+".complete.json"));receipt=audit.small_json(roots["receipts"]/(job+".json"))
        if not done:continue
        require(audit.valid_receipt(receipt,j) and receipt["sha256"]==payload["sha256"] and done.get("jobId")==job and done.get("nonce")==owner["nonce"] and done.get("release_sha256")==receipt["sha256"] and not (roots["private"]/job).exists(),"physical_completion_unverified")
        n,b=done.get("files_removed"),done.get("bytes_removed")
        require(type(n) is int and n>=0 and type(b) is int and b>=0,"physical_receipt_invalid")
        completed+=1;files+=n;size+=b;empty+=int(n==0)
    print("EFFICIENCY6124_DRAIN="+json.dumps({"eligible":len(eligible),"batch":result,"before":before,"after":after,"unique_private_completions":completed,"empty_completions":empty,"files_removed":files,"bytes_removed":size,"max_canonical_lookups":8,"no_renderer_restart":True},separators=(",",":")),flush=True)
if __name__=="__main__":main()
