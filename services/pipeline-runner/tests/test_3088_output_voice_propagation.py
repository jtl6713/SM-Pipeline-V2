import copy
from unittest.mock import Mock

import pytest

from p2 import processor
from p2.narration_provenance import encode_receipt, narration_identity
from studio_produce import steps


def parent():
    receipt = encode_receipt("Normalized", narration_identity("recParent", "profile-1",
        "voice-1", "script", None), file_id="drive-1", url="https://example.test/new",
        audio=b"audio", generated_at="now", attempt="claim")
    return {"id": "recParent", "fields": {"Voiceover_URL": "https://example.test/new",
        "Voiceover_Google_Drive_File_ID": "drive-1", "Voiceover_Normalization_Details": receipt}}


def output(**fields):
    return {"id": "recOutput", "fields": {
        "Content_Item": ["recParent"], "Studio_Output_Type": "Reel",
        "Studio_Effective_Voiceover_Mode": "Yes", "Output_Status": "In Production",
        "Render_Status": "Ready for Render", "Voiceover_URL": "https://example.test/old",
        **fields}}


@pytest.mark.parametrize("patch", [
    {"Studio_Output_Type": "Story"}, {"Studio_Output_Type": "Photo Set"},
    {"Studio_Effective_Voiceover_Mode": "No"}, {"Review_Status": "Approved"},
    {"Output_Status": "Approved for Publishing"}, {"Final_File_URL": "finished"},
    {"Render_Status": "Rendering"}, {"Remotion_Job_ID": "job"},
    {"Scheduled_Post_Date": "tomorrow"}, {"Published_At": "yesterday"},
    {"Platform_Post_ID": "posted"}, {"Content_Item": ["recOther"]},
])
def test_protected_output_never_mutated(patch):
    client = Mock()
    assert steps.copy_voiceover_to_outputs(client, parent(), [output(**patch)]) == 0
    client.get_record.assert_not_called()
    client.update_record.assert_not_called()


@pytest.mark.parametrize("old", ["", "https://example.test/old"])
def test_verified_parent_replaces_blank_or_stale_pointer(monkeypatch, old):
    p, row = parent(), output(Voiceover_URL=old)
    client = Mock()
    client.get_record.side_effect = [copy.deepcopy(p), copy.deepcopy(row)]
    proof = Mock(return_value={"processed": True})
    monkeypatch.setattr(processor, "_reuse_verified_voiceover", proof)
    monkeypatch.setattr("integrations.google_drive.GoogleDriveClient", lambda: object())
    assert steps.copy_voiceover_to_outputs(client, p, [row]) == 1
    proof.assert_called_once()
    client.update_record.assert_called_once_with(steps.PLATFORM_OUTPUTS_TABLE,
        row["id"], {"Voiceover_URL": p["fields"]["Voiceover_URL"]}, typecast=True)
    assert row["fields"]["Voiceover_URL"] == p["fields"]["Voiceover_URL"]


def test_unverified_parent_does_not_replace_existing_pointer():
    p, row = parent(), output()
    p["fields"]["Voiceover_Normalization_Details"] = "legacy"
    client = Mock()
    client.get_record.return_value = copy.deepcopy(p)
    with pytest.raises(steps.StepBlocked, match="provenance reconciliation"):
        steps.copy_voiceover_to_outputs(client, p, [row])
    client.update_record.assert_not_called()


def test_concurrent_approval_prevents_replacement(monkeypatch):
    p, row = parent(), output()
    client = Mock()
    client.get_record.side_effect = [copy.deepcopy(p), output(Review_Status="Approved")]
    monkeypatch.setattr(processor, "_reuse_verified_voiceover", lambda *a: {"processed": True})
    monkeypatch.setattr("integrations.google_drive.GoogleDriveClient", lambda: object())
    with pytest.raises(steps.StepWait, match="ownership changed"):
        steps.copy_voiceover_to_outputs(client, p, [row])
    client.update_record.assert_not_called()
