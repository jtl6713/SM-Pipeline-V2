"""Seven-day bounded read-only storage and autonomous cleanup evidence."""
import collections
import hashlib
import json
import os
import re
import sqlite3
import stat
import sys
import tempfile
import time
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit

CANONICAL="https://vkwvscgisqsbuwagdvtb.supabase.co"
R2="https://chicagoshining-r2-upload.joseph-t-logan.workers.dev"
R2_VERSION="1.3.2-lifecycle-readonly-pagination"
JOB=re.compile(r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}")
HEX=re.compile(r"[a-f0-9]{64}")

def emit(kind,data):
    print("STORAGE3498_"+kind+"="+json.dumps(data,separators=(",",":")),flush=True)

def is_link(s):
    return stat.S_ISLNK(s.st_mode) or bool(getattr(s,"st_file_attributes",0)&0x400)

def safe(path):
    try:
        return not any(is_link(p.lstat()) for p in (path,*path.parents))
    except OSError:
        return False

def regular(path):
    return safe(path) and stat.S_ISREG(path.lstat().st_mode)

def json_file(path):
    if not regular(path):raise ValueError("unsafe_evidence")
    with path.open("rb") as f:
        data=f.read(65537)
    if len(data)>65536:raise ValueError("bounded_evidence")
    d=json.loads(data)
    if not isinstance(d,dict):raise ValueError("invalid_evidence")
    return d

def census(root):
    out={"status":"complete","files":0,"bytes":0}
    if not root.exists():
        out["status"]="missing_or_unavailable";return out
    if not safe(root):
        out["status"]="unsafe_root";return out
    queue=[root];deadline=time.monotonic()+25;seen=0
    try:
        while queue:
            with os.scandir(queue.pop()) as rows:
                for row in rows:
                    seen+=1
                    if seen>250000 or time.monotonic()>deadline:
                        out["status"]="bounded_partial";return out
                    s=row.stat(follow_symlinks=False)
                    if is_link(s):
                        out["status"]="partial_reparse_skipped";continue
                    if stat.S_ISDIR(s.st_mode):queue.append(Path(row.path))
                    elif stat.S_ISREG(s.st_mode):out["files"]+=1;out["bytes"]+=s.st_size
    except OSError:out["status"]="partial_unavailable"
    return out

def proof(runner,render):
    out={"status":"unavailable","scope":"latest_48_recorded_qa_releases","sample":0,
         "recorded":0,"positive":0,"zero_file":0,"unverified":0,
         "files_removed":0,"bytes_removed":0,"final_mp4_retained":0,
         "deletion_authority":False}
    db=runner/"logs"/"remotion-release-3498.sqlite3"
    if not db.exists():out["status"]="no_spool_observed";return out
    if not regular(db):return out
    try:
        with closing(sqlite3.connect(db.resolve().as_uri()+"?mode=ro",uri=True,timeout=3)) as conn:
            counts=dict(conn.execute("SELECT state,count(*) FROM releases GROUP BY state"))
            out["recorded"]=counts.get("recorded",0)
            out["pending"]=counts.get("pending",0)
            out["protected"]=counts.get("protected",0)
            rows=conn.execute("SELECT job,payload FROM releases WHERE state='recorded' ORDER BY updated DESC,job LIMIT 48").fetchall()
        for job,raw in rows:
            out["sample"]+=1
            try:
                if not JOB.fullmatch(job) or len(raw)>65536:raise ValueError()
                p=json.loads(raw)
                filename=p["filename"]
                if not re.fullmatch("managed-v1-"+re.escape(job)+r"-[a-f0-9]{32}\.mp4",filename):raise ValueError()
                ledger=render/"managed-render-temp-ledger-v1"
                owner=json_file(ledger/(job+".owner.json"))
                done=json_file(ledger/(job+".complete.json"))
                release=json_file(render/"artifact-release-receipts-v1"/(job+".json"))
                if (owner.get("schema")!=1 or done.get("schema")!=1 or owner.get("jobId")!=job
                    or done.get("jobId")!=job or not re.fullmatch(r"[a-f0-9]{32}",str(owner.get("nonce","")))
                    or owner["nonce"]!=done.get("nonce") or release.get("version")!=1
                    or release.get("state")!="retained_pending_dependency_fence"
                    or p.get("job_id")!=job or not HEX.fullmatch(str(p.get("sha256","")))
                    or done.get("release_sha256")!=p["sha256"]
                    or p.get("canonical_readback") is not True or p.get("drive_readback") is not True
                    or any(release.get(k)!=p.get(k) for k in ("job_id","filename","output_id","drive_file_id","preview_key","sha256","size_bytes"))
                    or not p.get("output_id") or not p.get("drive_file_id") or not p.get("preview_key")):raise ValueError()
                scratch=render/"managed-render-temp-v1"/job
                if not safe(scratch.parent):raise ValueError()
                try:scratch.lstat();raise ValueError()
                except FileNotFoundError:pass
                final=render/"out"/filename
                if not regular(final) or type(p.get("size_bytes")) is not int or final.stat().st_size!=p["size_bytes"]:raise ValueError()
                n,b=done.get("files_removed"),done.get("bytes_removed")
                if type(n) is not int or type(b) is not int or n<0 or b<0 or (n==0 and b!=0):raise ValueError()
                out["final_mp4_retained"]+=1
                if n>0:
                    out["positive"]+=1;out["files_removed"]+=n;out["bytes_removed"]+=b
                else:out["zero_file"]+=1
            except (OSError,ValueError,TypeError,KeyError):out["unverified"]+=1
        out["status"]="positive_autonomous_cleanup_observed" if out["positive"] else "no_positive_cleanup_in_sample"
    except (OSError,sqlite3.Error):pass
    return out

def response_json(response):
    if response.status_code!=200:raise ValueError("http_unverified")
    d=response.json()
    if not isinstance(d,dict):raise ValueError("response_unverified")
    return d

def r2_prefix(session,prefix):
    out={"scope":prefix,"status":"partial","objects":0,"bytes":0,"by_role":{}}
    keys=set();cursors=set();cursor="";end=time.monotonic()+240
    roles=collections.defaultdict(lambda:[0,0])
    try:
        for _ in range(600):
            if time.monotonic()>end:break
            d=response_json(session.get(R2+"/lifecycle/report",params={"prefix":prefix,"cursor":cursor},timeout=15,allow_redirects=False))
            rows=d.get("objects")
            if d.get("ok") is not True or d.get("version")!=R2_VERSION or d.get("prefix")!=prefix or not isinstance(rows,list) or len(rows)>100 or len(rows)!=d.get("count"):raise ValueError()
            for row in rows:
                k,n=row.get("key"),row.get("size")
                if not isinstance(k,str) or not k.startswith(prefix) or k in keys or type(n) is not int or n<0:raise ValueError()
                keys.add(k);out["objects"]+=1;out["bytes"]+=n
                role=("item4_shared" if k.startswith("studio/previews/item4/") else "branding_protected" if k.startswith("studio/previews/branding/") else "story_audio_protected" if k.startswith("studio/previews/story-voiceover/") else "publish_protected" if prefix=="publish/" else "other_preview")
                roles[role][0]+=1;roles[role][1]+=n
            if d.get("truncated") is False and d.get("next_cursor") is None:
                out["status"]="complete_nonatomic";break
            cursor=d.get("next_cursor")
            if d.get("truncated") is not True or not isinstance(cursor,str) or not cursor or cursor in cursors:raise ValueError()
            cursors.add(cursor)
    except Exception:out["status"]="partial_unverified"
    out["by_role"]=dict(roles)
    return out

def main():
    import requests
    from dotenv import dotenv_values
    root=Path.cwd()/"Services"
    runner=root/"pipeline-runner"/"service";render=root/"Remotion_Renderer"
    env=dotenv_values(runner/".env")
    if str(env.get("SUPABASE_URL") or "").rstrip("/")!=CANONICAL:raise ValueError("canonical_project_unverified")
    emit("START",{"utc_epoch":int(time.time()),"read_only":True})
    for label,path in {
        "private_render_temp":render/"managed-render-temp-v1",
        "private_render_ledger":render/"managed-render-temp-ledger-v1",
        "render_job_assets":render/"job-assets","render_props":render/"render-props",
        "protected_render_out":render/"out","private_frame_work":root/"Frame_Extractor_Private"/"work",
        "private_frame_copies":root/"Frame_Extractor_Private"/"extractor-private-scratch-v1"/"copies"
    }.items():emit("LOCAL",{"scope":label,**census(path)})
    emit("QA",proof(runner,render))
    try:
        with requests.Session() as h:
            h.trust_env=False
            d=response_json(h.get("http://127.0.0.1:3333/health",timeout=10,allow_redirects=False))
            c=d.get("cleanup") or {}
            emit("HEALTH",{"ok":d.get("ok") is True,"version":d.get("version"),"private_temp_enabled":c.get("privateRenderTempEnabled") is True,"cleanup_auth":c.get("cleanupAuthorizationConfigured") is True})
    except Exception:emit("HEALTH",{"status":"unavailable"})
    try:
        with requests.Session() as drive:
            drive.trust_env=False
            data={"client_id":env.get("GOOGLE_CLIENT_ID"),"client_secret":env.get("GOOGLE_CLIENT_SECRET"),"refresh_token":env.get("GOOGLE_REFRESH_TOKEN"),"grant_type":"refresh_token"}
            if not all(data.values()):raise ValueError()
            token=response_json(drive.post("https://oauth2.googleapis.com/token",data=data,timeout=30,allow_redirects=False)).get("access_token")
            if not isinstance(token,str) or not token:raise ValueError()
            drive.headers["Authorization"]="Bearer "+token
            q=response_json(drive.get("https://www.googleapis.com/drive/v3/about",params={"fields":"storageQuota"},timeout=20,allow_redirects=False))["storageQuota"]
            values={k:int(q[k]) for k in ("usage","usageInDrive","usageInDriveTrash")}
            if any(n<0 for n in values.values()) or values["usageInDriveTrash"]>values["usageInDrive"]:raise ValueError()
            emit("DRIVE",{"scope":"oauth_account_quota","status":"complete",**values,"live_drive_bytes":values["usageInDrive"]-values["usageInDriveTrash"]})
    except Exception:emit("DRIVE",{"status":"unavailable","scope":"oauth_account_quota"})
    try:
        configured=urlsplit(str(env.get("R2_UPLOAD_WORKER_URL") or ""))
        secret=env.get("R2_UPLOAD_WORKER_SECRET")
        if configured.scheme!="https" or configured.netloc!=urlsplit(R2).netloc or not secret:raise ValueError()
        with requests.Session() as session:
            session.trust_env=False
            h=response_json(session.get(R2+"/health",timeout=10,allow_redirects=False))
            if h.get("ok") is not True or h.get("version")!=R2_VERSION or h.get("bucket_configured") is not True:raise ValueError()
            session.headers["x-pipeline-secret"]=secret
            for prefix in ("publish/","studio/previews/"):emit("R2",r2_prefix(session,prefix))
    except Exception:emit("R2",{"status":"unavailable"})
    emit("END",{"utc_epoch":int(time.time()),"read_only":True,"deletion_authority":False})

def self_test():
    with tempfile.TemporaryDirectory() as d:
        root=Path(d)
        runner=root/"runner";render=root/"renderer"
        (runner/"logs").mkdir(parents=True)
        for p in ("out","managed-render-temp-v1","managed-render-temp-ledger-v1","artifact-release-receipts-v1"):(render/p).mkdir(parents=True)
        job="job-20261202000000-12345678-"+"a"*32
        filename="managed-v1-"+job+"-"+"b"*32+".mp4"
        p={"job_id":job,"filename":filename,"output_id":"fixture","drive_file_id":"fixture","preview_key":"fixture","sha256":"c"*64,"size_bytes":5,"canonical_readback":True,"drive_readback":True}
        with closing(sqlite3.connect(runner/"logs"/"remotion-release-3498.sqlite3")) as c,c:
            c.execute("CREATE TABLE releases(job TEXT,payload TEXT,state TEXT,updated REAL)")
            c.execute("INSERT INTO releases VALUES(?,?,'recorded',1)",(job,json.dumps(p)))
        (render/"out"/filename).write_bytes(b"media")
        ledger=render/"managed-render-temp-ledger-v1"
        (ledger/(job+".owner.json")).write_text(json.dumps({"schema":1,"jobId":job,"nonce":"d"*32}))
        (ledger/(job+".complete.json")).write_text(json.dumps({"schema":1,"jobId":job,"nonce":"d"*32,"release_sha256":p["sha256"],"files_removed":2,"bytes_removed":10}))
        (render/"artifact-release-receipts-v1"/(job+".json")).write_text(json.dumps({**p,"version":1,"state":"retained_pending_dependency_fence"}))
        out=proof(runner,render)
        assert out["positive"]==1 and out["bytes_removed"]==10 and out["final_mp4_retained"]==1
        (render/"managed-render-temp-v1"/job).mkdir()
        assert proof(runner,render)["positive"]==0
        assert (render/"out"/filename).read_bytes()==b"media"
        assert census(render/"out")["bytes"]==5
    print("HOUSEKEEPING_OBSERVATION_FIXTURE_PASS")

if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        else:main()
    except Exception as e:
        emit("ERROR",{"category":type(e).__name__})
        raise SystemExit(1)
