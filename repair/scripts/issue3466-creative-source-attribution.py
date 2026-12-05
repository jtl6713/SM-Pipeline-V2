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


import os,re,tempfile
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
ROWS=[
 {"n":10835,"rid":"recgeicEbdlbmQiv5","content":"recPR0zMv6j27MZJz","profile":"recgtK8Z7eNADNtVy","final":"https://drive.google.com/file/d/1aWyb-OkXhJ9GwWkg3VWruTaivdms6pTL/view","sha":"cde325819144408f3341c23287637f9ab19aed9cd62c69332d91e49dd8d04875","approval":"62fab678-0133-42d3-ba62-52e998cbc243","voice":"https://drive.google.com/uc?id=1rVmSgGM1Hv44EbC50cNkGqRZ8s8X1vk2&export=download","music":"rec2Tv0guQNHkcACP","script":"Psst—Grand Central’s Whispering Gallery: stand at opposite corners under the arch, speak softly, and hear your voice carry across like a secret."},
 {"n":11307,"rid":"rec5Uan8VDPoYosN5","content":"recKTD3ZnQpNxxvgH","profile":"recpNlNn6U6eq0M9r","final":"https://drive.google.com/file/d/1aot32dcUKhOXRLXRfbPGkfV32nDLVlbX/view","sha":"251f1f52afcfccdcb53327c5384b72ba7ae387619258ab99933e7c8113e6eea8","approval":"c926cf36-e993-42c9-816c-b0366265641f","voice":"https://drive.google.com/uc?id=1vRS5O23HgdfrJZqCC8vDMlUwBxJUL_Hn&export=download","music":"recu1x77Gy50AlYLI","script":"A rapid-fire guide in 60 seconds—what to know before you hop on, how to ride like a local, and pro tips to make the most of your trip. Save this for later and share your favorite tip in the comments."}
]
ASSETS=["recwGeYxyVLmVvbMh","rec8B34T5hm0IhFLy","recVP0Pzgha82ni69","recLeW0HGVipUnwLY","recGk8hh5zGtIllsE","recUQPDisttIDqmKy","recolRVIYBB1M91c0","recU70P6yvAByRuMF"]
QUARANTINED="recGk8hh5zGtIllsE"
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


W,H=24,42
SIZE=W*H
def pixels(path,flt,one=False):
    cmd=["ffmpeg","-v","error","-nostdin","-i",str(path),"-an","-vf",flt,"-pix_fmt","gray","-f","rawvideo"]
    if one:cmd+=["-frames:v","1"]
    return subprocess.check_output(cmd+["-"],timeout=60)
def norm(p):
    # Use the inner 80% width and middle 70% height to reduce overlay
    # and border impact; multiple source crops account for pan/zoom.
    v=[p[y*W+x] for y in range(6,H-6) for x in range(2,W-2)]
    mu=sum(v)/len(v);d=math.sqrt(sum((x-mu)**2 for x in v))
    if d<1:return None
    return [(x-mu)/d for x in v]
def score_image(a,b):
    if a is None or b is None:return -1
    return sum(x*y for x,y in zip(a,b))
def image_vectors(path):
    out=[]
    # Fill crop and slight zoom/position variants. This is a sampled
    # similarity diagnostic, not original timeline or license evidence.
    for zoom in (1.0,0.90,0.80):
        filt="crop='min(iw,ih*9/16)*"+str(zoom)+"':'min(ih,iw*16/9)*"+str(zoom)+"'"
        raw=pixels(path,filt+f",scale={W}:{H}:flags=area,format=gray",True)
        if len(raw)==SIZE:out.append(norm(raw))
    # Some older review candidates used a blurred background and whole photo.
    raw=pixels(path,f"scale={W}:{H}:flags=area,format=gray",True)
    if len(raw)==SIZE:out.append(norm(raw))
    return out
def scene_audit(video,client,td):
    candidates={}
    rights={}
    hashes={}
    for rid in ASSETS:
        a=read("media_assets",{"airtable_record_id":"eq."+rid,"select":"airtable_record_id,asset_name,active,do_not_use,asset_status,google_drive_file_id,metadata","limit":2})
        require(a["metadata"].get("content_profile_airtable_id")=="recgtK8Z7eNADNtVy","source_profile_changed")
        require(a["metadata"].get("rights_status")=="Owned","source_rights_changed")
        data,mime=client.download_file(a["google_drive_file_id"])
        require(str(mime).startswith("image/") and 0<len(data)<=30*1024*1024,"source_image_invalid")
        path=Path(td)/(rid+".jpg");path.write_bytes(data)
        candidates[rid]=image_vectors(path)
        hashes[rid]=hashlib.sha256(data).hexdigest()
        rights[rid]={"name":a["asset_name"],"do_not_use":a["do_not_use"],"active":a["active"],"rights":a["metadata"].get("rights_status")}
    require(rights[QUARANTINED]["do_not_use"] is True,"quarantine_changed")
    groups={}
    for rid,digest in hashes.items():groups.setdefault(digest,[]).append(rid)
    # Collapse only cryptographically identical bytes, never merely similar images.
    unique={}
    for digest,ids in groups.items():
        representative=sorted(ids,key=lambda rid:(rights[rid]["do_not_use"] is True,rid))[0]
        unique[representative]=candidates[representative]
    raw=pixels(video,f"fps=30,scale={W}:{H}:flags=area,format=gray")
    require(len(raw)==900*SIZE,"frame_sample_count_invalid")
    frames=[]
    for i in range(len(raw)//SIZE):
        v=norm(raw[i*SIZE:(i+1)*SIZE])
        ranked=sorted(((max(score_image(v,t) for t in vectors),rid) for rid,vectors in unique.items() if vectors),reverse=True)
        (best,rid),(second,_)=ranked[:2]
        confident=best>=.85 and best-second>=.035
        frames.append({"frame":i,"asset":rid if confident else None,"best":rid,"score":round(best,4),"margin":round(best-second,4)})
    ordered=[]
    for f in frames:
        if not ordered or ordered[-1]["asset"]!=f["asset"]:
            ordered.append({"start_frame":f["frame"],"end_frame":f["frame"]+1,"asset":f["asset"]})
        else:ordered[-1]["end_frame"]=f["frame"]+1
    return {"samples":len(frames),"confident_samples":sum(bool(f["asset"]) for f in frames),"quarantined_confident_samples":sum(f["asset"]==QUARANTINED for f in frames),"quarantined_top_samples":sum(f["best"]==QUARANTINED for f in frames),"ordered_sample_segments":ordered,"candidates":rights,"source_sha256":hashes,"byte_identical_source_groups":[ids for ids in groups.values() if len(ids)>1],"minimum_score":min(f["score"] for f in frames),"minimum_margin":min(f["margin"] for f in frames),"exact_manifest_recovered":False}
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
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")=="supabase","canonical_runner_unavailable")
    results=[]
    with resource_slot("recovery_media_stage",key="issue3466-creative-source-attribution",limit=1,wait_seconds=0):
        client=GoogleDriveClient()
        with tempfile.TemporaryDirectory() as td:
            for x in ROWS:
                r={"output":x["n"],"verified":False}
                try:
                    require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                    params={"output_number":"eq."+str(x["n"]),"limit":2,"select":"*"}
                    o=read("platform_outputs",params);f=o["error_messages"];a=f.get("SM_Factory_Supabase_Approval_Receipt",{})
                    require(o["airtable_record_id"]==x["rid"] and o["content_item_airtable_id"]==x["content"] and a.get("profile_record_id")==x["profile"] and a.get("request_id")==x["approval"] and a.get("actor_provenance")=="authenticated_factory_submission" and o["final_file_url"]==x["final"] and o["publish_hold_reason"] and o["render_total_frames"]==900 and o["review_status"]=="Approved" and o["output_status"]=="Approved for Publishing" and not o["published_at"] and not o["platform_post_url"],"approved_revision_changed")
                    parent=read("content_items",{"airtable_record_id":"eq."+x["content"],"select":"airtable_record_id,extras","limit":2})
                    require(parent["extras"].get("Voiceover_Script")==x["script"] and parent["extras"].get("Voiceover_URL")==x["voice"],"narration_source_changed")
                    final,mime=client.download_file(drive_id(x["final"]))
                    require(str(mime).startswith("video/") and len(final)<=40*1024*1024 and hashlib.sha256(final).hexdigest()==x["sha"],"final_hash_changed")
                    vp=Path(td)/(str(x["n"])+".mp4");vp.write_bytes(final)
                    voice=narration_source(client,x["voice"]);voicep=Path(td)/(str(x["n"])+".voice.mp3");voicep.write_bytes(voice)
                    asset=read("media_assets",{"airtable_record_id":"eq."+x["music"],"select":"airtable_record_id,active,do_not_use,asset_name,google_drive_file_id,metadata","limit":2})
                    require(asset["active"] is True and asset["do_not_use"] is False and asset["metadata"].get("rights_status")=="Owned","music_library_rights_changed")
                    music,mime=client.download_file(asset["google_drive_file_id"]);require(str(mime).startswith("audio/") and len(music)<=40*1024*1024,"music_invalid")
                    sha=hashlib.sha256(music).hexdigest();probe=asset["metadata"].get("music_duration_probe_v1") or {}
                    require(probe.get("sha256")==sha and probe.get("drive_file_id")==asset["google_drive_file_id"],"music_probe_mismatch")
                    mp=Path(td)/(str(x["n"])+".music.mp3");mp.write_bytes(music)
                    mix=pcm(vp);v=pcm(voicep);m=pcm(mp)
                    ve=stem_evidence(mix,v);me=stem_evidence(mix,m);mr=stem_evidence(residual_after_voice(mix,v,ve),m)
                    r.update(final_sha256=x["sha"],narration_matches_saved_script=ve["proven"],voiceover_sha256=hashlib.sha256(voice).hexdigest(),voiceover_seconds=len(v)/RATE,voiceover_evidence=ve,music_source_sha256=sha,music_asset=x["music"],library_music_rights="Owned",music_signal_proven=me["proven"] or mr["proven"],music_direct_evidence=me,music_voice_residual_evidence=mr,narration_script_contains_60_seconds="60 seconds" in x["script"],transcript_independently_verified=False,audio_license_independently_verified=False)
                    if x["n"]==10835:r["scene_audit"]=scene_audit(vp,client,td)
                    require(read("platform_outputs",params)==o,"canonical_revision_changed")
                    r["verified"]=True
                except Exception as exc:
                    r["reason"]=str(exc) if isinstance(exc,ValueError) and str(exc) in ("approved_revision_changed","narration_source_changed","final_hash_changed","music_library_rights_changed","music_probe_mismatch","music_invalid","source_profile_changed","source_rights_changed","source_image_invalid","quarantine_changed","frame_sample_count_invalid","canonical_revision_changed","governor_unavailable") else "probe_unavailable"
                results.append(r)
    print("ISSUE3466_CREATIVE_SOURCE_PROOFS="+json.dumps({"outcomes":results,"verified":sum(r["verified"] for r in results),"production_writes":0,"provider_writes":0,"release_authorized":False},ensure_ascii=True),flush=True)
if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]:
        source_separation_synthetic()
        a=norm(bytes((i*19)%251 for i in range(SIZE)))
        assert score_image(a,a)>.999
        print("ISSUE3466_STATIC_PASS")
    else:main()
