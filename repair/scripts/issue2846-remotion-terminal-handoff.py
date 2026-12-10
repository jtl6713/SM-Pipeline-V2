"""Exact terminal state handoff. No consumer mutations, artifact deletion or retry dispatch."""
import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler

LOCAL="http://127.0.0.1:3333"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
PRIOR="2026-12-06-4090-interrupted-recovery-v1"
TARGET="2026-12-09-4403-concurrent-memory-v1"
MAX_JOBS=512
MAX=32*1024*1024
ID=re.compile(r"job-[A-Za-z0-9_-]{8,150}\Z")
NAME=re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,240}\.mp4\Z",re.I)
COUNTERS=("remotionActiveRenders","remotionInFlightJobs","remotionPreparingJobs","remotionQueuedRenders")
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kw): return None
OPENER=build_opener(NoRedirect)
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def read(url,headers=None):
    with OPENER.open(Request(url,headers=headers or {}),timeout=15) as res:
        data=res.read(MAX+1)
    need(len(data)<=MAX,"response_size")
    return json.loads(data)
def is_plain(path):
    return not path.is_symlink() and path.resolve()==path.absolute()
def health(version):
    h=read(LOCAL+"/health")
    fence=h.get("admissionFence",{})
    need(h.get("ok") is True and h.get("version")==version and fence.get("admissionClosed") is True
         and fence.get("admittedOperationsDrained") is True
         and fence.get("activeAcceptedOperations")==0 and fence.get("remainingMs",0)>30000
         and all(type(h.get(k)) is int and h[k]==0 for k in COUNTERS),"fenced_health_not_idle")
    return h
def validate_job(row,p):
    need(isinstance(row,dict) and isinstance(p,dict) and ID.fullmatch(str(row.get("jobId","")))
        and p.get("found") is True and p.get("jobId")==row["jobId"]
        and row.get("status") in ("failed","completed") and p.get("status")==row["status"]
        and row.get("holdsRemotionSlot") is False and not p.get("holdsRemotionSlot") and not p.get("childPid")
        and "privateTemp" not in p and row.get("filename")==p.get("filename")
        and row.get("updatedAt")==p.get("updatedAt") and row.get("createdAt")==p.get("createdAt")
        and NAME.fullmatch(str(p.get("filename",""))) and ".." not in p["filename"],"nonterminal_or_unverified_job")
    return p
def file_proof(root,p):
    if p["status"]!="completed": return None
    # Provider response selects a directory entry; it never constructs a path.
    name=p.get("filename")
    need(isinstance(name,str) and NAME.fullmatch(name) and ".." not in name,"completed_filename_unverified")
    directory=root/"out"
    need(directory.is_dir() and is_plain(directory),"completed_directory_unverified")
    with os.scandir(directory) as entries:
        matches=[Path(entry.path) for entry in entries if entry.name==name and entry.is_file(follow_symlinks=False)]
    need(len(matches)==1,"completed_media_unverified")
    out=matches[0]
    need(out.is_file() and is_plain(out) and out.stat().st_size>1000 and out.stat().st_size<=1024**3,"completed_media_unverified")
    d=hashlib.sha256()
    with out.open("rb") as handle:
        while True:
            chunk=handle.read(1024*1024)
            if not chunk: break
            d.update(chunk)
    return {"sha256":d.hexdigest(),"bytes":out.stat().st_size}
def canonical_refs(jobs,runner):
    from dotenv import dotenv_values
    config=dotenv_values(runner/".env")
    need(str(config.get("SUPABASE_URL","")).rstrip("/")==PROJECT,"canonical_project_unverified")
    key=config.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    need(len(key)>=32,"canonical_credential_missing")
    by_id={job["jobId"]:job for job in jobs}
    refs={ident:[] for ident in by_id}
    ids=list(by_id)
    # Exact bounded batches reduce database requests for the observed 269
    # terminal entries. Truncation, unexpected IDs and unresolved consumers
    # still fail the same strict handoff proof.
    for offset in range(0,len(ids),16):
        batch=ids[offset:offset+16]
        q=urlencode({"remotion_job_id":"in.("+",".join(batch)+")",
                     "select":"id,remotion_job_id,render_status,output_status,final_file_url,studio_preview_url","limit":"501"})
        rows=read(PROJECT+"/rest/v1/platform_outputs?"+q,{"apikey":key,"Authorization":"Bearer "+key})
        need(isinstance(rows,list) and len(rows)<=500,"canonical_refs_unverified")
        seen=set()
        for row in rows:
            need(isinstance(row,dict) and row.get("id") and row.get("remotion_job_id") in batch
                 and row["id"] not in seen,"canonical_identity_unverified")
            seen.add(row["id"])
            ident=row["remotion_job_id"]
            job=by_id[ident]
            if job["status"]=="completed":
                need(row.get("render_status")=="Rendered" and row.get("final_file_url") and row.get("studio_preview_url"),"completed_consumer_unsettled")
            else:
                need(row.get("render_status")=="Failed" and not row.get("final_file_url") and not row.get("studio_preview_url"),"failed_consumer_unsettled")
            refs[ident].append(str(row["id"]))
            need(len(refs[ident])<=100,"canonical_refs_unverified")
    return {ident:sorted(values) for ident,values in refs.items()}
def snapshot(root,runner,version):
    h=health(version)
    rows=h.get("remotionJobs")
    need(isinstance(rows,list) and len(rows)<=MAX_JOBS,"inventory_unverified")
    jobs=[]; evidence=[]; ids=set()
    for row in rows:
        ident=str(row.get("jobId",""))
        need(ID.fullmatch(ident) and ident not in ids,"duplicate_or_invalid_job")
        ids.add(ident)
        p=validate_job(row,read(LOCAL+"/status/"+ident))
        jobs.append(p)
    refs=canonical_refs(jobs,runner)
    for p in jobs:
        ident=p["jobId"]
        evidence.append({"jobId":ident,"artifact":file_proof(root,p),"canonical_ids":refs[ident]})
    jobs.sort(key=lambda x:x["jobId"]); evidence.sort(key=lambda x:x["jobId"])
    # No movement between the complete status read and the admission check.
    again=health(version)
    need(again.get("remotionJobs")==rows,"inventory_changed")
    return {"schema":1,"jobs":jobs,"evidence":evidence}
def archive_path(root):
    d=root/"render-props"
    need(d.is_dir() and is_plain(d),"archive_directory_unverified")
    # The old process cannot read an archive with >100 jobs. Keep its
    # original archive untouched for rollback; new runtime uses the larger
    # release-specific archive after exact verification.
    return d/"terminal-status-handoff-4403.json"
def load(path):
    need(path.is_file() and is_plain(path) and 0<path.stat().st_size<=MAX,"archive_file_unverified")
    return json.loads(path.read_bytes())
def write_archive_copy(directory,raw,*,backup):
    # OS-generated exclusive paths in the verified local archive directory.
    # Neither provider metadata nor archived bytes participate in naming.
    need(directory.is_dir() and is_plain(directory),"archive_directory_unverified")
    prefix="terminal-status-handoff-v1-backup-" if backup else "terminal-status-handoff-v1-stage-"
    suffix=".json" if backup else ".pending"
    with tempfile.NamedTemporaryFile(mode="wb",prefix=prefix,suffix=suffix,dir=directory,delete=False) as handle:
        handle.write(raw)
        handle.flush()
        os.fsync(handle.fileno())
        result=Path(handle.name)
    need(result.is_file() and is_plain(result) and result.parent==directory
         and result.stat().st_nlink==1 and result.read_bytes()==raw,"archive_copy_unverified")
    return result

def verify_legacy_archive(path,data):
    legacy=path.parent/"terminal-status-handoff-v1.json"
    if not legacy.exists(): return
    prior=load(legacy)
    need(prior.get("schema")==1 and isinstance(prior.get("jobs"),list)
         and isinstance(prior.get("evidence"),list),"existing_archive_invalid")
    jobs={x["jobId"]:x for x in data["jobs"]}
    proofs={x["jobId"]:x["artifact"] for x in data["evidence"]}
    need(all(jobs.get(x["jobId"])==x for x in prior["jobs"])
         and all(x["jobId"] in proofs and proofs[x["jobId"]]==x["artifact"] for x in prior["evidence"]),
         "legacy_archive_conflict")

def persist_snapshot(path,data,confirm):
    raw=json.dumps(data,sort_keys=True,separators=(",",":"),ensure_ascii=True).encode()
    need(len(raw)<=MAX,"archive_size")
    if path.exists():
        prior=load(path)
        if prior!=data:
            # The previous runtime restored this archive. Retain every old
            # terminal status and physical byte proof before extending it.
            # Changed canonical consumer references are checked by snapshot.
            need(prior.get("schema")==1 and isinstance(prior.get("jobs"),list)
                 and isinstance(prior.get("evidence"),list),"existing_archive_invalid")
            jobs={x["jobId"]:x for x in data["jobs"]}
            proofs={x["jobId"]:x["artifact"] for x in data["evidence"]}
            need(all(jobs.get(x["jobId"])==x for x in prior["jobs"])
                 and all(x["jobId"] in proofs and proofs[x["jobId"]]==x["artifact"]
                         for x in prior["evidence"]),"existing_archive_conflict")
            prior_raw=path.read_bytes()
            backup=write_archive_copy(path.parent,prior_raw,backup=True)
            need(backup.read_bytes()==prior_raw and path.read_bytes()==prior_raw,"archive_backup_unverified")
            stage=write_archive_copy(path.parent,raw,backup=False)
            need(confirm()==data and path.read_bytes()==prior_raw
                 and is_plain(stage) and stage.stat().st_nlink==1 and stage.read_bytes()==raw
                 and is_plain(path) and path.stat().st_nlink==1,"archive_rollover_unverified")
            os.replace(stage,path)
    else:
        with path.open("xb") as handle:
            handle.write(raw); handle.flush(); os.fsync(handle.fileno())
    need(load(path)==data,"archive_readback_mismatch")

def self_test():
    import tempfile
    import copy
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp).resolve()/"terminal-status-handoff-v1.json"
        def fixture(ids):
            return {"schema":1,"jobs":[{"jobId":i,"status":"completed"} for i in ids],
                    "evidence":[{"jobId":i,"artifact":{"sha256":"a"*64,"bytes":2000},"canonical_ids":[]} for i in ids]}
        # The larger handoff never rewrites the old rollback archive.
        prior=fixture(["first"])
        persist_snapshot(path,prior,lambda:prior)
        before=path.read_bytes()
        newer=fixture(["first","second"])
        persist_snapshot(path,newer,lambda:newer)
        backups=list(path.parent.glob("terminal-status-handoff-v1-backup-*.json"))
        assert len(backups)==1
        backup=backups[0]
        assert backup.read_bytes()==before and load(path)==newer
        persist_snapshot(path,newer,lambda:newer)
        for bad in (fixture(["second"]),copy.deepcopy(newer)):
            if len(bad["jobs"])==2:
                bad["evidence"][0]["artifact"]["bytes"]=3000
            try:
                persist_snapshot(path,bad,lambda:bad)
            except RuntimeError as exc:
                assert str(exc)=="existing_archive_conflict"
            else:
                raise AssertionError("unsafe rollover accepted")
            assert load(path)==newer
        latest=fixture(["first","second","third"])
        try:
            persist_snapshot(path,latest,lambda:newer)
        except RuntimeError as exc:
            assert str(exc)=="archive_rollover_unverified"
        else:
            raise AssertionError("changing snapshot accepted")
        assert load(path)==newer and backup.read_bytes()==before
        assert all(x.parent==path.parent for x in path.parent.glob("terminal-status-handoff-v1-*"))
        out=path.parent/"out"
        out.mkdir()
        sample=out/"valid.mp4"
        sample.write_bytes(b"x"*2000)
        assert file_proof(path.parent,{"status":"completed","filename":"valid.mp4"})["bytes"]==2000
        for bad in ("../valid.mp4","valid.mp4:stream","missing.mp4"):
            try:
                file_proof(path.parent,{"status":"completed","filename":bad})
            except RuntimeError:
                pass
            else:
                raise AssertionError("unverified file accepted")
    print("REMOTION4090_ARCHIVE_ROLLOVER_TEST_PASS")

def verify_dual_inventory(runner):
    from dotenv import dotenv_values
    config=dotenv_values(runner/".env")
    need(str(config.get("SUPABASE_URL","")).rstrip("/")==PROJECT,"canonical_project_unverified")
    key=config.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    need(len(key)>=32,"canonical_credential_missing")
    headers={"apikey":key,"Authorization":"Bearer "+key}
    with OPENER.open(Request(PROJECT+"/rest/v1/rpc/studio_4403_pretrial_inventory",data=b"{}",headers={**headers,"Content-Type":"application/json"},method="POST"),timeout=15) as res:
        raw=res.read(8193)
    need(len(raw)<=8192,"dual_inventory_response_size")
    d=json.loads(raw)
    need(d.get("schema")=="studio.render-pretrial-inventory.1" and d.get("read_only") is True
         and d.get("canonical_quiescent") is True and all(d.get(k)==0 for k in
         ("open_ledger","orphan_ledger","active_outputs","orphan_markers","grouped_selected","other_unresolved","ungrouped_selected","ordinary_open_markers")),"dual_canonical_not_quiescent")
    # This release requires an empty canonical review-job inventory; no archive
    # polling, mutation or forced reconciliation is authorized.
    rows=read(PROJECT+"/rest/v1/rendering_review_jobs?select=id&limit=1",headers)
    need(rows==[],"dual_review_inventory_not_empty")

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("action",choices=("prepare","verify","readback"))
    ap.add_argument("--renderer",required=True,type=Path)
    ap.add_argument("--runner",required=True,type=Path)
    ap.add_argument("--dual-trial",action="store_true")
    args=ap.parse_args()
    root=args.renderer.resolve(); runner=args.runner.resolve()
    need(root.name.lower()=="remotion_renderer" and root.parent.name.lower()=="services"
         and runner.name.lower()=="service" and runner.parent.name.lower()=="pipeline-runner"
         and runner.parent.parent==root.parent,"runtime_layout_unverified")
    path=archive_path(root)
    version=TARGET if args.action=="readback" or args.dual_trial else PRIOR
    if args.dual_trial: verify_dual_inventory(runner)
    if args.action=="prepare":
        data=snapshot(root,runner,version)
        verify_legacy_archive(path,data)
        persist_snapshot(path,data,lambda: snapshot(root,runner,version))
    else:
        data=load(path)
        verify_legacy_archive(path,data)
        need(snapshot(root,runner,version)==data,"archive_snapshot_mismatch")
    print("REMOTION2846_HANDOFF_"+args.action.upper()+"="+json.dumps({"jobs":len(data["jobs"]),"completed":sum(x["status"]=="completed" for x in data["jobs"]),"failed":sum(x["status"]=="failed" for x in data["jobs"]),"canonical_refs":sum(len(x["canonical_ids"]) for x in data["evidence"]),"archive_sha256":hashlib.sha256(path.read_bytes()).hexdigest()}),flush=True)
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]: self_test()
        else: main()
    except Exception as exc:
        # Do not emit raw response/props, credential, or absolute local paths.
        msg=str(exc)
        print("REMOTION2846_HANDOFF_ERROR="+(msg if isinstance(exc,RuntimeError) and re.fullmatch("[a-z_]{1,100}",msg) else type(exc).__name__),flush=True)
        sys.exit(1)
