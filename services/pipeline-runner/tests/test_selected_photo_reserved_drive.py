"""#4090: exact reserved Drive creation; no live provider access."""
import hashlib
import json
from unittest.mock import Mock

import pytest
import requests
from integrations.google_drive import GoogleDriveClient

ID = "reserved-file-id-123456"
FOLDER = "exact-folder"
NAME = "render.mp4"
DATA = b"test video bytes"


def absent(code=404):
    response = requests.Response()
    response.status_code = code
    return requests.HTTPError("provider response", response=response)


def receipt(content=DATA):
    return {"id": ID, "name": NAME, "parents": [FOLDER], "trashed": False,
            "mimeType": "video/mp4", "size": str(len(content)),
            "md5Checksum": hashlib.md5(content, usedforsecurity=False).hexdigest(),
            "sha256Checksum": hashlib.sha256(content).hexdigest()}


@pytest.fixture
def drive(monkeypatch):
    d = GoogleDriveClient()
    monkeypatch.setattr(d, "generate_file_id", Mock(side_effect=AssertionError("unexpected allocation")))
    monkeypatch.setattr(d, "upload_file", Mock())
    monkeypatch.setattr(d, "_upload_file_resumable", Mock())
    monkeypatch.setattr(d, "download_file", Mock(side_effect=AssertionError("unexpected download")))
    return d


def ensure(d, content=DATA):
    return d.ensure_reserved_video(FOLDER, NAME, content, reserved_id=ID)


def test_existing_exact_receipt_reused(drive, monkeypatch):
    monkeypatch.setattr(drive, "get_file", Mock(return_value=receipt()))
    assert ensure(drive)["id"] == ID
    drive.upload_file.assert_not_called()
    drive._upload_file_resumable.assert_not_called()


@pytest.mark.parametrize("failure", [None, absent(409), requests.Timeout("lost create response")])
def test_create_or_ambiguous_create_reconciles_same_id(drive, monkeypatch, failure):
    monkeypatch.setattr(drive, "get_file", Mock(side_effect=[absent(), receipt()]))
    drive.upload_file.side_effect = failure
    assert ensure(drive)["id"] == ID
    drive.upload_file.assert_called_once_with(FOLDER, NAME, DATA, "video/mp4", reserved_id=ID)
    assert [call.args for call in drive.get_file.call_args_list] == [(ID,), (ID,)]


@pytest.mark.parametrize("change", [
    {"id":"foreign"}, {"name":"foreign.mp4"}, {"parents":["foreign"]},
    {"trashed":True}, {"mimeType":"text/plain"}, {"size":"1"},
    {"md5Checksum":"0"*32}, {"sha256Checksum":"0"*64},
])
def test_conflicting_artifact_never_overwritten(drive, monkeypatch, change):
    monkeypatch.setattr(drive, "get_file", Mock(return_value={**receipt(), **change}))
    with pytest.raises(RuntimeError, match="conflict"):
        ensure(drive)
    drive.upload_file.assert_not_called()
    drive._upload_file_resumable.assert_not_called()


def test_permission_failure_does_not_mean_absence(drive, monkeypatch):
    monkeypatch.setattr(drive, "get_file", Mock(side_effect=absent(403)))
    with pytest.raises(requests.HTTPError):
        ensure(drive)
    drive.upload_file.assert_not_called()


def test_timeout_without_readback_never_changes_id(drive, monkeypatch):
    monkeypatch.setattr(drive, "get_file", Mock(side_effect=[absent(), absent()]))
    drive.upload_file.side_effect = requests.Timeout("uncertain")
    with pytest.raises(requests.Timeout):
        ensure(drive)
    drive.upload_file.assert_called_once_with(FOLDER, NAME, DATA, "video/mp4", reserved_id=ID)
    drive.generate_file_id.assert_not_called()


def test_sha256_missing_requires_exact_download(drive, monkeypatch):
    row = receipt()
    row.pop("sha256Checksum")
    monkeypatch.setattr(drive, "get_file", Mock(return_value=row))
    drive.download_file.side_effect = None
    drive.download_file.return_value = (DATA, "video/mp4")
    assert ensure(drive) == row
    drive.download_file.assert_called_once_with(ID)
    drive.download_file.return_value = (b"x"*len(DATA), "video/mp4")
    with pytest.raises(RuntimeError, match="readback conflict"):
        ensure(drive)


def test_large_video_uses_same_reserved_id(drive, monkeypatch):
    large = b"x" * (20*1024*1024 + 1)
    monkeypatch.setattr(drive, "get_file", Mock(side_effect=[absent(), receipt(large)]))
    assert ensure(drive, large)["id"] == ID
    drive._upload_file_resumable.assert_called_once_with(FOLDER, NAME, large, "video/mp4", reserved_id=ID)
    drive.upload_file.assert_not_called()


def test_resumable_create_sends_reserved_id_in_metadata(monkeypatch):
    drive = GoogleDriveClient()
    monkeypatch.setattr(drive, "access_token", lambda: "fixture")
    session = Mock(headers={"Location":"https://www.googleapis.com/upload/fixture"})
    finished = Mock(status_code=201)
    finished.json.return_value = {"id": ID}
    post = Mock(return_value=session)
    put = Mock(return_value=finished)
    monkeypatch.setattr("integrations.google_drive.requests.post", post)
    monkeypatch.setattr("integrations.google_drive.requests.put", put)
    assert drive._upload_file_resumable(FOLDER, NAME, DATA, "video/mp4", reserved_id=ID) == {"id": ID}
    assert json.loads(post.call_args.kwargs["data"]) == {"id": ID, "name": NAME, "parents":[FOLDER]}
    assert post.call_args.kwargs["params"]["uploadType"] == "resumable"
