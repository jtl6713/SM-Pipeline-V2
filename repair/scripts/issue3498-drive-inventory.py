"""Read-only physical Drive census. No trash, move, download or provider mutation."""
import collections,datetime,hashlib,json,os,re,sys,time,uuid
from urllib.parse import unquote
from pathlib import Path
FOLDERS={"studio_variants":"1UXVnEeky9FghOO-tYV5VkuJUk-Mkpaud","ingestion_intake":"16CCKNXzRZV6yBAihf_Mocc3uOFulJ1cm","studio_intake":"1l5VyNuNiePjIa1HETfGJhVfit2zr3plY"}
PARENT="1iERvu3ygElY71AbFeX13gJ7uRnlo2wV2"
CANONICAL="https://vkwvscgisqsbuwagdvtb.supabase.co"
def emit(kind,d):print("DRIVE3498_"+kind+"="+json.dumps(d,separators=(",",":")),flush=True)
STAGE="bootstrap"
def stage(name):
    global STAGE
    STAGE=name
def parsed(response,kind):
    if response.status_code!=200:raise RuntimeError(kind+"_http_"+str(response.status_code))
    try:return response.json()
    except ValueError:raise RuntimeError(kind+"_json_unverified")
def variant(row):
    m=row.get("metadata")
    return isinstance(m,dict) and str(m.get("studio_transfer_id","")).startswith("ITEM4-VARIANT-")
def catalog(session):
    stage("canonical_catalog");rows={};last=None;count=0;deadline=time.monotonic()+180
    while count<100000 and time.monotonic()<deadline:
        params={"select":"id,airtable_record_id,google_drive_file_id,file_size_bytes,active,do_not_use,metadata","order":"id.asc","limit":"200"}
        if last:params["id"]="gt."+last
        r=session.get(CANONICAL+"/rest/v1/media_assets",params=params,timeout=15,allow_redirects=False)
        batch=parsed(r,"canonical_page")
        if not isinstance(batch,list) or len(batch)>200:raise RuntimeError("canonical_page_invalid")
        if not batch:return rows,count
        for row in batch:
            current=str(uuid.UUID(row["id"]))
            if last and current<=last:raise RuntimeError("canonical_order_invalid")
            last=current;count+=1
            fid=row.get("google_drive_file_id")
            if isinstance(fid,str) and fid:rows.setdefault(fid,[]).append(row)
    raise RuntimeError("canonical_scan_incomplete")
# Exact identity hits are protection evidence, never absence-of-reference clearance.
CONSUMERS={
 "platform_outputs":"id,output_status,render_status,publish_status,thumbnail_url,final_file_url,publish_asset_url,studio_preview_url,selected_assets,remotion_props,render_clip_list,creative_render_manifest,platform_publish_response,render_heal_fields,selected_assets_text,creative_render_manifest_text,render_clip_list_text,remotion_props_text,platform_publish_response_text,production_request_output_text,insights_metrics,insights_metrics_text,error_messages",
 "production_requests":"id,request_status,master_assets,output_plan,variant_manifest,production_job,publish_status,selected_music_asset_id",
 "carousel_slides":"id,voiceover,creative_directives,fields",
 "idea_candidates":"id,status,payload",
 "content_items":"id,content_status,thumbnail_url,extras,preferred_music_asset_id",
 "studio_media_transfer_queue":"id,status,source_media_asset_id,generated_media_asset_id,payload",
}
TOKEN=re.compile(r"[A-Za-z0-9_-]{10,200}")
def references(value,aliases):
    hits=set();stack=[(value,0)]
    while stack:
        x,depth=stack.pop()
        if depth>64:raise RuntimeError("reference_depth_exceeded")
        if isinstance(x,dict):stack.extend((v,depth+1) for v in x.values())
        elif isinstance(x,list):stack.extend((v,depth+1) for v in x)
        elif isinstance(x,str):
            for decoded in (x,unquote(x)) if "%" in x else (x,):
                for m in TOKEN.finditer(decoded):
                    hits.update(aliases.get(m.group(),()))
            if x.strip().startswith(("{","[")):
                try:y=json.loads(x)
                except (ValueError,RecursionError):continue
                if isinstance(y,(dict,list)):stack.append((y,depth+1))
    return hits
def consumer_census(session,records,rows):
    aliases=collections.defaultdict(set)
    for fid in records:
        aliases[fid].add(fid)
        for row in rows.get(fid,[]):
            m=row.get("metadata")
            for a in (row.get("id"),row.get("airtable_record_id"),m.get("studio_transfer_id") if isinstance(m,dict) else None):
                if isinstance(a,str) and TOKEN.fullmatch(a):aliases[a].add(fid)
    # Other media catalog rows can reference a variant as source. Exclude only
    # the exact self-reference from the owning row, not other aliases.
    hit_tables=collections.defaultdict(set)
    for fid,entries in rows.items():
        for row in entries:
            for hit in references(row.get("metadata"),aliases)-{fid}:
                hit_tables[hit].add("other_media_assets")
    coverage={};deadline=time.monotonic()+180;total=0
    for table,fields in CONSUMERS.items():
        last=None;count=0;status="partial"
        while total<100000 and time.monotonic()<deadline:
            params={"select":fields,"order":"id.asc","limit":"200"}
            if last:params["id"]="gt."+last
            r=session.get(CANONICAL+"/rest/v1/"+table,params=params,timeout=15,allow_redirects=False)
            batch=parsed(r,"consumer_page")
            if not isinstance(batch,list) or len(batch)>200:raise RuntimeError("consumer_page_invalid")
            if not batch:status="complete_pagination";break
            for row in batch:
                current=str(uuid.UUID(row["id"]))
                if last and current<=last:raise RuntimeError("consumer_order_invalid")
                last=current;count+=1;total+=1
                for hit in references(row,aliases):hit_tables[hit].add(table)
        coverage[table]={"rows":count,"status":status}
    complete=all(x["status"]=="complete_pagination" for x in coverage.values())
    counts=collections.defaultdict(lambda:[0,0]);samples=[]
    for fid,f in records.items():
        tables=hit_tables.get(fid,set())
        c=("production_or_other_catalog_reference" if tables-{"studio_media_transfer_queue"} else
           "transfer_lineage_only_protected" if tables else "no_literal_hit_unverified_retained")
        group=("catalogued" if fid in rows else "uncatalogued")+"|"+c
        n=f["bytes"];counts[group][0]+=1;counts[group][1]+=n
        if not tables and fid not in rows:
            samples.append({"id_sha256":hashlib.sha256(fid.encode()).hexdigest(),"bytes":n,
                            "md5_present":f["md5_present"],"deletion_eligible":False})
    return {"scope":"six_consumer_tables_plus_other_media_metadata_nonatomic","coverage":coverage,
            "complete_pagination":complete,"by_dependency":dict(counts),
            "largest_uncatalogued_no_hit_samples":sorted(samples,key=lambda x:(-x["bytes"],x["id_sha256"]))[:12],
            "deletion_candidates":0,"reclaimable_bytes_verified":0,"deletion_authority":False},hit_tables
def classify(f,matches,label):
    if label!="studio_variants":return "intake_protected"
    if f.get("mimeType") in ("application/vnd.google-apps.folder","application/vnd.google-apps.shortcut"):return "folder_or_shortcut_protected"
    if not matches:return "uncatalogued_unknown_protected"
    if len(matches)!=1:return "multiple_catalog_references_protected"
    if not variant(matches[0]):return "nonvariant_catalog_protected"
    if matches[0].get("active") is not True or matches[0].get("do_not_use") is True:return "inactive_or_hold_protected"
    return "shared_variant_dependency_check_required"
def folder(session,folder_id,label,rows):
    base="https://www.googleapis.com/drive/v3/files"
    r=session.get(base+"/"+folder_id,params={"fields":"id,mimeType,parents,trashed","supportsAllDrives":"true"},timeout=15,allow_redirects=False)
    d=parsed(r,"folder_metadata")
    if not isinstance(d,dict) or d.get("id")!=folder_id or d.get("mimeType")!="application/vnd.google-apps.folder" or d.get("trashed") is not False or PARENT not in d.get("parents",[]):raise RuntimeError("folder_identity_unverified")
    out={"scope":label,"status":"partial","pages":0,"objects":0,"bytes":0,"size_unknown":0,"catalog_size_mismatch":0,"catalog_variant_files_seen":0,"deletion_candidates":0,"reclaimable_bytes_verified":0,"deleted":0}
    buckets=collections.defaultdict(lambda:[0,0]);seen=set();records={};tokens=set();token=None;deadline=time.monotonic()+180
    for _ in range(150):
        if time.monotonic()>deadline or len(seen)>=100000:break
        p={"q":"'"+folder_id+"' in parents and trashed = false","pageSize":"1000","fields":"nextPageToken,incompleteSearch,files(id,mimeType,size,md5Checksum,sha256Checksum,modifiedTime,parents,trashed,capabilities(canTrash),shared)","supportsAllDrives":"true","includeItemsFromAllDrives":"true"}
        if token:p["pageToken"]=token
        r=session.get(base,params=p,timeout=25,allow_redirects=False)
        if r.status_code!=200:out["reason"]="provider_http_"+str(r.status_code);break
        d=parsed(r,"folder_list");batch=d.get("files")
        if d.get("incompleteSearch") is True or not isinstance(batch,list) or len(batch)>1000:out["reason"]="provider_page_incomplete";break
        out["pages"]+=1
        for f in batch:
            fid=f.get("id")
            if not isinstance(fid,str) or not re.fullmatch(r"[A-Za-z0-9_-]{10,200}",fid) or fid in seen or folder_id not in f.get("parents",[]) or f.get("trashed") is not False:raise RuntimeError("provider_identity_unverified")
            seen.add(fid);out["objects"]+=1
            size=f.get("size");valid=isinstance(size,str) and size.isdigit();n=int(size) if valid else 0
            if not valid and f.get("mimeType") not in ("application/vnd.google-apps.folder","application/vnd.google-apps.shortcut"):out["size_unknown"]+=1
            out["bytes"]+=n
            if label=="studio_variants":
                records[fid]={"bytes":n,"md5_present":bool(re.fullmatch(r"[a-f0-9]{32}",str(f.get("md5Checksum") or ""))),
                    "sha256":str(f.get("sha256Checksum") or "").lower(),"md5":str(f.get("md5Checksum") or "").lower(),
                    "mime":f.get("mimeType"),"modified":f.get("modifiedTime"),"parents":f.get("parents"),
                    "can_trash":(f.get("capabilities") or {}).get("canTrash") is True,"shared":f.get("shared")}
            matches=rows.get(fid,[]);reason=classify(f,matches,label);bucket=buckets[reason];bucket[0]+=1;bucket[1]+=n
            if any(variant(x) for x in matches):out["catalog_variant_files_seen"]+=1
            if valid and any(type(x.get("file_size_bytes")) is int and x["file_size_bytes"]!=n for x in matches):out["catalog_size_mismatch"]+=1
        token=d.get("nextPageToken")
        if not token:out["status"]="complete_direct_children";break
        if not isinstance(token,str) or token in tokens:out["reason"]="invalid_page_token";break
        tokens.add(token)
    out["by_protection"]=dict(buckets)
    return out,seen,records
def exact_signature(f):
    if not re.fullmatch(r"[a-f0-9]{64}",str(f.get("sha256",""))):return None
    if not re.fullmatch(r"[a-f0-9]{32}",str(f.get("md5",""))):return None
    if type(f.get("bytes")) is not int or f["bytes"]<=0 or f["bytes"]>100_000_000:return None
    if f.get("mime") not in ("image/jpeg","image/png","image/webp"):return None
    if f.get("parents")!=[FOLDERS["studio_variants"]]:return None
    return (f["sha256"],f["md5"],f["bytes"],f["mime"])
def historical(f,now):
    try:
        stamp=datetime.datetime.fromisoformat(str(f.get("modified")).replace("Z","+00:00"))
        return (now-stamp).total_seconds()>=30*86400
    except (ValueError,TypeError):return False
def duplicate_review(records,rows,hits,now):
    survivors=collections.defaultdict(list)
    for fid,f in records.items():
        owners=rows.get(fid,[])
        sig=exact_signature(f)
        if sig and len(owners)==1 and variant(owners[0]) and owners[0].get("active") is True and owners[0].get("do_not_use") is not True:
            survivors[sig].append(fid)
    reasons=collections.defaultdict(lambda:[0,0]);pairs=[]
    for fid,f in records.items():
        if fid in rows or hits.get(fid):continue
        sig=exact_signature(f)
        if not sig:reason="provider_exact_checksum_or_identity_unavailable"
        elif not historical(f,now):reason="recent_or_unknown_age"
        elif f.get("shared") is not False or not f.get("can_trash"):reason="sharing_or_trash_capability_unverified"
        elif not survivors.get(sig):reason="no_active_catalogued_exact_copy"
        else:
            reason="exact_duplicate_pending_owner_review"
            keep=sorted(survivors[sig])[0]
            pairs.append({"trash_file_id":fid,"retain_file_id":keep,"retain_catalog_id":rows[keep][0]["id"],
                          "sha256":sig[0],"md5":sig[1],"bytes":sig[2],"mime":sig[3],
                          "trash_modified":f["modified"],"retain_modified":records[keep]["modified"],
                          "no_literal_reference_in_snapshot":True})
        reasons[reason][0]+=1;reasons[reason][1]+=f["bytes"]
    pairs.sort(key=lambda p:(-p["bytes"],p["trash_file_id"]))
    # Owner review covers the exact remaining cohort, not a rolling selection.
    # The approved executor must still operate in independently checked small batches.
    batch=pairs[:4000]
    return {"scope":"uncatalogued_no_hit_only","by_reason":dict(reasons),"review_pairs_total":len(pairs),
            "review_bytes_total":sum(p["bytes"] for p in pairs),"proposed_batch_count":len(batch),
            "proposed_batch_bytes":sum(p["bytes"] for p in batch),"requires_owner_approval":True,
            "deletion_authority":False,"deleted":0},batch
def main():
    import requests
    from dotenv import dotenv_values
    root=Path.cwd()/"Services"/"pipeline-runner"/"service";env=dotenv_values(root/".env")
    if str(env.get("SUPABASE_URL") or "").rstrip("/")!=CANONICAL:raise RuntimeError("canonical_project_unverified")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not key:raise RuntimeError("canonical_auth_unavailable")
    with requests.Session() as db:
        db.trust_env=False;db.headers.update({"apikey":key,"Authorization":"Bearer "+key})
        rows,count=catalog(db)
    emit("CATALOG",{"rows":count,"distinct_drive_ids":len(rows)})
    # Exact OAuth config, without importing the full runner config or
    # inheriting its unrelated environment defaults. Token exchange is read access only.
    stage("drive_oauth")
    credentials={k:str(env.get(k) or "").strip() for k in ("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_REFRESH_TOKEN")}
    if not all(credentials.values()):raise RuntimeError("drive_oauth_config_unavailable")
    with requests.Session() as drive:
        drive.trust_env=False
        response=drive.post("https://oauth2.googleapis.com/token",data={"client_id":credentials["GOOGLE_CLIENT_ID"],"client_secret":credentials["GOOGLE_CLIENT_SECRET"],"refresh_token":credentials["GOOGLE_REFRESH_TOKEN"],"grant_type":"refresh_token"},timeout=30,allow_redirects=False)
        token=parsed(response,"oauth").get("access_token")
        if not isinstance(token,str) or not token:raise RuntimeError("drive_oauth_token_unverified")
        drive.headers.update({"Authorization":"Bearer "+token})
        all_seen=set();summaries=[];variant_records={}
        for label,fid in FOLDERS.items():
            stage("folder_"+label)
            summary,seen,records=folder(drive,fid,label,rows)
            if label=="studio_variants":variant_records=records
            if all_seen & seen:raise RuntimeError("cross_folder_duplicate_identity")
            all_seen.update(seen);summaries.append(summary);emit("FOLDER",summary)
    variants={k for k,v in rows.items() if any(variant(x) for x in v)}
    complete=all(x["status"]=="complete_direct_children" for x in summaries)
    emit("INVENTORY" if complete else "PARTIAL",{"read_only":True,"catalog_rows":count,"catalog_variant_ids":len(variants),"catalog_variant_ids_in_scoped_folders":len(variants&all_seen),"catalog_variant_ids_outside_or_unverified":len(variants-all_seen),"scope":"three_verified_direct_folders_not_recursive","snapshot_atomic":False,"objects":sum(x["objects"] for x in summaries),"actual_bytes":sum(x["bytes"] for x in summaries),"deleted":0,"deletion_authority":False})
    if not complete:raise RuntimeError("inventory_incomplete")
    stage("consumer_dependencies")
    with requests.Session() as db:
        db.trust_env=False;db.headers.update({"apikey":key,"Authorization":"Bearer "+key})
        dependencies,hits=consumer_census(db,variant_records,rows)
    emit("DEPENDENCIES",dependencies)
    if not dependencies["complete_pagination"]:raise RuntimeError("dependency_scan_incomplete")
    stage("duplicate_review")
    review,pairs=duplicate_review(variant_records,rows,hits,datetime.datetime.now(datetime.timezone.utc))
    # Exact identities are saved only in a local owner-review manifest, outside
    # production storage roots. Shared workflow logs contain only totals/digest.
    if pairs:
        payload={"schema":1,"provider":"google_drive","folder_id":FOLDERS["studio_variants"],
                 "scope":"historical_uncatalogued_exact_duplicate_review","approved":False,
                 "snapshot_atomic":False,"requires_fresh_dependency_and_identity_recheck":True,
                 "requires_owner_approval":True,"action":"recoverable_trash_only",
                 "max_execution_batch":25,"pairs":pairs}
        raw=(json.dumps(payload,sort_keys=True,separators=(",",":"))+"\n").encode()
        digest=hashlib.sha256(raw).hexdigest()
        dest=Path.cwd()/"Deployment Logs"/"Asset Purge Review"
        dest.mkdir(parents=True,exist_ok=True)
        file=dest/("drive-3498-review-"+digest+".json")
        try:
            with file.open("xb") as handle:
                handle.write(raw);handle.flush();os.fsync(handle.fileno())
        except FileExistsError:
            if file.read_bytes()!=raw:raise RuntimeError("manifest_conflict")
        review["manifest_sha256"]=digest
        review["manifest_filename"]=file.name
    emit("DUPLICATE_REVIEW",review)
    emit("PASS",{"inventory_complete":True,"dependency_pagination_complete":True,"snapshot_atomic":False,"deletion_authority":False,"deleted":0})
def self_test():
    f={"id":"fixture-drive-id","mimeType":"image/jpeg"}
    row={"active":True,"metadata":{"studio_transfer_id":"ITEM4-VARIANT-fixture"}}
    assert classify(f,[row],"studio_variants")=="shared_variant_dependency_check_required"
    assert classify(f,[row],"studio_intake")=="intake_protected"
    assert classify(f,[],"studio_variants")=="uncatalogued_unknown_protected"
    assert classify(f,[row,row],"studio_variants")=="multiple_catalog_references_protected"
    class Reply:
        status_code=200
        def json(self):raise ValueError("sensitive response")
    try:parsed(Reply(),"fixture")
    except RuntimeError as e:assert str(e)=="fixture_json_unverified"
    else:raise AssertionError("malformed JSON accepted")
    aliases={"fixture-drive-id":{"file1"},"rec12345678901234":{"file1"}}
    assert references({"legacy":json.dumps({"url":"https://drive.google.com/file/d/fixture-drive-id/view"})},aliases)=={"file1"}
    assert references({"id":"rec12345678901234"},aliases)=={"file1"}
    assert references({"id":"prefix-fixture-drive-id-other"},aliases)==set()
    assert references({"id":"fixture%2Ddrive%2Did"},aliases)=={"file1"}
    stamp="2026-01-01T00:00:00Z"
    fixture={"bytes":7,"sha256":"a"*64,"md5":"b"*32,"mime":"image/jpeg","parents":[FOLDERS["studio_variants"]],"modified":stamp,"shared":False,"can_trash":True}
    owners={"keep":[{"id":"owner","active":True,"metadata":{"studio_transfer_id":"ITEM4-VARIANT-keep"}}]}
    now=datetime.datetime(2026,12,1,tzinfo=datetime.timezone.utc)
    result,pairs=duplicate_review({"keep":fixture,"copy":fixture,"referenced":fixture,"different":{**fixture,"sha256":"c"*64}},owners,{"referenced":{"platform_outputs"}},now)
    assert result["proposed_batch_count"]==1 and pairs[0]["trash_file_id"]=="copy" and pairs[0]["retain_file_id"]=="keep"
    assert result["by_reason"]["no_active_catalogued_exact_copy"]==[1,7]
    assert not duplicate_review({"keep":fixture,"copy":{**fixture,"shared":True}},owners,{},now)[1]
    print("drive protection fixtures passed")
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        else:main()
    except Exception as exc:
        reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]{1,100}",str(exc)) else "unverified"
        emit("ERROR",{"category":type(exc).__name__,"stage":STAGE,"reason":reason})
        raise SystemExit(1)
