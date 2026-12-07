from copy import deepcopy

from fbs1.eligibility import hosted_finished_reel_url, stage_eligibility_reason
from fbs1 import poll
from fbs3.eligibility import create_eligibility_reason

URL = "https://media.chicagoshining.com/studio/previews/finished-video/recro0qw0grA16hf3/a160c2361fd54235b6.mp4"


def record():
    return {"id": "rec0123456789ABCD", "fields": {
        "Platform": "Facebook", "Platform_Output_Type": "Facebook Reel",
        "Output_Status": "Approved for Publishing", "Review_Status": "Approved",
        "Auto_Publish_Enabled": True, "Do_Not_Publish": False,
        "Output_Notes": "origin=az-finished-video; ez-input=finished-video",
        "Final_File_URL": URL, "Publish_Asset_URL": URL,
        "FB_Slideshow_Public_URL": URL, "FB_Slideshow_Status": "Retry Pending",
        "Publish_Status": "Failed", "Publish_Error_Stage": "RESCUE_SKIP",
        "FB_Slideshow_Attempt_Count": 0,
        "Publish_Asset_Error_Message": "FBS2 could not stage the Facebook Reel. No Drive file id on the final file.",
        "FB_Slideshow_Error_Message": "FBS2 direct final-MP4 staging found neither Final_File_ID nor a Drive file id in Final_File_URL.",
    }}


def test_exact_hosted_asset_recovers_fbs2_and_fbs3():
    row = record()
    assert hosted_finished_reel_url(row) == URL
    assert stage_eligibility_reason(row) is None
    assert create_eligibility_reason(row) is None


def test_fbs2_reuses_bytes_without_drive_upload_or_render(monkeypatch):
    calls = []

    class Client:
        def update_record(self, table, row_id, fields, **kwargs):
            calls.append(fields)

    def forbidden(*args, **kwargs):
        raise AssertionError("must not access Drive or create a new R2 object")

    monkeypatch.setattr(poll, "GoogleDriveClient", forbidden)
    monkeypatch.setattr(poll, "_upload_r2", forbidden)
    monkeypatch.setattr(poll, "_slideshow_settings", forbidden)
    result = poll._process_stage(Client(), record(), {})
    assert result["reused_finished_asset"] is True
    assert len(calls) == 1
    assert calls[0]["Publish_Asset_URL"] == URL
    assert calls[0]["FB_Slideshow_Public_URL"] == URL
    assert calls[0]["FB_Slideshow_Status"] == "Video Ready"
    assert "Final_File_ID" not in calls[0]
    assert "Platform_Post_ID" not in calls[0]


def test_unverified_or_already_attempted_reels_not_recovered():
    for key, value in (
        ("Auto_Publish_Enabled", False), ("Do_Not_Publish", True),
        ("Review_Status", "Pending Review"), ("Platform_Post_ID", "123"),
        ("FB_Slideshow_Meta_Video_ID", "123"), ("FB_Slideshow_Meta_Upload_URL", "https://example.test/upload"),
        ("FB_Slideshow_Attempt_Count", 1), ("Publish_Locked_By", "FBS3"),
        ("Publish_Hold_Reason", "owner"), ("Publish_Asset_URL", URL + "?different=1"),
        ("Final_File_URL", "https://example.test/file.mp4"),
        ("Publish_Asset_Error_Message", "other failure"),
        ("FB_Slideshow_Error_Message", "ambiguous"),
    ):
        row = deepcopy(record())
        row["fields"][key] = value
        assert stage_eligibility_reason(row) is not None, key
        assert create_eligibility_reason(row) is not None, key
