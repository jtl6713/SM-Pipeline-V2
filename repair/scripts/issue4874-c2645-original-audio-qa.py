"""Exact C2645 original paid audio byte/technical QA. Zero DB reads, TTS, uploads,
production writes, rendering, or service actions. Seven immutable metadata IDs only;
14 GETs max, 4MiB/audio, 28MiB total; sequential single-thread local audio decode.
Temporary files deleted automatically. Evidence is not adoption or Factory approval.
"""
import hashlib
import json
import math
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
PIN=json.loads(r'''{"voice":"hv8WzBOrsvuSUeIQGOCM","lease":"tts-lease:1797962480706:62c2db3dac09:4e2bbcb21f157465","scenes":[{"scene":1,"history_item_id":"JooyqUTSLAsqxS8QPOnc","request_id":"Lezfd5eDqhDAcrCT6to0","date_unix":1797962488,"text_sha256":"f401056f03fd1b335f339ceedb3fd443d6e05f160d3039d4bf28702f75ad6d71"},{"scene":2,"history_item_id":"k8H3nzot824jRnuENcKk","request_id":"sTvzD0XQE1sZhQIwrnOI","date_unix":1797962493,"text_sha256":"3367a1087cd20e6dfe5ee622af53df1468fa253eda082c8eea8dbf1abdb96569"},{"scene":3,"history_item_id":"xvAdrfARObq5UiKvamQY","request_id":"3RQqYNEpSZKHH2PQRGQH","date_unix":1797962497,"text_sha256":"3aea97ee0bc2bbcf4a68dd4b766bd80a6488db20c765ae543169d83f1ff7fc81"},{"scene":4,"history_item_id":"Rk41OwM9LNSRvPAwMEKB","request_id":"ECPGacPkP4ICB4xujc6r","date_unix":1797962501,"text_sha256":"0af305ef63bfc494b293e9c74354fc1310a1575e27014cce2c803b2349f22664"},{"scene":5,"history_item_id":"sCKWkFRml7Hmfu05ysmM","request_id":"9F9OylO6W9ov22IdAc3S","date_unix":1797962504,"text_sha256":"ff9b73c9a02c4819eb34bfb67a68e0bced1f94e372bfe4e21502183c3648d914"},{"scene":6,"history_item_id":"6HICOwQ1VbGwZSaPzpSN","request_id":"UY2jA3faToq3uFyjm3iO","date_unix":1797962507,"text_sha256":"b78fc2fac7563e54f12b573e15179112499be2c1870c16d3ceaa899cdb8d88a2"},{"scene":7,"history_item_id":"S9Hy1KEcLhWpGSvlGEWb","request_id":"K76W3OW1CpshnP0xCDxv","date_unix":1797962510,"text_sha256":"eecec7369fdb261722033d5447cc159cf56d8f83836a5149878b313137e43162"}]}''')
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
MODEL="eleven_multilingual_v2"
def need(ok,reason):
    if not ok:raise ValueError(reason)
def validate(h,p):
    need(isinstance(h,dict) and h.get("history_item_id")==p["history_item_id"] and h.get("request_id")==p["request_id"]
         and h.get("voice_id")==PIN["voice"] and h.get("model_id")==MODEL and h.get("source")=="TTS"
         and h.get("date_unix")==p["date_unix"] and isinstance(h.get("text"),str)
         and hashlib.sha256(h["text"].encode()).hexdigest()==p["text_sha256"],"original_history_identity_changed")
def mpeg(b):
    return len(b)>=1024 and (b[:3]==b"ID3" or b[0]==255 and b[1]&224==224)
def peak_db(log):
    x=re.findall(r"max_volume:\s*(-?[0-9.]+)\s*dB",log,re.I)
    return float(x[-1]) if x else None
def selftest():
    assert len(PIN["scenes"])==7 and [x["scene"] for x in PIN["scenes"]]==list(range(1,8))
    assert len({x["history_item_id"] for x in PIN["scenes"]})==7 and len({x["request_id"] for x in PIN["scenes"]})==7
    assert mpeg(b"ID3"+b"a"*1024) and not mpeg(b"not_audio")
    assert peak_db("max_volume: -6.2 dB")==-6.2 and peak_db("no probe") is None
    p=dict(PIN["scenes"][0],text_sha256=hashlib.sha256(b"exact").hexdigest())
    h=dict(p,voice_id=PIN["voice"],model_id=MODEL,source="TTS",text="exact")
    validate(h,p)
    for bad in (dict(h,text="different"),dict(h,request_id="different"),dict(h,date_unix=0),dict(h,voice_id="wrong")):
        try:validate(bad,p)
        except ValueError:pass
        else:raise AssertionError("unsafe history")
    print("C2645_BYTES_SELFTEST=PASS")
def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(ROOT/".env")
    api=str(env.get("ELEVENLABS_API_KEY") or "").strip().strip('"').strip("'")
    need(api,"history_key_unavailable")
    ffmpeg=str(env.get("FFMPEG_PATH") or shutil.which("ffmpeg") or "").strip()
    ffprobe=str(env.get("FFPROBE_PATH") or (Path(ffmpeg).with_name("ffprobe.exe") if ffmpeg and Path(ffmpeg).with_name("ffprobe.exe").exists() else shutil.which("ffprobe")) or "").strip()
    need(ffmpeg and ffprobe,"audio_tools_unavailable")
    calls=total=0
    headers={"xi-api-key":api,"Accept":"application/json"}
    session=requests.Session();session.trust_env=False
    def get(suffix,*,audio=False):
        nonlocal calls
        need(calls<14,"history_call_budget")
        calls+=1
        with session.get("https://api.elevenlabs.io/v1/history/"+suffix,
            headers={**headers,"Accept":"audio/mpeg" if audio else "application/json"},stream=True,timeout=(5,30),allow_redirects=False) as res:
            need(res.status_code==200,"history_http_"+str(res.status_code))
            raw=bytearray();bound=4*1024*1024 if audio else 256*1024
            for chunk in res.iter_content(16384):
                need(len(raw)+len(chunk)<=bound,"response_bound")
                raw.extend(chunk)
            return bytes(raw) if audio else json.loads(raw)
    out=[]
    with tempfile.TemporaryDirectory(prefix="sm4874-c2645-audio-proof-") as d:
        for p in PIN["scenes"]:
            ident=p["history_item_id"]; need(re.fullmatch(r"[A-Za-z0-9_-]{8,128}",ident),"history_id_invalid")
            validate(get(ident),p)
            data=get(ident+"/audio",audio=True);total+=len(data)
            need(total<=28*1024*1024 and mpeg(data),"audio_bound_or_format")
            f=Path(d)/f"scene-{p['scene']}.mp3";f.write_bytes(data)
            try:
                duration=subprocess.run([ffprobe,"-v","error","-show_entries","format=duration","-of","default=noprint_wrappers=1:nokey=1",str(f)],capture_output=True,text=True,timeout=20)
                need(duration.returncode==0,"duration_decode_failed")
                seconds=float(duration.stdout.strip());need(math.isfinite(seconds) and 1<=seconds<=20,"scene_duration_outside_bound")
                level=subprocess.run([ffmpeg,"-hide_banner","-nostats","-threads","1","-i",str(f),"-vn","-af","volumedetect","-f","null","-"],capture_output=True,text=True,timeout=30)
                peak=peak_db(level.stderr);need(level.returncode==0 and peak is not None and math.isfinite(peak),"audio_decode_failed")
                proof={**p,"audio_sha256":hashlib.sha256(data).hexdigest(),"bytes":len(data),"seconds":round(seconds,3),"raw_peak_db":peak,"raw_speech_floor_pass":peak>=-18}
                out.append(proof);print("C2645_AUDIO="+json.dumps(proof,separators=(",",":")),flush=True)
            finally:f.unlink(missing_ok=True)
    print("C2645_AUDIO_BUDGET="+json.dumps({"history_gets":calls,"audio_bytes":total,"total_scene_seconds":round(sum(x["seconds"] for x in out),3),"supabase_calls":0,"synthesis":0,"production_writes":0,"raw_floor_pass":sum(x["raw_speech_floor_pass"] for x in out)},separators=(",",":")),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc)
            print("C2645_AUDIO_STOP="+(reason if re.fullmatch(r"[a-z_0-9]{1,80}",reason) else type(exc).__name__),flush=True)
            sys.exit(1)
