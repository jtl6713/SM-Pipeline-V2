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
