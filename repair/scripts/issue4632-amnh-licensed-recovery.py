"""Exact owner-authorized AMNH source and soundtrack revision, no new TTS.
Protected only: retain original family, Stories, held output and all approvals.
The four CC0 photo masters are catalogued truthfully as Licensed, never Owned.
"""
import copy,hashlib,io,json,os,re,sqlite3,sys,time,uuid
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlsplit,urlunsplit
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
LOCAL="http://127.0.0.1:3350";CDN="https://media.chicagoshining.com/"
VERSION="2026-12-17-native-receipt-jpeg-draft-4632"
P="811b972e-edee-401b-9ebc-8e36fcfa0e5a";PK="reczd1uarZikexXAh"
R="1ed639ba-92e6-46d3-a44f-147e73032552";RK="recI0HgH0MnbQ6QAc";JOB="spj-fdf8828cf953"
PROFILE="63c2e81b-0cd1-423d-a033-11366e69bdee";PROFILE_KEY="recgtK8Z7eNADNtVy"
TARGETS=((13106,"0cecea99-731f-4b9d-b066-e3dbd5997fca","recOdVNx8GYPAqc52","recAxsGJ1YFgWLU8o","Facebook","Reel"),(13107,"e7ec24d8-a020-4d85-9d59-b7501a1c0124","recJnc3Ss5O7rfGOD","recSvcYN7GAyCsSrW","TikTok","Video Draft"),(13108,"840ff0fd-ecd6-482b-894d-fdadc0115255","recb3DRj4PIE4NtlS","rec50IMnL2USPL7je","YouTube","Short"))
STORY_FP="83ef90540c3dc14fdd5e93fa9d9470bc7234d46d1f52729e730a7db3ffe7751d"
VOICE="hv8WzBOrsvuSUeIQGOCM";TEXT="When rain hits New York City, head to the American Museum of Natural History."
VOICE_SHA="86f4032f3691e9087ba8422de4cf537f9208a49e7740068b077be71bacadf775";VOICE_URL=CDN+"studio/previews/story-voiceover/"+PK+"/"+STORY_FP+".mp3"
MUSIC="rectuNg9zTiPiF81G";MUSIC_DRIVE="1aJJA3CO_XPl_F51kuufkrElhVdwXjKaG";MUSIC_SHA="50dbff3454bb43ce02e88b311e35eb9d22e706a8e4d887a515493e46e7a5cb51";MUSIC_URL="https://drive.google.com/uc?export=download&id="+MUSIC_DRIVE
ORIG="rech4GmfStnzALBBH";ORIG_DRIVE="1Moh0sgWarxlMySptZS3_j-w_pb00nxVa";ORIG_SHA="4a39a1b5f6c2d03a49ab2463539b02b958884ba147811398fcb48b3f04efed16"
MARK="SM_4632_AMNH_Licensed_Source_Revision";LICENSE="https://creativecommons.org/publicdomain/zero/1.0/"
SPECS=(
("Tyrannosaurus rex","Tyrannosaurus_rex_at_the_American_Museum_of_Natural_History.jpg","1/17",(3888,2592)),
("Mastodon","Mastodon_skeleton_at_AMNH.jpg","e/ef",(2783,2050)),
("Mononykus","Mononykus_at_AMNH.jpg","f/f8",(3574,2170)),
("Macrauchenia","Macrauchenia_skeleton_at_AMNH.jpg","1/18",(3659,2243)),
)
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(b):return hashlib.sha256(b).hexdigest()
def digest(x):return sha(json.dumps(x,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode())
def empty(x):return x in (None,"",False,0,"0","false",{},[])
def now():return datetime.now(timezone.utc).isoformat()
def emit(event,**kwargs):print("AMNH_4632="+json.dumps({"event":event,**kwargs},separators=(",",":")),flush=True)
def spec_identity(s):
    label,file,folder,size=s;page="https://commons.wikimedia.org/wiki/File:"+file;source="https://upload.wikimedia.org/wikipedia/commons/"+folder+"/"+file
    identity=uuid.uuid5(uuid.NAMESPACE_URL,page)
    return label,file,page,source,size,str(identity),"rec"+identity.hex[:14]
FENCES=("production_approved_at","published_at","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","platform_post_url","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source","test_run_id","publish_asset_url","remotion_job_id","final_file_url","studio_preview_url","remotion_props")
BAG_FENCES=("Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Supabase_Approval_Receipt","Platform_Post_ID","Platform_Media_ID","YouTube_Video_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Attempt_Count","Studio_R4_Render_Claim_4403","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324","Timing_Status","Timing_Timeline_JSON")
def job_checkpoint(j):
    reason="voiceover_claim_or_attempt_reconciliation_required";heal=j.get("heal") or {}
    if j.get("job_id")!=JOB or j.get("lease_token") or j.get("selected_photo_identity"):return False
    if j.get("step")=="blocked":return j.get("error")==reason or (j.get("error") is None and heal.get("last_block_error")==reason)
    return j.get("step")=="escalated" and j.get("error")==reason and heal.get("last_block_error")==reason and heal.get("resume_count")==heal.get("max_resumes")==5 and bool(heal.get("escalated_at"))
def validate(o,t):
    num,oid,rid,dest,platform,typ=t;b=o.get("error_messages") or {};s=o.get("selected_assets") or {};clips=o.get("render_clip_list") or [];p=s.get("render_prep") or {}
    need((o.get("output_number"),o.get("id"),o.get("airtable_record_id"),o.get("platform"),o.get("studio_output_type"),o.get("content_item_id"),o.get("content_profile_id"),o.get("aspect_ratio"))==(num,oid,rid,platform,typ,P,PROFILE,"9:16"),"target_identity")
    need(o.get("output_title")=="AMNH Rain Plan" and o.get("output_caption") and o.get("output_status")=="In Production" and o.get("review_status")=="Pending Review" and o.get("publish_status")=="Not Ready" and o.get("render_status") is None and o.get("do_not_publish") is False and not any(not empty(o.get(k)) for k in FENCES) and not any(not empty(b.get(k)) for k in BAG_FENCES) and MARK not in b,"target_lifecycle")
    need(s.get("authority")=="studio_owner_uploaded_exact_source" and s.get("production_request_record_id")==RK and s.get("production_request_output_record_id")==dest and s.get("selection_status")=="Selected" and s.get("validation_status")=="Valid" and s.get("selected_clip_count")==1 and s.get("target_total_frames")==o.get("render_total_frames")==900 and len(clips)==len(s.get("selected_clips") or [])==1 and json.loads(p.get("render_clip_list_json","null"))==clips,"original_package")
    c=clips[0];k=s["selected_clips"][0]
    need(c["mediaAssetRecordId"]==k["media_asset_record_id"]==ORIG and c["googleDriveFileId"]==k["google_drive_file_id"]==ORIG_DRIVE and c["startFrame"]==0 and c["durationFrames"]==900 and c["url"]==k["url"] and c["url"].startswith(CDN+"studio/previews/item4/"+RK+"/") and not p.get("voiceover_url") and not p.get("music_url"),"original_clip")
    d=json.loads(b["Studio_Output_Directives_JSON"]);need(d.get("production_request_record_id")==RK and d.get("production_request_output_record_id")==dest and d.get("voiceover_mode")=="Yes" and d.get("background_music_mode")=="No" and d.get("video_duration_seconds")==30,"original_directives")
def build(o,sources):
    s=copy.deepcopy(o["selected_assets"]);b=copy.deepcopy(o["error_messages"]);c=copy.deepcopy(o["render_clip_list"]);k=s["selected_clips"];p=s["render_prep"]
    need(len(sources)==4 and len({x["sha256"] for x in sources})==4 and all(x["rights"]=="Licensed" and x["license"]==LICENSE for x in sources),"source_receipts")
    c[0].update(durationFrames=180,beatSync=False);k[0].update(durationFrames=180,beatSync=False)
    for i,x in enumerate(sources,2):
        overlay=copy.deepcopy(c[0]["overlay"]);overlay["text"]=x["label"]
        common=dict(id="amnh-cc0-"+str(i),order=i,src=x["url"],url=x["url"],startFrame=(i-1)*180,durationFrames=180,caption=x["label"],overlay=overlay,motionStyle="none",fitMode="full_with_solid_background",beatSync=False)
        c.append(dict(common,assetName=x["name"],mediaKind="photo",media_kind="photo",mediaAssetRecordId=x["record_id"],googleDriveFileId=x["drive_id"],google_drive_file_id=x["drive_id"]))
        k.append(dict(common,asset_name=x["name"],media_kind="photo",aspect_ratio="9:16",media_asset_record_id=x["record_id"],google_drive_file_id=x["drive_id"],google_drive_url=x["drive_url"],source_asset_id=x["record_id"],source="owner_authorized_cc0_library_photo"))
    s.update(authority="studio_owner_authorized_library_source_revision",selected_clip_count=5,selected_duration_frames_total=900,selection_summary="Existing Gilder Center source plus four owner-authorized CC0 AMNH photographs; no Chicago substitutions.")
    p.update(render_clip_list_json=json.dumps(c,separators=(",",":"),ensure_ascii=False),render_clip_count=5,render_total_frames=900,voiceover_url=VOICE_URL,music_url=MUSIC_URL,music_volume=.35,prep_notes="Owner-authorized exact licensed AMNH visual revision; original verified utterance; existing licensed soundtrack.",brand_text="NYC")
    for i in range(1,4):
        p["compatibility_clip_"+str(i)+"_url"]=c[i-1]["url"];p["compatibility_clip_"+str(i)+"_duration_frames"]=180
        b["Clip_"+str(i)+"_URL"]=c[i-1]["url"];b["Clip_"+str(i)+"_Duration_Frames"]=180
        b["Selected_Clip_"+str(i)+"_URL"]=c[i-1]["url"];b["Selected_Clip_"+str(i)+"_Media_Asset_ID"]=c[i-1].get("mediaAssetRecordId",ORIG)
    d=json.loads(b["Studio_Output_Directives_JSON"]);d.update(background_music_mode="Yes",voiceover_duration_seconds=4.133)
    b.update(Studio_Output_Directives_JSON=json.dumps(d,separators=(",",":"),ensure_ascii=False),Studio_Effective_Background_Music_Mode="Yes",Studio_Effective_Voiceover_Mode="Yes",Voiceover_URL=VOICE_URL,Voiceover_Duration_Seconds=4.133,Studio_Effective_Voiceover_Duration_Seconds=4.133,Music_URL=MUSIC_URL,Music_Volume=.35,Music_Ducked_Volume=.05,Music_Ducking_Enabled=True,Requested_Video_Clip_Count_Exact=5,Asset_Selection_Notes="Owner-authorized CC0 AMNH source revision with recorded provenance; exact original narration.",Selected_Clip_Count=5)
    b[MARK]={"original_row_sha256":digest(o),"original_selection":o["selected_assets"],"original_clips":o["render_clip_list"],"original_directives":o["error_messages"]["Studio_Output_Directives_JSON"],"original_clip_count":o["error_messages"].get("Requested_Video_Clip_Count_Exact"),"owner_authorized_free_photos":True,"owner_authorized_existing_soundtrack":True,"sources":sources,"narration":{"story_claim":STORY_FP,"script_sha256":sha(TEXT.encode()),"normalized_sha256":VOICE_SHA,"voice_id":VOICE,"no_new_synthesis":True},"music":{"asset":MUSIC,"drive":MUSIC_DRIVE,"sha256":MUSIC_SHA},"recorded_at":now(),"publishing_authorized":False}
    return dict(selected_assets=s,render_clip_list=c,selected_clip_count=5,error_messages=b)
def fixture():
    j={"job_id":JOB,"step":"escalated","error":"voiceover_claim_or_attempt_reconciliation_required","heal":{"last_block_error":"voiceover_claim_or_attempt_reconciliation_required","resume_count":5,"max_resumes":5,"escalated_at":"now"}}
    assert job_checkpoint(j) and not job_checkpoint({**j,"step":"render"}) and not job_checkpoint({**j,"job_id":"other"}) and not job_checkpoint({**j,"lease_token":"owned"}) and not job_checkpoint({**j,"heal":{}})
    assert len({spec_identity(x)[5] for x in SPECS})==4 and len({x[0] for x in TARGETS})==3
    base=dict(id="original",url="https://example.invalid/img.jpg",durationFrames=900,startFrame=0,overlay={"text":"AMNH Rain Plan"})
    o={"selected_assets":{"selected_clips":[copy.deepcopy(base)],"render_prep":{}},"render_clip_list":[base],"error_messages":{"Studio_Output_Directives_JSON":'{"background_music_mode":"No"}'}}
    sources=[dict(label=x[0],name=x[1],url="https://example.invalid/"+x[1],drive_id=str(i),record_id=spec_identity(x)[6],drive_url="https://drive.google.com/file/d/"+str(i)+"/view",sha256=sha(x[1].encode()),rights="Licensed",license=LICENSE) for i,x in enumerate(SPECS)]
    delta=build(o,sources);clips=delta["render_clip_list"]
    assert len(clips)==5 and sum(x["durationFrames"] for x in clips)==900 and [x["startFrame"] for x in clips]==[0,180,360,540,720]
    assert delta["error_messages"][MARK]["original_clips"]==o["render_clip_list"] and delta["selected_assets"]["render_prep"]["voiceover_url"]==VOICE_URL
    assert json.loads(delta["selected_assets"]["render_prep"]["render_clip_list_json"])==clips
    assert json.loads(delta["error_messages"]["Studio_Output_Directives_JSON"])["background_music_mode"]=="Yes"
    print("AMNH_4632_FIXTURE_PASS")
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    need((RUNNER/".env").is_file(),"runner_env")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from studio_produce import workload_governor as g
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from asset.constants import GDRIVE_STUDIO_INTAKE_FOLDER
    from asset.visual_screen import screen_asset
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from audio.voiceover_duration import probe_audio_duration_bytes
    from r3.processor import process_one as r3
    from t1.processor import process_one as t1
    from r4.processor import process_one as r4
    from render.concurrent_claim import trial_enabled
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and g.enabled() and not g.recovery_read_only_active() and trial_enabled(),"governor_version")
    client=AirtableClient();drive=GoogleDriveClient();storage=R2UploadClient(pipeline_settings(client))
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"];sb={"apikey":key,"Authorization":"Bearer "+key};rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def req(method,url,headers=None,params=None,body=None):
        with requests.Session() as sess:
            sess.trust_env=False
            r=sess.request(method,url,headers=headers,params=params,json=body,timeout=(10,70),allow_redirects=False)
            need(r.status_code in (200,201),"http_"+str(r.status_code));return r.json()
    def rows(table,**filters):return req("GET",PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":20,**{k:"eq."+str(v) for k,v in filters.items()}})
    def one(table,**filters):
        a=rows(table,**filters);need(len(a)==1,"canonical_identity_"+table);return a[0]
    def patch(table,row,delta,extra=None):
        a=req("PATCH",PROJECT+"/rest/v1/"+table,{**sb,"Prefer":"return=representation"},{"id":"eq."+row["id"],"updated_at":"eq."+row["updated_at"],**(extra or {})},delta)
        need(len(a)==1,"cas_no_replay");return a[0]
    def health():
        h=req("GET",LOCAL+"/health");w=req("GET",LOCAL+"/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")==VERSION and h.get("studio_write_source")==h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and h.get("recovery_read_only") is False and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id(),"health")
    def no_owner():
        with sqlite3.connect(g.database_path().resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:row=db.execute("SELECT state,token,lease_until FROM producer_jobs WHERE request_id=?",(RK,)).fetchone()
        need(row is None or (row[0]=="paused" and row[1] is None and row[2] is None),"producer_owner")
    def fetch(url,limit,mime=None,ua=None):
        with requests.Session() as sess:
            sess.trust_env=False
            with sess.get(url,stream=True,headers={"User-Agent":ua} if ua else {},timeout=(10,50),allow_redirects=False) as r:
                need(r.status_code==200 and (not mime or r.headers.get("Content-Type","").split(";")[0].lower() in mime),"media_http_"+str(r.status_code))
                data=bytearray()
                for part in r.iter_content(1024*128):
                    data.extend(part);need(len(data)<=limit,"media_byte_budget")
                need(bool(data),"empty_media");return bytes(data)
    def drive_bytes(d,limit,expected=None):
        meta=drive.get_file(d,fields="id,size,mimeType,trashed,md5Checksum,parents,name")
        need(meta.get("id")==d and meta.get("trashed") is False and 0<int(meta.get("size") or 0)<=limit and re.fullmatch("[a-f0-9]{32}",str(meta.get("md5Checksum") or "")),"drive_identity")
        data,_=drive.download_file(d,timeout=60)
        need(len(data)==int(meta["size"]) and hashlib.md5(data).hexdigest()==meta["md5Checksum"] and (expected is None or sha(data)==expected),"drive_byte_readback");return data,meta
    def family():
        p=one("content_items",id=P);r=one("production_requests",id=R);j=r.get("production_job") or {};e=p.get("extras") or {}
        need(p.get("airtable_record_id")==PK and p.get("production_request_id")==R and p.get("content_profile_id")==PROFILE and r.get("airtable_record_id")==RK and r.get("promoted_content_item_id")==P and r.get("request_status")=="Promoted" and job_checkpoint(j) and e.get("Voiceover_Script")==TEXT and e.get("Voice_ID")==VOICE and e.get("Include_Voiceover")=="Yes" and not e.get("Voiceover_URL"),"parent_or_request_identity")
        l=rows("production_request_outputs",production_request_id=R);o=rows("platform_outputs",content_item_id=P)
        need(len(l)==len(o)==6 and {x["output_number"] for x in o}=={13007,13106,13107,13108,13109,13110} and all(x.get("enabled") is True and x.get("content_item_id")==P for x in l) and {x["platform_output_id"] for x in l}=={x["id"] for x in o},"family_identity")
        sib=sorted((x for x in o if x["output_number"] in (13007,13109,13110)),key=lambda x:x["output_number"])
        need(sib[0]["do_not_publish"] is True and all(x["review_status"]=="Approved" and x["render_status"]=="Rendered" and x["error_messages"].get("Voiceover_URL")==VOICE_URL for x in sib[1:]),"sibling_fence")
        for n,oid,rid,dest,plat,typ in TARGETS:
            z=[x for x in l if x["platform_output_id"]==oid]
            need(len(z)==1 and z[0]["airtable_record_id"]==dest and z[0]["platform"]==plat and z[0]["output_type"]==typ and z[0]["aspect_ratio"]=="9:16","destination")
        return p,r,sorted(l,key=lambda x:x["id"]),sib
    def put(data):
        h=sha(data);objkey="studio/previews/repairs/issue4632/amnh/source-"+h+".jpg";url=storage.preview_url(objkey);need(url==CDN+objkey,"preview_namespace")
        origin=urlsplit(storage._upload_url());need(origin.scheme=="https" and origin.hostname and not origin.username and not origin.password,"storage_authority")
        endpoint=urlunsplit((origin.scheme,origin.netloc,"/lifecycle/object","",""))
        def head():
            with requests.get(endpoint,params={"key":objkey},headers=storage._headers(),timeout=(5,20),allow_redirects=False) as res:
                j=res.json()
                if res.status_code in (200,404) and j.get("ok") is False and j.get("error")=="Not found" and j.get("key")==objkey:return False
                obj=j.get("object") or {};need(res.status_code==200 and j.get("ok") is True and obj.get("key")==objkey and obj.get("size")==len(data),"preview_conflict");return True
        if not head():storage.put_object(objkey,data,"image/jpeg")
        need(head() and sha(fetch(url,len(data)))==h,"preview_readback");return url
    def stage(spec,guard):
        label,file,page,source,size,uid,record=spec_identity(spec)
        raw=fetch(source,20*1024*1024,{"image/jpeg"},"SM-Pipeline-V2/1.0 (https://github.com/jtl6713/SM-Pipeline-V2; CC0 licensed photo recovery)")
        h=sha(raw)
        with Image.open(io.BytesIO(raw)) as im:
            need(im.format=="JPEG" and im.size==size and size[0]*size[1]<20_000_000,"commons_geometry");im.load()
        name="AMNH - "+label+" - Ryan Schwark CC0.jpg";license_receipt={"source_page":page,"original_url":source,"creator":"Ryan Schwark","license":"CC0 1.0","license_url":LICENSE,"source_sha256":h,"source_bytes":len(raw),"source_dimensions":list(size),"owner_authorized":True,"no_purchase":True}
        existing=rows("media_assets",id=uid)
        if existing:
            need(len(existing)==1,"asset_identity");a=existing[0];m=a.get("metadata") or {};need(a["airtable_record_id"]==record and m.get("cc0_provenance_4632")==license_receipt and m.get("rights_status")=="Licensed" and m.get("content_profile_airtable_id")==PROFILE_KEY and a.get("asset_status")=="Available" and a.get("active") is True and a.get("do_not_use") is False,"existing_asset_not_verified_no_replay")
            did=a["google_drive_file_id"];data,_=drive_bytes(did,20*1024*1024,h);need(data==raw,"existing_source_bytes")
            url=m["cc0_preview_4632"];need(sha(fetch(url,len(raw)))==h,"existing_preview")
        else:
            guard();did=drive.generate_file_id()
            meta={"rights_status":"Licensed","content_profile_airtable_id":PROFILE_KEY,"classification_status":"Classified","topic":"Museums","location":"American Museum of Natural History, Manhattan, New York City","visible_subjects":label+" exhibit","asset_description":"Ryan Schwark, CC0 1.0, American Museum of Natural History; "+page,"search_keywords":"AMNH, American Museum of Natural History, NYC, New York, "+label,"studio_transfer_id":"4632-AMNH-CC0-"+uid,"cc0_provenance_4632":license_receipt,"cc0_intake_4632":"screen_started","artifact_lifecycle_v1":{"schema_version":1,"producer":"issue4632.owner_authorized_cc0_intake","artifact_class":"source_master","retention_state":"protected_pending_dependency_verification","provider":"google_drive","provider_file_id":did,"source_sha256":h,"output_sha256":h,"output_bytes":len(raw)}}
            row={"id":uid,"airtable_record_id":record,"asset_name":name,"media_class":"Image","asset_role":"Raw Photo","asset_status":"Needs Factory Review","active":False,"do_not_use":True,"google_drive_file_id":did,"mime_type":"image/jpeg","file_extension":"JPG","file_size_bytes":len(raw),"metadata":meta}
            created=req("POST",PROJECT+"/rest/v1/media_assets",{**sb,"Prefer":"return=representation"},body=row)
            need(len(created)==1 and created[0]["id"]==uid,"asset_reservation");a=one("media_assets",id=uid)
            guard();screen=screen_asset(content=raw,filename=name,mime_type="image/jpeg",profile_name="NYC - New York City")
            meta.update(cc0_intake_4632="screen_complete",cc0_screen_4632=screen);a=patch("media_assets",a,{"metadata":meta})
            need(screen.get("decision")=="clean","source_overlay_review")
            guard();up=drive.upload_file(GDRIVE_STUDIO_INTAKE_FOLDER,name,raw,"image/jpeg",reserved_id=did)
            need(up.get("id")==did,"reserved_drive_upload");data,dm=drive_bytes(did,20*1024*1024,h);need(data==raw and dm.get("parents")==[GDRIVE_STUDIO_INTAKE_FOLDER],"verified_drive_master")
            url=put(data);meta.update(cc0_intake_4632="verified",cc0_preview_4632=url)
            guard();a=patch("media_assets",a,{"asset_status":"Available","active":True,"do_not_use":False,"google_drive_url":"https://drive.google.com/file/d/"+did+"/view","metadata":meta})
            need(a["asset_status"]=="Available" and a["metadata"]["cc0_provenance_4632"]==license_receipt,"asset_readback")
        emit("licensed_source_verified",label=label,source_sha256=h,bytes=len(raw),record_id=record)
        return {"label":label,"name":name,"record_id":record,"drive_id":did,"drive_url":"https://drive.google.com/file/d/"+did+"/view","url":url,"sha256":h,"rights":"Licensed","license":LICENSE,"provenance":license_receipt}
    def claims(oid):return rows("studio_render_claims_4403",output_id=oid)
    health();no_owner()
    with g.exact_preparation_slot(wait_seconds=180) as owned:
        def guard():owned();no_owner();health()
        guard();before=family();originals={t[1]:one("platform_outputs",id=t[1]) for t in TARGETS}
        for t in TARGETS:validate(originals[t[1]],t);need(not claims(t[1]),"existing_render_claim")
        with g.resource_slot("transfer",key="4632-amnh-licensed-source",limit=1,wait_seconds=20):
            guard();claim=one("studio_story_narration_claims",content_record_id=PK,fingerprint=STORY_FP)
            need(claim.get("state")=="verified" and claim.get("profile_id")==PROFILE and claim.get("voice_id")==VOICE and claim.get("script_sha256")==sha(TEXT.encode()) and claim.get("normalized_sha256")==VOICE_SHA and claim.get("provider_receipt",{}).get("provider")=="elevenlabs" and claim.get("provider_receipt",{}).get("requested_voice_id")==VOICE and claim.get("provider_receipt",{}).get("history_item_id"),"exact_story_narration_receipt")
            voice=fetch(VOICE_URL,8*1024*1024)
            need(sha(voice)==VOICE_SHA and abs(probe_audio_duration_bytes(voice)-4.133)<.15,"exact_narration_bytes")
            music=one("media_assets",airtable_record_id=MUSIC);need(music.get("google_drive_file_id")==MUSIC_DRIVE and music.get("active") is True and music.get("do_not_use") is False and music.get("asset_status")=="Available" and music.get("metadata",{}).get("rights_status")=="Licensed" and not music["metadata"].get("content_profile_airtable_id"),"licensed_soundtrack")
            data,_=drive_bytes(MUSIC_DRIVE,32*1024*1024,MUSIC_SHA);music_duration=probe_audio_duration_bytes(data);need(music_duration>30,"soundtrack_duration")
            orig=one("media_assets",airtable_record_id=ORIG);need(orig.get("google_drive_file_id")==ORIG_DRIVE and orig.get("active") is True and orig.get("do_not_use") is False and orig.get("metadata",{}).get("content_profile_airtable_id")==PROFILE_KEY and orig["metadata"].get("artifact_lifecycle_v1",{}).get("output_sha256")==ORIG_SHA,"original_catalog")
            data,_=drive_bytes(ORIG_DRIVE,16*1024*1024,ORIG_SHA)
            need(sha(fetch(originals[TARGETS[0][1]]["render_clip_list"][0]["url"],len(data)))==ORIG_SHA,"original_preview")
            emit("audio_verified",duration=4.133,music_duration=round(music_duration,3),new_tts=False)
            sources=[stage(x,guard) for x in SPECS]
        guard();need(family()==before and all(one("platform_outputs",id=t[1])==originals[t[1]] and not claims(t[1]) for t in TARGETS),"family_drift")
        for t in TARGETS:
            num,oid,rid,*_=t;o=originals[oid];guard();need(family()[3]==before[3] and one("platform_outputs",id=oid)==o and not claims(oid),"output_drift")
            delta=build(o,sources)
            a=patch("platform_outputs",o,delta,{"output_status":"eq.In Production","review_status":"eq.Pending Review","publish_status":"eq.Not Ready","render_status":"is.null","remotion_job_id":"is.null","final_file_url":"is.null","production_approved_at":"is.null","published_at":"is.null","do_not_publish":"eq.false"})
            need(all(a.get(k)==v for k,v in delta.items()) and family()[3]==before[3],"source_revision_readback")
            def fence():guard();need(one("platform_outputs",id=oid)==a and family()[3]==before[3] and not claims(oid),"r3_fence")
            fence();dry=r3(output_record_id=rid,dry_run=True)
            need(dry.get("dry_run") is True and dry.get("render_status")=="Ready for Render" and "Render_Status" in dry.get("would_update",[]),"r3_dry_run")
            fence();result=r3(output_record_id=rid,_require_write_owner=fence);b=one("platform_outputs",id=oid)
            need(result.get("processed") is True and b["render_status"]=="Ready for Render" and b["render_clip_list"]==delta["render_clip_list"] and b.get("error_messages",{}).get("Voiceover_URL")==VOICE_URL and not claims(oid),"r3_readback")
            guard();dry=t1(output_record_id=rid,dry_run=True);need(dry.get("skip") in ("beat_sync_disabled","authoritative_timing") and one("platform_outputs",id=oid)==b,"t1_dry_run")
            guard();result=t1(output_record_id=rid);b=one("platform_outputs",id=oid);need(result.get("processed") is True and b.get("error_messages",{}).get("Timing_Status")=="Skipped" and b["render_clip_list"]==delta["render_clip_list"],"t1_readback")
            emit("prepared",output=num,sources=5,frames=900,new_tts=False)
    for t in TARGETS:
        num,oid,rid,*_=t
        try:
            with g.exact_preparation_slot(wait_seconds=60) as owned:
                owned();health();no_owner();row=one("platform_outputs",id=oid);cs=claims(oid)
                if not cs:
                    need(row["output_status"]=="In Production" and row["render_status"]=="Ready for Render" and row["error_messages"].get(MARK) and row.get("production_approved_at") is None and row.get("published_at") is None and row.get("do_not_publish") is False and family()[3]==before[3],"render_fence")
                    result=r4(output_record_id=rid);cs=claims(oid)
                    if not cs:need(result.get("reason") in ("waiting_for_remotion_slot","render_capacity_deferred","workload_admission_deferred") and one("platform_outputs",id=oid)==row,"r4_unconfirmed_no_retry")
                need(len(cs)<=1,"duplicate_render_claim")
                emit("render_owned" if cs else "capacity_deferred",output=num)
        except g.AdmissionDeferred:emit("capacity_deferred",output=num)
    need(family()[3]==before[3],"protected_sibling_drift")

if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as exc:
            code=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[A-Za-z0-9_]+",str(exc)) else type(exc).__name__
            emit("blocked",reason=code);sys.exit(1)
