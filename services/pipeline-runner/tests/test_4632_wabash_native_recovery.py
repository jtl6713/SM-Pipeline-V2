"""Wabash's stale native-photo family may resume only as its original job."""
from copy import deepcopy
from unittest.mock import Mock
import pytest
from studio_produce import wabash_native_recovery as w


@pytest.fixture
def family(monkeypatch):
    monkeypatch.setattr(w, "job_is_stale", lambda job: True)
    monkeypatch.setattr(w, "needs_selected_photo_acceptance", lambda request: False)
    request={"id":w.REQUEST,"fields":{"Request_Status":"Promoted","Production_Notes":"origin=autonomous",
        "Master_Content_Type":"Carousel","Promoted_Content_Item":[w.PARENT],"Studio_Master_Asset_Status":"Ready",
        "Studio_Output_Plan_Status":"Ready","Studio_Variant_Status":"Ready",
        "Studio_Master_Assets_JSON":[{"id":x} for x in w.SOURCES]}}
    parent={"id":w.PARENT,"fields":{}}
    job={"job_id":w.JOB,"step":"stamp","route":"uploaded:photo_sequence","detail":w.WAIT_DETAIL}
    outputs=[]
    for oid,(number,platform,kind,dest,ratio) in w.OUTPUTS.items():
        clips=[];rendered=[]
        for n,source in enumerate(w.SOURCES,1):
            aid="rec"+str(n).zfill(14);drive="file"+str(n).zfill(20)
            url="https://media.chicagoshining.com/studio/previews/"+source+"-"+ratio.replace(":","")
            clips.append({"order":n,"source_asset_id":source,"media_asset_record_id":aid,"google_drive_file_id":drive,"url":url})
            rendered.append({"order":n,"mediaAssetRecordId":aid,"googleDriveFileId":drive,"url":url})
        selected={"authority":"studio_owner_uploaded_exact_source","production_request_record_id":w.REQUEST,
            "production_request_output_record_id":dest,"platform":platform,"output_type":kind,
            "aspect_ratio":ratio,"selection_status":"Selected","validation_status":"Valid","selected_clips":clips}
        fields={"Output_ID":number,"Content_Item":[w.PARENT],"Platform":platform,"Studio_Output_Type":kind,
            "Production_Request_Output":[dest],"Output_Status":"In Production","Render_Status":"Native Photo Route",
            "Review_Status":"Pending Review","Publish_Status":"Ready to Publish","Do_Not_Publish":False,
            "Auto_Publish_Enabled":False,"Selected_Clip_Count":8,"Selected_Assets_JSON":selected,"Render_Clip_List_JSON":rendered}
        if platform=="TikTok":fields["Studio_Preview_URL"]=clips[0]["url"]
        outputs.append({"id":oid,"fields":fields})
    return request,job,parent,outputs


def reader(path):
    if path.startswith("platform_outputs?"):
        return [{"id":v,"airtable_record_id":k} for k,v in w.OUTPUT_UUIDS.items()]
    return []


def test_exact_family_reuses_existing_seed_without_mutating(family):
    request,job,parent,outputs=family;before=deepcopy(family)
    assert all(w.seed(request,row) for row in outputs)
    assert w.candidate(Mock(),request,job,parent,outputs,parity=Mock(return_value=True),rest=reader)
    assert family==before


@pytest.mark.parametrize("patch",[
    {"Review_Status":"Approved"},{"Production_Approved_At":"date"},{"Do_Not_Publish":True},
    {"Auto_Publish_Enabled":True},{"Scheduled_Post_Date":"date"},{"Publish_Hold_Reason":"hold"},
    {"Remotion_Job_ID":"job"},{"Final_File_URL":"file"},{"Platform_Post_ID":"id"},
    {"Studio_Story_Voiceover_Receipt_JSON":"prior"},{"Publish_Attempt_Count":1},
    {"Studio_Render_Review_Hold_Active":True},{"Studio_Preview_URL":"https://other.example/final.jpg"},
])
def test_refuses_changed_approval_provider_or_preview(family,patch):
    request,job,parent,outputs=family;outputs[1]["fields"].update(patch)
    assert not w.seed(request,outputs[1])
    assert not w.candidate(Mock(),request,job,parent,outputs,parity=Mock(return_value=True),rest=reader)


def test_rejects_changed_sources_fanout_claims_and_stale_job(family):
    request,job,parent,outputs=family
    for change in ("source","selection","parent","identity","claim","parity","story","job"):
        q,j,p,rows=deepcopy(family);read=reader;parity=Mock(return_value=True)
        if change=="source":q["fields"]["Studio_Master_Assets_JSON"].reverse()
        if change=="selection":rows[0]["fields"]["Selected_Assets_JSON"]["selected_clips"].reverse()
        if change=="parent":p["fields"]["Voiceover_Normalization_Details"]="tts-lease:prior"
        if change=="identity":j["job_id"]="different"
        if change=="job":j["step"]="render"
        if change=="parity":parity=Mock(return_value=False)
        if change=="claim":read=lambda path: [{"claim_id":"existing"}] if path.startswith(w.LEDGER) else reader(path)
        if change=="story":read=lambda path: [{"claim_token":"existing"}] if path.startswith("studio_story_narration_claims") else reader(path)
        assert not w.candidate(Mock(),q,j,p,rows,parity=parity,rest=read), change


def test_seed_preview_exception_is_exact_and_not_a_final_artifact(family):
    request,job,parent,outputs=family
    tik=next(x for x in outputs if x["fields"]["Platform"]=="TikTok")
    assert w.seed(request,tik)
    other=deepcopy(request);other["id"]="recOther"
    assert not w.seed(other,tik)
    tik["fields"]["Selected_Assets_JSON"]["selected_clips"][0]["url"]="https://other.example/changed.jpg"
    assert not w.seed(request,tik)


def test_real_stamp_preparation_accepts_only_original_tiktok_seed_preview(family, monkeypatch):
    from studio_produce import steps
    request,job,parent,outputs=family
    request["fields"].update({"Voiceover_Mode":"Yes", "Script_Mode":"AI decides"})
    parent["fields"].update({"Content_Title":"Wabash murals", "Caption":"Explore the Wabash Arts Corridor."})
    for row in outputs:row["fields"]["Studio_Effective_Caption_Mode"]="AI decides"
    records={x["id"]:deepcopy(x) for x in [parent,*outputs]}
    client=Mock();client.get_record.side_effect=lambda table,ident:deepcopy(records[ident])
    def update(table,ident,patch,**kwargs):
        records[ident]["fields"].update(patch)
        return deepcopy(records[ident])
    client.update_record.side_effect=update
    ctx={"request":request,"parent":parent,"job":job,"outputs":outputs,"producer_lease_valid":lambda:True}
    monkeypatch.setattr(steps,"studio_market_for_request",lambda *args:"Chicago")
    monkeypatch.setattr(steps,"requires_committed_fanout",lambda req:True)
    monkeypatch.setattr(steps,"_require_committed_destinations",lambda *args:None)
    def produce(client,ctx,*,owned_stamp=False):
        assert owned_stamp
        records[parent["id"]]["fields"]["Voiceover_URL"]="https://example.invalid/existing-producer-audio.mp3"
    p2=Mock(side_effect=produce);monkeypatch.setattr(steps,"run_voiceover_p2",p2)
    steps._prepare_pending_ai_review_copy(client,ctx,outputs)
    assert all(records[x["id"]]["fields"].get("Output_Caption") for x in outputs)
    steps._prepare_ordinary_stamp_narration(client,ctx)
    p2.assert_called_once()
    assert all(records[x["id"]]["fields"]["Output_Status"]=="In Production" for x in outputs)


def test_changed_tiktok_preview_never_reaches_narration(family, monkeypatch):
    from studio_produce import steps
    request,job,parent,outputs=family;request["fields"].update({"Voiceover_Mode":"Yes","Script_Mode":"AI decides"})
    outputs[1]["fields"]["Studio_Preview_URL"]="https://other.example/final.mp4"
    records={x["id"]:deepcopy(x) for x in [parent,*outputs]}
    client=Mock();client.get_record.side_effect=lambda table,ident:deepcopy(records[ident])
    ctx={"request":request,"parent":parent,"job":job,"outputs":outputs,"producer_lease_valid":lambda:True}
    monkeypatch.setattr(steps,"requires_committed_fanout",lambda req:True)
    p2=Mock();monkeypatch.setattr(steps,"run_voiceover_p2",p2)
    with pytest.raises(steps.StepWait,match="ownership reconciliation"):
        steps._prepare_ordinary_stamp_narration(client,ctx)
    p2.assert_not_called()
