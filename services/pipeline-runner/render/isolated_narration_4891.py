"""#4891: prevent the ordinary R4 route from consuming a staged correction.
The future governed audio/render transaction—not the presence of a marker—
will authorize launch. Treat malformed/unknown marker values as fenced too.
This check performs no I/O, including no database lookup.
"""
from __future__ import annotations

from typing import Any

MARKER = "Studio_Narration_Correction_4891"

def owns_staged_output(output: dict[str, Any]) -> bool:
    fields = output.get("fields") or {}
    value = fields.get(MARKER)
    return value is not None and value != ""

def require_ordinary_render_allowed(output: dict[str, Any]) -> None:
    if owns_staged_output(output):
        raise RuntimeError("isolated_narration_correction_requires_governed_execution_4891")
