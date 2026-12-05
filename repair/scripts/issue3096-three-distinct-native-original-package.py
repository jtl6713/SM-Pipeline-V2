"""Read-only exact original Meta gallery proof for three disjoint #3096 outputs.
No canonical, storage, scheduling or provider writes. Original approval is not reissued.
"""
import argparse,importlib.util,io,json,os,re,sys
from pathlib import Path
from urllib.parse import urlencode,urlparse

TARGETS=[
    {
        "output": 10890,
        "record_id": "rec9AF6BoVoPvhjbS",
        "platform": "Facebook",
        "profile_id": "recgtK8Z7eNADNtVy",
        "approval": "2026-11-21T16:00:28.672Z",
        "request_id": "rec8JA6CPgUMS0xKS",
        "factory_approval": "2026-11-21T14:50:57.293Z",
        "factory_request": "35b66c92-cec4-4485-90d2-658994fa207b",
        "scheduled": False,
        "missing_manifest": True
    },
    {
        "output": 10894,
        "record_id": "rechJwIvt5D2tTySi",
        "platform": "Facebook",
        "profile_id": "recgtK8Z7eNADNtVy",
        "approval": "2026-11-21T16:00:26.968Z",
        "request_id": "recBiDsEj1JVat2pR",
        "factory_approval": "2026-11-21T14:47:21.380Z",
        "factory_request": "49fe7ee3-4b4f-4196-afd0-1eae30c12bc6",
        "scheduled": False,
        "missing_manifest": True
    },
    {
        "output": 10937,
        "record_id": "recjMZzBGXIXyBvFO",
        "platform": "Facebook",
        "profile_id": "recpNlNn6U6eq0M9r",
        "approval": "2026-11-22T02:47:07.663Z",
        "request_id": "rec6QWfIarA0CQGOB",
        "factory_approval": "2026-11-22T02:47:07.663Z",
        "factory_request": "ab37df44-8b8c-4394-aa45-30753bb2e4f6",
        "scheduled": True,
        "missing_manifest": False
    }
]
SCOPE={10890,10894,10937}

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

def recovered_original_order(r,pr):
    # Independently preserved preapproval master/variant records must agree
    # at every position with the exact existing lettered render manifest.
    master=pr.get("master_assets"); variants=(pr.get("variant_manifest") or {}).get("assets"); rendered=r.get("render_clip_list")
    require(r.get("selected_assets") is None and r.get("selected_clip_count")==r.get("image_count")==4 and all(isinstance(v,list) and len(v)==4 for v in (master,variants,rendered)),"original_count_unverified")
    clips=[]
    for i,(m,v,c) in enumerate(zip(master,variants,rendered),1):
        url,fid,family,index=clip_identity(c)
        variant=(v.get("variants") or {}).get("4:5") or {}
        require(index==m.get("order")==v.get("order")==i and m.get("id")==v.get("id") and re.fullmatch(r"[a-f0-9]{18}",str(m.get("id") or "")) is not None and family==m.get("media_asset_record_id")==variant.get("media_asset_record_id") and fid==variant.get("google_drive_file_id") and variant.get("aspect_ratio")=="4:5" and variant.get("width")==1080 and variant.get("height")==1350 and variant.get("preview_status")=="Ready","original_master_variant_mismatch")
        require(c.get("lettered") is True and url==f"https://media.chicagoshining.com/studio/previews/lettered/{r['airtable_record_id']}/{i-1}.jpg","lettered_path_identity_unverified")
        # Local proof projection only; never write inferred selected_assets.
        clips.append({**c,"source_asset_id":m["id"],"source":"studio_platform_variant","aspect_ratio":"4:5"})
    require(len({clip_identity(c)[0] for c in clips})==4,"original_order_or_identity_unverified")
    return clips

def selftest():
    assert len(SCOPE)==3 and {t['output'] for t in TARGETS}==SCOPE
    c={"url":"https://media.chicagoshining.com/studio/previews/lettered/rec12345678901234/0.jpg","google_drive_file_id":"drive1","media_asset_record_id":"family1","order":1,"lettered":True}
    d={**c,"url":c["url"].replace("/0.jpg","/1.jpg"),"order":2,"google_drive_file_id":"drive2","media_asset_record_id":"family2"}
    r={"airtable_record_id":"rec12345678901234","selected_assets":{"selected_clips":[c,d]},"render_clip_list":[dict(c),dict(d)],"selected_clip_count":2,"image_count":None}
    assert ordered(r)==[c,d]
    for changed in [{**r,"image_count":3},{**r,"render_clip_list":[d,c]},{**r,"render_clip_list":[c,c]},{**r,"selected_clip_count":3}]:
        try:ordered(changed)
        except ValueError:pass
        else:raise AssertionError("unsafe_manifest_accepted")
    four=[{**c,"url":c["url"].replace("/0.jpg",f"/{i}.jpg"),"order":i+1} for i in range(4)]
    masters=[{"id":f"{i:018x}","order":i+1,"media_asset_record_id":"family1"} for i in range(4)]
    variants=[{**m,"variants":{"4:5":{"google_drive_file_id":"drive1","media_asset_record_id":"family1","aspect_ratio":"4:5","width":1080,"height":1350,"preview_status":"Ready"}}} for m in masters]
    rr={**r,"selected_assets":None,"render_clip_list":four,"selected_clip_count":4,"image_count":4}
    pp={"master_assets":masters,"variant_manifest":{"assets":variants}}
    assert len(recovered_original_order(rr,pp))==4
    for bad in [{**rr,"render_clip_list":list(reversed(four))},{**rr,"selected_assets":{}},{**rr,"image_count":5}]:
        try: recovered_original_order(bad,pp)
        except ValueError: pass
        else: raise AssertionError("unsafe_original_selection_accepted")
    print("ISSUE3096_THREE_DISTINCT_ORIGINAL_PROOF_SELFTEST=PASS")

def inspect(q,g,t):
    from PIL import Image
    r=q.one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
    p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
    require(r["output_number"]==t["output"] and p["airtable_record_id"]==t["profile_id"] and r["platform"]==t["platform"],"frozen_identity_changed")
    require(r["platform_output_type"]=={"Instagram":"Instagram Carousel","Facebook":"Facebook Photo Set"}[t["platform"]] and r["render_status"]=="Native Photo Route" and r["review_status"]=="Approved" and r["output_status"]=="Approved for Publishing","original_approval_or_type_unverified")
    require(r.get("auto_publish_enabled") is True and r.get("do_not_publish") is False and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","publish_hold_reason")),"protected_output")
    b=r.get("error_messages") or {}
    receipt=b.get("SM_Factory_Supabase_Approval_Receipt") or {}
    require(receipt.get("authority")=="supabase" and receipt.get("request_id")==t["factory_request"] and receipt.get("output_number")==t["output"] and receipt.get("output_record_id")==t["record_id"] and receipt.get("profile_record_id")==t["profile_id"] and receipt.get("published") is False and receipt.get("scheduled") is t["scheduled"] and receipt.get("approved_at")==t["factory_approval"],"original_factory_receipt_changed")
    approved=b.get("Review_Decision_At")
    require(approved==t["approval"] and q.stamp(approved)<=q.stamp(r["scheduled_post_date"])<q.stamp(q.qualification_clock()),"original_approval_time_unverified")
    require(r.get("publish_status")=="Ready to Schedule" and not any(b.get(k) for k in ("Platform_Post_ID","Platform_Media_ID","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","FB_Photo_ID","FB_Post_ID","Publish_Locked_By","Publish_Locked_At")),"known_provider_or_active_operation")
    require(not any(v not in (None,False,"","null","{}","[]",{},[]) for k,v in b.items() if k.endswith("Response_JSON")),"saved_provider_response")
    require(r.get("platform_publish_response") in (None,False,"","null","{}","[]",{},[]) and r.get("platform_publish_response_text") in (None,"","null","{}","[]"),"saved_provider_response")
    require(not b.get(q.KEY) and not b.get("Studio_3096_Historical_MAE_Receipt"),"already_qualified_or_reserved")
    def links():
        return q.request("carousel_slides?"+urlencode({"fields->PO_Output_ID":"cs."+json.dumps([r["output_number"]]),"select":"airtable_record_id,deleted_from_carousel","limit":"20"}))+q.request("carousel_slides?"+urlencode({"fields->PO_Output_ID":"cs."+json.dumps([str(r["output_number"])]),"select":"airtable_record_id,deleted_from_carousel","limit":"20"}))+q.request("carousel_slides?"+urlencode({"fields->Platform Output":"cs."+json.dumps([t["record_id"]]),"select":"airtable_record_id,deleted_from_carousel","limit":"20"}))
    require(links()==[] and not b.get("Carousel Slides"),"existing_slide_or_handoff_claim")
    request_id=t["request_id"]
    if t["missing_manifest"]:
        require(r.get("selected_assets") is None,"selected_manifest_changed")
    else:
        require((r.get("selected_assets") or {}).get("authority")=="studio_owner_uploaded_exact_source" and r["selected_assets"].get("production_request_record_id")==request_id,"selected_manifest_changed")
    pr=q.one("production_requests",{"airtable_record_id":"eq."+request_id},"id,airtable_record_id,created_at,updated_at,variant_status,promoted_content_item_id,master_assets,variant_manifest")
    require(pr["promoted_content_item_id"]==r["content_item_id"] and pr["variant_status"]=="Ready" and q.stamp(pr["created_at"])<=q.stamp(pr["updated_at"])<=q.stamp(approved),"original_request_unverified")
    link=q.one("production_request_outputs",{"production_request_id":"eq."+pr["id"],"platform_output_id":"eq."+r["id"]},"id,aspect_ratio,created_at,updated_at")
    require(link["aspect_ratio"]=="4:5" and q.stamp(link["created_at"])<=q.stamp(link["updated_at"])<=q.stamp(approved),"original_request_output_unverified")
    clips=recovered_original_order(r,pr) if t['missing_manifest'] else ordered(r)
    require(len(clips)==4,'exact_original_slides_required')
    sources=[]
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
        same=q.sha(raw)==q.sha(data)
        sources.append({"order":i,"family":family,"drive_id":fid,"public_url":url,"public_sha256":q.sha(data),"drive_sha256":q.sha(raw),"drive_public_identical":same,"lettered":c.get("lettered") is True})
    require(q.one("production_requests",{"airtable_record_id":"eq."+request_id},"id,airtable_record_id,created_at,updated_at,variant_status,promoted_content_item_id,master_assets,variant_manifest")==pr and q.one("production_request_outputs",{"production_request_id":"eq."+pr["id"],"platform_output_id":"eq."+r["id"]},"id,aspect_ratio,created_at,updated_at")==link,"original_request_revision_changed")
    latest=q.one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
    require(all(latest.get(k)==r.get(k) for k in q.CAS) and links()==[],"canonical_revision_changed")
    return {"updated_at":r["updated_at"],"original_approval":approved,"factory_approval":(b.get("SM_Factory_Supabase_Approval_Receipt") or {}).get("approved_at"),"original_request_id":request_id,"selected_count":len(clips),"sources":sources,"retry_disabled":r.get("publish_retry_eligible") is False,"youtube_stage":r.get("youtube_stage"),"canonical_revision_unchanged":True,"source_geometry_verified":True,"all_drive_public_bytes_identical":all(s["drive_public_identical"] for s in sources),"publication_admission":False}

def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    spec=importlib.util.spec_from_file_location("qualification",a.qualifier)
    q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT,"wrong_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")==h.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    targets=TARGETS
    require(len(targets)==3 and {t["output"] for t in targets}==SCOPE,"fixed_scope_changed")
    outcomes=[];g=GoogleDriveClient()
    with resource_slot("recovery_media_stage",key="issue3096-three-distinct-native-original-package",limit=1,wait_seconds=0):
        for t in targets:
            result={"output":t["output"],"record_id":t["record_id"],"verified":False}
            try:
                require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                result.update(inspect(q,g,t),verified=True)
            except Exception as e:
                result["reason"]=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[a-z_0-9]+",str(e)) else type(e).__name__
            outcomes.append(result)
    print("ISSUE3096_THREE_DISTINCT_ORIGINAL_PROOF="+json.dumps({"outcomes":outcomes,"canonical_writes":0,"provider_writes":0,"schedule_writes":0,"storage_writes":0},separators=(",",":")),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--manifest");p.add_argument("--qualifier");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
