# Fixed read-only local coordination store observation. No Supabase or lease mutating operations.
param([switch]$Fixture)
$ErrorActionPreference='Stop'
$code=@'
import ctypes
from ctypes import wintypes
import json, os, sqlite3, sys, time
from pathlib import Path

def owner_class(pid):
    if type(pid) is not int or pid <= 0:
        return "legacy"
    if os.name != "nt":
        return "unknown"
    try:
        k=ctypes.WinDLL("kernel32",use_last_error=True)
        k.OpenProcess.argtypes=(wintypes.DWORD,wintypes.BOOL,wintypes.DWORD)
        k.OpenProcess.restype=wintypes.HANDLE
        k.WaitForSingleObject.argtypes=(wintypes.HANDLE,wintypes.DWORD)
        k.WaitForSingleObject.restype=wintypes.DWORD
        k.CloseHandle.argtypes=(wintypes.HANDLE,)
        k.CloseHandle.restype=wintypes.BOOL
        h=k.OpenProcess(0x00100000,False,pid)
        if not h:
            return "dead" if ctypes.get_last_error()==87 else "unknown"
        try:
            status=k.WaitForSingleObject(h,0)
            return "dead" if status==0 else "live" if status==258 else "unknown"
        finally:
            k.CloseHandle(h)
    except (OSError,ValueError,OverflowError):
        return "unknown"

def sample(db,now,classify):
    result={}
    rows=db.execute("""SELECT scope,lease_key,token,owner_pid,lease_until,owner_dead_seen_at
        FROM resource_leases WHERE scope='supabase_read' AND lease_until>?""",(now,)).fetchall()
    for scope,key,token,pid,until,seen in rows:
        kind=classify(pid)
        settled=kind=="dead" and isinstance(seen,(int,float)) and 0<=now-seen and now-seen>=120
        expiry=int(max(0,until-now))
        result[(scope,key,token,pid)]=(kind,settled,expiry)
    return result

def summarize(first,second):
    counts={k:sum(v[0]==k for v in second.values()) for k in ("live","dead","legacy","unknown")}
    counts.update(total=len(second), persistent=len(first.keys() & second.keys()),
                  dead_settled=sum(v[1] for v in second.values()),
                  persistent_dead=sum(first[k][0]==second[k][0]=="dead" for k in first.keys() & second.keys()),
                  min_expiry_seconds=min((v[2] for v in second.values()),default=0),
                  max_expiry_seconds=max((v[2] for v in second.values()),default=0))
    return counts

def fixture():
    db=sqlite3.connect(":memory:")
    db.execute("create table resource_leases(scope,lease_key,token,owner_pid,lease_until,owner_dead_seen_at)")
    db.executemany("insert into resource_leases values(?,?,?,?,?,?)",[
        ("supabase_read","private-key","private-token",101,500,1),
        ("supabase_read","other","other-token",102,500,None),
        ("supabase_read","legacy","legacy-token",None,500,None),
        ("transfer","unrelated","unrelated",101,500,1)])
    c=lambda pid: "dead" if pid==101 else "live" if pid==102 else "legacy"
    a=sample(db,130,c);b=sample(db,140,c);s=summarize(a,b)
    assert s==dict(live=1,dead=1,legacy=1,unknown=0,total=3,persistent=3,dead_settled=1,persistent_dead=1,min_expiry_seconds=360,max_expiry_seconds=360)
    assert "private" not in json.dumps(s)
    print("LEASE4874_FIXTURE=PASS")
    db.close()

def main():
    if len(sys.argv)==2 and sys.argv[1]=="fixture":
        fixture();return
    path=Path(sys.argv[1])
    if not path.is_absolute() or not path.is_file():
        raise ValueError("local coordination store unavailable")
    # Open the existing SQLite file read-only. No migration, DELETE, UPDATE or new leases.
    db=sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=3)
    try:
        db.execute("PRAGMA query_only=ON")
        a=sample(db,time.time(),owner_class)
        time.sleep(15)
        b=sample(db,time.time(),owner_class)
        print("LEASE4874_OBSERVATION="+json.dumps(summarize(a,b),separators=(",",":")),flush=True)
    finally:
        db.close()

try:
    main()
except Exception:
    print("LEASE4874_OBSERVATION_UNAVAILABLE",flush=True)
    sys.exit(1)
'@
if($Fixture){
    $code | python - fixture
}else{
    $root='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
    $lines=@(Get-Content -LiteralPath (Join-Path $root '.env') | Where-Object {$_ -match '^\s*STUDIO_GOVERNOR_DB_PATH\s*='})
    if($lines.Count -ne 1){throw 'Coordination path unavailable'}
    $db=($lines[0] -split '=',2)[1].Trim().Trim('"').Trim([char]39)
    if(-not [IO.Path]::IsPathRooted($db) -or -not (Test-Path -LiteralPath $db -PathType Leaf)){throw 'Coordination path unavailable'}
    $py=Join-Path $root '.venv\Scripts\python.exe'
    if(-not (Test-Path -LiteralPath $py -PathType Leaf)){throw 'Approved local Python missing'}
    $code | & $py - $db
}
if($LASTEXITCODE -ne 0){throw 'Lease ownership observation unavailable'}

# Dec 19 09:43 CT: fresh observation after previously measured natural lease expiry. No replay or mutation.
