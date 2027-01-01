"""Exact published delivery copies: prove bytes and stage recovery; no delete,
no canonical edits, no release of Drive final or current R2 preview."""
import collections,hashlib,importlib.util,json,os,re,sys,time
from pathlib import Path
from urllib.parse import quote,urlsplit
MAX_OWNERS=25;MAX_STAGE=8;MAX_BYTES=1024**3;MAX_READ=3*1024**3
PUB=re.compile(r"publish/platform-output-(\d+)/([A-Za-z0-9_-]{10,200})\.mp4")
KEEP=re.compile(r"studio/previews/[A-Za-z0-9_-]+/(?:jobs/[A-Za-z0-9_.-]+|current)\.mp4")
def check(ok,reason):
    if not ok:raise RuntimeError(reason)
def mod(name,path):
    s=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def sha(s):return hashlib.sha256(s.encode()).hexdigest()
def identity(r):return {k:r[k] for k in ("key","size","etag","uploaded")}
def scope(a):
    rows=a.get("owners")
    check(a.get("schema")==1 and a.get("scope")=="published_delivery_copy_proof_only" and a.get("source_run")==53110094041 and a.get("source_job")==164461965745 and isinstance(rows,list) and 0<len(rows)<=MAX_OWNERS,"activation_scope")
    check(len({r["output_number"] for r in rows})==len(rows) and all(type(r["output_number"]) is int and r["output_number"]>0 and type(r["bytes"]) is int and 0<r["bytes"]<=256*1024**2 and re.fullmatch(r"[a-f0-9]{64}",r["key_sha256"]) and re.fullmatch(r"[a-f0-9]{64}",r["drive_id_sha256"]) for r in rows),"activation_rows")
    return rows
def stream(media,row,deadline,target=None):
    key=row["key"];check((PUB.fullmatch(key) or KEEP.fullmatch(key)) and 0<row["size"]<=256*1024**2,"stream_scope")
    h=hashlib.sha256();n=0
    with media.get("https://media.chicagoshining.com/"+quote(key,safe="/"),headers={"Accept-Encoding":"identity","Cache-Control":"no-cache","If-Match":'"'+row["etag"].strip('"')+'"'},stream=True,timeout=(8,15),allow_redirects=False) as res:
        check(res.status_code==200 and res.headers.get("ETag","").strip('"')==row["etag"].strip('"') and res.headers.get("Content-Encoding","identity")=="identity","stream_identity")
        f=target.open("xb") if target else None
        try:
            for buf in res.iter_content(256*1024):
                n+=len(buf);check(n<=row["size"] and time.monotonic()<deadline,"stream_budget");h.update(buf)
                if f:f.write(buf)
            if f:f.flush();os.fsync(f.fileno())
        finally:
            if f:f.close()
    check(n==row["size"],"stream_size");return h.hexdigest()
def family_alternates(c,d,version):
    prefix="publish/platform-output-"+str(c["output_number"])+"/";rows=d.get("objects")
    check(d.get("ok") is True and d.get("version")==version and d.get("prefix")==prefix and isinstance(rows,list) and len(rows)<=100 and d.get("count")==len(rows),"family_list_identity")
    check(all(isinstance(r,dict) and isinstance(r.get("key"),str) and r["key"].startswith(prefix) for r in rows) and len({r["key"] for r in rows})==len(rows),"family_scope")
    if d.get("truncated") is not False or d.get("next_cursor") is not None:return len(rows),False,[]
    return len(rows),True,[dict(c,alternate=r["key"]) for r in rows if PUB.fullmatch(r["key"]) and sha(r["key"])!=c["key_sha256"] and type(r.get("size")) is int and r["size"]==c["bytes"]]
def main():
    if sys.argv[1:]==["--self-test"]:
        assert PUB.fullmatch("publish/platform-output-42/ABCDEFGHIJKLM.mp4") and not PUB.fullmatch("publish/platform-output-42/../x.mp4") and KEEP.fullmatch("studio/previews/rec123/jobs/job-x.mp4")
        key="publish/platform-output-42/ABCDEFGHIJKLM.mp4";old="publish/platform-output-42/ABCDEFGHIJKLO.mp4"
        c={"output_number":42,"key_sha256":sha(key),"bytes":10}
        d={"ok":True,"version":"fixture","prefix":"publish/platform-output-42/","objects":[{"key":key,"size":10},{"key":old,"size":10}],"count":2,"truncated":False,"next_cursor":None}
        assert [v["alternate"] for v in family_alternates(c,d,"fixture")[2]]==[old]
        d["truncated"]=True;assert not family_alternates(c,d,"fixture")[2]
        print("delivery alternate family fixtures passed");return
    import requests
    from dotenv import dotenv_values
    check(len(sys.argv)==4,"source_args")
    inv=mod("inventory",sys.argv[1]);q=mod("quarantine",sys.argv[2]);raw=Path(sys.argv[3]).read_bytes();a=json.loads(raw);approved=scope(a);digest=hashlib.sha256(raw).hexdigest()
    root=Path.cwd()/"Deployment Logs"/"Asset Purge Review";q.safe_path(root)
    q.BYTES=MAX_BYTES
    check(digest=="a84a270b616b563da0693f97aae31e709383ece0daaf120520059d1aefe129bd","exact_scope")
    dest=root/("r2-6124-alternate-delivery-"+digest)
    check(not dest.exists(),"existing_scope_requires_reconciliation")
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    check(str(env.get("SUPABASE_URL") or "").rstrip("/")==inv.CANONICAL and urlsplit(str(env.get("R2_UPLOAD_WORKER_URL") or "")).netloc==urlsplit(inv.ORIGIN).netloc,"runtime_identity")
    role=env.get("SUPABASE_SERVICE_ROLE_KEY");secret=env.get("R2_UPLOAD_WORKER_SECRET");check(bool(role and secret),"runtime_credentials")
    with requests.Session() as db,requests.Session() as worker,requests.Session() as drive,requests.Session() as media:
        for sess in (db,worker,drive,media):sess.trust_env=False
        db.headers.update({"apikey":role,"Authorization":"Bearer "+role});worker.headers["x-pipeline-secret"]=secret
        # Exact families only, no broad delivery or preview census. No canonical read if no alternate.
        candidates=[];listed=0;families=0;reasons=collections.Counter()
        # The report's envelope follows current Worker version, not the old
        # historical inventory module constant. Verify live service identity.
        health=worker.get(inv.ORIGIN+"/health",timeout=15,allow_redirects=False)
        check(health.status_code==200,"worker_health")
        hv=health.json();version=hv.get("version")
        check(hv.get("ok") is True and hv.get("bucket_configured") is True
              and version=="1.3.9-exact-preview-fence","worker_version_unverified")
        for c in approved:
            prefix="publish/platform-output-"+str(c["output_number"])+"/"
            res=worker.get(inv.ORIGIN+"/lifecycle/report",params={"prefix":prefix,"cursor":""},timeout=15,allow_redirects=False)
            check(res.status_code==200,"family_list_unavailable")
            n,complete,found=family_alternates(c,res.json(),version);listed+=n
            if not complete:reasons["family_incomplete"]+=1;continue
            families+=1;candidates.extend(found)
        if not candidates:
            print("EFFICIENCY6124_DELIVERY_ALTERNATES="+json.dumps({"families":families,"listed":listed,"scope_sha256":digest,"shortlist":0,"staged":0,"bytes":0,"removed":0,"canonical_rows":0,"canonical_bytes":0,"proof_read_bytes":0,"reasons":dict(reasons)}),flush=True);return
        candidates=sorted(candidates,key=lambda c:(-c["bytes"],c["alternate"]))[:25]
        ids=sorted({str(c["output_number"]) for c in candidates})
        dest.mkdir();q.safe_path(dest)
        res=db.get(inv.CANONICAL+"/rest/v1/platform_outputs",params={"select":"id,output_number,output_status,publish_status,review_status,do_not_publish,published_at,platform_post_url,final_file_url,studio_preview_url,publish_asset_url","output_number":"in.("+",".join(ids)+")","limit":MAX_OWNERS},timeout=12,allow_redirects=False)
        check(res.status_code==200 and len(res.content)<65536,"canonical_lookup")
        data=res.json();check(isinstance(data,list) and len(data)<=len(ids) and len({r["output_number"] for r in data})==len(data) and {str(r["output_number"]) for r in data}<=set(ids),"canonical_scope")
        owner={r["output_number"]:r for r in data};canonical_bytes=len(res.content)
        creds={k:str(env.get(k) or "") for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")};check(all(creds.values()),"drive_credentials")
        res=drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=20,allow_redirects=False)
        check(res.status_code==200 and res.json().get("access_token"),"drive_oauth");drive.headers["Authorization"]="Bearer "+res.json()["access_token"]
        manifest=[];read=0;total=0;cache={};deadline=time.monotonic()+480
        for c in candidates:
            r=owner.get(c["output_number"]);fid=inv.drive_id(r.get("final_file_url")) if r else None
            if not (r and r["output_status"]=="Published" and r["publish_status"]=="Published" and r["published_at"] and r["platform_post_url"] and not r.get("do_not_publish") and not re.search("hold|reject",str(r.get("review_status") or ""),re.I) and fid and sha(fid)==c["drive_id_sha256"]):
                reasons["terminal_or_drive_changed"]+=1;continue
            key="publish/platform-output-"+str(c["output_number"])+"/"+fid+".mp4";keep=inv.preview_paths(r.get("studio_preview_url"))
            if sha(key)!=c["key_sha256"] or r.get("publish_asset_url")!="https://media.chicagoshining.com/"+key or len(keep)!=1 or not KEEP.fullmatch(next(iter(keep))):
                reasons["publish_or_preview_identity_changed"]+=1;continue
            survivor=next(iter(keep));alternate=c["alternate"]
            if alternate==key:reasons["current_protected"]+=1;continue
            if len(manifest)>=MAX_STAGE or total+c["bytes"]>MAX_BYTES or read+3*c["bytes"]>MAX_READ:
                reasons["budget_deferred"]+=1;continue
            try:
                actual=inv.object_head(worker,alternate);retained=inv.object_head(worker,survivor);current=inv.object_head(worker,key)
                if actual["size"]!=c["bytes"] or retained["size"]!=c["bytes"] or current["size"]!=c["bytes"]:reasons["different_preview_size"]+=1;continue
                if fid not in cache:
                    d=drive.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,size,sha256Checksum,mimeType,trashed","supportsAllDrives":"true"},timeout=15,allow_redirects=False)
                    check(d.status_code==200,"drive_unavailable");v=d.json()
                    check(v.get("id")==fid and v.get("trashed") is False and v.get("mimeType")=="video/mp4" and str(v.get("size"))==str(c["bytes"]) and re.fullmatch(r"[a-f0-9]{64}",str(v.get("sha256Checksum") or "")),"drive_identity_mismatch")
                    cache[fid]=v["sha256Checksum"]
                expected=cache[fid]
                target=dest/(sha(alternate)+".mp4")
                read+=current["size"]
                if stream(media,current,deadline)!=expected:reasons["current_delivery_hash_mismatch"]+=1;continue
                read+=retained["size"]
                if stream(media,retained,deadline)!=expected:reasons["preview_hash_mismatch"]+=1;continue
                read+=actual["size"]
                if stream(media,actual,deadline,target)!=expected:
                    target.unlink();reasons["delivery_hash_mismatch"]+=1;continue
                check(q.file_hash(target)==(actual["size"],expected),"local_recovery_hash")
                check(identity(inv.object_head(worker,alternate))==identity(actual) and identity(inv.object_head(worker,key))==identity(current) and identity(inv.object_head(worker,survivor))==identity(retained),"post_identity_changed")
                manifest.append({"owner_id":r["id"],"output_number":c["output_number"],"candidate":identity(actual),"retained_delivery":identity(current),"retained_preview":identity(retained),"drive_id":fid,"sha256":expected,"bytes":actual["size"],"state":"alternate_delivery_dependency_unverified"});total+=actual["size"]
            except (RuntimeError,OSError,ValueError) as ex:
                reasons[str(ex) if re.fullmatch(r"[a-z_]+",str(ex)) else "proof_unverified"]+=1
        body={"schema":1,"activation_sha256":digest,"deletion_authority":False,"manifest":manifest}
        q.immutable_json(dest/"verified-delivery-alternates.json",body)
        print("EFFICIENCY6124_DELIVERY_ALTERNATES="+json.dumps({"families":families,"listed":listed,"shortlist":len(candidates),"staged":len(manifest),"bytes":total,"scope_sha256":digest,"candidate_key_sha256":[sha(x["candidate"]["key"]) for x in manifest],"protected":len(manifest),"removed":0,"canonical_rows":len(data),"canonical_bytes":canonical_bytes,"proof_read_bytes":read,"reasons":dict(reasons)},separators=(",",":")),flush=True)
if __name__=="__main__":main()
