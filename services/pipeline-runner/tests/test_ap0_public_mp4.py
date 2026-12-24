from ap0.public_mp4 import is_public_publish_url, master_r2_key_from_record, master_r2_key_from_url


def test_master_key_from_cdn_shaped_url():
    url = "https://media.chicagoshining.com/studio/master-assets/reclx20XPfNgPIYbA/clip.MP4"
    assert master_r2_key_from_url(url) == "studio/master-assets/reclx20XPfNgPIYbA/clip.MP4"


def test_public_publish_url_rejects_master_assets():
    assert not is_public_publish_url(
        "https://media.chicagoshining.com/studio/master-assets/recPR1/clip.mp4"
    )
    assert is_public_publish_url(
        "https://media.chicagoshining.com/publish/platform-output-283/finished.mp4"
    )
    assert is_public_publish_url(
        "https://media.chicagoshining.com/studio/previews/finished-video/recPR1/abc.mp4"
    )


def test_finished_video_preview_key():
    from ap0.public_mp4 import finished_video_preview_key

    assert finished_video_preview_key("rechW6KJz5vpf3bYx", "e7db4752c0494bd2ae") == (
        "studio/previews/finished-video/rechW6KJz5vpf3bYx/e7db4752c0494bd2ae.mp4"
    )


def test_existing_finished_preview_url_prefers_public_copy():
    from ap0.public_mp4 import existing_finished_preview_url

    master = {
        "id": "v1",
        "url": "https://media.chicagoshining.com/studio/master-assets/recPR1/a.mp4",
        "preview_public_url": "https://media.chicagoshining.com/studio/previews/finished-video/recPR1/v1.mp4",
    }
    assert existing_finished_preview_url(master).endswith("/studio/previews/finished-video/recPR1/v1.mp4")
    assert not existing_finished_preview_url({
        "url": "https://media.chicagoshining.com/studio/master-assets/recPR1/a.mp4",
    })


def test_ensure_public_mp4_streams_drive_file_to_put_file(tmp_path, monkeypatch):
    from ap0.public_mp4 import ensure_public_mp4_url

    record = {
        "id": "recRxp28DYcT9SEMW",
        "fields": {"Final_File_ID": "1aM4EYlL0OXEGdP6O8lUzmmFEdCqs8UMI"},
    }
    plan = {
        "r2_object_key": "publish/platform-output-375/1aM4EYlL0OXEGdP6O8lUzmmFEdCqs8UMI.mp4",
        "publish_asset_url": "https://media.chicagoshining.com/publish/platform-output-375/1aM4EYlL0OXEGdP6O8lUzmmFEdCqs8UMI.mp4",
    }
    seen = {}

    class FakeDrive:
        def download_file_to_path(self, file_id, dest_path, timeout=600):
            seen["file_id"] = file_id
            seen["dest"] = dest_path
            with open(dest_path, "wb") as fh:
                fh.write(b"mp4-bytes")
            return dest_path, "video/mp4"

    class FakeR2:
        def put_file(self, key, path, content_type):
            seen["key"] = key
            seen["path"] = path
            seen["content_type"] = content_type
            with open(path, "rb") as fh:
                seen["body"] = fh.read()
            return {"ok": True}

    monkeypatch.setattr("integrations.google_drive.GoogleDriveClient", FakeDrive)
    monkeypatch.setattr("integrations.r2_upload.R2UploadClient", FakeR2)
    url = ensure_public_mp4_url(None, record, plan)
    assert url == plan["publish_asset_url"]
    assert seen["file_id"] == "1aM4EYlL0OXEGdP6O8lUzmmFEdCqs8UMI"
    assert seen["key"] == plan["r2_object_key"]
    assert seen["body"] == b"mp4-bytes"
    assert seen["content_type"] == "video/mp4"

    record = {
        "id": "recABCDEFGHIJKLMN",
        "fields": {
            "Final_File_URL": "https://media.chicagoshining.com/studio/master-assets/recPR1/a.mp4",
        },
    }
    assert master_r2_key_from_record(record) == "studio/master-assets/recPR1/a.mp4"


def test_photo_link_is_not_treated_as_a_staged_video(monkeypatch):
    from ap0 import public_mp4
    from ap0.eligibility import asset_plan, eligibility_reason

    still = "https://media.chicagoshining.com/studio/previews/item4/recA/x-9x16-abc.jpg"
    record = {"id": "rec3HXrgfOpkDjZqH", "fields": {
        "Platform": "Instagram", "Platform_Output_Type": "Instagram Story", "Output_ID": 9639,
        "Review_Status": "Approved", "Output_Status": "Approved for Publishing",
        "Publish_Method": "Automated", "Auto_Publish_Enabled": True, "Publish_Status": "Ready to Publish",
        "Final_File_URL": "https://drive.google.com/file/d/1oT4rEi-Wf8NqswQB2pdRNip-eLxMERwR/view",
        "Publish_Asset_URL": still,
    }}
    plan = asset_plan(record)
    record["fields"]["Publish_Asset_File_Name"] = plan["publish_asset_file_name"]
    assert eligibility_reason(record) is None

    calls = []
    monkeypatch.setattr(public_mp4, "download_mp4_to_path", lambda c, r, p: calls.append("download"))

    class Uploader:
        def put_file(self, key, path, content_type):
            calls.append(key)

    monkeypatch.setattr("integrations.r2_upload.R2UploadClient", Uploader)
    assert public_mp4.ensure_public_mp4_url(None, record, plan) == plan["publish_asset_url"]
    assert calls == ["download", plan["r2_object_key"]]

    # A real video link, with or without a file suffix, is still reused as is.
    for video in (plan["publish_asset_url"], "https://media.chicagoshining.com/studio/previews/recA/jobs/job-1"):
        record["fields"]["Publish_Asset_URL"] = video
        assert public_mp4.ensure_public_mp4_url(None, record, plan) == video
    record["fields"]["Publish_Asset_URL"] = plan["publish_asset_url"]
    assert eligibility_reason(record) == "already_prepared"
