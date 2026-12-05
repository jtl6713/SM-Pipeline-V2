"""Archive exact owner-accepted Brickell candidate, no canonical or provider writes."""
import argparse,importlib.util,json,os,sys,tempfile,subprocess,hashlib
from pathlib import Path

ROWS=[
 (11246,"rechGp2O1CBjGyetM","Instagram","2026-11-29T17:01:31.740Z"),
 (11247,"recKuxwvLaWscxH96","Facebook","2026-11-29T17:01:34.699Z"),
 (11249,"recgr10CGfPa5AsIM","YouTube","2026-11-29T17:01:28.881Z"),
]
CONTENT="4b2180bc-a9f3-4662-8a08-2a412fee61ec"
PROFILE="65e9071a-d2fd-4898-88a4-111bf8a3bfb5"
PROFILE_RECORD="recpNlNn6U6eq0M9r"
MASTER="1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb"
MASTER_SHA="31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b"
PREVIEW="https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4"
VOICE="https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download"
MUSIC="https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6"
MUSIC_ASSET="rec5ErssuFnUxfV3O"
FRAMES=805
SECONDS=FRAMES/30
VOICE_GAIN=1.5
MUSIC_GAIN=.6
DUCK=.35
FADE=.5
RELEASE=.2
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    obj=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(obj)
    return obj
def require(ok,reason):
    if not ok: raise ValueError(reason)
def graph(voice_seconds):
    require(26.5<=voice_seconds<=SECONDS,"original_narration_length_changed")
    gain=f"{MUSIC_GAIN}*if(lt(t,{voice_seconds}),{DUCK},{DUCK}+(1-{DUCK})*min((t-{voice_seconds})/{RELEASE},1))"
    return (
      f"[1:a]aresample=48000,aformat=channel_layouts=stereo,volume={VOICE_GAIN},apad,atrim=0:{SECONDS},asetpts=PTS-STARTPTS[v];"
      f"[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:{SECONDS},asetpts=PTS-STARTPTS,"
      f"volume='{gain}':eval=frame,afade=t=in:d={FADE},afade=t=out:st={SECONDS-FADE}:d={FADE}[m];"
      f"[v][m]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.89:level=false:latency=true,atrim=0:{SECONDS}[mix]"
    )
def run(args,timeout=120):
    p=subprocess.run(args,capture_output=True,check=True,timeout=timeout)
    return p.stdout
def video_hash(path):
    return run(["ffmpeg","-v","error","-nostdin","-i",str(path),"-map","0:v:0","-c","copy","-f","hash","-hash","sha256","-"],45).strip()
def joint_music_evidence(mix,voice,music,rate,voice_lag):
    """Fit a positive two-source model on alternating discovery samples.
    Test independent contiguous validation blocks at fixed lag and gains.
    Never substitute source-identity hashes for actual encoded audio.
    """
    import math
    block=2*rate
    def fit(lo,hi,mlag):
        xx=zz=xz=xy=zy=yy=0.; n=0
        for i in range(max(lo,voice_lag,mlag,0),min(hi,len(mix),len(voice)+voice_lag,len(music)+mlag),4):
            x=voice[i-voice_lag];z=music[i-mlag];y=mix[i]
            xx+=x*x;zz+=z*z;xz+=x*z;xy+=x*y;zy+=z*y;yy+=y*y;n+=1
        d=xx*zz-xz*xz
        if n<rate//8 or d<=1e-9 or yy<=1e-9:return None
        a=(xy*zz-zy*xz)/d;b=(zy*xx-xy*xz)/d
        if not .1<=a<=3 or not .025<=b<=1.2:return None
        return (a*xy+b*zy)/yy,a,b
    # Audio is synchronized by the original zero start and the verified
    # narration lag. Discover music offset only in first halves.
    best=None
    for lag in range(voice_lag-rate//20,voice_lag+rate//20+1):
        fits=[fit(i,i+rate,lag) for i in range(rate,len(mix)-block+1,block)]
        scores=[x[0] for x in fits if x is not None]
        if len(scores)>=2:
            merit=sum(scores)/len(scores)
            if best is None or merit>best[0]:best=(merit,lag)
    if best is None:return {"proven":False,"windows":[]}
    lag=best[1];windows=[]
    for i in range(rate,len(mix)-block+1,block):
        coeff=fit(i,i+rate,lag)
        if coeff is None:continue
        _,a,b=coeff
        lo=max(i+rate,voice_lag,lag,0);hi=min(i+block,len(mix),len(voice)+voice_lag,len(music)+lag)
        if hi-lo<rate:continue
        rr=zz=rz=err=0.
        for k in range(lo,hi):
            residual=mix[k]-a*voice[k-voice_lag]; z=b*music[k-lag]
            rr+=residual*residual;zz+=z*z;rz+=residual*z
            err+=(residual-z)**2
        if min(rr,zz)<=1e-10:continue
        corr=rz/math.sqrt(rr*zz);improvement=(rr-err)/rr
        if corr>=.35 and improvement>=.10 and math.sqrt(zz/(hi-lo))>=.002:
            windows.append({"seconds":i/rate,"music_gain":b,"voice_gain":a,"heldout_music_correlation":corr,"heldout_error_improvement":improvement})
    return {"proven":len(windows)>=3,"windows":windows,"lag_samples":lag}

def joint_synthetic():
    import random
    r=random.Random(3096);rate=400
    v=[r.gauss(0,.11) for _ in range(rate*12)]
    m=[r.gauss(0,.08) for _ in range(rate*12)]
    wrong=[r.gauss(0,.08) for _ in v]
    mix=[1.2*x+.21*y for x,y in zip(v,m)]
    require(joint_music_evidence(mix,v,m,rate,0)["proven"],"joint_ducked_music_fixture")
    require(not joint_music_evidence(v,v,m,rate,0)["proven"],"joint_missing_music_fixture")
    require(not joint_music_evidence(mix,v,wrong,rate,0)["proven"],"joint_wrong_music_fixture")
    require(not joint_music_evidence([0.]*len(v),v,m,rate,0)["proven"],"joint_silent_fixture")

def selftest():
    require({r[0] for r in ROWS}=={11246,11247,11249},"scope")
    require(len({r[1] for r in ROWS})==3 and FRAMES==805,"scope")
    for bad in (0,26,27,30):
        try:graph(bad)
        except ValueError:continue
        raise AssertionError("bad duration accepted")
    g=graph(26.702948)
    require("normalize=0" in g and "alimiter" in g and "[mix]" in g,"mix_contract")
    joint_synthetic()
    print("ISSUE3096_BRICKELL_AUDIO_SCOPE=PASS")
def main(a):
    from dotenv import load_dotenv
    base=Path.cwd()/"Services"/"pipeline-runner"/"service"
    load_dotenv(base/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(base))
    q=module("qualifier",a.qualifier);h=module("duration",a.duration);audio=module("audio",a.audio)
    from integrations.google_drive import GoogleDriveClient
    
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    def healthy():
        require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT and enabled() and not recovery_read_only_active() and not circuit_open(),"governor_or_project_unavailable")
    healthy()
    health=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(health.get("ok") is True and health.get("studio_write_source")=="supabase","canonical_runner_unverified")
    drive=GoogleDriveClient()
    def read():
        healthy();rows=[]
        for n,rid,platform,approval in ROWS:
            r=q.one("platform_outputs",{"airtable_record_id":"eq."+rid})
            b=r.get("error_messages") or {}
            require(r.get("output_number")==n and r.get("platform")==platform and r.get("content_item_id")==CONTENT and r.get("content_profile_id")==PROFILE,"exact_output_identity_changed")
            require(r.get("review_status")=="Approved" and r.get("output_status")=="Approved for Publishing" and r.get("publish_status")=="Ready to Schedule" and r.get("publish_method")=="Automated","original_review_state_changed")
            require(r.get("do_not_publish") is False and r.get("auto_publish_enabled") is True and r.get("publish_retry_eligible") is False and r.get("publish_hold_reason")=="Music duration not verified; repair before rendering.","original_protected_state_changed")
            require(not any(r.get(k) for k in ("published_at","platform_post_url","test_run_id","platform_publish_response","platform_publish_response_text")),"provider_or_test_state_changed")
            require(not any(b.get(k) for k in ("Platform_Post_ID","Platform_Media_ID","YouTube_Video_ID","Publish_Locked_By","Publish_Locked_At","Studio_Publish_Dispatch_Count","Studio_3096_Historical_Qualification","Studio_3096_Historical_MAE_Receipt")),"provider_or_reservation_state_changed")
            ar=b.get("SM_Factory_Supabase_Approval_Receipt") or {}
            require(ar.get("authority")=="supabase" and ar.get("actor_provenance")=="authenticated_factory_submission" and ar.get("output_record_id")==rid and ar.get("profile_record_id")==PROFILE_RECORD and ar.get("output_number")==n and ar.get("scheduled") is True and ar.get("published") is False and q.stamp(ar.get("approved_at"))==q.stamp(approval),"original_approval_changed")
            require(q.stamp(r["publish_hold_set_at"])<q.stamp(r["publish_hold_released_at"])<q.stamp(approval)<q.stamp(r["scheduled_post_date"]),"historical_release_or_clock_changed")
            require(q.drive_id(r["final_file_url"])==MASTER and r.get("studio_preview_url")==PREVIEW and r.get("render_total_frames")==FRAMES and r.get("aspect_ratio")=="9:16","original_master_changed")
            receipt=json.loads(b["Studio_Media_Contract_Receipt_JSON"])
            contract=receipt["contract"]
            require(receipt["sha256"]==MASTER_SHA and receipt["drive_file_id"]==MASTER and receipt["preview_url"]==PREVIEW and contract["frames"]==FRAMES and contract["required_audio"]=={"voiceover":True,"music":True},"original_receipt_changed")
            require(contract["input_source_hashes"]=={"voiceover":hashlib.sha256(VOICE.encode()).hexdigest(),"music":hashlib.sha256(MUSIC.encode()).hexdigest()},"original_stem_url_identity_changed")
            require(b.get("Voiceover_URL")==VOICE and b.get("Selected_Music_URL")==MUSIC and b.get("Selected_Music_Media_Asset_ID")==MUSIC_ASSET and float(b["Music_Volume"])==MUSIC_GAIN and float(b["Music_Start_Seconds"])==0,"original_mix_identity_changed")
            rows.append(r)
        parent=q.one("content_items",{"id":"eq."+CONTENT},"id,extras")
        p=parent["extras"];require(p.get("Voiceover_URL")==VOICE and p.get("Include_Voiceover")=="Yes" and p.get("Include_Background_Music")=="Yes","parent_audio_plan_changed")
        props=rows[0]["remotion_props"]
        require(props["durationInFrames"]==FRAMES and props["fps"]==30 and props["voiceover"]=={"url":VOICE,"volume":VOICE_GAIN},"original_voice_mix_changed")
        m=props["music"]
        require(m["url"]==MUSIC and m["volume"]==MUSIC_GAIN and m["duckingEnabled"] is True and m["duckingMultiplier"]==DUCK and m["startFromSeconds"]==0 and m["fadeInFrames"]==15 and m["fadeOutFrames"]==15 and m["duckFadeFrames"]==6,"original_music_mix_changed")
        require(len(props["clips"])==4 and all(c.get("mediaKind")=="photo" for c in props["clips"]) and sum(c["durationFrames"] for c in props["clips"])==FRAMES,"nonphoto_or_visual_plan_changed")
        asset=q.one("media_assets",{"airtable_record_id":"eq."+MUSIC_ASSET},"airtable_record_id,google_drive_file_id,active,do_not_use,metadata")
        require(asset["google_drive_file_id"]==q.drive_id(MUSIC) and asset["active"] is True and asset["do_not_use"] is False and asset["metadata"]["rights_status"]=="Licensed","original_music_license_unavailable")
        return rows,parent,asset
    with resource_slot("recovery_media_stage",key="issue3096-brickell-owner-accepted-archive",limit=1,wait_seconds=0),tempfile.TemporaryDirectory() as td:
        before=read();earliest=min(r[3] for r in ROWS)
        def fetch(fid,mime_prefix,name):
            q.owner(drive,fid,earliest)
            data,mime=drive.download_file(fid,timeout=90)
            require(str(mime).startswith(mime_prefix) and 0<len(data)<100*1024*1024,"source_media_invalid")
            path=Path(td)/name;path.write_bytes(data);return path,data
        source,raw=fetch(MASTER,"video/","original.mp4")
        require(q.sha(raw)==MASTER_SHA==q.sha(q.cdn(PREVIEW)),"original_visual_bytes_changed")
        voice,vraw=fetch(q.drive_id(VOICE),"audio/","voice.audio")
        music,mraw=fetch(q.drive_id(MUSIC),"audio/","music.audio")
        h.check_media(source,FRAMES,1080,1920)
        run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(source),"-f","null","-"])
        voice_pcm=audio.pcm(voice);music_pcm=audio.pcm(music)
        voice_seconds=len(voice_pcm)/audio.RATE
        require(len(music_pcm)/audio.RATE>=SECONDS,"licensed_music_too_short")
        old_voice=audio.stem_evidence(audio.pcm(source),voice_pcm)
        require(old_voice["proven"] and abs(old_voice["lag_samples"]/audio.RATE)<=.25 and max(w["seconds"]+2 for w in old_voice["windows"])>=voice_seconds-2,"original_narration_alignment_unverified")
        candidate=Path(td)/"candidate.mp4"
        digest="bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78"
        url="https://media.chicagoshining.com/studio/previews/repairs/issue3096/brickell-shared-audio/"+digest+".mp4"
        payload=q.cdn(url);require(q.sha(payload)==digest,"owner_accepted_hash_changed")
        candidate.write_bytes(payload)
        h.check_media(candidate,FRAMES,1080,1920)
        run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(candidate),"-f","null","-"])
        require(video_hash(source)==video_hash(candidate),"candidate_picture_packet_changed")
        mix=audio.pcm(candidate)
        v=audio.stem_evidence(mix,voice_pcm)
        require(v["proven"] and abs(v["lag_samples"]/audio.RATE)<=.25 and max(w["seconds"]+2 for w in v["windows"])>=voice_seconds-2,"candidate_narration_unverified")
        m=joint_music_evidence(mix,voice_pcm,music_pcm,audio.RATE,v["lag_samples"])
        require(m["proven"],"candidate_music_unverified")
        payload=candidate.read_bytes();require(0<len(payload)<100*1024*1024,"candidate_size")
        require(read()==before,"canonical_revision_changed")
        require(q.sha(payload)==digest,"owner_accepted_hash_changed")
        meta=drive.get_file(MASTER,fields="id,parents,mimeType,trashed")
        require(meta.get("id")==MASTER and not meta.get("trashed") and len(meta.get("parents",[]))==1,"source_folder_unverified")
        folder=meta["parents"][0]
        import re
        require(re.fullmatch(r"[A-Za-z0-9_-]+",folder),"archive_folder_invalid")
        filename="issue3096-owner-approved-"+digest+".mp4"
        found=drive.list_files(query="'"+folder+"' in parents and name = '"+filename+"' and trashed = false",page_size=2,fields="files(id,name,mimeType)")
        require(len(found)<=1,"archive_identity_ambiguous")
        require(read()==before,"canonical_revision_changed")
        if found:archive_id=found[0]["id"]
        else:
            archive_id=drive.generate_file_id()
            print("ISSUE3096_BRICKELL_ARCHIVE_RESERVED="+json.dumps(dict(file_id=archive_id,sha256=digest)),flush=True)
            created=drive.upload_file(folder,filename,payload,"video/mp4",reserved_id=archive_id)
            require(created.get("id")==archive_id,"archive_upload_unconfirmed")
        q.owner(drive,archive_id)
        saved,mime=drive.download_file(archive_id,timeout=90)
        require(q.sha(saved)==digest and str(mime).split(";")[0]=="video/mp4","archive_readback_changed")
        require(read()==before,"canonical_revision_changed_after_stage")
        results=[dict(output=n,verified=True,fresh_factory_review_required=False,approval_comment="7432067657",review_provenance="owner_chat_acceptance_not_authenticated_factory_submission",archive_drive_id=archive_id,archive_drive_url="https://drive.google.com/file/d/"+archive_id+"/view",verified_at=q.qualification_clock(),candidate_url=url,candidate_sha256=digest,candidate_frames=FRAMES,candidate_seconds=SECONDS,voice_seconds=voice_seconds,original_sha256=MASTER_SHA,voice_sha256=q.sha(vraw),music_sha256=q.sha(mraw),visual_packet_identical=True,voice_verified=True,music_verified=True,music_evidence=m) for n,_,_,_ in ROWS]
        print("ISSUE3096_BRICKELL_ARCHIVES="+json.dumps(dict(outcomes=results,canonical_writes=0,provider_writes=0,schedule_writes=0,candidates_bound=False),separators=(",",":")),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--qualifier");p.add_argument("--duration");p.add_argument("--audio");a=p.parse_args()
    selftest()
    if not a.self_test:main(a)
