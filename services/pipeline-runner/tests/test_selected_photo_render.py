import json
import pytest

from studio_produce.selected_photo_render import (
    KEY, assert_source_receipt, current_render_identity, render_identity_error,
    request_render_identity,
)
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict, bind_selected_photo_job
from studio_produce.job import new_job
from tests.test_selected_photo_identity import accepted_request


def fixture():
    request = accepted_request()
    request["_selected_photo_acceptance"]["request_uuid"] = "request-uuid"
    request["fields"]["Studio_Production_Job_JSON"] = json.dumps(
        bind_selected_photo_job(request, new_job(route="uploaded:photo_sequence")))
    identity = request_render_identity(request)
    output = {"id": "rec00000000000007", "fields": {
        "Selected_Assets_JSON": json.dumps({KEY: identity}),
        "Remotion_Props_JSON": json.dumps({KEY: identity}),
    }, "_selected_photo_lineage": {
        "request_uuid": "request-uuid", "canonical_authority_verified": True,
        "canonical_versioned": True, "parent_profile": identity["content_profile_id"],
        "output_profile": identity["content_profile_id"],
    }}
    class Client:
        def get_record(self, table, record_id):
            assert record_id == request["id"]
            return request
    return request, output, identity, Client()


def test_exact_render_receipt_and_legacy():
    request, output, identity, client = fixture()
    assert current_render_identity(client, output) == identity
    assert render_identity_error(client, output, identity, require_saved=True) is None
    assert current_render_identity(client, {"fields": {}}) is None
    assert_source_receipt(request, output)


@pytest.mark.parametrize("field,value", [
    ("request_uuid", "other-request"), ("parent_profile", "other-profile"),
    ("output_profile", "other-profile"),
])
def test_cross_lineage_render_rejected(field, value):
    _, output, identity, client = fixture()
    output["_selected_photo_lineage"][field] = value
    assert render_identity_error(client, output, identity)


def test_changed_canonical_acceptance_or_missing_saved_receipt():
    request, output, identity, client = fixture()
    output["fields"]["Remotion_Props_JSON"] = "{}"
    assert render_identity_error(client, output, identity, require_saved=True)
    request["_selected_photo_acceptance"]["idea"]["hold_at"] = "2026-12-06T00:00:00Z"
    assert render_identity_error(client, output, identity)


def test_unmarked_output_rejected_by_versioned_producer():
    request, output, _, _ = fixture()
    output["fields"]["Selected_Assets_JSON"] = "{}"
    with pytest.raises(SelectedPhotoJobConflict):
        assert_source_receipt(request, output)



def test_r5_rejects_lost_receipts_after_poll_started():
    from r5.processor import _current_or_stale
    _, output, identity, _ = fixture()
    output["fields"] = {"Remotion_Job_ID": "job-1", "Remotion_Status_URL": "https://example.test/status"}
    class Client:
        def get_record(self, table, record_id):
            return output
    _, error = _current_or_stale(Client(), output["id"], expected_job_id="job-1",
                                 expected_status_url="https://example.test/status",
                                 expected_selected_identity=identity)
    assert error



def test_independent_render_path_cannot_downgrade_canonical_version():
    _, output, _, client = fixture()
    output["fields"] = {}
    with pytest.raises(SelectedPhotoJobConflict, match="receipt missing"):
        current_render_identity(client, output)
    output["_selected_photo_lineage"]["canonical_versioned"] = False
    assert current_render_identity(client, output) is None
    output["_selected_photo_lineage"]["canonical_authority_verified"] = False
    with pytest.raises(SelectedPhotoJobConflict, match="authority unavailable"):
        current_render_identity(client, output)


def test_r5_canonical_unmarked_request_rejected_before_poll():
    from r5.processor import _current_or_stale
    _, output, _, _ = fixture()
    output["fields"] = {"Remotion_Job_ID": "job-1", "Remotion_Status_URL": "status"}
    class Client:
        def get_record(self, table, record_id):
            return output
    _, error = _current_or_stale(Client(), output["id"], expected_job_id="job-1",
                                 expected_status_url="status")
    assert "receipt missing" in error
