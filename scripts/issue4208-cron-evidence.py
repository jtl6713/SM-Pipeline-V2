"""Read-only, allowlisted cron evidence; never emit raw tail events or errors."""
import json
import re
import sys
from pathlib import Path

REQUEST = "recro0qw0grA16hf3"
ALLOWED = {
    "status", "waiting", "reason", "skipped", "resumed", "count",
    "staged_count", "remaining_stage", "approved_count", "remaining_approve",
    "released_count", "verified_published", "duration_ms", "production_request_id",
    "request_id", "id", "results", "result", "armed_count", "expected", "actual",
    "missing", "blocked", "duplicates", "unsupported", "metadata_missing",
    "output_id", "pro_record_id", "error", "error_code", "reservation_phase", "reservation_error_code",
}
SAFE_ID = re.compile(r"^rec[A-Za-z0-9]{14}$")
SAFE_STATUS = re.compile(r"^[a-z][a-z0-9_ -]{0,90}$")
# Arbitrary exception strings can contain credentials. Only emit category.
def error_category(value):
    value = str(value).lower()
    for pattern, category in (
        (r"scheduling lane requires reconciliation|lane is quarantined", "lane_quarantined"),
        (r"expired scheduling owner may have written", "expired_owner_ambiguous"),
        (r"output approval already in progress|concurrent output approval", "output_approval_busy"),
        (r"committed scheduling reservation no longer matches", "committed_approval_mismatch"),
        (r"reservation owner has been fenced", "fenced_owner"),
        (r"reservation lease expired", "reservation_lease_expired"),
        (r"timed out waiting for the profile/platform scheduling lane", "lane_wait_timeout"),
        (r"durable object binding is unavailable", "reservation_binding_missing"),
        (r"too many subrequests|subrequest limit", "subrequest_limit"),
        (r"timeout|timed out|deadline|abort", "timeout"),
        (r"permission|unauthorized|forbidden|403|401", "authorization"),
        (r"rate.limit|429|overload|503", "upstream_overload"),
        (r"reservation|lease|lock|fenc", "lease_or_reservation"),
        (r"not ready|readiness|review package", "review_readiness"),
        (r"readback|verif", "verification"),
    ):
        if re.search(pattern, value):
            return category
    return "other_error"

def clean(value, key=""):
    if key == "error":
        return error_category(value)
    if isinstance(value, dict):
        return {k: clean(v, k) for k, v in value.items() if k in ALLOWED}
    if isinstance(value, list):
        return [clean(v, key) for v in value[:12]]
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, str):
        if key in ("production_request_id", "request_id", "id", "output_id", "pro_record_id"):
            return REQUEST if value == REQUEST else ("other_record" if SAFE_ID.fullmatch(value) else "redacted")
        if key in ("status", "waiting", "reason", "skipped", "error_code", "reservation_phase", "reservation_error_code") and SAFE_STATUS.fullmatch(value):
            return value
    return "redacted"

def events(data):
    decoder = json.JSONDecoder()
    pos = 0
    while pos < len(data):
        while pos < len(data) and data[pos].isspace():
            pos += 1
        if pos >= len(data):
            break
        try:
            value, pos = decoder.raw_decode(data, pos)
            if isinstance(value, dict):
                yield value
        except json.JSONDecodeError:
            next_pos = data.find("\n", pos)
            if next_pos < 0:
                break
            pos = next_pos + 1

def summarize(data):
    decoded = cron_count = 0
    decisions = []
    for event in events(data):
        decoded += 1
        meta = event.get("event") or {}
        if isinstance(meta, dict) and (meta.get("cron") or meta.get("scheduledTime")):
            cron_count += 1
        for log in event.get("logs") or []:
            if not isinstance(log, dict):
                continue
            message = log.get("message", [])
            if isinstance(message, str):
                message = [message]
            if not isinstance(message, list) or not message:
                continue
            first = str(message[0])
            if first == "4208_FINISHED_VIDEO_RESUME":
                try:
                    value = json.loads(message[1]) if isinstance(message[1], str) else message[1]
                    decisions.append(clean(value))
                except (ValueError, TypeError, IndexError):
                    decisions.append({"status": "unparseable"})
            elif first.startswith("4208_FINISHED_VIDEO_RESUME deferred"):
                decisions.append({"status": "deferred", "error": error_category(" ".join(map(str, message[1:])))})
    return {"decoded_events": decoded, "cron_events": cron_count, "decision_count": len(decisions), "decisions": decisions[:30]}

def self_test():
    fixture = {"event": {"cron": "* * * * *"}, "logs": [
        {"message": ["4208_FINISHED_VIDEO_RESUME", json.dumps({"status":"returned","result":{"resumed":1,"results":[{"production_request_id":REQUEST,"waiting":"publish_now_preflight","reason":"partial_group_release","error":"timeout token=SECRET","secret":"SECRET"}]}})]},
        {"message": ["unrelated", "SECRET"]},
        {"message": ["4208_FINISHED_VIDEO_RESUME deferred", "403 SECRET"]},
    ]}
    output = summarize("non-json diagnostic preamble\n" + json.dumps(fixture, indent=2))
    assert output["cron_events"] == 1 and output["decision_count"] == 2
    assert output["decisions"][0]["result"]["results"][0]["production_request_id"] == REQUEST
    assert output["decisions"][0]["result"]["results"][0]["error"] == "timeout"
    assert output["decisions"][1]["error"] == "authorization"
    assert "SECRET" not in json.dumps(output)
    print("4208 sanitizer self-test passed")

if __name__ == "__main__":
    if sys.argv[1] == "--self-test":
        self_test()
    else:
        print(json.dumps(summarize(Path(sys.argv[1]).read_text(errors="replace")), sort_keys=True))
