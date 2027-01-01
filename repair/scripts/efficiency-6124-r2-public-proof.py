"""Exact owner-approved R2 duplicate proof; no scans or mutations."""
import hashlib,importlib.util,json,re,sys
from pathlib import Path
from urllib.parse import urlsplit
SMALL="74f654300b645018a2019206713d70417d27b4e0b51b70fcb66a922cdca4c48e"
LARGE="74fcd8b48b0728a0effa08abf219ffdd4a3957bab7117bdd24819b4b716d3259"
KEYS={"05b7cc036881e25fdf5470a960bee0ea858f04b812371a8fa14cfd03b3995fe8","45818ff623865c9794aaf1f4de1b6291071537d1b01cee960f47aa13d27ba566","68a83e74b0ff26de166c8c569398bb1e6ae7a617fe4415b1d61e8dd2076190f5"}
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
    check(len(sys.argv)==4,"source_arguments")
    small=module("small",sys.argv[1]);large=module("large",sys.argv[2]);inv=module("inventory",sys.argv[3])
    root=Path.cwd()/"Deployment Logs"/"Asset Purge Review"
    inputs=[]; blocked={}
    for q,digest,count,size in ((small,SMALL,3,23486990),(large,LARGE,2,146518701)):
        try:
            pairs,dest=load_cohort(q,root,digest,count,size)
            if digest==SMALL:check({keysha(p["candidate"]["key"]) for p in pairs}==KEYS,"key_scope")
            inputs.extend((q,dest,digest,p) for p in pairs)
        except (RuntimeError,OSError,ValueError) as ex:
            blocked[digest]=str(ex) if isinstance(ex,RuntimeError) and re.fullmatch(r"[a-z_]+",str(ex)) else "local_manifest_unavailable"
    check(inputs,"no_verified_manifest")
    check(len({p["candidate"]["key"] for _,_,_,p in inputs})==len(inputs),"duplicate_candidate")
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    check(str(env.get("SUPABASE_URL") or "").rstrip("/")==inv.CANONICAL,"project_mismatch")
    check(urlsplit(str(env.get("R2_UPLOAD_WORKER_URL") or "")).netloc==urlsplit(inv.ORIGIN).netloc,"worker_mismatch")
    ids=sorted({p["owner_id"] for _,_,_,p in inputs})
    check(len(ids)<=5 and all(re.fullmatch(r"[a-f0-9-]{36}",i) for i in ids),"owner_ids")
    with requests.Session() as db,requests.Session() as worker,requests.Session() as drive:
        for sess in (db,worker,drive):sess.trust_env=False
        role=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "");secret=str(env.get("R2_UPLOAD_WORKER_SECRET") or "")
        check(bool(role and secret),"missing_credentials")
        db.headers.update({"apikey":role,"Authorization":"Bearer "+role})
        worker.headers["x-pipeline-secret"]=secret
        res=db.get(inv.CANONICAL+"/rest/v1/platform_outputs",params={"select":"id,airtable_record_id,studio_preview_url,final_file_url,published_at,platform_post_url,remotion_job_id,output_status,publish_status,review_status","id":"in.("+",".join(ids)+")","limit":5},timeout=12,allow_redirects=False)
        check(res.status_code==200 and len(res.content)<65536,"canonical_owner_lookup")
        data=res.json();check(isinstance(data,list) and len(data)<=len(ids) and {r["id"] for r in data}<=set(ids),"owner_population")
        owners={x["id"]:x for x in data}
        creds={k:str(env.get(k) or "") for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
        check(all(creds.values()),"drive_credentials")
        res=drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=20,allow_redirects=False)
        check(res.status_code==200 and res.json().get("access_token"),"drive_oauth")
        drive.headers["Authorization"]="Bearer "+res.json()["access_token"]
        verified=[]
        for q,dest,digest,p in inputs:
            c,k=p["candidate"],p["retain_preview"];sha=keysha(c["key"])
            try:
                check(owner_ok(p,owners.get(p["owner_id"]),inv),"owner_changed_or_not_terminal")
                name=sha+".mp4";receipt=dest/(name+".json");q.safe_path(receipt)
                expected={"manifest_sha256":digest,"recovery_file":name,"sha256":p["sha256"],"bytes":p["bytes"],"candidate":c,"retain_preview":k,"retain_drive_id":p["retain_drive_id"],"owner_id":p["owner_id"],"state":"verified_local_recovery_copy_only"}
                check(json.loads(receipt.read_text(encoding="utf-8"))==expected and q.file_hash(dest/name)==(p["bytes"],p["sha256"]),"recovery_copy_changed")
                check(inv.identity(inv.object_head(worker,c["key"]))==inv.identity(c) and inv.identity(inv.object_head(worker,k["key"]))==inv.identity(k),"provider_identity_changed")
                fid=p["retain_drive_id"];check(re.fullmatch(r"[A-Za-z0-9_-]{10,200}",fid) is not None,"drive_id")
                res=drive.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,size,sha256Checksum,mimeType,trashed","supportsAllDrives":"true"},timeout=15,allow_redirects=False)
                check(res.status_code==200,"drive_final_unavailable");d=res.json()
                check(d.get("id")==fid and d.get("trashed") is False and d.get("mimeType")=="video/mp4" and str(d.get("size"))==str(p["bytes"]) and d.get("sha256Checksum")==p["sha256"],"drive_final_changed")
                verified.append({"manifest":digest,"candidate":c,"retain_preview":k,"sha256":p["sha256"],"bytes":p["bytes"]})
            except (RuntimeError,OSError,ValueError) as ex:
                blocked[sha]=str(ex) if isinstance(ex,RuntimeError) and re.fullmatch(r"[a-z_]+",str(ex)) else "preflight_failed"
        # Only the authenticated Ops job observer receives this envelope.
        print("R2PUBLIC6124_DATA="+json.dumps({"verified":verified,"blocked":blocked,"canonical_rows":len(data),"canonical_bytes":len(json.dumps(data)),"canonical_calls":1},separators=(",",":")),flush=True)
if __name__=="__main__":main()
