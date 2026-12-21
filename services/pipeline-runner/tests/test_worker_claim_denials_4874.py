import os
import tempfile
import unittest
from unittest.mock import patch
from studio_produce import workload_governor as gov


class WorkerClaimDenials(unittest.TestCase):
    def test_denial_is_local_to_claim_and_does_not_change_capacity(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {
            "STUDIO_GOVERNOR_DB_PATH": os.path.join(tmp, "governor.db"),
            "STUDIO_WORKLOAD_GOVERNOR_ENABLED": "true",
            "PIPELINE_RUNNER_RECOVERY_READ_ONLY": "false",
            "STUDIO_MAX_PRODUCER_JOBS": "2",
        }):
            def claim(idea, token, expected):
                denial = []
                self.assertEqual(gov.claim_worker_heavy(idea, token, denial=denial), expected is None)
                self.assertEqual(denial, [] if expected is None else [expected])

            with patch.dict(os.environ, {"PIPELINE_RUNNER_RECOVERY_READ_ONLY": "true"}):
                claim("a", "one", "recovery_read_only")
            self.assertFalse(os.path.exists(gov.database_path()))
            claim("a", "one", None)
            claim("a", "two", "lease_conflict")
            claim("b", "two", "worker_capacity")
            claim("a", "one", None)
            self.assertTrue(gov.release_worker_heavy("a", "one"))
            self.assertTrue(gov.claim_worker_heavy("b", "two"))
