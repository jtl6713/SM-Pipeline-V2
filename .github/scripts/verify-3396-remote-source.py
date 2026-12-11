"""Independently bind a read-only Ops observation to the reviewed Git tree.
Never accepts an observation as production deployment authorization.
"""
import datetime as dt
import hashlib
import json
import re
import subprocess
import sys
from pathlib import PurePosixPath

COMMIT = "ca8ab4930003d1f439cc1a762ecc23aaf80644c3"
PREFIX = "services/pipeline-runner/"
QUAL = ("issue3159-predue-evidence.py", "issue3096-historical-qualify.py")
SCHEMA = "studio.3396.remote-evidence.1"
RUNTIME = {".venv", "venv", "__pycache__", "logs", "tmp", "temp"}
EXCLUDED = {".gitignore", ".env.example", "readme.md"}
SECRET = re.compile(
    r"^\.env($|\.)|^(client[_-]?secret|credentials|oauth[_-]?credentials|"
    r"oauth[_-]?token|token|refresh[_-]?token).*\.json$|"
    r"\.(pem|key|pfx|p12|crt|cer)$", re.I
)
SHA = re.compile(r"[0-9a-f]{40}\Z")


def require(condition, code):
    if not condition:
        raise ValueError(code)


def git(*args):
    return subprocess.check_output(["git", "--no-pager", *args])


def inventory():
    require(git("rev-parse", COMMIT + "^{commit}").decode().strip() == COMMIT,
            "commit_unavailable")
    expected = {}
    seen = set()
    for row in git("ls-tree", "-rz", "--full-tree", COMMIT, "--",
                   "services/pipeline-runner").split(b"\0"):
        if not row:
            continue
        meta, path = row.decode("utf-8", errors="strict").split("\t", 1)
        mode, kind, sha = meta.split()
        require(mode in ("100644", "100755") and kind == "blob" and
                SHA.fullmatch(sha) and path.startswith(PREFIX), "invalid_tree")
        rel = path[len(PREFIX):]
        p = PurePosixPath(rel)
        require(not p.is_absolute() and not any(x in ("", ".", "..") for x in
                rel.split("/")) and not re.search(r"[:\\\x00-\x1f]", rel),
                "unsafe_path")
        if p.parts[0].lower() in RUNTIME or p.name.lower() in EXCLUDED:
            continue
        require(not SECRET.search(p.name), "secret_source")
        require(rel.casefold() not in seen, "duplicate_path")
        seen.add(rel.casefold())
        expected[rel] = sha
    for name in QUAL:
        sha = git("rev-parse", COMMIT + ":repair/scripts/" + name).decode().strip()
        rel = "qualification_runtime/" + name
        require(SHA.fullmatch(sha) and rel.casefold() not in seen,
                "invalid_qualification")
        expected[rel] = sha
    require(len(expected) > 3, "inventory_empty")
    payload = "".join(f"{p}\t{expected[p]}\n" for p in sorted(expected))
    return len(expected), hashlib.sha256(payload.encode("utf-8")).hexdigest()


def timestamp(value):
    require(isinstance(value, str), "timestamp_type")
    # Windows DateTime round-trip format may contain seven fractional digits.
    value = re.sub(r"(\.\d{6})\d(?=Z|[+-])", r"\1", value)
    result = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    require(result.utcoffset() == dt.timedelta(0), "timestamp_not_utc")
    return result


def verify(receipt, expected, now):
    require(isinstance(receipt, dict) and receipt.get("schema") == SCHEMA and
            receipt.get("commit") == COMMIT, "receipt_identity")
    for key in ("read_only", "generated_qualification_verified",
                "local_public_health_verified"):
        require(receipt.get(key) is True, "receipt_" + key)
    for key in ("status_authorized", "privileged_identity_verified"):
        require(receipt.get(key) is False, "receipt_" + key)
    count, digest = expected
    require(type(receipt.get("managed_blobs_verified")) is int and
            receipt["managed_blobs_verified"] == count and
            receipt.get("inventory_digest") == digest, "inventory_mismatch")
    for key in ("listener_pid", "launcher_pid"):
        require(type(receipt.get(key)) is int and receipt[key] > 0,
                "process_id")
    require(receipt["listener_pid"] != receipt["launcher_pid"], "process_ids")
    require(type(receipt.get("session")) is int and receipt["session"] >= 0,
            "process_session")
    observed = timestamp(receipt.get("observed_utc"))
    deployed = timestamp(receipt.get("manifest_utc"))
    child = timestamp(receipt.get("listener_created_utc"))
    parent = timestamp(receipt.get("launcher_created_utc"))
    require(parent <= child <= observed and deployed <= observed, "time_order")
    require(-15 <= (now - observed).total_seconds() <= 120, "stale_observation")
    return {"commit": COMMIT, "managed_blobs_verified": count,
            "inventory_digest": digest, "source_match": True,
            "read_only": True, "privileged_identity_verified": False,
            "status_authorized": False,
            "listener_pid": receipt["listener_pid"],
            "launcher_pid": receipt["launcher_pid"], "session": receipt["session"],
            "listener_created_utc": receipt["listener_created_utc"],
            "launcher_created_utc": receipt["launcher_created_utc"],
            "manifest_utc": receipt["manifest_utc"], "observed_utc": receipt["observed_utc"]}


def self_test():
    now = dt.datetime(2026, 12, 11, 5, 45, tzinfo=dt.timezone.utc)
    receipt = {"schema": SCHEMA, "commit": COMMIT, "read_only": True,
               "generated_qualification_verified": True,
               "local_public_health_verified": True, "status_authorized": False,
               "privileged_identity_verified": False, "managed_blobs_verified": 12,
               "inventory_digest": "a" * 64, "listener_pid": 100, "launcher_pid": 99,
               "session": 1, "observed_utc": "2026-12-11T05:44:59.1234567Z",
               "manifest_utc": "2026-12-11T05:00:00Z",
               "listener_created_utc": "2026-12-11T04:59:59Z",
               "launcher_created_utc": "2026-12-11T04:59:58Z"}
    assert verify(receipt, (12, "a" * 64), now)["source_match"]
    for key, val in (("status_authorized", True), ("privileged_identity_verified", True),
                     ("inventory_digest", "b" * 64), ("managed_blobs_verified", 11),
                     ("observed_utc", "2026-12-11T05:00:00Z"), ("listener_pid", 99)):
        bad = dict(receipt, **{key: val})
        try:
            verify(bad, (12, "a" * 64), now)
        except ValueError:
            continue
        raise AssertionError("accepted invalid fixture: " + key)
    print("RUNNER3396_REMOTE_FIXTURES=PASS")


if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        self_test()
    else:
        with open(sys.argv[1], encoding="utf-8") as stream:
            job = json.load(stream)["job"]
        require(job.get("id") == sys.argv[2] and job.get("status") == "ok"
                and job.get("exitCode") == 0, "ops_job_failed")
        lines = job.get("log", "").splitlines()
        prefix = "RUNNER3396_REMOTE_EVIDENCE="
        evidence = [line[len(prefix):] for line in lines if line.startswith(prefix)]
        require(len(evidence) == 1, "receipt_count")
        print("RUNNER3396_INDEPENDENT_SOURCE=" + json.dumps(
            verify(json.loads(evidence[0]), inventory(), dt.datetime.now(dt.timezone.utc)),
            separators=(",", ":"), sort_keys=True))
