import pytest
from unittest.mock import Mock
from tests.test_selected_photo_finalization import setup
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
from studio_produce.selected_photo_artifact_reservation import (
    KEY, reservation_binding, reserve_artifact, verify_reservation_readback,
)

ARGS = dict(job_id="job-a", status_url="status", folder_id="folder-a",
            filename="render.mp4", content=b"verified bytes")
DRIVE_ID = "reserved-file-id-123"


def fixture():
    request, output, identity, client, _ = setup()
    row = output["_selected_photo_output_snapshot"]
    row["final_file_storage_status"] = "Uploading"
    binding = reservation_binding(output, identity, **ARGS)
    return request, output, identity, client, dict(binding, drive_id=DRIVE_ID)


def test_first_reservation_and_independent_readback(monkeypatch):
    import supabase_pipeline
    request, output, identity, client, expected = fixture()
    allocate = Mock(return_value=DRIVE_ID)
    def rest(settings, path, method, body, *, prefer):
        assert path == "rpc/studio_4090_selected_photo_r5_artifact_reserve"
        assert body["p_expected_output"] == output["_selected_photo_output_snapshot"]
        assert body["p_expected_request"] == request["_selected_photo_acceptance"]["request_snapshot"]
        assert body["p_candidate_drive_id"] == DRIVE_ID
        assert body["p_sha256"] == expected["sha256"]
        assert body["p_size_bytes"] == len(ARGS["content"])
        return [{"output_id":"output-uuid","artifact_reservation":expected}]
    monkeypatch.setattr(supabase_pipeline, "_rest", rest)
    actual = reserve_artifact(client, output, identity, allocate_id=allocate, **ARGS)
    allocate.assert_called_once()
    with pytest.raises(SelectedPhotoJobConflict):
        verify_reservation_readback(output, identity, actual, **ARGS)
    output["_selected_photo_output_snapshot"]["error_messages"][KEY] = expected
    assert verify_reservation_readback(output, identity, actual, **ARGS) == expected


def test_retry_never_allocates_second_id(monkeypatch):
    import supabase_pipeline
    _, output, identity, client, expected = fixture()
    output["_selected_photo_output_snapshot"]["error_messages"][KEY] = expected
    allocate = Mock(side_effect=AssertionError("unexpected allocation"))
    def rest(settings, path, method, body, *, prefer):
        assert body["p_candidate_drive_id"] is None
        return [{"output_id":"output-uuid","artifact_reservation":expected}]
    monkeypatch.setattr(supabase_pipeline, "_rest", rest)
    assert reserve_artifact(client, output, identity, allocate_id=allocate, **ARGS) == expected
    allocate.assert_not_called()


@pytest.mark.parametrize("change", [{"sha256":"0"*64}, {"folder_id":"different"}, {"drive_id":"bad"}])
def test_conflicting_persisted_receipt_blocks_before_allocation(monkeypatch, change):
    import supabase_pipeline
    _, output, identity, client, expected = fixture()
    output["_selected_photo_output_snapshot"]["error_messages"][KEY] = dict(expected, **change)
    allocate = Mock(side_effect=AssertionError("unexpected allocation"))
    monkeypatch.setattr(supabase_pipeline, "_rest", lambda *a, **k: pytest.fail("unexpected RPC"))
    with pytest.raises(SelectedPhotoJobConflict):
        reserve_artifact(client, output, identity, allocate_id=allocate, **ARGS)


@pytest.mark.parametrize("result", [[], [{"output_id":"foreign"}]])
def test_rejected_or_ambiguous_reservation_never_authorizes_upload(monkeypatch, result):
    import supabase_pipeline
    _, output, identity, client, expected = fixture()
    monkeypatch.setattr(supabase_pipeline, "_rest", lambda *a, **k: result)
    with pytest.raises(SelectedPhotoJobConflict):
        reserve_artifact(client, output, identity, allocate_id=lambda: DRIVE_ID, **ARGS)
