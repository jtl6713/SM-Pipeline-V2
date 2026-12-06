import pytest
from integrations import r2_upload
from r5 import processor

OUTPUT_ID = "recABCDEFGHIJKLMN"
JOB_ID = "job-20261206060000-12345678-" + ("a" * 32)
KEY = f"studio/previews/{OUTPUT_ID}/jobs/{JOB_ID}.mp4"


def test_large_preview_uses_multipart_transport_and_exact_revision(monkeypatch):
    monkeypatch.setattr(processor, "_preview_settings", lambda client: ("https://upload.example", "test-secret", "studio/previews", "https://preview.example"))
    monkeypatch.setattr(r2_upload, "DIRECT_PUT_MAX_BYTES", 8)
    monkeypatch.setattr(r2_upload.R2UploadClient, "verify_render_preview", lambda self, key, sha256, size_bytes: False)
    calls=[]
    def put(self, key, handle, mime, size):
        calls.append((self._upload_url(),self._secret(),key,handle.read(),mime,size))
        return {"ok":True,"size":size}
    monkeypatch.setattr(r2_upload.R2UploadClient, "_put_multipart", put)
    # After multipart put, ensure_render_preview verifies once more.
    monkeypatch.setattr(
        r2_upload.R2UploadClient,
        "verify_render_preview",
        lambda self, key, sha256, size_bytes, _state={"n": 0}: (_state.update(n=_state["n"] + 1) or _state["n"] > 1),
    )
    key,url=processor._upload_preview(None,output_id=OUTPUT_ID,content=b"123456789",revision_token=JOB_ID)
    assert key==KEY
    assert url=="https://preview.example/"+key
    assert calls==[("https://upload.example","test-secret",key,b"123456789","video/mp4",9)]


def test_large_preview_upload_failure_propagates(monkeypatch):
    monkeypatch.setattr(processor, "_preview_settings", lambda client: ("https://upload.example","test-secret","studio/previews","https://preview.example"))
    monkeypatch.setattr(r2_upload,"DIRECT_PUT_MAX_BYTES",8)
    monkeypatch.setattr(r2_upload.R2UploadClient, "verify_render_preview", lambda self, key, sha256, size_bytes: False)
    def fail(*args,**kwargs):
        raise RuntimeError("multipart failed")
    monkeypatch.setattr(r2_upload.R2UploadClient,"_put_multipart",fail)
    with pytest.raises(RuntimeError,match="multipart failed"):
        processor._upload_preview(None,output_id=OUTPUT_ID,content=b"123456789",revision_token=JOB_ID)


def test_partial_explicit_config_is_rejected():
    with pytest.raises(ValueError):
        r2_upload.R2UploadClient(upload_url="https://upload.example")
