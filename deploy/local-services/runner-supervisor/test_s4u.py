"""Hosted Windows S4U test only; no production paths, credentials or ports."""
import json
import os
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_owned_job import OwnershipTests
from test_integration import IntegrationFixtures
from windows_runner import process_session

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(2)
    path = Path(sys.argv[1])
    if process_session(os.getpid()) != 0:
        sys.exit("S4U fixture did not enter Session 0")
    suite = unittest.TestSuite([
        unittest.defaultTestLoader.loadTestsFromTestCase(OwnershipTests),
        unittest.defaultTestLoader.loadTestsFromTestCase(IntegrationFixtures),
    ])
    result = unittest.TextTestRunner().run(suite)
    if not result.wasSuccessful():
        sys.exit(1)
    path.write_text(json.dumps({"ok": True, "session": 0,
                                "owned_job_fixture": True, "startup_reconciliation_fixture": True}), encoding="ascii")
