import uuid
from copy import deepcopy
from unittest.mock import Mock

import pytest
from studio_produce import parked_stamp_recovery as recovery

def fixture():
    rid="recqvPmwhrKK1ueg3"
    job_id,pid,numbers,holds=recovery.SCOPE[rid]
    request={"id":rid,"fields":{"Promoted_Content_Item":[pid],"Request_Status":"Promoted",
        "Studio_Master_Asset_Status":"Ready","Studio_Variant_Status":"Ready","Studio_Output_Plan_Status":"Ready"}}
    parent={"id":pid,"fields":{}}
    job={"job_id":job_id,"route":"uploaded:photo_sequence","step":"stamp",
        "detail":recovery.WAIT_DETAIL,"updated_at":"2026-01-01T00:00:00Z"}
    rows=[]
    for number in sorted(numbers):
        oid="rec"+str(number).zfill(14)
        held=number in holds
        story=number in (11906,11907)
        fields={"Output_ID":number,"Content_Item":[pid],"Output_Status":"In Production",
                "Render_Status":"Blocked" if story else "", "Studio_Output_Type":"Story" if story else "Short",
                "Remotion_Error_Message":recovery.STORY_MISSING_SENTENCE if story else "",
                "Do_Not_Publish":held,"Auto_Publish_Enabled":False,"Review_Status":"Pending Review",
                "Publish_Status":"Not Ready"}
        if held:
            fields.update(Publish_Hold_Source="pipeline",Publish_Hold_Reason=recovery.PUBLISH_ONLY_HOLD)
        rows.append({"id":oid,"fields":fields,"_render_claim_output_snapshot":{"id":str(uuid.uuid4()),
            "airtable_record_id":oid}})
    return request,job,parent,rows

def test_exact_reconciled_stamp_one_candidate_read_only():
    request,job,parent,rows=fixture()
    before=deepcopy((request,job,parent,rows))
    rest=Mock(return_value=[])
    parity=Mock(return_value=True)
    assert recovery.committed_stamp_candidate(None,request,job,parent,rows,parity=parity,rest=rest)
    assert (request,job,parent,rows)==before
    parity.assert_called_once()
    rest.assert_called_once()
    assert "studio_render_claims_4403?output_id=in.(" in rest.call_args.args[0]

@pytest.mark.parametrize("key,value",[
    ("Do_Not_Publish",False),("Publish_Hold_Source","operator"),("Publish_Hold_Reason","operator hold"),
    ("Remotion_Job_ID","existing"),("Render_Status","Rendering"),("Publish_Attempt_Count",1),
    ("Studio_Publish_Dispatch_Count",1),("Scheduled_Post_Date","2027-01-01"),("Auto_Publish_Enabled",True),
    ("Studio_Render_Review_Hold_Active",True),("Production_Approved_At","2026-12-12"),
    ("Studio_Story_Voiceover_Receipt_JSON","{}"),("Output_ID",99999),
])
def test_stamp_recovery_refuses_changed_hold_ownership_or_attempt(key,value):
    request,job,parent,rows=fixture()
    rows[0]["fields"][key]=value
    assert not recovery.committed_stamp_candidate(None,request,job,parent,rows,
        parity=lambda *a:True,rest=lambda _:[])

def test_stamp_recovery_rejects_missing_destinations_and_prior_claim():
    request,job,parent,rows=fixture()
    assert not recovery.committed_stamp_candidate(None,request,job,parent,rows,
        parity=lambda *a:False,rest=lambda _:[])
    assert not recovery.committed_stamp_candidate(None,request,job,parent,rows,
        parity=lambda *a:True,rest=lambda _:[{"claim_id":"old"}])
    assert not recovery.committed_stamp_candidate(None,request,{**job,"job_id":"replacement"},parent,rows,
        parity=lambda *a:True,rest=lambda _:[])
    assert not recovery.committed_stamp_candidate(None,request,{**job,"paused":True},parent,rows,
        parity=lambda *a:True,rest=lambda _:[])

def test_completed_sibling_is_not_a_pending_claim_lookup():
    request,job,parent,rows=fixture()
    rows[0]["fields"].update(Render_Status="Rendered",Output_Status="Ready for Review",
        Remotion_Job_ID="original",Final_File_URL="https://media.example/final.mp4",
        Studio_Preview_URL="https://media.example/final.mp4")
    rest=Mock(return_value=[])
    assert recovery.committed_stamp_candidate(None,request,job,parent,rows,parity=lambda *a:True,rest=rest)
    assert rows[0]["_render_claim_output_snapshot"]["id"] not in rest.call_args.args[0]
