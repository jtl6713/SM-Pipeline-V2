"""Read-only exact original Meta gallery proof for ten existing-link #3096 outputs.
No canonical, storage, scheduling or provider writes. Original approval is not reissued.
"""
import argparse,importlib.util,io,json,os,re,sys
from pathlib import Path
from urllib.parse import urlencode,urlparse

TARGETS=[
  {
    "output": 10639,
    "record_id": "recxz5zGmFMWetpjr",
    "platform": "Facebook",
    "profile_id": "recpNlNn6U6eq0M9r",
    "approval": "2026-11-17T18:40:42.208Z"
  },
  {
    "output": 10647,
    "record_id": "recNixDs4bjGSNZ0J",
    "platform": "Instagram",
    "profile_id": "recpNlNn6U6eq0M9r",
    "approval": "2026-11-17T18:39:02.921Z"
  },
  {
    "output": 10653,
    "record_id": "recXMUftZGz6ezxEA",
    "platform": "Instagram",
    "profile_id": "recpNlNn6U6eq0M9r",
    "approval": "2026-11-17T18:38:35.062Z"
  },
  {
    "output": 10684,
    "record_id": "rec88vr9c02XjmpGC",
    "platform": "Instagram",
    "profile_id": "recpNlNn6U6eq0M9r",
    "approval": "2026-11-17T18:36:32.404Z"
  },
  {
    "output": 10688,
    "record_id": "recaaYHCmA1O4Ry8O",
    "platform": "Instagram",
    "profile_id": "recpNlNn6U6eq0M9r",
    "approval": "2026-11-17T03:34:15.082Z"
  },
  {
    "output": 10689,
    "record_id": "recfhnQV9erUEny3F",
    "platform": "Instagram",
    "profile_id": "recpNlNn6U6eq0M9r",
    "approval": "2026-11-17T18:39:23.679Z"
  },
  {
    "output": 10711,
    "record_id": "rec2ckV8CFnyqu0l6",
    "platform": "Instagram",
    "profile_id": "recF7UAn0LkMZZrWZ",
    "approval": "2026-11-17T05:51:36.243Z"
  },
  {
    "output": 10751,
    "record_id": "recME94AK5AVnJnMr",
    "platform": "Instagram",
    "profile_id": "recF7UAn0LkMZZrWZ",
    "approval": "2026-11-17T05:51:47.691Z"
  },
  {
    "output": 10752,
    "record_id": "recPiC0aQouhK6F7R",
    "platform": "Instagram",
    "profile_id": "recF7UAn0LkMZZrWZ",
    "approval": "2026-11-17T05:51:50.235Z"
  },
  {
    "output": 10823,
    "record_id": "recGzq4VF8IeL1tC8",
    "platform": "Instagram",
    "profile_id": "recF7UAn0LkMZZrWZ",
    "approval": "2026-11-21T14:30:46.569Z"
  }
]
SCOPE={10639,10647,10653,10684,10688,10689,10711,10751,10752,10823}

def require(ok,reason):
    if not ok: raise ValueError(reason)

def clip_identity(c):
    return (c.get("url") or c.get("src"),c.get("googleDriveFileId") or c.get("google_drive_file_id"),c.get("mediaAssetRecordId") or c.get("media_asset_record_id"),c.get("order"))

def ordered(r):
    clips=(r.get("selected_assets") or {}).get("selected_clips")
    rendered=r.get("render_clip_list")
    n=r.get("selected_clip_count")
    require(isinstance(n,int) and 2<=n<=10 and isinstance(clips,list) and isinstance(rendered,list) and len(clips)==len(rendered)==n,"original_count_unverified")
    require(r.get("image_count") in (None,n),"existing_count_conflict")
    seen=set()
    for i,(c,v) in enumerate(zip(clips,rendered),1):
        url,fid,family,index=clip_identity(c)
        require(clip_identity(v)==(url,fid,family,i) and index==i and all(isinstance(x,str) and x for x in (url,fid,family)) and url not in seen,"original_order_or_identity_unverified")
        u=urlparse(url)
        require(u.scheme=="https" and u.netloc=="media.chicagoshining.com" and not u.query and not u.fragment,"exact_public_media_required")
        if c.get("lettered") is True:
            require(u.path==f"/studio/previews/lettered/{r['airtable_record_id']}/{i-1}.jpg","lettered_path_identity_unverified")
        else:
            require(u.path.startswith("/studio/previews/item4/") or u.path.startswith("/studio/previews/lettered/"),"original_variant_path_unverified")
        seen.add(url)
    return clips

def selftest():
    assert len(SCOPE)==10 and {t['output'] for t in TARGETS}==SCOPE
    c={"url":"https://media.chicagoshining.com/studio/previews/lettered/rec12345678901234/0.jpg","google_drive_file_id":"drive1","media_asset_record_id":"family1","order":1,"lettered":True}
    d={**c,"url":c["url"].replace("/0.jpg","/1.jpg"),"order":2,"google_drive_file_id":"drive2","media_asset_record_id":"family2"}
    r={"airtable_record_id":"rec12345678901234","selected_assets":{"selected_clips":[c,d]},"render_clip_list":[dict(c),dict(d)],"selected_clip_count":2,"image_count":None}
    assert ordered(r)==[c,d]
    for changed in [{**r,"image_count":3},{**r,"render_clip_list":[d,c]},{**r,"render_clip_list":[c,c]},{**r,"selected_clip_count":3}]:
        try:ordered(changed)
        except ValueError:pass
        else:raise AssertionError("unsafe_manifest_accepted")
    assert matched({"nested":[{"record":"rec12345678901234"}]},"rec12345678901234")
    assert not matched({"nested":[{"record":"other"}]},"rec12345678901234")
    print("ISSUE3096_TEN_NATIVE_PROOF_SELFTEST=PASS")

def inspect(q,g,t):
    from PIL import Image
    r=q.one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
    p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
    require(r["output_number"]==t["output"] and p["airtable_record_id"]==t["profile_id"] and r["platform"]==t["platform"],"frozen_identity_changed")
    require(r["platform_output_type"]=={"Instagram":"Instagram Carousel","Facebook":"Facebook Photo Set"}[t["platform"]] and r["render_status"]=="Native Photo Route" and r["review_status"]=="Approved" and r["output_status"]=="Approved for Publishing","original_approval_or_type_unverified")
    require(r.get("auto_publish_enabled") is True and r.get("publish_retry_eligible") is False and r.get("do_not_publish") is False and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","publish_hold_reason")),"protected_output")
    b=r.get("error_messages") or {}
    approved=b.get("Review_Decision_At") or (b.get("SM_Factory_Supabase_Approval_Receipt") or {}).get("approved_at")
    require(approved==t["approval"] and q.stamp(approved)<=q.stamp(r["scheduled_post_date"])<q.stamp(q.qualification_clock()),"original_approval_time_unverified")
    require(r.get("publish_status")=="Ready to Schedule" and not any(b.get(k) for k in ("Platform_Post_ID","Platform_Media_ID","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","FB_Photo_ID","FB_Post_ID","Publish_Locked_By","Publish_Locked_At")),"known_provider_or_active_operation")
    require(not any(v not in (None,False,"","null","{}","[]",{},[]) for k,v in b.items() if k.endswith("Response_JSON")),"saved_provider_response")
    require(r.get("platform_publish_response") in (None,False,"","null","{}","[]",{},[]) and r.get("platform_publish_response_text") in (None,"","null","{}","[]"),"saved_provider_response")
    require(not b.get(q.KEY) and not b.get("Studio_3096_Historical_MAE_Receipt"),"already_qualified_or_reserved")
    def links():
        return q.request("carousel_slides?"+urlencode({"fields->PO_Output_ID":"cs."+json.dumps([r["output_number"]]),"select":"airtable_record_id,deleted_from_carousel","limit":"20"}))+q.request("carousel_slides?"+urlencode({"fields->Platform Output":"cs."+json.dumps([t["record_id"]]),"select":"airtable_record_id,deleted_from_carousel","limit":"20"}))
    original_links=links()
    require(len(original_links)==2*r["selected_clip_count"] and len({x["airtable_record_id"] for x in original_links})==r["selected_clip_count"] and all(x["deleted_from_carousel"] is False for x in original_links),"existing_slide_identity_changed")
    request_id=(r.get("selected_assets") or {}).get("production_request_record_id")
    require((r.get("selected_assets") or {}).get("authority")=="studio_owner_uploaded_exact_source","original_source_authority_unverified")
    pr=q.one("production_requests",{"airtable_record_id":"eq."+str(request_id)},"id,airtable_record_id,created_at,variant_status,promoted_content_item_id")
    require(pr["promoted_content_item_id"]==r["content_item_id"] and pr["variant_status"]=="Ready" and q.stamp(pr["created_at"])<=q.stamp(approved),"original_request_unverified")
    link=q.one("production_request_outputs",{"production_request_id":"eq."+pr["id"],"platform_output_id":"eq."+r["id"]},"id,aspect_ratio,created_at")
    require(link["aspect_ratio"]=="4:5" and q.stamp(link["created_at"])<=q.stamp(approved),"original_request_output_unverified")
    clips=ordered(r);sources=[]
    try:
        gallery_hashes=q.gallery(r,g,p["airtable_record_id"])
    except ValueError as exc:
        if t["output"]!=10711 or str(exc)!="gallery_geometry_invalid":
            raise
        measurements=[]
        for i,c in enumerate(clips,1):
            data=q.cdn(clip_identity(c)[0])
            with Image.open(io.BytesIO(data)) as im:
                im.load()
                measurements.append({"order":i,"width":im.width,"height":im.height,"format":im.format,"sha256":q.sha(data)})
        return {"verified":False,"reason":"gallery_geometry_invalid","geometry_diagnostic":measurements,"publication_admission":False}

    require(r.get("aspect_ratio") is None and (r.get("selected_assets") or {}).get("aspect_ratio")=="4:5","original_ratio_lineage_changed")
    for i,c in enumerate(clips,1):
        url,fid,family,_=clip_identity(c)
        a=q.one("media_assets",{"airtable_record_id":"eq."+family},"airtable_record_id,active,do_not_use,google_drive_file_id,metadata")
        require(q.owned_asset(a,p["airtable_record_id"]),"source_rights_unverified")
        if a.get("google_drive_file_id")!=fid:
            variant=q.one("media_assets",{"google_drive_file_id":"eq."+fid},"airtable_record_id,active,do_not_use,google_drive_file_id,metadata")
            source=c.get("source_asset_id")
            transfer=(variant.get("metadata") or {}).get("studio_transfer_id","")
            require(q.original_variant(c,variant,p["airtable_record_id"]),"owned_4x5_variant_lineage_unverified")
        q.owner(g,fid,approved)
        data=q.cdn(url)
        with Image.open(io.BytesIO(data)) as im:
            require(im.format=="JPEG","native_jpeg_required");im.verify()
        with Image.open(io.BytesIO(data)) as im:
            im.load();require(im.size==(1080,1350),"native_4x5_geometry_unverified")
        raw,mime=g.download_file(fid,timeout=90)
        require(str(mime).startswith("image/") and 128<len(raw)<=128*1024*1024,"owned_drive_image_unverified")
        require(q.sha(data)==gallery_hashes[i-1],"gallery_bytes_changed_during_read")
        same=q.sha(raw)==q.sha(data)
        sources.append({"order":i,"family":family,"drive_id":fid,"public_url":url,"public_sha256":q.sha(data),"drive_sha256":q.sha(raw),"drive_public_identical":same,"lettered":c.get("lettered") is True})
    latest=q.one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
    require(all(latest.get(k)==r.get(k) for k in q.CAS) and sorted(links(),key=lambda x:x["airtable_record_id"])==sorted(original_links,key=lambda x:x["airtable_record_id"]),"canonical_revision_changed")
    return {"updated_at":r["updated_at"],"original_approval":approved,"selected_count":len(clips),"sources":sources,"retry_disabled":r.get("publish_retry_eligible") is False,"youtube_stage":r.get("youtube_stage"),"canonical_revision_unchanged":True,"source_geometry_verified":True,"all_drive_public_bytes_identical":all(s["drive_public_identical"] for s in sources),"publication_admission":False}

def matched(value,rid):
    if isinstance(value,str):return rid in value
    if isinstance(value,dict):return any(matched(v,rid) for v in value.values())
    if isinstance(value,list):return any(matched(v,rid) for v in value)
    return False

def local_history(root):
    paths=sorted(root.glob("*/service/data/*jobs*.json"))
    require(len(paths)<=64,"jobstore_file_budget")
    jobs=[]
    for path in paths:
        require(path.stat().st_size<=32*1024*1024,"jobstore_size_budget")
        data=json.loads(path.read_text(encoding="utf-8-sig"))
        require(isinstance(data,list),"jobstore_shape_unverified")
        jobs.extend(data)
        require(len(jobs)<=100000,"jobstore_row_budget")
    return len(paths),jobs

def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    spec=importlib.util.spec_from_file_location("qualification",a.qualifier)
    q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    original_read=q.request
    def get_only(path,body=None):
        require(body is None,"read_only_probe")
        return original_read(path)
    q.request=get_only
    require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT,"wrong_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")==h.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    targets=TARGETS
    require(len(targets)==10 and {t["output"] for t in targets}==SCOPE,"fixed_scope_changed")
    outcomes=[];g=GoogleDriveClient()
    stores,jobs=local_history(Path.cwd()/"Services")
    with resource_slot("recovery_media_stage",key="issue3096-meta-original-proof",limit=1,wait_seconds=0):
        for t in targets:
            result={"output":t["output"],"record_id":t["record_id"],"verified":False}
            try:
                require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                detail=inspect(q,g,t)
                result.update(detail)
                result["verified"]=detail.get("verified",True)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[a-z_0-9]+",str(e)) else type(e).__name__
            result["local_jobstores_read"]=stores
            result["local_matching_jobs"]=sum(matched(j,t["record_id"]) for j in jobs)
            result["local_history_absence_is_negative_proof"]=False
            outcomes.append(result)
    print("ISSUE3096_TEN_NATIVE_PROOF="+json.dumps({"outcomes":outcomes,"canonical_writes":0,"provider_writes":0,"schedule_writes":0,"storage_writes":0},separators=(",",":")),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--manifest");p.add_argument("--qualifier");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
