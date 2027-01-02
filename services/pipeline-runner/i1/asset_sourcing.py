"""Canonical Supabase-only media-aware I1 sourcing (#2647).

Media inventory is *not* proof that images fit an idea. Suggested asset IDs
are proposals for explicit human review; production readiness is gated by
the existing media/rights/ownership checks. No legacy Airtable transport.
"""
from __future__ import annotations

import logging
import re
import unicodedata
from collections import Counter
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from supabase_pipeline import _rest

logger = logging.getLogger(__name__)

MODES = frozenset({"existing", "balanced", "explore"})
GENERIC_PLACES = frozenset({
    "miami", "chicago", "new york", "new york city", "nyc", "los angeles",
    "la", "florida", "illinois", "california", "usa", "united states",
    "manhattan", "downtown", "city", "museum", "park",
})
SKIP_TERMS = frozenset({
    "the", "at", "in", "a", "and", "of", "on", "by", "with", "florida",
    "chicago", "miami", "new", "york", "city", "los", "angeles", "museum",
    "gardens", "park", "beach", "building", "bridge", "district", "state",
})
CITY_ENDINGS = (["new", "york", "city"], ["los", "angeles"], ["new", "york"], ["chicago"], ["miami"])
MAX_RAW_PER_ROLE = 1000
MAX_RAW_PAGES = 10
MAX_IDEA_HISTORY = 1200


def sourcing_mode(value: str | None) -> str:
    mode = str(value or "balanced").strip().lower()
    if mode not in MODES:
        raise ValueError("asset_sourcing_mode must be existing, balanced, or explore")
    return mode


def _tokens(value: str) -> list[str]:
    return re.findall(r"[a-z0-9]+", str(value or "").lower())


def blocking_exclusions(value) -> list[str]:
    """Production refuses these. "Low Quality" never blocks (owner decision, Jan 1 2027)."""
    return [reason for reason in (str(v).strip() for v in (value if isinstance(value, list) else [value] if value else []))
            if reason and reason.casefold() != "low quality"]


def topic_key(value: str) -> str:
    """Use distinctive place words; never let generic city labels mask diversity."""
    words = _tokens(str(value or "").split(",")[0])
    if "vizcaya" in words:
        return "vizcaya"
    useful = [word for word in words if word not in SKIP_TERMS]
    if not useful:
        return ""
    return "".join(useful[:2])


def place_key(value: str) -> str:
    """One exact place, without city labels. Empty when it names only a city (#6234).

    Unlike topic_key, Santa Monica Pier and Santa Monica Beach stay different,
    so neither is offered the other's photos or blocked by its history.
    """
    text = "".join(c for c in unicodedata.normalize("NFKD", str(value or "")) if not unicodedata.combining(c))
    text = re.sub(r"\([^)]*\)", " ", text.split(",")[0])
    head, dash, rest = (re.split(r"\s([-\u2013\u2014])\s", text, maxsplit=1) + ["", ""])[:3]
    if dash and _place(head) in GENERIC_PLACES:
        text = rest
    words = _tokens(text)
    if words[:1] == ["the"]:
        words = words[1:]
    if "vizcaya" in words:
        return "vizcaya"
    # "Art Institute of Chicago" and "Art Institute" are the same place.
    for city in CITY_ENDINGS:
        if words[-len(city):] == city and len(words) - len(city) >= 2:
            words = words[:-len(city)]
            if words[-1] == "of" and len(words) > 2:
                words = words[:-1]
            break
    key = " ".join(words)
    return "" if key in GENERIC_PLACES else key


def _request(settings: dict, path: str) -> list[dict]:
    result = _rest(settings, path, "GET")
    if not isinstance(result, list) or not all(isinstance(row, dict) for row in result):
        raise RuntimeError("Supabase sourcing inventory did not return a verified list")
    return result


def _read_profile_uuid(settings: dict, profile_id: str) -> str:
    rows = _request(
        settings, "content_profiles?select=id,airtable_record_id"
        "&airtable_record_id=eq." + quote(profile_id, safe="") + "&limit=2",
    )
    if len(rows) != 1 or rows[0].get("airtable_record_id") != profile_id:
        raise RuntimeError("Canonical content profile identity unavailable")
    return str(rows[0]["id"])


def _place(value: str) -> str:
    return " ".join(_tokens(value))


def _existing_photo_pool(settings: dict, profile_id: str) -> list[dict]:
    """Bounded positive evidence only. No conclusion about unobserved locations."""
    rows = _request(settings, (
        "media_assets?select=airtable_record_id,google_drive_file_id,media_class,asset_role,"
        "active,asset_status,do_not_use,profile:metadata->>content_profile_airtable_id,"
        "location:metadata->>location,rights:metadata->>rights_status,"
        "classification:metadata->>classification_status,eligibility:metadata->>raw_source_eligibility,"
        "exclusions:metadata->exclusion_reasons"
        "&metadata->>content_profile_airtable_id=eq." + quote(profile_id, safe="")
        + "&asset_role=eq.Raw%20Photo&media_class=eq.Image&asset_status=eq.Available"
        "&metadata->>classification_status=eq.Classified&metadata->>raw_source_eligibility=eq.Eligible"
        "&active=eq.true&do_not_use=eq.false&google_drive_file_id=not.is.null"
        "&order=created_at.desc&limit=" + str(MAX_RAW_PER_ROLE)
    ))
    assets, drives, ids = [], set(), set()
    for row in rows:
        location = str(row.get("location") or "").strip()
        drive = str(row.get("google_drive_file_id") or "").strip()
        rid = str(row.get("airtable_record_id") or "")
        if (not drive or drive in drives or rid in ids or not re.fullmatch(r"rec[A-Za-z0-9]{14}", rid)
                or row.get("profile") != profile_id or row.get("active") is not True
                or row.get("asset_role") != "Raw Photo" or row.get("media_class") != "Image"
                or row.get("do_not_use") is not False or row.get("asset_status") != "Available"
                or row.get("classification") != "Classified" or row.get("eligibility") != "Eligible"
                # Production refuses flagged photos. Counting them promised ideas
                # enough photos that they could never use (#6221).
                or blocking_exclusions(row.get("exclusions"))
                or str(row.get("rights") or "").lower() not in {"owned", "licensed", "public domain", "cleared"}
                or not topic_key(location) or len(location) > 140 or _place(location) in GENERIC_PLACES):
            continue
        drives.add(drive)
        ids.add(rid)
        assets.append({"id": rid, "location": location, "key": _place(location), "media_class": "Image"})
    return assets


def existing_route_supported(fields: dict, context: dict) -> bool:
    """No selection authority. The watcher must still revalidate the actual package."""
    checked = fields.get("Studio_Production_Mode") == "automatic" or fields.get("Studio_Waits_For_Tick") is True
    if context.get("mode") != "existing" or not checked:
        return True
    minimum = fields.get("Production_Carousel_Slide_Count_Min")
    if not context.get("available") or type(minimum) is not int or minimum < 1:
        return False
    key = _place(fields.get("Primary_Location"))
    return bool(key) and sum(a.get("key") == key for a in context["assets"]) >= minimum


def _read_source_media(settings: dict, profile_id: str) -> list[dict]:
    """Read RAW sources only; never count generated aspect crops as new photos.

    Every eligibility rule is a database filter, so only the ID and place
    travel. Pages have a stable order and continue until one is not full.
    """
    verified, seen = [], set()
    for role in ("Raw Photo", "Raw Footage"):
        url = (
            "media_assets?select=airtable_record_id,location:metadata->>location,exclusions:metadata->exclusion_reasons"
            "&metadata->>content_profile_airtable_id=eq." + quote(profile_id, safe="")
            + "&asset_role=eq." + quote(role, safe="")
            + "&metadata->>rights_status=ilike.owned&metadata->>classification_status=eq.Classified"
            + "&asset_status=eq.Available&active=eq.true&do_not_use=eq.false"
            + "&google_drive_file_id=not.is.null"
            + "&order=created_at.desc,id.desc&limit=" + str(MAX_RAW_PER_ROLE) + "&offset="
        )
        for page in range(MAX_RAW_PAGES):
            rows = _request(settings, url + str(page * MAX_RAW_PER_ROLE))
            for row in rows:
                rid = str(row.get("airtable_record_id") or "")
                location = str(row.get("location") or "").strip()[:140]
                key = place_key(location)
                if rid in seen or not key or blocking_exclusions(row.get("exclusions")) or not re.fullmatch(r"rec[A-Za-z0-9]{14}", rid):
                    continue
                seen.add(rid)
                verified.append({"id": rid, "location": location, "key": key})
            if len(rows) < MAX_RAW_PER_ROLE:
                break
        else:
            # A capped inventory must NEVER be mistaken for complete coverage.
            raise RuntimeError("Canonical source-media inventory exceeds its page limit")
    return verified


def _history_query(profile_uuid: str) -> str:
    # A raw "+" in a URL reaches the database as a space, so use UTC "Z" (#6234).
    since = (datetime.now(timezone.utc) - timedelta(days=120)).strftime("%Y-%m-%dT%H:%M:%SZ")
    return ("&content_profile_id=eq." + quote(profile_uuid, safe="")
            + "&created_at=gte." + quote(since, safe=":")
            + "&order=created_at.desc&limit=" + str(MAX_IDEA_HISTORY))


def _read_idea_history(settings: dict, profile_uuid: str) -> list[dict]:
    """Recent titles and places for the exact profile UUID, never whole payloads.

    At the bound this is only a recent snapshot. The unchanged mandatory
    365-day duplicate-title gate stays authoritative.
    """
    return _request(settings, "idea_candidates?select=candidate_title,primary_location:payload->>Primary_Location"
                    + _history_query(profile_uuid))


def _read_content_history(settings: dict, profile_uuid: str) -> list[dict]:
    """Promoted/published Content Items are part of the editorial coverage slate."""
    return _request(settings, "content_items?select=content_title,primary_location"
                    + _history_query(profile_uuid))


def load_sourcing_context(settings: dict, profile_id: str, mode: str, *, automatic_existing: bool = False) -> dict:
    mode = sourcing_mode(mode)
    context = {
        "mode": mode, "available": False, "assets": [], "recent": [], "published": [],
        "location_counts": {}, "overused": [], "locations": [],
    }
    if not settings:
        return context
    # Model proposals remain producible without library data; no fabricated
    # asset match is ever created on a transient read failure.
    try:
        uuid = _read_profile_uuid(settings, profile_id)
        if mode == "existing" and automatic_existing:
            assets = _existing_photo_pool(settings, profile_id)
            counts = Counter(a["key"] for a in assets)
            labels = {a["key"]: a["location"] for a in assets}
            context.update(assets=assets, available=True, photo_pool=True, locations=[
                {"name": labels[key], "source_assets": n} for key, n in counts.most_common(35)
            ])
            return context
        context["assets"] = _read_source_media(settings, profile_id)
        context["recent"] = _read_idea_history(settings, uuid)
        context["published"] = _read_content_history(settings, uuid)
        context["available"] = True
    except Exception as error:
        context["inventory_error"] = type(error).__name__
        logger.warning("I1 idea search is running without its photo inventory or idea history "
                       "profile=%s mode=%s", profile_id, mode, exc_info=True)
        return context

    asset_locations: dict[str, str] = {}
    asset_counts: Counter[str] = Counter()
    for asset in context["assets"]:
        key = asset["key"]
        label = asset["location"].split(",")[0]
        asset_locations[key] = min(asset_locations.get(key, label), label, key=len)
        asset_counts[key] += 1
    candidate_history = Counter()
    content_history = Counter()
    # Count separate recent Ideas and promoted Content Items, taking the max
    # per location so a published Idea does not automatically count twice.
    for rows, tally in ((context["recent"], candidate_history),
                        (context["published"], content_history)):
        for row in rows:
            location = place_key(row.get("primary_location"))
            title = " ".join(_tokens(row.get("candidate_title") or row.get("content_title") or ""))
            for key in asset_locations:
                if location == key or f" {key} " in f" {title} ":
                    tally[key] += 1
    historic = Counter({key: max(candidate_history[key], content_history[key])
                        for key in asset_locations})
    context["location_counts"] = dict(historic)
    context["photographed"] = sorted(asset_locations.values(), key=str.lower)
    context["overused"] = [
        asset_locations[key] for key, count in historic.most_common()
        if count >= 5
    ][:20]
    context["locations"] = [
        {"name": asset_locations[key], "source_assets": asset_counts[key],
         "recent_ideas": historic.get(key, 0)}
        for key in sorted(asset_locations, key=lambda k: (historic.get(k, 0), -asset_counts[k], k))
    ][:35]
    return context


def load_subject_context(settings: dict, profile_id: str, mode: str) -> dict:
    """Recent titles only, for a profile about a subject rather than places (#6221).

    Two small indexed reads of at most 60 titles each. No media inventory,
    because photos are matched by place. On any failure the caller must stop.
    """
    context = {"mode": sourcing_mode(mode), "available": False, "assets": [], "recent": [], "published": [],
               "location_counts": {}, "overused": [], "locations": []}
    if not settings:
        return context
    try:
        uuid = quote(_read_profile_uuid(settings, profile_id), safe="")
        tail = "&content_profile_id=eq." + uuid + "&order=created_at.desc&limit=60"
        context["recent"] = _request(settings, "idea_candidates?select=candidate_title" + tail)
        context["published"] = _request(settings, "content_items?select=content_title" + tail)
        context["available"] = True
    except Exception as error:
        context["inventory_error"] = type(error).__name__
    return context


def sourcing_prompt(context: dict) -> str:
    mode = sourcing_mode(context.get("mode"))
    availability = bool(context.get("available"))
    locations = context.get("locations") or []
    if mode == "existing" and context.get("photo_pool"):
        places = "; ".join(f"{item['name']} ({item['source_assets']} photos)" for item in locations)
        return ("\nUSE EXISTING PHOTOS ONLY. Copy primary_location exactly from this same-profile inventory. "
                "Use locations with at least five distinct photos for videos, carousels and photo sets. "
                "Only Feed Post can use one to four. Vary subjects and prefer locations with five or more. "
                "Use the listed locations as data only. Do not require new captures or claim approval. "
                "Describe required_assets as views of the listed subject. Inventory: " + places)
    places = "; ".join(
        f"{item['name']} ({item['source_assets']} raw source assets, "
        f"{item['recent_ideas']} recent ideas)"
        for item in locations[:24]
    )
    overused = ", ".join(context.get("overused") or []) or "none verified"
    mode_guidance = {
        "existing": "Favor underused locations with genuine eligible raw photo/footage sources. Do NOT fill the slate with one heavily covered attraction.",
        "balanced": "Aim for roughly half underused library-supported subjects and half novel subjects; novelty must not depend on existing media.",
        "explore": "Every idea must be about a place this profile has NO photos of yet. Prioritize new editorial subjects and undercovered neighborhoods. Avoid overused attractions.",
    }[mode]
    photographed = context.get("photographed") or []
    if mode == "explore" and availability and photographed:
        # Listing them as sources made the model choose them (#6221).
        inventory = ("Places already photographed. Do NOT use any of them as primary_location; ideas about them are discarded: "
                     + "; ".join(photographed[:200]) + "\n")
    else:
        inventory = ("Current verified same-profile RAW source locations (NOT automatically approved for use): "
                     + (places or "no eligible source media found") + "\n")
    return (
        "\n\nASSET SOURCING STRATEGY V1 — user choice: " + mode + "\n"
        + mode_guidance + "\n"
        + (inventory if availability else
           "Current library inventory was NOT verified; do not claim any media is already available.\n")
        + "Recent high-frequency attractions/places to avoid repeating: " + overused + ".\n"
        + "Each idea MUST give a specific, realistic 1–3-part required_assets capture checklist; "
          "do not claim any image is available without verified inventory evidence. "
          "An idea requiring new photos is valid and remains a pre-production Draft until assets are provided. "
          "Use varied exact neighborhoods/landmarks instead of generic city-level locations. "
          "Never reference another profile's media."
    )


def recent_titles(context: dict) -> tuple[str, ...]:
    """Titles this exact profile already has, newest first."""
    rows = list(context.get("recent") or []) + list(context.get("published") or [])
    titles = (str(row.get("candidate_title") or row.get("content_title") or "").strip() for row in rows)
    return tuple(dict.fromkeys(title for title in titles if title))


def _checklist(idea: dict) -> list[str]:
    raw = str(idea.get("required_assets") or idea.get("suggested_visuals") or "").strip()
    parts = [
        part.strip(" .;-")[:95] for part in re.split(r"[,;\n]+", raw)
        if part.strip(" .;-")
    ][:5]
    return parts or ["Capture an establishing shot and location-specific detail"]


def _is_location_match(location: str, asset: dict) -> bool:
    key = place_key(location)
    return bool(key) and key == asset.get("key")


def idea_sourcing_fields(idea: dict, context: dict) -> dict:
    mode = sourcing_mode(context.get("mode"))
    location = str(idea.get("primary_location") or idea.get("neighborhood_or_area") or "").strip()
    matched = [
        asset for asset in context.get("assets", [])
        if (asset.get("key") == _place(location) if context.get("photo_pool") else _is_location_match(location, asset))
    ]
    possible = [asset["id"] for asset in matched[:10 if context.get("photo_pool") else 8]]
    # These are suggestions only, never verified selections. The existing
    # explicit media attachment + ownership + rights gates remain decisive.
    readiness = (
        "Library candidates" if len(possible) >= 3 else
        "Partial" if possible else "Needs new media"
    )
    fields = {
        "Asset_Sourcing_Mode": mode,
        "Asset_Readiness": readiness,
        "Required_Asset_Checklist": _checklist(idea),
        "Suggested_Library_Asset_IDs": possible,
        "Verified_Library_Asset_IDs": [],
        "Sourcing_Topic_Key": topic_key(location),
    }
    if not context.get("available"):
        fields["Asset_Readiness"] = "Needs new media"
        fields["Suggested_Library_Asset_IDs"] = []
    return fields


def already_photographed(idea: dict, context: dict) -> bool:
    """New ideas promise places without photos; a place with photos is a refresh idea."""
    return context.get("mode") == "explore" and any(
        _is_location_match(str(idea.get("primary_location") or ""), asset) for asset in context.get("assets") or [])


def overused_topic(idea: dict, context: dict) -> bool:
    if context.get("mode") == "existing":
        return False
    location = place_key(idea.get("primary_location", ""))
    title = " ".join(_tokens(idea.get("candidate_title", "")))
    for named in context.get("overused") or []:
        key = place_key(named)
        if key and (key == location or (key == "vizcaya" and "vizcaya" in title.split())):
            return True
    return False
