"""An existing R4 claim owns the source, even when the producer resumes stamp."""
from unittest.mock import Mock
import pytest
from studio_produce import stamp
from studio_produce import selected_photo_render

def row(state=None, status="Ready for Render", job="job-original"):
    fields={"Output_Status":"In Production","Render_Status":status}
    if state is not None:
        fields["Studio_R4_Render_Claim_4403"]={"state":state,"job_id":job}
        fields["Remotion_Job_ID"]=job
    return {"id":"recStory","fields":fields}

@pytest.fixture
def rig(monkeypatch):
    monkeypatch.setattr(stamp,"_parent_with_shared_voiceover_duration",lambda p:p)
    monkeypatch.setattr(stamp,"ensure_catalog_music",Mock())
    monkeypatch.setattr(selected_photo_render,"request_render_identity",lambda r:None)
    package=Mock(return_value={"fixture":True})
    fields=Mock(return_value={"Render_Status":"Ready for Render"})
    monkeypatch.setattr(stamp,"source_package",package)
    monkeypatch.setattr(stamp,"stamp_fields",fields)
    client=Mock()
    return client,package,fields

@pytest.mark.parametrize("state,status",[
    ("claimed","Ready for Render"),("attached","Rendering"),
    ("attached","Ready for Render"),("invalid","Ready for Render"),
    ("settled","Failed"),
])
def test_claim_owned_output_never_restamped(rig,state,status):
    client,package,fields=rig
    result=stamp.stamp_outputs(client,{},[row(state,status)],None)
    assert result=={"stamped":1,"missing":[],"total":1}
    package.assert_not_called()
    fields.assert_not_called()
    client.update_record.assert_not_called()

def test_claim_attached_during_package_build_is_not_overwritten(rig):
    client,package,fields=rig
    client.get_record.return_value=row("attached","Rendering")
    result=stamp.stamp_outputs(client,{},[row()],None)
    assert result["missing"]==[]
    package.assert_called_once()
    fields.assert_not_called()
    client.update_record.assert_not_called()

def test_unclaimed_sibling_still_stamps(rig):
    client,package,fields=rig
    current=row()
    client.get_record.return_value=current
    result=stamp.stamp_outputs(client,{},[row()],None)
    assert result=={"stamped":1,"missing":[],"total":1}
    package.assert_called_once()
    fields.assert_called_once_with({"fixture":True},None,existing=current)
    client.update_record.assert_called_once()

def test_wrong_readback_identity_fails_closed(rig):
    client,package,fields=rig
    client.get_record.return_value={"id":"recOther","fields":{}}
    result=stamp.stamp_outputs(client,{},[row()],None)
    assert result["missing"]==["recStory"]
    client.update_record.assert_not_called()
