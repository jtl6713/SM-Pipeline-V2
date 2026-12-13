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


def test_real_list_fallback_hydrates_exact_parked_stamp_claim_snapshots():
    from studio_produce.context import load_outputs
    request,job,parent,rows=fixture()
    parent["fields"]["Content_ID"]=2429
    lean=[{"id":r["id"],"fields":deepcopy(r["fields"])} for r in rows]
    client=Mock()
    client.list_records.return_value=lean
    by_id={r["id"]:r for r in rows}
    client.get_record.side_effect=lambda table,oid:by_id[oid]
    assert not recovery.committed_stamp_candidate(client,request,job,parent,lean,
        parity=lambda *a:True,rest=lambda _:[])
    hydrated=load_outputs(client,request["id"],parent)
    assert hydrated==rows
    assert client.get_record.call_count==6
    rest=Mock(return_value=[])
    assert recovery.committed_stamp_candidate(client,request,job,parent,hydrated,
        parity=lambda *a:True,rest=rest)
    assert all(r["_render_claim_output_snapshot"]["id"] in rest.call_args.args[0] for r in rows)


def test_list_fallback_does_not_hydrate_wrong_family_or_incomplete_list():
    from studio_produce.context import load_outputs
    request,job,parent,rows=fixture()
    parent["fields"]["Content_ID"]=2429
    lean=[{"id":r["id"],"fields":deepcopy(r["fields"])} for r in rows]
    client=Mock()
    client.list_records.return_value=lean
    assert load_outputs(client,"recUnrelated",parent)==lean
    client.list_records.return_value=lean[:-1]
    assert load_outputs(client,request["id"],parent)==lean[:-1]
    client.get_record.assert_not_called()


@pytest.mark.parametrize("source,expected",[("pipeline",True),("operator",False)])
def test_native_hold_source_survives_actual_supabase_projection(source,expected):
    from supabase_reads import _record_from_row, _list_select
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    request,job,parent,rows=fixture()
    assert "publish_hold_source" in _list_select(PLATFORM_OUTPUTS_TABLE).split(",")
    shaped=[]
    for original in rows:
        f=original["fields"]
        snap=original["_render_claim_output_snapshot"]
        raw={**snap,"output_number":f["Output_ID"],"output_status":f["Output_Status"],
             "render_status":f["Render_Status"] or None,"studio_output_type":f["Studio_Output_Type"],
             "do_not_publish":f["Do_Not_Publish"],"auto_publish_enabled":False,
             "review_status":f["Review_Status"],"publish_status":f["Publish_Status"],
             "publish_hold_reason":f.get("Publish_Hold_Reason"),
             "publish_hold_source":source if f["Do_Not_Publish"] else None,
             "content_items":{"airtable_record_id":parent["id"]},
             "error_messages":{"Remotion_Error_Message":f["Remotion_Error_Message"]}}
        row=_record_from_row(raw,PLATFORM_OUTPUTS_TABLE)
        row["_render_claim_output_snapshot"]=raw
        if f["Do_Not_Publish"]:
            assert row["fields"]["Publish_Hold_Source"]==source
        shaped.append(row)
    assert recovery.committed_stamp_candidate(None,request,job,parent,shaped,
        parity=lambda *a:True,rest=lambda _:[]) is expected


def ventanita_fixture():
    rid=recovery.VENTANITA_REQUEST
    request,job,parent,_=fixture()
    job_id,pid,numbers,holds=recovery.SCOPE[rid]
    request["id"]=rid
    request["fields"]["Promoted_Content_Item"]=[pid]
    job["job_id"]=job_id
    parent["id"]=pid
    rows=[]
    for n in sorted(numbers):
        oid=(recovery.VENTANITA_TARGETS | recovery.VENTANITA_SIBLINGS)[n]
        fields={"Output_ID":n,"Content_Item":[pid],"Do_Not_Publish":n in holds,
            "Auto_Publish_Enabled":False,"Review_Status":"Pending Review","Publish_Status":"Not Ready",
            "Output_Status":"In Production","Render_Status":"Blocked",
            "Studio_Output_Type":"Video Draft" if n==11895 else "Reel"}
        if n in holds:
            fields.update(Publish_Hold_Source="pipeline",Publish_Hold_Reason=recovery.VENTANITA_HOLD)
        if n in recovery.VENTANITA_SIBLINGS:
            fields.update(Output_Status={11868:"Published",11869:"Approved for Publishing",11874:"Ready for Review"}[n],
                Render_Status="Rendered",Remotion_Job_ID="existing",Final_File_URL="https://example.com/final.mp4",
                Studio_Preview_URL="https://example.com/preview.mp4",Auto_Publish_Enabled=n!=11874,
                Review_Status="Approved" if n!=11874 else "Pending Review")
        rows.append({"id":oid,"fields":fields,"_render_claim_output_snapshot":{"id":str(uuid.uuid4()),"airtable_record_id":oid}})
    return request,job,parent,rows


def test_ventanita_only_missing_three_claimed_and_preserved_siblings_excluded():
    request,job,parent,rows=ventanita_fixture()
    rest=Mock(return_value=[])
    before=deepcopy(rows)
    assert recovery.committed_stamp_candidate(None,request,job,parent,rows,parity=lambda *a:True,rest=rest)
    targets=recovery.ventanita_targets(request,job,parent,rows)
    assert targets==set(recovery.VENTANITA_TARGETS.values())
    assert rows==before
    for row in rows:
        assert (row["_render_claim_output_snapshot"]["id"] in rest.call_args.args[0]) == (row["id"] in targets)


@pytest.mark.parametrize("key,value",[
    ("Publish_Hold_Source","operator"),("Remotion_Job_ID","existing"),
    ("Review_Status","Approved"),("Final_File_Error_Message","other failure"),
    ("Scheduled_Post_Date","2026-12-14"),("Do_Not_Publish",False),
])
def test_ventanita_pending_guard_refuses_changed_authority(key,value):
    request,job,parent,rows=ventanita_fixture()
    next(row for row in rows if row["fields"]["Output_ID"]==11879)["fields"][key]=value
    assert not recovery.committed_stamp_candidate(None,request,job,parent,rows,parity=lambda *a:True,rest=lambda _:[])


def test_ventanita_rejects_missing_sibling_and_existing_claim():
    request,job,parent,rows=ventanita_fixture()
    assert not recovery.committed_stamp_candidate(None,request,job,parent,rows,parity=lambda *a:True,rest=lambda _:[{"claim_id":"old"}])
    with pytest.raises(RuntimeError):
        recovery.ventanita_targets(request,job,parent,rows[:-1])


def test_ventanita_review_copy_does_not_write_approved_or_published_siblings(monkeypatch):
    from studio_produce import steps
    from studio_produce import thumbnail
    request,job,parent,rows=ventanita_fixture()
    parent["fields"].update(Caption="Miami coffee window",Hashtags="#Miami",
                            Thumbnail_URL="https://example.com/cover-9x16.png")
    monkeypatch.setattr(thumbnail,"is_designed_cover_url",lambda url:bool(url))
    client=Mock()
    by_id={row["id"]:row for row in rows}
    by_id[recovery.VENTANITA_SIBLINGS[11874]]["fields"].update(
        Do_Not_Publish=True, Publish_Hold_Source="pipeline",
        Publish_Hold_Reason=recovery.PUBLISH_ONLY_HOLD)
    client.get_record.side_effect=lambda table,oid:by_id[oid]
    ctx={"request":request,"job":job,"parent":parent,"outputs":rows,
         "producer_lease_valid":lambda:True}
    steps._ventanita_review_copy(client,ctx,set(recovery.VENTANITA_TARGETS.values()))
    writes={call.args[1]:call.args[2] for call in client.update_record.call_args_list}
    assert set(writes)==set(recovery.VENTANITA_TARGETS.values()) | {recovery.VENTANITA_SIBLINGS[11874]}
    for fields in writes.values():
        assert set(fields)<={"Output_Caption","Output_Hashtags","Thumbnail_URL"}
    assert writes[recovery.VENTANITA_SIBLINGS[11874]]["Thumbnail_URL"]==parent["fields"]["Thumbnail_URL"]
