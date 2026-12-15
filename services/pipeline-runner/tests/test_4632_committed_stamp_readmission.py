"""Ordinary committed fanout recovery keeps the existing one-shot admission fences."""
from copy import deepcopy
from unittest.mock import Mock
import pytest
from studio_produce import parked_stamp_recovery as recovery


@pytest.fixture
def family(monkeypatch):
    monkeypatch.setattr(recovery, "job_is_stale", lambda job: True)
    monkeypatch.setattr(recovery, "needs_selected_photo_acceptance", lambda request: False)
    monkeypatch.setattr(recovery, "producer_claim_route", lambda row: False)
    monkeypatch.setattr(recovery, "claim_marker", lambda row: None)
    monkeypatch.setattr(recovery, "snapshot", lambda row: {"id": row["id"]})
    parent={"id":"recParent","fields":{}}
    request={"id":"recOrdinary","fields":{
        "Production_Notes":"origin=autonomous","Script_Mode":"AI decides",
        "Voiceover_Mode":"Yes","Promoted_Content_Item":[parent["id"]],
        "Request_Status":"Promoted","Studio_Master_Asset_Status":"Ready",
        "Studio_Variant_Status":"Ready","Studio_Output_Plan_Status":"Ready"}}
    job={"job_id":"spj-test","step":"stamp","route":"uploaded:photo_sequence",
         "detail":recovery.WAIT_DETAIL}
    rows=[{"id":f"recOutput{i}","fields":{"Output_ID":i+1,
          "Content_Item":[parent["id"]],"Output_Status":"In Production",
          "Do_Not_Publish":False,"Auto_Publish_Enabled":False,
          "Publish_Status":"Not Ready"}} for i in range(6)]
    rows[0]["fields"].update({"Do_Not_Publish":True,
          "Publish_Hold_Reason":recovery.PUBLISH_ONLY_HOLD,"Publish_Hold_Source":"pipeline"})
    rows[5]["fields"].update({"Studio_Output_Type":"Story","Render_Status":"Blocked",
          "Remotion_Error_Message":recovery.STORY_MISSING_SENTENCE})
    return request,job,parent,rows


def candidate(family, *, parity=None, rest=None):
    request,job,parent,rows=family
    return recovery.ordinary_committed_stamp_candidate(Mock(),request,job,parent,rows,
         parity=parity or Mock(return_value=True),rest=rest or Mock(return_value=[]))


def test_new_family_reuses_authoritative_parity_and_claim_check(family):
    before=deepcopy(family)
    parity=Mock(return_value=True)
    rest=Mock(return_value=[])
    assert candidate(family,parity=parity,rest=rest)
    parity.assert_called_once()
    rest.assert_called_once()
    assert "&limit=1" in rest.call_args.args[0]
    assert family==before


@pytest.mark.parametrize("patch",[
    {"Remotion_Job_ID":"already-running"},{"Production_Approved_At":"date"},
    {"Voiceover_URL":"paid audio"},{"Studio_Story_Voiceover_Receipt_JSON":"receipt"},
    {"Scheduled_Post_Date":"date"},{"Auto_Publish_Enabled":True},
    {"Output_Status":"Ready for Review"},{"Render_Status":"Rendered"},
    {"Publish_Hold_Reason":"owner hold"},
])
def test_refuses_owned_or_changed_outputs(family,patch):
    family[3][1]["fields"].update(patch)
    assert not candidate(family)


def test_refuses_unknown_fanout_or_existing_claim(family):
    assert not candidate(family,parity=Mock(return_value=False))
    assert not candidate(family,rest=Mock(return_value=[{"claim_id":"old"}]))
    assert not candidate(family,rest=Mock(return_value=None))


def test_refuses_manual_exact_or_different_step(family):
    request,job,parent,rows=family
    for patch in ({"Production_Notes":"owner requested"},{"Script_Mode":"Force exact"},
                  {"Test_Run_ID":"test"}):
        changed=deepcopy(request)
        changed["fields"].update(patch)
        assert not candidate((changed,job,parent,rows))
    assert not candidate((request,{**job,"step":"render"},parent,rows))
    assert not candidate((request,{**job,"paused":True},parent,rows))


def test_refuses_changed_hold_and_duplicate_destination(family):
    family[3][0]["fields"]["Publish_Hold_Source"]="owner"
    assert not candidate(family)
    family[3][0]["fields"]["Publish_Hold_Source"]="pipeline"
    family[3][1]["fields"]["Output_ID"]=1
    assert not candidate(family)


def ready_story(family):
    request,job,parent,rows=family
    row=rows[5]
    clip={"media_asset_record_id":"recAsset","url":"https://example.test/image.jpg",
          "order":1,"startFrame":0,"durationFrames":300}
    row["fields"].update({
        "Studio_Output_Type":"Story","Platform":"Instagram",
        "Render_Status":"Ready for Render","Remotion_Error_Message":"",
        "Composition_ID":"ChicagoShiningPhotoSequence","Production_Request_Output":["recDestination"],
        "Selected_Assets_JSON":{
            "authority":"studio_owner_uploaded_exact_source",
            "production_request_record_id":request["id"],
            "production_request_output_record_id":"recDestination",
            "platform":"Instagram","output_type":"Story","selection_status":"Selected",
            "validation_status":"Valid","target_total_frames":300,"selected_clips":[clip]},
        "Render_Clip_List_JSON":[{**clip,"mediaAssetRecordId":"recAsset"}],
    })
    return row


def test_4632_exact_ready_story_seed_does_not_park_complete_family(family):
    ready_story(family)
    before=deepcopy(family)
    parity=Mock(return_value=True)
    claims=Mock(return_value=[])
    assert candidate(family,parity=parity,rest=claims)
    parity.assert_called_once()
    claims.assert_called_once()
    assert "recOutput5" in claims.call_args.args[0]
    assert family==before


@pytest.mark.parametrize("patch",[
    {"Studio_Output_Type":"Reel"},{"Composition_ID":"Other"},
    {"Production_Request_Output":["different"]},{"Output_Caption":"prepared"},
    {"Remotion_Job_ID":"claimed"},{"Remotion_Status_URL":"https://example.test/status"},
    {"Studio_Story_Voiceover_Receipt_JSON":"paid-attempt"},
    {"Voiceover_URL":"audio"},{"Auto_Publish_Enabled":True},
    {"Review_Status":"Approved"},{"Scheduled_Post_Date":"2026-12-15"},
    {"Render_Clip_List_JSON":[]},{"Publish_Asset_URL":"asset"},
])
def test_4632_ready_story_with_changed_authority_or_activity_stays_parked(family,patch):
    row=ready_story(family)
    row["fields"].update(patch)
    assert not candidate(family)


def test_4632_ready_story_source_mismatch_and_durable_claim_stay_parked(family):
    row=ready_story(family)
    assert not candidate(family,rest=Mock(return_value=[{"claim_id":"existing"}]))
    row["fields"]["Render_Clip_List_JSON"][0]["durationFrames"]=299
    assert not candidate(family)


def test_4632_live_legacy_publish_label_is_not_approval(family):
    row=ready_story(family)
    row["fields"].update({"Publish_Status":"Ready to Publish","Review_Status":"Pending Review",
                          "Publish_Retry_Eligible":True})
    before=deepcopy(family)
    assert candidate(family)
    assert family==before


@pytest.mark.parametrize("patch",[
    {"Review_Status":""},{"Review_Status":"Approved"},{"Auto_Publish_Enabled":True},
    {"SM_Factory_Supabase_Approval_Receipt":{"approved":True}},
    {"Review_Decision_At":"2026-12-14T23:00:00Z"},
    {"Publish_Next_Retry_At":"2026-12-14T23:00:00Z"},
    {"IG_Story_Container_ID":"existing"},{"Studio_Publish_Dispatch_Count":1},
    {"Publish_Attempt_Count":1},{"Production_Approved_At":"2026-12-14T23:00:00Z"},
    {"Studio_Scheduled_At":"2026-12-14T23:00:00Z"},
    {"Scheduled_Post_Date":"2026-12-14T23:00:00Z"},
    {"Platform_Publish_Response":{"id":"existing"}},
    {"Studio_Selected_Photo_R5_Artifact_Reservation":"existing"},
])
def test_4632_legacy_publish_label_never_bypasses_activity_or_approval(family,patch):
    row=ready_story(family)
    row["fields"].update({"Publish_Status":"Ready to Publish","Review_Status":"Pending Review",
                          "Publish_Retry_Eligible":True})
    row["fields"].update(patch)
    assert not candidate(family)


def audited_reserved_family(family):
    request,job,parent,rows=family
    rid="recjhtrlC274jC7k5"
    logical,pid,number,oid,dest,instant=recovery._RESERVED_STAMP[rid]
    request["id"]=rid
    parent["id"]=pid
    request["fields"]["Promoted_Content_Item"]=[pid]
    job["job_id"]=logical
    for row in rows:
        row["fields"]["Content_Item"]=[pid]
    row=rows[1]
    row["id"]=oid
    row["fields"].update({"Output_ID":number,"Production_Request_Output":[dest],
        "Platform":"Instagram","Studio_Output_Type":"Reel","Render_Status":"",
        "Publish_Status":"Ready to Publish","Review_Status":"","Auto_Publish_Enabled":None,
        "Scheduled_Post_Date":instant})
    return row


def test_4632_audited_seed_schedule_is_preserved_during_admission(family):
    row=audited_reserved_family(family)
    before=deepcopy(family)
    assert candidate(family)
    assert family==before
    assert not candidate(family,parity=Mock(return_value=False))
    assert not candidate(family,rest=Mock(return_value=[{"claim_id":"existing"}]))


@pytest.mark.parametrize("patch",[
    {"Scheduled_Post_Date":"2027-01-13T15:00:00+00:00"},
    {"Studio_Scheduled_At":"2027-01-12T15:00:00+00:00"},
    {"Production_Request_Output":["recOther"]},{"Auto_Publish_Enabled":True},
    {"Review_Status":"Approved"},{"Production_Approved_At":"date"},
    {"SM_Factory_Supabase_Approval_Receipt":{"approved":True}},
    {"Publish_Attempt_Count":1},{"Publish_Next_Retry_At":"date"},
    {"Platform_Post_URL":"https://example.test/post"},{"Remotion_Job_ID":"existing"},
    {"Studio_Selected_Photo_Render_Claim":"existing"},{"Voiceover_URL":"audio"},
    {"Do_Not_Publish":True},{"Platform":"Facebook"},
])
def test_4632_audited_seed_changed_state_remains_parked(family,patch):
    row=audited_reserved_family(family)
    row["fields"].update(patch)
    assert not candidate(family)


def test_4632_audited_seed_other_job_or_output_stays_parked(family):
    row=audited_reserved_family(family)
    request,job,parent,rows=family
    assert not candidate((request,{**job,"job_id":"spj-other"},parent,rows))
    row["id"]="recOther"
    assert not candidate(family)


_ADLER_CAPTION = "Chasing that iconic Chicago skyline? Start at Adler’s lakefront for the hero shot, stroll Museum Campus, spin up the Centennial Wheel, and finish on an architecture cruise. Save this route for your next golden-hour run and tell us your favorite skyline spot.\n\n#Chicago #AdlerPlanetarium #NavyPier #ArchitectureCruise #Travel"


@pytest.mark.parametrize("story_id", list(recovery._CAPTIONED_ADLER_STORIES))
def test_exact_precaptioned_adler_story_is_eligible_without_mutation(family, story_id):
    request,job,parent,rows=family
    audited_reserved_family(family)
    rid="recU4nBGtdQDgVc2P"
    logical,pid,number,oid,dest,instant=recovery._RESERVED_STAMP[rid]
    request["id"]=rid
    parent["id"]=pid
    request["fields"]["Promoted_Content_Item"]=[pid]
    job["job_id"]=logical
    for output in rows:
        output["fields"]["Content_Item"]=[pid]
    rows[1]["id"]=oid
    rows[1]["fields"].update({"Output_ID":number,"Production_Request_Output":[dest],
                             "Scheduled_Post_Date":instant})
    row=ready_story(family)
    number,dest,platform=recovery._CAPTIONED_ADLER_STORIES[story_id]
    row["id"]=story_id
    row["fields"].update({"Output_ID":number,"Production_Request_Output":[dest],
                          "Platform":platform,"Output_Caption":_ADLER_CAPTION,
                          "Studio_Effective_Caption_Mode":"AI decides",
                          "Publish_Status":"Ready to Publish","Review_Status":"Pending Review"})
    row["fields"]["Selected_Assets_JSON"].update({"production_request_output_record_id":dest,
                                                 "platform":platform})
    before=deepcopy(family)
    assert candidate(family)
    assert family==before
    assert not candidate(family,rest=Mock(return_value=[{"claim_id":"existing"}]))
    assert not candidate(family,parity=Mock(return_value=False))
    for patch in ({"Output_Caption":_ADLER_CAPTION+" changed"},
                  {"Studio_Effective_Requested_Caption":"owner copy"},
                  {"SM_Factory_Supabase_Approval_Receipt":{"approved":True}},
                  {"Voiceover_URL":"paid audio"}, {"Remotion_Job_ID":"existing"},
                  {"Auto_Publish_Enabled":True}, {"Scheduled_Post_Date":"2027-01-07"}):
        saved=deepcopy(row["fields"])
        row["fields"].update(patch)
        assert not candidate(family)
        row["fields"]=saved
    row["id"]="recOther"
    assert not candidate(family)
