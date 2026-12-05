"""#3096 exact approved final audio proof. No output, approval, hold or provider writes."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

from array import array
import math
import random

# Dependency-free diagnostic. No package installs on the production Runner.
RATE=2000
WINDOW=4*RATE
MAX_LAG=RATE//4

def pcm(path):
    result=subprocess.run(["ffmpeg","-v","error","-nostdin","-i",str(path),"-map","0:a:0","-ac","1","-ar",str(RATE),"-f","f32le","-"],capture_output=True,check=True,timeout=90)
    samples=array("f")
    samples.frombytes(result.stdout)
    if sys.byteorder!="little": samples.byteswap()
    return samples

def score(mix,stem,start,end,lag,stride=1):
    lo=max(start,0,lag); hi=min(end,len(mix),len(stem)+lag)
    if hi-lo<max(RATE,stride*16): return 0.0,0.0,0.0
    sy=sx=yy=xx=xy=0.0;n=0
    for i in range(lo,hi,stride):
        y=mix[i];x=stem[i-lag]
        sy+=y;sx+=x;yy+=y*y;xx+=x*x;xy+=y*x;n+=1
    yy-=sy*sy/n;xx-=sx*sx/n;xy-=sy*sx/n
    if min(xx,yy)<=1e-12: return 0.0,0.0,0.0
    gain=xy/xx
    return xy/math.sqrt(xx*yy),gain,abs(gain)*math.sqrt(xx/n)

def music_windows(mix,stem):
    end=min(len(mix),len(stem),12*RATE)
    if end<2*RATE: return [],0.0
    # Every candidate sample lag is considered, with sparse samples for the
    # search only; evidence windows then use all decoded samples.
    lag=max(range(-MAX_LAG,MAX_LAG+1),key=lambda d:score(mix,stem,0,end,d,16)[0])
    hits=[]
    for start in range(0,len(mix)-WINDOW+1,WINDOW):
        corr,gain,rms=score(mix,stem,start,start+WINDOW,lag)
        if corr>=0.25 and gain>=0.025 and rms>=0.002:
            hits.append(round(start/RATE,2))
    return hits,lag/RATE


def stem_evidence(mix, stem):
    # Discover offsets on first half of disjoint two-second windows, then
    # independently validate the second half. A quiet or missing stem never
    # constitutes proof of absence. Require a common offset across windows.
    block=2*RATE
    candidates={}
    for start in range(0,min(len(mix),len(stem))-block+1,block):
        end=start+RATE
        lag=max(range(-MAX_LAG,MAX_LAG+1),key=lambda d:score(mix,stem,start,end,d,16)[0])
        c,g,r=score(mix,stem,start,end,lag)
        c2,g2,r2=score(mix,stem,end,end+RATE,lag)
        if min(c,c2)>=0.20 and min(g,g2)>=0.025 and min(r,r2)>=0.002:
            candidates.setdefault(lag,[]).append(start)
    if not candidates:
        return {"proven":False,"windows":[],"lag_samples":0}
    lag=max(candidates,key=lambda d:sum(len(v) for k,v in candidates.items() if abs(k-d)<=2))
    windows=[]
    for start in range(0,min(len(mix),len(stem))-block+1,block):
        c,g,r=score(mix,stem,start,start+RATE,lag)
        c2,g2,r2=score(mix,stem,start+RATE,start+block,lag)
        if min(c,c2)>=0.20 and min(g,g2)>=0.025 and min(r,r2)>=0.002:
            windows.append({"seconds":start/RATE,"gain":g,"validation_correlation":c2})
    return {"proven":len(windows)>=2,"windows":windows,"lag_samples":lag}

def residual_after_voice(mix,voice,evidence):
    # Only subtract gain learned on the discovery half; never fit on the
    # validation half. Unverified windows are left untouched.
    out=array("f",mix)
    if not evidence["proven"]: return out
    lag=evidence["lag_samples"]
    for w in evidence["windows"]:
        start=int(w["seconds"]*RATE)+RATE
        for i in range(max(start,lag,0),min(start+RATE,len(out),len(voice)+lag)):
            out[i]-=w["gain"]*voice[i-lag]
    return out

def source_separation_synthetic():
    rng=random.Random(13096)
    music=[rng.gauss(0,.10) for _ in range(RATE*12)]
    voice=[rng.gauss(0,.12) for _ in range(RATE*12)]
    other=[rng.gauss(0,.10) for _ in range(RATE*12)]
    lag=19
    mix=[.9*voice[i]+(.35*music[i-lag] if i>=lag else 0) for i in range(len(music))]
    v=stem_evidence(mix,voice)
    assert v["proven"] and v["lag_samples"]==0
    assert stem_evidence(residual_after_voice(mix,voice,v),music)["proven"]
    assert not stem_evidence(mix,other)["proven"]
    assert not stem_evidence([0.0]*len(mix),voice)["proven"]
    # One matching two-second excerpt is not sufficient.
    assert not stem_evidence(voice[:2*RATE]+other[2*RATE:],voice)["proven"]
    print("ISSUE3096_SOURCE_SEPARATION=PASS")



import os,re,tempfile,uuid
from datetime import datetime,timezone
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
OID="rec5Uan8VDPoYosN5"
CID="recKTD3ZnQpNxxvgH"
PROFILE="recpNlNn6U6eq0M9r"
OLD_FILE="1aot32dcUKhOXRLXRfbPGkfV32nDLVlbX"
OLD_SHA="251f1f52afcfccdcb53327c5384b72ba7ae387619258ab99933e7c8113e6eea8"
OLD_VOICE="1vRS5O23HgdfrJZqCC8vDMlUwBxJUL_Hn"
OLD_VOICE_SHA="1cfef6053d832969415fe99c9add242e4516553ff7c0262a3a5387813ed202e5"
MUSIC_ID="recu1x77Gy50AlYLI"
MUSIC_FILE="1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2"
MUSIC_SHA="ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8"
APPROVAL="c926cf36-e993-42c9-816c-b0366265641f"
HOLD="Studio exact source authority locked before R2; visuals may not be replaced or reordered."
TEXT="Explore Miami from the Metromover. Look out for the downtown skyline as the elevated trains move from station to station. Save this for your next Miami adventure and enjoy a different view of the city."
TITLE="Miami Metromover: A 30-Second Guide"
VOICE="hv8WzBOrsvuSUeIQGOCM"
FOLDER="1ALUUhkPPgC1LNLAfLfFmLF_Il0nXkbmt"
KEY="Studio_3466_Metromover_Render_v1"
NAME="REVIEW_ONLY_11307_Metromover_30s_corrected_v1"
SCENES=[
 ("recz9142WxC5qA5pi","1pqXXgO5S1pozj1ffACqfJbOJdnS04RYQ",0,86),
 ("recrcih1PuLImLHr2","1nG8w5u5G-x0i3lHvxx8MWq-6qwwAcTbe.jpg".removesuffix(".jpg"),86,97),
 ("recxaJwmf1psfKSYy","1CKaWsror-Etgm3UvGgjiJ4xQ0bnKEYDe",183,84),
 ("rectS4r7n24u4Vz7T","1ZrQ-uvlXKg6dWx84j9KEpJYtaafyQiTy",267,97),
 ("recHi77HuixtLIYCs","1Ojj9sdYsEFFAMcSmqU60lu2ONbjT0417",364,85),
 ("recBOMT5QwhVc7OgU","10rMP14qiYBchz4HqNr9bs-PxVLllariS",449,96),
 ("reccqlSsdFW4k5rc3","1CYHvul5gwUr8UzUjSTlweVwBaDdczsNj",545,86),
 ("recrod8Yah8rhDDdF","1M847skUYddHF6ckcWmskAxnc608Q-8UP",631,85),
 ("recTOcMAH5ucqbZ8M","19FbkcuscI2eCtm4w8t7jh6HuXD_pFqry",716,96),
 ("recJj7SlRQEWhMuLg","1BiSbCrQvq-PgFpzvKP5rKoZd3gosFmlz",812,88),
]
def require(ok,reason):
    if not ok: raise ValueError(reason)
def read(table,params):
    import requests
    r=requests.get(PROJECT+"/rest/v1/"+table,params=params,headers={"apikey":os.environ["SUPABASE_SERVICE_ROLE_KEY"],"Authorization":"Bearer "+os.environ["SUPABASE_SERVICE_ROLE_KEY"]},timeout=20)
    require(r.ok,"canonical_read_failed")
    a=r.json();require(len(a)==1,"canonical_identity_not_unique")
    return a[0]
def drive_id(url):
    m=re.fullmatch(r"https://drive\.google\.com/file/d/([A-Za-z0-9_-]+)/view",url or "")
    require(m is not None,"final_drive_identity_invalid")
    return m.group(1)
def bounded_cdn(url,limit,mime_prefix):
    import requests
    require(re.fullmatch(r"https://media\.chicagoshining\.com/studio/previews/[A-Za-z0-9_./-]+",url) is not None,"cdn_identity_invalid")
    with requests.get(url,stream=True,allow_redirects=False,timeout=(10,40)) as res:
        require(res.status_code==200 and res.headers.get("Content-Type","").startswith(mime_prefix),"cdn_media_unavailable")
        data=bytearray()
        for chunk in res.iter_content(65536):
            data.extend(chunk)
            require(len(data)<=limit,"cdn_media_too_large")
        require(bool(data),"cdn_media_unavailable")
        return bytes(data)

def narration_source(client,url):
    m=re.fullmatch(r"https://drive\.google\.com/uc\?id=([A-Za-z0-9_-]+)&export=download",url)
    if m:
        data,mime=client.download_file(m.group(1))
        require(str(mime).startswith("audio/") and 0<len(data)<=40*1024*1024,"voice_source_invalid")
        return data
    return bounded_cdn(url,40*1024*1024,"audio/")



def digest(data):return hashlib.sha256(data).hexdigest()
def now():return datetime.now(timezone.utc).isoformat()
def params():return {"airtable_record_id":"eq."+OID,"select":"*","limit":2}
def timestamp(value):
    try:return datetime.fromisoformat(value.replace("Z","+00:00"))
    except (AttributeError,TypeError,ValueError):return None
def source_tuple(c):
    return (c.get("mediaAssetRecordId"),c.get("googleDriveFileId"),c.get("startFrame"),c.get("durationFrames"))
def gate(o):
    e=o.get("error_messages") or {};a=e.get("SM_Factory_Supabase_Approval_Receipt") or {};p=e.get("Studio_3466_Creative_Source_Attribution_v1") or {}
    expected=datetime(2026,12,12,8,31,tzinfo=timezone.utc)
    require(o.get("airtable_record_id")==OID and o.get("output_number")==11307 and o.get("content_item_airtable_id")==CID and o.get("platform")=="TikTok" and o.get("platform_output_type")=="TikTok Video" and o.get("output_status")=="Approved for Publishing" and o.get("review_status")=="Approved" and o.get("publish_hold_reason")==HOLD and o.get("final_file_url")=="https://drive.google.com/file/d/"+OLD_FILE+"/view" and o.get("render_total_frames")==900 and o.get("output_title")==TITLE and o.get("selected_clip_count")==10 and timestamp(o.get("scheduled_post_date"))==expected and timestamp(o.get("studio_scheduled_at"))==expected and expected>datetime.now(timezone.utc) and not any(o.get(k) for k in ("published_at","platform_post_url","platform_publish_response","tiktok_draft_status")) and not any(e.get(k) for k in ("TikTok_Draft_Publish_ID","TikTok_Draft_Delivered_At","Publish_Started_At","Last_Publish_Attempt_At","Publish_Locked_At","Publish_Locked_By")) and a.get("request_id")==APPROVAL and a.get("actor_provenance")=="authenticated_factory_submission" and a.get("profile_record_id")==PROFILE and p.get("original_final_sha256")==OLD_SHA and p.get("corrected_narration_text")==TEXT and p.get("corrected_overlay_text")==TITLE and p.get("render_repair_required") is True and p.get("publishing_authorized") is False,"exact_revision_changed")
    require([source_tuple(c) for c in o.get("render_clip_list",[])]==SCENES,"rendered_order_changed")
    selected=(o.get("selected_assets") or {}).get("selected_clips") or []
    require([(c.get("media_asset_record_id"),c.get("google_drive_file_id")) for c in selected]==[(r,d) for r,d,_,_ in SCENES],"selected_order_changed")
    return e
def canonical_profile(o):
    parent=read("content_items",{"airtable_record_id":"eq."+CID,"select":"airtable_record_id,content_profile_id,extras","limit":2})
    require(parent["extras"].get("Voiceover_URL")=="https://drive.google.com/uc?id="+OLD_VOICE+"&export=download","original_narration_changed")
    profile=read("content_profiles",{"id":"eq."+parent["content_profile_id"],"select":"id,airtable_record_id,platform_setup","limit":2})
    require(profile["airtable_record_id"]==PROFILE and profile["platform_setup"].get("Default_Narration_Voice_ID")==VOICE,"canonical_voice_changed")
def absent_claim():
    import requests
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    r=requests.get(PROJECT+"/rest/v1/tiktok_handoff_claims",params={"output_record_id":"eq."+OID,"select":"output_record_id","limit":1},headers={"apikey":key,"Authorization":"Bearer "+key},timeout=20)
    require(r.ok and r.json()==[],"handoff_claim_exists")
def update_receipt(o,receipt):
    import requests
    e=gate(o);absent_claim();canonical_profile(o)
    require(read("platform_outputs",params())==o,"revision_concurrently_changed")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    payload={"error_messages":{**e,KEY:receipt},"updated_at":now()}
    r=requests.patch(PROJECT+"/rest/v1/platform_outputs",params={"airtable_record_id":"eq."+OID,"updated_at":"eq."+o["updated_at"],"publish_hold_reason":"eq."+HOLD,"select":"*"},headers={"apikey":key,"Authorization":"Bearer "+key,"Prefer":"return=representation"},json=payload,timeout=20)
    require(r.ok and len(r.json())==1,"receipt_cas_failed")
    after=r.json()[0]
    require(after.get("error_messages")==payload["error_messages"] and {k:v for k,v in after.items() if k not in ("error_messages","updated_at")}=={k:v for k,v in o.items() if k not in ("error_messages","updated_at")},"receipt_unexpected_mutation")
    require(read("platform_outputs",params())==after,"receipt_readback_failed")
    gate(after);return after
def private(client,file_id):
    perms=client.list_file_permissions(file_id)
    require(bool(perms) and all(x.get("type")=="user" and x.get("role") in ("owner","writer","reader","commenter") for x in perms),"review_storage_not_private")
def upload_exact(client,name,path,mime):
    require(not client.list_files(query=f"'{FOLDER}' in parents and name = '{name}' and trashed = false",page_size=10),"existing_candidate_requires_reconciliation")
    data=path.read_bytes()
    require(0<len(data)<=20_000_000,"candidate_size_unbounded")
    item=client.upload_file(FOLDER,name,data,mime)
    fid=item["id"]
    private(client,fid)
    stored,typ=client.download_file(fid)
    require(stored==data and str(typ).startswith(mime.split("/")[0]+"/"),"candidate_readback_failed")
    return {"file_id":fid,"sha256":digest(data),"bytes":len(data)}
def ffprobe(path):
    return json.loads(subprocess.check_output(["ffprobe","-v","error","-count_frames","-show_streams","-show_format","-of","json",str(path)],timeout=90))
def ffmpeg(args,timeout=180):
    p=subprocess.run(["ffmpeg","-v","error","-nostdin","-y"]+args,capture_output=True,timeout=timeout)
    require(p.returncode==0,"media_encode_failed")
def render_visuals(client,o,td):
    from PIL import Image,ImageOps,ImageDraw,ImageFont
    fontdir=Path(os.environ.get("WINDIR","C:/Windows"))/"Fonts"
    fontpath=fontdir/"arialbd.ttf"
    require(fontpath.is_file(),"brand_font_missing")
    large=ImageFont.truetype(str(fontpath),74);small=ImageFont.truetype(str(fontpath),45)
    info=[];segments=[]
    for i,(rid,fid,start,frames) in enumerate(SCENES):
        c=o["render_clip_list"][i]
        a=read("media_assets",{"airtable_record_id":"eq."+rid,"select":"airtable_record_id,asset_name,active,do_not_use,asset_status,metadata","limit":2})
        require(a["active"] is True and a["do_not_use"] is False and a["asset_status"]=="Available" and a["metadata"].get("rights_status")=="Owned" and a["metadata"].get("content_profile_airtable_id")==PROFILE,"visual_rights_changed")
        require(c["src"].endswith("-9x16-"+fid+".jpg"),"variant_url_changed")
        data,mime=client.download_file(fid)
        require(str(mime).startswith("image/") and 0<len(data)<=30_000_000,"visual_source_invalid")
        require(bounded_cdn(c["src"],30_000_000,"image/")==data,"variant_byte_identity_changed")
        raw=Path(td)/f"source-{i:02d}.jpg";raw.write_bytes(data)
        with Image.open(raw) as im:
            im.load();require(im.width/im.height>.55 and im.width/im.height<.58,"variant_not_vertical")
            frame=ImageOps.fit(im.convert("RGB"),(1080,1920),method=Image.Resampling.LANCZOS)
        d=ImageDraw.Draw(frame,"RGBA")
        # New review render retains exact ordered source crops and frame timing.
        # Do not copy the original burned-in 60-second title into new frames.
        d.rounded_rectangle((64,125,492,203),radius=18,fill=(0,0,0,155))
        d.text((88,139),"MiamiShining",font=small,fill=(255,255,255,255))
        if i==0:
            d.rounded_rectangle((64,1230,1016,1490),radius=24,fill=(0,0,0,190))
            d.text((98,1268),"Miami Metromover",font=large,fill=(255,255,255,255))
            d.text((98,1370),"A 30-Second Guide",font=large,fill=(255,255,255,255))
        still=Path(td)/f"frame-{i:02d}.png";frame.save(still)
        part=Path(td)/f"part-{i:02d}.mp4"
        ffmpeg(["-loop","1","-framerate","30","-i",str(still),"-frames:v",str(frames),"-an","-c:v","libx264","-preset","fast","-crf","19","-pix_fmt","yuv420p","-r","30",str(part)],90)
        stream=ffprobe(part)["streams"][0]
        require(int(stream["nb_read_frames"])==frames,"segment_frames_changed")
        segments.append(part.name)
        info.append({"asset_id":rid,"variant_drive_id":fid,"source_sha256":digest(data),"start_frame":start,"frames":frames})
    listing=Path(td)/"parts.txt";listing.write_text("".join("file '"+part+"'\n" for part in segments),encoding="utf-8")
    visual=Path(td)/"visual.mp4"
    ffmpeg(["-f","concat","-safe","1","-i",str(listing),"-c","copy","-an",str(visual)],120)
    stream=ffprobe(visual)["streams"][0]
    require(int(stream["nb_read_frames"])==900 and stream["width"]==1080 and stream["height"]==1920,"visual_timeline_failed")
    return visual,info
def main():
    import requests
    from dotenv import load_dotenv
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from integrations.google_drive import GoogleDriveClient
    from p2.elevenlabs_client import synthesize_voiceover_by_id
    from p2.normalizer_client import normalize_voiceover
    def health():
        require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
        h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
        require(h.get("ok") is True and h.get("studio_write_source")=="supabase","canonical_runner_unavailable")
    health()
    with resource_slot("recovery_media_stage",key="issue3466-metromover-private-corrected-render",limit=1,wait_seconds=0):
        o=read("platform_outputs",params());e=gate(o);canonical_profile(o);absent_claim()
        require(KEY not in e,"existing_generation_claim_no_repeat")
        client=GoogleDriveClient();private(client,FOLDER)
        require(not client.list_files(query=f"'{FOLDER}' in parents and name contains '{NAME}' and trashed = false",page_size=10),"existing_review_candidate_no_repeat")
        with tempfile.TemporaryDirectory() as td:
            final,mime=client.download_file(OLD_FILE)
            require(str(mime).startswith("video/") and digest(final)==OLD_SHA,"old_final_changed")
            oldvoice,mime=client.download_file(OLD_VOICE)
            require(str(mime).startswith("audio/") and digest(oldvoice)==OLD_VOICE_SHA,"old_voice_changed")
            music=read("media_assets",{"airtable_record_id":"eq."+MUSIC_ID,"select":"airtable_record_id,active,do_not_use,google_drive_file_id,metadata","limit":2})
            require(music["active"] is True and music["do_not_use"] is False and music["google_drive_file_id"]==MUSIC_FILE and music["metadata"].get("rights_status")=="Owned" and music["metadata"].get("music_duration_probe_v1",{}).get("sha256")==MUSIC_SHA,"music_authority_changed")
            music_bytes,mime=client.download_file(MUSIC_FILE)
            require(str(mime).startswith("audio/") and digest(music_bytes)==MUSIC_SHA,"music_source_changed")
            mp=Path(td)/"music.mp3";mp.write_bytes(music_bytes)
            oldvp=Path(td)/"oldvoice.mp3";oldvp.write_bytes(oldvoice)
            visual,manifest=render_visuals(client,o,td)
            health();require(read("platform_outputs",params())==o,"revision_changed_before_claim")
            receipt={"version":"3466-metromover-private-corrected-render-v1","state":"claimed","claim_token":str(uuid.uuid4()),"original_final_sha256":OLD_SHA,"voice_id":VOICE,"text":TEXT,"title":TITLE,"source_manifest":manifest,"publishing_authorized":False,"approval_changed":False,"schedule_changed":False,"hold_changed":False,"claimed_at":now()}
            o=update_receipt(o,receipt)
            # One durable pre-call claim. Failure, ambiguity or rerun never repeats TTS.
            def provider_callback(info):
                nonlocal o,receipt
                require(info.get("provider")=="elevenlabs" and info.get("requested_voice_id")==VOICE and re.fullmatch(r"[a-f0-9]{64}",str(info.get("audio_sha256") or "")),"provider_receipt_invalid")
                receipt={**receipt,"state":"provider_received","provider":info,"provider_received_at":now()}
                o=update_receipt(o,receipt)
            health();require(read("platform_outputs",params())==o,"claim_changed")
            raw=synthesize_voiceover_by_id(TEXT,voice_id=VOICE,on_provider_receipt=provider_callback)
            require(receipt["state"]=="provider_received" and digest(raw)==receipt["provider"]["audio_sha256"],"provider_receipt_not_durable")
            _,norm_audio=normalize_voiceover(raw,filename=NAME+".mp3")
            vp=Path(td)/"voice.mp3";vp.write_bytes(norm_audio)
            voice=pcm(vp);secs=len(voice)/RATE
            require(4<=secs<=26,"narration_duration_invalid")
            # Reuse the exact recorded music at 0s. Duck under narration and
            # maintain the original 0.6 background level afterwards.
            candidate=Path(td)/"corrected.mp4"
            mix=f"[1:a]aresample=48000,volume='if(lt(t,{secs+0.5}),0.20,0.60)':eval=frame,atrim=duration=30[m];[2:a]aresample=48000,apad=whole_dur=30,atrim=duration=30[v];[m][v]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.85:latency=1[a]"
            ffmpeg(["-i",str(visual),"-i",str(mp),"-i",str(vp),"-filter_complex",mix,"-map","0:v:0","-map","[a]","-c:v","copy","-c:a","aac","-b:a","192k","-ar","48000","-t","30","-movflags","+faststart",str(candidate)],180)
            probe=ffprobe(candidate);vs=next(s for s in probe["streams"] if s["codec_type"]=="video");aus=next(s for s in probe["streams"] if s["codec_type"]=="audio")
            require(vs["codec_name"]=="h264" and aus["codec_name"]=="aac" and vs["width"]==1080 and vs["height"]==1920 and int(vs["nb_read_frames"])==900 and abs(float(probe["format"]["duration"])-30)<.1,"corrected_media_contract_failed")
            decoded=pcm(candidate);ve=stem_evidence(decoded,voice);me=stem_evidence(decoded,pcm(mp));old=stem_evidence(decoded,pcm(oldvp))
            require(ve["proven"] and me["proven"] and not old["proven"],"new_audio_source_proof_failed")
            # Store only verified private review artifacts, never alter the
            # canonical approved final, source clips, dates or publishing state.
            health();require(read("platform_outputs",params())==o,"revision_changed_before_review_upload")
            receipt={**receipt,"state":"render_verified","candidate_sha256":digest(candidate.read_bytes()),"voice_sha256":digest(norm_audio),"duration_seconds":30,"frames":900,"width":1080,"height":1920,"music_source_sha256":MUSIC_SHA,"music_library_rights":"Owned","independent_music_license_verified":False,"new_voice_signal_proven":True,"old_voice_signal_proven":False,"music_signal_proven":True,"voice_seconds":secs,"visual_order_preserved":True,"creative_review_required":True}
            o=update_receipt(o,receipt)
            audio_receipt=upload_exact(client,NAME+".mp3",vp,"audio/mpeg")
            receipt={**receipt,"state":"audio_staged","audio":audio_receipt};o=update_receipt(o,receipt)
            video_receipt=upload_exact(client,NAME+".mp4",candidate,"video/mp4")
            receipt={**receipt,"state":"private_review_ready","video":video_receipt,"verified_at":now()};o=update_receipt(o,receipt)
            print("ISSUE3466_METROMOVER_PRIVATE_RENDER="+json.dumps({"output":11307,"state":receipt["state"],"video":video_receipt,"audio":audio_receipt,"frames":900,"seconds":30,"width":1080,"height":1920,"voice_seconds":secs,"new_narration_signal_verified":True,"old_narration_signal_detected":False,"music_signal_verified":True,"ordered_source_count":len(manifest),"voice_id":VOICE,"publishing_authorized":False,"approval_changed":False,"schedule_changed":False,"hold_changed":False},ensure_ascii=True),flush=True)
if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]:
        source_separation_synthetic()
        assert len(SCENES)==10 and len(set(x[0] for x in SCENES))==10
        assert all(x[2]==sum(y[3] for y in SCENES[:i]) for i,x in enumerate(SCENES))
        assert sum(x[3] for x in SCENES)==900 and "60 seconds" not in TEXT
        try:gate({})
        except ValueError:pass
        else:raise AssertionError("unscoped gate accepted")
        print("ISSUE3466_METROMOVER_STATIC_PASS")
    else:main()
