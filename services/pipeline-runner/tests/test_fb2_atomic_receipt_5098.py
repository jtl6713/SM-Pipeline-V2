import json
import unittest
from unittest.mock import MagicMock,patch
import supabase_pipeline as pipeline
from fb import fb2

RID="rec00000000000001"
CLOCK="2026-12-19T04:00:00Z"
FINGERPRINT="a"*64
PREP={"FB_Post_Fingerprint":FINGERPRINT,"Platform_Publish_Response_JSON":json.dumps({"prepared_at":CLOCK,"fingerprint":FINGERPRINT})}
ACCEPT={"Publish_Locked_At":None,"Publish_Locked_By":"","Publish_Started_At":None,
        "Platform_Post_ID":"post","Platform_Media_ID":"post","FB_Publish_Status":"Published Pending Finalize",
        "Publish_Error_Stage":"","Publish_Error_Message":"","Publish_Next_Retry_At":None,
        "Publish_Retry_Eligible":False,"Platform_Publish_Response_JSON":'{"id":"post"}'}

class AtomicFB2Test(unittest.TestCase):
    def test_sparse_exact_rpc(self):
        for op,fields,prior in (("prepare",PREP,""),("accepted",ACCEPT,FINGERPRINT)):
            with self.subTest(op=op),patch.object(pipeline,"_rest",return_value={"committed":True}) as call:
                pipeline.commit_fb2_atomic_receipt({},RID,fields,expected_lock_at=CLOCK,expected_fingerprint=prior,operation=op)
                call.assert_called_once()
                args,kwargs=call.call_args
                self.assertEqual(args[:3],({},"rpc/studio_commit_fb2_receipt_5098","POST"))
                self.assertEqual(args[3]["p_expected_fingerprint"],prior)
                self.assertNotIn("error_messages",args[3]["p_typed"])
                self.assertLess(len(json.dumps(args[3])),2048)

    def test_real_stage_prepare_before_provider_and_accept_once(self):
        for loss in (None,"prepare","accepted"):
            with self.subTest(lost=loss):
                client=MagicMock()
                client.get_record.return_value={"id":RID,"fields":{"Output_ID":1,"Image_Count":1}}
                api=MagicMock()
                api.publish_attached_media.return_value=(200,{"id":"post"})
                events=[]
                def record(rid,fields,**kwargs):
                    events.append(kwargs["operation"])
                    if kwargs["operation"]==loss:
                        raise TimeoutError("receipt unknown")
                client.commit_fb2_receipt.side_effect=record
                def provider(**kwargs):
                    events.append("provider")
                    return 200,{"id":"post"}
                api.publish_attached_media.side_effect=provider
                with patch.multiple(fb2,AirtableClient=lambda:client,fb2_eligibility_reason=lambda *a,**k:None,
                    manifest_location_mismatch=lambda _:False,iso_utc=lambda:CLOCK,PipelineSettings=lambda _: {},
                    list_ready_photos=lambda *a,**k:[{}],photo_ids=lambda _:["photo"],
                    facebook_message=lambda _:"synthetic",post_fingerprint=lambda *a:FINGERPRINT,
                    load_facebook_page_settings=lambda *a,**k:{"token":"synthetic"},resolve_publish_location=lambda *a,**k:None,
                    FacebookPhotoClient=lambda **k:api):
                    if loss:
                        with self.assertRaises(TimeoutError):
                            fb2.process_request(output_record_id=RID)
                    else:
                        self.assertTrue(fb2.process_request(output_record_id=RID)["processed"])
                self.assertEqual(events,["prepare"] if loss=="prepare" else ["prepare","provider","accepted"])
                client.update_record.assert_called_once()
                self.assertEqual(api.publish_attached_media.call_count,0 if loss=="prepare" else 1)
