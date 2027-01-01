"""#6124 bounded R2 ordinary-preview population candidate/staging window. No provider or DB mutations."""
import collections,datetime as dt,hashlib,importlib.util,json,os,re,sys,time
from pathlib import Path
from urllib.parse import quote,urlsplit
PREFIX="studio/previews/rec"
PAGES=20
MAX_OWNERS=25
MAX_STAGE=40
MAX_OBJECT=256*1024**2
MAX_BYTES=1024**3
MAX_READ=3*1024**3
JOB=re.compile(r"studio/previews/(rec[A-Za-z0-9]{14})/jobs/([A-Za-z0-9_.-]+)\.mp4")
KEEP=re.compile(r"studio/previews/(rec[A-Za-z0-9]{14})/(?:jobs/[A-Za-z0-9_.-]+|current)\.mp4")
def check(ok,why):
    if not ok:raise RuntimeError(why)
def mod(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def sha(k):return hashlib.sha256(k.encode()).hexdigest()
def identity(r):return {n:r[n] for n in ("key","size","etag","uploaded")}
def valid(r):
    return type(r.get("size")) is int and 0<r["size"]<=MAX_OBJECT and isinstance(r.get("etag"),str) and bool(r["etag"]) and isinstance(r.get("uploaded"),str) and bool(r["uploaded"]) and r.get("cleanup_allowed") is True
def old(r):return type(r.get("age_days")) in (int,float) and r["age_days"]>=30
def shortlist(rows):
    sizes=collections.defaultdict(list);jobs=collections.defaultdict(list);shape=collections.defaultdict(lambda:[0,0])
    for r in rows:
        key=r["key"];m=JOB.fullmatch(key);k=KEEP.fullmatch(key)
        label="job_revision" if m else "current_preview" if k else "legacy_other"
        if old(r):
            shape[label][0]+=1;shape[label][1]+=max(0,r.get("size",0))
        if k and valid(r):sizes[(k[1],r["size"])].append(r)
        if m and valid(r) and old(r):jobs[m[1]].append(r)
    # Metadata comparison is a shortlist only, never removal authority.
    candidates={}
    for owner,items in jobs.items():
        matched=[r for r in items if len(sizes[(owner,r["size"])])>1]
        if matched:candidates[owner]=sorted(matched,key=lambda r:(-r["size"],r["key"]))
    ordered=sorted(candidates,key=lambda o:(-sum(x["size"] for x in candidates[o]),o))
    return candidates,ordered[:MAX_OWNERS],dict(shape)
def stream(media,row,deadline,target=None):
    check(time.monotonic()<deadline and (JOB.fullmatch(row["key"]) or KEEP.fullmatch(row["key"])),"stream_scope")
    h=hashlib.sha256();n=0
    with media.get("https://media.chicagoshining.com/"+quote(row["key"],safe="/"),headers={"Accept-Encoding":"identity","Cache-Control":"no-cache","If-Match":'"'+row["etag"].strip('"')+'"'},stream=True,timeout=(8,15),allow_redirects=False) as res:
        check(res.status_code==200 and res.headers.get("ETag","").strip('"')==row["etag"].strip('"') and res.headers.get("Content-Encoding","identity")=="identity","stream_identity")
        f=target.open("xb") if target else None
        try:
            for buf in res.iter_content(256*1024):
                n+=len(buf);check(n<=row["size"] and time.monotonic()<deadline,"stream_budget");h.update(buf)
                if f:f.write(buf)
            if f:f.flush();os.fsync(f.fileno())
        finally:
            if f:f.close()
    check(n==row["size"],"stream_size")
    return h.hexdigest()
def main():
    import requests
    from dotenv import dotenv_values
    check(len(sys.argv)==3,"source_args")
    inv=mod("inventory",sys.argv[1]);q=mod("quarantine",sys.argv[2]);q.BYTES=MAX_BYTES
    root=Path.cwd()/"Deployment Logs"/"Asset Purge Review";q.safe_path(root)
    # Exact approved manifests, hash-only export. Recovery file bytes are
    # independently rehashed at the final mutation boundary, not twice here.
    cohorts=[("159bbd43dfc9a9f01c1a3619ecaf75d4f81da99f0626eca77c892fe17e28dfdb",2,55547625),("5f91a480004a0c919af27363a6118ca19d71f22f49703a84b078a60c3a3ef55d",36,632132604)]
    exported=[];known=set()
    for digest,count,size in cohorts:
        q.DIGEST=digest;q.COUNT=count;q.BYTES=size
        pairs=q.load_manifest(root/("r2-3498-exact-preview-review-"+digest+".json"))
        dest=root/("r2-3498-quarantine-"+digest);q.safe_path(dest)
        marker=dest/"verified-complete.json";q.safe_path(marker)
        check(json.loads(marker.read_text(encoding="utf-8"))=={"manifest_sha256":digest,"count":count,"bytes":size,"state":"verified_local_recovery_copy_only","deletion_authority":False},"approved_recovery_marker")
        hashes=sorted(sha(p["candidate"]["key"]) for p in pairs)
        check(len(set(hashes))==count and not known.intersection(hashes),"approved_hash_scope")
        known.update(hashes);exported.append({"manifest_sha256":digest,"count":count,"bytes":size,"hashes":hashes})
    print("R2POP6124_APPROVED_HASHES="+json.dumps(exported,separators=(",",":")),flush=True)
    q.BYTES=MAX_BYTES
    prior="379fe76dab102b59461095999412b8db810406ca362d3ff0a3aa96092fbaddf6"
    checkpoint=root/("r2-6124-window-"+prior+".json");q.safe_path(checkpoint)
    raw=checkpoint.read_bytes();check(hashlib.sha256(raw).hexdigest()==prior,"checkpoint_digest")
    previous=json.loads(raw)
    check(previous.get("prefix")==PREFIX and previous.get("complete") is False and previous.get("objects")==2000 and isinstance(previous.get("next_cursor"),str) and bool(previous["next_cursor"]) and len(set(previous.get("key_hashes",[])))==2000,"checkpoint_scope")
    prior_hashes=set(previous["key_hashes"])
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    check(str(env.get("SUPABASE_URL") or "").rstrip("/")==inv.CANONICAL and urlsplit(str(env.get("R2_UPLOAD_WORKER_URL") or "")).netloc==urlsplit(inv.ORIGIN).netloc,"identity")
    check(bool(env.get("R2_UPLOAD_WORKER_SECRET") and env.get("SUPABASE_SERVICE_ROLE_KEY")),"credentials")
    with requests.Session() as worker,requests.Session() as db,requests.Session() as drive,requests.Session() as media:
        for sess in (worker,db,drive,media):sess.trust_env=False
        worker.headers["x-pipeline-secret"]=env["R2_UPLOAD_WORKER_SECRET"]
        db.headers.update({"apikey":env["SUPABASE_SERVICE_ROLE_KEY"],"Authorization":"Bearer "+env["SUPABASE_SERVICE_ROLE_KEY"]})
        rows=[];seen=set();cursor=previous["next_cursor"];cursors={cursor};complete=False;pages=0;deadline=time.monotonic()+480
        for _ in range(PAGES):
            res=worker.get(inv.ORIGIN+"/lifecycle/report",params={"prefix":PREFIX,"cursor":cursor},timeout=15,allow_redirects=False)
            check(res.status_code==200,"provider_list")
            d=res.json();page=d.get("objects")
            check(d.get("ok") is True and d.get("service")=="chicagoshining-r2-upload" and d.get("version")=="1.3.7-exact-preview-fence" and d.get("prefix")==PREFIX and isinstance(page,list) and len(page)<=100 and d.get("count")==len(page),"page_identity")
            for r in page:
                key=r["key"];check(key.startswith(PREFIX) and key not in seen and sha(key) not in prior_hashes,"page_scope");seen.add(key);rows.append(r)
            pages+=1
            if d.get("truncated") is False:complete=True;cursor="";break
            cursor=d.get("next_cursor");check(isinstance(cursor,str) and cursor and cursor not in cursors,"page_cursor");cursors.add(cursor)
        candidates,owners,shapes=shortlist(rows)
        summary={"prefix":PREFIX,"pages":pages,"objects":len(rows),"listed_bytes":sum(r.get("size",0) for r in rows),"prefix_complete":complete,"prior_window_sha256":prior,"old_shapes":shapes,"shortlisted_owners":len(owners),"same_size_candidate_objects":sum(len(v) for v in candidates.values()),"canonical_calls":0,"canonical_rows":0,"canonical_bytes":0,"approved":False,"removed":0,"staged":0,"staged_bytes":0}
        # Preserve opaque cursor and exact metadata locally, never in public logs.
        scope={"schema":1,"prior_window_sha256":prior,"prefix":PREFIX,"pages":pages,"next_cursor":cursor,"objects":len(rows),"complete":complete,"key_hashes":sorted(sha(r["key"]) for r in rows)}
        scope_raw=(json.dumps(scope,sort_keys=True,separators=(",",":"))+"\n").encode();sid=hashlib.sha256(scope_raw).hexdigest()
        q.immutable_json(root/("r2-6124-window-"+sid+".json"),scope);summary["window_sha256"]=sid
        manifest=[];reasons=collections.Counter();read=0;staged_bytes=0
        if owners:
            res=db.get(inv.CANONICAL+"/rest/v1/platform_outputs",params={"select":"id,airtable_record_id,studio_preview_url,final_file_url,published_at,platform_post_url,remotion_job_id,output_status,publish_status,review_status","airtable_record_id":"in.("+",".join(owners)+")","limit":MAX_OWNERS},timeout=15,allow_redirects=False)
            check(res.status_code==200 and len(res.content)<65536,"canonical_lookup")
            data=res.json();check(isinstance(data,list) and len(data)<=len(owners) and len({r["airtable_record_id"] for r in data})==len(data) and {r["airtable_record_id"] for r in data}<=set(owners),"canonical_scope")
            summary.update(canonical_calls=1,canonical_rows=len(data),canonical_bytes=len(res.content))
            owners_by={r["airtable_record_id"]:r for r in data}
            creds={k:str(env.get(k) or "") for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
            check(all(creds.values()),"drive_credentials")
            res=drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=20,allow_redirects=False)
            check(res.status_code==200 and res.json().get("access_token"),"drive_oauth");drive.headers["Authorization"]="Bearer "+res.json()["access_token"]
            scratch=root/("r2-6124-proof-"+sid);scratch.mkdir(exist_ok=True);q.safe_path(scratch)
            for owner in owners:
                r=owners_by.get(owner);state={str(r.get(n) or "").lower().strip() for n in ("output_status","publish_status","review_status")} if r else set()
                if not r or "published" not in state or not r.get("published_at") or not r.get("platform_post_url") or any("hold" in x or "reject" in x or x in ("scheduled","failed") for x in state):
                    reasons["not_terminal_or_owner_unverified"]+=1;continue
                keep=inv.preview_paths(r.get("studio_preview_url"));fid=inv.drive_id(r.get("final_file_url"))
                if len(keep)!=1 or not fid or not KEEP.fullmatch(next(iter(keep))) or KEEP.fullmatch(next(iter(keep)))[1]!=owner:
                    reasons["survivor_lineage_unknown"]+=1;continue
                key=next(iter(keep));eligible=[c for c in candidates[owner] if c["key"]!=key and JOB.fullmatch(c["key"])[2]!=r.get("remotion_job_id")]
                if not eligible:continue
                retained=inv.object_head(worker,key)
                if not valid(retained):reasons["survivor_identity_unknown"]+=1;continue
                eligible=[c for c in eligible if c["size"]==retained["size"]]
                if not eligible:reasons["different_current_size"]+=1;continue
                if read+2*retained["size"]>MAX_READ or staged_bytes+retained["size"]>MAX_BYTES or len(manifest)>=MAX_STAGE:reasons["budget_deferred"]+=len(eligible);continue
                res=drive.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,size,sha256Checksum,mimeType,trashed","supportsAllDrives":"true"},timeout=15,allow_redirects=False)
                if res.status_code!=200:reasons["drive_unavailable"]+=1;continue
                d=res.json();expected=d.get("sha256Checksum")
                if not (d.get("id")==fid and d.get("trashed") is False and d.get("mimeType")=="video/mp4" and str(d.get("size"))==str(retained["size"]) and isinstance(expected,str) and re.fullmatch(r"[a-f0-9]{64}",expected)):
                    reasons["drive_identity_mismatch"]+=1;continue
                read+=retained["size"]
                if stream(media,retained,deadline)!=expected:reasons["survivor_hash_mismatch"]+=1;continue
                for c in eligible:
                    if len(manifest)>=MAX_STAGE or staged_bytes+c["size"]>MAX_BYTES or read+c["size"]>MAX_READ:reasons["budget_deferred"]+=1;continue
                    actual=inv.object_head(worker,c["key"])
                    if not valid(actual) or identity(actual)!=identity(c):reasons["candidate_changed"]+=1;continue
                    target=scratch/(sha(c["key"])+".mp4");check(not target.exists(),"existing_proof_requires_reconciliation")
                    read+=c["size"]
                    try:
                        digest=stream(media,actual,deadline,target)
                        if digest!=expected:
                            target.unlink();reasons["different_candidate_bytes"]+=1;continue
                        check(q.file_hash(target)==(c["size"],expected),"local_copy_hash")
                        if identity(inv.object_head(worker,c["key"]))!=identity(actual) or identity(inv.object_head(worker,key))!=identity(retained):
                            target.unlink();reasons["post_identity_changed"]+=1;continue
                        manifest.append({"candidate":identity(actual),"retain_preview":identity(retained),"owner_id":r["id"],"retain_drive_id":fid,"sha256":expected,"bytes":c["size"]});staged_bytes+=c["size"]
                    except Exception:
                        # Never delete a pre-existing or ambiguous local proof. Stop
                        # after a transfer error; no broad retry.
                        raise
            if manifest:
                payload={"schema":1,"action":"owner_review_only","provider":"r2_upload_binding","approved":False,"requires_fresh_dependency_and_identity_recheck":True,"requires_recoverable_quarantine":True,"pairs":manifest}
                raw=(json.dumps(payload,sort_keys=True,separators=(",",":"))+"\n").encode();digest=hashlib.sha256(raw).hexdigest()
                dest=root/("r2-3498-quarantine-"+digest);dest.mkdir(exist_ok=False);q.safe_path(dest)
                for p in manifest:
                    name=sha(p["candidate"]["key"])+".mp4";src=scratch/name;check(q.file_hash(src)==(p["bytes"],p["sha256"]),"local_source_hash");src.rename(dest/name)
                    q.immutable_json(dest/(name+".json"),{"manifest_sha256":digest,"recovery_file":name,"sha256":p["sha256"],"bytes":p["bytes"],"candidate":p["candidate"],"retain_preview":p["retain_preview"],"retain_drive_id":p["retain_drive_id"],"owner_id":p["owner_id"],"state":"verified_local_recovery_copy_only"})
                q.immutable_json(root/("r2-3498-exact-preview-review-"+digest+".json"),payload)
                check((root/("r2-3498-exact-preview-review-"+digest+".json")).read_bytes()==raw,"manifest_hash")
                q.immutable_json(dest/"verified-complete.json",{"manifest_sha256":digest,"count":len(manifest),"bytes":staged_bytes,"state":"verified_local_recovery_copy_only","deletion_authority":False})
                summary["manifest_sha256"]=digest;summary["staged"]=len(manifest);summary["staged_bytes"]=staged_bytes;summary["candidate_key_sha256"]=sorted(sha(x["candidate"]["key"]) for x in manifest)
        summary["proof_read_bytes"]=read;summary["reasons"]=dict(reasons)
        print("R2POP6124_PASS="+json.dumps(summary,separators=(",",":")),flush=True)
def self_test():
    owner="recABCDEFGHIJKLMN";base="studio/previews/"+owner
    def row(k,size=100,age=40):return {"key":k,"size":size,"age_days":age,"etag":"a","uploaded":"2026-11-01T00:00:00Z","cleanup_allowed":True}
    r=[row(base+"/jobs/old.mp4"),row(base+"/current.mp4"),row(base+"/jobs/different.mp4",200),row("studio/previews/recZZZZZZZZZZZZZZ/current.mp4"),row(base+"/jobs/young.mp4",100,1),row(base+"/legacy.mp4")]
    c,o,s=shortlist(r);assert o==[owner] and [x["key"] for x in c[owner]]==[base+"/jobs/old.mp4"];assert s["legacy_other"]==[1,100]
    assert shortlist([row(base+"/jobs/old.mp4")])[1]==[]
    print("2 bounded shortlist fixtures passed")
if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:self_test()
    else:
        try:main()
        except Exception as e:
            print("R2POP6124_ERROR="+json.dumps({"reason":str(e) if isinstance(e,RuntimeError) and re.fullmatch(r"[a-z_]+",str(e)) else type(e).__name__}),flush=True);sys.exit(1)
