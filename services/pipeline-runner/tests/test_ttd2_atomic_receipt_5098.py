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
                client.get_ttd2_poll_record.return_value={"id":RID,"fields":{"TikTok_Draft_Publish_ID":"existing"}}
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
        client.get_ttd2_poll_record.return_value={"id":RID,"fields":{}}
        with patch.multiple(ttd2,AirtableClient=lambda:client,ttd2_eligibility_reason=lambda *a,**k:"held"):
            result=ttd2.process_request(output_record_id=RID)
        self.assertFalse(result["processed"])
        client.update_record.assert_not_called()
        client.commit_ttd2_poll_receipt.assert_not_called()


class LeanTTD2AuthorityTest(unittest.TestCase):
    def fixture(self):
        import supabase_reads as reads
        _, aliases, required = reads._ttd2_poll_projection()
        row = dict.fromkeys(required)
        row.update(airtable_record_id=RID, content_items={"airtable_record_id":"recContent000001"},
                   content_profiles={"airtable_record_id":"recProfile000001"})
        keys = {name:alias for name,alias,_ in aliases}
        row[keys["TikTok_Draft_Publish_ID"]] = "poll-id"
        row[keys["Content_Item"]] = ["legacy"]
        row[keys["Do_Not_Publish"]] = True
        row[reads._OUTPUT_FIELDS["Do_Not_Publish"]] = False
        return reads, row, keys

    def test_one_exact_get_typed_precedence_and_link_identity(self):
        from urllib.parse import parse_qs, urlsplit
        reads,row,keys = self.fixture()
        with patch.object(reads,"runner_table_read_source",return_value="supabase"), \
             patch.object(reads,"_rest",return_value=[row]) as rest:
            rec = reads.read_ttd2_poll_record({}, RID)
        rest.assert_called_once()
        args = rest.call_args.args
        self.assertEqual(args[2],"GET")
        query = parse_qs(urlsplit(args[1]).query)
        self.assertEqual(query["airtable_record_id"],["eq."+RID])
        self.assertEqual(query["limit"],["1"])
        select = query["select"][0]
        self.assertNotIn("*",select)
        self.assertNotIn(",error_messages,",select)
        self.assertIn("content_items(airtable_record_id)",select)
        self.assertEqual(rec["id"],RID)
        self.assertEqual(rec["fields"]["TikTok_Draft_Publish_ID"],"poll-id")
        self.assertIs(rec["fields"]["Do_Not_Publish"],False)
        self.assertEqual(rec["fields"]["Content_Item"],["recContent000001"])
        self.assertEqual(rec["fields"]["Content_Profile"],["recProfile000001"])
        self.assertNotIn("platform_publish_response",rec["fields"])

    def test_null_link_preserves_legacy_and_typed_blank_zero(self):
        reads,row,keys = self.fixture()
        row["content_items"] = None
        row[keys["Output_ID"]] = 7
        row[reads._OUTPUT_FIELDS["Output_ID"]] = 0
        row[keys["Publish_Status"]] = "legacy"
        row[reads._OUTPUT_FIELDS["Publish_Status"]] = ""
        with patch.object(reads,"runner_table_read_source",return_value="supabase"), \
             patch.object(reads,"_rest",return_value=[row]):
            fields = reads.read_ttd2_poll_record({},RID)["fields"]
        self.assertEqual(fields["Content_Item"],["legacy"])
        self.assertEqual(fields["Output_ID"],0)
        self.assertEqual(fields["Publish_Status"],"")

    def test_missing_alias_identity_relationship_and_transport_fail_closed(self):
        reads,row,keys = self.fixture()
        missing = dict(row)
        del missing[keys["TikTok_Draft_Publish_ID"]]
        for payload in ([missing], [dict(row,airtable_record_id="other")],
                        [dict(row,content_profiles={})], [row,row], {}, None):
            with self.subTest(payload_type=type(payload)), \
                 patch.object(reads,"runner_table_read_source",return_value="supabase"), \
                 patch.object(reads,"_rest",return_value=payload) as rest:
                with self.assertRaises(RuntimeError):
                    reads.read_ttd2_poll_record({}, RID)
                rest.assert_called_once()
        with patch.object(reads,"runner_table_read_source",return_value="supabase"), \
             patch.object(reads,"_rest",return_value=[]) as rest:
            with self.assertRaises(reads.SupabaseRecordMiss):
                reads.read_ttd2_poll_record({},RID)
            rest.assert_called_once()
        with patch.object(reads,"runner_table_read_source",return_value="supabase"), \
             patch.object(reads,"_rest",side_effect=OSError("synthetic")) as rest:
            with self.assertRaises(OSError):
                reads.read_ttd2_poll_record({},RID)
            rest.assert_called_once()
