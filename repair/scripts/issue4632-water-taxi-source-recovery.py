"""#4632 exact Water Taxi #12923 revision, using existing owned source and narration.
Original expired reservation, all five held siblings, approvals and publishing remain untouched.
One CAS; ordinary R3/T1/R4/R5 only. No paid generation or publishing."""
import copy,hashlib,io,json,os,re,sys,time
from datetime import datetime,timezone
from pathlib import Path
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
LOCAL="http://127.0.0.1:3350"
CDN="https://media.chicagoshining.com/"
OID="3be82b66-da9d-426d-a5c3-c3ff6def4d8e"; RID="rechHw1flI2pwSdCU"; NUM=12923
PARENT="f4155609-3e38-478e-9e3f-d17e6c64485f"; PKEY="recck0FtO3tTEJLi3"
REQ="ea9257c4-9c43-420f-b40f-3e4933dc2a3c"; RKEY="recllkqdZ50HeQzPc"; JOB="spj-23cb346c55bb"
PROFILE="3d0d5221-9e53-4513-972c-67b70963a97d"; PROFILE_KEY="recT2rbKX3MF7cVFU"; DEST="recH5qHaRRKTSuCA3"
HELD={12924,13169,13170,13171,13172}
OLD=(
("recI1hYQxKekqJPrz","1tdoru1crntC9si_lPXfetyFf6U_zvafv","Cinematic-Chicago-11__9x16__fill-crop-v2.jpg"),
("recyzAI7q2SsMIzNI","1k1svlHET3VtWgDfkPeAppTi_ddHwyoRL","Cinematic-Chicago-9__9x16__fill-crop-v2.jpg"),
("recKjv6Lpl0sGJ9es","1HG7IWwaIAVGtUx6v022CWvyINovypz0M","Chicago-Autumn-16__9x16__fill-crop-v2.jpg"),
("rec9inJfMBWa49hNw","1HBPuu1ThY0MXAAfBir89on9qbxLoBwSM","Chicago-Speakeasy---The-Berkshire-Room-4__9x16__fill-crop-v2.jpg"))
RAW="recjyf6Ar6AoEetse"; RAW_DRIVE="13dBMCuQSbQHrlHzYQjDuafprWcCw54rE"
VAR="recAuKeHdJONyMZCh"; DRIVE="1gVO2p_fDBJ0T43kwex2L5XkvY5rpAtht"; SID="f380c9d836af42cc99"; NAME="Water Taxi 10__9x16__fill-crop-v2.jpg"
TRANSFER="ITEM4-VARIANT-fill-crop-v2-reczwhUTz1xE3YAm0-"+SID+"-9x16"
VOICE_ID="1spLNen-CTDpRm-TtN1F4K3QM9gfUJ9JU"; VOICE_URL="https://drive.google.com/uc?id="+VOICE_ID+"&export=download"
VOICE_SHA="e45f41e8db7ad663712944741554a9422871a65b34f74bd89128dd9be4c1d218"
MUSIC_ID="16tmvjlenqczNiHZQidOi4yspLwZeXVLw"; MUSIC_URL="https://drive.google.com/uc?export=download&id="+MUSIC_ID; MUSIC_ASSET="recYjnGsspoRJue6C"
RESERVATION="2026-12-15T01:28:00+00:00"; MARK="Studio_Water_Taxi_Source_Revision_4632"
FENCES=("production_approved_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","studio_scheduled_at","youtube_scheduled_publish_at","publish_hold_reason","publish_hold_source","test_run_id","publish_asset_url","remotion_job_id","final_file_url","studio_preview_url","remotion_props")
BAG_FENCES=("Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Supabase_Approval_Receipt","Platform_Post_ID","Platform_Media_ID","YouTube_Video_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Attempt_Count","Studio_R4_Render_Claim_4403","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324","Timing_Status","Timing_Timeline_JSON")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(b):return hashlib.sha256(b).hexdigest()
def digest(v):return sha(json.dumps(v,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode())
def instant(v):return datetime.fromisoformat(v.replace("Z","+00:00"))
def empty(v):return v in (None,"",False,0,"0","false","null",{},[])
def fences(o):
    return o.get("do_not_publish") is False and o.get("auto_publish_enabled") is None and o.get("publish_status") is None and o.get("review_status") is None and o.get("publish_retry_eligible") is None and instant(o["scheduled_post_date"])==instant(RESERVATION) and not any(not empty(o.get(k)) for k in FENCES) and not any(not empty((o.get("error_messages") or {}).get(k)) for k in BAG_FENCES)
def family(p,r,links,siblings):
    j=r.get("production_job") or {}
    need(p.get("id")==PARENT and p.get("airtable_record_id")==PKEY and p.get("production_request_id")==REQ and p.get("content_profile_id")==PROFILE and r.get("id")==REQ and r.get("airtable_record_id")==RKEY and r.get("promoted_content_item_id")==PARENT and r.get("request_status")=="Promoted" and r.get("production_notes")=="origin=autonomous" and j.get("job_id")==JOB and j.get("step")=="stamp" and j.get("detail")=="Waiting for complete committed platform destination handoff" and not j.get("lease_token") and not j.get("selected_photo_identity"),"original_family_changed")
    enabled=[x for x in links if x.get("enabled") is True]
    need(len(links)==len(enabled)==6 and len({x["platform_output_id"] for x in enabled})==6 and all(x.get("content_item_id")==PARENT and x.get("production_request_id")==REQ for x in enabled),"fanout_changed")
    ds=[x for x in enabled if x["platform_output_id"]==OID]
    need(len(ds)==1 and ds[0].get("airtable_record_id")==DEST and ds[0].get("platform")=="Instagram" and ds[0].get("output_type")=="Reel" and ds[0].get("aspect_ratio")=="9:16","destination_changed")
    need({x["output_number"] for x in siblings}==HELD and all(x.get("do_not_publish") is True and x.get("publish_hold_reason") and x.get("content_item_id")==PARENT for x in siblings) and {x["id"] for x in siblings}|{OID}=={x["platform_output_id"] for x in enabled},"held_siblings_changed")
def validate(o,p,claims):
    s=o.get("selected_assets") or {}; b=o.get("error_messages") or {}; c=o.get("render_clip_list") or []; prep=s.get("render_prep") or {}
    need((o.get("id"),o.get("airtable_record_id"),o.get("output_number"),o.get("content_item_id"),o.get("content_profile_id"),o.get("platform"),o.get("studio_output_type"),o.get("aspect_ratio"))==(OID,RID,NUM,PARENT,PROFILE,"Instagram","Reel","9:16") and o.get("output_title")=="Water Taxi Or Walk?" and o.get("output_caption") and o.get("output_status")=="In Production" and o.get("render_status") is None and o.get("updated_at") and not claims and fences(o) and MARK not in b,"lifecycle_or_identity_drift")
    need(o.get("render_total_frames")==900 and s.get("authority")=="studio_owner_uploaded_exact_source" and s.get("production_request_record_id")==RKEY and s.get("production_request_output_record_id")==DEST and s.get("validation_status")=="Valid" and s.get("selection_status")=="Selected" and s.get("target_total_frames")==900 and len(c)==len(s.get("selected_clips") or [])==4 and json.loads(prep["render_clip_list_json"])==c and prep.get("render_status")=="Ready for Render" and prep.get("music_url")==b.get("Music_URL")==MUSIC_URL and b.get("Voiceover_URL")==VOICE_URL and not prep.get("voiceover_url"),"original_package_changed")
    for i,(row,sel,old) in enumerate(zip(c,s["selected_clips"],OLD)):
        need((row["mediaAssetRecordId"],row["googleDriveFileId"],row["assetName"])==old and (sel["media_asset_record_id"],sel["google_drive_file_id"],sel["asset_name"])==old and row["startFrame"]==sel["startFrame"]==i*225 and row["durationFrames"]==sel["durationFrames"]==225 and row["url"]==sel["url"] and row["url"].startswith(CDN+"studio/previews/item4/"+RKEY+"/"),"original_clip_changed")
    e=p.get("extras") or {}
    need(e.get("Voiceover_URL")==VOICE_URL and e.get("Voiceover_Google_Drive_File_ID")==VOICE_ID and e.get("Voiceover_Normalization_Status")=="Normalized","narration_changed")
    rec=json.loads(e["Voiceover_Normalization_Details"].split("[runner-narration-v1] ",1)[1])
    need(rec.get("audio_sha256")==VOICE_SHA and rec.get("file_id")==VOICE_ID and rec.get("content_id")==PKEY and rec.get("profile_id")==PROFILE and rec.get("script_sha256")==sha(e["Voiceover_Script"].encode()) and rec.get("provider")=="elevenlabs" and len(rec.get("provider_receipts") or [])==1,"narration_receipt_changed")
def catalog(raw,var):
    for row,aid,drive in ((raw,RAW,RAW_DRIVE),(var,VAR,DRIVE)):
        m=row.get("metadata",{})
        need(row.get("airtable_record_id")==aid and row.get("google_drive_file_id")==drive and row.get("active") is True and row.get("do_not_use") is False and row.get("asset_status")=="Available" and row.get("mime_type")=="image/jpeg" and m.get("rights_status")=="Owned" and m.get("content_profile_airtable_id")==PROFILE_KEY and "water taxi" in m.get("visible_subjects","").lower() and "river" in m.get("visible_subjects","").lower(),"owned_source_identity")
    need(raw.get("asset_name")=="Water Taxi 10" and raw.get("asset_role")=="Raw Photo" and var.get("asset_name")==NAME and var.get("asset_role")=="Other" and var["metadata"].get("studio_transfer_id")==TRANSFER,"derivative_provenance")
def build(o,proof):
    need(proof.get("variant_id")==VAR and proof.get("raw_id")==RAW and proof.get("drive_id")==DRIVE and proof.get("url")==CDN+"studio/previews/repairs/issue4632/water-taxi/source-"+proof["sha256"]+".jpg" and re.fullmatch("[0-9a-f]{64}",proof["sha256"]) and proof["match_mae"]<=14,"replacement_proof")
    s=copy.deepcopy(o["selected_assets"]); c=copy.deepcopy(o["render_clip_list"]); b=copy.deepcopy(o["error_messages"])
    # Keep the owner's exact four equal-duration stills; no music-beat retiming.
    for row,sel in zip(c,s["selected_clips"]):
        row["beatSync"]=False;sel["beatSync"]=False
    c[3].update(url=proof["url"],src=proof["url"],mediaAssetRecordId=VAR,googleDriveFileId=DRIVE,google_drive_file_id=DRIVE,assetName=NAME)
    s["selected_clips"][3].update(url=proof["url"],src=proof["url"],media_asset_record_id=VAR,google_drive_file_id=DRIVE,google_drive_url="https://drive.google.com/file/d/"+DRIVE+"/view",asset_name=NAME,source="studio_verified_library_variant",source_asset_id=SID)
    s.update(authority="studio_owner_authorized_library_source_revision",selection_summary="Exact #12923 source correction: first three river images retained, fourth replaced with verified owned Water Taxi 10; original timeline retained.")
    s["render_prep"].update(render_clip_list_json=json.dumps(c,separators=(",",":"),ensure_ascii=False),voiceover_url=VOICE_URL)
    b["Asset_Selection_Notes"]="Exact wrong-location repair #4632, one verified owned replacement, original source and expired reservation retained."
    b["Voiceover_Duration_Seconds"]=15.511
    b[MARK]={"origin":"owner_directed_production_recovery","previous_row_sha256":digest(o),"original_selected_assets":o["selected_assets"],"original_render_clip_list":o["render_clip_list"],"original_asset_notes":o["error_messages"].get("Asset_Selection_Notes"),"original_voiceover_duration":o["error_messages"].get("Voiceover_Duration_Seconds"),"original_reservation":o["scheduled_post_date"],"source":proof,"new_source_sha256":digest(c),"original_voice_sha256":VOICE_SHA,"recorded_at":datetime.now(timezone.utc).isoformat(),"publishing_authorized":False}
    return {"selected_assets":s,"render_clip_list":c,"error_messages":b}
def selftest():
    c=[dict(mediaAssetRecordId=a,googleDriveFileId=d,assetName=n,startFrame=i*225,durationFrames=225) for i,(a,d,n) in enumerate(OLD)]
    s=[dict(media_asset_record_id=a,google_drive_file_id=d,asset_name=n,startFrame=i*225,durationFrames=225) for i,(a,d,n) in enumerate(OLD)]
    o={"selected_assets":{"selected_clips":s,"render_prep":{}},"render_clip_list":c,"error_messages":{},"scheduled_post_date":RESERVATION}
    h=sha(b"verified image");p={"variant_id":VAR,"raw_id":RAW,"drive_id":DRIVE,"sha256":h,"url":CDN+"studio/previews/repairs/issue4632/water-taxi/source-"+h+".jpg","match_mae":2}
    d=build(o,p)
    assert [x["mediaAssetRecordId"] for x in d["render_clip_list"]]==[x[0] for x in OLD[:3]]+[VAR]
    assert sum(x["durationFrames"] for x in d["render_clip_list"])==900 and all(x["beatSync"] is False for x in d["render_clip_list"])
    assert d["error_messages"][MARK]["original_render_clip_list"]==c and d["error_messages"][MARK]["original_reservation"]==RESERVATION
    assert json.loads(d["selected_assets"]["render_prep"]["render_clip_list_json"])==d["render_clip_list"]
    assert set(d)=={"selected_assets","render_clip_list","error_messages"}
    for bad in ({**p,"drive_id":"wrong"},{**p,"url":"https://other.invalid"},{**p,"match_mae":15}):
        try:build(o,bad)
        except RuntimeError:pass
        else:raise AssertionError("wrong source accepted")
    assert not fences({"do_not_publish":True})
    print("WATER_TAXI_FIXTURE_PASS")
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image,ImageOps,ImageChops,ImageStat
    from urllib.parse import urlsplit,urlunsplit
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from studio_produce import workload_governor as g
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from audio.voiceover_duration import probe_audio_duration_bytes
    from r3.processor import process_one as r3
    from t1.processor import process_one as t1
    from r4.processor import process_one as r4
    from render.concurrent_claim import trial_enabled,claim_marker
    from r5.processor import process_one_output,_classify_status,_status_payload
    from config import PIPELINE_RUNNER_CODE_VERSION
    client=AirtableClient();drive=GoogleDriveClient();storage=R2UploadClient(pipeline_settings(client))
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
        need(h.get("ok") is True and h.get("version")==PIPELINE_RUNNER_CODE_VERSION=="2026-12-17-service-owned-dispatch-4632" and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id() and trial_enabled(),"health_or_governor")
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
    def put(data):
        hash_=sha(data);objkey="studio/previews/repairs/issue4632/water-taxi/source-"+hash_+".jpg"
        url=storage.preview_url(objkey);need(url==CDN+objkey,"media_namespace")
        origin=urlsplit(storage._upload_url());need(origin.scheme=="https" and origin.hostname and not origin.username and not origin.password,"storage_authority")
        endpoint=urlunsplit((origin.scheme,origin.netloc,"/lifecycle/object","",""))
        def head():
            with requests.get(endpoint,params={"key":objkey},headers=storage._headers(),timeout=(5,20),allow_redirects=False) as res:
                j=res.json()
                if res.status_code in (200,404) and j.get("ok") is False and j.get("error")=="Not found" and j.get("key")==objkey:return False
                obj=j.get("object") or {};need(res.status_code==200 and j.get("ok") is True and obj.get("key")==objkey and obj.get("size")==len(data),"storage_conflict")
                return True
        if not head():storage.put_object(objkey,data,"image/jpeg")
        need(head() and sha(req("GET",url,raw=True))==hash_,"source_byte_readback")
        return {"url":url,"sha256":hash_}
    def claims():return rows("studio_render_claims_4403",output_id=OID)
    def proof(status,**extra):
        print("WATER_TAXI_4632="+json.dumps({"output":NUM,"status":status,**extra}),flush=True)
    health()
    with g.exact_preparation_slot(wait_seconds=120) as owned:
        owned();health();before=checkpoint();o=one("platform_outputs",id=OID);validate(o,before[0],claims())
        with g.resource_slot("transfer",key="4632-water-taxi-source-correction",limit=1,wait_seconds=10):
            owned();voice=bytes_for(VOICE_ID,16*1024*1024)
            need(sha(voice)==VOICE_SHA and abs(probe_audio_duration_bytes(voice)-15.511)<.15,"original_narration_bytes")
            music=one("media_assets",airtable_record_id=MUSIC_ASSET)
            need(music.get("google_drive_file_id")==MUSIC_ID and music.get("active") is True and music.get("do_not_use") is False and music.get("asset_status")=="Available" and music.get("metadata",{}).get("rights_status")=="Licensed","music_authority")
            need(probe_audio_duration_bytes(bytes_for(MUSIC_ID,32*1024*1024))>=30,"music_duration")
            digest_set=set()
            for row,(aid,did,_) in zip(o["render_clip_list"][:3],OLD[:3]):
                owned();a=one("media_assets",airtable_record_id=aid);m=a.get("metadata",{})
                need(a.get("google_drive_file_id")==did and a.get("active") is True and a.get("do_not_use") is False and a.get("asset_status")=="Available" and m.get("rights_status")=="Owned" and m.get("content_profile_airtable_id")==PROFILE_KEY and "river" in m.get("visible_subjects","").lower(),"retained_source_authority")
                data=bytes_for(did,24*1024*1024)
                need(sha(req("GET",row["url"],raw=True))==sha(data),"retained_source_byte_readback")
                with Image.open(io.BytesIO(data)) as im:
                    need(im.format=="JPEG" and im.size==(1080,1920),"retained_source_geometry")
                    digest_set.add(sha(im.convert("RGB").tobytes()))
            raw=one("media_assets",airtable_record_id=RAW);var=one("media_assets",airtable_record_id=VAR);catalog(raw,var)
            original=bytes_for(RAW_DRIVE,32*1024*1024);variant=bytes_for(DRIVE,24*1024*1024)
            with Image.open(io.BytesIO(original)) as src,Image.open(io.BytesIO(variant)) as im:
                need(im.format=="JPEG" and im.size==(1080,1920),"replacement_geometry")
                master=ImageOps.exif_transpose(src).convert("RGB");right=im.convert("RGB");small=right.resize((54,96),Image.Resampling.LANCZOS)
                score=min(sum(ImageStat.Stat(ImageChops.difference(ImageOps.fit(master,(54,96),method=Image.Resampling.LANCZOS,centering=(a,b)),small)).mean)/3 for a in (0,.25,.5,.75,1) for b in (0,.25,.5,.75,1))
                pix=sha(right.tobytes());need(score<=14 and len(digest_set)==3 and pix not in digest_set,"replacement_pixel_identity")
            owned();health();ev={**put(variant),"raw_id":RAW,"raw_drive_id":RAW_DRIVE,"raw_sha256":sha(original),"variant_id":VAR,"drive_id":DRIVE,"pixel_sha256":pix,"match_mae":round(score,4),"bytes":len(variant)}
        owned();health();need(checkpoint()==before and one("platform_outputs",id=OID)==o and not claims(),"canonical_drift")
        delta=build(o,ev)
        result=req("PATCH",PROJECT+"/rest/v1/platform_outputs",{**sb,"Prefer":"return=representation"},{"id":"eq."+OID,"updated_at":"eq."+o["updated_at"],"output_status":"eq.In Production","render_status":"is.null","remotion_job_id":"is.null","final_file_url":"is.null","production_approved_at":"is.null","published_at":"is.null","do_not_publish":"eq.false"},delta)
        need(len(result)==1,"source_revision_cas_no_retry")
        a=one("platform_outputs",id=OID)
        need(all(a.get(k)==v for k,v in delta.items()) and fences(a) and not claims() and checkpoint()==before and {k:v for k,v in a.items() if k not in (*delta,"updated_at","selected_assets_text","render_clip_list_text")}=={k:v for k,v in o.items() if k not in (*delta,"updated_at","selected_assets_text","render_clip_list_text")},"source_revision_readback")
        proof("source_verified",frames=900,distinct_sources=4,paid_synthesis=False)
        def write_fence():
            owned();health();need(one("platform_outputs",id=OID)==a and checkpoint()==before and not claims(),"r3_write_fence")
        write_fence();dry=r3(output_record_id=RID,dry_run=True)
        need(dry.get("dry_run") is True and dry.get("render_status")=="Ready for Render" and "Render_Status" in dry.get("would_update",[]),"r3_dry_run")
        write_fence();result=r3(output_record_id=RID,_require_write_owner=write_fence)
        b=one("platform_outputs",id=OID)
        need(result.get("processed") is True and b.get("render_status")=="Ready for Render" and b.get("selected_assets")==a["selected_assets"] and b.get("render_clip_list")==a["render_clip_list"] and fences(b) and checkpoint()==before and not claims(),"r3_preparation_unconfirmed")
        owned();health();dry=t1(output_record_id=RID,dry_run=True)
        need(dry.get("skip") in ("beat_sync_disabled","authoritative_timing") and one("platform_outputs",id=OID)==b and not claims(),"timing_dry_run")
        owned();t=t1(output_record_id=RID);armed=one("platform_outputs",id=OID)
        need(t.get("processed") is True and armed.get("error_messages",{}).get("Timing_Status")=="Skipped" and armed.get("render_clip_list")==a["render_clip_list"] and armed.get("scheduled_post_date")==o["scheduled_post_date"] and checkpoint()==before and not claims(),"timing_unconfirmed")
        proof("prepared",frames=900)
    # R4 admission is normal governed execution, and its first accepted or
    # ambiguous attempt is never replayed. The persistent owner handles harvest.
    try:
        with g.exact_preparation_slot(wait_seconds=60) as owned:
            owned();health();fresh=one("platform_outputs",id=OID);existing=claims()
            if not existing:
                need(fresh==armed and checkpoint()==before,"render_admission_drift")
                result=r4(output_record_id=RID)
                existing=claims()
                if not existing:
                    need(result.get("reason") in ("waiting_for_remotion_slot","render_capacity_deferred","workload_admission_deferred") and one("platform_outputs",id=OID)==fresh,"admission_unconfirmed_no_retry")
            need(len(existing)<=1,"unexpected_claim")
    except g.AdmissionDeferred:
        existing=claims();need(len(existing)<=1,"unexpected_claim")
    if existing:
        proof("render_owned")
    else:
        proof("pending_admission")
    end=time.monotonic()+180
    while time.monotonic()<end:
        a=one("platform_outputs",id=OID);cs=claims();need(len(cs)<=1,"unexpected_claim")
        if a.get("output_status")=="Ready for Review" and a.get("render_status")=="Rendered" and a.get("final_file_url") and a.get("studio_preview_url") and a.get("final_file_storage_status")=="Uploaded":
            need(len(cs)==1 and cs[0].get("state")=="settled" and (cs[0].get("terminal_proof") or {}).get("status")=="completed" and a.get("production_approved_at") is None and a.get("published_at") is None and a.get("scheduled_post_date")==o["scheduled_post_date"] and checkpoint()[3]==before[3],"delivery_fence")
            proof("delivered");return
        if cs:
            c=cs[0];job=c.get("job_id");url=c.get("status_url")
            if c.get("state")=="attached":
                need(re.fullmatch("job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}",job or "") and url=="http://127.0.0.1:3333/status/"+job and a.get("remotion_job_id")==job and a.get("render_status")=="Rendering" and a.get("output_status")=="In Production" and a.get("production_approved_at") is None and a.get("published_at") is None and a.get("error_messages",{}).get(MARK),"exact_render_claim")
                state=req("GET",url);route=_classify_status(state)
                need(_status_payload(state).get("jobId")==job,"provider_exact_job")
                if route=="complete":
                    health();fresh=one("platform_outputs",id=OID);cc=claims()
                    if (fresh,cc)!=(a,cs):
                        time.sleep(2);continue
                    row=client.get_record(PLATFORM_OUTPUTS_TABLE,RID);m=claim_marker(row)
                    need(m and m.get("claim_id")==c.get("claim_id") and m.get("job_id")==job,"canonical_render_marker")
                    result=process_one_output(client,row)
                    after=one("platform_outputs",id=OID);cc=claims()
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
            print("WATER_TAXI_BLOCKED="+code,flush=True);sys.exit(1)
