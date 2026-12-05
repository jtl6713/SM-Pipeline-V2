"""Stage a separate 10-second approved-excerpt Story candidate, never change live output."""
import argparse, importlib.util, json, os, sys, tempfile
from pathlib import Path
RID="reckXdYRLQwD7TIRh"
DRIVE="19LXJNcYbe1j3PRQ-EQcudCRGhfVyo9n_"
PHOTO="1k9aN6UeJTQ_Pi9xvUy9Tw21hgFQL7Hm9"
URL="https://media.chicagoshining.com/studio/previews/reckXdYRLQwD7TIRh/jobs/job-20261101214549-8bf58aff.mp4"
MAIN="https://media.chicagoshining.com/studio/previews/repairs/issue3096/four-duration-batch/9697-98a4cd159be8c546b5ff9c5a63efb78d10e0197c92fe470cb6a59180041508c5.mp4"
MAIN_SHA="98a4cd159be8c546b5ff9c5a63efb78d10e0197c92fe470cb6a59180041508c5"
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
def make(h,src,main,dest,w=1080,height=1920):
    # Candidate only: extend exact approved visual excerpt to ten seconds.
    # No new source frames or claimed original-photo rerender. Music stays at original tempo.
    h.run(["ffmpeg","-nostdin","-v","error","-y","-i",str(src),"-i",str(main),
           "-vf","setpts=2*PTS,fps=30,tpad=stop_mode=clone:stop_duration=0.1,trim=end_frame=300",
           "-af","atrim=0:10,asetpts=PTS-STARTPTS,afade=t=out:st=9.5:d=0.5",
           "-map","0:v:0","-map","1:a:0","-t","10","-c:v","libx264","-preset","veryfast","-crf","17","-threads","2","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",str(dest)])
    h.check_media(dest,300,w,height)
    h.run(["ffmpeg","-nostdin","-v","error","-xerror","-i",str(dest),"-f","null","-"],120)
def selftest(h):
    with tempfile.TemporaryDirectory() as td:
        a,b,c=[Path(td)/name for name in ("source.mp4","main.mp4","candidate.mp4")]
        for f,d in ((a,5),(b,15)):
            h.run(["ffmpeg","-nostdin","-v","error","-y","-f","lavfi","-i","testsrc2=size=180x320:rate=30","-f","lavfi","-i","sine=frequency=440:sample_rate=48000","-t",str(d),"-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac",str(f)])
        make(h,a,b,c,180,320)
        h.verify_audio_retention(a,b,4)
        h.verify_audio_retention(b,c,10)
    print("ISSUE3096_9698_SYNTHETIC=PASS")
def main(q,h):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    def healthy():
        q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    def preflight():
        r=q.one("platform_outputs",{"airtable_record_id":"eq."+RID})
        p=q.one("content_items",{"id":"eq."+r["content_item_id"]},"id,extras")
        profile=q.one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
        s=q.one("platform_outputs",{"output_number":"eq.9697"})
        b=r["error_messages"];ex=p["extras"];approval=b["Review_Decision_At"]
        q.require(r["output_number"]==9698 and r["platform"]=="Instagram" and r["platform_output_type"]=="Instagram Story" and r["content_item_airtable_id"]=="rectSe2AYPXEhzipZ" and profile["airtable_record_id"]=="recT2rbKX3MF7cVFU" and r["aspect_ratio"]=="9:16" and r["output_status"]=="Approved for Publishing" and r["review_status"]=="Approved" and r["publish_status"] in ("Ready to Publish","Ready to Schedule") and r["render_status"]=="Rendered" and r["auto_publish_enabled"] is True and r["do_not_publish"] is False and not any(r.get(k) for k in ("published_at","platform_post_url","platform_publish_response","platform_publish_response_text","publish_hold_reason","test_run_id")) and not any(b.get(k) for k in ("Publish_Attempt_Count","Publish_Locked_By","Publish_Locked_At","Platform_Post_ID","Platform_Media_ID","Studio_Render_Review_Hold_Active")),"original_story_protection_changed")
        q.require(q.stamp(approval)==q.stamp("2026-11-03T00:23:31.508Z") and q.drive_id(r["final_file_url"])==DRIVE and r["publish_asset_url"]==URL and q.drive_id(b["Clip_1_URL"])==q.drive_id(b["Selected_Clip_1_URL"])==PHOTO and "Companion 10-second Story teaser from the first photo, slight zoom, music, no voiceover." in b["Output_Notes"] and float(q.planned_seconds(r,p,30))==10 and ex.get("Include_Background_Music")=="Yes" and ex.get("Include_Voiceover")=="No" and not ex.get("Voiceover_URL") and r.get("studio_effective_voiceover_mode") is None and r.get("studio_effective_background_music_mode") is None,"original_story_plan_changed")
        q.require(s["content_item_id"]==r["content_item_id"] and s["platform"]=="Instagram" and s["platform_output_type"]=="Instagram Reel" and s["review_status"]=="Approved" and s["publish_asset_url"]==MAIN and s["render_total_frames"]==450,"approved_companion_music_source_changed")
        return r,p,s,approval
    healthy()
    status=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(status.get("ok") is True and status.get("studio_write_source")=="supabase","canonical_runner_unverified")
    with resource_slot("recovery_media_stage",key="issue3096-9698-story-candidate",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        before=preflight();r,p,s,approval=before
        drive=GoogleDriveClient();r2=R2UploadClient()
        q.owner(drive,DRIVE,approval);q.owner(drive,q.drive_id(s["final_file_url"]),q.stamp(q.qualification_clock()))
        # Metadata only: the historical selected clip is a large MP4, not a
        # photograph. Do not download it or claim a newly rendered photo.
        meta=requests.get("https://www.googleapis.com/drive/v3/files/"+PHOTO,params={"fields":"id,ownedByMe,trashed,modifiedTime,size,mimeType","supportsAllDrives":"true"},headers={"Authorization":"Bearer "+drive.access_token()},timeout=30)
        q.require(meta.ok,"selected_clip_metadata_unavailable");asset=meta.json()
        q.require(asset.get("id")==PHOTO and asset.get("ownedByMe") is True and asset.get("trashed") is False and asset.get("mimeType")=="video/mp4" and int(asset.get("size",0))==712335425 and q.stamp(asset["modifiedTime"])<=q.stamp(approval)+300,"selected_clip_identity_changed")
        raw,mime=drive.download_file(DRIVE,timeout=90)
        q.require(str(mime).startswith("video/") and 0<len(raw)<100*1024*1024 and q.sha(raw)==q.sha(q.cdn(URL)),"original_source_unverified")
        music,mmime=drive.download_file(q.drive_id(s["final_file_url"]),timeout=90)
        q.require(str(mmime).startswith("video/") and q.sha(music)==MAIN_SHA==q.sha(q.cdn(MAIN)),"companion_bytes_unverified")
        a,b,c=[Path(td)/name for name in ("source.mp4","companion.mp4","candidate.mp4")]
        a.write_bytes(raw);b.write_bytes(music)
        h.check_media(a,150,1080,1920);h.check_media(b,450,1080,1920)
        # Refuse different tracks, cue positions or mixes; no arbitrary
        # substitution or music loop. Review candidate only, not binding.
        correlation=h.verify_audio_retention(a,b,4)
        make(h,a,b,c)
        retained=h.verify_audio_retention(b,c,10)
        payload=c.read_bytes();q.require(0<len(payload)<100*1024*1024,"candidate_size")
        healthy();q.require(preflight()==before,"canonical_revision_changed")
        sha=q.sha(payload);key="studio/previews/repairs/issue3096/9698-story/"+sha+".mp4";url="https://media.chicagoshining.com/"+key
        r2.put_object(key,payload,"video/mp4")
        q.require(q.sha(q.cdn(url))==sha,"candidate_readback_mismatch")
        q.require(preflight()==before,"canonical_revision_changed_after_stage")
        print("ISSUE3096_9698_STORY="+json.dumps(dict(output=9698,verified=True,candidate_url=url,candidate_sha256=sha,original_sha256=q.sha(raw),source_clip_metadata_verified=True,source_clip_bytes_not_downloaded=True,visual_source="exact_approved_five_second_excerpt_slowed_for_review",companion_sha256=MAIN_SHA,candidate_frames=300,candidate_seconds=10,original_music_overlap_correlation=correlation,original_tempo_retention=retained,fresh_factory_review_required=True,candidates_bound=False,canonical_writes=0,provider_writes=0,schedule_writes=0),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration",required=True);a=p.parse_args()
    h=module("duration",a.duration)
    if a.self_test:selftest(h)
    else:main(module("qualifier",a.qualifier),h)
