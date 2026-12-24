#!/usr/bin/env python3
"""Read the #4874 overdue ledger from fixed R2 keys. GET only: no database,
no provider, no lease mutation. Prints identifiers and reason codes, never
remote IDs, URLs, media, captions or settings."""
import json, os, re, sys, time, unittest
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

SOURCE = "chicagoshining-studio-api"
BASE = "studio/state/recovery-4874/"
KEYS = {"ledger": BASE + "overdue-accountability-v1.json",
        "past_due": BASE + "priority-admission-v1/past_due.json",
        "create_fence": BASE + "overdue-execution-v1.json"}
RECORD = re.compile(r"rec[A-Za-z0-9]{14}")
CODE = re.compile(r"[A-Za-z0-9_]{1,80}")

def number(v):
    return v if type(v) is int and v >= 0 else None

def code(v):
    return v if isinstance(v, str) and CODE.fullmatch(v) else None

def record(v):
    return v if isinstance(v, str) and RECORD.fullmatch(v) else None

def ledger_summary(raw):
    if raw is None:
        return {"state": "absent"}
    if not isinstance(raw, dict) or raw.get("schema") != 1 or not isinstance(raw.get("entries"), list) or not isinstance(raw.get("resolved"), list):
        return {"state": "invalid"}
    entries = [{**{k: record(e.get(k)) for k in ("id", "profileId")},
                **{k: code(e.get(k)) for k in ("platform", "state", "reason")},
                **{k: number(e.get(k)) for k in ("dueAt", "firstSeen", "lastSeen", "checks", "nextCheckAt")}}
               for e in raw["entries"]]
    resolved = [{**{k: record(r.get(k)) for k in ("id", "profileId")},
                 **{k: code(r.get(k)) for k in ("platform", "disposition", "evidence")},
                 **{k: number(r.get(k)) for k in ("publishedAt", "checkedAt", "firstSeen", "resolvedAt")}}
                for r in raw["resolved"]]
    return {"state": "readable", "observedAt": number(raw.get("observedAt")), "open": len(entries),
            "resolvedRecently": len(resolved), "entries": entries, "resolved": resolved}

def flight_summary(raw):
    if raw is None:
        return {"state": "absent"}
    if not isinstance(raw, dict):
        return {"state": "invalid"}
    flight = raw.get("inFlight") if isinstance(raw.get("inFlight"), dict) else {}
    last = raw.get("last") if isinstance(raw.get("last"), dict) else {}
    receipt = raw.get("lastReceipt") if isinstance(raw.get("lastReceipt"), dict) else {}
    native = receipt.get("native") if isinstance(receipt.get("native"), dict) else {}
    held = raw.get("held") if isinstance(raw.get("held"), list) else []
    return {"state": "readable", "owner": code(raw.get("owner")), "inFlight": raw.get("inFlight") is not None,
            "startedAt": number(flight.get("startedAt")), "lastSlot": number(raw.get("lastSlot")),
            "receiptSlot": number(receipt.get("slot")), "receiptOutcome": code(receipt.get("outcome")),
            "nativeStatus": code(native.get("status")), "lastActor": code(last.get("actor")),
            "lastAt": number(last.get("at")), "lastStatus": code(last.get("status")),
            "held": [record(x) for x in held]}

class Tests(unittest.TestCase):
    def test_ledger_exposes_only_codes(self):
        rid = "rec00000000000001"
        raw = {"schema": 1, "observedAt": 5, "entries": [{"id": rid, "profileId": rid, "platform": "TikTok", "state": "overdue",
               "reason": "https://x.test/?token=s", "caption": "private", "dueAt": 1}],
               "resolved": [{"id": rid, "remoteId": "SECRETREMOTE", "disposition": "published", "resolvedAt": 9}]}
        out = ledger_summary(raw)
        text = json.dumps(out)
        self.assertEqual((out["open"], out["resolvedRecently"]), (1, 1))
        self.assertIsNone(out["entries"][0]["reason"])
        for leaked in ("private", "SECRETREMOTE", "token"):
            self.assertNotIn(leaked, text)
    def test_absent_and_invalid_are_not_empty(self):
        self.assertEqual(ledger_summary(None), {"state": "absent"})
        self.assertEqual(ledger_summary({"schema": 2}), {"state": "invalid"})
    def test_flight(self):
        out = flight_summary({"inFlight": {"token": "secret", "startedAt": 3}, "held": ["rec00000000000001", "bad"]})
        self.assertTrue(out["inFlight"])
        self.assertEqual(out["held"], ["rec00000000000001", None])
        self.assertNotIn("secret", json.dumps(out))

def main():
    if os.environ.get("GITHUB_REF") != "refs/heads/main":
        raise ValueError("main_only")
    account, token = os.environ["CLOUDFLARE_ACCOUNT_ID"], os.environ["CLOUDFLARE_API_TOKEN"]
    if not re.fullmatch(r"[a-f0-9]{32}", account, re.I) or not token:
        raise ValueError("credential_unavailable")
    root = "https://api.cloudflare.com/client/v4/accounts/" + account
    def get(path, limit, missing_ok=False):
        try:
            with urlopen(Request(root + path, headers={"Authorization": "Bearer " + token}, method="GET"), timeout=15) as resp:
                data = resp.read(limit + 1)
        except HTTPError as e:
            if missing_ok and e.code == 404:
                return None
            raise ValueError("cloudflare_read_http_" + str(e.code)) from None
        if len(data) > limit:
            raise ValueError("response_too_large")
        return json.loads(data)
    versions = get("/workers/scripts/" + SOURCE + "/deployments", 65536)["result"]["deployments"][0]["versions"]
    if len(versions) != 1 or versions[0].get("percentage") != 100:
        raise ValueError("active_version_mismatch")
    version = versions[0]["version_id"]
    if not re.fullmatch(r"[a-f0-9-]{36}", version):
        raise ValueError("active_version_mismatch")
    bindings = get("/workers/scripts/" + SOURCE + "/versions/" + version, 1048576)["result"]["resources"]["bindings"]
    buckets = [b for b in bindings if b.get("name") == "STUDIO_MEDIA" and b.get("type") == "r2_bucket"]
    if len(buckets) != 1 or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}", buckets[0].get("bucket_name", "")):
        raise ValueError("media_binding_mismatch")
    prefix = "/r2/buckets/" + buckets[0]["bucket_name"] + "/objects/"
    raw = {name: get(prefix + quote(key, safe=""), 262144, True) for name, key in KEYS.items()}
    report = {"schema": 1, "readAt": int(time.time() * 1000), "activeVersion": version,
              "ledger": ledger_summary(raw["ledger"]), "pastDueOwner": flight_summary(raw["past_due"]),
              "createFence": flight_summary(raw["create_fence"])}
    with open("overdue-ledger-readback-4874.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=1)
    print(json.dumps(report, indent=1))

if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        unittest.main(argv=[sys.argv[0]])
    else:
        try:
            main()
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            print("readback_failed:", exc if isinstance(exc, ValueError) else type(exc).__name__)
            sys.exit(1)
