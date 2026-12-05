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
ROWS=json.loads("[{\"n\":11279,\"rid\":\"recLDCj7yGlQdInJJ\",\"final\":\"https://drive.google.com/file/d/1xJcIkByaLsAU_U9tZprAA8zfNlaTfYfO/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recIPUcKbblldktuo/jobs/job-20261125120138-0cd73f47.mp4\",\"frames\":900,\"asset\":\"receQJXFhy6T5Q2XT\",\"voice\":\"https://drive.google.com/uc?id=1ZNKQ45eAYT_ZiHZ-S6e3D3sjUbgIucDz&export=download\",\"voice_seconds\":\"13.560454\",\"target_seconds\":\"30\",\"approval\":\"7871ea2c-aa48-44f3-be0b-697f11975974\",\"content\":\"recgBtukVbv5vAMzS\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"expected_sha\":\"8c03e92a49c65edc11fb6c77bff49920527e678842b56a3d5ab9c3620171e512\",\"expected_music_sha\":\"ccd74be097ae8af0c6b5a4d0620c82c7c276407e238af5a807c2478f12f15fbe\",\"expected_voice_sha\":\"cf36621db5c00a5b3646569a9b2e6bdc8846de977e7394865dad1a315d0d95ca\"},{\"n\":11232,\"rid\":\"rec6guUOaK2BWOI5U\",\"final\":\"https://drive.google.com/file/d/1LsOKr-i0vgCEZ1Y17NzqRptDzzI2HFUa/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec9QBtII1D3mQize/jobs/job-20261125065416-b41da04f.mp4\",\"frames\":900,\"asset\":\"recu1x77Gy50AlYLI\",\"voice\":\"https://drive.google.com/uc?id=1kC3r_zk6lcMQZRXUnT22mkaSmDOCmt19&export=download\",\"voice_seconds\":\"16.765\",\"target_seconds\":\"30\",\"approval\":\"070f376b-0754-4cbd-83a7-6acf69190004\",\"content\":\"recG0b34XYwYWggTp\",\"profile\":\"recpNlNn6U6eq0M9r\",\"expected_sha\":\"f2aac0c9ef21e3d36eb283ea1247cc2ef90d9a895e20d284c55ceabf7fb7336a\",\"expected_music_sha\":\"f782b7cb74ef5be20c68ad15385379e32ed9067fb264c609e7d6868f94d0f106\",\"expected_voice_sha\":\"95145d2ca70940599960e2b49a48a492066bec8e987ffb7b2fb0f6e1542fad91\"},{\"n\":11339,\"rid\":\"reccS9JI9e5j0nKUp\",\"final\":\"https://drive.google.com/file/d/13ihaa4b8iSrxBv2adbHWcxRUBsWOudu5/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recrYAgLe1h1HIWzs/jobs/job-20261125145346-0b0386cd.mp4\",\"frames\":900,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=1PJlDeoK6J7xJ_PnZLoJkXywKoxpe1gLi&export=download\",\"voice_seconds\":\"22.616236\",\"target_seconds\":\"30\",\"approval\":\"0f84471f-514e-4c8f-8096-345b4828111f\",\"content\":\"recs0vBdT1jmUIWL0\",\"profile\":\"recpNlNn6U6eq0M9r\",\"expected_sha\":\"cd86ecce9c3f01c117b6fa8fd3e3b70237ac2a778f15fa8f68ea29163eb80da8\",\"expected_music_sha\":\"cc22c7a36c7207b9e5d5a3af420a2673322815205f2b7b5855c04bbad25dfad4\",\"expected_voice_sha\":\"2a81b529796807fe00a5549ff98c2a0f0ae8397b533dbba589cc2091bb864eab\"},{\"n\":11314,\"rid\":\"rectAMY2i0IqdJijk\",\"final\":\"https://drive.google.com/file/d/16Gtwzi_U9f27o6iET6x3fb09JeFZbGYy/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recdO6F0E2rIsoUu6/jobs/job-20261125144127-c91288c5.mp4\",\"frames\":900,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=152c2-Ot0kEab3mP9IzHWRXlAUdKxtulo&export=download\",\"voice_seconds\":\"19.969161\",\"target_seconds\":\"30\",\"approval\":\"0f84471f-514e-4c8f-8096-345b4828111f\",\"content\":\"recQnOwB4Qg9FHIup\",\"profile\":\"recpNlNn6U6eq0M9r\",\"expected_sha\":\"49b8dfea9eef9f0e2ace5b36212ae667ddd6438d87f040c277c5443b2748fd18\",\"expected_music_sha\":\"cc22c7a36c7207b9e5d5a3af420a2673322815205f2b7b5855c04bbad25dfad4\",\"expected_voice_sha\":\"e8d0448c2c705f4c9c892aad3a9d91bafc6d3661750cd42344ce6603d9c5bece\"},{\"n\":11266,\"rid\":\"recdQfNKS3NDaeu5a\",\"final\":\"https://drive.google.com/file/d/17WH3ddVp-qvcmoCDGLjfP-aVgVPhLCmr/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recB1EBNPlsSH2wic/jobs/job-20261125132434-a0b2afff.mp4\",\"frames\":900,\"asset\":\"recu1x77Gy50AlYLI\",\"voice\":\"https://drive.google.com/uc?id=1lHPNwvW95PSxfXnPYIVqLdOVX4V0qsh3&export=download\",\"voice_seconds\":\"18.390204\",\"target_seconds\":\"30\",\"approval\":\"070f376b-0754-4cbd-83a7-6acf69190004\",\"content\":\"rec1LmWHV6VvfdXp0\",\"profile\":\"recgtK8Z7eNADNtVy\",\"expected_sha\":\"c120da85c993d9aba6b663734faf711787ff81c111576d2d848f8d514dae3a44\",\"expected_music_sha\":\"f782b7cb74ef5be20c68ad15385379e32ed9067fb264c609e7d6868f94d0f106\",\"expected_voice_sha\":\"cdf56825f6cc55953b1fabf264087c7e7d024e0848d710611cf14f8755b5ea39\"}]")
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
    with resource_slot("recovery_media_stage",key="issue3466-five-future-music-holds",limit=1,wait_seconds=0):
        client=GoogleDriveClient()
        with tempfile.TemporaryDirectory() as td:
            for x in ROWS:
                r={"output":x["n"],"verified":False}
                try:
                    require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                    params={"output_number":"eq."+str(x["n"]),"limit":2,"select":"*"}
                    o=read("platform_outputs",params); f=o["error_messages"]
                    require(o["airtable_record_id"]==x["rid"] and o["final_file_url"]==x["final"] and o["studio_preview_url"]==x["preview"] and o["render_total_frames"]==x["frames"] and f.get("Selected_Music_Media_Asset_ID")==x["asset"] and f.get("SM_Factory_Supabase_Approval_Receipt",{}).get("request_id")==x["approval"] and o["output_status"]=="Approved for Publishing" and o["review_status"]=="Approved" and not o["published_at"] and o["publish_hold_reason"]=="Music duration not verified; repair before rendering.","approved_revision_changed")
                    require(o["platform"]=="TikTok" and o["platform_output_type"]=="TikTok Video" and o["content_item_airtable_id"]==x["content"] and o["auto_publish_enabled"] is True and o["do_not_publish"] is False and o["studio_effective_background_music_mode"]=="Yes" and o["studio_effective_voiceover_mode"]=="Yes","approved_revision_changed")
                    profile=read("content_profiles",{"id":"eq."+o["content_profile_id"],"select":"airtable_record_id","limit":2})
                    require(profile["airtable_record_id"]==x["profile"],"approved_revision_changed")
                    require(float(f.get("Studio_Effective_Music_Start_Seconds",0))==0,"music_offset_changed")
                    a=read("media_assets",{"airtable_record_id":"eq."+x["asset"],"limit":2,"select":"*"})
                    m=a["metadata"];proof=m["music_duration_probe_v1"]
                    require(a["active"] is True and a["do_not_use"] is False and m["rights_status"] in ("Owned","Licensed","Public Domain") and proof["drive_file_id"]==a["google_drive_file_id"],"music_source_changed")
                    r.update(render_input_music_sha256=x["expected_music_sha"],music_raw_source_sha256=proof["sha256"],music_raw_hash_matches_render_input=proof["sha256"]==x["expected_music_sha"])
                    if x["asset"] not in cache:
                        data,mime=client.download_file(a["google_drive_file_id"])
                        require(str(mime).startswith("audio/") and len(data)==a["file_size_bytes"] and len(data)<=40*1024*1024 and hashlib.sha256(data).hexdigest()==proof["sha256"],"music_hash_changed")
                        p=Path(td)/(x["asset"]+".audio");p.write_bytes(data);cache[x["asset"]]=pcm(p);p.unlink()
                    data,mime=client.download_file(drive_id(x["final"]))
                    require(str(mime).startswith("video/") and 0<len(data)<=100*1024*1024,"final_bytes_invalid")
                    p=Path(td)/(str(x["n"])+".mp4");p.write_bytes(data)
                    r["final_sha256"]=hashlib.sha256(data).hexdigest()
                    require(r["final_sha256"]==x["expected_sha"],"final_hash_changed")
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
                        r.update(render_input_voice_sha256=x["expected_voice_sha"],voice_raw_hash_matches_render_input=hashlib.sha256(vd).hexdigest()==x["expected_voice_sha"])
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
                    r["signal_verified"]=bool(r.get("duration_matches_plan") and r.get("frames_match_approved") and r.get("music_signal_proven") and r.get("voiceover_signal_proven") and r.get("preview_byte_identical_to_final") and r["width"]==1080 and r["height"]==1920)
                    r["verified"]=bool(r["signal_verified"] and r.get("music_raw_hash_matches_render_input") and r.get("voice_raw_hash_matches_render_input"))
                except Exception as e:
                    r["reason"]=str(e) if isinstance(e,ValueError) and str(e) in ("canonical_read_failed","canonical_identity_not_unique","approved_revision_changed","music_offset_changed","music_source_changed","music_hash_changed","final_bytes_invalid","final_drive_identity_invalid","stream_count_invalid","canonical_revision_changed","governor_unavailable") else "probe_unavailable"
                finally:
                    (Path(td)/(str(x["n"])+".mp4")).unlink(missing_ok=True)
                outputs.append(r)
    print("ISSUE3466_MUSIC_PROBES="+json.dumps({"outcomes":outputs,"verified":sum(x["verified"] for x in outputs),"production_writes":0,"provider_writes":0,"release_authorized":False}),flush=True)
if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]: synthetic()
    else: main()
