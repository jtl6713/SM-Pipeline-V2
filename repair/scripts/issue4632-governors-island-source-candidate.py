"""Prepare exact Governors Island replacement source receipts, never bind or render.

The current promoted request explicitly contains wrong-location media. Do not
pretend that unrelated library crops were the originally selected masters.
Prepare an independent source candidate for only the three unclaimed outputs;
preserve the original request, held Instagram Reel, and approved Stories.
"""
import hashlib,io,json,os,re,sys
from pathlib import Path
from datetime import datetime
from urllib.parse import urlsplit,urlunsplit
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
REQUEST="recvKBITrNnmnU4YO"
REQUEST_UUID="7a7c07d8-0b3d-4179-8296-f7664601bff8"
PARENT="c2ecc2fc-2c0d-4fae-8244-1ce68d6fb238"
PROFILE="63c2e81b-0cd1-423d-a033-11366e69bdee"
PROFILE_RECORD="recgtK8Z7eNADNtVy"
LIBRARY_REQUEST="recloIkfgtQT1C1Hy"
CDN="https://media.chicagoshining.com/"
LIMIT=24*1024*1024
TARGETS={
13160:("recQhfKcjyqGCQwEq","Facebook","Reel","recn0J2uxBCYfZzwO","2026-12-15T01:31:54.751+00:00"),
13161:("recYWIRY5WlBJpW9B","TikTok","Video Draft","recXaLjDtozWsQ9Ms","2026-12-15T01:31:55.289+00:00"),
13162:("recltYJFZ0ApjjZdK","YouTube","Short","recobAAJlJbxkQMlL","2026-12-15T01:31:55.811+00:00")}
SIBLINGS={13010,13163,13164}
# Curated sequence: ferry landing, waterfront, skyline, park, historic path,
# historic buildings and Castle Williams. No donor-request caption or approval.
SOURCES=(
("b914aa3364bf4faeb4","recUJgRU6nczp1zdd","recXUkSYxiqmI1ESi","Governors island 7"),
("23b556ec7a4b4d9da8","recnuwuGKN3E45W4v","rec5kRa3CVOPL1aPH","Governors island 5"),
("26bcd30c6a4f44768c","recHaRDj0qsfCdFLZ","recgUyCYPwhoyWCJ1","Governors island 6"),
("5325cf1832f8496fba","recS2eMk2PwLlYfzz","recmA4lkdUoy9zBOq","Governors island 8"),
("fd0be7e701fc48719c","recHDiOZDh0FR9Llh","recpLjG6sa9VxRyTs","Governors island 9"),
("ff792d9f94c24336ae","rec0JFbLddoHHYhZL","recN6l53nw1DIz3Wc","Governors island 13"),
("9e88938e3a504bb1ab","recrFRKj1UtFwcFC0","recVfXNd6JW8b1FsP","Governors island 14"),
("c09b4ceb003b481aa5","recfphKgSkQPPdxPE","recZn5CJpuPYlseA0","Governors island 15"))
OLD_NAMES=("Tottenville 11","Tottenville 9","Tottenville 6","Tottenville 5","Tottenville 3","Tottenville 2","Tottenville 1","City Island 10")
FENCES=("test_run_id","production_approved_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","remotion_job_id","remotion_props","final_file_url","studio_preview_url","publish_asset_url","publish_hold_reason","publish_hold_source")
BAG_FENCES=("Studio_R4_Render_Claim_4403","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324","SM_Factory_Supabase_Approval_Receipt","Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","Platform_Post_ID","YouTube_Video_ID","Publish_Started_At","Publish_Attempt_Count")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest()
def instant(value):
    return datetime.fromisoformat(str(value).replace("Z","+00:00"))
def validate_target(n,row,link,claims):
    rid,platform,kind,dest,revision=TARGETS[n]
    b=row.get("error_messages") or {};sel=row.get("selected_assets") or {};clips=row.get("render_clip_list")
    need((row.get("airtable_record_id"),row.get("output_number"),row.get("platform"),row.get("studio_output_type"))==(rid,n,platform,kind)
        and row.get("content_item_id")==PARENT and row.get("content_profile_id")==PROFILE
        and instant(row.get("updated_at"))==instant(revision),"target_identity_or_revision_changed")
    need(link.get("airtable_record_id")==dest and link.get("platform_output_id")==row.get("id")
        and link.get("content_item_id")==PARENT and link.get("production_request_id")==REQUEST_UUID
        and link.get("enabled") is True and link.get("platform")==platform and link.get("aspect_ratio")==row.get("aspect_ratio")=="9:16","destination_changed")
    need(row.get("output_status")=="In Production" and row.get("render_status")=="Ready for Render"
        and row.get("publish_status")=="Not Ready" and row.get("review_status") in (None,"")
        and row.get("do_not_publish") is False and row.get("auto_publish_enabled") is False
        and not any(row.get(k) for k in FENCES) and not any(b.get(k) for k in BAG_FENCES)
        and claims==[],"target_lifecycle_changed")
    need(row.get("output_title")=="Lazy Day Governors Island" and str(row.get("output_caption") or "").strip()
        and sel.get("authority")=="studio_owner_uploaded_exact_source"
        and sel.get("production_request_record_id")==REQUEST and sel.get("target_total_frames")==178
        and b.get("Timing_Status")=="Skipped" and str(b.get("Render_Total_Frames"))=="178"
        and str(b.get("Voiceover_Duration_Seconds"))=="5.805" and b.get("Voiceover_URL")
        and isinstance(clips,list) and len(clips)==8 and all(
          str(c.get("assetName") or "").lower().replace("-"," ").startswith(name.lower())
          for c,name in zip(clips,OLD_NAMES)),"original_wrong_source_checkpoint_changed")
def validate_catalog(spec,original,variant,master,manifest):
    source,oid,vid,name=spec
    for row,rid in ((original,oid),(variant,vid)):
        m=row.get("metadata") or {}
        need(row.get("airtable_record_id")==rid and row.get("active") is True
            and row.get("do_not_use") is False and row.get("asset_status")=="Available"
            and m.get("rights_status")=="Owned" and m.get("content_profile_airtable_id")==PROFILE_RECORD
            and "governors island" in str(m.get("location") or "").lower(),"catalog_source_authority_changed")
    need(original.get("asset_role")=="Raw Photo" and original.get("asset_name")==name
        and variant.get("asset_name")==name+"__9x16__fill-crop-v2.jpg"
        and variant.get("mime_type")=="image/jpeg","catalog_media_changed")
    m=variant["metadata"];v=(manifest.get("variants") or {}).get("9:16") or {}
    transfer="ITEM4-VARIANT-fill-crop-v2-"+LIBRARY_REQUEST+"-"+source+"-9x16"
    need(master.get("id")==manifest.get("id")==source and master.get("name")==manifest.get("name")==name
        and master.get("media_asset_record_id")==oid and master.get("google_drive_file_id")==original.get("google_drive_file_id")
        and manifest.get("media_asset_record_id")==oid and manifest.get("google_drive_file_id")==original.get("google_drive_file_id")
        and m.get("studio_transfer_id")==transfer and v.get("google_drive_file_id")==variant.get("google_drive_file_id")
        and v.get("media_asset_record_id") in (oid,vid) and v.get("preview_status")=="Ready"
        and v.get("recipe_version")=="fill-crop-v2" and v.get("aspect_ratio")=="9:16"
        and (v.get("width"),v.get("height"))==(1080,1920),"variant_lineage_changed")
    url=v.get("preview_url");drive=variant.get("google_drive_file_id")
    need(isinstance(drive,str) and re.fullmatch(r"[A-Za-z0-9_-]{10,}",drive)
        and drive!=original.get("google_drive_file_id") and url==CDN+"studio/previews/item4/"+LIBRARY_REQUEST+"/"+transfer+"-"+drive+".jpg","variant_url_identity")
    return url,drive
def storage_presence(status,payload,key,size):
    need(status in (200,404) and isinstance(payload,dict),"storage_head_unavailable")
    if payload.get("ok") is False and payload.get("error")=="Not found" and payload.get("key")==key:return False
    obj=payload.get("object")
    need(status==200 and payload.get("ok") is True and isinstance(obj,dict) and obj.get("key")==key and obj.get("size")==size,"storage_conflict")
    return True
def selftest():
    from copy import deepcopy
    spec=SOURCES[0];source,oid,vid,name=spec
    meta={"rights_status":"Owned","location":"Governors Island, New York City","content_profile_airtable_id":PROFILE_RECORD}
    original=dict(airtable_record_id=oid,active=True,do_not_use=False,asset_status="Available",metadata=meta,asset_role="Raw Photo",asset_name=name,google_drive_file_id="originalDrive123")
    transfer="ITEM4-VARIANT-fill-crop-v2-"+LIBRARY_REQUEST+"-"+source+"-9x16"
    drive="variantDrive123";url=CDN+"studio/previews/item4/"+LIBRARY_REQUEST+"/"+transfer+"-"+drive+".jpg"
    variant=dict(original,airtable_record_id=vid,asset_role="Other",asset_name=name+"__9x16__fill-crop-v2.jpg",google_drive_file_id=drive,mime_type="image/jpeg",metadata={**meta,"studio_transfer_id":transfer})
    master=dict(id=source,name=name,media_asset_record_id=oid,google_drive_file_id=original["google_drive_file_id"])
    manifest={**master,"variants":{"9:16":dict(width=1080,height=1920,recipe_version="fill-crop-v2",aspect_ratio="9:16",preview_status="Ready",google_drive_file_id=drive,media_asset_record_id=oid,preview_url=url)}}
    assert validate_catalog(spec,original,variant,master,manifest)==(url,drive)
    for patch in ({"do_not_use":True},{"active":False},{"google_drive_file_id":"otherDrive123"},{"metadata":{**meta,"rights_status":"Unknown"}}):
        try:validate_catalog(spec,original,{**variant,**patch},master,manifest)
        except RuntimeError:pass
        else:raise AssertionError("unsafe candidate")
    wrong=deepcopy(manifest);wrong["variants"]["9:16"]["preview_url"]="https://example.invalid/photo.jpg"
    try:validate_catalog(spec,original,variant,master,wrong)
    except RuntimeError:pass
    else:raise AssertionError("foreign URL")
    assert len(set(s[0] for s in SOURCES))==len(set(s[2] for s in SOURCES))==8
    assert set(TARGETS)=={13160,13161,13162} and not set(TARGETS)&SIBLINGS
    assert not storage_presence(404,{"ok":False,"error":"Not found","key":"k"},"k",1)
    assert storage_presence(200,{"ok":True,"object":{"key":"k","size":1}},"k",1)
    for status,payload in [(403,{"ok":False,"error":"Not found","key":"k"}),(200,{"ok":True,"object":{"key":"k","size":2}})]:
        try:storage_presence(status,payload,"k",1)
        except RuntimeError:pass
        else:raise AssertionError("ambiguous storage")
    print("GOVERNORS_CANDIDATE_FIXTURE=PASS")
def main():
    import requests
    from PIL import Image
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from airtable.client import AirtableClient
    from supabase_pipeline import _rest,studio_write_source
    from studio_produce import workload_governor as g
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import PipelineSettings
    client=AirtableClient();cfg=client._settings
    need(studio_write_source(cfg)=="supabase" and g.enabled(),"canonical_authority")
    def guard():
        need(not g.recovery_read_only_active() and not g.admission_paused() and not g.maintenance_requested() and not g.circuit_open(),"governor_fence")
    def rows(path):
        value=_rest(cfg,path,"GET");need(isinstance(value,list),"canonical_read_unverified");return value
    def one(path):
        value=rows(path);need(len(value)==1,"identity_unverified");return value[0]
    def family():
        r=one("production_requests?id=eq."+REQUEST_UUID+"&select=*&limit=2")
        p=one("content_items?id=eq."+PARENT+"&select=*&limit=2")
        need(r.get("airtable_record_id")==REQUEST and r.get("promoted_content_item_id")==PARENT
            and r.get("request_status")=="Promoted" and (r.get("production_job") or {}).get("job_id")=="spj-bfa5227e219b"
            and p.get("production_request_id")==REQUEST_UUID and p.get("content_profile_id")==PROFILE
            and p.get("content_title")=="Lazy Day Governors Island"
            and tuple(x.get("name") for x in r.get("master_assets",[]))==OLD_NAMES,"original_family_changed")
        inventory=rows("platform_outputs?content_item_id=eq."+PARENT+"&select=*&limit=7")
        by={x.get("output_number"):x for x in inventory}
        need(len(inventory)==len(by)==6 and set(by)==set(TARGETS)|SIBLINGS,"family_membership_changed")
        need(by[13010].get("do_not_publish") is True and by[13010].get("auto_publish_enabled") is False,"held_sibling_changed")
        for n in (13163,13164):
            need(by[n].get("render_status")=="Rendered" and by[n].get("review_status")=="Approved","approved_story_changed")
        links={}
        for n in TARGETS:
            o=by[n]
            link=one("production_request_outputs?platform_output_id=eq."+o["id"]+"&select=*&limit=2")
            validate_target(n,o,link,rows("studio_render_claims_4403?output_id=eq."+o["id"]+"&select=*&limit=2"))
            links[n]=link
        return r,p,by,links
    def donor():
        d=one("production_requests?airtable_record_id=eq."+LIBRARY_REQUEST+"&select=*&limit=2")
        masters=d.get("master_assets") or [];variants=(d.get("variant_manifest") or {}).get("assets") or []
        need(d.get("master_asset_status")=="Ready" and d.get("variant_status")=="Ready"
            and len(masters)==len(variants)==8 and {x.get("id") for x in masters}=={x[0] for x in SOURCES}
            and {x.get("id") for x in variants}=={x[0] for x in SOURCES},"donor_manifest_changed")
        return d,{x["id"]:x for x in masters},{x["id"]:x for x in variants}
    def catalog(rid):return one("media_assets?airtable_record_id=eq."+rid+"&select=*&limit=2")
    def decode(data):
        need(0<len(data)<=LIMIT,"image_size")
        with Image.open(io.BytesIO(data)) as im:
            need(im.format=="JPEG" and im.size==(1080,1920),"image_geometry")
            im.verify()
        with Image.open(io.BytesIO(data)) as im:
            im.load()
            pixels=hashlib.sha256(im.convert("RGB").tobytes()).hexdigest()
        return hashlib.sha256(data).hexdigest(),pixels
    def read_bytes(response,expected):
        need(response.status_code==200 and 0<expected<=LIMIT,"media_http")
        declared=response.headers.get("Content-Length")
        need(declared is None or (declared.isdecimal() and int(declared)==expected),"media_length")
        out=bytearray()
        for part in response.iter_content(65536):
            out.extend(part);need(len(out)<=expected,"media_byte_budget")
        need(len(out)==expected,"media_size")
        return bytes(out)
    def public_matches(url,expected,sha):
        with requests.get(url,stream=True,timeout=(5,25),allow_redirects=False) as response:
            if response.status_code in (403,404):return False
            need(response.status_code==200 and response.headers.get("Content-Type","").split(";")[0].lower()=="image/jpeg","cdn_http")
            need(decode(read_bytes(response,expected))[0]==sha,"cdn_source_byte_conflict")
        return True
    guard();before=family();d,masters,variants=donor()
    drive=GoogleDriveClient();uploader=R2UploadClient(PipelineSettings(client))
    origin=urlsplit(uploader._upload_url())
    need(origin.scheme=="https" and origin.hostname and not origin.username and not origin.password,"upload_authority")
    endpoint=urlunsplit((origin.scheme,origin.netloc,"/lifecycle/object","",""))
    def head(key,size):
        with requests.get(endpoint,params={"key":key},headers=uploader._headers(),timeout=(5,20),allow_redirects=False) as resp:
            return storage_presence(resp.status_code,resp.json(),key,size)
    receipts=[];source_rows=[]
    for order,spec in enumerate(SOURCES,1):
        source,oid,vid,name=spec;original=catalog(oid);variant=catalog(vid)
        url,drive_id=validate_catalog(spec,original,variant,masters[source],variants[source])
        guard()
        fields="id,size,mimeType,trashed,md5Checksum"
        with g.resource_slot("transfer",key="4632-governors-candidate-"+source,limit=1,wait_seconds=5):
            meta=drive.get_file(drive_id,fields=fields);size=int(meta.get("size") or 0)
            need(meta.get("id")==drive_id and meta.get("trashed") is False and meta.get("mimeType")=="image/jpeg"
                and 0<size<=LIMIT and re.fullmatch("[a-f0-9]{32}",str(meta.get("md5Checksum") or "")),"drive_metadata")
            with requests.get("https://www.googleapis.com/drive/v3/files/"+drive_id,params={"alt":"media","supportsAllDrives":"true"},
                headers={"Authorization":"Bearer "+drive.access_token()},stream=True,timeout=(5,45),allow_redirects=False) as response:
                data=read_bytes(response,size)
            need(hashlib.md5(data).hexdigest()==meta["md5Checksum"] and drive.get_file(drive_id,fields=fields)==meta,"drive_bytes_changed")
        sha,pixels=decode(data)
        need(sha not in {x["sha256"] for x in receipts} and pixels not in {x["pixel_sha256"] for x in receipts},"duplicate_source")
        need(catalog(oid)==original and catalog(vid)==variant,"catalog_changed")
        if not public_matches(url,size,sha):
            key="studio/previews/item4/"+REQUEST+"/source-candidate-4632/"+source+"-"+sha+".jpg"
            url=uploader.preview_url(key);need(url==CDN+key,"cdn_namespace")
            if not head(key,size):
                guard();need(family()==before and donor()[0]==d,"canonical_changed")
                need(catalog(oid)==original and catalog(vid)==variant,"catalog_changed")
                try:uploader.put_object(key,data,"image/jpeg")
                except Exception:
                    if not head(key,size):raise
            need(head(key,size) and public_matches(url,size,sha),"candidate_cdn_unverified")
        receipts.append(dict(order=order,source_id=source,original=oid,variant=vid,drive_id=drive_id,url=url,sha256=sha,pixel_sha256=pixels,bytes=size,width=1080,height=1920))
        source_rows.append((oid,vid,original,variant))
    # Final whole-family and media identity fence. This script is stage-only.
    need(family()==before and donor()[0]==d,"canonical_changed")
    for oid,vid,o,v in source_rows:need(catalog(oid)==o and catalog(vid)==v,"catalog_changed")
    for rec in receipts:need(public_matches(rec["url"],rec["bytes"],rec["sha256"]),"candidate_cdn_unverified")
    print("GOVERNORS_CANDIDATE_4632="+json.dumps({"schema":"studio.governors-source-candidate.1","request":REQUEST,"donor_request":LIBRARY_REQUEST,"targets":[{"output":n,"snapshot_sha256":digest(before[2][n]),"destination_sha256":digest(before[3][n])} for n in TARGETS],"preserved_siblings":[{"output":n,"snapshot_sha256":digest(before[2][n])} for n in sorted(SIBLINGS)],"parent_sha256":digest(before[1]),"request_sha256":digest(before[0]),"donor_sha256":digest(d),"sources":receipts,"output_writes":0,"render_requests":0}),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__
            print("GOVERNORS_CANDIDATE_BLOCKED="+reason,flush=True);sys.exit(1)
