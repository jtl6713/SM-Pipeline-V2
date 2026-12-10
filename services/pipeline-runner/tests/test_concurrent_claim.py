import unittest
from unittest.mock import Mock, patch
from render import concurrent_claim as c

OUTPUT = "10000000-0000-4000-8000-000000000001"
TOKEN = "30000000-0000-4000-8000-000000000001"
JOB = "job-20261209200000-12345678-1234567890abcdef1234567890abcdef"
URL = "http://127.0.0.1:3333/status/" + JOB
RENDER = "http://127.0.0.1:3333/out/managed-v1-" + JOB + "-1234567890abcdef1234567890abcdef.mp4"
BODY = {"filename": "test.mp4", "durationInFrames": 300}
CLAIM = {"claim_id": TOKEN, "output_id": OUTPUT, "group_key": None, "state": "claimed", "payload": BODY}
RESPONSE = {"jobId": JOB, "statusUrl": URL, "renderUrl": RENDER}


def row(marker=None):
    bag = {c.MARKER: marker} if marker else {}
    if marker and marker.get("state") == "attached":
        bag.update(Remotion_Status_URL=URL, Render_Server_URL=RENDER)
    return {"id": "rec00000000000001", "fields": bag, "_render_claim_output_snapshot": {
        "id": OUTPUT, "airtable_record_id": "rec00000000000001", "error_messages": bag,
        "remotion_job_id": JOB if marker and marker.get("state") == "attached" else None,
        "remotion_props": BODY}}


class ClaimTest(unittest.TestCase):
    def setUp(self):
        self.remotion = Mock()
        self.remotion.selected_photo_admission_ready.return_value = True
        self.remotion.post_selected_photo_render.return_value = RESPONSE
        self.commit = Mock(return_value=CLAIM)
        self.fresh = Mock(side_effect=[row({"claim_id":TOKEN,"state":"claimed"}),row({"claim_id":TOKEN,"state":"claimed"}),
                                     row({"claim_id":TOKEN,"state":"attached","job_id":JOB,"status_url":URL})])
        self.client = Mock()

    @patch.object(c, "trial_enabled", return_value=True)
    def test_new_claim_and_exact_attach(self, flag):
        with patch.object(c, "uuid4", return_value=TOKEN):
            result = c.launch(self.client,self.remotion,row(),BODY,commit=self.commit,fresh=self.fresh,
                              read_claim=Mock(return_value=None),group_for=Mock(return_value=None))
        self.assertTrue(result["processed"])
        self.assertEqual([x.kwargs["phase"] for x in self.commit.call_args_list], ["claim","claim","attach"])
        self.remotion.post_selected_photo_render.assert_called_once_with(BODY,TOKEN)

    @patch.object(c, "trial_enabled", return_value=True)
    def test_uncertain_claim_never_creates_replacement(self, flag):
        self.remotion.post_selected_photo_render.side_effect = TimeoutError()
        result = c.reconcile(self.client,self.remotion,row(),commit=self.commit,fresh=self.fresh,read_claim=Mock(return_value=CLAIM))
        self.assertFalse(result["processed"])
        self.assertEqual(self.commit.call_count,1)
        self.remotion.post_selected_photo_render.assert_called_once_with(BODY,TOKEN)

    @patch.object(c, "trial_enabled", return_value=True)
    def test_changed_hold_prevents_post(self, flag):
        self.commit.side_effect = RuntimeError("claim rejected")
        result = c.reconcile(self.client,self.remotion,row(),commit=self.commit,fresh=self.fresh,read_claim=Mock(return_value=CLAIM))
        self.assertFalse(result["processed"])
        self.remotion.post_selected_photo_render.assert_not_called()

    @patch.object(c, "trial_enabled", return_value=False)
    def test_disabled_no_launch(self, flag):
        self.assertFalse(c.launch(self.client,self.remotion,row(),BODY,commit=self.commit)["processed"])
        self.commit.assert_not_called()

    def test_failed_recovery_disabled_never_writes(self):
        rest = Mock()
        with patch.object(c,"trial_enabled",return_value=False):
            self.assertFalse(c.rearm_verified_failure(self.client,row(),rest=rest)["processed"])
        rest.assert_not_called()

    def test_bad_marker_is_fence(self):
        self.assertEqual(c.claim_marker({"fields":{c.MARKER:"corrupt"}}),{"state":"invalid"})

    def test_producer_claim_precedes_stale_status_and_rollback(self):
        for status in ("Ready for Render", "Waiting in Render Queue", "Rendering", "Failed"):
            for marker, expected in [
                ({"state":"claimed","claim_id":TOKEN}, "reconcile"),
                ({"state":"attached","claim_id":TOKEN,"job_id":JOB}, "harvest"),
                ({"state":"invalid"}, "fenced"),
                ({"state":"settled","claim_id":TOKEN,"job_id":JOB}, "terminal"),
            ]:
                with self.subTest(status=status, expected=expected):
                    output = row(marker)
                    output["fields"].update(Render_Status=status, Remotion_Job_ID=JOB)
                    with patch.object(c, "trial_enabled", return_value=False):
                        self.assertEqual(c.producer_claim_route(output), expected)

    def test_producer_claim_terminal_does_not_own_new_revision(self):
        output = row({"state":"settled","claim_id":TOKEN,"job_id":JOB})
        output["fields"].update(Render_Status="Ready for Render", Remotion_Job_ID="new-revision")
        self.assertIsNone(c.producer_claim_route(output))
        output["fields"].update(Render_Status="Rendered", Remotion_Job_ID=JOB)
        self.assertIsNone(c.producer_claim_route(output))
        self.assertIsNone(c.producer_claim_route(row()))

    def test_producer_claim_unknown_or_empty_marker_is_fenced(self):
        for marker in ({}, {"state":"unknown"}, {"state":"settled"}):
            output = {"id":"rec-test","fields":{c.MARKER:marker}}
            self.assertEqual(c.producer_claim_route(output), "fenced")


if __name__ == "__main__":
    unittest.main()


class ProductionReleaseFlagTests(unittest.TestCase):
    def test_exact_target_and_explicit_override(self):
        import os
        from unittest.mock import patch
        target = "https://vkwvscgisqsbuwagdvtb.supabase.co"
        with patch.dict(os.environ, {"SUPABASE_URL": target}, clear=True):
            self.assertTrue(c.trial_enabled())
        with patch.dict(os.environ, {"SUPABASE_URL": target, "STUDIO_CONCURRENT_RENDER_TRIAL": "false"}, clear=True):
            self.assertFalse(c.trial_enabled())
        with patch.dict(os.environ, {"SUPABASE_URL": "https://example.supabase.co"}, clear=True):
            self.assertFalse(c.trial_enabled())
