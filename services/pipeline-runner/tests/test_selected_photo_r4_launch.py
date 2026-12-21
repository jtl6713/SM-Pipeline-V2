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
        def selected_photo_admission_ready(self):
            return True
        def post_selected_photo_render(self,payload,claim_id):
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
        def selected_photo_admission_ready(self):
            return True
        def post_selected_photo_render(self,payload,claim_id):
            self.calls+=1
            raise TimeoutError("uncertain")
    renderer=Renderer()
    result=launch_versioned_render(client,renderer,output,identity,{},"base",
                                    expected_snapshot=(),expected_revision=None,preview={})
    assert result["reason"]=="selected_photo_launch_requires_reconciliation"
    assert phases==["claim"] and renderer.calls==1


def test_old_unkeyed_claim_never_replays(monkeypatch):
    from studio_produce.selected_photo_r4_launch import reconcile_versioned_render
    _, output, identity, client, _ = setup()
    output["_selected_photo_output_snapshot"].update(
        remotion_props={"selected_photo_render_identity":identity},
        error_messages={CLAIM:{"claim_id":"old","state":"claimed","identity":identity}})
    class Renderer:
        def post_selected_photo_render(self,*a):
            pytest.fail("old unkeyed claim replayed")
    assert reconcile_versioned_render(client,Renderer(),output,identity,"base")["processed"] is False


def test_keyed_claim_replays_saved_payload_once(monkeypatch):
    from studio_produce import selected_photo_r4_launch as mod
    from studio_produce import selected_photo_render
    from r4.processor import render_snapshot_identity
    _, output, identity, client, _ = setup()
    payload={"durationInFrames":300}
    props={**payload,"selected_photo_render_identity":identity,
           mod.ADMISSION:{"claim_id":"claim-a","snapshot_sha256":mod.snapshot_digest(render_snapshot_identity(output))}}
    output["_selected_photo_output_snapshot"].update(
        remotion_props=props,error_messages={CLAIM:{"claim_id":"claim-a","state":"claimed","identity":identity}})
    monkeypatch.setattr(client,"get_record",lambda *a:output)
    monkeypatch.setattr(selected_photo_render,"render_identity_error",lambda *a,**k:None)
    attached=[]
    monkeypatch.setattr(mod,"commit_launch",lambda *a,**k:attached.append(k))
    class Renderer:
        def selected_photo_admission_ready(self):
            return True
        def post_selected_photo_render(self,body,claim):
            assert body==payload and claim=="claim-a"
            return {"jobId":"job-a"}
    assert mod.reconcile_versioned_render(client,Renderer(),output,identity,"base")["processed"]
    assert attached[0]["phase"]=="attach" and attached[0]["props"]==props
    output["fields"]["Render_Total_Frames"]=301
    assert not mod.reconcile_versioned_render(client,Renderer(),output,identity,"base")["processed"]
    assert len(attached)==1


def test_keyed_http_is_local_no_redirects_no_proxy(monkeypatch):
    from quality_agent import housekeeping_config
    from render import remotion_client as mod
    token = "a" * 64
    claim = "10000000-0000-4000-8000-000000000001"
    job = "job-20261206060000-12345678-" + "b" * 32
    base = "http://127.0.0.1:3333"
    receipt = {"accepted": True, "jobId": job,
               "statusUrl": base + "/status/" + job,
               "renderUrl": base + "/out/managed-v1-" + job + "-" + "c" * 32 + ".mp4"}
    calls = []
    monkeypatch.setattr(housekeeping_config, "selected_photo_admission_token", lambda: token)
    class Response:
        status_code = 200
        def __init__(self, data):
            self.data = data
        def json(self):
            return self.data
    class Session:
        trust_env = True
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def get(self, url, **kwargs):
            assert not self.trust_env and kwargs["allow_redirects"] is False
            assert url == base + "/health"
            calls.append("health")
            return Response({"ok": True, "selectedPhotoAdmissionV1": True})
        def post(self, url, **kwargs):
            assert not self.trust_env and kwargs["allow_redirects"] is False
            assert url == base + "/render"
            assert kwargs["headers"]["Authorization"] == "Bearer " + token
            assert kwargs["headers"]["X-Studio-Render-Claim"] == claim
            assert kwargs["json"] == {"fps": 30, "artifactLifecycle": 1}
            calls.append("post")
            return Response(receipt)
    monkeypatch.setattr(mod.requests, "Session", Session)
    assert not mod.RemotionClient("https://example.invalid").selected_photo_admission_ready()
    assert calls == []
    assert mod.RemotionClient(base).post_selected_photo_render({"fps": 30}, claim) == receipt
    assert calls == ["health", "post"]
    assert mod.RemotionClient("https://render.chicagoshining.com").post_selected_photo_render({"fps": 30}, claim) == receipt
    assert calls == ["health", "post", "health", "post"]
    assert not mod.RemotionClient("https://render.chicagoshining.com.example.invalid").selected_photo_admission_ready()
    assert not mod.RemotionClient("https://render.chicagoshining.com:444").selected_photo_admission_ready()
    assert not mod.RemotionClient("https://render.chicagoshining.com/other").selected_photo_admission_ready()
    monkeypatch.setattr(housekeeping_config, "selected_photo_admission_token", lambda: None)
    assert not mod.RemotionClient(base).selected_photo_admission_ready()
    assert calls == ["health", "post", "health", "post"]


def test_attached_replay_requires_new_capability_and_exact_expected_job(monkeypatch):
    from render import remotion_client as mod
    from quality_agent import housekeeping_config
    from unittest.mock import Mock
    token="a"*64
    claim="10000000-0000-4000-8000-000000000001"
    job="job-20261206060000-12345678-"+"b"*32
    base="http://127.0.0.1:3333"
    monkeypatch.setattr(housekeeping_config,"selected_photo_admission_token",lambda:token)
    session=Mock()
    session.__enter__=Mock(return_value=session)
    session.__exit__=Mock(return_value=False)
    health=Mock(status_code=200)
    health.json.return_value={"ok":True,"selectedPhotoAdmissionV1":True}
    session.get.return_value=health
    monkeypatch.setattr(mod.requests,"Session",Mock(return_value=session))
    client=mod.RemotionClient(base)
    with pytest.raises(RuntimeError,match="admission unavailable"):
        client.post_selected_photo_render({"fps":30},claim,expected_job_id=job)
    session.post.assert_not_called()
    health.json.return_value={**health.json.return_value,"selectedPhotoInterruptedRecoveryV1":True}
    accepted=Mock(status_code=200)
    accepted.json.return_value={"accepted":True,"jobId":job,"statusUrl":base+"/status/"+job,
        "renderUrl":base+"/out/managed-v1-"+job+"-"+"c"*32+".mp4"}
    session.post.return_value=accepted
    assert client.post_selected_photo_render({"fps":30},claim,expected_job_id=job)["jobId"]==job
    assert session.post.call_args.kwargs["headers"]["X-Studio-Expected-Job"]==job
    assert session.trust_env is False
    assert session.post.call_args.kwargs["allow_redirects"] is False
    accepted.json.return_value={**accepted.json.return_value,"jobId":"job-20261206060000-12345678-"+"d"*32}
    with pytest.raises(RuntimeError,match="receipt unverified"):
        client.post_selected_photo_render({"fps":30},claim,expected_job_id=job)


def test_trial_selected_photo_claim_carries_shared_group_before_post(monkeypatch):
    from studio_produce import selected_photo_r4_launch as mod
    from render import concurrent_claim
    from studio_produce import selected_photo_render
    from r4 import processor
    _, output, identity, client, _ = setup()
    group = "20000000-0000-4000-8000-000000000002|composition|9:16"
    monkeypatch.setattr(concurrent_claim, "trial_enabled", lambda: True)
    monkeypatch.setattr(concurrent_claim, "_group", lambda row: group)
    monkeypatch.setattr(processor, "render_snapshot_error", lambda *a: None)
    monkeypatch.setattr(selected_photo_render, "render_identity_error", lambda *a, **k: None)
    monkeypatch.setattr(client, "get_record", lambda *a: output)
    phases = []
    def commit(client, current, identity, *, claim_id, phase, props, **kwargs):
        assert props[mod.ADMISSION]["shared_group_key"] == group
        phases.append(phase)
        output["_selected_photo_output_snapshot"].update(
            remotion_props=props,error_messages={CLAIM:{"claim_id":claim_id,"state":"claimed","identity":identity}})
    monkeypatch.setattr(mod, "commit_launch", commit)
    class Renderer:
        def selected_photo_admission_ready(self):
            return True
        def post_selected_photo_render(self,payload,claim_id):
            assert phases == ["claim"] and mod.ADMISSION not in payload
            return {"jobId":"job-existing"}
    assert mod.launch_versioned_render(client,Renderer(),output,identity,{},"base",
        expected_snapshot=(),expected_revision=None,preview={})["processed"]
    assert phases == ["claim","attach"]
