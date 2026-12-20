"""Parse only fixed-schema Worker egress summaries from a bounded local tail."""
import argparse
import collections
import json
import re
import time

MARKER = "SUPABASE_WORKER_EGRESS_SUMMARY_5098"
LANES = set("shared_recovery_scope ideas_agent ideas_legacy production_agent production_legacy past_due_legacy failed_quality_census quality_home_witness quality_empty_output ready_idea_discovery ready_vibe_discovery ready_draft_discovery unattributed overflow".split())
ENDPOINTS = set("platform_outputs production_requests content_items content_profiles idea_candidates media_assets engagement_settings production_request_outputs studio_media_transfer_queue studio_media_transfer_targets studio_users studio_memberships organizations brands idea_batches quality_agent_recovery_events rpc other".split())
METHODS = set("GET HEAD POST PATCH PUT DELETE other".split())
STATUSES = {"2xx", "3xx", "4xx", "5xx", "1xx", "unknown"}
METRICS = ["completed_responses", "returned_array_rows", "unknown_row_count", "decoded_utf8_lower_bound", "reported_content_length_bytes", "unknown_content_length", "large_responses"]

def events(data):
    decoder = json.JSONDecoder()
    pos = 0
    while pos < len(data):
        while pos < len(data) and data[pos].isspace():
            pos += 1
        if pos >= len(data):
            break
        try:
            event, pos = decoder.raw_decode(data, pos)
        except (ValueError, RecursionError):
            nl = data.find("\n", pos)
            if nl < 0:
                break
            pos = nl + 1
            continue
        if isinstance(event, dict):
            yield event

def parse(data, start_minute, end_minute):
    counts = collections.defaultdict(collections.Counter)
    minutes = set()
    event_count = valid = rejected = 0
    for event in events(data):
        event_count += 1
        logs = event.get("logs")
        if not isinstance(logs, list):
            continue
        for log in logs:
            msg = log.get("message") if isinstance(log, dict) else None
            if isinstance(msg, list):
                msg = " ".join(str(v) for v in msg)
            if not isinstance(msg, str) or not msg.startswith(MARKER + " "):
                continue
            try:
                payload = json.loads(msg[len(MARKER) + 1:])
                if not isinstance(payload, dict) or payload.get("schema") != 1 or payload.get("runtime") != "studio-worker" or payload.get("scope") != "completed_responses_one_isolate_observed_minute" or payload.get("provider_billed_bytes") is not None:
                    raise ValueError()
                minute = payload.get("minute_slot")
                if type(minute) is not int or not start_minute <= minute < end_minute:
                    continue
                groups = payload.get("groups")
                if not isinstance(groups, list) or not 1 <= len(groups) <= 128:
                    raise ValueError()
                checked = []
                for group in groups:
                    key = tuple(group[name] for name in ("lane", "endpoint", "method", "projection", "status"))
                    lane, endpoint, method, projection, status = key
                    if lane not in LANES or endpoint not in ENDPOINTS or method not in METHODS or status not in STATUSES or not isinstance(projection, str) or not re.fullmatch(r"implicit-all|other|(?:wildcard|projected):[0-9a-f]{8}", projection):
                        raise ValueError()
                    values = {name: group[name] for name in METRICS}
                    if any(type(v) is not int or not 0 <= v < 2**53 for v in values.values()):
                        raise ValueError()
                    checked.append((key, values))
            except (ValueError, KeyError, TypeError, RecursionError):
                rejected += 1
                continue
            valid += 1
            minutes.add(minute)
            for key, values in checked:
                counts[key].update(values)
    by_endpoint = collections.defaultdict(collections.Counter)
    for key, metric in counts.items():
        by_endpoint[key[1]].update(metric)
    def top(items, labels):
        return [dict(zip(labels, key if isinstance(key, tuple) else (key,)), **values)
                for key, values in sorted(items, key=lambda pair: pair[1]["decoded_utf8_lower_bound"], reverse=True)[:40]]
    total = collections.Counter()
    for values in counts.values():
        total.update(values)
    return {"scope":"partial_passive_worker_tail_not_billed_egress","events":event_count,
            "valid_isolate_summaries":valid,"rejected":rejected,"minutes_observed":len(minutes),
            "start_minute":start_minute,"end_minute":end_minute,"total":dict(total),
            "top_endpoints":top(by_endpoint.items(), ("endpoint",)),
            "top_groups":top(counts.items(), ("lane","endpoint","method","projection","status"))}

def self_test():
    group = dict(zip(METRICS, (3, 8, 0, 9000, 5000, 1, 0)), lane="ready_draft_discovery", endpoint="production_requests", method="GET", projection="projected:12345678", status="2xx")
    payload = {"schema":1,"runtime":"studio-worker","scope":"completed_responses_one_isolate_observed_minute","provider_billed_bytes":None,"minute_slot":11,"groups":[group]}
    event = lambda value: json.dumps({"logs":[{"message":[MARKER,json.dumps(value)]},{"message":"raw secret not output"}]})
    bad = dict(payload, groups=[dict(group, projection="secret")])
    outside = dict(payload, minute_slot=9)
    r = parse(event(payload)+"\n"+event(payload)+"\n"+event(bad)+"\n"+event(outside),10,12)
    assert r["valid_isolate_summaries"] == 2 and r["rejected"] == 1 and r["minutes_observed"] == 1
    assert r["total"]["decoded_utf8_lower_bound"] == 18000 and r["total"]["completed_responses"] == 6
    assert "secret" not in json.dumps(r)
    assert parse("",10,12)["valid_isolate_summaries"] == 0
    print("worker_egress_tail_parser_self_test=PASS")
if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--input")
    parser.add_argument("--start", type=int)
    parser.add_argument("--end", type=int)
    args = parser.parse_args()
    if args.self_test:
        self_test()
    else:
        with open(args.input, encoding="utf-8", errors="replace") as file:
            data = file.read(32 * 1024 * 1024 + 1)
        if len(data) > 32 * 1024 * 1024:
            raise SystemExit("bounded tail exceeds parser cap")
        result = parse(data, args.start, args.end)
        print("WORKER_EGRESS_TAIL_5098=" + json.dumps(result,separators=(",",":")))
        if not result["valid_isolate_summaries"]:
            raise SystemExit("no observed summary; attribution unavailable")
