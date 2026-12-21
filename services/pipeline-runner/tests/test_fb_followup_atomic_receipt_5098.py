import json
import unittest
from unittest.mock import MagicMock, patch
import supabase_pipeline as pipeline
from fb import fb2r, fb3

RID="rec00000000000001"
CLOCK="2026-12-19T04:00:00Z"
FIELDS={"Publish_Locked_At":None,"Publish_Locked_By":"","FB_Publish_Status":"Reconcile Pending",
        "Publish_Status":"Publishing","Publish_Next_Retry_At":CLOCK,"Publish_Retry_Eligible":True,
        "Publish_Error_Stage":"FB2R_RECONCILE","Publish_Error_Message":"retry",
        "FB_Reconcile_Response_JSON":'{"data":[]}'}

class FollowupAtomicTest(unittest.TestCase):
    def test_single_sparse_rpc_and_unknown_ack(self):
        args=dict(stage="FB2R",expected_lock_at=CLOCK,expected_post_id="",expected_fingerprint="fp",
                  expected_fb_state="Reconcile Pending",expected_publish_status="Publishing")
        for ack in ({"committed":True},None,{"committed":False}):
            with patch.object(pipeline,"_rest",return_value=ack) as rest:
                if ack=={"committed":True}:
                    pipeline.commit_fb_followup_atomic_receipt({},RID,FIELDS,**args)
                else:
                    with self.assertRaises(RuntimeError):
                        pipeline.commit_fb_followup_atomic_receipt({},RID,FIELDS,**args)
                rest.assert_called_once()
                body=rest.call_args.args[3]
                self.assertEqual(rest.call_args.args[1],"rpc/studio_commit_fb_followup_5098")
                self.assertEqual(body["p_expected_fingerprint"],"fp")
                self.assertNotIn("error_messages",body["p_typed"])
                self.assertLess(len(json.dumps(body)),2048)

    def test_fb2r_all_branches(self):
        for posts,attempt,state in (([{"id":"post","message":"caption","permalink_url":"https://example.test/p"}],0,"Published Pending Finalize"),
                                    ([{"id":"a","message":"caption"},{"id":"b","message":"caption"}],0,"Manual Fallback Required"),
                                    ([],0,"Reconcile Pending"),([],99,"Manual Fallback Required")):
            with self.subTest(state=state,attempt=attempt):
                client=MagicMock()
                client.get_record.return_value={"id":RID,"fields":{"FB_Publish_Status":"Reconcile Pending","Publish_Status":"Publishing",
                       "FB_Post_Fingerprint":"fp","FB_Reconcile_Attempt_Count":attempt}}
                graph=MagicMock()
                graph.recent_feed.return_value=(200,{"data":posts})
                with patch.multiple(fb2r,AirtableClient=lambda:client,PipelineSettings=lambda _: {},
                     fb2r_eligibility_reason=lambda *a,**k:None,iso_utc=lambda:CLOCK,facebook_message=lambda _:"caption",
                     load_facebook_page_settings=lambda *a,**k:{},FacebookPhotoClient=lambda **k:graph):
                    self.assertTrue(fb2r.process_request(output_record_id=RID)["processed"])
                client.update_record.assert_called_once()
                graph.recent_feed.assert_called_once()
                client.commit_fb_followup_receipt.assert_called_once()
                args,kwargs=client.commit_fb_followup_receipt.call_args
                self.assertEqual(args[0],RID)
                self.assertEqual(args[1]["FB_Publish_Status"],state)
                self.assertEqual(kwargs["expected_lock_at"],CLOCK)
                self.assertEqual(kwargs["expected_fingerprint"],"fp")
                self.assertEqual(kwargs["expected_post_id"],"")

    def test_fb3_finalization_retry_and_lost_ack(self):
        for response,lost in (((200,{"id":"post","permalink_url":"https://example.test/p","created_time":CLOCK}),False),
                              ((500,{"error":{"message":"unavailable"}}),False),
                              ((200,{"id":"post","permalink_url":"https://example.test/p"}),True)):
            with self.subTest(response=response,lost=lost):
                client=MagicMock()
                client.get_record.return_value={"id":RID,"fields":{"Platform_Post_ID":"post","FB_Post_Fingerprint":"fp",
                     "FB_Publish_Status":"Published Pending Finalize","Publish_Status":"Publishing"}}
                graph=MagicMock()
                graph.post_permalink.return_value=response
                if lost:
                    client.commit_fb_followup_receipt.side_effect=TimeoutError("lost ack")
                with patch.multiple(fb3,AirtableClient=lambda:client,PipelineSettings=lambda _: {},
                     fb3_eligibility_reason=lambda *a,**k:None,iso_utc=lambda:CLOCK,
                     load_facebook_page_settings=lambda *a,**k:{},FacebookPhotoClient=lambda **k:graph):
                    if lost:
                        with self.assertRaises(TimeoutError): fb3.process_request(output_record_id=RID)
                    else:
                        self.assertTrue(fb3.process_request(output_record_id=RID)["processed"])
                client.update_record.assert_called_once()
                graph.post_permalink.assert_called_once_with("post")
                client.commit_fb_followup_receipt.assert_called_once()
                self.assertEqual(client.commit_fb_followup_receipt.call_args.kwargs["expected_post_id"],"post")

    def test_ineligible_no_receipt(self):
        client=MagicMock()
        client.get_record.return_value={"id":RID,"fields":{}}
        with patch.multiple(fb2r,AirtableClient=lambda:client,fb2r_eligibility_reason=lambda *a,**k:"held"):
            self.assertFalse(fb2r.process_request(output_record_id=RID)["processed"])
        client.update_record.assert_not_called()
        client.commit_fb_followup_receipt.assert_not_called()
