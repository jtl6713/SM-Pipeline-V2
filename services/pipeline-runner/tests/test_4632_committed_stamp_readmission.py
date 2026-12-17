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


def planned_family(family, keys, native=False):
    request,job,parent,rows=family
    rows[:] = rows[:len(keys)]
    request["fields"].update({
        "Master_Content_Type":"Carousel" if native else "Vertical Short Video",
        "Studio_Master_Assets_JSON":[{"id":"master1"},{"id":"master2"}],
        "Studio_Output_Plan_JSON":{"schema_version":"item4.output-plan.1",
            "production_request_record_id":request["id"],"items":[
                {"platform":p,"output_type":k,"aspect_ratio":r} for p,k,r in keys]}})
    for idx,(row,(platform,kind,ratio)) in enumerate(zip(rows,keys)):
        f=row["fields"]
        f.pop("Publish_Hold_Reason",None); f.pop("Publish_Hold_Source",None)
        clips=[{"source_asset_id":"master"+str(n),"media_asset_record_id":"rec"+str(n).zfill(14),
                "google_drive_file_id":"drive"+str(n).zfill(16),"order":n,
                "url":"https://media.chicagoshining.com/studio/previews/clip"+str(n)}
               for n in (1,2)]
        dest="recDestination"+str(idx)
        f.update({"Do_Not_Publish":False,"Platform":platform,"Studio_Output_Type":kind,
            "Review_Status":"Pending Review","Render_Status":"Native Photo Route" if native else "",
            "Production_Request_Output":[dest],"Selected_Clip_Count":2,
            "Selected_Assets_JSON":{"authority":"studio_owner_uploaded_exact_source",
                "production_request_record_id":request["id"],"production_request_output_record_id":dest,
                "platform":platform,"output_type":kind,"aspect_ratio":ratio,
                "selection_status":"Selected","validation_status":"Valid","selected_clips":clips},
            "Render_Clip_List_JSON":deepcopy(clips)})
    return family


def test_committed_subset_rearms_only_original_plan(family):
    planned_family(family,[("YouTube","Short","9:16"),("Facebook","Reel","9:16")])
    assert candidate(family)
    assert not candidate(family,parity=Mock(return_value=False))
    for drift in ("missing","duplicate","wrong_destination","wrong_plan","hold","existing_claim"):
        bad=deepcopy(family)
        if drift=="missing": bad[3].pop()
        elif drift=="duplicate": bad[3][1]=deepcopy(bad[3][0])
        elif drift=="wrong_destination": bad[3][0]["fields"]["Production_Request_Output"]=["other"]
        elif drift=="wrong_plan": bad[0]["fields"]["Studio_Output_Plan_JSON"]["items"][0]["platform"]="TikTok"
        elif drift=="hold": bad[3][0]["fields"]["Do_Not_Publish"]=True
        elif drift=="existing_claim": bad[3][0]["fields"]["Remotion_Job_ID"]="job"
        assert not candidate(bad),drift
    assert not candidate(family,rest=Mock(side_effect=[[],[{"claim_token":"old"}]]))


def test_committed_native_original_preview_and_source_order(family):
    from studio_produce import wabash_native_recovery as native
    planned_family(family,[("Instagram","Carousel","4:5"),("Facebook","Multi-Image Post","4:5"),
                           ("TikTok","Multi-Photo","9:16")],native=True)
    last=family[3][-1]["fields"]
    last["Studio_Preview_URL"]=last["Selected_Assets_JSON"]["selected_clips"][0]["url"]
    assert native.seed(family[0],family[3][-1])
    assert candidate(family)
    for drift in ("preview","order","hold","approval","manifest","existing_job"):
        bad=deepcopy(family); fields=bad[3][-1]["fields"]
        if drift=="preview": fields["Studio_Preview_URL"]="https://example.invalid/other"
        elif drift=="order": fields["Selected_Assets_JSON"]["selected_clips"].reverse()
        elif drift=="hold": fields["Publish_Hold_Reason"]="owner"
        elif drift=="approval": fields["Production_Approved_At"]="now"
        elif drift=="manifest": fields["Render_Clip_List_JSON"]=[]
        elif drift=="existing_job": fields["Remotion_Job_ID"]="existing"
        assert not candidate(bad),drift


def test_three_destination_video_keeps_original_story_teaser(family):
    planned_family(family,[("YouTube","Short","9:16"),("Facebook","Reel","9:16"),("Facebook","Story","9:16")])
    row=family[3][-1]["fields"]
    row.update({"Render_Status":"Ready for Render","Composition_ID":"ChicagoShiningPhotoSequence",
                "Selected_Clip_Count":1})
    clip=row["Selected_Assets_JSON"]["selected_clips"][0]
    clip.update({"startFrame":0,"durationFrames":300})
    row["Selected_Assets_JSON"].update({"selected_clips":[clip],"target_total_frames":300})
    row["Render_Clip_List_JSON"]=[deepcopy(clip)]
    assert candidate(family)
    bad=deepcopy(family); bad[3][-1]["fields"]["Selected_Assets_JSON"]["selected_clips"][0]["source_asset_id"]="different"
    assert not candidate(bad)
    bad=deepcopy(family); bad[3][0]["fields"]["Selected_Assets_JSON"]["selected_clips"].reverse()
    assert not candidate(bad)
