"""#4630: exact four held native stills, stage verified linked review slides only.
No provider writes, schedule, human approval, status changes, or release.
Correct only the exactly observed wrong-city Cloud Gate caption and hashtags after four-image technical proof. The
old Factory intent is historical only. Requires the reviewed active-link index
before production execution. One combined indexed linkage read, one readback
by deterministic record identity. Never retry an uncertain write.
"""
import argparse, datetime, hashlib, importlib.util, io, json, os, re, sys, time
from pathlib import Path
from urllib.parse import urlencode, urlparse

TARGETS=json.loads(r'''[{"id":"7c52c58b-9bab-4620-989e-c7abb9d1bf10","n":10356,"platform":"Instagram","profile":"3d0d5221-9e53-4513-972c-67b70963a97d","reason":"production_media_recovery_required","rid":"rec9i8GmVIQXysWSU","parent":"8fd5665e-01e3-4eea-8391-c1d8726d470a","source":["cb830cbd510c46a4b1","ebf7dde985e446ac8a","6aa8c058716547b796","e423d6e4a4e1427481"],"names":["The-Bean-20__4x5__fill-crop-v2.jpg","The-Bean-14__4x5__fill-crop-v2.jpg","The-Bean-13__4x5__fill-crop-v2.jpg","The-Bean-10__4x5__fill-crop-v2.jpg"],"caption":"When the skies open up, Museum Mile shines. From the Met’s galleries to the Guggenheim’s spiral and Cooper Hewitt’s design playground, this stretch turns a rainy day into a perfect art crawl. Cap it off at The Jewish Museum and the Museum of the City of New York. Save this for your next stormy stroll.\n\n#NYC #MuseumMile #TheMet #Guggenheim #CooperHewitt","prior_receipt_at":null,"updated_at":"2026-12-21 03:59:16.367772+00"},{"id":"ae03ef52-ccdf-4a6a-87d1-cc24118c2544","n":10782,"platform":"Facebook","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","reason":"production_media_recovery_required","rid":"recaPzUkt4h9EFT9t","parent":"8255910f-2c63-4129-80d5-651ec4e5f6f1","source":["2225a53b996c4d74a3","14057bd159b5467297","87cfc98ee7214a438c","9bdb63f121714a7287"],"names":["Torrance-Beach-20__4x5__fill-crop-v2.jpg","Torrance-Beach-19__4x5__fill-crop-v2.jpg","Torrance-Beach-18__4x5__fill-crop-v2.jpg","Torrance-Beach-17__4x5__fill-crop-v2.jpg"],"caption":"Think LA beach parking is impossible? Not if you know the tricks. Go early near the pier, check inland meters by Venice, hit the big lots up the coast, and time your sunset runs right. Save this for your next beach day and drop your go-to parking hack below.\n\n#LosAngeles #LABeaches #SantaMonica #VeniceBeach #ZumaBeach","prior_receipt_at":"2026-11-18T20:41:15.325Z","updated_at":"2026-12-21 03:59:16.817254+00"},{"id":"69173c45-3e9a-469d-92cf-6b249b5595dc","n":10784,"platform":"Instagram","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","reason":"production_media_recovery_required","rid":"recH0ocaCfbH43M7q","parent":"8255910f-2c63-4129-80d5-651ec4e5f6f1","source":["2225a53b996c4d74a3","14057bd159b5467297","87cfc98ee7214a438c","9bdb63f121714a7287"],"names":["Torrance-Beach-20__4x5__fill-crop-v2.jpg","Torrance-Beach-19__4x5__fill-crop-v2.jpg","Torrance-Beach-18__4x5__fill-crop-v2.jpg","Torrance-Beach-17__4x5__fill-crop-v2.jpg"],"caption":"Think LA beach parking is impossible? Not if you know the tricks. Go early near the pier, check inland meters by Venice, hit the big lots up the coast, and time your sunset runs right. Save this for your next beach day and drop your go-to parking hack below.\n\n#LosAngeles #LABeaches #SantaMonica #VeniceBeach #ZumaBeach","prior_receipt_at":"2026-11-18T20:41:18.565Z","updated_at":"2026-12-21 03:59:16.955537+00"},{"id":"3153daed-5428-4ce5-b356-e4b472d68abb","n":10790,"platform":"Instagram","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","reason":"production_media_recovery_required","rid":"recY3Wv4GIOcFumHe","parent":"a1e5586d-333d-46c4-88e1-33553d3d0d7a","source":["a25a4e0616c94d50ab","a5c197f1aed34057a0","ee287395c48d4e7e95","1cc9915fce5d491f87"],"names":["Little-Tokyo-9__4x5__fill-crop-v2.jpg","Little-Tokyo-8__4x5__fill-crop-v2.jpg","Little-Tokyo-7__4x5__fill-crop-v2.jpg","Little-Tokyo-6__4x5__fill-crop-v2.jpg"],"caption":"Plot your perfect Little Tokyo afternoon: museum time, plaza browsing, mochi treat, and a serene garden break. Short walks, big flavors, and layers of history.\nSave this for your next DTLA wander and tell me what you’d add.\n\n#LosAngeles #LittleTokyo #JapaneseAmericanNationalMuseum #FugetsuDo #JapaneseVillagePlaza","prior_receipt_at":"2026-11-18T20:45:18.055Z","updated_at":"2026-12-21 03:59:17.106381+00"}]''')
KEY="SM_4630_Original_Held_Slide_Stage_v1"
REC=re.compile(r"rec[A-Za-z0-9]{14}\Z")
DRIVE=re.compile(r"[A-Za-z0-9_-]{10,200}\Z")
TYPE={"Facebook":"Facebook Photo Set","Instagram":"Instagram Carousel"}
OUT="id,airtable_record_id,output_number,content_profile_id,content_item_id,output_title,output_caption,output_hashtags,platform,platform_output_type,updated_at,output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,publish_retry_eligible,publish_hold_reason,publish_hold_source,test_run_id,published_at,platform_post_url,platform_publish_response,studio_scheduled_at,scheduled_post_date,youtube_scheduled_publish_at,image_count,image_output_selected,aspect_ratio,selected_clip_count,selected_assets,render_clip_list,production_approved_at,repair_marker:error_messages->SM_False_Changes_Requested_Recovery_2563,approval:error_messages->SM_Factory_Supabase_Approval_Receipt,held_approval:error_messages->SM_Factory_Held_Review_Receipt,lock:error_messages->Publish_Locked_At,started:error_messages->Publish_Started_At,attempt:error_messages->Last_Publish_Attempt_At,dispatch:error_messages->Studio_Publish_Dispatch_At,provider_post:error_messages->Platform_Post_ID,provider_media:error_messages->Platform_Media_ID,provider_parent:error_messages->IG_Carousel_Parent_Container_ID,creative:error_messages->SM_2618_Creative_QA_Hold,review_hold:error_messages->Factory_Review_Handoff_Safety_Hold_At"
ASSET="airtable_record_id,google_drive_file_id,active,do_not_use,asset_status,media_class,rights_status:metadata->>rights_status,profile:metadata->>content_profile_airtable_id,transfer:metadata->>studio_transfer_id"
SLIDE="airtable_record_id,current_order,deleted_from_carousel,fields"
COUNTS={"calls":0,"rows":0,"bytes":0}
def need(ok,why):
    if not ok:raise ValueError(why)
def exact_map(rows,k):
    need(isinstance(rows,list),"response_shape")
    out={}
    for r in rows:
        need(r.get(k) and r[k] not in out,"ambiguous_identity");out[r[k]]=r
    return out
def read(q,table,params,cap):
    COUNTS["calls"]+=1
    need(COUNTS["calls"]<=12,"call_budget")
    rows=q.request(table+"?"+urlencode({**params,"limit":str(cap+1)}))
    need(isinstance(rows,list) and len(rows)<=cap,"row_budget")
    COUNTS["rows"]+=len(rows)
    COUNTS["bytes"]+=len(json.dumps(rows,separators=(",",":")).encode())
    need(COUNTS["rows"]<=96 and COUNTS["bytes"]<=512*1024,"egress_budget")
    return rows
def indexed(q,table,key,vals,select,cap):
    vals=sorted(set(vals))
    if not vals:return []
    need(len(vals)<=cap and all(re.fullmatch(r"[A-Za-z0-9_-]+",v) for v in vals),"scope")
    return read(q,table,{key:"in.("+",".join(vals)+")","select":select},cap)
def ident(c):
    return (c.get("url") or c.get("src"),c.get("google_drive_file_id") or c.get("googleDriveFileId"),c.get("media_asset_record_id") or c.get("mediaAssetRecordId"),c.get("order"))
def validate(r,t):
    need((r.get("id"),r.get("airtable_record_id"),r.get("output_number"),r.get("content_profile_id"),r.get("content_item_id"),r.get("platform"))==(t["id"],t["rid"],t["n"],t["profile"],t["parent"],t["platform"]),"identity_drift")
    need(r.get("platform_output_type")==TYPE[t["platform"]] and r.get("output_status")=="In Production" and r.get("render_status")=="Native Photo Route" and not r.get("review_status") and r.get("publish_status")=="Not Ready","lifecycle")
    need(r.get("do_not_publish") is True and r.get("auto_publish_enabled") is False and not any(r.get(k) for k in ("publish_hold_reason","publish_hold_source","test_run_id","published_at","platform_post_url","platform_publish_response","studio_scheduled_at","scheduled_post_date","youtube_scheduled_publish_at","lock","started","attempt","dispatch","provider_post","provider_media","provider_parent","creative","review_hold","held_approval","production_approved_at")),"protected_hold_or_provider")
    need(datetime.datetime.fromisoformat(str(r.get("updated_at") or "").replace("Z","+00:00"))==datetime.datetime.fromisoformat(t["updated_at"]),"output_revision_changed")
    m=r.get("repair_marker") or {}
    need(m.get("issue")==2563 and m.get("operation")=="false_human_revision_reclassification" and m.get("reason")=="production_media_recovery_required" and m.get("publishing_authorized") is False,"repair_marker")
    need(r.get("output_caption")==t["caption"] and r.get("aspect_ratio")=="4:5" and r.get("image_count")==r.get("selected_clip_count")==4 and r.get("image_output_selected") is True,"metadata_drift")
    selected=r.get("selected_assets") or {}
    need(selected.get("authority")=="studio_owner_uploaded_exact_source" and selected.get("aspect_ratio")=="4:5","selection_authority")
    cs=selected.get("selected_clips");rs=r.get("render_clip_list")
    need(isinstance(cs,list) and isinstance(rs,list) and len(cs)==len(rs)==4,"manifest")
    need([c.get("source_asset_id") for c in cs]==t["source"] and [c.get("asset_name") or c.get("name") or c.get("filename") for c in cs]==t["names"],"source_drift")
    need(REC.fullmatch(str(selected.get("production_request_record_id") or "")),"request_id")
    for i,(c,v) in enumerate(zip(cs,rs),1):
        url,fid,family,order=ident(c)
        need(ident(v)==(url,fid,family,i) and order==i and DRIVE.fullmatch(str(fid)) and REC.fullmatch(str(family)) and c.get("aspect_ratio")=="4:5","exact_manifest")
        u=urlparse(str(url));need(u.scheme=="https" and u.netloc=="media.chicagoshining.com" and u.path==f"/studio/previews/lettered/{t['rid']}/{i-1}.jpg" and not u.query and not u.fragment,"exact_final_url")
    need(all(len({ident(c)[i] for c in cs})==4 for i in range(3)),"duplicate_originals")
    return cs
def sid(rid,i):
    return "rec"+hashlib.sha256(f"studio-gallery-2873:{rid}:{i}".encode()).hexdigest()[:14]
def owned(a,p):
    return bool(a and a.get("active") is True and a.get("do_not_use") is False and a.get("asset_status")=="Available" and a.get("media_class")=="Image" and a.get("rights_status")=="Owned" and a.get("profile")==p)
def slide_rows(t,parent,cs,hashes,r):
    need(len(cs)==len(hashes)==4 and len(set(hashes))==4 and all(re.fullmatch(r"[a-f0-9]{64}",h) for h in hashes),"byte_proof")
    fp=hashlib.sha256(json.dumps([[ident(c),c.get("source_asset_id"),h] for c,h in zip(cs,hashes)],separators=(",",":")).encode()).hexdigest()
    rows=[]
    for i,(c,h) in enumerate(zip(cs,hashes),1):
        url,drive,family,_=ident(c)
        fields={"Platform Output":[t["rid"]],"PO_Output_ID":[t["n"]],"Content Item":[parent],"Slide Number":i,"Current Order":i,"Slide Name":t["names"][i-1],"Is Cover":i==1,"Deleted From Carousel":False,"Platform":t["platform"],"Aspect Ratio":"4:5","Final Image URL":url,"Current Image URL":url,"Asset_4x5_Public_URL":url,"Asset_4x5_Public_Status":"Ready","IG_Public_Asset_URL":url,"IG_Public_Asset_Status":"Ready","Google Drive File ID":drive,"Asset_Family_Key":family,"Review Status":"Pending Review","Shared_Asset_Approved":False,"Approved For Final":False,KEY:{"request_id":r["selected_assets"]["production_request_record_id"],"source_asset_id":c["source_asset_id"],"sha256":h,"package_sha256":fp,"technical_only":True,"human_approval_required":True,"publishing_authorized":False}}
        rows.append({"airtable_record_id":sid(t["rid"],i),"current_order":i,"deleted_from_carousel":False,"fields":fields})
    return rows,fp
def no_existing(rows):
    need(rows==[],"existing_linked_slide_requires_reconciliation")
NEW_TAGS="#Chicago #CloudGate #MillenniumPark #ChicagoShining #ChicagoPhotography"
NEW_CAPTION="Take a moment for Cloud Gate. The Bean’s mirrored curves offer a different view of Chicago with every step. Swipe through four perspectives from Millennium Park, and save this for your next downtown wander.\n\n"+NEW_TAGS

def caption_patch(r):
    need(r.get("output_number")==10356 and r.get("output_caption")==TARGETS[0]["caption"] and r.get("output_title")=="Cloud Gate Calm Plan","caption_scope")
    tags=r.get("output_hashtags")
    if isinstance(tags,str):
        need("MuseumMile" in tags and "NYC" in tags,"hashtag_drift");replacement=NEW_TAGS
    elif isinstance(tags,list):
        need("MuseumMile" in " ".join(tags) and "NYC" in " ".join(tags),"hashtag_drift");replacement=NEW_TAGS.split()
    else:raise ValueError("hashtag_shape")
    return {"output_caption":NEW_CAPTION,"output_hashtags":replacement,"updated_at":datetime.datetime.now(datetime.timezone.utc).isoformat()}

def selftest():
    assert {t["n"] for t in TARGETS}=={10356,10782,10784,10790}
    assert len({t["id"] for t in TARGETS})==4
    t=TARGETS[0];cs=[{"url":f"https://media.chicagoshining.com/studio/previews/lettered/{t['rid']}/{i-1}.jpg","google_drive_file_id":f"drive_file_{i}","media_asset_record_id":f"rec{i:014d}","order":i,"aspect_ratio":"4:5","source_asset_id":t["source"][i-1],"asset_name":t["names"][i-1]} for i in range(1,5)]
    r={"id":t["id"],"airtable_record_id":t["rid"],"output_number":t["n"],"content_profile_id":t["profile"],"content_item_id":t["parent"],"platform":t["platform"],"platform_output_type":TYPE[t["platform"]],"output_status":"In Production","render_status":"Native Photo Route","publish_status":"Not Ready","updated_at":t["updated_at"],"do_not_publish":True,"auto_publish_enabled":False,"repair_marker":{"issue":2563,"operation":"false_human_revision_reclassification","reason":"production_media_recovery_required","publishing_authorized":False},"output_caption":t["caption"],"aspect_ratio":"4:5","image_count":4,"selected_clip_count":4,"image_output_selected":True,"selected_assets":{"authority":"studio_owner_uploaded_exact_source","aspect_ratio":"4:5","production_request_record_id":"rec12345678901234","selected_clips":cs},"render_clip_list":cs}
    assert validate(r,t)==cs
    patch=caption_patch({**r,"output_title":"Cloud Gate Calm Plan","output_hashtags":"#NYC #MuseumMile #TheMet #Guggenheim #CooperHewitt"})
    assert set(patch)=={"output_caption","output_hashtags","updated_at"} and "MuseumMile" not in patch["output_caption"] and "Cloud Gate" in patch["output_caption"]
    for bad in ({**r,"do_not_publish":False},{**r,"started":"yes"},{**r,"output_caption":"other"},{**r,"render_clip_list":cs[::-1]},{**r,"review_status":"Approved"}):
        try:validate(bad,t)
        except ValueError:pass
        else:raise AssertionError("unsafe_admission")
    rows,fp=slide_rows(t,"rec12345678901234",cs,[str(i)*64 for i in range(1,5)],r)
    assert len(rows)==4 and len({s["airtable_record_id"] for s in rows})==4 and all(s["fields"]["Approved For Final"] is False and s["fields"]["Shared_Asset_Approved"] is False and s["fields"][KEY]["publishing_authorized"] is False for s in rows)
    assert slide_rows(t,"rec12345678901234",cs,[str(i)*64 for i in range(1,5)],r)==(rows,fp)
    try:no_existing(rows)
    except ValueError:pass
    else:raise AssertionError("duplicate_write")
    print("ISSUE4630_HELD_SLIDE_FIXTURE_PASS")
def main(args):
    from dotenv import load_dotenv
    import requests
    from PIL import Image,ImageOps
    base=Path.cwd()/"Services"/"pipeline-runner"/"service";load_dotenv(base/".env",override=False)
    if not os.environ.get("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    spec=importlib.util.spec_from_file_location("qualification",args.qualifier);q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    need(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT,"wrong_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as governor
    need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),"governor_unavailable")
    health=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    need(health.get("ok") is True and health.get("studio_write_source")==health.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    ids=[t["id"] for t in TARGETS]
    def allowed():
        need(not governor.recovery_read_only_active() and not governor.circuit_open(),"governor_unavailable")
    with governor.resource_slot("recovery_media_stage",key="issue4630-four-held-native-slide-stage",limit=1,wait_seconds=0):
        allowed();before=exact_map(indexed(q,"platform_outputs","id",ids,OUT,4),"id")
        plans={}
        for t in TARGETS:
            r=before[t["id"]];cs=validate(r,t)
            plans[t["n"]]=(t,r,cs)
        p=exact_map(indexed(q,"content_profiles","id",[t["profile"] for t in TARGETS],"id,airtable_record_id",2),"id")
        parents=exact_map(indexed(q,"content_items","id",[t["parent"] for t in TARGETS],"id,airtable_record_id,content_profile_id",3),"id")
        fam=exact_map(indexed(q,"media_assets","airtable_record_id",[ident(c)[2] for _,_,cs in plans.values() for c in cs],ASSET,16),"airtable_record_id")
        variants=exact_map(indexed(q,"media_assets","google_drive_file_id",[ident(c)[1] for _,_,cs in plans.values() for c in cs if fam.get(ident(c)[2],{}).get("google_drive_file_id")!=ident(c)[1]],ASSET,16),"google_drive_file_id")
        # Existing linked inventory is exact and complete; only run once the
        # reviewed partial GIN index on (fields->'PO_Output_ID') is installed.
        link_or="("+",".join("fields->PO_Output_ID.cs."+json.dumps([t["n"]],separators=(",",":")) for t in TARGETS)+")"
        no_existing(read(q,"carousel_slides",{"deleted_from_carousel":"eq.false","or":link_or,"select":"airtable_record_id"},16))
        g=GoogleDriveClient();allrows=[];proof=[]
        for _,(t,r,cs) in plans.items():
            allowed();profile=p[t["profile"]]["airtable_record_id"];parent=parents[t["parent"]]
            need(REC.fullmatch(profile) and REC.fullmatch(parent["airtable_record_id"]) and parent["content_profile_id"]==t["profile"],"parent_profile")
            hashes=[]
            for c in cs:
                allowed();url,fid,family,_=ident(c);a=fam.get(family)
                need(owned(a,profile),"source_rights")
                if a.get("google_drive_file_id")!=fid:
                    v=variants.get(fid)
                    need(owned(v,profile) and c.get("source")=="studio_platform_variant" and str(v.get("transfer") or "").startswith("ITEM4-VARIANT-") and str(v.get("transfer") or "").endswith("-"+c["source_asset_id"]+"-4x5"),"variant_lineage")
                q.owner(g,fid)
                raw=bytearray()
                with requests.get(url,stream=True,allow_redirects=False,timeout=(10,15)) as response:
                    need(response.status_code==200,"cdn")
                    for b in response.iter_content(65536):
                        raw.extend(b);need(len(raw)<=12*1024*1024,"image_budget")
                with Image.open(io.BytesIO(raw)) as im:
                    need(im.format=="JPEG" and im.size==(1080,1350),"geometry");im.verify()
                with Image.open(io.BytesIO(raw)) as im:im.load()
                hashes.append(hashlib.sha256(raw).hexdigest())
            rows,fp=slide_rows(t,parent["airtable_record_id"],cs,hashes,r)
            allrows+=rows;proof.append({"output":t["n"],"package_sha256":fp,"images":hashes,"output_revision":r["updated_at"]})
        allowed();need(exact_map(indexed(q,"platform_outputs","id",ids,OUT,4),"id")==before,"output_changed")
        corrected=caption_patch(before[TARGETS[0]["id"]])
        need(indexed(q,"carousel_slides","airtable_record_id",[x["airtable_record_id"] for x in allrows],"airtable_record_id",16)==[],"deterministic_ids_already_exist")
        # One insert, no duplicate overwrite and no retry after an uncertain
        # response. Readback by indexed deterministic ID, not another JSON scan.
        allowed();COUNTS["calls"]+=1
        k=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
        res=requests.request("POST",q.PROJECT+"/rest/v1/carousel_slides",params={"on_conflict":"airtable_record_id"},headers={"apikey":k,"Authorization":"Bearer "+k,"Prefer":"resolution=ignore-duplicates,return=minimal"},json=allrows,timeout=25,allow_redirects=False)
        need(res.ok,"slide_insert_unconfirmed_no_replay")
        actual=indexed(q,"carousel_slides","airtable_record_id",[x["airtable_record_id"] for x in allrows],SLIDE,16)
        need(exact_map(actual,"airtable_record_id")==exact_map(allrows,"airtable_record_id"),"exact_slide_readback_unconfirmed")
        r=before[TARGETS[0]["id"]];allowed();COUNTS["calls"]+=1
        need(COUNTS["calls"]<=11,"call_budget")
        res=requests.request("PATCH",q.PROJECT+"/rest/v1/platform_outputs",params={"id":"eq."+r["id"],"updated_at":"eq."+r["updated_at"],"do_not_publish":"eq.true","auto_publish_enabled":"eq.false","output_status":"eq.In Production","published_at":"is.null","studio_scheduled_at":"is.null","select":"id,output_caption,output_hashtags"},headers={"apikey":k,"Authorization":"Bearer "+k,"Prefer":"return=representation"},json=corrected,timeout=20,allow_redirects=False)
        need(res.ok,"caption_patch_unconfirmed_no_replay")
        ack=res.json();need(isinstance(ack,list) and len(ack)==1 and ack[0].get("id")==r["id"] and ack[0].get("output_caption")==corrected["output_caption"] and ack[0].get("output_hashtags")==corrected["output_hashtags"],"caption_patch_response")
        COUNTS["rows"]+=len(ack);COUNTS["bytes"]+=len(json.dumps(ack).encode())
        after=exact_map(indexed(q,"platform_outputs","id",ids,OUT,4),"id")
        expected={**before,r["id"]:{**r,**corrected}}
        # Database-managed timestamp serialization may differ; all other
        # selected fields (including hold, receipt, status, schedule) must equal.
        for uid,data in expected.items():
            need(all(after[uid].get(k)==v for k,v in data.items() if uid!=r["id"] or k!="updated_at"),"output_state_changed")
        need(after[r["id"]]["updated_at"]!=r["updated_at"],"caption_revision_unverified")
        print("ISSUE4630_HELD_SLIDE_RECEIPT="+json.dumps({"proof":proof,"staged_outputs":len(proof),"staged_slides":len(actual),"db":COUNTS,"output_caption_writes":1,"hold_releases":0,"approval_actions":0,"schedule_actions":0,"provider_writes":0},separators=(",",":")),flush=True)
if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("--self-test",action="store_true");a.add_argument("--qualifier");args=a.parse_args()
    selftest()
    if not args.self_test:main(args)
