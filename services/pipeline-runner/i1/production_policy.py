"""Profile-aware production defaults for newly generated automatic I1 ideas.

AI suggestions remain editorial metadata. Only this initial, untouched I1
create chooses machine production defaults; later operator edits and existing
requests keep their exact accepted routes. No reads, writes or history scans.
"""
from __future__ import annotations

import hashlib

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


def _video_slot(title, profile_id, index, batch_size):
    # The first eligible slot of a multi-Idea batch favors video; alternate
    # subsequent slots. A stable title/profile hash avoids a single-Idea
    # pull always favoring the same family, without a history query.
    if batch_size > 1:
        return index % 2 == 0
    key = f"{profile_id}|{str(title or '').strip().casefold()}".encode()
    return hashlib.sha256(key).digest()[0] < 128


def automatic_profile_route(idea, *, platforms, formats, profile_id, index=0, batch_size=1):
    """Return a supported, profile-enabled production route or None.

    Only multi-photo editorial suggestions can be promoted to a short-video
    route: their existing five-photo floor is also the video floor. Never
    turn a single-feed-photo, longform, thread or text brief into video.
    A Story suggestion remains editorial; existing video routes produce the
    companion Stories through their own governed production path.
    """
    enabled = _values(platforms)
    allowed = set(_values(formats))
    suggestions = _values(idea.get("suggested_format"))
    requested = next((fmt for fmt in suggestions if fmt == VIDEO or fmt in NATIVE), None)
    if not requested:
        return None

    def route(kind):
        if kind not in allowed:
            return None
        supported = VIDEO_PLATFORMS if kind == VIDEO else NATIVE[kind]
        targets = [p for p in enabled if p in supported]
        return (kind, targets) if targets else None

    if requested == VIDEO:
        # A motion/narration brief must not silently become still-only.
        return route(VIDEO)
    native = route(requested)
    if requested in ("Carousel", "Photo Set"):
        video = route(VIDEO)
        if video and (not native or _video_slot(idea.get("candidate_title"), profile_id, index, batch_size)):
            return video
    return native
