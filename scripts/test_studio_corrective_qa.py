import unittest
from copy import deepcopy
try:
    from .studio_corrective_qa import validate_media_manifest, safe_failure_detail
except ImportError:
    from studio_corrective_qa import validate_media_manifest, safe_failure_detail

class ManifestTests(unittest.TestCase):
    def test_baseline_and_current_revision(self):
        b={"request_id":"baseline","media":[{"record_id":"recXlCf1u9NOY5TRK","job_id":"job-20261122034621-5ec6d85a","revision_id":None}]}
        self.assertEqual(validate_media_manifest(b),b)
        bad=deepcopy(b);bad["media"][0]["job_id"]="job-20261122034621-aaaaaaaa"
        with self.assertRaises(ValueError):validate_media_manifest(bad)
        bad["media"][0]["revision_id"]="25930000-0000-4000-8000-000000000001"
        self.assertEqual(validate_media_manifest(bad),bad)
    def test_creative_observation_needs_separate_actual_review(self):
        x={"record_id":"recXlCf1u9NOY5TRK","job_id":"job-20261122034621-5ec6d85a",
           "revision_id":"25930000-0000-4000-8000-000000000001","sha256":"a"*64,"technical_run_id":"123",
           "assessment_method":"reviewed_actual_audio_visual_inspection","audio_verified":True,"visual_verified":True,
           "source_order_verified":True,"watermark_verified":True,"audio_notes":"Actual listening review example fixture.","visual_notes":"Actual frame inspection example fixture.",
           "evidence_reference":"https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/123"}
        b={"request_id":"review","creative_reviews":[x]}
        self.assertEqual(validate_media_manifest(b),b)
        for patch in [{"audio_notes":""},{"watermark_verified":False},{"evidence_reference":"https://other.example"},{"assessment_method":"automatic"}]:
            bad=deepcopy(b);bad["creative_reviews"][0].update(patch)
            with self.assertRaises(ValueError):validate_media_manifest(bad)

class FailureDiagnosticsTests(unittest.TestCase):
    def test_known_protocol_failures_are_bounded(self):
        self.assertEqual(safe_failure_detail(RuntimeError("QA endpoint rejected request: HTTP 403 (transport=verified) (signature)")), "http_403_verified_signature")
        self.assertEqual(safe_failure_detail(RuntimeError("QA endpoint rejected request: HTTP 409 (transport=verified)")), "http_409_verified")
        self.assertEqual(safe_failure_detail(RuntimeError("Independent media length conflict")), "preview_length_mismatch")
        self.assertEqual(safe_failure_detail(RuntimeError("Independent media preview HTTP 502 qa_preview_length_invalid")), "preview_http_502_qa_preview_length_invalid")
        self.assertEqual(safe_failure_detail(RuntimeError("Independent media preview HTTP 409 exact_preview_bytes_unavailable")), "preview_http_409_exact_preview_bytes_unavailable")
        self.assertEqual(safe_failure_detail(RuntimeError("Independent media preview HTTP 502 private-token")), "unclassified")
    def test_unknown_data_is_never_disclosed(self):
        for msg in ("secret-token https://private.example/asset", "QA endpoint rejected request: HTTP 403 (transport=verified) (secret-token)", "QA response unverified secret-token"):
            self.assertEqual(safe_failure_detail(RuntimeError(msg)), "unclassified")

if __name__=="__main__":unittest.main()
