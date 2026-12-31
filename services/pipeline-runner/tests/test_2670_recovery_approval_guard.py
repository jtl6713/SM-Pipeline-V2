"""Incident 2670: approved crops + platform plan must reach held production, not a dead Draft.

Hermetic: no Supabase, Airtable, provider, or external API calls.
"""
import copy
from contextlib import contextmanager

import pytest

from studio_produce.recovery_approval import (
    parse_recovery_promotion, validate_recovery_promotion_authority,
)

REQ = "recR4EQcshFZ4fNL0"
IDEA = "recHkyoKeALlfq2jM"
CONTENT_UUID = "00000000-0000-0000-0000-000000000001"
IDEA_UUID = "00000000-0000-0000-0000-000000000002"


def accepted():
    return {"extra": {
        "production_request_record_id": REQ, "record_id": IDEA,
        "action": "video_submit", "trigger_i4": True,
        "production_platforms": "Instagram,Facebook",
        "production_content_type": "Vertical Short Video",
        "video_duration": "30", "video_clip_count": "Auto",
    }}


def test_only_exact_approved_i3_shape_is_allowed():
    assert parse_recovery_promotion(accepted()) == (REQ, IDEA)
    for bad in [
        {"extra": {**accepted()["extra"], "action": "deleted"}},
        {"extra": {**accepted()["extra"], "trigger_i4": False}},
        {"extra": {**accepted()["extra"], "dry_run": True}},
        {"extra": {**accepted()["extra"], "record_id": "bad"}},
        {"extra": {**accepted()["extra"], "production_request_record_id": "bad"}},
        {"extra": {**accepted()["extra"], "batch_record_ids": [REQ]}},
        {"extra": {**accepted()["extra"], "decision": "deleted"}},
        {"extra": {**accepted()["extra"], "action": "studio_promote"}},
        {"extra": {**accepted()["extra"], "action": "studio_promote", "decision": "tune"}},
        {},
    ]:
        assert parse_recovery_promotion(bad) is None


def ready_fixture():
    specs = [
        {"platform":"Instagram", "output_type":"Reel", "aspect_ratio":"9:16"},
        {"platform":"Instagram", "output_type":"Story", "aspect_ratio":"9:16"},
        {"platform":"Facebook", "output_type":"Reel", "aspect_ratio":"9:16"},
        {"platform":"Facebook", "output_type":"Story", "aspect_ratio":"9:16"},
    ]
    fields = {
        "Request_Status":"Submitted", "Idea_Candidate":[IDEA],
        "Studio_Master_Asset_Status":"Ready",
        "Studio_Output_Plan_Status":"Ready",
        "Studio_Variant_Status":"Ready",
        "Studio_Output_Plan_JSON":{"items":specs},
        "Studio_Variant_Manifest_JSON":{"plan_complete":True,
            "plan_ready_count":8, "plan_target_count":8,
            "assets":[{"variants":{"9:16":{"google_drive_file_id":"source",
                                        "media_asset_record_id":"recABCDEFGHIJKLMN"}}}
                      for _ in range(8)]},
    }
    class Client:
        def get_record(self, table, record_id):
            if record_id == REQ: return {"id": REQ,"fields":fields}
            if record_id == IDEA:
                return {"id": IDEA, "fields":{"Candidate_Status":"Generated"}}
            raise AssertionError("unexpected record read")
    def rest(path):
        if path.startswith("production_requests?"):
            return [{"id":CONTENT_UUID, "idea_candidate_id":IDEA_UUID,
                    "promoted_content_item_id":None}]
        if path.startswith("idea_candidates?"): return [{"id":IDEA_UUID}]
        if path.startswith("production_request_outputs?"):
            return [{**spec, "platform_output_id":None} for spec in specs]
        raise AssertionError("unapproved database lookup")
    return fields, Client(), rest


def test_saved_four_platforms_and_ready_eight_crops_authorize_only_owner():
    fields, client, rest = ready_fixture()
    result = validate_recovery_promotion_authority(REQ, IDEA,client=client,rest=rest)
    assert result["enabled"] == 4
    assert result["idea_id"] == IDEA


@pytest.mark.parametrize("change", [
    ("Request_Status", "Draft"),
    ("Request_Status", "Promoted"),
    ("Studio_Master_Asset_Status", "Preparing"),
    ("Studio_Output_Plan_Status", "Preparing"),
    ("Studio_Variant_Status", "Preparing"),
    ("Idea_Candidate", ["recOTHER000000000"]),
    ("Promoted_Content_Item", ["recPROMOTED0000001"]),
    ("Test_Run_ID", "run-123"),
])
def test_missing_or_unowned_inputs_fail_before_i3_writes(change):
    fields,client,rest=ready_fixture()
    fields[change[0]]=change[1]
    with pytest.raises(ValueError):
        validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=rest)


def test_incomplete_crop_manifest_rejected():
    fields,client,rest=ready_fixture()
    fields["Studio_Variant_Manifest_JSON"]["assets"][0]["variants"]["9:16"].pop("google_drive_file_id")
    with pytest.raises(ValueError, match="saved_variant_authority"):
        validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=rest)


def test_output_plan_mismatch_or_preexisting_fk_is_rejected():
    fields,client,base_rest=ready_fixture()
    def mismatched(path):
        rows=base_rest(path)
        if path.startswith("production_request_outputs?"):
            rows[0]["output_type"]="Carousel"
        return rows
    with pytest.raises(ValueError, match="saved_plan_output_mismatch"):
        validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=mismatched)
    def linked(path):
        rows=base_rest(path)
        if path.startswith("production_request_outputs?"):
            rows[0]["platform_output_id"]=CONTENT_UUID
        return rows
    with pytest.raises(ValueError, match="existing_platform_link"):
        validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=linked)


def test_flask_recovery_acceptance_never_unfences_publisher(monkeypatch):
    import app as runner
    from config import StageResult
    from studio_produce import workload_governor
    from studio_produce import recovery_approval

    for k,v in {
        "PIPELINE_RUNNER_RECOVERY_READ_ONLY":"true",
        "STUDIO_WORKLOAD_GOVERNOR_ENABLED":"true",
        "PIPELINE_RUNNER_RECOVERY_PRODUCER_ONLY":"true",
        "PIPELINE_RUNNER_RECOVERY_PRODUCER_TARGET":"ALL",
        "I1_DURABLE_ENABLED":"false",
        "RENDERING_REVIEW_AUTO_DISPATCH_ENABLED":"false",
        "NATIVE_GALLERY_AUTO_EXECUTE_ENABLED":"false",
    }.items():
        monkeypatch.setenv(k,v)
    monkeypatch.setitem(runner.settings,"pipeline_runner_shared_secret","test-secret")
    seen=[]
    @contextmanager
    def lease(scope, **opts):
        seen.append(("lease",scope,opts))
        yield
    monkeypatch.setattr(workload_governor,"resource_slot",lease)
    monkeypatch.setattr(recovery_approval,"validate_recovery_promotion_authority",
                        lambda request_id, idea_id: seen.append(("authorized",request_id,idea_id)))
    def fake_handler(_):
        seen.append(("i3",))
        return StageResult(stage="i3",status="ok",
                           details={"run":{"i4":{"processed":True,"content_item_id":"recCONTENT00000001"}}})
    monkeypatch.setattr(runner,"get_handler",lambda stage:fake_handler)
    client=runner.app.test_client()
    headers={"X-Pipeline-Secret":"test-secret"}
    ok=client.post("/stages/i3",json=accepted(),headers=headers)
    assert ok.status_code==200,ok.get_json()
    assert ok.get_json()["recovery_approval_hold"] is True
    assert seen==[("lease","recovery_idea_promotion",{"limit":1}),
                  ("authorized",REQ,IDEA),("i3",)]
    for stage in ["publish_ig","publish_fb","publish_tt","publish_yt","i4","a4"]:
        denied=client.post("/stages/"+stage,json=accepted(),headers=headers)
        assert denied.status_code==503
    for extra in [{"action":"deleted"}, {"record_id":"bad"}, {"trigger_i4":False}]:
        invalid=accepted()
        invalid["extra"].update(extra)
        denied=client.post("/stages/i3",json=invalid,headers=headers)
        assert denied.status_code==503
    assert client.post("/stages/i3",json=accepted()).status_code==401


def test_canonical_admission_requires_exact_automatic_and_unique_request():
    fields, client, rest = ready_fixture()
    fields.update(Active=True, Production_Notes="origin=autonomous")
    read = client.get_record
    idea_fields = {"Candidate_Status":"Generated","Studio_Production_Mode":"automatic",
                   "Studio_Production_Source":"idea","Idea_Summary":"Verified idea"}
    client.get_record = lambda table, record_id: ({"id": IDEA,"fields":idea_fields}
                                               if record_id == IDEA else read(table, record_id))
    assert validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=rest,automatic_only=True)["enabled"] == 4
    for key, bad in [("Studio_Production_Mode","manual"),("Studio_Hold_At","2026-12-30T21:00:00Z"),
                     ("Test_Run_ID","test"),("Idea_Summary","")]:
        changed = dict(idea_fields)
        idea_fields[key] = bad
        with pytest.raises(ValueError):
            validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=rest,automatic_only=True)
        idea_fields.clear()
        idea_fields.update(changed)
    def duplicate(path):
        if path.startswith("production_requests?idea_candidate_id"):
            return [{"id":CONTENT_UUID},{"id":"duplicate"}]
        return rest(path)
    with pytest.raises(ValueError,match="canonical_automatic_request_not_unique"):
        validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=duplicate,automatic_only=True)


def test_pending_variant_admission_is_exact_automatic_six_destination_only():
    fields, client, base_rest = ready_fixture()
    revision = "11111111-1111-4111-8111-111111111111"
    selected = ["recABCDEFGHIJKLMN", "recBCDEFGHIJKLMNO"]
    specs = [{"platform": p, "output_type": t, "aspect_ratio": "9:16"}
             for p, t in (("Facebook","Reel"),("Facebook","Story"),("Instagram","Reel"),
                          ("Instagram","Story"),("TikTok","Video Draft"),("YouTube","Short"))]
    fields.update(Active=True, Studio_Variant_Status="Preparing",
                  Studio_Output_Plan_JSON={"items": specs},
                  Studio_Variant_Manifest_JSON=None,
                  Studio_Master_Assets_JSON=[{"media_asset_record_id": mid,
                    "google_drive_file_id": "drive-"+mid, "mime_type":"image/jpeg"} for mid in selected],
                  Production_Notes="origin=autonomous\n[selected-vo-intake.1] "+",".join(selected)
                                  +"\n[selected-vo-revision.1] "+revision)
    idea = {"Candidate_Status":"Approved","Studio_Production_Mode":"automatic",
            "Studio_Production_Source":"idea","Idea_Summary":"Verified idea",
            "Studio_Selected_VO_Receipt":{"schema":"studio.selected-vo.1","selected_ids":selected,
                                          "selection_revision":revision,"request_id":REQ,"actor_id":IDEA,"accepted_at":"2026-12-31T21:00:02Z"},
            "Studio_Automatic_Selected_VO_Source":{"schema":"studio.automatic-selected-vo-source.1",
                "intent_id":revision,"selected_ids":selected,"collected_ids":selected,"excluded_ids":[],
                "source_revision":"2026-12-31T21:00:01Z","required":2,"selection_policy":"eligible-distinct-originals-quality-first-stable-order"},
            "Studio_Idea_Arming_Receipt":{"schema":"studio.idea-arming.1","source":"library_selection_ready",
                                         "idea_id":IDEA,"selected_ids":selected,"request_id":None,"profile_id":IDEA,
                                         "selection_revision":revision,"armed_at":"2026-12-31T21:00:00Z"},
            "Content_Profile":[IDEA],
            "Studio_Candidate_Auto_Assigned_Ids":selected,"Verified_Library_Asset_IDs":selected}
    read = client.get_record
    client.get_record=lambda table, rid: {"id":IDEA,"fields":idea} if rid==IDEA else read(table,rid)
    def rest(path):
        if path.startswith("production_request_outputs?"):
            return [{**v,"platform_output_id":None} for v in specs]
        return base_rest(path)
    assert validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=rest,
             automatic_only=True,pending_variants=True)["enabled"]==6
    with pytest.raises(ValueError):
        validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=rest,automatic_only=True)
    with pytest.raises(ValueError):
        validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=rest,pending_variants=True)
    for key, invalid in [("Studio_Hold_At","held"),("Studio_Production_Mode","manual"),
                         ("Verified_Library_Asset_IDs",list(reversed(selected))),
                         ("Studio_Automatic_Selected_VO_Source",{})]:
        original=idea.get(key)
        idea[key]=invalid
        with pytest.raises(ValueError):
            validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=rest,
                 automatic_only=True,pending_variants=True)
        if original is None: idea.pop(key)
        else: idea[key]=original


def test_owner_restored_pending_variant_admission_requires_exact_receipt_and_originals():
    fields, client, base_rest = ready_fixture()
    selected = ["rec" + str(n).zfill(14) for n in range(12)]
    specs = [{"platform": p, "output_type": t, "aspect_ratio": "9:16"}
             for p, t in (("Facebook","Reel"),("Facebook","Story"),("Instagram","Reel"),
                          ("Instagram","Story"),("TikTok","Video Draft"),("YouTube","Short"))]
    fields.update(Active=True, Studio_Variant_Status="Preparing", Master_Content_Type="Vertical Short Video",
                  Content_Profile=[IDEA], Studio_Output_Plan_JSON={"items": specs},
                  Studio_Variant_Manifest_JSON=None, Production_Notes="origin=prepare-to-review\nez-photo-wait=off",
                  Studio_Master_Assets_JSON=[{"media_asset_record_id": mid,
                    "google_drive_file_id": "drive-"+mid, "mime_type":"image/jpeg"} for mid in selected])
    idea = {"Candidate_Status":"Approved", "Studio_Production_Mode":"automatic", "Studio_Production_Source":"idea",
            "Idea_Summary":"Verified owner-restored idea", "Content_Profile":[IDEA], "Studio_Photo_Wait_Status":"Not Needed",
            "Studio_Matched_Media_Assets":selected,
            "Studio_Temporary_Manual_Release_5787":{"schema":"studio.temporary-manual-release.1",
                "authorization":"owner_confirmed_temporary_batch_20261231","owner_record_id":"recaKAksAFrEv21RO",
                "idea_id":IDEA,"request_id":REQ,"profile_id":IDEA,"selected_ids":selected,
                "audit_id":"11111111-1111-4111-8111-111111111111","released_at":"2025-01-01T01:00:00Z"}}
    read = client.get_record
    client.get_record=lambda table,rid: {"id":IDEA,"fields":idea} if rid==IDEA else read(table,rid)
    def rest(path):
        if path.startswith("production_request_outputs?"):
            return [{**v,"platform_output_id":None} for v in specs]
        return base_rest(path)
    def check():
        return validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=rest,automatic_only=True,pending_variants=True)
    assert check()["enabled"]==6
    fields.update(Content_Profile=[], Studio_Production_Job_JSON="{}")
    assert check()["enabled"]==6
    with pytest.raises(ValueError):
        validate_recovery_promotion_authority(REQ,IDEA,client=client,rest=rest,automatic_only=True)
    for target,key,invalid in [
        (idea,"Studio_Hold_At","held"),(idea,"Studio_Production_Mode","manual"),
        (idea,"Studio_Matched_Media_Assets",selected[::-1]),(idea,"Candidate_Status","Promoted"),
        (idea,"Studio_Selected_VO_Pending",{"status":"queued"}),
        (idea,"Studio_Temporary_Manual_Release_5787",{**idea["Studio_Temporary_Manual_Release_5787"],"request_id":IDEA}),
        (idea,"Studio_Temporary_Manual_Release_5787",{**idea["Studio_Temporary_Manual_Release_5787"],"audit_id":"forged"}),
        (fields,"Content_Profile",[REQ]),(fields,"Studio_Production_Job_JSON",'{"job_id":"existing"}'),
        (fields,"Studio_Production_Job_JSON","invalid"),
        (fields,"Production_Notes","origin=prepare-to-review\n[factory-revision"),
        (fields,"Master_Content_Type","Carousel"),(fields,"Studio_Output_Plan_JSON",{"items":specs[:5]}),
        (fields,"Studio_Master_Assets_JSON",fields["Studio_Master_Assets_JSON"][::-1]),
        (fields,"Studio_Master_Assets_JSON",[{**fields["Studio_Master_Assets_JSON"][0],
          "google_drive_file_id":fields["Studio_Master_Assets_JSON"][1]["google_drive_file_id"]},*fields["Studio_Master_Assets_JSON"][1:]])]:
        old=target.get(key)
        target[key]=invalid
        with pytest.raises(ValueError):
            check()
        if old is None: target.pop(key)
        else: target[key]=old
