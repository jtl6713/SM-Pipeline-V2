from unittest.mock import MagicMock

import pytest

from a3 import attempt_ledger as ledger
from a3.intake_profile import resolve_profile, eligible
from studio_produce import workload_governor as governor


def record(name="Geneva Illinois 02.JPG"):
    return {"id": "recAsset12345678", "fields": {
        "Asset Name": name, "Google Drive File ID": "master123",
        "MIME_Type": "image/jpeg", "File_Size_Bytes": 12345,
        "Content_Profile": ["recChicago12345"],
        "Active": True, "Do_Not_Use": False, "Media_Class": "Image",
        "Asset_Status": "Available", "Drive_Access_Status": "Public",
        "Intake_Batch_ID": "2026-11-30-05-AssetIntake",
        "Potential_Match_Notes": "QA-ASSET-THIRD-PARTY-OVERLAY: CLEAN",
        "Classification_Status": "Needs Classification",
    }}


@pytest.fixture(autouse=True)
def durable_db(tmp_path, monkeypatch):
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH", str(tmp_path / "governor.sqlite"))
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED", "1")


def test_running_owner_cannot_be_reclaimed_by_age():
    first = ledger.claim(record())
    with ledger.bind(first):
        assert ledger.claim(record())["action"] == "busy"
        with ledger._db() as db:
            db.execute("UPDATE a3_attempts SET updated_at=0")
            db.commit()
        assert ledger.claim(record())["action"] == "busy"


def test_released_pre_provider_attempt_is_safe_to_retry():
    first = ledger.claim(record())
    with ledger.bind(first):
        pass
    second = ledger.claim(record())
    assert second["action"] == "run"
    assert second["token"] != first["token"]


def test_ambiguous_provider_attempt_never_automatically_replays():
    first = ledger.claim(record())
    with ledger.bind(first):
        ledger.before_provider()
    assert ledger.claim(record())["action"] == "review"
    assert ledger.claim(record("Renamed.jpg"))["action"] == "review"


def test_durable_result_is_replayed_without_new_ai_call():
    first = ledger.claim(record())
    fields = {"Classification_Status": "Classified", "Topic": "Geneva"}
    with ledger.bind(first):
        ledger.before_provider()
        ledger.persist_receipt(fields)
    second = ledger.claim(record())
    assert second["action"] == "replay"
    assert second["receipt"] == fields
    with ledger.bind(second):
        ledger.transition(second, "receipt", "completed")
    assert ledger.claim(record())["action"] == "replay"


def test_proven_dead_owner_can_recover_pre_provider_but_not_unknown_provider(monkeypatch):
    first = ledger.claim(record())
    with ledger._db() as db:
        db.execute("UPDATE a3_attempts SET owner_pid=99999")
        db.commit()
    monkeypatch.setattr(governor, "_process_definitely_exited", lambda pid: pid == 99999)
    second = ledger.claim(record())
    assert second["action"] == "run"
    ledger.transition(second, "preparing", "provider_pending")
    with ledger._db() as db:
        db.execute("UPDATE a3_attempts SET owner_pid=99999")
        db.commit()
    assert ledger.claim(record())["action"] == "review"


def test_profile_resolution_requires_unique_explicit_active_market():
    profiles = [
        {"id": "recChicago12345", "fields": {"Active": True, "Market_Name": "Chicago"}},
        {"id": "recMiami1234567", "fields": {"Active": True, "Market_Name": "Miami"}},
    ]
    assert resolve_profile("Geneva Illinois 02.JPG", profiles) == profiles[0]
    assert resolve_profile("Miami beach.jpg", profiles) == profiles[1]
    assert resolve_profile("Chicago to Miami.jpg", profiles) is None
    assert resolve_profile("IMG_0123.jpg", profiles) is None
    assert resolve_profile("A photo in Chicago.jpg", profiles) is None
    assert resolve_profile("Chicago.jpg", profiles + [dict(profiles[0], id="recChicagoOther")]) is None


def test_automatic_intake_never_assigns_screening_holds_or_unknown_provenance():
    asset = record()
    asset["fields"]["Content_Profile"] = []
    assert eligible(asset)
    for key, value in [("Do_Not_Use", True), ("Potential_Match_Notes", "REVIEW"),
                       ("Intake_Batch_ID", ""), ("Classification_Execution_State", "review")]:
        altered = {"id": asset["id"], "fields": dict(asset["fields"], **{key: value})}
        assert not eligible(altered)


def test_legacy_processing_without_receipt_is_permanently_fenced():
    asset = record()
    asset["fields"]["Classification_Status"] = "Processing"
    assert ledger.claim(asset)["action"] == "review"
    asset["fields"]["Classification_Status"] = "Classification Error"
    assert ledger.claim(asset)["action"] == "review"


def test_canonical_review_without_local_receipt_never_runs_provider():
    asset = record()
    asset["fields"]["Classification_Status"] = "Classification Error"
    asset["fields"]["Classification_Execution_State"] = "review"
    assert ledger.claim(asset)["action"] == "review"
    asset["fields"]["Classification_Status"] = "Needs Classification"
    assert ledger.claim(asset)["action"] == "review"



def test_legacy_drifter_exact_identity_and_holds():
    from a3.intake_profile import legacy_drifter_eligible
    asset = {"id": "rec4gmOPkgjFjl0wp", "fields": {
        "Asset Name": "The-Drifter-Speakeasy-1.mov",
        "Google Drive File ID": "1ZrGYHmMjvs_A1TCoHif46Gqu77aAMk8U",
        "Active": True, "Do_Not_Use": False, "Media_Class": "Video",
        "Asset_Role": "Raw Footage", "Rights_Status": "Owned",
        "Asset_Status": "Available", "Classification_Status": "Needs Classification",
    }}
    assert legacy_drifter_eligible(asset)
    assert eligible(asset)
    assert not eligible(dict(asset, id="recOtherUnknown"))
    for key, value in [("Google Drive File ID", "changed"), ("Do_Not_Use", True),
                       ("Rights_Status", "Unknown"), ("Potential_Match_Notes", "REVIEW"),
                       ("Classification_Execution_State", "review"),
                       ("Content_Profile", ["recOtherProfile"])]:
        assert not eligible(dict(asset, fields=dict(asset["fields"], **{key: value})))

def historical_record(reason="legacy_attempt_outcome_unverified"):
    asset = record()
    asset["fields"].update({
        "Classification_Status": "Classification Error",
        "Classification_Execution_State": "review",
        "Classification_Reconciliation_Audit": {"reason": reason},
        "Rights_Status": "Owned",
        "Content_Profile": [],
        "AI_Tags": "old tags",
    })
    return asset


def test_historical_fresh_policy_is_one_shot_and_never_policy_bypass():
    from a3 import fresh_recovery as fresh
    asset = historical_record()
    assert fresh.eligible(asset)
    assert not fresh.eligible(historical_record("provider_policy_rejection"))
    assert ledger.claim(historical_record("provider_policy_rejection"), fresh_recovery=True)["action"] == "review"
    first = ledger.claim(asset, fresh_recovery=True)
    assert first["action"] == "run"
    with ledger.bind(first):
        assert ledger.claim(asset, fresh_recovery=True)["action"] == "busy"
        ledger.before_provider()
    assert ledger.claim(asset, fresh_recovery=True)["action"] == "review"
    asset["fields"].update({"Classification_Recovery_Attempt": fresh.MARKER,
                            "Classification_Status": "Processing",
                            "Classification_Execution_State": "active"})
    assert not fresh.eligible(asset)
    assert fresh.in_progress(asset)
    assert ledger.claim(asset)["action"] == "review"


def test_historical_new_receipt_replays_without_new_paid_attempt():
    from a3 import fresh_recovery as fresh
    asset = historical_record("canonical_commit_unverified")
    first = ledger.claim(asset, fresh_recovery=True)
    with ledger.bind(first):
        ledger.before_provider()
        ledger.persist_receipt({"Classification_Status": "Classified", "AI_Tags": "new"})
    asset["fields"].update({"Classification_Recovery_Attempt": fresh.MARKER,
                            "Classification_Status": "Processing",
                            "Classification_Execution_State": "active"})
    assert ledger.claim(asset)["action"] == "replay"


def test_fresh_recovery_replaces_ai_only_and_requires_visual_evidence():
    from a3 import fresh_recovery as fresh
    asset = historical_record()
    assert "AI_Tags" not in fresh.prompt_record(asset)["fields"]
    assert fresh.prompt_record(asset)["fields"]["Google Drive File ID"] == "master123"
    for key, value in (("Do_Not_Use", True), ("Rights_Status", "Unknown"),
                       ("Classification_Recovery_Attempt", fresh.MARKER),
                       ("Potential_Match_Notes", "QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW")):
        altered = dict(asset, fields=dict(asset["fields"], **{key: value}))
        assert not fresh.eligible(altered)
    result = {"Classification_Status": "Classified", "Frame_Images_Used": True,
              "AI_Tags": "new", "Search_Keywords": "new", "Asset_Description": "verified",
              "Content_Profile": ["recWrong"], "Raw_Source_Eligibility": "Eligible",
              "Do_Not_Use": False, "Manual_Classification_JSON": "overwrite attempt"}
    patched = fresh.replacement_fields(result)
    assert patched["AI_Tags"] == "new"
    assert patched["Topic"] is None
    assert not set(patched) & {"Content_Profile", "Raw_Source_Eligibility", "Do_Not_Use", "Manual_Classification_JSON"}
    with pytest.raises(RuntimeError):
        fresh.replacement_fields(dict(result, Frame_Images_Used=False))


def test_fresh_visual_classification_unassigned_asset_uses_real_processor(monkeypatch):
    from copy import deepcopy
    from a3 import processor, fresh_recovery as fresh
    asset = historical_record()
    original = deepcopy(asset)
    client = MagicMock()
    client.get_record.side_effect = lambda *args: deepcopy(asset)
    def update(table, rid, fields, **kwargs):
        assert rid == asset["id"]
        asset["fields"].update(fields)
        return deepcopy(asset)
    client.update_record.side_effect = update
    monkeypatch.setattr(processor, "image_metadata", lambda record, **kwargs: {})
    monkeypatch.setattr(processor, "classification_image_url", lambda record: "data:image/jpeg;base64,dGVzdA==")
    monkeypatch.setattr(governor, "recovery_read_only_active", lambda: False)
    provider = MagicMock(return_value={"parsed": {
        "AI_Tags": ["new visual tags"], "Search_Keywords": ["new visual keywords"],
        "Asset_Description": "New visual description", "Topic": "New topic",
    }})
    monkeypatch.setattr(processor, "_provider_classify_asset", provider)
    outcome = processor._classify_one(client, asset)
    assert outcome["status"] == "classified"
    assert provider.call_count == 1
    assert asset["fields"]["Classification_Execution_State"] == "completed"
    assert asset["fields"]["Classification_Recovery_Attempt"] == fresh.MARKER
    assert "new visual tags" in asset["fields"]["AI_Tags"]
    assert "old tags" not in asset["fields"]["AI_Tags"]
    for key in ("Content_Profile", "Google Drive File ID", "Rights_Status", "Do_Not_Use"):
        assert asset["fields"][key] == original["fields"][key]
    processor._classify_one(client, asset)
    assert provider.call_count == 1


def test_exact_video_repair_archives_v1_and_does_not_retry_v2():
    from a3 import fresh_recovery as fresh
    asset = historical_record()
    rid, drive_id = next(iter(fresh.VIDEO_REPAIR_SOURCES.items()))
    asset["id"] = rid
    asset["fields"].update({"Google Drive File ID": drive_id, "MIME_Type": "video/mp4", "Media_Class": "Video"})
    first = ledger.claim(asset, fresh_recovery=True)
    with ledger.bind(first):
        ledger.transition(first, "preparing", "review")
    asset["fields"]["Classification_Recovery_Attempt"] = fresh.MARKER
    assert fresh.retry_eligible(asset)
    repair = ledger.claim(asset, fresh_recovery=True)
    assert repair["action"] == "run"
    with ledger.bind(repair):
        assert ledger.claim(asset, fresh_recovery=True)["action"] == "busy"
        ledger.before_provider()
        ledger.transition(repair, "provider_pending", "review")
    assert ledger.claim(asset, fresh_recovery=True)["action"] == "review"
    asset["fields"]["Classification_Recovery_Attempt"] = fresh.VIDEO_REPAIR_MARKER
    assert not fresh.eligible(asset)
    with ledger._db() as db:
        assert db.execute("SELECT count(*) FROM a3_video_repair_archive").fetchone()[0] == 1


def test_video_repair_does_not_accept_changed_source_or_policy():
    from a3 import fresh_recovery as fresh
    asset = historical_record()
    rid, source = next(iter(fresh.VIDEO_REPAIR_SOURCES.items()))
    asset["id"] = rid
    asset["fields"].update({"Google Drive File ID": source, "MIME_Type": "video/mp4",
                            "Classification_Recovery_Attempt": fresh.MARKER})
    assert fresh.retry_eligible(asset)
    assert not fresh.retry_eligible(dict(asset, fields=dict(asset["fields"], **{"Google Drive File ID": "changed"})))
    asset["fields"]["Classification_Reconciliation_Audit"] = {"reason": "provider_policy_rejection"}
    assert not fresh.eligible(asset)


def test_fresh_video_uses_local_frames_not_public_extractor(monkeypatch):
    from copy import deepcopy
    from a3 import processor, fresh_recovery as fresh
    asset = historical_record()
    asset["fields"].update({"MIME_Type": "video/mp4", "Media_Class": "Video"})
    client = MagicMock()
    client.get_record.side_effect = lambda *args: deepcopy(asset)
    def update(table, rid, fields, **kwargs):
        asset["fields"].update(fields)
        return deepcopy(asset)
    client.update_record.side_effect = update
    frame = "data:image/jpeg;base64,dGVzdA=="
    monkeypatch.setattr(processor, "extract_authenticated_frames", lambda record: {"frames": [frame], "frames_analyzed_count": 1, "unique_frames": [frame]})
    remote = MagicMock(side_effect=AssertionError("public extractor must not be called"))
    monkeypatch.setattr(processor, "extract_frames", remote)
    monkeypatch.setattr(governor, "recovery_read_only_active", lambda: False)
    provider = MagicMock(return_value={"parsed": {"AI_Tags": ["new"], "Search_Keywords": ["new"], "Asset_Description": "New visual description"}})
    monkeypatch.setattr(processor, "_provider_classify_asset", provider)
    assert processor._classify_one(client, asset)["status"] == "classified"
    assert provider.call_count == 1 and remote.call_count == 0
    assert frame not in provider.call_args.args[0]
    assert provider.call_args.kwargs["image_urls"] == [frame]
    assert asset["fields"]["Frames_Analyzed_Count"] == 1


def test_embedded_nul_metadata_is_clean_before_merge_and_receipt_commit():
    from a3.metadata_merge import merge_photo_metadata_fields, sanitize_classification_fields
    merged = merge_photo_metadata_fields(
        {"AI_Tags": "Chicago", "Search_Keywords": "Chicago", "Asset_Description": "Skyline"},
        {"keywords": ["C\x00h\x00i\x00c\x00a\x00g\x00o", "River"], "description": "C\x00ity", "sources": ["X\x00P"]},
        "Chicago.jpg",
    )
    assert "\x00" not in repr(merged)
    assert merged["AI_Tags"].lower().count("chicago") == 1
    assert "City" in merged["Asset_Description"]
    receipt = {"AI_Tags": "C\x00ity", "Frame_Images_Used": True, "nested": ["A\x00B", 1]}
    assert sanitize_classification_fields(receipt) == {"AI_Tags": "City", "Frame_Images_Used": True, "nested": ["AB", 1]}
    assert "\x00" in receipt["AI_Tags"]


def test_normal_video_inline_samples_use_existing_receipt_and_one_provider_call(monkeypatch):
    from copy import deepcopy
    from a3 import processor
    asset = record("Fixture video.mp4")
    asset["fields"].update({"MIME_Type": "video/mp4", "Media_Class": "Video", "Asset_Role": "Raw Footage"})
    client = MagicMock()
    client.get_record.side_effect = lambda *args: deepcopy(asset)
    def update(table, rid, fields, **kwargs):
        assert rid == asset["id"]
        asset["fields"].update(fields)
        return deepcopy(asset)
    client.update_record.side_effect = update
    frame = "data:image/jpeg;base64,dGVzdA=="
    extract = MagicMock(return_value={"frames": [frame], "frames_analyzed_count": 1, "unique_frames": [frame]})
    monkeypatch.setattr(processor, "extract_frames", extract)
    provider = MagicMock(return_value={"parsed": {"AI_Tags": ["video"], "Search_Keywords": ["video"], "Asset_Description": "Visual description"}})
    monkeypatch.setattr(processor, "_provider_classify_asset", provider)
    assert processor._classify_one(client, asset)["status"] == "classified"
    assert provider.call_count == extract.call_count == 1
    assert frame not in provider.call_args.args[0]
    assert provider.call_args.kwargs["image_urls"] == [frame]
    assert asset["fields"]["Classification_Execution_State"] == "completed"
    assert asset["fields"]["Frames_Analyzed_Count"] == 1
    assert asset["fields"]["Google Drive File ID"] == "master123"
    assert processor._classify_one(client, asset)["status"] == "already_classified"
    assert provider.call_count == extract.call_count == 1


def test_inline_frame_provenance_records_hashes_not_frame_bytes():
    import base64
    import hashlib
    from a3.frames import inline_frame_provenance
    from supabase_pipeline import _media_row
    jpeg = b"\xff\xd8fixture\xff\xd9"
    uri = "data:image/jpeg;base64," + base64.b64encode(jpeg).decode("ascii")
    payload = {"frame_delivery": "inline", "frame_timestamps_seconds": [1.5],
               "frame_selection_mode_used": "hybrid", "max_width": 1280}
    evidence = inline_frame_provenance(record(), payload, [uri])
    assert evidence["source_drive_file_id"] == "master123"
    assert evidence["frame_sha256"] == [hashlib.sha256(jpeg).hexdigest()]
    assert evidence["frame_timestamps_seconds"] == [1.5]
    assert uri not in repr(evidence)
    assert _media_row({"fields": {"A3_Frame_Provenance": evidence}})["metadata"]["a3_frame_provenance_v1"] == evidence
    assert inline_frame_provenance(record(), dict(payload, frame_delivery="url"), [uri]) is None
    assert inline_frame_provenance(record(), dict(payload, frame_timestamps_seconds=[float("nan")]), [uri]) is None
    assert inline_frame_provenance(record(), payload, ["data:image/jpeg;base64,broken"]) is None
