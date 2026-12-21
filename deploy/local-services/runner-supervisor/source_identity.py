"""Verify approved Runner source independently of the deployment receipt.

The receipt is intentionally written only after health checks. The target
commit must come from the approved deployment request (or durable boot state).
No git fetch, checkout, runtime mutation or command from the caller.
"""
import hashlib
import json
from pathlib import Path
import re
import stat
import subprocess

SHA = re.compile(r"[0-9a-f]{40}\Z")
PREFIX = "services/pipeline-runner/"
QUAL = ("issue3159-predue-evidence.py", "issue3096-historical-qualify.py")
GEN = "qualification_runtime/source-manifest.json"
RUNTIME = {".venv", "venv", "__pycache__", "logs", "tmp", "temp"}
EXCLUDED = {".gitignore", ".env.example", "readme.md"}
SECRET = re.compile(r"^\.env($|\.)|^(client[_-]?secret|credentials|oauth[_-]?credentials|oauth[_-]?token|token|refresh[_-]?token).*\.json$|\.(pem|key|pfx|p12|crt|cer)$", re.I)
TEXT = re.compile(r"\.(py|pyw|txt|json|md|ini|cfg|yaml|yml|toml|csv|bat|cmd|ps1|sh|sql|html|css|js|mjs|ts|xml)$|(^|/)Dockerfile$", re.I)

def need(condition):
    if not condition:
        raise ValueError("approved source verification failed")

def git(repo, *args):
    return subprocess.check_output(["git.exe", "--no-pager", "-C", str(repo), *args],
                                   timeout=30, stderr=subprocess.DEVNULL)

def safe_file(root, rel):
    need(isinstance(rel, str) and not re.search(r"[:\\\x00-\x1f]", rel))
    parts = rel.split("/")
    need(all(p not in ("", ".", "..") for p in parts))
    p = Path(root)
    for part in parts:
        p = p / part
        flags = getattr(p.lstat(), "st_file_attributes", 0)
        need(not p.is_symlink() and not flags & stat.FILE_ATTRIBUTE_REPARSE_POINT)
    need(p.is_file())
    return p

def blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode("ascii") + b"\0" + data).hexdigest()

def matches(rel, data, sha):
    if blob(data) == sha:
        return True
    if not TEXT.search(rel) or b"\0" in data:
        return False
    try:
        data.decode("utf-8", errors="strict")
    except UnicodeError:
        return False
    return blob(data.replace(b"\r\n", b"\n")) == sha

def inventory(repo, source):
    need(isinstance(source, str) and SHA.fullmatch(source))
    need(git(repo, "rev-parse", source + "^{commit}").decode().strip() == source)
    need(git(repo, "remote", "get-url", "origin").decode().strip().lower().rstrip("/").removesuffix(".git") in
         ("https://github.com/jtl6713/sm-pipeline-v2", "git@github.com:jtl6713/sm-pipeline-v2"))
    git(repo, "merge-base", "--is-ancestor", source, "origin/main")
    expected, seen = {}, set()
    for row in git(repo, "ls-tree", "-rz", "--full-tree", source, "--", PREFIX).split(b"\0"):
        if not row:
            continue
        meta, path = row.decode("utf-8").split("\t", 1)
        mode, kind, sha = meta.split()
        need(mode in ("100644", "100755") and kind == "blob" and SHA.fullmatch(sha) and path.startswith(PREFIX))
        rel = path[len(PREFIX):]
        parts = rel.split("/")
        need(not re.search(r"[:\\\x00-\x1f]", rel) and all(p not in ("", ".", "..") for p in parts))
        if parts[0].lower() in RUNTIME or parts[-1].lower() in EXCLUDED:
            continue
        need(not SECRET.search(parts[-1]) and rel.casefold() not in seen)
        seen.add(rel.casefold())
        expected[rel] = sha
    for name in QUAL:
        rel = "qualification_runtime/" + name
        sha = git(repo, "rev-parse", source + ":repair/scripts/" + name).decode().strip()
        need(SHA.fullmatch(sha) and rel.casefold() not in seen)
        expected[rel] = sha
        seen.add(rel.casefold())
    need("app.py" in expected and "config.py" in expected and GEN.casefold() not in seen)
    return expected

def marker(repo, source, path, value):
    if not git(repo, "ls-tree", source, "--", path).strip():
        return False
    return git(repo, "show", source + ":" + path).decode().strip() == value

def verify(root, repo, source):
    expected = inventory(repo, source)
    for rel, sha in expected.items():
        need(matches(rel, safe_file(root, rel).read_bytes(), sha))
    q = json.loads(safe_file(root, GEN).read_text(encoding="utf-8-sig"))
    need(q.get("schema_version") == 1 and q.get("source_commit") == source)
    for name in QUAL:
        need(q["sha256"].get(name) == hashlib.sha256(safe_file(root, "qualification_runtime/" + name).read_bytes()).hexdigest())
    enabled = marker(repo, source, "deploy/3159-predue-durable-heartbeat-enabled.txt", "3159-durable-heartbeat-v1") and marker(repo, source, "deploy/3159-predue-qualification-enabled.txt", "3159-predue-correction-v1")
    catchup = enabled and marker(repo, source, "deploy/3159-local-qualification-catchup-enabled.txt", "3159-local-catchup-v1")
    need(q.get("qualification_enabled") is enabled and q.get("local_catchup_enabled") is catchup)
    config = safe_file(root, "config.py").read_text(encoding="utf-8-sig")
    version = re.search(r'PIPELINE_RUNNER_CODE_VERSION\s*=\s*"([^"]+)"', config)
    need(version is not None)
    digest = hashlib.sha256("".join(f"{p}\t{expected[p]}\n" for p in sorted(expected)).encode()).hexdigest()
    return {"version": version.group(1), "commit": source, "digest": digest,
            "managed_files": sorted([*expected, GEN])}
