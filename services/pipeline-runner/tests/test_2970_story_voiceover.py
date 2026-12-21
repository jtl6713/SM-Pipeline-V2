import json
from unittest.mock import Mock

import pytest

from audio.voiceover_duration import measured_voiceover_seconds, voiceover_url
from r4.render_request import duration_is_explicit, render_voiceover_text
from studio_produce import story_voiceover as story


def output(**patch):
    return {"id": "recStory", "fields": {
        "Studio_Output_Type": "Story",
        "Studio_Effective_Voiceover_Mode": "Yes",
        "Output_Filename": "studio-story.mp4",
        "Render_Total_Frames": 300,
        "Selected_Assets_JSON": json.dumps({"target_total_frames":300}),
        **patch,
    }}


def parent():
    return {"id":"recParent","fields":{
        "Voiceover_URL":"https://example.test/full.mp3",
        "Voiceover_Duration_Seconds":41.889,
        "Voiceover_Script":"The river comes alive. This is the rest of the long script.",
        "Voice_ID":"voice-1",
    }}


def test_story_intent_and_parent_fallback_are_independent():
    assert story.needs_story_voiceover(output())
    assert not story.needs_story_voiceover(output(Studio_Effective_Voiceover_Mode="No"))
    assert not story.needs_story_voiceover(output(Output_Filename="legacy.mp4"))
    assert story.story_seconds(output())==10
    assert duration_is_explicit(output())
    assert voiceover_url(output(),parent())==""
    assert measured_voiceover_seconds(output(),parent(),probe=False) is None
    assert render_voiceover_text(output(),parent())==""
    full=output(Studio_Output_Type="Reel")
    assert voiceover_url(full,parent()).endswith("full.mp3")
    assert measured_voiceover_seconds(full,parent(),probe=False)==41.889


def test_story_text_is_complete_and_revision_bound():
    text=story.story_text(parent()["fields"]["Voiceover_Script"])
    assert text=="The river comes alive."
    with pytest.raises(story.StoryVoiceoverError):
        story.story_text("an incomplete sentence")
    a=story.fingerprint("recParent","voice-1",text,10)
    assert a!=story.fingerprint("recParent","voice-2",text,10)
    assert a!=story.fingerprint("recParent","voice-1",text,12)
    assert a!=story.fingerprint("recParent","voice-1","The city awakens.",10)
    row=output(Studio_Story_Voiceover_Receipt_JSON=json.dumps({"text":text}))
    assert render_voiceover_text(row,parent())==text


def test_story_accepts_only_audible_narration_with_room_to_finish(monkeypatch):
    monkeypatch.setattr(story,"probe_audio_duration_bytes",lambda _:9.7)
    monkeypatch.setattr(story,"probe_max_volume_db",lambda _:-8)
    assert story.checked_voice(b"audio",10)==9.7
    for seconds in (0.25, 1.207438, 1.300317, 1.99, 2.0):
        monkeypatch.setattr(story,"probe_audio_duration_bytes",lambda _, s=seconds:s)
        assert story.checked_voice(b"audio",10)==round(seconds,3)
    for invalid in (0, -1, float("nan"), float("inf")):
        monkeypatch.setattr(story,"probe_audio_duration_bytes",lambda _, s=invalid:s)
        with pytest.raises(story.StoryVoiceoverError):
            story.checked_voice(b"audio",10)
    monkeypatch.setattr(story,"probe_audio_duration_bytes",lambda _:9.94)
    with pytest.raises(story.StoryVoiceoverError):
        story.checked_voice(b"audio",10)
    monkeypatch.setattr(story,"probe_audio_duration_bytes",lambda _:None)
    with pytest.raises(story.StoryVoiceoverError):
        story.checked_voice(b"audio",10)
    monkeypatch.setattr(story,"probe_audio_duration_bytes",lambda _:41.889)
    with pytest.raises(story.StoryVoiceoverError):
        story.checked_voice(b"audio",10)
    monkeypatch.setattr(story,"probe_audio_duration_bytes",lambda _:7)
    monkeypatch.setattr(story,"probe_max_volume_db",lambda _:-70)
    with pytest.raises(story.StoryVoiceoverError):
        story.checked_voice(b"audio",10)


@pytest.mark.parametrize("duration", [7.5, 41.889])
def test_unreceipted_existing_story_audio_requires_reconciliation(monkeypatch, duration):
    client=Mock()
    row=output(Voiceover_URL="https://example.test/short.mp3")
    probe=Mock(return_value=duration)
    monkeypatch.setattr(story,"probe_audio_duration_url",probe)
    with pytest.raises(story.StoryVoiceoverError, match="provenance unavailable"):
        story.ensure_story_voiceover(client,row,parent())
    probe.assert_not_called()
    client.update_record.assert_not_called()


def test_story_sibling_failed_generation_fences_second_paid_call(monkeypatch):
    import copy
    from contextlib import nullcontext
    from types import SimpleNamespace
    from airtable.constants import CONTENT_ITEMS_TABLE
    from studio_produce import context, workload_governor
    from p2 import elevenlabs_client

    p = parent()
    a = output(Content_Item=[p["id"]])
    b = {**output(Content_Item=[p["id"]]), "id": "recSibling"}
    rows = {a["id"]: copy.deepcopy(a), b["id"]: copy.deepcopy(b)}

    class Client:
        def get_record(self, table, rid):
            return copy.deepcopy(p if table == CONTENT_ITEMS_TABLE else rows[rid])
        def update_record(self, table, rid, patch, **kwargs):
            rows[rid]["fields"].update(patch)

    client = Client()
    monkeypatch.setattr(context, "load_outputs", lambda *_: copy.deepcopy(list(rows.values())))
    monkeypatch.setattr(workload_governor, "enabled", lambda: True)
    monkeypatch.setattr(workload_governor, "resource_slot", lambda *a, **k: nullcontext())
    monkeypatch.setattr(elevenlabs_client, "resolve_content_voice_id", lambda _, **kwargs: "voice-1")
    synthesize = Mock(side_effect=RuntimeError("ambiguous provider timeout"))
    monkeypatch.setattr(elevenlabs_client, "synthesize_voiceover_by_id", synthesize)
    from studio_produce.story_generation_claim import StoryGenerationClaim
    durable=Mock()
    durable.assert_current_source=Mock()
    durable.identity={"claim_token":"00000000-0000-4000-8000-000000000002"}
    monkeypatch.setattr(StoryGenerationClaim,"begin",lambda *a,**k:durable)

    from integrations.r2_upload import R2UploadClient
    from item4 import settings as item_settings
    monkeypatch.setattr(item_settings,"pipeline_settings",lambda *_:{})
    monkeypatch.setattr(R2UploadClient,"story_audio_exists",lambda *_:False)
    with pytest.raises(story.StoryVoiceoverError, match="reconcile its exact attempt"):
        story.ensure_story_voiceover(client, a, p)
    assert json.loads(rows[a["id"]]["fields"][story.RECEIPT])["state"] == "failed"
    with pytest.raises(story.StoryVoiceoverError, match="already recorded on a sibling"):
        story.ensure_story_voiceover(client, b, p)
    assert synthesize.call_count == 1
    durable.assert_current_source.assert_called_once_with(client,p)


def test_story_cache_requires_one_exact_prepared_or_verified_checksum(monkeypatch):
    import hashlib
    data = b"normalized-audio"
    sha = hashlib.sha256(data).hexdigest()
    monkeypatch.setattr(story, "checked_voice", lambda data, cap: 5.25)
    assert story.verified_cached_voice(data, [{"state": "prepared", "sha256": sha}], 10) == 5.25
    assert story.verified_cached_voice(data, [{"state": "verified", "sha256": sha},
        {"state": "failed"}], 10) == 5.25
    with pytest.raises(story.StoryVoiceoverError, match="checksum"):
        story.verified_cached_voice(data, [], 10)
    with pytest.raises(story.StoryVoiceoverError, match="checksum"):
        story.verified_cached_voice(data, [{"sha256": sha}, {"sha256": "0" * 64}], 10)
    with pytest.raises(story.StoryVoiceoverError, match="checksum"):
        story.verified_cached_voice(b"replaced-audio", [{"sha256": sha}], 10)


def test_story_snapshot_rejects_parent_or_render_owner_change():
    row = output(Content_Item=["recParent"])
    snapshot = story.exact_story_snapshot(row, "recParent")
    assert story.exact_story_snapshot(output(Content_Item=["recParent"], Voiceover_URL="changed"), "recParent") != snapshot
    with pytest.raises(story.StoryVoiceoverError):
        story.exact_story_snapshot(row, "recOther")
    with pytest.raises(story.StoryVoiceoverError):
        story.exact_story_snapshot(output(Content_Item=["recParent"], Remotion_Job_ID="new-job"), "recParent")


def test_story_sibling_scan_refuses_partial_parent_set(monkeypatch):
    from studio_produce import context
    monkeypatch.setattr(context, "load_outputs", lambda *_: [])
    with pytest.raises(story.StoryVoiceoverError, match="sibling claim set"):
        story.matching_story_claims(Mock(), parent(), "recStory", "digest", "https://example.test/voice")


def test_rearm_story_missing_sentence_only_after_current_input_is_valid():
    from copy import deepcopy
    from airtable.constants import CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE

    p = parent()
    row = output(
        Content_Item=[p["id"]], Output_Status="In Production",
        Render_Status="Blocked", Remotion_Error_Message=story.STORY_MISSING_SENTENCE,
        Composition_ID="Story", Render_Clip_List_JSON='[{"durationFrames":300}]',
        Review_Status="Pending Review", Do_Not_Publish=False, Auto_Publish_Enabled=False,
    )
    rows = {row["id"]: deepcopy(row), p["id"]: deepcopy(p)}

    class Client:
        def __init__(self):
            self.writes = []
        def get_record(self, table, rid):
            return deepcopy(rows[rid])
        def update_record(self, table, rid, patch, **kwargs):
            self.writes.append((table, rid, patch))
            rows[rid]["fields"].update(patch)

    client = Client()
    assert story.story_sentence_recovery_candidate(row, p)
    invalid_parent = deepcopy(p)
    invalid_parent["fields"]["Voiceover_Script"] = "unfinished narration"
    assert not story.story_sentence_recovery_candidate(row, invalid_parent)
    for patch in (
        {"Output_Status":"Approved for Publishing"}, {"Do_Not_Publish":True},
        {"Auto_Publish_Enabled":True}, {"Review_Status":"Approved"},
        {"Remotion_Job_ID":"job-1"}, {"Final_File_URL":"https://example.test/file"},
        {"Platform_Post_ID":"provider-1"}, {"Publish_Attempt_Count":1},
        {story.RECEIPT:json.dumps({"state":"failed"})},
        {"Remotion_Error_Message":"unrelated guard"}, {"Composition_ID":""},
    ):
        other = deepcopy(row)
        other["fields"].update(patch)
        assert not story.story_sentence_recovery_candidate(other,p), patch
    # A changed live script cannot be rearmed from a stale snapshot.
    rows[p["id"]] = invalid_parent
    assert story.rearm_story_sentence_guard(client,row,p)["fields"]["Render_Status"] == "Blocked"
    assert client.writes == []
    rows[p["id"]] = deepcopy(p)
    result = story.rearm_story_sentence_guard(client,row,p)
    assert result["fields"]["Render_Status"] == "Ready for Render"
    assert client.writes == [(PLATFORM_OUTPUTS_TABLE,row["id"],{"Render_Status":"Ready for Render"})]
    # The original error remains until normal R4 validates and clears it.
    assert result["fields"]["Remotion_Error_Message"] == story.STORY_MISSING_SENTENCE


@pytest.mark.parametrize("status", [404, 403, 503, 200])
def test_cache_only_never_regenerates_missing_or_mismatched_story(monkeypatch,status):
    from contextlib import nullcontext
    from types import SimpleNamespace
    from studio_produce import workload_governor, context
    from p2 import elevenlabs_client
    p = parent()
    digest=story.fingerprint(p["id"],"voice-1",story.story_text(p["fields"]["Voiceover_Script"]),story.story_seconds(output()))
    url=f"https://media.chicagoshining.com/studio/previews/story-voiceover/{p['id']}/{digest}.mp3"
    row = output(Content_Item=[p["id"]],Studio_Story_Voiceover_Receipt_JSON=json.dumps({"state":"failed","fingerprint":digest,"url":url,"sha256":"a"*64}))
    client = Mock()
    client.get_record.side_effect = lambda table,rid: p if rid == p["id"] else row
    monkeypatch.setattr(workload_governor,"enabled",lambda: True)
    monkeypatch.setattr(workload_governor,"resource_slot",lambda *a,**k:nullcontext())
    monkeypatch.setattr(elevenlabs_client,"resolve_content_voice_id",lambda _, **kwargs: "voice-1")
    paid = Mock(side_effect=AssertionError("must not regenerate"))
    monkeypatch.setattr(elevenlabs_client,"synthesize_voiceover_by_id",paid)
    monkeypatch.setattr(context,"load_outputs",lambda *_:[row])
    from integrations.r2_upload import R2UploadClient
    from item4 import settings as item_settings
    monkeypatch.setattr(item_settings,"pipeline_settings",lambda *_:{})
    def read(*_):
        if status!=200: raise RuntimeError(f"storage status {status}")
        return b"unverified"
    monkeypatch.setattr(R2UploadClient,"read_story_audio",read)
    with pytest.raises(story.StoryVoiceoverError):
        story.ensure_story_voiceover(client,row,p,allow_generate=False)
    paid.assert_not_called()
    client.update_record.assert_not_called()


@pytest.mark.parametrize('verified_cache_error', [False, True])
def test_cache_only_rearm_verified_bytes_without_paid_generation(monkeypatch, verified_cache_error):
    import hashlib
    from copy import deepcopy
    from contextlib import nullcontext
    from types import SimpleNamespace
    from studio_produce import workload_governor, context
    from p2 import elevenlabs_client
    p = parent()
    data=b"normalized"
    text=story.story_text(p["fields"]["Voiceover_Script"])
    digest=story.fingerprint(p["id"],"voice-1",text,story.story_seconds(output()))
    url="https://media.chicagoshining.com/studio/previews/story-voiceover/"+p["id"]+"/"+digest+".mp3"
    row=output(Content_Item=[p["id"]], Output_Status="In Production", Render_Status="Blocked",
        Remotion_Error_Message="Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt",
        Composition_ID="Story", Render_Clip_List_JSON='[{"durationFrames":300}]',
        Studio_Story_Voiceover_Receipt_JSON=json.dumps({"fingerprint":digest,"state":"failed","url":url,"sha256":hashlib.sha256(data).hexdigest()}))
    if verified_cache_error:
        row["fields"]["Remotion_Error_Message"]=story.STORY_VERIFIED_CACHE_ERROR
        claim=json.loads(row["fields"][story.RECEIPT])
        claim["state"]="verified"
        row["fields"][story.RECEIPT]=json.dumps(claim)
        assert story.story_sentence_recovery_candidate(row,p,cached_only=True)
        bad=deepcopy(row)
        claim.pop("sha256")
        bad["fields"][story.RECEIPT]=json.dumps(claim)
        assert not story.story_sentence_recovery_candidate(bad,p,cached_only=True)
        assert not story.story_sentence_recovery_candidate(row,p,cached_only=False)
    rows={p["id"]:p,row["id"]:row}
    class Client:
        def get_record(self,table,rid):
            return deepcopy(rows[rid])
        def update_record(self,table,rid,patch,**kw):
            rows[rid]["fields"].update(patch)
    client=Client()
    monkeypatch.setattr(workload_governor,"enabled",lambda: True)
    monkeypatch.setattr(workload_governor,"resource_slot",lambda *a,**k:nullcontext())
    monkeypatch.setattr(elevenlabs_client,"resolve_content_voice_id",lambda _, **kwargs: "voice-1")
    paid=Mock(side_effect=AssertionError("must not regenerate"))
    monkeypatch.setattr(elevenlabs_client,"synthesize_voiceover_by_id",paid)
    monkeypatch.setattr(context,"load_outputs",lambda *_:[deepcopy(row)])
    from integrations.r2_upload import R2UploadClient
    from item4 import settings as item_settings
    monkeypatch.setattr(item_settings,"pipeline_settings",lambda *_:{})
    monkeypatch.setattr(R2UploadClient,"read_story_audio",lambda *_:data)
    monkeypatch.setattr(story,"checked_voice",lambda b,cap:4.0)
    result=story.rearm_story_sentence_guard(client,deepcopy(row),p)
    assert result["fields"]["Render_Status"]=="Ready for Render"
    assert result["fields"]["Voiceover_URL"]==url
    assert json.loads(result["fields"][story.RECEIPT])["state"]=="verified"
    paid.assert_not_called()

def test_held_cache_recovery_is_exact_and_preserves_hold():
    p=parent()
    p["id"]="rec9qS53G7HDoyCL5"
    row=output(Content_Item=[p["id"]],Output_Status="In Production",Render_Status="Blocked",
        Remotion_Error_Message="Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt",
        Composition_ID="Story",Render_Clip_List_JSON='[{"durationFrames":300}]',
        Do_Not_Publish=True,Auto_Publish_Enabled=False)
    row["id"]="recoheiAMq2vG48V3"
    assert story.story_sentence_recovery_candidate(row,p,cached_only=True)
    assert not story.story_sentence_recovery_candidate({**row,"id":"recUnrelated"},p,cached_only=True)
    assert not story.story_sentence_recovery_candidate({**row,"fields":{**row["fields"],"Auto_Publish_Enabled":True}},p,cached_only=True)
    assert not story.story_sentence_recovery_candidate({**row,"fields":{**row["fields"],"Production_Approved_At":"2026-11-25"}},p,cached_only=True)


def test_private_story_render_source_requires_exact_verified_receipt():
    p=parent()
    p["id"]="rec9qS53G7HDoyCL5"
    digest="a"*64
    sha="b"*64
    url=f"https://media.chicagoshining.com/studio/previews/story-voiceover/{p['id']}/{digest}.mp3"
    row=output(Content_Item=[p["id"]],Voiceover_URL=url,Studio_Story_Voiceover_Receipt_JSON=json.dumps(
        {"state":"verified","url":url,"fingerprint":digest,"sha256":sha}))
    assert story.private_story_render_url(row,p)==f"http://127.0.0.1:3350/internal/story-audio/{p['id']}/{digest}/{sha}.mp3"
    row["fields"]["Voiceover_URL"]="https://example.test/wrong.mp3"
    with pytest.raises(story.StoryVoiceoverError):
        story.private_story_render_url(row,p)


@pytest.mark.parametrize("held", [True, False])
@pytest.mark.parametrize("strict", [True, False])
def test_recover_original_provider_history_preserves_hold_and_never_synthesizes(monkeypatch, held, strict):
    import hashlib
    from copy import deepcopy
    from contextlib import nullcontext
    from studio_produce import workload_governor, context, story_history_recovery as history
    from p2 import elevenlabs_client, normalizer_client
    from integrations.r2_upload import R2UploadClient
    from item4 import settings as item_settings

    p=parent()
    p["id"]="reccVyNLdmJJeI8hG"
    raw=b"original recording from history"
    data=b"normalized original recording"
    digest=story.fingerprint(p["id"],"voice-1",story.story_text(p["fields"]["Voiceover_Script"]),story.story_seconds(output()))
    url=f"https://media.chicagoshining.com/studio/previews/story-voiceover/{p['id']}/{digest}.mp3"
    evidence={"fingerprint":digest,"created_at":1795576594,"sha256":hashlib.sha256(raw).hexdigest(),
              "outputs":{"recjqFCCxBroLyoQJ"}, "held":held,"cached_only_required":strict}
    monkeypatch.setitem(history.HISTORY_RECOVERY,p["id"],evidence)
    row=output(Content_Item=[p["id"]],Output_Status="In Production",Render_Status="Blocked",
        Remotion_Error_Message="Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt",
        Composition_ID="Story",Render_Clip_List_JSON='[{"durationFrames":300}]',
        Do_Not_Publish=held,Auto_Publish_Enabled=False,Publish_Status="Not Ready",
        Studio_Story_Voiceover_Receipt_JSON=json.dumps({"state":"failed","fingerprint":digest,"url":url}))
    row["id"]="recjqFCCxBroLyoQJ"
    rows={p["id"]:p,row["id"]:row}
    class Client:
        def get_record(self,table,rid):
            return deepcopy(rows[rid])
        def update_record(self,table,rid,patch,**kw):
            assert not {"Do_Not_Publish","Auto_Publish_Enabled","Output_Status","Review_Status"} & patch.keys()
            rows[rid]["fields"].update(patch)
    client=Client()
    monkeypatch.setattr(workload_governor,"enabled",lambda:True)
    monkeypatch.setattr(workload_governor,"resource_slot",lambda *a,**k:nullcontext())
    monkeypatch.setattr(elevenlabs_client,"resolve_content_voice_id",lambda _, **kwargs:"voice-1")
    paid=Mock(side_effect=AssertionError("no new synthesis"))
    monkeypatch.setattr(elevenlabs_client,"synthesize_voiceover_by_id",paid)
    monkeypatch.setattr(context,"load_outputs",lambda *_:[deepcopy(row)])
    monkeypatch.setattr(item_settings,"pipeline_settings",lambda *_:{})
    provider_get=Mock(return_value=raw)
    monkeypatch.setattr(history,"download_audited_history",provider_get)
    monkeypatch.setattr(normalizer_client,"normalize_voiceover",lambda *a,**k:({},data))
    monkeypatch.setattr(story,"checked_voice",lambda *a:4.0)
    objects={}
    monkeypatch.setattr(R2UploadClient,"story_audio_exists",lambda self,key:key in objects)
    monkeypatch.setattr(R2UploadClient,"put_object",lambda self,key,body,typ:objects.update({key:body}))
    monkeypatch.setattr(R2UploadClient,"read_story_audio",lambda self,key,sha:objects[key])
    if strict:
        with pytest.raises(story.StoryVoiceoverError,match="history recovery identity changed"):
            story.ensure_story_voiceover(client,deepcopy(row),p,allow_generate=True)
        provider_get.assert_not_called()
        assert not objects and json.loads(row["fields"][story.RECEIPT])["state"]=="failed"
    result=story.rearm_story_sentence_guard(client,deepcopy(row),p)
    provider_get.assert_called_once()
    assert result["fields"]["Render_Status"]=="Ready for Render"
    assert result["fields"]["Do_Not_Publish"] is held
    assert result["fields"]["Auto_Publish_Enabled"] is False
    receipt=json.loads(result["fields"][story.RECEIPT])
    assert receipt["state"]=="verified"
    assert receipt["history_original_sha256"]==evidence["sha256"]
    assert receipt["sha256"]==hashlib.sha256(data).hexdigest()
    paid.assert_not_called()


def test_r4_snapshot_fences_changed_story_receipt_at_same_url(monkeypatch):
    from r4 import processor

    url = "https://example.test/story.mp3"
    receipt = {"state": "verified", "url": url, "sha256": "a" * 64}
    original = output(Voiceover_URL=url, Studio_Story_Voiceover_Receipt_JSON=json.dumps(receipt))
    changed = output(Voiceover_URL=url, Studio_Story_Voiceover_Receipt_JSON=json.dumps({**receipt, "sha256": "b" * 64}))
    removed = output(Voiceover_URL=url)
    snapshot = processor.render_snapshot_identity(original)
    monkeypatch.setattr(processor, "studio_revision_error", lambda *_: None)
    assert processor.render_snapshot_error(snapshot, None, original) is None
    assert processor.render_snapshot_error(snapshot, None, changed) is not None
    assert processor.render_snapshot_error(snapshot, None, removed) is not None


@pytest.mark.parametrize("mode,expected", [
    ("absent", "Ready for Render"), ("present", "Blocked"),
    ("unavailable", "Blocked"), ("claim", "Blocked"), ("stale", "Blocked"),
    ("verified_sibling", "Ready for Render"), ("corrupt_sibling", "Blocked"),
    ("unreadable_sibling", "Blocked"),
])
def test_storage_guard_recovery_requires_exact_absence_or_verified_cache(monkeypatch, mode, expected):
    from copy import deepcopy
    from contextlib import nullcontext
    from studio_produce import workload_governor, context
    from p2 import elevenlabs_client
    from integrations.r2_upload import R2UploadClient
    from item4 import settings as item_settings
    p = parent()
    row = output(Content_Item=[p["id"]], Output_Status="In Production",
        Render_Status="Blocked", Remotion_Error_Message=story.STORY_STORAGE_GUARD,
        Composition_ID="Story", Render_Clip_List_JSON='[{"durationFrames":300}]',
        Review_Status="Pending Review", Do_Not_Publish=False, Auto_Publish_Enabled=False)
    rows = {p["id"]: deepcopy(p), row["id"]: deepcopy(row)}
    client = Mock()
    client.get_record.side_effect = lambda table, rid: deepcopy(rows[rid])
    def update(table, rid, patch, **kwargs):
        rows[rid]["fields"].update(patch)
    client.update_record.side_effect = update
    monkeypatch.setattr(workload_governor, "enabled", lambda: True)
    monkeypatch.setattr(workload_governor, "resource_slot", lambda *a, **k: nullcontext())
    monkeypatch.setattr(elevenlabs_client, "resolve_content_voice_id", lambda _, **kwargs: "voice-1")
    paid = Mock(side_effect=AssertionError("rearm may not synthesize"))
    monkeypatch.setattr(elevenlabs_client, "synthesize_voiceover_by_id", paid)
    monkeypatch.setattr(item_settings, "pipeline_settings", lambda *_: {})
    digest = story.fingerprint(p["id"], "voice-1", story.story_text(p["fields"]["Voiceover_Script"]), story.story_seconds(row))
    sibling = deepcopy(row)
    sibling["id"] = "recBBBBBBBBBBBBBB"
    sibling["fields"][story.RECEIPT] = json.dumps({"fingerprint":digest,"state":"failed","url":f"https://media.chicagoshining.com/studio/previews/story-voiceover/{p['id']}/{digest}.mp3"})
    import hashlib
    cached = b"verified-story-audio"
    if mode.endswith("_sibling"):
        claim = json.loads(sibling["fields"][story.RECEIPT])
        claim.update(state="verified", sha256=hashlib.sha256(cached).hexdigest())
        sibling["fields"][story.RECEIPT] = json.dumps(claim)
    monkeypatch.setattr(context, "load_outputs", lambda *_: [row, sibling] if mode == "claim" or mode.endswith("_sibling") else [row])
    monkeypatch.setattr(story, "checked_voice", lambda *_: 4.0)
    def read_cache(*_):
        if mode == "unreadable_sibling":
            raise RuntimeError("cache unavailable")
        return b"wrong-story-audio" if mode == "corrupt_sibling" else cached
    monkeypatch.setattr(R2UploadClient, "read_story_audio", read_cache)
    def exists(*_):
        if mode == "unavailable":
            raise RuntimeError("storage unavailable")
        if mode == "stale":
            rows[row["id"]]["fields"]["Do_Not_Publish"] = True
        return mode == "present"
    monkeypatch.setattr(R2UploadClient, "story_audio_exists", exists)
    result = story.rearm_story_sentence_guard(client, row, p)
    assert result["fields"]["Render_Status"] == expected
    paid.assert_not_called()
    if expected == "Blocked":
        client.update_record.assert_not_called()
    else:
        assert client.update_record.call_count == 1
        assert rows[row["id"]]["fields"]["Do_Not_Publish"] is False


def exact_3159_context():
    p = parent()
    p["id"] = "rec9qS53G7HDoyCL5"
    ids = ["recmeqaimrNohhz3y", "recXKsz1oxOy8ooUn", "recgtoz6TcTHKgg00",
           "recVBua7DyEmUQs8X", "reccgtEdV1EKo4Hlp"]
    rows = [
        {"id": ident, "fields": {
            "Output_Status": "Approved for Publishing", "Review_Status": "Approved",
            "Render_Status": "Rendered", "Final_File_URL": "https://example.test/approved.mp4",
            "Studio_Output_Type": "Reel", "Aspect_Ratio": "9:16",
            "Voiceover_URL": "https://example.test/full.mp3",
            "Composition_ID": "ChicagoShiningPhotoSequence",
            "Render_Clip_List_JSON": '[{"url":"https://example.test/image.jpg","durationFrames":1164}]',
            "Auto_Publish_Enabled": True, "Scheduled_Post_Date": "2026-12-06T04:06:00Z",
        }} for ident in ids
    ]
    digest = "0454c4863049a512c784d2964e74a587387baa5665a2753a1bb8f5b3c501c18d"
    sha = "e6d305b08797e5c83f5ee30104384e702573cfe0d352a8a078f6eee6df1982fb"
    url = f"https://media.chicagoshining.com/studio/previews/story-voiceover/{p['id']}/{digest}.mp3"
    target = output(Content_Item=[p["id"]], Output_Status="Ready for Review",
        Render_Status="Rendered", Final_File_URL="https://example.test/story.mp4",
        Do_Not_Publish=True, Auto_Publish_Enabled=False, Publish_Status="Not Ready",
        Studio_Story_Voiceover_Receipt_JSON=json.dumps({"fingerprint":digest,"sha256":sha,"state":"verified","url":url}))
    target["id"] = "recoheiAMq2vG48V3"
    rows.append(target)
    return {"request_id":"recEDPsqJlxaGHCyO","request":{"fields":{}},
            "job":{"job_id":"spj-854f9cd1bdf8","route":"photo:scripted"},
            "parent":p,"outputs":rows}


def test_exact_3159_completed_story_does_not_propagate_into_approved_siblings(monkeypatch):
    from copy import deepcopy
    from studio_produce import steps
    ctx = exact_3159_context()
    before = deepcopy(ctx["outputs"])
    by_id = {r["id"]:r for r in before}
    client = Mock()
    client.get_record.side_effect = lambda table, ident: deepcopy(by_id[ident])
    monkeypatch.setattr(steps, "_output_missing_review_cover", lambda row: False)
    assert steps._verified_story_recovery_scope(ctx) == "recoheiAMq2vG48V3"
    assert steps.step_render(client, ctx) == "done"
    client.update_record.assert_not_called()
    assert ctx["outputs"] == before


@pytest.mark.parametrize("drift", ["hold","sibling_approval","receipt","sibling_cover"])
def test_exact_3159_story_recovery_fails_closed_on_scope_drift(monkeypatch, drift):
    from studio_produce import steps
    ctx = exact_3159_context()
    monkeypatch.setattr(steps, "_output_missing_review_cover",
                        lambda row: drift == "sibling_cover" and row["id"] == "recmeqaimrNohhz3y")
    if drift == "hold":
        ctx["outputs"][-1]["fields"]["Do_Not_Publish"] = False
    elif drift == "sibling_approval":
        ctx["outputs"][0]["fields"]["Review_Status"] = "Pending Review"
    elif drift == "receipt":
        ctx["outputs"][-1]["fields"][story.RECEIPT] = "{}"
    with pytest.raises(steps.StepBlocked):
        steps._verified_story_recovery_scope(ctx)

@pytest.mark.parametrize("request_id", ["recyGAoFNARh8msjb", "recv3RruCzNtq4bes"])
def test_3159_new_cached_story_scope_and_no_paid_fallback(monkeypatch, request_id):
    from studio_produce import steps
    ctx = exact_3159_context()
    job, pid, target, siblings = steps._EXACT_3159_CACHE_SCOPES[request_id]
    ctx["request_id"] = request_id
    ctx["job"]["job_id"] = job
    ctx["parent"]["id"] = pid
    for row, ident in zip(ctx["outputs"][:-1], sorted(siblings)):
        row["id"] = ident
    row = ctx["outputs"][-1]
    row["id"] = target
    url = f"https://media.chicagoshining.com/studio/previews/story-voiceover/{pid}/{'a'*64}.mp3"
    row["fields"].update(Content_Item=[pid], Output_Status="In Production", Render_Status="Blocked",
                         Review_Status="Pending Review", Remotion_Error_Message="Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt",
                         Final_File_URL="", Composition_ID="Story", Render_Clip_List_JSON='[{"durationFrames":300}]')
    proof={"state":"failed","fingerprint":"a"*64,"sha256":"b"*64,"url":url}
    row["fields"][story.RECEIPT]=json.dumps(proof)
    monkeypatch.setattr(steps, "_output_missing_review_cover", lambda row: False)
    assert steps._verified_story_recovery_scope(ctx) == target
    assert story.story_sentence_recovery_candidate(row, ctx["parent"], cached_only=True)
    row["fields"][story.RECEIPT]="{}"
    client=Mock()
    with pytest.raises(story.StoryVoiceoverError, match="no new synthesis"):
        story.ensure_story_voiceover(client,row,ctx["parent"])
    client.update_record.assert_not_called()
    with pytest.raises(steps.StepBlocked):
        steps._verified_story_recovery_scope(ctx)
    row["fields"][story.RECEIPT]=json.dumps({**proof,"state":"verified"})
    row["fields"].update(Output_Status="Ready for Review",Render_Status="Rendered",Final_File_URL="https://example.test/story.mp4")
    assert steps._verified_story_recovery_scope(ctx)==target
    ctx["outputs"][0]["fields"]["Review_Status"]="Pending Review"
    with pytest.raises(steps.StepBlocked):
        steps._verified_story_recovery_scope(ctx)


@pytest.mark.parametrize("request_id", ["rec9iM9aQBPhA1e2q","recuuGJr8rUO5ZV4r"])
def test_3159_exact_history_pair_preserves_approved_scope(monkeypatch, request_id):
    from studio_produce import steps
    from studio_produce.story_history_recovery import HISTORY_RECOVERY
    ctx=exact_3159_context()
    jid,pid,siblings=steps._EXACT_3159_HISTORY_SCOPES[request_id]
    evidence=HISTORY_RECOVERY[pid]
    ctx["request_id"]=request_id
    ctx["job"]["job_id"]=jid
    ctx["parent"]["id"]=pid
    rows=ctx["outputs"][:4]
    for row,ident in zip(rows,sorted(siblings)): row["id"]=ident
    digest=evidence["fingerprint"]
    url=f"https://media.chicagoshining.com/studio/previews/story-voiceover/{pid}/{digest}.mp3"
    for i,ident in enumerate(sorted(evidence["outputs"])):
        row=output(Content_Item=[pid], Output_Status="In Production", Render_Status="Blocked",
                   Do_Not_Publish=True, Auto_Publish_Enabled=False, Publish_Status="Not Ready",
                   Remotion_Error_Message="Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt")
        row["id"]=ident
        if i==0: row["fields"][story.RECEIPT]=json.dumps({"fingerprint":digest,"url":url,"state":"failed"})
        rows.append(row)
    ctx["outputs"]=rows
    monkeypatch.setattr(steps,"_output_missing_review_cover",lambda _:False)
    assert steps._verified_story_recovery_scope(ctx)==frozenset(evidence["outputs"])
    rows[-1]["fields"]["Do_Not_Publish"]=False
    with pytest.raises(steps.StepBlocked): steps._verified_story_recovery_scope(ctx)
    rows[-1]["fields"]["Do_Not_Publish"]=True
    rows[-1]["fields"][story.RECEIPT]=json.dumps({"fingerprint":digest,"url":url,"state":"verified","sha256":"a"*64})
    with pytest.raises(steps.StepBlocked): steps._verified_story_recovery_scope(ctx)
    rows[-1]["fields"][story.RECEIPT]=json.dumps({"fingerprint":digest,"url":url,"state":"verified","sha256":"a"*64,
        "history_original_sha256":evidence["sha256"],"history_created_at":evidence["created_at"]})
    assert steps._verified_story_recovery_scope(ctx)==frozenset(evidence["outputs"])


def test_audited_short_history_preserves_original_bytes(monkeypatch):
    import hashlib
    from studio_produce import story_history_recovery as history

    original=b"original speech bytes "*100
    digest=hashlib.sha256(original).hexdigest()
    monkeypatch.setattr(history,"_SHORT_AUDITED_ORIGINALS",{digest})
    assert history.fit_short_audited_history(original,{"sha256":digest})==original
    with pytest.raises(RuntimeError,match="checksum mismatch"):
        history.fit_short_audited_history(original+b"changed",{"sha256":digest})
    assert history.fit_short_audited_history(original,{"sha256":"unrelated"})==original


def test_sai1_story_opening_prompt_requires_ten_meaningful_words():
    from sai1.prompt import build_themer_prompt
    prompt=build_themer_prompt(title="Clark/Lake Station", covered_text="Station", needed=0, total=1, market="Chicago")
    assert "at least 10 words" in prompt
    assert "rewrite" in prompt.lower()
    assert "ElevenLabs" in prompt
    assert "standalone short question" in prompt


def test_p1_story_opening_guidance_precedes_paid_generation(monkeypatch):
    from p1 import openai_package
    result=Mock(ok=True)
    result.json.return_value={"output_text":'{"voiceover_script":"A complete natural opening that describes the real scene for visitors."}'}
    call=Mock(return_value=result)
    monkeypatch.setattr(openai_package,"post_responses",call)
    monkeypatch.setattr(openai_package,"load_settings",lambda: {})
    openai_package.generate_package({"fields":{}},"Chicago travel context")
    prompt=call.call_args.args[1]["input"]
    assert "at least 10 words" in prompt
    assert "ElevenLabs" in prompt
    assert "creator-supplied exact scripts" in prompt


@pytest.mark.parametrize("mode, expected", [
    ("absent", "Ready for Render"),
    ("present", "Blocked"),
    ("wrong_fingerprint", "Blocked"),
    ("scheduled", "Blocked"),
    ("publish_state", "Blocked"),
    ("wrong_parent", "Blocked"),
    ("failed_sibling", "Blocked"),
])
def test_3159_held_storage_rearm_is_exact_and_no_paid_call(monkeypatch, mode, expected):
    from copy import deepcopy
    from contextlib import nullcontext
    from studio_produce import workload_governor, context
    from p2 import elevenlabs_client
    from integrations.r2_upload import R2UploadClient
    from item4 import settings as item_settings
    p = parent()
    row = output(Content_Item=[p["id"]], Output_Status="In Production",
        Render_Status="Blocked", Remotion_Error_Message=story.STORY_STORAGE_GUARD,
        Composition_ID="Story", Render_Clip_List_JSON='[{"durationFrames":300}]',
        Review_Status="Pending Review", Do_Not_Publish=True,
        Auto_Publish_Enabled=False, Publish_Status="Not Ready")
    digest = story.fingerprint(p["id"], "voice-1",
        story.story_text(p["fields"]["Voiceover_Script"]), story.story_seconds(row))
    monkeypatch.setattr(story, "HELD_STORAGE_RECOVERY", {
        row["id"]: ("wrong" if mode == "wrong_parent" else p["id"],
                    "0"*64 if mode == "wrong_fingerprint" else digest)})
    if mode == "scheduled":
        row["fields"]["Scheduled_Post_Date"] = "2026-12-13"
    if mode == "publish_state":
        row["fields"]["Publish_Status"] = "Ready to Publish"
    rows = {p["id"]: deepcopy(p), row["id"]: deepcopy(row)}
    client = Mock()
    client.get_record.side_effect = lambda table, rid: deepcopy(rows[rid])
    def update(table, rid, patch, **kwargs):
        rows[rid]["fields"].update(patch)
    client.update_record.side_effect = update
    monkeypatch.setattr(workload_governor, "enabled", lambda: True)
    monkeypatch.setattr(workload_governor, "resource_slot", lambda *a, **k: nullcontext())
    monkeypatch.setattr(elevenlabs_client, "resolve_content_voice_id", lambda _, **kwargs: "voice-1")
    paid = Mock(side_effect=AssertionError("rearm must not synthesize"))
    monkeypatch.setattr(elevenlabs_client, "synthesize_voiceover_by_id", paid)
    monkeypatch.setattr(item_settings, "pipeline_settings", lambda *_: {})
    sibling = deepcopy(row)
    sibling["id"] = "recBBBBBBBBBBBBBB"
    sibling["fields"][story.RECEIPT] = json.dumps({
        "fingerprint":digest, "state":"failed",
        "url":f"https://media.chicagoshining.com/studio/previews/story-voiceover/{p['id']}/{digest}.mp3"})
    monkeypatch.setattr(context, "load_outputs",
        lambda *_: [row,sibling] if mode == "failed_sibling" else [row])
    monkeypatch.setattr(R2UploadClient, "story_audio_exists", lambda *_: mode == "present")
    result = story.rearm_story_sentence_guard(client,row,p)
    assert result["fields"]["Render_Status"] == expected
    assert result["fields"]["Do_Not_Publish"] is True
    assert result["fields"]["Auto_Publish_Enabled"] is False
    paid.assert_not_called()
    if expected == "Blocked":
        client.update_record.assert_not_called()
    else:
        assert client.update_record.call_count == 1
        assert client.update_record.call_args.args[2] == {"Render_Status":"Ready for Render"}


def test_3159_exact_concise_story_does_not_change_parent_or_other_outputs():
    from copy import deepcopy
    p = {"id":"rec98yS7Pl7tAAqih","fields":{"Voiceover_Script":story._CONCISE_3159_SOURCE}}
    original = deepcopy(p)
    row = output(Content_Item=[p["id"]], Output_Status="In Production",
        Render_Status="Blocked", Remotion_Error_Message=story.STORY_MISSING_SENTENCE,
        Composition_ID="Story", Render_Clip_List_JSON='[{"durationFrames":300}]',
        Do_Not_Publish=True, Auto_Publish_Enabled=False, Publish_Status="Not Ready")
    row["id"] = "recZVRMvmIYwTwKTd"
    assert story.story_text_for_output(row,p) == "Make the most of a CTA day pass and roam Chicago."
    assert story.fingerprint(p["id"],"xVQH621DS3eyBYrseRt5",
        story.story_text_for_output(row,p),story.story_seconds(row)) == story.HELD_STORAGE_RECOVERY[row["id"]][1]
    assert story.story_sentence_recovery_candidate(row,p)
    assert p == original
    unrelated = {**row,"id":"recOther"}
    assert not story.story_sentence_recovery_candidate(unrelated,p)
    changed = deepcopy(p)
    changed["fields"]["Voiceover_Script"] += " Changed."
    assert not story.story_sentence_recovery_candidate(row,changed)
    row["fields"]["Scheduled_Post_Date"] = "2026-12-01"
    assert not story.story_sentence_recovery_candidate(row,p)


@pytest.mark.parametrize("parent_id,output_id,held,sha", [
    ("recAdiURMeoS8VJnJ", "recDH1TiBHlR3kJ85", True, "9da1b64b3f60f958dd7d286a7551ba7be72601d4bcf9483b95712df980a832ef"),
    ("rec2XJdAZlS3N8hbE", "recSxK5fHXrgZrRJd", False, "82024d3371b0e0714721ee9c11720a9c308622f8d81a7dbf28484d2f6339b569"),
    ("rec8vqR7UnviPMoH7", "recGWbCjBIVt7B7nG", False, "0151636fb93bcd6e04f1914df25a5615d83c8ecf587201bce36992b40fa7f988"),
])
def test_new_exact_history_rearm_requires_cache_and_no_legacy_schedule(parent_id, output_id, held, sha):
    from studio_produce.story_history_recovery import HISTORY_RECOVERY, _SHORT_AUDITED_ORIGINALS
    p=parent(); p["id"]=parent_id
    evidence=HISTORY_RECOVERY[parent_id]
    assert evidence["sha256"]==sha and sha in _SHORT_AUDITED_ORIGINALS
    assert evidence["cached_only_required"] and evidence["held"] is held and len(evidence["outputs"])==2
    row=output(Content_Item=[parent_id],Output_Status="In Production",Render_Status="Blocked",
        Remotion_Error_Message="Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt",
        Composition_ID="Story",Render_Clip_List_JSON='[{"durationFrames":300}]',
        Do_Not_Publish=held,Auto_Publish_Enabled=False,Publish_Status="Not Ready")
    row["id"]=output_id
    assert story.story_sentence_recovery_candidate(row,p,cached_only=True)
    assert not story.story_sentence_recovery_candidate(row,p,cached_only=False)
    row["fields"]["Scheduled_Post_Date"]="2026-12-21"
    assert not story.story_sentence_recovery_candidate(row,p,cached_only=True)
    del row["fields"]["Scheduled_Post_Date"]
    row["fields"]["Publish_Status"]="Ready to Publish"
    assert not story.story_sentence_recovery_candidate(row,p,cached_only=True)
    row["fields"]["Publish_Status"]="Not Ready"
    row["fields"]["Do_Not_Publish"]=not held
    assert not story.story_sentence_recovery_candidate(row,p,cached_only=True)


def test_new_history_excludes_ambiguous_and_excessively_short_originals():
    from studio_produce.story_history_recovery import HISTORY_RECOVERY, _SHORT_AUDITED_ORIGINALS
    for parent_id in ("rec1LmWHV6VvfdXp0","reczNIelMId8KIXzx","rec4dPzGEJe0WbZpv"):
        assert parent_id not in HISTORY_RECOVERY
    assert "22bbdf330553cf64221415445570720022e217df831bbeb6ff8d2afe0017dc6d" not in _SHORT_AUDITED_ORIGINALS


@pytest.mark.parametrize("parent_id", sorted(story.MARKET_STORY_REVISIONS))
def test_exact_market_story_revision_requires_original_copy_and_source(parent_id):
    from copy import deepcopy
    spec=story.MARKET_STORY_REVISIONS[parent_id]
    p=parent()
    p["id"]=parent_id
    p["fields"]["Voiceover_Script"]=spec["source"]
    p["fields"]["Voice_ID"]="xVQH621DS3eyBYrseRt5"
    keys=("asset_name","media_asset_record_id","source_asset_id","google_drive_file_id")
    row=output(Content_Item=[parent_id],Output_Status="In Production",Render_Status="Blocked",
        Remotion_Error_Message=story.STORY_STORAGE_GUARD, Composition_ID="Story",
        Render_Clip_List_JSON='[{"durationFrames":300}]',Publish_Status="Not Ready",
        Do_Not_Publish=True,Auto_Publish_Enabled=False,
        Publish_Hold_Reason="Music duration not verified; repair before rendering.",
        Output_Caption=spec["old_caption"],Output_Hashtags=spec["old_caption"].rsplit("\n\n",1)[-1],Selected_Assets_JSON=json.dumps({
            "target_total_frames":300,"selected_clips":[dict(zip(keys,spec["clip"]))]}))
    row["id"]=spec["outputs"][0]
    assert story.story_text_for_output(row,p)==spec["text"]
    assert story.story_sentence_recovery_candidate(row,p)
    assert story.fingerprint(parent_id,p["fields"]["Voice_ID"],spec["text"],story.story_seconds(row))==spec["fingerprint"]
    assert spec["fingerprint"]!=spec["previous_fingerprint"]
    assert "#Chicago" not in spec["caption"] and len(spec["text"].split())<=20
    for patch in (
        {"Output_Caption":"changed"}, {"Output_Caption":spec["caption"]}, {"Output_Hashtags":"#Wrong"},
        {"Selected_Assets_JSON":json.dumps({"selected_clips":[{}]})},
        {"Do_Not_Publish":False},{"Review_Status":"Approved"},
        {"Scheduled_Post_Date":"2026-12-01"},{"Production_Approved_At":"2026-11-25"},
        {story.RECEIPT:json.dumps({"state":"failed","fingerprint":spec["previous_fingerprint"]})},
    ):
        bad=deepcopy(row); bad["fields"].update(patch)
        with pytest.raises(story.StoryVoiceoverError):
            story.story_text_for_output(bad,p)
        assert not story.story_sentence_recovery_candidate(bad,p)
    drift=deepcopy(p); drift["fields"]["Voiceover_Script"]="Different source."
    with pytest.raises(story.StoryVoiceoverError):
        story.story_text_for_output(row,drift)
    accepted=deepcopy(row); accepted["fields"]["Output_Caption"]=spec["caption"]
    accepted["fields"]["Output_Hashtags"]=spec["caption"].rsplit("\n\n",1)[-1]
    accepted["fields"][story.RECEIPT]=json.dumps({"state":"verified","fingerprint":spec["fingerprint"],"text":spec["text"]})
    assert story.story_text_for_output(accepted,p)==spec["text"]
    unrelated=deepcopy(row); unrelated["id"]="recUnrelated"
    assert story.story_text_for_output(unrelated,p)==story.story_text(spec["source"])


@pytest.mark.parametrize("parent_id", sorted(story.MARKET_STORY_REVISIONS))
def test_market_story_binding_is_output_only_and_shared_paid_claim_once(monkeypatch,parent_id):
    from copy import deepcopy
    from contextlib import nullcontext
    from airtable.constants import CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE
    from studio_produce import workload_governor, context
    from p2 import elevenlabs_client, normalizer_client
    from integrations.r2_upload import R2UploadClient
    from item4 import settings as item_settings
    spec=story.MARKET_STORY_REVISIONS[parent_id]
    p=parent();p["id"]=parent_id;p["fields"]["Voiceover_Script"]=spec["source"]
    keys=("asset_name","media_asset_record_id","source_asset_id","google_drive_file_id")
    rows={}
    for ident in spec["outputs"]:
        row=output(Content_Item=[parent_id],Output_Status="In Production",Render_Status="Ready for Render",
            Publish_Status="Not Ready",Do_Not_Publish=True,Auto_Publish_Enabled=False,
            Publish_Hold_Reason="Music duration not verified; repair before rendering.",
            Output_Caption=spec["old_caption"],Output_Hashtags=spec["old_caption"].rsplit("\n\n",1)[-1],Selected_Assets_JSON=json.dumps({
                "target_total_frames":300,"selected_clips":[dict(zip(keys,spec["clip"]))]}))
        row["id"]=ident;rows[ident]=row
    original=deepcopy(p)
    writes=[]
    class Client:
        def get_record(self,table,rid):
            return deepcopy(p if table==CONTENT_ITEMS_TABLE else rows[rid])
        def update_record(self,table,rid,patch,**kw):
            assert table==PLATFORM_OUTPUTS_TABLE and rid in spec["outputs"]
            assert not set(patch)&{"Do_Not_Publish","Review_Status","Publish_Status","Auto_Publish_Enabled","Scheduled_Post_Date"}
            rows[rid]["fields"].update(patch);writes.append(deepcopy(patch))
    client=Client()
    monkeypatch.setattr(workload_governor,"enabled",lambda:True)
    monkeypatch.setattr(workload_governor,"resource_slot",lambda *a,**k:nullcontext())
    monkeypatch.setattr(elevenlabs_client,"resolve_content_voice_id",lambda _, **kwargs:"xVQH621DS3eyBYrseRt5")
    from studio_produce import story_generation_claim
    durable=Mock()
    durable.assert_current_source=Mock()
    durable.identity={"claim_token":"00000000-0000-4000-8000-000000000003"}
    durable.provenance.return_value={"provenance_version":1,"claim_token":durable.identity["claim_token"]}
    monkeypatch.setattr(story_generation_claim.StoryGenerationClaim,"begin",lambda *a,**k:durable)
    monkeypatch.setattr(story_generation_claim,"verified_cached_provenance",lambda *a,**k:durable.provenance.return_value)
    paid=Mock(return_value=b"raw")
    monkeypatch.setattr(elevenlabs_client,"synthesize_voiceover_by_id",paid)
    monkeypatch.setattr(normalizer_client,"normalize_voiceover",lambda *a,**k:(None,b"normalized"))
    monkeypatch.setattr(item_settings,"pipeline_settings",lambda *_:{})
    monkeypatch.setattr(context,"load_outputs",lambda *_:deepcopy(list(rows.values())))
    monkeypatch.setattr(R2UploadClient,"story_audio_exists",lambda *_:False)
    monkeypatch.setattr(R2UploadClient,"put_object",lambda *_:None)
    monkeypatch.setattr(R2UploadClient,"read_story_audio",lambda *_:b"normalized")
    monkeypatch.setattr(story,"checked_voice",lambda *_:5.5)
    for ident in spec["outputs"]:
        result=story.ensure_story_voiceover(client,deepcopy(rows[ident]),p)
        assert result["fields"]["Output_Caption"]==spec["caption"]
        assert result["fields"]["Output_Hashtags"]==spec["caption"].rsplit("\n\n",1)[-1]
        rec=json.loads(result["fields"][story.RECEIPT])
        assert rec["creative_revision"]=="3159-market-story-v1"
        assert rec["previous_fingerprint"]==spec["previous_fingerprint"]
        assert rec["state"]=="verified" and rec["text"]==spec["text"]
    paid.assert_called_once_with(spec["text"],voice_id="xVQH621DS3eyBYrseRt5",on_provider_receipt=durable.record_provider)
    durable.assert_current_source.assert_called_once_with(client,p)
    durable.prepare.assert_called_once_with(b"raw",b"normalized")
    durable.verify.assert_called_once_with(b"normalized")
    assert p==original and all(row["fields"]["Do_Not_Publish"] for row in rows.values())
    assert sum("Output_Caption" in w for w in writes)==2


@pytest.mark.parametrize("voice_id", ["kate-chicago", "briony-la", "briony-miami", "briony-nyc"])
@pytest.mark.parametrize("drift", [None, "receipt", "url", "profile_voice", "script", "approved", "render_owner"])
def test_new_story_binding_requires_exact_durable_current_voice(monkeypatch, voice_id, drift):
    from copy import deepcopy
    from p2 import elevenlabs_client
    p = parent()
    text = story.story_text_for_output(output(), p)
    digest = story.fingerprint(p["id"], voice_id, text, 10)
    expected = output(Content_Item=[p["id"]], Voiceover_URL="https://example.test/new.mp3")
    expected["fields"][story.RECEIPT] = json.dumps({
        "state": "verified", "fingerprint": digest, "provenance_version": 1, "voice_id": voice_id
    })
    saved, live = deepcopy(expected), deepcopy(p)
    if drift == "receipt":
        saved["fields"][story.RECEIPT] = "{}"
    elif drift == "url":
        saved["fields"]["Voiceover_URL"] = "https://example.test/old.mp3"
    elif drift == "script":
        live["fields"]["Voiceover_Script"] = "A different sentence."
    elif drift == "approved":
        saved["fields"]["Review_Status"] = "Approved"
    elif drift == "render_owner":
        saved["fields"]["Remotion_Job_ID"] = "another-job"
    monkeypatch.setattr(elevenlabs_client, "resolve_content_voice_id",
                        lambda *_args, **_kwargs: "changed-voice" if drift == "profile_voice" else voice_id)
    client = Mock()
    client.get_record.side_effect = [saved, live]
    if drift is None:
        assert story.confirm_new_story_binding(client, expected, p, digest, 10) == saved
    else:
        with pytest.raises(story.StoryVoiceoverError):
            story.confirm_new_story_binding(client, expected, p, digest, 10)
    client.update_record.assert_not_called()


def _reserved_highline_fixture():
    p=parent()
    p["id"]=story.HIGHLINE_RESERVED_PARENT
    p["fields"]["Voiceover_Script"]=story.HIGHLINE_RESERVED_SOURCE
    p["fields"]["Voice_ID"]="hv8WzBOrsvuSUeIQGOCM"
    keys=("asset_name","media_asset_record_id","source_asset_id","google_drive_file_id")
    rows={}
    for ident,date in story.HIGHLINE_RESERVED_DATES.items():
        row=output(Content_Item=[p["id"]],Output_Status="In Production",Render_Status="Blocked",
            Remotion_Error_Message="Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt",
            Composition_ID="Story",Render_Clip_List_JSON='[{"durationFrames":300}]',
            Scheduled_Post_Date=date,Publish_Status="Ready to Publish",Do_Not_Publish=False,
            Output_Caption=story.HIGHLINE_RESERVED_OLD_CAPTION,
            Output_Hashtags=story.HIGHLINE_RESERVED_OLD_CAPTION.rsplit("\n\n",1)[-1],
            Selected_Assets_JSON=json.dumps({"target_total_frames":300,
                "selected_clips":[dict(zip(keys,story.HIGHLINE_RESERVED_CLIP))]}))
        row["id"]=ident
        rows[ident]=row
    return p,rows


def test_reserved_highline_fence_is_exact_and_expiring(monkeypatch):
    from copy import deepcopy
    from datetime import datetime, timezone
    p,rows=_reserved_highline_fixture()
    now=datetime(2026,12,4,tzinfo=timezone.utc)
    check=story.reserved_highline_identity
    monkeypatch.setattr(story,"reserved_highline_identity",lambda o,p:check(o,p,now=now))
    for row in rows.values():
        assert story.reserved_highline_identity(row,p)
        assert story.story_sentence_recovery_candidate(row,p,cached_only=True)
        assert not story.story_sentence_recovery_candidate(row,p,cached_only=False)
        assert not check(row,p,now=datetime(2026,12,24,tzinfo=timezone.utc))
        for patch in (
            {"Scheduled_Post_Date":"2026-12-25T19:15:00+00:00"},
            {"Review_Status":"Approved"}, {"Auto_Publish_Enabled":True},
            {"Production_Approved_At":"2026-12-01"}, {"Publish_Attempt_Count":1},
            {"Output_Caption":"Wrong location"}, {"Output_Hashtags":"#Wrong"},
            {"Selected_Assets_JSON":"{}"}, {"Do_Not_Publish":True},
            {"Studio_Scheduled_At":"2026-12-23"},
        ):
            drift=deepcopy(row);drift["fields"].update(patch)
            assert not story.reserved_highline_identity(drift,p)
            assert not story.story_sentence_recovery_candidate(drift,p,cached_only=True)
        unrelated=deepcopy(row);unrelated["id"]="recUnrelated"
        assert not story.reserved_highline_identity(unrelated,p)
        bad_parent=deepcopy(p);bad_parent["fields"]["Voiceover_Script"]="Other words."
        assert not story.reserved_highline_identity(row,bad_parent)


def test_reserved_highline_reuses_original_once_and_repairs_only_story_copy(monkeypatch):
    from copy import deepcopy
    from contextlib import nullcontext
    from datetime import datetime,timezone
    import hashlib
    from airtable.constants import CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE
    from studio_produce import workload_governor, context, story_history_recovery, story_generation_claim
    from p2 import elevenlabs_client, normalizer_client
    from integrations.r2_upload import R2UploadClient
    from item4 import settings as item_settings
    p,rows=_reserved_highline_fixture()
    original=deepcopy(p)
    check=story.reserved_highline_identity
    monkeypatch.setattr(story,"reserved_highline_identity",lambda o,p:check(o,p,now=datetime(2026,12,4,tzinfo=timezone.utc)))
    evidence=story_history_recovery.HISTORY_RECOVERY[p["id"]]
    digest=evidence["fingerprint"]
    url=f"https://media.chicagoshining.com/studio/previews/story-voiceover/{p['id']}/{digest}.mp3"
    owner="recGWbCjBIVt7B7nG"
    rows[owner]["fields"][story.RECEIPT]=json.dumps({"state":"failed","fingerprint":digest,"url":url})
    class Client:
        def get_record(self,table,rid):
            return deepcopy(p if table==CONTENT_ITEMS_TABLE else rows[rid])
        def update_record(self,table,rid,patch,**kw):
            assert table==PLATFORM_OUTPUTS_TABLE and rid in rows
            assert not set(patch)&{"Scheduled_Post_Date","Studio_Scheduled_At","Review_Status","Auto_Publish_Enabled","Do_Not_Publish"}
            if "Publish_Status" in patch:
                assert patch["Publish_Status"]=="Not Ready"
            rows[rid]["fields"].update(patch)
    client=Client()
    monkeypatch.setattr(workload_governor,"enabled",lambda:True)
    monkeypatch.setattr(workload_governor,"resource_slot",lambda *a,**k:nullcontext())
    monkeypatch.setattr(elevenlabs_client,"resolve_content_voice_id",lambda *a,**k:p["fields"]["Voice_ID"])
    paid=Mock(side_effect=AssertionError("paid generation forbidden"))
    monkeypatch.setattr(elevenlabs_client,"synthesize_voiceover_by_id",paid)
    history=Mock(return_value=b"raw")
    monkeypatch.setattr(story_history_recovery,"download_audited_history",history)
    monkeypatch.setattr(story_history_recovery,"fit_short_audited_history",lambda *a:b"paced")
    monkeypatch.setattr(normalizer_client,"normalize_voiceover",lambda *a,**k:(None,b"normalized"))
    monkeypatch.setattr(item_settings,"pipeline_settings",lambda *_:{})
    monkeypatch.setattr(context,"load_outputs",lambda *_:deepcopy(list(rows.values())))
    stored={}
    monkeypatch.setattr(R2UploadClient,"story_audio_exists",lambda self,key:key in stored)
    monkeypatch.setattr(R2UploadClient,"put_object",lambda self,key,data,*a:stored.__setitem__(key,data))
    monkeypatch.setattr(R2UploadClient,"read_story_audio",lambda self,key,sha:stored[key])
    monkeypatch.setattr(story,"checked_voice",lambda *_:2.24)
    for ident in (owner,"recLsIWmTB2oKGlNA"):
        result=story.rearm_story_sentence_guard(client,deepcopy(rows[ident]),p)
        fields=result["fields"]
        assert fields["Render_Status"]=="Ready for Render"
        assert fields["Publish_Status"]=="Not Ready"
        assert fields["Scheduled_Post_Date"]==story.HIGHLINE_RESERVED_DATES[ident]
        assert fields["Output_Caption"]==story.HIGHLINE_RESERVED_CAPTION
        assert "#Chicago" not in fields["Output_Hashtags"]
        rec=json.loads(fields[story.RECEIPT])
        assert rec["state"]=="verified" and rec["history_original_sha256"]==evidence["sha256"]
        assert rec["sha256"]==hashlib.sha256(b"normalized").hexdigest()
        # R4 can read verified bytes again without another provider request.
        story.ensure_story_voiceover(client,deepcopy(result),p)
    history.assert_called_once()
    paid.assert_not_called()
    assert p==original


def test_griffith_title_only_story_recovery_is_source_bound(monkeypatch):
    # Freeze the audited future reservation in a hermetic test.
    import datetime
    from copy import deepcopy
    from unittest.mock import Mock
    real = datetime.datetime
    class Clock(real):
        @classmethod
        def now(cls, tz=None):
            return real(2026,12,7,22,0,tzinfo=tz)
    monkeypatch.setattr(datetime,"datetime",Clock)
    p={"id":story.GRIFFITH_PARENT,"fields":{"Voiceover_Script":story.GRIFFITH_SOURCE}}
    for ident,(platform,booked) in story.GRIFFITH_STORIES.items():
        row=output(Content_Item=[p["id"]],Platform=platform,Output_Title=story.GRIFFITH_SOURCE,
            Output_Status="In Production",Render_Status="Blocked",
            Remotion_Error_Message=story.STORY_MISSING_SENTENCE,
            Publish_Status="Ready to Publish",Do_Not_Publish=False,
            Scheduled_Post_Date=booked,Composition_ID="ChicagoShiningPhotoSequence",
            Selected_Assets_JSON=json.dumps({"target_total_frames":300,"selected_clips":[{
                "asset_name":"Griffith-Observatory-8__9x16__fill-crop-v2.jpg",
                "media_asset_record_id":"rec0ZRyROW5ooKmfg","source_asset_id":"578b04b2d4c64010aa"}]}),
            Render_Clip_List_JSON=json.dumps([{"mediaAssetRecordId":"rec0ZRyROW5ooKmfg","durationFrames":300}]))
        row["id"]=ident
        assert story.story_text_for_output(row,p)==story.GRIFFITH_TEXT

        assert story.story_sentence_recovery_candidate(row,p)
        from studio_produce.processor import corrected_story_job_candidate
        request={"id":"recRequest","fields":{"Request_Status":"Promoted"}}
        job={"job_id":"spj-a","step":"render","updated_at":"2000-01-01T00:00:00Z"}
        healthy={"id":"recHealthy","fields":{"Content_Item":[p["id"]],
            "Output_Status":"Published","Render_Status":"Rendered",
            "Final_File_URL":"https://example.test/complete.mp4",
            "Studio_Preview_URL":"https://example.test/preview.mp4"}}
        assert corrected_story_job_candidate(request,job,p,[healthy,row])
        assert not corrected_story_job_candidate(request,{**job,"paused":True},p,[healthy,row])
        assert not corrected_story_job_candidate(request,{**job,"step":"done"},p,[healthy,row])
        assert not corrected_story_job_candidate(request,job,p,[healthy])
        for change in ({"Do_Not_Publish":True},{"Review_Status":"Approved"},
                       {"Publish_Hold_Reason":"owner hold"},{"Final_File_URL":"https://example.test/old.mp4"},
                       {"Remotion_Job_ID":"job-active"},{"Publish_Attempt_Count":1}):
            held=deepcopy(row); held["fields"].update(change)
            assert not corrected_story_job_candidate(request,job,p,[healthy,held]),change
        with pytest.raises(story.StoryVoiceoverError):
            story.story_text(story.GRIFFITH_SOURCE)
        for patch in ({"Output_Title":"Wrong city"},{"Do_Not_Publish":True},
                      {"Review_Status":"Approved"},{"Platform_Post_ID":"existing"},
                      {"Render_Clip_List_JSON":"[]"},{"Remotion_Job_ID":"job-existing"},
                      {"Scheduled_Post_Date":"2026-12-09T16:50:00+00:00"}):
            other=deepcopy(row); other["fields"].update(patch)
            assert not story.story_sentence_recovery_candidate(other,p),patch
        client=Mock()
        client.get_record.side_effect=lambda table,rid: deepcopy(p if rid==p["id"] else row)
        story.rearm_story_sentence_guard(client,row,p)
        client.update_record.assert_called_once()
        assert client.update_record.call_args.args[2]=={"Render_Status":"Ready for Render"}


def test_pending_ordinary_story_waits_for_parent_producer_without_writes(monkeypatch):
    from copy import deepcopy
    from studio_produce import story_generation_claim as claim
    from studio_produce.workload_governor import AdmissionDeferred
    p = parent()
    p["id"] = "recwN8htxu94afDWK"
    p["fields"].update(Voiceover_URL="", Voiceover_Script="")
    row = output(Content_Item=[p["id"]], Output_Status="In Production",
                 Do_Not_Publish=False, Review_Status="Pending Review")
    row["id"] = "recABCDEFGHIJKLMN"
    request_id = "d573ef34-56d9-4a57-a1f1-ba6544a730d1"
    content = {"id":"parent-uuid","airtable_record_id":p["id"],"production_request_id":request_id,
               "content_profile_id":"profile","extras":{}}
    native = {"airtable_record_id":row["id"],"content_item_id":content["id"],
              "content_profile_id":"profile","studio_output_type":"Story",
              "output_status":"In Production","review_status":"Pending Review",
              "do_not_publish":False,"auto_publish_enabled":False}
    request = {"id":request_id,"promoted_content_item_id":content["id"],"request_status":"Promoted",
               "production_notes":"origin=autonomous",
               "production_job":{"job_id":"spj-1","route":"uploaded:photo_sequence","step":"stamp"},
               "publish_status":{"Script_Mode":"AI decides","Voiceover_Mode":"Yes"}}
    client = Mock()
    monkeypatch.setattr(claim,"_authority",lambda *_:{})
    monkeypatch.setattr(claim,"_exact",lambda _,table,*a:content if table=="content_items" else native)
    read = Mock(return_value=[request])
    monkeypatch.setattr(claim,"_rest",read)
    assert story.pending_parent_story_handoff(client,row,p)
    # Authored script alone is not evidence the P2/stamp dependency finished.
    p["fields"]["Voiceover_Script"]="A complete opening sentence."
    assert story.pending_parent_story_handoff(client,row,p)
    for key,value in (("step","render"),("paused",True),("error","terminal"),("route","other")):
        original=deepcopy(request["production_job"])
        request["production_job"][key]=value
        assert not story.pending_parent_story_handoff(client,row,p)
        request["production_job"]=original
    for key,value in (("do_not_publish",True),("review_status","Approved"),("remotion_job_id","new-job"),
                      ("content_profile_id","different-profile"),("studio_scheduled_at","future")):
        original=deepcopy(native)
        native[key]=value
        assert not story.pending_parent_story_handoff(client,row,p)
        native.clear()
        native.update(original)
    request["production_notes"]="origin=manual"
    assert not story.pending_parent_story_handoff(client,row,p)
    request["production_notes"]="origin=autonomous"
    read.side_effect=RuntimeError("unavailable")
    with pytest.raises(AdmissionDeferred):
        story.pending_parent_story_handoff(client,row,p)
    p["fields"]["Voiceover_URL"]="https://example.test/ready.mp3"
    assert not story.pending_parent_story_handoff(client,row,p)
    client.update_record.assert_not_called()


@pytest.mark.parametrize("error",sorted(story.STORY_BINDING_CACHE_ERRORS))
@pytest.mark.parametrize("state",["prepared","verified"])
def test_binding_failure_rearm_uses_only_exact_durable_cache(monkeypatch,error,state):
    import hashlib
    from copy import deepcopy
    from contextlib import nullcontext
    from studio_produce import workload_governor,context,story_generation_claim
    from p2 import elevenlabs_client
    from integrations.r2_upload import R2UploadClient
    from item4 import settings as item_settings
    p=parent()
    data=b"normalized"
    text=story.story_text(p["fields"]["Voiceover_Script"])
    digest=story.fingerprint(p["id"],"voice-1",text,story.story_seconds(output()))
    url=f"https://media.chicagoshining.com/studio/previews/story-voiceover/{p['id']}/{digest}.mp3"
    claim={"fingerprint":digest,"state":state,"url":url,"sha256":hashlib.sha256(data).hexdigest(),
           "provenance_version":1,"claim_token":"11111111-1111-4111-8111-111111111111"}
    row=output(Content_Item=[p["id"]],Output_Status="In Production",Render_Status="Blocked",
               Remotion_Error_Message=error,Composition_ID="Story",Render_Clip_List_JSON='[{"durationFrames":300}]',
               Do_Not_Publish=False,Review_Status="Pending Review",Auto_Publish_Enabled=False,
               Studio_Story_Voiceover_Receipt_JSON=json.dumps(claim))
    # Reject incomplete and changed binding proof before touching storage.
    assert story.story_sentence_recovery_candidate(row,p,cached_only=True)
    assert not story.story_sentence_recovery_candidate(row,p,cached_only=False)
    for key in ("sha256","claim_token","fingerprint","provenance_version","url"):
        bad=deepcopy(row)
        invalid=dict(claim)
        invalid.pop(key)
        bad["fields"][story.RECEIPT]=json.dumps(invalid)
        assert not story.story_sentence_recovery_candidate(bad,p,cached_only=True)
        with pytest.raises(story.StoryVoiceoverError,match="binding recovery receipt"):
            story.ensure_story_voiceover(Mock(),bad,p)
    rows={row["id"]:row,p["id"]:p}
    class Client:
        def get_record(self,table,rid):
            return deepcopy(rows[rid])
        def update_record(self,table,rid,patch,**kw):
            rows[rid]["fields"].update(patch)
    client=Client()
    monkeypatch.setattr(workload_governor,"enabled",lambda:True)
    monkeypatch.setattr(workload_governor,"resource_slot",lambda *a,**k:nullcontext())
    monkeypatch.setattr(elevenlabs_client,"resolve_content_voice_id",lambda *a,**k:"voice-1")
    paid=Mock(side_effect=AssertionError("no second paid attempt"))
    monkeypatch.setattr(elevenlabs_client,"synthesize_voiceover_by_id",paid)
    monkeypatch.setattr(context,"load_outputs",lambda *_:[deepcopy(row)])
    monkeypatch.setattr(item_settings,"pipeline_settings",lambda *_:{})
    monkeypatch.setattr(R2UploadClient,"read_story_audio",lambda *_:data)
    monkeypatch.setattr(story,"checked_voice",lambda *_:4.0)
    provenance=Mock(return_value={})
    monkeypatch.setattr(story_generation_claim,"verified_cached_provenance",provenance)
    # Existing bytes alone cannot authorize binding.
    assert story.rearm_story_sentence_guard(client,deepcopy(row),p)["fields"]["Render_Status"]=="Blocked"
    provenance.return_value={"provenance_version":1,"claim_token":claim["claim_token"]}
    result=story.rearm_story_sentence_guard(client,deepcopy(row),p)
    assert result["fields"]["Render_Status"]=="Ready for Render"
    assert result["fields"]["Voiceover_URL"]==url
    assert json.loads(result["fields"][story.RECEIPT])["state"]=="verified"
    paid.assert_not_called()


def test_4632_unscheduled_verified_story_can_reenter_governed_producer(monkeypatch):
    """A preapproval Story does not need a publishing reservation to recover."""
    from copy import deepcopy
    from p2 import elevenlabs_client
    from studio_produce import story_generation_claim as claim
    from studio_produce.processor import corrected_story_job_candidate
    from studio_produce.shared_render import reservation_only_render_candidate

    p = parent()
    text = story.story_text(p["fields"]["Voiceover_Script"])
    digest = story.fingerprint(p["id"], "voice-1", text, 10.0)
    receipt = {
        "fingerprint": digest, "state": "prepared", "provenance_version": 1,
        "claim_token": "original-claim", "sha256": "a"*64,
        "url": f"https://media.chicagoshining.com/studio/previews/story-voiceover/{p['id']}/{digest}.mp3",
    }
    row = output(
        Content_Item=[p["id"]], Platform="Instagram", Output_Status="In Production",
        Render_Status="Blocked", Remotion_Error_Message="Studio Story narration integrity guard: Story changed before narration binding",
        Composition_ID="Story", Render_Clip_List_JSON='[{"durationFrames":300}]',
        Review_Status="Pending Review", Publish_Status="Not Ready",
        Do_Not_Publish=False, Auto_Publish_Enabled=False,
        Studio_Story_Voiceover_Receipt_JSON=json.dumps(receipt),
    )
    healthy = {"id":"recHealthy","fields":{
        "Content_Item":[p["id"]], "Output_Status":"Approved for Publishing",
        "Render_Status":"Rendered", "Final_File_URL":"https://example.test/complete.mp4",
        "Studio_Preview_URL":"https://example.test/preview.mp4",
    }}
    request = {"id":"recRequest","fields":{"Request_Status":"Promoted"}}
    job = {"job_id":"spj-a","step":"render","updated_at":"2000-01-01T00:00:00Z"}
    client = Mock()
    monkeypatch.setattr(elevenlabs_client, "resolve_content_voice_id", lambda *_a, **_k: "voice-1")
    monkeypatch.setattr(story, "matching_story_claims", lambda *_a, **_k: [receipt])
    verified = Mock(return_value={"provenance_version": 1})
    monkeypatch.setattr(claim, "verified_cached_provenance", verified)
    paid = Mock(side_effect=AssertionError("admission must not synthesize"))
    monkeypatch.setattr(elevenlabs_client, "synthesize_voiceover_by_id", paid)
    before = deepcopy([healthy, row])
    assert corrected_story_job_candidate(request,job,p,[healthy,row],client)
    verified.assert_called_once()
    assert [healthy,row] == before
    client.update_record.assert_not_called()
    paid.assert_not_called()
    ready = deepcopy(row)
    ready["fields"]["Render_Status"] = "Ready for Render"
    assert not reservation_only_render_candidate(ready)
    assert reservation_only_render_candidate(ready, allow_unscheduled_story_recovery=True)
    for change in (
        {"Do_Not_Publish":True}, {"Auto_Publish_Enabled":True}, {"Auto_Publish_Enabled":None},
        {"Review_Status":"Approved"}, {"Publish_Hold_Reason":"owner hold"},
        {"Production_Approved_At":"2026-12-14T20:00:00Z"},
        {"Studio_Scheduled_At":"2026-12-14T20:00:00Z"},
        {"YouTube_Scheduled_Publish_At":"2026-12-14T20:00:00Z"},
        {"Platform_Post_ID":"post"}, {"Platform_Publish_Response":"receipt"},
        {"Remotion_Job_ID":"job-active"}, {"Final_File_URL":"https://example.test/final.mp4"},
        {"Studio_Story_Voiceover_Receipt_JSON":""}, {"Studio_Output_Type":"Reel"},
    ):
        altered = deepcopy(row)
        altered["fields"].update(change)
        assert not corrected_story_job_candidate(request,job,p,[healthy,altered],client),change
    verified.return_value = None
    assert not corrected_story_job_candidate(request,job,p,[healthy,row],client)
    paid.assert_not_called()
    client.update_record.assert_not_called()

def test_4632_chess_exact_concise_story_preserves_image_and_rejects_drift():
    from copy import deepcopy
    parent={"id":story.CHESS_PARENT_4632,"fields":{"Voiceover_Script":story.CHESS_SOURCE_4632}}
    oid,platform=next(iter(story.CHESS_STORIES_4632.items()))
    url="https://example.invalid/chess.jpg"
    row={"id":oid,"fields":{"Content_Item":[story.CHESS_PARENT_4632],"Platform":platform,
        "Studio_Output_Type":"Story","Output_Title":"Chess Etiquette, Washington Square",
        "Output_Filename":"studio-chess.mp4","Studio_Effective_Voiceover_Mode":"Yes",
        "Output_Status":"In Production","Render_Status":"Blocked","Publish_Status":"Ready to Publish",
        "Do_Not_Publish":False,"Auto_Publish_Enabled":False,"Render_Total_Frames":300,
        "Selected_Assets_JSON":{"authority":"studio_owner_uploaded_exact_source",
            "production_request_record_id":story.CHESS_REQUEST_4632,"selection_status":"Selected",
            "platform":platform,"output_type":"Story","target_total_frames":300,
            "selected_clips":[{"media_asset_record_id":story.CHESS_ASSET_4632,"source_asset_id":"f1892486407842cc86",
                "asset_name":"Marine-Park-10__9x16__fill-crop-v2.jpg","url":url}]},
        "Render_Clip_List_JSON":[{"mediaAssetRecordId":story.CHESS_ASSET_4632,"durationFrames":300,"url":url}]}}
    original=deepcopy(row)
    assert story.story_text_for_output(row,parent)==story.CHESS_TEXT_4632
    assert len(story.CHESS_TEXT_4632.split())<=20
    assert "Washington" not in story.CHESS_TEXT_4632
    assert row==original
    for change in ({"Do_Not_Publish":True},{"Auto_Publish_Enabled":True},{"Scheduled_Post_Date":"2099-01-01"},
                   {"Render_Total_Frames":301},{"Platform":"TikTok"},{"Final_File_URL":"existing"}):
        with pytest.raises(story.StoryVoiceoverError):
            story.story_text_for_output({**row,"fields":{**row["fields"],**change}},parent)
    changed=deepcopy(row);changed["fields"]["Selected_Assets_JSON"]["selected_clips"][0]["url"]="https://example.invalid/other.jpg"
    with pytest.raises(story.StoryVoiceoverError):story.story_text_for_output(changed,parent)
    with pytest.raises(story.StoryVoiceoverError):
        story.story_text_for_output(row,{"id":parent["id"],"fields":{"Voiceover_Script":"Changed."}})
