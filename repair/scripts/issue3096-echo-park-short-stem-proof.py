"""#3096 exact original Echo Park shared master short narration proof, read-only.
Preserve historical voice identity; current default only governs new renders.
Four exact approved siblings; no holds, schedules, media or provider writes."""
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

def short_voice_evidence(mix,stem):
    # A 3s Story narration cannot meet two disjoint 2s windows.
    # Discover a common offset on one second; verify two disjoint 1s windows
    # with stronger independent correlation and positive gain.
    if min(len(mix),len(stem))<3*RATE: return {"proven":False,"windows":[],"lag_samples":0}
    lag=max(range(-MAX_LAG,MAX_LAG+1),key=lambda d:score(mix,stem,0,RATE,d,12)[0])
    windows=[]
    for start in (RATE,2*RATE):
        c,g,r=score(mix,stem,start,start+RATE,lag)
        if c>=0.35 and g>=0.04 and r>=0.003:
            windows.append({"seconds":start/RATE,"gain":g,"validation_correlation":c})
    c,g,r=score(mix,stem,0,RATE,lag)
    return {"proven":len(windows)==2 and c>=0.35 and g>=0.04 and r>=0.003,"windows":windows,"lag_samples":lag}

def short_voice_joint_evidence(mix,voice,music,music_ev):
    # Positive independent matching only. Music alignment is learned from
    # non-narrated windows by the existing music probe. Fit voice/music on
    # disjoint discovery samples and validate held-out contiguous half-second
    # windows. No gain or lag optimization on validation samples.
    if not music_ev["proven"] or len(voice)<3*RATE:
        return {"proven":False,"windows":[],"lag_samples":0}
    mlag=music_ev["lag_samples"]
    step=RATE//2
    # Search bounded delay with the first 1.5 s of voice, leaving later
    # speech entirely independent. Common render delay is often 42 ms.
    def fit(lag):
        lo=max(0,lag,mlag);hi=min(len(mix),len(voice)+lag,len(music)+mlag,lag+3*step)
        xx=zz=xz=xy=zy=yy=0.; n=0
        for i in range(lo,hi,8):
            x=voice[i-lag]; z=music[i-mlag]; y=mix[i]
            xx+=x*x;zz+=z*z;xz+=x*z;xy+=x*y;zy+=z*y;yy+=y*y;n+=1
        d=xx*zz-xz*xz
        if n<200 or d<=1e-9 or yy<=1e-9: return -1.,0.,0.
        a=(xy*zz-zy*xz)/d;b=(zy*xx-xy*xz)/d
        if a<.04 or b<0: return -1.,0.,0.
        return (a*xy+b*zy)/yy,a,b
    lo=max(-MAX_LAG,mlag-RATE//4);hi=min(RATE,mlag+RATE//2)
    lag=max(range(lo,hi+1),key=lambda l:fit(l)[0])
    fit_score,a,b=fit(lag)
    if fit_score<.20: return {"proven":False,"windows":[],"lag_samples":lag}
    windows=[]
    for offset in range(3*step,len(voice)-step+1,step):
        i0=max(0,offset+lag,mlag);i1=min(offset+lag+step,len(mix),len(music)+mlag,len(voice)+lag)
        if i1-i0<step: continue
        # Fixed discovery gains; no adaptive fit on held-out window.
        x=[voice[i-lag] for i in range(i0,i1)]
        y=[mix[i]-b*music[i-mlag] for i in range(i0,i1)]
        # The general score() requires a full second; this explicitly
        # bounded half-second held-out test uses the same centered metric.
        n=len(x)
        mx=sum(x)/n;my=sum(y)/n
        xx=sum((v-mx)**2 for v in x); yy=sum((v-my)**2 for v in y)
        xy=sum((u-mx)*(v-my) for u,v in zip(x,y))
        if min(xx,yy)<=1e-12: continue
        c=xy/math.sqrt(xx*yy);g=xy/xx;r=abs(g)*math.sqrt(xx/n)
        if c>=.45 and g>=.04 and r>=.002 and .25*a<=g<=4*a:
            windows.append({"seconds":offset/RATE,"gain":g,"validation_correlation":c})
    return {"proven":len(windows)>=2,"windows":windows,"lag_samples":lag,"discovery_voice_gain":a,"discovery_music_gain":b,"discovery_fit":fit_score}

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
    assert short_voice_evidence(mix[:3*RATE],voice[:3*RATE])["proven"]
    assert not short_voice_evidence(mix[:3*RATE],other[:3*RATE])["proven"]
    # Independent synthetic music alignment: a known, verified music lag.
    m={"proven":True,"lag_samples":lag}
    assert short_voice_joint_evidence(mix,voice[:3*RATE],music,m)["proven"]
    assert not short_voice_joint_evidence(mix,other[:3*RATE],music,m)["proven"]
    assert not short_voice_joint_evidence(mix,music[:3*RATE],music,m)["proven"]
    print("ISSUE3096_SOURCE_SEPARATION=PASS")

def synthetic():
    rng=random.Random(3096)
    music=[rng.gauss(0,0.1) for _ in range(RATE*12)]
    noise=[rng.gauss(0,0.03) for _ in music]
    lag=31
    mixed=[noise[i]+(0.4*music[i-lag] if i>=lag else 0) for i in range(len(music))]
    hits,observed=music_windows(mixed,music)
    assert len(hits)>=2 and abs(observed-lag/RATE)<1/RATE
    assert len(music_windows(noise,music)[0])<2
    assert len(music_windows([0.0]*len(music),music)[0])==0
    print("ISSUE3096_STDLIB_MUSIC_ATTRIBUTION=PASS")
    source_separation_synthetic()

import os, re, tempfile
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
ROWS=json.loads("[{\"n\":11254,\"rid\":\"rec6Pg44RA2TwOnBW\",\"scheduled_post_date\":\"2026-12-02 16:30:00+00\",\"final\":\"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4\",\"frames\":900,\"asset\":\"receQJXFhy6T5Q2XT\",\"voice\":\"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"5dd2e5f2-c2cd-46a5-9958-584177b13bfe\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"expected_sha\":\"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029\",\"content\":\"recnsuB2LUYKwygWI\",\"voice_sha\":\"ccf101af778bd541d569a96738ba7c7c072eaf20739f41ae170d9d3c9c91e0cb\",\"music_sha\":\"23cbddf6e7f04ec7f9308c55830314507cec1ea077123bca0887741b01433931\"},{\"n\":11255,\"rid\":\"recabAE8rU96FLUO2\",\"scheduled_post_date\":\"2026-12-03 11:31:00+00\",\"final\":\"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4\",\"frames\":900,\"asset\":\"receQJXFhy6T5Q2XT\",\"voice\":\"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"5dd2e5f2-c2cd-46a5-9958-584177b13bfe\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"expected_sha\":\"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029\",\"content\":\"recnsuB2LUYKwygWI\",\"voice_sha\":\"ccf101af778bd541d569a96738ba7c7c072eaf20739f41ae170d9d3c9c91e0cb\",\"music_sha\":\"23cbddf6e7f04ec7f9308c55830314507cec1ea077123bca0887741b01433931\"},{\"n\":11256,\"rid\":\"rec6VUskSZmVWAFuY\",\"scheduled_post_date\":\"2026-11-28 06:15:00+00\",\"final\":\"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4\",\"frames\":900,\"asset\":\"receQJXFhy6T5Q2XT\",\"voice\":\"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"5dd2e5f2-c2cd-46a5-9958-584177b13bfe\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"expected_sha\":\"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029\",\"content\":\"recnsuB2LUYKwygWI\",\"voice_sha\":\"ccf101af778bd541d569a96738ba7c7c072eaf20739f41ae170d9d3c9c91e0cb\",\"music_sha\":\"23cbddf6e7f04ec7f9308c55830314507cec1ea077123bca0887741b01433931\"},{\"n\":11257,\"rid\":\"recJiX2AgCktHQi94\",\"scheduled_post_date\":\"2026-12-13 06:06:00+00\",\"final\":\"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4\",\"frames\":900,\"asset\":\"receQJXFhy6T5Q2XT\",\"voice\":\"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"5dd2e5f2-c2cd-46a5-9958-584177b13bfe\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"expected_sha\":\"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029\",\"content\":\"recnsuB2LUYKwygWI\",\"voice_sha\":\"ccf101af778bd541d569a96738ba7c7c072eaf20739f41ae170d9d3c9c91e0cb\",\"music_sha\":\"23cbddf6e7f04ec7f9308c55830314507cec1ea077123bca0887741b01433931\"}]")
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

def main():
    import requests
    from dotenv import load_dotenv
    synthetic()
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    if not os.getenv("PORT","").strip(): os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from integrations.google_drive import GoogleDriveClient
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")=="supabase","canonical_runner_unavailable")
    outputs=[]; cache={}
    with resource_slot("recovery_media_stage",key="issue3096-echo-park-short-stem-proof",limit=1,wait_seconds=0):
        client=GoogleDriveClient()
        with tempfile.TemporaryDirectory() as td:
            for x in ROWS:
                r={"output":x["n"],"verified":False}
                try:
                    require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                    params={"output_number":"eq."+str(x["n"]),"limit":2,"select":"*"}
                    o=read("platform_outputs",params); f=o["error_messages"]
                    require(o["airtable_record_id"]==x["rid"] and o["final_file_url"]==x["final"] and o["studio_preview_url"]==x["preview"] and o["render_total_frames"]==x["frames"] and f.get("Selected_Music_Media_Asset_ID")==x["asset"] and f.get("SM_Factory_Supabase_Approval_Receipt",{}).get("request_id")==x["approval"] and o["output_status"]=="Approved for Publishing" and o["review_status"]=="Approved" and not o["published_at"] and o["publish_hold_reason"]=="Music duration not verified; repair before rendering.","approved_revision_changed")
                    require(o["do_not_publish"] is False and o["auto_publish_enabled"] is True and o.get("publish_hold_released_at") and o.get("publish_hold_set_at") and o["publish_hold_released_at"]>o["publish_hold_set_at"],"release_state_changed")
                    require(o.get("content_item_airtable_id")==x["content"] and o["studio_effective_voiceover_mode"]=="Yes" and o["studio_effective_background_music_mode"]=="Yes","approved_revision_changed")
                    profile=read("content_profiles",{"id":"eq."+o["content_profile_id"],"select":"airtable_record_id,platform_setup","limit":2})
                    parent=read("content_items",{"id":"eq."+o["content_item_id"],"select":"airtable_record_id,extras","limit":2})
                    require(profile["airtable_record_id"]==x["profile"] and parent["airtable_record_id"]==x["content"] and profile["platform_setup"].get("Default_Narration_Voice_ID")==x["profile_voice"] and parent["extras"].get("Voice_ID")==x["parent_voice"] and parent["extras"].get("Voiceover_URL")==x["voice"],"profile_voice_changed")
                    require(float(f.get("Studio_Effective_Music_Start_Seconds",0))==0,"music_offset_changed")
                    a=read("media_assets",{"airtable_record_id":"eq."+x["asset"],"limit":2,"select":"*"})
                    m=a["metadata"];proof=m["music_duration_probe_v1"]
                    require(a["active"] is True and a["do_not_use"] is False and m["rights_status"] in ("Owned","Licensed","Public Domain") and proof["drive_file_id"]==a["google_drive_file_id"] and proof["sha256"]==x["music_sha"],"music_source_changed")
                    if x["asset"] not in cache:
                        data,mime=client.download_file(a["google_drive_file_id"])
                        require(str(mime).startswith("audio/") and len(data)==a["file_size_bytes"] and len(data)<=40*1024*1024 and hashlib.sha256(data).hexdigest()==proof["sha256"],"music_hash_changed")
                        p=Path(td)/(x["asset"]+".audio");p.write_bytes(data);cache[x["asset"]]=pcm(p);p.unlink()
                    data,mime=client.download_file(drive_id(x["final"]))
                    require(str(mime).startswith("video/") and 0<len(data)<=100*1024*1024,"final_bytes_invalid")
                    p=Path(td)/(str(x["n"])+".mp4");p.write_bytes(data)
                    r["final_sha256"]=hashlib.sha256(data).hexdigest()
                    require(r["final_sha256"]==x["expected_sha"],"encoded_receipt_hash_changed")
                    meta=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(p)],timeout=30))
                    v=[s for s in meta["streams"] if s["codec_type"]=="video"]; aud=[s for s in meta["streams"] if s["codec_type"]=="audio"]
                    require(len(v)==1 and len(aud)==1 and v[0]["width"]==1080 and v[0]["height"]==1920,"stream_count_invalid")
                    subprocess.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(p),"-map","0:v:0","-map","0:a:0","-f","null","-"],capture_output=True,check=True,timeout=120)
                    r["full_decode"]=True
                    r.update(frames=int(v[0]["nb_frames"]),seconds=float(v[0]["duration"]),width=v[0]["width"],height=v[0]["height"],music_source_sha256=proof["sha256"])
                    mix=pcm(p)
                    hits,lag=music_windows(mix,cache[x["asset"]])
                    r.update(music_windows=hits,lag_seconds=lag,music_signal_proven=len(hits)>=2,source_duration_seconds=proof["duration_seconds"],planned_duration_seconds=float(x["target_seconds"]),duration_matches_plan=abs(r["seconds"]-float(x["target_seconds"]))<0.1,frames_match_approved=r["frames"]==x["frames"],voiceover_not_verified=True)
                    # Independent pinned narration and preview evidence; preserve successful
                    # final/music results even if either auxiliary read is unavailable.
                    try:
                        require(f.get("Voiceover_URL")==x["voice"],"voice_identity_changed")
                        vd=narration_source(client,x["voice"])
                        require(hashlib.sha256(vd).hexdigest()==x["voice_sha"],"original_voice_bytes_changed")
                        vp=Path(td)/(str(x["n"])+".voice")
                        vp.write_bytes(vd)
                        voice=pcm(vp); vp.unlink()
                        ve=stem_evidence(mix,voice)
                        if not ve["proven"] and len(voice)<4*RATE:
                            ve=short_voice_evidence(mix,voice)
                            r["short_voice_method"]=True
                        direct=stem_evidence(mix,cache[x["asset"]])
                        if not ve["proven"] and len(voice)<8*RATE:
                            joint=short_voice_joint_evidence(mix,voice,cache[x["asset"]],direct)
                            r["short_voice_joint_evidence"]=joint
                            if joint["proven"]:
                                ve=joint
                                r["short_voice_method"]=True
                        residual=stem_evidence(residual_after_voice(mix,voice,ve),cache[x["asset"]]) if not r.get("short_voice_method") else direct
                        r.update(voiceover_not_verified=not ve["proven"],voiceover_signal_proven=ve["proven"],voiceover_sha256=hashlib.sha256(vd).hexdigest(),voiceover_decoded_seconds=len(voice)/RATE,voiceover_evidence=ve,music_direct_evidence=direct,music_voice_residual_evidence=residual,music_signal_proven=bool(r["music_signal_proven"] or direct["proven"] or residual["proven"]))
                    except Exception:
                        r["voiceover_probe_unavailable"]=True
                    try:
                        preview=bounded_cdn(x["preview"],100*1024*1024,"video/")
                        ph=hashlib.sha256(preview).hexdigest()
                        r.update(preview_sha256=ph,preview_byte_identical_to_final=ph==r["final_sha256"],publish_asset_url_present=bool(o.get("publish_asset_url")))
                    except Exception:
                        r["preview_probe_unavailable"]=True
                    require(read("platform_outputs",params)==o,"canonical_revision_changed")
                    require(read("content_profiles",{"id":"eq."+o["content_profile_id"],"select":"airtable_record_id,platform_setup","limit":2})==profile and read("content_items",{"id":"eq."+o["content_item_id"],"select":"airtable_record_id,extras","limit":2})==parent,"profile_voice_changed")
                    r["historical_parent_voice_preserved"]=True
                    r["current_profile_default_differs"]=x["parent_voice"]!=x["profile_voice"]
                    r["verified"]=True
                except Exception as e:
                    r["reason"]=str(e) if isinstance(e,ValueError) and str(e) in ("canonical_read_failed","canonical_identity_not_unique","approved_revision_changed","music_offset_changed","music_source_changed","music_hash_changed","final_bytes_invalid","final_drive_identity_invalid","stream_count_invalid","canonical_revision_changed","governor_unavailable","release_state_changed","profile_voice_changed","encoded_receipt_hash_changed") else "probe_unavailable"
                finally:
                    (Path(td)/(str(x["n"])+".mp4")).unlink(missing_ok=True)
                outputs.append(r)
    print("ISSUE3096_ECHO_PARK_STEM_PROBES="+json.dumps({"outcomes":outputs,"verified":sum(x["verified"] for x in outputs),"production_writes":0,"provider_writes":0,"release_authorized":False}),flush=True)
if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]: synthetic()
    else: main()
