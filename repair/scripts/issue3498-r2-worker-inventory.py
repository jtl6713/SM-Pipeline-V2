"""Read-only inventory of the deployed upload Worker binding.
Credentials stay on the Windows host; never log keys, URLs, cursors or secrets.
Two disjoint allowed prefixes only, not an inventory of the second Studio bucket.
"""
import collections
import json
import re
import sys
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit

ORIGIN = "https://chicagoshining-r2-upload.joseph-t-logan.workers.dev"
VERSION = "1.3.2-lifecycle-readonly-pagination"
MAX_PAGES = 600
SECONDS_PER_PREFIX = 180
CANONICAL = "https://vkwvscgisqsbuwagdvtb.supabase.co"
REFERENCE_SECONDS = 180
REFERENCE_PAGE = 200
REFERENCE_MAX_ROWS = 100_000
REFERENCE_FIELDS = {
    "platform_outputs": "thumbnail_url,final_file_url,publish_asset_url,studio_preview_url,selected_assets,remotion_props,render_clip_list,creative_render_manifest,platform_publish_response,render_heal_fields,selected_assets_text,creative_render_manifest_text,insights_metrics,error_messages",
    "production_requests": "master_assets,output_plan,variant_manifest,production_job,publish_status",
    "carousel_slides": "voiceover,creative_directives,fields",
    "idea_candidates": "payload",
    "media_assets": "google_drive_url,metadata",
    "content_items": "thumbnail_url,extras",
    "studio_media_transfer_queue": "payload",
}
# Exact literal path only; encoded/ambiguous identities remain retained.
PREVIEW_URL = re.compile(r'https?://media\.chicagoshining\.com/(studio/previews/[^"\s<>?#\\]+)', re.IGNORECASE)

RAW_KEY = re.compile(r'^studio/previews/[^\s"<>?#\\%]+

def collect_references(session, clock=time.monotonic):
    refs=set()
    table_status={}
    total=0
    deadline=clock()+REFERENCE_SECONDS
    for table,fields in REFERENCE_FIELDS.items():
        status={"rows":0,"status":"partial","distinct_exact_paths":0}
        table_refs=set()
        table_status[table]=status
        last=None
        try:
            while clock()<deadline and total<REFERENCE_MAX_ROWS:
                params={"select":"id,"+fields,"order":"id.asc","limit":str(min(REFERENCE_PAGE,REFERENCE_MAX_ROWS-total))}
                if last is not None: params["id"]="gt."+last
                response=session.get(CANONICAL+"/rest/v1/"+table,params=params,timeout=15,allow_redirects=False)
                if response.status_code!=200:
                    status["reason"]="http_"+str(response.status_code);break
                rows=response.json()
                if not isinstance(rows,list) or len(rows)>int(params["limit"]):
                    status["reason"]="invalid_page";break
                if not rows:
                    status["status"]="complete_pagination";break
                for row in rows:
                    if not isinstance(row,dict) or not isinstance(row.get("id"),str): raise ValueError("invalid_id")
                    current=str(uuid.UUID(row["id"]))
                    if last is not None and current<=last: raise ValueError("invalid_order")
                    found=preview_paths(row)
                    refs.update(found)
                    table_refs.update(found)
                    status["distinct_exact_paths"]=len(table_refs)
                    last=current;total+=1;status["rows"]+=1
            else: status["reason"]="bounded_scan"
        except Exception as exc: status["reason"]=type(exc).__name__
    return refs,{"scope":"seven_tables_nonatomic","tables":table_status,"distinct_exact_paths":len(refs),
                 "complete_pagination":all(v["status"]=="complete_pagination" for v in table_status.values()),
                 "deletion_authority":False}

def reference_class(key,refs):
    if key in refs:return "literal_reference_protected"
    return "unmatched_unverified_retained"


def emit(kind, row):
    print("R2WORKER3498_" + kind + "=" + json.dumps(row, separators=(",", ":")), flush=True)

def scan(session, prefix, refs=None):
    refs = refs if refs is not None else set()
    out = {"prefix":prefix,"pages":0,"objects":0,"bytes":0,"unknown_sizes":0,
           "status":"partial","by_age":{},"by_class":{},"by_reference":{},"by_reference_age_role":{},"duplicate_keys":0,
           "deletion_candidates":0,"reclaimable_bytes_verified":0}
    keys, cursors = set(), set()
    age, cls, reference, cohorts = (collections.defaultdict(lambda:[0,0]) for _ in range(4))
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
                ref_class=reference_class(key,refs)
                for bucket in (age[age_group], cls[role], reference[ref_class], cohorts["|".join((ref_class,age_group,role))]):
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
    out["by_age"],out["by_class"],out["by_reference"]=dict(age),dict(cls),dict(reference)
    out["by_reference_age_role"]=dict(cohorts)
    out["referenced_paths_seen"]=len(keys & refs)
    return out

def main():
    from dotenv import dotenv_values
    import requests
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
    # Separate credential scopes, exact origins, no redirects or mutations.
    refs=set()
    dbkey=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if dbkey:
        with requests.Session() as db:
            db.trust_env=False
            db.headers.update({"apikey":dbkey,"Authorization":"Bearer "+dbkey})
            refs,coverage=collect_references(db)
    else:
        coverage={"scope":"seven_tables_nonatomic","complete_pagination":False,"reason":"canonical_credential_unavailable","deletion_authority":False}
    emit("REFERENCE_COVERAGE",coverage)
    with requests.Session() as session:
        health=session.get(ORIGIN+"/health",timeout=10,allow_redirects=False)
        data=health.json()
        if health.status_code!=200 or data.get("ok") is not True or data.get("version")!=VERSION or data.get("bucket_configured") is not True:
            raise RuntimeError("worker_capability_unverified")
        session.headers["x-pipeline-secret"]=secret
        rows=[scan(session,prefix,refs) for prefix in ("publish/","studio/previews/")]
        for row in rows:
            emit("PREFIX",row)
        complete=all(row["status"]=="complete_pagination" for row in rows)
        emit("PASS" if complete else "PARTIAL",{"read_only":True,"complete_allowed_prefixes":complete,
                    "other_bucket_verified":False,"reference_pagination_complete":coverage["complete_pagination"],"reference_snapshot_atomic":False,"objects":sum(r["objects"] for r in rows),
                    "bytes":sum(r["bytes"] for r in rows),"deleted":0,
                    "reclaimable_bytes_verified":0})
        if not complete:
            raise RuntimeError("inventory_partial")

def self_test():
    a="studio/previews/item4/a.jpg"
    assert preview_paths({"nested":[{"url":"https://media.chicagoshining.com/"+a+"?v=1"}]})=={a}
    assert not preview_paths({"url":"https://unrelated.invalid/"+a})
    assert not preview_paths({"url":"https://media.chicagoshining.com/studio/previews/a%20b.jpg"})
    assert preview_paths({"preview_r2_key":a})=={a}
    assert preview_paths({"legacy":json.dumps({"url":"https://media.chicagoshining.com/"+a})})=={a}
    assert preview_paths({"legacy":json.dumps({"key":a})})=={a}
    assert reference_class(a,{a})=="literal_reference_protected"
    assert reference_class(a,set())=="unmatched_unverified_retained"
    class Reply:
        status_code=200
        def __init__(self,rows):self.rows=rows
        def json(self):return self.rows
    class Fixture:
        def get(self,url,params,timeout,allow_redirects):
            assert url.startswith(CANONICAL+"/rest/v1/") and not allow_redirects
            return Reply([] if "id" in params else [{"id":"00000000-0000-0000-0000-000000000001","url":"https://media.chicagoshining.com/"+a}])
    refs,coverage=collect_references(Fixture(),clock=lambda:0)
    assert refs=={a} and coverage["complete_pagination"] and not coverage["deletion_authority"]
    print("reference fixtures passed")

if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]: self_test()
        else: main()
    except Exception as exc:
        emit("ERROR",{"category":type(exc).__name__})
        raise SystemExit(1)
)
def preview_paths(value):
    # Traverse decoded fields rather than scanning a re-serialized JSON string.
    # Also preserve exact raw object-key fields and nested serialized JSON.
    # Conservative union with v1: extra matches only retain objects.
    result=set()
    stack=[(value,0)]
    while stack:
        item,depth=stack.pop()
        if depth>64:raise ValueError("reference_nesting_limit")
        if isinstance(item,dict):
            stack.extend((v,depth+1) for v in item.values())
        elif isinstance(item,list):
            stack.extend((v,depth+1) for v in item)
        elif isinstance(item,str):
            result.update(m.group(1) for m in PREVIEW_URL.finditer(item)
                          if m.group(1).startswith("studio/previews/") and "%" not in m.group(1))
            if RAW_KEY.fullmatch(item):result.add(item)
            trimmed=item.strip()
            if trimmed.startswith(("{","[")):
                try: decoded=json.loads(trimmed)
                except (ValueError,RecursionError):continue
                if isinstance(decoded,(dict,list)):stack.append((decoded,depth+1))
    raw=json.dumps(value,ensure_ascii=False,separators=(",",":"))
    result.update(m.group(1) for m in PREVIEW_URL.finditer(raw)
                  if m.group(1).startswith("studio/previews/") and "%" not in m.group(1))
    return result

def collect_references(session, clock=time.monotonic):
    refs=set()
    table_status={}
    total=0
    deadline=clock()+REFERENCE_SECONDS
    for table,fields in REFERENCE_FIELDS.items():
        status={"rows":0,"status":"partial"}
        table_status[table]=status
        last=None
        try:
            while clock()<deadline and total<REFERENCE_MAX_ROWS:
                params={"select":"id,"+fields,"order":"id.asc","limit":str(min(REFERENCE_PAGE,REFERENCE_MAX_ROWS-total))}
                if last is not None: params["id"]="gt."+last
                response=session.get(CANONICAL+"/rest/v1/"+table,params=params,timeout=15,allow_redirects=False)
                if response.status_code!=200:
                    status["reason"]="http_"+str(response.status_code);break
                rows=response.json()
                if not isinstance(rows,list) or len(rows)>int(params["limit"]):
                    status["reason"]="invalid_page";break
                if not rows:
                    status["status"]="complete_pagination";break
                for row in rows:
                    if not isinstance(row,dict) or not isinstance(row.get("id"),str): raise ValueError("invalid_id")
                    current=str(uuid.UUID(row["id"]))
                    if last is not None and current<=last: raise ValueError("invalid_order")
                    refs.update(preview_paths(row))
                    last=current;total+=1;status["rows"]+=1
            else: status["reason"]="bounded_scan"
        except Exception as exc: status["reason"]=type(exc).__name__
    return refs,{"scope":"seven_tables_nonatomic","tables":table_status,"distinct_exact_paths":len(refs),
                 "complete_pagination":all(v["status"]=="complete_pagination" for v in table_status.values()),
                 "deletion_authority":False}

def reference_class(key,refs):
    if key in refs:return "literal_reference_protected"
    return "unmatched_unverified_retained"


def emit(kind, row):
    print("R2WORKER3498_" + kind + "=" + json.dumps(row, separators=(",", ":")), flush=True)

def scan(session, prefix, refs=None):
    refs = refs if refs is not None else set()
    out = {"prefix":prefix,"pages":0,"objects":0,"bytes":0,"unknown_sizes":0,
           "status":"partial","by_age":{},"by_class":{},"by_reference":{},"duplicate_keys":0,
           "deletion_candidates":0,"reclaimable_bytes_verified":0}
    keys, cursors = set(), set()
    age, cls, reference = (collections.defaultdict(lambda:[0,0]) for _ in range(3))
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
                for bucket in (age[age_group], cls[role], reference[reference_class(key,refs)]):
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
    out["by_age"],out["by_class"],out["by_reference"]=dict(age),dict(cls),dict(reference)
    return out

def main():
    from dotenv import dotenv_values
    import requests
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
    # Separate credential scopes, exact origins, no redirects or mutations.
    refs=set()
    dbkey=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if dbkey:
        with requests.Session() as db:
            db.trust_env=False
            db.headers.update({"apikey":dbkey,"Authorization":"Bearer "+dbkey})
            refs,coverage=collect_references(db)
    else:
        coverage={"scope":"seven_tables_nonatomic","complete_pagination":False,"reason":"canonical_credential_unavailable","deletion_authority":False}
    emit("REFERENCE_COVERAGE",coverage)
    with requests.Session() as session:
        health=session.get(ORIGIN+"/health",timeout=10,allow_redirects=False)
        data=health.json()
        if health.status_code!=200 or data.get("ok") is not True or data.get("version")!=VERSION or data.get("bucket_configured") is not True:
            raise RuntimeError("worker_capability_unverified")
        session.headers["x-pipeline-secret"]=secret
        rows=[scan(session,prefix,refs) for prefix in ("publish/","studio/previews/")]
        for row in rows:
            emit("PREFIX",row)
        complete=all(row["status"]=="complete_pagination" for row in rows)
        emit("PASS" if complete else "PARTIAL",{"read_only":True,"complete_allowed_prefixes":complete,
                    "other_bucket_verified":False,"reference_pagination_complete":coverage["complete_pagination"],"reference_snapshot_atomic":False,"objects":sum(r["objects"] for r in rows),
                    "bytes":sum(r["bytes"] for r in rows),"deleted":0,
                    "reclaimable_bytes_verified":0})
        if not complete:
            raise RuntimeError("inventory_partial")

def self_test():
    a="studio/previews/item4/a.jpg"
    assert preview_paths({"nested":[{"url":"https://media.chicagoshining.com/"+a+"?v=1"}]})=={a}
    assert not preview_paths({"url":"https://unrelated.invalid/"+a})
    assert not preview_paths({"url":"https://media.chicagoshining.com/studio/previews/a%20b.jpg"})
    assert reference_class(a,{a})=="literal_reference_protected"
    assert reference_class(a,set())=="unmatched_unverified_retained"
    class Reply:
        status_code=200
        def __init__(self,rows):self.rows=rows
        def json(self):return self.rows
    class Fixture:
        def get(self,url,params,timeout,allow_redirects):
            assert url.startswith(CANONICAL+"/rest/v1/") and not allow_redirects
            return Reply([] if "id" in params else [{"id":"00000000-0000-0000-0000-000000000001","url":"https://media.chicagoshining.com/"+a}])
    refs,coverage=collect_references(Fixture(),clock=lambda:0)
    assert refs=={a} and coverage["complete_pagination"] and not coverage["deletion_authority"]
    print("reference fixtures passed")

if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]: self_test()
        else: main()
    except Exception as exc:
        emit("ERROR",{"category":type(exc).__name__})
        raise SystemExit(1)
