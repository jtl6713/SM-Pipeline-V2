"""No provider or production writes; exact immutable reservation contract."""
from types import SimpleNamespace
from unittest.mock import Mock
import hashlib
import pytest
from r5.final_artifact_reservation import reserve_artifact,verify_reservation,ArtifactReservationConflict

ARGS=dict(output_record_id="rec12345678901234",job_id="job-123",
          status_url="https://render.chicagoshining.com/status/job-123",
          folder_id="folder",filename="video.mp4",content=b"same mp4")
ROW={**{k:v for k,v in ARGS.items() if k!="content"},
     "output_id":"00000000-0000-0000-0000-000000000123",
     "drive_id":"reserved-file-id-123","sha256":hashlib.sha256(ARGS["content"]).hexdigest(),
     "size_bytes":len(ARGS["content"]),"created_at":"2026-12-07T20:00:00Z"}
CLIENT=SimpleNamespace(_settings={})

@pytest.mark.parametrize("prior",[[],[ROW]])
def test_first_or_repeat_uses_canonical_winner(monkeypatch,prior):
    rest=Mock(side_effect=[prior,[ROW],[ROW]])
    allocate=Mock(return_value="different-candidate-id-456")
    monkeypatch.setattr("supabase_pipeline._rest",rest)
    actual=reserve_artifact(CLIENT,**ARGS,allocate_id=allocate)
    assert actual==ROW
    assert allocate.call_count==(0 if prior else 1)
    assert rest.call_args_list[1].args[2]=="POST"
    assert rest.call_args_list[1].args[3]["p_candidate_drive_id"]==(None if prior else "different-candidate-id-456")

def test_ambiguous_create_or_readback_never_returns_upload_authority(monkeypatch):
    for steps in ([[],RuntimeError("lost response")],[[],[ROW],[]],[[],[]]):
        monkeypatch.setattr("supabase_pipeline._rest",Mock(side_effect=steps))
        with pytest.raises(RuntimeError):
            reserve_artifact(CLIENT,**ARGS,allocate_id=lambda:"candidate-id-12345")

def test_changed_bytes_reject_without_new_candidate(monkeypatch):
    monkeypatch.setattr("supabase_pipeline._rest",Mock(return_value=[ROW]))
    allocate=Mock()
    with pytest.raises(ArtifactReservationConflict):
        reserve_artifact(CLIENT,**{**ARGS,"content":b"other"},allocate_id=allocate)
    allocate.assert_not_called()

def test_before_finalize_exact_same_reservation_required(monkeypatch):
    monkeypatch.setattr("supabase_pipeline._rest",Mock(return_value=[ROW]))
    assert verify_reservation(CLIENT,ROW,**ARGS)==ROW
    monkeypatch.setattr("supabase_pipeline._rest",Mock(return_value=[{**ROW,"drive_id":"different-reserved-id"}]))
    with pytest.raises(ArtifactReservationConflict):
        verify_reservation(CLIENT,ROW,**ARGS)


def test_exact_loopback_status_url_is_supported_but_arbitrary_host_rejected(monkeypatch):
    local="http://127.0.0.1:3333/status/job-123"
    actual={**ROW,"status_url":local}
    monkeypatch.setattr("supabase_pipeline._rest",Mock(side_effect=[[],[actual],[actual]]))
    assert reserve_artifact(CLIENT,**{**ARGS,"status_url":local},allocate_id=lambda:"candidate-id-12345")==actual
    allocate=Mock()
    with pytest.raises(ArtifactReservationConflict):
        reserve_artifact(CLIENT,**{**ARGS,"status_url":"https://wrong.invalid/status/job-123"},allocate_id=allocate)
    allocate.assert_not_called()
