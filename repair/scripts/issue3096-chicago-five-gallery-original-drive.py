"""Bounded #3096 original approved gallery evidence. No output, media, or provider writes."""
import argparse,base64,gzip,importlib.util,io,json,os,re,sys,time
from urllib.parse import urlencode
SCOPE=[[1023,"rec8okeb4bPKvt6FP","recT2rbKX3MF7cVFU",10],[1076,"recsq0S1FeqDP0pZb","recT2rbKX3MF7cVFU",10],[10152,"recUtsS6GMxN8wDs3","recT2rbKX3MF7cVFU",4],[11129,"recbzkRN1wyWoBjOn","recT2rbKX3MF7cVFU",4],[11130,"recpycdsTXLBTD5s6","recT2rbKX3MF7cVFU",4]]
def require(ok,reason):
    if not ok: raise ValueError(reason)
def scope_test():
    assert len(SCOPE)==5 and len({x[0] for x in SCOPE})==5 and sum(x[3] for x in SCOPE)==32
    assert all(re.fullmatch(r"rec[A-Za-z0-9]{14}",x[1]) and re.fullmatch(r"rec[A-Za-z0-9]{14}",x[2]) for x in SCOPE)
def main(helper):
    scope_test()
    spec=importlib.util.spec_from_file_location("qualify",helper)
    q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    from dotenv import load_dotenv
    load_dotenv(q.BASE/".env",override=False);q.bootstrap_port();sys.path.insert(0,str(q.BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT,"wrong_canonical_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from PIL import Image
    import requests
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    g=GoogleDriveClient();outcomes=[];start=time.monotonic()
    with resource_slot("recovery_media_stage",key="issue3096-chicago-five-gallery-original-drive",limit=1,wait_seconds=0):
        for n,rid,profile,count in SCOPE:
            report={"output":n,"record_id":rid,"slides":[],"verified":False}
            try:
                require(time.monotonic()-start<1100,"time_budget")
                require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                r=q.one("platform_outputs",{"airtable_record_id":"eq."+rid})
                cp=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"airtable_record_id")
                require(r["output_number"]==n and cp["airtable_record_id"]==profile and r["selected_clip_count"]==count,"output_identity_changed")
                require(r["review_status"]=="Approved" and r["output_status"]=="Approved for Publishing" and r["do_not_publish"] is False and not any(r.get(k) for k in ["published_at","platform_post_url","platform_publish_response","platform_publish_response_text","test_run_id"]),"approval_or_publication_changed")
                report["hold"]=r.get("publish_hold_reason");require(report["hold"] is None or (n in (11129,11130) and report["hold"]=="Missing plan crop for this output."),"unexpected_hold")
                approval=(r.get("error_messages") or {}).get("Review_Decision_At");require(bool(approval),"original_approval_missing")
                require(q.stamp(approval)<q.stamp(r["scheduled_post_date"])<time.time(),"not_overdue_or_approval_changed")
                query="carousel_slides?"+urlencode({"deleted_from_carousel":"eq.false","fields->PO_Output_ID":"cs."+json.dumps([n]),"select":"airtable_record_id,current_order,deleted_from_carousel,fields,ig_child_container_id,updated_at","order":"current_order.asc,airtable_record_id.asc","limit":"20"})
                slides=q.request(query)
                require(isinstance(slides,list),"slide_read_invalid")
                report["actual_slide_count"]=len(slides);report["expected_slide_count"]=count
                require(len(slides)==count,"slide_count_changed")
                families=set();files=set();images=set()
                report.update(original_approval=approval,output_updated_at=r["updated_at"])
                for i,s in enumerate(slides,1):
                    v={"order":i,"slide":s["airtable_record_id"],"verified":False};report["slides"].append(v)
                    try:
                        require(time.monotonic()-start<1100,"time_budget")
                        require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                        f=s["fields"];url=f.get("Final Image URL")
                        require(isinstance(url,str) and re.fullmatch(r"https://media\.chicagoshining\.com/studio/previews/[A-Za-z0-9_./-]+\.jpg",url) is not None,"approved_url_invalid")
                        require(s["current_order"]==i and f.get("Slide Number")==i and f.get("Platform Output")==[rid] and f.get("PO_Output_ID")==[n] and s["deleted_from_carousel"] is False,"slide_link_or_order_changed")
                        require(f.get("Final Image URL")==f.get("Asset_4x5_Public_URL")==url and f.get("Shared_Asset_Approved") is True and f.get("Asset_4x5_Public_Status")=="Ready" and f.get("Review Status")=="Final Approved","approved_image_changed")
                        public=q.cdn(url);require(len(public)<=8*1024*1024,"public_size_budget")
                        with Image.open(io.BytesIO(public)) as im:
                            im.load();require(im.size==(1080,1350),"public_geometry_invalid")
                        v.update(public_sha256=q.sha(public),public_geometry_verified=True)
                        if n in (11129,11130):
                            mark=f.get("SM_Factory_Review_Resolve_2907") or {}
                            require(mark.get("human_images_caption_branding_rights_confirmed") is True and mark.get("slide_sha256")==q.sha(public),"authenticated_approved_bytes_changed")
                        explicit=f.get("Google Drive File ID"); linked=q.drive_id(f.get("Asset_4x5_File_URL")) if str(f.get("Asset_4x5_File_URL") or "").startswith("https://drive.google.com/") else None
                        require(not explicit or not linked or explicit==linked,"conflicting_source_ids")
                        fid=explicit or linked
                        require(isinstance(fid,str) and re.fullmatch(r"[A-Za-z0-9_-]{15,}",fid),"drive_id_invalid")
                        a=q.one("media_assets",{"google_drive_file_id":"eq."+fid},"airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,metadata")
                        family=a["airtable_record_id"]
                        require(q.owned_asset(a,profile) and a["asset_status"]=="Available" and a["google_drive_file_id"]==fid and family not in families and fid not in files and url not in images,"owned_unique_asset_required")
                        if f.get("Asset_Family_Key"):require(f.get("Asset_Family_Key")==family,"restored_source_changed")
                        v.update(family=family,drive=fid,slide_updated_at=s["updated_at"],saved_child=s.get("ig_child_container_id"))
                        meta=requests.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,ownedByMe,trashed,modifiedTime,size,mimeType","supportsAllDrives":"true"},headers={"Authorization":"Bearer "+g.access_token()},timeout=25)
                        require(meta.ok,"drive_metadata_unavailable")
                        m=meta.json();require(m.get("id")==fid and m.get("ownedByMe") is True and m.get("trashed") is False and 0<int(m.get("size",0))<=8*1024*1024 and str(m.get("mimeType","")).startswith("image/"),"original_drive_not_owned_or_invalid")
                        raw,mime=g.download_file(fid,timeout=45);require(str(mime).startswith("image/") and 0<len(raw)<=8*1024*1024,"drive_image_invalid")
                        with Image.open(io.BytesIO(public)) as im: im.verify()
                        with Image.open(io.BytesIO(public)) as im:
                            im.load();require(im.size==(1080,1350),"public_geometry_invalid")
                        with Image.open(io.BytesIO(raw)) as im: im.verify()
                        with Image.open(io.BytesIO(raw)) as im:
                            im.load();drive_geometry=list(im.size)
                        v.update(verified=True,public_sha256=q.sha(public),drive_sha256=q.sha(raw),drive_geometry=drive_geometry,exact_byte_match=q.sha(raw)==q.sha(public),drive_modified_at=m.get("modifiedTime"),modified_after_approval=q.stamp(m["modifiedTime"])>q.stamp(approval)+300)
                        families.add(family);files.add(fid);images.add(url)
                    except ValueError as ex:v["reason"]=str(ex)
                    except Exception as ex:v["reason"]="bounded_slide_read_failed_"+type(ex).__name__
                require(q.one("platform_outputs",{"airtable_record_id":"eq."+rid})==r and q.request(query)==slides,"source_revision_changed_during_audit")
                report["verified"]=len(report["slides"])==count and all(v["verified"] for v in report["slides"])
                report["all_drive_public_bytes_equal"]=report["verified"] and all(v["exact_byte_match"] for v in report["slides"])
                report["all_drive_preapproval"]=report["verified"] and not any(v["modified_after_approval"] for v in report["slides"])
            except ValueError as ex:report["reason"]=str(ex)
            except Exception as ex:report["reason"]="bounded_output_read_failed_"+type(ex).__name__
            outcomes.append(report)
    payload={"read_only":True,"output_writes":0,"provider_writes":0,"retry_authorized":False,"outcomes":outcomes}
    print("ISSUE3096_CHICAGO_GALLERY_FRAME="+base64.b64encode(gzip.compress(json.dumps(payload,separators=(",",":")).encode("utf-8"))).decode("ascii"),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--helper");a=p.parse_args()
    if a.self_test:scope_test()
    else:main(a.helper)
