import copy
import importlib.util
import json
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("continuation", Path(__file__).with_name("issue4632-little-tokyo-timing-continuation.py"))
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)


def sample():
    sources = [{"variant_id": asset, "drive_id": drive, "sha256": sha,
                "url": c.CDN + "source-" + sha + ".jpg"} for asset,drive,sha in c.SOURCE]
    clips = [{"mediaAssetRecordId": s["variant_id"], "googleDriveFileId": s["drive_id"],
              "url": s["url"], "beatSync": False, "startFrame": i*450, "durationFrames": 450}
             for i,s in enumerate(sources)]
    marker = {"state":"committed", "schema":"studio.exact-output-narration-revision.1",
              "authorization":"owner_directed_single_replacement_4632", "publishing_authorized":False,
              "output_record_id":c.RID, "parent_record_id":c.PKEY, "profile_id":c.PROFILE,
              "text":c.TEXT, "script_sha256":c.SCRIPT_SHA, "original_script_sha256":c.ORIGINAL_SCRIPT_SHA,
              "file_id":c.VOICE_FILE, "voiceover_url":c.VOICE_URL, "normalized_audio_sha256":c.VOICE_SHA,
              "voice_id":"hv8WzBOrsvuSUeIQGOCM", "sources":sources,
              "cover":{"url":c.CDN+"cover-"+c.COVER_SHA+".png", "sha256":c.COVER_SHA},
              "provider_receipt":{"provider":"elevenlabs", "requested_voice_id":"hv8WzBOrsvuSUeIQGOCM",
                  "request_id":"Cg2T1CzgEB3bEjo82i1o", "history_item_id":"0MhCaeaEgpMCqSsmyAQL"}}
    return {"id":c.OID, "airtable_record_id":c.RID, "output_number":12893, "content_item_id":c.PARENT,
            "content_profile_id":c.PROFILE, "platform":"TikTok", "studio_output_type":"Video Draft",
            "aspect_ratio":"9:16", "output_status":"In Production", "render_status":"Waiting in Render Queue",
            "do_not_publish":False, "review_status":None, "publish_status":"Not Ready",
            "auto_publish_enabled":False, "publish_retry_eligible":False,
            "output_caption":c.TEXT+"\n\n"+c.TAGS, "output_hashtags":c.OLD_TAGS,
            "thumbnail_url":c.CDN+"cover-"+c.COVER_SHA+".png", "selected_clip_count":2,
            "render_total_frames":900, "scheduled_post_date":"2026-12-15T06:01:00+00:00",
            "selected_assets":{"authority":"studio_owner_authorized_library_source_revision",
                "production_request_record_id":c.RKEY, "production_request_output_record_id":c.DEST,
                "render_prep":{"brand_text":"LA Shining", "render_clip_list_json":json.dumps(clips)}},
            "render_clip_list":clips, "error_messages":{c.MARK:marker, "Voiceover_URL":c.VOICE_URL,
                                                         "Music_URL":c.MUSIC, "unrelated":"preserved"}}


class ContinuationTest(unittest.TestCase):
    def setUp(self):
        self.skip = {"Timing_Status":"Skipped", "Timing_Error_Message":"", "Timing_Analysis_JSON":'{"skipped":"beat_sync_disabled"}'}

    def test_exact_output_and_non_destructive_delta(self):
        original = sample()
        before = copy.deepcopy(original)
        delta = c.patch_for(original, self.skip)
        self.assertEqual(original, before)
        self.assertEqual(set(delta), {"error_messages", "output_hashtags", "render_status"})
        self.assertEqual(delta["output_hashtags"], c.TAGS)
        self.assertEqual(delta["render_status"], "Ready for Render")
        self.assertEqual(delta["error_messages"][c.MARK], before["error_messages"][c.MARK])
        self.assertEqual(delta["error_messages"]["unrelated"], "preserved")
        self.assertEqual(delta["error_messages"]["Timing_Status"], "Skipped")

    def test_ready_status_also_eligible(self):
        original = sample()
        original["render_status"] = "Ready for Render"
        c.patch_for(original, self.skip)

    def test_lifecycle_identity_and_receipts_fail_closed(self):
        changes = [
            lambda x:x.update(id="wrong"),
            lambda x:x.update(output_number=12892),
            lambda x:x.update(do_not_publish=True),
            lambda x:x.update(review_status="Approved"),
            lambda x:x.update(production_approved_at="2026-01-01"),
            lambda x:x.update(remotion_job_id="existing"),
            lambda x:x.update(final_file_url="existing"),
            lambda x:x.update(scheduled_post_date="2027-01-01T00:00:00Z"),
            lambda x:x.update(output_caption="Chicago"),
            lambda x:x["error_messages"][c.MARK].update(state="reserved"),
            lambda x:x["error_messages"][c.MARK].update(normalized_audio_sha256="0"*64),
            lambda x:x["error_messages"][c.MARK]["cover"].update(url="https://example.com/"),
            lambda x:x["error_messages"][c.MARK]["provider_receipt"].update(history_item_id="wrong"),
            lambda x:x["error_messages"].update(Timing_Status="Ready"),
            lambda x:x["error_messages"].update(Platform_Post_ID="existing"),
            lambda x:x["render_clip_list"][0].update(beatSync=True),
            lambda x:x["render_clip_list"][1].update(mediaAssetRecordId="wrong"),
            lambda x:x["selected_assets"]["render_prep"].update(render_clip_list_json="[]"),
        ]
        for change in changes:
            with self.subTest(change=change):
                bad = sample()
                change(bad)
                with self.assertRaises(RuntimeError):
                    c.patch_for(bad, self.skip)

    def test_timing_semantics_are_not_guessed(self):
        wrong = dict(self.skip, Timing_Analysis_JSON='{"skipped":"different"}')
        with self.assertRaisesRegex(RuntimeError, "actual_t1_skip_changed"):
            c.patch_for(sample(), wrong)


if __name__ == "__main__":
    unittest.main()
