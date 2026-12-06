import json
import pytest
from studio_produce.selected_photo_finalization import commit_selected_photo_finalization
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
from tests.test_selected_photo_render import fixture


def setup():
    request, output, identity, client = fixture()
    client._settings = {}
    ctx = request["_selected_photo_acceptance"]
    ctx["request_snapshot"] = {"id": "request-uuid"}
    ctx["idea_payload"] = {"Studio_Selected_VO_Receipt": ctx["idea"]["receipt"]}
    output["_selected_photo_output_snapshot"] = {
        "id": "output-uuid", "airtable_record_id": output["id"],
        "remotion_job_id": "job-a", "error_messages": {"Remotion_Status_URL": "status"},
    }
    args = dict(job_id="job-a",status_url="status",file_id="file-a",
                preview_url="https://preview.test/a",preview_key="key-a",
                media_proof={"job_id":"job-a","drive_file_id":"file-a","preview_url":"https://preview.test/a"})
    return request, output, identity, client, args


def test_exact_finalization_snapshot(monkeypatch):
    import supabase_pipeline
    request, output, identity, client, args = setup()
    def rest(settings,path,method,body,*,prefer):
        assert path == "rpc/studio_4090_selected_photo_render_finalize"
        assert body["p_expected_output"] == output["_selected_photo_output_snapshot"]
        assert body["p_expected_request"] == request["_selected_photo_acceptance"]["request_snapshot"]
        assert body["p_identity"] == identity
        return [{"output_id":"output-uuid","committed_output":{
            "remotion_job_id":"job-a","render_status":"Rendered","output_status":"Ready for Review",
            "final_file_url":"https://drive.google.com/file/d/file-a/view","studio_preview_url":args["preview_url"],
            "error_messages":{"Final_File_ID":"file-a","Studio_Preview_R2_Key":"key-a"},
        }}]
    monkeypatch.setattr(supabase_pipeline,"_rest",rest)
    assert commit_selected_photo_finalization(client,output,identity,**args)["render_status"]=="Rendered"


def test_rejected_cas_never_falls_back(monkeypatch):
    import supabase_pipeline
    _, output, identity, client, args = setup()
    monkeypatch.setattr(supabase_pipeline,"_rest",lambda *a,**k:[])
    with pytest.raises(SelectedPhotoJobConflict,match="lost or unverified"):
        commit_selected_photo_finalization(client,output,identity,**args)


def test_missing_proof_or_snapshot_never_calls_rpc(monkeypatch):
    import supabase_pipeline
    monkeypatch.setattr(supabase_pipeline,"_rest",lambda *a,**k:pytest.fail("unexpected RPC"))
    _, output, identity, client, args = setup()
    args["media_proof"]={}
    with pytest.raises(SelectedPhotoJobConflict):
        commit_selected_photo_finalization(client,output,identity,**args)
    output.pop("_selected_photo_output_snapshot")
    with pytest.raises(SelectedPhotoJobConflict):
        commit_selected_photo_finalization(client,output,identity,**args)
