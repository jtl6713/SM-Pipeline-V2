import json
import unittest
from unittest.mock import MagicMock, patch
import supabase_pipeline as pipeline
from ttd import ttd2

RID="rec00000000000001"
CLOCK="2026-12-19T03:00:00Z"
FIELDS={"Publish_Locked_At":None,"Publish_Locked_By":"","Publish_Started_At":None,
        "Publish_Status":"Publishing","TikTok_Draft_Status":"Processing",
        "Publish_Next_Retry_At":CLOCK,"Publish_Retry_Eligible":True,
        "TikTok_Draft_Response_JSON":'{"data":{"status":"PROCESSING_DOWNLOAD"}}',
        "TikTok_Draft_Poll_Attempt_Count":1}

class AtomicTTD2Test(unittest.TestCase):
    def test_exact_sparse_payload(self):
        with patch.object(pipeline,"_rest",return_value={"committed":True}) as rest:
            pipeline.commit_ttd2_atomic_receipt({},RID,FIELDS,expected_lock_at=CLOCK,expected_publish_id="existing")
        rest.assert_called_once()
        args,kwargs=rest.call_args
        self.assertEqual(args[:3],({},"rpc/studio_commit_ttd2_receipt_5098","POST"))
        body=args[3]
        self.assertEqual(body["p_expected_publish_id"],"existing")
        self.assertEqual(body["p_expected_lock_at"],CLOCK)
        self.assertEqual(body["p_delta"]["Publish_Locked_By"],"")
        self.assertNotIn("error_messages",body["p_typed"])
        self.assertNotIn("platform_publish_response",body["p_typed"])
        self.assertLess(len(json.dumps(body)),2048)

    def test_bad_ack_and_missing_identity_no_fallback(self):
        for ack in (None,{},[],{"committed":False}):
            with patch.object(pipeline,"_rest",return_value=ack) as rest:
                with self.assertRaises(RuntimeError):
                    pipeline.commit_ttd2_atomic_receipt({},RID,FIELDS,expected_lock_at=CLOCK,expected_publish_id="existing")
                rest.assert_called_once()
        with patch.object(pipeline,"_rest") as rest:
            with self.assertRaises(ValueError):
                pipeline.commit_ttd2_atomic_receipt({},RID,FIELDS,expected_lock_at=CLOCK,expected_publish_id="")
            rest.assert_not_called()

    def test_stage_processing_inbox_complete_failed_and_photo_reinit(self):
        for status,recovery in (("PROCESSING_DOWNLOAD",None),("SEND_TO_USER_INBOX",None),
                                ("PUBLISH_COMPLETE",None),("FAILED",None),("FAILED","reinit"),
                                ("PROCESSING_DOWNLOAD","slow_poll"),("PROCESSING_DOWNLOAD","provider_hold")):
            with self.subTest(status=status,recovery=recovery):
                client=MagicMock()
                client._settings={"pipeline_runner_shared_secret":"synthetic"}
                client.get_record.return_value={"id":RID,"fields":{"TikTok_Draft_Publish_ID":"existing"}}
                api=MagicMock()
                api.draft_status.return_value=(200,{"data":{"status":status}})
                with patch.multiple(ttd2,AirtableClient=lambda:client,PipelineSettings=lambda _: {},
                    ttd2_eligibility_reason=lambda *a,**k:None,iso_utc=lambda:CLOCK,
                    load_tiktok_settings=lambda *a,**k:{"url":"synthetic","secret":"synthetic"},
                    TikTokDraftClient=lambda **k:api,is_video_route=lambda _:False,
                    photo_delivery_recovery=lambda **k:recovery,
                    completion_url=lambda *a:"synthetic",stable_completion_token=lambda *a,**k:"token"):
                    result=ttd2.process_request(output_record_id=RID)
                self.assertTrue(result["processed"])
                api.draft_status.assert_called_once_with("existing")
                client.update_record.assert_called_once()
                client.commit_ttd2_poll_receipt.assert_called_once()
                args,kwargs=client.commit_ttd2_poll_receipt.call_args
                self.assertEqual(args[0],RID)
                self.assertEqual(kwargs,{"expected_lock_at":CLOCK,"expected_publish_id":"existing"})
                self.assertEqual(args[1]["Publish_Locked_By"],"")
                if recovery=="reinit":
                    self.assertEqual(args[1]["TikTok_Draft_Publish_ID"],"")
                else:
                    self.assertNotIn("TikTok_Draft_Publish_ID",args[1])

    def test_ineligible_no_write(self):
        client=MagicMock()
        client.get_record.return_value={"id":RID,"fields":{}}
        with patch.multiple(ttd2,AirtableClient=lambda:client,ttd2_eligibility_reason=lambda *a,**k:"held"):
            result=ttd2.process_request(output_record_id=RID)
        self.assertFalse(result["processed"])
        client.update_record.assert_not_called()
        client.commit_ttd2_poll_receipt.assert_not_called()
