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
ROWS=json.loads("[{\"n\":11226,\"rid\":\"recZVRMvmIYwTwKTd\",\"final\":\"https://drive.google.com/file/d/1InmrAT6e-ehpy4XfpyHZ390Wxsa8s7uL/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recZVRMvmIYwTwKTd/jobs/job-20261128210119-e1757c5c.mp4\",\"frames\":300,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec98yS7Pl7tAAqih/409cd89bc52e929c6dbd57d0f11d2acfa1673446ccb7ddc03c4d448e4ac7a9b6.mp3\",\"voice_seconds\":\"3.39\",\"target_seconds\":\"10\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"expected_sha\":\"9795af4ecb09f721e1a8a084ed02fdc69dd3472442364abdd40ed2593f3381f2\",\"content\":\"rec98yS7Pl7tAAqih\",\"scheduled_post_date\":\"2026-11-29 20:05:00+00\"},{\"n\":11196,\"rid\":\"recoheiAMq2vG48V3\",\"final\":\"https://drive.google.com/file/d/1Z-sC7OlYITKvN5GbgtPhxp0HalbL45c6/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recoheiAMq2vG48V3/jobs/job-20261128072256-46060c21.mp4\",\"frames\":300,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec9qS53G7HDoyCL5/0454c4863049a512c784d2964e74a587387baa5665a2753a1bb8f5b3c501c18d.mp3\",\"voice_seconds\":\"5.712\",\"target_seconds\":\"10\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"expected_sha\":\"79d8aed22cb8798ef26f4525e4c2ace8e23408d393663a0f0788b2e888e2a097\",\"content\":\"rec9qS53G7HDoyCL5\",\"scheduled_post_date\":\"2026-11-30 01:23:00+00\"},{\"n\":11227,\"rid\":\"recvUWDcO2Y2L0MK1\",\"final\":\"https://drive.google.com/file/d/1_isUbjPMfly1U7P0O-tjq4EaUYyqhYB8/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recvUWDcO2Y2L0MK1/jobs/job-20261128210247-9b14c788.mp4\",\"frames\":300,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec98yS7Pl7tAAqih/409cd89bc52e929c6dbd57d0f11d2acfa1673446ccb7ddc03c4d448e4ac7a9b6.mp3\",\"voice_seconds\":\"3.39\",\"target_seconds\":\"10\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"expected_sha\":\"9795af4ecb09f721e1a8a084ed02fdc69dd3472442364abdd40ed2593f3381f2\",\"content\":\"rec98yS7Pl7tAAqih\",\"scheduled_post_date\":\"2026-11-30 01:23:00+00\"},{\"n\":11245,\"rid\":\"recOPjbCs42mos3jo\",\"final\":\"https://drive.google.com/file/d/1eFM9NfI38cSGO3oSvCXAyytxu2GvYiB3/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recB7ja2FBtMDXaa8/jobs/job-20261125105904-6df97744.mp4\",\"frames\":900,\"asset\":\"receQJXFhy6T5Q2XT\",\"voice\":\"https://drive.google.com/uc?id=1lJvfy28OhRNkMCw19aDcRqsSm11_NPcZ&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"b1b82743-2e17-4a2a-88ea-b6ce8defcbd7\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"expected_sha\":\"5fbb244fb0be18f07998f6220d8e58c3dd67665e3c586b60b32e65518011fcc0\",\"content\":\"recX91Bo62trG2lJ6\",\"scheduled_post_date\":\"2026-12-04 09:31:00+00\"},{\"n\":11223,\"rid\":\"recXN5AI6V4kQ98Xo\",\"final\":\"https://drive.google.com/file/d/10CjYZYJq9Bt-g5a8vWZHY4NTF_nBEAIx/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recazCj6ItHH0TuOl/jobs/job-20261125100806-a45eaeb6.mp4\",\"frames\":900,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=1QSp09LHwV-n_y1gsnkIwBV5FS9qhFS3E&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"c1971367-6e3f-447f-b40f-f1f15602dea7\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"expected_sha\":\"eab6278805d58ed5fb6ac5e2e9cbeec538cdb8e91b92fee3432c18ddf2896d94\",\"content\":\"rec98yS7Pl7tAAqih\",\"scheduled_post_date\":\"2026-12-05 04:06:00+00\"},{\"n\":11224,\"rid\":\"recqHtw90LTcFhXfJ\",\"final\":\"https://drive.google.com/file/d/10CjYZYJq9Bt-g5a8vWZHY4NTF_nBEAIx/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recazCj6ItHH0TuOl/jobs/job-20261125100806-a45eaeb6.mp4\",\"frames\":900,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=1QSp09LHwV-n_y1gsnkIwBV5FS9qhFS3E&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"b1b82743-2e17-4a2a-88ea-b6ce8defcbd7\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"expected_sha\":\"eab6278805d58ed5fb6ac5e2e9cbeec538cdb8e91b92fee3432c18ddf2896d94\",\"content\":\"rec98yS7Pl7tAAqih\",\"scheduled_post_date\":\"2026-12-05 09:31:00+00\"},{\"n\":11197,\"rid\":\"reccgtEdV1EKo4Hlp\",\"final\":\"https://drive.google.com/file/d/1htvlyFDpZSuEPhndnfIC9nw07kTBMDd-/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/reccgtEdV1EKo4Hlp/jobs/job-20261125160253-44df52bb.mp4\",\"frames\":300,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec9qS53G7HDoyCL5/0454c4863049a512c784d2964e74a587387baa5665a2753a1bb8f5b3c501c18d.mp3\",\"voice_seconds\":\"5.712\",\"target_seconds\":\"10\",\"approval\":\"c1971367-6e3f-447f-b40f-f1f15602dea7\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"expected_sha\":\"79d8aed22cb8798ef26f4525e4c2ace8e23408d393663a0f0788b2e888e2a097\",\"content\":\"rec9qS53G7HDoyCL5\",\"scheduled_post_date\":\"2026-12-06 04:06:00+00\"},{\"n\":11331,\"rid\":\"reczznW0ZqbaSXcdS\",\"final\":\"https://drive.google.com/file/d/18qCwjjU339kov9AWvedJMNBBLqezMz51/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/reca0sGK6zAqbjB2z/jobs/job-20261125122628-5c24d16e.mp4\",\"frames\":900,\"asset\":\"recT49crfrhMVfZAQ\",\"voice\":\"https://drive.google.com/uc?id=1wt5gWpsnDxNiM9Ak31lrV0SjO7GaxKvZ&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"356b1f67-5345-49a7-a36e-a3a514f8e6be\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"expected_sha\":\"9796fec156cd398076659f98eec9461b0ad07a42dca20be2f1b9005e2e267b61\",\"content\":\"rec7Pz6dVvZpnDMjT\",\"scheduled_post_date\":\"2026-12-06 09:31:00+00\"},{\"n\":11332,\"rid\":\"recse6A8NtKbGvTKp\",\"final\":\"https://drive.google.com/file/d/18qCwjjU339kov9AWvedJMNBBLqezMz51/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/reca0sGK6zAqbjB2z/jobs/job-20261125122628-5c24d16e.mp4\",\"frames\":900,\"asset\":\"recT49crfrhMVfZAQ\",\"voice\":\"https://drive.google.com/uc?id=1wt5gWpsnDxNiM9Ak31lrV0SjO7GaxKvZ&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"356b1f67-5345-49a7-a36e-a3a514f8e6be\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"expected_sha\":\"9796fec156cd398076659f98eec9461b0ad07a42dca20be2f1b9005e2e267b61\",\"content\":\"rec7Pz6dVvZpnDMjT\",\"scheduled_post_date\":\"2026-12-07 04:06:00+00\"},{\"n\":11343,\"rid\":\"rec6ljYtGgeZntLIC\",\"final\":\"https://drive.google.com/file/d/1CwYiqkiTLOn6zH7Ic10G3RbZ9VfJHM5n/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recDg9Z5w2bVsViCg/jobs/job-20261125121415-05a4a754.mp4\",\"frames\":900,\"asset\":\"recT49crfrhMVfZAQ\",\"voice\":\"https://drive.google.com/uc?id=1W8qTMgRQ1J3atf1mTA5dNCN4g3QDWwDL&export=download\",\"voice_seconds\":\"15\",\"target_seconds\":\"30\",\"approval\":\"356b1f67-5345-49a7-a36e-a3a514f8e6be\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"expected_sha\":\"3a4f45265c4b797145d001bc9a3acda86527b2b4faab46b49e09df468c5ff013\",\"content\":\"recm83Z4R3CdpgQrI\",\"scheduled_post_date\":\"2026-12-07 09:31:00+00\"}]")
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
    with resource_slot("recovery_media_stage",key="issue3096-next-ten-short-story-stem-proof",limit=1,wait_seconds=0):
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
                    require(profile["airtable_record_id"]==x["profile"] and parent["airtable_record_id"]==x["content"] and profile["platform_setup"].get("Default_Narration_Voice_ID")==x["profile_voice"] and parent["extras"].get("Voice_ID")==x["parent_voice"] and x["parent_voice"]==x["profile_voice"],"profile_voice_changed")
                    require(float(f.get("Studio_Effective_Music_Start_Seconds",0))==0,"music_offset_changed")
                    a=read("media_assets",{"airtable_record_id":"eq."+x["asset"],"limit":2,"select":"*"})
                    m=a["metadata"];proof=m["music_duration_probe_v1"]
                    require(a["active"] is True and a["do_not_use"] is False and m["rights_status"] in ("Owned","Licensed","Public Domain") and proof["drive_file_id"]==a["google_drive_file_id"],"music_source_changed")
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
                    require(len(v)==1 and len(aud)==1,"stream_count_invalid")
                    r.update(frames=int(v[0]["nb_frames"]),seconds=float(v[0]["duration"]),width=v[0]["width"],height=v[0]["height"],music_source_sha256=proof["sha256"])
                    mix=pcm(p)
                    hits,lag=music_windows(mix,cache[x["asset"]])
                    r.update(music_windows=hits,lag_seconds=lag,music_signal_proven=len(hits)>=2,source_duration_seconds=proof["duration_seconds"],planned_duration_seconds=float(x["target_seconds"]),duration_matches_plan=abs(r["seconds"]-float(x["target_seconds"]))<0.1,frames_match_approved=r["frames"]==x["frames"],voiceover_not_verified=True)
                    # Independent pinned narration and preview evidence; preserve successful
                    # final/music results even if either auxiliary read is unavailable.
                    try:
                        require(f.get("Voiceover_URL")==x["voice"],"voice_identity_changed")
                        vd=narration_source(client,x["voice"])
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
                    r["parent_profile_voice_match"]=True
                    r["verified"]=True
                except Exception as e:
                    r["reason"]=str(e) if isinstance(e,ValueError) and str(e) in ("canonical_read_failed","canonical_identity_not_unique","approved_revision_changed","music_offset_changed","music_source_changed","music_hash_changed","final_bytes_invalid","final_drive_identity_invalid","stream_count_invalid","canonical_revision_changed","governor_unavailable","release_state_changed","profile_voice_changed","encoded_receipt_hash_changed") else "probe_unavailable"
                finally:
                    (Path(td)/(str(x["n"])+".mp4")).unlink(missing_ok=True)
                outputs.append(r)
    print("ISSUE3096_MUSIC_PROBES="+json.dumps({"outcomes":outputs,"verified":sum(x["verified"] for x in outputs),"production_writes":0,"provider_writes":0,"release_authorized":False}),flush=True)
if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]: synthetic()
    else: main()
