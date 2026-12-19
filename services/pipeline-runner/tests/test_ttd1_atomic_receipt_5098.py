import json
from unittest.mock import patch
import unittest
import supabase_pipeline as pipeline

LOCK = "2026-12-19T03:00:00Z"
RID = "rec00000000000001"
FIELDS = {
    "Publish_Locked_At": None, "Publish_Locked_By": "", "Publish_Started_At": None,
    "Music_Status": "Not Required", "Publish_Status": "Publishing", "TikTok_Draft_Type": "Photo",
    "Music_Handling_Mode": "Manual", "Publish_Error_Stage": "", "TikTok_Draft_Status": "Processing",
    "Publish_Error_Message": "", "Publish_Next_Retry_At": LOCK, "Publish_Retry_Eligible": False,
    "TikTok_Draft_Publish_ID": "new", "Operational_Email_Key": "", "Operational_Email_Sent_At": None,
    "TikTok_Draft_Email_Sent_At": None, "TikTok_Manual_Completion_Token": "",
    "TikTok_Manual_Completion_URL": "", "TikTok_Draft_Response_JSON": '{"data":{"publish_id":"new"}}',
    "TikTok_Draft_Last_Checked_At": None, "Platform_Publish_Response_JSON": '{"data":{"publish_id":"new"}}',
    "TikTok_Draft_Poll_Attempt_Count": 0,
}

class AtomicReceiptContractTest(unittest.TestCase):
    def test_receipt_is_exact_single_rpc_without_bag_read(self):
        with patch.object(pipeline, "_rest", return_value={"committed": True}) as rest:
            pipeline.commit_ttd1_atomic_receipt({}, RID, FIELDS, expected_lock_at=LOCK, expected_prior_publish_id="prior")
        rest.assert_called_once()
        args, kwargs = rest.call_args
        self.assertEqual(args[:3], ({}, "rpc/studio_commit_ttd1_receipt_5098", "POST"))
        self.assertEqual(kwargs, {"prefer": "return=representation"})
        body = args[3]
        self.assertEqual(body["p_record_id"], RID)
        self.assertEqual(body["p_expected_lock_at"], LOCK)
        self.assertEqual(body["p_expected_prior_publish_id"], "prior")
        self.assertEqual(body["p_delta"]["TikTok_Draft_Publish_ID"], "new")
        self.assertEqual(body["p_delta"]["Publish_Locked_At"], "")
        self.assertEqual(body["p_delta"]["Publish_Locked_By"], "")
        self.assertEqual(body["p_delta"]["Publish_Status"], "")
        self.assertEqual(body["p_typed"]["platform_publish_response"], {"data": {"publish_id": "new"}})
        self.assertNotIn("error_messages", body["p_typed"])
        self.assertNotIn("do_not_publish", body["p_typed"])
        self.assertLess(len(json.dumps(body)), 2048)

    def test_unconfirmed_ack_never_falls_back(self):
        for receipt in (None, [], {}, {"committed": False}, {"committed": True, "extra": 1}):
            with self.subTest(receipt=receipt), patch.object(pipeline, "_rest", return_value=receipt) as rest:
                with self.assertRaisesRegex(RuntimeError, "not confirmed"):
                    pipeline.commit_ttd1_atomic_receipt({}, RID, FIELDS, expected_lock_at=LOCK, expected_prior_publish_id="")
                rest.assert_called_once()

    def test_transport_exception_never_retries(self):
        with patch.object(pipeline, "_rest", side_effect=TimeoutError("lost acknowledgement")) as rest:
            with self.assertRaises(TimeoutError):
                pipeline.commit_ttd1_atomic_receipt({}, RID, FIELDS, expected_lock_at=LOCK, expected_prior_publish_id="")
        rest.assert_called_once()

    def test_missing_identity_has_zero_requests(self):
        with patch.object(pipeline, "_rest") as rest:
            with self.assertRaises(ValueError):
                pipeline.commit_ttd1_atomic_receipt({}, "not-exact", FIELDS, expected_lock_at=LOCK, expected_prior_publish_id="")
        rest.assert_not_called()

    def test_existing_sparse_merge_still_preserves_other_receipt_and_explicit_clears(self):
        with patch.object(pipeline, "_rest", return_value=[{"error_messages":{"Other_Provider_ID":"keep",
            "Publish_Locked_At":LOCK,"Publish_Status":"stale","TikTok_Draft_Publish_ID":"prior"}}]) as rest:
            body = pipeline._partial_output_bag_and_json({}, {"id":RID,"fields":FIELDS})
        rest.assert_called_once()
        self.assertEqual(body["error_messages"]["Other_Provider_ID"], "keep")
        self.assertEqual(body["error_messages"]["TikTok_Draft_Publish_ID"], "new")
        self.assertNotIn("Publish_Locked_At", body["error_messages"])
        self.assertNotIn("Publish_Status", body["error_messages"])

    def test_existing_stage_success_uses_fenced_atomic_receipt_not_second_generic_write(self):
        from unittest.mock import MagicMock
        from ttd import ttd1
        client = MagicMock()
        client.get_record.return_value = {"id": RID, "fields": {
            "Output_ID": 10, "Output_Title": "Synthetic", "TikTok_Draft_Type": "Video",
            "TikTok_Draft_Publish_ID": "",
        }}
        api = MagicMock()
        api.init_video.return_value = (200, {"data": {"publish_id": "new", "draft_type": "Video"}})
        with patch.multiple(ttd1, AirtableClient=lambda: client, PipelineSettings=lambda _: {},
             ttd1_eligibility_reason=lambda *a, **k: None, iso_utc=lambda: LOCK,
             load_tiktok_settings=lambda *a, **k: {"url": "synthetic", "secret": "synthetic"},
             TikTokDraftClient=lambda **k: api, resolve_publish_location=lambda *a, **k: None,
             is_video_route=lambda _: True, video_source_url=lambda _: "synthetic://source"):
            result = ttd1.process_request(output_record_id=RID)
        self.assertTrue(result["processed"])
        api.init_video.assert_called_once()
        client.update_record.assert_called_once()  # only initial lock write
        client.commit_ttd1_success_receipt.assert_called_once()
        args, kwargs = client.commit_ttd1_success_receipt.call_args
        self.assertEqual(args[0], RID)
        self.assertEqual(args[1]["TikTok_Draft_Publish_ID"], "new")
        self.assertEqual(kwargs, {"expected_lock_at": LOCK, "expected_prior_publish_id": ""})

    def test_stage_lost_ack_propagates_without_second_init_or_generic_receipt_patch(self):
        from unittest.mock import MagicMock
        from ttd import ttd1
        client = MagicMock()
        client.get_record.return_value = {"id": RID, "fields": {
            "Output_ID": 10, "Output_Title": "Synthetic", "TikTok_Draft_Type": "Video",
        }}
        client.commit_ttd1_success_receipt.side_effect = TimeoutError("receipt ack unknown")
        api = MagicMock()
        api.init_video.return_value = (200, {"data": {"publish_id": "new"}})
        with patch.multiple(ttd1, AirtableClient=lambda: client, PipelineSettings=lambda _: {},
             ttd1_eligibility_reason=lambda *a, **k: None, iso_utc=lambda: LOCK,
             load_tiktok_settings=lambda *a, **k: {"url": "synthetic", "secret": "synthetic"},
             TikTokDraftClient=lambda **k: api, resolve_publish_location=lambda *a, **k: None,
             is_video_route=lambda _: True, video_source_url=lambda _: "synthetic://source"):
            with self.assertRaises(TimeoutError):
                ttd1.process_request(output_record_id=RID)
        api.init_video.assert_called_once()
        client.update_record.assert_called_once()
        client.commit_ttd1_success_receipt.assert_called_once()
