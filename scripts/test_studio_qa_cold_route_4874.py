import unittest
from email.message import Message
from urllib.error import HTTPError
from urllib.request import Request
from scripts.studio_qa_agent import is_unverified_get_404

class ColdTransportTests(unittest.TestCase):
    def test_only_unverified_get_404_is_retryable(self):
        for method in ("GET", "POST"):
            for status in (403, 404, 500):
                for marker in (None, "v2"):
                    with self.subTest(method=method,status=status,marker=marker):
                        headers=Message()
                        if marker: headers["X-Studio-QA-Transport"]=marker
                        req=Request("https://example.invalid/qa",method=method)
                        err=HTTPError(req.full_url,status,"fixture",headers,None)
                        self.assertEqual(is_unverified_get_404(err,req),method=="GET" and status==404 and marker is None)

if __name__ == "__main__":
    unittest.main()
