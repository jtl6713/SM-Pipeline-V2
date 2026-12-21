"""Profile-aware production defaults for newly generated automatic I1 ideas.

AI suggestions remain editorial metadata. Only this initial, untouched I1
create chooses machine production defaults; later operator edits and existing
requests keep their exact accepted routes. No reads, writes or history scans.
"""
from __future__ import annotations


VIDEO = "Vertical Short Video"
# Existing governed photo/video route families, not every editorial format.
NATIVE = {
    "Carousel": ("Instagram", "Facebook", "TikTok"),
    "Photo Set": ("Instagram", "Facebook"),
    "Feed Post": ("Instagram", "Facebook"),
}
VIDEO_PLATFORMS = ("Instagram", "Facebook", "TikTok", "YouTube")


def _values(value):
    return tuple(dict.fromkeys(
        str(item).strip() for item in value if isinstance(item, str) and item.strip()
    )) if isinstance(value, (tuple, list)) else ()


def profile_policy_configured(platforms, formats):
    """Missing/legacy profile data is not permission to expand destinations."""
    return bool(_values(platforms) and _values(formats))


def automatic_profile_route(idea, *, platforms, formats, profile_id, index=0, batch_size=1):
    """Use the same short-video package for every new automatic Idea.

    The profile controls enabled destinations. Suggestions describe the
    creative brief only. Explicit operator edits happen after this step.
    """
    enabled = _values(platforms)
    allowed = set(_values(formats))
    if VIDEO in allowed:
        targets = [p for p in enabled if p in VIDEO_PLATFORMS]
        return (VIDEO, targets) if targets else None

    # Respect profiles explicitly configured for stills only.
    for kind in _values(idea.get("suggested_format")):
        if kind in NATIVE and kind in allowed:
            targets = [p for p in enabled if p in NATIVE[kind]]
            return (kind, targets) if targets else None
    return None
