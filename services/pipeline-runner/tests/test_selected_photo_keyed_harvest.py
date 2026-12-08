from copy import deepcopy
import hashlib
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
BINDING = {"job_id":JOB,"claim_id":CLAIM,"status_url":STATUS,"render_url":URL,"filename":FILENAME}
PROVIDER = {"found":True,"accepted":True,"artifactLifecycle":1,"jobId":JOB,
            "statusUrl":STATUS,"renderUrl":URL,"filename":FILENAME,"status":"completed"}


PROOF = {"ok":True,"schema":"studio.selected-photo-terminal.1","claim_id":CLAIM,
         "job_id":JOB,"filename":FILENAME,"status":"completed",
         "artifact":{"sha256":hashlib.sha256(DATA).hexdigest(),"size_bytes":len(DATA)}}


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
    assert harvest.read_media(BINDING,PROOF)==DATA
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
        harvest.read_media(BINDING,PROOF)


def test_invalid_binding_never_opens_session(monkeypatch):
    constructor=Mock()
    monkeypatch.setattr(harvest.requests,"Session",constructor)
    with pytest.raises(ValueError):
        harvest.read_media({**BINDING,"render_url":"https://example.invalid/out"},PROOF)
    constructor.assert_not_called()


def test_authenticated_terminal_projection(monkeypatch):
    from quality_agent import housekeeping_config
    monkeypatch.setattr(housekeeping_config,"selected_photo_admission_token",lambda:"d"*64)
    s=session(monkeypatch,response(payload=PROOF))
    assert harvest.read_terminal_proof(BINDING,"completed")==PROOF
    assert s.trust_env is False
    s.get.assert_called_once_with(harvest.BASE+"/internal/terminal-proof/"+JOB,
        headers={"Authorization":"Bearer "+"d"*64,"X-Studio-Render-Claim":CLAIM},
        timeout=(5,30),allow_redirects=False)


@pytest.mark.parametrize("status",[302,403,404,409,429,503])
def test_terminal_proof_http_uncertainty(monkeypatch,status):
    from quality_agent import housekeeping_config
    monkeypatch.setattr(housekeeping_config,"selected_photo_admission_token",lambda:"d"*64)
    session(monkeypatch,response(status=status,payload=PROOF))
    with pytest.raises(RuntimeError,match="unavailable"):
        harvest.read_terminal_proof(BINDING,"completed")


@pytest.mark.parametrize("change",[
    {"ok":False},{"schema":"wrong"},{"claim_id":"wrong"},{"job_id":"wrong"},
    {"filename":"wrong.mp4"},{"status":"failed"},{"artifact":None},
    {"artifact":{"sha256":"z"*64,"size_bytes":2048}},
    {"artifact":{"sha256":"a"*64,"size_bytes":"2048"}},
    {"artifact":{"sha256":"a"*64,"size_bytes":1073741825}},
    {"unexpected":True},
])
def test_terminal_proof_rejects_conflicting_receipt(change):
    with pytest.raises(RuntimeError):
        harvest.validate_terminal_proof(BINDING,{**PROOF,**change},"completed")


def test_failed_outcome_requires_exact_receipt_without_media():
    failed={**PROOF,"status":"failed","artifact":None}
    assert harvest.validate_terminal_proof(BINDING,failed,"failed")==failed
    with pytest.raises(RuntimeError):
        harvest.validate_terminal_proof(BINDING,{**failed,"artifact":PROOF["artifact"]},"failed")
    with pytest.raises(RuntimeError):
        harvest.validate_terminal_proof(BINDING,failed,"completed")


def test_same_length_changed_video_rejected(monkeypatch):
    session(monkeypatch,response(data=b"b"*len(DATA)))
    with pytest.raises(RuntimeError,match="checksum differs"):
        harvest.read_media(BINDING,PROOF)


def test_proof_size_not_transport_size_is_authoritative(monkeypatch):
    session(monkeypatch,response(headers={"Content-Type":"video/mp4","Content-Length":str(len(DATA)+1)}))
    with pytest.raises(RuntimeError,match="size differs"):
        harvest.read_media(BINDING,PROOF)


def test_missing_credential_never_contacts_provider(monkeypatch):
    from quality_agent import housekeeping_config
    monkeypatch.setattr(housekeeping_config,"selected_photo_admission_token",lambda:None)
    constructor=Mock()
    monkeypatch.setattr(harvest.requests,"Session",constructor)
    with pytest.raises(RuntimeError,match="credential"):
        harvest.read_terminal_proof(BINDING,"completed")
    constructor.assert_not_called()


@pytest.mark.parametrize("state",["completed","failed"])
def test_r5_missing_terminal_proof_never_changes_output_or_uploads(monkeypatch,state):
    from r5 import processor
    from studio_produce import selected_photo_render
    from studio_produce import selected_photo_r5_outcome

    row=output()
    row["fields"]={"Remotion_Job_ID":JOB,"Remotion_Status_URL":STATUS}
    client=Mock()
    monkeypatch.setattr(processor,"_current_or_stale",lambda *a,**k:(row,None))
    monkeypatch.setattr(selected_photo_render,"source_receipt",lambda *a:IDENTITY)
    monkeypatch.setattr(selected_photo_render,"render_receipt",lambda *a:IDENTITY)
    monkeypatch.setattr(processor,"get_render_server_url",lambda *a:harvest.BASE)
    monkeypatch.setattr(harvest,"read_status",lambda *a:{**PROVIDER,"status":state})
    def fail(*a,**k):
        raise RuntimeError("Durable terminal proof unavailable")
    monkeypatch.setattr(harvest,"read_terminal_proof",fail)
    write=Mock(side_effect=AssertionError("unexpected outcome mutation"))
    download=Mock(side_effect=AssertionError("unexpected download"))
    drive=Mock(side_effect=AssertionError("unexpected Drive access"))
    monkeypatch.setattr(selected_photo_r5_outcome,"commit_r5_outcome",write)
    monkeypatch.setattr(harvest,"read_media",download)
    monkeypatch.setattr(processor,"GoogleDriveClient",drive)
    result=processor.process_one_output(client,row)
    assert result["reason"]=="selected_photo_terminal_proof_unverified"
    assert not result["processed"]
    write.assert_not_called()
    download.assert_not_called()
    drive.assert_not_called()
    client.update_record.assert_not_called()


def test_only_exact_absence_authorizes_recovery(monkeypatch):
    session(monkeypatch,response(status=404,payload={"found":False,"error":"Job not found."}))
    with pytest.raises(harvest.KeyedRenderMissing):
        harvest.read_status(BINDING)
    for status in (403,409,429,503):
        session(monkeypatch,response(status=status,payload={"found":False,"error":"Job not found."}))
        with pytest.raises(RuntimeError) as exc:
            harvest.read_status(BINDING)
        assert not isinstance(exc.value,harvest.KeyedRenderMissing)


def test_attached_recovery_preserves_exact_identity_and_checks_authorization(monkeypatch):
    from studio_produce import selected_photo_r4_launch as launch, selected_photo_render
    from r4.processor import render_snapshot_identity
    row=output()
    row["fields"]={"Remotion_Job_ID":JOB,"Remotion_Status_URL":STATUS}
    snapshot=row["_selected_photo_output_snapshot"]
    snapshot.update(render_status="Rendering",output_status="In Production",publish_status="Not Ready")
    snapshot["remotion_props"][launch.ADMISSION]["snapshot_sha256"]=launch.snapshot_digest(render_snapshot_identity(row))
    monkeypatch.setattr(selected_photo_render,"render_identity_error",lambda *a,**k:None)
    renderer=Mock()
    renderer.post_selected_photo_render.return_value={"jobId":JOB,"statusUrl":STATUS,"renderUrl":URL}
    assert launch.recover_attached_render(Mock(),renderer,row,IDENTITY,BINDING)["jobId"]==JOB
    renderer.post_selected_photo_render.assert_called_once_with({},CLAIM,expected_job_id=JOB)
    for field,value in [("review_status","Approved"),("auto_publish_enabled",True),("render_status","Rendered"),("final_file_url","existing")]:
        changed=deepcopy(row)
        changed["_selected_photo_output_snapshot"][field]=value
        with pytest.raises(launch.SelectedPhotoJobConflict):
            launch.recover_attached_render(Mock(),renderer,changed,IDENTITY,BINDING)
    renderer.post_selected_photo_render.assert_called_once()


def test_only_exact_absence_enters_same_job_replay(monkeypatch):
    session(monkeypatch,response(status=404,payload={"found":False,"error":"Job not found."}))
    with pytest.raises(harvest.KeyedRenderMissing):
        harvest.read_status(BINDING)
    session(monkeypatch,response(status=404,payload={"found":False,"error":"Not found"}))
    with pytest.raises(RuntimeError) as exc:
        harvest.read_status(BINDING)
    assert not isinstance(exc.value,harvest.KeyedRenderMissing)


def test_attached_recovery_uses_exact_saved_package_and_job(monkeypatch):
    from r4.processor import render_snapshot_identity
    from studio_produce.selected_photo_r4_launch import recover_attached_render, snapshot_digest
    from studio_produce import selected_photo_render
    row=output()
    row["fields"]={"Remotion_Job_ID":JOB,"Remotion_Status_URL":STATUS}
    snapshot=row["_selected_photo_output_snapshot"]
    snapshot.update(render_status="Rendering",output_status="In Production",publish_status="Not Ready")
    props=snapshot["remotion_props"]
    props["fps"]=30
    props["studio_selected_photo_admission_v1"]["snapshot_sha256"]=snapshot_digest(render_snapshot_identity(row))
    monkeypatch.setattr(selected_photo_render,"render_identity_error",lambda *a,**k:None)
    renderer=Mock()
    renderer.post_selected_photo_render.return_value={"jobId":JOB,"statusUrl":STATUS,"renderUrl":URL}
    assert recover_attached_render(Mock(),renderer,row,IDENTITY,BINDING)["jobId"]==JOB
    renderer.post_selected_photo_render.assert_called_once_with({"fps":30},CLAIM,expected_job_id=JOB)
    for changes in [{"review_status":"approved"},{"published_at":"now"},{"final_file_url":"file"},{"publish_hold_reason":"hold"}]:
        altered=deepcopy(row)
        altered["_selected_photo_output_snapshot"].update(changes)
        with pytest.raises(RuntimeError):
            recover_attached_render(Mock(),renderer,altered,IDENTITY,BINDING)
    assert renderer.post_selected_photo_render.call_count==1


@pytest.mark.parametrize("dry_run",[True,False])
def test_r5_recovery_only_on_exact_missing_status(monkeypatch,dry_run):
    from r5 import processor
    from studio_produce import selected_photo_render,selected_photo_r4_launch
    row=output()
    row["fields"]={"Remotion_Job_ID":JOB,"Remotion_Status_URL":STATUS}
    client=Mock()
    monkeypatch.setattr(processor,"_current_or_stale",lambda *a,**k:(row,None))
    monkeypatch.setattr(selected_photo_render,"source_receipt",lambda *a:IDENTITY)
    monkeypatch.setattr(selected_photo_render,"render_receipt",lambda *a:IDENTITY)
    monkeypatch.setattr(processor,"get_render_server_url",lambda *a:harvest.BASE)
    monkeypatch.setattr(harvest,"read_status",Mock(side_effect=harvest.KeyedRenderMissing("missing")))
    resume=Mock(return_value={"jobId":JOB})
    monkeypatch.setattr(selected_photo_r4_launch,"recover_attached_render",resume)
    result=processor.process_one_output(client,row,dry_run=dry_run)
    assert not result["processed"]
    assert resume.call_count==(0 if dry_run else 1)
    client.update_record.assert_not_called()

@pytest.mark.parametrize("dry_run",[True,False])
@pytest.mark.parametrize("state",["missing","rendering","failed","proof_missing"])
def test_exact_selected_photo_completion_never_replays_or_mutates_unverified_job(monkeypatch,dry_run,state):
    from r5 import processor
    from studio_produce import selected_photo_render,selected_photo_r4_launch,selected_photo_r5_outcome
    row=output()
    row["fields"]={"Remotion_Job_ID":JOB,"Remotion_Status_URL":STATUS,
                   "Render_Status":"Rendering","Output_Status":"In Production","Auto_Publish_Enabled":False}
    client=Mock()
    monkeypatch.setattr(processor,"_current_or_stale",lambda *a,**k:(row,None))
    monkeypatch.setattr(selected_photo_render,"source_receipt",lambda *a:IDENTITY)
    monkeypatch.setattr(selected_photo_render,"render_receipt",lambda *a:IDENTITY)
    monkeypatch.setattr(processor,"get_render_server_url",lambda *a:harvest.BASE)
    read=Mock(side_effect=harvest.KeyedRenderMissing("missing")) if state=="missing" else Mock(return_value={**PROVIDER,"status":"completed" if state=="proof_missing" else state})
    monkeypatch.setattr(harvest,"read_status",read)
    monkeypatch.setattr(harvest,"read_terminal_proof",Mock(side_effect=RuntimeError("unverified")))
    resume=Mock(side_effect=AssertionError("exact harvest never launches"))
    write=Mock(side_effect=AssertionError("unverified outcome cannot mutate"))
    monkeypatch.setattr(selected_photo_r4_launch,"recover_attached_render",resume)
    monkeypatch.setattr(selected_photo_r5_outcome,"commit_r5_outcome",write)
    result=processor._process_one_output(client,row,dry_run=dry_run,expected_existing_job_id=JOB)
    assert not result["processed"]
    assert result["reason"]==({"missing":"selected_photo_renderer_missing","rendering":"r5_exact_terminal_completion_unverified","failed":"r5_exact_terminal_completion_unverified","proof_missing":"selected_photo_terminal_proof_unverified"}[state])
    resume.assert_not_called()
    write.assert_not_called()
    client.update_record.assert_not_called()


def test_exact_selected_photo_dry_run_requires_bound_claim_and_durable_completed_proof(monkeypatch):
    from r5 import processor
    from studio_produce import selected_photo_render
    row=output()
    row["fields"]={"Remotion_Job_ID":JOB,"Remotion_Status_URL":STATUS,
                   "Render_Status":"Rendering","Output_Status":"In Production","Auto_Publish_Enabled":False}
    client=Mock()
    monkeypatch.setattr(processor,"_current_or_stale",lambda *a,**k:(row,None))
    monkeypatch.setattr(selected_photo_render,"source_receipt",lambda *a:IDENTITY)
    monkeypatch.setattr(selected_photo_render,"render_receipt",lambda *a:IDENTITY)
    monkeypatch.setattr(processor,"get_render_server_url",lambda *a:harvest.BASE)
    read=Mock(return_value=PROVIDER)
    proof=Mock(return_value=PROOF)
    monkeypatch.setattr(harvest,"read_status",read)
    monkeypatch.setattr(harvest,"read_terminal_proof",proof)
    assert processor._exact_existing_completion_allowed(row,JOB,IDENTITY)
    assert not processor._exact_existing_completion_allowed(row,JOB,{"selection_revision":"wrong"})
    result=processor._process_one_output(client,row,dry_run=True,expected_existing_job_id=JOB)
    assert result["route"]=="complete" and result["dry_run"] is True
    proof.assert_called_once_with(BINDING,"completed")
    client.update_record.assert_not_called()
    assert processor._process_one_output(client,row,dry_run=True,expected_existing_job_id=JOB+"-wrong")["reason"]=="r5_exact_completion_precondition_changed"
    row["fields"]["Review_Status"]="Approved"
    assert not processor._exact_existing_completion_allowed(row,JOB,IDENTITY)
