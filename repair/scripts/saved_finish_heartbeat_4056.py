"""Validate the real #4056 R2 settlement; never call the publisher."""
import datetime as dt
import json
import pathlib
import sys
import unittest

MAX_BYTES = 8192
MAX_AGE_SECONDS = 900

def timestamp(value):
    if not isinstance(value, str):
        raise ValueError("timestamp")
    result = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    if result.tzinfo is None or result.utcoffset() != dt.timedelta(0):
        raise ValueError("UTC required")
    return result

def validate(raw, now):
    if len(raw) > MAX_BYTES:
        raise ValueError("receipt size")
    item = json.loads(raw)
    if not isinstance(item, dict) or type(item.get("version")) is not int or item["version"] != 1 or item.get("status") != "returned":
        raise ValueError("unsettled receipt")
    scheduled, checked = timestamp(item.get("scheduled_at")), timestamp(item.get("checked_at"))
    age = (now - checked).total_seconds()
    if scheduled.minute % 5 != 1 or scheduled.second or scheduled.microsecond:
        raise ValueError("not a natural saved-finish slot")
    if not 0 <= (checked - scheduled).total_seconds() <= 600 or not 0 <= age <= MAX_AGE_SECONDS:
        raise ValueError("invalid_receipt_clock" if not 0 <= (checked - scheduled).total_seconds() <= 600 or age < 0 else "stale_receipt")
    rows = item.get("results")
    if not isinstance(rows, list) or len(rows) != 2 or not all(isinstance(row, dict) for row in rows):
        raise ValueError("incomplete settlement")
    if [row.get("mode") for row in rows] != ["poll", "finish"]:
        raise ValueError("unexpected modes")
    if not all(type(row.get("scanned")) is int and 0 <= row["scanned"] <= 4 and isinstance(row.get("status"), str) and row["status"] for row in rows):
        raise ValueError("invalid scan summary")
    return {"scheduled_at": scheduled.isoformat(), "checked_at": checked.isoformat(),
            "age_seconds": int(age), "poll_scanned": rows[0]["scanned"], "finish_scanned": rows[1]["scanned"],
            "both_no_candidate": all(row["status"] == "no_eligible_candidate" for row in rows),
            "source": "exact_durable_scheduled_receipt", "provider_completion_verified": False}

class Tests(unittest.TestCase):
    def setUp(self):
        self.now = timestamp("2026-12-28T19:06:30Z")
        self.item = {"version": 1, "status": "returned", "scheduled_at": "2026-12-28T19:06:00Z", "checked_at": "2026-12-28T19:06:05Z",
                     "results": [{"mode": "poll", "scanned": 0, "status": "no_eligible_candidate"},
                                 {"mode": "finish", "scanned": 2, "status": "unconfirmed", "output_id": 123}]}
    def evaluate(self):
        return validate(json.dumps(self.item).encode(), self.now)
    def test_valid_and_sanitized(self):
        report = self.evaluate()
        self.assertEqual(report["finish_scanned"], 2)
        self.assertNotIn("output_id", json.dumps(report))
        self.assertFalse(report["provider_completion_verified"])
        self.assertFalse(report["both_no_candidate"])
    def test_stale(self):
        self.now += dt.timedelta(minutes=25)
        with self.assertRaisesRegex(ValueError, "^stale_receipt$"): self.evaluate()
    def test_utc_required(self):
        self.item["checked_at"] = "2026-12-28T19:06:05"
        with self.assertRaisesRegex(ValueError, "UTC required"): self.evaluate()
    def test_future(self):
        self.now -= dt.timedelta(minutes=1)
        with self.assertRaises(ValueError): self.evaluate()
    def test_incomplete(self):
        self.item["results"].pop()
        with self.assertRaises(ValueError): self.evaluate()
    def test_wrong_slot(self):
        self.item["scheduled_at"] = "2026-12-28T19:05:00Z"
        with self.assertRaises(ValueError): self.evaluate()
    def test_deferred(self):
        self.item["status"] = "deferred"
        with self.assertRaises(ValueError): self.evaluate()
    def test_scan_bound(self):
        self.item["results"][0]["scanned"] = 5
        with self.assertRaises(ValueError): self.evaluate()
    def test_size(self):
        with self.assertRaises(ValueError): validate(b"x" * 8193, self.now)
    def test_cli_failure_sanitized(self):
        import subprocess, tempfile
        self.item["status"] = "deferred"
        self.item["private"] = "DO_NOT_LEAK"
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory) / "receipt.json"
            path.write_text(json.dumps(self.item))
            result = subprocess.run([sys.executable, __file__, str(path)], capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("unsettled receipt", result.stdout)
        self.assertNotIn("DO_NOT_LEAK", result.stdout + result.stderr)
        self.assertNotIn("output_id", result.stdout + result.stderr)

if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        unittest.main(argv=[sys.argv[0]])
    else:
        raw = b""
        now = dt.datetime.now(dt.timezone.utc)
        try:
            path = pathlib.Path(sys.argv[1])
            with path.open("rb") as handle:
                raw = handle.read(MAX_BYTES + 1)
                report = validate(raw, now)
        except (OSError, ValueError, TypeError, KeyError, IndexError) as error:
            # Never log raw JSON, candidate identity, provider details or exception text.
            reasons = {"receipt size", "unsettled receipt", "timestamp", "UTC required", "not a natural saved-finish slot", "invalid_receipt_clock", "stale_receipt", "incomplete settlement", "unexpected modes", "invalid scan summary"}
            diagnostic = {"reason": str(error) if str(error) in reasons else "unreadable_or_invalid_json_or_time"}
            if len(raw) <= MAX_BYTES:
                try:
                    record = json.loads(raw)
                    for name in ("scheduled_at", "checked_at"):
                        stamp = timestamp(record.get(name))
                        diagnostic[name] = stamp.isoformat()
                    diagnostic["age_seconds"] = int((now - timestamp(record.get("checked_at"))).total_seconds())
                except (ValueError, TypeError, AttributeError):
                    pass
            print("4056_HEARTBEAT_DIAGNOSTIC=" + json.dumps(diagnostic, separators=(",", ":")))
            raise SystemExit("4056_HEARTBEAT_UNVERIFIED: invalid, stale or missing durable settlement")
        print("4056_HEARTBEAT=" + json.dumps(report, separators=(",", ":")))
        print("4056_HEARTBEAT_PASS; actual recovery requires separate canonical and provider evidence")
