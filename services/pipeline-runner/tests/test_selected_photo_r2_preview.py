import hashlib
from unittest.mock import Mock

import pytest
import requests
from integrations.r2_upload import R2UploadClient
from r5 import processor

KEY = "studio/previews/recABCDEFGHIJKLMN/jobs/job-20261206060000-12345678-" + "a"*32 + ".mp4"
DATA = b"exact fixture video bytes"
SHA = hashlib.sha256(DATA).hexdigest()
ORIGIN = "https://upload.example"
PROOF = {"schema":"studio.r2-render-preview.1","key":KEY,"sha256":SHA,"size_bytes":len(DATA)}


def response(status=200, data=DATA, payload=None, headers=None):
    r = Mock()
    r.__enter__ = Mock(return_value=r)
    r.__exit__ = Mock(return_value=False)
    r.status_code = status
    r.headers = headers if headers is not None else {"Content-Type":"video/mp4","Content-Length":str(len(DATA))}
    r.json.return_value = payload
    r.iter_content.return_value = iter([data[:3],data[3:]])
    return r


@pytest.fixture
def storage():
    return R2UploadClient(upload_url=ORIGIN,upload_secret="fixture-secret")


def test_existing_exact_preview_never_uploaded(monkeypatch,storage):
    get = Mock(return_value=response())
    put = Mock(side_effect=AssertionError("unexpected upload"))
    monkeypatch.setattr("integrations.r2_upload.requests.get",get)
    monkeypatch.setattr(storage,"put_object",put)
    assert storage.ensure_render_preview(KEY,DATA)==PROOF
    put.assert_not_called()
    get.assert_called_once()
    assert get.call_args.args == (ORIGIN+"/internal/render-preview",)
    assert get.call_args.kwargs["params"]=={"key":KEY,"size":str(len(DATA))}
    assert get.call_args.kwargs["allow_redirects"] is False
    assert get.call_args.kwargs["stream"] is True
    assert get.call_args.kwargs["headers"]["x-pipeline-secret"]=="fixture-secret"


@pytest.mark.parametrize("lost_response",[False,True])
def test_missing_preview_upload_and_exact_readback(monkeypatch,storage,lost_response):
    absent = response(404,payload={"ok":False,"error":"Not found","key":KEY})
    get = Mock(side_effect=[absent,response()])
    put = Mock(side_effect=requests.Timeout("lost response") if lost_response else None)
    monkeypatch.setattr("integrations.r2_upload.requests.get",get)
    monkeypatch.setattr(storage,"put_object",put)
    assert storage.ensure_render_preview(KEY,DATA)==PROOF
    put.assert_called_once_with(KEY,DATA,"video/mp4")
    assert get.call_count==2


@pytest.mark.parametrize("status,payload",[
    (404,{"ok":False,"error":"Not found","key":"other"}),
    (404,{"ok":False,"error":"Not found"}),
    (200,{"ok":False,"error":"Not found","key":KEY}),
    (403,None),(409,None),(302,None),(503,None),
])
def test_ambiguous_or_denied_read_never_authorizes_write(monkeypatch,storage,status,payload):
    r=response(status,data=b"",payload=payload)
    put=Mock()
    monkeypatch.setattr("integrations.r2_upload.requests.get",Mock(return_value=r))
    monkeypatch.setattr(storage,"put_object",put)
    with pytest.raises(RuntimeError):
        storage.ensure_render_preview(KEY,DATA)
    put.assert_not_called()


@pytest.mark.parametrize("data,headers",[
    (b"x"*len(DATA),None),
    (DATA[:-1],None),
    (DATA+b"x",None),
    (DATA,{"Content-Type":"text/plain","Content-Length":str(len(DATA))}),
    (DATA,{"Content-Type":"video/mp4","Content-Length":"1"}),
    (DATA,{"Content-Type":"video/mp4","Content-Length":str(len(DATA)),"Content-Encoding":"gzip"}),
])
def test_existing_conflicting_preview_never_overwritten(monkeypatch,storage,data,headers):
    monkeypatch.setattr("integrations.r2_upload.requests.get",Mock(return_value=response(data=data,headers=headers)))
    put=Mock()
    monkeypatch.setattr(storage,"put_object",put)
    with pytest.raises(RuntimeError):
        storage.ensure_render_preview(KEY,DATA)
    put.assert_not_called()


def test_upload_ack_is_not_byte_proof(monkeypatch,storage):
    missing=lambda:response(404,payload={"ok":False,"error":"Not found","key":KEY})
    monkeypatch.setattr("integrations.r2_upload.requests.get",Mock(side_effect=[missing(),missing()]))
    put=Mock(return_value={"ok":True})
    monkeypatch.setattr(storage,"put_object",put)
    with pytest.raises(RuntimeError,match="creation not verified"):
        storage.ensure_render_preview(KEY,DATA)
    put.assert_called_once()


@pytest.mark.parametrize("key",["publish/private.mp4",KEY+"\n",KEY.replace("/jobs/","/../jobs/")])
def test_invalid_key_never_contacts_provider(monkeypatch,storage,key):
    get=Mock()
    monkeypatch.setattr("integrations.r2_upload.requests.get",get)
    with pytest.raises(ValueError):
        storage.ensure_render_preview(key,DATA)
    get.assert_not_called()


def test_versioned_r5_uses_exact_key_and_returns_proof(monkeypatch):
    monkeypatch.setattr(processor,"_preview_settings",lambda c:(ORIGIN,"fixture-secret","studio/previews","https://media.example"))
    ensure=Mock(return_value=PROOF)
    monkeypatch.setattr(R2UploadClient,"ensure_render_preview",ensure)
    output_id,job_id=KEY.split("/")[2],KEY.split("/")[-1][:-4]
    assert processor._ensure_versioned_preview(None,output_id=output_id,content=DATA,job_id=job_id)==(KEY,"https://media.example/"+KEY,PROOF)
    ensure.assert_called_once_with(KEY,DATA)


def test_upload_preview_job_revision_uses_idempotent_ensure(monkeypatch):
    monkeypatch.setattr(processor,"_preview_settings",lambda c:(ORIGIN,"fixture-secret","studio/previews","https://media.example"))
    ensure=Mock(return_value=PROOF)
    put=Mock(side_effect=AssertionError("raw put must not run for job revisions"))
    monkeypatch.setattr(R2UploadClient,"ensure_render_preview",ensure)
    monkeypatch.setattr(R2UploadClient,"put_object",put)
    monkeypatch.setattr("integrations.r2_upload.requests.put",put)
    output_id,job_id=KEY.split("/")[2],KEY.split("/")[-1][:-4]
    assert processor._upload_preview(None,output_id=output_id,content=DATA,revision_token=job_id)==(
        KEY,"https://media.example/"+KEY)
    ensure.assert_called_once_with(KEY,DATA)
    put.assert_not_called()


def test_upload_preview_412_falls_back_to_ensure(monkeypatch):
    monkeypatch.setattr(processor,"_preview_settings",lambda c:(ORIGIN,"fixture-secret","studio/previews","https://media.example"))
    conflict=Mock(status_code=412,ok=False,text='{"ok":false,"error":"Render preview already exists","key":"%s"}'%KEY)
    ensure=Mock(return_value=PROOF)
    monkeypatch.setattr("integrations.r2_upload.requests.put",Mock(return_value=conflict))
    monkeypatch.setattr("requests.put",Mock(return_value=conflict))
    monkeypatch.setattr(R2UploadClient,"ensure_render_preview",ensure)
    # Force the legacy PUT path by using a non-job token that still lands under jobs/.
    key=f"studio/previews/recABCDEFGHIJKLMN/jobs/rev-token.mp4"
    assert processor._upload_preview(None,output_id="recABCDEFGHIJKLMN",content=DATA,revision_token="rev-token")==(
        key,"https://media.example/"+key)
    ensure.assert_called_once_with(key,DATA)


def test_native_receipt_bound_to_authenticated_stream(monkeypatch, storage):
    headers={"Content-Type":"video/mp4","Content-Length":str(len(DATA)),
             "X-Render-Preview-Sha256":SHA,"X-Render-Preview-Version":"native-version-1"}
    get=Mock(return_value=response(headers=headers))
    monkeypatch.setattr("integrations.r2_upload.requests.get",get)
    put=Mock()
    monkeypatch.setattr(storage,"put_object",put)
    assert storage.ensure_render_preview(KEY,DATA) == {**PROOF,"native_preview_receipt":{
        "schema":"studio.r2-native-preview.1","key":KEY,"version":"native-version-1",
        "sha256":SHA,"size_bytes":len(DATA)}}
    get.assert_called_once()
    put.assert_not_called()


@pytest.mark.parametrize("version,sha",[(None,SHA),("version","b"*64),("bad version",SHA)])
def test_native_identity_conflict_never_uploads(monkeypatch,storage,version,sha):
    headers={"Content-Type":"video/mp4","Content-Length":str(len(DATA)),
             "X-Render-Preview-Sha256":sha}
    if version is not None:
        headers["X-Render-Preview-Version"]=version
    monkeypatch.setattr("integrations.r2_upload.requests.get",Mock(return_value=response(headers=headers)))
    put=Mock()
    monkeypatch.setattr(storage,"put_object",put)
    with pytest.raises(RuntimeError,match="native identity conflict"):
        storage.ensure_render_preview(KEY,DATA)
    put.assert_not_called()


def test_managed_direct_digest_and_no_blind_retry(monkeypatch,storage):
    put=Mock(side_effect=requests.Timeout("ambiguous"))
    monkeypatch.setattr("integrations.r2_upload.requests.put",put)
    with pytest.raises(requests.Timeout):
        storage.put_object(KEY,DATA,"video/mp4")
    put.assert_called_once()
    assert put.call_args.kwargs["headers"]["x-render-preview-sha256"] == SHA
    assert put.call_args.kwargs["allow_redirects"] is False


def test_managed_multipart_digest_and_no_abort_after_ambiguous_commit(monkeypatch,storage):
    import io
    monkeypatch.setattr("integrations.r2_upload.MPU_PART_BYTES",4)
    create=Mock(ok=True)
    create.json.return_value={"ok":True,"uploadId":"fixture-id"}
    post=Mock(side_effect=[create,requests.Timeout("ambiguous complete")])
    monkeypatch.setattr("integrations.r2_upload.requests.post",post)
    part=Mock(ok=True)
    part.json.return_value={"ok":True,"etag":"fixture-etag"}
    monkeypatch.setattr("integrations.r2_upload.requests.put",Mock(return_value=part))
    with pytest.raises(requests.Timeout):
        storage._put_multipart(KEY,io.BytesIO(DATA),"video/mp4",len(DATA))
    assert post.call_count==2
    assert post.call_args.kwargs["params"]["action"]=="mpu-complete"
    assert post.call_args.kwargs["json"]["sha256"]==SHA
