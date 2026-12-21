"""#4632: two unclaimed Tram videos, replace wrong neighborhood photos.
Preserve the original request, all siblings incl attached TikTok, source evidence,
paid narration/music, approval/schedule fences. No new paid calls."""
import copy,hashlib,io,json,os,re,sys,time
from pathlib import Path
from datetime import datetime,timezone
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
CDN="https://media.chicagoshining.com/"
PARENT="recPxL8BurVB3Jsky"; REQUEST="recCh393Q5sxKBnxY"; PROFILE="63c2e81b-0cd1-423d-a033-11366e69bdee"; PRKEY="recgtK8Z7eNADNtVy"
JOB="spj-1b697f3061f6"; DONOR="recRVdJBPThP6xO6T"; MARK="Studio_Tram_Source_Revision_4632"
VOICE_ID="1-OvQSu33DBLrHTB8D-vTCofq58OaykiS"
VOICE_SHA="ca19c2e9ffbbcb1a938c6e8df3331973329f183eb19769bc5cfbf5683ca20ad1"
VOICE_URL="https://drive.google.com/uc?id="+VOICE_ID+"&export=download"
SCRIPT="For epic skyline shots fast, ride New York's Roosevelt Island Tramway over the East River."
MUSIC_ID="17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X";MUSIC_URL="https://drive.google.com/uc?export=download&id="+MUSIC_ID
TARGETS={13059:("recHqbG6CS0SXNjl3","Instagram","Reel","rec7KcGFsGZHsAruC","Waiting in Render Queue"),13060:("recDEB1x1CjlCRvwd","YouTube","Short","recH5zCPTt5lVUMlu","Ready for Render")}
OLD_NAMES=("Tottenville-11","Tottenville-9","Tottenville-6","Tottenville-5","Tottenville-3","Tottenville-2","Tottenville-1","City-Island-10")
# exact original catalog id, derivative id, derivative source id, Drive file id
SOURCES=(
(5,"recc9MhIwcsbRuiBh","rect2i39xfMQOdUbm","c8d8d4ab51a44a6eba","1VxE3_d1BdRGfReT0hzwxKlB0wUtg9bgO"),
(6,"recIJSsb5ufaKx73v","rec6WaFGGiOdoO2ez","dccfdb4376e6404fb7","1YFOmgm0SE2o64ABQDJnmnhkVVA8tI1un"),
(2,"rectEk3Km5pFJjOhK","recNB2qAch8Ri4a0U","46e1371929144346be","1Dzu80FU1D80fSByW-IwyQTA_qJKmugjd"),
(3,"recjOXMokaRNl3uqe","rec9L86iNs3h0HDck","5a318b4efe7247dc85","1HI-mxrpGk0sbYzo9az4sAlPlrRkunqVz"),
(4,"rec4ymgN8n1xAMo2j","recRn25RDPkTxaaSI","c8e19c5bce5e440c89","1zlyx-_rkJ3w3irZvIRBxBUQVttV7vpVg"),
(7,"recuh150rVaAkzguH","recWDXCBF838spCHT","be11b92e361f4421b1","1XfNuDbRk6Bc2qbYWBOQ3y6Exk20eeE4S"),
(9,"recRa1R5rJ3R8yeaE","recvrOM6bZO9Bq3rP","6ecd80530a844bdda7","1bz_2u1Avb2R35ykooLYf2W8OnMxVPjZb"),
(1,"recLKNQbBHhaQcSvu","recJIMR8BdaWKCqZ4","2f309c969aa246f1a5","1N0JBK1p9oXxNiUpOlGbNNmg3yUEwe80H"))
FENCES=("production_approved_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","publish_hold_reason","publish_hold_source","test_run_id","publish_asset_url")
BAG_FENCES=("Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Supabase_Approval_Receipt","Platform_Post_ID","YouTube_Video_ID","Publish_Started_At","Publish_Attempt_Count","Studio_R4_Render_Claim_4403","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324")
def need(ok,why):
    if not ok:raise RuntimeError(why)
def sha(b):return hashlib.sha256(b).hexdigest()
def digest(v):return sha(json.dumps(v,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode())
def has(v):return v not in (None,"",False,0,"false","0","null")
def name(spec):return "Roosevelt-Island-Tram-"+str(spec[0])+"__9x16__fill-crop-v2.jpg"
def transfer(spec):return "ITEM4-VARIANT-fill-crop-v2-"+DONOR+"-"+spec[3]+"-9x16"
def validate_parent(p,r):
    e=p.get("extras") or {};j=r.get("production_job") or {}
    need(p.get("airtable_record_id")==PARENT and p.get("content_profile_id")==PROFILE
         and r.get("airtable_record_id")==REQUEST and r.get("id")==p.get("production_request_id")
         and r.get("promoted_content_item_id")==p.get("id") and r.get("request_status")=="Promoted"
         and r.get("production_notes")=="origin=autonomous" and j.get("job_id")==JOB
         and j.get("step")=="render" and not j.get("selected_photo_identity") and not j.get("lease_token"),"parent_or_original_producer_changed")
    need(e.get("Voiceover_Script")==SCRIPT and e.get("Voiceover_URL")==VOICE_URL and e.get("Voiceover_Google_Drive_File_ID")==VOICE_ID
         and e.get("Voiceover_Normalization_Status")=="Normalized","parent_narration_changed")
    rec=json.loads(str(e["Voiceover_Normalization_Details"]).split("[runner-narration-v1] ",1)[1])
    need(rec.get("audio_sha256")==VOICE_SHA and rec.get("file_id")==VOICE_ID and rec.get("content_id")==PARENT
         and rec.get("profile_id")==PROFILE and rec.get("script_sha256")==sha(SCRIPT.encode())
         and rec.get("provider")=="elevenlabs" and len(rec.get("provider_receipts") or [])==1,"paid_receipt_changed")
def mutable(o):
    return (o.get("output_status")=="In Production" and o.get("publish_status")=="Not Ready" and o.get("review_status") in (None,"","Pending Review")
         and o.get("do_not_publish") is False and o.get("auto_publish_enabled") is False and not any(has(o.get(k)) for k in FENCES)
         and not any(o.get(k) for k in ("remotion_job_id","remotion_props","final_file_url","studio_preview_url")))
def validate(n,o,link,claims,p,r):
    rid,platform,kind,dest,status=TARGETS[n]; b=o.get("error_messages") or {};s=o.get("selected_assets") or {}; clips=o.get("render_clip_list") or []
    need((o.get("output_number"),o.get("airtable_record_id"),o.get("platform"),o.get("studio_output_type"))==(n,rid,platform,kind)
         and o.get("content_item_id")==p.get("id") and o.get("content_profile_id")==PROFILE
         and link.get("airtable_record_id")==dest and link.get("platform_output_id")==o.get("id")
         and link.get("content_item_id")==p.get("id") and link.get("production_request_id")==r.get("id") and link.get("enabled") is True
         and link.get("platform")==platform and link.get("output_type")==kind and link.get("aspect_ratio")==o.get("aspect_ratio")=="9:16","output_destination_identity")
    need(mutable(o) and not claims and o.get("render_status")==status and o.get("updated_at") and MARK not in b
         and not any(has(b.get(k)) for k in BAG_FENCES),"lifecycle_or_prior_claim")
    need(o.get("output_title")=="Tram Views, Fast Plan" and o.get("output_caption") and o.get("render_total_frames")==147
         and s.get("authority")=="studio_owner_uploaded_exact_source" and s.get("production_request_record_id")==REQUEST
         and s.get("target_total_frames")==147 and s.get("selection_status")=="Selected"
         and len(clips)==len(s.get("selected_clips") or [])==8 and [c.get("assetName") for c in clips]==[x+"__9x16__fill-crop-v2.jpg" for x in OLD_NAMES]
         and b.get("Voiceover_URL")==VOICE_URL and str(b.get("Voiceover_Duration_Seconds"))=="4.783311"
         and b.get("Music_URL")==MUSIC_URL and str(b.get("Studio_Effective_Video_Duration_Seconds"))=="30"
         and b.get("Timing_Status")=="Skipped" and str(b.get("Render_Total_Frames"))=="147"
         and b.get("Composition_ID")=="ChicagoShiningPhotoSequence","wrong_source_checkpoint_changed")
def catalog(spec,raw,v):
    num,rid,vid,sid,drive=spec
    for row,aid in ((raw,rid),(v,vid)):
        m=row.get("metadata") or {}
        need(row.get("airtable_record_id")==aid and row.get("active") is True and row.get("do_not_use") is False and row.get("asset_status")=="Available"
             and m.get("rights_status")=="Owned" and m.get("content_profile_airtable_id")==PRKEY and "roosevelt island" in m.get("location","").lower(),"catalog_source_identity")
    need(raw.get("asset_name")=="Roosevelt Island Tram "+str(num) and raw.get("asset_role")=="Raw Photo"
         and "tram" in raw["metadata"].get("visible_subjects","").lower() and v.get("asset_role")=="Other" and v.get("asset_name")==name(spec)
         and v.get("google_drive_file_id")==drive and v.get("mime_type")=="image/jpeg" and v["metadata"].get("studio_transfer_id")==transfer(spec)
         and raw.get("google_drive_file_id")!=drive and raw["metadata"].get("visible_subjects")==v["metadata"].get("visible_subjects"),"catalog_derivative_identity")
def build(n,o,proof,cover):
    b=copy.deepcopy(o["error_messages"]);s=copy.deepcopy(o["selected_assets"]);clips=[];sel=[];start=0
    need(len(proof)==8 and len({x["sha256"] for x in proof})==8 and len({x["pixel_sha256"] for x in proof})==8,"eight_distinct_verified_sources")
    for i,(spec,ev) in enumerate(zip(SOURCES,proof)):
        num,rid,vid,sid,drive=spec
        need(ev["variant_id"]==vid and ev["raw_id"]==rid and ev["drive_id"]==drive and ev["url"]==CDN+"studio/previews/repairs/issue4632/tram/source-"+ev["sha256"]+".jpg","source_receipt")
        frames=112+(i>=4);c=copy.deepcopy(o["render_clip_list"][i]);x=copy.deepcopy(s["selected_clips"][i])
        for y in (c,x):
            y.update(url=ev["url"],src=ev["url"],startFrame=start,durationFrames=frames,beatSync=False,motionStyle="none",motion={"type":"none","intensity":"normal"},transition=None)
            y["renderDirective"]={**(y.get("renderDirective") or {}),"beatSync":False,"motion":"none","transition":"none"}
        c.update(mediaAssetRecordId=vid,googleDriveFileId=drive,assetName=name(spec))
        for key,val in (("media_asset_record_id",vid),("google_drive_file_id",drive),("asset_name",name(spec))):
            if key in c:c[key]=val
        x.update(source="studio_verified_library_variant",source_asset_id=sid,media_asset_record_id=vid,google_drive_file_id=drive,google_drive_url="https://drive.google.com/file/d/"+drive+"/view",asset_name=name(spec))
        for key,val in (("mediaAssetRecordId",vid),("googleDriveFileId",drive),("assetName",name(spec))):
            if key in x:x[key]=val
        clips.append(c);sel.append(x);start+=frames
    need(start==900,"duration")
    raw=json.dumps(clips,ensure_ascii=False,separators=(",",":"))
    s.update(authority="studio_owner_authorized_library_source_revision",production_request_output_record_id=TARGETS[n][3],target_total_frames=900,validation_status="Valid",selected_clips=sel)
    s["render_prep"]={**s["render_prep"],"render_total_frames":900,"render_clip_list_json":raw}
    b["Render_Total_Frames"]=900;b["Timing_Status"]="Skipped"
    b["Asset_Selection_Notes"]="Owner-directed exact Roosevelt Island source correction; matched owned originals and Drive variants, immutable readback receipts; original source preserved."
    for i,c in enumerate(clips[:3],1):
        b[f"Clip_{i}_URL"]=c["url"];b[f"Selected_Clip_{i}_URL"]=c["url"];b[f"Selected_Clip_{i}_Media_Asset_ID"]=c["mediaAssetRecordId"];b[f"Clip_{i}_Duration_Frames"]=c["durationFrames"]
    b[MARK]={"origin":"owner_authorized_wrong_location_revision","source_receipts":proof,"voice_sha256":VOICE_SHA,"cover_sha256":cover["sha256"],
         "original_row_sha256":digest(o),"original_sources":{k:o.get(k) for k in ("selected_assets","render_clip_list","render_total_frames","thumbnail_url","error_messages")},
         "recorded_at":datetime.now(timezone.utc).isoformat()}
    return dict(render_status="Ready for Render",render_total_frames=900,render_clip_list=clips,selected_assets=s,thumbnail_url=cover["url"],error_messages=b)
def selftest():
    o={"render_clip_list":[{"assetName":x} for x in OLD_NAMES],"selected_assets":{"selected_clips":[{} for _ in SOURCES],"render_prep":{}},"error_messages":{}}
    ev=[dict(raw_id=s[1],variant_id=s[2],drive_id=s[4],sha256=sha(str(s).encode()),pixel_sha256=sha(("pixels"+str(s)).encode()),url=CDN+"studio/previews/repairs/issue4632/tram/source-"+sha(str(s).encode())+".jpg") for s in SOURCES]
    out=build(13059,o,ev,{"sha256":"cover","url":"cover"})
    assert out["render_total_frames"]==sum(x["durationFrames"] for x in out["render_clip_list"])==900
    assert [x["startFrame"] for x in out["render_clip_list"]]==[0,112,224,336,448,561,674,787]
    assert out["error_messages"][MARK]["original_sources"]["render_clip_list"]==o["render_clip_list"]
    assert all("Roosevelt-Island-Tram" in x["assetName"] for x in out["render_clip_list"])
    assert not any(k in out for k in FENCES)
    for bad in (ev[:7], [ev[0]]*8,[{**ev[0],"url":"https://other.invalid"}]+ev[1:]):
        try:build(13059,o,bad,{"sha256":"cover","url":"cover"})
        except RuntimeError:pass
        else:raise AssertionError("bad revision accepted")
    assert not mutable({"output_status":"In Production","publish_status":"Not Ready","do_not_publish":True,"auto_publish_enabled":False})
    assert not mutable({"output_status":"In Production","publish_status":"Not Ready","do_not_publish":False,"auto_publish_enabled":False,"scheduled_post_date":"expired"})
    print("TRAM_FIXTURE_PASS")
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
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from branding.watermark import apply_watermark_bytes,brand_watermark_bytes
    from audio.voiceover_duration import probe_audio_duration_bytes
    from r4.processor import process_one
    from r5.processor import process_one_output,_classify_status,_status_payload
    from render.concurrent_claim import claim_marker,trial_enabled
    client=AirtableClient();drive=GoogleDriveClient();storage=R2UploadClient(pipeline_settings(client))
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"];sb={"apikey":key,"Authorization":"Bearer "+key};rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def req(method,url,headers=None,params=None,body=None,raw=False):
        with requests.Session() as session:
            session.trust_env=False
            r=session.request(method,url,headers=headers,params=params,json=body,timeout=(10,60),allow_redirects=False)
            need(r.status_code==200,"request_http_"+str(r.status_code));return r.content if raw else r.json()
    def rows(table,**filters):
        result=req("GET",PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":10,**{k:"eq."+str(v) for k,v in filters.items()}})
        need(isinstance(result,list),"canonical_rows");return result
    def one(table,**filters):
        result=rows(table,**filters);need(len(result)==1,"canonical_identity");return result[0]
    def health():
        h=req("GET","http://127.0.0.1:3350/health");w=req("GET","http://127.0.0.1:3350/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")=="2026-12-16-fb2-invalid-media-fence-975a" and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase"
             and h.get("supabase_pipeline_writes") is True and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False
             and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False
             and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id() and trial_enabled(),"health_or_governor")
    def checkpoint():
        p=one("content_items",airtable_record_id=PARENT);r=one("production_requests",airtable_record_id=REQUEST);validate_parent(p,r)
        fam=rows("production_request_outputs",production_request_id=r["id"])
        enabled=[x for x in fam if x.get("enabled") is True]
        need(len(enabled)==6 and len({x.get("platform_output_id") for x in enabled})==6 and all(x.get("content_item_id")==p["id"] and x.get("platform_output_id") for x in enabled),"fanout_changed")
        return p,r,fam
    def bytes_for(file,limit):
        meta=drive.get_file(file,fields="id,size,mimeType,trashed,md5Checksum")
        need(meta.get("id")==file and meta.get("trashed") is False and 0<int(meta.get("size") or 0)<=limit and re.fullmatch("[a-f0-9]{32}",str(meta.get("md5Checksum") or "")),"drive_identity_or_budget")
        data,_=drive.download_file(file,timeout=60)
        need(len(data)==int(meta["size"]) and hashlib.md5(data).hexdigest()==meta["md5Checksum"],"drive_readback")
        return data
    def put(data,ext,kind):
        hash_=sha(data); object_key="studio/previews/repairs/issue4632/tram/"+kind+"-"+hash_+"."+ext
        url=storage.preview_url(object_key);need(url==CDN+object_key,"media_namespace")
        origin=urlsplit(storage._upload_url());need(origin.scheme=="https" and origin.hostname and not origin.username and not origin.password,"storage_authority")
        endpoint=urlunsplit((origin.scheme,origin.netloc,"/lifecycle/object","",""))
        def head():
            with requests.get(endpoint,params={"key":object_key},headers=storage._headers(),timeout=(5,20),allow_redirects=False) as res:
                j=res.json()
                if res.status_code in (200,404) and j.get("ok") is False and j.get("error")=="Not found" and j.get("key")==object_key:return False
                obj=j.get("object") or {};need(res.status_code==200 and j.get("ok") is True and obj.get("key")==object_key and obj.get("size")==len(data),"storage_conflict")
                return True
        if not head():storage.put_object(object_key,data,"image/"+("jpeg" if ext=="jpg" else "png"))
        need(head() and sha(req("GET",url,raw=True))==hash_,"public_byte_readback")
        return {"url":url,"sha256":hash_}
    health()
    with g.exact_preparation_slot(wait_seconds=120) as owned:
        owned();p,r,fam=checkpoint();before={};armed={}
        for n,(_,_,_,dest,_) in TARGETS.items():
            o=one("platform_outputs",output_number=n);link=next(x for x in fam if x["airtable_record_id"]==dest)
            validate(n,o,link,rows("studio_render_claims_4403",output_id=o["id"]),p,r);before[n]=(o,link)
        proof=[];cover_source=None
        with g.resource_slot("transfer",key="4632-tram-source-correction",limit=1,wait_seconds=10):
            owned();health()
            voice=bytes_for(VOICE_ID,16*1024*1024);need(sha(voice)==VOICE_SHA and abs(probe_audio_duration_bytes(voice)-4.783311)<.15,"original_narration_bytes")
            music=one("media_assets",airtable_record_id="recx32QBVJGH4ImlH")
            need(music.get("google_drive_file_id")==MUSIC_ID and music.get("active") is True and music.get("do_not_use") is False and music.get("asset_status")=="Available" and music.get("metadata",{}).get("rights_status")=="Owned","music_authority")
            need(abs(probe_audio_duration_bytes(bytes_for(MUSIC_ID,32*1024*1024))-29.022041)<.2,"music_bytes")
            for spec in SOURCES:
                owned();health();num,rid,vid,sid,file=spec;raw=one("media_assets",airtable_record_id=rid);v=one("media_assets",airtable_record_id=vid);catalog(spec,raw,v)
                original=bytes_for(raw["google_drive_file_id"],32*1024*1024);variant=bytes_for(file,24*1024*1024)
                with Image.open(io.BytesIO(original)) as src,Image.open(io.BytesIO(variant)) as im:
                    need(im.format=="JPEG" and im.size==(1080,1920),"variant_geometry")
                    master=ImageOps.exif_transpose(src).convert("RGB");right=im.convert("RGB");small=right.resize((54,96),Image.Resampling.LANCZOS)
                    # Compare actual decoded pictures, not filenames. Allow the
                    # historical fill-crop's crop origin to vary within the raw photo.
                    diffs=[]
                    for a in (0,.25,.5,.75,1):
                        for b in (0,.25,.5,.75,1):
                            left=ImageOps.fit(master,(54,96),method=Image.Resampling.LANCZOS,centering=(a,b))
                            diffs.append(sum(ImageStat.Stat(ImageChops.difference(left,small)).mean)/3)
                    score=min(diffs);need(score<=14,"owned_master_variant_pixels_unmatched")
                    pix=sha(right.tobytes())
                ev=put(variant,"jpg","source")
                proof.append({**ev,"raw_id":rid,"raw_sha256":sha(original),"raw_drive_id":raw["google_drive_file_id"],"variant_id":vid,"drive_id":file,"pixel_sha256":pix,"match_mae":round(score,4),"bytes":len(variant)})
                if num==1:cover_source=variant
            need(cover_source is not None,"cover_source")
            with Image.open(io.BytesIO(cover_source)) as im:cover=im.convert("RGBA")
            draw=ImageDraw.Draw(cover,"RGBA");draw.rounded_rectangle((70,1210,1010,1580),radius=36,fill=(0,0,0,190))
            font=ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf",100)
            for line,y in (("TRAM VIEWS",1260),("FAST PLAN",1400)):draw.text((540,y),line,font=font,anchor="ma",fill=(255,223,120,255),stroke_width=2,stroke_fill=(0,0,0,255))
            raw=io.BytesIO();cover.convert("RGB").save(raw,"PNG");mark=brand_watermark_bytes(client);need(mark,"brand_watermark_missing")
            png=apply_watermark_bytes(raw.getvalue(),mark,output_format="png");cover=put(png,"png","cover")
        owned();health();need(checkpoint()==(p,r,fam),"family_checkpoint_drift")
        for n,(o,link) in before.items():
            owned();health();fresh=one("platform_outputs",id=o["id"]);need(fresh==o,"output_revision_drift")
            validate(n,fresh,link,rows("studio_render_claims_4403",output_id=o["id"]),p,r)
            delta=build(n,o,proof,cover)
            result=req("PATCH",PROJECT+"/rest/v1/platform_outputs",{**sb,"Prefer":"return=representation"},
                {"id":"eq."+o["id"],"updated_at":"eq."+o["updated_at"],"output_status":"eq.In Production","render_status":"eq."+o["render_status"],"remotion_job_id":"is.null","final_file_url":"is.null","production_approved_at":"is.null","published_at":"is.null","publish_hold_reason":"is.null","do_not_publish":"eq.false"},delta)
            need(len(result)==1,"source_revision_cas_no_retry")
            a=one("platform_outputs",id=o["id"])
            need(all(a.get(k)==v for k,v in delta.items()) and mutable(a) and not rows("studio_render_claims_4403",output_id=o["id"])
                 and json.loads(a["render_clip_list_text"])==a["render_clip_list"] and json.loads(a["selected_assets_text"])==a["selected_assets"]
                 and {k:v for k,v in a.items() if k not in (*delta,"updated_at","render_clip_list_text","selected_assets_text")}=={k:v for k,v in o.items() if k not in (*delta,"updated_at","render_clip_list_text","selected_assets_text")},"source_revision_readback")
            armed[n]=a
            print("TRAM_4632="+json.dumps({"output":n,"status":"source_verified","frames":900,"distinct_sources":8,"paid_synthesis":False}),flush=True)
    # Release preparation capacity before rendering. Admit each independently
    # in order; only retry a proved nonmutating capacity deferral, never an
    # uncertain/accepted provider launch. The first delivery frees the slot.
    for n,(o,_) in before.items():
        for attempt in range(3):
            try:
                with g.exact_preparation_slot(wait_seconds=45) as owned:
                    owned();health();fresh=one("platform_outputs",id=o["id"]);claims=rows("studio_render_claims_4403",output_id=o["id"])
                    need(len(claims)<=1,"unexpected_claim")
                    if claims:break
                    need(fresh==armed[n] and mutable(fresh) and fresh["render_status"]=="Ready for Render" and fresh["render_total_frames"]==900,"admission_fence")
                    result=process_one(output_record_id=o["airtable_record_id"])
                    claims=rows("studio_render_claims_4403",output_id=o["id"]);need(len(claims)<=1,"unexpected_claim")
                    if claims:break
                    need(result.get("reason") in ("waiting_for_remotion_slot","render_capacity_deferred","workload_admission_deferred") and one("platform_outputs",id=o["id"])==fresh,"admission_unconfirmed_no_retry")
            except g.AdmissionDeferred:
                claims=rows("studio_render_claims_4403",output_id=o["id"]);need(len(claims)<=1,"unexpected_claim")
                if claims:break
                need(one("platform_outputs",id=o["id"])==armed[n],"admission_drift")
            time.sleep(8)
        claims=rows("studio_render_claims_4403",output_id=o["id"]);need(len(claims)<=1,"unexpected_claim")
        print("TRAM_4632="+json.dumps({"output":n,"status":"render_owned" if claims else "pending_admission"}),flush=True)
        if not claims:continue
        end=time.monotonic()+240
        while time.monotonic()<end:
            a=one("platform_outputs",id=o["id"]);claims=rows("studio_render_claims_4403",output_id=o["id"]);need(len(claims)<=1,"claim_identity")
            if not claims:break
            c=claims[0];job=c.get("job_id")
            need(re.fullmatch("job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}",job or "") and c.get("status_url")=="http://127.0.0.1:3333/status/"+job
                 and a.get("remotion_job_id")==job and a.get("render_total_frames")==900 and a.get("error_messages",{}).get(MARK),"exact_render_identity")
            if c["state"]=="settled":
                need(c["terminal_proof"]["status"]=="completed" and a["output_status"]=="Ready for Review" and a["render_status"]=="Rendered" and a["final_file_url"] and a["studio_preview_url"] and a["final_file_storage_status"]=="Uploaded","delivery_readback")
                print("TRAM_4632="+json.dumps({"output":n,"status":"delivered","claim_id":c["claim_id"]}),flush=True);break
            need(c["state"]=="attached" and a["render_status"]=="Rendering" and a["output_status"]=="In Production" and not any(a.get(k) for k in FENCES),"harvest_fence")
            status=req("GET",c["status_url"]);route=_classify_status(status)
            need(_status_payload(status).get("jobId")==job,"provider_exact_job")
            if route=="complete":
                health();fresh=one("platform_outputs",id=o["id"]);cc=one("studio_render_claims_4403",output_id=o["id"])
                if (fresh,cc)!=(a,c):
                    need(cc["state"]=="settled","claim_changed");continue
                record=client.get_record(PLATFORM_OUTPUTS_TABLE,o["airtable_record_id"]);m=claim_marker(record)
                need(m and m.get("claim_id")==c["claim_id"] and m.get("job_id")==job,"canonical_marker")
                result=process_one_output(client,record)
                after=one("platform_outputs",id=o["id"]);cl=one("studio_render_claims_4403",output_id=o["id"])
                if cl["state"]=="settled":continue
                need(result.get("reason")=="r5_harvest_capacity_deferred" and after==a and cl==c,"harvest_unconfirmed_no_retry")
            elif route not in ("pending","processing"):break
            time.sleep(8)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            code=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            print("TRAM_BLOCKED="+code,flush=True);sys.exit(1)
