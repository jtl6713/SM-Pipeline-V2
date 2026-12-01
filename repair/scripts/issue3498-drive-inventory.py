"""Read-only physical Drive census. No trash, move, download or provider mutation."""
import collections,json,re,sys,time,uuid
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
        params={"select":"id,google_drive_file_id,file_size_bytes,active,do_not_use,metadata","order":"id.asc","limit":"200"}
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
    buckets=collections.defaultdict(lambda:[0,0]);seen=set();tokens=set();token=None;deadline=time.monotonic()+180
    for _ in range(150):
        if time.monotonic()>deadline or len(seen)>=100000:break
        p={"q":"'"+folder_id+"' in parents and trashed = false","pageSize":"1000","fields":"nextPageToken,incompleteSearch,files(id,mimeType,size,md5Checksum,modifiedTime,parents,trashed)","supportsAllDrives":"true","includeItemsFromAllDrives":"true"}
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
            matches=rows.get(fid,[]);reason=classify(f,matches,label);bucket=buckets[reason];bucket[0]+=1;bucket[1]+=n
            if any(variant(x) for x in matches):out["catalog_variant_files_seen"]+=1
            if valid and any(type(x.get("file_size_bytes")) is int and x["file_size_bytes"]!=n for x in matches):out["catalog_size_mismatch"]+=1
        token=d.get("nextPageToken")
        if not token:out["status"]="complete_direct_children";break
        if not isinstance(token,str) or token in tokens:out["reason"]="invalid_page_token";break
        tokens.add(token)
    out["by_protection"]=dict(buckets)
    return out,seen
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
        all_seen=set();summaries=[]
        for label,fid in FOLDERS.items():
            stage("folder_"+label)
            summary,seen=folder(drive,fid,label,rows)
            if all_seen & seen:raise RuntimeError("cross_folder_duplicate_identity")
            all_seen.update(seen);summaries.append(summary);emit("FOLDER",summary)
    variants={k for k,v in rows.items() if any(variant(x) for x in v)}
    complete=all(x["status"]=="complete_direct_children" for x in summaries)
    emit("PASS" if complete else "PARTIAL",{"read_only":True,"catalog_rows":count,"catalog_variant_ids":len(variants),"catalog_variant_ids_in_scoped_folders":len(variants&all_seen),"catalog_variant_ids_outside_or_unverified":len(variants-all_seen),"scope":"three_verified_direct_folders_not_recursive","snapshot_atomic":False,"objects":sum(x["objects"] for x in summaries),"actual_bytes":sum(x["bytes"] for x in summaries),"deleted":0,"deletion_authority":False})
    if not complete:raise RuntimeError("inventory_incomplete")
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
    print("drive protection fixtures passed")
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        else:main()
    except Exception as exc:
        reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]{1,100}",str(exc)) else "unverified"
        emit("ERROR",{"category":type(exc).__name__,"stage":STAGE,"reason":reason})
        raise SystemExit(1)
