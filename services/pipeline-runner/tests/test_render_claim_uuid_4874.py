"""Exact claim interoperability regression, no production or provider I/O."""
from unittest.mock import Mock, patch
import pytest
from render import concurrent_claim
from render.remotion_client import RemotionClient
from render.selected_photo_harvest import validate_binding

V4 = "10000000-0000-4000-8000-000000000001"
V5 = "31f5d878-0ac0-5896-9a92-78d4ac4b227b"
JOB = "job-20261206060000-12345678-" + "a"*32
FILENAME = "managed-v1-" + JOB + "-" + "b"*32 + ".mp4"
STATUS = "http://127.0.0.1:3333/status/" + JOB
URL = "http://127.0.0.1:3333/out/" + FILENAME
BODY = {"fps":30, "durationInFrames":178}

@pytest.mark.parametrize("claim",[V4,V5])
def test_keyed_post_and_harvest_contract(claim):
    renderer = RemotionClient("http://127.0.0.1:3333")
    receipt = {"accepted":True,"jobId":JOB,"statusUrl":STATUS,"renderUrl":URL}
    session = Mock()
    session.__enter__ = Mock(return_value=session)
    session.__exit__ = Mock(return_value=False)
    session.post.return_value.status_code = 200
    session.post.return_value.json.return_value = receipt
    with patch.object(renderer,"selected_photo_admission_ready",return_value=True), \
         patch("quality_agent.housekeeping_config.selected_photo_admission_token",return_value="a"*64), \
         patch("render.remotion_client.requests.Session",return_value=session):
        assert renderer.post_selected_photo_render(BODY,claim)==receipt
    session.post.assert_called_once()
    assert session.post.call_args.kwargs["headers"]["X-Studio-Render-Claim"]==claim
    assert session.post.call_args.kwargs["json"]=={**BODY,"artifactLifecycle":1}
    assert session.post.call_args.kwargs["allow_redirects"] is False
    binding = {"claim_id":claim,"job_id":JOB,"status_url":STATUS,"render_url":URL,"filename":FILENAME}
    validate_binding(binding)
    marker = {"claim_id":claim,"state":"attached","job_id":JOB,"status_url":STATUS}
    output = {"id":"rec00000000000001","fields":{concurrent_claim.MARKER:marker},
              "_render_claim_output_snapshot":{"id":V4,"airtable_record_id":"rec00000000000001",
               "remotion_job_id":JOB,"error_messages":{concurrent_claim.MARKER:marker,
               "Remotion_Status_URL":STATUS,"Render_Server_URL":URL}}}
    assert concurrent_claim.binding_from_output(output)==binding

@pytest.mark.parametrize("bad",[V5.replace("-5896-","-6896-"),V5.replace("-9a92-","-0a92-"),V5+"\n",V5.upper(),None, "../escape"])
def test_other_ids_rejected_before_post_and_harvest(bad):
    renderer=RemotionClient("http://127.0.0.1:3333")
    with patch.object(renderer,"selected_photo_admission_ready",return_value=True), \
         patch("render.remotion_client.requests.Session") as session:
        with pytest.raises(RuntimeError,match="invalid selected-photo renderer claim"):
            renderer.post_selected_photo_render(BODY,bad)
        session.assert_not_called()
    with pytest.raises(ValueError):
        validate_binding({"claim_id":bad,"job_id":JOB,"status_url":STATUS,"render_url":URL,"filename":FILENAME})
