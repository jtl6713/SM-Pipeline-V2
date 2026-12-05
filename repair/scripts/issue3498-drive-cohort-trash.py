"""Digest-pinned historical duplicate cohort, max 25 per invocation. Never empty trash.
Activation requires explicit owner approval of this exact manifest; PR merge is the activation gate.
"""
import datetime,hashlib,importlib.util,json,os,re,sys
from pathlib import Path
APPROVED="a744c6804b0e916d732869b5c40813ad697f9329beae500b66fc2a37a8f4d0c4"
EXPECTED_BYTES=1385844452
EXPECTED_COUNT=3096
BATCH_SIZE=25
def emit(kind,data):print("TRASH3498_"+kind+"="+json.dumps(data,separators=(",",":")),flush=True)
def require(ok,reason):
    if not ok:raise RuntimeError(reason)
def load_manifest(path):
    raw=path.read_bytes()
    require(hashlib.sha256(raw).hexdigest()==APPROVED,"manifest_digest_mismatch")
    m=json.loads(raw)
    require(m.get("schema")==1 and m.get("provider")=="google_drive" and m.get("action")=="recoverable_trash_only" and m.get("approved") is False and m.get("scope")=="historical_uncatalogued_exact_duplicate_review","manifest_scope_invalid")
    require(m.get("max_execution_batch")==BATCH_SIZE,"manifest_batch_limit_invalid")
    pairs=m.get("pairs")
    require(isinstance(pairs,list) and len(pairs)==EXPECTED_COUNT and sum(p["bytes"] for p in pairs)==EXPECTED_BYTES,"approved_batch_mismatch")
    ids=[p["trash_file_id"] for p in pairs]
    require(len(set(ids))==EXPECTED_COUNT and not set(ids)&{p["retain_file_id"] for p in pairs},"survivor_overlap")
    for p in pairs:
        require(all(re.fullmatch(r"[A-Za-z0-9_-]{10,200}",p[k]) for k in ("trash_file_id","retain_file_id","retain_catalog_id")) and p.get("no_literal_reference_in_snapshot") is True,"manifest_identity_invalid")
        require(re.fullmatch(r"[a-f0-9]{64}",p["sha256"]) and re.fullmatch(r"[a-f0-9]{32}",p["md5"]) and type(p["bytes"]) is int and p["bytes"]>0,"manifest_checksum_invalid")
    return m
def select_batch(pairs,index):
    require(type(index) is int and 0<=index<(EXPECTED_COUNT+BATCH_SIZE-1)//BATCH_SIZE,"batch_index_invalid")
    batch=pairs[index*BATCH_SIZE:(index+1)*BATCH_SIZE]
    require(0<len(batch)<=BATCH_SIZE,"batch_size_invalid")
    return batch
def meta(drive,fid):
    r=drive.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,mimeType,size,md5Checksum,sha256Checksum,modifiedTime,parents,trashed,capabilities(canTrash),shared","supportsAllDrives":"true"},timeout=20,allow_redirects=False)
    require(r.status_code==200,"drive_metadata_unavailable")
    x=r.json();require(x.get("id")==fid,"drive_identity_mismatch")
    return x
def matches(x,p,folder,trash):
    return (x.get("parents")==[folder] and x.get("trashed") is False and x.get("mimeType")==p["mime"]
        and str(x.get("size"))==str(p["bytes"]) and x.get("sha256Checksum")==p["sha256"] and x.get("md5Checksum")==p["md5"]
        and x.get("modifiedTime")==p["trash_modified" if trash else "retain_modified"]
        and (not trash or (x.get("shared") is False and (x.get("capabilities") or {}).get("canTrash") is True)))
def owner_ok(rows,p,inventory):
    keep=rows.get(p["retain_file_id"],[])
    return p["trash_file_id"] not in rows and len(keep)==1 and keep[0]["id"]==p["retain_catalog_id"] and inventory.variant(keep[0]) and keep[0].get("active") is True and keep[0].get("do_not_use") is not True
def read_owner(db,p,inventory):
    r=db.get(inventory.CANONICAL+"/rest/v1/media_assets",params={"select":"id,google_drive_file_id,active,do_not_use,metadata","google_drive_file_id":"in.("+p["trash_file_id"]+","+p["retain_file_id"]+")","limit":"3"},timeout=15,allow_redirects=False)
    require(r.status_code==200,"catalog_read_unavailable")
    rows={}
    for row in r.json():rows.setdefault(row["google_drive_file_id"],[]).append(row)
    require(owner_ok(rows,p,inventory),"catalog_identity_changed")
def census(db,pairs,inventory):
    rows,count=inventory.catalog(db)
    records={p["trash_file_id"]:{"bytes":p["bytes"],"md5_present":True} for p in pairs}
    for p in pairs:require(owner_ok(rows,p,inventory),"catalog_owner_changed")
    coverage,hits=inventory.consumer_census(db,records,rows)
    require(coverage["complete_pagination"] is True,"consumer_coverage_incomplete")
    require(not any(hits.get(p["trash_file_id"]) for p in pairs),"candidate_reference_detected")
    return count
def append(handle,event,**data):
    handle.write(json.dumps({"event":event,"at":datetime.datetime.now(datetime.timezone.utc).isoformat(),**data},separators=(",",":"))+"\n")
    handle.flush();os.fsync(handle.fileno())
def main():
    import requests
    from dotenv import dotenv_values
    require(len(sys.argv)==3 and re.fullmatch(r"[0-9]{1,3}",sys.argv[2]),"inventory_source_and_batch_required")
    index=int(sys.argv[2])
    spec=importlib.util.spec_from_file_location("inventory",sys.argv[1]);inventory=importlib.util.module_from_spec(spec);spec.loader.exec_module(inventory)
    dest=Path.cwd()/"Deployment Logs"/"Asset Purge Review"
    manifest=load_manifest(dest/("drive-3498-review-"+APPROVED+".json"))
    pairs=select_batch(manifest["pairs"],index);folder=inventory.FOLDERS["studio_variants"]
    batch_bytes=sum(p["bytes"] for p in pairs);batch_count=len(pairs)
    require(manifest["folder_id"]==folder,"folder_scope_mismatch")
    journal=dest/("drive-3498-trash-"+APPROVED+"-batch-"+str(index).zfill(3)+".jsonl")
    # A prior incomplete batch, even from an earlier workflow, blocks all further
    # mutations. A complete batch is never reissued. No auto recovery of ambiguous
    # partial provider writes; inspect its journal and reconcile separately.
    for previous in dest.glob("drive-3498-trash-"+APPROVED+"-batch-*.jsonl"):
        events=[json.loads(line) for line in previous.read_text(encoding="utf-8").splitlines()]
        require(bool(events) and events[-1].get("event")=="verified_complete","prior_batch_incomplete")
    if journal.exists():
        emit("PASS",{"manifest_sha256":APPROVED,"batch_index":index,"already_completed":True,"newly_trashed":0,"permanent_deleted":0})
        return
    # Exclusive local claim. Never silently replay a partial provider mutation.
    with journal.open("x",encoding="utf-8") as log:
        append(log,"approved_intent",manifest_sha256=APPROVED,batch_index=index,count=batch_count,bytes=batch_bytes,action="recoverable_trash_only")
        env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
        require(str(env.get("SUPABASE_URL") or "").rstrip("/")==inventory.CANONICAL,"wrong_project")
        key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
        require(bool(key),"catalog_auth_unavailable")
        creds={k:str(env.get(k) or "").strip() for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
        require(all(creds.values()),"oauth_config_unavailable")
        with requests.Session() as db,requests.Session() as drive:
            db.trust_env=False;drive.trust_env=False
            db.headers.update({"apikey":key,"Authorization":"Bearer "+key})
            token=inventory.parsed(drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=30,allow_redirects=False),"oauth").get("access_token")
            require(isinstance(token,str) and bool(token),"oauth_token_unavailable")
            drive.headers.update({"Authorization":"Bearer "+token})
            count=census(db,pairs,inventory)
            for p in pairs:
                require(matches(meta(drive,p["trash_file_id"]),p,folder,True),"candidate_preflight_changed")
                require(matches(meta(drive,p["retain_file_id"]),p,folder,False),"survivor_preflight_changed")
            append(log,"preflight_pass",catalog_rows=count)
            emit("PREFLIGHT",{"manifest_sha256":APPROVED,"batch_index":index,"count":batch_count,"bytes":batch_bytes,"references_detected":0,"atomic":False})
            moved=[]
            try:
                for p in pairs:
                    read_owner(db,p,inventory)
                    require(matches(meta(drive,p["retain_file_id"]),p,folder,False),"survivor_changed")
                    require(matches(meta(drive,p["trash_file_id"]),p,folder,True),"candidate_changed")
                    append(log,"trash_intent",pair=p)
                    # Include ambiguous outcomes in rollback reconciliation.
                    moved.append(p)
                    result=drive.patch("https://www.googleapis.com/drive/v3/files/"+p["trash_file_id"],params={"supportsAllDrives":"true","fields":"id,trashed"},json={"trashed":True},timeout=25,allow_redirects=False)
                    require(result.status_code==200,"trash_http_unverified")
                    d=result.json();require(d.get("id")==p["trash_file_id"] and d.get("trashed") is True,"trash_response_unverified")
                    require(meta(drive,p["trash_file_id"]).get("trashed") is True,"trash_readback_unverified")
                    require(matches(meta(drive,p["retain_file_id"]),p,folder,False),"survivor_readback_changed")
                    append(log,"trash_verified",file_id=p["trash_file_id"])
                count=census(db,pairs,inventory)
                for p in pairs:
                    require(meta(drive,p["trash_file_id"]).get("trashed") is True,"final_trash_unverified")
                    require(matches(meta(drive,p["retain_file_id"]),p,folder,False),"final_survivor_unverified")
                append(log,"verified_complete",batch_index=index,count=len(moved),bytes=batch_bytes,catalog_rows=count)
                emit("PASS",{"manifest_sha256":APPROVED,"batch_index":index,"trashed":len(moved),"bytes_in_trash":batch_bytes,"retained_copies_verified":len(pairs),"catalog_mutations":0,"permanent_deleted":0,"quota_reclaimed_verified":0,"post_dependency_scan_complete":True,"snapshot_atomic":False})
            except Exception:
                failures=0
                for p in reversed(moved):
                    try:
                        d=meta(drive,p["trash_file_id"])
                        if d.get("trashed") is True:
                            q=drive.patch("https://www.googleapis.com/drive/v3/files/"+p["trash_file_id"],params={"supportsAllDrives":"true","fields":"id,trashed"},json={"trashed":False},timeout=25,allow_redirects=False)
                            require(q.status_code==200 and meta(drive,p["trash_file_id"]).get("trashed") is False,"restore_unverified")
                        else:require(d.get("trashed") is False,"restore_state_unknown")
                        append(log,"rollback_verified",file_id=p["trash_file_id"])
                    except Exception:
                        failures+=1;append(log,"rollback_unverified",file_id=p["trash_file_id"])
                emit("ROLLBACK",{"batch_index":index,"attempted":len(moved),"unverified":failures})
                raise
def reconcile_108(dest,inv_path):
    """Reconcile exact interrupted batch, never issue a provider mutation."""
    import requests,stat
    from dotenv import dotenv_values
    index=108
    manifest=load_manifest(dest/("drive-3498-review-"+APPROVED+".json"))
    pairs=select_batch(manifest["pairs"],index)
    journal=dest/("drive-3498-trash-"+APPROVED+"-batch-108.jsonl")
    if not journal.exists():return {"state":"no_pending_108","provider_mutations":0}
    for p in (journal,*journal.parents):
        st=p.lstat()
        require(not stat.S_ISLNK(st.st_mode) and not (getattr(st,"st_file_attributes",0)&0x400),"journal_reparse_path")
    raw=journal.read_bytes()
    events=[json.loads(line) for line in raw.decode("utf-8").splitlines()]
    require(bool(events),"empty_108_journal")
    if events[-1].get("event")=="verified_complete":return {"state":"already_complete","provider_mutations":0}
    first=events[0];size=sum(p["bytes"] for p in pairs)
    require(first.get("event")=="approved_intent" and first.get("manifest_sha256")==APPROVED and first.get("batch_index")==108 and first.get("count")==len(pairs) and first.get("bytes")==size and first.get("action")=="recoverable_trash_only","108_intent_mismatch")
    allowed={"approved_intent","preflight_pass","trash_intent","trash_verified","rollback_verified","rollback_unverified"}
    require(all(e.get("event") in allowed for e in events) and sum(e["event"]=="approved_intent" for e in events)==1,"108_unexpected_journal_event")
    intents=[e.get("pair") for e in events if e["event"]=="trash_intent"]
    verified=[e.get("file_id") for e in events if e["event"]=="trash_verified"]
    require(intents==pairs[:len(intents)] and verified==[p["trash_file_id"] for p in intents[:len(verified)]],"108_journal_identity_mismatch")
    require(all(e.get("file_id") in {p["trash_file_id"] for p in intents} for e in events if e["event"].startswith("rollback")),"108_rollback_scope_mismatch")
    # Check every other journal before allowing this exact exception.
    for other in dest.glob("drive-3498-trash-"+APPROVED+"-batch-*.jsonl"):
        if other==journal:continue
        rows=[json.loads(line) for line in other.read_text(encoding="utf-8").splitlines()]
        require(bool(rows) and rows[-1].get("event")=="verified_complete","other_batch_incomplete")
    spec=importlib.util.spec_from_file_location("inventory",inv_path);inv=importlib.util.module_from_spec(spec);spec.loader.exec_module(inv)
    folder=inv.FOLDERS["studio_variants"];require(manifest["folder_id"]==folder,"folder_scope_mismatch")
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    require(str(env.get("SUPABASE_URL") or "").rstrip("/")==inv.CANONICAL,"wrong_project")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    creds={k:str(env.get(k) or "").strip() for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
    require(bool(key) and all(creds.values()),"auth_unavailable")
    with requests.Session() as db,requests.Session() as drive:
        db.trust_env=False;drive.trust_env=False
        db.headers.update({"apikey":key,"Authorization":"Bearer "+key})
        token=inv.parsed(drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=30,allow_redirects=False),"oauth").get("access_token")
        require(isinstance(token,str) and bool(token),"oauth_token_unavailable")
        drive.headers.update({"Authorization":"Bearer "+token})
        count=census(db,pairs,inv)
        active=trashed=0
        for p in pairs:
            require(matches(meta(drive,p["retain_file_id"]),p,folder,False),"108_survivor_changed")
            target=meta(drive,p["trash_file_id"])
            if target.get("trashed") is False:
                require(matches(target,p,folder,True),"108_active_candidate_changed")
                active+=1
            elif target.get("trashed") is True:
                # Trash may change modifiedTime. Do not accept different content,
                # folder or shared status; require a matching prior durable intent.
                require(p in intents and target.get("parents")==[folder] and target.get("shared") is False and target.get("mimeType")==p["mime"] and str(target.get("size"))==str(p["bytes"]) and target.get("sha256Checksum")==p["sha256"] and target.get("md5Checksum")==p["md5"],"108_trashed_identity_unverified")
                trashed+=1
            else:raise RuntimeError("108_provider_state_unknown")
        emit("RECONCILE108_STATE",{"active":active,"trashed":trashed,"intents":len(intents),"verified_events":len(verified),"journal_sha256":hashlib.sha256(raw).hexdigest(),"provider_mutations":0})
        require(journal.read_bytes()==raw,"108_journal_changed")
        if active==len(pairs):
            # Windows rename refuses an existing destination. Preserve the
            # exact original journal; only the normal executor may retry.
            require(os.name=="nt","windows_atomic_archive_required")
            archived=dest/("drive-3498-reconciled-108-"+hashlib.sha256(raw).hexdigest()+".jsonl")
            require(not archived.exists(),"108_archive_already_exists")
            os.rename(journal,archived)
            require(archived.read_bytes()==raw and not journal.exists(),"108_archive_unverified")
            return {"state":"all_active_verified_archive_preserved","eligible_batch":108,"provider_mutations":0}
        if trashed==len(pairs):
            require(intents==pairs and not any(e["event"].startswith("rollback") for e in events),"108_trash_receipts_ambiguous")
            with journal.open("a",encoding="utf-8") as log:
                for p in pairs[len(verified):]:append(log,"trash_verified",file_id=p["trash_file_id"],reconciled=True)
                append(log,"verified_complete",batch_index=108,count=len(pairs),bytes=size,catalog_rows=count,reconciled=True)
            return {"state":"all_trashed_verified_checkpoint_finalized","count":len(pairs),"bytes":size,"provider_mutations":0}
        raise RuntimeError("108_mixed_state_requires_recovery")

def checkpoint(dest):
    # No provider writes and no journal creation. A partial or conflicting
    # journal is a hard stop, never a reason to replay a mutation.
    manifest=load_manifest(dest/("drive-3498-review-"+APPROVED+".json"))
    completed={}
    for journal in dest.glob("drive-3498-trash-"+APPROVED+"-batch-*.jsonl"):
        name=re.fullmatch("drive-3498-trash-"+APPROVED+r"-batch-(\d{3})\.jsonl",journal.name)
        require(bool(name),"checkpoint_journal_name_invalid")
        index=int(name[1]);pairs=select_batch(manifest["pairs"],index)
        require(index not in completed,"checkpoint_duplicate_index")
        events=[json.loads(line) for line in journal.read_text(encoding="utf-8").splitlines()]
        require(bool(events) and events[-1].get("event")=="verified_complete","prior_batch_incomplete")
        first,last=events[0],events[-1]
        size=sum(p["bytes"] for p in pairs)
        require(first.get("event")=="approved_intent" and first.get("manifest_sha256")==APPROVED and first.get("batch_index")==index and first.get("count")==len(pairs) and first.get("bytes")==size and first.get("action")=="recoverable_trash_only","checkpoint_intent_mismatch")
        require(last.get("batch_index")==index and last.get("count")==len(pairs) and last.get("bytes")==size,"checkpoint_receipt_mismatch")
        require([e.get("file_id") for e in events if e.get("event")=="trash_verified"]==[p["trash_file_id"] for p in pairs],"checkpoint_verified_ids_mismatch")
        require(not any(e.get("event","").startswith("rollback") for e in events),"checkpoint_rollback_requires_review")
        completed[index]=(len(pairs),size)
    indices=sorted(completed)
    require(indices==list(range(len(indices))),"checkpoint_noncontiguous")
    remaining=list(range(len(indices),(EXPECTED_COUNT+BATCH_SIZE-1)//BATCH_SIZE))
    return {"manifest_sha256":APPROVED,"completed_indices":indices,"remaining_indices":remaining,"verified_cohort_files":sum(x[0] for x in completed.values()),"verified_cohort_bytes":sum(x[1] for x in completed.values()),"complete":not remaining,"permanent_deleted":0,"read_only":True}

def self_test():
    p={"mime":"image/jpeg","bytes":7,"sha256":"a"*64,"md5":"b"*32,"trash_modified":"date","retain_modified":"date"}
    m={"parents":["folder"],"trashed":False,"mimeType":"image/jpeg","size":"7","sha256Checksum":"a"*64,"md5Checksum":"b"*32,"modifiedTime":"date","shared":False,"capabilities":{"canTrash":True}}
    assert matches(m,p,"folder",True)
    assert not matches({**m,"shared":True},p,"folder",True)
    assert not matches({**m,"sha256Checksum":"c"*64},p,"folder",True)
    assert not matches({**m,"trashed":True},p,"folder",False)
    cohort=list(range(EXPECTED_COUNT))
    assert len(select_batch(cohort,0))==25 and select_batch(cohort,123)==list(range(3075,3096))
    try:select_batch(cohort,124)
    except RuntimeError:pass
    else:raise AssertionError("out of range batch accepted")
    assert sum(len(select_batch(cohort,i)) for i in range(124))==EXPECTED_COUNT
    # Pure fixture journals; do not touch production or real provider data.
    import tempfile
    from unittest.mock import patch
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        rows=[{"trash_file_id":"fixture-"+str(i),"bytes":1} for i in range(EXPECTED_COUNT)]
        with patch(__name__+".load_manifest",return_value={"pairs":rows}):
            empty=checkpoint(root)
            assert empty["remaining_indices"]==list(range(124)) and empty["verified_cohort_files"]==0
            journal=root/("drive-3498-trash-"+APPROVED+"-batch-000.jsonl")
            events=[{"event":"approved_intent","manifest_sha256":APPROVED,"batch_index":0,"count":25,"bytes":25,"action":"recoverable_trash_only"}]+[{"event":"trash_verified","file_id":row["trash_file_id"]} for row in rows[:25]]
            def write_events(items):
                journal.write_text("".join(json.dumps(e)+"\n" for e in items),encoding="utf-8")
            write_events(events)
            try:checkpoint(root)
            except RuntimeError as e:assert str(e)=="prior_batch_incomplete"
            else:raise AssertionError("partial journal accepted")
            write_events(events+[{"event":"verified_complete","batch_index":0,"count":25,"bytes":25}])
            done=checkpoint(root)
            assert done["completed_indices"]==[0] and done["remaining_indices"][0]==1 and done["verified_cohort_bytes"]==25
            write_events(events+[{"event":"verified_complete","batch_index":0,"count":24,"bytes":25}])
            try:checkpoint(root)
            except RuntimeError as e:assert str(e)=="checkpoint_receipt_mismatch"
            else:raise AssertionError("wrong receipt accepted")
    print("trash identity, bounded cohort and checkpoint fixtures passed")
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        elif sys.argv[1:]==["--checkpoint"]:emit("CHECKPOINT",checkpoint(Path.cwd()/"Deployment Logs"/"Asset Purge Review"))
        elif len(sys.argv)==3 and sys.argv[1]=="--reconcile-108-checkpoint":
            dest=Path.cwd()/"Deployment Logs"/"Asset Purge Review"
            emit("RECONCILE108",reconcile_108(dest,sys.argv[2]))
            emit("CHECKPOINT",checkpoint(dest))
        else:main()
    except Exception as e:
        reason=str(e) if isinstance(e,RuntimeError) and re.fullmatch(r"[a-z0-9_]{1,100}",str(e)) else type(e).__name__
        emit("ERROR",{"reason":reason})
        raise SystemExit(1)
