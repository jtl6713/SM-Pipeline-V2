"""Exact owner-approved R2 duplicate proof; no scans or mutations."""
import hashlib,importlib.util,json,re,sys
from pathlib import Path
from urllib.parse import urlsplit
COHORTS={"743c3d424a8579b9a2327d3db77acbb987e8a487fe6bdf81ff34ae5ceb22e25f":(6,110265970,{"2e749542a50d5f692e2dafa5c9fd30b32bf2781940f2a929c5cad8b161a0c034","825fe2ea8bb64d05d98efe74304e12423b8b93632836778e3fb8a8106189a4b5","8272d3870c9e2ad5f87a8c4a26f2e0a3d1370ba66abe094aecb381f482f1b0df","b7b180a9a02f6d23fbad4fd0a115584e805f7eff45974c823b0d54e47d6a4155","bba10746fea9103ac0bf0e0d19a04b1db1583a8ba30e8910ff4936bbe8c76121","bc237095b0e30eca4ff0c15bbc588bbbe0114e4a4b73190868338e906ae0b462"})}
KEYS=set().union(*(v[2] for v in COHORTS.values()))
PROTECTED_KEYS={"825fe2ea8bb64d05d98efe74304e12423b8b93632836778e3fb8a8106189a4b5"}
def check(ok,reason):
    if not ok:raise RuntimeError(reason)
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def keysha(k):return hashlib.sha256(k.encode()).hexdigest()
def owner_ok(p,owner,inv):
    c,k=p["candidate"],p["retain_preview"]
    m=re.fullmatch(r"studio/previews/([A-Za-z0-9_-]+)/jobs/([A-Za-z0-9_.-]+)\.mp4",c["key"])
    state={str(owner.get(n) or "").strip().lower() for n in ("output_status","publish_status","review_status")} if owner else set()
    return bool(m and owner and owner["id"]==p["owner_id"] and m[1] in (owner["id"],owner.get("airtable_record_id")) and owner.get("published_at") and owner.get("platform_post_url") and "published" in state and not any("hold" in x or "reject" in x or x in ("scheduled","failed") for x in state) and owner.get("remotion_job_id")!=m[2] and inv.preview_paths(owner.get("studio_preview_url"))=={k["key"]} and inv.drive_id(owner.get("final_file_url"))==p["retain_drive_id"] and k["key"].startswith("studio/previews/"+m[1]+"/"))
def load_cohort(q,root,digest,count,size):
    check((q.DIGEST,q.COUNT,q.BYTES)==(digest,count,size),"manifest_module_scope")
    pairs=q.load_manifest(root/("r2-3498-exact-preview-review-"+digest+".json"))
    dest=root/("r2-3498-quarantine-"+digest);q.safe_path(dest)
    marker=dest/"verified-complete.json";q.safe_path(marker)
    check(json.loads(marker.read_text(encoding="utf-8"))=={"manifest_sha256":digest,"count":count,"bytes":size,"state":"verified_local_recovery_copy_only","deletion_authority":False},"recovery_marker")
    return pairs,dest
def main():
    import requests
    from dotenv import dotenv_values
    check(len(sys.argv)==3,"source_arguments")
    inv=module("inventory",sys.argv[2])
    root=Path.cwd()/"Deployment Logs"/"Asset Purge Review"
    inputs=[]; blocked={}
    for digest,(count,size,allowed) in COHORTS.items():
        q=module("quarantine_"+digest[:8],sys.argv[1]);q.DIGEST=digest;q.COUNT=count;q.BYTES=size
        try:
            pairs,dest=load_cohort(q,root,digest,count,size)
            check({keysha(p["candidate"]["key"]) for p in pairs}==allowed,"key_scope")
            inputs.extend((q,dest,digest,p) for p in pairs)
        except (RuntimeError,OSError,ValueError) as ex:
            blocked[digest]=str(ex) if isinstance(ex,RuntimeError) and re.fullmatch(r"[a-z_]+",str(ex)) else "local_manifest_unavailable"
    check(inputs,"no_verified_manifest")
    check(len({p["candidate"]["key"] for _,_,_,p in inputs})==len(inputs),"duplicate_candidate")
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    check(str(env.get("SUPABASE_URL") or "").rstrip("/")==inv.CANONICAL,"project_mismatch")
    check(urlsplit(str(env.get("R2_UPLOAD_WORKER_URL") or "")).netloc==urlsplit(inv.ORIGIN).netloc,"worker_mismatch")
    ids=sorted({p["owner_id"] for _,_,_,p in inputs})
    check(len(ids)<=25 and all(re.fullmatch(r"[a-f0-9-]{36}",i) for i in ids),"owner_ids")
    with requests.Session() as db,requests.Session() as worker,requests.Session() as drive:
        for sess in (db,worker,drive):sess.trust_env=False
        role=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "");secret=str(env.get("R2_UPLOAD_WORKER_SECRET") or "")
        check(bool(role and secret),"missing_credentials")
        db.headers.update({"apikey":role,"Authorization":"Bearer "+role})
        worker.headers["x-pipeline-secret"]=secret
        res=db.get(inv.CANONICAL+"/rest/v1/platform_outputs",params={"select":"id,airtable_record_id,studio_preview_url,final_file_url,published_at,platform_post_url,remotion_job_id,output_status,publish_status,review_status","id":"in.("+",".join(ids)+")","limit":25},timeout=12,allow_redirects=False)
        check(res.status_code==200 and len(res.content)<65536,"canonical_owner_lookup")
        response_bytes=len(res.content);data=res.json();check(isinstance(data,list) and len(data)<=len(ids) and {r["id"] for r in data}<=set(ids),"owner_population")
        owners={x["id"]:x for x in data}
        creds={k:str(env.get(k) or "") for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
        check(all(creds.values()),"drive_credentials")
        res=drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=20,allow_redirects=False)
        check(res.status_code==200 and res.json().get("access_token"),"drive_oauth")
        drive.headers["Authorization"]="Bearer "+res.json()["access_token"]
        verified=[];drive_verified=set()
        for q,dest,digest,p in inputs:
            c,k=p["candidate"],p["retain_preview"];sha=keysha(c["key"])
            if sha in PROTECTED_KEYS:
                blocked[sha]="canonical_dependency_retained";continue
            try:
                check(owner_ok(p,owners.get(p["owner_id"]),inv),"owner_changed_or_not_terminal")
                name=sha+".mp4";receipt=dest/(name+".json");q.safe_path(receipt)
                expected={"manifest_sha256":digest,"recovery_file":name,"sha256":p["sha256"],"bytes":p["bytes"],"candidate":c,"retain_preview":k,"retain_drive_id":p["retain_drive_id"],"owner_id":p["owner_id"],"state":"verified_local_recovery_copy_only"}
                check(json.loads(receipt.read_text(encoding="utf-8"))==expected and q.file_hash(dest/name)==(p["bytes"],p["sha256"]),"recovery_copy_changed")
                check(inv.identity(inv.object_head(worker,c["key"]))==inv.identity(c) and inv.identity(inv.object_head(worker,k["key"]))==inv.identity(k),"provider_identity_changed")
                fid=p["retain_drive_id"];check(re.fullmatch(r"[A-Za-z0-9_-]{10,200}",fid) is not None,"drive_id")
                final_identity=(fid,p["bytes"],p["sha256"])
                if final_identity not in drive_verified:
                    res=drive.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,size,sha256Checksum,mimeType,trashed","supportsAllDrives":"true"},timeout=15,allow_redirects=False)
                    check(res.status_code==200,"drive_final_unavailable");d=res.json()
                    check(d.get("id")==fid and d.get("trashed") is False and d.get("mimeType")=="video/mp4" and str(d.get("size"))==str(p["bytes"]) and d.get("sha256Checksum")==p["sha256"],"drive_final_changed")
                    drive_verified.add(final_identity)
                verified.append({"manifest":digest,"candidate":c,"retain_preview":k,"sha256":p["sha256"],"bytes":p["bytes"]})
            except (RuntimeError,OSError,ValueError) as ex:
                blocked[sha]=str(ex) if isinstance(ex,RuntimeError) and re.fullmatch(r"[a-z_]+",str(ex)) else "preflight_failed"
        # Only the authenticated Ops job observer receives this envelope.
        print("R2PUBLIC6124_DATA="+json.dumps({"verified":verified,"blocked":blocked,"canonical_rows":len(data),"canonical_bytes":response_bytes,"canonical_calls":1},separators=(",",":")),flush=True)
if __name__=="__main__":main()
