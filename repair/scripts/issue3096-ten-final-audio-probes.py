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
ROWS=json.loads("[{\"n\":11195,\"rid\":\"recVBua7DyEmUQs8X\",\"final\":\"https://drive.google.com/file/d/1JBTPOn0IcMZI6ycUREjRN6DFZlTY2U-u/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recVBua7DyEmUQs8X/jobs/job-20261125013809-3f816b06.mp4\",\"frames\":1164,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=1KWZMJAhTLP6G63UC27CpdxFWBE-ASNO6&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"870162cd-7e8c-44b8-9fce-3aecbb1cfe52\"},{\"n\":11211,\"rid\":\"recfzLLFKupf9S2zq\",\"final\":\"https://drive.google.com/file/d/1SelSmNJ8wwDsuOdCoyY6w2hFnIIyYDCS/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec9LgdAyF0Ddu88i/jobs/job-20261125060421-40f949ff.mp4\",\"frames\":900,\"asset\":\"recu1x77Gy50AlYLI\",\"voice\":\"https://drive.google.com/uc?id=16phPq5L5mr527Ngst1yTIo9rNs3cel40&export=download\",\"voice_seconds\":\"15\",\"target_seconds\":\"30\",\"approval\":\"c0fb3276-7b4b-4490-8184-3bba5dede227\"},{\"n\":11221,\"rid\":\"recZYUkGnBDBJrsDf\",\"final\":\"https://drive.google.com/file/d/1MX4sp-Bg8Kkhp2lDyO761ahXHKTNM1o1/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recZYUkGnBDBJrsDf/jobs/job-20261125161502-dcfbbcd3.mp4\",\"frames\":300,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec1IvSP9aGeOQRfd/c794387245520b188bb45588addeb137cf4cc6237e5d7d2324b476f6b90ebfaa.mp3\",\"voice_seconds\":\"7.012\",\"target_seconds\":\"10\",\"approval\":\"070f376b-0754-4cbd-83a7-6acf69190004\"},{\"n\":11231,\"rid\":\"rec6ZCHaBK3OPtzOd\",\"final\":\"https://drive.google.com/file/d/1LsOKr-i0vgCEZ1Y17NzqRptDzzI2HFUa/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec9QBtII1D3mQize/jobs/job-20261125065416-b41da04f.mp4\",\"frames\":900,\"asset\":\"recu1x77Gy50AlYLI\",\"voice\":\"https://drive.google.com/uc?id=1kC3r_zk6lcMQZRXUnT22mkaSmDOCmt19&export=download\",\"voice_seconds\":\"15\",\"target_seconds\":\"30\",\"approval\":\"070f376b-0754-4cbd-83a7-6acf69190004\"},{\"n\":11236,\"rid\":\"recDpIhU2YQzjNX8a\",\"final\":\"https://drive.google.com/file/d/1OQOKhg8eUdrIXRhPPj3-fq7JLTxN7EEK/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recDpIhU2YQzjNX8a/jobs/job-20261125154939-64d7cd09.mp4\",\"frames\":900,\"asset\":\"recGi7dAEYQpjJE1Y\",\"voice\":\"https://drive.google.com/uc?id=12JWSIHpxeRtKmz4LGt_9ZqQagKpBAndi&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"c926cf36-e993-42c9-816c-b0366265641f\"},{\"n\":11256,\"rid\":\"rec6VUskSZmVWAFuY\",\"final\":\"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4\",\"frames\":900,\"asset\":\"receQJXFhy6T5Q2XT\",\"voice\":\"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"5dd2e5f2-c2cd-46a5-9958-584177b13bfe\"},{\"n\":11265,\"rid\":\"recdpFoKZso5MJvqP\",\"final\":\"https://drive.google.com/file/d/17WH3ddVp-qvcmoCDGLjfP-aVgVPhLCmr/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recB1EBNPlsSH2wic/jobs/job-20261125132434-a0b2afff.mp4\",\"frames\":900,\"asset\":\"recu1x77Gy50AlYLI\",\"voice\":\"https://drive.google.com/uc?id=1lHPNwvW95PSxfXnPYIVqLdOVX4V0qsh3&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"070f376b-0754-4cbd-83a7-6acf69190004\"},{\"n\":11313,\"rid\":\"recNSZat1EbYwKHYP\",\"final\":\"https://drive.google.com/file/d/16Gtwzi_U9f27o6iET6x3fb09JeFZbGYy/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recdO6F0E2rIsoUu6/jobs/job-20261125144127-c91288c5.mp4\",\"frames\":900,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=152c2-Ot0kEab3mP9IzHWRXlAUdKxtulo&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"c926cf36-e993-42c9-816c-b0366265641f\"},{\"n\":11315,\"rid\":\"rec14ac9uFPpXEwJ4\",\"final\":\"https://drive.google.com/file/d/16Gtwzi_U9f27o6iET6x3fb09JeFZbGYy/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recdO6F0E2rIsoUu6/jobs/job-20261125144127-c91288c5.mp4\",\"frames\":900,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=152c2-Ot0kEab3mP9IzHWRXlAUdKxtulo&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"0f84471f-514e-4c8f-8096-345b4828111f\"},{\"n\":11326,\"rid\":\"rec3ryKwcQbNcODCb\",\"final\":\"https://drive.google.com/file/d/1ydZzdOcuks9IyRhmC3d72MO0r6YVvSHM/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recf2NMDrZMXhQXA1/jobs/job-20261125172039-7d3402c0.mp4\",\"frames\":900,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=1CO6PKM5lxo3Quwsse374P7Ki6U_TvFyx&export=download\",\"voice_seconds\":\"15\",\"target_seconds\":\"30\",\"approval\":\"7871ea2c-aa48-44f3-be0b-697f11975974\"}]")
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
    with resource_slot("recovery_media_stage",key="issue3096-ten-final-audio-probes",limit=1,wait_seconds=0):
        client=GoogleDriveClient()
        with tempfile.TemporaryDirectory() as td:
            for x in ROWS:
                r={"output":x["n"],"verified":False}
                try:
                    require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                    params={"output_number":"eq."+str(x["n"]),"limit":2,"select":"*"}
                    o=read("platform_outputs",params); f=o["error_messages"]
                    require(o["airtable_record_id"]==x["rid"] and o["final_file_url"]==x["final"] and o["studio_preview_url"]==x["preview"] and o["render_total_frames"]==x["frames"] and f.get("Selected_Music_Media_Asset_ID")==x["asset"] and f.get("SM_Factory_Supabase_Approval_Receipt",{}).get("request_id")==x["approval"] and o["output_status"]=="Approved for Publishing" and o["review_status"]=="Approved" and not o["published_at"] and o["publish_hold_reason"]=="Music duration not verified; repair before rendering.","approved_revision_changed")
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
                        direct=stem_evidence(mix,cache[x["asset"]])
                        residual=stem_evidence(residual_after_voice(mix,voice,ve),cache[x["asset"]])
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
                    r["verified"]=True
                except Exception as e:
                    r["reason"]=str(e) if isinstance(e,ValueError) and str(e) in ("canonical_read_failed","canonical_identity_not_unique","approved_revision_changed","music_offset_changed","music_source_changed","music_hash_changed","final_bytes_invalid","final_drive_identity_invalid","stream_count_invalid","canonical_revision_changed","governor_unavailable") else "probe_unavailable"
                finally:
                    (Path(td)/(str(x["n"])+".mp4")).unlink(missing_ok=True)
                outputs.append(r)
    print("ISSUE3096_MUSIC_PROBES="+json.dumps({"outcomes":outputs,"verified":sum(x["verified"] for x in outputs),"production_writes":0,"provider_writes":0,"release_authorized":False}),flush=True)
if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]: synthetic()
    else: main()
