"""Durable fail-closed boot/deployment intent; no credentials in journal."""
import json
import os
from pathlib import Path
import re
import tempfile

class Journal:
    def __init__(self, path):
        self.path = Path(path)

    @staticmethod
    def validate(record):
        if (not isinstance(record, dict) or set(record) != {"schema", "source", "pending"}
                or record["schema"] != 1 or type(record["pending"]) is not bool
                or (record["source"] is not None and
                    (not isinstance(record["source"], str) or not re.fullmatch("[0-9a-f]{40}", record["source"])))):
            raise ValueError("invalid lifecycle journal")
        return record

    def load(self):
        # Missing, corrupted or interrupted provisioning is not a clean boot.
        return self.validate(json.loads(self.path.read_text(encoding="utf-8")))

    def save(self, source, pending):
        data = self.validate({"schema": 1, "source": source, "pending": pending})
        fd, name = tempfile.mkstemp(dir=self.path.parent, prefix=".intent-")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(data, f, separators=(",", ":"))
                f.flush()
                os.fsync(f.fileno())
            os.replace(name, self.path)
        finally:
            if os.path.exists(name):
                os.unlink(name)
