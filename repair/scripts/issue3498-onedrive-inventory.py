"""Scoped, read-only discovery of OneDrive references and pipeline sync roots."""
import collections,hashlib,json,os,re,stat,sys,time,uuid
from pathlib import Path
from urllib.parse import urlsplit,unquote
CANONICAL="https://vkwvscgisqsbuwagdvtb.supabase.co"
FIELDS={
 "platform_outputs":"thumbnail_url,final_file_url,publish_asset_url,studio_preview_url,selected_assets,remotion_props,render_clip_list,creative_render_manifest,platform_publish_response,render_heal_fields,selected_assets_text,creative_render_manifest_text,insights_metrics,error_messages",
 "production_requests":"master_assets,output_plan,variant_manifest,production_job,publish_status",
 "carousel_slides":"voiceover,creative_directives,fields",
 "idea_candidates":"payload",
 "media_assets":"google_drive_url,metadata",
 "content_items":"thumbnail_url,extras",
 "studio_media_transfer_queue":"payload",
}
URL=re.compile(r'https?://[^\s"<>\\]+',re.I)
def emit(kind,row):print("ONEDRIVE3498_"+kind+"="+json.dumps(row,separators=(",",":")),flush=True)
def refs(value):
    result=set();stack=[(value,0)]
    while stack:
        x,depth=stack.pop()
        if depth>64:raise ValueError("reference_depth")
        if isinstance(x,dict):stack.extend((v,depth+1) for v in x.values())
        elif isinstance(x,list):stack.extend((v,depth+1) for v in x)
        elif isinstance(x,str):
            for raw in (x,unquote(x)):
                for match in URL.finditer(raw):
                    try:
                        u=urlsplit(match.group(0));host=(u.hostname or "").lower()
                        if u.scheme=="https" and not u.username and not u.password and (host in ("1drv.ms","onedrive.live.com") or host.endswith(".sharepoint.com")):
                            result.add(hashlib.sha256(match.group(0).encode()).hexdigest())
                    except ValueError:continue
            if x.strip().startswith(("{","[")):
                try:y=json.loads(x)
                except (ValueError,RecursionError):continue
                if isinstance(y,(list,dict)):stack.append((y,depth+1))
    return result
def collect(db):
    seen=set();tables={};deadline=time.monotonic()+75;total=0
    for table,fields in FIELDS.items():
        state={"rows":0,"rows_with_refs":0,"distinct_url_hashes":0,"complete":False}
        tables[table]=state;hits=set();last=None
        while time.monotonic()<deadline and total<100000:
            p={"select":"id,"+fields,"order":"id.asc","limit":"200"}
            if last:p["id"]="gt."+last
            res=db.get(CANONICAL+"/rest/v1/"+table,params=p,timeout=12,allow_redirects=False)
            if res.status_code!=200:state["reason"]="http_"+str(res.status_code);break
            rows=res.json()
            if not isinstance(rows,list) or len(rows)>200:raise ValueError("invalid_page")
            if not rows:state["complete"]=True;break
            for row in rows:
                current=str(uuid.UUID(row["id"]))
                if last and current<=last:raise ValueError("invalid_order")
                last=current;total+=1;state["rows"]+=1
                found=refs(row)
                if found:state["rows_with_refs"]+=1;hits.update(found);seen.update(found)
        state["distinct_url_hashes"]=len(hits)
    return {"tables":tables,"distinct_url_hashes":len(seen),"complete":all(x["complete"] for x in tables.values()),"physical_provider_inventory_verified":False,"deletion_authority":False}
def reparse(p):
    s=p.lstat()
    return stat.S_ISLNK(s.st_mode) or bool(getattr(s,"st_file_attributes",0)&0x400)
def discover_sync_roots(env):
    # Never traverse the whole personal OneDrive. Only test known project
    # folder names under configured OneDrive sync roots. No hydration or reads.
    out={"configured_root_count":0,"project_roots_found":0,"reparse_or_unavailable":0,"scope":"exact_pipeline_folder_discovery_only","physical_inventory_verified":False}
    roots=set()
    for name in ("OneDrive","OneDriveConsumer","OneDriveCommercial"):
        if env.get(name):roots.add(os.path.normcase(os.path.abspath(env[name])))
    out["configured_root_count"]=len(roots);projects=set()
    for root in roots:
        for suffix in ("ChicagoShining Pipeline","Content Creation/ChicagoShining Pipeline"):
            candidate=Path(root)/suffix
            try:
                if candidate.exists() and candidate.is_dir():
                    if any(reparse(p) for p in (candidate,*candidate.parents)):
                        out["reparse_or_unavailable"]+=1;continue
                    projects.add(os.path.normcase(str(candidate)))
            except OSError:out["reparse_or_unavailable"]+=1
    out["project_roots_found"]=len(projects)
    return out
def self_test():
    assert len(refs({"x":["https://1drv.ms/u/s!test","https://onedrive.live.com/?id=x","https://tenant.sharepoint.com/sites/a","https://evil.invalid/onedrive.live.com"]}))==3
    assert not refs("https://onedrive.live.com.evil.invalid/x")
    assert len(refs({"x":"https%3A%2F%2F1drv.ms%2Fu%2Fs"}))==1
    assert discover_sync_roots({})["configured_root_count"]==0
    print("OneDrive reference and scope fixtures passed")
def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(Path.cwd()/"Services"/"pipeline-runner"/"service"/".env")
    if str(env.get("SUPABASE_URL") or "").rstrip("/")!=CANONICAL:raise RuntimeError("wrong_project")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not key:raise RuntimeError("missing_catalog_auth")
    emit("SYNC_ROOT_DISCOVERY",discover_sync_roots(os.environ))
    with requests.Session() as db:
        db.trust_env=False;db.headers.update({"apikey":key,"Authorization":"Bearer "+key})
        result=collect(db)
    emit("REFERENCE_CENSUS",result)
    if not result["complete"]:raise RuntimeError("reference_scan_incomplete")
    emit("PASS",{"read_only":True,"provider_mutations":0,"physical_inventory_verified":False,"deletion_authority":False})
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        else:main()
    except Exception as e:
        emit("ERROR",{"category":type(e).__name__})
        raise SystemExit(1)
