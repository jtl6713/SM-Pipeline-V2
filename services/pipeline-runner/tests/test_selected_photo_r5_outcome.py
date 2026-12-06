import pytest
from tests.test_selected_photo_finalization import setup
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
from studio_produce.selected_photo_r5_outcome import OUTCOMES, commit_r5_outcome


@pytest.mark.parametrize("outcome", list(OUTCOMES))
def test_exact_outcome_commit(monkeypatch, outcome):
    import supabase_pipeline
    request, output, identity, client, _ = setup()
    def rest(settings,path,method,body,*,prefer):
        assert path=="rpc/studio_4090_selected_photo_r5_outcome"
        assert body["p_expected_output"]==output["_selected_photo_output_snapshot"]
        assert body["p_expected_request"]==request["_selected_photo_acceptance"]["request_snapshot"]
        assert body["p_outcome"]==outcome
        return [{"output_id":"output-uuid","committed_output":{
            "render_status":OUTCOMES[outcome],"remotion_job_id":"job-a","output_status":"In Production"}}]
    monkeypatch.setattr(supabase_pipeline,"_rest",rest)
    assert commit_r5_outcome(client,output,identity,job_id="job-a",status_url="status",
        outcome=outcome,message="test")["render_status"]==OUTCOMES[outcome]


def test_rejected_outcome_has_no_fallback(monkeypatch):
    import supabase_pipeline
    _, output, identity, client, _ = setup()
    monkeypatch.setattr(supabase_pipeline,"_rest",lambda *a,**k:[])
    with pytest.raises(SelectedPhotoJobConflict,match="lost or unverified"):
        commit_r5_outcome(client,output,identity,job_id="job-a",status_url="status",
                         outcome="provider_failed",message="failure")


def test_wrong_job_or_arbitrary_outcome_never_calls_rpc(monkeypatch):
    import supabase_pipeline
    _, output, identity, client, _ = setup()
    monkeypatch.setattr(supabase_pipeline,"_rest",lambda *a,**k:pytest.fail("unexpected RPC"))
    for job,outcome in [("wrong","provider_failed"),("job-a","Rendered")]:
        with pytest.raises(SelectedPhotoJobConflict,match="snapshot unavailable"):
            commit_r5_outcome(client,output,identity,job_id=job,status_url="status",
                             outcome=outcome,message="failure")
