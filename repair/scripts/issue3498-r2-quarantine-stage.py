"""Stage verified local recovery copies; never mutate R2, Drive or Supabase."""
import hashlib,importlib.util,json,os,re,stat,sys,time
from pathlib import Path
from urllib.parse import quote,urlsplit

DIGEST="74f654300b645018a2019206713d70417d27b4e0b51b70fcb66a922cdca4c48e"
COUNT=3
BYTES=23486990
def require(ok,reason):
    if not ok:raise RuntimeError(reason)
def emit(kind,d):print("R2QUARANTINE3498_"+kind+"="+json.dumps(d,separators=(",",":")),flush=True)
def safe_path(p):
    for x in (p,*p.parents):
        st=x.lstat()
        require(not stat.S_ISLNK(st.st_mode) and not getattr(st,"st_file_attributes",0)&0x400,"reparse_path_retained")
def load_manifest(p):
    safe_path(p)
    raw=p.read_bytes()
    require(hashlib.sha256(raw).hexdigest()==DIGEST,"manifest_digest_mismatch")
    m=json.loads(raw)
    require(m.get("schema")==1 and m.get("provider")=="r2_upload_binding" and m.get("action")=="owner_review_only" and m.get("approved") is False and m.get("requires_recoverable_quarantine") is True,"manifest_scope_invalid")
    pairs=m.get("pairs")
    require(isinstance(pairs,list) and len(pairs)==COUNT and sum(p["bytes"] for p in pairs)==BYTES,"manifest_population_mismatch")
    keys=set()
    for p in pairs:
        c,k=p["candidate"],p["retain_preview"]
        require(re.fullmatch(r"studio/previews/[A-Za-z0-9_-]+/jobs/[A-Za-z0-9_.-]+\.mp4",c["key"]) is not None,"candidate_scope")
        require(re.fullmatch(r"studio/previews/[A-Za-z0-9_-]+/(?:jobs/[A-Za-z0-9_.-]+|current)\.mp4",k["key"]) is not None,"survivor_scope")
        require(c["key"]!=k["key"] and c["key"] not in keys,"duplicate_or_self_survivor")
        keys.add(c["key"])
        require(type(p["bytes"]) is int and 0<p["bytes"]<=BYTES and c["size"]==k["size"]==p["bytes"] and re.fullmatch(r"[a-f0-9]{64}",p["sha256"]),"manifest_identity_invalid")
    require(not keys&{p["retain_preview"]["key"] for p in pairs},"survivor_overlap")
    return pairs
def file_hash(p):
    safe_path(p)
    st=p.lstat()
    require(stat.S_ISREG(st.st_mode) and st.st_nlink==1,"unsafe_recovery_file")
    h=hashlib.sha256();n=0
    with p.open("rb") as f:
        for chunk in iter(lambda:f.read(256*1024),b""):
            n+=len(chunk)
            require(n<=BYTES,"recovery_size_budget")
            h.update(chunk)
    return n,h.hexdigest()
def immutable_json(p,obj):
    raw=(json.dumps(obj,sort_keys=True,separators=(",",":"))+"\n").encode()
    try:
        with p.open("xb") as f:f.write(raw);f.flush();os.fsync(f.fileno())
    except FileExistsError:
        safe_path(p)
        require(p.read_bytes()==raw,"conflicting_receipt")
def stage(media,p,dest,deadline):
    row=p["candidate"]
    target=dest/(hashlib.sha256(row["key"].encode()).hexdigest()+".mp4")
    expected=(p["bytes"],p["sha256"])
    if target.exists():
        require(file_hash(target)==expected,"existing_recovery_copy_unverified")
        return target.name
    # Exclusive file: on interruption leave incomplete file for explicit reconciliation.
    # No overwrites, unlinks or retries of ambiguous local writes.
    h=hashlib.sha256();n=0
    with media.get("https://media.chicagoshining.com/"+quote(row["key"],safe="/"),headers={"Accept-Encoding":"identity","Cache-Control":"no-cache","If-Match":'"'+row["etag"].strip('"')+'"'},stream=True,timeout=(8,15),allow_redirects=False) as res:
        require(res.status_code==200 and res.headers.get("ETag","").strip('"')==row["etag"].strip('"') and res.headers.get("Content-Encoding","identity")=="identity","recovery_stream_identity_unverified")
        with target.open("xb") as f:
            for chunk in res.iter_content(256*1024):
                n+=len(chunk)
                require(n<=p["bytes"] and time.monotonic()<deadline,"recovery_stream_budget")
                h.update(chunk);f.write(chunk)
            f.flush();os.fsync(f.fileno())
    require((n,h.hexdigest())==expected and file_hash(target)==expected,"recovery_copy_hash_mismatch")
    return target.name
def main():
    import requests
    from dotenv import dotenv_values
    require(len(sys.argv)==3 and sys.argv[2] in ("stage","verify","preflight"),"inventory_source_and_phase_required")
    phase=sys.argv[2]
    emit("START",{"phase":phase,"manifest_sha256":DIGEST})
    spec=importlib.util.spec_from_file_location("inventory",sys.argv[1])
    inv=importlib.util.module_from_spec(spec);spec.loader.exec_module(inv)
    root=Path.cwd()/"Deployment Logs"/"Asset Purge Review"
    safe_path(root)
    pairs=load_manifest(root/("r2-3498-exact-preview-review-"+DIGEST+".json"))
    dest=root/("r2-3498-quarantine-"+DIGEST)
    dest.mkdir(exist_ok=True);safe_path(dest)
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    require(str(env.get("SUPABASE_URL") or "").rstrip("/")==inv.CANONICAL,"wrong_project")
    configured=urlsplit(str(env.get("R2_UPLOAD_WORKER_URL") or ""))
    require(configured.scheme=="https" and configured.netloc==urlsplit(inv.ORIGIN).netloc,"wrong_worker")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip();secret=str(env.get("R2_UPLOAD_WORKER_SECRET") or "").strip()
    require(bool(key and secret),"missing_credentials")
    creds={k:str(env.get(k) or "").strip() for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
    require(all(creds.values()),"drive_credentials_missing")
    with requests.Session() as db,requests.Session() as worker,requests.Session() as drive,requests.Session() as media:
        for sess in (db,worker,drive,media):sess.trust_env=False
        db.headers.update({"apikey":key,"Authorization":"Bearer "+key})
        worker.headers["x-pipeline-secret"]=secret
        index={};refs,coverage=inv.collect_references(db,owner_index=index)
        require(coverage["complete_pagination"],"dependency_scan_incomplete")
        emit("CENSUS",{"phase":phase,"complete":True,"references":len(refs)})
        if phase in ("verify","preflight"):
            if phase=="preflight":
                # Approval is restricted to the pinned manifest; this phase cannot delete.
                receipt=dest/"verified-complete.json";safe_path(receipt)
                require(json.loads(receipt.read_text(encoding="utf-8"))=={"manifest_sha256":DIGEST,"count":COUNT,"bytes":BYTES,"state":"verified_local_recovery_copy_only","deletion_authority":False},"quarantine_completion_receipt_missing")
                response=drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=20,allow_redirects=False)
                require(response.status_code==200,"drive_oauth_unavailable")
                token=response.json().get("access_token");require(bool(token),"drive_token_missing")
                drive.headers["Authorization"]="Bearer "+token
            for p in pairs:
                c,k=p["candidate"],p["retain_preview"]
                require(c["key"] not in refs,"candidate_reference_detected")
                require(inv.lineage_evidence(c["key"],index,True)=="revision_published_owner_other_preview_final_readback_required","owner_lineage_changed")
                owner=inv.exact_owner(index,"platform_outputs",c["key"].split("/")[2])
                require(owner and owner["id"]==p["owner_id"] and inv.preview_paths(owner.get("studio_preview_url"))=={k["key"]} and inv.drive_id(owner.get("final_file_url"))==p["retain_drive_id"],"owner_identity_changed")
                name=hashlib.sha256(c["key"].encode()).hexdigest()+".mp4"
                rec={"manifest_sha256":DIGEST,"recovery_file":name,"sha256":p["sha256"],"bytes":p["bytes"],"candidate":c,"retain_preview":k,"retain_drive_id":p["retain_drive_id"],"owner_id":p["owner_id"],"state":"verified_local_recovery_copy_only"}
                receipt=dest/(name+".json");safe_path(receipt)
                require(json.loads(receipt.read_text(encoding="utf-8"))==rec,"recovery_receipt_mismatch")
                require(file_hash(dest/name)==(p["bytes"],p["sha256"]),"post_stage_hash_changed")
                require(inv.identity(inv.object_head(worker,c["key"]))==inv.identity(c) and inv.identity(inv.object_head(worker,k["key"]))==inv.identity(k),"post_stage_identity_changed")
                if phase=="preflight":
                    fid=p["retain_drive_id"]
                    require(re.fullmatch(r"[A-Za-z0-9_-]{10,200}",fid),"drive_id_invalid")
                    response=drive.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,size,sha256Checksum,mimeType,trashed","supportsAllDrives":"true"},timeout=15,allow_redirects=False)
                    require(response.status_code==200,"drive_final_unavailable")
                    final=response.json()
                    require(final.get("id")==fid and final.get("trashed") is False and final.get("mimeType")=="video/mp4" and str(final.get("size"))==str(p["bytes"]) and final.get("sha256Checksum")==p["sha256"],"drive_final_changed")
            if phase=="preflight":
                # The existing worker exposes a dry-run route. Do not call the
                # mutation route: the worker currently has no atomic delete /
                # acquisition fence spanning canonical consumers and writers.
                keys=[p["candidate"]["key"] for p in pairs]
                response=worker.delete(inv.ORIGIN+"/lifecycle/objects",params={"dry_run":"true"},json={"keys":keys},timeout=15,allow_redirects=False)
                require(response.status_code==200,"provider_dry_run_unavailable")
                result=response.json()
                require(result.get("ok") is True and result.get("dry_run") is True and result.get("deleted")==[] and sorted(result.get("would_delete",[]))==sorted(keys),"dry_run_scope_unverified")
                for p in pairs:
                    require(inv.identity(inv.object_head(worker,p["candidate"]["key"]))==inv.identity(p["candidate"]) and inv.identity(inv.object_head(worker,p["retain_preview"]["key"]))==inv.identity(p["retain_preview"]),"post_dry_run_identity_changed")
                emit("PREFLIGHT",{"manifest_sha256":DIGEST,"owner_approved":True,"candidate_key_sha256":sorted(hashlib.sha256(k.encode()).hexdigest() for k in keys),"count":COUNT,"bytes":BYTES,"recovery_copies_verified":COUNT,"retained_drive_finals_verified":COUNT,"provider_dry_run_verified":True,"provider_mutations":0,"acquisition_fence_verified":False,"deletion_authority":False,"blocked_reason":"cross_consumer_acquisition_fence_unverified"})
                emit("PASS",{"manifest_sha256":DIGEST,"phase":"preflight","read_only":True,"physical_removal":False,"provider_mutations":0,"deletion_authority":False})
                return
            immutable_json(dest/"verified-complete.json",{"manifest_sha256":DIGEST,"count":COUNT,"bytes":BYTES,"state":"verified_local_recovery_copy_only","deletion_authority":False})
            emit("PASS",{"manifest_sha256":DIGEST,"copies_verified":COUNT,"bytes_recoverable":BYTES,"provider_mutations":0,"permanent_deleted":0,"post_dependency_scan_complete":True,"deletion_authority":False,"snapshot_atomic":False})
            return
        response=drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=20,allow_redirects=False)
        require(response.status_code==200,"drive_oauth_unavailable")
        token=response.json().get("access_token");require(bool(token),"drive_token_missing")
        drive.headers["Authorization"]="Bearer "+token
        receipts=[];deadline=time.monotonic()+120
        for p in pairs:
            c,k=p["candidate"],p["retain_preview"]
            require(c["key"] not in refs,"candidate_reference_detected")
            require(inv.lineage_evidence(c["key"],index,True)=="revision_published_owner_other_preview_final_readback_required","owner_lineage_changed")
            owner=inv.exact_owner(index,"platform_outputs",c["key"].split("/")[2])
            require(owner and owner["id"]==p["owner_id"] and inv.preview_paths(owner.get("studio_preview_url"))=={k["key"]} and inv.drive_id(owner.get("final_file_url"))==p["retain_drive_id"],"owner_identity_changed")
            old=inv.object_head(worker,c["key"]);keep=inv.object_head(worker,k["key"])
            require(inv.identity(old)==inv.identity(c) and inv.identity(keep)==inv.identity(k) and old.get("cleanup_allowed") is True,"provider_identity_changed")
            fid=p["retain_drive_id"]
            require(re.fullmatch(r"[A-Za-z0-9_-]{10,200}",fid),"drive_id_invalid")
            response=drive.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,size,sha256Checksum,mimeType,trashed","supportsAllDrives":"true"},timeout=15,allow_redirects=False)
            require(response.status_code==200,"drive_final_unavailable")
            final=response.json()
            require(final.get("id")==fid and final.get("trashed") is False and final.get("mimeType")=="video/mp4" and str(final.get("size"))==str(p["bytes"]) and final.get("sha256Checksum")==p["sha256"],"drive_final_changed")
            require(inv.stream_hash(media,keep,deadline)==p["sha256"],"retained_preview_changed")
            name=stage(media,p,dest,deadline)
            require(inv.identity(inv.object_head(worker,c["key"]))==inv.identity(c) and inv.identity(inv.object_head(worker,k["key"]))==inv.identity(k),"post_stage_identity_changed")
            receipt={"manifest_sha256":DIGEST,"recovery_file":name,"sha256":p["sha256"],"bytes":p["bytes"],"candidate":c,"retain_preview":k,"retain_drive_id":fid,"owner_id":p["owner_id"],"state":"verified_local_recovery_copy_only"}
            immutable_json(dest/(name+".json"),receipt);receipts.append(receipt)
            emit("COPY",{"verified":len(receipts),"bytes":p["bytes"]})
        for rec in receipts:require(file_hash(dest/rec["recovery_file"])==(rec["bytes"],rec["sha256"]),"post_stage_hash_changed")
        emit("STAGED",{"manifest_sha256":DIGEST,"copies_verified":COUNT,"bytes_recoverable":BYTES,"provider_mutations":0,"deletion_authority":False})

def self_test():
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        p=Path(d)/"fixture";p.write_bytes(b"test")
        assert file_hash(p)==(4,hashlib.sha256(b"test").hexdigest())
        receipt=Path(d)/"receipt.json"
        immutable_json(receipt,{"v":1});immutable_json(receipt,{"v":1})
        try:immutable_json(receipt,{"v":2})
        except RuntimeError:pass
        else:raise AssertionError("conflict accepted")
        assert p.read_bytes()==b"test"
    print("recovery receipt fixtures passed")
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        else:main()
    except Exception as e:
        reason=str(e) if isinstance(e,RuntimeError) and re.fullmatch(r"[a-z0-9_]{1,100}",str(e)) else type(e).__name__
        emit("ERROR",{"reason":reason})
        raise SystemExit(1)
