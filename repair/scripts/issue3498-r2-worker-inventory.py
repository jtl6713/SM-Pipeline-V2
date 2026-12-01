"""Read-only inventory of the deployed upload Worker binding.
Credentials stay on the Windows host; never log keys, URLs, cursors or secrets.
Two disjoint allowed prefixes only, not an inventory of the second Studio bucket.
"""
import collections
import json
import time
from pathlib import Path
from urllib.parse import urlsplit
from dotenv import dotenv_values
import requests

ORIGIN = "https://chicagoshining-r2-upload.joseph-t-logan.workers.dev"
VERSION = "1.3.2-lifecycle-readonly-pagination"
MAX_PAGES = 600
SECONDS_PER_PREFIX = 180

def emit(kind, row):
    print("R2WORKER3498_" + kind + "=" + json.dumps(row, separators=(",", ":")), flush=True)

def scan(session, prefix):
    out = {"prefix":prefix,"pages":0,"objects":0,"bytes":0,"unknown_sizes":0,
           "status":"partial","by_age":{},"by_class":{},"duplicate_keys":0,
           "deletion_candidates":0,"reclaimable_bytes_verified":0}
    keys, cursors = set(), set()
    age, cls = collections.defaultdict(lambda:[0,0]), collections.defaultdict(lambda:[0,0])
    cursor = ""
    deadline = time.monotonic() + SECONDS_PER_PREFIX
    for _ in range(MAX_PAGES):
        if time.monotonic() > deadline:
            out["reason"] = "bounded_runtime"
            break
        try:
            res = session.get(ORIGIN + "/lifecycle/report", params={"prefix":prefix,"cursor":cursor},
                              timeout=15, allow_redirects=False)
            if res.status_code != 200:
                out["reason"] = "provider_http_" + str(res.status_code)
                break
            d = res.json()
            if d.get("ok") is not True or d.get("version") != VERSION or d.get("prefix") != prefix:
                out["reason"]="response_identity_unverified"
                break
            rows=d.get("objects")
            if not isinstance(rows,list) or len(rows)>100 or len(rows)!=d.get("count"):
                out["reason"]="page_unverified"
                break
            out["pages"] += 1
            for row in rows:
                key=row.get("key")
                if not isinstance(key,str) or not key.startswith(prefix):
                    raise ValueError("foreign_key")
                if key in keys:
                    out["duplicate_keys"] += 1
                    continue
                keys.add(key)
                size=row.get("size")
                valid=type(size) is int and size>=0
                if not valid:
                    out["unknown_sizes"]+=1
                    size=0
                out["objects"]+=1
                out["bytes"]+=size
                days=row.get("age_days")
                age_group=("unknown" if type(days) not in (int,float) or days<0 else
                           "under_2d" if days<2 else "2_to_7d" if days<7 else
                           "7_to_30d" if days<30 else "30d_plus")
                role=("branding_protected" if key.startswith("studio/previews/branding/") else
                      "story_voiceover_protected" if key.startswith("studio/previews/story-voiceover/") else
                      "item4_protected" if key.startswith("studio/previews/item4/") else
                      "publish_protected" if key.startswith("publish/") else "preview_protected")
                for bucket in (age[age_group], cls[role]):
                    bucket[0]+=1
                    bucket[1]+=size
            if d.get("truncated") is False and d.get("next_cursor") is None:
                out["status"]="complete_pagination" if not out["duplicate_keys"] and not out["unknown_sizes"] else "partial_unverified"
                break
            cursor=d.get("next_cursor")
            if d.get("truncated") is not True or not isinstance(cursor,str) or not cursor or cursor in cursors:
                out["reason"]="cursor_unverified"
                break
            cursors.add(cursor)
        except Exception as exc:
            out["reason"]=type(exc).__name__
            break
    else:
        out["reason"]="page_cap"
    out["by_age"],out["by_class"]=dict(age),dict(cls)
    return out

def main():
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    if str(env.get("SUPABASE_URL") or "").rstrip("/")!="https://vkwvscgisqsbuwagdvtb.supabase.co":
        raise RuntimeError("canonical_project_unverified")
    configured=urlsplit(str(env.get("R2_UPLOAD_WORKER_URL") or ""))
    target=urlsplit(ORIGIN)
    if configured.scheme!="https" or configured.netloc!=target.netloc:
        raise RuntimeError("configured_worker_origin_unverified")
    secret=str(env.get("R2_UPLOAD_WORKER_SECRET") or "").strip()
    if not secret:
        raise RuntimeError("worker_credential_unavailable")
    with requests.Session() as session:
        health=session.get(ORIGIN+"/health",timeout=10,allow_redirects=False)
        data=health.json()
        if health.status_code!=200 or data.get("ok") is not True or data.get("version")!=VERSION or data.get("bucket_configured") is not True:
            raise RuntimeError("worker_capability_unverified")
        session.headers["x-pipeline-secret"]=secret
        rows=[scan(session,prefix) for prefix in ("publish/","studio/previews/")]
        for row in rows:
            emit("PREFIX",row)
        complete=all(row["status"]=="complete_pagination" for row in rows)
        emit("PASS" if complete else "PARTIAL",{"read_only":True,"complete_allowed_prefixes":complete,
                    "other_bucket_verified":False,"objects":sum(r["objects"] for r in rows),
                    "bytes":sum(r["bytes"] for r in rows),"deleted":0,
                    "reclaimable_bytes_verified":0})
        if not complete:
            raise RuntimeError("inventory_partial")

if __name__=="__main__":
    try: main()
    except Exception as exc:
        emit("ERROR",{"category":type(exc).__name__})
        raise SystemExit(1)
