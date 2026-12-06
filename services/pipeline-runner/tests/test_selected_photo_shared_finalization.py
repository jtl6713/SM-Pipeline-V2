from copy import deepcopy
import pytest
from tests.test_selected_photo_render import fixture
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
from studio_produce.selected_photo_shared_finalization import commit_shared_render


def setup(monkeypatch):
    from studio_produce import selected_photo_shared_finalization as mod
    request, source, identity, client = fixture()
    client._settings = {}
    ctx = request["_selected_photo_acceptance"]
    ctx["request_snapshot"] = {"id":"request-uuid"}
    ctx["idea_payload"] = {"Studio_Selected_VO_Receipt":ctx["idea"]["receipt"]}
    source["fields"]["Remotion_Job_ID"] = "render-a"
    target = deepcopy(source)
    target["id"] = "rec00000000000008"
    target["fields"].pop("Remotion_Props_JSON")
    target["fields"].pop("Remotion_Job_ID")
    source["_selected_photo_output_snapshot"] = {
        "id":"source-uuid","airtable_record_id":source["id"],"content_item_id":"parent-uuid",
        "final_file_url":"https://drive.google.com/file/d/file-a/view",
        "studio_preview_url":"https://preview.test/a","error_messages":{"Final_File_ID":"file-a"},
    }
    target["_selected_photo_output_snapshot"] = {
        "id":"target-uuid","airtable_record_id":target["id"],"content_item_id":"parent-uuid",
    }
    monkeypatch.setattr(mod,"render_contract",lambda output: {"frames":100})
    monkeypatch.setattr(mod,"committed_render_receipt_matches",lambda output,job_id:job_id=="render-a")
    return source,target,identity,client


def test_shared_commit_preserves_source_and_does_not_create_provider_job(monkeypatch):
    import supabase_pipeline
    src,dst,ident,client=setup(monkeypatch)
    def rest(settings,path,method,body,*,prefer):
        assert path=="rpc/studio_4090_selected_photo_share_render"
        assert body["p_expected_source"]==src["_selected_photo_output_snapshot"]
        assert body["p_expected_target"]==dst["_selected_photo_output_snapshot"]
        return [{"output_id":"target-uuid","committed_output":{
            "render_status":"Rendered","output_status":"Ready for Review",
            "final_file_url":"https://drive.google.com/file/d/file-a/view",
            "studio_preview_url":"https://preview.test/a",
            "error_messages":{"Final_File_ID":"file-a"},
            "remotion_props":{"shared_render_source_output_id":"source-uuid","shared_render_source_job_id":"render-a"},
        }}]
    monkeypatch.setattr(supabase_pipeline,"_rest",rest)
    assert commit_shared_render(client,src,dst,ident)["render_status"]=="Rendered"


def test_stale_or_rejected_shared_checkpoint_has_no_fallback(monkeypatch):
    import supabase_pipeline
    src,dst,ident,client=setup(monkeypatch)
    monkeypatch.setattr(supabase_pipeline,"_rest",lambda *a,**k:[])
    with pytest.raises(SelectedPhotoJobConflict,match="lost or unverified"):
        commit_shared_render(client,src,dst,ident)
    dst["_selected_photo_output_snapshot"]["content_item_id"]="other-parent"
    monkeypatch.setattr(supabase_pipeline,"_rest",lambda *a,**k:pytest.fail("unexpected RPC"))
    with pytest.raises(SelectedPhotoJobConflict,match="snapshots unavailable"):
        commit_shared_render(client,src,dst,ident)
