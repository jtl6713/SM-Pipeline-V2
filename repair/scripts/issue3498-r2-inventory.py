"""Read-only R2 inventory using actual production Worker bucket bindings.
Cloudflare REST list contract: result array, result_info.is_truncated/cursor.
Never downloads content, mutates provider state, or emits object keys or secrets.
"""
import datetime as dt
import json
import os
import re
import time
from collections import defaultdict
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError

NOW=dt.datetime.now(dt.timezone.utc)
MAX_PAGES=200
DEADLINE=time.monotonic()+420
ACCOUNT=os.environ["CLOUDFLARE_ACCOUNT_ID"]
TOKEN=os.environ["CLOUDFLARE_API_TOKEN"]
if not re.fullmatch(r"[a-fA-F0-9]{32}",ACCOUNT) or not TOKEN:
    raise SystemExit("configuration_unavailable")
BASE="https://api.cloudflare.com/client/v4/accounts/"+ACCOUNT

def get(path, params=None):
    if time.monotonic()>DEADLINE:
        raise TimeoutError("bounded_runtime")
    url=BASE+path+("?" + urlencode(params) if params else "")
    req=Request(url,headers={"Authorization":"Bearer "+TOKEN,"Accept":"application/json"},method="GET")
    with urlopen(req,timeout=25) as response:
        body=response.read(12_000_001)
    if len(body)>12_000_000:
        raise RuntimeError("page_too_large")
    data=json.loads(body)
    if data.get("success") is not True:
        raise RuntimeError("provider_response_unverified")
    return data

def bindings():
    result={}
    for role,worker,names in (
        ("upload","chicagoshining-r2-upload",("PUBLISH_BUCKET","STUDIO_MEDIA","MEDIA_BUCKET","BUCKET")),
        ("studio","chicagoshining-studio-api",("STUDIO_MEDIA",)),
    ):
        b=get("/workers/scripts/"+worker+"/settings").get("result",{}).get("bindings",[])
        for name in names:
            hits=[x.get("bucket_name") for x in b if x.get("name")==name and x.get("type")=="r2_bucket"]
            if len(hits)>1:
                raise RuntimeError("ambiguous_binding")
            if hits:
                bucket=hits[0]
                if not isinstance(bucket,str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,62}[a-z0-9]",bucket):
                    raise RuntimeError("invalid_bucket_binding")
                result.setdefault(bucket,[]).append(role)
                break
        else:
            raise RuntimeError("missing_production_binding")
    return result

def group(key):
    for prefix,label in (
        ("studio/previews/branding/","branding_protected"),
        ("studio/previews/item4/","item4_preview_protected"),
        ("studio/previews/story-voiceover/","story_voiceover_protected"),
        ("studio/previews/","studio_preview_protected"),
        ("publish/","publish_protected"),
        ("studio/recovery/","recovery_protected"),
        ("studio/","studio_other_unknown"),
    ):
        if key.startswith(prefix):return label
    return "other_unknown"

def tally(buckets,label,size):
    out=buckets.setdefault(label,{"objects":0,"bytes":0,"unknown_sizes":0})
    out["objects"]+=1
    if type(size) is int and size>=0:out["bytes"]+=size
    else:out["unknown_sizes"]+=1

def inventory(bucket,roles):
    out={"roles":roles,"status":"partial","pages":0,"objects":0,"bytes":0,"unknown_sizes":0,
         "duplicate_keys":0,"by_role":{},"by_age":{},"by_type":{},"deletion_candidates":0,
         "reclaimable_bytes_verified":0,"eligibility":"protected_or_unknown"}
    cursor=None
    seen=set()
    cursors=set()
    try:
        for i in range(MAX_PAGES):
            params={"per_page":1000}
            if cursor:params["cursor"]=cursor
            data=get("/r2/buckets/"+quote(bucket,safe="")+"/objects",params)
            rows=data.get("result")
            page=data.get("result_info")
            if not isinstance(rows,list) or len(rows)>1000 or not isinstance(page,dict) or type(page.get("is_truncated")) is not bool:
                raise RuntimeError("invalid_page_receipt")
            out["pages"]+=1
            for row in rows:
                key=row.get("key")
                if not isinstance(key,str) or not key:
                    raise RuntimeError("missing_object_identity")
                if key in seen:
                    out["duplicate_keys"]+=1
                    continue
                seen.add(key)
                size=row.get("size")
                out["objects"]+=1
                if type(size) is int and size>=0:out["bytes"]+=size
                else:out["unknown_sizes"]+=1
                tally(out["by_role"],group(key),size)
                suffix=key.rsplit(".",1)[-1].lower()
                tally(out["by_type"],suffix if suffix in {"mp4","mov","jpg","jpeg","png","webp","mp3","wav","json","txt"} else "other",size)
                try:
                    stamp=dt.datetime.fromisoformat(row["last_modified"].replace("Z","+00:00"))
                    age=max(0,(NOW-stamp).total_seconds()/86400)
                    label="under_2d" if age<2 else "2_to_7d" if age<7 else "7_to_30d" if age<30 else "30d_plus"
                except (KeyError,ValueError,TypeError):
                    label="unknown"
                tally(out["by_age"],label,size)
            if not page["is_truncated"]:
                out["status"]="complete_pagination" if not out["duplicate_keys"] else "complete_with_concurrent_duplicates"
                break
            cursor=page.get("cursor")
            if not isinstance(cursor,str) or not cursor or cursor in cursors:
                raise RuntimeError("cursor_unverified")
            cursors.add(cursor)
        else:
            out["reason"]="page_cap"
    except HTTPError as exc:
        out["reason"]="provider_http_"+str(exc.code)
    except Exception as exc:
        out["reason"]=type(exc).__name__
    return out

def main():
    targets=bindings()
    print("R2AUDIT3498_BINDINGS="+json.dumps({"distinct_buckets":len(targets),"roles":["upload","studio"]}),flush=True)
    results=[]
    for bucket,roles in targets.items():
        out=inventory(bucket,roles)
        results.append(out)
        print("R2AUDIT3498_BUCKET="+json.dumps(out,separators=(",",":")),flush=True)
    complete=all(r["status"]=="complete_pagination" for r in results)
    print("R2AUDIT3498_RESULT="+json.dumps({"complete_pagination":complete,"read_only":True,
          "objects":sum(r["objects"] for r in results),"bytes":sum(r["bytes"] for r in results),
          "objects_deleted":0,"reclaimable_bytes_verified":0}),flush=True)
    if not complete:raise SystemExit(1)

if __name__=="__main__":
    try:main()
    except HTTPError as exc:
        print("R2AUDIT3498_ERROR="+json.dumps({"http":exc.code}),flush=True)
        raise SystemExit(1)
    except Exception as exc:
        print("R2AUDIT3498_ERROR="+json.dumps({"category":type(exc).__name__}),flush=True)
        raise SystemExit(1)
