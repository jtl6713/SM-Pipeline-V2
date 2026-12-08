"""Hermetic tests for the QA evidence transport readiness probe."""
import contextlib
import io
import json
import unittest
import pathlib
import subprocess
from unittest.mock import patch
import urllib.error
import urllib.request
from scripts.studio_qa_agent import CurlOpener, wait_for_transport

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

    def test_access_denial_does_not_retry(self):
        url = "https://example.invalid/secret"
        opener = Opener(urllib.error.HTTPError(url, 403, "private", {}, None))
        sleeps = []
        with self.assertRaisesRegex(RuntimeError, "HTTP_403"):
            wait_for_transport(opener, url, attempts=20, sleep=sleeps.append)
        self.assertEqual(len(opener.calls), 1)
        self.assertEqual(sleeps, [])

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

class CurlTests(unittest.TestCase):
    def test_verified_response_and_no_secrets_in_arguments(self):
        url = "https://example.invalid/secret-nonce"
        request = urllib.request.Request(url, data=b'{"x":1}',
            headers={"X-Studio-QA-OIDC":"secret-jwt"})
        def run(args, **kwargs):
            self.assertNotIn("secret", " ".join(args))
            self.assertIn(b"secret-jwt", kwargs["input"])
            self.assertIn(b"secret-nonce", kwargs["input"])
            self.assertNotIn("--location", args)
            self.assertNotIn("--insecure", args)
            pathlib.Path(args[args.index("--output")+1]).write_bytes(b'{"ok":true}')
            pathlib.Path(args[args.index("--dump-header")+1]).write_bytes(
                b"HTTP/2 200\r\nX-Studio-QA-Transport: v2\r\n\r\n")
            return subprocess.CompletedProcess(args, 0, b"200", b"")
        with patch("scripts.studio_qa_agent.subprocess.run", side_effect=run):
            with CurlOpener().open(request, 5) as response:
                self.assertEqual(response.headers.get("X-Studio-QA-Transport"), "v2")
                self.assertTrue(json.load(response)["ok"])

    def test_http_403_stays_rejected(self):
        def run(args, **kwargs):
            pathlib.Path(args[args.index("--output")+1]).write_bytes(b"denied")
            pathlib.Path(args[args.index("--dump-header")+1]).write_bytes(
                b"HTTP/2 403\r\n\r\n")
            return subprocess.CompletedProcess(args, 0, b"403", b"")
        with patch("scripts.studio_qa_agent.subprocess.run", side_effect=run):
            with self.assertRaises(urllib.error.HTTPError) as caught:
                CurlOpener().open("https://example.invalid/secret", 5)
            self.assertEqual(caught.exception.code, 403)
            caught.exception.close()

if __name__ == "__main__":
    unittest.main()
