"""Exact owner-approved R2 duplicate proof; no scans or mutations."""
import hashlib,importlib.util,json,re,sys
from pathlib import Path
from urllib.parse import urlsplit
LARGE="77b18550d912d7240be145f425ecab3131529c8300483c59ae66476d40746fea"
KEYS={"0173cb75e31402fac7ec70c43afd5ca784de4d2937f624db31be181e9a9d7c77","142eee26741fa1ad93542cf51da5d748c50e01f21241a0292ad7f466a3107f8d","258d59b80dc04dc78038f70c968f3b82990161f0c8a6a917f0b8bf04d5ffe4be","3487e5f829bc347e322bf85c064d3872af4e126169359294835a2a1cd0ca7f90","3a2afe743e11659f7db6fdab3ac73c8d4b3a8bd799ca732a17880a32ca0997e2","3c9fa391ccd8bea3aecb89c9c6ef84c197a3fa1cca9a55eff0d602855b920d5c","3f74224402c84ee9df325f8af7339e3572a9ef38bdcf35ea105900cc0dd11c5d","4b7465d867405da4f166271a686134563b1a5ef7d485982df0d8935410e0869c","53ec2a31fc41d0a4f141905ca385e0c5bddba969ba910b410a693784943880d0","5d5f2cbee788267f2cd90aa568f64803193b9294ae19f17bc2926ed9441d9586","6d8b29cdb81497664070aa676ca1468aeec111b3d40d415d51c5337730dfffa8","71ea4bc4773f63f7bbbb663d82d62c76f286fa8c925a1bf00879a894368e0169","7cd5f90a28899b3918fbf9c3c1e062371972b3e7057b0da4818853fbf6267de1","904b7c42a6431437e799f8de3c7967ee0bb58f9176639161ae131e11f7f15a17","90fb751f19dfa909230ad3bce20b3038b6516ac77c89ee7756cef028ba355a8b","b4fef5e122aa2361521d779cee499c037fd9044dfbe08a1f66daaa3979bc2ebc","c0276a2e2379872608b0dbf5e1383ab229f1fbcd03bb236abbb5db9a44bbba32","dc344fbe8dbd64c830f0ba63cda4f312109ec3caedf5e1addc79ce386d4f7d0e","f7ad387888a385d40cab659fa016aba155d7de7956bb4667b9a148bec84b7acc","fae041f06c7ac454ef1fd0655cd81b686104661ab96f7e1b548e4159f57ed972"}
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
    large=module("quarantine",sys.argv[1]);inv=module("inventory",sys.argv[2]);large.DIGEST=LARGE;large.COUNT=20;large.BYTES=351184780
    root=Path.cwd()/"Deployment Logs"/"Asset Purge Review"
    inputs=[]; blocked={}
    for q,digest,count,size in ((large,LARGE,20,351184780),):
        try:
            pairs,dest=load_cohort(q,root,digest,count,size)
            check({keysha(p["candidate"]["key"]) for p in pairs}==KEYS,"key_scope")
            inputs.extend((q,dest,digest,p) for p in pairs)
        except (RuntimeError,OSError,ValueError) as ex:
            blocked[digest]=str(ex) if isinstance(ex,RuntimeError) and re.fullmatch(r"[a-z_]+",str(ex)) else "local_manifest_unavailable"
    check(inputs,"no_verified_manifest")
    check(len({p["candidate"]["key"] for _,_,_,p in inputs})==len(inputs),"duplicate_candidate")
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    check(str(env.get("SUPABASE_URL") or "").rstrip("/")==inv.CANONICAL,"project_mismatch")
    check(urlsplit(str(env.get("R2_UPLOAD_WORKER_URL") or "")).netloc==urlsplit(inv.ORIGIN).netloc,"worker_mismatch")
    ids=sorted({p["owner_id"] for _,_,_,p in inputs})
    check(len(ids)<=20 and all(re.fullmatch(r"[a-f0-9-]{36}",i) for i in ids),"owner_ids")
    with requests.Session() as db,requests.Session() as worker,requests.Session() as drive:
        for sess in (db,worker,drive):sess.trust_env=False
        role=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "");secret=str(env.get("R2_UPLOAD_WORKER_SECRET") or "")
        check(bool(role and secret),"missing_credentials")
        db.headers.update({"apikey":role,"Authorization":"Bearer "+role})
        worker.headers["x-pipeline-secret"]=secret
        res=db.get(inv.CANONICAL+"/rest/v1/platform_outputs",params={"select":"id,airtable_record_id,studio_preview_url,final_file_url,published_at,platform_post_url,remotion_job_id,output_status,publish_status,review_status","id":"in.("+",".join(ids)+")","limit":20},timeout=12,allow_redirects=False)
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
