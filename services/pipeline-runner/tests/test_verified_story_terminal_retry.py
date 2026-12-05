import copy
import hashlib
import io
import json

import pytest
from PIL import Image

from studio_produce import verified_story_terminal_retry as retry
from studio_produce import story_voiceover as story

JOB="job-test-20261204-abcdef"
OUTPUT="recGIBxhrpFsFmOId"
PARENT="rec4dPzGEJe0WbZpv"
PROFILE="recgtK8Z7eNADNtVy"
ASSET="recsuMTFNjxQt7CzS"
URL="https://media.chicagoshining.com/studio/previews/item4/fixture/photo.jpg"

def failed(error="Remotion render failed with exit code 1",logs=None):
    return {"jobId":JOB,"status":"failed","childPid":None,"holdsRemotionSlot":False,
            "error":error,"logs":logs or []}

@pytest.mark.parametrize("payload,expected",[
    (failed("read ECONNRESET"),"connection_reset"),
    (failed(logs=["TimeoutError: Timed out after 25000ms"]),"browser_timeout"),
    (failed(logs=["Error: delayRender() was called but not cleared after timeout"]),"delay_render_timeout"),
    (failed(),None),
    (failed(logs=["TimeoutError: Timed out after 25000ms","Download failed 404"]),None),
    (failed(logs=["ECONNRESET","disk full"]),None),
    (failed(logs=["normal timeout config 25000ms"]),None),
    ({**failed("read ECONNRESET"),"status":"completed"},None),
    ({**failed("read ECONNRESET"),"childPid":12},None),
    ({**failed("read ECONNRESET"),"holdsRemotionSlot":True},None),
    ({**failed("read ECONNRESET"),"jobId":"job-other"},None),
])
def test_exact_terminal_failure_classifier(payload,expected):
    assert retry.classify_terminal_failure(payload,JOB)==expected

def image_fixture():
    out=io.BytesIO()
    Image.new("RGB",(1080,1920),(35,60,90)).save(out,format="JPEG")
    data=out.getvalue()
    clip={"url":URL,"src":URL,"mediaKind":"photo","media_asset_record_id":ASSET,
          "google_drive_file_id":"abcde1234567890","asset_name":"Owned photo.jpg"}
    raw={"render_total_frames":300,"selected_assets":{"target_total_frames":300,"selected_clips":[clip]},
         "render_clip_list":[{"url":URL,"src":URL,"durationFrames":300,"mediaKind":"photo",
            "mediaAssetRecordId":ASSET,"googleDriveFileId":"abcde1234567890","assetName":"Owned photo.jpg"}]}
    asset={"active":True,"do_not_use":False,"asset_status":"Available","asset_name":"Owned photo.jpg",
           "google_drive_file_id":"abcde1234567890","metadata":{"rights_status":"Owned",
               "content_profile_airtable_id":PROFILE,"location":"New York City"}}
    class Drive:
        def get_file(self,file_id,fields):return {"id":file_id,"mimeType":"image/jpeg","size":str(len(data)),"trashed":False}
        def download_file(self,file_id,timeout):return data,"image/jpeg"
    return raw,asset,data,Drive()

def test_owned_current_source_bytes_and_geometry():
    raw,asset,data,drive=image_fixture()
    assert retry.verify_single_owned_photo(raw,PROFILE,lambda table,rid:asset,drive,read=lambda _:data)==hashlib.sha256(data).hexdigest()
    for mutation in [lambda a:a["metadata"].update(rights_status="Unknown"),
                     lambda a:a["metadata"].update(content_profile_airtable_id="other"),
                     lambda a:a.update(do_not_use=True)]:
        bad=copy.deepcopy(asset);mutation(bad)
        with pytest.raises(retry.RetryNotProven,match="source_rights"):
            retry.verify_single_owned_photo(raw,PROFILE,lambda table,rid:bad,drive,read=lambda _:data)
    with pytest.raises(retry.RetryNotProven,match="checksum"):
        retry.verify_single_owned_photo(raw,PROFILE,lambda table,rid:asset,drive,read=lambda _:b"wrong")
    stale=copy.deepcopy(raw);stale["render_clip_list"][0]["assetName"]="different.jpg"
    with pytest.raises(retry.RetryNotProven,match="manifest"):
        retry.verify_single_owned_photo(stale,PROFILE,lambda table,rid:asset,drive,read=lambda _:data)

def test_retry_marker_never_permits_missing_narration_to_regenerate():
    output={"id":OUTPUT,"fields":{"Studio_Output_Type":"Story","Output_Filename":"studio-test.mp4",
            "Studio_Effective_Voiceover_Mode":"Yes", "Render_Total_Frames":300,
            retry.MARKER:{"signature":retry.SIGNATURE,"output_record_id":OUTPUT,
              "paid_synthesis_authorized":False,"fingerprint":"a"*64,"narration_sha256":"b"*64,"claim_token":"token"}}}
    with pytest.raises(story.StoryVoiceoverError,match="no new synthesis"):
        story.ensure_story_voiceover(None,output,{"id":PARENT})

def test_governor_fence_denies_before_canonical_reads(monkeypatch):
    monkeypatch.setattr(retry.governor,"enabled",lambda:True)
    with pytest.raises(retry.RetryNotProven,match="producer_lease"):
        retry.rearm(None,{"producer_lease_valid":lambda:False},{"id":OUTPUT})

def test_one_real_rearm_contract_and_completed_harvest(monkeypatch):
    import supabase_pipeline as db
    import studio_produce.story_generation_claim as claim
    import p2.elevenlabs_client as eleven
    import integrations.google_drive as gd
    import integrations.r2_upload as r2
    import item4.settings as settings
    raw,asset,data,drive=image_fixture()
    digest=story.fingerprint(PARENT,"voice-id","A valid concise Story.",10.0)
    receipt={"state":"verified","provenance_version":1,"sha256":"b"*64,
      "fingerprint":digest,"text":"A valid concise Story.","claim_token":"token"}
    raw.update({"id":"output-uuid","airtable_record_id":OUTPUT,"content_item_id":"parent-uuid",
       "content_profile_id":"profile-uuid","render_status":"Failed","output_status":"In Production",
       "review_status":None,"publish_status":"Not Ready","do_not_publish":False,"auto_publish_enabled":False,
       "remotion_job_id":JOB,"remotion_props":{"durationInFrames":300},
       "error_messages":{"Remotion_Status_URL":"https://render.chicagoshining.com/status/"+JOB,
          "Remotion_Error_Message":"read ECONNRESET",story.RECEIPT:json.dumps(receipt)}})
    output={"id":OUTPUT,"fields":{"Studio_Output_Type":"Story","Output_Filename":"studio-test.mp4",
       "Studio_Effective_Voiceover_Mode":"Yes","Render_Total_Frames":300,
       "Content_Item":[PARENT],"Remotion_Job_ID":JOB,story.RECEIPT:json.dumps(receipt)}}
    ctx={"producer_lease_valid":lambda:True,"request_id":"recWz4cmYNpDuxbsy",
         "job":{"job_id":"spj-test"},"parent":{"id":PARENT}}
    class Client:
        _settings={"supabase_url":"https://example.invalid","supabase_service_role_key":"test"}
    class Store:
        def __init__(self,*args):pass
        def read_story_audio(self,key,sha):assert sha==receipt["sha256"];return b"verified"
    rows={"raw":raw};calls=[]
    def rest(cfg,path,method,body=None,prefer=None):
        calls.append((path,method,copy.deepcopy(body)))
        if method=="POST":
            assert path=="rpc/studio_qa_story_terminal_retry_v1"
            assert body["p_expected"]==rows["raw"]
            assert body["p_receipt"]["paid_synthesis_authorized"] is False
            rows["raw"]={**rows["raw"],"render_status":"Waiting in Render Queue","remotion_job_id":None,
                "error_messages":{**rows["raw"]["error_messages"],retry.MARKER:body["p_receipt"]}}
            return [{"id":"output-uuid"}]
        if path.startswith("platform_outputs?"):return [copy.deepcopy(rows["raw"])]
        if path.startswith("content_items?"):return [{"id":"parent-uuid","airtable_record_id":PARENT,"content_profile_id":"profile-uuid"}]
        if path.startswith("content_profiles?"):return [{"id":"profile-uuid","airtable_record_id":PROFILE}]
        raise AssertionError(path)
    monkeypatch.setattr(db,"_rest",rest)
    monkeypatch.setattr(db,"studio_write_source",lambda s:"supabase")
    monkeypatch.setattr(db,"supabase_configured",lambda s:True)
    monkeypatch.setattr(retry.governor,"enabled",lambda:True)
    monkeypatch.setattr(claim,"verified_cached_provenance",lambda *a,**k:{"claim_token":"token"})
    monkeypatch.setattr(eleven,"resolve_content_voice_id",lambda *a,**k:"voice-id")
    monkeypatch.setattr(story,"story_text_for_output",lambda *a:"A valid concise Story.")
    monkeypatch.setattr(story,"checked_voice",lambda *a:4.0)
    monkeypatch.setattr(r2,"R2UploadClient",Store)
    monkeypatch.setattr(settings,"pipeline_settings",lambda client:None)
    monkeypatch.setattr(gd,"GoogleDriveClient",lambda:drive)
    monkeypatch.setattr(retry,"verify_single_owned_photo",lambda *a,**k:"c"*64)
    monkeypatch.setattr(retry,"verify_render_input_binding",lambda *a,**k:None)
    def status(url):
        if url.endswith("/health"):return {"ok":True,"remotionActiveRenders":0,"remotionInFlightJobs":0,"remotionQueuedRenders":0}
        return failed("read ECONNRESET")
    audit=retry.rearm(Client(),ctx,output,get_json=status)
    assert audit["signature"]==retry.SIGNATURE and audit["failure_kind"]=="connection_reset"
    assert sum(method=="POST" for _,method,_ in calls)==1
    # The durable one-shot marker is retained if the next render also fails.
    rows["raw"]={**rows["raw"],"render_status":"Failed","remotion_job_id":JOB}
    with pytest.raises(retry.RetryNotProven,match="budget_exhausted"):
        retry.rearm(Client(),ctx,output,get_json=status)
    assert sum(method=="POST" for _,method,_ in calls)==1
    assert retry.rearm(Client(),ctx,output,get_json=lambda _:{
        "jobId":JOB,"status":"completed","renderUrl":"https://render.chicagoshining.com/out/story.mp4"})=={"route":"harvest_existing"}
    assert sum(method=="POST" for _,method,_ in calls)==1
