"""Incident #2670: exact, publisher-fenced I3/I4 approval through Supabase only.

The user has already approved the saved Production Request in the Worker.
This module is NOT a general I3 webhook or an approval bypass. The Worker
must first authenticate tenant/brand, write Submitted and pass its exact
Production Request record id with the original Idea id. No direct user
route, no provider publishing or schedule release is enabled here.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone

from airtable.client import AirtableClient
from airtable.constants import PRODUCTION_REQUESTS_TABLE, SOURCE_CANDIDATES_TABLE
from config import load_settings
from supabase_pipeline import _rest

REC_ID = re.compile(r"rec[A-Za-z0-9]{14}\Z")
PROMOTION_ACTIONS = frozenset(("carousel_submit", "video_submit", "studio_promote"))
PROMOTION_KEYS = frozenset((
    "record_id", "production_request_record_id", "trigger_i4", "action", "decision",
    "production_content_type", "production_platforms", "include_voiceover",
    "include_background_music", "include_thumbnail", "voiceover_tail_seconds",
    "production_config_notes", "carousel_image_mode", "carousel_slide_count",
    "video_duration", "video_clip_count", "video_asset_mode", "platform_label",
))


def parse_recovery_promotion(payload):
    """Strict shape: no bulk, delete, tune, dry-run, test, or unowned I3 call."""
    if not isinstance(payload, dict) or set(payload) != {"extra"}:
        return None
    extra = payload.get("extra")
    if not isinstance(extra, dict) or set(extra) - PROMOTION_KEYS:
        return None
    if extra.get("trigger_i4") is not True:
        return None
    idea = extra.get("record_id")
    request_id = extra.get("production_request_record_id")
    if not isinstance(idea, str) or not REC_ID.fullmatch(idea):
        return None
    if not isinstance(request_id, str) or not REC_ID.fullmatch(request_id):
        return None
    action = extra.get("action")
    if action not in PROMOTION_ACTIONS:
        return None
    if action == "studio_promote" and extra.get("decision") != "approved":
        return None
    if action != "studio_promote" and "decision" in extra:
        return None
    if any(not isinstance(value, (str, bool)) for value in extra.values()):
        return None
    return request_id, idea


def _unpack(value, fallback):
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value) if isinstance(value, str) else fallback
    except (TypeError, ValueError):
        return fallback


def _restored_pending_variant_authority(fields, idea_fields, request_id, idea_id, items):
    """Only the exact owner-restored automatic draft and its original sources.

    Independent of the Worker queue clock and its capability negotiation.
    The restoration receipt is issued by the revision-fenced canonical RPC.
    Never interpret a manual mode, historic approval or arbitrary notes
    as authority to bypass the normal crop gate.
    """
    receipt = _unpack(idea_fields.get("Studio_Temporary_Manual_Release_5787"), {})
    if not isinstance(receipt, dict):
        return False
    selected = receipt.get("selected_ids")
    profile = idea_fields.get("Content_Profile")
    masters = _unpack(fields.get("Studio_Master_Assets_JSON"), [])
    notes = str(fields.get("Production_Notes") or "")
    try:
        release = datetime.fromisoformat(str(receipt.get("released_at")).replace("Z", "+00:00"))
        valid_time = release.tzinfo is not None and release <= datetime.now(timezone.utc)
        pauses = re.findall(r"^ez-photo-manage-pause=([^\n]+)$", str(idea_fields.get("Production_Config_Notes") or ""), re.I | re.M)
        paused = any(datetime.fromisoformat(v.strip().replace("Z", "+00:00")) > datetime.now(timezone.utc) for v in pauses)
    except (TypeError, ValueError):
        return False
    expected = {(p, t, "9:16") for p, t in (
        ("Facebook", "Reel"), ("Facebook", "Story"), ("Instagram", "Reel"),
        ("Instagram", "Story"), ("TikTok", "Video Draft"), ("YouTube", "Short"))}
    return (
        receipt.get("schema") == "studio.temporary-manual-release.1"
        and receipt.get("authorization") == "owner_confirmed_temporary_batch_20261231"
        and receipt.get("owner_record_id") == "recaKAksAFrEv21RO"
        and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", str(receipt.get("audit_id") or ""))
        and valid_time and not paused
        and receipt.get("idea_id") == idea_id and receipt.get("request_id") == request_id
        and isinstance(profile, list) and len(profile) == 1 and REC_ID.fullmatch(str(profile[0]))
        and receipt.get("profile_id") == profile[0]
        # The migrated request lacks a separate typed profile FK; sole
        # typed Idea ownership is checked below. A conflicting projection
        # is not a hollow one and must always fail closed.
        and (fields.get("Content_Profile") in (None, []) or fields.get("Content_Profile") == profile)
        and idea_fields.get("Candidate_Status") == "Approved"
        and not idea_fields.get("Studio_Selected_VO_Receipt") and not idea_fields.get("Studio_Selected_VO_Pending")
        and idea_fields.get("Studio_Photo_Wait_Status") in (None, "", "Not Needed")
        and fields.get("Studio_Variant_Status") in (None, "", "None", "Preparing", "Not Started")
        and (fields.get("Studio_Production_Job_JSON") in (None, "") or
             _unpack(fields.get("Studio_Production_Job_JSON"), None) == {})
        and fields.get("Master_Content_Type") == "Vertical Short Video"
        and re.search(r"(?:^|\s)origin=prepare-to-review(?:\s|$)", notes)
        and not re.search(r"factory[-_ ]revision|origin=(?:finished-video|az-finished-video|vibe-cut|story-first|scripted-short)", notes, re.I)
        and isinstance(selected, list) and 2 <= len(selected) <= 12
        and all(isinstance(x, str) and REC_ID.fullmatch(x) for x in selected)
        and len(set(selected)) == len(selected)
        and idea_fields.get("Studio_Matched_Media_Assets") == selected
        and len(items) == 6 and {(x.get("platform"), x.get("output_type"), x.get("aspect_ratio")) for x in items} == expected
        and isinstance(masters, list) and len(masters) == len(selected)
        and all(isinstance(x, dict) and x.get("media_asset_record_id") == mid
                and str(x.get("google_drive_file_id") or "").strip()
                and str(x.get("mime_type") or "").lower().startswith("image/") for x, mid in zip(masters, selected))
        and len({str(x.get("google_drive_file_id") or "").strip() for x in masters}) == len(selected)
    )


def validate_recovery_promotion_authority(request_id, idea_id, *,
                                          client=None, rest=None, automatic_only=False, pending_variants=False):
    """Second check INSIDE the cross-process governor lease, before I3 writes."""
    client = client or AirtableClient()
    request_row = client.get_record(PRODUCTION_REQUESTS_TABLE, request_id)
    fields = request_row.get("fields") or {}
    if str(fields.get("Request_Status") or "") != "Submitted":
        raise ValueError("approval_not_submitted")
    if automatic_only and (fields.get("Active") is not True or
            not re.search(r"(?:^|\s)origin=(?:autonomous|prepare-to-review)(?:\s|$)", str(fields.get("Production_Notes") or ""), re.I) or
            re.search(r"factory[-_ ]revision", str(fields.get("Production_Notes") or ""), re.I) or
            fields.get("Studio_Production_Handoff_Receipt")):
        raise ValueError("canonical_automatic_request_not_eligible")
    if fields.get("Test_Run_ID"):
        raise ValueError("test_mode_promotion_not_allowed")
    if fields.get("Idea_Candidate") != [idea_id]:
        raise ValueError("idea_does_not_own_request")
    if fields.get("Promoted_Content_Item"):
        raise ValueError("approval_already_has_content")
    for column in ("Studio_Master_Asset_Status", "Studio_Output_Plan_Status") + (() if pending_variants else ("Studio_Variant_Status",)):
        if fields.get(column) != "Ready":
            raise ValueError("approval_media_not_ready")

    plan = _unpack(fields.get("Studio_Output_Plan_JSON"), {})
    manifest = _unpack(fields.get("Studio_Variant_Manifest_JSON"), {})
    items = plan.get("items") if isinstance(plan, dict) else None
    assets = manifest.get("assets") if isinstance(manifest, dict) else None
    if not isinstance(items, list) or not items or any(not isinstance(x, dict) for x in items):
        raise ValueError("saved_media_plan_missing")
    if not pending_variants:
        if not isinstance(items, list) or not items or not isinstance(assets, list) or not assets:
            raise ValueError("saved_media_plan_missing")
        required = {str(item.get("aspect_ratio") or "") for item in items if isinstance(item, dict)}
        if not required or "" in required or not manifest.get("plan_complete"):
            raise ValueError("saved_media_plan_incomplete")
        if int(manifest.get("plan_ready_count") or 0) != int(manifest.get("plan_target_count") or -1):
            raise ValueError("saved_variants_not_ready")
        if any(not isinstance(item, dict) or
               not all((item.get("variants") or {}).get(ratio, {}).get("google_drive_file_id")
                       and (item.get("variants") or {}).get(ratio, {}).get("media_asset_record_id")
                       for ratio in required)
               for item in assets):
            raise ValueError("saved_variant_authority_incomplete")

    idea = client.get_record(SOURCE_CANDIDATES_TABLE, idea_id)
    idea_fields = idea.get("fields") or {}
    if automatic_only and (idea_fields.get("Studio_Production_Mode") != "automatic" or
            idea_fields.get("Studio_Production_Source") != "idea" or
            idea_fields.get("Studio_Hold_At") or idea_fields.get("Test_Run_ID") or
            not str(idea_fields.get("Idea_Summary") or "").strip() or len(items) > 20):
        raise ValueError("canonical_automatic_idea_not_eligible")
    if str(idea_fields.get("Candidate_Status") or "") not in ("Generated", "Approved"):
        raise ValueError("idea_status_not_eligible")
    if idea_fields.get("Promoted_Content_Record_ID") or idea_fields.get("Content Items"):
        raise ValueError("idea_already_promoted")

    restored_pending = bool(pending_variants and automatic_only and
        _restored_pending_variant_authority(fields, idea_fields, request_id, idea_id, items))
    if pending_variants and not restored_pending:
        # No general source bypass: exact automatic selected-media receipt,
        # source identity and approved six-video route only. The Producer
        # independently performs normal crop/manifest/stamp validation.
        receipt = _unpack(idea_fields.get("Studio_Selected_VO_Receipt"), {})
        source = _unpack(idea_fields.get("Studio_Automatic_Selected_VO_Source"), {})
        arming = _unpack(idea_fields.get("Studio_Idea_Arming_Receipt"), {})
        masters = _unpack(fields.get("Studio_Master_Assets_JSON"), [])
        if not all(isinstance(x,dict) for x in (receipt,source,arming)):
            raise ValueError("canonical_pending_variant_authority_invalid")
        selected = receipt.get("selected_ids")
        try:
            armed_at, qualified_at, accepted_at = (datetime.fromisoformat(str(v).replace("Z","+00:00")) for v in
                (arming.get("armed_at"),source.get("source_revision"),receipt.get("accepted_at")))
            valid_times = all(t.tzinfo is not None for t in (armed_at,qualified_at,accepted_at)) and armed_at <= qualified_at <= accepted_at
        except (TypeError,ValueError):
            valid_times = False
        profile = idea_fields.get("Content_Profile")
        revision_pattern = r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"
        expected = {(p, t, "9:16") for p, t in (
            ("Facebook", "Reel"), ("Facebook", "Story"), ("Instagram", "Reel"),
            ("Instagram", "Story"), ("TikTok", "Video Draft"), ("YouTube", "Short"))}
        notes = str(fields.get("Production_Notes") or "")
        revision = receipt.get("selection_revision") or ""
        if (not automatic_only or idea_fields.get("Candidate_Status") != "Approved"
                or fields.get("Studio_Variant_Status") not in (None, "", "None", "Preparing", "Not Started")
                or not isinstance(selected, list) or not 2 <= len(selected) <= 10
                or any(not isinstance(x,str) or not REC_ID.fullmatch(x) for x in selected)
                or len(set(selected)) != len(selected)
                or receipt.get("schema") != "studio.selected-vo.1"
                or receipt.get("request_id") != request_id
                or not REC_ID.fullmatch(str(receipt.get("actor_id") or ""))
                or not valid_times or not re.fullmatch(revision_pattern, str(revision))
                or not re.fullmatch(revision_pattern, str(arming.get("selection_revision") or ""))
                or not isinstance(profile,list) or len(profile)!=1 or arming.get("profile_id")!=profile[0]
                or source.get("selection_policy")!="eligible-distinct-originals-quality-first-stable-order"
                or type(source.get("required")) is not int or not 2<=source["required"]<=len(selected)
                or ("[selected-vo-intake.1] " + ",".join(selected)) not in notes.splitlines()
                or ("[selected-vo-revision.1] " + str(revision)) not in notes.splitlines()
                or not isinstance(source,dict) or source.get("schema") != "studio.automatic-selected-vo-source.1"
                or source.get("intent_id") != revision or source.get("selected_ids") != selected
                or source.get("collected_ids") != selected or source.get("excluded_ids") != []
                or not isinstance(arming,dict) or arming.get("schema") != "studio.idea-arming.1"
                or arming.get("source") != "library_selection_ready" or arming.get("idea_id") != idea_id
                or arming.get("selected_ids") != selected or arming.get("request_id") is not None
                or idea_fields.get("Studio_Candidate_Auto_Assigned_Ids") != selected
                or idea_fields.get("Verified_Library_Asset_IDs") != selected
                or len(items) != 6 or {(x.get("platform"),x.get("output_type"),x.get("aspect_ratio")) for x in items} != expected
                or not isinstance(masters,list) or len(masters) != len(selected)
                or any(not isinstance(x,dict) or x.get("media_asset_record_id") != mid
                       or not str(x.get("google_drive_file_id") or "").strip()
                       or not str(x.get("mime_type") or "").lower().startswith("image/")
                       for x,mid in zip(masters,selected))):
            raise ValueError("canonical_pending_variant_authority_invalid")

    settings = load_settings()
    query = ("production_requests?airtable_record_id=eq." + request_id +
             "&select=id,idea_candidate_id,promoted_content_item_id&limit=2")
    getter = rest or (lambda path: _rest(settings, path, "GET"))
    owners = getter(query)
    if not isinstance(owners, list) or len(owners) != 1:
        raise ValueError("canonical_request_not_unique")
    owner = owners[0]
    if owner.get("promoted_content_item_id"):
        raise ValueError("canonical_content_already_promoted")
    candidate_rows = getter(
        "idea_candidates?airtable_record_id=eq." + idea_id + "&select=id&limit=2"
    )
    if not isinstance(candidate_rows, list) or len(candidate_rows) != 1:
        raise ValueError("canonical_idea_not_unique")
    if owner.get("idea_candidate_id") != candidate_rows[0].get("id"):
        raise ValueError("canonical_request_idea_mismatch")
    if automatic_only:
        # Verify sole open request via exact typed FK; never infer ownership
        # from a compatibility projection or from the R2 job.
        open_requests = getter("production_requests?idea_candidate_id=eq." + candidate_rows[0]["id"] +
            "&request_status=in.(Draft,Ready,Submitted,Promoted)&or=(publish_status->>Active.is.null,publish_status->>Active.eq.true)&select=id&limit=2")
        if not isinstance(open_requests, list) or len(open_requests) != 1 or open_requests[0].get("id") != owner["id"]:
            raise ValueError("canonical_automatic_request_not_unique")
    destinations = getter(
        "production_request_outputs?production_request_id=eq." + owner["id"] +
        "&enabled=eq.true&select=platform,output_type,aspect_ratio,platform_output_id&limit=" +
        ("21" if automatic_only else "101")
    )
    if not isinstance(destinations, list) or not destinations or len(destinations) > 100:
        raise ValueError("no_enabled_saved_outputs")
    expected = {(x.get("platform"), x.get("output_type"), x.get("aspect_ratio"))
                for x in items}
    actual = {(x.get("platform"), x.get("output_type"), x.get("aspect_ratio"))
              for x in destinations}
    if len(destinations) != len(expected) or actual != expected:
        raise ValueError("saved_plan_output_mismatch")
    if any(x.get("platform_output_id") for x in destinations):
        raise ValueError("existing_platform_link_requires_readback")
    return {"request_id": request_id, "idea_id": idea_id, "enabled": len(destinations)}

