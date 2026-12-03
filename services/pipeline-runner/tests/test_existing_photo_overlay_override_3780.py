import copy
import hashlib
import io
from urllib.parse import quote

import pytest
from PIL import Image

from studio_library.existing_overlay_override import run_existing_overlay_override

SETTINGS = {"supabase_url": "https://example.supabase.co", "supabase_service_role_key": "fixture-only"}
ASSET, PROFILE, SOURCE, PREPARED = "recGeneva03", "recChicago123", "sourceGeneva03", "preparedGeneva03"


@pytest.fixture
def fixture(monkeypatch):
    stream = io.BytesIO()
    Image.new("RGB", (32, 32), "blue").save(stream, format="PNG")
    data = stream.getvalue()
    digest = hashlib.sha256(data).hexdigest()
    metadata = {
        "content_profile_airtable_id": PROFILE, "drive_access_status": "Private",
        "rights_status": "Owned", "raw_source_eligibility": "Ineligible",
        "classification_status": "Needs Classification",
        "intake_batch_id": "2026-11-29-22-AssetIntake",
        "exclusion_reasons": ["Watermarked/Branded"],
        "potential_match_notes": "QA-ASSET-THIRD-PARTY-OVERLAY: BLOCKED [watermark]; evidence",
    }
    row = {"id": "fixture-row", "airtable_record_id": ASSET, "metadata": metadata,
           "active": True, "do_not_use": True, "asset_name": "Geneva 03.png",
           "asset_status": "Available", "media_class": "Image", "asset_role": "Raw Photo",
           "mime_type": "image/png", "file_size_bytes": len(data),
           "google_drive_file_id": SOURCE, "updated_at": "2026-12-02T12:00:00Z"}
    uploads = []
    class Drive:
        def get_file(self, file_id, **kwargs):
            assert file_id == SOURCE
            return {"id": SOURCE, "size": len(data), "mimeType": "image/png", "trashed": False}
        def download_file(self, file_id):
            assert file_id == SOURCE
            return data, "image/png"
        def upload_and_share(self, folder_id, filename, payload, mime):
            assert row["metadata"]["existing_overlay_override"]["state"] == "runner_preparing"
            assert row["do_not_use"] is True
            uploads.append(payload)
            return {"id": PREPARED}
    def rest(settings, path, method, body=None, **kwargs):
        assert "airtable_record_id=eq." + ASSET in path and PROFILE in path
        if method == "PATCH":
            assert "updated_at=eq." + quote(row["updated_at"], safe="") in path
            row.update(copy.deepcopy(body))
        return [copy.deepcopy(row)]
    monkeypatch.setattr("airtable.client.AirtableClient.get_record",
                        lambda self, table, profile: {"id": PROFILE, "fields": {"Profile_Name": "ChicagoShining"}})
    def call(action, **kwargs):
        return run_existing_overlay_override(SETTINGS,
            {"action": action, "asset_id": ASSET, "profile_id": PROFILE, **kwargs},
            rest=rest, drive_factory=Drive,
            brand=lambda **k: {"bytes": k["content"], "filename": k["filename"],
                               "mime_type": k["mime_type"], "watermarked": True})
    def authorize():
        row["metadata"]["existing_overlay_override"] = {
            "state": "preparing", "asset_id": ASSET, "profile_id": PROFILE,
            "rights_confirmed": True, "actor": "recOwner123",
            "source_drive_id": SOURCE, "source_sha256": digest,
        }
    def prepare(expected=digest):
        return call("prepare", expected_sha256=expected, source_drive_id=SOURCE, profile_name="ChicagoShining")
    return row, uploads, digest, call, authorize, prepare


def test_review_then_exact_owner_claim_creates_one_prepared_receipt(fixture):
    row, uploads, digest, call, authorize, prepare = fixture
    assert call("review")["sha256"] == digest
    assert uploads == []
    with pytest.raises(ValueError):
        prepare()
    authorize()
    result = prepare()
    assert result["google_drive_file_id"] == PREPARED
    assert row["metadata"]["existing_overlay_override"]["state"] == "prepared"
    assert row["do_not_use"] is True
    assert row["google_drive_file_id"] == SOURCE
    with pytest.raises(ValueError):
        prepare()
    assert len(uploads) == 1


def test_changed_digest_or_independent_restriction_cannot_upload(fixture):
    row, uploads, digest, call, authorize, prepare = fixture
    authorize()
    with pytest.raises(ValueError):
        prepare("a" * 64)
    row["metadata"]["exclusion_reasons"].append("Rights/Permission")
    with pytest.raises(ValueError):
        prepare()
    assert uploads == []
    assert row["do_not_use"] is True


def test_dated_legacy_review_without_batch_is_allowed_but_other_holds_are_not(fixture):
    row, uploads, digest, call, authorize, prepare = fixture
    m = row["metadata"]
    m.update(intake_batch_id=None, intake_date="2026-11-30T04:40:34.970Z",
             classification_status="Classified", exclusion_reasons=["Other"],
             potential_match_notes="QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW [none]; Visual screening unavailable or inconclusive; frames_checked=0")
    assert call("review")["sha256"] == digest
    for key, value in (("intake_date", None), ("intake_batch_id", "unrelated-batch"),
                       ("classification_status", "Needs Classification"),
                       ("exclusion_reasons", ["Other", "Rights/Permission"])):
        old = m[key]
        m[key] = value
        with pytest.raises(ValueError):
            call("review")
        m[key] = old
    assert uploads == []
    assert row["do_not_use"] is True
