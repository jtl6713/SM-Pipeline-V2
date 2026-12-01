"""Read-only Studio R2 census via isolated short-lived Worker binding.
No changes to existing Workers, bucket contents, credentials or production routing.
Only remove the uniquely named diagnostic Worker created by this execution.
"""
import collections
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import time
from urllib.parse import urlencode
from urllib.request import Request,build_opener,HTTPRedirectHandler
from urllib.error import HTTPError, URLError

ACCOUNT=os.environ["CLOUDFLARE_ACCOUNT_ID"]
TOKEN=os.environ["CLOUDFLARE_API_TOKEN"]
RUN=os.environ["GITHUB_RUN_ID"]
ATTEMPT=os.environ["GITHUB_RUN_ATTEMPT"]
assert re.fullmatch(r"[a-fA-F0-9]{32}",ACCOUNT) and TOKEN
assert re.fullmatch(r"[0-9]{1,20}",RUN) and re.fullmatch(r"[0-9]{1,4}",ATTEMPT)
NAME=f"smv2-r2-audit-3498-{RUN}-{ATTEMPT}"
BASE=f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}"
WORKER="/workers/scripts/"+NAME
DEADLINE=time.monotonic()+360

def emit(kind,row):
    print("STUDIOR2_3498_"+kind+"="+json.dumps(row,separators=(",",":")),flush=True)

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

OPENER=build_opener(NoRedirect())

def http(url,method="GET",token=TOKEN,data=None):
    req=Request(url,method=method,headers={"Authorization":"Bearer "+token,"Content-Type":"application/json","Accept":"application/json"},
                data=None if data is None else json.dumps(data).encode())
    try:
        with OPENER.open(req,timeout=30) as res:
            raw=res.read(5_000_001)
            if len(raw)>5_000_000: raise RuntimeError("oversize")
            return res.status,json.loads(raw)
    except HTTPError as exc:
        return exc.code,{}

def cf(path,method="GET",data=None):
    code,d=http(BASE+path,method,data=data)
    if code<200 or code>=300 or d.get("success") is not True:
        raise RuntimeError("cloudflare_http_"+str(code))
    return d.get("result")

def scan(url,token):
    result={"status":"partial","pages":0,"objects":0,"bytes":0,"unknown_sizes":0,
            "duplicate_identities":0,"by_role":{},"by_age":{},"by_type":{},
            "deletion_candidates":0,"reclaimable_bytes_verified":0}
    seen=set()
    cursors=set()
    cursor=""
    dimensions={k:collections.defaultdict(lambda:[0,0]) for k in ("role","age","type")}
    for _ in range(500):
        if time.monotonic()>DEADLINE:
            result["reason"]="bounded_runtime";break
        code,d=http(url+"?"+urlencode({"cursor":cursor}),token=token)
        if code!=200 or d.get("ok") is not True or d.get("read_only") is not True:
            result["reason"]="diagnostic_http_"+str(code);break
        rows=d.get("rows")
        if not isinstance(rows,list) or len(rows)>500:
            result["reason"]="invalid_page";break
        result["pages"]+=1
        for row in rows:
            identity=row.get("id")
            if not isinstance(identity,str) or not re.fullmatch(r"[a-f0-9]{64}",identity):
                raise RuntimeError("invalid_identity")
            if identity in seen:
                result["duplicate_identities"]+=1;continue
            seen.add(identity)
            size=row.get("size")
            if type(size) is not int or size<0:
                result["unknown_sizes"]+=1;size=0
            result["objects"]+=1;result["bytes"]+=size
            for kind,groups in dimensions.items():
                value=row.get(kind)
                if not isinstance(value,str) or not re.fullmatch(r"[a-z0-9_]{1,40}",value):
                    raise RuntimeError("invalid_group")
                groups[value][0]+=1;groups[value][1]+=size
        if d.get("truncated") is False and d.get("next_cursor") is None:
            result["status"]="complete_pagination" if not result["duplicate_identities"] and not result["unknown_sizes"] else "partial_unverified"
            break
        cursor=d.get("next_cursor")
        if d.get("truncated") is not True or not isinstance(cursor,str) or not cursor or cursor in cursors:
            result["reason"]="invalid_continuation";break
        cursors.add(cursor)
    else:
        result["reason"]="page_cap"
    for kind,groups in dimensions.items():result["by_"+kind]=dict(groups)
    return result

def main():
    binding=cf("/workers/scripts/chicagoshining-studio-api/settings").get("bindings",[])
    matches=[b.get("bucket_name") for b in binding if b.get("name")=="STUDIO_MEDIA" and b.get("type")=="r2_bucket"]
    if len(matches)!=1 or not isinstance(matches[0],str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,62}[a-z0-9]",matches[0]):
        raise RuntimeError("binding_unverified")
    bucket=matches[0]
    subdomain=cf("/workers/subdomain").get("subdomain","")
    if not re.fullmatch(r"[a-z0-9-]{1,63}",subdomain):
        raise RuntimeError("subdomain_unverified")
    code,_=http(BASE+WORKER+"/settings")
    if code!=404:
        raise RuntimeError("diagnostic_name_not_confirmed_unused")
    audit_token=secrets.token_urlsafe(48)
    created=False
    try:
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            meta=root/"metadata.json"
            meta.write_text(json.dumps({"main_module":"worker.js","compatibility_date":"2026-08-02",
                "bindings":[{"type":"r2_bucket","name":"AUDIT_BUCKET","bucket_name":bucket},
                            {"type":"secret_text","name":"AUDIT_TOKEN","text":audit_token},
                            {"type":"plain_text","name":"AUDIT_EXPIRES_AT","text":str(int((time.time()+720)*1000))}]}))
            src=Path("repair/scripts/studio-r2-inventory.mjs")
            receipt=root/"receipt.json"
            result=subprocess.run(["curl","-sS","--max-time","45","-o",str(receipt),"-w","%{http_code}","-X","PUT",
                BASE+WORKER+"/content","-H","Authorization: Bearer "+TOKEN,
                "-F","metadata=@"+str(meta)+";type=application/json",
                "-F","worker.js=@"+str(src)+";type=application/javascript+module;filename=worker.js"],
                capture_output=True,text=True,timeout=50)
            if result.returncode or not result.stdout.isdigit():
                raise RuntimeError("create_ambiguous_no_delete")
            code=int(result.stdout)
            if not 200<=code<300 or json.loads(receipt.read_text()).get("success") is not True:
                raise RuntimeError("diagnostic_create_http_"+str(code))
            created=True
        cf(WORKER+"/subdomain","POST",{"enabled":True,"previews_enabled":False})
        origin=f"https://{NAME}.{subdomain}.workers.dev"
        # Distinguish Worker startup/authorization from R2 list availability.
        # Never log URLs, credentials, provider bodies or object keys.
        codes=collections.Counter()
        verified=False
        for _ in range(18):
            try:
                code,d=http(origin+"/health",token=audit_token)
                codes[str(code)]+=1
                if code==200 and isinstance(d,dict) and d.get("ok") is True and d.get("read_only") is True and d.get("binding_available") is True:
                    verified=True
                    break
            except (URLError,TimeoutError,json.JSONDecodeError):
                codes["transport_or_invalid_json"]+=1
            time.sleep(3)
            if time.monotonic()>DEADLINE:break
        if not verified or time.monotonic()>DEADLINE:
            emit("HEALTH",{"verified":False,"observations":dict(codes)})
            raise RuntimeError("diagnostic_health_unverified")
        emit("HEALTH",{"verified":True,"observations":dict(codes)})
        row=scan(origin+"/inventory",audit_token)
        emit("RESULT",row)
        if row["status"]!="complete_pagination":raise RuntimeError("partial_inventory")
        emit("PASS",{"read_only":True,"binding":"STUDIO_MEDIA","objects":row["objects"],"bytes":row["bytes"],
                     "deleted":0,"reclaimable_bytes_verified":0})
    finally:
        if created:
            # This deletes only the ephemeral diagnostic Worker, not an R2 object
            # or production Worker. Exact run-owned name, no pre-existing worker.
            cf(WORKER,"DELETE")
            emit("DIAGNOSTIC_REMOVED",{"owned_worker_only":True})

if __name__=="__main__":
    try:main()
    except Exception as exc:
        detail=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]{1,100}",str(exc)) else type(exc).__name__
        emit("ERROR",{"category":detail})
        raise SystemExit(1)
