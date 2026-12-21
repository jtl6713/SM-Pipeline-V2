"""Owner-authorized singleton correction of original TikTok #12893 only.
No parent or sibling writes, no publish/approval/rebooking, no paid retry.
Canonical output CAS owns a durable reserved->received->upload_reserved->committed
marker. Any ambiguous/accepted prior mutation refuses a fresh invocation."""
import copy,hashlib,io,json,math,os,re,sys,time
from datetime import datetime,timezone
from pathlib import Path
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
LOCAL="http://127.0.0.1:3350"; CDN="https://media.chicagoshining.com/"
OID="20dc7cb5-ee2c-454b-b161-3676a74686fe"; RID="recmyjHSI1tcZSVHW"; NUM=12893
PARENT="b66b4e8d-a037-4996-84eb-0d5c0b35d034"; PKEY="recNr0Y3Ek9Asz2vI"
REQ="deedf7fd-8dde-4b1b-ba0f-b5554790cc2b"; RKEY="recUeYnYIXND2T7uu"; JOB="spj-c40fa63aff10"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"; PROFILE_KEY="recF7UAn0LkMZZrWZ"; DEST="rec4h9FOMKDnGtErk"
HELD={12894,13200,13201,13202}; APPROVED=12892; BRAND="LA Shining"
OLD=(("recqspBv8vwsDNeFu","1g8cL6l7cck9PURlDmcKpjBMyuXwNWgot","Grand-Central-Market-3__9x16__fill-crop-v2.jpg"),("recRbJNRVWZ2eUqHp","13Ro5-3eZ_2FWj9nsTpk_R4t-4QX_Ure3","Grand-Central-Market-1__9x16__fill-crop-v2.jpg"))
# num, raw catalog, raw Drive, exact prepared variant, variant Drive, source ID, donor
SOURCES=((1,"recVLm053TA1VHkSr","1k8KVzEa5rR_fdTHRzMwvSybAXQ1AYIrE","recK7bpQHGjIlIv7W","17HDvegeaBG4Elt-io_XEhdjgV00XNpV3","f519f1f3ddc345ef80","recUqgcqA8ouO0Cjw"),(4,"recgi2oRREkNrMgV1","1G58v5V3OLWASsj8nqnNDx5dbRG0eNBrP","recY3zgUQQOFF2KvA","1VIsrOzpHhIyCvJkS5kjsfCtsOyG3Ga7w","5f10ece26119499b98","recNnIyUFaXyaGQI5"))
OLD_VOICE_ID="1rU4LBDQJthWaBJGQ8N8DXAZL15CjOMTO"; OLD_VOICE_URL="https://drive.google.com/uc?id="+OLD_VOICE_ID+"&export=download"
OLD_VOICE_SHA="2f76f61bd8ac8e7a330a6fb1d3ad1442022176ca26d01e8946a8ee14ffc7f2da"
OLD_SCRIPT_SHA="63b52dbd672afc1ebcbc5f058e2e8a050845b081c5b93a4f76768403eceaf151"
TEXT="Craving a Little Tokyo snack walk in Los Angeles? From fluffy sweets to savory street bites, this is your sign to explore Japanese flavors around the city. Save this for your next foodie stroll and tell me which snack you’re grabbing first!"
CAPTION=TEXT+"\n\n#LosAngeles #LittleTokyoLA #LAEats #Foodie #Travel"
VOICE="hv8WzBOrsvuSUeIQGOCM"
MUSIC_ID="1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p"; MUSIC_URL="https://drive.google.com/uc?export=download&id="+MUSIC_ID; MUSIC_ASSET="rec2Tv0guQNHkcACP"
RESERVATION="2026-12-15T06:01:00+00:00"; MARK="Studio_Little_Tokyo_Narration_Revision_4632"
FENCES=("production_approved_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","studio_scheduled_at","youtube_scheduled_publish_at","publish_hold_reason","publish_hold_source","test_run_id","publish_asset_url","remotion_job_id","final_file_url","studio_preview_url","remotion_props")
BAG_FENCES=("Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Supabase_Approval_Receipt","Platform_Post_ID","Platform_Media_ID","YouTube_Video_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Attempt_Count","TikTok_Draft_Publish_ID","Studio_R4_Render_Claim_4403","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324","Timing_Status","Timing_Timeline_JSON")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(b):return hashlib.sha256(b).hexdigest()
def digest(v):return sha(json.dumps(v,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode())
def instant(v):return datetime.fromisoformat(v.replace("Z","+00:00"))
def empty(v):return v in (None,"",False,0,"0","false","null",{},[])
def name(spec):return "Little Tokyo "+str(spec[0])+"__9x16__fill-crop-v2.jpg"
def token(v):return isinstance(v,str) and bool(re.fullmatch("[A-Za-z0-9_-]{8,128}",v))
def fences(o,initial):
    bag=o.get("error_messages") or {}
    return (o.get("do_not_publish") is False and o.get("review_status") is None and
         ((o.get("auto_publish_enabled") is None and o.get("publish_status")=="Ready to Publish" and o.get("publish_retry_eligible") is True) if initial else
          (o.get("auto_publish_enabled") is False and o.get("publish_status")=="Not Ready" and o.get("publish_retry_eligible") is False)) and
         instant(o["scheduled_post_date"])==instant(RESERVATION) and not any(not empty(o.get(k)) for k in FENCES) and not any(not empty(bag.get(k)) for k in BAG_FENCES))
def family(p,r,links,siblings):
    j=r.get("production_job") or {}
    need(p.get("id")==PARENT and p.get("airtable_record_id")==PKEY and p.get("production_request_id")==REQ and p.get("content_profile_id")==PROFILE and r.get("id")==REQ and r.get("airtable_record_id")==RKEY and r.get("promoted_content_item_id")==PARENT and r.get("request_status")=="Promoted" and r.get("production_notes")=="origin=autonomous" and j.get("job_id")==JOB and j.get("step")=="render" and j.get("detail")=="Prepared destination complete; independent expired reservation remains fenced" and not j.get("lease_token") and not j.get("selected_photo_identity"),"original_family_changed")
    enabled=[x for x in links if x.get("enabled") is True]
    need(len(links)==9 and len(enabled)==6 and len({x["platform_output_id"] for x in enabled})==6 and all(x.get("content_item_id")==PARENT and x.get("production_request_id")==REQ for x in enabled) and all(x.get("platform_output_id") is None for x in links if x.get("enabled") is not True),"fanout_changed")
    ds=[x for x in enabled if x["platform_output_id"]==OID]
    need(len(ds)==1 and ds[0].get("airtable_record_id")==DEST and ds[0].get("platform")=="TikTok" and ds[0].get("output_type")=="Video Draft" and ds[0].get("aspect_ratio")=="9:16","destination_changed")
    need({x["output_number"] for x in siblings}==HELD|{APPROVED} and all(x.get("content_item_id")==PARENT for x in siblings) and {x["id"] for x in siblings}|{OID}=={x["platform_output_id"] for x in enabled},"siblings_identity")
    for x in siblings:
        if x["output_number"]==APPROVED:
            need(x.get("airtable_record_id")=="recT5B8R0r3CxTPTq" and x.get("output_status")=="Approved for Publishing" and x.get("review_status")=="Approved" and x.get("render_status")=="Rendered" and x.get("final_file_url"),"approved_sibling_changed")
        else:need(x.get("do_not_publish") is True and x.get("publish_hold_reason"),"held_sibling_changed")
def validate(o,p,claims):
    s=o.get("selected_assets") or {}; b=o.get("error_messages") or {}; c=o.get("render_clip_list") or []; prep=s.get("render_prep") or {}
    need((o.get("id"),o.get("airtable_record_id"),o.get("output_number"),o.get("content_item_id"),o.get("content_profile_id"),o.get("platform"),o.get("studio_output_type"),o.get("aspect_ratio"))==(OID,RID,NUM,PARENT,PROFILE,"TikTok","Video Draft","9:16") and o.get("output_title")=="Little Tokyo Snack Walk" and o.get("output_status")=="In Production" and o.get("render_status") is None and o.get("updated_at") and not claims and fences(o,True) and MARK not in b,"lifecycle_or_prior_attempt_no_replay")
    need(o.get("render_total_frames")==900 and s.get("authority")=="studio_owner_uploaded_exact_source" and s.get("production_request_record_id")==RKEY and s.get("production_request_output_record_id")==DEST and s.get("validation_status")=="Valid" and s.get("selection_status")=="Selected" and s.get("target_total_frames")==900 and len(c)==len(s.get("selected_clips") or [])==2 and json.loads(prep["render_clip_list_json"])==c and prep.get("render_status")=="Ready for Render" and prep.get("music_url")==b.get("Music_URL")==MUSIC_URL and b.get("Voiceover_URL")==OLD_VOICE_URL and not prep.get("voiceover_url") and prep.get("brand_text")=="ChicagoShining","original_package_changed")
    for i,(row,sel,old) in enumerate(zip(c,s["selected_clips"],OLD)):
        need((row["mediaAssetRecordId"],row["googleDriveFileId"],row["assetName"])==old and (sel["media_asset_record_id"],sel["google_drive_file_id"],sel["asset_name"])==old and row["startFrame"]==sel["startFrame"]==i*450 and row["durationFrames"]==sel["durationFrames"]==450 and row["url"]==sel["url"] and row["url"].startswith(CDN+"studio/previews/item4/"+RKEY+"/"),"original_clip_changed")
    e=p.get("extras") or {}; old_text=e.get("Voiceover_Script") or ""
    need(sha(old_text.encode())==OLD_SCRIPT_SHA and o.get("output_caption")==old_text+"\n\n#Chicago #ChicagoEats #LittleTokyoChicago #Foodie #Travel" and e.get("Voiceover_URL")==OLD_VOICE_URL and e.get("Voiceover_Google_Drive_File_ID")==OLD_VOICE_ID and e.get("Voiceover_Normalization_Status")=="Normalized","original_wrong_text_or_audio_changed")
    rec=json.loads(e["Voiceover_Normalization_Details"].split("[runner-narration-v1] ",1)[1])
    need(rec.get("audio_sha256")==OLD_VOICE_SHA and rec.get("file_id")==OLD_VOICE_ID and rec.get("content_id")==PKEY and rec.get("profile_id")==PROFILE and rec.get("script_sha256")==OLD_SCRIPT_SHA and rec.get("provider")=="elevenlabs" and len(rec.get("provider_receipts") or [])==1,"original_narration_receipt_changed")
    return rec
def catalog(spec,raw,var):
    n,rid,rd,vid,vd,sid,donor=spec
    for row,aid,drive in ((raw,rid,rd),(var,vid,vd)):
        m=row.get("metadata",{})
        need(row.get("airtable_record_id")==aid and row.get("google_drive_file_id")==drive and row.get("active") is True and row.get("do_not_use") is False and row.get("asset_status")=="Available" and row.get("mime_type")=="image/jpeg" and m.get("rights_status")=="Owned" and m.get("content_profile_airtable_id")==PROFILE_KEY and "little tokyo" in m.get("location","").lower() and "los angeles" in m.get("location","").lower(),"owned_source_identity")
    need(raw.get("asset_name")=="Little Tokyo "+str(n) and raw.get("asset_role")=="Raw Photo" and var.get("asset_name")==name(spec) and var.get("asset_role")=="Other" and var["metadata"].get("studio_transfer_id")=="ITEM4-VARIANT-fill-crop-v2-"+donor+"-"+sid+"-9x16","derivative_provenance")
def make_marker(o,p,proof,cover,old_receipt):
    need(len(proof)==2 and len({x["pixel_sha256"] for x in proof})==2,"distinct_sources")
    for spec,ev in zip(SOURCES,proof):
        need(ev.get("variant_id")==spec[3] and ev.get("raw_id")==spec[1] and ev.get("drive_id")==spec[4] and ev.get("url")==CDN+"studio/previews/repairs/issue4632/little-tokyo/source-"+ev["sha256"]+".jpg" and re.fullmatch("[0-9a-f]{64}",ev["sha256"]) and ev["match_mae"]<=14,"replacement_proof")
    need(cover["url"]==CDN+"studio/previews/repairs/issue4632/little-tokyo/cover-"+cover["sha256"]+".png","cover_proof")
    return {"schema":"studio.exact-output-narration-revision.1","state":"reserved","output_record_id":RID,"parent_record_id":PKEY,"profile_id":PROFILE,"voice_id":VOICE,"original_script_sha256":OLD_SCRIPT_SHA,"original_narration_receipt":old_receipt,"original_voice_url":OLD_VOICE_URL,"original_caption":o["output_caption"],"original_selected_assets":o["selected_assets"],"original_render_clip_list":o["render_clip_list"],"original_thumbnail_url":o.get("thumbnail_url"),"original_reservation":o["scheduled_post_date"],"original_publish_status":o["publish_status"],"original_publish_retry_eligible":o["publish_retry_eligible"],"original_auto_publish_enabled":o["auto_publish_enabled"],"original_row_sha256":digest(o),"original_parent_sha256":digest(p),"text":TEXT,"script_sha256":sha(TEXT.encode()),"sources":proof,"cover":cover,"reserved_at":datetime.now(timezone.utc).isoformat(),"authorization":"owner_directed_single_replacement_4632","publishing_authorized":False}
def build(o,marker):
    need(marker.get("state")=="committed" and marker.get("text")==TEXT and marker.get("output_record_id")==RID and marker["voiceover_url"]=="https://drive.google.com/uc?id="+marker["file_id"]+"&export=download","committed_audio_required")
    s=copy.deepcopy(o["selected_assets"]);c=copy.deepcopy(o["render_clip_list"]);b=copy.deepcopy(o["error_messages"])
    for i,(row,sel,spec,ev) in enumerate(zip(c,s["selected_clips"],SOURCES,marker["sources"])):
        _,_,_,vid,drive,sid,_=spec
        for x in (row,sel):x["beatSync"]=False
        row.update(url=ev["url"],src=ev["url"],mediaAssetRecordId=vid,googleDriveFileId=drive,google_drive_file_id=drive,assetName=name(spec))
        sel.update(url=ev["url"],src=ev["url"],media_asset_record_id=vid,google_drive_file_id=drive,google_drive_url="https://drive.google.com/file/d/"+drive+"/view",asset_name=name(spec),source="studio_verified_library_variant",source_asset_id=sid)
        k=i+1;b[f"Clip_{k}_URL"]=ev["url"];b[f"Selected_Clip_{k}_URL"]=ev["url"];b[f"Selected_Clip_{k}_Media_Asset_ID"]=vid;b[f"Clip_{k}_Duration_Frames"]=450
        s["render_prep"][f"compatibility_clip_{k}_url"]=ev["url"]
    s.update(authority="studio_owner_authorized_library_source_revision",selection_summary="Exact #12893 owner-directed location correction: two owned Little Tokyo LA photos, original 900-frame timeline retained.")
    s["render_prep"].update(render_clip_list_json=json.dumps(c,separators=(",",":"),ensure_ascii=False),voiceover_url=marker["voiceover_url"],brand_text=BRAND)
    b.update(Voiceover_URL=marker["voiceover_url"],Voiceover_Duration_Seconds=marker["normalized_duration_seconds"],Brand_Text=BRAND,Asset_Selection_Notes="Exact owner-authorized correct Little Tokyo source and narration; original paid receipt and source selection archived.",**{MARK:marker})
    return {"selected_assets":s,"render_clip_list":c,"error_messages":b,"output_caption":CAPTION,"thumbnail_url":marker["cover"]["url"]}
def selftest():
    c=[dict(mediaAssetRecordId=a,googleDriveFileId=d,assetName=n,startFrame=i*450,durationFrames=450) for i,(a,d,n) in enumerate(OLD)]
    s=[dict(media_asset_record_id=a,google_drive_file_id=d,asset_name=n,startFrame=i*450,durationFrames=450) for i,(a,d,n) in enumerate(OLD)]
    o={"selected_assets":{"selected_clips":s,"render_prep":{}},"render_clip_list":c,"error_messages":{},"scheduled_post_date":RESERVATION,"output_caption":"old","publish_status":"Ready to Publish","publish_retry_eligible":True,"auto_publish_enabled":None}
    proof=[]
    for spec in SOURCES:
        h=sha(str(spec).encode());proof.append({"variant_id":spec[3],"raw_id":spec[1],"drive_id":spec[4],"sha256":h,"pixel_sha256":h,"url":CDN+"studio/previews/repairs/issue4632/little-tokyo/source-"+h+".jpg","match_mae":2})
    h=sha(b"cover");cover={"sha256":h,"url":CDN+"studio/previews/repairs/issue4632/little-tokyo/cover-"+h+".png"}
    m=make_marker(o,{},proof,cover,{"original":"paid"})
    assert m["state"]=="reserved" and m["original_narration_receipt"]=={"original":"paid"}
    m.update(state="committed",file_id="replacement",voiceover_url="https://drive.google.com/uc?id=replacement&export=download",normalized_duration_seconds=12.6)
    d=build(o,m)
    assert [x["mediaAssetRecordId"] for x in d["render_clip_list"]]==[x[3] for x in SOURCES]
    assert sum(x["durationFrames"] for x in d["render_clip_list"])==900 and all(x["beatSync"] is False for x in d["render_clip_list"])
    assert "Los Angeles" in d["output_caption"] and "Chicago" not in d["output_caption"]
    assert d["error_messages"][MARK]["original_render_clip_list"]==c and d["error_messages"][MARK]["original_reservation"]==RESERVATION and d["selected_assets"]["render_prep"]["brand_text"]==BRAND
    assert json.loads(d["selected_assets"]["render_prep"]["render_clip_list_json"])==d["render_clip_list"]
    assert set(d)=={"selected_assets","render_clip_list","error_messages","output_caption","thumbnail_url"}
    for bad in ({**m,"state":"reserved"},{**m,"output_record_id":"wrong"},{**m,"voiceover_url":"wrong"}):
        try:build(o,bad)
        except RuntimeError:pass
        else:raise AssertionError("uncommitted or unrelated marker accepted")
    print("LITTLE_TOKYO_FIXTURE_PASS")
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image,ImageOps,ImageChops,ImageStat,ImageDraw,ImageFont
    from urllib.parse import urlsplit,urlunsplit
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from studio_produce import workload_governor as g
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE,CONTENT_ITEMS_TABLE
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from audio.voiceover_duration import probe_audio_duration_bytes
    from audio.speech_activity import is_quiet_speech,probe_max_volume_db
    from p2.elevenlabs_client import resolve_content_voice_identity,synthesize_voiceover_by_id
    from p2.constants import VOICEOVER_DRIVE_FOLDER_ID,PIPELINE_SETTING_NORMALIZER_URL
    from p2.voiceover_claim import content_tts_lock
    from p2.normalizer_client import normalize_voiceover,normalization_details
    from studio_produce.story_history_recovery import download_receipted_history,mpeg_audio
    from r3.processor import process_one as r3
    from t1.processor import process_one as t1
    from r4.processor import process_one as r4
    from render.concurrent_claim import trial_enabled,claim_marker
    from r5.processor import process_one_output,_classify_status,_status_payload
    from r4.render_request import LITTLE_TOKYO_CORRECTED_TEXT,LITTLE_TOKYO_NARRATION_REVISION,choose_render_request
    from config import PIPELINE_RUNNER_CODE_VERSION
    need((LITTLE_TOKYO_CORRECTED_TEXT,LITTLE_TOKYO_NARRATION_REVISION)==(TEXT,MARK),"installed_contract_changed")
    client=AirtableClient();drive=GoogleDriveClient();settings=pipeline_settings(client);storage=R2UploadClient(settings)
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"];sb={"apikey":key,"Authorization":"Bearer "+key};rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def req(method,url,headers=None,params=None,body=None,raw=False):
        with requests.Session() as session:
            session.trust_env=False
            r=session.request(method,url,headers=headers,params=params,json=body,timeout=(10,60),allow_redirects=False)
            need(r.status_code==200,"request_http_"+str(r.status_code));return r.content if raw else r.json()
    def rows(table,**filters):
        result=req("GET",PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":12,**{k:"eq."+str(v) for k,v in filters.items()}})
        need(isinstance(result,list),"canonical_rows");return result
    def one(table,**filters):
        z=rows(table,**filters);need(len(z)==1,"canonical_identity");return z[0]
    def health():
        h=req("GET",LOCAL+"/health");w=req("GET",LOCAL+"/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")==PIPELINE_RUNNER_CODE_VERSION=="2026-12-17-output-narration-revision-4632" and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id() and trial_enabled(),"health_or_governor")
    def checkpoint():
        p=one("content_items",id=PARENT);r=one("production_requests",id=REQ);links=rows("production_request_outputs",production_request_id=REQ);outputs=rows("platform_outputs",content_item_id=PARENT)
        siblings=sorted((x for x in outputs if x["id"]!=OID),key=lambda x:x["id"])
        family(p,r,links,siblings)
        return p,r,sorted(links,key=lambda x:x["id"]),siblings
    def bytes_for(file,limit):
        meta=drive.get_file(file,fields="id,size,mimeType,trashed,md5Checksum")
        need(meta.get("id")==file and meta.get("trashed") is False and 0<int(meta.get("size") or 0)<=limit and re.fullmatch("[a-f0-9]{32}",str(meta.get("md5Checksum") or "")),"drive_identity_or_budget")
        data,_=drive.download_file(file,timeout=60)
        need(len(data)==int(meta["size"]) and hashlib.md5(data).hexdigest()==meta["md5Checksum"],"drive_readback")
        return data
    def put(data,kind,ext):
        hash_=sha(data);objkey="studio/previews/repairs/issue4632/little-tokyo/"+kind+"-"+hash_+"."+ext
        url=storage.preview_url(objkey);need(url==CDN+objkey,"media_namespace")
        origin=urlsplit(storage._upload_url());need(origin.scheme=="https" and origin.hostname and not origin.username and not origin.password,"storage_authority")
        endpoint=urlunsplit((origin.scheme,origin.netloc,"/lifecycle/object","",""))
        def head():
            with requests.get(endpoint,params={"key":objkey},headers=storage._headers(),timeout=(5,20),allow_redirects=False) as res:
                j=res.json()
                if res.status_code in (200,404) and j.get("ok") is False and j.get("error")=="Not found" and j.get("key")==objkey:return False
                obj=j.get("object") or {};need(res.status_code==200 and j.get("ok") is True and obj.get("key")==objkey and obj.get("size")==len(data),"storage_conflict")
                return True
        if not head():storage.put_object(objkey,data,"image/"+("jpeg" if ext=="jpg" else "png"))
        need(head() and sha(req("GET",url,raw=True))==hash_,"source_byte_readback")
        return {"url":url,"sha256":hash_}
    def claims():return rows("studio_render_claims_4403",output_id=OID)
    def proof(status,**extra):
        print("LITTLE_TOKYO_4632="+json.dumps({"output":NUM,"status":status,**extra}),flush=True)
    def cas(before,delta):
        # An ambiguous or consumed marker is never retried. Exact row identity,
        # current update token, lifecycle and no active render remain required.
        need(one("platform_outputs",id=OID)==before and not claims(),"cas_before_drift")
        result=req("PATCH",PROJECT+"/rest/v1/platform_outputs",{**sb,"Prefer":"return=representation"},{"id":"eq."+OID,"updated_at":"eq."+before["updated_at"],"output_status":"eq.In Production","render_status":"is.null","remotion_job_id":"is.null","final_file_url":"is.null","production_approved_at":"is.null","published_at":"is.null","do_not_publish":"eq.false"},delta)
        need(len(result)==1,"cas_unconfirmed_no_retry")
        a=one("platform_outputs",id=OID)
        need(all(a.get(k)==v for k,v in delta.items()) and fences(a,False) and not claims(),"cas_readback_no_retry")
        return a
    health()
    with g.exact_preparation_slot(wait_seconds=90) as owned:
        owned();health();before=checkpoint();o=one("platform_outputs",id=OID);old_receipt=validate(o,before[0],claims())
        profile=one("content_profiles",id=PROFILE)
        need(profile.get("airtable_record_id")==PROFILE_KEY and profile.get("brand_name")==BRAND and profile.get("market_name")=="Los Angeles" and resolve_content_voice_identity(client.get_record(CONTENT_ITEMS_TABLE,PKEY),client=client)==(PROFILE,VOICE),"configured_profile_voice")
        fname="12893-little-tokyo-la-corrected-"+sha(TEXT.encode())[:16]+".mp3"
        q="trashed = false and '"+VOICEOVER_DRIVE_FOLDER_ID+"' in parents and name = '"+fname+"'"
        need(not drive.list_files(query=q,page_size=10),"existing_corrective_audio_no_replay")
        with g.resource_slot("transfer",key="4632-little-tokyo-source-correction",limit=1,wait_seconds=10):
            owned();original_voice=bytes_for(OLD_VOICE_ID,16*1024*1024)
            need(sha(original_voice)==OLD_VOICE_SHA and abs(probe_audio_duration_bytes(original_voice)-12.678)<.15,"original_narration_bytes")
            music=one("media_assets",airtable_record_id=MUSIC_ASSET)
            need(music.get("google_drive_file_id")==MUSIC_ID and music.get("active") is True and music.get("do_not_use") is False and music.get("asset_status")=="Available" and music.get("metadata",{}).get("rights_status")=="Owned","music_authority")
            need(probe_audio_duration_bytes(bytes_for(MUSIC_ID,32*1024*1024))>=30,"music_duration")
            sources=[];cover_source=None
            for spec in SOURCES:
                owned();n,rid,rd,vid,vd,sid,donor=spec
                raw=one("media_assets",airtable_record_id=rid);var=one("media_assets",airtable_record_id=vid);catalog(spec,raw,var)
                original=bytes_for(rd,32*1024*1024);variant=bytes_for(vd,24*1024*1024)
                with Image.open(io.BytesIO(original)) as src,Image.open(io.BytesIO(variant)) as im:
                    need(im.format=="JPEG" and im.size==(1080,1920),"replacement_geometry")
                    master=ImageOps.exif_transpose(src).convert("RGB");right=im.convert("RGB");small=right.resize((54,96),Image.Resampling.LANCZOS)
                    score=min(sum(ImageStat.Stat(ImageChops.difference(ImageOps.fit(master,(54,96),method=Image.Resampling.LANCZOS,centering=(a,b)),small)).mean)/3 for a in (0,.25,.5,.75,1) for b in (0,.25,.5,.75,1))
                    pix=sha(right.tobytes());need(score<=14,"owned_master_variant_pixels_unmatched")
                ev={**put(variant,"source","jpg"),"raw_id":rid,"raw_drive_id":rd,"raw_sha256":sha(original),"variant_id":vid,"drive_id":vd,"pixel_sha256":pix,"match_mae":round(score,4),"bytes":len(variant)}
                sources.append(ev)
                if n==1:cover_source=variant
            need(cover_source is not None and len({x["pixel_sha256"] for x in sources})==2,"distinct_cover_sources")
            # Correct geographic cover from owned first still. No generated logo,
            # paid image or wrong-market thumbnail. Profile text labels the cover.
            with Image.open(io.BytesIO(cover_source)) as im:cover=im.convert("RGBA")
            draw=ImageDraw.Draw(cover,"RGBA");draw.rounded_rectangle((70,1210,1010,1580),radius=36,fill=(0,0,0,190))
            font=ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf",90);smallfont=ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf",43)
            for line,y in (("LITTLE TOKYO",1240),("SNACK WALK",1360)):draw.text((540,y),line,font=font,anchor="ma",fill=(255,235,160,255),stroke_width=2,stroke_fill=(0,0,0,255))
            draw.text((540,1495),BRAND,font=smallfont,anchor="ma",fill=(255,255,255,255))
            raw=io.BytesIO();cover.convert("RGB").save(raw,"PNG");cover_proof=put(raw.getvalue(),"cover","png")
        owned();health();need(checkpoint()==before and one("platform_outputs",id=OID)==o and not claims(),"canonical_drift")
        marker=make_marker(o,before[0],sources,cover_proof,old_receipt)
        proof("sources_verified",distinct_sources=2,frames=900)
        with content_tts_lock(PKEY):
            owned();health();need(checkpoint()==before and not drive.list_files(query=q,page_size=10),"prepaid_checkpoint")
            # Stale, unapproved Ready to Publish placeholder is made Not Ready
            # before any final artifact can exist; no new approval or date.
            a=cas(o,{"error_messages":{**o["error_messages"],MARK:marker},"publish_status":"Not Ready","auto_publish_enabled":False,"publish_retry_eligible":False})
            proof("reserved",paid_attempt_limit=1)
            current=[a]
            def on_receipt(rec):
                need(rec.get("provider")=="elevenlabs" and rec.get("requested_voice_id")==VOICE and token(rec.get("request_id")) and token(rec.get("history_item_id")) and re.fullmatch("[a-f0-9]{64}",rec.get("audio_sha256","")) and rec["request_id"]!=old_receipt["provider_receipts"][0]["request_id"] and rec["history_item_id"]!=old_receipt["provider_receipts"][0]["history_item_id"],"replacement_receipt_identity_no_retry")
                owned();health()
                marker.update(state="received",provider_receipt=rec,received_at=datetime.now(timezone.utc).isoformat())
                current[0]=cas(current[0],{"error_messages":{**current[0]["error_messages"],MARK:copy.deepcopy(marker)}})
            # Exactly one paid invocation; no provider call is reachable before
            # the durable reservation readback, or after a prior marker exists.
            owned();raw=synthesize_voiceover_by_id(TEXT,voice_id=VOICE,speed=1.0,on_provider_receipt=on_receipt)
            need(marker.get("state")=="received" and sha(raw)==marker["provider_receipt"]["audio_sha256"] and mpeg_audio(raw),"replacement_bytes_no_retry")
            history=download_receipted_history(marker["provider_receipt"],TEXT,VOICE)
            seconds=probe_audio_duration_bytes(raw);peak=probe_max_volume_db(raw)
            need(6<=seconds<=25 and peak is not None and math.isfinite(peak) and peak>=-18 and not is_quiet_speech(raw) and abs(probe_audio_duration_bytes(history)-seconds)<.5,"replacement_audio_failed_no_retry")
            proof("received",paid_calls=1,seconds=round(seconds,3))
            owned();health();payload,normalized=normalize_voiceover(raw,filename=fname,normalizer_base_url=settings.get(PIPELINE_SETTING_NORMALIZER_URL))
            duration=probe_audio_duration_bytes(normalized);peak=probe_max_volume_db(normalized)
            need(6<=duration<=25 and peak is not None and math.isfinite(peak) and peak>=-18 and not is_quiet_speech(normalized),"normalized_audio_failed_no_retry")
            owned();health();need(checkpoint()==before and not drive.list_files(query=q,page_size=10),"upload_precondition_no_retry")
            marker.update(state="upload_reserved",normalized_audio_sha256=sha(normalized),normalized_duration_seconds=round(duration,3),history_audio_sha256=sha(history),normalization_details=normalization_details(payload),upload_filename=fname)
            current[0]=cas(current[0],{"error_messages":{**current[0]["error_messages"],MARK:copy.deepcopy(marker)}})
            owned();uploaded=drive.upload_and_share(VOICEOVER_DRIVE_FOLDER_ID,fname,normalized,"audio/mpeg")
            fid=uploaded.get("id");need(token(fid) and fid!=OLD_VOICE_ID and bytes_for(fid,16*1024*1024)==normalized,"corrected_audio_drive_readback_no_retry")
            url="https://drive.google.com/uc?id="+fid+"&export=download"
            owned();health();need(checkpoint()==before,"final_revision_drift_no_retry")
            marker.update(state="committed",file_id=fid,voiceover_url=url,committed_at=datetime.now(timezone.utc).isoformat())
            delta=build(current[0],marker);a=cas(current[0],delta)
            need(checkpoint()==before and all(a.get(k)==v for k,v in delta.items()) and a["scheduled_post_date"]==o["scheduled_post_date"],"source_revision_readback_no_retry")
            rec=client.get_record(PLATFORM_OUTPUTS_TABLE,RID);parent=client.get_record(CONTENT_ITEMS_TABLE,PKEY)
            route,render=choose_render_request(rec,parent,default_music=.35,default_voice=1)
            need(route=="voiceover" and render.get("voiceoverText")==TEXT and render.get("voiceoverUrl")==url and render.get("brandText")==BRAND and render.get("durationInFrames")==900,"installed_output_local_contract_no_retry")
            proof("source_and_audio_committed",frames=900,distinct_sources=2,paid_calls=1)
        def write_fence():
            owned();health();need(one("platform_outputs",id=OID)==a and checkpoint()==before and not claims(),"r3_write_fence")
        write_fence();dry=r3(output_record_id=RID,dry_run=True)
        need(dry.get("dry_run") is True and dry.get("render_status")=="Ready for Render" and "Render_Status" in dry.get("would_update",[]),"r3_dry_run")
        write_fence();result=r3(output_record_id=RID,_require_write_owner=write_fence);b=one("platform_outputs",id=OID)
        need(result.get("processed") is True and b.get("render_status")=="Ready for Render" and b.get("selected_assets")==a["selected_assets"] and b.get("render_clip_list")==a["render_clip_list"] and fences(b,False) and checkpoint()==before and not claims(),"r3_preparation_unconfirmed")
        owned();health();dry=t1(output_record_id=RID,dry_run=True)
        need(dry.get("skip") in ("beat_sync_disabled","authoritative_timing") and one("platform_outputs",id=OID)==b and not claims(),"timing_dry_run")
        owned();t=t1(output_record_id=RID);armed=one("platform_outputs",id=OID)
        need(t.get("processed") is True and armed.get("error_messages",{}).get("Timing_Status")=="Skipped" and armed.get("render_clip_list")==a["render_clip_list"] and armed.get("scheduled_post_date")==o["scheduled_post_date"] and checkpoint()==before and not claims(),"timing_unconfirmed")
        proof("prepared",frames=900,distinct_sources=2,paid_calls=1)
    try:
        with g.exact_preparation_slot(wait_seconds=60) as owned:
            owned();health();fresh=one("platform_outputs",id=OID);existing=claims()
            if not existing:
                need(fresh==armed and checkpoint()==before,"render_admission_drift")
                result=r4(output_record_id=RID);existing=claims()
                if not existing:
                    need(result.get("reason") in ("waiting_for_remotion_slot","render_capacity_deferred","workload_admission_deferred") and one("platform_outputs",id=OID)==fresh,"admission_unconfirmed_no_retry")
            need(len(existing)<=1,"unexpected_claim")
    except g.AdmissionDeferred:
        existing=claims();need(len(existing)<=1,"unexpected_claim")
    proof("render_owned" if existing else "pending_admission",frames=900,distinct_sources=2,paid_calls=1)
    end=time.monotonic()+180
    while time.monotonic()<end:
        a=one("platform_outputs",id=OID);cs=claims();need(len(cs)<=1,"unexpected_claim")
        if a.get("output_status")=="Ready for Review" and a.get("render_status")=="Rendered" and a.get("final_file_url") and a.get("studio_preview_url") and a.get("final_file_storage_status")=="Uploaded":
            need(len(cs)==1 and cs[0].get("state")=="settled" and (cs[0].get("terminal_proof") or {}).get("status")=="completed" and a.get("production_approved_at") is None and a.get("published_at") is None and a.get("scheduled_post_date")==o["scheduled_post_date"] and checkpoint()[3]==before[3] and a.get("output_caption")==CAPTION,"delivery_fence")
            proof("delivered",frames=900,distinct_sources=2,paid_calls=1);return
        if cs:
            c=cs[0];job=c.get("job_id");url=c.get("status_url")
            if c.get("state")=="attached":
                need(re.fullmatch("job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}",job or "") and url=="http://127.0.0.1:3333/status/"+job and a.get("remotion_job_id")==job and a.get("render_status")=="Rendering" and a.get("output_status")=="In Production" and a.get("production_approved_at") is None and a.get("published_at") is None and a.get("error_messages",{}).get(MARK),"exact_render_claim")
                state=req("GET",url);route=_classify_status(state);need(_status_payload(state).get("jobId")==job,"provider_exact_job")
                if route=="complete":
                    health();fresh=one("platform_outputs",id=OID);cc=claims()
                    if (fresh,cc)!=(a,cs):time.sleep(2);continue
                    row=client.get_record(PLATFORM_OUTPUTS_TABLE,RID);m=claim_marker(row)
                    need(m and m.get("claim_id")==c.get("claim_id") and m.get("job_id")==job,"canonical_render_marker")
                    result=process_one_output(client,row);after=one("platform_outputs",id=OID);cc=claims()
                    if len(cc)==1 and cc[0].get("state")=="settled":continue
                    need(result.get("reason")=="r5_harvest_capacity_deferred" and after==a and cc==cs,"harvest_unconfirmed_no_retry")
                elif route not in ("pending","processing"):break
        time.sleep(10)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            code=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[A-Za-z0-9_]+",str(exc)) else type(exc).__name__
            print("LITTLE_TOKYO_BLOCKED="+code,flush=True);sys.exit(1)
