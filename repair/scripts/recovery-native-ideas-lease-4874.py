#!/usr/bin/env python3
"""Protected read-only #4874 diagnosis. Read only the two fixed R2 keys."""
import json
import os
import re
import sys
import time
import unittest
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

SOURCE = "chicagoshining-studio-api"
TARGET = "studio-recovery-worker"
LEASE_KEY = "studio/state/normal-capacity-maintenance-v1/candidate-media-watch.json"
LANE_KEY = "studio/state/recovery-4874/priority-admission-v1/asset_ready_ideas.json"
LEASE_MS = 30 * 60 * 1000

def integer(value):
    return type(value) is int and value >= 0

def lease_summary(raw, now):
    if raw is None:
        return {"state": "missing"}
    if not isinstance(raw, dict) or not integer(raw.get("expires_ms")) or not (
        raw.get("owner") is None or isinstance(raw.get("owner"), str) and raw["owner"]
    ):
        raise ValueError("invalid_native_lease")
    owner = raw["owner"] is not None
    expires = raw["expires_ms"]
    if not owner and expires != 0 or owner and expires < LEASE_MS:
        raise ValueError("invalid_native_lease")
    return {"state": "active" if owner and expires > now else "expired" if owner else "released",
            "expiresAt": expires, "leaseAcquiredAt": expires - LEASE_MS if owner else None,
            "leaseAgeMs": now - (expires - LEASE_MS) if owner else None}

def lane_summary(raw):
    if not isinstance(raw, dict) or raw.get("schema") != 1 or raw.get("owner") not in ("agent", "legacy") or not integer(raw.get("epoch")) or not integer(raw.get("lastSlot")):
        raise ValueError("invalid_priority_owner")
    r = raw.get("lastReceipt")
    native = None
    if r is not None:
        n = r.get("native") or {}
        status = n.get("status")
        if status not in ("busy", "returned", "unavailable", "scope_or_health_unverified", "unverified", "not_executed"):
            status = "unknown"
        if not integer(r.get("slot")) or not integer(r.get("at")):
            raise ValueError("invalid_priority_receipt")
        native = {"status": status, "slot": r["slot"], "at": r["at"]}
        if status == "returned":
            for k in ("examined", "queued", "errors"):
                if not integer(n.get(k)):
                    raise ValueError("invalid_native_counters")
                native[k] = n[k]
    return {"owner": raw["owner"], "epoch": raw["epoch"], "inFlight": raw.get("inFlight") is not None,
            "lastSlot": raw["lastSlot"], "nativeReceipt": native}

class Test(unittest.TestCase):
    def test_lease(self):
        at = 1_797_529_200_000
        d = lease_summary({"owner": "never-log-token", "expires_ms": at + LEASE_MS}, at+10)
        self.assertEqual(d["state"], "active")
        self.assertEqual(d["leaseAcquiredAt"], at)
        self.assertNotIn("never-log-token", json.dumps(d))
        self.assertEqual(lease_summary({"owner": None, "expires_ms": 0}, at)["state"], "released")
        self.assertEqual(lease_summary({"owner": "x", "expires_ms": at + LEASE_MS}, at+LEASE_MS)["state"], "expired")
        self.assertEqual(lease_summary(None, at)["state"], "missing")
        for malformed in [{}, {"owner": "x", "expires_ms": "1"}, {"owner": "", "expires_ms": at}]:
            with self.assertRaises(ValueError):
                lease_summary(malformed, at)
    def test_lane(self):
        sample = {"schema": 1, "owner": "agent", "epoch": 2, "lastSlot": 10, "inFlight": {"token": "secret"}, "lastReceipt": {"slot": 9, "at": 12345, "native": {"status": "busy", "private": "secret"}}}
        d = lane_summary(sample)
        self.assertTrue(d["inFlight"])
        self.assertEqual(d["nativeReceipt"]["status"], "busy")
        self.assertNotIn("secret", json.dumps(d))

def main():
    marker = json.load(open("deploy/recovery-native-ideas-lease-4874.json", encoding="utf-8"))
    if os.environ.get("GITHUB_REF") != "refs/heads/main" or os.environ.get("GITHUB_EVENT_NAME") != "push":
        raise ValueError("protected_context_required")
    if marker.get("schema") != 1 or marker.get("operation") != "observe_native_ideas_lease_only":
        raise ValueError("invalid_marker")
    account = os.environ["CLOUDFLARE_ACCOUNT_ID"]
    token = os.environ["CLOUDFLARE_API_TOKEN"]
    if not re.fullmatch(r"[a-f0-9]{32}", account, re.I) or not token:
        raise ValueError("credential_unavailable")
    expected_source = marker["expected_source_version"]
    expected_target = marker["expected_worker_version"]
    if not all(re.fullmatch(r"[a-f0-9-]{36}", v) for v in (expected_source, expected_target)):
        raise ValueError("invalid_pin")
    root = "https://api.cloudflare.com/client/v4/accounts/" + account
    def get(path, missing=False):
        try:
            with urlopen(Request(root + path, headers={"Authorization": "Bearer " + token}, method="GET"), timeout=15) as resp:
                data = resp.read(65537)
                if len(data) > 65536:
                    raise ValueError("response_too_large")
                return json.loads(data)
        except HTTPError as e:
            if missing and e.code == 404:
                return None
            raise ValueError("cloudflare_read_http_" + str(e.code)) from None
    def verify_pin(script, expected):
        raw = get("/workers/scripts/" + script + "/deployments")
        deployments = raw.get("result", {}).get("deployments", [])
        versions = deployments[0].get("versions", []) if deployments else []
        if len(versions) != 1 or versions[0].get("percentage") != 100 or versions[0].get("version_id") != expected:
            raise ValueError("active_version_mismatch")
    def now_ms():
        return int(time.time() * 1000)
    verify_pin(SOURCE, expected_source)
    verify_pin(TARGET, expected_target)
    raw = get("/workers/scripts/" + SOURCE + "/versions/" + expected_source)
    bindings = raw.get("result", {}).get("resources", {}).get("bindings", [])
    matches = [b for b in bindings if b.get("name") == "STUDIO_MEDIA" and b.get("type") == "r2_bucket"]
    if len(matches) != 1 or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", matches[0].get("bucket_name", "")):
        raise ValueError("media_binding_mismatch")
    prefix = "/r2/buckets/" + matches[0]["bucket_name"] + "/objects/"
    start = now_ms()
    # Observe through the next natural fifth minute, never acquire a lease.
    next_slot = (start // 300000 + 1) * 300000
    end = next_slot + 90000
    observations = []
    while now_ms() <= end and len(observations) < 30:
        verify_pin(SOURCE, expected_source)
        verify_pin(TARGET, expected_target)
        at = now_ms()
        native = lease_summary(get(prefix + quote(LEASE_KEY, safe=""), missing=True), at)
        priority = lane_summary(get(prefix + quote(LANE_KEY, safe="")))
        row = {"observedAt": at, "naturalSlot": next_slot // 60000, "nativeLease": native, "priority": priority}
        observations.append(row)
        print(json.dumps(row, separators=(",", ":")), flush=True)
        with open("recovery-native-ideas-lease-4874-evidence.json", "w", encoding="utf-8") as stream:
            json.dump({"schema": 1, "sourceVersion": expected_source, "targetVersion": expected_target, "observations": observations}, stream, indent=2)
        time.sleep(15000 / 1000)
    verify_pin(SOURCE, expected_source)
    verify_pin(TARGET, expected_target)
    if not observations or observations[-1]["observedAt"] < next_slot + 30000:
        raise ValueError("natural_slot_not_observed")

if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        unittest.main(argv=[sys.argv[0]])
    else:
        try:
            main()
        except Exception as e:
            # Never echo API response bodies, URLs, tokens or lease owner IDs.
            msg = str(e)
            safe = msg if re.fullmatch(r"[a-z][a-z0-9_]{0,79}", msg) else "read_only_diagnostic_unavailable"
            print(safe, file=sys.stderr)
            sys.exit(1)
