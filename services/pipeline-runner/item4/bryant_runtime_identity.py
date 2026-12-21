"""Exact protected Bryant runtime source fence, no data or network reads."""
import hashlib
from pathlib import Path

FILES = (
    "app.py", "config.py", "airtable/client.py", "supabase_pipeline.py",
    "queue_reads.py", "studio_produce/workload_governor.py",
    "item4/bryant_runtime_identity.py", "item4/bryant_replacement_4874.py",
    "item4/processor.py", "item4/restart_recovery.py", "item4/settings.py",
    "integrations/google_drive.py", "integrations/r2_upload.py", "item4/sources.py",
)

def fingerprint(root=None):
    root=Path(root) if root is not None else Path(__file__).resolve().parents[1]
    h=hashlib.sha256()
    for name in FILES:
        data=(root/name).read_bytes().replace(b"\r\n",b"\n")
        h.update(name.encode()+b"\0"+hashlib.sha256(data).digest())
    return h.hexdigest()

def boot_identity():
    try: return fingerprint()
    except OSError: return None

def matches(expected, boot, root=None):
    if not isinstance(expected,str) or len(expected)!=64 or expected!=boot:
        return False
    try: return fingerprint(root)==expected
    except OSError: return False
