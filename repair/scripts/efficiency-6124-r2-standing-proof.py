"""Exact owner-approved R2 duplicate proof; no scans or mutations."""
import hashlib,importlib.util,json,re,sys
from pathlib import Path
from urllib.parse import urlsplit
COHORTS={"159bbd43dfc9a9f01c1a3619ecaf75d4f81da99f0626eca77c892fe17e28dfdb":(2,55547625,{"b5f77349b89d94eec7036d3dffc4b57886e5b1f62178f9592550db1b30bb0316","e85acfe9a9340d365ade0b0c3f71c01f4a325c2142fa81308a8521e87f55280e"}),"5f91a480004a0c919af27363a6118ca19d71f22f49703a84b078a60c3a3ef55d":(36,632132604,{"01bd4622dfaa70415575dba5893f6e73b0b124583b35142056d932eff5d7f88d","0a11e98afe3a078ba8d4a836eef479c219dec7d834d76fa4509aa3802686cfcc","0fb4bf026e2592d913bc89f4d2afbe0d25b0be82f6c80a2b63fc5d895597300e","15dc242ea198e4a6a2cfaf1d90af88815611068220a5fc69c2a5fd000fb26cb3","182bff0b1e24f396b01a49e5128f6505b4db6e4d329d2a9933bbbed09cbb026f","18568650a8e8bf38f465145e3dbf089e7390b8e9d59c4649c32d3b0e84400143","20545d300abca15e5146bf3f569e1abf8f3e192bdd5b8c8b3deae948ea7d4e07","29b242491b3291a0f67a9e0a8c55d7a9990a3b88b49be653fb811ad3c1088a3a","2e6c0a7a74f88bc99c14e2208ddb0d0be92f8f0cc600a38f63e896c708f6e4ce","35d6b6869d80ee73f4ce5f44dd1207c2a393e20f78d8c1c772dab76111a31c41","3d26f29dbc4a7ea2e63a820f06b6d194df850665468b15fd9c85cc94c58f3aca","4d10fafb05bbb56da9dae5f74a7ae1ba7a60caf4afa157a621a581fd5a67e392","5490fbd9c7077fc0a4e1a09aba9b25eb9db4f6f00e048fdea4556486fb92cb25","5e7186a5708b8b691490f201b8e92e37c7fa85ae08f8f7c1a1233c4ca2247494","6ef0e228992eeb0fa84fb376800d9f882fe5548f1822db36324dfdfdc7f70bda","7b134b0dceadb3abdb8e860346914bc3382524966a3339e041b4478eaf882695","80c4cd2508883270064e7a2519e1c44a6cbd60ec2e8a4f85fa4ad966a44679ac","8eddc3e59ab3e997b79ea719c83af96f764e810c9bfa76ba19e5072429d2c262","9d9d6c9e57ede469777d6014e6e4d15e558611725297f90b07c1ddfc54321224","a1c26be734683e2b941f70832a15e5f1d6bde0b3b81dd95dc00b44afd1588612","bb58b0526a15f5debe3e8eb7e48664f7833aef4907e775b549ee79cc54c631fc","bce14a9121c122fba67bb63cdec86bca22cae19b5b15ed1ed1474263b8a9e9c5","be83ee7a5e1ef9ea70392445177a842977ccc7c7e124d5374870a68c10db901d","bff3626baa03d9c0c66a51b82cab67bb33f6196ef1da5b4d16050d0d7e008b65","c38429b8e6ab441a3cc01c472d806bc0223cf580ab9e4423919bbb9aa49d6917","c9eea445ffb6cc15b4fc0d2c6767c9b67fbead10ef0714c594a8e3442d1db4a7","d6e626334c03ab4339f0635466ce26aaae03f88ad68fbd574e99579ae2884e9a","dcadcef6535d1bb7cb9d284c0560a68f51cff20d571c18f7623dc5e0bd2313f2","de6e823f2317fd5b46ebccb0b470ce8a72323c3eb3fca10d0dd866d8434c6581","e3265bcadb738b58ab7ed4f4d8056a5d31dd616af4ddf35b2f1dcb4b225a3f23","e379e3e3f0d8970aeb9683d9d28926703e724c3d2a2848dc115c43674d180bff","e58d628bdd4f67d4b87b6b185b13ad95d83b229c6d8c1774beb1f6e212b74505","e8d3aaef0861ea4938723b27784f109f46dfcf1e00dffb9c473eaa50c1c2c19c","e951f02d984de5e9f43b94f1766f8bf3775d38a61e51eedbbf43326c8e01d8fd","f3742f08c2d2208e20d4db1e190e0ff50915ad6c057e86b82e1ca860b7dca32c","f4bfd6af17614a2898e6b981d236e2428545417d8b751af733237bf2e4598b0d"}),"ddc050b9e24556848f5785e650182f813cd4179ebeaebdb20ae9864b694ba7cf":(3,154696847,{"0916f34a93eb06408152c5dc0239f7a38eee5c0c4a89d7bcc6203d4f5585781a","35124a2eb73f1788f88cda7d2d687ef25f281844f27652195598292a48618842","3fc2cc06483958a33022417fe8d62e33511c4feabc13608eb7b48cc98e8345c5"})}
KEYS=set().union(*(v[2] for v in COHORTS.values()))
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
