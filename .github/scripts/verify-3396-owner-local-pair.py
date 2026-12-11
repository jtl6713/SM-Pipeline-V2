"""Verify explicit GitHub-owner attestation against a fresh independent observation.

A local screenshot or JSON alone is not release authorization. The calling
workflow must authenticate the repository owner and run this on reviewed main.
No GitHub status is created by this module.
"""
import datetime as dt
import json
import re
import sys
from pathlib import Path
from importlib.machinery import SourceFileLoader

remote = SourceFileLoader("remote3396", str(Path(__file__).with_name(
    "verify-3396-remote-source.py"))).load_module()

LOCAL_SCHEMA = "studio.3396.owner-local-evidence.1"
# Narrow one-time recovery: exact owner-local generation already observed.
CHALLENGE = "48723767283:149776221592"
MATCH = ("commit", "managed_blobs_verified", "inventory_digest",
         "listener_pid", "launcher_pid", "session", "manifest_utc",
         "listener_created_utc", "launcher_created_utc")


def verify_pair(local, observation, now):
    need = remote.require
    need(isinstance(local, dict) and local.get("schema") == LOCAL_SCHEMA,
         "local_schema")
    need(local.get("observation_challenge") == CHALLENGE, "challenge_mismatch")
    for k in ("read_only", "owner_identity_verified",
              "local_public_health_verified", "generated_qualification_verified"):
        need(local.get(k) is True, "local_" + k)
    need(local.get("status_authorized") is False, "local_status_authorized")
    need(local.get("version") == "2026-12-10-4324-story-remix", "local_version")
    need(observation.get("source_match") is True and
         observation.get("read_only") is True and
         observation.get("status_authorized") is False and
         observation.get("privileged_identity_verified") is False,
         "remote_authority")
    for k in MATCH:
        need(type(local.get(k)) is type(observation.get(k)) and
             local.get(k) == observation.get(k), "pair_" + k)
    need(local.get("commit") == remote.COMMIT, "local_commit")
    need(type(local.get("managed_blobs_verified")) is int and
         local["managed_blobs_verified"] > 3 and
         isinstance(local.get("inventory_digest"), str) and
         re.fullmatch(r"[a-f0-9]{64}", local["inventory_digest"]),
         "local_inventory")
    observed = remote.timestamp(local.get("observed_utc"))
    independent = remote.timestamp(observation.get("observed_utc"))
    # Initial privileged observation is valid only for the same process
    # generation and a bounded period; independent evidence is always fresh.
    need(-15 <= (now - observed).total_seconds() <= 1800, "local_evidence_expired")
    need(-15 <= (now - independent).total_seconds() <= 120, "remote_evidence_expired")
    need(remote.timestamp(local["listener_created_utc"]) <= observed and
         remote.timestamp(local["manifest_utc"]) <= observed, "local_time_order")
    return {"source_compatible": True, "deployed_commit": remote.COMMIT,
            "inventory_digest": local["inventory_digest"],
            "managed_blobs_verified": local["managed_blobs_verified"],
            "same_process_generation": True, "exact_release_status_written": False}


def self_test():
    now = dt.datetime(2026, 12, 11, 6, 0, tzinfo=dt.timezone.utc)
    common = {"commit": remote.COMMIT, "managed_blobs_verified": 860,
              "inventory_digest": "a"*64, "listener_pid": 84780,
              "launcher_pid": 87008, "session": 1,
              "manifest_utc": "2026-12-11T05:14:24.3361603Z",
              "listener_created_utc": "2026-12-11T05:14:18.2959740Z",
              "launcher_created_utc": "2026-12-11T05:14:18.2554300Z"}
    local = dict(common, schema=LOCAL_SCHEMA, observation_challenge=CHALLENGE,
                 version="2026-12-10-4324-story-remix", read_only=True,
                 owner_identity_verified=True, local_public_health_verified=True,
                 generated_qualification_verified=True, status_authorized=False,
                 observed_utc="2026-12-11T05:55:50.1223644Z")
    obs = dict(common, source_match=True, read_only=True, status_authorized=False,
               privileged_identity_verified=False, observed_utc="2026-12-11T05:59:40Z")
    assert verify_pair(local, obs, now)["source_compatible"]
    for k, val in (("listener_pid", 2), ("listener_created_utc", "2026-12-11T05:14:19Z"),
                   ("observation_challenge", "1:2"), ("owner_identity_verified", False),
                   ("status_authorized", True), ("inventory_digest", "b"*64),
                   ("observed_utc", "2026-12-11T05:00:00Z"), ("commit", "0"*40)):
        try:
            verify_pair(dict(local, **{k: val}), obs, now)
        except ValueError:
            continue
        raise AssertionError("accepted invalid local evidence: " + k)
    try:
        verify_pair(local, dict(obs, observed_utc="2026-12-11T05:00:00Z"), now)
    except ValueError:
        pass
    else:
        raise AssertionError("accepted stale remote evidence")
    print("RUNNER3396_PAIR_FIXTURES=PASS")


if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        self_test()
    else:
        local = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
        raw = Path(sys.argv[2]).read_text(encoding="utf-8")
        prefix = "RUNNER3396_INDEPENDENT_SOURCE="
        lines = [x[len(prefix):] for x in raw.splitlines() if x.startswith(prefix)]
        remote.require(len(lines) == 1, "remote_receipt_count")
        print(json.dumps(verify_pair(local, json.loads(lines[0]),
                                     dt.datetime.now(dt.timezone.utc)), sort_keys=True))
