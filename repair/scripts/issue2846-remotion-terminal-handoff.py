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
    rows=read(PROJECT+"/rest/v1/rendering_review_jobs?select=id&limit=1",headers)
    need(rows==[],"dual_review_inventory_not_empty")


# Same-capacity install only: old full archive remains byte-identical for
# rollback; later keyed terminal jobs already have immutable journal receipts.
# The compact checkpoint is evidence, not a renderer archive or cleanup grant.
DURABLE_SCHEMA="studio.terminal-handoff-durable.1"
JOURNAL_JOB=re.compile(r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}\Z")
CLAIM=re.compile(r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\Z")
SHA=re.compile(r"[a-f0-9]{64}\Z")
ISO=re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\Z")
def sha(data):return hashlib.sha256(data).hexdigest()
def stat_identity(path):
    need(path.is_file() and is_plain(path),"durable_path_unverified")
    s=path.stat()
    need(s.st_nlink==1,"durable_file_links")
    return (s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns)
def small_json(path):
    before=stat_identity(path)
    need(0<before[2]<=4096,"durable_receipt_size")
    raw=path.read_bytes()
    need(len(raw)==before[2] and before==stat_identity(path),"durable_receipt_changed")
    return json.loads(raw),sha(raw)
def summary(row):
    need(isinstance(row,dict) and ID.fullmatch(str(row.get("jobId",""))) and row.get("status") in ("completed","failed")
         and row.get("holdsRemotionSlot") is False and not row.get("childPid")
         and NAME.fullmatch(str(row.get("filename",""))) and ".." not in row["filename"]
         and ISO.fullmatch(str(row.get("createdAt",""))) and ISO.fullmatch(str(row.get("updatedAt",""))),"durable_job_identity")
    return {k:row[k] for k in ("jobId","status","filename","createdAt","updatedAt","holdsRemotionSlot")}
def validate_journal(root,path):
    row,receipt_sha=small_json(path)
    ident=row.get("jobId");claim=row.get("claim");filename=row.get("filename")
    need(row.get("schema")==1 and JOURNAL_JOB.fullmatch(str(ident)) and CLAIM.fullmatch(str(claim))
      and path.name==sha(ident.encode())+".json" and SHA.fullmatch(str(row.get("admissionDigest")))
      and isinstance(filename,str) and filename.startswith("managed-v1-"+ident+"-") and NAME.fullmatch(filename)
      and row.get("status") in ("completed","failed"),"durable_journal_identity")
    ap=root/"selected-photo-render-admission-v1"/(sha(claim.encode())+".json")
    a,admit_sha=small_json(ap)
    need(a.get("schema")==1 and a.get("claim")==claim and a.get("jobId")==ident and a.get("filename")==filename and a.get("digest")==row.get("admissionDigest"),"durable_admission_binding")
    f=row.get("artifact")
    if row["status"]=="completed":
        need(ISO.fullmatch(str(row.get("completedAt",""))) and isinstance(f,dict) and type(f.get("bytes")) is int and 1000<f["bytes"]<=1024**3 and SHA.fullmatch(str(f.get("sha256"))),"durable_artifact_receipt")
    else:need(f is None and row.get("completedAt") is None,"durable_failed_receipt")
    if "recoveryClass" in row:need(row["status"]=="failed" and row["recoveryClass"] in ("transient_child_exit_retry_exhausted","memory_exhausted"),"durable_recovery_class")
    return summary({**row,"holdsRemotionSlot":False}),{"artifact":f,"journal_sha256":receipt_sha,"admission_sha256":admit_sha}
def durable_file_proof(directory,entry,expected):
    need(directory.is_dir() and is_plain(directory),"completed_directory_unverified")
    need(entry is not None,"completed_media_missing")
    before=stat_identity(entry)
    need(before[2]==expected["bytes"] and 1000<before[2]<=1024**3,"completed_media_size")
    hasher=hashlib.sha256()
    with entry.open("rb") as handle:
        for chunk in iter(lambda:handle.read(1024*1024),b""):hasher.update(chunk)
    need(before==stat_identity(entry) and hasher.hexdigest()==expected["sha256"],"completed_media_changed")

def durable_inventory(root,archive,visible_rows):
    before=stat_identity(archive)
    need(0<before[2]<=MAX,"legacy_archive_size")
    raw=archive.read_bytes(); old=load(archive)
    need(before==stat_identity(archive) and len(raw)==before[2] and raw==archive.read_bytes() and old.get("schema")==1 and isinstance(old.get("jobs"),list) and len(old["jobs"])<=512
     and isinstance(old.get("evidence"),list) and len(old["jobs"])==len(old["evidence"]),"legacy_archive_unverified")
    verify_legacy_archive(archive,old)
    old_evidence={x["jobId"]:x for x in old["evidence"]}
    need(len(old_evidence)==len(old["evidence"]),"legacy_evidence_duplicate")
    jobs={}; evidence={}
    for row in old["jobs"]:
        need(not row.get("holdsRemotionSlot") and not row.get("childPid"),"legacy_archive_activity")
        s=summary({**row,"holdsRemotionSlot":False});ident=s["jobId"]
        need(row.get("found") is True and "privateTemp" not in row and ident not in jobs and ident in old_evidence,"legacy_archive_identity")
        artifact=old_evidence[ident].get("artifact")
        need((row["status"]=="failed" and artifact is None) or
             (row["status"]=="completed" and isinstance(artifact,dict) and SHA.fullmatch(str(artifact.get("sha256"))) and type(artifact.get("bytes")) is int),"legacy_archive_artifact")
        jobs[ident]=s;evidence[ident]={"artifact":artifact,"archived":True}
    legacy=set(jobs)
    directory=root/"selected-photo-terminal-journal-v1"
    admission=root/"selected-photo-render-admission-v1"
    need(directory.is_dir() and is_plain(directory) and admission.is_dir() and is_plain(admission),"durable_journal_directory")
    journal_files=sorted(directory.iterdir())
    for path in journal_files:
        need(re.fullmatch(r"[a-f0-9]{64}\.json",path.name),"durable_journal_entry")
        s,ev=validate_journal(root,path);ident=s["jobId"]
        if ident in jobs:
            need(ident in legacy and jobs[ident]==s and evidence[ident]["artifact"]==ev["artifact"],"legacy_journal_conflict")
        jobs[ident]=s;evidence[ident]={**ev,"archived":ident in legacy}
    need(journal_files==sorted(directory.iterdir()),"durable_journal_changed")
    # A runtime restart does not load every keyed job into RAM. Every visible
    # job must still be covered, and legacy jobs must remain loaded exactly.
    visible={}
    need(isinstance(visible_rows,list),"durable_live_inventory")
    for row in visible_rows:
        s=summary(row);ident=s["jobId"]
        need(ident not in visible and jobs.get(ident)==s,"durable_live_job_uncovered")
        visible[ident]=s
    need(legacy<=visible.keys(),"legacy_status_missing")
    out=root/"out"
    need(out.is_dir() and is_plain(out),"completed_directory_unverified")
    with os.scandir(out) as entries:
        paths={e.name:Path(e.path) for e in entries if e.is_file(follow_symlinks=False)}
    for ident,job in jobs.items():
        if job["status"]=="completed":durable_file_proof(out,paths.get(job["filename"]),evidence[ident]["artifact"])
    need(raw==archive.read_bytes(),"legacy_archive_changed")
    return {"schema":DURABLE_SCHEMA,"legacy_sha256":sha(raw),"jobs":[{**jobs[k],"evidence":evidence[k]} for k in sorted(jobs)]}

def verify_consumer_census(data,runner):
    from dotenv import dotenv_values
    config=dotenv_values(runner/".env")
    need(str(config.get("SUPABASE_URL","")).rstrip("/")==PROJECT,"canonical_project_unverified")
    key=config.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    need(len(key)>=32,"canonical_credential_missing")
    headers={"apikey":key,"Authorization":"Bearer "+key,"Content-Type":"application/json"}
    count=0
    jobs=data["jobs"]
    # Larger history uses finite exact indexed cohorts; current 862 jobs use
    # one compact RPC per safety stage, never 54 full-output requests.
    for start in range(0,len(jobs),1024):
        batch=[{"jobId":j["jobId"],"status":j["status"]} for j in jobs[start:start+1024]]
        with OPENER.open(Request(PROJECT+"/rest/v1/rpc/studio_4891_terminal_consumer_census",data=json.dumps({"p_jobs":batch}).encode(),headers=headers,method="POST"),timeout=15) as res:
            raw=res.read(8193)
        need(len(raw)<=8192,"durable_census_response_size")
        d=json.loads(raw);pre=d.get("pretrial",{})
        need(d.get("schema")=="studio.terminal-consumer-census.1" and d.get("read_only") is True and type(d.get("input_jobs")) is int and d["input_jobs"]==len(batch)
             and d.get("invalid_refs")==0 and type(d.get("canonical_refs")) is int and d["canonical_refs"]>=0 and type(d.get("max_refs_per_job")) is int and 0<=d["max_refs_per_job"]<=100
             and d.get("review_clear") is True and pre.get("schema")=="studio.render-pretrial-inventory.1" and pre.get("read_only") is True and pre.get("canonical_quiescent") is True
             and all(pre.get(k)==0 for k in ("open_ledger","orphan_ledger","active_outputs","orphan_markers","grouped_selected","other_unresolved","ungrouped_selected","ordinary_open_markers")),"durable_canonical_not_quiescent")
        count+=d["canonical_refs"]
    # Empty inventories use the original canonical gate, never vacuous proof.
    if not jobs:verify_dual_inventory(runner)
    return count

def persist_durable(path,data,confirm):
    raw=json.dumps(data,sort_keys=True,separators=(",",":")).encode()
    need(len(raw)<=MAX,"durable_checkpoint_size")
    if path.exists():
        before=stat_identity(path)
        prior=load(path)
        need(before==stat_identity(path),"durable_checkpoint_changed")
        need(prior.get("schema")==DURABLE_SCHEMA and prior.get("legacy_sha256")==data["legacy_sha256"] and isinstance(prior.get("jobs"),list),"durable_checkpoint_identity")
        jobs={j["jobId"]:j for j in data["jobs"]}
        need(len({j["jobId"] for j in prior["jobs"]})==len(prior["jobs"]),"durable_checkpoint_duplicate")
        need(all(jobs.get(j["jobId"])==j for j in prior["jobs"]),"durable_checkpoint_history_changed")
        old=path.read_bytes()
        if prior==data:return
        backup=write_archive_copy(path.parent,old,backup=True)
        stage=write_archive_copy(path.parent,raw,backup=False)
        need(backup.read_bytes()==old and path.read_bytes()==old and confirm()==data and stage.read_bytes()==raw,"durable_checkpoint_rollover")
        os.replace(stage,path)
    else:
        need(not path.exists() and confirm()==data,"durable_checkpoint_changed")
        # Exclusive installation: no overwrite of unknown concurrent data.
        with path.open("xb") as f:
            f.write(raw);f.flush();os.fsync(f.fileno())
    need(load(path)==data,"durable_checkpoint_readback")

def durable_main(root,runner,action):
    archived=archive_path(root)
    path=archived.parent/"terminal-handoff-durable-v2.json"
    def snap():
        initial=health(TARGET)
        data=durable_inventory(root,archived,initial.get("remotionJobs"))
        again=health(TARGET)
        need(again.get("remotionJobs")==initial.get("remotionJobs"),"durable_inventory_changed")
        return data
    data=snap()
    refs=verify_consumer_census(data,runner)
    if action=="prepare":
        # The confirmation re-reads the local inventory/bytes only, not DB.
        persist_durable(path,data,snap)
    else:
        need(load(path)==data,"durable_checkpoint_mismatch")
    if action=="readback":
        # Prove the unchanged runtime's existing lazy local terminal recovery
        # for an actual journal-only completion and (when present) failure.
        # Do not rebuild the historical in-memory map or bypass its limiter.
        for status in ("completed","failed"):
            candidates=[j for j in data["jobs"] if not j["evidence"]["archived"] and j["status"]==status]
            if candidates:
                j=candidates[-1]
                p=read(LOCAL+"/status/"+j["jobId"])
                need(p.get("found") is True and summary(p)=={k:v for k,v in j.items() if k!="evidence"},"durable_local_status_readback")
        health(TARGET)
    print("REMOTION2846_HANDOFF_"+action.upper()+"="+json.dumps({"jobs":len(data["jobs"]),"legacy_jobs":sum(j["evidence"]["archived"] for j in data["jobs"]),"canonical_refs":refs,"archive_sha256":sha(path.read_bytes()),"legacy_archive_unchanged":True,"durable_journal_mode":True}),flush=True)


def durable_self_test():
    # 291 archived + 602 journal jobs - 31 overlap = 862, equivalent to the
    # observed production topology without production media or network calls.
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp).resolve()
        for d in ("render-props","out","selected-photo-terminal-journal-v1","selected-photo-render-admission-v1"):(root/d).mkdir()
        old=[];ev=[];visible=[]
        media=b"x"*1100;stamp="2026-12-18T01:02:03.000Z"
        for i in range(862):
            ident=f"job-20261218010203-{i:08x}-{i:032x}"
            claim=f"12345678-1234-4234-8234-{i:012x}"
            fn=f"managed-v1-{ident}-{i:032x}.mp4"
            completed=i<857;artifact={"bytes":len(media),"sha256":sha(media)} if completed else None
            s={"jobId":ident,"filename":fn,"status":"completed" if completed else "failed","createdAt":stamp,"updatedAt":stamp,"holdsRemotionSlot":False}
            visible.append(s)
            if completed:(root/"out"/fn).write_bytes(media)
            if i<291:
                old.append({**s,"found":True,"childPid":None})
                ev.append({"jobId":ident,"artifact":artifact,"canonical_ids":[]})
            if i>=260:
                a={"schema":1,"claim":claim,"jobId":ident,"filename":fn,"digest":"a"*64}
                t={"schema":1,"claim":claim,"jobId":ident,"filename":fn,"admissionDigest":"a"*64,"status":s["status"],"createdAt":stamp,"updatedAt":stamp,"completedAt":stamp if completed else None,"artifact":artifact}
                (root/"selected-photo-render-admission-v1"/(sha(claim.encode())+".json")).write_text(json.dumps(a))
                (root/"selected-photo-terminal-journal-v1"/(sha(ident.encode())+".json")).write_text(json.dumps(t))
        archive=archive_path(root)
        archive.write_text(json.dumps({"schema":1,"jobs":old,"evidence":ev}))
        prior=archive.read_bytes()
        result=durable_inventory(root,archive,visible)
        assert len(result["jobs"])==862 and sum(j["evidence"]["archived"] for j in result["jobs"])==291
        assert durable_inventory(root,archive,visible[:291])==result # normal new-runtime restart
        path=archive.parent/"terminal-handoff-durable-v2.json"
        persist_durable(path,result,lambda:result)
        assert archive.read_bytes()==prior and load(path)==result
        def rejected(f,reason):
            try:f()
            except RuntimeError as exc:assert str(exc)==reason,(str(exc),reason)
            else:raise AssertionError(reason)
        rejected(lambda:durable_inventory(root,archive,visible+[visible[-1]]),"durable_live_job_uncovered")
        rejected(lambda:durable_inventory(root,archive,visible[1:]),"legacy_status_missing")
        changed=dict(visible[-1],filename="bad.mp4")
        rejected(lambda:durable_inventory(root,archive,[*visible[:-1],changed]),"durable_live_job_uncovered")
        f=root/"out"/visible[400]["filename"]
        f.write_bytes(b"y"*len(media))
        rejected(lambda:durable_inventory(root,archive,visible),"completed_media_changed")
        f.write_bytes(media)
        rejected(lambda:persist_durable(path,{**result,"jobs":result["jobs"][1:]},lambda:result),"durable_checkpoint_history_changed")
        jf=root/"selected-photo-terminal-journal-v1"/(sha(visible[-1]["jobId"].encode())+".json")
        original=jf.read_bytes();j=json.loads(original);j["admissionDigest"]="b"*64;jf.write_text(json.dumps(j))
        rejected(lambda:durable_inventory(root,archive,visible),"durable_admission_binding")
        jf.write_bytes(original)
        jf.rename(jf.with_suffix(".invalid"))
        rejected(lambda:durable_inventory(root,archive,visible),"durable_journal_entry")
        jf.with_suffix(".invalid").rename(jf)
        assert archive.read_bytes()==prior and durable_inventory(root,archive,visible)==result
    print("REMOTION4891_DURABLE_HISTORY_862_FIXTURE_PASS")

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("action",choices=("prepare","verify","readback"))
    ap.add_argument("--renderer",required=True,type=Path)
    ap.add_argument("--runner",required=True,type=Path)
    ap.add_argument("--current-release",action="store_true",help="Same-release protected terminal handoff; preserve existing archive proof")
    ap.add_argument("--durable-same-capacity",action="store_true",help="Journal-backed same-capacity release; legacy archive remains unchanged")
    args=ap.parse_args()
    root=args.renderer.resolve(); runner=args.runner.resolve()
    need(root.name.lower()=="remotion_renderer" and root.parent.name.lower()=="services"
         and runner.name.lower()=="service" and runner.parent.name.lower()=="pipeline-runner"
         and runner.parent.parent==root.parent,"runtime_layout_unverified")
    if args.durable_same_capacity:
        need(args.current_release,"durable_mode_scope")
        durable_main(root,runner,args.action)
        return
    path=archive_path(root)
    version=TARGET if args.current_release or args.action=="readback" else PRIOR
    if args.current_release: verify_dual_inventory(runner)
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
        if sys.argv[1:]==["--self-test"]: self_test();durable_self_test()
        else: main()
    except Exception as exc:
        # Do not emit raw response/props, credential, or absolute local paths.
        msg=str(exc)
        print("REMOTION2846_HANDOFF_ERROR="+(msg if isinstance(exc,RuntimeError) and re.fullmatch("[a-z_]{1,100}",msg) else type(exc).__name__),flush=True)
        sys.exit(1)
