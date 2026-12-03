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
ROWS=json.loads("[{\"n\":11188,\"rid\":\"recMGZQzWt5NDHQRR\",\"final\":\"https://drive.google.com/file/d/1_pMg5ovXfXgiva1a5FLuavBEFm5HF2Iu/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recHAiu7VkP4VRiUI/jobs/job-20261125012722-4d5a57d7.mp4\",\"frames\":1656,\"voice\":\"https://drive.google.com/uc?id=1Z_uaszJJbrYHlwN3a_LUIEOqcwapLcBp&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"asset\":\"rec2Tv0guQNHkcACP\",\"approval\":\"63f76c14-1d0e-4409-9c54-8b6af2e5f2e2\",\"approval_at\":\"2026-11-25T02:20:20.890Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"market\":\"Los Angeles\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recH2iWwVquEQUtia\",\"planned_frames\":\"1656\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261125012722-4d5a57d7\",\"sha256\":\"3a8d89caaad9186d176d2902b8f176f5ede10e52392724f0d54c5cb9c1610852\",\"size_bytes\":20927861,\"contract\":{\"frames\":1656,\"fps\":30,\"seconds\":55.2,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"984e1d38aecbda0dc3b0d400972a7733b6d03e20a622f2c6cbf13b9aa14629fb\",\"music\":\"cc22c7a36c7207b9e5d5a3af420a2673322815205f2b7b5855c04bbad25dfad4\"}},\"encoded\":{\"duration_seconds\":55.2,\"encoded_frames\":1656,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-1.3,\"mean_db\":-21},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/recHAiu7VkP4VRiUI/jobs/job-20261125012722-4d5a57d7.mp4\",\"drive_file_id\":\"1_pMg5ovXfXgiva1a5FLuavBEFm5HF2Iu\"},\"story\":null,\"output_status\":\"Approved for Publishing\",\"render_voice\":\"https://drive.google.com/uc?id=1Z_uaszJJbrYHlwN3a_LUIEOqcwapLcBp&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"music_drive\":\"1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"expected_sha\":\"3a8d89caaad9186d176d2902b8f176f5ede10e52392724f0d54c5cb9c1610852\",\"expected_voice_url_sha\":\"984e1d38aecbda0dc3b0d400972a7733b6d03e20a622f2c6cbf13b9aa14629fb\",\"expected_music_url_sha\":\"cc22c7a36c7207b9e5d5a3af420a2673322815205f2b7b5855c04bbad25dfad4\",\"target_seconds\":55.2,\"known_creative_defect\":false},{\"n\":11234,\"rid\":\"rec72bKqmIjLMs1gI\",\"final\":\"https://drive.google.com/file/d/1VG005RLKJKSS7rLPm6WFPwDf1t6n1VJr/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec72bKqmIjLMs1gI/jobs/job-20261128164934-1ff93426.mp4\",\"frames\":300,\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recG0b34XYwYWggTp/69e65eb8a0e00385ba952c8bfee7926fa8b6c6bc3562c2a3909e07718df71147.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"asset\":\"recu1x77Gy50AlYLI\",\"approval\":\"a8789f6a-3f30-450e-9592-ef99caf52097\",\"approval_at\":\"2026-11-29T17:01:38.303Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"market\":\"Miami\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recG0b34XYwYWggTp\",\"planned_frames\":\"300\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261128164934-1ff93426\",\"sha256\":\"3dabbb3f858b4261de2b5a4584657d84869943860fb2677d3cb5f73ab430e86f\",\"size_bytes\":4846224,\"contract\":{\"frames\":300,\"fps\":30,\"seconds\":10,\"story\":true,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"d360b2c3c664205b1d2e645b53a2b5089992e7fda10e31e6096923b98c705d33\",\"music\":\"f782b7cb74ef5be20c68ad15385379e32ed9067fb264c609e7d6868f94d0f106\"}},\"encoded\":{\"duration_seconds\":10,\"encoded_frames\":300,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-4.6,\"mean_db\":-21.2},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/rec72bKqmIjLMs1gI/jobs/job-20261128164934-1ff93426.mp4\",\"drive_file_id\":\"1VG005RLKJKSS7rLPm6WFPwDf1t6n1VJr\"},\"story\":{\"fingerprint\":\"69e65eb8a0e00385ba952c8bfee7926fa8b6c6bc3562c2a3909e07718df71147\",\"state\":\"verified\",\"url\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recG0b34XYwYWggTp/69e65eb8a0e00385ba952c8bfee7926fa8b6c6bc3562c2a3909e07718df71147.mp3\",\"text\":\"Would you join a late-night turtle watch?\",\"seconds\":2.235,\"sha256\":\"cd0cb1be22977b5eac37696e086b29e667d9c85ed9c0356734648dcd89028687\",\"history_original_sha256\":\"7776de868a7f8d7f0ee6cbb844275e7e5d7f54409ddd2048d6ea7f9f461a42aa\",\"history_created_at\":1795590254},\"output_status\":\"Approved for Publishing\",\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/recG0b34XYwYWggTp/69e65eb8a0e00385ba952c8bfee7926fa8b6c6bc3562c2a3909e07718df71147/cd0cb1be22977b5eac37696e086b29e667d9c85ed9c0356734648dcd89028687.mp3\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"music_drive\":\"1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"expected_sha\":\"3dabbb3f858b4261de2b5a4584657d84869943860fb2677d3cb5f73ab430e86f\",\"expected_voice_url_sha\":\"d360b2c3c664205b1d2e645b53a2b5089992e7fda10e31e6096923b98c705d33\",\"expected_music_url_sha\":\"f782b7cb74ef5be20c68ad15385379e32ed9067fb264c609e7d6868f94d0f106\",\"target_seconds\":10,\"known_creative_defect\":false},{\"n\":11237,\"rid\":\"recXr2l859AnZkK1f\",\"final\":\"https://drive.google.com/file/d/1OQOKhg8eUdrIXRhPPj3-fq7JLTxN7EEK/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recDpIhU2YQzjNX8a/jobs/job-20261125154939-64d7cd09.mp4\",\"frames\":900,\"voice\":\"https://drive.google.com/uc?id=12JWSIHpxeRtKmz4LGt_9ZqQagKpBAndi&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI\",\"asset\":\"recGi7dAEYQpjJE1Y\",\"approval\":\"c926cf36-e993-42c9-816c-b0366265641f\",\"approval_at\":\"2026-11-26T13:27:52.849Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"market\":\"Miami\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recbjg7rXQCiA6DzY\",\"planned_frames\":\"501\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261125154939-64d7cd09\",\"sha256\":\"20fc9cf73afc4e4998b64e371745919ecd0419cf8fd226407a430014be386679\",\"size_bytes\":14234442,\"contract\":{\"frames\":900,\"fps\":30,\"seconds\":30,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"21d809f98379a28cadaa34cff7a518d28557ef01203800d43835524798be8e09\",\"music\":\"4ef72b4387813ec2a3e415da1803d7d2ee6a1b3dee83352ccae7270a952bc790\"}},\"encoded\":{\"duration_seconds\":30,\"encoded_frames\":900,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-1.4,\"mean_db\":-18.2},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/recDpIhU2YQzjNX8a/jobs/job-20261125154939-64d7cd09.mp4\",\"drive_file_id\":\"1OQOKhg8eUdrIXRhPPj3-fq7JLTxN7EEK\"},\"story\":null,\"output_status\":\"Ready for Review\",\"render_voice\":\"https://drive.google.com/uc?id=12JWSIHpxeRtKmz4LGt_9ZqQagKpBAndi&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI\",\"music_drive\":\"1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI\",\"expected_sha\":\"20fc9cf73afc4e4998b64e371745919ecd0419cf8fd226407a430014be386679\",\"expected_voice_url_sha\":\"21d809f98379a28cadaa34cff7a518d28557ef01203800d43835524798be8e09\",\"expected_music_url_sha\":\"4ef72b4387813ec2a3e415da1803d7d2ee6a1b3dee83352ccae7270a952bc790\",\"target_seconds\":16.7,\"known_creative_defect\":false},{\"n\":11246,\"rid\":\"rechGp2O1CBjGyetM\",\"final\":\"https://drive.google.com/file/d/1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4\",\"frames\":805,\"voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"asset\":\"rec5ErssuFnUxfV3O\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:31.740Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"market\":\"Miami\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recAdiURMeoS8VJnJ\",\"planned_frames\":\"805\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261126025808-942b43a1\",\"sha256\":\"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b\",\"size_bytes\":8080859,\"contract\":{\"frames\":805,\"fps\":30,\"seconds\":26.833333333333332,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"7412f6c31756c67289dd9eb94b13fd62663f92e549da2b9cfe60fbb809bd6cc2\",\"music\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\"}},\"encoded\":{\"duration_seconds\":26.833333,\"encoded_frames\":805,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-1.1,\"mean_db\":-16},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4\",\"drive_file_id\":\"1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb\"},\"story\":null,\"output_status\":\"Approved for Publishing\",\"render_voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"music_drive\":\"1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"expected_sha\":\"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b\",\"expected_voice_url_sha\":\"7412f6c31756c67289dd9eb94b13fd62663f92e549da2b9cfe60fbb809bd6cc2\",\"expected_music_url_sha\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\",\"target_seconds\":26.833333333333332,\"known_creative_defect\":false},{\"n\":11247,\"rid\":\"recKuxwvLaWscxH96\",\"final\":\"https://drive.google.com/file/d/1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4\",\"frames\":805,\"voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"asset\":\"rec5ErssuFnUxfV3O\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:34.699Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"market\":\"Miami\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recAdiURMeoS8VJnJ\",\"planned_frames\":\"805\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261126025808-942b43a1\",\"sha256\":\"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b\",\"size_bytes\":8080859,\"contract\":{\"frames\":805,\"fps\":30,\"seconds\":26.833333333333332,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"7412f6c31756c67289dd9eb94b13fd62663f92e549da2b9cfe60fbb809bd6cc2\",\"music\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\"}},\"encoded\":{\"duration_seconds\":26.833333,\"encoded_frames\":805,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-1.1,\"mean_db\":-16},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4\",\"drive_file_id\":\"1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb\"},\"story\":null,\"output_status\":\"Approved for Publishing\",\"render_voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"music_drive\":\"1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"expected_sha\":\"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b\",\"expected_voice_url_sha\":\"7412f6c31756c67289dd9eb94b13fd62663f92e549da2b9cfe60fbb809bd6cc2\",\"expected_music_url_sha\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\",\"target_seconds\":26.833333333333332,\"known_creative_defect\":false},{\"n\":11249,\"rid\":\"recgr10CGfPa5AsIM\",\"final\":\"https://drive.google.com/file/d/1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4\",\"frames\":805,\"voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"asset\":\"rec5ErssuFnUxfV3O\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:28.881Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"market\":\"Miami\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recAdiURMeoS8VJnJ\",\"planned_frames\":\"805\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261126025808-942b43a1\",\"sha256\":\"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b\",\"size_bytes\":8080859,\"contract\":{\"frames\":805,\"fps\":30,\"seconds\":26.833333333333332,\"story\":false,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"7412f6c31756c67289dd9eb94b13fd62663f92e549da2b9cfe60fbb809bd6cc2\",\"music\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\"}},\"encoded\":{\"duration_seconds\":26.833333,\"encoded_frames\":805,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-1.1,\"mean_db\":-16},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4\",\"drive_file_id\":\"1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb\"},\"story\":null,\"output_status\":\"Approved for Publishing\",\"render_voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"music_drive\":\"1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"expected_sha\":\"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b\",\"expected_voice_url_sha\":\"7412f6c31756c67289dd9eb94b13fd62663f92e549da2b9cfe60fbb809bd6cc2\",\"expected_music_url_sha\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\",\"target_seconds\":26.833333333333332,\"known_creative_defect\":false},{\"n\":11250,\"rid\":\"recDH1TiBHlR3kJ85\",\"final\":\"https://drive.google.com/file/d/1H1PINFfGGkI1gOjHx5lLl0pVzXDY4jZ1/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recDH1TiBHlR3kJ85/jobs/job-20261128182728-f71d1443.mp4\",\"frames\":300,\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recAdiURMeoS8VJnJ/9362a08d77676c85b03fb4d40e2c0f5ae68b8e465216dc57d7384f5a0551e9f3.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"asset\":\"rec5ErssuFnUxfV3O\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:02:02.139Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"market\":\"Miami\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recAdiURMeoS8VJnJ\",\"planned_frames\":\"300\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261128182728-f71d1443\",\"sha256\":\"5b5271a1124460be32dced6c5c61b1ced8c75aab1d048dcba2ae0dfe71610a87\",\"size_bytes\":24550328,\"contract\":{\"frames\":300,\"fps\":30,\"seconds\":10,\"story\":true,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"314137bc1e886ba83374301b2ad95429f657695b8168303de694559fa8bb00a5\",\"music\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\"}},\"encoded\":{\"duration_seconds\":10,\"encoded_frames\":300,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-4.9,\"mean_db\":-25.9},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/recDH1TiBHlR3kJ85/jobs/job-20261128182728-f71d1443.mp4\",\"drive_file_id\":\"1H1PINFfGGkI1gOjHx5lLl0pVzXDY4jZ1\"},\"story\":{\"fingerprint\":\"9362a08d77676c85b03fb4d40e2c0f5ae68b8e465216dc57d7384f5a0551e9f3\",\"state\":\"verified\",\"url\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recAdiURMeoS8VJnJ/9362a08d77676c85b03fb4d40e2c0f5ae68b8e465216dc57d7384f5a0551e9f3.mp3\",\"text\":\"Brickell budget lunch?\",\"seconds\":2.225,\"sha256\":\"10a0bb0d6f85ff52208b7663a0f01bd4db10d9400c9226d027370909c965dc84\",\"history_original_sha256\":\"9da1b64b3f60f958dd7d286a7551ba7be72601d4bcf9483b95712df980a832ef\",\"history_created_at\":1795662013},\"output_status\":\"Approved for Publishing\",\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/recAdiURMeoS8VJnJ/9362a08d77676c85b03fb4d40e2c0f5ae68b8e465216dc57d7384f5a0551e9f3/10a0bb0d6f85ff52208b7663a0f01bd4db10d9400c9226d027370909c965dc84.mp3\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"music_drive\":\"1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"expected_sha\":\"5b5271a1124460be32dced6c5c61b1ced8c75aab1d048dcba2ae0dfe71610a87\",\"expected_voice_url_sha\":\"314137bc1e886ba83374301b2ad95429f657695b8168303de694559fa8bb00a5\",\"expected_music_url_sha\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\",\"target_seconds\":10,\"known_creative_defect\":false},{\"n\":11262,\"rid\":\"receOfwtyngfyCboh\",\"final\":\"https://drive.google.com/file/d/1vzN1xcqNbBFw7lgdwMMBq7PUZBFEW7K5/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/receOfwtyngfyCboh/jobs/job-20261128180141-023bba1a.mp4\",\"frames\":300,\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec0gE5IoTuSoqy5E/cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1hADVgqH1x5TyPUPea5jruEIVUe45__ew\",\"asset\":\"recT49crfrhMVfZAQ\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:31.580Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"market\":\"Los Angeles\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"rec0gE5IoTuSoqy5E\",\"planned_frames\":\"300\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261128180141-023bba1a\",\"sha256\":\"23af2a3cb8430cf03620bbf803a35ec67b4faca5cb1deb4da45babe4652d7a3b\",\"size_bytes\":10833740,\"contract\":{\"frames\":300,\"fps\":30,\"seconds\":10,\"story\":true,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"c264793be8345fafeecc0a00b71c20a9ed4b0e9ec959f88632df890651f28949\",\"music\":\"fb45f7bdc46df789cc17c2a589c5bd6ffa3c7272602253af385fdd1a030ddce9\"}},\"encoded\":{\"duration_seconds\":10,\"encoded_frames\":300,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-5.4,\"mean_db\":-20},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/receOfwtyngfyCboh/jobs/job-20261128180141-023bba1a.mp4\",\"drive_file_id\":\"1vzN1xcqNbBFw7lgdwMMBq7PUZBFEW7K5\"},\"story\":{\"fingerprint\":\"cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7\",\"state\":\"verified\",\"url\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec0gE5IoTuSoqy5E/cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7.mp3\",\"text\":\"Is Santa Monica Pier worth the hype?\",\"seconds\":2.136,\"sha256\":\"8855207430ea046ae85e52808d23ca7cb3d3613c4cf1ebff33e303c868839b73\"},\"output_status\":\"Approved for Publishing\",\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/rec0gE5IoTuSoqy5E/cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7/8855207430ea046ae85e52808d23ca7cb3d3613c4cf1ebff33e303c868839b73.mp3\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1hADVgqH1x5TyPUPea5jruEIVUe45__ew\",\"music_drive\":\"1hADVgqH1x5TyPUPea5jruEIVUe45__ew\",\"expected_sha\":\"23af2a3cb8430cf03620bbf803a35ec67b4faca5cb1deb4da45babe4652d7a3b\",\"expected_voice_url_sha\":\"c264793be8345fafeecc0a00b71c20a9ed4b0e9ec959f88632df890651f28949\",\"expected_music_url_sha\":\"fb45f7bdc46df789cc17c2a589c5bd6ffa3c7272602253af385fdd1a030ddce9\",\"target_seconds\":10,\"known_creative_defect\":false},{\"n\":11263,\"rid\":\"recgCPmQEWy5cA5Nw\",\"final\":\"https://drive.google.com/file/d/1kYejq5tK9cy1nYo6VOLbx4Mj5E1-ALtu/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recgCPmQEWy5cA5Nw/jobs/job-20261128180244-8e8009e1.mp4\",\"frames\":300,\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec0gE5IoTuSoqy5E/cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1hADVgqH1x5TyPUPea5jruEIVUe45__ew\",\"asset\":\"recT49crfrhMVfZAQ\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:34.328Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"market\":\"Los Angeles\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"rec0gE5IoTuSoqy5E\",\"planned_frames\":\"300\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261128180244-8e8009e1\",\"sha256\":\"23af2a3cb8430cf03620bbf803a35ec67b4faca5cb1deb4da45babe4652d7a3b\",\"size_bytes\":10833740,\"contract\":{\"frames\":300,\"fps\":30,\"seconds\":10,\"story\":true,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"c264793be8345fafeecc0a00b71c20a9ed4b0e9ec959f88632df890651f28949\",\"music\":\"fb45f7bdc46df789cc17c2a589c5bd6ffa3c7272602253af385fdd1a030ddce9\"}},\"encoded\":{\"duration_seconds\":10,\"encoded_frames\":300,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-5.4,\"mean_db\":-20},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/recgCPmQEWy5cA5Nw/jobs/job-20261128180244-8e8009e1.mp4\",\"drive_file_id\":\"1kYejq5tK9cy1nYo6VOLbx4Mj5E1-ALtu\"},\"story\":{\"fingerprint\":\"cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7\",\"state\":\"verified\",\"url\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec0gE5IoTuSoqy5E/cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7.mp3\",\"text\":\"Is Santa Monica Pier worth the hype?\",\"seconds\":2.136,\"sha256\":\"8855207430ea046ae85e52808d23ca7cb3d3613c4cf1ebff33e303c868839b73\"},\"output_status\":\"Approved for Publishing\",\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/rec0gE5IoTuSoqy5E/cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7/8855207430ea046ae85e52808d23ca7cb3d3613c4cf1ebff33e303c868839b73.mp3\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1hADVgqH1x5TyPUPea5jruEIVUe45__ew\",\"music_drive\":\"1hADVgqH1x5TyPUPea5jruEIVUe45__ew\",\"expected_sha\":\"23af2a3cb8430cf03620bbf803a35ec67b4faca5cb1deb4da45babe4652d7a3b\",\"expected_voice_url_sha\":\"c264793be8345fafeecc0a00b71c20a9ed4b0e9ec959f88632df890651f28949\",\"expected_music_url_sha\":\"fb45f7bdc46df789cc17c2a589c5bd6ffa3c7272602253af385fdd1a030ddce9\",\"target_seconds\":10,\"known_creative_defect\":false},{\"n\":11317,\"rid\":\"recfrU5PjR5d5VwsR\",\"final\":\"https://drive.google.com/file/d/18kIYqnoqv7SrcJMAADXDl5BNoD7SN8rb/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recfrU5PjR5d5VwsR/jobs/job-20261128190808-9378785a.mp4\",\"frames\":300,\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recQnOwB4Qg9FHIup/44025e7f5c36ee7be229c8bfc18f8a50c5a05956da5418d6c2ba41a3d0552ccb.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"asset\":\"rec2Tv0guQNHkcACP\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:02:04.599Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"market\":\"Miami\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recQnOwB4Qg9FHIup\",\"planned_frames\":\"300\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261128190808-9378785a\",\"sha256\":\"288c50e0ab21ed988037e8a9ec709cd66c83e08752289f990d39c7d346109392\",\"size_bytes\":53901851,\"contract\":{\"frames\":300,\"fps\":30,\"seconds\":10,\"story\":true,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"eda8120f09cc4938dc65acebf4e7ae908e86bd1857a00f923d3930ab6de44337\",\"music\":\"cc22c7a36c7207b9e5d5a3af420a2673322815205f2b7b5855c04bbad25dfad4\"}},\"encoded\":{\"duration_seconds\":10,\"encoded_frames\":300,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-4.6,\"mean_db\":-20.8},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/recfrU5PjR5d5VwsR/jobs/job-20261128190808-9378785a.mp4\",\"drive_file_id\":\"18kIYqnoqv7SrcJMAADXDl5BNoD7SN8rb\"},\"story\":{\"fingerprint\":\"44025e7f5c36ee7be229c8bfc18f8a50c5a05956da5418d6c2ba41a3d0552ccb\",\"state\":\"verified\",\"url\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recQnOwB4Qg9FHIup/44025e7f5c36ee7be229c8bfc18f8a50c5a05956da5418d6c2ba41a3d0552ccb.mp3\",\"text\":\"A little love letter to Chicago’s gables and arches—those quiet details that make the skyline feel like a storybook.\",\"seconds\":6.78,\"sha256\":\"3a4124902a171fe79989ee69f04d7d1c6c7286fda8688813b5460d83f3cc5753\"},\"output_status\":\"Approved for Publishing\",\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/recQnOwB4Qg9FHIup/44025e7f5c36ee7be229c8bfc18f8a50c5a05956da5418d6c2ba41a3d0552ccb/3a4124902a171fe79989ee69f04d7d1c6c7286fda8688813b5460d83f3cc5753.mp3\",\"render_music\":\"https://drive.google.com/uc?export=download&id=1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"music_drive\":\"1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"expected_sha\":\"288c50e0ab21ed988037e8a9ec709cd66c83e08752289f990d39c7d346109392\",\"expected_voice_url_sha\":\"eda8120f09cc4938dc65acebf4e7ae908e86bd1857a00f923d3930ab6de44337\",\"expected_music_url_sha\":\"cc22c7a36c7207b9e5d5a3af420a2673322815205f2b7b5855c04bbad25dfad4\",\"target_seconds\":10,\"known_creative_defect\":true},{\"n\":11328,\"rid\":\"recihZZobVTvXDuer\",\"final\":\"https://drive.google.com/file/d/1zFxFRWeaXcuvx9jKFm6rm5XfJILjffjz/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recihZZobVTvXDuer/jobs/job-20261128215013-a341244a.mp4\",\"frames\":300,\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recsusqK58K0eP6z3/20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X\",\"asset\":\"recx32QBVJGH4ImlH\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:38.131Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"market\":\"Los Angeles\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recsusqK58K0eP6z3\",\"planned_frames\":\"300\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261128215013-a341244a\",\"sha256\":\"285310da9f244f826eed053b01109e15ecc9b6533d44bbf60d2da0266dbc9b9e\",\"size_bytes\":10587656,\"contract\":{\"frames\":300,\"fps\":30,\"seconds\":10,\"story\":true,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"8792f5a2a100ed38ddb67bd460f8a2e4c02742309d2ee5b9703d125173cf550f\",\"music\":\"b26a13b5519313298894b86cea13fbeb37a89193d76a3cc126835fbb2296fab9\"}},\"encoded\":{\"duration_seconds\":10,\"encoded_frames\":300,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-4.3,\"mean_db\":-17.2},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/recihZZobVTvXDuer/jobs/job-20261128215013-a341244a.mp4\",\"drive_file_id\":\"1zFxFRWeaXcuvx9jKFm6rm5XfJILjffjz\"},\"story\":{\"fingerprint\":\"20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9\",\"state\":\"verified\",\"url\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recsusqK58K0eP6z3/20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9.mp3\",\"text\":\"Look closer at Los Angeles Union Station, where geometric details and graceful arches make every arrival memorable.\",\"seconds\":6.502,\"sha256\":\"b2c3a880b80c85a1eb8cd02ee79d9332d0e963fb2f9b0c627c36b5963a0de24d\",\"creative_revision\":\"3159-market-story-v1\",\"previous_fingerprint\":\"1ac49c7889651b2a56fea685f1caf58aad4c6af2bf6ec184ac3586ecb4d8f236\",\"original_caption_sha256\":\"28e7a6fe431832fbd0293923265834fd1e4397e5329cfcb7a59ebbd1b60e758c\",\"original_script_sha256\":\"43a62dc6fc35cf8c2603605f00622ea76405d255bac302e3499cd48540d57a8a\"},\"output_status\":\"Approved for Publishing\",\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/recsusqK58K0eP6z3/20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9/b2c3a880b80c85a1eb8cd02ee79d9332d0e963fb2f9b0c627c36b5963a0de24d.mp3\",\"render_music\":\"https://drive.google.com/uc?export=download&id=17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X\",\"music_drive\":\"17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X\",\"expected_sha\":\"285310da9f244f826eed053b01109e15ecc9b6533d44bbf60d2da0266dbc9b9e\",\"expected_voice_url_sha\":\"8792f5a2a100ed38ddb67bd460f8a2e4c02742309d2ee5b9703d125173cf550f\",\"expected_music_url_sha\":\"b26a13b5519313298894b86cea13fbeb37a89193d76a3cc126835fbb2296fab9\",\"target_seconds\":10,\"known_creative_defect\":false},{\"n\":11329,\"rid\":\"rec5wWC93FYeXiqRR\",\"final\":\"https://drive.google.com/file/d/18zgVwxOsR_M-4Wn6-2w0cmlgJU2FHpeM/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec5wWC93FYeXiqRR/jobs/job-20261128215137-47da2732.mp4\",\"frames\":300,\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recsusqK58K0eP6z3/20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X\",\"asset\":\"recx32QBVJGH4ImlH\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:28.887Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"market\":\"Los Angeles\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recsusqK58K0eP6z3\",\"planned_frames\":\"300\",\"receipt\":{\"version\":1,\"job_id\":\"job-20261128215137-47da2732\",\"sha256\":\"285310da9f244f826eed053b01109e15ecc9b6533d44bbf60d2da0266dbc9b9e\",\"size_bytes\":10587656,\"contract\":{\"frames\":300,\"fps\":30,\"seconds\":10,\"story\":true,\"width\":1080,\"height\":1920,\"required_audio\":{\"voiceover\":true,\"music\":true},\"input_source_hashes\":{\"voiceover\":\"8792f5a2a100ed38ddb67bd460f8a2e4c02742309d2ee5b9703d125173cf550f\",\"music\":\"b26a13b5519313298894b86cea13fbeb37a89193d76a3cc126835fbb2296fab9\"}},\"encoded\":{\"duration_seconds\":10,\"encoded_frames\":300,\"width\":1080,\"height\":1920,\"audio_streams\":1,\"peak_db\":-4.3,\"mean_db\":-17.2},\"proof\":\"render_input_source_identity_plus_encoded_mix_probe\",\"individual_stems_verified\":false,\"preview_url\":\"https://media.chicagoshining.com/studio/previews/rec5wWC93FYeXiqRR/jobs/job-20261128215137-47da2732.mp4\",\"drive_file_id\":\"18zgVwxOsR_M-4Wn6-2w0cmlgJU2FHpeM\"},\"story\":{\"fingerprint\":\"20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9\",\"state\":\"verified\",\"url\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recsusqK58K0eP6z3/20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9.mp3\",\"text\":\"Look closer at Los Angeles Union Station, where geometric details and graceful arches make every arrival memorable.\",\"seconds\":6.502,\"sha256\":\"b2c3a880b80c85a1eb8cd02ee79d9332d0e963fb2f9b0c627c36b5963a0de24d\",\"creative_revision\":\"3159-market-story-v1\",\"previous_fingerprint\":\"1ac49c7889651b2a56fea685f1caf58aad4c6af2bf6ec184ac3586ecb4d8f236\",\"original_caption_sha256\":\"28e7a6fe431832fbd0293923265834fd1e4397e5329cfcb7a59ebbd1b60e758c\",\"original_script_sha256\":\"43a62dc6fc35cf8c2603605f00622ea76405d255bac302e3499cd48540d57a8a\"},\"output_status\":\"Approved for Publishing\",\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/recsusqK58K0eP6z3/20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9/b2c3a880b80c85a1eb8cd02ee79d9332d0e963fb2f9b0c627c36b5963a0de24d.mp3\",\"render_music\":\"https://drive.google.com/uc?export=download&id=17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X\",\"music_drive\":\"17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X\",\"expected_sha\":\"285310da9f244f826eed053b01109e15ecc9b6533d44bbf60d2da0266dbc9b9e\",\"expected_voice_url_sha\":\"8792f5a2a100ed38ddb67bd460f8a2e4c02742309d2ee5b9703d125173cf550f\",\"expected_music_url_sha\":\"b26a13b5519313298894b86cea13fbeb37a89193d76a3cc126835fbb2296fab9\",\"target_seconds\":10,\"known_creative_defect\":false}]")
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
    assert len(ROWS)==12 and len({r["n"] for r in ROWS})==12
    assert sum(r["story"] is not None for r in ROWS)==7
    assert all(url_digest(r["render_music"])==r["expected_music_url_sha"] and url_digest(r["render_voice"])==r["expected_voice_url_sha"] for r in ROWS)
    assert [r["n"] for r in ROWS if r["frames"]!=int(r["planned_frames"])]==[11237]
    assert [r["n"] for r in ROWS if r["known_creative_defect"]]==[11317]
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
    with resource_slot("recovery_media_stage",key="issue3096-twelve-audio-source-contract",limit=1,wait_seconds=0):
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
                    r.update(final_sha256=sha,preview_byte_identical_to_final=True,full_decode=True,frames=frames,seconds=seconds,width=width,height=height,duration_matches_plan=abs(seconds-x["target_seconds"])<.1 and frames==int(x["planned_frames"]))
                    ve=stem_evidence(mix,voice)
                    if not ve["proven"] and len(voice)<4*RATE:ve=short_voice_evidence(mix,voice)
                    if not ve["proven"] and len(voice)<3*RATE:ve=short_exact_voice(mix,voice)
                    direct=stem_evidence(mix,music);hits,lag=music_windows(mix,music)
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
                    r["release_ready"]=bool(r["music_signal_proven"] and r["voiceover_signal_proven"] and r["duration_matches_plan"] and width==1080 and height==1920 and x["output_status"]=="Approved for Publishing" and not x["known_creative_defect"] and proof)
                    r["disposition"]="verified_candidate_requires_hold_event_and_live_fence" if r["release_ready"] else ("creative_repair_required" if x["known_creative_defect"] else ("duration_revision_required" if not r["duration_matches_plan"] else ("music_duration_metadata_required" if not proof else "independent_stem_evidence_incomplete")))
                except Exception as e:
                    r["reason"]=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[a-z_]+",str(e)) else "bounded_probe_unavailable_"+type(e).__name__
                outputs.append(r)
    print("ISSUE3096_TWELVE_AUDIO_PROBES="+json.dumps({"outcomes":outputs,"verified":sum(x["verified"] for x in outputs),"production_writes":0,"provider_writes":0,"release_authorized":False},separators=(",",":")),flush=True)
if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]:synthetic();exact_contract_selftest()
    else:main()
