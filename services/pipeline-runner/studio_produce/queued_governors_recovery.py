"""Exact owner-authorized Governors Island source correction, original producer only.

Protected candidate run 49719744148 artifact 16962413951: eight owned 9:16
crops verified against Drive and public CDN, distinct bytes and decoded pixels.
The original wrong-location request and held claim stay immutable. No new paid
narration, no new producer, no external idle-slot requirement, no publishing.
"""
import copy, hashlib, io, json, re
from datetime import datetime, timezone
from urllib.parse import quote, urlsplit, urlunsplit
from render.fields import field_str
from studio_produce.context import read_committed_fanout
from studio_produce.job import job_is_stale
from studio_produce.selected_photo_identity import needs_selected_photo_acceptance

REQUEST="recvKBITrNnmnU4YO"
JOB="spj-bfa5227e219b"
PARENT="recFNdluPYasTu5r4"
PARENT_UUID="c2ecc2fc-2c0d-4fae-8244-1ce68d6fb238"
REQUEST_UUID="7a7c07d8-0b3d-4179-8296-f7664601bff8"
PROFILE="63c2e81b-0cd1-423d-a033-11366e69bdee"
PROFILE_REC="recgtK8Z7eNADNtVy"
DONOR="recloIkfgtQT1C1Hy"
MARKER="Studio_Governors_Source_Revision_4632"
CANDIDATE="0c94468d18bdc905b3ff7b3949a334337e8f1aa54417c8a9d57f104d8f4d1eae"
# Eight prior source PATCHes were rejected with SQLSTATE 428C9 before #4768.
# This receipt names the corrected transaction, not a second source revision.
CORRECTIVE_TRANSACTION="428c9:7270f6ef44eb5e89d3f12de8745c69a9547ad9c5:0c94468d18bdc905b3ff7b3949a334337e8f1aa54417c8a9d57f104d8f4d1eae"
CORRECTIVE_REQUEST_HASH="78d46ed70fe287fbd75dd620cda0f6c86fb27b65ebe96b7f05ce878282c3cd1f"
CORRECTIVE_DETAIL="Governors source correction deferred: RuntimeError"
CORRECTIVE_CHECKPOINT="2026-12-16T12:53:25Z"
GROUP=PARENT_UUID+"|governors-source-"+CANDIDATE[:32]+"|9:16"
CDN="https://media.chicagoshining.com/"
PARENT_HASH="9e8f6ed50e782fd8265235fa646016028cbd08552b194ad7196a1317a272cdc8"
REQUEST_HASH="84038ec6359785e793fa229342ec02d3a8c57fbeb400a90cdf4f7b40e5f945eb"
DONOR_HASH="a15ab4f1962648fa76433a48ab8b1bbfcbfcb8213800ce12b704e30479247907"
CAPTION="Take a slow ferry ride to Governors Island, then wander historic brick buildings, shaded paths and green lawns. Relax in the hammocks and enjoy the harbor views and Manhattan skyline. Save this for your next peaceful NYC afternoon.\n\n#NewYorkCity #GovernorsIsland #NYCTravel #HammockGrove #NYShining"
SCRIPT="Spend a slow, sunny afternoon wandering Governors Island, just minutes from Lower Manhattan."
VOICE_ID="145PSvhOCrDHBaaCd-XkQZpL9OQ2NaxWd"
VOICE_SHA="cc5673a2c8e157265b24d81579d4c15abd5f788ff59f62ab1d1e2cea7fb3d3ee"
VOICE_URL="https://drive.google.com/uc?id="+VOICE_ID+"&export=download"
MUSIC_ID="17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X"
MUSIC_URL="https://drive.google.com/uc?export=download&id="+MUSIC_ID
OLD_NAMES=("Tottenville 11","Tottenville 9","Tottenville 6","Tottenville 5","Tottenville 3","Tottenville 2","Tottenville 1","City Island 10")
# record: (number, uuid, committed destination, platform, kind, original row hash, destination hash)
TARGETS={
"recQhfKcjyqGCQwEq":(13160,"413c2385-360a-4d37-abf4-fa1fd65f02b8","recn0J2uxBCYfZzwO","Facebook","Reel","c689ef6dc0dd1f1d570a023b42b73e488747425d29bc85767ecd71991e166893","f9a4642476bbb09ed90226ca4bd973806c604c2750d6657b65877574bd247fa1"),
"recYWIRY5WlBJpW9B":(13161,"865f9a01-9507-45cd-848c-87d6743fee38","recXaLjDtozWsQ9Ms","TikTok","Video Draft","20cdf45eb81f2c1aa007dccb4940c9f4b7813a7261dbee0b485255379aeaec90","6dcff9e97e15c13d141bd996441481961e13e9805586e15355946ff114e60a6c"),
"recltYJFZ0ApjjZdK":(13162,"5dd2afae-9d81-4c9e-a948-f986b5f94830","recobAAJlJbxkQMlL","YouTube","Short","b1db7b25e15b027de7b0c0bfe34cecc6ca7b44bbfdea0fa09eaa76fd0f17b2d5","f925cb014aa270636c59447b5a1bf13fdaec5578a5ece9c662e843e447a3b05b")}
HELD="rechGrfcR9Q8cgnoJ"
SIBLINGS={HELD:(13010,"ca9de4361cebfdde48d6888f60aaa1258a4b7b4b365266a18d7cfef5f80362f3"),"rec7sHvBh9ijBwIdC":(13163,"7886d88359b110fe89224812e762fd4d4ba9111dab5b733c8719552927f64286"),"recO9hPhZtjsXn92M":(13164,"d5d639e821a05a839809bb662179143dbe17c53e41e298af685e0eb61c853eef")}
# source ID, original catalog row, derivative row, name, Drive ID, exact SHA256, bytes
SOURCES=(
("b914aa3364bf4faeb4","recUJgRU6nczp1zdd","recXUkSYxiqmI1ESi","Governors island 7","1w9ersP2c4k_9dnsk4kjrbz5m1707-85-","5f5bdd5704a4b668fd1db16b19e4667112b67cc685496e6a709941d1da6f0119",346703),
("23b556ec7a4b4d9da8","recnuwuGKN3E45W4v","rec5kRa3CVOPL1aPH","Governors island 5","1grDOLkTRHOz0qAZeCdOdKD2CF6waJhR3","19aeafde8d90fa3fb0afc8ffa68eced055166b37387c055f246441c5db4956d4",291949),
("26bcd30c6a4f44768c","recHaRDj0qsfCdFLZ","recgUyCYPwhoyWCJ1","Governors island 6","1JFwhJZ7nJ7G49vPYw5XzWiuWTJ6RMJQy","8de39a163349b15d1e20e1d9910a4bb8e907eaf1615f6253b1e2fe9792685215",523783),
("5325cf1832f8496fba","recS2eMk2PwLlYfzz","recmA4lkdUoy9zBOq","Governors island 8","1PIf0QetMoYyvJeOlUoZwQkMwRgdhMg8P","81a3511ccfb857d48b0affb6ad943e50ec61d151e9bb7c696b6b3a6e492e7cfc",331161),
("fd0be7e701fc48719c","recHDiOZDh0FR9Llh","recpLjG6sa9VxRyTs","Governors island 9","1EThNQkyW6EoJy2qVHlz7yYj08KJSFOJ-","5a493ee3aead8abfad4876e816e9277b8d254aa1100c1e3b13cf459eb2f40bb3",356357),
("ff792d9f94c24336ae","rec0JFbLddoHHYhZL","recN6l53nw1DIz3Wc","Governors island 13","1H7VQa4K_J47DNg4FnOcT07zcXmg1RjFC","174ea84dd5bd1a507554109f572eb4f470294309ff3f1603461e8ad59acc0ddd",681975),
("9e88938e3a504bb1ab","recrFRKj1UtFwcFC0","recVfXNd6JW8b1FsP","Governors island 14","12jvlqNviSXAMg7JC1Qr3FkZmvzyuOt90","5cf257b130188dd24b458c597e8699576d4e77ff783713e7c9cfc4e5e4d82c31",733707),
("c09b4ceb003b481aa5","recfphKgSkQPPdxPE","recZn5CJpuPYlseA0","Governors island 15","1ASDZY67gLZUGLVHqFtSXbITeYbckbYP5","09078177176fe52cd50079af831373a96a78801ac128b0f3187122e6622ba177",813371))
FENCES=("test_run_id","production_approved_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","publish_asset_url","publish_hold_reason","publish_hold_source")
BAG_FENCES=("Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324","SM_Factory_Supabase_Approval_Receipt","Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","Platform_Post_ID","YouTube_Video_ID","Publish_Started_At","Publish_Attempt_Count")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest()
def sha(data):return hashlib.sha256(data).hexdigest()
def scoped_job(request,job):return request.get("id")==REQUEST and job.get("job_id")==JOB
def one(read,path):
    rows=read(path);need(isinstance(rows,list) and len(rows)==1,"identity_unverified");return rows[0]
def transfer(spec):return "ITEM4-VARIANT-fill-crop-v2-"+DONOR+"-"+spec[0]+"-9x16"
def url(spec):return CDN+"studio/previews/item4/"+DONOR+"/"+transfer(spec)+"-"+spec[4]+".jpg"
def no_publish(row):
    bag=row.get("error_messages") or {}
    return (row.get("do_not_publish") is False and row.get("auto_publish_enabled") is False
        and row.get("output_status")=="In Production" and row.get("publish_status")=="Not Ready"
        and row.get("review_status") in (None,"","Pending Review") and not any(row.get(k) for k in FENCES)
        and not any(bag.get(k) not in (None,"",0,False,"0","false","null") for k in BAG_FENCES))
def core(row):
    bag=row.get("error_messages") or {}
    return {k:row.get(k) for k in ("render_clip_list","render_total_frames","selected_assets","thumbnail_url","output_caption","output_filename","aspect_ratio")}|{
        k:bag.get(k) for k in ("Voiceover_URL","Music_URL","Music_Volume","Composition_ID","Studio_Effective_Video_Duration_Seconds","Timing_Status","Render_Total_Frames")}
def revised(row):
    """Exact staged correction; no generic marker-based group bypass."""
    spec=TARGETS.get(row.get("airtable_record_id"))
    if not spec:return False
    try:
        bag=row.get("error_messages") or {};m=bag.get(MARKER) or {};s=row.get("selected_assets") or {};clips=row.get("render_clip_list") or []
        need((row.get("output_number"),row.get("id"),row.get("content_item_id"),row.get("content_profile_id"),row.get("platform"),row.get("studio_output_type"))==(spec[0],spec[1],PARENT_UUID,PROFILE,spec[3],spec[4]),"target_identity")
        need(m.get("candidate_archive_sha256")==CANDIDATE and m.get("original_row_sha256")==spec[5]
             and m.get("source_revision_sha256")==digest(core(row)) and m.get("voice_sha256")==VOICE_SHA
             and m.get("original_sources") and m.get("cover_sha256") and row.get("thumbnail_url")==CDN+"studio/previews/thumbnails/"+PARENT+"/governors-"+m["cover_sha256"]+".png","revision_receipt")
        need(s.get("authority")=="studio_owner_authorized_library_source_revision" and s.get("candidate_archive_sha256")==CANDIDATE
             and s.get("production_request_record_id")==REQUEST and s.get("production_request_output_record_id")==spec[2]
             and s.get("target_total_frames")==row.get("render_total_frames")==900
             and s.get("validation_status")=="Valid" and row.get("output_caption")==CAPTION
             and row.get("aspect_ratio")=="9:16" and bag.get("Voiceover_URL")==VOICE_URL
             and bag.get("Music_URL")==MUSIC_URL and str(bag.get("Studio_Effective_Video_Duration_Seconds"))=="30"
             and str(bag.get("Render_Total_Frames"))=="900" and bag.get("Timing_Status")=="Skipped","revision_contract")
        need(len(clips)==len(s.get("selected_clips",[]))==8 and json.loads(row["render_clip_list_text"])==clips
             and json.loads(s["render_prep"]["render_clip_list_json"])==clips,"clip_parity")
        for i,(c,x,asset) in enumerate(zip(clips,s["selected_clips"],SOURCES)):
            need(c.get("url")==c.get("src")==x.get("url")==x.get("src")==url(asset)
                 and c.get("googleDriveFileId")==x.get("google_drive_file_id")==asset[4]
                 and c.get("mediaAssetRecordId")==x.get("media_asset_record_id")==asset[2]
                 and x.get("source_asset_id")==asset[0] and c.get("startFrame")==sum(112+(j>=4) for j in range(i))
                 and c.get("durationFrames")==x.get("durationFrames")==112+(i>=4)
                 and c.get("beatSync") is False and x.get("beatSync") is False,"source_timing_parity")
        return True
    except (RuntimeError,KeyError,TypeError,ValueError):return False
def original(row,claims):
    spec=TARGETS[row["airtable_record_id"]]
    return (not claims and digest(row)==spec[5] and no_publish(row)
            and row.get("render_status")=="Ready for Render" and row.get("render_total_frames")==178
            and not any(row.get(k) for k in ("remotion_job_id","remotion_props","final_file_url","studio_preview_url")))
def build_patch(row,cover_sha):
    """Pure, deterministic new 30s package. Preserve exact old source fields."""
    need(original(row,[]),"original_revision_changed")
    bag=copy.deepcopy(row["error_messages"]);sel=copy.deepcopy(row["selected_assets"])
    old={"selected_assets":copy.deepcopy(sel),"render_clip_list":copy.deepcopy(row["render_clip_list"]),
         "render_clip_list_text":row["render_clip_list_text"],"render_total_frames":row["render_total_frames"],
         "thumbnail_url":row["thumbnail_url"],"output_caption":row["output_caption"]}
    clips=[];selected=[];start=0
    for i,spec in enumerate(SOURCES):
        sid,oid,vid,name,drive,_,_=spec
        frames=112+(i>=4);src=url(spec)
        c=copy.deepcopy(old["render_clip_list"][i])
        x=copy.deepcopy(sel["selected_clips"][i])
        common=dict(url=src,src=src,startFrame=start,durationFrames=frames,beatSync=False)
        for item in (c,x):
            item.update(common)
            item["renderDirective"]={**(item.get("renderDirective") or {}),"beatSync":False,"motion":"none","transition":"none"}
            item["motionStyle"]="none";item["motion"]={"type":"none","intensity":"normal"};item["transition"]=None
        c.update(mediaAssetRecordId=vid,googleDriveFileId=drive,assetName=name+"__9x16__fill-crop-v2.jpg")
        x.update(source="studio_verified_library_variant",source_asset_id=sid,media_asset_record_id=vid,
                 google_drive_file_id=drive,google_drive_url="https://drive.google.com/file/d/"+drive+"/view",
                 asset_name=c["assetName"])
        clips.append(c);selected.append(x);start+=frames
    need(start==900,"duration")
    raw=json.dumps(clips,ensure_ascii=False,separators=(",",":"))
    sel.update(authority="studio_owner_authorized_library_source_revision",candidate_archive_sha256=CANDIDATE,
               production_request_output_record_id=TARGETS[row["airtable_record_id"]][2],
               validation_status="Valid",selected_clips=selected,target_total_frames=900)
    sel["render_prep"]={**sel["render_prep"],"render_total_frames":900,"render_clip_list_json":raw}
    bag["Render_Total_Frames"]=900;bag["Timing_Status"]="Skipped"
    bag["Asset_Selection_Notes"]="Owner-directed exact Governors Island source correction; verified artifact 16962413951; original preserved."
    for i,c in enumerate(clips[:3],1):
        bag[f"Clip_{i}_URL"]=c["url"];bag[f"Selected_Clip_{i}_URL"]=c["url"]
        bag[f"Selected_Clip_{i}_Media_Asset_ID"]=c["mediaAssetRecordId"];bag[f"Clip_{i}_Duration_Frames"]=c["durationFrames"]
    patch=dict(selected_assets=sel,render_clip_list=clips,render_total_frames=900,
               thumbnail_url=CDN+"studio/previews/thumbnails/"+PARENT+"/governors-"+cover_sha+".png",
               output_caption=CAPTION,error_messages=bag)
    bag[MARKER]={"candidate_archive_sha256":CANDIDATE,"original_row_sha256":TARGETS[row["airtable_record_id"]][5],
                 "voice_sha256":VOICE_SHA,"cover_sha256":cover_sha,"original_sources":old,
                 "source_revision_sha256":digest(core({**row,**patch}))}
    # PostgreSQL generates render_clip_list_text from render_clip_list. Simulate
    # that projection only in the pure selfcheck; never send it in PATCH.
    need(revised({**row,**patch,"render_clip_list_text":raw}),"revision_selfcheck")
    return patch
def admission_revision(job):
    """Only the original audited checkpoint or exact proven rejected-write checkpoint."""
    if job.get("detail")=="Rendering 2/6 (canonical_render_claim_harvest)":
        return CANDIDATE
    if (job.get("job_id")==JOB and job.get("step")=="render"
            and job.get("route")=="uploaded:photo_sequence"
            and job.get("detail")==CORRECTIVE_DETAIL
            and job.get("updated_at")==CORRECTIVE_CHECKPOINT
            and not job.get("paused") and not job.get("error")):
        return CORRECTIVE_TRANSACTION
    return None

def read_family(client,request,job,parent,outputs,*,admission=False,parity=read_committed_fanout,rest=None):
    if (not scoped_job(request,job) or not parent or parent.get("id")!=PARENT or job.get("step")!="render"
        or job.get("route")!="uploaded:photo_sequence" or job.get("paused") or job.get("error")
        or needs_selected_photo_acceptance(request) or field_str(request,"Test_Run_ID")
        or (admission and (not job_is_stale(job) or admission_revision(job) is None))):
        return None
    if len(outputs)!=6 or {x.get("id") for x in outputs}!=set(TARGETS)|set(SIBLINGS) or not parity(client,request,parent,outputs):return None
    if rest is None:
        from supabase_pipeline import _rest
        rest=lambda path:_rest(client._settings,path,"GET")
    try:
        p=one(rest,"content_items?id=eq."+PARENT_UUID+"&select=*&limit=2")
        r=one(rest,"production_requests?id=eq."+REQUEST_UUID+"&select=*&limit=2")
        j=r.get("production_job") or {}
        need(digest(p)==PARENT_HASH and r.get("airtable_record_id")==REQUEST
             and r.get("promoted_content_item_id")==PARENT_UUID and r.get("request_status")=="Promoted"
             and j.get("job_id")==JOB and j.get("step")=="render" and not j.get("paused") and not j.get("error")
             and all(r.get(k)=="Ready" for k in ("master_asset_status","variant_status","output_plan_status"))
             and tuple(x.get("name") for x in r.get("master_assets",[]))==OLD_NAMES
             and (not admission or (admission_revision(j)==admission_revision(job)
                  and digest(r)==(CORRECTIVE_REQUEST_HASH if admission_revision(job)==CORRECTIVE_TRANSACTION else REQUEST_HASH))),"parent_request_changed")
        family=rest("platform_outputs?content_item_id=eq."+PARENT_UUID+"&select=*&limit=7")
        by={x["airtable_record_id"]:x for x in family}
        need(len(family)==len(by)==6 and set(by)==set(TARGETS)|set(SIBLINGS),"family_changed")
        phases={};links={}
        for rid,(n,h) in SIBLINGS.items():
            o=by[rid];need(o.get("output_number")==n and digest(o)==h,"preserved_sibling_changed")
        for rid,spec in TARGETS.items():
            o=by[rid]
            l=one(rest,"production_request_outputs?platform_output_id=eq."+spec[1]+"&select=*&limit=2")
            need(digest(l)==spec[6] and l.get("enabled") is True and l.get("airtable_record_id")==spec[2],"destination_changed")
            links[rid]=l
            cs=rest("studio_render_claims_4403?output_id=eq."+spec[1]+"&select=*&limit=2")
            need(isinstance(cs,list) and len(cs)<=1,"claim_inventory")
            if original(o,cs):phases[rid]="stage";continue
            need(not admission and revised(o),"revision_unverified")
            if not cs:
                need(no_publish(o) and o.get("render_status")=="Ready for Render" and not any(o.get(k) for k in ("remotion_job_id","remotion_props","final_file_url","studio_preview_url")),"ready_fence")
                phases[rid]="ready";continue
            c=cs[0];m=(o.get("error_messages") or {}).get("Studio_R4_Render_Claim_4403") or {}
            need(c.get("output_id")==spec[1] and c.get("claim_id")==m.get("claim_id") and c.get("state")==m.get("state") and c.get("group_key")==GROUP,"claim_identity")
            if c.get("state")=="settled" and (c.get("terminal_proof") or {}).get("status")=="completed" and c.get("job_id")==o.get("remotion_job_id") and o.get("render_status")=="Rendered" and o.get("output_status") in ("Ready for Review","Approved for Publishing","Published") and o.get("final_file_url") and o.get("studio_preview_url"):
                phases[rid]="done";continue
            need(no_publish(o),"active_claim_fence")
            if c.get("state")=="claimed" and not c.get("job_id") and not o.get("remotion_job_id"):phases[rid]="reconcile"
            elif c.get("state")=="attached" and c.get("job_id")==o.get("remotion_job_id"):phases[rid]="harvest"
            else:raise RuntimeError("claim_unresolved")
        return phases,p,r,by,links
    except (RuntimeError,KeyError,TypeError,ValueError):return None
def prove_family(client,request,job,parent,outputs,*,admission=False,parity=read_committed_fanout,rest=None):
    proof=read_family(client,request,job,parent,outputs,admission=admission,parity=parity,rest=rest)
    return proof[0] if proof else None
def prepare_cover_and_audio(client,parent,lease):
    """Fresh public-byte and current catalog verification; original audio only."""
    import requests
    from PIL import Image,ImageDraw,ImageFont
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import PipelineSettings
    from branding.watermark import apply_watermark_bytes,brand_watermark_bytes
    from audio.voiceover_duration import probe_audio_duration_bytes
    from studio_produce import workload_governor as g
    from supabase_pipeline import _rest
    cfg=client._settings;read=lambda path:_rest(cfg,path,"GET")
    def guard():need(lease() and not g.recovery_read_only_active() and not g.maintenance_requested() and not g.circuit_open(),"producer_fence")
    def download(url_,size,fmt):
        with requests.get(url_,stream=True,timeout=(5,25),allow_redirects=False) as resp:
            need(resp.status_code==200 and resp.headers.get("Content-Type","").split(";")[0].lower()==fmt,"public_media_unavailable")
            data=bytearray()
            for part in resp.iter_content(65536):
                data.extend(part);need(len(data)<=size,"public_byte_budget")
        need(len(data)==size,"public_length");return bytes(data)
    guard()
    d=one(read,"production_requests?airtable_record_id=eq."+DONOR+"&select=*&limit=2")
    need(digest(d)==DONOR_HASH,"donor_changed")
    masters={x["id"]:x for x in d["master_assets"]};variants={x["id"]:x for x in d["variant_manifest"]["assets"]}
    cover_bytes=None
    for spec in SOURCES:
        guard()
        source,oid,vid,name,drive_id,hash_,size=spec
        orig=one(read,"media_assets?airtable_record_id=eq."+oid+"&select=*&limit=2")
        v=one(read,"media_assets?airtable_record_id=eq."+vid+"&select=*&limit=2")
        for row in (orig,v):
            m=row.get("metadata") or {}
            need(row.get("active") is True and row.get("do_not_use") is False and row.get("asset_status")=="Available"
                 and m.get("rights_status")=="Owned" and m.get("content_profile_airtable_id")==PROFILE_REC
                 and "governors island" in m.get("location","").lower(),"catalog_changed")
        master=masters[source];variant=variants[source]["variants"]["9:16"]
        need(master["name"]==name and master["media_asset_record_id"]==oid and master["google_drive_file_id"]==orig["google_drive_file_id"]
             and v["google_drive_file_id"]==variant["google_drive_file_id"]==drive_id and variant["preview_url"]==url(spec)
             and v["metadata"]["studio_transfer_id"]==transfer(spec),"source_lineage_changed")
        data=download(url(spec),size,"image/jpeg");need(sha(data)==hash_,"source_bytes_changed")
        with Image.open(io.BytesIO(data)) as im:need(im.format=="JPEG" and im.size==(1080,1920),"source_geometry");im.load()
        if spec==SOURCES[3]:cover_bytes=data
    e=parent.get("extras") or {}
    need(e.get("Voiceover_Script")==SCRIPT and e.get("Voiceover_URL")==VOICE_URL
         and e.get("Voiceover_Google_Drive_File_ID")==VOICE_ID and e.get("Voiceover_Normalization_Status")=="Normalized","narration_identity")
    receipt=json.loads(str(e["Voiceover_Normalization_Details"]).split("[runner-narration-v1] ",1)[1])
    need(receipt.get("audio_sha256")==VOICE_SHA and receipt.get("file_id")==VOICE_ID and receipt.get("content_id")==PARENT
         and receipt.get("profile_id")==PROFILE and receipt.get("script_sha256")==sha(SCRIPT.encode()),"narration_receipt")
    music=one(read,"media_assets?airtable_record_id=eq.recx32QBVJGH4ImlH&select=*&limit=2")
    need(music.get("google_drive_file_id")==MUSIC_ID and music.get("active") is True and music.get("do_not_use") is False
         and music.get("asset_status")=="Available" and music.get("metadata",{}).get("rights_status")=="Owned","music_authority")
    drive=GoogleDriveClient()
    with g.resource_slot("transfer",key="4632-governors-existing-audio",limit=1,wait_seconds=5):
        guard()
        voice,_=drive.download_file(VOICE_ID,timeout=60);need(sha(voice)==VOICE_SHA and abs(probe_audio_duration_bytes(voice)-5.805)<=.1,"original_narration_bytes")
        meta=drive.get_file(MUSIC_ID,fields="id,size,mimeType,trashed,md5Checksum")
        need(meta.get("id")==MUSIC_ID and meta.get("trashed") is False and 0<int(meta.get("size") or 0)<=32*1024*1024
             and re.fullmatch("[a-f0-9]{32}",str(meta.get("md5Checksum") or "")),"music_metadata")
        music_bytes,_=drive.download_file(MUSIC_ID,timeout=60)
        need(len(music_bytes)==int(meta["size"]) and hashlib.md5(music_bytes).hexdigest()==meta["md5Checksum"]
             and abs(probe_audio_duration_bytes(music_bytes)-29.022041)<=.2,"original_music_bytes")
    need(cover_bytes is not None,"cover_source_missing")
    with Image.open(io.BytesIO(cover_bytes)) as im:
        cover=im.convert("RGBA")
    draw=ImageDraw.Draw(cover,"RGBA");draw.rounded_rectangle((70,1210,1010,1630),radius=36,fill=(0,0,0,190))
    font=ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf",92)
    for line,y in (("LAZY DAY",1260),("GOVERNORS",1370),("ISLAND",1480)):
        draw.text((540,y),line,font=font,anchor="ma",fill=(255,223,120,255),stroke_width=2,stroke_fill=(0,0,0,255))
    raw=io.BytesIO();cover.convert("RGB").save(raw,"PNG")
    mark=brand_watermark_bytes(client);need(mark,"brand_watermark_missing")
    png=apply_watermark_bytes(raw.getvalue(),mark,output_format="png");cover_sha=sha(png)
    with Image.open(io.BytesIO(png)) as im:need(im.format=="PNG" and im.size==(1080,1920),"cover_geometry");im.load()
    key="studio/previews/thumbnails/"+PARENT+"/governors-"+cover_sha+".png"
    uploader=R2UploadClient(PipelineSettings(client));public=uploader.preview_url(key);need(public==CDN+key,"cover_namespace")
    origin=urlsplit(uploader._upload_url());need(origin.scheme=="https" and origin.hostname and not origin.username and not origin.password,"upload_authority")
    endpoint=urlunsplit((origin.scheme,origin.netloc,"/lifecycle/object","",""))
    def head():
        with requests.get(endpoint,params={"key":key},headers=uploader._headers(),timeout=(5,20),allow_redirects=False) as resp:
            j=resp.json()
            if resp.status_code in (200,404) and j.get("ok") is False and j.get("error")=="Not found" and j.get("key")==key:return False
            obj=j.get("object") or {};need(resp.status_code==200 and j.get("ok") is True and obj.get("key")==key and obj.get("size")==len(png),"cover_storage_conflict")
            return True
    guard()
    if not head():
        try:uploader.put_object(key,png,"image/png")
        except Exception:
            if not head():raise
    need(head() and sha(download(public,len(png),"image/png"))==cover_sha,"cover_public_bytes")
    return cover_sha
def advance_render(client,ctx):
    from studio_produce import prepared_parked_recovery as prepared
    from studio_produce.steps import DurableRenderWait,PreparedRecoveryWait
    from studio_produce.context import load_request,load_parent,load_outputs,read_job
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from studio_produce import workload_governor as g
    from supabase_pipeline import _rest
    from render.concurrent_claim import trial_enabled
    from r4.processor import process_one as render
    from r5.processor import process_one as harvest
    lease=ctx.get("producer_lease_valid")
    if not lease or not lease() or not trial_enabled():raise PreparedRecoveryWait("Governors correction waiting for original producer lease")
    def fresh():
        r=load_request(client,REQUEST);j=read_job(r);p=load_parent(client,r)
        o=load_outputs(client,REQUEST,p) if p else []
        if not all(x.get("id") for x in o):return None
        return read_family(client,r,j,p,[client.get_record(PLATFORM_OUTPUTS_TABLE,x["id"]) for x in o])
    proof=fresh()
    if not proof:raise PreparedRecoveryWait("Governors correction authority changed")
    phases,p,r,rows,links=proof
    if all(v=="done" for v in phases.values()):raise PreparedRecoveryWait("Governors corrected unheld cohort complete; original held claim and Stories preserved")
    order={"harvest":0,"reconcile":1,"ready":2,"stage":3,"done":4}
    rid,phase=min(phases.items(),key=lambda x:order[x[1]])
    if not lease():raise PreparedRecoveryWait("Governors producer lease lost")
    if phase=="stage":
        try:
            cover_sha=prepare_cover_and_audio(client,p,lease)
            need(lease() and fresh()==proof,"source_stage_authority_changed")
            row=rows[rid];patch=build_patch(row,cover_sha);patch["updated_at"]=datetime.now(timezone.utc).isoformat()
            changed=_rest(client._settings,"platform_outputs?id=eq."+row["id"]+"&updated_at=eq."+quote(row["updated_at"],safe="")
                +"&do_not_publish=eq.false&production_approved_at=is.null&published_at=is.null&remotion_job_id=is.null&output_status=eq.In%20Production&render_status=eq.Ready%20for%20Render",
                "PATCH",patch,prefer="return=representation")
            need(isinstance(changed,list) and len(changed)==1 and revised(changed[0]),"source_revision_cas_unconfirmed")
            after=fresh()
            need(after and after[0].get(rid)=="ready" and after[1:3]==proof[1:3] and after[4]==links
                 and all(after[3][k]==v for k,v in rows.items() if k!=rid),"source_revision_readback")
        except g.AdmissionDeferred:
            raise DurableRenderWait("Governors source transfer capacity deferred")
        except (RuntimeError,ValueError,KeyError,TypeError,OSError) as exc:
            reason=str(exc) if re.fullmatch("[a-z_]+",str(exc)) else type(exc).__name__
            raise PreparedRecoveryWait("Governors source correction deferred: "+reason) from None
        raise DurableRenderWait("Governors corrected source committed; ordinary render pending")
    if phase=="harvest":harvest(output_record_id=rid)
    else:
        result=render(output_record_id=rid) or {}
        if not result.get("processed") and result.get("reason")!="waiting_for_remotion_slot":
            raise DurableRenderWait("Governors ordinary render admission deferred")
    raise DurableRenderWait("Governors corrected output awaiting ordinary R4/R5 receipt")
