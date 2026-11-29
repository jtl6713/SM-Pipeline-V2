"""#3096 exact approved final audio proof. No output, approval, hold or provider writes."""
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

RATE = 8000
WINDOW = 4 * RATE
MAX_LAG = RATE // 4


def pcm(path):
    result = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(path),
                             "-map", "0:a:0", "-ac", "1", "-ar", str(RATE),
                             "-f", "f32le", "-"], capture_output=True, check=True, timeout=90)
    return np.frombuffer(result.stdout, dtype="<f4").astype(np.float64)


def align(mix, stem):
    if len(stem) < RATE or len(mix) < RATE:
        raise ValueError("source too short")
    y = mix - np.mean(mix)
    x = stem - np.mean(stem)
    n = 1 << (len(x) + len(y) - 1).bit_length()
    corr = np.fft.irfft(np.fft.rfft(y, n) * np.conj(np.fft.rfft(x, n)), n)
    candidates = np.arange(-MAX_LAG, MAX_LAG + 1)
    lag = int(candidates[np.argmax(corr[candidates % n])])
    aligned = np.zeros(len(mix))
    dst = max(lag, 0)
    src = max(-lag, 0)
    count = min(len(mix) - dst, len(stem) - src)
    if count > 0:
        aligned[dst:dst + count] = stem[src:src + count]
    return aligned, lag


def partial_corr(y, x, other):
    y, x, other = [a - np.mean(a) for a in (y, x, other)]
    energy = np.dot(other, other)
    if energy > 1e-12:
        y = y - other * (np.dot(y, other) / energy)
        x = x - other * (np.dot(x, other) / energy)
    norm = np.linalg.norm(y) * np.linalg.norm(x)
    if norm < 1e-12:
        return 0.0, 0.0, 0.0
    coeff = float(np.dot(y, x) / np.dot(x, x))
    corr = float(np.dot(y, x) / norm)
    contribution = abs(coeff) * float(np.sqrt(np.mean(x * x)))
    return corr, coeff, contribution


def attribution(mix, voice, music):
    v, vlag = align(mix, voice)
    m, mlag = align(mix, music)
    evidence = {"voiceover": [], "music": []}
    for start in range(0, len(mix) - WINDOW + 1, WINDOW):
        y, a, b = [x[start:start + WINDOW] for x in (mix, v, m)]
        for name, stem, other in (("voiceover", a, b), ("music", b, a)):
            if np.std(stem) < 0.001:
                continue
            corr, coeff, rms = partial_corr(y, stem, other)
            if corr >= 0.25 and coeff >= 0.025 and rms >= 0.002:
                evidence[name].append({"start_seconds": start / RATE, "partial_correlation": round(corr, 4),
                                       "positive_gain": round(coeff, 4), "contribution_rms": round(rms, 5)})
    result = {name: {"matched_windows": len(windows), "windows": windows} for name, windows in evidence.items()}
    result["voiceover"]["lag_seconds"] = vlag / RATE
    result["music"]["lag_seconds"] = mlag / RATE
    result["both_sources_present"] = all(len(windows) >= 3 for windows in evidence.values())
    return result


def synthetic():
    rng = np.random.default_rng(2970)
    voice = rng.normal(0, 0.12, RATE * 16)
    music = rng.normal(0, 0.07, RATE * 16)
    # Small relative codec-like alignment offset and different mix gains.
    delayed = np.pad(music, (123, 0))[:len(voice)]
    noise = rng.normal(0, 0.003, len(voice))
    assert attribution(voice * 0.8 + delayed * 0.15 + noise, voice, music)["both_sources_present"]
    assert not attribution(voice * 0.8 + noise, voice, music)["both_sources_present"]
    assert not attribution(delayed * 0.15 + noise, voice, music)["both_sources_present"]
    assert not attribution(noise, voice, music)["both_sources_present"]
    print("ISSUE2970_SYNTHETIC_STEM_ATTRIBUTION=PASS")


def file_sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()



import os, re, tempfile
import requests
from dotenv import load_dotenv
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
ROWS=json.loads("[{\"n\":11195,\"rid\":\"recVBua7DyEmUQs8X\",\"final\":\"https://drive.google.com/file/d/1JBTPOn0IcMZI6ycUREjRN6DFZlTY2U-u/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recVBua7DyEmUQs8X/jobs/job-20261125013809-3f816b06.mp4\",\"frames\":1164,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=1KWZMJAhTLP6G63UC27CpdxFWBE-ASNO6&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"870162cd-7e8c-44b8-9fce-3aecbb1cfe52\"},{\"n\":11211,\"rid\":\"recfzLLFKupf9S2zq\",\"final\":\"https://drive.google.com/file/d/1SelSmNJ8wwDsuOdCoyY6w2hFnIIyYDCS/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec9LgdAyF0Ddu88i/jobs/job-20261125060421-40f949ff.mp4\",\"frames\":900,\"asset\":\"recu1x77Gy50AlYLI\",\"voice\":\"https://drive.google.com/uc?id=16phPq5L5mr527Ngst1yTIo9rNs3cel40&export=download\",\"voice_seconds\":\"15\",\"target_seconds\":\"30\",\"approval\":\"c0fb3276-7b4b-4490-8184-3bba5dede227\"},{\"n\":11221,\"rid\":\"recZYUkGnBDBJrsDf\",\"final\":\"https://drive.google.com/file/d/1MX4sp-Bg8Kkhp2lDyO761ahXHKTNM1o1/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recZYUkGnBDBJrsDf/jobs/job-20261125161502-dcfbbcd3.mp4\",\"frames\":300,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://media.chicagoshining.com/studio/previews/story-voiceover/rec1IvSP9aGeOQRfd/c794387245520b188bb45588addeb137cf4cc6237e5d7d2324b476f6b90ebfaa.mp3\",\"voice_seconds\":\"7.012\",\"target_seconds\":\"10\",\"approval\":\"070f376b-0754-4cbd-83a7-6acf69190004\"},{\"n\":11231,\"rid\":\"rec6ZCHaBK3OPtzOd\",\"final\":\"https://drive.google.com/file/d/1LsOKr-i0vgCEZ1Y17NzqRptDzzI2HFUa/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/rec9QBtII1D3mQize/jobs/job-20261125065416-b41da04f.mp4\",\"frames\":900,\"asset\":\"recu1x77Gy50AlYLI\",\"voice\":\"https://drive.google.com/uc?id=1kC3r_zk6lcMQZRXUnT22mkaSmDOCmt19&export=download\",\"voice_seconds\":\"15\",\"target_seconds\":\"30\",\"approval\":\"070f376b-0754-4cbd-83a7-6acf69190004\"},{\"n\":11236,\"rid\":\"recDpIhU2YQzjNX8a\",\"final\":\"https://drive.google.com/file/d/1OQOKhg8eUdrIXRhPPj3-fq7JLTxN7EEK/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recDpIhU2YQzjNX8a/jobs/job-20261125154939-64d7cd09.mp4\",\"frames\":900,\"asset\":\"recGi7dAEYQpjJE1Y\",\"voice\":\"https://drive.google.com/uc?id=12JWSIHpxeRtKmz4LGt_9ZqQagKpBAndi&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"c926cf36-e993-42c9-816c-b0366265641f\"},{\"n\":11256,\"rid\":\"rec6VUskSZmVWAFuY\",\"final\":\"https://drive.google.com/file/d/1rZsi8jhxEpYzQMfZx_e13w6OCNkLp2EJ/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recJiX2AgCktHQi94/jobs/job-20261125185241-4e683b04.mp4\",\"frames\":900,\"asset\":\"receQJXFhy6T5Q2XT\",\"voice\":\"https://drive.google.com/uc?id=1NaEW3VaIZakaTWeWKsRNNP9umKSpJeIx&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"5dd2e5f2-c2cd-46a5-9958-584177b13bfe\"},{\"n\":11265,\"rid\":\"recdpFoKZso5MJvqP\",\"final\":\"https://drive.google.com/file/d/17WH3ddVp-qvcmoCDGLjfP-aVgVPhLCmr/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recB1EBNPlsSH2wic/jobs/job-20261125132434-a0b2afff.mp4\",\"frames\":900,\"asset\":\"recu1x77Gy50AlYLI\",\"voice\":\"https://drive.google.com/uc?id=1lHPNwvW95PSxfXnPYIVqLdOVX4V0qsh3&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"070f376b-0754-4cbd-83a7-6acf69190004\"},{\"n\":11313,\"rid\":\"recNSZat1EbYwKHYP\",\"final\":\"https://drive.google.com/file/d/16Gtwzi_U9f27o6iET6x3fb09JeFZbGYy/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recdO6F0E2rIsoUu6/jobs/job-20261125144127-c91288c5.mp4\",\"frames\":900,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=152c2-Ot0kEab3mP9IzHWRXlAUdKxtulo&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"c926cf36-e993-42c9-816c-b0366265641f\"},{\"n\":11315,\"rid\":\"rec14ac9uFPpXEwJ4\",\"final\":\"https://drive.google.com/file/d/16Gtwzi_U9f27o6iET6x3fb09JeFZbGYy/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recdO6F0E2rIsoUu6/jobs/job-20261125144127-c91288c5.mp4\",\"frames\":900,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=152c2-Ot0kEab3mP9IzHWRXlAUdKxtulo&export=download\",\"voice_seconds\":\"0\",\"target_seconds\":\"30\",\"approval\":\"0f84471f-514e-4c8f-8096-345b4828111f\"},{\"n\":11326,\"rid\":\"rec3ryKwcQbNcODCb\",\"final\":\"https://drive.google.com/file/d/1ydZzdOcuks9IyRhmC3d72MO0r6YVvSHM/view\",\"preview\":\"https://media.chicagoshining.com/studio/previews/recf2NMDrZMXhQXA1/jobs/job-20261125172039-7d3402c0.mp4\",\"frames\":900,\"asset\":\"rec2Tv0guQNHkcACP\",\"voice\":\"https://drive.google.com/uc?id=1CO6PKM5lxo3Quwsse374P7Ki6U_TvFyx&export=download\",\"voice_seconds\":\"15\",\"target_seconds\":\"30\",\"approval\":\"7871ea2c-aa48-44f3-be0b-697f11975974\"}]")
def require(ok,reason):
    if not ok: raise ValueError(reason)
def read(table,params):
    r=requests.get(PROJECT+"/rest/v1/"+table,params=params,headers={"apikey":os.environ["SUPABASE_SERVICE_ROLE_KEY"],"Authorization":"Bearer "+os.environ["SUPABASE_SERVICE_ROLE_KEY"]},timeout=20)
    require(r.ok,"canonical_read_failed")
    a=r.json();require(len(a)==1,"canonical_identity_not_unique")
    return a[0]
def drive_id(url):
    m=re.fullmatch(r"https://drive\.google\.com/file/d/([A-Za-z0-9_-]+)/view",url or "")
    require(m is not None,"final_drive_identity_invalid")
    return m.group(1)
def music_windows(mix,stem):
    a,lag=align(mix,stem[:len(mix)+MAX_LAG])
    hits=[]
    for start in range(0,len(mix)-WINDOW+1,WINDOW):
        y,x=mix[start:start+WINDOW],a[start:start+WINDOW]
        if np.std(x)<0.001: continue
        corr,gain,rms=partial_corr(y,x,np.zeros_like(x))
        if corr>=0.25 and gain>=0.025 and rms>=0.002:
            hits.append(round(start/RATE,2))
    return hits,lag/RATE
def main():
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
                    require(read("platform_outputs",params)==o,"canonical_revision_changed")
                    r["verified"]=True
                except Exception as e:
                    r["reason"]=str(e) if isinstance(e,ValueError) and str(e) in ("canonical_read_failed","canonical_identity_not_unique","approved_revision_changed","music_offset_changed","music_source_changed","music_hash_changed","final_bytes_invalid","final_drive_identity_invalid","stream_count_invalid","canonical_revision_changed","governor_unavailable") else "probe_unavailable"
                finally:
                    (Path(td)/(str(x["n"])+".mp4")).unlink(missing_ok=True)
                outputs.append(r)
    print("ISSUE3096_MUSIC_PROBES="+json.dumps({"outcomes":outputs,"verified":sum(x["verified"] for x in outputs),"production_writes":0,"provider_writes":0,"release_authorized":False}),flush=True)
if __name__=="__main__":main()
