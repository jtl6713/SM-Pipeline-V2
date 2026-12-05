"""Archive exact owner-approved #10711 slide 5; no canonical or provider writes."""
import argparse,importlib.util,io,json,os,re,sys
from pathlib import Path
from urllib.parse import urlencode
RID="rec2ckV8CFnyqu0l6"
N=10711
PROFILE="recF7UAn0LkMZZrWZ"
APPROVAL="2026-11-17T05:51:36.243Z"
EXPECTED=[{"order":1,"width":1080,"height":1350,"format":"JPEG","sha256":"1b08b57f4841da091b866e9fb4ae8a065decc747f60c2ccaa71b9e38a9bfb7d4"},{"order":2,"width":1080,"height":1350,"format":"JPEG","sha256":"0bd25c176ff7a1e87f327d5503ffdea8bdf77e2c163e4bf3e993eef89c6567ba"},{"order":3,"width":1080,"height":1350,"format":"JPEG","sha256":"f91168f3bfe0dd8a2eb310baae2c37531e0c7b1ea66e57bc66bf62c6b876e7c9"},{"order":4,"width":1080,"height":1350,"format":"JPEG","sha256":"a2c7d52dadf506d5d49873a916efd0fd046b69a01b18354fdde31ae466923885"},{"order":5,"width":3648,"height":4560,"format":"JPEG","sha256":"6683b3a596a32d8378643d647abc25113dd087d6782c77c273e3740028a6dc62"},{"order":6,"width":1080,"height":1350,"format":"JPEG","sha256":"d78325b523e101bed119c4b6741e7e425d0d2c01477802b89304660d9b46a1b2"},{"order":7,"width":1080,"height":1350,"format":"JPEG","sha256":"7b36877cf0dc1f3a35bb7ac471d86a99053bf6986405f7e8bc06f3553ce6cae4"},{"order":8,"width":1080,"height":1350,"format":"JPEG","sha256":"f51f9f258dac5694ecfdf5ea1ae145746bfe6fe6c755e55bed6f1654d9d12c76"}]
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def selftest():
    assert len(EXPECTED)==8 and [s["order"] for s in EXPECTED]==list(range(1,9))
    assert [(s["width"],s["height"]) for s in EXPECTED].count((3648,4560))==1
    assert EXPECTED[4]["width"]==3648 and EXPECTED[4]["height"]==4560
    assert all(s["width"]*5==s["height"]*4 and s["format"]=="JPEG" and re.fullmatch("[0-9a-f]{64}",s["sha256"]) for s in EXPECTED)
    print("ISSUE3096_10711_SELFTEST=PASS")
def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    q=module("qualification",a.qualifier);proof=module("original",a.original)
    old_request=q.request
    def read_only(path,body=None):
        q.require(body is None,"read_only_canonical")
        return old_request(path)
    q.request=read_only
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from PIL import Image
    import requests
    q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    health=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(health.get("ok") is True and health.get("studio_write_source")==health.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    def read():
        return q.one("platform_outputs",{"airtable_record_id":"eq."+RID})
    def slides():
        return q.request("carousel_slides?"+urlencode({"deleted_from_carousel":"eq.false","fields->PO_Output_ID":"cs."+json.dumps([N]),"select":"airtable_record_id,current_order,deleted_from_carousel,fields","order":"current_order.asc,airtable_record_id.asc","limit":"10"}))
    g=GoogleDriveClient()
    with resource_slot("recovery_media_stage",key="issue3096-10711-approved-slide-archive",limit=1,wait_seconds=0):
        r=read();p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        b=r.get("error_messages") or {}
        q.require(r["output_number"]==N and p["airtable_record_id"]==PROFILE and r["platform"]=="Instagram" and r["platform_output_type"]=="Instagram Carousel" and r["render_status"]=="Native Photo Route" and r["review_status"]=="Approved" and r["output_status"]=="Approved for Publishing" and r["publish_status"]=="Ready to Schedule","original_identity_or_approval_changed")
        q.require(r.get("aspect_ratio") is None and r["selected_assets"]["aspect_ratio"]=="4:5" and r["selected_clip_count"]==r["image_count"]==8 and r.get("auto_publish_enabled") is True and r.get("publish_retry_eligible") is False and r.get("do_not_publish") is False and not any(r.get(k) for k in ("test_run_id","published_at","platform_post_url","publish_hold_reason")),"protected_output")
        q.require(b.get("Review_Decision_At")==APPROVAL and not any(b.get(k) for k in ("Platform_Post_ID","Platform_Media_ID","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","Publish_Locked_By","Publish_Locked_At")) and not any(v not in (None,False,"","null","{}","[]",{},[]) for k,v in b.items() if k.endswith("Response_JSON")),"known_provider_or_active_operation")
        q.require(r.get("platform_publish_response") in (None,False,"","null","{}","[]",{},[]) and r.get("platform_publish_response_text") in (None,"","null","{}","[]"),"saved_provider_response")
        clips=proof.ordered(r);original_slides=slides()
        q.require(len(original_slides)==8,"original_slide_count_changed")
        request_id=r["selected_assets"].get("production_request_record_id")
        pr=q.one("production_requests",{"airtable_record_id":"eq."+str(request_id)},"id,created_at,variant_status,promoted_content_item_id")
        link=q.one("production_request_outputs",{"production_request_id":"eq."+pr["id"],"platform_output_id":"eq."+r["id"]},"id,aspect_ratio,created_at")
        q.require(pr["promoted_content_item_id"]==r["content_item_id"] and pr["variant_status"]=="Ready" and q.stamp(pr["created_at"])<=q.stamp(APPROVAL) and link["aspect_ratio"]=="4:5" and q.stamp(link["created_at"])<=q.stamp(APPROVAL),"original_4x5_plan_unverified")
        candidate=None;source_identity=None;seen=set()
        for i,(c,s,expect) in enumerate(zip(clips,original_slides,EXPECTED),1):
            f=s["fields"];url,fid,family,index=proof.clip_identity(c)
            q.require(index==i==s["current_order"]==f.get("Slide Number") and f.get("Platform Output")==[RID] and f.get("PO_Output_ID")==[N] and url==f.get("Final Image URL")==f.get("Asset_4x5_Public_URL") and fid==f.get("Google Drive File ID") and family==f.get("Asset_Family_Key") and family not in seen and f.get("Shared_Asset_Approved") is True and f.get("Asset_4x5_Public_Status")=="Ready" and (f.get("Approved For Final") is True or f.get("Review Status")=="Final Approved"),"original_slide_identity_changed")
            q.require(not any(v not in (None,False,"","null","{}","[]",{},[]) for k,v in f.items() if k.endswith("Response_JSON") or k in ("IG_Child_Container_ID","IG_Carousel_Child_Container_ID","FB_Photo_ID","Platform_Media_ID")),"saved_slide_provider_operation")
            a0=q.one("media_assets",{"airtable_record_id":"eq."+family},"airtable_record_id,active,do_not_use,google_drive_file_id,metadata")
            q.require(q.owned_asset(a0,PROFILE),"source_rights_unverified")
            if a0.get("google_drive_file_id")!=fid:
                variant=q.one("media_assets",{"google_drive_file_id":"eq."+fid},"airtable_record_id,active,do_not_use,google_drive_file_id,metadata")
                q.require(q.original_variant(c,variant,PROFILE),"original_variant_unverified")
            q.owner(g,fid,APPROVAL)
            data=q.cdn(url);q.require(q.sha(data)==expect["sha256"],"original_hash_changed")
            with Image.open(io.BytesIO(data)) as im:
                im.load();q.require(im.format=="JPEG" and im.size==(expect["width"],expect["height"]),"original_geometry_changed")
                if i==5:
                    candidate=True
                    source_identity={"source_url":url,"source_sha256":q.sha(data),"source_drive_id":fid,"media_asset_record_id":family,"slide_record_id":s["airtable_record_id"]}
            seen.add(family)
        q.require(candidate and source_identity and len(seen)==8,"single_candidate_unverified")
        def unchanged():
            q.require(not recovery_read_only_active() and not circuit_open() and all(read().get(k)==r.get(k) for k in q.CAS) and slides()==original_slides,"canonical_revision_changed")
        # Owner approval #7336803267 binds the exact previously verified bytes.
        unchanged()
        digest="80a34fff33af978ae54b8acf2f53ca325b7f33aa22e3bc0a89ce58122302691a"
        candidate_url="https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/"+RID+"/slide-5-"+digest+".jpg"
        actual=q.cdn(candidate_url)
        q.require(q.sha(actual)==digest,"candidate_readback_mismatch")
        with Image.open(io.BytesIO(actual)) as im:
            im.load();q.require(im.format=="JPEG" and im.size==(1080,1350),"candidate_geometry_invalid")
        q.require(source_identity["source_drive_id"]=="1jzRB5Y1EJgyG2LdUnederbeXkXLTF0mU" and source_identity["slide_record_id"]=="recadfed6fd61e94d" and source_identity["media_asset_record_id"]=="recIqDNfhGTgGXd0I","approved_slide_identity_changed")
        fid=source_identity["source_drive_id"]
        meta=g.get_file(fid,fields="id,parents,mimeType,trashed")
        q.require(meta.get("id")==fid and not meta.get("trashed") and len(meta.get("parents",[]))==1,"source_folder_unverified")
        parent=meta["parents"][0]
        q.require(re.fullmatch(r"[A-Za-z0-9_-]+",parent),"archive_folder_invalid")
        filename="issue3096-owner-approved-"+digest+".jpg"
        found=g.list_files(query="'"+parent+"' in parents and name = '"+filename+"' and trashed = false",page_size=2,fields="files(id,name,mimeType)")
        q.require(len(found)<=1,"archive_identity_ambiguous")
        unchanged()
        if found:archive_id=found[0]["id"]
        else:
            archive_id=g.generate_file_id()
            print("ISSUE3096_10711_ARCHIVE_RESERVED="+json.dumps({"file_id":archive_id,"sha256":digest}),flush=True)
            created=g.upload_file(parent,filename,actual,"image/jpeg",reserved_id=archive_id)
            q.require(created.get("id")==archive_id,"archive_upload_unconfirmed")
        q.owner(g,archive_id)
        saved,mime=g.download_file(archive_id,timeout=90)
        q.require(q.sha(saved)==digest and str(mime).split(";")[0]=="image/jpeg","archive_readback_changed")
        unchanged()
        q.require(all(q.sha(q.cdn(c.get("url") or c.get("src")))==e["sha256"] for c,e in zip(clips,EXPECTED)),"original_bytes_changed")
        result={"output":N,"verified":True,"order":5,**source_identity,"candidate_url":candidate_url,"candidate_sha256":digest,"archive_drive_id":archive_id,"archive_drive_url":"https://drive.google.com/file/d/"+archive_id+"/view","approval_comment":"7336803267","review_provenance":"owner_chat_acceptance_not_authenticated_factory_submission","original_updated_at":r["updated_at"],"verified_at":q.qualification_clock(),"geometry":"1080x1350","all_eight_original_hashes_unchanged":True,"full_composition_retained":True,"candidates_bound":False}
        print("ISSUE3096_10711_ARCHIVE="+json.dumps({"outcomes":[result],"canonical_writes":0,"provider_writes":0,"schedule_writes":0,"candidates_bound":False},separators=(",",":")),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--original");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
