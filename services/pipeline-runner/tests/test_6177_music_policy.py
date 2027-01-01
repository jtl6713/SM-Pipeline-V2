import json
from yt.music_policy import youtube_short_music_release_issue as release


def row(seconds=59, audio=1):
    frames = round(seconds * 30)
    return {"fields": {"Platform": "YouTube", "Studio_Output_Type": "Short",
        "Render_Total_Frames": frames, "Studio_Preview_URL": "https://media.example/preview.mp4",
        "Final_File_URL": "https://drive.google.com/file/d/exact-drive/view",
        "Studio_Output_Directives_JSON": json.dumps({"youtube_shorts_music_policy_version": 1, "video_duration_seconds": 30}),
        "Studio_Media_Contract_Receipt_JSON": json.dumps({"version": 1, "sha256": "a"*64,
            "preview_url": "https://media.example/preview.mp4", "drive_file_id": "exact-drive",
            "encoded": {"duration_seconds": seconds, "encoded_frames": frames, "audio_streams": audio},
            "contract": {"fps": 30, "frames": frames, "required_audio": {"music": audio > 0, "voiceover": False}}})}}


def test_encoded_not_nominal():
    assert release(row(63.1)) == "youtube_short_music_long_audio_clearance_6177"
    assert release(row(60)) is None
    assert release(row(59)) is None
    assert release(row(60.034)) == "youtube_short_music_long_audio_clearance_6177"
    assert release(row(65, 0)) is None


def test_known_ids_and_independent_destinations():
    for asset in ("rectJvatjcniq3ufW", "recGi7dAEYQpjJE1Y", "rec2Tv0guQNHkcACP"):
        record = row()
        record["fields"]["Selected_Music_Media_Asset_ID"] = asset
        assert release(record) == "youtube_short_music_claim_risk_6177"
        record["fields"]["Platform"] = "Instagram"
        assert release(record) is None


def test_proof_mismatch_and_legacy():
    record = row()
    record["fields"]["Studio_Preview_URL"] = "https://media.example/new.mp4"
    assert release(record) == "youtube_short_music_missing_encoded_proof_6177"
    old = {"fields": {"Platform": "YouTube", "Format": "Short"}}
    assert release(old) is None
    old["fields"]["Render_Total_Frames"] = 1893
    assert release(old) == "youtube_short_music_missing_encoded_proof_6177"
