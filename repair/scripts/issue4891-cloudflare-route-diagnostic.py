"""Read-only exact Cloudflare API route diagnosis for #4891. Never log secrets or response bodies."""
import json
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path

API = "https://api.cloudflare.com/client/v4"

def summarize(label, status, data):
    # Deliberately retain only integer error codes, not provider messages or results.
    data = data if isinstance(data, dict) else {}
    errors = data.get("errors")
    errors = errors if isinstance(errors, list) else []
    codes = sorted({e["code"] for e in errors if isinstance(e, dict)
                    and type(e.get("code")) is int and 0 <= e["code"] <= 99999999})
    return {"route": label, "http": status, "success": data.get("success") is True,
            "error_codes": codes[:10]}

def probe(label, url, token, *, http1=False):
    # Same GET/headers and curl transport as protected cutover. No redirects,
    # retries, PUT, or response bodies written to disk.
    args = ["curl", "-sS", "--max-time", "25", "--max-filesize", "4000000",
            "-w", "\n%{http_code}", "-X", "GET",
            "-H", "Accept: application/json", "-H", "Cache-Control: no-cache",
            "-H", "Authorization: Bearer " + token]
    if http1:
        args.append("--http1.1")
    args.append(url)
    try:
        proc = subprocess.run(args, capture_output=True, timeout=30)
        raw, sep, status = proc.stdout.rpartition(b"\n")
        if proc.returncode or not sep or not re.fullmatch(rb"[0-9]{3}", status):
            receipt = summarize(label, 0, {})
        else:
            try:
                data = json.loads(raw)
            except ValueError:
                data = {}
            receipt = summarize(label, int(status), data)
    except (OSError, subprocess.TimeoutExpired):
        receipt = summarize(label, 0, {})
    print("CF4891=" + json.dumps(receipt, sort_keys=True), flush=True)
    return receipt

def main():
    if (os.environ.get("GITHUB_REPOSITORY") != "jtl6713/SM-Pipeline-V2"
            or os.environ.get("GITHUB_EVENT_NAME") != "workflow_dispatch"
            or os.environ.get("GITHUB_REF") != "refs/heads/main"):
        raise SystemExit("verified main dispatch required")
    mapping = json.loads(Path("deploy/cloud-vm/hostname-map.json").read_text())
    account = os.environ["CLOUDFLARE_ACCOUNT_ID"]
    token = os.environ["CLOUDFLARE_API_TOKEN"]
    if account != mapping["account_id"] or not re.fullmatch(r"[a-f0-9]{32}", account):
        raise SystemExit("account mapping mismatch")
    tunnel = mapping["tunnel_id"]
    if not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}", tunnel):
        raise SystemExit("tunnel mapping mismatch")
    if not token or token != token.strip() or any(c in token for c in "\r\n"):
        raise SystemExit("token environment is missing or malformed (no secret logged)")
    base = API + "/accounts/" + account
    tunnel_url = base + "/cfd_tunnel/" + tunnel
    config = probe("tunnel_config", tunnel_url + "/configurations", token)
    probe("worker_settings", base + "/workers/scripts/chicagoshining-r2-upload/settings", token)
    if not config["success"] or config["http"] != 200:
        probe("tunnel_detail", tunnel_url, token)
        probe("tunnel_config_http1", tunnel_url + "/configurations", token, http1=True)
    # If a separately authorized token is present, prove that route independently.
    # Never use it for Worker administration or silently fall back to it.
    dedicated = os.environ.get("CLOUDFLARE_TUNNEL_API_TOKEN", "")
    if dedicated:
        if dedicated != dedicated.strip() or any(c in dedicated for c in "\r\n"):
            raise SystemExit("dedicated token environment is malformed (no secret logged)")
        probe("dedicated_tunnel_config", tunnel_url + "/configurations", dedicated)
    # Completion means only the diagnosis ran. It never authorizes a deployment.

class SummaryTests(unittest.TestCase):
    def test_redacts_arbitrary_messages_and_results(self):
        value = summarize("tunnel_config", 401, {"success": False, "errors": [
            {"code": 10000, "message": "PRIVATE"}, {"code": "SECRET"}, {"code": True},
            {"code": 10000}], "result": {"secret": "DO_NOT_LOG"}})
        self.assertEqual(value, {"route": "tunnel_config", "http": 401,
                                "success": False, "error_codes": [10000]})

    def test_non_json_and_success_contract(self):
        self.assertEqual(summarize("route", 0, None)["error_codes"], [])
        self.assertFalse(summarize("route", 200, {"success": "true"})["success"])
        self.assertTrue(summarize("route", 200, {"success": True})["success"])

if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        unittest.main(argv=[sys.argv[0]])
    elif not sys.argv[1:]:
        main()
    else:
        raise SystemExit("unsupported argument")
