"""Exact four Getty main outputs: original paid narration + a new editorial photo cover.
No repeat image-model calls, no TTS, no Story, publishing or approval mutation."""
import hashlib,io,json,os,re,sys
from pathlib import Path
from datetime import datetime,timezone
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co";LOCAL="http://127.0.0.1:3350"
VERSION="2026-12-16-fb2-invalid-media-fence-975a"
PARENT="recduHSL1aE9tlFFB";PID="2ad57882-6820-4c98-9880-a72ab0caa434"
REQUEST="recvM3jIqO2vDNL1s";REQID="dbb85d81-f788-45d6-a265-39b6b2978702"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff";VOICE="hv8WzBOrsvuSUeIQGOCM"
TEXT="On this Getty texture hunt in Los Angeles, start by tracing travertine stone lines and shadow patterns."
FILE="1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb";SHA="6bb21322a1b0dba894699bab7b68ff92c2b66b5ee41a7d46bcebd06df590c612"
VOD="https://drive.google.com/uc?id="+FILE+"&export=download"
TARGETS={13006:("526732d7-f799-43ab-b30d-56a687f4e2a0","recS59J7z6GUtSQwA","Instagram","Reel"),13024:("b77febee-0909-4ecb-89bd-ecc759bf4fcb","recM9vsDtvEGYWJ2E","TikTok","Video Draft"),13025:("91eea084-c497-40ca-9a5a-da89121daf81","rec95bnFTmNvRTK91","Facebook","Reel"),13026:("6e13f26b-b3f1-448b-9f83-7d2384df71c9","rechAFV3rhdHBTzFf","YouTube","Short")}
FILES=["1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV","18lTSlBIo1oHEY2Z4gUQbdpsU-w7zMLW9","1wAS-pRUueFRnMPRzqXfKWpILO7-T_dhW","1P-2hG3-kxjQHPFWhS_6Vf66fy32GD6SJ","1JrX8BxrAzsM1MYFsqjkzNKSuXXTs3zNB","1rxf2M53gREo-24B-vc9HJi4WY6Suoxx5"]
ASSETS=["reciF2rZ7JnL6nZCV","recVvz1lf2WRSOKCk","reczkuU3wSdqSM1sv","recZSblMpcqVYmw2p","recPiwQAdqMtksDTO","recruA5O8p43P7vzE"]
MUSIC="https://drive.google.com/uc?export=download&id=1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI"
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","review_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_asset_url","publish_retry_eligible","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source","selected_assets","render_clip_list","output_caption")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(b):return hashlib.sha256(b).hexdigest()
def emit(status,**kw):print("GETTY_4632="+json.dumps({"status":status,**kw}),flush=True)
def preserve(o):return {k:o.get(k) for k in PRESERVE}
def source_identity(clips):
    return len(clips)==6 and all(c.get("googleDriveFileId")==FILES[k] and c.get("durationFrames")==150 and c.get("startFrame")==150*k and c.get("src","").startswith("https://media.chicagoshining.com/studio/previews/item4/"+REQUEST+"/") for k,c in enumerate(clips))
def cover_photo(raw, font_path):
    # Distinct editorial treatment of the exact authorized photo, not a new
    # synthetic recreation of the moderation-rejected generated image.
    from PIL import Image,ImageDraw,ImageFont,ImageOps
    with Image.open(io.BytesIO(raw)) as im:
        need(im.width*16==im.height*9,"source_aspect")
        base=ImageOps.fit(im.convert("RGB"),(1080,1920)).convert("RGBA")
    overlay=Image.new("RGBA",base.size);d=ImageDraw.Draw(overlay)
    for y in range(960,1920):
        a=round(225*((y-960)/960)**1.4)
        d.line((0,y,1080,y),fill=(12,24,22,a))
    base=Image.alpha_composite(base,overlay)
    d=ImageDraw.Draw(base)
    large=ImageFont.truetype(font_path,124);mid=ImageFont.truetype(font_path,80);small=ImageFont.truetype(font_path,48)
    d.rounded_rectangle((86,1320,205,1334),radius=6,fill="#E6BB6F")
    d.text((84,1372),"GETTY",font=large,fill="#FFFFFF",stroke_width=0)
    d.text((88,1505),"TEXTURE HUNT",font=mid,fill="#FFFFFF",stroke_width=0)
    d.text((90,1628),"LOS ANGELES",font=small,fill="#E6BB6F")
    buf=io.BytesIO();base.convert("RGB").save(buf,format="PNG",optimize=True)
    return buf.getvalue()
def selftest():
    good=[{"googleDriveFileId":f,"durationFrames":150,"startFrame":k*150,"src":"https://media.chicagoshining.com/studio/previews/item4/"+REQUEST+"/test.jpg"} for k,f in enumerate(FILES)]
    assert source_identity(good)
    assert not source_identity(good[::-1])
    assert not source_identity(good[:-1])
    assert not source_identity([dict(good[0],durationFrames=151)]+good[1:])
    from PIL import Image
    buf=io.BytesIO();Image.new("RGB",(108,192),"#94B6AD").save(buf,format="PNG")
    a=cover_photo(buf.getvalue(),"/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
    with Image.open(io.BytesIO(a)) as img: assert img.size==(1080,1920);img.verify()
    print("GETTY_EDITORIAL_FIXTURE_PASS")
def main():
    import requests
    from PIL import Image
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE,PLATFORM_OUTPUTS_TABLE
    from config import PIPELINE_RUNNER_CODE_VERSION
    from studio_produce import workload_governor as g
    from studio_produce.context import load_request,load_parent,load_outputs,read_committed_fanout
    from studio_produce.timed_script import timed_script_from_request
    from studio_produce.story_voiceover import checked_voice
    from p2.narration_provenance import read_receipt,narration_identity,receipt_matches
    from p2.elevenlabs_client import resolve_content_voice_identity
    from p2.voiceover_claim import drive_voiceover_url
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from supabase_pipeline import _rest,studio_write_source
    from render.fields import field_str
    from r3.processor import process_one as r3
    from r4.processor import process_one as r4
    client=AirtableClient();cfg=client._settings
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and studio_write_source(cfg)=="supabase" and g.enabled() and not g.recovery_read_only_active(),"runner_version_or_authority")
    sb={"apikey":os.environ["SUPABASE_SERVICE_ROLE_KEY"],"Authorization":"Bearer "+os.environ["SUPABASE_SERVICE_ROLE_KEY"]}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,headers=None,params=None,raw=False):
        with requests.Session() as session:
            session.trust_env=False
            res=session.get(url,headers=headers,params=params,timeout=(10,60),allow_redirects=False)
            need(res.status_code==200,"readback_http_"+str(res.status_code));return res.content if raw else res.json()
    def rows(table,**filters):
        v=get(PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":10,**{k:"eq."+val for k,val in filters.items()}})
        need(isinstance(v,list),"canonical_readback");return v
    def one(table,**filters):
        v=rows(table,**filters);need(len(v)==1,"canonical_identity");return v[0]
    def health():
        h=get(LOCAL+"/health");w=get(LOCAL+"/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")==VERSION and h.get("studio_write_source")=="supabase"
             and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True
             and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False
             and h.get("airtable_activity",{}).get("any_activity") is False and w.get("ok") is True and w.get("enabled") is True
             and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False
             and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id(),"health_or_governor")
    def state():
        need(not rows("studio_4632_getty_editorial_audit",parent_id=PID),"prior_attempt_do_not_replay")
        p=one("content_items",id=PID);r=one("production_requests",id=REQID);i=one("idea_candidates",id=r["idea_candidate_id"])
        job=r["production_job"]
        need(job.get("job_id")=="spj-b2ccd0761d53" and job.get("step")=="escalated" and "moderation_blocked" in job.get("error",""),"original_image_refusal_changed")
        os_={}
        for n,(oid,rid,platform,kind) in TARGETS.items():
            o=one("platform_outputs",id=oid);b=o["error_messages"]
            need(o["airtable_record_id"]==rid and o["platform"]==platform and o["studio_output_type"]==kind and o["output_number"]==n
                 and o["content_item_id"]==PID and o["content_profile_id"]==PROFILE and o["output_status"]=="In Production"
                 and not o["render_status"] and o["render_total_frames"]==900 and o["do_not_publish"] is False
                 and o["auto_publish_enabled"] is not True and o["publish_status"] in (None,"","Not Ready")
                 and o["review_status"] in (None,"","Pending Review")
                 and not any(o.get(k) for k in ("scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_hold_reason","publish_hold_source","test_run_id","final_file_url","studio_preview_url","remotion_job_id","remotion_props","thumbnail_url"))
                 and not b.get("Voiceover_URL") and not rows("studio_render_claims_4403",output_id=oid)
                 and not rows("studio_r5_final_artifact_reservations",output_id=oid),"output_fence")
            need(source_identity(o["render_clip_list"]) and o["selected_assets"]["render_prep"]["music_url"]==MUSIC,"source_manifest")
            dirs=json.loads(b["Studio_Output_Directives_JSON"])
            need(all(dirs[k]=="Yes" for k in ("voiceover_mode","background_music_mode","thumbnail_mode")) and dirs["video_duration_seconds"]==30,"directive_changed")
            os_[str(n)]=o
        return p,r,i,os_
    health();before=state();p,r,i,os_=before
    req=load_request(client,REQUEST);parent=load_parent(client,req);family=load_outputs(client,req["id"],parent)
    need(parent and parent["id"]==PARENT and read_committed_fanout(client,req,parent,family),"committed_fanout_unverified")
    profile,voice=resolve_content_voice_identity(parent,client=client)
    text=field_str(parent,"Voiceover_Script");receipt=read_receipt(field_str(parent,"Voiceover_Normalization_Details"))
    fid=field_str(parent,"Voiceover_Google_Drive_File_ID");drive=GoogleDriveClient()
    need(fid==FILE,"parent_file_changed");meta=drive.get_file(fid);need(not meta.get("trashed"),"parent_file_trashed")
    link=drive_voiceover_url(meta,fid);audio,_=drive.download_file(fid)
    identity=narration_identity(PARENT,profile,voice,text,timed_script_from_request(req))
    measured=checked_voice(audio,30.0)
    need(profile==PROFILE and voice==VOICE and text==TEXT and sha(audio)==SHA and 5.9<=measured<=6.2
         and receipt_matches(receipt,identity,file_id=fid,url=link,audio=audio) and link==VOD
         and len(receipt.get("provider_receipts") or [])==1 and receipt["provider_receipts"][0].get("history_item_id")=="m8mxV2sml8IZKlDFT9vi","parent_utterance_unverified")
    # Exact owned prepared asset catalog and bytes. Validate every selected
    # source against the corresponding authenticated Drive file.
    source_hashes=[];first=None
    for k,(asset,file) in enumerate(zip(ASSETS,FILES)):
        a=one("media_assets",airtable_record_id=asset)
        need(a["active"] is True and a["do_not_use"] is False and a["asset_status"]=="Available" and a["metadata"]["rights_status"]=="Owned"
             and "Getty Center" in a["metadata"]["location"] and "Los Angeles" in a["metadata"]["location"],"source_rights")
        url=os_["13006"]["render_clip_list"][k]["src"]
        need(all(o["render_clip_list"][k]["src"]==url for o in os_.values()),"source_fanout")
        raw=get(url,raw=True);need(raw==get(LOCAL+"/internal/drive-media/"+file,rh,raw=True),"source_bytes")
        with Image.open(io.BytesIO(raw)) as im:need(im.width*16==im.height*9,"source_aspect");im.verify()
        source_hashes.append({"file":file,"sha256":sha(raw)})
        if k==0:first=raw
    music=one("media_assets",airtable_record_id="recGi7dAEYQpjJE1Y")
    need(music["active"] is True and music["do_not_use"] is False and music["asset_status"]=="Available" and music["metadata"]["rights_status"]=="Owned" and music["metadata"]["google_drive_url"]==MUSIC,"music_rights")
    cover=cover_photo(first,r"C:\Windows\Fonts\arialbd.ttf")
    cover_sha=sha(cover);key="studio/previews/repairs/issue4632/getty/cover-9x16-"+cover_sha+".png"
    storage=R2UploadClient(pipeline_settings(client));url=storage.preview_url(key)
    need(url=="https://media.chicagoshining.com/"+key,"cover_route")
    # Bind the original narration and new editorial cover on exact unapproved
    # main outputs only; preserve the original escalated provider job.
    with g.exact_preparation_slot(wait_seconds=90) as owned:
        owned();health();need(state()==before,"canonical_drift")
        storage.put_object(key,cover,"image/png")
        need(get(url,raw=True)==cover,"cover_readback")
        owned();health();need(state()==before,"canonical_drift_after_cover")
        proof={"origin":"owned_photo_editorial_cover","audio_sha256":SHA,"cover_url":url,"cover_sha256":cover_sha,
               "cover_readback_verified":True,"paid_image_generation":False,"paid_synthesis":False,"parent_receipt":receipt,
               "source_hashes":source_hashes,"checked_at":datetime.now(timezone.utc).isoformat()}
        res=_rest(cfg,"rpc/studio_4632_getty_editorial_bind","POST",{"p_outputs":os_,"p_parent":p,"p_request":r,"p_idea":i["payload"],"p_proof":proof},prefer="return=representation")
        need(isinstance(res,dict) and res.get("accepted") is True and res.get("outputs")==list(TARGETS),"atomic_cover_bind_unconfirmed_"+str(res.get("reason","unknown") if isinstance(res,dict) else "unknown"))
        audit=one("studio_4632_getty_editorial_audit",parent_id=PID)
        need(audit["previous_outputs"]==os_ and audit["previous_request"]==r and audit["parent_receipt"]==receipt and audit["evidence"]["cover_sha256"]==cover_sha,"audit_readback")
        emit("editorial_cover_bound",outputs=list(TARGETS),paid_image_generation=False,paid_synthesis=False)
        for n,(oid,rid,_,_) in TARGETS.items():
            owned();health()
            current=one("platform_outputs",id=oid)
            need(preserve(current)==preserve(os_[str(n)]) and current["thumbnail_url"]==url
                 and current["error_messages"].get("Voiceover_URL")==VOD and not current["render_status"],"post_bind_fence")
            dry=r3(output_record_id=rid,dry_run=True)
            need(dry.get("dry_run") is True and dry.get("render_status")=="Ready for Render" and "Render_Status" in dry.get("would_update",[]),"r3_preflight")
            def fence():
                owned();need(one("platform_outputs",id=oid)==current,"r3_drift")
            result=r3(output_record_id=rid,_require_write_owner=fence)
            after=one("platform_outputs",id=oid)
            need(result.get("processed") is True and after["render_status"]=="Ready for Render" and preserve(after)==preserve(current)
                 and after["thumbnail_url"]==url and after["error_messages"].get("Voiceover_URL")==VOD,"r3_readback")
            emit("prepared",output=n)
        for n,(oid,rid,_,_) in TARGETS.items():
            owned();health();current=one("platform_outputs",id=oid)
            if current["remotion_job_id"]:emit("already_owned",output=n);continue
            result=r4(output_record_id=rid)
            after=one("platform_outputs",id=oid)
            if result.get("processed") is True and after["render_status"]=="Rendering" and after["remotion_job_id"]:
                emit("render_attached",output=n,job_id=after["remotion_job_id"])
            else:emit("ordinary_deferred",output=n,reason=str(result.get("reason","unknown"))[:80])
        need(one("production_requests",id=REQID)==r,"original_provider_job_changed")
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            print("GETTY_BLOCKED="+reason,flush=True);sys.exit(1)
