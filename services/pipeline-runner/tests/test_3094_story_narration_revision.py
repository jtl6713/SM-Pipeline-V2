"""Exact owner-directed revision; no provider or production writes."""
from copy import deepcopy
import json
import pytest
from studio_produce import story_voiceover as s


def package(pid, oid):
    spec=s.REVISION_3094_SPECS[pid]
    parent={"id":pid,"fields":{"Content_Title":spec["title"],"Voiceover_Script":spec["source"]}}
    clip={"media_asset_record_id":spec["asset"],"url":spec["url"],"caption":spec["title"],"media_kind":"photo","durationFrames":300}
    actual={**clip,"mediaAssetRecordId":spec["asset"]}
    receipt={"fingerprint":spec["old"],"state":"failed","claim_token":spec["token"],"url":f"https://media.chicagoshining.com/studio/previews/story-voiceover/{pid}/{spec['old']}.mp3"}
    row={"id":oid,"fields":{"Content_Item":[pid],"Output_Title":spec["title"],"Platform":spec["outputs"][oid],
         "Studio_Output_Type":"Story","Output_Filename":"studio-story.mp4","Studio_Effective_Voiceover_Mode":"Yes",
         "Output_Status":"In Production","Render_Status":"Blocked","Do_Not_Publish":False,"Publish_Status":"Not Ready",
         "Auto_Publish_Enabled":False,"Composition_ID":"ChicagoShiningPhotoSequence","Render_Total_Frames":300,
         "Remotion_Error_Message":s.STORY_MISSING_SENTENCE,
         s.REVISION_3094:"owner-approved-3094-v1",s.REVISION_3094_ARCHIVE:json.dumps(receipt),
         "Selected_Assets_JSON":json.dumps({"authority":"studio_owner_uploaded_exact_source","schema_version":"studio.source-selection.2","output_type":"Story","platform":spec["outputs"][oid],"target_total_frames":300,"selected_clips":[clip]}),
         "Render_Clip_List_JSON":json.dumps([actual])}}
    return row,parent,spec


@pytest.mark.parametrize("pid,oid",[(p,o) for p,v in s.REVISION_3094_SPECS.items() for o in v["outputs"]])
def test_exact_revision_distinct_fingerprint_and_rearm(pid,oid):
    row,parent,spec=package(pid,oid)
    before=deepcopy((row,parent))
    assert s.story_text_for_output(row,parent)==spec["text"]
    assert s.fingerprint(pid,spec["voice"],spec["text"],10.0)!=spec["old"]
    assert 12<=len(spec["text"].split())<=20
    assert s.story_sentence_recovery_candidate(row,parent)
    assert (row,parent)==before
    del row["fields"][s.REVISION_3094]
    assert s.story_text_for_output(row,parent)!=spec["text"]


@pytest.mark.parametrize("key,value",[(s.REVISION_3094,"wrong"),(s.REVISION_3094_ARCHIVE,"{}"),("Do_Not_Publish",True),("Review_Status","Approved"),("Auto_Publish_Enabled",True),("Studio_Scheduled_At","2027-01-01"),("Platform_Post_ID","posted"),("Output_Title","wrong"),("Render_Clip_List_JSON","[]"),("Publish_Attempt_Count",1)])
def test_revision_refuses_changed_authority(key,value):
    pid=next(iter(s.REVISION_3094_SPECS))
    row,parent,_=package(pid,next(iter(s.REVISION_3094_SPECS[pid]["outputs"])))
    row["fields"][key]=value
    with pytest.raises(s.StoryVoiceoverError):
        s.story_text_for_output(row,parent)
    assert not s.story_sentence_recovery_candidate(row,parent)


def test_revision_refuses_changed_parent_script():
    pid=next(iter(s.REVISION_3094_SPECS))
    row,parent,_=package(pid,next(iter(s.REVISION_3094_SPECS[pid]["outputs"])))
    parent["fields"]["Voiceover_Script"]="Different script."
    with pytest.raises(s.StoryVoiceoverError):
        s.story_text_for_output(row,parent)
