"""Exact #10648 immutable original Story media and missing typed metadata proof.
No storage, canonical, provider, schedule or approval writes.
"""
import argparse,importlib.util,json,os,sys,tempfile
from pathlib import Path
RID="reczeI2XMGHwGUJ9l"
PROFILE="recpNlNn6U6eq0M9r"
PARENT="recqdPQXHojYQqmPh"
PRO="rectf8hkoG5GKtCi3"
DRIVE="1KiXabBBpo3ujSnf-rQUSRnUKXIBozfz3"
URL="https://media.chicagoshining.com/studio/previews/reczeI2XMGHwGUJ9l/jobs/job-20261117131104-11b63638.mp4"
APPROVED="2026-11-17T18:46:27.979Z"
MUSIC="1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p"
MUSIC_SHA="2452b616bec92e45e03d6d60be9c5f6775dae75d9696c27c0a38c404a70edd4b"
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def require(ok,why):
    if not ok:raise ValueError(why)
def check_plan(r,pr):
    b=r["error_messages"];props=r["remotion_props"];sel=r["selected_assets"]
    require(r["output_number"]==10648 and r["airtable_record_id"]==RID and r["platform_output_type"]=="Facebook Story" and r["content_item_airtable_id"]==PARENT and r["aspect_ratio"] is None and r["render_total_frames"] is None,"exact_missing_metadata_changed")
    require(pr["airtable_record_id"]==PRO and pr["platform_output_id"]==r["id"] and pr["aspect_ratio"]=="9:16" and pr["output_type"]=="Story","original_pro_changed")
    require(sel["aspect_ratio"]=="9:16" and sel["target_total_frames"]==300 and props["width"]==1080 and props["height"]==1920 and props["fps"]==30 and props["durationInFrames"]==300 and props["durationSeconds"]==10 and int(b["Render_Total_Frames"])==300,"original_render_plan_changed")
    require(b["Review_Decision_At"]==APPROVED and "Companion 10-second Story teaser from the first photo" in b["Output_Notes"] and "After the matching Facebook main post is live" in b["Output_Notes"],"original_story_authority_changed")
    require(props["music"]["url"]=="https://drive.google.com/uc?export=download&id="+MUSIC and props["music"]["startFromSeconds"]==0 and not props.get("voiceover") and not props.get("voiceoverUrl"),"original_audio_plan_changed")
def selftest():
    r=dict(output_number=10648,airtable_record_id=RID,platform_output_type="Facebook Story",content_item_airtable_id=PARENT,aspect_ratio=None,render_total_frames=None,id="fixture",selected_assets={"aspect_ratio":"9:16","target_total_frames":300},remotion_props={"width":1080,"height":1920,"fps":30,"durationInFrames":300,"durationSeconds":10,"music":{"url":"https://drive.google.com/uc?export=download&id="+MUSIC,"startFromSeconds":0}},error_messages={"Review_Decision_At":APPROVED,"Render_Total_Frames":300,"Output_Notes":"Companion 10-second Story teaser from the first photo. After the matching Facebook main post is live"})
    p=dict(airtable_record_id=PRO,platform_output_id="fixture",aspect_ratio="9:16",output_type="Story")
    check_plan(r,p)
    for modified in ({**p,"aspect_ratio":"4:5"},{**p,"platform_output_id":"wrong"}):
        try:check_plan(r,modified)
        except ValueError:pass
        else:raise AssertionError("invalid_source_plan_accepted")
    print("ISSUE3096_10648_SCOPE=PASS")
def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    q=load("qualifier",a.qualifier);h=load("duration",a.duration);audio=load("audio",a.audio)
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    def healthy():
        require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    healthy()
    state=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(state.get("ok") is True and state.get("studio_write_source")=="supabase","canonical_runner_unverified")
    def read():
        r=q.one("platform_outputs",{"airtable_record_id":"eq."+RID})
        p=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        pr=q.one("production_request_outputs",{"airtable_record_id":"eq."+PRO})
        parent=q.one("content_items",{"id":"eq."+r["content_item_id"]},"id,airtable_record_id,content_profile_id,extras")
        main=q.one("platform_outputs",{"output_number":"eq.10679"})
        check_plan(r,pr)
        require(p["airtable_record_id"]==PROFILE and parent["airtable_record_id"]==PARENT and parent["content_profile_id"]==p["id"] and main["content_item_id"]==r["content_item_id"] and main["platform_output_type"]=="Facebook Reel","original_profile_or_main_changed")
        require(q.stamp(pr["created_at"])<=q.stamp(APPROVED) and r["final_file_url"]=="https://drive.google.com/file/d/"+DRIVE+"/view" and r["publish_asset_url"]==r["studio_preview_url"]==URL,"original_media_identity_changed")
        q.preflight(r,{"output":10648,"record_id":RID,"profile_id":PROFILE,"platform":"Facebook","slot":"2026-12-04T03:25:00Z"},p["airtable_record_id"],q.stamp(q.qualification_clock()))
        return r,p,pr,parent,main
    result={"output":10648,"verified":False,"candidates_bound":False}
    drive=GoogleDriveClient()
    with resource_slot("recovery_media_stage",key="issue3096-10648-original-story-metadata",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        try:
            before=read()
            q.owner(drive,DRIVE,APPROVED)
            raw,mime=drive.download_file(DRIVE,timeout=90)
            require(str(mime).startswith("video/") and 0<len(raw)<100*1024*1024 and q.sha(raw)==q.sha(q.cdn(URL)),"original_drive_public_bytes_differ")
            f=Path(td)/"original.mp4";f.write_bytes(raw)
            h.check_media(f,300,1080,1920)
            h.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(f),"-f","null","-"],120)
            asset=q.one("media_assets",{"airtable_record_id":"eq.rec2Tv0guQNHkcACP"})
            require(asset["active"] is True and asset["do_not_use"] is False and asset["asset_status"]=="Available" and asset["google_drive_file_id"]==MUSIC and asset["metadata"]["rights_status"]=="Owned","original_music_ownership_changed")
            q.owner(drive,MUSIC,APPROVED)
            m,mime=drive.download_file(MUSIC,timeout=90)
            require(str(mime).startswith("audio/") and q.sha(m)==MUSIC_SHA and len(m)==asset["file_size_bytes"],"original_music_bytes_changed")
            mp=Path(td)/"original-music.audio";mp.write_bytes(m)
            ev=audio.stem_evidence(audio.pcm(f),audio.pcm(mp))
            require(ev["proven"],"original_music_signal_unverified")
            healthy();require(read()==before,"canonical_revision_changed")
            result.update(verified=True,original_sha256=q.sha(raw),source_ownership=True,full_decode=True,frames=300,seconds=10,width=1080,height=1920,original_music_sha256=MUSIC_SHA,music_signal_proven=True,original_pro=PRO,approval_at=APPROVED,original_main_output=10679,original_main_schedule=before[4]["scheduled_post_date"],original_main_post_url=before[4]["platform_post_url"],metadata_only=True)
        except Exception as e:
            result["reason"]=str(e) if isinstance(e,(ValueError,RuntimeError,AssertionError)) and str(e).replace("_","").isalnum() else type(e).__name__
    print("ISSUE3096_10648_METADATA_PROOF="+json.dumps(dict(outcomes=[result],canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
