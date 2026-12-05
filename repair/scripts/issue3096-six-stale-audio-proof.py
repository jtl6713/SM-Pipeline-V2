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
ROWS=json.loads("[{\"n\":11201,\"rid\":\"recU8UApFqpBbWWED\",\"final\":\"https://drive.google.com/file/d/1bA9dHYtqv9Hk5KunnE7GgxRTEfU9JnOC/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recDq8zXGSpvm0GIH/jobs/job-20261125030923-716fed86.mp4\",\"frames\":900,\"voice\":\"https://drive.google.com/uc?id=1LhqIafwEgPVYcARCyNXq4Z-1NGENaNDw&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=16tmvjlenqczNiHZQidOi4yspLwZeXVLw\",\"asset\":\"recYjnGsspoRJue6C\",\"approval\":\"c0fb3276-7b4b-4490-8184-3bba5dede227\",\"approval_at\":\"2026-11-26T06:22:29.000Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"market\":\"Los Angeles\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"reccVyNLdmJJeI8hG\",\"planned_frames\":\"587\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261125030923-716fed86\",\"sha256\":\"add787a0a17ab0f99e32621b9b34fa547b20a9b1039c35be8290a11c905a42c4\",\"size_bytes\":3794974,\"contract\":{\"frames\":900,\"fps\":30,\"seconds\":30,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"97d563dcc42201a07467911ffa9e9c6e295d58b32ec25f1762d6c1043cb1490a\",\"music\":\"739270a7c71920d3b5e48fe54de88d4a85b7a254e9e75a7e36f5fbd843977be8\"}},\"encoded\":{\"duration_seconds\":30,\"encoded_frames\":900,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-0.7,\"mean_db\":-15.8},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/recDq8zXGSpvm0GIH/jobs/job-20261125030923-716fed86.mp4\",\"drive_file_id\":\"1bA9dHYtqv9Hk5KunnE7GgxRTEfU9JnOC\"},\"story\":null,\"output_status\":\"Approved for Publishing\",\"render_voice\":\"https://drive.google.com/uc?id=1LhqIafwEgPVYcARCyNXq4Z-1NGENaNDw&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=16tmvjlenqczNiHZQidOi4yspLwZeXVLw\",\"music_drive\":\"16tmvjlenqczNiHZQidOi4yspLwZeXVLw\",\"target_seconds\":30,\"platform\":\"YouTube\",\"expected_sha\":\"add787a0a17ab0f99e32621b9b34fa547b20a9b1039c35be8290a11c905a42c4\",\"expected_voice_url_sha\":\"97d563dcc42201a07467911ffa9e9c6e295d58b32ec25f1762d6c1043cb1490a\",\"expected_music_url_sha\":\"739270a7c71920d3b5e48fe54de88d4a85b7a254e9e75a7e36f5fbd843977be8\",\"known_creative_defect\":false},{\"n\":11210,\"rid\":\"recctOKeqA368twCE\",\"final\":\"https://drive.google.com/file/d/1SelSmNJ8wwDsuOdCoyY6w2hFnIIyYDCS/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec9LgdAyF0Ddu88i/jobs/job-20261125060421-40f949ff.mp4\",\"frames\":900,\"voice\":\"https://drive.google.com/uc?id=16phPq5L5mr527Ngst1yTIo9rNs3cel40&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"asset\":\"recu1x77Gy50AlYLI\",\"approval\":\"c0fb3276-7b4b-4490-8184-3bba5dede227\",\"approval_at\":\"2026-11-26T06:22:11.889Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"market\":\"Los Angeles\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"rec3fNJ6QgaL7EMBn\",\"planned_frames\":\"509\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261125060421-40f949ff\",\"sha256\":\"8d03a35f90e8fcd617a902d7c8a9a2b7ecdc366c8447fd751e33a08b393decfe\",\"size_bytes\":7271121,\"contract\":{\"frames\":900,\"fps\":30,\"seconds\":30,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"485c788093486a1d0e65113960b6d8a7c0ef296027abb81a77f5d9631fcfe5f7\",\"music\":\"f782b7cb74ef5be20c68ad15385379e32ed9067fb264c609e7d6868f94d0f106\"}},\"encoded\":{\"duration_seconds\":30,\"encoded_frames\":900,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-0.8,\"mean_db\":-17.2},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/rec9LgdAyF0Ddu88i/jobs/job-20261125060421-40f949ff.mp4\",\"drive_file_id\":\"1SelSmNJ8wwDsuOdCoyY6w2hFnIIyYDCS\"},\"story\":null,\"output_status\":\"Approved for Publishing\",\"render_voice\":\"https://drive.google.com/uc?id=16phPq5L5mr527Ngst1yTIo9rNs3cel40&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"music_drive\":\"1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"target_seconds\":30,\"platform\":\"Facebook\",\"expected_sha\":\"8d03a35f90e8fcd617a902d7c8a9a2b7ecdc366c8447fd751e33a08b393decfe\",\"expected_voice_url_sha\":\"485c788093486a1d0e65113960b6d8a7c0ef296027abb81a77f5d9631fcfe5f7\",\"expected_music_url_sha\":\"f782b7cb74ef5be20c68ad15385379e32ed9067fb264c609e7d6868f94d0f106\",\"known_creative_defect\":false},{\"n\":11212,\"rid\":\"rec6JL5TPIL7rhLCH\",\"final\":\"https://drive.google.com/file/d/1SelSmNJ8wwDsuOdCoyY6w2hFnIIyYDCS/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec9LgdAyF0Ddu88i/jobs/job-20261125060421-40f949ff.mp4\",\"frames\":900,\"voice\":\"https://drive.google.com/uc?id=16phPq5L5mr527Ngst1yTIo9rNs3cel40&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"asset\":\"recu1x77Gy50AlYLI\",\"approval\":\"5dd2e5f2-c2cd-46a5-9958-584177b13bfe\",\"approval_at\":\"2026-11-26T06:21:52.593Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"market\":\"Los Angeles\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"rec3fNJ6QgaL7EMBn\",\"planned_frames\":\"509\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261125060421-40f949ff\",\"sha256\":\"8d03a35f90e8fcd617a902d7c8a9a2b7ecdc366c8447fd751e33a08b393decfe\",\"size_bytes\":7271121,\"contract\":{\"frames\":900,\"fps\":30,\"seconds\":30,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"485c788093486a1d0e65113960b6d8a7c0ef296027abb81a77f5d9631fcfe5f7\",\"music\":\"f782b7cb74ef5be20c68ad15385379e32ed9067fb264c609e7d6868f94d0f106\"}},\"encoded\":{\"duration_seconds\":30,\"encoded_frames\":900,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-0.8,\"mean_db\":-17.2},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/rec9LgdAyF0Ddu88i/jobs/job-20261125060421-40f949ff.mp4\",\"drive_file_id\":\"1SelSmNJ8wwDsuOdCoyY6w2hFnIIyYDCS\"},\"story\":null,\"output_status\":\"Approved for Publishing\",\"render_voice\":\"https://drive.google.com/uc?id=16phPq5L5mr527Ngst1yTIo9rNs3cel40&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"music_drive\":\"1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"target_seconds\":30,\"platform\":\"YouTube\",\"expected_sha\":\"8d03a35f90e8fcd617a902d7c8a9a2b7ecdc366c8447fd751e33a08b393decfe\",\"expected_voice_url_sha\":\"485c788093486a1d0e65113960b6d8a7c0ef296027abb81a77f5d9631fcfe5f7\",\"expected_music_url_sha\":\"f782b7cb74ef5be20c68ad15385379e32ed9067fb264c609e7d6868f94d0f106\",\"known_creative_defect\":false},{\"n\":11254,\"rid\":\"rec6Pg44RA2TwOnBW\",\"final\":\"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4\",\"frames\":900,\"voice\":\"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1lPpRZHxjlqndM2ShWM7G3doUmcv0Hhwm\",\"asset\":\"receQJXFhy6T5Q2XT\",\"approval\":\"5dd2e5f2-c2cd-46a5-9958-584177b13bfe\",\"approval_at\":\"2026-11-26T06:21:55.918Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"market\":\"Los Angeles\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recnsuB2LUYKwygWI\",\"planned_frames\":\"172\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261125185241-4e683b04\",\"sha256\":\"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029\",\"size_bytes\":5223847,\"contract\":{\"frames\":900,\"fps\":30,\"seconds\":30,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"35563d5dd0b40041e8048233d7809f9e5b659ff336b96c6a4f48fdd76040e755\",\"music\":\"ccd74be097ae8af0c6b5a4d0620c82c7c276407e238af5a807c2478f12f15fbe\"}},\"encoded\":{\"duration_seconds\":30,\"encoded_frames\":900,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-0.7,\"mean_db\":-14.8},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4\",\"drive_file_id\":\"1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ\"},\"story\":null,\"output_status\":\"Approved for Publishing\",\"render_voice\":\"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1lPpRZHxjlqndM2ShWM7G3doUmcv0Hhwm\",\"music_drive\":\"1lPpRZHxjlqndM2ShWM7G3doUmcv0Hhwm\",\"target_seconds\":30,\"platform\":\"Facebook\",\"expected_sha\":\"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029\",\"expected_voice_url_sha\":\"35563d5dd0b40041e8048233d7809f9e5b659ff336b96c6a4f48fdd76040e755\",\"expected_music_url_sha\":\"ccd74be097ae8af0c6b5a4d0620c82c7c276407e238af5a807c2478f12f15fbe\",\"known_creative_defect\":false},{\"n\":11255,\"rid\":\"recabAE8rU96FLUO2\",\"final\":\"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4\",\"frames\":900,\"voice\":\"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1lPpRZHxjlqndM2ShWM7G3doUmcv0Hhwm\",\"asset\":\"receQJXFhy6T5Q2XT\",\"approval\":\"5dd2e5f2-c2cd-46a5-9958-584177b13bfe\",\"approval_at\":\"2026-11-26T06:22:07.727Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"market\":\"Los Angeles\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recnsuB2LUYKwygWI\",\"planned_frames\":\"172\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261125185241-4e683b04\",\"sha256\":\"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029\",\"size_bytes\":5223847,\"contract\":{\"frames\":900,\"fps\":30,\"seconds\":30,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"35563d5dd0b40041e8048233d7809f9e5b659ff336b96c6a4f48fdd76040e755\",\"music\":\"ccd74be097ae8af0c6b5a4d0620c82c7c276407e238af5a807c2478f12f15fbe\"}},\"encoded\":{\"duration_seconds\":30,\"encoded_frames\":900,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-0.7,\"mean_db\":-14.8},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4\",\"drive_file_id\":\"1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ\"},\"story\":null,\"output_status\":\"Approved for Publishing\",\"render_voice\":\"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1lPpRZHxjlqndM2ShWM7G3doUmcv0Hhwm\",\"music_drive\":\"1lPpRZHxjlqndM2ShWM7G3doUmcv0Hhwm\",\"target_seconds\":30,\"platform\":\"YouTube\",\"expected_sha\":\"8916b08f3cd77e44476d1d1efc6646c5e62c3a3b7cc6c8c8726f9c28f6c5c029\",\"expected_voice_url_sha\":\"35563d5dd0b40041e8048233d7809f9e5b659ff336b96c6a4f48fdd76040e755\",\"expected_music_url_sha\":\"ccd74be097ae8af0c6b5a4d0620c82c7c276407e238af5a807c2478f12f15fbe\",\"known_creative_defect\":false},{\"n\":11337,\"rid\":\"recrYAgLe1h1HIWzs\",\"final\":\"https://drive.google.com/file/d/13ihaa4b8iSrxBv2adbHWcxRUBsWOudu5/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recrYAgLe1h1HIWzs/jobs/job-20261125145346-0b0386cd.mp4\",\"frames\":900,\"voice\":\"https://drive.google.com/uc?id=1PJlDeoK6J7xJ_PnZLoJkXywKoxpe1gLi&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"asset\":\"rec2Tv0guQNHkcACP\",\"approval\":\"0f84471f-514e-4c8f-8096-345b4828111f\",\"approval_at\":\"2026-11-26T13:27:16.861Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"market\":\"Miami\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recs0vBdT1jmUIWL0\",\"planned_frames\":\"682\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261125145346-0b0386cd\",\"sha256\":\"cd86ecce9c3f01c117b6fa8fd3e3b70237ac2a778f15fa8f68ea29163eb80da8\",\"size_bytes\":17648474,\"contract\":{\"frames\":900,\"fps\":30,\"seconds\":30,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"2a81b529796807fe00a5549ff98c2a0f0ae8397b533dbba589cc2091bb864eab\",\"music\":\"cc22c7a36c7207b9e5d5a3af420a2673322815205f2b7b5855c04bbad25dfad4\"}},\"encoded\":{\"duration_seconds\":30,\"encoded_frames\":900,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-1.1,\"mean_db\":-17},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/recrYAgLe1h1HIWzs/jobs/job-20261125145346-0b0386cd.mp4\",\"drive_file_id\":\"13ihaa4b8iSrxBv2adbHWcxRUBsWOudu5\"},\"story\":null,\"output_status\":\"Approved for Publishing\",\"render_voice\":\"https://drive.google.com/uc?id=1PJlDeoK6J7xJ_PnZLoJkXywKoxpe1gLi&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"music_drive\":\"1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"target_seconds\":30,\"platform\":\"Instagram\",\"expected_sha\":\"cd86ecce9c3f01c117b6fa8fd3e3b70237ac2a778f15fa8f68ea29163eb80da8\",\"expected_voice_url_sha\":\"2a81b529796807fe00a5549ff98c2a0f0ae8397b533dbba589cc2091bb864eab\",\"expected_music_url_sha\":\"cc22c7a36c7207b9e5d5a3af420a2673322815205f2b7b5855c04bbad25dfad4\",\"known_creative_defect\":false}]")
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

def url_digest(url):
    return hashlib.sha256(url.strip().encode("utf-8")).hexdigest()

def story_input_matches(x, story, public_voice_bytes):
    # The render URL is an internal immutable content-addressed proxy; public
    # narration URL and local URL need not be identical. The bytes MUST match.
    if not story or story.get("state")!="verified" or story.get("url")!=x["voice"]:
        return False
    expected="http://127.0.0.1:3350/internal/story-audio/"+x["content"]+"/"+story["fingerprint"]+"/"+story["sha256"]+".mp3"
    return (x["render_voice"]==expected and url_digest(expected)==x["expected_voice_url_sha"]
        and hashlib.sha256(public_voice_bytes).hexdigest()==story["sha256"])

def short_exact_voice(mix,stem):
    # For 2–3 second source narration, use independent half-second windows.
    # Discover one offset on the first 0.5 s; verify at least three separate
    # later windows at the same lag, strong positive gain and correlation.
    # No negative/absence inference when these checks fail.
    block=RATE//2
    if min(len(stem),len(mix))<4*block:return {"proven":False,"windows":[]}
    def local(start,end,lag,stride=1):
        pairs=[(mix[i],stem[i-lag]) for i in range(max(start,lag,0),min(end,len(mix),len(stem)+lag),stride)]
        n=len(pairs)
        if n<max(50,int(block*.7/stride)):return (0.,0.,0.)
        sy=sum(y for y,x in pairs);sx=sum(x for y,x in pairs)
        yy=sum(y*y for y,x in pairs)-sy*sy/n;xx=sum(x*x for y,x in pairs)-sx*sx/n
        xy=sum(y*x for y,x in pairs)-sy*sx/n
        if min(xx,yy)<=1e-12:return (0.,0.,0.)
        gain=xy/xx
        return xy/math.sqrt(xx*yy),gain,abs(gain)*math.sqrt(xx/n)
    lag=max(range(-MAX_LAG,MAX_LAG+1),key=lambda d:local(0,block,d,8)[0])
    evidence=[]
    for start in range(0,min(len(stem),len(mix))-block+1,block):
        c,g,r=local(start,start+block,lag)
        if c>=.45 and g>=.04 and r>=.003:evidence.append({"seconds":start/RATE,"correlation":c,"gain":g})
    return {"proven":len(evidence)>=4 and evidence[0]["seconds"]==0,"windows":evidence,"lag_samples":lag}

def exact_contract_selftest():
    assert [r["n"] for r in ROWS]==[11201,11210,11212,11254,11255,11337]
    assert all(r["story"] is None for r in ROWS)
    assert all(url_digest(r["render_music"])==r["expected_music_url_sha"] and url_digest(r["render_voice"])==r["expected_voice_url_sha"] for r in ROWS)
    assert all(r["frames"]==900 and r["target_seconds"]==30 and r["receipt"]["contract"]["frames"]==900 for r in ROWS)
    assert not any(r["known_creative_defect"] for r in ROWS)
    assert url_digest("https://example.invalid/audio")!=hashlib.sha256(b"audio").hexdigest()
    rng=random.Random(309612)
    voice=[rng.gauss(0,.14) for _ in range(int(2.25*RATE))]
    mix=[.8*x+rng.gauss(0,.04) for x in voice]
    assert short_exact_voice(mix,voice)["proven"]
    assert not short_exact_voice(mix,[rng.gauss(0,.14) for _ in voice])["proven"]
    assert not short_exact_voice(mix[:RATE],voice[:RATE])["proven"]
    print("TWELVE_EXACT_SOURCE_URL_CONTRACT=PASS")

def main():
    import requests
    from dotenv import load_dotenv
    synthetic()
    exact_contract_selftest()
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    from integrations.google_drive import GoogleDriveClient
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    health=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(health.get("ok") is True and health.get("studio_write_source")=="supabase","canonical_runner_unavailable")
    outputs=[];music_cache={};voice_cache={};final_cache={}
    def unpack(value):
        return json.loads(value) if isinstance(value,str) else value
    def audio_from_drive(client,fid,approval_at):
        res=requests.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,ownedByMe,trashed,modifiedTime,size,mimeType","supportsAllDrives":"true"},headers={"Authorization":"Bearer "+client.access_token()},timeout=25)
        require(res.ok,"drive_metadata_unavailable")
        meta=res.json()
        from datetime import datetime,timedelta
        require(meta.get("id")==fid and meta.get("ownedByMe") is True and meta.get("trashed") is False and str(meta.get("mimeType","")).startswith("audio/"),"source_not_owned_or_audio")
        require(datetime.fromisoformat(meta["modifiedTime"].replace("Z","+00:00"))<=datetime.fromisoformat(approval_at.replace("Z","+00:00"))+timedelta(minutes=5),"audio_source_modified_after_approval")
        data,mime=client.download_file(fid,timeout=45)
        require(str(mime).startswith("audio/") and 0<len(data)<=40*1024*1024 and len(data)==int(meta["size"]),"audio_source_bytes_invalid")
        return data,meta["modifiedTime"]
    with resource_slot("recovery_media_stage",key="issue3096-six-stale-audio-proof",limit=1,wait_seconds=0):
        client=GoogleDriveClient()
        with tempfile.TemporaryDirectory() as td:
            for x in ROWS:
                r={"output":x["n"],"verified":False,"release_ready":False,"known_creative_defect":x["known_creative_defect"]}
                try:
                    require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                    params={"output_number":"eq."+str(x["n"]),"limit":2,"select":"*"}
                    o=read("platform_outputs",params);f=o["error_messages"]
                    require(o["airtable_record_id"]==x["rid"] and o["final_file_url"]==x["final"] and o["studio_preview_url"]==x["preview"] and o["render_total_frames"]==x["frames"] and f.get("Review_Decision_At")==x["approval_at"] and f.get("Selected_Music_Media_Asset_ID")==x["asset"] and f.get("SM_Factory_Supabase_Approval_Receipt",{}).get("request_id")==x["approval"] and o["output_status"]==x["output_status"] and o["review_status"]=="Approved" and not o["published_at"] and o["publish_hold_reason"]=="Music duration not verified; repair before rendering.","approved_revision_changed")
                    require(o["do_not_publish"] is False and o["auto_publish_enabled"] is True and o.get("publish_hold_released_at") and o.get("publish_hold_set_at") and o["publish_hold_released_at"]>o["publish_hold_set_at"],"release_state_changed")
                    require(not any(o.get(k) for k in ("platform_post_url","platform_publish_response","platform_publish_response_text","test_run_id")),"publication_or_test_evidence")
                    require(o["content_item_airtable_id"]==x["content"] and o["studio_effective_voiceover_mode"]=="Yes" and o["studio_effective_background_music_mode"]=="Yes" and str((o.get("selected_assets") or {}).get("target_total_frames"))==x["planned_frames"],"approved_plan_changed")
                    require(unpack(f["Studio_Media_Contract_Receipt_JSON"])==x["receipt"] and f.get("Voiceover_URL")==x["voice"] and f.get("Music_URL")==x["music_url"],"render_source_receipt_changed")
                    profile=read("content_profiles",{"id":"eq."+o["content_profile_id"],"select":"airtable_record_id,market_name,platform_setup","limit":2})
                    parent=read("content_items",{"id":"eq."+o["content_item_id"],"select":"airtable_record_id,extras","limit":2})
                    require(profile["airtable_record_id"]==x["profile"] and profile["market_name"]==x["market"] and parent["airtable_record_id"]==x["content"] and profile["platform_setup"].get("Default_Narration_Voice_ID")==x["profile_voice"] and parent["extras"].get("Voice_ID")==x["parent_voice"],"profile_or_parent_changed")
                    require(float(f.get("Studio_Effective_Music_Start_Seconds",0))==0,"music_offset_changed")
                    props=o.get("remotion_props") or {}
                    vu=(props.get("voiceover") or {}).get("url") or props.get("voiceoverUrl") or x["voice"]
                    mu=(props.get("music") or {}).get("url") or f["Music_URL"]
                    require(vu==x["render_voice"] and mu==x["render_music"] and url_digest(vu)==x["expected_voice_url_sha"] and url_digest(mu)==x["expected_music_url_sha"],"render_url_identity_changed")
                    r.update(render_voice_url_verified=True,render_music_url_verified=True,original_approval_at=x["approval_at"],output_updated_at=o["updated_at"],profile_voice_matches_parent=x["parent_voice"]==x["profile_voice"])
                    a=read("media_assets",{"airtable_record_id":"eq."+x["asset"],"limit":2,"select":"*"})
                    m=a["metadata"];proof=m.get("music_duration_probe_v1") or {}
                    require(a["active"] is True and a["do_not_use"] is False and a["asset_status"]=="Available" and m["rights_status"] in ("Owned","Licensed","Public Domain") and a["google_drive_file_id"]==x["music_drive"] and f["Music_URL"]=="https://drive.google.com/uc?export=download&id="+x["music_drive"],"music_source_changed")
                    if x["asset"] not in music_cache:
                        data,modified=audio_from_drive(client,x["music_drive"],x["approval_at"])
                        sha=hashlib.sha256(data).hexdigest()
                        require(len(data)==a["file_size_bytes"] and (not proof or (proof["drive_file_id"]==x["music_drive"] and proof["sha256"]==sha)),"music_byte_identity_changed")
                        p=Path(td)/(x["asset"]+".audio");p.write_bytes(data);music_cache[x["asset"]]=(pcm(p),sha,modified);p.unlink()
                    music,msha,modified=music_cache[x["asset"]]
                    from datetime import datetime,timedelta
                    require(datetime.fromisoformat(modified.replace("Z","+00:00"))<=datetime.fromisoformat(x["approval_at"].replace("Z","+00:00"))+timedelta(minutes=5),"audio_source_modified_after_approval")
                    r.update(music_source_sha256=msha,music_source_seconds=len(music)/RATE,music_duration_proof_present=bool(proof),music_drive_id=x["music_drive"],music_modified_at=modified)
                    require(len(music)/RATE>=x["target_seconds"],"music_shorter_than_plan")
                    if x["voice"] not in voice_cache:
                        if x["story"]:
                            vd=narration_source(client,x["voice"])
                        else:
                            vm=re.fullmatch(r"https://drive\.google\.com/uc\?id=([A-Za-z0-9_-]+)&export=download",x["voice"])
                            require(vm is not None,"unverified_voice_source")
                            vd,_=audio_from_drive(client,vm.group(1),x["approval_at"])
                        vp=Path(td)/(str(x["n"])+".voice");vp.write_bytes(vd);voice_cache[x["voice"]]=(pcm(vp),vd);vp.unlink()
                    voice,vd=voice_cache[x["voice"]]
                    if x["story"]:
                        require(unpack(f["Studio_Story_Voiceover_Receipt_JSON"])==x["story"] and story_input_matches(x,x["story"],vd),"story_render_input_bytes_unverified")
                    else:
                        require(x["render_voice"]==x["voice"],"voice_render_source_changed")
                    r.update(voice_source_sha256=hashlib.sha256(vd).hexdigest(),voice_source_seconds=len(voice)/RATE,voice_source_chain_verified=True)
                    # Only identical immutable final/preview bytes can share
                    # decoding and signal work across platform siblings.
                    fid=drive_id(x["final"])
                    if fid not in final_cache:
                        data,mime=client.download_file(fid,timeout=90)
                        require(str(mime).startswith("video/") and 0<len(data)<=100*1024*1024,"final_bytes_invalid")
                        p=Path(td)/(str(x["n"])+".mp4");p.write_bytes(data)
                        meta=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(p)],timeout=30))
                        v=[s for s in meta["streams"] if s["codec_type"]=="video"];aud=[s for s in meta["streams"] if s["codec_type"]=="audio"]
                        require(len(v)==1 and len(aud)==1,"stream_count_invalid")
                        decoded=subprocess.run(["ffmpeg","-v","info","-xerror","-nostdin","-i",str(p),"-map","0:v:0","-map","0:a:0","-af","volumedetect","-f","null","-"],capture_output=True,check=True,timeout=120)
                        mean=re.search(rb"mean_volume:\s*(-?[0-9.]+) dB",decoded.stderr)
                        require(mean and float(mean[1])>-50,"encoded_audio_silent")
                        final_cache[fid]=(hashlib.sha256(data).hexdigest(),len(data),int(v[0]["nb_frames"]),float(v[0]["duration"]),v[0]["width"],v[0]["height"],pcm(p));p.unlink()
                    sha,size,frames,seconds,width,height,mix=final_cache[fid]
                    require(sha==x["expected_sha"] and size==x["receipt"]["size_bytes"] and fid==x["receipt"]["drive_file_id"],"approved_final_bytes_changed")
                    public=bounded_cdn(x["preview"],100*1024*1024,"video/")
                    require(hashlib.sha256(public).hexdigest()==sha and x["preview"]==x["receipt"]["preview_url"],"approved_preview_bytes_changed")
                    r.update(final_sha256=sha,preview_byte_identical_to_final=True,full_decode=True,frames=frames,seconds=seconds,width=width,height=height,duration_matches_plan=abs(seconds-x["target_seconds"])<.1 and frames==int(x["receipt"]["contract"]["frames"]) and float(f.get("Studio_Effective_Video_Duration_Seconds",0))==x["target_seconds"], raw_selected_target_frames=x["planned_frames"], approved_effective_target_frames=x["receipt"]["contract"]["frames"])
                    ve=stem_evidence(mix,voice)
                    if not ve["proven"] and len(voice)<4*RATE:ve=short_voice_evidence(mix,voice)
                    if not ve["proven"] and len(voice)<3*RATE:ve=short_exact_voice(mix,voice)
                    direct=stem_evidence(mix,music);hits,lag=music_windows(mix,music)
                    if not ve["proven"] and len(voice)<8*RATE:
                        joint=short_voice_joint_evidence(mix,voice,music,direct)
                        if joint["proven"]: ve=joint
                    residual=stem_evidence(residual_after_voice(mix,voice,ve),music) if ve.get("proven") and ve.get("windows") and "validation_correlation" in ve["windows"][0] and len(voice)>=4*RATE else {"proven":False}
                    # Test a music-only suffix when the approved short
                    # narration has already finished; do not infer absence.
                    start=min(len(mix),len(voice)+RATE//2)
                    suffix=[]
                    for left in range(start,len(mix)-2*RATE+1,2*RATE):
                        c,g,rms=score(mix,music,left,left+2*RATE,0)
                        if c>=.35 and g>=.025 and rms>=.002:suffix.append(left/RATE)
                    r.update(voiceover_signal_proven=bool(ve["proven"]),music_signal_proven=bool(direct["proven"] or residual["proven"] or len(hits)>=2 or len(suffix)>=2),music_suffix_windows=suffix,voice_evidence=ve,music_direct_evidence=direct,music_residual_evidence=residual)
                    require(read("platform_outputs",params)==o,"canonical_revision_changed")
                    require(read("media_assets",{"airtable_record_id":"eq."+x["asset"],"limit":2,"select":"*"})==a,"music_asset_revision_changed")
                    require(read("content_profiles",{"id":"eq."+o["content_profile_id"],"select":"airtable_record_id,market_name,platform_setup","limit":2})==profile and read("content_items",{"id":"eq."+o["content_item_id"],"select":"airtable_record_id,extras","limit":2})==parent,"profile_or_parent_changed")
                    r["verified"]=True
                    # Candidate evidence ONLY, never release authorization.
                    # Preserve historically approved narration; current default
                    # voice mismatch alone is not proof the approved audio is wrong.
                    r["release_ready"]=False # candidate only; differing raw selected frame target requires separate authorization and current fence evidence
                    r["effective_audio_candidate"]=bool(r["music_signal_proven"] and r["voiceover_signal_proven"] and r["duration_matches_plan"] and width==1080 and height==1920 and x["output_status"]=="Approved for Publishing" and not x["known_creative_defect"] and proof)
                    r["disposition"]="verified_candidate_requires_hold_event_and_live_fence" if r["effective_audio_candidate"] else ("creative_repair_required" if x["known_creative_defect"] else ("duration_revision_required" if not r["duration_matches_plan"] else ("music_duration_metadata_required" if not proof else "independent_stem_evidence_incomplete")))
                except Exception as e:
                    r["reason"]=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[a-z_]+",str(e)) else "bounded_probe_unavailable_"+type(e).__name__
                outputs.append(r)
    print("ISSUE3096_SIX_STALE_AUDIO_PROBES="+json.dumps({"outcomes":outputs,"verified":sum(x["verified"] for x in outputs),"production_writes":0,"provider_writes":0,"release_authorized":False},separators=(",",":")),flush=True)
if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]:synthetic();exact_contract_selftest()
    else:main()
