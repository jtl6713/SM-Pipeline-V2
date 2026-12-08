"""Hermetic tests for the QA evidence transport readiness probe."""
import contextlib
import io
import json
import unittest
import urllib.error
from scripts.studio_qa_agent import wait_for_transport

class Response(io.BytesIO):
    def __init__(self, payload, marker="v2"):
        super().__init__(json.dumps(payload).encode())
        self.headers = {"X-Studio-QA-Transport": marker}

class Opener:
    def __init__(self, *results):
        self.results = iter(results)
        self.calls = []
    def open(self, url, timeout):
        self.calls.append((url, timeout))
        item = next(self.results)
        if isinstance(item, Exception):
            raise item
        return item

class TransportTests(unittest.TestCase):
    def test_transient_failure_then_verified(self):
        url = "https://example.invalid/secret"
        opener = Opener(urllib.error.HTTPError(url, 404, "secret error", {}, None),
                        Response({"ok": True}, "old"), Response({"ok": True}))
        out, sleeps = io.StringIO(), []
        with contextlib.redirect_stdout(out):
            wait_for_transport(opener, url, attempts=3, sleep=sleeps.append)
        self.assertEqual(len(opener.calls), 3)
        self.assertEqual(sleeps, [3, 3])
        self.assertIn("HTTP_404", out.getvalue())
        self.assertIn("missing_transport_marker", out.getvalue())
        self.assertNotIn("secret", out.getvalue())

    def test_fail_closed_and_redacted(self):
        opener = Opener(urllib.error.URLError("private url"),
                        Response({"ok": False, "detail": "private payload"}))
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            with self.assertRaisesRegex(RuntimeError, "invalid_health_payload"):
                wait_for_transport(opener, "https://example.invalid/secret",
                                   attempts=2, sleep=lambda _: None)
        self.assertIn("network_error", out.getvalue())
        self.assertNotIn("private", out.getvalue())
        self.assertNotIn("secret", out.getvalue())

if __name__ == "__main__":
    unittest.main()
