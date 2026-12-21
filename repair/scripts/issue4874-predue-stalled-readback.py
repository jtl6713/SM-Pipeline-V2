"""Read-only, fixed-scope #4874 stalled pre-due predecessor evidence.
No database, provider, scheduler, or qualification calls. No raw log output.
"""
import argparse
import json
from pathlib import Path
import tempfile
import unittest

RUN = "90017972390536283532"
SOURCE = "8b93f7289585a5caaeecd968ce1a38fac8979091"
LIMIT = 2 * 1024 * 1024
LOG = Path(r"D:\Content Creation\ChicagoShining Pipeline\Deployment Logs\Local Services\hidden-pipeline-runner.err.log")
PREFIX = "INFO:pipeline-runner.predue-watchdog:3159_LOCAL_QUALIFICATION_CATCHUP "
GATES = {"fresh", "running", "partial_cooldown", "stalled_requires_reconciliation",
         "unconfirmed_requires_reconciliation", "invalid_heartbeat"}

def inspect(path):
    out = {"read_only": True, "run": RUN, "source_commit": SOURCE, "publication_authorized": False,
           "log_present": False, "bytes_read": 0, "tail_truncated": False, "exact_events": [],
           "exact_event_count": 0, "recent_gate_counts": {}, "anonymous_timeout_count": 0,
           "reconciliation_authorized": False}
    if not path.is_file():
        return out
    out["log_present"] = True
    with path.open("rb") as f:
        size = f.seek(0, 2)
        offset = max(0, size - LIMIT)
        f.seek(offset)
        data = f.read(LIMIT)
    out["bytes_read"] = len(data)
    out["tail_truncated"] = offset > 0
    lines = data.decode("utf-8", errors="replace").splitlines()
    if offset:
        lines = lines[1:]  # never interpret a partial first line
    for line in lines:
        if line == "WARNING:pipeline-runner.predue-watchdog:3159_LOCAL_QUALIFICATION_CATCHUP execution_timeout_no_replay":
            out["anonymous_timeout_count"] += 1
            continue
        if not line.startswith(PREFIX):
            continue
        try:
            item = json.loads(line[len(PREFIX):])
        except (ValueError, TypeError):
            continue
        if not isinstance(item, dict):
            continue
        status = item.get("status")
        reason = item.get("reason")
        if status == "not_admitted" and isinstance(reason, str) and reason in GATES:
            counts = out["recent_gate_counts"]
            counts[reason] = counts.get(reason, 0) + 1
        if item.get("local_run") != RUN:
            continue
        event = None
        if status in ("complete", "partial") and item.get("source_commit") == SOURCE:
            selected, inspected, writes = (item.get(k) for k in ("selected", "inspected", "qualification_writes"))
            if (all(type(x) is int for x in (selected, inspected, writes))
                    and 0 <= writes <= inspected <= selected <= 12
                    and ((status == "complete" and inspected == selected)
                         or (status == "partial" and inspected < selected))):
                event = {"status": status, "source_commit": SOURCE, "selected": selected,
                         "inspected": inspected, "qualification_writes": writes}
        elif status in ("execution_failed_no_replay", "execution_unconfirmed_no_replay"):
            event = {"status": status}
            code = item.get("exit_code")
            if type(code) is int and -2147483648 <= code <= 2147483647:
                event["exit_code"] = code
        if event is not None:
            out["exact_event_count"] += 1
            if len(out["exact_events"]) < 5:
                out["exact_events"].append(event)
    return out

class TestInspect(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "runner.log"

    def feed(self, *items):
        self.path.write_text("\n".join(PREFIX + json.dumps(item) for item in items), encoding="utf8")
        return inspect(self.path)

    def test_exact_terminal_only(self):
        result = self.feed({"local_run": RUN, "source_commit": SOURCE, "status": "complete",
                            "selected": 12, "inspected": 12, "qualification_writes": 2, "secret": "never-return"},
                           {"local_run": "9" * 20, "status": "execution_failed_no_replay", "exit_code": 1})
        self.assertEqual(result["exact_event_count"], 1)
        self.assertEqual(result["exact_events"][0]["qualification_writes"], 2)
        self.assertNotIn("never-return", json.dumps(result))
        self.assertFalse(result["reconciliation_authorized"])

    def test_failure_and_recurring_gate(self):
        result = self.feed({"local_run": RUN, "status": "execution_failed_no_replay", "exit_code": 1},
                           {"status": "not_admitted", "reason": "stalled_requires_reconciliation"})
        self.assertEqual(result["exact_events"], [{"status": "execution_failed_no_replay", "exit_code": 1}])
        self.assertEqual(result["recent_gate_counts"], {"stalled_requires_reconciliation": 1})

    def test_wrong_source_invalid_counts_and_missing(self):
        self.assertFalse(inspect(self.path)["log_present"])
        result = self.feed({"local_run": RUN, "source_commit": "a" * 40, "status": "complete", "selected": 1,
                            "inspected": 1, "qualification_writes": 1},
                           {"local_run": RUN, "source_commit": SOURCE, "status": "partial", "selected": 1,
                            "inspected": 2, "qualification_writes": 1})
        self.assertEqual(result["exact_event_count"], 0)

    def test_bounded_tail(self):
        self.path.write_bytes(b"x" * (LIMIT + 10) + b"\n" + (PREFIX + json.dumps(
            {"local_run": RUN, "status": "execution_unconfirmed_no_replay"})).encode())
        result = inspect(self.path)
        self.assertTrue(result["tail_truncated"])
        self.assertEqual(result["bytes_read"], LIMIT)
        self.assertEqual(result["exact_event_count"], 1)

    def test_malformed_untrusted_and_anonymous_timeout(self):
        self.path.write_text(PREFIX + "{bad\n" + PREFIX + '["not dict"]\n' +
            "WARNING:pipeline-runner.predue-watchdog:3159_LOCAL_QUALIFICATION_CATCHUP execution_timeout_no_replay")
        result = inspect(self.path)
        self.assertEqual(result["exact_events"], [])
        self.assertEqual(result["anonymous_timeout_count"], 1)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        unittest.main(argv=["self-test"])
    else:
        print("PREDUE4874_EXACT_READBACK=" + json.dumps(inspect(LOG), separators=(",", ":")))
