"""C2600 only: source-bound crop receipt diagnosis. Read-only bounded protected
runtime; no producer admission, uploads, asset changes, render, approval, or publish.
Three exact canonical GETs, at most 44 rows, <=256 KiB decoded. Only ambiguous crop
groups need public geometry GETs; deduplicated URLs, <=20 calls / <=48 MiB total.
"""
import hashlib, io, json, os, re, sys
from pathlib import Path
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
REQUEST="ed9c0582-acbf-45d3-8677-3240f2d8a1d4"
RID="recKaT7FSvWzttM5j"
PARENT="11db4475-17b4-4333-8e9a-4578de902a9f"
PROFILE="63c2e81b-0cd1-423d-a033-11366e69bdee"
JOB="spj-67bc561bef3d"
IDS={"fa5c8038-d989-476a-9143-27071fba01c2":13484,"53f50053-014d-4778-b16f-9bb8704b523c":13485}
PINS=json.loads(r'''[["2c1c61ee92a1451bbd","rec3lB0T57JBJf4rz","1i3uefJVnP9TI1g_t_gRdZ7YVw3wmMjgG","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-2c1c61ee92a1451bbd-4x5-1i3uefJVnP9TI1g_t_gRdZ7YVw3wmMjgG.jpg"],["6522e16d05394903a2","recDfklM128RqeyCc","1OisQnPuL-t1lT5ripVh5paukd876oIBQ","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-6522e16d05394903a2-4x5-1OisQnPuL-t1lT5ripVh5paukd876oIBQ.jpg"],["1131635ca0b54e459a","recA350cRtbDisx56","1tC4m-_QA13-kwWoABtmefc59mUgFnLXy","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-1131635ca0b54e459a-4x5-1tC4m-_QA13-kwWoABtmefc59mUgFnLXy.jpg"],["384f19482deb41f393","recMpqSEeAQx7qWEx","1zGFWYWGsk28xjDPvOevsbjrQ9yYgk475","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-384f19482deb41f393-4x5-1zGFWYWGsk28xjDPvOevsbjrQ9yYgk475.jpg"],["af3cf1480abc440e94","reczvj9tkZkFIMhLA","10iF6Y4TmBcNMS1hN3RSBJKuK4CewYbvN","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-af3cf1480abc440e94-4x5-10iF6Y4TmBcNMS1hN3RSBJKuK4CewYbvN.jpg"],["c982854ac9db46da8b","recrDFEwScJmTNiBA","153jx6IvDDWaFUtPPOL6Au8XyZzPp84-Q","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-c982854ac9db46da8b-4x5-153jx6IvDDWaFUtPPOL6Au8XyZzPp84-Q.jpg"],["ca909913e05f4c6789","rect0cYG3ZrSR8WCX","1d_xte6UfLTcflhr6m38UpWH8hLLBY0b4","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-ca909913e05f4c6789-4x5-1d_xte6UfLTcflhr6m38UpWH8hLLBY0b4.jpg"],["bf658829731d4267a1","recnifb34j0QDldpj","1t2TTU7PuT6h02eMeTHDlCejKmvEZ59Wr","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-bf658829731d4267a1-4x5-1t2TTU7PuT6h02eMeTHDlCejKmvEZ59Wr.jpg"],["f7692fd0602748c0ad","recCfYueR0YwuWVye","1p4T48MQNPVcN709TCwXULxT67X2967Yz","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-f7692fd0602748c0ad-4x5-1p4T48MQNPVcN709TCwXULxT67X2967Yz.jpg"],["781c2666247346cf99","recooC4DkgAZYHrmd","1MuiPQ9FN1b15QZqa1h38x3eGvliBNren","https://media.chicagoshining.com/studio/previews/item4/recKaT7FSvWzttM5j/ITEM4-VARIANT-fill-crop-v2-recKaT7FSvWzttM5j-781c2666247346cf99-4x5-1MuiPQ9FN1b15QZqa1h38x3eGvliBNren.jpg"]]''')
MAX_DB=256*1024
MAX_CDN=48*1024*1024
MAX_CDN_CALLS=20
PREFIX="https://media.chicagoshining.com/studio/previews/item4/"+RID+"/"
CROP_FIELDS=("production_request_record_id","source_asset_id","source_media_asset_id","source_drive_file_id","aspect_ratio","media_asset_record_id","drive_file_id","preview_url","width","height","transfer_id","preview_r2_key","preview_artifact_lifecycle_v1","target_production_request_output_ids")
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def clip_tuple(c):
    return [c.get(k) for k in ("source_asset_id","media_asset_record_id","google_drive_file_id","url")]
def safe_url(url):
    return isinstance(url,str) and url.startswith(PREFIX) and re.fullmatch(r"[A-Za-z0-9_-]+\.jpg",url[len(PREFIX):]) is not None
def verify(r,outs):
    j=r.get("production_job") or {}
    need(r["id"]==REQUEST and r["airtable_record_id"]==RID and r["promoted_content_item_id"]==PARENT
         and r["request_status"]=="Promoted" and r["variant_status"]=="Ready" and j.get("job_id")==JOB
         and j.get("step")=="escalated" and j.get("error")=="Native gallery crop identity ambiguous"
         and not j.get("lease_token") and not j.get("paused"),"request_scope_changed")
    need(len(outs)==2 and {o["id"] for o in outs}==set(IDS),"output_scope_changed")
    for o in outs:
        need(o["output_number"]==IDS[o["id"]] and o["content_item_id"]==PARENT and o["content_profile_id"]==PROFILE
             and o["output_status"]=="In Production" and o["review_status"]=="Pending Review"
             and o["render_status"]=="Native Photo Route" and o["do_not_publish"] is False
             and o["auto_publish_enabled"] is False and not any(o.get(k) for k in ("production_approved_at","published_at","remotion_job_id","studio_scheduled_at","final_file_url","studio_preview_url"))
             and o["authority"]=="studio_owner_uploaded_exact_source" and o["request_record"]==RID
             and [clip_tuple(c) for c in o["clips"]]==PINS,"output_revision_changed")
def groups(rows):
    result={p[0]:[] for p in PINS}
    for c in rows:
        need(c.get("source_asset_id") in result and c.get("production_request_record_id")==RID
             and c.get("aspect_ratio")=="4:5" and safe_url(c.get("preview_url")),"receipt_scope_changed")
        result[c["source_asset_id"]].append(c)
    return result
def selftest():
    assert len(PINS)==10 and len({p[0] for p in PINS})==10 and all(safe_url(p[3]) for p in PINS)
    base={"production_request_record_id":RID,"source_asset_id":PINS[0][0],"aspect_ratio":"4:5","preview_url":PINS[0][3]}
    assert len(groups([base,base])[PINS[0][0]])==2
    for bad in (dict(base,production_request_record_id="other"),dict(base,preview_url=PREFIX+"../bad.jpg"),dict(base,aspect_ratio="9:16"),dict(base,source_asset_id="other")):
        try: groups([bad])
        except RuntimeError: pass
        else: raise AssertionError("invalid receipt accepted")
    assert MAX_DB==256*1024 and MAX_CDN_CALLS==20
    print("C2600_CROP_SELFTEST=PASS")
def main():
    import requests
    from dotenv import dotenv_values
    from PIL import Image
    os.environ["PORT"]="3350" # isolated diagnostic child only
    sys.path.insert(0,str(ROOT))
    from studio_produce import native_gallery as ng
    env=dotenv_values(ROOT/".env")
    need(str(env.get("SUPABASE_URL") or "").strip().rstrip("/")==PROJECT,"canonical_authority_changed")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    need(bool(key),"canonical_credential_missing")
    s=requests.Session();s.trust_env=False
    h={"apikey":key,"Authorization":"Bearer "+key,"Accept":"application/json"}
    used=0;db_calls=0;rows_read=0;cdn_calls=0;cdn_bytes=0
    def read(table,params,max_rows):
        nonlocal used,db_calls,rows_read
        need(db_calls<3,"db_call_budget")
        db_calls+=1
        with s.get(PROJECT+"/rest/v1/"+table,params={**params,"limit":max_rows+1},headers=h,timeout=(5,20),stream=True,allow_redirects=False) as res:
            need(res.status_code==200,"canonical_http_"+str(res.status_code))
            raw=bytearray()
            for b in res.iter_content(16384):
                need(used+len(raw)+len(b)<=MAX_DB,"db_byte_budget")
                raw.extend(b)
        used+=len(raw)
        values=json.loads(raw)
        need(isinstance(values,list) and len(values)<=max_rows,"db_row_budget")
        rows_read+=len(values)
        return values
    r=read("production_requests",{"id":"eq."+REQUEST,"select":"id,airtable_record_id,promoted_content_item_id,request_status,variant_status,production_job,master_assets"},1)
    need(len(r)==1,"request_missing")
    outs=read("platform_outputs",{"id":"in.("+",".join(IDS)+")","select":"id,output_number,content_item_id,content_profile_id,output_status,review_status,render_status,do_not_publish,auto_publish_enabled,production_approved_at,published_at,remotion_job_id,studio_scheduled_at,final_file_url,studio_preview_url,authority:selected_assets->>authority,request_record:selected_assets->>production_request_record_id,destination:selected_assets->>production_request_output_record_id,clips:selected_assets->selected_clips"},2)
    verify(r[0],outs)
    master={str(x["id"]):x for x in r[0]["master_assets"] if isinstance(x,dict) and x.get("id")}
    sel=",".join(k+":payload->"+k for k in CROP_FIELDS)
    receipts=read("studio_media_transfer_queue",{"payload->>production_request_record_id":"eq."+RID,"payload->>aspect_ratio":"eq.4:5","status":"eq.Ready","payload->>source_asset_id":"in.("+",".join(p[0] for p in PINS)+")","select":sel},40)
    grouped=groups(receipts);cache={}
    def geometry(c):
        nonlocal cdn_calls,cdn_bytes
        url=c.get("preview_url")
        need(safe_url(url),"cdn_url_scope")
        if url in cache:return cache[url]["ok"]
        need(cdn_calls<MAX_CDN_CALLS,"cdn_call_budget")
        cdn_calls+=1
        data=bytearray()
        with s.get(url,headers={"Accept":"image/jpeg"},stream=True,timeout=(5,15),allow_redirects=False) as res:
            if res.status_code!=200 or res.headers.get("Content-Type","").split(";")[0].lower()!="image/jpeg":
                cache[url]={"ok":False,"reason":"http_or_type"};return False
            for b in res.iter_content(65536):
                need(cdn_bytes+len(b)<=MAX_CDN,"cdn_total_budget")
                cdn_bytes+=len(b)
                if len(data)+len(b)>8*1024*1024:
                    cache[url]={"ok":False,"reason":"installed_8MiB_bound"};return False
                data.extend(b)
        try:
            with Image.open(io.BytesIO(data)) as img:
                w,he=img.size;ok=img.format=="JPEG" and w*1350==he*1080 and w>=1080 and he>=1350
                need(w*he<=84_000_000,"geometry_pixel_budget")
                img.verify()
            cache[url]={"ok":ok,"width":w,"height":he,"sha256":hashlib.sha256(data).hexdigest(),"bytes":len(data)}
        except (OSError,ValueError):
            cache[url]={"ok":False,"reason":"decode"}
        return cache[url]["ok"]
    ng._crop_preview_geometry_ok=geometry
    summary=[]
    for n,p in enumerate(PINS,1):
        sid,media,drive,url=p
        cs=grouped[sid]
        need(sid in master,"master_identity_missing")
        exact=[c for c in cs if c.get("drive_file_id")==drive and c.get("preview_url")==url
               and (c.get("media_asset_record_id")==media or ng._source_bound_crop(c,outs[0]["clips"][n-1],master[sid]))]
        decisions=[]
        for o in outs:
            try:
                chosen=ng._select_crop_receipt(cs,clip=o["clips"][n-1],request_id=RID,master=master[sid],destination=o.get("destination"))
                decisions.append({"output":o["output_number"],"selected":True,"exact":chosen in exact,"destination_grant":o.get("destination") in (chosen.get("target_production_request_output_ids") or [])})
            except RuntimeError as exc:
                if str(exc) not in ("Native gallery crop receipts unavailable","Native gallery crop identity ambiguous"):raise
                decisions.append({"output":o["output_number"],"selected":False,"reason":str(exc)})
        # Receipt differences are field names only, no raw payloads or URLs.
        differences=[k for k in CROP_FIELDS if len({json.dumps(c.get(k),sort_keys=True,separators=(",",":")) for c in exact})>1]
        summary.append({"order":n,"ready_receipts":len(cs),"exact_receipts":len(exact),
                        "distinct_urls":len({c.get("preview_url") for c in cs}),"distinct_exact_differences":differences,
                        "geometry":[cache[c["preview_url"]] for c in cs if c["preview_url"] in cache],
                        "decisions":decisions})
    print("C2600_CROP_PROOF="+json.dumps({"outputs":[13484,13485],"sources":summary,"db_calls":db_calls,"db_rows":rows_read,"db_bytes":used,"provider_gets":cdn_calls,"provider_bytes":cdn_bytes,"production_writes":0,"media_writes":0},separators=(",",":")),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc)
            print("C2600_CROP_STOP="+(reason if re.fullmatch(r"[A-Za-z_0-9]{1,80}",reason) else type(exc).__name__),flush=True)
            sys.exit(1)
