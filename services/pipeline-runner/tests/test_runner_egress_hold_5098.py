"""#5098: fail-closed hold preservation and bounded local egress attribution."""
import json
import os
from types import SimpleNamespace
from unittest.mock import patch

import supabase_pipeline as pipeline


def _held():
    return {
        "airtable_record_id": "recSyntheticOnly",
        "do_not_publish": True,
        "auto_publish_enabled": False,
        "publish_retry_eligible": False,
        "scheduled_post_date": None,
        "studio_scheduled_at": None,
        "youtube_scheduled_publish_at": None,
        "published_at": None,
        "platform_post_url": None,
    }


def test_explicit_protective_hold_is_read_free():
    row = _held()
    with patch.object(pipeline, "_rest", side_effect=AssertionError("redundant read")):
        assert pipeline._preserve_existing_native_gallery_hold({}, row) is row


def test_every_incomplete_or_unsafe_protective_value_requires_authority():
    for key, value in _held().items():
        if key == "airtable_record_id":
            continue
        for missing in (True, False):
            row = _held()
            if missing:
                del row[key]
            else:
                row[key] = not value if isinstance(value, bool) else "nonempty"
            with patch.object(pipeline, "_rest", return_value=[{"do_not_publish": True}]) as read:
                actual = pipeline._preserve_existing_native_gallery_hold({}, row)
            read.assert_called_once_with({}, "platform_outputs?airtable_record_id=eq.recSyntheticOnly&select=do_not_publish&limit=1", "GET")
            for protected in ("do_not_publish", "auto_publish_enabled", "publish_retry_eligible", "scheduled_post_date", "studio_scheduled_at"):
                assert actual[protected] is _held()[protected]


def test_incomplete_hold_read_error_fails_closed():
    row = _held()
    del row["publish_retry_eligible"]
    for invalid in (None, {}, [{}, {}]):
        with patch.object(pipeline, "_rest", return_value=invalid):
            try:
                pipeline._preserve_existing_native_gallery_hold({}, row)
            except RuntimeError as error:
                assert str(error) == "native_gallery_hold_readback_unavailable"
            else:
                raise AssertionError("missing or ambiguous authority must fail")


def test_hold_identity_required_even_when_read_is_redundant():
    row = _held()
    del row["airtable_record_id"]
    with patch.object(pipeline, "_rest") as read:
        try:
            pipeline._preserve_existing_native_gallery_hold({}, row)
        except RuntimeError as error:
            assert str(error) == "native_gallery_hold_identity_missing"
        else:
            raise AssertionError("identity missing")
        read.assert_not_called()


def test_local_summary_counts_unsampled_bytes_and_never_logs_identifiers():
    response = SimpleNamespace(status_code=200)
    path = "platform_outputs?airtable_record_id=eq.recPrivate&select=do_not_publish&limit=1"
    with patch.dict(os.environ, {"STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED": "true"}), patch.multiple(
        pipeline, _egress_minute=-1, _egress_emitted=0, _egress_totals={}
    ), patch.object(pipeline.logger, "info") as log, patch("time.time", return_value=600) as clock, patch("random.random", return_value=.5):
        for _ in range(30):
            pipeline._sample_egress(path, "GET", response, 23, 23)
        pipeline._sample_egress("platform_outputs?airtable_record_id=eq.recPrivate&select=error_messages", "GET", SimpleNamespace(status_code=503), None, None)
        log.assert_not_called()
        clock.return_value = 660
        pipeline._sample_egress(path, "GET", response, 23, 23)
        log.assert_called_once()
        marker, raw = log.call_args.args
        assert marker.startswith("SUPABASE_EGRESS_LANE_SUMMARY_5098")
        assert "recPrivate" not in raw and "airtable_record_id" not in raw
        summary = json.loads(raw)
        assert summary["minute_start_unix"] == 600
        groups = {g["purpose"]: g for g in summary["groups"]}
        assert groups["hold_preservation"]["completed_responses"] == 30
        assert groups["hold_preservation"]["decoded_response_bytes"] == 690
        assert groups["receipt_merge_read"]["unknown_decoded_bytes"] == 1
        assert groups["receipt_merge_read"]["http_error_responses"] == 1


def test_large_samples_still_capped_but_aggregate_includes_every_response():
    with patch.dict(os.environ, {"STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED": "true"}), patch.multiple(
        pipeline, _egress_minute=-1, _egress_emitted=0, _egress_totals={}
    ), patch.object(pipeline.logger, "info") as log, patch("time.time", return_value=600) as clock:
        response = SimpleNamespace(status_code=200)
        for _ in range(45):
            pipeline._sample_egress("platform_outputs?airtable_record_id=eq.recPrivate&select=error_messages", "GET", response, 1048576, None)
        assert log.call_count == 20
        clock.return_value = 660
        with patch("random.random", return_value=.5):
            pipeline._sample_egress("platform_outputs", "GET", response, 10, None)
        assert log.call_count == 21
        group = json.loads(log.call_args.args[1])["groups"][0]
        assert group["completed_responses"] == 45
        assert group["decoded_response_bytes"] == 45 * 1048576
        assert group["large_responses"] == 45


def test_disabled_telemetry_does_not_accumulate_or_emit():
    with patch.dict(os.environ, {"STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED": "false"}), patch.multiple(
        pipeline, _egress_minute=-1, _egress_emitted=0, _egress_totals={}
    ), patch.object(pipeline.logger, "info") as log:
        pipeline._sample_egress("platform_outputs", "GET", SimpleNamespace(status_code=200), 1048576, None)
        log.assert_not_called()
        assert pipeline._egress_totals == {}


def test_idea_batch_append_one_read_fenced_and_preserves_other_fields():
    prior = {"Idea Candidates": ["recEarlier"], "Generated_Count": 1,
             "Status": "In Progress", "Other_Historical": {"keep": True}}
    revision = "2026-12-18T12:00:00+00:00"
    with patch.object(pipeline, "side_table_export_enabled", return_value=True), patch.object(
        pipeline, "_rest", side_effect=[
            [{"fields": prior, "updated_at": revision}],
            [{"airtable_record_id": "recBatch", "updated_at": "new"}],
        ],
    ) as rest:
        pipeline._append_idea_to_batch({}, "recBatch", "recNew")
    assert rest.call_count == 2
    read, write = [call.args for call in rest.call_args_list]
    assert "select=fields,updated_at" in read[1] and read[2] == "GET"
    assert write[2] == "PATCH" and "updated_at=eq." in write[1]
    assert "select=airtable_record_id,updated_at" in write[1]
    assert write[3]["fields"]["Idea Candidates"] == ["recEarlier", "recNew"]
    assert write[3]["fields"]["Other_Historical"] == {"keep": True}
    assert write[3]["generated_count"] == 2
    assert prior["Idea Candidates"] == ["recEarlier"]


def test_idea_batch_append_conflict_and_malformed_inventory_fail_closed():
    for responses, expected_calls in [
        ([None], 1), ([{"bad": True}], 1),
        ([[{"fields": {}, "updated_at": "old"}], []], 2),
    ]:
        with patch.object(pipeline, "side_table_export_enabled", return_value=True), patch.object(
            pipeline, "_rest", side_effect=responses
        ) as rest:
            try:
                pipeline._append_idea_to_batch({}, "recBatch", "recNew")
            except RuntimeError:
                pass
            else:
                raise AssertionError("ambiguous batch authority must fail")
            assert rest.call_count == expected_calls


def test_idea_batch_insert_never_overwrites_concurrent_batch():
    with patch.object(pipeline, "side_table_export_enabled", return_value=True), patch.object(
        pipeline, "_rest", side_effect=[[], None]
    ) as rest:
        pipeline._append_idea_to_batch({}, "recBatch", "recNew")
    assert rest.call_count == 2
    assert rest.call_args.args[1:3] == ("idea_batches", "POST")
    assert rest.call_args.kwargs["prefer"] == "return=minimal"


def test_idea_capture_existing_identity_reads_no_payload_and_refuses_write():
    record = {"id": "recIdea", "fields": {"Studio_Production_Mode": "automatic",
              "Studio_Production_Source": "idea"}}
    with patch.object(pipeline, "side_table_export_enabled", return_value=True), patch.object(
        pipeline, "production_mode_capture_enabled", return_value=True
    ), patch.object(pipeline, "_rest", return_value=[{"airtable_record_id": "recIdea"}]) as rest:
        try:
            pipeline.commit_idea_candidates({}, [record], creating=True)
        except RuntimeError as exc:
            assert "new Idea identity" in str(exc)
        else:
            raise AssertionError("existing identity must not be overwritten")
        assert rest.call_count == 1
        assert "select=airtable_record_id&limit=2" in rest.call_args.args[1]


def test_idea_capture_new_identity_uses_lean_verified_receipt():
    record = {"id": "recIdea", "fields": {"Studio_Production_Mode": "automatic",
              "Studio_Production_Source": "idea", "Candidate_Title": "Synthetic"}}
    receipt = {"airtable_record_id": "recIdea", "production_mode": "automatic",
               "production_source": "idea"}
    with patch.object(pipeline, "side_table_export_enabled", return_value=True), patch.object(
        pipeline, "production_mode_capture_enabled", return_value=True
    ), patch.object(pipeline, "_profile_uuid", return_value=None), patch.object(
        pipeline, "_rest", side_effect=[[], [receipt]]
    ) as rest:
        assert pipeline.commit_idea_candidates({}, [record], creating=True)["ok"]
    assert rest.call_count == 2
    assert "select=airtable_record_id&limit=2" in rest.call_args_list[0].args[1]
    assert rest.call_args.args[3][0]["payload"] == {"Candidate_Title": "Synthetic"}


def test_idea_write_lanes_are_distinguishable_without_record_ids():
    for path, expected in [
        ("idea_batches?airtable_record_id=eq.recSynthetic&select=fields,updated_at", "idea_batch_snapshot"),
        ("idea_candidates?airtable_record_id=eq.recSynthetic&select=airtable_record_id", "idea_identity_check"),
        ("idea_candidates?airtable_record_id=eq.recSynthetic&select=airtable_record_id,payload,updated_at", "idea_payload_merge_read"),
    ]:
        endpoint, _, purpose = pipeline._egress_route(path, "GET")
        assert endpoint in {"idea_batches", "idea_candidates"}
        assert purpose == expected
