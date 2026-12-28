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
    if scheduled.minute % 5 != 1:
        raise ValueError("not a natural saved-finish slot")
    if not 0 <= (checked - scheduled).total_seconds() <= 600 or not 0 <= age <= MAX_AGE_SECONDS:
        raise ValueError("stale or invalid receipt time")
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

def diagnose(raw, now):
    """Allowlisted diagnostic fields only; never emit raw receipt or IDs."""
    if len(raw) > MAX_BYTES:
        return {"reason": "receipt_size"}
    try:
        item = json.loads(raw)
    except (ValueError, UnicodeError):
        return {"reason": "invalid_json"}
    if not isinstance(item, dict):
        return {"reason": "invalid_shape"}
    report = {"reason": "validation_failed",
              "receipt_status": item.get("status") if item.get("status") in ("returned", "deferred", "unavailable") else "unknown",
              "version_valid": type(item.get("version")) is int and item["version"] == 1}
    for key in ("scheduled_at", "checked_at"):
        try:
            report[key] = timestamp(item.get(key)).isoformat()
        except (ValueError, TypeError, OverflowError):
            report[key] = None
    if report["checked_at"] is not None:
        report["age_seconds"] = int((now - timestamp(report["checked_at"])).total_seconds())
    if not report["version_valid"] or report["receipt_status"] != "returned":
        report["reason"] = "unsettled_receipt"
    elif report["scheduled_at"] is None or report["checked_at"] is None:
        report["reason"] = "invalid_timestamp"
    else:
        scheduled, checked = timestamp(report["scheduled_at"]), timestamp(report["checked_at"])
        if scheduled.minute % 5 != 1:
            report["reason"] = "invalid_slot"
        elif not 0 <= (checked - scheduled).total_seconds() <= 600:
            report["reason"] = "invalid_settlement_interval"
        elif not 0 <= report["age_seconds"] <= MAX_AGE_SECONDS:
            report["reason"] = "stale_or_future"
        else:
            report["reason"] = "invalid_mode_or_scan_summary"
    return report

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
        with self.assertRaises(ValueError): self.evaluate()
    def test_future(self):
        self.now -= dt.timedelta(minutes=1)
        with self.assertRaises(ValueError): self.evaluate()
    def test_incomplete(self):
        self.item["results"].pop()
        with self.assertRaises(ValueError): self.evaluate()
    def test_actual_natural_slot_with_nonzero_seconds(self):
        # Exact live #5893 readback: the source contract checks the minute,
        # not a zero second or millisecond field.
        self.item["scheduled_at"] = "2026-12-28T20:01:50Z"
        self.item["checked_at"] = "2026-12-28T20:01:56.725Z"
        self.now = timestamp("2026-12-28T20:04:32Z")
        result = self.evaluate()
        self.assertEqual(result["scheduled_at"], "2026-12-28T20:01:50+00:00")
        self.assertEqual(result["age_seconds"], 155)
        self.assertFalse(result["provider_completion_verified"])
    def test_fractional_scheduled_clock(self):
        self.item["scheduled_at"] = "2026-12-28T19:06:01.123Z"
        self.assertEqual(self.evaluate()["scheduled_at"], "2026-12-28T19:06:01.123000+00:00")
    def test_wrong_slot(self):
        self.item["scheduled_at"] = "2026-12-28T19:05:00Z"
        with self.assertRaises(ValueError): self.evaluate()
    def test_deferred(self):
        self.item["status"] = "deferred"
        with self.assertRaises(ValueError): self.evaluate()
    def test_scan_bound(self):
        self.item["results"][0]["scanned"] = 5
        with self.assertRaises(ValueError): self.evaluate()
    def test_diagnosis_stale_and_sanitized(self):
        self.now += dt.timedelta(hours=2)
        self.item["secret"] = "do-not-print"
        result = diagnose(json.dumps(self.item).encode(), self.now)
        self.assertEqual(result["reason"], "stale_or_future")
        self.assertEqual(result["checked_at"], "2026-12-28T19:06:05+00:00")
        self.assertNotIn("do-not-print", json.dumps(result))
        self.assertNotIn("output_id", json.dumps(result))
    def test_diagnosis_untrusted_status(self):
        self.item["status"] = "secret-value"
        result = diagnose(json.dumps(self.item).encode(), self.now)
        self.assertEqual(result["receipt_status"], "unknown")
        self.assertEqual(result["reason"], "unsettled_receipt")
    def test_size(self):
        with self.assertRaises(ValueError): validate(b"x" * 8193, self.now)

if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        unittest.main(argv=[sys.argv[0]])
    else:
        try:
            path = pathlib.Path(sys.argv[1])
            with path.open("rb") as handle:
                raw = handle.read(MAX_BYTES + 1)
        except OSError:
            raise SystemExit("4056_HEARTBEAT_UNVERIFIED: receipt_read_failed")
        now = dt.datetime.now(dt.timezone.utc)
        try:
            report = validate(raw, now)
        except (ValueError, TypeError, KeyError, IndexError, OverflowError):
            print("4056_HEARTBEAT_DIAGNOSTIC=" + json.dumps(diagnose(raw, now), separators=(",", ":")))
            raise SystemExit("4056_HEARTBEAT_UNVERIFIED: durable settlement failed validation")
        print("4056_HEARTBEAT=" + json.dumps(report, separators=(",", ":")))
        print("4056_HEARTBEAT_PASS; actual recovery requires separate canonical and provider evidence")
