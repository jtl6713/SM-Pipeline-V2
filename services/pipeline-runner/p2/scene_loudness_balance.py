"""Bounded post-normalization gain balancing for already-generated narration.
No synthesis, database calls or source text changes. Fail closed on quality.
"""
from __future__ import annotations
import math
import re


def need(condition,reason):
    if not condition: raise RuntimeError(reason)

def balance_gain_plan(levels,peaks):
    need(len(levels)==len(peaks)>0 and all(math.isfinite(x) for x in levels+peaks),"scene_metric_invalid")
    if max(levels)-min(levels)<=6: return [0.0]*len(levels)
    # Find a common integrated level inside each scene's safe peak and gain
    # envelope. Leave headroom for MP3 recoding and final whole-track normalization.
    lo=max(l+max(-14.0,-16.5-p) for l,p in zip(levels,peaks))
    hi=min(l+min(14.0,-2.0-p) for l,p in zip(levels,peaks))
    need(lo<=hi,"scene_gain_no_safe_intersection")
    target=min(hi,max(lo,-16.0))
    return [target-l for l in levels]

def independent_loudness(raw):
    import subprocess
    from audio.leading_silence import ffmpeg_bin
    r=subprocess.run([ffmpeg_bin(),"-hide_banner","-i","pipe:0","-af","ebur128=peak=true",
        "-f","null","-"],input=raw,capture_output=True,timeout=45,check=True)
    summary=r.stderr.decode("utf-8","replace").rsplit("Summary:",1)[-1]
    level=re.search(r"(?m)^\s*I:\s*(-?\d+(?:\.\d+)?) LUFS",summary)
    peak=re.search(r"(?m)^\s*Peak:\s*(-?\d+(?:\.\d+)?) dBFS",summary)
    need(level is not None and peak is not None,"independent_loudness_unavailable")
    return float(level.group(1)),float(peak.group(1))

def balance_original_scenes(parts):
    import subprocess
    from audio.leading_silence import ffmpeg_bin
    from audio.speech_activity import probe_max_volume_db
    from audio.voiceover_duration import probe_audio_duration_bytes
    measured=[independent_loudness(part) for part in parts]
    gains=balance_gain_plan([m[0] for m in measured],[m[1] for m in measured])
    result=[]; levels=[]; seconds=[]
    for part,gain in zip(parts,gains):
        if abs(gain)>=0.05:
            cmd=[ffmpeg_bin(),"-hide_banner","-loglevel","error","-i","pipe:0","-af",
                 f"volume={gain:.3f}dB","-codec:a","libmp3lame","-b:a","192k","-f","mp3","pipe:1"]
            out=subprocess.run(cmd,input=part,capture_output=True,timeout=45,check=True).stdout
        else: out=part
        level,peak=independent_loudness(out)
        sample_peak=probe_max_volume_db(out)
        duration=probe_audio_duration_bytes(out)
        need(out and len(out)<=2*1024*1024 and peak<=-1.0 and sample_peak is not None and sample_peak>=-18.0
            and abs(duration-probe_audio_duration_bytes(part))<0.15,"balanced_scene_quality_failed")
        result.append(out);levels.append(level);seconds.append(duration)
    need(max(levels)-min(levels)<=6,"balanced_scene_loudness_spread")
    return result,levels,seconds

