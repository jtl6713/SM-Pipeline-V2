import logging
import unittest
from unittest.mock import Mock,patch
from render.remotion_client import RemotionClient

class ReleaseEvidence(unittest.TestCase):
    def test_missing_token_is_reported_without_request(self):
        c=RemotionClient("https://fixture.invalid")
        with patch.object(c,"get_health",return_value={"cleanup":{"artifactLifecycleV1":True}}),patch.dict("os.environ",{"REMOTION_CLEANUP_TOKEN":""}),patch("render.remotion_client.requests.post") as post:
            with self.assertLogs("render.remotion_client",logging.INFO) as logs:
                c.cleanup_job("job-fixture",release={"fixture":True})
            post.assert_not_called()
            self.assertIn("runner_cleanup_token_missing",logs.output[0])
    def test_success_requires_exact_retained_receipt(self):
        c=RemotionClient("https://fixture.invalid")
        response=Mock(ok=True,status_code=200)
        response.json.return_value={"ok":True,"jobId":"job-fixture","retained":True,"reason":"release_recorded_artifacts_retained","removed":[]}
        with patch.object(c,"get_health",return_value={"cleanup":{"artifactLifecycleV1":True}}),patch.dict("os.environ",{"REMOTION_CLEANUP_TOKEN":"x"*32}),patch("render.remotion_client.requests.post",return_value=response) as post:
            with self.assertLogs("render.remotion_client",logging.INFO) as logs:
                c.cleanup_job("job-fixture",release={"fixture":True})
            self.assertIn("durable_release_recorded_retained",logs.output[0])
            self.assertFalse(post.call_args.kwargs["allow_redirects"])
            response.json.return_value["jobId"]="other"
            with self.assertLogs("render.remotion_client",logging.INFO) as logs:
                c.cleanup_job("job-fixture",release={"fixture":True})
            self.assertIn("release_not_verified",logs.output[0])
    def test_unreleased_never_contacts_renderer(self):
        c=RemotionClient("https://fixture.invalid")
        with patch.object(c,"get_health") as health:
            c.cleanup_job("job-fixture")
            health.assert_not_called()
