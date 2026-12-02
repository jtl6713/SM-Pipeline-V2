"""Private Windows-only housekeeping configuration; never an activation switch."""
import json
import os
import re
from pathlib import Path

TOKEN = re.compile(r"[a-f0-9]{64}")

def read_credentials(path):
    """Return only well-formed independent credentials, never log values."""
    try:
        with Path(path).open("rb") as handle:
            raw = handle.read(4097)
        if len(raw) > 4096:
            return None
        data = json.loads(raw)
        if not isinstance(data, dict) or set(data) != {"version", "admission", "cleanup"}:
            return None
        if type(data["version"]) is not int or data["version"] != 1:
            return None
        a, c = data["admission"], data["cleanup"]
        if not isinstance(a, str) or not isinstance(c, str) or not TOKEN.fullmatch(a) or not TOKEN.fullmatch(c) or a == c:
            return None
        return c
    except (OSError, ValueError, TypeError):
        return None

def configure_runner(root, environ=None):
    if os.name != "nt":
        return False
    root = Path(root)
    if root.name.lower() != "service" or root.parent.name.lower() != "pipeline-runner" or root.parent.parent.name.lower() != "services":
        return False
    env = os.environ if environ is None else environ
    path = root / ".env.remotion-housekeeping"
    # Absent file preserves legacy explicitly configured environments.
    if not path.exists():
        return False
    token = read_credentials(path)
    old = env.get("REMOTION_CLEANUP_TOKEN", "")
    if token is None or (old and old != token):
        env.pop("REMOTION_CLEANUP_TOKEN", None)
        return False
    env["REMOTION_CLEANUP_TOKEN"] = token
    return True
