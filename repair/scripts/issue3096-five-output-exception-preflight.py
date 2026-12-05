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

# Exact five-output exception preflight: proof generation only; no authorization or mutation.
import os,re,tempfile,datetime,urllib.parse
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
MANIFEST=json.loads("{\"version\":\"3096-selective-duplicate-risk-preflight-v1\",\"authorization_issue_comment\":7263301867,\"provider_audit_run\":46314331998,\"provider_audit_artifact\":15330844377,\"approval_limit\":5,\"rows\":[{\"output_number\":6096,\"rid\":\"recqtFaNF31vpwVDg\",\"profile\":\"recF7UAn0LkMZZrWZ\",\"parent\":\"rec2xBmyeUusQRcZu\",\"media_url\":\"https://media.chicagoshining.com/studio/previews/recYGFQE4FymkG1av/jobs/job-20261019061507-c45057b8.mp4\",\"final_url\":\"https://drive.google.com/file/d/1dwz4mRNz7NXn-AsEQvRvh7SEhPDMutU1/view\",\"approved_at\":\"2026-10-19T10:31:28.619Z\",\"preview_at\":\"2026-10-19T06:16:28.860Z\",\"attempt_at\":\"2026-10-19T10:31:31.000Z\",\"started_at\":\"2026-10-19T10:31:31.000Z\",\"scheduled_post_date\":\"2026-11-23 13:30:00+00\",\"output_title\":\"GCM Breakfast Dash\",\"composition\":\"ChicagoShiningPhotoSequence\",\"format\":\"Vertical Short Video\",\"studio_output_type\":\"Short\",\"n\":6096,\"status\":\"exception_candidate\",\"voice_required\":\"Yes\",\"music_required\":\"Yes\",\"target_duration\":\"30\",\"voice_source\":\"https://drive.google.com/uc?id=1_-AxxS3Oo3tm1fgqBUCde7FwKUPB5vuY&export=download\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"source_voice\":null,\"selected_assets\":false},{\"output_number\":6330,\"rid\":\"recihhBFBVmNvvKl0\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent\":\"recoPy3O7HKKb5UNa\",\"media_url\":\"https://media.chicagoshining.com/studio/previews/recMRHRZ6jxObzIlq/jobs/job-20261019161441-c49a5668.mp4\",\"final_url\":\"https://drive.google.com/file/d/1AOLTYX53AAo9lmJq76Mr_rGFyMZ9oQ7g/view\",\"approved_at\":\"2026-10-20T01:52:39.834Z\",\"preview_at\":\"2026-10-19T16:16:02.812Z\",\"attempt_at\":\"2026-10-20T01:52:52.000Z\",\"started_at\":\"2026-10-20T01:52:52.000Z\",\"scheduled_post_date\":\"2026-11-23 11:30:00+00\",\"output_title\":\"Chicago River, Chicago, IL\",\"composition\":\"ChicagoShiningPhotoSequence\",\"format\":\"Vertical Short Video\",\"studio_output_type\":\"Short\",\"n\":6330,\"status\":\"exception_candidate\",\"voice_required\":\"Yes\",\"music_required\":\"Yes\",\"target_duration\":null,\"voice_source\":\"https://drive.google.com/uc?id=1H4fdMZavVASNNmlNj15YWYRvihdDyXRq&export=download\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"source_voice\":null,\"selected_assets\":false},{\"output_number\":7052,\"rid\":\"recVSCpE6R1cJUREd\",\"profile\":\"recgtK8Z7eNADNtVy\",\"parent\":\"recOZ2pKgUY6jbxtD\",\"media_url\":\"https://media.chicagoshining.com/studio/previews/recsZGN5jWzbb27vj/jobs/job-20261020005937-17c069bf.mp4\",\"final_url\":\"https://drive.google.com/file/d/1eDn0s9DeQighCK63-dhowff384b9QghA/view\",\"approved_at\":\"2026-10-20T01:25:15.246Z\",\"preview_at\":\"2026-10-20T01:01:03.745Z\",\"attempt_at\":\"2026-10-20T01:25:20.000Z\",\"started_at\":\"2026-10-20T01:25:20.000Z\",\"scheduled_post_date\":\"2026-11-25 10:30:00+00\",\"output_title\":\"Stand Right, Walk Left?\",\"composition\":\"ChicagoShiningPhotoSequence\",\"format\":\"Vertical Short Video\",\"studio_output_type\":\"Short\",\"n\":7052,\"status\":\"exception_candidate\",\"voice_required\":\"Yes\",\"music_required\":\"Yes\",\"target_duration\":\"37.059\",\"voice_source\":\"https://drive.google.com/uc?id=16zWFAH8hI6TDmhP24B93ZkPjvP8nfAk5&export=download\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"source_voice\":null,\"selected_assets\":false},{\"output_number\":7071,\"rid\":\"recXkErYPz9yQVynr\",\"profile\":\"recgtK8Z7eNADNtVy\",\"parent\":\"recKkPuASTXs4eMMe\",\"media_url\":\"https://media.chicagoshining.com/studio/previews/recuxDulJGOCYcBCh/jobs/job-20261020010907-1ca24a9f.mp4\",\"final_url\":\"https://drive.google.com/file/d/1bFkichDIxCfbbWKQ8MWJpQHcLh8U4xw6/view\",\"approved_at\":\"2026-10-20T01:25:19.359Z\",\"preview_at\":\"2026-10-20T01:10:30.003Z\",\"attempt_at\":\"2026-10-20T01:25:25.000Z\",\"started_at\":\"2026-10-20T01:25:25.000Z\",\"scheduled_post_date\":\"2026-11-25 16:30:00+00\",\"output_title\":\"Tap-To-Pay Subway Tips\",\"composition\":\"ChicagoShiningPhotoSequence\",\"format\":\"Vertical Short Video\",\"studio_output_type\":\"Short\",\"n\":7071,\"status\":\"exception_candidate\",\"voice_required\":\"Yes\",\"music_required\":\"Yes\",\"target_duration\":\"17.369\",\"voice_source\":\"https://drive.google.com/uc?id=1UcwMi44INjjiNeczqFksrhOIq2BGGxyL&export=download\",\"profile_voice\":\"hv8WzBOrsvuSUeIQGOCM\",\"source_voice\":null,\"selected_assets\":false},{\"output_number\":7819,\"rid\":\"rec0DFc1iYQcrZSlp\",\"profile\":\"recT2rbKX3MF7cVFU\",\"parent\":\"reczBmJv9oE7jj4AL\",\"media_url\":\"https://media.chicagoshining.com/studio/previews/rec9UMOmPNzkwYk7A/jobs/job-20261020061757-a325d68f.mp4\",\"final_url\":\"https://drive.google.com/file/d/1YKMczz8NA-acrKzsw02fAQzbJgaO8CDt/view\",\"approved_at\":\"2026-10-20T23:42:16.632Z\",\"preview_at\":\"2026-10-20T06:18:52.030Z\",\"attempt_at\":\"2026-10-21T00:08:54.000Z\",\"started_at\":\"2026-10-21T00:08:54.000Z\",\"scheduled_post_date\":\"2026-11-29 17:30:00+00\",\"output_title\":\"Chinatown Steam and Buns\",\"composition\":\"ChicagoShiningPhotoSequence\",\"format\":\"Vertical Short Video\",\"studio_output_type\":\"Short\",\"n\":7819,\"status\":\"exception_candidate\",\"voice_required\":\"Yes\",\"music_required\":\"Yes\",\"target_duration\":\"30\",\"voice_source\":\"https://drive.google.com/uc?id=1l69TgjakAtvXbAKgAbYZlI8wc59Xg5Pv&export=download\",\"profile_voice\":\"xVQH621DS3eyBYrseRt5\",\"source_voice\":null,\"selected_assets\":false}]}")
ROWS=MANIFEST["rows"]
def require(v,reason):
    if not v: raise ValueError(reason)
def stamp(v):
    return datetime.datetime.fromisoformat(str(v).replace("Z","+00:00"))
def sha(b):return hashlib.sha256(b).hexdigest()
def drive_id(url):
    p=urllib.parse.urlparse(url)
    if p.scheme!="https" or p.hostname!="drive.google.com" or p.username or p.password:return None
    a=re.fullmatch(r"/file/d/([A-Za-z0-9_-]+)/view",p.path)
    if a:return a.group(1)
    if p.path=="/uc":
        v=urllib.parse.parse_qs(p.query).get("id",[])
        if len(v)==1 and re.fullmatch(r"[A-Za-z0-9_-]{10,}",v[0]):return v[0]
    return None
def cdn_ok(url):
    p=urllib.parse.urlparse(url)
    return p.scheme=="https" and p.hostname=="media.chicagoshining.com" and not p.username and not p.password and not p.query and not p.fragment and re.fullmatch(r"/studio/previews/rec[A-Za-z0-9]{14}/jobs/job-[A-Za-z0-9-]+\.mp4",p.path)
def source_identity(r,m):
    b=r.get("error_messages") or {}
    return (r.get("airtable_record_id")==m["rid"] and r.get("content_item_airtable_id")==m["parent"]
        and r.get("output_number")==m["n"] and r.get("platform")=="YouTube" and r.get("platform_output_type")=="YouTube Short"
        and r.get("output_title")==m["output_title"] and r.get("output_status")=="Approved for Publishing"
        and r.get("review_status")=="Approved" and r.get("publish_status")=="Ready to Schedule"
        and r.get("publish_method")=="Automated" and r.get("auto_publish_enabled") is True and r.get("do_not_publish") is False
        and r.get("publish_retry_eligible") is not False and not r.get("test_run_id") and not r.get("publish_hold_reason")
        and not r.get("publish_hold_set_at") and not r.get("publish_hold_released_at") and not r.get("published_at")
        and not r.get("platform_post_url") and not r.get("platform_publish_response") and not r.get("platform_publish_response_text")
        and not r.get("publish_next_retry_at") and r.get("render_status")=="Rendered" and r.get("youtube_stage")=="YT1"
        and not any(b.get(k) for k in ("YouTube_Video_ID","Platform_Post_ID","Platform_Media_ID","Publish_Locked_By","Publish_Locked_At","Studio_Overdue_MAE_Recovery_Receipt","SM_3159_Outage_MAE_Receipt"))
        and r.get("final_file_url")==m["final_url"] and r.get("publish_asset_url")==m["media_url"]
        and b.get("Review_Decision_At")==m["approved_at"] and b.get("Studio_Preview_Updated_At")==m["preview_at"]
        and b.get("Last_Publish_Attempt_At")==m["attempt_at"] and b.get("Publish_Started_At")==m["started_at"]
        and b.get("YouTube_Upload_Status")=="Ready" and b.get("YouTube_Package_Status")=="Ready"
        and stamp(r["scheduled_post_date"])==stamp(m["scheduled_post_date"])
        and stamp(b["Studio_Preview_Updated_At"])<stamp(b["Review_Decision_At"])<stamp(b["Publish_Started_At"]))
def negative_fixtures():
    m=ROWS[0];assert len(ROWS)==len({r["rid"] for r in ROWS})==5
    assert {r["n"] for r in ROWS}=={6096,6330,7052,7071,7819}
    assert all(drive_id(r["final_url"]) and cdn_ok(r["media_url"]) for r in ROWS)
    assert not drive_id("https://drive.google.com.evil/file/d/fake/view") and not cdn_ok("https://media.chicagoshining.com.evil/studio/previews/x")
    assert not source_identity({},m)
    print("FIVE_EXACT_IDENTITY_AND_HOST_FIXTURES=PASS")
def read(table,params):
    import requests
    k=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    res=requests.get(PROJECT+"/rest/v1/"+table,params=params,headers={"apikey":k,"Authorization":"Bearer "+k},timeout=20)
    require(res.ok,"canonical_read_failed")
    a=res.json();require(isinstance(a,list) and len(a)==1,"canonical_identity_not_unique")
    return a[0]
def cdn_bytes(url):
    import requests
    require(cdn_ok(url),"cdn_identity_invalid")
    with requests.get(url,stream=True,allow_redirects=False,timeout=(15,30)) as r:
        require(r.status_code==200 and r.headers.get("Content-Type","").startswith("video/"),"cdn_media_unavailable")
        data=bytearray()
        for chunk in r.iter_content(262144):
            data.extend(chunk);require(len(data)<=128*1024*1024,"cdn_budget_exceeded")
        return bytes(data)
def probe(data,p):
    p.write_bytes(data)
    a=json.loads(subprocess.run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(p)],capture_output=True,check=True,timeout=35).stdout)
    v=[x for x in a["streams"] if x["codec_type"]=="video"];au=[x for x in a["streams"] if x["codec_type"]=="audio"]
    require(len(v)==1 and len(au)==1 and v[0]["width"]*16==v[0]["height"]*9,"vertical_video_audio_contract_failed")
    dur=float(a["format"]["duration"]);require(3<=dur<=180,"duration_invalid")
    subprocess.run(["ffmpeg","-v","error","-xerror","-nostdin","-i",str(p),"-map","0:v:0","-map","0:a:0","-f","null","-"],capture_output=True,check=True,timeout=120)
    return {"duration_seconds":dur,"width":v[0]["width"],"height":v[0]["height"],"decode_verified":True}
def main():
    negative_fixtures()
    import requests
    from dotenv import load_dotenv
    require((BASE/".env").is_file(),"runner_env_missing");load_dotenv(BASE/".env",override=False)
    if not os.getenv("PORT","").strip():os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_runner_output_read_source")=="supabase","canonical_runner_unavailable")
    out=[]
    with resource_slot("recovery_media_stage",key="issue3096-five-output-exception-preflight",limit=1,wait_seconds=0):
        for m in ROWS:
            result={"output":m["n"],"rid":m["rid"],"media_quality_verified":False,"scheduling_authorized":False}
            try:
                require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                r=read("platform_outputs",{"output_number":"eq."+str(m["n"]),"select":"*","limit":2})
                require(source_identity(r,m),"original_row_or_approval_changed")
                pr=read("content_profiles",{"id":"eq."+r["content_profile_id"],"select":"id,airtable_record_id,platform_setup","limit":2})
                parent=read("content_items",{"id":"eq."+r["content_item_id"],"select":"id,airtable_record_id,extras,preferred_music_asset_id","limit":2})
                require(pr["airtable_record_id"]==m["profile"] and parent["airtable_record_id"]==m["parent"],"owner_identity_changed")
                ex=parent.get("extras") or {};profile=pr.get("platform_setup") or {}
                require(ex.get("Voiceover_URL")==m["voice_source"] and profile.get("Default_Narration_Voice_ID")==m["profile_voice"],"source_voice_changed")
                g=GoogleDriveClient()
                data,mime=g.download_file(drive_id(m["final_url"]))
                require(str(mime).startswith("video/") and 12<len(data)<=128*1024*1024,"drive_media_unavailable")
                cdn=cdn_bytes(m["media_url"])
                result.update({"byte_match":sha(data)==sha(cdn),"final_sha256":sha(data),"media_bytes":len(data)})
                require(result["byte_match"],"drive_cdn_bytes_differ")
                with tempfile.TemporaryDirectory() as td:
                    p=Path(td)/"exact.mp4";result.update(probe(data,p))
                    target=m["target_duration"]
                    result["duration_target_verified"]=bool(target and abs(float(target)-result["duration_seconds"])<=0.5)
                    v=drive_id(m["voice_source"])
                    if v:
                        audio,mt=g.download_file(v)
                        require(0<len(audio)<=32*1024*1024,"voice_source_size_invalid")
                        s=Path(td)/"voice.mp3";s.write_bytes(audio)
                        ve=stem_evidence(pcm(p),pcm(s))
                        result["original_voice_stem_correlated"]=ve["proven"]
                        result["voice_validation_windows"]=len(ve["windows"])
                    else:result["original_voice_stem_correlated"]=False
                    # Matching the historical stem is not speaker identity. Missing
                    # provenance, required music selection and exact target cannot
                    # be inferred from non-silence or human approval alone.
                    result["profile_voice_provenance"]=bool(ex.get("Voiceover_Voice_ID") and ex["Voiceover_Voice_ID"]==profile.get("Default_Narration_Voice_ID"))
                    result["music_source_identified"]=bool(parent.get("preferred_music_asset_id"))
                    result["selected_source_manifest_present"]=bool(r.get("render_clip_list") and r.get("selected_assets"))
                require(r==read("platform_outputs",{"output_number":"eq."+str(m["n"]),"select":"*","limit":2}),"canonical_row_changed")
                result["original_approval_preserved"]=True
                result["reason"]="full_quality_and_provider_operation_proof_pending"
            except ValueError as e:result["reason"]=str(e)
            except Exception as e:result["reason"]="bounded_media_probe_failed_"+type(e).__name__
            out.append(result)
            require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    print("ISSUE3096_FIVE_PREFLIGHT="+json.dumps({"outcomes":out,"read_only":True,"production_writes":0,"provider_writes":0,"scheduling_authorized":False},separators=(",",":")))
if __name__=="__main__":
    if "--synthetic" in sys.argv:negative_fixtures()
    else:main()
