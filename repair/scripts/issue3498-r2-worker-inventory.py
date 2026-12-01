"""Read-only inventory of the deployed upload Worker binding.
Credentials stay on the Windows host; never log keys, URLs, cursors or secrets.
Two disjoint allowed prefixes only, not an inventory of the second Studio bucket.
"""
import collections
import hashlib
import math
import os
import json
import re
import sys
import time
import uuid
from pathlib import Path
from urllib.parse import urlsplit, unquote, quote

ORIGIN = "https://chicagoshining-r2-upload.joseph-t-logan.workers.dev"
VERSION = "1.3.2-lifecycle-readonly-pagination"
MAX_PAGES = 600
SECONDS_PER_PREFIX = 180
CANONICAL = "https://vkwvscgisqsbuwagdvtb.supabase.co"
REFERENCE_SECONDS = 180
REFERENCE_PAGE = 200
REFERENCE_MAX_ROWS = 100_000
REFERENCE_FIELDS = {
    "platform_outputs": "airtable_record_id,output_number,output_status,render_status,review_status,publish_status,published_at,platform_post_url,remotion_job_id,thumbnail_url,final_file_url,publish_asset_url,studio_preview_url,selected_assets,remotion_props,render_clip_list,creative_render_manifest,platform_publish_response,render_heal_fields,selected_assets_text,creative_render_manifest_text,insights_metrics,error_messages",
    "production_requests": "airtable_record_id,production_request_id,request_status,master_assets,output_plan,variant_manifest,production_job,publish_status",
    "carousel_slides": "voiceover,creative_directives,fields",
    "idea_candidates": "payload",
    "media_assets": "google_drive_url,metadata",
    "content_items": "thumbnail_url,extras",
    "studio_media_transfer_queue": "airtable_record_id,source_media_asset_id,generated_media_asset_id,status,payload",
}
# Exact literal path only; encoded/ambiguous identities remain retained.
PREVIEW_URL = re.compile(r'https?://media\.chicagoshining\.com/(studio/previews/[^"\s<>?#\\]+)', re.IGNORECASE)

RAW_KEY = re.compile(r'^studio/previews/[^\s"<>?#\\%]+$')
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
            # Decode bounded percent-encoded paths conservatively: hits protect only.
            decoded_text=item
            for _ in range(2):
                if '%' not in decoded_text:break
                new=unquote(decoded_text)
                if new==decoded_text:break
                decoded_text=new
                result.update(m.group(1) for m in PREVIEW_URL.finditer(decoded_text) if m.group(1).startswith('studio/previews/') and '%' not in m.group(1))
                if RAW_KEY.fullmatch(decoded_text):result.add(decoded_text)
            trimmed=item.strip()
            if trimmed.startswith(("{","[")):
                try: decoded=json.loads(trimmed)
                except (ValueError,RecursionError):continue
                if isinstance(decoded,(dict,list)):stack.append((decoded,depth+1))
    raw=json.dumps(value,ensure_ascii=False,separators=(",",":"))
    result.update(m.group(1) for m in PREVIEW_URL.finditer(raw)
                  if m.group(1).startswith("studio/previews/") and "%" not in m.group(1))
    return result

def owner_index_add(index,table,row):
    if table not in ("platform_outputs","production_requests","studio_media_transfer_queue"):return
    # Retain only small ownership fields, not large scene plans or payloads.
    reduced={k:row.get(k) for k in ("id","airtable_record_id","studio_preview_url","final_file_url","published_at","platform_post_url","remotion_job_id","source_media_asset_id","generated_media_asset_id")}
    aliases=[row.get("id"),row.get("airtable_record_id")]
    if table=="studio_media_transfer_queue":
        payload=row.get("payload") if isinstance(row.get("payload"),dict) else {}
        # The real Item4 producer uses Transfer_ID, not the queue record ID.
        # Keep the exact request relation and generated/source IDs separately.
        # Conflicting aliases remain ambiguous; never use a fuzzy match.
        aliases.append(payload.get("transfer_id"))
        reduced["request_record_id"]=payload.get("production_request_record_id")
        reduced["transfer_id"]=payload.get("transfer_id")
        reduced["status"]=row.get("status")
        reduced["source_payload_id"]=payload.get("source_media_asset_id")
        reduced["generated_payload_id"]=payload.get("generated_media_asset_id")
        reduced["preview_paths"]=sorted(preview_paths(payload))
    for alias in aliases:
        if isinstance(alias,str) and alias:
            index.setdefault(table,{}).setdefault(alias,{})[row["id"]]=reduced

def exact_owner(index,table,alias):
    hits=index.get(table,{}).get(alias,{})
    return next(iter(hits.values())) if len(hits)==1 else None

def lineage_evidence(key,index,complete):
    # Producer grammar, not a claim of deletion eligibility. Never infer ownership
    # from a partial scan, numeric UI ID, filename fragment, or provider fallback.
    if not complete:return "canonical_scan_incomplete"
    m=re.fullmatch(r"studio/previews/([A-Za-z0-9_-]+)/jobs/([A-Za-z0-9_.-]+)\.mp4",key)
    if m:
        row=exact_owner(index,"platform_outputs",m[1])
        if not row:return "revision_owner_missing_or_ambiguous"
        current=preview_paths(row.get("studio_preview_url"))
        if key in current:return "revision_current_preview_protected"
        if not current:return "revision_current_preview_missing"
        if not row.get("final_file_url"):return "revision_durable_final_missing"
        if row.get("remotion_job_id")==m[2]:return "revision_current_job_protected"
        if not row.get("published_at") or not row.get("platform_post_url"):
            return "revision_owner_not_verified_published"
        return "revision_published_owner_other_preview_final_readback_required"
    m=re.fullmatch(r"studio/previews/item4/([A-Za-z0-9_-]+)/([A-Za-z0-9_-]+)\.[A-Za-z0-9]+",key)
    if m:
        req=exact_owner(index,"production_requests",m[1])
        transfer=exact_owner(index,"studio_media_transfer_queue",m[2])
        if not req or not transfer:return "item4_owner_or_transfer_missing_or_ambiguous"
        if transfer.get("transfer_id")!=m[2]:
            return "item4_transfer_identity_unverified"
        linked=transfer.get("request_record_id")
        if not isinstance(linked,str) or exact_owner(index,"production_requests",linked)!=req:
            return "item4_request_relation_unverified"
        if key in transfer.get("preview_paths",[]):
            return "item4_current_transfer_preview_protected"
        if transfer.get("status")!="Ready":
            return "item4_transfer_not_ready"
        source=transfer.get("source_media_asset_id") or transfer.get("source_payload_id")
        generated=transfer.get("generated_media_asset_id") or transfer.get("generated_payload_id")
        if not isinstance(source,str) or not source or not isinstance(generated,str) or not generated or source==generated:
            return "item4_source_or_generated_asset_missing"
        return "item4_shared_dependency_and_identity_readback_required"
    return "producer_key_shape_unverified"

def collect_references(session, clock=time.monotonic, owner_index=None):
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
                    if owner_index is not None:owner_index_add(owner_index,table,row)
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

def review_evidence(row, key, size, role, age_group, refs):
    """Not an approval manifest: provider identity evidence for the priority cohort."""
    if key in refs or age_group!="30d_plus" or role not in ("preview_protected","item4_protected"):
        return None
    metadata=row.get("custom_metadata")
    metadata=metadata if isinstance(metadata,dict) else {}
    etag=row.get("etag")
    uploaded=row.get("uploaded")
    provider_identity=bool(isinstance(etag,str) and etag.strip() and isinstance(uploaded,str) and uploaded.strip())
    owner=metadata.get("outputId")
    final=metadata.get("finalFileId")
    reason=("provider_policy_denied" if row.get("cleanup_allowed") is not True else
            "identity_incomplete" if not provider_identity or type(row.get("size")) is not int or row["size"]<0 else
            "shared_item4_lineage_required" if role=="item4_protected" else
            "owner_and_final_identity_present" if isinstance(owner,str) and owner.strip() and isinstance(final,str) and final.strip() else
            "owner_or_final_identity_missing")
    return {"key_sha256":hashlib.sha256(key.encode("utf-8")).hexdigest(),"bytes":size,
            "role":role,"reason":reason,"provider_identity_present":provider_identity,
            "etag_sha256":hashlib.sha256(etag.encode()).hexdigest() if provider_identity else None,
            "uploaded":uploaded if provider_identity else None,
            "owner_identity_present":bool(isinstance(owner,str) and owner.strip()),
            "final_identity_present":bool(isinstance(final,str) and final.strip()),
            "deletion_eligible":False}

def scan(session, prefix, refs=None, owner_index=None, complete=False, priority=None):
    refs = refs if refs is not None else set()
    out = {"prefix":prefix,"pages":0,"objects":0,"bytes":0,"unknown_sizes":0,
           "status":"partial","by_age":{},"by_class":{},"by_reference":{},"by_reference_age_role":{},"duplicate_keys":0,
           "deletion_candidates":0,"reclaimable_bytes_verified":0}
    keys, cursors = set(), set()
    evidence=[]
    lineage=collections.defaultdict(lambda:[0,0])
    reasons=collections.defaultdict(lambda:[0,0])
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
                item=review_evidence(row,key,size,role,age_group,refs)
                if item:
                    item["lineage_reason"]=lineage_evidence(key,owner_index or {},complete)
                    bucket=lineage[item["lineage_reason"]];bucket[0]+=1;bucket[1]+=size
                    if priority is not None and item["lineage_reason"]=="revision_published_owner_other_preview_final_readback_required":
                        priority.append(row)
                    evidence.append(item)
                    bucket=reasons[item["reason"]];bucket[0]+=1;bucket[1]+=size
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
    out["review_cohort_by_reason"]=dict(reasons)
    out["review_cohort_by_lineage"]=dict(lineage)
    # Deterministic hashed IDs, no raw object key, file ID, credentials or URL.
    # Bounded sample only in shared logs; all objects stay protected.
    out["review_samples"]=sorted(evidence,key=lambda e:(-e["bytes"],e["key_sha256"]))[:12]
    out["review_cohort_count"]=len(evidence)
    out["review_cohort_bytes"]=sum(e["bytes"] for e in evidence)
    out["review_manifest_digest"]=hashlib.sha256(json.dumps(sorted(evidence,key=lambda e:e["key_sha256"]),sort_keys=True,separators=(",",":")).encode()).hexdigest()
    return out

def check(ok,reason):
    if not ok:raise RuntimeError(reason)

def drive_id(url):
    m=re.fullmatch(r"https://drive\.google\.com/file/d/([A-Za-z0-9_-]{10,200})/view(?:\?[^#]*)?",str(url or ""))
    return m[1] if m else None

def object_head(session,key):
    r=session.get(ORIGIN+"/lifecycle/object",params={"key":key},timeout=15,allow_redirects=False)
    check(r.status_code==200,"r2_head_unavailable")
    data=r.json();row=data.get("object") or {}
    check(data.get("ok") is True and row.get("key")==key and type(row.get("size")) is int and row["size"]>0 and bool(row.get("etag")) and bool(row.get("uploaded")),"r2_identity_unverified")
    return row

def identity(row):
    return tuple(row.get(k) for k in ("key","size","etag","uploaded"))

def stream_hash(media,row,deadline,max_bytes=64*1024*1024):
    check(time.monotonic()<deadline,"proof_runtime_budget")
    check(type(max_bytes) is int and 0<max_bytes<=128*1024*1024,"invalid_proof_budget")
    check(0<row["size"]<=max_bytes,"proof_object_size_budget")
    key=row["key"]
    check(re.fullmatch(r"studio/previews/[A-Za-z0-9_-]+/(?:jobs/[A-Za-z0-9_.-]+|current)\.mp4",key) is not None,"proof_key_scope")
    sha=hashlib.sha256();n=0
    with media.get("https://media.chicagoshining.com/"+quote(key,safe="/"),headers={"Accept-Encoding":"identity","Cache-Control":"no-cache","If-Match":'"'+row["etag"].strip('"')+'"'},stream=True,timeout=(8,15),allow_redirects=False) as res:
        check(res.status_code==200 and res.headers.get("ETag","").strip('"')==row["etag"].strip('"') and res.headers.get("Content-Encoding","identity")=="identity","public_object_identity_unverified")
        for chunk in res.iter_content(256*1024):
            n+=len(chunk)
            check(n<=row["size"] and time.monotonic()<deadline,"proof_stream_budget")
            sha.update(chunk)
    check(n==row["size"],"proof_size_mismatch")
    return sha.hexdigest()

def verify_priority(session,priority,index,refs,env,large_only=False):
    import requests
    reasons=collections.defaultdict(lambda:[0,0]);pairs=[]
    deadline=time.monotonic()+100
    max_bytes=128*1024*1024 if large_only else 64*1024*1024
    if large_only:
        priority=[row for row in priority if type(row.get("size")) is int and 64*1024*1024<row["size"]<=max_bytes]
    creds={k:str(env.get(k) or "").strip() for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
    with requests.Session() as drive,requests.Session() as media:
        drive.trust_env=False;media.trust_env=False
        token=None
        if all(creds.values()):
            response=drive.post("https://oauth2.googleapis.com/token",data={"client_id":creds["GOOGLE_CLIENT_ID"],"client_secret":creds["GOOGLE_CLIENT_SECRET"],"refresh_token":creds["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=20,allow_redirects=False)
            if response.status_code==200:token=response.json().get("access_token")
        if token:drive.headers["Authorization"]="Bearer "+token
        for listed in sorted(priority,key=lambda x:x["key"]):
            key=listed["key"];size=listed["size"]
            try:
                check(len(pairs)<10 and time.monotonic()<deadline,"proof_runtime_budget")
                check(bool(token),"drive_oauth_unavailable")
                check(key not in refs and listed.get("cleanup_allowed") is True,"reference_or_policy_protected")
                m=re.fullmatch(r"studio/previews/([A-Za-z0-9_-]+)/jobs/([A-Za-z0-9_.-]+)\.mp4",key)
                check(bool(m),"proof_key_scope")
                owner=exact_owner(index,"platform_outputs",m[1])
                check(bool(owner),"owner_unverified")
                current=preview_paths(owner.get("studio_preview_url"))
                check(len(current)==1 and key not in current,"current_preview_unverified")
                keep=next(iter(current))
                check(keep.startswith("studio/previews/"+m[1]+"/"),"current_preview_owner_mismatch")
                fid=drive_id(owner.get("final_file_url"))
                check(bool(fid),"drive_final_identity_unverified")
                old=object_head(session,key);new=object_head(session,keep)
                check(identity(old)==identity(listed) and old.get("cleanup_allowed") is True,"candidate_identity_changed")
                check(old["size"]==new["size"],"different_current_preview_size")
                response=drive.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,size,sha256Checksum,md5Checksum,mimeType,trashed","supportsAllDrives":"true"},timeout=15,allow_redirects=False)
                check(response.status_code==200,"drive_final_unavailable")
                final=response.json()
                check(final.get("id")==fid and final.get("trashed") is False and final.get("mimeType")=="video/mp4" and str(final.get("size"))==str(size) and re.fullmatch(r"[a-f0-9]{64}",str(final.get("sha256Checksum") or "")),"drive_final_identity_or_size_mismatch")
                a=stream_hash(media,old,deadline,max_bytes);b=stream_hash(media,new,deadline,max_bytes)
                check(a==b==final["sha256Checksum"],"different_revision_bytes")
                check(identity(object_head(session,key))==identity(old) and identity(object_head(session,keep))==identity(new),"provider_identity_changed")
                pairs.append({"candidate":dict(zip(("key","size","etag","uploaded"),identity(old))),"retain_preview":dict(zip(("key","size","etag","uploaded"),identity(new))),"owner_id":owner["id"],"retain_drive_id":fid,"sha256":a,"bytes":size})
                reason="exact_three_copy_identity_pending_owner_review"
            except RuntimeError as exc:
                reason=str(exc) if re.fullmatch(r"[a-z0-9_]{1,100}",str(exc)) else "proof_unverified"
            except Exception:
                reason="provider_readback_unverified"
            reasons[reason][0]+=1;reasons[reason][1]+=size
    result={"large_only":large_only,"max_object_bytes":max_bytes,"reviewed":len(priority),"by_reason":dict(reasons),"exact_duplicate_pairs":len(pairs),"exact_duplicate_bytes":sum(p["bytes"] for p in pairs),"deletion_authority":False,"snapshot_atomic":False}
    if pairs:
        payload={"schema":1,"action":"owner_review_only","provider":"r2_upload_binding","approved":False,"requires_fresh_dependency_and_identity_recheck":True,"requires_recoverable_quarantine":True,"pairs":pairs}
        raw=(json.dumps(payload,sort_keys=True,separators=(",",":"))+"\n").encode()
        digest=hashlib.sha256(raw).hexdigest()
        dest=Path.cwd()/"Deployment Logs"/"Asset Purge Review"
        dest.mkdir(parents=True,exist_ok=True)
        file=dest/("r2-3498-exact-preview-review-"+digest+".json")
        try:
            with file.open("xb") as handle:handle.write(raw);handle.flush();os.fsync(handle.fileno())
        except FileExistsError:
            check(file.read_bytes()==raw,"manifest_conflict")
        result["manifest_sha256"]=digest
    return result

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
    refs=set();owner_index={}
    dbkey=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if dbkey:
        with requests.Session() as db:
            db.trust_env=False
            db.headers.update({"apikey":dbkey,"Authorization":"Bearer "+dbkey})
            refs,coverage=collect_references(db,owner_index=owner_index)
    else:
        coverage={"scope":"seven_tables_nonatomic","complete_pagination":False,"reason":"canonical_credential_unavailable","deletion_authority":False}
    emit("REFERENCE_COVERAGE",coverage)
    with requests.Session() as session:
        health=session.get(ORIGIN+"/health",timeout=10,allow_redirects=False)
        data=health.json()
        if health.status_code!=200 or data.get("ok") is not True or data.get("version")!=VERSION or data.get("bucket_configured") is not True:
            raise RuntimeError("worker_capability_unverified")
        session.headers["x-pipeline-secret"]=secret
        priority=[]
        rows=[scan(session,prefix,refs,owner_index,coverage["complete_pagination"],priority) for prefix in ("publish/","studio/previews/")]
        for row in rows:
            emit("PREFIX",row)
        complete=all(row["status"]=="complete_pagination" for row in rows)
        if complete and coverage["complete_pagination"]:
            emit("EXACT_DUPLICATE_REVIEW",verify_priority(session,priority,owner_index,refs,env,large_only=True))
        emit("PASS" if complete else "PARTIAL",{"read_only":True,"complete_allowed_prefixes":complete,
                    "other_bucket_verified":False,"reference_pagination_complete":coverage["complete_pagination"],"reference_snapshot_atomic":False,"objects":sum(r["objects"] for r in rows),
                    "bytes":sum(r["bytes"] for r in rows),"deleted":0,
                    "reclaimable_bytes_verified":0})
        if not complete or not coverage["complete_pagination"]:
            raise RuntimeError("inventory_or_reference_scan_partial")

def self_test():
    a="studio/previews/item4/a.jpg"
    assert preview_paths({"nested":[{"url":"https://media.chicagoshining.com/"+a+"?v=1"}]})=={a}
    assert not preview_paths({"url":"https://unrelated.invalid/"+a})
    assert preview_paths({"url":"https://media.chicagoshining.com/studio/previews/rec%4Fwner/jobs/old.mp4"})=={"studio/previews/recOwner/jobs/old.mp4"}
    assert drive_id("https://drive.google.com/file/d/123456789abc/view")=="123456789abc"
    assert drive_id("https://evil.invalid/file/d/123456789abc/view") is None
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
    row={"size":12,"etag":"etag","uploaded":"2026-01-01T00:00:00Z","cleanup_allowed":True,
         "custom_metadata":{"outputId":"123","finalFileId":"abc"}}
    x=review_evidence(row,a,12,"preview_protected","30d_plus",set())
    assert x["reason"]=="owner_and_final_identity_present" and not x["deletion_eligible"] and a not in json.dumps(x)
    assert review_evidence(row,a,12,"item4_protected","30d_plus",set())["reason"]=="shared_item4_lineage_required"
    assert review_evidence(row,a,12,"preview_protected","30d_plus",{a}) is None
    assert review_evidence({**row,"cleanup_allowed":False},a,12,"preview_protected","30d_plus",set())["reason"]=="provider_policy_denied"
    index={}
    row={"id":"canonical","airtable_record_id":"recOwner","studio_preview_url":"https://media.chicagoshining.com/studio/previews/recOwner/jobs/new.mp4","final_file_url":"https://drive.google.com/file/d/final/view","published_at":"2026-01-01","platform_post_url":"https://example.invalid/post","remotion_job_id":"new"}
    owner_index_add(index,"platform_outputs",row)
    key="studio/previews/recOwner/jobs/old.mp4"
    assert lineage_evidence(key,index,True)=="revision_published_owner_other_preview_final_readback_required"
    assert lineage_evidence(key,index,False)=="canonical_scan_incomplete"
    assert lineage_evidence("studio/previews/recOwner/jobs/new.mp4",index,True)=="revision_current_preview_protected"
    assert lineage_evidence("studio/previews/unknown/jobs/old.mp4",index,True)=="revision_owner_missing_or_ambiguous"
    owner_index_add(index,"platform_outputs",{**row,"id":"second"})
    assert lineage_evidence(key,index,True)=="revision_owner_missing_or_ambiguous"
    owner_index_add(index,"production_requests",{"id":"request"})
    owner_index_add(index,"studio_media_transfer_queue",{"id":"transfer","source_media_asset_id":"source","generated_media_asset_id":"generated"})
    assert lineage_evidence("studio/previews/item4/request/transfer.jpg",index,True)=="item4_shared_dependency_and_identity_readback_required"
    for limit in (0,129*1024*1024):
        try:stream_hash(None,{"size":1},time.monotonic()+5,limit)
        except RuntimeError as exc:assert str(exc)=="invalid_proof_budget"
        else:raise AssertionError("unsafe read budget accepted")
    # Exact producer transfer aliases must join to the same request, not
    # merely a similarly named queue record.
    idx={}
    req={"id":"request-uuid","airtable_record_id":"recRequest"}
    tr={"id":"transfer-uuid","airtable_record_id":"recQueue","status":"Ready","payload":{"transfer_id":"ITEM4-VARIANT-X","production_request_record_id":"recRequest","source_media_asset_id":"source","generated_media_asset_id":"generated"}}
    key="studio/previews/item4/recRequest/ITEM4-VARIANT-X.jpg"
    owner_index_add(idx,"production_requests",req)
    owner_index_add(idx,"studio_media_transfer_queue",tr)
    assert lineage_evidence(key,idx,True)=="item4_shared_dependency_and_identity_readback_required"
    owner_index_add(idx,"studio_media_transfer_queue",{**tr,"id":"duplicate"})
    assert lineage_evidence(key,idx,True)=="item4_owner_or_transfer_missing_or_ambiguous"
    print("reference and canonical lineage fixtures passed")

if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]: self_test()
        else: main()
    except Exception as exc:
        emit("ERROR",{"category":type(exc).__name__})
        raise SystemExit(1)
