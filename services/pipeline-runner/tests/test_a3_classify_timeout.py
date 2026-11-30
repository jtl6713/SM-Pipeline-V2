"""A3 must fail closed well under the Asset Manager 60s Classifying SLA."""

from __future__ import annotations

import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch


ROOT = Path(__file__).resolve().parents[1]


class A3ClassifyTimeoutTests(unittest.TestCase):
    def test_openai_classify_uses_sub_minute_timeout(self):
        source = (ROOT / "a3" / "openai_classify.py").read_text(encoding="utf-8")
        self.assertIn("timeout=45", source)
        self.assertNotIn("timeout=300", source)

    def test_legacy_processing_without_profile_is_not_reset_or_retried(self):
        from a3 import processor

        asset = {"id": "recLegacy12345678", "fields": {
            "Classification_Status": "Processing",
            "Active": True, "Do_Not_Use": False,
        }}
        client = MagicMock()
        client.get_record.return_value = asset
        with patch("a3.intake_profile.assign_if_unambiguous", return_value=asset), \
             patch.object(processor, "classify_asset") as provider:
            result = processor._classify_one(client, asset)
        self.assertEqual(result["status"], "skipped_no_profile")
        client.update_record.assert_not_called()
        provider.assert_not_called()

    def test_processor_retains_safe_pre_provider_requeue_and_load_error(self):
        source = (ROOT / "a3" / "processor.py").read_text(encoding="utf-8")
        self.assertIn('Classification_Status": "Needs Classification"', source)
        self.assertIn("A3 could not load asset:", source)


if __name__ == "__main__":
    unittest.main()
