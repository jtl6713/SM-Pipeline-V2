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

# Exact owner-accepted candidate, no new generation or TikTok submission.
CANDIDATE="1Y-2fbH2bfKZDRusYsf3aKSbuyHgLK3An"
SHA="07d36cb552fd0e051c6c5a0b3ac785ab80f703194de87c29a0d956b80abbfe32"
AUDIO="1RZ2Mjg97XOJ9nCfHNkIinRa_JICmQGV2"
AUDIO_SHA="3965724e804537538d2a2023cf3e37000f35e400d90d854c013cad3a317a7fcb"
ACCEPTANCE="Studio_3466_Metromover_Owner_Acceptance_v1"
PROMOTION="Studio_3466_Metromover_Promotion_Proof_v1"
PREVIEW_KEY="studio/previews/rec5Uan8VDPoYosN5/approved-repair/"+SHA+".mp4"
PREVIEW_URL="https://media.chicagoshining.com/"+PREVIEW_KEY
def accept(o):
    e=gate(o);a=e.get(ACCEPTANCE) or {};p=e.get(KEY) or {}
    require(a.get("creative_accepted") is True and a.get("source")=="owner_chat_review" and a.get("file_id")==CANDIDATE and a.get("sha256")==SHA and a.get("promotion_pending") is True and a.get("factory_submission_claimed") is False and a.get("publishing_authorized") is False,"owner_acceptance_missing")
    require(p.get("state")=="private_review_ready" and p.get("video")=={"file_id":CANDIDATE,"sha256":SHA,"bytes":5335660} and p.get("audio")=={"file_id":AUDIO,"sha256":AUDIO_SHA,"bytes":177258} and p.get("new_voice_signal_proven") is True and p.get("old_voice_signal_proven") is False and p.get("music_signal_proven") is True and p.get("visual_order_preserved") is True,"candidate_proof_changed")
    require([(c.get("asset_id"),c.get("variant_drive_id"),c.get("start_frame"),c.get("frames")) for c in p.get("source_manifest",[])]==SCENES,"candidate_source_order_changed")
    return e
def probe(path):
    return json.loads(subprocess.check_output(["ffprobe","-v","error","-count_frames","-show_streams","-show_format","-of","json",str(path)],timeout=90))
def verify_preview(data):
    import requests
    with requests.get(PREVIEW_URL,headers={"Range":"bytes=0-0"},allow_redirects=False,timeout=30) as r:
        require(r.status_code==206 and r.headers.get("Content-Range")=="bytes 0-0/5335660" and r.content==data[:1] and r.headers.get("Content-Type","").startswith("video/mp4"),"preview_range_failed")
    require(bounded_cdn(PREVIEW_URL,len(data),"video/mp4")==data,"preview_full_hash_failed")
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
    from integrations.r2_upload import R2UploadClient
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")=="supabase","canonical_runner_unavailable")
    with resource_slot("recovery_media_stage",key="issue3466-metromover-approved-promotion",limit=1,wait_seconds=0):
        o=read("platform_outputs",params());e=accept(o);canonical_profile(o);absent_claim()
        client=GoogleDriveClient()
        video,mime=client.download_file(CANDIDATE)
        require(str(mime).startswith("video/") and len(video)==5335660 and digest(video)==SHA,"accepted_bytes_changed")
        voice,mime=client.download_file(AUDIO)
        require(str(mime).startswith("audio/") and len(voice)==177258 and digest(voice)==AUDIO_SHA,"accepted_voice_changed")
        old,mime=client.download_file(OLD_FILE)
        require(str(mime).startswith("video/") and digest(old)==OLD_SHA,"original_backup_changed")
        music=read("media_assets",{"airtable_record_id":"eq."+MUSIC_ID,"select":"airtable_record_id,active,do_not_use,google_drive_file_id,metadata","limit":2})
        require(music["active"] is True and music["do_not_use"] is False and music["google_drive_file_id"]==MUSIC_FILE and music["metadata"].get("rights_status")=="Owned","music_authority_changed")
        with tempfile.TemporaryDirectory() as td:
            v=Path(td)/"accepted.mp4";v.write_bytes(video)
            streams=probe(v);vs=[s for s in streams["streams"] if s["codec_type"]=="video"];au=[s for s in streams["streams"] if s["codec_type"]=="audio"]
            require(len(vs)==len(au)==1 and vs[0]["codec_name"]=="h264" and au[0]["codec_name"]=="aac" and int(vs[0]["nb_read_frames"])==900 and vs[0]["width"]==1080 and vs[0]["height"]==1920 and abs(float(streams["format"]["duration"])-30)<.1,"media_contract_failed")
        # Content-addressed preview; never overwrite an existing mismatched object.
        require(read("platform_outputs",params())==o,"revision_changed_before_staging")
        with requests.get(PREVIEW_URL,stream=True,allow_redirects=False,timeout=30) as resp:
            status=resp.status_code
        if status==404:
            require(not circuit_open() and not recovery_read_only_active(),"governor_unavailable")
            R2UploadClient().put_object(PREVIEW_KEY,video,"video/mp4")
        else:
            require(status==200,"preview_existing_state_ambiguous")
        verify_preview(video)
        require(read("platform_outputs",params())==o,"revision_changed_during_staging")
        proof={"version":"3466-metromover-promotion-proof-v1","output_record_id":OID,"file_id":CANDIDATE,"sha256":SHA,"bytes":len(video),"voice_file_id":AUDIO,"voice_sha256":AUDIO_SHA,"preview_url":PREVIEW_URL,"preview_key":PREVIEW_KEY,"full_byte_match":True,"range_verified":True,"frames":900,"duration_seconds":30,"width":1080,"height":1920,"original_backup_verified":True,"original_final_sha256":OLD_SHA,"creative_accepted":True,"schedule_changed":False,"hold_changed":False,"provider_writes":0,"verified_at":now()}
        print("ISSUE3466_METROMOVER_PROMOTION_PROOF="+json.dumps(proof),flush=True)
if __name__=="__main__":
    if sys.argv[1:]==["--synthetic"]:
        assert PREVIEW_KEY.endswith(SHA+".mp4")
        assert sum(c[3] for c in SCENES)==900
        try:accept({})
        except ValueError:pass
        else:raise AssertionError("unscoped acceptance")
        print("ISSUE3466_PROMOTION_STATIC_PASS")
    else:main()
