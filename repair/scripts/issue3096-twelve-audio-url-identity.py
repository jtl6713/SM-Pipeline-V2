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
ROWS=json.loads("[{\"n\":11188,\"rid\":\"recMGZQzWt5NDHQRR\",\"final\":\"https://drive.google.com/file/d/1_pMg5ovXfXgiva1a5FLuavBEFm5HF2Iu/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recHAiu7VkP4VRiUI/jobs/job-20261125012722-4d5a57d7.mp4\",\"frames\":1656,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=1Z_uaszJJbrYHlwN3a_LUIEOqcwapLcBp&export=download\",\"approval\":\"63f76c14-1d0e-4409-9c54-8b6af2e5f2e2\",\"approval_at\":\"2026-11-25T02:20:20.890Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recH2iWwVquEQUtia\",\"planned_frames\":\"1656\",\"expected_sha\":\"3a8d89caaad9186d176d2902b8f176f5ede10e52392724f0d54c5cb9c1610852\",\"expected_voice_sha\":\"984e1d38aecbda0dc3b0d400972a7733b6d03e20a622f2c6cbf13b9aa14629fb\",\"expected_music_input_sha\":\"cc22c7a36c7207b9e5d5a3af420a2673322815205f2b7b5855c04bbad25dfad4\",\"target_seconds\":55.2,\"render_voice\":\"https://drive.google.com/uc?id=1Z_uaszJJbrYHlwN3a_LUIEOqcwapLcBp&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"music_drive\":\"1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"story_sha\":null,\"story_fingerprint\":null,\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":false},{\"n\":11234,\"rid\":\"rec72bKqmIjLMs1gI\",\"final\":\"https://drive.google.com/file/d/1VG005RLKJKSS7rLPm6WFPwDf1t6n1VJr/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec72bKqmIjLMs1gI/jobs/job-20261128164934-1ff93426.mp4\",\"frames\":300,\"asset\":\"recu1x77Gy50AlYLI\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recG0b34XYwYWggTp/69e65eb8a0e00385ba952c8bfee7926fa8b6c6bc3562c2a3909e07718df71147.mp3\",\"approval\":\"a8789f6a-3f30-450e-9592-ef99caf52097\",\"approval_at\":\"2026-11-29T17:01:38.303Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recG0b34XYwYWggTp\",\"planned_frames\":\"300\",\"expected_sha\":\"3dabbb3f858b4261de2b5a4584657d84869943860fb2677d3cb5f73ab430e86f\",\"expected_voice_sha\":\"d360b2c3c664205b1d2e645b53a2b5089992e7fda10e31e6096923b98c705d33\",\"expected_music_input_sha\":\"f782b7cb74ef5be20c68ad15385379e32ed9067fb264c609e7d6868f94d0f106\",\"target_seconds\":10,\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/recG0b34XYwYWggTp/69e65eb8a0e00385ba952c8bfee7926fa8b6c6bc3562c2a3909e07718df71147/cd0cb1be22977b5eac37696e086b29e667d9c85ed9c0356734648dcd89028687.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"music_drive\":\"1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2\",\"story_sha\":\"cd0cb1be22977b5eac37696e086b29e667d9c85ed9c0356734648dcd89028687\",\"story_fingerprint\":\"69e65eb8a0e00385ba952c8bfee7926fa8b6c6bc3562c2a3909e07718df71147\",\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":false},{\"n\":11237,\"rid\":\"recXr2l859AnZkK1f\",\"final\":\"https://drive.google.com/file/d/1OQOKhg8eUdrIXRhPPj3-fq7JLTxN7EEK/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recDpIhU2YQzjNX8a/jobs/job-20261125154939-64d7cd09.mp4\",\"frames\":900,\"asset\":\"recGi7dAEYQpjJE1Y\",\"voice\":\"https://drive.google.com/uc?id=12JWSIHpxeRtKmz4LGt_9ZqQagKpBAndi&export=download\",\"approval\":\"c926cf36-e993-42c9-816c-b0366265641f\",\"approval_at\":\"2026-11-26T13:27:52.849Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recbjg7rXQCiA6DzY\",\"planned_frames\":\"501\",\"expected_sha\":\"20fc9cf73afc4e4998b64e371745919ecd0419cf8fd226407a430014be386679\",\"expected_voice_sha\":\"21d809f98379a28cadaa34cff7a518d28557ef01203800d43835524798be8e09\",\"expected_music_input_sha\":\"4ef72b4387813ec2a3e415da1803d7d2ee6a1b3dee83352ccae7270a952bc790\",\"target_seconds\":16.7,\"render_voice\":\"https://drive.google.com/uc?id=12JWSIHpxeRtKmz4LGt_9ZqQagKpBAndi&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI\",\"music_drive\":\"1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI\",\"story_sha\":null,\"story_fingerprint\":null,\"output_status\":\"Ready for Review\",\"creative_mismatch\":true},{\"n\":11246,\"rid\":\"rechGp2O1CBjGyetM\",\"final\":\"https://drive.google.com/file/d/1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4\",\"frames\":805,\"asset\":\"rec5ErssuFnUxfV3O\",\"voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:31.740Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recAdiURMeoS8VJnJ\",\"planned_frames\":\"805\",\"expected_sha\":\"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b\",\"expected_voice_sha\":\"7412f6c31756c67289dd9eb94b13fd62663f92e549da2b9cfe60fbb809bd6cc2\",\"expected_music_input_sha\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\",\"target_seconds\":26.833333333333332,\"render_voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"music_drive\":\"1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"story_sha\":null,\"story_fingerprint\":null,\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":false},{\"n\":11247,\"rid\":\"recKuxwvLaWscxH96\",\"final\":\"https://drive.google.com/file/d/1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4\",\"frames\":805,\"asset\":\"rec5ErssuFnUxfV3O\",\"voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:34.699Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recAdiURMeoS8VJnJ\",\"planned_frames\":\"805\",\"expected_sha\":\"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b\",\"expected_voice_sha\":\"7412f6c31756c67289dd9eb94b13fd62663f92e549da2b9cfe60fbb809bd6cc2\",\"expected_music_input_sha\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\",\"target_seconds\":26.833333333333332,\"render_voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"music_drive\":\"1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"story_sha\":null,\"story_fingerprint\":null,\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":false},{\"n\":11249,\"rid\":\"recgr10CGfPa5AsIM\",\"final\":\"https://drive.google.com/file/d/1EcuG21eFX8R7XkZYsexJy7fHmU0n-peb/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rechGp2O1CBjGyetM/jobs/job-20261126025808-942b43a1.mp4\",\"frames\":805,\"asset\":\"rec5ErssuFnUxfV3O\",\"voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:28.881Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recAdiURMeoS8VJnJ\",\"planned_frames\":\"805\",\"expected_sha\":\"31470d6a8939cae4ad113195874490f88f9075d1858753a102b447781895e83b\",\"expected_voice_sha\":\"7412f6c31756c67289dd9eb94b13fd62663f92e549da2b9cfe60fbb809bd6cc2\",\"expected_music_input_sha\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\",\"target_seconds\":26.833333333333332,\"render_voice\":\"https://drive.google.com/uc?id=1FiXJhu5RKxhHltm9TxgByMpvIGPyzmQ2&export=download\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"music_drive\":\"1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"story_sha\":null,\"story_fingerprint\":null,\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":false},{\"n\":11250,\"rid\":\"recDH1TiBHlR3kJ85\",\"final\":\"https://drive.google.com/file/d/1H1PINFfGGkI1gOjHx5lLl0pVzXDY4jZ1/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recDH1TiBHlR3kJ85/jobs/job-20261128182728-f71d1443.mp4\",\"frames\":300,\"asset\":\"rec5ErssuFnUxfV3O\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recAdiURMeoS8VJnJ/9362a08d77676c85b03fb4d40e2c0f5ae68b8e465216dc57d7384f5a0551e9f3.mp3\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:02:02.139Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recAdiURMeoS8VJnJ\",\"planned_frames\":\"300\",\"expected_sha\":\"5b5271a1124460be32dced6c5c61b1ced8c75aab1d048dcba2ae0dfe71610a87\",\"expected_voice_sha\":\"314137bc1e886ba83374301b2ad95429f657695b8168303de694559fa8bb00a5\",\"expected_music_input_sha\":\"4d597958bd09f15395b34f1d8c1387bb19fba7964a18b1752f31cf775c483553\",\"target_seconds\":10,\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/recAdiURMeoS8VJnJ/9362a08d77676c85b03fb4d40e2c0f5ae68b8e465216dc57d7384f5a0551e9f3/10a0bb0d6f85ff52208b7663a0f01bd4db10d9400c9226d027370909c965dc84.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"music_drive\":\"1Jn-L0bA6SxKiyXTTHuPDv5z6P_w8aiA6\",\"story_sha\":\"10a0bb0d6f85ff52208b7663a0f01bd4db10d9400c9226d027370909c965dc84\",\"story_fingerprint\":\"9362a08d77676c85b03fb4d40e2c0f5ae68b8e465216dc57d7384f5a0551e9f3\",\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":false},{\"n\":11262,\"rid\":\"receOfwtyngfyCboh\",\"final\":\"https://drive.google.com/file/d/1vzN1xcqNbBFw7lgdwMMBq7PUZBFEW7K5/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/receOfwtyngfyCboh/jobs/job-20261128180141-023bba1a.mp4\",\"frames\":300,\"asset\":\"recT49crfrhMVfZAQ\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec0gE5IoTuSoqy5E/cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7.mp3\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:31.580Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"rec0gE5IoTuSoqy5E\",\"planned_frames\":\"300\",\"expected_sha\":\"23af2a3cb8430cf03620bbf803a35ec67b4faca5cb1deb4da45babe4652d7a3b\",\"expected_voice_sha\":\"c264793be8345fafeecc0a00b71c20a9ed4b0e9ec959f88632df890651f28949\",\"expected_music_input_sha\":\"fb45f7bdc46df789cc17c2a589c5bd6ffa3c7272602253af385fdd1a030ddce9\",\"target_seconds\":10,\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/rec0gE5IoTuSoqy5E/cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7/8855207430ea046ae85e52808d23ca7cb3d3613c4cf1ebff33e303c868839b73.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1hADVgqH1x5TyPUPea5jruEIVUe45__ew\",\"music_drive\":\"1hADVgqH1x5TyPUPea5jruEIVUe45__ew\",\"story_sha\":\"8855207430ea046ae85e52808d23ca7cb3d3613c4cf1ebff33e303c868839b73\",\"story_fingerprint\":\"cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7\",\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":false},{\"n\":11263,\"rid\":\"recgCPmQEWy5cA5Nw\",\"final\":\"https://drive.google.com/file/d/1kYejq5tK9cy1nYo6VOLbx4Mj5E1-ALtu/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recgCPmQEWy5cA5Nw/jobs/job-20261128180244-8e8009e1.mp4\",\"frames\":300,\"asset\":\"recT49crfrhMVfZAQ\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec0gE5IoTuSoqy5E/cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7.mp3\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:34.328Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"rec0gE5IoTuSoqy5E\",\"planned_frames\":\"300\",\"expected_sha\":\"23af2a3cb8430cf03620bbf803a35ec67b4faca5cb1deb4da45babe4652d7a3b\",\"expected_voice_sha\":\"c264793be8345fafeecc0a00b71c20a9ed4b0e9ec959f88632df890651f28949\",\"expected_music_input_sha\":\"fb45f7bdc46df789cc17c2a589c5bd6ffa3c7272602253af385fdd1a030ddce9\",\"target_seconds\":10,\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/rec0gE5IoTuSoqy5E/cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7/8855207430ea046ae85e52808d23ca7cb3d3613c4cf1ebff33e303c868839b73.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1hADVgqH1x5TyPUPea5jruEIVUe45__ew\",\"music_drive\":\"1hADVgqH1x5TyPUPea5jruEIVUe45__ew\",\"story_sha\":\"8855207430ea046ae85e52808d23ca7cb3d3613c4cf1ebff33e303c868839b73\",\"story_fingerprint\":\"cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7\",\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":false},{\"n\":11317,\"rid\":\"recfrU5PjR5d5VwsR\",\"final\":\"https://drive.google.com/file/d/18kIYqnoqv7SrcJMAADXDl5BNoD7SN8rb/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recfrU5PjR5d5VwsR/jobs/job-20261128190808-9378785a.mp4\",\"frames\":300,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recQnOwB4Qg9FHIup/44025e7f5c36ee7be229c8bfc18f8a50c5a05956da5418d6c2ba41a3d0552ccb.mp3\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:02:04.599Z\",\"profile\":\"recpNlNn6U6eq0M9r\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recQnOwB4Qg9FHIup\",\"planned_frames\":\"300\",\"expected_sha\":\"288c50e0ab21ed988037e8a9ec709cd66c83e08752289f990d39c7d346109392\",\"expected_voice_sha\":\"eda8120f09cc4938dc65acebf4e7ae908e86bd1857a00f923d3930ab6de44337\",\"expected_music_input_sha\":\"cc22c7a36c7207b9e5d5a3af420a2673322815205f2b7b5855c04bbad25dfad4\",\"target_seconds\":10,\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/recQnOwB4Qg9FHIup/44025e7f5c36ee7be229c8bfc18f8a50c5a05956da5418d6c2ba41a3d0552ccb/3a4124902a171fe79989ee69f04d7d1c6c7286fda8688813b5460d83f3cc5753.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"music_drive\":\"1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p\",\"story_sha\":\"3a4124902a171fe79989ee69f04d7d1c6c7286fda8688813b5460d83f3cc5753\",\"story_fingerprint\":\"44025e7f5c36ee7be229c8bfc18f8a50c5a05956da5418d6c2ba41a3d0552ccb\",\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":true},{\"n\":11328,\"rid\":\"recihZZobVTvXDuer\",\"final\":\"https://drive.google.com/file/d/1zFxFRWeaXcuvx9jKFm6rm5XfJILjffjz/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recihZZobVTvXDuer/jobs/job-20261128215013-a341244a.mp4\",\"frames\":300,\"asset\":\"recx32QBVJGH4ImlH\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recsusqK58K0eP6z3/20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9.mp3\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:38.131Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recsusqK58K0eP6z3\",\"planned_frames\":\"300\",\"expected_sha\":\"285310da9f244f826eed053b01109e15ecc9b6533d44bbf60d2da0266dbc9b9e\",\"expected_voice_sha\":\"8792f5a2a100ed38ddb67bd460f8a2e4c02742309d2ee5b9703d125173cf550f\",\"expected_music_input_sha\":\"b26a13b5519313298894b86cea13fbeb37a89193d76a3cc126835fbb2296fab9\",\"target_seconds\":10,\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/recsusqK58K0eP6z3/20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9/b2c3a880b80c85a1eb8cd02ee79d9332d0e963fb2f9b0c627c36b5963a0de24d.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X\",\"music_drive\":\"17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X\",\"story_sha\":\"b2c3a880b80c85a1eb8cd02ee79d9332d0e963fb2f9b0c627c36b5963a0de24d\",\"story_fingerprint\":\"20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9\",\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":false},{\"n\":11329,\"rid\":\"rec5wWC93FYeXiqRR\",\"final\":\"https://drive.google.com/file/d/18zgVwxOsR_M-4Wn6-2w0cmlgJU2FHpeM/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec5wWC93FYeXiqRR/jobs/job-20261128215137-47da2732.mp4\",\"frames\":300,\"asset\":\"recx32QBVJGH4ImlH\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/recsusqK58K0eP6z3/20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9.mp3\",\"approval\":\"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e\",\"approval_at\":\"2026-11-29T17:01:28.887Z\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"parent_voice\":\"xVQH621DS3eyBYrseRt5\",\"content\":\"recsusqK58K0eP6z3\",\"planned_frames\":\"300\",\"expected_sha\":\"285310da9f244f826eed053b01109e15ecc9b6533d44bbf60d2da0266dbc9b9e\",\"expected_voice_sha\":\"8792f5a2a100ed38ddb67bd460f8a2e4c02742309d2ee5b9703d125173cf550f\",\"expected_music_input_sha\":\"b26a13b5519313298894b86cea13fbeb37a89193d76a3cc126835fbb2296fab9\",\"target_seconds\":10,\"render_voice\":\"http://127.0.0.1:3350/internal/story-audio/recsusqK58K0eP6z3/20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9/b2c3a880b80c85a1eb8cd02ee79d9332d0e963fb2f9b0c627c36b5963a0de24d.mp3\",\"music_url\":\"https://drive.google.com/uc?export=download&id=17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X\",\"music_drive\":\"17W55wNKYW1tJr2KHBjdFNUsMZy0QUh9X\",\"story_sha\":\"b2c3a880b80c85a1eb8cd02ee79d9332d0e963fb2f9b0c627c36b5963a0de24d\",\"story_fingerprint\":\"20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9\",\"output_status\":\"Approved for Publishing\",\"creative_mismatch\":false}]")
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

def url_identity(x,o,f):
    # v1 render contract hashes the URL string, not downloaded bytes.
    props=o.get("remotion_props") or {}
    story=f.get("Studio_Story_Voiceover_Receipt_JSON")
    story=json.loads(story) if isinstance(story,str) else story
    vu=(props.get("voiceover") or {}).get("url") or x["voice"]
    mu=(props.get("music") or {}).get("url") or f.get("Music_URL")
    receipt=f.get("Studio_Media_Contract_Receipt_JSON")
    receipt=json.loads(receipt) if isinstance(receipt,str) else receipt
    require(receipt["sha256"]==x["expected_sha"] and receipt["contract"]["input_source_hashes"]=={"voiceover":x["expected_voice_sha"],"music":x["expected_music_input_sha"]},"render_receipt_changed")
    require(vu==x["render_voice"] and mu==x["music_url"] and hashlib.sha256(vu.strip().encode()).hexdigest()==x["expected_voice_sha"] and hashlib.sha256(mu.strip().encode()).hexdigest()==x["expected_music_input_sha"],"render_url_identity_changed")
    if x["story_sha"]:
        require(story and story.get("state")=="verified" and story.get("url")==x["voice"] and story.get("sha256")==x["story_sha"] and story.get("fingerprint")==x["story_fingerprint"] and vu=="http://127.0.0.1:3350/internal/story-audio/"+x["content"]+"/"+x["story_fingerprint"]+"/"+x["story_sha"]+".mp3","story_source_identity_changed")
    return True

def brief_voice_evidence(mix,stem):
    # For 2-second Stories, find offset on the first half-second and
    # independently confirm three disjoint half-second windows. High
    # correlation/gain floors, no inference of absence from failure.
    block=RATE//2
    if min(len(mix),len(stem))<4*block:return {"proven":False,"windows":[],"lag_samples":0}
    # score() requires one second, so use a dedicated half-second evaluator.
    def half(start,lag,stride):
        lo=max(start,0,lag);hi=min(start+block,len(mix),len(stem)+lag)
        if hi-lo<block*0.8:return (0.,0.,0.)
        sy=sx=yy=xx=xy=0.;n=0
        for i in range(lo,hi,stride):
            y=mix[i];x=stem[i-lag];sy+=y;sx+=x;yy+=y*y;xx+=x*x;xy+=y*x;n+=1
        yy-=sy*sy/n;xx-=sx*sx/n;xy-=sy*sx/n
        if min(xx,yy)<=1e-12:return (0.,0.,0.)
        gain=xy/xx
        return xy/math.sqrt(xx*yy),gain,abs(gain)*math.sqrt(xx/n)
    lag=max(range(-MAX_LAG,MAX_LAG+1),key=lambda d:half(0,d,8)[0])
    values=[half(i*block,lag,1) for i in range(4)]
    good=all(c>=.42 and g>=.04 and rms>=.003 for c,g,rms in values)
    return {"proven":good,"windows":[{"seconds":i/2,"gain":g,"validation_correlation":c} for i,(c,g,rms) in enumerate(values)],"lag_samples":lag}

def tail_music_evidence(mix,music,voice_seconds,voice_proven):
    # Positive attribution only, on independent windows after verified voice.
    # Never infer that a missing voice is silence.
    if not voice_proven:return False
    start=int((voice_seconds+.35)*RATE)
    if min(len(mix),len(music))-start<4*RATE:return False
    lag=max(range(-MAX_LAG,MAX_LAG+1),key=lambda d:score(mix,music,start,start+RATE,d,12)[0])
    good=0
    for pos in range(start,min(len(mix),len(music))-2*RATE+1,2*RATE):
        first=score(mix,music,pos,pos+RATE,lag)
        second=score(mix,music,pos+RATE,pos+2*RATE,lag)
        if all(c>=.30 and g>=.025 and rms>=.002 for c,g,rms in (first,second)):good+=1
    return good>=2

def extra_synthetic():
    rng=random.Random(309612)
    voice=[rng.gauss(0,.12) for _ in range(2*RATE)]
    music=[rng.gauss(0,.10) for _ in range(10*RATE)]
    mix=[.8*(voice[i] if i<len(voice) else 0)+.30*music[i] for i in range(len(music))]
    assert brief_voice_evidence(mix,voice)["proven"]
    assert not brief_voice_evidence(music,voice)["proven"]
    assert tail_music_evidence(mix,music,2,True)
    assert not tail_music_evidence(mix,music,2,False)
    print("ISSUE3096_URL_AND_SHORT_STEM_METHOD=PASS")

def main():
    import requests
    from dotenv import load_dotenv
    synthetic(); extra_synthetic()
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
    with resource_slot("recovery_media_stage",key="issue3096-twelve-audio-url-identity",limit=1,wait_seconds=0):
        client=GoogleDriveClient()
        with tempfile.TemporaryDirectory() as td:
            for x in ROWS:
                r={"output":x["n"],"verified":False}
                try:
                    require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                    params={"output_number":"eq."+str(x["n"]),"limit":2,"select":"*"}
                    o=read("platform_outputs",params); f=o["error_messages"]
                    require(o["airtable_record_id"]==x["rid"] and o["final_file_url"]==x["final"] and o["studio_preview_url"]==x["preview"] and o["render_total_frames"]==x["frames"] and f.get("Selected_Music_Media_Asset_ID")==x["asset"] and f.get("SM_Factory_Supabase_Approval_Receipt",{}).get("request_id")==x["approval"] and o["output_status"]==x["output_status"] and o["review_status"]=="Approved" and not o["published_at"] and o["publish_hold_reason"]=="Music duration not verified; repair before rendering.","approved_revision_changed")
                    require(o["do_not_publish"] is False and o["auto_publish_enabled"] is True and o.get("publish_hold_released_at") and o.get("publish_hold_set_at") and o["publish_hold_released_at"]>o["publish_hold_set_at"],"release_state_changed")
                    require(o.get("content_item_airtable_id")==x["content"] and o["studio_effective_voiceover_mode"]=="Yes" and o["studio_effective_background_music_mode"]=="Yes","approved_revision_changed")
                    profile=read("content_profiles",{"id":"eq."+o["content_profile_id"],"select":"airtable_record_id,platform_setup","limit":2})
                    parent=read("content_items",{"id":"eq."+o["content_item_id"],"select":"airtable_record_id,extras","limit":2})
                    require(profile["airtable_record_id"]==x["profile"] and parent["airtable_record_id"]==x["content"] and profile["platform_setup"].get("Default_Narration_Voice_ID")==x["profile_voice"] and parent["extras"].get("Voice_ID")==x["parent_voice"] ,"profile_voice_changed")
                    require(float(f.get("Studio_Effective_Music_Start_Seconds",0))==0,"music_offset_changed")
                    r["render_url_identity_verified"]=url_identity(x,o,f)
                    require(f.get("Review_Decision_At")==x["approval_at"] and f.get("SM_Factory_Supabase_Approval_Receipt",{}).get("approved_at")==x["approval_at"],"approval_identity_changed")
                    a=read("media_assets",{"airtable_record_id":"eq."+x["asset"],"limit":2,"select":"*"})
                    m=a["metadata"];proof=m.get("music_duration_probe_v1") or {}
                    require(a["active"] is True and a["do_not_use"] is False and a["google_drive_file_id"]==x["music_drive"] and m["rights_status"] in ("Owned","Licensed","Public Domain") and (not proof or proof["drive_file_id"]==a["google_drive_file_id"]),"music_source_changed")
                    if x["asset"] not in cache:
                        data,mime=client.download_file(a["google_drive_file_id"])
                        require(str(mime).startswith("audio/") and len(data)==a["file_size_bytes"] and len(data)<=40*1024*1024 and (not proof or hashlib.sha256(data).hexdigest()==proof["sha256"]),"music_hash_changed")
                        p=Path(td)/(x["asset"]+".audio");p.write_bytes(data);cache[x["asset"]]=(pcm(p),hashlib.sha256(data).hexdigest());p.unlink()
                    data,mime=client.download_file(drive_id(x["final"]))
                    require(str(mime).startswith("video/") and 0<len(data)<=100*1024*1024,"final_bytes_invalid")
                    p=Path(td)/(str(x["n"])+".mp4");p.write_bytes(data)
                    r["final_sha256"]=hashlib.sha256(data).hexdigest()
                    require(r["final_sha256"]==x["expected_sha"],"encoded_receipt_hash_changed")
                    meta=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(p)],timeout=30))
                    v=[s for s in meta["streams"] if s["codec_type"]=="video"]; aud=[s for s in meta["streams"] if s["codec_type"]=="audio"]
                    require(len(v)==1 and len(aud)==1,"stream_count_invalid")
                    r.update(frames=int(v[0]["nb_frames"]),seconds=float(v[0]["duration"]),width=v[0]["width"],height=v[0]["height"],music_source_sha256=cache[x["asset"]][1],music_duration_proof_present=bool(proof))
                    mix=pcm(p)
                    hits,lag=music_windows(mix,cache[x["asset"]][0])
                    r.update(music_windows=hits,lag_seconds=lag,music_signal_proven=len(hits)>=2,source_duration_seconds=len(cache[x["asset"]][0])/RATE,planned_duration_seconds=float(x["target_seconds"]),duration_matches_plan=abs(r["seconds"]-float(x["target_seconds"]))<0.1,frames_match_approved=r["frames"]==x["frames"],voiceover_not_verified=True)
                    # Independent pinned narration and preview evidence; preserve successful
                    # final/music results even if either auxiliary read is unavailable.
                    try:
                        require(f.get("Voiceover_URL")==x["voice"],"voice_identity_changed")
                        vd=narration_source(client,x["voice"])
                        vp=Path(td)/(str(x["n"])+".voice")
                        vp.write_bytes(vd)
                        voice=pcm(vp); vp.unlink()
                        require(not x["story_sha"] or hashlib.sha256(vd).hexdigest()==x["story_sha"],"story_bytes_changed")
                        ve=stem_evidence(mix,voice)
                        if not ve["proven"] and len(voice)<4*RATE:
                            ve=short_voice_evidence(mix,voice) if len(voice)>=3*RATE else brief_voice_evidence(mix,voice)
                            r["short_voice_method"]=True
                        direct=stem_evidence(mix,cache[x["asset"]][0])
                        residual=stem_evidence(residual_after_voice(mix,voice,ve),cache[x["asset"]][0]) if not r.get("short_voice_method") else direct
                        r.update(voiceover_not_verified=not ve["proven"],voiceover_signal_proven=ve["proven"],voiceover_sha256=hashlib.sha256(vd).hexdigest(),voiceover_decoded_seconds=len(voice)/RATE,voiceover_evidence=ve,music_direct_evidence=direct,music_voice_residual_evidence=residual,music_signal_proven=bool(r["music_signal_proven"] or direct["proven"] or residual["proven"] or tail_music_evidence(mix,cache[x["asset"]][0],len(voice)/RATE,ve["proven"])))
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
                    r["parent_profile_voice_match"]=x["parent_voice"]==x["profile_voice"]
                    r["original_approved_voice_preserved"]=True
                    r["creative_mismatch_known"]=x["creative_mismatch"]
                    r["full_decode"]=subprocess.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(p),"-map","0:v:0","-map","0:a:0","-f","null","-"],capture_output=True,timeout=120).returncode==0
                    r["release_candidate"]=bool(r.get("music_signal_proven") and r.get("voiceover_signal_proven") and r.get("duration_matches_plan") and r.get("frames_match_approved") and r.get("preview_byte_identical_to_final") and r["render_url_identity_verified"] and not x["creative_mismatch"] and r["full_decode"] and r["source_duration_seconds"]>=r["planned_duration_seconds"] and r["width"]==1080 and r["height"]==1920)
                    r["release_ready"]=False # still requires source history/fence and reviewed atomic MAE
                    r["verified"]=True
                except Exception as e:
                    r["reason"]=str(e) if isinstance(e,ValueError) and str(e) in ("canonical_read_failed","canonical_identity_not_unique","approved_revision_changed","music_offset_changed","music_source_changed","music_hash_changed","final_bytes_invalid","final_drive_identity_invalid","stream_count_invalid","canonical_revision_changed","governor_unavailable","release_state_changed","profile_voice_changed","encoded_receipt_hash_changed") else "probe_unavailable"
                finally:
                    (Path(td)/(str(x["n"])+".mp4")).unlink(missing_ok=True)
                outputs.append(r)
    print("ISSUE3096_TWELVE_AUDIO_PROBES="+json.dumps({"outcomes":outputs,"verified":sum(x["verified"] for x in outputs),"production_writes":0,"provider_writes":0,"release_authorized":False}),flush=True)
if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]: synthetic(); extra_synthetic()
    else: main()
