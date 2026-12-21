"""#4630 technical staging of four exact previously provider-held originals; no provider actions, hold release, approval, schedule, or output writes. Existing AP0C/preflight receipts are preserved; independent provider disposition remains required. Bounded indexed read and exact deterministic insert/readback only."""
import argparse, datetime, hashlib, importlib.util, io, json, os, re, sys, time
from pathlib import Path
from urllib.parse import urlencode, urlparse

TARGETS=json.loads(r'''[{"id":"20e952fe-1aba-43af-a3ee-99520ebc094f","n":10635,"platform":"Instagram","profile":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","reason":"provider_reconciliation_required","rid":"recRUDVEZnps4kAAb","parent":"2d6c9d77-9459-42d1-b907-4ca49970eded","source":["52ef4d74cf5547c393","e49c56b97b0d497293","442b48ad0c4c4d268d","36c8a7da2cf64859a4"],"names":["Wynwood-Walls-13__4x5__fill-crop-v2.jpg","Wynwood-Walls-12__4x5__fill-crop-v2.jpg","Wynwood-Walls-11__4x5__fill-crop-v2.jpg","Wynwood-Walls-10__4x5__fill-crop-v2.jpg"],"caption":"Chasing textures in Wynwood? Start with the legendary open-air murals, duck into gallery shows, then dive deeper at the Museum of Graffiti. If you can, hit Second Saturday to see the neighborhood pulse with new color. Save this for your next Miami art day and tell us which wall you’d post first.\n#Miami #Wynwood #WynwoodWalls #StreetArt #TravelMiami","updated_at":"2026-12-21 10:46:29.530333+00","attempt":"2026-11-19T21:30:54Z","prior_receipt_at":null},{"id":"86bfe6a0-90a3-427b-9bd5-a67f55296328","n":10678,"platform":"Instagram","profile":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","reason":"provider_reconciliation_required","rid":"recT7rcahHGbyfXYE","parent":"98027653-dd14-42a7-9046-ba07e8d5bf2e","source":["415c51d7a23c434cab","794d5f42391e47bc8b","92c91bb4d2484a63af","576f2788367d4b9abc"],"names":["P-rez-Art-Museum-Miami-11__4x5__fill-crop-v2.jpg","P-rez-Art-Museum-Miami-9__4x5__fill-crop-v2.jpg","P-rez-Art-Museum-Miami-8__4x5__fill-crop-v2.jpg","P-rez-Art-Museum-Miami-6__4x5__fill-crop-v2.jpg"],"caption":"Meet me in the shade: the breezeway at Pérez Art Museum Miami is a blissful pause—lush hanging gardens, swings over Biscayne Bay, and that iconic canopy framing the water. A perfect cool-down before the galleries.\nSave this for your next Miami wander and tell me your favorite bay view spot. 🌴\n#Miami #PAMM #BiscayneBay #MiamiMuseums #TravelFlorida","updated_at":"2026-12-21 10:46:29.671587+00","attempt":"2026-11-20T10:30:35Z","prior_receipt_at":null},{"id":"c4de52eb-1844-43b9-92cb-7041fb602d6c","n":10746,"platform":"Facebook","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","reason":"provider_preflight_required","rid":"recYwmeX3Oke0hYXR","parent":"8f3a11e1-acbd-4f3b-9d78-8bd273dda240","source":["7483db8c9e9745889d","762833df1a3545c5ba","ad7c51235bbb40cbaf","ed796b191a4b46eeae"],"names":["Los-Angeles-Union-Station-11__4x5__fill-crop-v2.jpg","Los-Angeles-Union-Station-10__4x5__fill-crop-v2.jpg","Los-Angeles-Union-Station-9__4x5__fill-crop-v2.jpg","Los-Angeles-Union-Station-8__4x5__fill-crop-v2.jpg"],"caption":"From soaring chandeliers to subway rush, LA’s Union Station stacks eras on top of each other. Start in the grand waiting room, peek at preserved Art Deco details, wander over to Olvera Street for old-town vibes, then ride the Metro beneath it all. Save this for your next downtown walkabout.\n#LosAngeles #UnionStation #OlveraStreet #LAMetro #Travel","updated_at":"2026-12-21 10:46:29.909798+00","attempt":null,"prior_receipt_at":null},{"id":"3c8603e6-10f2-48ae-9683-0af72dea5ce0","n":10821,"platform":"Instagram","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","reason":"provider_reconciliation_required","rid":"recOKxetxFH2qYJX6","parent":"28c02907-f8aa-4bfe-8f63-e31dcb2a28c8","source":["cdc8f37a1a2c475f95","7cb1f625e0084550bd","73c58f6e14924efbb4","83320c8cb5f24459ba"],"names":["Runyon-Canyon-Park-9__4x5__fill-crop-v2.jpg","Runyon-Canyon-Park-8__4x5__fill-crop-v2.jpg","Runyon-Canyon-Park-7__4x5__fill-crop-v2.jpg","Runyon-Canyon-Park-6__4x5__fill-crop-v2.jpg"],"caption":"Chasing first light in LA? Start at Runyon, swing by Griffith’s terraces, climb to the Wisdom Tree, and end at the Hollywood Bowl Overlook. Big views, cool air, and that golden-hour calm—perfect before the city wakes.\nSave this for your next sunrise run and tell me your favorite dawn spot.\n#LosAngeles #RunyonCanyon #GriffithObservatory #WisdomTree #MulhollandDrive","updated_at":"2026-12-21 10:46:30.308213+00","attempt":"2026-11-20T00:34:10Z","prior_receipt_at":null}]''')
KEY="SM_4630_Provider_Held_Slide_Stage_v2"
REC=re.compile(r"rec[A-Za-z0-9]{14}\Z")
DRIVE=re.compile(r"[A-Za-z0-9_-]{10,200}\Z")
TYPE={"Facebook":"Facebook Photo Set","Instagram":"Instagram Carousel"}
OUT="id,airtable_record_id,output_number,content_profile_id,content_item_id,output_title,output_caption,output_hashtags,platform,platform_output_type,updated_at,output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,publish_retry_eligible,publish_hold_reason,publish_hold_source,test_run_id,published_at,platform_post_url,platform_publish_response,studio_scheduled_at,scheduled_post_date,youtube_scheduled_publish_at,image_count,image_output_selected,aspect_ratio,selected_clip_count,selected_assets,render_clip_list,production_approved_at,repair_marker:error_messages->SM_False_Changes_Requested_Recovery_2563,approval:error_messages->SM_Factory_Supabase_Approval_Receipt,held_approval:error_messages->SM_Factory_Held_Review_Receipt,lock:error_messages->Publish_Locked_At,started:error_messages->Publish_Started_At,attempt:error_messages->Last_Publish_Attempt_At,dispatch:error_messages->Studio_Publish_Dispatch_At,provider_post:error_messages->Platform_Post_ID,provider_media:error_messages->Platform_Media_ID,provider_parent:error_messages->IG_Carousel_Parent_Container_ID,creative:error_messages->SM_2618_Creative_QA_Hold,review_hold:error_messages->Factory_Review_Handoff_Safety_Hold_At,preflight:error_messages->Studio_Overdue_Preflight_Repair_20261120,attempt_count:error_messages->Publish_Attempt_Count,dispatch_count:error_messages->Studio_Publish_Dispatch_Count,last_stage:error_messages->>IG_Carousel_Last_Completed_Stage,error_stage:error_messages->>IG_Carousel_Error_Stage,error_message:error_messages->>IG_Carousel_Error_Message"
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
    need(r.get("do_not_publish") is True and r.get("auto_publish_enabled") is False and not any(r.get(k) for k in ("publish_hold_reason","publish_hold_source","test_run_id","published_at","platform_post_url","platform_publish_response","studio_scheduled_at","scheduled_post_date","youtube_scheduled_publish_at","provider_post","provider_media","provider_parent","creative","review_hold","held_approval","production_approved_at")),"protected_hold_or_provider")
    need(datetime.datetime.fromisoformat(str(r.get("updated_at") or "").replace("Z","+00:00"))==datetime.datetime.fromisoformat(t["updated_at"]),"output_revision_changed")
    m=r.get("repair_marker") or {}
    need(m.get("issue")==2563 and m.get("operation")=="false_human_revision_reclassification" and m.get("reason")==t["reason"] and m.get("publishing_authorized") is False,"repair_marker")
    historical=r.get("preflight") or {}
    if t.get("attempt"):
        need(r.get("lock")==r.get("started")==r.get("attempt")==t["attempt"] and r.get("dispatch") and r.get("attempt_count")==1 and r.get("dispatch_count")==2 and r.get("last_stage")=="None" and r.get("error_stage")=="AP0C Asset Preparation" and r.get("error_message")=="AP0C found no C9 final slides for this output." and historical.get("reason")=="AP0C failed before provider creation: zero C9 carousel_slides records for original approved output" and historical.get("no_external_creation_identity_found") is True,"exact_historical_ap0c")
    else:
        # Exact saved scheduler dispatch stamp exists, but attempt and dispatch counters are zero.
        # This is technical media-only staging; preserve the stamp and provider hold.
        need(not any(r.get(k) for k in ("lock","started","attempt")) and r.get("dispatch")=="2026-11-21T01:00:58.283Z" and r.get("attempt_count")==0 and r.get("dispatch_count")==0 and historical.get("no_provider_call_executed") is True and historical.get("provider_publication_unverified") is True and historical.get("reason")=="native Facebook Photo Set missing prepared carousel slides","exact_fb_preflight")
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
def selftest():
    assert {t["n"] for t in TARGETS}=={10635,10678,10746,10821}
    assert len({t["id"] for t in TARGETS})==4
    t=TARGETS[0];cs=[{"url":f"https://media.chicagoshining.com/studio/previews/lettered/{t['rid']}/{i-1}.jpg","google_drive_file_id":f"drive_file_{i}","media_asset_record_id":f"rec{i:014d}","order":i,"aspect_ratio":"4:5","source_asset_id":t["source"][i-1],"asset_name":t["names"][i-1]} for i in range(1,5)]
    r={"id":t["id"],"airtable_record_id":t["rid"],"output_number":t["n"],"content_profile_id":t["profile"],"content_item_id":t["parent"],"platform":t["platform"],"platform_output_type":TYPE[t["platform"]],"output_status":"In Production","render_status":"Native Photo Route","publish_status":"Not Ready","updated_at":t["updated_at"],"do_not_publish":True,"auto_publish_enabled":False,"repair_marker":{"issue":2563,"operation":"false_human_revision_reclassification","reason":t["reason"],"publishing_authorized":False},"lock":t["attempt"],"started":t["attempt"],"attempt":t["attempt"],"dispatch":"fixture","attempt_count":1,"dispatch_count":2,"last_stage":"None","error_stage":"AP0C Asset Preparation","error_message":"AP0C found no C9 final slides for this output.","preflight":{"reason":"AP0C failed before provider creation: zero C9 carousel_slides records for original approved output","no_external_creation_identity_found":True},"output_caption":t["caption"],"aspect_ratio":"4:5","image_count":4,"selected_clip_count":4,"image_output_selected":True,"selected_assets":{"authority":"studio_owner_uploaded_exact_source","aspect_ratio":"4:5","production_request_record_id":"rec12345678901234","selected_clips":cs},"render_clip_list":cs}
    assert validate(r,t)==cs
    for bad in ({**r,"do_not_publish":False},{**r,"provider_parent":"unknown"},{**r,"started":"yes"},{**r,"output_caption":"other"},{**r,"render_clip_list":cs[::-1]},{**r,"review_status":"Approved"}):
        try:validate(bad,t)
        except ValueError:pass
        else:raise AssertionError("unsafe_admission")
    # Exact FB scheduler timestamp without provider attempt is admissible only for held staging.
    ft=next(x for x in TARGETS if x["n"]==10746)
    fc=[{**c,"url":f"https://media.chicagoshining.com/studio/previews/lettered/{ft['rid']}/{i-1}.jpg","source_asset_id":ft["source"][i-1],"asset_name":ft["names"][i-1]} for i,c in enumerate(cs,1)]
    fr={**r,"id":ft["id"],"airtable_record_id":ft["rid"],"output_number":ft["n"],"content_profile_id":ft["profile"],"content_item_id":ft["parent"],"platform":"Facebook","platform_output_type":TYPE["Facebook"],"updated_at":ft["updated_at"],"repair_marker":{**r["repair_marker"],"reason":ft["reason"]},"lock":None,"started":None,"attempt":None,"dispatch":"2026-11-21T01:00:58.283Z","attempt_count":0,"dispatch_count":0,"preflight":{"no_provider_call_executed":True,"provider_publication_unverified":True,"reason":"native Facebook Photo Set missing prepared carousel slides"},"output_caption":ft["caption"],"selected_assets":{**r["selected_assets"],"selected_clips":fc},"render_clip_list":fc}
    assert validate(fr,ft)==fc
    for bad in ({**fr,"attempt_count":1},{**fr,"dispatch":"different"},{**fr,"started":"started"},{**fr,"preflight":{**fr["preflight"],"no_provider_call_executed":False}}):
        try:validate(bad,ft)
        except ValueError:pass
        else:raise AssertionError("unsafe_fb_admission")
    rows,fp=slide_rows(t,"rec12345678901234",cs,[str(i)*64 for i in range(1,5)],r)
    assert len(rows)==4 and len({s["airtable_record_id"] for s in rows})==4 and all(s["fields"]["Approved For Final"] is False and s["fields"]["Shared_Asset_Approved"] is False and s["fields"][KEY]["publishing_authorized"] is False for s in rows)
    assert slide_rows(t,"rec12345678901234",cs,[str(i)*64 for i in range(1,5)],r)==(rows,fp)
    try:no_existing(rows)
    except ValueError:pass
    else:raise AssertionError("duplicate_write")
    print("ISSUE4630_PROVIDER_HELD_SLIDE_FIXTURE_PASS")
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
    with governor.resource_slot("recovery_media_stage",key="issue4630-provider-held-native-slide-stage",limit=1,wait_seconds=0):
        allowed();before=exact_map(indexed(q,"platform_outputs","id",ids,OUT,4),"id")
        plans={}
        for t in TARGETS:
            r=before[t["id"]];cs=validate(r,t)
            plans[t["n"]]=(t,r,cs)
        p=exact_map(indexed(q,"content_profiles","id",[t["profile"] for t in TARGETS],"id,airtable_record_id",2),"id")
        parents=exact_map(indexed(q,"content_items","id",[t["parent"] for t in TARGETS],"id,airtable_record_id,content_profile_id",4),"id")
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
        need(indexed(q,"carousel_slides","airtable_record_id",[x["airtable_record_id"] for x in allrows],"airtable_record_id",16)==[],"deterministic_ids_already_exist")
        # One insert, no duplicate overwrite and no retry after an uncertain
        # response. Readback by indexed deterministic ID, not another JSON scan.
        allowed();COUNTS["calls"]+=1
        k=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
        res=requests.request("POST",q.PROJECT+"/rest/v1/carousel_slides",params={"on_conflict":"airtable_record_id"},headers={"apikey":k,"Authorization":"Bearer "+k,"Prefer":"resolution=ignore-duplicates,return=minimal"},json=allrows,timeout=25,allow_redirects=False)
        need(res.ok,"slide_insert_unconfirmed_no_replay")
        actual=indexed(q,"carousel_slides","airtable_record_id",[x["airtable_record_id"] for x in allrows],SLIDE,16)
        need(exact_map(actual,"airtable_record_id")==exact_map(allrows,"airtable_record_id"),"exact_slide_readback_unconfirmed")
        after=exact_map(indexed(q,"platform_outputs","id",ids,OUT,4),"id")
        need(after==before,"output_state_changed")
        print("ISSUE4630_PROVIDER_HELD_SLIDE_RECEIPT="+json.dumps({"proof":proof,"staged_outputs":len(proof),"staged_slides":len(actual),"db":COUNTS,"output_caption_writes":0,"hold_releases":0,"approval_actions":0,"schedule_actions":0,"provider_writes":0},separators=(",",":")),flush=True)
if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("--self-test",action="store_true");a.add_argument("--qualifier");args=a.parse_args()
    selftest()
    if not args.self_test:main(args)


