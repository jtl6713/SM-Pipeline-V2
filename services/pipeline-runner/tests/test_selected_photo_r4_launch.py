from copy import deepcopy
import pytest
from tests.test_selected_photo_finalization import setup
from studio_produce.selected_photo_identity import SelectedPhotoJobConflict
from studio_produce.selected_photo_r4_launch import CLAIM, commit_launch, launch_versioned_render


def test_claim_and_attach_exact_snapshot(monkeypatch):
    import supabase_pipeline
    request, output, identity, client, _ = setup()
    row = output["_selected_photo_output_snapshot"]
    row["remotion_job_id"] = None
    row["error_messages"] = {}
    props = {"selected_photo_render_identity": identity}
    claim_id = "claim-a"
    def rest(settings,path,method,body,*,prefer):
        assert path == "rpc/studio_4090_selected_photo_r4_launch"
        assert body["p_expected_output"] == row
        assert body["p_claim_id"] == claim_id
        phase = body["p_phase"]
        receipt = {"claim_id":claim_id,"identity":identity,
                   "state":"claimed" if phase=="claim" else "attached"}
        actual = {"remotion_props":props,"error_messages":{CLAIM:receipt}}
        if phase=="attach":
            receipt["status_url"]="status"
            actual.update(remotion_job_id="job-a",render_status="Rendering")
        return [{"output_id":"output-uuid","committed_output":actual}]
    monkeypatch.setattr(supabase_pipeline,"_rest",rest)
    actual = commit_launch(client,output,identity,claim_id=claim_id,phase="claim",props=props)
    row.update(actual)
    with pytest.raises(SelectedPhotoJobConflict,match="already claimed"):
        commit_launch(client,output,identity,claim_id="rival",phase="claim",props=props)
    assert commit_launch(client,output,identity,claim_id=claim_id,phase="attach",props=props,
                         response={"jobId":"job-a","statusUrl":"status"})["remotion_job_id"]=="job-a"


def test_unconfirmed_claim_never_submits(monkeypatch):
    from studio_produce import selected_photo_r4_launch as mod
    _, output, identity, client, _ = setup()
    def rejected(*a,**k):
        raise SelectedPhotoJobConflict("claim rejected")
    monkeypatch.setattr(mod,"commit_launch",rejected)
    class Renderer:
        def post_render(self,payload):
            pytest.fail("unconfirmed claim submitted")
    result=launch_versioned_render(client,Renderer(),output,identity,{},"base",
                                    expected_snapshot=(),expected_revision=None,preview={})
    assert result["reason"]=="selected_photo_launch_claim_unverified"


def test_ambiguous_post_keeps_claim_without_replay(monkeypatch):
    from studio_produce import selected_photo_r4_launch as mod
    from studio_produce import selected_photo_render
    from r4 import processor
    _, output, identity, client, _ = setup()
    phases=[]
    def commit(client,current,identity,*,claim_id,phase,props,**kwargs):
        phases.append(phase)
        output["_selected_photo_output_snapshot"].update(
            remotion_props=props,error_messages={CLAIM:{"claim_id":claim_id,"state":"claimed","identity":identity}})
    monkeypatch.setattr(mod,"commit_launch",commit)
    monkeypatch.setattr(client,"get_record",lambda *a:output)
    monkeypatch.setattr(processor,"render_snapshot_error",lambda *a:None)
    monkeypatch.setattr(selected_photo_render,"render_identity_error",lambda *a,**k:None)
    class Renderer:
        calls=0
        def post_render(self,payload):
            self.calls+=1
            raise TimeoutError("uncertain")
    renderer=Renderer()
    result=launch_versioned_render(client,renderer,output,identity,{},"base",
                                    expected_snapshot=(),expected_revision=None,preview={})
    assert result["reason"]=="selected_photo_launch_requires_reconciliation"
    assert phases==["claim"] and renderer.calls==1
