"""#6124 exact one-shot protected index admission and superseded evidence.
No release, delete, retry, service restart, or application writes. No raw IDs."""
import collections, hashlib, json, os, re, shutil, sqlite3, stat, subprocess, sys, time, urllib.request
from pathlib import Path
from urllib.parse import urlencode, urlsplit, unquote, parse_qs
import importlib.util
from contextlib import closing

PROJECT="vkwvscgisqsbuwagdvtb"
INDEX="platform_outputs_remotion_job_id_6124_idx"
MAX_LOCAL_BYTES=1024**3
MAX_LOCAL_SECONDS=150
# Independent dashboard observation Jan 2 02:51 UTC: CPU 11%, RAM 24%,
# disk 58%, 16/160 connections, egress 173.678/250 GB (up to one hour lag).
DASHBOARD_EXPIRY_ISO="2027-01-02T03:12:00Z"
SETTINGS="SET lock_timeout='100ms'; SET statement_timeout='5s';"
CATALOG="""
SELECT json_build_object(
 'version',current_setting('server_version_num')::int,
 'database_ok',current_database()='postgres',
 'table_bytes',pg_relation_size('public.platform_outputs'::regclass),
 'column_ok',EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.platform_outputs'::regclass AND attname='remotion_job_id' AND NOT attisdropped),
 'leading_count',(SELECT count(*) FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=i.indkey[0] WHERE i.indrelid='public.platform_outputs'::regclass AND a.attname='remotion_job_id'),
 'target_exists',to_regclass('public.platform_outputs_remotion_job_id_6124_idx') IS NOT NULL,
 'target_valid',EXISTS(SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_am am ON am.oid=c.relam JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=i.indkey[0] WHERE i.indrelid='public.platform_outputs'::regclass AND c.relname='platform_outputs_remotion_job_id_6124_idx' AND a.attname='remotion_job_id' AND am.amname='btree' AND i.indisvalid AND i.indisready AND i.indislive AND NOT i.indisunique AND i.indnkeyatts=1 AND i.indnatts=1 AND i.indpred IS NULL AND i.indexprs IS NULL),
 'competing_builds',(SELECT count(*) FROM pg_stat_progress_create_index),
 'competing_locks',(SELECT count(*) FROM pg_locks WHERE relation='public.platform_outputs'::regclass AND pid<>pg_backend_pid() AND (NOT granted OR mode IN ('ShareUpdateExclusiveLock','ShareLock','ShareRowExclusiveLock','ExclusiveLock','AccessExclusiveLock'))),
 'long_transactions',(SELECT count(*) FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND backend_type='client backend' AND xact_start<now()-interval '30 seconds'),
 'connections',(SELECT count(*) FROM pg_stat_activity WHERE backend_type='client backend'),
 'max_connections',current_setting('max_connections')::int)::text;
"""
# Synthetic exact selector, no actual row read and no planner manipulation.
PLAN="""EXPLAIN (FORMAT JSON, COSTS OFF)
SELECT id,airtable_record_id,remotion_job_id,final_file_url,final_file_storage_status,
studio_preview_url,error_messages->'Final_File_ID',error_messages->'Studio_Preview_R2_Key'
FROM public.platform_outputs WHERE remotion_job_id IN ('job-20000101000000-00000000-00000000000000000000000000000000','job-20000101000001-00000000-00000000000000000000000000000001') LIMIT 25;"""
def load_helper(path):
    spec=importlib.util.spec_from_file_location("eff6124_readback",path)
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
    return mod
def direct_env(env):
    # Explicitly configured direct or dashboard-verified session-pooler connection.
    # All permitted forms are forced to TLS verify-full, never weakened.
    host="db."+PROJECT+".supabase.co"
    pool="aws-0-us-east-1.pooler.supabase.com"
    def target(h,port,user):
        return (h==host and port in (None,5432) and bool(user)
                or h==pool and port==5432 and user=="postgres."+PROJECT)
    def result(h,user,pw):
        return {"PGHOST":h,"PGPORT":"5432","PGDATABASE":"postgres","PGUSER":user,
                "PGPASSWORD":pw,"PGSSLMODE":"verify-full"}
    for name in ("SUPABASE_DB_URL","SUPABASE_DATABASE_URL","DATABASE_URL","POSTGRES_URL_NON_POOLING","SUPABASE_POSTGRES_URL","POSTGRES_URL"):
        raw=env.get(name)
        if not raw:continue
        try:
            p=urlsplit(raw);q=parse_qs(p.query,strict_parsing=True)
            user=unquote(p.username or "");pw=unquote(p.password or "")
            if (p.scheme not in ("postgres","postgresql") or not target(p.hostname,p.port,user)
                or p.path!="/postgres" or not pw or p.fragment or set(q)-{"sslmode"}
                or q.get("sslmode",["verify-full"]) not in (["require"],["verify-ca"],["verify-full"])):continue
            return result(p.hostname,user,pw)
        except (ValueError,TypeError):continue
    try:
        h=env.get("PGHOST");port=int(env.get("PGPORT","5432"));user=env.get("PGUSER")
        if (target(h,port,user) and env.get("PGDATABASE")=="postgres" and env.get("PGPASSWORD")
            and env.get("PGSSLMODE","verify-full") in ("require","verify-ca","verify-full")):
            return result(h,user,env["PGPASSWORD"])
    except (ValueError,TypeError):pass
    # Supabase's documented dedicated project password, if it already exists in
    # the exact canonical Runner configuration. Never substitute API/service keys.
    if (env.get("SUPABASE_DB_PASSWORD") and str(env.get("SUPABASE_URL","")).rstrip("/")=="https://"+PROJECT+".supabase.co"
        and all(not env.get(k) or env[k]==PROJECT for k in ("SUPABASE_PROJECT_REF","SUPABASE_PROJECT_ID"))
        and env.get("SUPABASE_DB_USER","postgres")=="postgres"):
        return result(host,"postgres",env["SUPABASE_DB_PASSWORD"])
    return None
def installed_psql(env,which=shutil.which):
    p=which("psql")
    if p:return p
    # Do not install anything or scan disks. Exact standard vendor install paths.
    for name in ("ProgramFiles","ProgramW6432"):
        root=env.get(name)
        if not root:continue
        for version in ("18","17","16","15"):
            p=Path(root)/"PostgreSQL"/version/"bin"/"psql.exe"
            if p.is_file() and not p.is_symlink():return str(p)
    return None
def psql(sql,exe,auth,seconds):
    # Remove other libpq service/options to make the target and TLS explicit.
    env={k:v for k,v in os.environ.items() if not k.upper().startswith("PG")}
    if os.environ.get("PGSSLROOTCERT"):env["PGSSLROOTCERT"]=os.environ["PGSSLROOTCERT"]
    env.update(auth);env["PGCONNECT_TIMEOUT"]="5";env["PGAPPNAME"]="efficiency6124_protected"
    try:
        p=subprocess.run([exe,"-X","-q","-A","-t","-v","ON_ERROR_STOP=1"],input=sql.encode(),
                         capture_output=True,env=env,timeout=seconds)
        if p.returncode or len(p.stdout)>16384:return None
        return p.stdout.decode().strip()
    except (OSError,subprocess.TimeoutExpired,UnicodeError):return None
def admitted(c):
    return (isinstance(c,dict) and c.get("database_ok") is True and c.get("column_ok") is True
         and type(c.get("version")) is int and 170000<=c["version"]<180000
         and type(c.get("table_bytes")) is int and 0<c["table_bytes"]<=256*1024**2
         and c.get("competing_builds")==0 and c.get("competing_locks")==0 and c.get("long_transactions")==0
         and type(c.get("connections")) is int and type(c.get("max_connections")) is int
         and 0<=c["connections"]<c["max_connections"]*0.6)
def plan_index(x):
    if isinstance(x,dict):return x.get("Index Name")==INDEX or any(plan_index(v) for v in x.values())
    if isinstance(x,list):return any(plan_index(v) for v in x)
    return False
def index_phase(allow,sql_text,env,run=psql,exe=None,now=time.time):
    result={"status":"not_checked","direct_credentials":False,"psql_available":False,
            "catalog_calls":0,"ddl_attempts":0,"plan_calls":0,"index_verified":False}
    auth=direct_env(env);exe=exe if exe is not None else installed_psql(env)
    result.update(direct_credentials=auth is not None,psql_available=bool(exe))
    if not allow():result["status"]="deferred_pressure";return result
    if not auth or not exe:result["status"]="protected_direct_route_unavailable";return result
    # No activation when the independent quota/capacity receipt is stale.
    from datetime import datetime
    expiry=datetime.fromisoformat(DASHBOARD_EXPIRY_ISO.replace("Z","+00:00")).timestamp()
    if not expiry-20*60<=now()<=expiry:result["status"]="protected_dashboard_receipt_expired";return result
    def catalog():
        result["catalog_calls"]+=1
        raw=run(SETTINGS+CATALOG,exe,auth,15)
        try:return json.loads(raw)
        except (ValueError,TypeError):return None
    c=catalog()
    if not admitted(c):result["status"]="protected_catalog_or_database_pressure";return result
    result["table_bytes"]=c["table_bytes"]
    if c.get("target_valid") is True and c.get("leading_count")==1:
        result["status"]="existing_exact_index"
    elif c.get("target_exists") is False and c.get("leading_count")==0:
        if not allow():result["status"]="deferred_pressure";return result
        result["ddl_attempts"]=1
        if run(sql_text,exe,auth,65) is None:
            result["status"]="protected_ddl_failed_reconcile_no_retry";return result
    else:result["status"]="protected_existing_conflict";return result
    if not allow():result["status"]="deferred_postflight";return result
    c=catalog()
    if not isinstance(c,dict) or c.get("target_valid") is not True or c.get("leading_count")!=1:
        result["status"]="protected_index_postflight_unverified";return result
    if not allow():result["status"]="deferred_plan";return result
    result["plan_calls"]=1
    raw=run(SETTINGS+PLAN,exe,auth,15)
    try:verified=plan_index(json.loads(raw))
    except (ValueError,TypeError):verified=False
    result["index_verified"]=verified
    result["status"]="production_index_verified" if verified else "protected_plan_unverified"
    return result
def handle_identity(f,p,helper):
    # Windows os.stat(path) and os.fstat(fd) need not expose the same file ID.
    # Use one native handle API for every comparison; no identity inference from names.
    helper.safe(p)
    if os.name!="nt":
        s=os.fstat(f.fileno());t=p.lstat()
        def ident(v):
            if not stat.S_ISREG(v.st_mode) or v.st_nlink!=1:raise ValueError("unsafe_final")
            return (v.st_dev,v.st_ino,v.st_size,v.st_mtime_ns,v.st_ctime_ns)
        actual=ident(s)
        if actual!=ident(t):raise ValueError("unsafe_path_identity")
        return actual
    import ctypes,msvcrt
    from ctypes import wintypes
    class FileIdInfo(ctypes.Structure):
        _fields_=[("volume",ctypes.c_uint64),("file_id",ctypes.c_ubyte*16)]
    class FileBasicInfo(ctypes.Structure):
        _fields_=[("created",ctypes.c_int64),("accessed",ctypes.c_int64),
                  ("written",ctypes.c_int64),("changed",ctypes.c_int64),("attributes",wintypes.DWORD)]
    class FileStandardInfo(ctypes.Structure):
        _fields_=[("allocation",ctypes.c_int64),("size",ctypes.c_int64),("links",wintypes.DWORD),
                  ("delete_pending",ctypes.c_ubyte),("directory",ctypes.c_ubyte)]
    kernel=ctypes.WinDLL("kernel32",use_last_error=True)
    get=kernel.GetFileInformationByHandleEx
    get.argtypes=[wintypes.HANDLE,ctypes.c_int,ctypes.c_void_p,wintypes.DWORD];get.restype=wintypes.BOOL
    handle=msvcrt.get_osfhandle(f.fileno())
    def info(cls,kind):
        v=cls()
        if not get(handle,kind,ctypes.byref(v),ctypes.sizeof(v)):raise ctypes.WinError(ctypes.get_last_error())
        return v
    # FILE_INFO_BY_HANDLE_CLASS: Basic=0, Standard=1, Id=18.
    ident=info(FileIdInfo,18);basic=info(FileBasicInfo,0);standard=info(FileStandardInfo,1)
    if not ident.volume or not any(ident.file_id) or standard.links!=1 or standard.delete_pending or standard.directory or basic.attributes&0x410:
        raise ValueError("unsafe_final")
    final=kernel.GetFinalPathNameByHandleW
    final.argtypes=[wintypes.HANDLE,wintypes.LPWSTR,wintypes.DWORD,wintypes.DWORD];final.restype=wintypes.DWORD
    buf=ctypes.create_unicode_buffer(32768)
    length=final(handle,buf,len(buf),0)
    if not length or length>=len(buf):raise ValueError("unsafe_path_identity")
    actual_path=buf.value
    prefix=chr(92)*2+"?"+chr(92)
    if not actual_path.startswith(prefix) or not re.match(r"^[A-Za-z]:",actual_path[len(prefix):]):raise ValueError("unsafe_path_identity")
    # Windows TEMP and configured paths may use DOS 8.3 components. Expand the
    # expected path using GetLongPathNameW, not a link-resolving filesystem walk.
    longpath=kernel.GetLongPathNameW
    longpath.argtypes=[wintypes.LPCWSTR,wintypes.LPWSTR,wintypes.DWORD];longpath.restype=wintypes.DWORD
    length=longpath(os.path.abspath(p),buf,len(buf))
    if not length or length>=len(buf):raise ValueError("unsafe_path_identity")
    if os.path.normcase(os.path.normpath(actual_path[len(prefix):]))!=os.path.normcase(os.path.normpath(buf.value)):
        raise ValueError("unsafe_path_identity")
    helper.safe(p)
    # Access time deliberately excluded: reading the file can update it.
    return (ident.volume,bytes(ident.file_id),standard.size,basic.written,basic.changed,basic.created,basic.attributes)
def snapshot_file(p,helper):
    helper.safe(p)
    with p.open("rb") as f:return handle_identity(f,p,helper)
def hash_final(p,expected,helper,allow,remaining,deadline):
    count=0
    try:
        before=snapshot_file(p,helper)
        if before[2]!=expected["size_bytes"]:return "local_size_mismatch",0
        if before[2]>remaining:return "deferred_local_budget",0
        sha=hashlib.sha256();md5=hashlib.md5(usedforsecurity=False)
        with p.open("rb") as f:
            if handle_identity(f,p,helper)!=before:return "local_changed",0
            while True:
                if time.monotonic()>deadline or (count%(64*1024**2)==0 and not allow()):
                    return "deferred_local_budget_or_pressure",count
                b=f.read(1024**2)
                if not b:break
                count+=len(b)
                if count>before[2]:return "local_changed",count
                sha.update(b);md5.update(b)
            if handle_identity(f,p,helper)!=before:return "local_changed",count
        if snapshot_file(p,helper)!=before or count!=before[2]:return "local_changed",count
        return ("local_identity_verified" if sha.hexdigest()==expected["sha256"] and md5.hexdigest()==expected["drive_md5"] else "local_checksum_mismatch"),count
    except FileNotFoundError:return "local_final_missing",count
    except (OSError,ValueError,RuntimeError):return "local_final_unverified",count
def current_reason(row,old,helper):
    if not row:return "current_owner_missing"
    j=row.get("remotion_job_id");d=row.get("drive_id");k=row.get("preview_key")
    if not isinstance(j,str) or not helper.JOB.fullmatch(j):return "replacement_job_identity_unverified"
    if j==old["job_id"]:return "canonical_still_old_job"
    if row.get("final_file_storage_status")!="Uploaded":return "replacement_not_uploaded"
    if not isinstance(d,str) or not re.fullmatch(r"[A-Za-z0-9_-]{10,200}",d):return "replacement_drive_identity_unverified"
    if d==old["drive_file_id"]:return "replacement_reuses_old_drive"
    if row.get("final_file_url")!="https://drive.google.com/file/d/"+d+"/view":return "replacement_drive_url_unverified"
    if not isinstance(k,str) or not k.startswith("studio/previews/") or len(k)>1024 or "\\" in k or any(x in ("",".","..") for x in k.split("/")):return "replacement_preview_identity_unverified"
    if k==old["preview_key"]:return "replacement_reuses_old_preview"
    if row.get("studio_preview_url")!="https://media.chicagoshining.com/"+k:return "replacement_preview_url_unverified"
    return None
class DriveReadError(Exception):
    def __init__(self,reason,stop=True):
        self.reason=reason;self.stop=stop
class ScopedDriveMetadata:
    """Existing #6091 exact OAuth route: single auth, no ambient proxy or redirects."""
    def __init__(self,session,env):
        self.session=session;self.env=env;self.auth_attempts=0;self.metadata_calls=0;self.ready=False
    def __call__(self,file_id):
        if not re.fullmatch(r"[A-Za-z0-9_-]{10,200}",file_id):raise DriveReadError("old_drive_id_invalid",False)
        if not self.ready:
            if self.auth_attempts:raise DriveReadError("drive_auth_failed_no_retry")
            creds={k:str(self.env.get(k) or "").strip() for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
            if not all(creds.values()):raise DriveReadError("drive_auth_config_missing")
            self.auth_attempts+=1
            try:
                r=self.session.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=15,allow_redirects=False)
                if r.status_code!=200:raise DriveReadError("drive_auth_http_error")
                token=r.json().get("access_token")
                if not isinstance(token,str) or not token:raise DriveReadError("drive_auth_token_unverified")
                self.session.headers.update({"Authorization":"Bearer "+token});self.ready=True
            except DriveReadError:raise
            except Exception:raise DriveReadError("drive_auth_transport_unavailable")
        self.metadata_calls+=1
        try:
            r=self.session.get("https://www.googleapis.com/drive/v3/files/"+file_id,params={"fields":"id,size,md5Checksum,sha256Checksum,trashed","supportsAllDrives":"true"},timeout=10,allow_redirects=False)
            if r.status_code==404:raise DriveReadError("old_drive_not_found",False)
            if r.status_code in (401,403):raise DriveReadError("drive_metadata_access_denied")
            if r.status_code==429:raise DriveReadError("drive_metadata_throttled")
            if r.status_code!=200:raise DriveReadError("drive_metadata_http_error")
            if len(r.content)>4096:raise DriveReadError("drive_metadata_budget")
            return r.json()
        except DriveReadError:raise
        except Exception:raise DriveReadError("drive_metadata_transport_unavailable")
def owner_snapshot(root,p,helper):
    j=p["job_id"];r=root/"Remotion_Renderer";ledger=r/"managed-render-temp-ledger-v1"
    owner=ledger/(j+".owner.json");private=r/"managed-render-temp-v1"/j
    helper.safe(private);helper.safe(owner)
    if not private.is_dir() or not all(helper.absent(q) for q in (ledger/(j+".complete.json"),ledger/(j+".intent.json"),r/"artifact-release-receipts-v1"/(j+".json"))):return None
    v=helper.small_json(owner)
    if not isinstance(v,dict) or v.get("jobId")!=j or v.get("schema")!=1 or not re.fullmatch(r"[a-f0-9]{32}",str(v.get("nonce") or "")):return None
    return (snapshot_file(owner,helper),v["nonce"],private.stat().st_ino)
def still_protected(root,p,helper):
    db=root/"pipeline-runner/service/logs/remotion-release-3498.sqlite3";helper.safe(db)
    with closing(sqlite3.connect(db.as_uri()+"?mode=ro",uri=True,timeout=3)) as c:
        c.execute("PRAGMA query_only=ON")
        row=c.execute("SELECT state,CASE WHEN length(payload)<=65536 THEN payload END FROM releases WHERE job=?",(p["job_id"],)).fetchone()
    return bool(row and row[0]=="protected" and isinstance(row[1],str) and json.loads(row[1])==p)
R2_ORIGIN="https://chicagoshining-r2-upload.joseph-t-logan.workers.dev"
class ScopedR2Metadata:
    def __init__(self,session,env):
        self.session=session;self.calls=0
        try:
            p=urlsplit(str(env.get("R2_UPLOAD_WORKER_URL") or ""))
            self.ready=(p.scheme=="https" and p.netloc==urlsplit(R2_ORIGIN).netloc
                        and bool(str(env.get("R2_UPLOAD_WORKER_SECRET") or "").strip()))
        except ValueError:self.ready=False
        if self.ready:session.headers["x-pipeline-secret"]=str(env["R2_UPLOAD_WORKER_SECRET"]).strip()
    def __call__(self,key):
        if not self.ready:return False
        if not re.fullmatch(r"studio/previews/[A-Za-z0-9_-]+/(?:jobs/[A-Za-z0-9_.-]+|current)\.mp4",key):return False
        self.calls+=1
        try:
            r=self.session.get(R2_ORIGIN+"/lifecycle/object",params={"key":key},timeout=10,allow_redirects=False)
            if r.status_code!=200 or len(r.content)>4096:return False
            data=r.json();row=data.get("object") or {}
            return (data.get("ok") is True and row.get("key")==key and type(row.get("size")) is int
                    and row["size"]>0 and bool(row.get("etag")) and bool(row.get("uploaded")))
        except Exception:return False
UUID=re.compile(r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")
RES_FIELDS="output_id,output_record_id,job_id,status_url,filename,sha256,size_bytes,drive_id"
def superseded(root,h,helper,valid,read,drive_read,allow,r2_read=lambda k:False):
    scope=helper.PROTECTED_SCOPE;reasons={k:"not_checked" for k in scope}
    replacement={k:"not_checked" for k in scope};old={k:"not_checked" for k in scope};survivor={k:"not_checked" for k in scope}
    result={"scope_count":len(scope),"scope_sha256":hashlib.sha256(json.dumps(sorted(scope),separators=(",",":")).encode()).hexdigest(),
            "supabase_calls":0,"canonical_rows":0,"projected_bytes":0,"reservation_rows":0,"reservation_bytes":0,
            "drive_metadata_calls":0,"local_bytes_read":0,"old_drive_verified":0,"old_local_verified":0,
            "old_final_identity_verified":0,"replacement_provider_verified":0,"r2_metadata_calls":0,
            "drive_auth_attempts":0,"retirement_authority":False,"mutations":0}
    def report(status):
        result["drive_auth_attempts"]=getattr(drive_read,"auth_attempts",0)
        result["drive_metadata_calls"]=getattr(drive_read,"metadata_calls",result["drive_metadata_calls"])
        result["r2_metadata_calls"]=getattr(r2_read,"calls",result["r2_metadata_calls"])
        result.update(status=status,reason_counts=dict(collections.Counter(reasons.values())),
                      cases=[{"job_sha256":k,"reason":reasons[k],"replacement":replacement[k],"old":old[k],"survivor":survivor[k]} for k in sorted(scope)])
        return result
    if not allow():return report("deferred_pressure")
    candidates,reasons=helper.protected_candidates(root,h,scope,valid)
    if not candidates:return report("no_exact_candidates")
    ids=collections.Counter(p["output_id"] for p in candidates.values())
    unique={k:p for k,p in candidates.items() if ids[p["output_id"]]==1}
    for k in set(candidates)-set(unique):reasons[k]="ambiguous_output_identity"
    if not unique:return report("no_unique_candidates")
    if not allow():return report("deferred_pressure")
    requested={p["output_id"] for p in unique.values()}
    q="platform_outputs?"+urlencode({"airtable_record_id":"in.("+",".join(sorted(requested))+")","select":"id,"+helper.PROTECTED_COLUMNS,"limit":"25"})
    result["supabase_calls"]=1;result["projected_bytes"]=None
    try:
        rows=read(q);n=len(json.dumps(rows,separators=(",",":")).encode())
        if not isinstance(rows,list) or len(rows)>len(requested) or n>=65536:return report("protected_projection")
        idx={}
        fields=set("id,airtable_record_id,remotion_job_id,final_file_url,final_file_storage_status,studio_preview_url,drive_id,preview_key".split(","))
        for row in rows:
            if (not isinstance(row,dict) or set(row)!=fields or row["airtable_record_id"] not in requested or row["airtable_record_id"] in idx
                or not isinstance(row["id"],str) or not UUID.fullmatch(row["id"])):return report("protected_projection")
            idx[row["airtable_record_id"]]=row
        if len({r["id"] for r in idx.values()})!=len(idx):return report("protected_projection")
        result.update(canonical_rows=len(rows),projected_bytes=n)
    except Exception:return report("protected_projection_unavailable")
    deadline=time.monotonic()+MAX_LOCAL_SECONDS
    # Classify every canonical owner before any provider request; old proof is
    # independent so even a missing replacement remains explicitly protected.
    for k,p in unique.items():
        why=current_reason(idx.get(p["output_id"]),p,helper)
        replacement[k]=why or "distinct_replacement_pointer"
        reasons[k]=why or "old_evidence_not_checked"
    eligible={};owner_before={};provider_stopped=False
    for k,p in sorted(unique.items()):
        if not allow() or time.monotonic()>deadline:
            old[k]="deferred_pressure_or_time";break
        try:
            before=owner_snapshot(root,p,helper)
            if before is None or not still_protected(root,p,helper):old[k]="owner_or_spool_changed";continue
            f=root/"Remotion_Renderer/out"/p["filename"];final_before=snapshot_file(f,helper)
            # No content download; hash retained local bytes once within budget.
            reason,n=hash_final(f,p,helper,allow,MAX_LOCAL_BYTES-result["local_bytes_read"],deadline)
            result["local_bytes_read"]+=n;old[k]=reason
            if reason!="local_identity_verified":continue
            result["old_local_verified"]+=1
            if not allow() or time.monotonic()>deadline:old[k]="local_verified_provider_deferred";break
            result["drive_metadata_calls"]+=1
            d=drive_read(p["drive_file_id"])
            if not (isinstance(d,dict) and d.get("id")==p["drive_file_id"] and d.get("trashed") is False
                    and str(d.get("size"))==str(p["size_bytes"]) and d.get("md5Checksum")==p["drive_md5"]
                    and d.get("sha256Checksum")==p["sha256"]):
                old[k]="local_verified_old_drive_identity_unverified";continue
            result["old_drive_verified"]+=1
            if snapshot_file(f,helper)!=final_before or owner_snapshot(root,p,helper)!=before or not still_protected(root,p,helper):
                old[k]="old_file_owner_or_spool_changed";continue
            result["old_final_identity_verified"]+=1
            old[k]="old_local_and_drive_verified"
            if replacement[k]=="distinct_replacement_pointer":
                eligible[k]=idx[p["output_id"]];owner_before[k]=(before,final_before)
        except DriveReadError as exc:
            old[k]=exc.reason
            if exc.stop:
                provider_stopped=True
                for j in unique:
                    if old[j]=="not_checked":old[j]="deferred_provider_failure"
                break
        except FileNotFoundError:old[k]="local_final_or_owner_missing"
        except Exception:old[k]="protected_metadata_or_local_unverified"
    # The second exact indexed reservation projection is only necessary when
    # the old retained bytes were verified and the replacement pointer differs.
    # No fallback scan, widening, or retries.
    def summarize():
        for k in unique:
            if replacement[k]!="distinct_replacement_pointer":reasons[k]=replacement[k]
            elif old[k]!="old_local_and_drive_verified":reasons[k]=old[k]
            elif survivor[k]!="replacement_drive_and_r2_metadata_verified":reasons[k]=survivor[k] if survivor[k]!="not_checked" else "old_verified_replacement_provider_pending"
            else:reasons[k]="artifact_evidence_verified_dependency_cas_required"
    if not eligible or provider_stopped or not allow() or time.monotonic()>deadline:
        summarize();return report("evidence_only")
    pairs="("+",".join("and(output_id.eq."+r["id"]+",job_id.eq."+r["remotion_job_id"]+")" for r in sorted(eligible.values(),key=lambda r:r["id"]))+")"
    q="studio_r5_final_artifact_reservations?"+urlencode({"or":pairs,"select":RES_FIELDS,"limit":"25"})
    result["supabase_calls"]+=1;result["reservation_bytes"]=None
    for k in eligible:survivor[k]="replacement_reservation_unverified"
    try:
        rows=read(q);n=len(json.dumps(rows,separators=(",",":")).encode())
        if not isinstance(rows,list) or len(rows)>len(eligible) or n>=65536:raise ValueError("reservation_scope")
        expected={(r["id"],r["remotion_job_id"]):k for k,r in eligible.items()};reserved={}
        for row in rows:
            if (not isinstance(row,dict) or set(row)!=set(RES_FIELDS.split(",")) or (row["output_id"],row["job_id"]) not in expected
                or (row["output_id"],row["job_id"]) in reserved):raise ValueError("reservation_scope")
            reserved[(row["output_id"],row["job_id"])]=row
        result.update(reservation_rows=len(rows),reservation_bytes=n)
    except Exception:
        summarize();return report("protected_reservation_unavailable")
    for k,r in sorted(eligible.items()):
        if not allow() or time.monotonic()>deadline:survivor[k]="replacement_deferred_pressure_or_time";break
        rr=reserved.get((r["id"],r["remotion_job_id"]));p=unique[k];job=r["remotion_job_id"]
        if not rr:survivor[k]="replacement_reservation_missing";continue
        if (rr["output_record_id"]!=r["airtable_record_id"] or rr["drive_id"]!=r["drive_id"] or
            not isinstance(rr["filename"],str) or not re.fullmatch("managed-v1-"+re.escape(job)+r"-[a-f0-9]{32}\.mp4",rr["filename"]) or
            not isinstance(rr["sha256"],str) or not re.fullmatch(r"[a-f0-9]{64}",rr["sha256"]) or
            type(rr["size_bytes"]) is not int or not 0<rr["size_bytes"]<=2147483648 or
            rr["status_url"] not in ("https://render.chicagoshining.com/status/"+job,"http://127.0.0.1:3333/status/"+job)):
            survivor[k]="replacement_reservation_mismatch";continue
        try:
            result["drive_metadata_calls"]+=1
            d=drive_read(r["drive_id"])
            if not (isinstance(d,dict) and d.get("id")==r["drive_id"] and d.get("trashed") is False
                    and str(d.get("size"))==str(rr["size_bytes"]) and d.get("sha256Checksum")==rr["sha256"]
                    and isinstance(d.get("md5Checksum"),str) and re.fullmatch(r"[a-f0-9]{32}",d["md5Checksum"])):
                survivor[k]="replacement_drive_identity_unverified";continue
            if not allow() or time.monotonic()>deadline:survivor[k]="replacement_r2_deferred";break
            result["r2_metadata_calls"]+=1
            if not r2_read(r["preview_key"]):survivor[k]="replacement_r2_metadata_unverified";continue
            if (owner_snapshot(root,p,helper),snapshot_file(root/"Remotion_Renderer/out"/p["filename"],helper))!=owner_before[k] or not still_protected(root,p,helper):
                survivor[k]="owner_or_spool_changed";continue
            result["replacement_provider_verified"]+=1
            survivor[k]="replacement_drive_and_r2_metadata_verified"
        except DriveReadError as exc:
            survivor[k]="replacement_provider_"+exc.reason
            if exc.stop:break
        except Exception:survivor[k]="replacement_provider_or_owner_unverified"
    summarize();return report("evidence_only")

# #6254 established old local/Drive byte identity for the exact 21 owners.
# This finite diagnostic seeks NEW replacement evidence only; it never
# promotes that historical observation to current release authorization.
SELECTED_BAG="error_messages->Studio_Selected_Photo_R5_Artifact_Reservation"
SELECTED_SCALARS={
    "reservation_schema":"schema","reservation_output":"output_id","reservation_job":"job_id",
    "reservation_status":"status_url","reservation_drive":"drive_id","reservation_filename":"filename",
    "reservation_sha256":"sha256","reservation_size":"size_bytes"}
SELECTED_COLUMNS="id,"+",".join((
    "airtable_record_id","remotion_job_id","final_file_url","final_file_storage_status","studio_preview_url",
    "drive_id:error_messages->Final_File_ID","preview_key:error_messages->Studio_Preview_R2_Key",
    "current_status_url:error_messages->>Remotion_Status_URL",
    *(alias+":"+SELECTED_BAG+("->" if key=="size_bytes" else "->>")+key for alias,key in SELECTED_SCALARS.items())))
def selected_job_form(value,helper):
    if value is None:return "replacement_job_null"
    if not isinstance(value,str):return "replacement_job_nontext"
    if not value.strip():return "replacement_job_empty"
    if helper.JOB.fullmatch(value):return "replacement_job_managed"
    if re.fullmatch(r"job-[A-Za-z0-9_-]{1,180}",value):return "replacement_job_legacy_shape"
    return "replacement_job_other_shape"
def selected_reservation_reason(row,old,helper):
    reason=current_reason(row,old,helper)
    if reason=="replacement_job_identity_unverified":return selected_job_form(row.get("remotion_job_id"),helper)
    if reason:return reason
    if all(row.get(k) is None for k in SELECTED_SCALARS):return "selected_reservation_missing"
    j=row["remotion_job_id"];d=row["drive_id"];k=row["preview_key"]
    if row.get("reservation_schema")!="studio.selected-photo-r5-artifact.1":return "selected_schema_unverified"
    if row.get("reservation_output")!=row["id"] or row.get("reservation_job")!=j or row.get("reservation_drive")!=d:return "selected_binding_mismatch"
    urls=("https://render.chicagoshining.com/status/"+j,"http://127.0.0.1:3333/status/"+j)
    if row.get("reservation_status") not in urls or row.get("current_status_url")!=row["reservation_status"]:return "selected_status_identity_unverified"
    if not isinstance(row.get("reservation_filename"),str) or not re.fullmatch("managed-v1-"+re.escape(j)+r"-[a-f0-9]{32}\.mp4",row["reservation_filename"]):return "selected_filename_identity_unverified"
    if not isinstance(row.get("reservation_sha256"),str) or not re.fullmatch(r"[a-f0-9]{64}",row["reservation_sha256"]) or type(row.get("reservation_size")) is not int or not 0<row["reservation_size"]<=2147483648:return "selected_byte_identity_unverified"
    if not re.fullmatch(r"studio/previews/[A-Za-z0-9_-]+/(?:jobs/[A-Za-z0-9_.-]+|current)\.mp4",k) or k.split("/")[2] not in (row["id"],row["airtable_record_id"]) or ".." in k:return "selected_preview_owner_unverified"
    return None
def selected_photo_evidence(root,h,helper,valid,read,drive_read,allow,r2_read):
    scope=helper.PROTECTED_SCOPE
    reasons={k:"not_checked" for k in scope};replacement=dict(reasons);survivor=dict(reasons);old=dict(reasons)
    result={"scope_count":len(scope),"scope_sha256":hashlib.sha256(json.dumps(sorted(scope),separators=(",",":")).encode()).hexdigest(),
            "supabase_calls":0,"canonical_rows":0,"projected_bytes":0,"reservation_rows":0,"reservation_bytes":0,
            "drive_metadata_calls":0,"local_bytes_read":0,"old_drive_verified":0,"old_local_verified":0,
            "old_final_identity_verified":0,"replacement_provider_verified":0,"r2_metadata_calls":0,
            "drive_auth_attempts":0,"retirement_authority":False,"mutations":0}
    def report(status):
        result["drive_auth_attempts"]=getattr(drive_read,"auth_attempts",0)
        result["drive_metadata_calls"]=getattr(drive_read,"metadata_calls",result["drive_metadata_calls"])
        result["r2_metadata_calls"]=getattr(r2_read,"calls",result["r2_metadata_calls"])
        return dict(result,status=status,reason_counts=dict(collections.Counter(reasons.values())),
                    cases=[{"job_sha256":k,"reason":reasons[k],"replacement":replacement[k],"old":old[k],"survivor":survivor[k]} for k in sorted(scope)])
    if not allow():return report("deferred_pressure")
    candidates,base_reasons=helper.protected_candidates(root,h,scope,valid)
    reasons.update(base_reasons)
    counts=collections.Counter(p["output_id"] for p in candidates.values())
    unique={k:p for k,p in candidates.items() if counts[p["output_id"]]==1}
    for k in set(candidates)-set(unique):reasons[k]="ambiguous_output_identity"
    if not unique:return report("no_unique_candidates")
    before={}
    for k,p in sorted(unique.items()):
        if not allow():return report("deferred_pressure")
        try:
            snap=owner_snapshot(root,p,helper)
            if snap is None or not still_protected(root,p,helper):reasons[k]="owner_or_spool_changed";continue
            final=snapshot_file(root/"Remotion_Renderer/out"/p["filename"],helper)
            before[k]=(snap,final);old[k]="prior_receipt_not_rehashed"
        except Exception:reasons[k]="owner_or_final_unverified"
    if not before:return report("no_current_exact_owners")
    if not allow():return report("deferred_pressure")
    requested={unique[k]["output_id"] for k in before}
    q="platform_outputs?"+urlencode({"airtable_record_id":"in.("+",".join(sorted(requested))+")","select":SELECTED_COLUMNS,"limit":"25"})
    result["supabase_calls"]=1;result["projected_bytes"]=None
    try:
        rows=read(q);n=len(json.dumps(rows,separators=(",",":")).encode())
        fields={v.split(":",1)[0] for v in SELECTED_COLUMNS.split(",")}
        if not isinstance(rows,list) or len(rows)>len(requested) or n>=65536:raise ValueError("projection_scope")
        idx={}
        for row in rows:
            if (not isinstance(row,dict) or set(row)!=fields or row["airtable_record_id"] not in requested or row["airtable_record_id"] in idx
                or not isinstance(row["id"],str) or not UUID.fullmatch(row["id"])):raise ValueError("projection_identity")
            idx[row["airtable_record_id"]]=row
        if len({r["id"] for r in idx.values()})!=len(idx):raise ValueError("projection_duplicate")
        result.update(canonical_rows=len(rows),projected_bytes=n)
    except Exception:return report("protected_projection_unavailable")
    eligible={}
    for k in sorted(before):
        row=idx.get(unique[k]["output_id"])
        why=selected_reservation_reason(row,unique[k],helper)
        replacement[k]=why or "selected_reservation_exact"
        reasons[k]=why or "selected_provider_pending"
        if not why:eligible[k]=row
    deadline=time.monotonic()+MAX_LOCAL_SECONDS
    for k,row in sorted(eligible.items()):
        p=unique[k]
        if not allow() or time.monotonic()>deadline:reasons[k]="deferred_pressure_or_time";break
        try:
            if (owner_snapshot(root,p,helper),snapshot_file(root/"Remotion_Renderer/out"/p["filename"],helper))!=before[k] or not still_protected(root,p,helper):
                reasons[k]="owner_or_spool_changed";continue
            result["drive_metadata_calls"]+=1
            d=drive_read(row["drive_id"])
            if not (isinstance(d,dict) and d.get("id")==row["drive_id"] and d.get("trashed") is False
                    and str(d.get("size"))==str(row["reservation_size"]) and d.get("sha256Checksum")==row["reservation_sha256"]
                    and isinstance(d.get("md5Checksum"),str) and re.fullmatch(r"[a-f0-9]{32}",d["md5Checksum"])):
                reasons[k]=survivor[k]="selected_drive_identity_unverified";continue
            if not allow() or time.monotonic()>deadline:reasons[k]="selected_r2_deferred";break
            result["r2_metadata_calls"]+=1
            if not r2_read(row["preview_key"]):reasons[k]=survivor[k]="selected_r2_metadata_unverified";continue
            if (owner_snapshot(root,p,helper),snapshot_file(root/"Remotion_Renderer/out"/p["filename"],helper))!=before[k] or not still_protected(root,p,helper):
                reasons[k]="owner_or_spool_changed";continue
            result["replacement_provider_verified"]+=1
            survivor[k]="selected_drive_and_r2_metadata_verified"
            reasons[k]="selected_evidence_verified_dependency_cas_required"
        except DriveReadError as exc:
            reasons[k]=survivor[k]="selected_provider_"+exc.reason
            if exc.stop:break
        except Exception:reasons[k]=survivor[k]="selected_provider_or_owner_unverified"
    return report("selected_evidence_only")

def main():
    helper=load_helper(sys.argv[1]);sql=Path(sys.argv[2]).read_text()
    if len(sys.argv)==4 and sys.argv[3]=="--self-test":
        from datetime import datetime
        e={"SUPABASE_DB_URL":"postgresql://u:p@db."+PROJECT+".supabase.co:5432/postgres?sslmode=verify-full"}
        assert direct_env(e) and direct_env({"SUPABASE_DB_URL":e["SUPABASE_DB_URL"].replace("verify-full","require")})["PGSSLMODE"]=="verify-full"
        assert not direct_env({"SUPABASE_DB_URL":e["SUPABASE_DB_URL"].replace("verify-full","disable")})
        pool="postgresql://postgres."+PROJECT+":p@aws-0-us-east-1.pooler.supabase.com:5432/postgres"
        assert direct_env({"DATABASE_URL":pool})["PGSSLMODE"]=="verify-full"
        assert not direct_env({"DATABASE_URL":pool.replace(":5432",":6543")})
        assert not direct_env({"DATABASE_URL":pool.replace("postgres."+PROJECT,"postgres.wrong")})
        assert direct_env({"SUPABASE_DB_PASSWORD":"fixture-only","SUPABASE_URL":"https://"+PROJECT+".supabase.co"})["PGUSER"]=="postgres"
        assert not direct_env({"SUPABASE_DB_PASSWORD":"fixture-only","SUPABASE_URL":"https://other.supabase.co"})
        assert not direct_env({"SUPABASE_DB_URL":e["SUPABASE_DB_URL"].replace(PROJECT,"other")})
        now=lambda:datetime.fromisoformat("2027-01-02T02:58:00+00:00").timestamp()
        c={"database_ok":True,"column_ok":True,"version":170001,"table_bytes":50000,"competing_builds":0,"competing_locks":0,"long_transactions":0,"connections":2,"max_connections":160,"target_exists":False,"leading_count":0}
        post={**c,"target_exists":True,"target_valid":True,"leading_count":1}
        outcomes=iter((json.dumps(c),"",json.dumps(post),json.dumps([{"Plan":{"Plans":[{"Index Name":INDEX}]}}])))
        r=index_phase(lambda:True,sql,e,lambda *a:next(outcomes),"fake",now)
        assert r["index_verified"] and r["ddl_attempts"]==1 and r["catalog_calls"]==2 and r["plan_calls"]==1
        assert index_phase(lambda:False,sql,e,lambda *a:None,"fake",now)["ddl_attempts"]==0
        assert index_phase(lambda:True,sql,{},lambda *a:None,"fake",now)["ddl_attempts"]==0
        assert index_phase(lambda:True,sql,e,lambda *a:None,"fake",lambda:0)["ddl_attempts"]==0
        bad=iter((json.dumps(c),None))
        r=index_phase(lambda:True,sql,e,lambda *a:next(bad),"fake",now)
        assert r["status"]=="protected_ddl_failed_reconcile_no_retry" and r["ddl_attempts"]==1 and r["plan_calls"]==0
        root=Path(__file__).parent
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            f=Path(t)/"old.mp4";b=b"fixture old final";f.write_bytes(b);p={"size_bytes":len(b),"sha256":hashlib.sha256(b).hexdigest(),"drive_md5":hashlib.md5(b,usedforsecurity=False).hexdigest()}
            twin=Path(t)/"twin.mp4";twin.write_bytes(b)
            assert snapshot_file(f,helper)!=snapshot_file(twin,helper)
            with f.open("rb") as one,f.open("rb") as two:
                assert handle_identity(one,f,helper)==handle_identity(two,f,helper)==snapshot_file(f,helper)
                try:handle_identity(one,twin,helper)
                except ValueError:pass
                else:raise AssertionError("different pathname accepted")
            link=Path(t)/"hardlink.mp4";os.link(f,link)
            try:
                assert hash_final(f,p,helper,lambda:True,100,time.monotonic()+1)==("local_final_unverified",0)
            finally:link.unlink()
            assert hash_final(f,p,helper,lambda:True,100,time.monotonic()+1)==("local_identity_verified",len(b))
            assert hash_final(f,p,helper,lambda:True,1,time.monotonic()+1)==("deferred_local_budget",0)
            assert hash_final(f,{**p,"sha256":"0"*64},helper,lambda:True,100,time.monotonic()+1)[0]=="local_checksum_mismatch"
        # Fully isolated exact-superseded fixture with real old final/spool/owner.
        with tempfile.TemporaryDirectory() as t:
            root=Path(t);job="job-20270101010000-11111111-"+"a"*32
            current="job-20270101010001-11111111-"+"b"*32
            key=hashlib.sha256(job.encode()).hexdigest();rec="rec"+"x"*14
            renderer=root/"Remotion_Renderer";ledger=renderer/"managed-render-temp-ledger-v1"
            private=renderer/"managed-render-temp-v1"/job
            out=renderer/"out";db=root/"pipeline-runner/service/logs/remotion-release-3498.sqlite3"
            for directory in (ledger,private,out,db.parent,renderer/"artifact-release-receipts-v1"):directory.mkdir(parents=True)
            f=out/("managed-v1-"+job+"-"+"c"*32+".mp4");b=b"old retained final";f.write_bytes(b)
            p={"job_id":job,"output_id":rec,"filename":f.name,"size_bytes":len(b),"sha256":hashlib.sha256(b).hexdigest(),
               "drive_md5":hashlib.md5(b,usedforsecurity=False).hexdigest(),"drive_file_id":"old-drive-123456","preview_key":"studio/previews/old"}
            (ledger/(job+".owner.json")).write_text(json.dumps({"schema":1,"jobId":job,"nonce":"f"*32}))
            with closing(sqlite3.connect(db)) as conn, conn:
                conn.execute("CREATE TABLE releases(job text primary key,state text,payload text)")
                conn.execute("INSERT INTO releases VALUES(?,?,?)",(job,"protected",json.dumps(p)))
            row={"id":"11111111-1111-1111-1111-111111111111","airtable_record_id":rec,"remotion_job_id":current,"final_file_storage_status":"Uploaded",
                 "drive_id":"new-drive-123456","preview_key":"studio/previews/new",
                 "final_file_url":"https://drive.google.com/file/d/new-drive-123456/view","studio_preview_url":"https://media.chicagoshining.com/studio/previews/new"}
            d={"id":p["drive_file_id"],"trashed":False,"size":str(len(b)),"md5Checksum":p["drive_md5"],"sha256Checksum":p["sha256"]}
            old_scope=helper.PROTECTED_SCOPE;old_candidates=helper.protected_candidates
            try:
                helper.PROTECTED_SCOPE=frozenset([key])
                helper.protected_candidates=lambda *a:({key:p},{key:"not_checked"})
                rr={"output_id":row["id"],"output_record_id":rec,"job_id":current,
                    "status_url":"http://127.0.0.1:3333/status/"+current,"filename":"managed-v1-"+current+"-"+"d"*32+".mp4",
                    "sha256":"e"*64,"size_bytes":100,"drive_id":row["drive_id"]}
                replacement_meta={"id":row["drive_id"],"trashed":False,"size":"100","sha256Checksum":"e"*64,"md5Checksum":"a"*32}
                def read(q):return [row] if q.startswith("platform_outputs?") else [rr]
                def provider(i):return d if i==p["drive_file_id"] else replacement_meta
                result=superseded(root,{},helper,lambda x:True,read,provider,lambda:True,lambda k:True)
                assert result["old_final_identity_verified"]==1 and result["old_local_verified"]==1
                assert result["replacement_provider_verified"]==1 and result["drive_metadata_calls"]==2 and result["supabase_calls"]==2
                assert result["r2_metadata_calls"]==1 and not result["retirement_authority"] and result["mutations"]==0

                # New alternate diagnostic: one projected GET, no old hash or
                # old provider read, no ordinary reservation table replay.
                preview="studio/previews/"+rec+"/jobs/new.mp4"
                selected={**row,"preview_key":preview,"studio_preview_url":"https://media.chicagoshining.com/"+preview,
                          "current_status_url":rr["status_url"],"reservation_schema":"studio.selected-photo-r5-artifact.1",
                          "reservation_output":row["id"],"reservation_job":current,"reservation_status":rr["status_url"],
                          "reservation_drive":row["drive_id"],"reservation_filename":rr["filename"],
                          "reservation_sha256":rr["sha256"],"reservation_size":rr["size_bytes"]}
                reads=[];providers=[];r2s=[]
                def sr(q):
                    from urllib.parse import parse_qs
                    query=parse_qs(q.split("?",1)[1])
                    assert q.startswith("platform_outputs?") and query["airtable_record_id"]==["in.("+rec+")"]
                    assert query["limit"]==["25"] and query["select"]==[SELECTED_COLUMNS]
                    assert "error_messages," not in query["select"][0] and "*" not in query["select"][0]
                    reads.append(q);return [selected]
                def sp(fid):
                    assert fid==row["drive_id"];providers.append(fid);return replacement_meta
                def rp(k):
                    assert k==preview;r2s.append(k);return True
                result=selected_photo_evidence(root,{},helper,lambda x:True,sr,sp,lambda:True,rp)
                assert len(reads)==len(providers)==len(r2s)==1 and result["replacement_provider_verified"]==1
                assert result["local_bytes_read"]==result["old_final_identity_verified"]==result["reservation_rows"]==result["reservation_bytes"]==0
                assert result["supabase_calls"]==1 and result["retirement_authority"] is False and result["mutations"]==0
                missing={**selected,**{k:None for k in SELECTED_SCALARS}}
                for change,reason in ((missing,"selected_reservation_missing"),({**selected,"reservation_job":job},"selected_binding_mismatch"),
                                      ({**selected,"remotion_job_id":"job-legacy"},"replacement_job_legacy_shape"),
                                      ({**selected,"current_status_url":"wrong"},"selected_status_identity_unverified"),
                                      ({**selected,"reservation_size":True},"selected_byte_identity_unverified")):
                    result=selected_photo_evidence(root,{},helper,lambda x:True,lambda q:[change],sp,lambda:True,rp)
                    assert result["reason_counts"]=={reason:1} and result["replacement_provider_verified"]==0
                assert len(providers)==len(r2s)==1
                result=selected_photo_evidence(root,{},helper,lambda x:True,sr,sp,lambda:False,rp)
                assert result["supabase_calls"]==0 and len(reads)==1
                result=selected_photo_evidence(root,{},helper,lambda x:True,lambda q:[selected,selected],sp,lambda:True,rp)
                assert result["status"]=="protected_projection_unavailable" and len(providers)==1

                result=superseded(root,{},helper,lambda x:True,lambda q:[{**row,"remotion_job_id":job}],provider,lambda:True)
                assert result["old_final_identity_verified"]==1 and result["replacement_provider_verified"]==0 and result["supabase_calls"]==1
                result=superseded(root,{},helper,lambda x:True,read,lambda i:{**d,"trashed":True},lambda:True)
                assert result["old_local_verified"]==1 and result["old_final_identity_verified"]==0 and result["drive_metadata_calls"]==1 and result["supabase_calls"]==1
                result=superseded(root,{},helper,lambda x:True,read,provider,lambda:True,lambda k:False)
                assert result["replacement_provider_verified"]==0 and result["old_final_identity_verified"]==1 and result["r2_metadata_calls"]==1
                def changing_provider(i):
                    f.write_bytes(b"changed")
                    return d
                result=superseded(root,{},helper,lambda x:True,read,changing_provider,lambda:True)
                assert result["old_final_identity_verified"]==0 and result["supabase_calls"]==1
                f.write_bytes(b)
                (ledger/(job+".intent.json")).write_text("{}")
                result=superseded(root,{},helper,lambda x:True,read,provider,lambda:True)
                assert result["old_final_identity_verified"]==0 and result["drive_metadata_calls"]==0
            finally:
                helper.PROTECTED_SCOPE=old_scope;helper.protected_candidates=old_candidates
        class Reply:
            def __init__(self,code,payload):self.status_code=code;self.payload=payload;self.content=json.dumps(payload).encode()
            def json(self):return self.payload
        class FakeSession:
            def __init__(self,code=200):self.headers={};self.auth=0;self.gets=0;self.code=code
            def post(self,*a,**k):self.auth+=1;return Reply(self.code,{"access_token":"fixture-only"})
            def get(self,*a,**k):self.gets+=1;return Reply(404 if self.gets==1 else 200,{"id":"old-drive-123456"})
        conf={"GOOGLE_CLIENT_ID":"fixture","GOOGLE_CLIENT_SECRET":"fixture","GOOGLE_REFRESH_TOKEN":"fixture"}
        session=FakeSession();provider=ScopedDriveMetadata(session,conf)
        try:provider("old-drive-123456")
        except DriveReadError as exc:assert exc.reason=="old_drive_not_found" and not exc.stop
        else:raise AssertionError("404 not protected")
        assert provider("old-drive-123456")["id"]=="old-drive-123456" and provider.auth_attempts==1 and provider.metadata_calls==2
        session=FakeSession(401);provider=ScopedDriveMetadata(session,conf)
        for _ in range(2):
            try:provider("old-drive-123456")
            except DriveReadError as exc:assert exc.stop
            else:raise AssertionError("failed auth accepted")
        assert session.auth==1 and session.gets==0
        print("6124 protected index and superseded evidence fixtures passed");return
    if os.name!="nt" or len(sys.argv)<3 or sys.argv[3:] not in ([],["--superseded-only"],["--selected-photo-only"]):raise RuntimeError("windows_host_scope")
    root=Path.cwd()/"Services";run=root/"pipeline-runner/service"
    sys.path.insert(0,str(run))
    receipt={"schema":1,"index":{"status":"bootstrap_unavailable"},"superseded":None,"governor_admitted":False}
    try:
        from dotenv import load_dotenv, dotenv_values
        if not (run/".env").is_file():raise RuntimeError("runner_env_missing")
        load_dotenv(run/".env",override=False)
        from quality_agent.artifact_release import valid,fast_release_allowed
        from airtable.constants import PLATFORM_OUTPUTS_TABLE
        from studio_produce import workload_governor as governor
        from supabase_reads import runner_table_read_source
        from supabase_pipeline import _rest
        import requests
        settings={"supabase_url":os.getenv("SUPABASE_URL",""),"supabase_service_role_key":os.getenv("SUPABASE_SERVICE_ROLE_KEY","")}
        if str(settings["supabase_url"]).rstrip("/")!="https://"+PROJECT+".supabase.co" or runner_table_read_source(settings,PLATFORM_OUTPUTS_TABLE)!="supabase":
            receipt["index"]["status"]="protected_canonical_authority"
        elif not governor.enabled() or not governor.database_path().is_file():
            receipt["index"]["status"]="protected_governor"
        elif not fast_release_allowed(governor.snapshot()):
            receipt["index"]["status"]="deferred_pressure_new_observation"
        else:
            with governor.resource_slot("qa_artifact_release",limit=1,wait_seconds=0):
                allow=lambda:fast_release_allowed(governor.snapshot())
                receipt["governor_admitted"]=True
                # Confirm renderer health before either protected phase, never restart.
                req=urllib.request.Request("http://127.0.0.1:3333/health")
                with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req,timeout=15) as r:
                    raw=r.read(4*1024*1024+1)
                    if r.status!=200 or len(raw)>4*1024*1024:raise RuntimeError("renderer_health")
                h=json.loads(raw)
                if h.get("ok") is not True or h.get("service")!="SM Pipeline V2 Remotion Render Server":raise RuntimeError("renderer_health")
                if sys.argv[3:] in (["--superseded-only"],["--selected-photo-only"]):
                    receipt["index"]={"status":"previous_direct_route_blocked_no_replay","ddl_attempts":0,"catalog_calls":0,"plan_calls":0,"index_verified":False}
                else:receipt["index"]=index_phase(allow,sql,os.environ)
                # Never repeat the index attempt in this evidence-only continuation.
                if receipt["index"]["ddl_attempts"] and not receipt["index"]["index_verified"]:
                    receipt["superseded"]={"status":"deferred_index_reconciliation"}
                else:
                    with requests.Session() as session,requests.Session() as r2session:
                        session.trust_env=False;r2session.trust_env=False
                        cfg=dotenv_values(run/".env");drive=ScopedDriveMetadata(session,cfg);r2=ScopedR2Metadata(r2session,cfg)
                        proof=selected_photo_evidence if sys.argv[3:]==["--selected-photo-only"] else superseded
                        receipt["superseded"]=proof(root,h,helper,valid,lambda q:_rest(settings,q,"GET"),drive,allow,r2)
    except Exception as e:
        receipt["error_class"]=type(e).__name__
        if type(e).__name__=="AdmissionDeferred":receipt["index"]["status"]="deferred_slot_no_phases"
    print("EFFICIENCY6124_ACTIVATION="+json.dumps(receipt,separators=(",",":")),flush=True)
if __name__=="__main__":main()

