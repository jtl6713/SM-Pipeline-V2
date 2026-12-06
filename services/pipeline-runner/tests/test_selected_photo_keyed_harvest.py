from copy import deepcopy
from unittest.mock import Mock

import pytest
import requests
from render import selected_photo_harvest as harvest

JOB = "job-20261206060000-12345678-" + "a"*32
CLAIM = "10000000-0000-4000-8000-000000000001"
FILENAME = "managed-v1-"+JOB+"-"+"b"*32+".mp4"
STATUS = harvest.BASE+"/status/"+JOB
URL = harvest.BASE+"/out/"+FILENAME
IDENTITY = {"selection_revision":"rev-a"}
DATA = b"a"*2048
BINDING = {"job_id":JOB,"status_url":STATUS,"render_url":URL,"filename":FILENAME}
PROVIDER = {"found":True,"accepted":True,"artifactLifecycle":1,"jobId":JOB,
            "statusUrl":STATUS,"renderUrl":URL,"filename":FILENAME,"status":"completed"}


def output():
    return {"id":"rec00000000000007","_selected_photo_output_snapshot":{
        "airtable_record_id":"rec00000000000007","remotion_job_id":JOB,
        "remotion_props":{"selected_photo_render_identity":IDENTITY,
            "studio_selected_photo_admission_v1":{"claim_id":CLAIM,"snapshot_sha256":"c"*64}},
        "error_messages":{"Remotion_Status_URL":STATUS,"Render_Server_URL":URL,
            "Studio_Selected_Photo_Render_Claim":{"schema":"studio.selected-photo.render-claim.1",
                "state":"attached","identity":IDENTITY,"claim_id":CLAIM,"job_id":JOB,"status_url":STATUS}}
    }}


def test_canonical_claim_binds_exact_artifact():
    assert harvest.exact_binding(output(),IDENTITY,JOB,STATUS)==BINDING


@pytest.mark.parametrize("field,value",[
    ("Render_Server_URL",URL.replace("127.0.0.1","example.invalid")),
    ("Render_Server_URL",URL.replace("b"*32,"../bad")),
    ("Remotion_Status_URL",STATUS+"?x=1"),
    ("Studio_Selected_Photo_Render_Claim",None),
])
def test_binding_rejects_changed_or_unkeyed_authority(field,value):
    row=output()
    row["_selected_photo_output_snapshot"]["error_messages"][field]=value
    with pytest.raises(ValueError):
        harvest.exact_binding(row,IDENTITY,JOB,STATUS)


def response(status=200,payload=None,data=DATA,headers=None):
    r=Mock()
    r.__enter__=Mock(return_value=r)
    r.__exit__=Mock(return_value=False)
    r.status_code=status
    r.json.return_value=payload
    r.headers=headers if headers is not None else {"Content-Length":str(len(DATA)),"Content-Type":"video/mp4"}
    r.iter_content.return_value=iter([data[:100],data[100:]])
    return r


def session(monkeypatch,r):
    s=Mock()
    s.__enter__=Mock(return_value=s)
    s.__exit__=Mock(return_value=False)
    s.get.return_value=r
    monkeypatch.setattr(harvest.requests,"Session",Mock(return_value=s))
    return s


def test_status_and_media_no_proxy_or_redirect(monkeypatch):
    s=session(monkeypatch,response(payload=PROVIDER))
    assert harvest.read_status(BINDING)==PROVIDER
    assert s.trust_env is False
    s.get.assert_called_once_with(STATUS,timeout=(5,60),allow_redirects=False)
    s=session(monkeypatch,response())
    assert harvest.read_media(BINDING)==DATA
    assert s.trust_env is False
    assert s.get.call_args.args==(URL,)
    assert s.get.call_args.kwargs["allow_redirects"] is False
    assert s.get.call_args.kwargs["stream"] is True


@pytest.mark.parametrize("status",[302,404,409,429,503])
def test_unknown_or_denied_outcome_never_classified_terminal(monkeypatch,status):
    session(monkeypatch,response(status=status,payload={"status":"failed"}))
    with pytest.raises(RuntimeError):
        harvest.read_status(BINDING)


@pytest.mark.parametrize("changed",[
    {"jobId":"other"},{"found":False},{"accepted":False},{"artifactLifecycle":0},
    {"renderUrl":URL.replace("b"*32,"d"*32)},{"statusUrl":STATUS+"?x=1"},
    {"filename":"wrong.mp4"},{"status":"unknown"},
])
def test_status_requires_exact_provider_identity(monkeypatch,changed):
    session(monkeypatch,response(payload={**PROVIDER,**changed}))
    with pytest.raises(RuntimeError):
        harvest.read_status(BINDING)


@pytest.mark.parametrize("data,headers",[
    (DATA[:-1],None),(DATA+b"x",None),
    (DATA,{"Content-Length":"1073741825","Content-Type":"video/mp4"}),
    (DATA,{"Content-Length":str(len(DATA)),"Content-Type":"text/html"}),
    (DATA,{"Content-Length":str(len(DATA)),"Content-Type":"video/mp4","Content-Encoding":"gzip"}),
])
def test_media_rejects_short_oversized_or_malformed_transport(monkeypatch,data,headers):
    session(monkeypatch,response(data=data,headers=headers))
    with pytest.raises(RuntimeError):
        harvest.read_media(BINDING)


def test_invalid_binding_never_opens_session(monkeypatch):
    constructor=Mock()
    monkeypatch.setattr(harvest.requests,"Session",constructor)
    with pytest.raises(ValueError):
        harvest.read_media({**BINDING,"render_url":"https://example.invalid/out"})
    constructor.assert_not_called()
