import hashlib
import unittest

from ttd.client import PIPELINE_SECRET_SHA256, prefer_fingerprint_pipeline_secret


class PreferFingerprintPipelineSecretTests(unittest.TestCase):
    def test_prefers_candidate_when_configured_drifted(self):
        matching = "fingerprint-matching-secret-value-for-tests-xxxx"
        digest = hashlib.sha256(matching.encode("utf-8")).hexdigest()
        drifted = "drifted-tiktok-pipeline-secret-value"
        self.assertNotEqual(digest, hashlib.sha256(drifted.encode("utf-8")).hexdigest())
        got = prefer_fingerprint_pipeline_secret(
            configured=drifted,
            fingerprint_candidate=matching,
            expected_sha256=digest,
        )
        self.assertEqual(got, matching)

    def test_keeps_configured_when_it_already_matches(self):
        matching = "already-matching-secret"
        digest = hashlib.sha256(matching.encode("utf-8")).hexdigest()
        got = prefer_fingerprint_pipeline_secret(
            configured=matching,
            fingerprint_candidate="other-secret",
            expected_sha256=digest,
        )
        self.assertEqual(got, matching)

    def test_city_constant_is_stable(self):
        self.assertEqual(
            PIPELINE_SECRET_SHA256,
            "206163e803094104e8de49871a138636b2978653a9935feea94f85e2454d666e",
        )


if __name__ == "__main__":
    unittest.main()
