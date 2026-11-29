"""Produce a separate review candidate for #11195, never mutate approved output."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
RID="recVBua7DyEmUQs8X"
FINAL="https://drive.google.com/file/d/1JBTPOn0IcMZI6ycUREjRN6DFZlTY2U-u/view"
PREVIEW="https://media.chicagoshining.com/studio/previews/recVBua7DyEmUQs8X/jobs/job-20261125013809-3f816b06.mp4"
SHA="acd446ff705f8718cdbfd74f25039487bef0559285beb702263703f71ecf4cea"
VOICE="xVQH621DS3eyBYrseRt5"
APPROVAL="870162cd-7e8c-44b8-9fce-3aecbb1cfe52"
TARGET=30
SOURCE_FRAMES=1164
TARGET_FRAMES=900

def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def run(args,timeout=180):
    return subprocess.run(args,capture_output=True,timeout=timeout,check=True).stdout

def probe(path):
    return json.loads(run(["ffprobe","-v","error","-show_streams","-of","json",str(path)],30))["streams"]

def check_media(path,frames,w,h):
    s=probe(path)
    v=[x for x in s if x["codec_type"]=="video"]
    a=[x for x in s if x["codec_type"]=="audio"]
    require(len(v)==len(a)==1,"stream_count")
    require(v[0]["codec_name"]=="h264" and a[0]["codec_name"]=="aac","codec")
    require((v[0]["width"],v[0]["height"])==(w,h),"geometry")
    require(int(v[0]["nb_frames"])==frames and abs(float(v[0]["duration"])-frames/30)<.05,"video_duration")
    require(abs(float(a[0]["duration"])-frames/30)<.15,"audio_duration")
    return v[0],a[0]

def retime(source,dest,source_frames,target_frames):
    require(source_frames>target_frames>0,"invalid_retime")
    target=target_frames/30
    # Compress only picture time; retain natural narration and original mixed
    # soundtrack. The pinned audit proves narration ends before 15 seconds.
    # A short music-only fade is applied at the new end, not during speech.
    run(["ffmpeg","-nostdin","-v","error","-y","-i",str(source),
         "-vf",f"setpts={target_frames}/{source_frames}*PTS,fps=30",
         "-af",f"atrim=0:{target},asetpts=PTS-STARTPTS,afade=t=out:st={target-.5}:d=0.5",
         "-map","0:v:0","-map","0:a:0","-frames:v",str(target_frames),"-t",str(target),
         "-c:v","libx264","-preset","veryfast","-crf","17","-threads","2",
         "-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",str(dest)])
    run(["ffmpeg","-nostdin","-v","error","-xerror","-i",str(dest),"-f","null","-"],120)

def verify_audio_retention(source,dest,target=30):
    from array import array
    import math
    def pcm(path):
        data=run(["ffmpeg","-v","error","-i",str(path),"-map","0:a:0","-ac","1","-ar","8000","-f","f32le","-"],45)
        a=array("f");a.frombytes(data)
        if sys.byteorder!="little":a.byteswap()
        return a
    a,b=pcm(source),pcm(dest)
    # Verify every one-second window through the entire unchanged mix before
    # the new end fade, including all narration windows. No stretching.
    min_corr=1.0
    for start in range(0,int(target)-1):
        lo=start*8000;hi=lo+8000
        x=a[lo:hi];y=b[lo:hi]
        require(len(x)==len(y)==8000,"audio_window_length")
        xx=sum(v*v for v in x); yy=sum(v*v for v in y)
        if max(xx,yy)<1e-6:continue
        require(min(xx,yy)>1e-6,"audio_window_silent")
        corr=sum(i*j for i,j in zip(x,y))/math.sqrt(xx*yy)
        require(corr>.97 and .85<math.sqrt(yy/xx)<1.15,"audio_mix_changed")
        min_corr=min(min_corr,corr)
    return round(min_corr,6)

def synthetic():
    with tempfile.TemporaryDirectory() as td:
        a=Path(td)/"source.mp4";b=Path(td)/"candidate.mp4"
        run(["ffmpeg","-nostdin","-v","error","-y","-f","lavfi","-i","testsrc2=size=180x320:rate=30",
             "-f","lavfi","-i","sine=frequency=440:sample_rate=48000","-t","4",
             "-c:v","libx264","-pix_fmt","yuv420p","-c:a","aac",str(a)])
        check_media(a,120,180,320);retime(a,b,120,90);check_media(b,90,180,320)
        verify_audio_retention(a,b,3)
    print("ISSUE3096_DURATION_CANDIDATE_SYNTHETIC=PASS")

def main():
    import requests
    from dotenv import load_dotenv
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    if not os.getenv("PORT"):os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    def read(table,params):
        r=requests.get(PROJECT+"/rest/v1/"+table,params={**params,"limit":2},headers={"apikey":key,"Authorization":"Bearer "+key},timeout=25)
        require(r.ok,"canonical_read_failed"); rows=r.json();require(len(rows)==1,"identity")
        return rows[0]
    def preflight():
        o=read("platform_outputs",{"airtable_record_id":"eq."+RID,"output_number":"eq.11195","select":"*"})
        e=o["error_messages"]; a=e["SM_Factory_Supabase_Approval_Receipt"]; props=o["remotion_props"]
        require(o["content_number"]==2312 and o["platform"]=="Instagram" and o["platform_output_type"]=="Instagram Reel"
          and o["output_status"]=="Approved for Publishing" and o["review_status"]=="Approved"
          and o["publish_status"]=="Ready to Schedule" and o["render_status"]=="Rendered"
          and o["do_not_publish"] is False and o["auto_publish_enabled"] is True
          and o["publish_hold_reason"]=="Music duration not verified; repair before rendering."
          and o["publish_hold_source"]=="pipeline" and o["publish_hold_actor"]=="system"
          and not any(o.get(k) for k in ("published_at","platform_post_url","platform_publish_response","platform_publish_response_text","publish_asset_url","test_run_id"))
          and not any(e.get(k) for k in ("Studio_Publish_Dispatch_Count","Publish_Attempt_Count","Studio_Publish_Dispatch_At","Publish_Locked_By","Publish_Locked_At","Platform_Post_ID","Platform_Media_ID","Instagram_Reel_Container_ID","Studio_Render_Review_Hold_Active"))
          and a["request_id"]==APPROVAL and a["scheduled"] is True and a["published"] is False
          and o["final_file_url"]==FINAL and o["studio_preview_url"]==PREVIEW and o["render_total_frames"]==SOURCE_FRAMES
          and float(e["Studio_Effective_Video_Duration_Seconds"])==TARGET
          and e["Selected_Music_Media_Asset_ID"]=="rec2Tv0guQNHkcACP"
          and e["Voiceover_URL"]=="https://drive.google.com/uc?id=1KWZMJAhTLP6G63UC27CpdxFWBE-ASNO6&export=download"
          and props["spokenCaptionsEnabled"] is False and props["durationInFrames"]==SOURCE_FRAMES
          and len(props["clips"])==8 and all(c["mediaKind"]=="photo" for c in props["clips"]),"approved_revision_changed")
        p=read("content_items",{"id":"eq."+o["content_item_id"],"select":"id,content_profile_id,extras,updated_at"})
        cp=read("content_profiles",{"id":"eq."+o["content_profile_id"],"select":"id,platform_setup,profile_name,updated_at"})
        require(p["content_profile_id"]==cp["id"] and p["extras"]["Voice_ID"]==cp["platform_setup"]["Default_Narration_Voice_ID"]==VOICE
          and p["extras"]["Voiceover_Google_Drive_File_ID"]=="1KWZMJAhTLP6G63UC27CpdxFWBE-ASNO6","voice_identity_changed")
        return o,p,cp
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")=="supabase","canonical_runner_unavailable")
    with resource_slot("recovery_media_stage",key="issue3096-11195-duration-candidate",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        before=preflight()
        drive=GoogleDriveClient();r2=R2UploadClient()
        data,mime=drive.download_file("1JBTPOn0IcMZI6ycUREjRN6DFZlTY2U-u")
        require(str(mime).startswith("video/") and 0<len(data)<100*1024*1024 and digest(data)==SHA,"source_sha_changed")
        a=Path(td)/"original.mp4";b=Path(td)/"candidate.mp4";a.write_bytes(data)
        check_media(a,SOURCE_FRAMES,1080,1920)
        retime(a,b,SOURCE_FRAMES,TARGET_FRAMES)
        check_media(b,TARGET_FRAMES,1080,1920)
        min_corr=verify_audio_retention(a,b,TARGET)
        payload=b.read_bytes();require(0<len(payload)<100*1024*1024,"candidate_size")
        sha=digest(payload)
        require(preflight()==before and not recovery_read_only_active() and not circuit_open(),"canonical_revision_changed")
        object_key="studio/previews/repairs/issue3096/11195/candidate-"+sha+".mp4"
        url="https://media.chicagoshining.com/"+object_key
        r2.put_object(object_key,payload,"video/mp4")
        with requests.get(url,stream=True,allow_redirects=False,timeout=(15,45)) as resp:
            require(resp.status_code==200 and resp.headers.get("Content-Type","").startswith("video/"),"candidate_readback")
            hasher=hashlib.sha256();total=0
            for block in resp.iter_content(262144):
                total+=len(block);require(total<=len(payload),"candidate_readback_size");hasher.update(block)
            require(total==len(payload) and hasher.hexdigest()==sha,"candidate_readback_hash")
        require(preflight()==before,"canonical_revision_changed_after_stage")
        print("ISSUE3096_DURATION_CANDIDATE="+json.dumps({"verified":True,"output":11195,"original_sha256":SHA,"candidate_sha256":sha,"candidate_url":url,"source_seconds":38.8,"candidate_seconds":30,"candidate_frames":900,"original_audio_min_correlation":min_corr,"scene_order_preserved":True,"fresh_factory_review_required":True,"production_writes":0,"provider_writes":0,"release_authorized":False}),flush=True)

if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]:synthetic()
    else:main()
