"""Independent cross-scene balancing: do not bypass speech/peak QA."""
import pytest
from p2.scene_loudness_balance import balance_gain_plan


def test_no_gain_when_within_existing_quality_limit():
    assert balance_gain_plan([-16.0,-17.0],[-4.0,-5.0]) == [0.0,0.0]


def test_eleven_lu_spread_equalized_within_peak_bounds():
    levels=[-19.8,-8.8]
    peaks=[-16.3,-5.3]
    gains=balance_gain_plan(levels,peaks)
    balanced=[l+g for l,g in zip(levels,gains)]
    assert max(balanced)-min(balanced)<1e-6
    assert all(-16.5<=p+g<=-2.0 for p,g in zip(peaks,gains))
    assert all(abs(g)<=14 for g in gains)


def test_impossible_safe_intersection_rejected():
    with pytest.raises(RuntimeError,match="scene_gain_no_safe_intersection"):
        balance_gain_plan([-60.0,-5.0],[-25.0,-1.0])


def test_invalid_measurements_rejected():
    with pytest.raises(RuntimeError,match="scene_metric_invalid"):
        balance_gain_plan([float("nan"),-16.0],[-5.0,-4.0])

def test_balancing_remeasures_spoken_scenes_without_resynthesizing(monkeypatch):
    from p2.timed_script_voiceover import synthesize_timed_script_voiceover
    from studio_produce.timed_script import parse_timed_script_markdown
    timeline = parse_timed_script_markdown(
        "| Time | Voiceover | Suggested still |\n"
        "| --- | --- | --- |\n"
        "| 0:00–0:03 | First sentence. | A |\n"
        "| 0:03–0:06 | Second sentence. | B |\n"
    )["timeline"]
    calls=[]
    def synth(text, *, voice_id, speed):
        calls.append(text)
        return text.encode()
    def balance(parts):
        assert len(parts)==2
        return [b"leveled-"+p for p in parts]
    monkeypatch.setattr("p2.timed_script_voiceover.probe_audio_duration_bytes",
                        lambda b: 3.05 if b.startswith(b"leveled-") else 3.0)
    monkeypatch.setattr("p2.timed_script_voiceover.concat_mp3_bytes",lambda parts:b"|".join(parts))
    audio,_,seconds=synthesize_timed_script_voiceover(timeline,voice_id="voice",synthesize=synth,
        balance_segments=balance,is_quiet_segment=lambda _:False,probe_segment_volume=lambda _:-4.0)
    assert len(calls)==2 and seconds==[3.05,3.05] and audio.count(b"leveled-")==2
