"""Bounded, independently timed narration for generated companion Stories."""
from __future__ import annotations

import hashlib
import json
import logging
import math
import re

import requests

from airtable.constants import CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE
from audio.speech_activity import probe_max_volume_db
from audio.voiceover_duration import probe_audio_duration_bytes, probe_audio_duration_url
from render.fields import field, field_str, first_linked_id, parse_json_field

RECEIPT = "Studio_Story_Voiceover_Receipt_JSON"
logger = logging.getLogger(__name__)

class StoryVoiceoverError(RuntimeError):
    pass

def is_story(output):
    return any(field_str(output,k).lower()=="story" for k in ("Studio_Output_Type","Output_Type","Format"))

def needs_story_voiceover(output):
    return (is_story(output) and field_str(output,"Output_Filename").startswith("studio-")
            and field_str(output,"Studio_Effective_Voiceover_Mode").lower() in {"yes","true","1"})

def story_text(script, max_words=20):
    # Never truncate a word or a sentence. Prefer the first complete concise
    # sentence, which normally describes the first image of the companion.
    # A period embedded inside an initialism (U.S., a.m.) is not a
    # sentence boundary. Require whitespace or end of input after punctuation;
    # the previous character-class split returned the incomplete "continental U.".
    for sentence in re.findall(r".+?[.!?]+(?=\s|$)", str(script or "").strip(), flags=re.S):
        s=" ".join(sentence.split())
        if 3<=len(s.split())<=max_words:
            return s
    raise StoryVoiceoverError("Story needs a complete concise narration sentence")

def story_seconds(output):
    manifest=parse_json_field(field(output,"Selected_Assets_JSON")) or {}
    try:
        planned=int(manifest.get("target_total_frames") or field(output,"Render_Total_Frames") or 0)
    except (AttributeError,ValueError,TypeError):
        planned=0
    if not 120<=planned<=450:
        raise StoryVoiceoverError("Story source duration is not independently planned")
    return planned/30

def fingerprint(parent_id,voice_id,text,seconds):
    return hashlib.sha256(json.dumps([parent_id,voice_id,text,seconds],separators=(",",":")).encode()).hexdigest()

def checked_voice(data,cap):
    duration=probe_audio_duration_bytes(data)
    peak=probe_max_volume_db(data)
    # Owner policy: short speech is a creative review decision, not a
    # technical render blocker. Keep decode/audibility and timeline fit.
    if (duration is None or not math.isfinite(duration) or not 0 < duration <= cap-0.1
            or peak is None or not math.isfinite(peak) or peak < -18):
        raise StoryVoiceoverError("Story narration must be audible and finish within its own timeline")
    return round(duration,3)

def exact_story_snapshot(output, parent_id):
    if (first_linked_id(field(output, "Content_Item")) != parent_id
            or not needs_story_voiceover(output)
            or field_str(output, "Remotion_Job_ID") or field_str(output, "Final_File_URL")):
        raise StoryVoiceoverError("Story revision or render ownership changed")
    return tuple(field_str(output, name) for name in (
        "Output_Filename", "Voiceover_URL", "Studio_Effective_Voiceover_Mode",
        "Studio_Effective_Background_Music_Mode", "Render_Total_Frames",
        "Selected_Assets_JSON", "Render_Clip_List_JSON", "Output_Caption", "Output_Hashtags",
    ))



STORY_MISSING_SENTENCE = "Studio Story narration integrity guard: Story needs a complete concise narration sentence"


STORY_STORAGE_GUARD = "Studio Story narration integrity guard: Story narration storage existence not safely resolved"


STORY_VERIFIED_CACHE_ERROR = "Studio Story narration integrity guard: Story narration cache unavailable; refuse duplicate paid attempt"


STORY_BINDING_CACHE_ERRORS = {
    "Studio Story narration integrity guard: Story changed before narration binding",
    "Studio Story narration integrity guard: New Story narration binding readback or canonical voice changed",
}

STORY_CACHE_ERRORS = STORY_BINDING_CACHE_ERRORS | {
    STORY_VERIFIED_CACHE_ERROR,
    "Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt",
    "Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation",
}


def pending_parent_story_handoff(client, output, parent):
    """The original ordinary producer, not independent R4, owns parent P2.

    Only defer untouched unapproved Stories from the exact promoted automatic
    photo-sequence producer before its stamp checkpoint completes. A pending
    dependency is not a narration integrity failure. No canonical writes.
    """
    if (not parent or not parent.get("id") or not needs_story_voiceover(output)
            or field_str(parent, "Voiceover_URL")
            or field_str(output, "Voiceover_URL") or field_str(output, RECEIPT)
            or first_linked_id(field(output, "Content_Item")) != parent["id"]
            or field_str(output, "Output_Status") != "In Production"
            or field(output, "Do_Not_Publish") is not False
            or field(output, "Auto_Publish_Enabled") is True
            or field_str(output, "Review_Status") not in {"", "Pending Review", "Review Sent"}
            or any(field_str(output, k) for k in (
                "Test_Run_ID", "Production_Approved_At", "Published_At", "Platform_Post_URL",
                "Remotion_Job_ID", "Final_File_URL", "Studio_Scheduled_At",
                "YouTube_Scheduled_Publish_At", "Scheduled_Post_Date", "Publish_Hold_Reason"))):
        return False
    from studio_produce.story_generation_claim import _authority, _exact, _rest, RECORD
    from studio_produce.workload_governor import AdmissionDeferred
    from uuid import UUID
    if not RECORD.fullmatch(str(output.get("id") or "")) or not RECORD.fullmatch(parent["id"]):
        return False
    try:
        settings = _authority(client)
        content = _exact(settings, "content_items", parent["id"],
            "id,airtable_record_id,production_request_id,content_profile_id,extras")
        row = _exact(settings, "platform_outputs", output["id"],
            "airtable_record_id,content_item_id,content_profile_id,studio_output_type,"
            "output_status,review_status,do_not_publish,auto_publish_enabled,"
            "production_approved_at,published_at,platform_post_url,remotion_job_id,final_file_url,"
            "scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at")
        if (not content.get("id") or not content.get("content_profile_id")
                or row.get("content_item_id") != content["id"]
                or row.get("content_profile_id") != content["content_profile_id"]
                or row.get("studio_output_type") != "Story"
                or row.get("output_status") != "In Production"
                or row.get("review_status") not in {None, "", "Pending Review", "Review Sent"}
                or row.get("do_not_publish") is not False or row.get("auto_publish_enabled") is True
                or any(row.get(k) for k in ("production_approved_at", "published_at", "platform_post_url",
                    "remotion_job_id", "final_file_url", "scheduled_post_date", "studio_scheduled_at",
                    "youtube_scheduled_publish_at"))):
            return False
        request_id = content.get("production_request_id")
        if not request_id:
            return False
        if str(UUID(str(request_id))) != request_id:
            return False
        rows = _rest(settings, "production_requests?id=eq." + request_id +
            "&select=id,promoted_content_item_id,request_status,production_notes,production_job,publish_status&limit=2", "GET")
        if not isinstance(rows, list) or len(rows) != 1:
            raise AdmissionDeferred("Story parent production request readback unavailable")
        request = rows[0]
        job = request.get("production_job") or {}
        modes = request.get("publish_status") or {}
        if (request.get("id") != request_id or request.get("promoted_content_item_id") != content["id"]
                or request.get("request_status") != "Promoted" or request.get("production_notes") != "origin=autonomous"
                or not isinstance(job, dict) or not isinstance(modes, dict)
                or modes.get("Test_Run_ID") or modes.get("Script_Mode") != "AI decides"
                or str(modes.get("Voiceover_Mode") or "").lower() != "yes"
                or not job.get("job_id") or job.get("route") != "uploaded:photo_sequence"
                or job.get("step") not in {"themes", "script", "audio", "stamp"}
                or job.get("paused") or job.get("error")):
            return False
        # If P2 completed between reads, ask R4 to reload the fresh parent
        # instead of feeding its stale empty snapshot into narration synthesis.
        return True
    except (OSError, RuntimeError, ValueError, TypeError, requests.RequestException) as exc:
        raise AdmissionDeferred("Story parent handoff readback unavailable") from exc


def binding_cache_receipt(output, parent_id):
    """Binding failures may reuse only their own checksum-bound v1 receipt."""
    receipt = parse_json_field(field(output, RECEIPT)) or {}
    return (isinstance(receipt, dict) and receipt.get("state") in {"prepared", "verified"}
            and receipt.get("provenance_version") == 1
            and bool(receipt.get("claim_token"))
            and bool(re.fullmatch(r"[a-f0-9]{64}", str(receipt.get("fingerprint") or "")))
            and bool(re.fullmatch(r"[a-f0-9]{64}", str(receipt.get("sha256") or "")))
            and receipt.get("url") == f"https://media.chicagoshining.com/studio/previews/story-voiceover/{parent_id}/{receipt['fingerprint']}.mp3")


# Exact paused Story cache candidates, authenticated inventory 46161305343.
# These two specific outputs must never use paid regeneration, even if a
# receipt disappears during an existing render-stage continuation.
EXACT_3159_CACHED_STORIES = {
    "recLzYh6rylP7ghEy": "rec7Pz6dVvZpnDMjT",
    "recRyS2Gsy8uh10ND": "recm83Z4R3CdpgQrI",
}


def exact_3159_cache_receipt(output, parent_id, receipt):
    if (EXACT_3159_CACHED_STORIES.get(output.get("id")) != parent_id
            or field(output, "Do_Not_Publish") is not True
            or field(output, "Auto_Publish_Enabled") is not False
            or not isinstance(receipt, dict)
            or receipt.get("state") not in {"failed", "verified"}):
        return False
    digest, sha = receipt.get("fingerprint"), receipt.get("sha256")
    return bool(re.fullmatch(r"[a-f0-9]{64}", str(digest or ""))
                and re.fullmatch(r"[a-f0-9]{64}", str(sha or ""))
                and receipt.get("url") == f"https://media.chicagoshining.com/studio/previews/story-voiceover/{parent_id}/{digest}.mp3")


# Exact parked cohort with confirmed original R2 checksums (audit 45616089704).
# These holds remain set throughout rendering and final human review.
HELD_CACHE_RECOVERY = {
    **EXACT_3159_CACHED_STORIES,
    "recDH1TiBHlR3kJ85": "recAdiURMeoS8VJnJ",
    "recqs15ffqAvC0bU7": "recAdiURMeoS8VJnJ",
    "recoheiAMq2vG48V3": "rec9qS53G7HDoyCL5",
    "reccgtEdV1EKo4Hlp": "rec9qS53G7HDoyCL5",
    "rec0suYTujG4dje1R": "rec3fNJ6QgaL7EMBn",
    "recmx1yk1C8iZBDM1": "rec3fNJ6QgaL7EMBn",
    "recp6KQO7fJMvSzI2": "rec1IvSP9aGeOQRfd",
    "recZYUkGnBDBJrsDf": "rec1IvSP9aGeOQRfd",
    "recjqFCCxBroLyoQJ": "reccVyNLdmJJeI8hG",
    "recjhiYhg1ECvZUHo": "reccVyNLdmJJeI8hG",
    "rec72bKqmIjLMs1gI": "recG0b34XYwYWggTp",
    "recRI9JfNjjhLLo2m": "recG0b34XYwYWggTp",
}


# Exact eight storage-guard parents: positive-control HEAD audit 46151753193.
# A prior absence is NOT a current storage authorization. Normal R4 repeats
# exact live absence and the durable sibling claim before its first paid call.
HELD_STORAGE_RECOVERY = {
    "recZVRMvmIYwTwKTd": ("rec98yS7Pl7tAAqih", "409cd89bc52e929c6dbd57d0f11d2acfa1673446ccb7ddc03c4d448e4ac7a9b6"),
    "recvUWDcO2Y2L0MK1": ("rec98yS7Pl7tAAqih", "409cd89bc52e929c6dbd57d0f11d2acfa1673446ccb7ddc03c4d448e4ac7a9b6"),
    "recONsGlBKsE8VTdP": ("recbjg7rXQCiA6DzY", "1aae9a3cef8cc1fefb95b70155656760dc993e3252d348f746d94d50dedea852"),
    "recKwClsbFCOJaKbC": ("recbjg7rXQCiA6DzY", "1aae9a3cef8cc1fefb95b70155656760dc993e3252d348f746d94d50dedea852"),
    "receOfwtyngfyCboh": ("rec0gE5IoTuSoqy5E", "cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7"),
    "recgCPmQEWy5cA5Nw": ("rec0gE5IoTuSoqy5E", "cae8fcf0c3e661c0ba84af5bde37630b8ca97b0d6fdf28e5edad6c8352ee9cc7"),
    "recv8TRI6cYAwF1AF": ("rec1LmWHV6VvfdXp0", "eb8b53dd293d30b2330452d2ee4b4a3ceb71314ab182a9d6668bfb884702acff"),
    "recqIuVlct8IMs56a": ("rec1LmWHV6VvfdXp0", "eb8b53dd293d30b2330452d2ee4b4a3ceb71314ab182a9d6668bfb884702acff"),
    "reczMVFz209yngV1H": ("recKTD3ZnQpNxxvgH", "37166e6ba347f88dd0f88ea6b8c82cd9d4f23e41c3b65ab2f05218c4bc14e4b1"),
    "recCypRwiZF4xHMgE": ("recKTD3ZnQpNxxvgH", "37166e6ba347f88dd0f88ea6b8c82cd9d4f23e41c3b65ab2f05218c4bc14e4b1"),
    "reclCt4yPUBDhPR9Y": ("recQnOwB4Qg9FHIup", "44025e7f5c36ee7be229c8bfc18f8a50c5a05956da5418d6c2ba41a3d0552ccb"),
    "recfrU5PjR5d5VwsR": ("recQnOwB4Qg9FHIup", "44025e7f5c36ee7be229c8bfc18f8a50c5a05956da5418d6c2ba41a3d0552ccb"),
    "recRHAB4dpThNs7TT": ("recrUkXlSXxtwztFU", "9a31e2e854846221b3f4db01c744b95fbb20e144e2285a34a0f531be02f3ae59"),
    "recewgpHg6l7SI344": ("recrUkXlSXxtwztFU", "9a31e2e854846221b3f4db01c744b95fbb20e144e2285a34a0f531be02f3ae59"),
    "recihZZobVTvXDuer": ("recsusqK58K0eP6z3", "20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9"),
    "rec5wWC93FYeXiqRR": ("recsusqK58K0eP6z3", "20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9"),
    "recBOQEGqk0lgF4HF": ("recs0vBdT1jmUIWL0", "0879d727fc0930051e9ef72a5489617991708e6aa34b323f510780d09b21685c"),
    "reckFi5S3Ynrxxggl": ("recs0vBdT1jmUIWL0", "0879d727fc0930051e9ef72a5489617991708e6aa34b323f510780d09b21685c"),
}


# Exact complete independent opening clause of current parent script; only
# these two unapproved companion Stories receive this shorter narration.
_CONCISE_3159_IDS = {"recZVRMvmIYwTwKTd", "recvUWDcO2Y2L0MK1"}
_CONCISE_3159_SOURCE = "Make the most of a CTA day pass and roam Chicago—bounce between neighborhoods, grab bites, and catch skyline views, all on one ticket 🚇 Save this for your next city day and drop your favorite stop in the comments."
_CONCISE_3159_TEXT = "Make the most of a CTA day pass and roam Chicago."


# Exact unapproved companion Story revisions, verified against canonical
# profile, source asset and original copy after incident 3159. The parent
# script and its already-approved siblings are intentionally not rewritten.
MARKET_STORY_REVISIONS = {
    "recsusqK58K0eP6z3": {
        "outputs": ["recihZZobVTvXDuer","rec5wWC93FYeXiqRR"],
        "previous_fingerprint": "1ac49c7889651b2a56fea685f1caf58aad4c6af2bf6ec184ac3586ecb4d8f236",
        "fingerprint": "20ce6514c9de91ab392c2625283c31be43f2fe64119e51e4762537e25581dbe9",
        "source": "Chicago’s Union Station is a masterclass in Art Deco—glimmering brass, geometric stonework, and that iconic Great Hall glow. Even in quick moments, the details tell a story of travel’s golden age. Save this for your next architecture walk and tell us your favorite Deco detail!",
        "old_caption": "Chicago’s Union Station is a masterclass in Art Deco—glimmering brass, geometric stonework, and that iconic Great Hall glow. Even in quick moments, the details tell a story of travel’s golden age.\nSave this for your next architecture walk and tell us your favorite Deco detail!\n\n#Chicago #UnionStation #ArtDeco #Architecture #Travel",
        "text": "Look closer at Los Angeles Union Station, where geometric details and graceful arches make every arrival memorable.",
        "caption": "Look closer at Los Angeles Union Station. Discover its geometric details and graceful arches on your next downtown LA architecture walk. Save this stop for your next visit.\n\n#LosAngeles #UnionStation #ArtDeco #DowntownLA #Architecture",
        "clip": ["Los-Angeles-Union-Station-11__9x16__fill-crop-v2.jpg","rec6rAQttG3BQcBr1","1cc04717e008442381","1bk0EOa7xDlwEYeugsJDsBbENOMVbUddV"],
    },
    "recs0vBdT1jmUIWL0": {
        "outputs": ["recBOQEGqk0lgF4HF","reckFi5S3Ynrxxggl"],
        "previous_fingerprint": "7b90b68508c2a93a8744a4b2f63a6386a642e4d8eca56e649a799b9ba9d9100d",
        "fingerprint": "0879d727fc0930051e9ef72a5489617991708e6aa34b323f510780d09b21685c",
        "source": "Why did Wynwood Walls matter? Because it proved street art could be a living museum—open-air, ever-changing, and for everyone. That spark reshaped how we experience murals in cities like Chicago, turning alleys and walls into must-see galleries. Save this to inspire your next art walk and tell us your favorite mural spot.",
        "old_caption": "Why did Wynwood Walls matter? Because it proved street art could be a living museum—open-air, ever-changing, and for everyone. That spark reshaped how we experience murals in cities like Chicago, turning alleys and walls into must-see galleries. Save this to inspire your next art walk and tell us your favorite mural spot.\n\n#Chicago #StreetArt #UrbanCulture #TravelReels #ArtLovers",
        "text": "Wynwood Walls turns Miami street art into an open-air gallery, where murals bring color to every corner.",
        "caption": "Explore Wynwood Walls in Miami, where street art transforms an open-air gallery into a colorful celebration of creativity. Save this stop for your next Wynwood art walk.\n\n#Miami #WynwoodWalls #Wynwood #StreetArt #VisitMiami",
        "clip": ["Wynwood-Walls-13__9x16__fill-crop-v2.jpg","recrzwFYGHdK7SWdm","8b6e66e5b2ee489996","1y2Vg_IyD44nZOon3s7USJlM7zjhxSpdw"],
    },
}


def market_story_revision(output, parent):
    ident = output.get("id")
    matches = [(pid, spec) for pid, spec in MARKET_STORY_REVISIONS.items() if ident in spec["outputs"]]
    if not matches:
        return None
    pid, spec = matches[0]
    manifest = parse_json_field(field(output, "Selected_Assets_JSON")) or {}
    clips = manifest.get("selected_clips") if isinstance(manifest, dict) else None
    keys = ("asset_name", "media_asset_record_id", "source_asset_id", "google_drive_file_id")
    caption = field_str(output, "Output_Caption")
    hashtags = field_str(output, "Output_Hashtags")
    own = parse_json_field(field(output, RECEIPT)) or {}
    if (parent.get("id") != pid or not held_storage_identity(output, parent)
            or field_str(output, "Publish_Hold_Reason") != "Music duration not verified; repair before rendering."
            or field_str(parent, "Voiceover_Script") != spec["source"]
            or not isinstance(clips, list) or len(clips) != 1 or not isinstance(clips[0], dict)
            or [clips[0].get(k) for k in keys] != spec["clip"]
            or caption not in (spec["old_caption"], spec["caption"])
            or hashtags != caption.rsplit("\n\n",1)[-1]
            or (own and (not isinstance(own, dict) or own.get("fingerprint") != spec["fingerprint"]))
            or (caption == spec["caption"] and (own.get("state") != "verified"
                 or own.get("text") != spec["text"]))):
        raise StoryVoiceoverError("Audited market Story source, copy, hold or receipt changed")
    return spec


# Exact source-bound revision of the one surviving Gantry Plaza Story.
# Historical paid attempts for the old script were ambiguous; never replay
# that fingerprint. The owner authorized recovery of this existing output only.
GANTRY_PARENT = "rec4dPzGEJe0WbZpv"
GANTRY_OUTPUT = "recGIBxhrpFsFmOId"
GANTRY_SOURCE = "Manhattan glows from Queens. Take a closer look at the scene and notice the details that stand out."
GANTRY_TEXT = "Watch Manhattan glow across the East River from Gantry Plaza in Queens."
GANTRY_CAPTION = "Golden-hour views from Gantry Plaza State Park in Long Island City, Queens. Save this waterfront stop for your next New York City skyline walk.\n\n#NYC #GantryPlaza #LongIslandCity #Queens #NewYorkCity"
GANTRY_CLIP = ("Gantry-Plaza-State-Park-5__9x16__fill-crop-v2.jpg","recsuMTFNjxQt7CzS","d5cdc0a5f45b44f3be","1lcwH0Ote_NK70j6H9S9dniyd3vPH5FPB")
GANTRY_URL = "https://media.chicagoshining.com/studio/previews/item4/recWz4cmYNpDuxbsy/2853-gantry-verified-v1.jpg"


def gantry_story_identity(output, parent, *, now=None):
    from datetime import datetime, timezone
    if output.get("id") != GANTRY_OUTPUT or not parent or parent.get("id") != GANTRY_PARENT:
        return False
    try:
        date = datetime.fromisoformat(field_str(output,"Scheduled_Post_Date").replace("Z","+00:00"))
        legacy_raw = field_str(output,"Production_Approved_At")
        legacy = datetime.fromisoformat(legacy_raw.replace("Z","+00:00")) if legacy_raw else None
        if (date != datetime.fromisoformat("2026-12-23T00:33:00+00:00")
                or date <= (now or datetime.now(timezone.utc))
                or (legacy is not None and legacy != datetime.fromisoformat("2026-11-26T05:38:49.928+00:00"))):
            return False
    except (TypeError,ValueError):
        return False
    manifest = parse_json_field(field(output,"Selected_Assets_JSON")) or {}
    clips = manifest.get("selected_clips") if isinstance(manifest,dict) else None
    if not isinstance(clips,list) or len(clips)!=1 or not isinstance(clips[0],dict):
        return False
    clip=clips[0]
    actual=parse_json_field(field(output,"Render_Clip_List_JSON"))
    own=parse_json_field(field(output,RECEIPT)) or {}
    expected=fingerprint(GANTRY_PARENT,"hv8WzBOrsvuSUeIQGOCM",GANTRY_TEXT,10.0)
    return (first_linked_id(field(output,"Content_Item"))==GANTRY_PARENT
        and needs_story_voiceover(output)
        and field_str(parent,"Voiceover_Script")==GANTRY_SOURCE
        and field_str(output,"Studio_Gantry_Recovery_Revision")=="2853-gantry-verified-v1"
        and field_str(output,"Output_Status") in {"In Production","Ready for Review"}
        and field_str(output,"Review_Status") in {"","Pending Review","Review Sent"}
        and field_str(output,"Publish_Status")=="Not Ready"
        and field(output,"Do_Not_Publish") is False
        and field(output,"Auto_Publish_Enabled") is False
        and not any(field_str(output,k) for k in ("Studio_Scheduled_At","YouTube_Scheduled_Publish_At",
            "Published_At","Platform_Post_ID","Platform_Post_URL","Manual_Published_URL","Platform_Media_ID",
            "Platform_Publish_Response","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At",
            "Publish_Locked_At","IG_Story_Container_ID","IG_Story_Post_ID"))
        and all(field_str(output,k) in {"","0"} for k in ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count"))
        and field_str(output,"Output_Caption").replace("\\n","\n")==GANTRY_CAPTION
        and field_str(output,"Output_Hashtags")==GANTRY_CAPTION.rsplit("\n\n",1)[-1]
        and tuple(clip.get(k) for k in ("asset_name","media_asset_record_id","source_asset_id","google_drive_file_id"))==GANTRY_CLIP
        and clip.get("url")==clip.get("src")==GANTRY_URL
        and str(manifest.get("target_total_frames"))=="300"
        and field_str(output,"Render_Total_Frames")=="300"
        and isinstance(actual,list) and len(actual)==1 and isinstance(actual[0],dict)
        and actual[0].get("url")==actual[0].get("src")==GANTRY_URL
        and actual[0].get("mediaAssetRecordId")==GANTRY_CLIP[1]
        and str(actual[0].get("durationFrames"))=="300"
        and isinstance(own,dict)
        and (not own or (own.get("fingerprint")==expected
            and own.get("state") in {"generating","prepared","verified","failed"})))


# Exact source-bound recovery of two title-only LA companion Stories.
# Their long-form siblings and parent script are not rewritten. Ordinary
# duration, voice provenance, sibling claim and render gates still apply.
GRIFFITH_PARENT = "rec7gVVbhx5ky6xnX"
GRIFFITH_SOURCE = "Griffith Observatory, Griffith Park, Los Angeles, California, USA"
GRIFFITH_TEXT = "Visit Griffith Observatory in Griffith Park, Los Angeles."
GRIFFITH_STORIES = {
    "rectBRLlkmxDkFj3c": ("Instagram", "2026-12-08T16:50:00+00:00"),
    "recqhGzajTJynqu1p": ("Facebook", "2027-01-03T11:41:00+00:00"),
}


def griffith_story_text(output, parent):
    from datetime import datetime, timezone
    platform, booked = GRIFFITH_STORIES[output["id"]]
    exact_story_snapshot(output, GRIFFITH_PARENT)
    manifest = parse_json_field(field(output, "Selected_Assets_JSON")) or {}
    clips = manifest.get("selected_clips") if isinstance(manifest, dict) else None
    actual = parse_json_field(field(output, "Render_Clip_List_JSON"))
    try:
        reserved = datetime.fromisoformat(field_str(output, "Scheduled_Post_Date").replace("Z", "+00:00"))
    except (TypeError, ValueError):
        raise StoryVoiceoverError("Griffith Story reservation unavailable")
    if (parent.get("id") != GRIFFITH_PARENT
            or field_str(parent, "Voiceover_Script") != GRIFFITH_SOURCE
            or field_str(output, "Output_Title") != GRIFFITH_SOURCE
            or field_str(output, "Platform") != platform
            or field_str(output, "Output_Status") != "In Production"
            or field_str(output, "Review_Status") not in {"", "Pending Review", "Review Sent"}
            or field_str(output, "Publish_Status") not in {"", "Not Ready", "Ready to Publish"}
            or field(output, "Do_Not_Publish") is not False
            or field(output, "Auto_Publish_Enabled") not in (None, False)
            or reserved != datetime.fromisoformat(booked) or reserved <= datetime.now(timezone.utc)
            or any(field_str(output, k) for k in (
                "Production_Approved_At", "Published_At", "Studio_Scheduled_At",
                "YouTube_Scheduled_Publish_At", "Platform_Post_ID", "Platform_Post_URL",
                "Platform_Media_ID", "Platform_Publish_Response", "Publish_Started_At",
                "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At", "Publish_Locked_At",
                "IG_Story_Container_ID", "IG_Story_Post_ID", "Remotion_Status_URL",
                "Studio_Preview_URL", "Studio_Render_Review_Hold_ID", "Studio_Review_Hold_ID",
                "Publish_Hold_Reason", "Replace_Transaction_ID"))
            or field(output, "Studio_Render_Review_Hold_Active") is True
            or any(field_str(output, k) not in {"", "0"} for k in (
                "Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))
            or not isinstance(clips, list) or len(clips) != 1 or not isinstance(clips[0], dict)
            or (clips[0].get("asset_name"), clips[0].get("media_asset_record_id"),
                clips[0].get("source_asset_id")) != (
                    "Griffith-Observatory-8__9x16__fill-crop-v2.jpg", "rec0ZRyROW5ooKmfg", "578b04b2d4c64010aa")
            or not isinstance(actual, list) or len(actual) != 1 or not isinstance(actual[0], dict)
            or actual[0].get("mediaAssetRecordId") != "rec0ZRyROW5ooKmfg"
            or str(actual[0].get("durationFrames")) != "300"
            or str(manifest.get("target_total_frames")) != "300"
            or field_str(output, "Render_Total_Frames") != "300"
            or story_seconds(output) != 10.0):
        raise StoryVoiceoverError("Griffith Story exact source or publication fence changed")
    return GRIFFITH_TEXT


# Owner-directed #3094 Story-only revision after protected run 48480589647.
# The old paid claim is retained; an explicit canonical revision marker is
# required. Existing or unrelated Story fingerprints are never recomputed.
REVISION_3094 = "Studio_Story_Narration_Revision_3094"
REVISION_3094_ARCHIVE = "Studio_Story_Narration_Original_Receipt_3094"
REVISION_3094_SPECS = {
    "recOjzuUGYCrM6Zxn": {
        "outputs": {"receHjqos2JP7G998": "Facebook", "recQ2r8Rk57chqh6i": "Instagram"},
        "owner": "receHjqos2JP7G998",
        "title": "Miami Design District, Miami, Florida",
        "source": "Planning a future trip? Put Miami’s Design District on your list—cutting-edge architecture, public art, luxe boutiques, and chic cafes all in one walkable neighborhood. Save this for later and share your go-to spot in the District!",
        "text": "Explore Miami's Design District, where cutting-edge architecture, public art and luxury boutiques come together.",
        "voice": "hv8WzBOrsvuSUeIQGOCM",
        "old": "a1e88940d53b2cea5b66f2f9147899339ee110538fb852fd1af9bf5555051e54",
        "token": "78923b84-738f-4920-aaa6-3f804f72254e",
        "asset": "recaKSdyvgce2eeQi",
        "url": "https://media.chicagoshining.com/studio/previews/item4/recDIt6Tb4w2sLRJb/ITEM4-VARIANT-fill-crop-v2-recDIt6Tb4w2sLRJb-8907077331ca4f1a88-9x16-1NcReX7zAdw-75X_QTyjFQ94A65qpBTNw.jpg",
    },
    "rec8Krr0B0EDqcIeM": {
        "outputs": {"recoLKKfLUZOPJ1kp": "Instagram", "rec0BptQP3q2JFGUo": "Facebook"},
        "owner": "recoLKKfLUZOPJ1kp",
        "title": "Clark/Lake Station, The Loop, Chicago",
        "source": "Heading to The Loop? Clark/Lake is your launchpad 🚇—with multiple L lines and fast access to downtown highlights. Save this for your next Chicago day and tell me your favorite Loop stop below.",
        "text": "Clark/Lake Station connects multiple L lines, making it a perfect starting point for exploring downtown Chicago.",
        "voice": "xVQH621DS3eyBYrseRt5",
        "old": "5ea4df477e8462032c279f32edec8ad4f1aa936631a601046c554ab7947d96dd",
        "token": "adc65935-c961-4380-86de-8132d4eca622",
        "asset": "rec3eUqpi5ix2Qmpu",
        "url": "https://media.chicagoshining.com/studio/previews/item4/recto4mNG058JxHgW/ITEM4-VARIANT-fill-crop-v2-recto4mNG058JxHgW-45510d00346c486f9d-9x16-1nBuOdcc0TwfnklaMAJVbz3AxxsK0J3pD.jpg",
    },
}


def exact_3094_narration_revision(output, parent):
    marker = field_str(output, REVISION_3094)
    if not marker:
        return None
    spec = REVISION_3094_SPECS.get(parent.get("id"), {})
    oid = output.get("id")
    old = parse_json_field(field(output, REVISION_3094_ARCHIVE)) or {}
    manifest = parse_json_field(field(output, "Selected_Assets_JSON")) or {}
    actual = parse_json_field(field(output, "Render_Clip_List_JSON"))
    clips = manifest.get("selected_clips") if isinstance(manifest, dict) else None
    if (marker != "owner-approved-3094-v1" or oid not in spec.get("outputs", {})
            or first_linked_id(field(output, "Content_Item")) != parent["id"]
            or not needs_story_voiceover(output)
            or field_str(output, "Platform") != spec["outputs"][oid]
            or field_str(output, "Output_Title") != spec["title"]
            or field_str(parent, "Content_Title") != spec["title"]
            or field_str(parent, "Voiceover_Script") != spec["source"]
            or field(output, "Do_Not_Publish") is not False
            or field(output, "Auto_Publish_Enabled") not in (None, False)
            or field_str(output, "Review_Status") not in {"", "Pending Review", "Review Sent"}
            or field_str(output, "Output_Status") != "In Production"
            or any(field_str(output, k) for k in ("Production_Approved_At", "Published_At",
                "Studio_Scheduled_At", "YouTube_Scheduled_Publish_At", "Platform_Post_URL",
                "Platform_Post_ID", "Platform_Media_ID", "Platform_Publish_Response",
                "Publish_Started_At", "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At",
                "Publish_Locked_At", "IG_Story_Container_ID", "IG_Story_Post_ID",
                "Publish_Hold_Reason", "Studio_Render_Review_Hold_ID", "Studio_Review_Hold_ID",
                "Test_Run_ID", "Replace_Transaction_ID"))
            or field(output, "Studio_Render_Review_Hold_Active") is True
            or any(field_str(output, k) not in {"", "0"} for k in
                   ("Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))
            or not isinstance(old, dict)
            or old.get("fingerprint") != spec["old"] or old.get("claim_token") != spec["token"]
            or old.get("state") != "failed" or old.get("sha256")
            or old.get("url") != f"https://media.chicagoshining.com/studio/previews/story-voiceover/{parent['id']}/{spec['old']}.mp3"
            or not isinstance(manifest, dict)
            or manifest.get("authority") != "studio_owner_uploaded_exact_source"
            or manifest.get("schema_version") != "studio.source-selection.2"
            or manifest.get("output_type") != "Story"
            or manifest.get("platform") != spec["outputs"][oid]
            or not isinstance(clips, list) or len(clips) != 1 or not isinstance(clips[0], dict)
            or not isinstance(actual, list) or len(actual) != 1 or not isinstance(actual[0], dict)):
        raise StoryVoiceoverError("3094 Story revision identity changed")
    selected, rendered = clips[0], actual[0]
    if (selected.get("media_asset_record_id") != spec["asset"]
            or rendered.get("mediaAssetRecordId") != spec["asset"]
            or selected.get("url") != spec["url"] or rendered.get("url") != spec["url"]
            or selected.get("caption") != spec["title"] or rendered.get("caption") != spec["title"]
            or selected.get("media_kind") != "photo" or rendered.get("media_kind") != "photo"
            or selected.get("durationFrames") != 300 or rendered.get("durationFrames") != 300
            or story_seconds(output) != 10):
        raise StoryVoiceoverError("3094 Story source clip changed")
    return spec



# Exact existing Chess companion Stories: the original sentence is too long
# for the 10-second timeline. Retain its advice, not its location assertion
# (selected source is catalogued Marine Park). Do not rewrite parent or image.
CHESS_PARENT_4632="recQj4jFwwdjJfJc2"
CHESS_REQUEST_4632="recdBEPFsRWvqyT5g"
CHESS_STORIES_4632={"recYDH9lGNhTSnjqs":"Facebook","recGPhIYkgtwa4Cvp":"Instagram"}
CHESS_SOURCE_4632="In New York’s Washington Square Park, here’s how to play chess with respect: ask before sitting, agree stakes upfront, touch-move applies, no kibitzing mid-game, and always offer good game."
CHESS_TEXT_4632="Ask before sitting, agree on stakes, respect touch-move, and always offer a good game."
CHESS_ASSET_4632="recEb1sQSy6MDmp4p"

def chess_story_text_4632(output,parent):
    exact_story_snapshot(output,CHESS_PARENT_4632)
    manifest=parse_json_field(field(output,"Selected_Assets_JSON"))
    actual=parse_json_field(field(output,"Render_Clip_List_JSON"))
    platform=CHESS_STORIES_4632.get(output.get("id"))
    if (not platform or parent.get("id")!=CHESS_PARENT_4632
            or field_str(parent,"Voiceover_Script")!=CHESS_SOURCE_4632
            or field_str(output,"Output_Title")!="Chess Etiquette, Washington Square"
            or field_str(output,"Platform")!=platform
            or field_str(output,"Output_Status")!="In Production"
            or field_str(output,"Review_Status") not in {"","Pending Review","Review Sent"}
            or field_str(output,"Publish_Status") not in {"Not Ready","Ready to Publish"}
            or field(output,"Do_Not_Publish") is not False
            or field(output,"Auto_Publish_Enabled") is not False
            or field(output,"Studio_Render_Review_Hold_Active") is True
            or any(field_str(output,k) for k in (
                "Test_Run_ID","Scheduled_Post_Date","Studio_Scheduled_At","YouTube_Scheduled_Publish_At",
                "Production_Approved_At","Published_At","Platform_Post_URL","Platform_Post_ID","Platform_Media_ID",
                "Platform_Publish_Response","Platform_Publish_Response_JSON","Publish_Started_At",
                "Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At",
                "IG_Story_Container_ID","IG_Story_Post_ID","Remotion_Status_URL","Studio_Preview_URL",
                "Publish_Asset_URL","Publish_Hold_Reason","Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID",
                "Replace_Transaction_ID"))
            or any(field_str(output,k) not in {"","0"} for k in ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count"))
            or not isinstance(manifest,dict) or manifest.get("authority")!="studio_owner_uploaded_exact_source"
            or manifest.get("production_request_record_id")!=CHESS_REQUEST_4632
            or manifest.get("platform")!=platform or manifest.get("output_type")!="Story"
            or manifest.get("selection_status")!="Selected"
            or not isinstance(actual,list) or len(actual)!=1 or not isinstance(actual[0],dict)
            or story_seconds(output)!=10 or field_str(output,"Render_Total_Frames")!="300"):
        raise StoryVoiceoverError("Chess Story exact source or publication fence changed")
    clips=manifest.get("selected_clips")
    if (not isinstance(clips,list) or len(clips)!=1 or not isinstance(clips[0],dict)
            or (clips[0].get("media_asset_record_id"),clips[0].get("source_asset_id"),clips[0].get("asset_name"))
                !=(CHESS_ASSET_4632,"f1892486407842cc86","Marine-Park-10__9x16__fill-crop-v2.jpg")
            or actual[0].get("mediaAssetRecordId")!=CHESS_ASSET_4632
            or str(actual[0].get("durationFrames"))!="300"
            or not actual[0].get("url") or actual[0].get("url")!=clips[0].get("url")):
        raise StoryVoiceoverError("Chess Story selected image changed")
    return CHESS_TEXT_4632

def story_text_for_output(output, parent):
    if output.get("id") in CHESS_STORIES_4632:
        return chess_story_text_4632(output,parent)
    exact_revision = exact_3094_narration_revision(output, parent)
    if exact_revision:
        return exact_revision['text']
    if output.get("id") in GRIFFITH_STORIES:
        return griffith_story_text(output, parent)
    if output.get("id")==GANTRY_OUTPUT:
        if not gantry_story_identity(output,parent):
            raise StoryVoiceoverError("Exact Gantry Story source revision or reservation changed")
        return GANTRY_TEXT
    revision = market_story_revision(output, parent)
    if revision:
        return revision["text"]
    source = field_str(parent, "Voiceover_Script")
    if output.get("id") in _CONCISE_3159_IDS:
        if parent.get("id") != "rec98yS7Pl7tAAqih" or source.strip() != _CONCISE_3159_SOURCE:
            raise StoryVoiceoverError("Audited concise Story source revision changed")
        return _CONCISE_3159_TEXT
    try:
        return story_text(source)
    except StoryVoiceoverError:
        proven = recorded_one_sentence_script(output, parent, source)
        if proven:
            return proven
        return owner_uploaded_story_text(output, parent, source)


def recorded_one_sentence_script(output, parent, source):
    """A one-sentence script just over the word limit may still be the Story.

    The word limit only estimates length. When the set's own recording of
    these exact words is a second shorter than the Story, they fit (#5787).
    """
    text = " ".join(str(source or "").split())
    one_sentence = text[-1:] in {".", "!", "?"} and not any(mark in text[:-1] for mark in ".!?")
    if (not one_sentence or not 3 <= len(text.split()) <= 26
            or not field_str(parent, "Voiceover_URL")):
        return None
    try:
        recorded = float(field_str(parent, "Voiceover_Duration_Seconds") or 0)
    except ValueError:
        return None
    if not 0 < recorded <= story_seconds(output) - 1:
        return None
    return text


def owner_uploaded_story_text(output, parent, source):
    """Conservative sentence repair for exact owner-uploaded photo Stories.

    The owner title is not a script. Bind it to the independently selected
    clip and the actual rendered clip; never derive claims from a filename,
    AI caption, another profile, or arbitrary long-form prose.
    """
    exact_story_snapshot(output, parent["id"])
    title = field_str(parent, "Content_Title").strip()
    if (not title or title != field_str(output, "Output_Title").strip()
            or source.strip() not in {title, title + " Take a closer look at the scene and notice the details that stand out."}
            or not re.fullmatch(r"[\w ,&'’/()\-]+", title)
            or story_seconds(output) < 10):
        raise StoryVoiceoverError("Story needs a complete concise narration sentence")
    if (field_str(output, "Output_Status") != "In Production"
            or field_str(output, "Review_Status") not in {"", "Pending Review", "Review Sent"}
            or field_str(output, "Publish_Status") not in {"", "Not Ready", "Ready to Publish"}
            or field(output, "Do_Not_Publish") is not False
            or field(output, "Auto_Publish_Enabled") not in (None, False)
            or field(output, "Studio_Render_Review_Hold_Active") is True
            or any(field_str(output, k) for k in (
                "Test_Run_ID", "Production_Approved_At", "Published_At", "Studio_Scheduled_At",
                "YouTube_Scheduled_Publish_At", "Platform_Post_ID", "Platform_Post_URL",
                "Platform_Media_ID", "Platform_Publish_Response", "Publish_Started_At",
                "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At", "Publish_Locked_At",
                "IG_Story_Container_ID", "IG_Story_Post_ID", "Remotion_Status_URL",
                "Studio_Preview_URL", "Publish_Asset_URL", "Studio_Render_Review_Hold_ID",
                "Studio_Review_Hold_ID", "Publish_Hold_Reason", "Replace_Transaction_ID"))
            or any(field_str(output, k) not in {"", "0"} for k in
                   ("Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))):
        raise StoryVoiceoverError("Story needs a complete concise narration sentence")
    from datetime import datetime, timezone
    booked = field_str(output, "Scheduled_Post_Date")
    if booked:
        try:
            at = datetime.fromisoformat(booked.replace("Z", "+00:00"))
            if at.tzinfo is None or at <= datetime.now(timezone.utc):
                raise ValueError("not future")
        except ValueError:
            raise StoryVoiceoverError("Story needs a complete concise narration sentence") from None
    manifest = parse_json_field(field(output, "Selected_Assets_JSON")) or {}
    actual = parse_json_field(field(output, "Render_Clip_List_JSON"))
    selected = manifest.get("selected_clips") if isinstance(manifest, dict) else None
    if (not isinstance(manifest, dict) or manifest.get("authority") != "studio_owner_uploaded_exact_source"
            or manifest.get("schema_version") != "studio.source-selection.2"
            or manifest.get("output_type") != "Story"
            or manifest.get("platform") != field_str(output, "Platform")
            or not isinstance(selected, list) or len(selected) != 1
            or not isinstance(actual, list) or len(actual) != 1
            or not isinstance(selected[0], dict) or not isinstance(actual[0], dict)):
        raise StoryVoiceoverError("Story needs a complete concise narration sentence")
    clip, rendered = selected[0], actual[0]
    media_id = clip.get("media_asset_record_id")
    url = clip.get("url")
    if (not isinstance(media_id, str) or not re.fullmatch(r"rec[A-Za-z0-9]{14}", media_id)
            or media_id != rendered.get("mediaAssetRecordId")
            or not isinstance(url, str) or not url.startswith("https://media.chicagoshining.com/studio/previews/item4/")
            or url != rendered.get("url")
            or clip.get("caption") != title or rendered.get("caption") != title
            or clip.get("media_kind") != "photo" or rendered.get("media_kind") != "photo"
            or clip.get("durationFrames") != rendered.get("durationFrames")
            or clip.get("durationFrames") != round(story_seconds(output)*30)):
        raise StoryVoiceoverError("Story needs a complete concise narration sentence")
    # An invitation repeats only owner-supplied facts. Keep it comfortably
    # within the ten-second plan; the measured synthesis fit remains binding.
    sentence = "Take a look at " + re.sub(r"\s*/\s*", " and ", title) + "."
    return story_text(sentence, max_words=16)


def storage_recovery_error(output):
    if output.get("id") in _CONCISE_3159_IDS:
        return STORY_MISSING_SENTENCE
    return STORY_STORAGE_GUARD


def still_held_storage(output):
    """The audited recovery covers a listed Story only while its hold is on.

    Once the owner has had the hold lifted, the Story is an ordinary one and
    may carry new wording; the exact-identity checks no longer describe it.
    """
    return (output.get("id") in HELD_STORAGE_RECOVERY
            and not (field(output, "Do_Not_Publish") is False and not field_str(output, "Publish_Hold_Reason")))


def held_storage_identity(output, parent):
    return (HELD_STORAGE_RECOVERY.get(output.get("id"), (None, None))[0] == parent.get("id")
            and bool(parent.get("id"))
            and field(output, "Do_Not_Publish") is True
            and field(output, "Auto_Publish_Enabled") is False
            and field_str(output, "Publish_Status") == "Not Ready"
            and field_str(output, "Review_Status") in {"", "Pending Review", "Review Sent"}
            and not any(field_str(output, key) for key in (
                "Scheduled_Post_Date", "Studio_Scheduled_At", "YouTube_Scheduled_Publish_At",
                "Published_At", "Production_Approved_At", "Platform_Post_ID", "Platform_Post_URL",
                "Platform_Media_ID", "Platform_Publish_Response", "Publish_Started_At",
                "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At", "Publish_Locked_At",
                "IG_Story_Container_ID", "IG_Story_Post_ID"))
            and all(field_str(output, key) in {"", "0"} for key in (
                "Publish_Attempt_Count", "Studio_Publish_Dispatch_Count")))


# Exact owner-approved recovery of the still-unreviewed reserved High Line
# Stories, verified by protected run 47404334019. A future reservation is
# not Factory approval. Never admit other dated rows by this exception.
HIGHLINE_RESERVED_PARENT = "rec8vqR7UnviPMoH7"
HIGHLINE_RESERVED_DATES = {
    "recGWbCjBIVt7B7nG": "2026-12-23T19:15:00+00:00",
    "recLsIWmTB2oKGlNA": "2026-12-22T08:41:00+00:00",
}
HIGHLINE_RESERVED_SOURCE = "Tiny blooms, big city. We went hunting for those blink-and-you-miss-it flowers popping along Chicago’s elevated paths and pocket parks—proof that spring sneaks in one petal at a time. Save this for your next walk and tell us where you’re seeing micro-blooms around town. 🌸"
HIGHLINE_RESERVED_OLD_CAPTION = HIGHLINE_RESERVED_SOURCE.replace(" Save this", "\nSave this") + "\n\n#Chicago #ChooseChicago #The606 #UrbanNature #ChicagoSpring"
HIGHLINE_RESERVED_CAPTION = "Tiny blooms, big city. Take a closer look at the plantings along New York City's High Line, where nature meets the city above the streets. Save this for your next High Line walk.\n\n#NYC #HighLine #NewYorkCity #UrbanNature #ExploreNYC"
HIGHLINE_RESERVED_CLIP = ("NYC-Highline-12__9x16__fill-crop-v2.jpg", "recUiKhZfiry6dDET", "5b90302719544db4aa", "1x7TZGT9g_ht4LOIk3KLJKFlwWz_3vyMI")


def reserved_highline_identity(output, parent, *, now=None):
    """Exact unapproved future reservation and source identity; no writes."""
    from datetime import datetime, timezone
    ident = output.get("id")
    if ident not in HIGHLINE_RESERVED_DATES or not parent or parent.get("id") != HIGHLINE_RESERVED_PARENT:
        return False
    try:
        date = datetime.fromisoformat(field_str(output, "Scheduled_Post_Date").replace("Z", "+00:00"))
        expected = datetime.fromisoformat(HIGHLINE_RESERVED_DATES[ident])
        if date != expected or date <= (now or datetime.now(timezone.utc)):
            return False
    except (ValueError, TypeError):
        return False
    manifest = parse_json_field(field(output, "Selected_Assets_JSON")) or {}
    clips = manifest.get("selected_clips") if isinstance(manifest, dict) else None
    caption = field_str(output, "Output_Caption").replace("\\n", "\n")
    return (first_linked_id(field(output,"Content_Item")) == HIGHLINE_RESERVED_PARENT
        and needs_story_voiceover(output)
        and field_str(output,"Output_Status") in {"In Production", "Ready for Review"}
        and field_str(output,"Review_Status") in {"", "Pending Review", "Review Sent"}
        and field_str(output,"Publish_Status") in {"Ready to Publish", "Not Ready"}
        and field(output,"Do_Not_Publish") is False
        and field(output,"Auto_Publish_Enabled") in (None, False)
        and not any(field_str(output,k) for k in (
            "Production_Approved_At", "Studio_Scheduled_At", "YouTube_Scheduled_Publish_At",
            "Published_At", "Platform_Post_ID", "Platform_Post_URL", "Manual_Published_URL",
            "Platform_Media_ID", "Platform_Publish_Response", "Publish_Started_At",
            "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At", "Publish_Locked_At",
            "IG_Story_Container_ID", "IG_Story_Post_ID"))
        and all(field_str(output,k) in {"", "0"} for k in ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count"))
        and field_str(parent,"Voiceover_Script") == HIGHLINE_RESERVED_SOURCE
        and caption in (HIGHLINE_RESERVED_OLD_CAPTION, HIGHLINE_RESERVED_CAPTION)
        and field_str(output,"Output_Hashtags") == caption.rsplit("\n\n",1)[-1]
        and isinstance(clips,list) and len(clips)==1 and isinstance(clips[0],dict)
        and tuple(clips[0].get(k) for k in ("asset_name","media_asset_record_id","source_asset_id","google_drive_file_id")) == HIGHLINE_RESERVED_CLIP
        and str(manifest.get("target_total_frames")) == "300"
        and field_str(output,"Render_Total_Frames") == "300")


def story_sentence_recovery_candidate(output, parent, *, cached_only=False):
    """Only an unapproved, unheld, unstamped Story with newly valid input.

    Failed/ambiguous paid attempts may enter only the checksum-verified cache
    recovery path, never a new generation. This predicate performs no writes.
    """
    if (not parent or not parent.get("id")
            or field_str(output, "Output_Status") != "In Production"
            or field_str(output, "Render_Status") != "Blocked"
            or (field_str(output, "Remotion_Error_Message") not in (
                {STORY_MISSING_SENTENCE, STORY_STORAGE_GUARD} if not cached_only else STORY_CACHE_ERRORS))
            or field_str(output, "Review_Status") not in {"", "Pending Review", "Review Sent"}
            or (field(output, "Do_Not_Publish") not in (None, False)
                and not (cached_only and field(output, "Do_Not_Publish") is True
                         and HELD_CACHE_RECOVERY.get(output.get("id")) == parent.get("id")
                         and field(output, "Auto_Publish_Enabled") is False)
                and not (not cached_only and field_str(output, "Remotion_Error_Message") == storage_recovery_error(output)
                         and held_storage_identity(output, parent)))
            or field(output, "Auto_Publish_Enabled") not in (None, False)
            or (not cached_only and field_str(output, RECEIPT))
            or any(field_str(output, name) for name in (
                "Production_Approved_At", "Published_At", "Studio_Scheduled_At",
                "YouTube_Scheduled_Publish_At", "Platform_Post_ID", "Platform_Post_URL",
                "Platform_Media_ID", "Platform_Publish_Response", "Publish_Started_At",
                "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At",
                "Publish_Locked_At", "IG_Story_Container_ID", "IG_Story_Post_ID",
            ))
            or any(field_str(output, name) not in {"", "0"} for name in (
                "Publish_Attempt_Count", "Studio_Publish_Dispatch_Count",
            ))
            or not field_str(output, "Composition_ID")
            or not field_str(output, "Render_Clip_List_JSON")):
        return False
    # Newly audited history pairs may rearm only from a genuinely unapproved,
    # unscheduled, non-publishable revision. Legacy dates require reconciliation.
    from studio_produce.story_history_recovery import HISTORY_RECOVERY
    exact_history = HISTORY_RECOVERY.get(parent["id"], {})
    if (exact_history.get("cached_only_required")
            and output.get("id") in exact_history["outputs"]
            and (not cached_only or field(output, "Do_Not_Publish") is not exact_history["held"]
                 or ((field_str(output, "Scheduled_Post_Date")
                      or field_str(output, "Publish_Status") != "Not Ready")
                     and not reserved_highline_identity(output, parent)))):
        return False
    if field_str(output, "Remotion_Error_Message") in STORY_BINDING_CACHE_ERRORS:
        if not cached_only or not binding_cache_receipt(output, parent["id"]):
            return False
    if field_str(output, "Remotion_Error_Message") == STORY_VERIFIED_CACHE_ERROR:
        # This failure is retryable only from its own persisted, verified
        # immutable byte receipt. Never fall through to paid/history recovery.
        receipt = parse_json_field(field(output, RECEIPT)) or {}
        if (not cached_only or not isinstance(receipt, dict)
                or (receipt.get("state") != "verified" and not exact_3159_cache_receipt(output, parent["id"], receipt))
                or not re.fullmatch(r"[a-f0-9]{64}", str(receipt.get("sha256") or ""))
                or not re.fullmatch(r"[a-f0-9]{64}", str(receipt.get("fingerprint") or ""))
                or receipt.get("url") != f"https://media.chicagoshining.com/studio/previews/story-voiceover/{parent['id']}/{receipt.get('fingerprint')}.mp3"):
            return False
    try:
        exact_story_snapshot(output, parent["id"])
        story_seconds(output)
        story_text_for_output(output, parent)
    except StoryVoiceoverError:
        return False
    return True


def storage_guard_clear(client, output, parent):
    """Read-only recovery proof. No synthesis, write, or speculative upload."""
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from p2.elevenlabs_client import resolve_content_voice_id
    from studio_produce.workload_governor import AdmissionDeferred, enabled, resource_slot
    if not enabled():
        return False
    try:
        cap = story_seconds(output)
        voice = resolve_content_voice_id(parent, client=client)
        digest = fingerprint(parent["id"], voice, story_text_for_output(output, parent), cap)
        if still_held_storage(output) and (
                not held_storage_identity(output, parent)
                or HELD_STORAGE_RECOVERY[output["id"]] != (parent["id"], digest)):
            return False
        key = f"studio/previews/story-voiceover/{parent['id']}/{digest}.mp3"
        url = "https://media.chicagoshining.com/" + key
        with resource_slot("story_voiceover", key=parent["id"], limit=1, wait_seconds=0):
            current = client.get_record(PLATFORM_OUTPUTS_TABLE, output["id"])
            live_parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
            if (not story_sentence_recovery_candidate(current, live_parent)
                    or field_str(current, "Remotion_Error_Message") != storage_recovery_error(current)
                    or exact_story_snapshot(current, parent["id"]) != exact_story_snapshot(output, parent["id"])
                    or fingerprint(parent["id"], resolve_content_voice_id(live_parent, client=client),
                        story_text_for_output(current, live_parent), story_seconds(current)) != digest):
                return False
            claims = matching_story_claims(client, live_parent, current["id"], digest, url)
            storage = R2UploadClient(pipeline_settings(client))
            # Once the first sibling recovers, its verified cache can safely
            # unblock the other sibling. A claim without a unique checksum,
            # an unreceipted object or unreadable audio remains blocked.
            if claims:
                known = {claim["sha256"] for claim in claims if claim.get("sha256")}
                if len(known) != 1:
                    return False
                data = storage.read_story_audio(key, next(iter(known)))
                verified_cached_voice(data, claims, cap)
                return True
            return storage.story_audio_exists(key) is False
    except (StoryVoiceoverError, AdmissionDeferred, OSError, RuntimeError, ValueError, requests.RequestException):
        return False


def rearm_story_sentence_guard(client, output, parent):
    """Allow a corrected script back into normal R4, never waive its guard."""
    cached_only = field_str(output, "Remotion_Error_Message") in STORY_CACHE_ERRORS
    if not story_sentence_recovery_candidate(output, parent, cached_only=cached_only):
        return output
    current = client.get_record(PLATFORM_OUTPUTS_TABLE, output["id"])
    live_parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    if (not story_sentence_recovery_candidate(current, live_parent, cached_only=cached_only)
            or exact_story_snapshot(current, parent["id"]) != exact_story_snapshot(output, parent["id"])
            or story_text_for_output(current, live_parent) != story_text_for_output(output, parent)):
        return current
    if (field_str(current, "Remotion_Error_Message") == STORY_STORAGE_GUARD
            or (current.get("id") in _CONCISE_3159_IDS
                and field_str(current, "Remotion_Error_Message") == STORY_MISSING_SENTENCE)):
        if not storage_guard_clear(client, current, live_parent):
            return current
        # Re-read after the storage probe. R4 still repeats the exact claim
        # and storage checks under its own governor slot before any generation.
        latest = client.get_record(PLATFORM_OUTPUTS_TABLE, current["id"])
        latest_parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
        if (not story_sentence_recovery_candidate(latest, latest_parent)
                or field_str(latest, "Remotion_Error_Message") != storage_recovery_error(latest)
                or exact_story_snapshot(latest, parent["id"]) != exact_story_snapshot(current, parent["id"])
                or story_text_for_output(latest, latest_parent) != story_text_for_output(current, live_parent)):
            return latest
        current = latest
    if cached_only:
        # No paid synthesis or speculative re-upload. Only an exact current
        # fingerprint with a persisted checksum and valid audible bytes can
        # be attached. A missing or changed object stays blocked.
        from studio_produce.workload_governor import AdmissionDeferred
        try:
            recovered = ensure_story_voiceover(client, current, live_parent, allow_generate=False)
        except (StoryVoiceoverError, AdmissionDeferred, requests.RequestException) as exc:
            # Do not emit provider payloads, URLs or credentials. Surface the
            # bounded safe history stage, rather than a silent rendering 4/6 loop.
            if not isinstance(exc, AdmissionDeferred):
                stage = getattr(exc, "history_stage", "cache_or_identity")
                logger.warning("story_rearm_deferred output=%s stage=%s error_type=%s", current.get("id"), stage, type(exc).__name__)
            return current
        current = client.get_record(PLATFORM_OUTPUTS_TABLE, current["id"])
        if (not story_sentence_recovery_candidate(current, live_parent, cached_only=True)
                or exact_story_snapshot(current, parent["id"]) != exact_story_snapshot(recovered, parent["id"])
                or (parse_json_field(field(current, RECEIPT)) or {}).get("state") != "verified"):
            return current
    # R4 still validates timing, revision, narration fit, source integrity,
    # actual render ownership and sibling paid-attempt receipts.
    patch = {"Render_Status": "Ready for Render"}
    if reserved_highline_identity(current, live_parent):
        # A legacy Ready to Publish label is not a human Factory approval.
        # Retain the booked date, but keep publishing ineligible until review.
        patch["Publish_Status"] = "Not Ready"
    client.update_record(PLATFORM_OUTPUTS_TABLE, current["id"], patch, typecast=True)
    return client.get_record(PLATFORM_OUTPUTS_TABLE, current["id"])


def matching_story_claims(client, parent, output_id, digest, url):
    # Read all siblings under the existing exact parent-scoped loader, while
    # holding the Windows governor resource slot. Never infer an absent attempt
    # from a partial or ambiguous sibling set.
    from studio_produce.context import load_outputs
    rows = load_outputs(client, "", parent)
    ids = [row.get("id") for row in rows]
    if (not rows or len(rows) >= 50 or len(set(ids)) != len(ids) or output_id not in ids
            or any(not row.get("id") or first_linked_id(field(row, "Content_Item")) != parent["id"]
                   for row in rows)):
        raise StoryVoiceoverError("Exact Story sibling claim set unavailable")
    claims = []
    for row in rows:
        receipt = parse_json_field(field(row, RECEIPT)) or {}
        if not isinstance(receipt, dict):
            raise StoryVoiceoverError("Story sibling narration receipt malformed")
        if receipt.get("fingerprint") != digest:
            continue
        if receipt.get("url") != url or receipt.get("state") not in {"generating", "prepared", "verified", "failed"}:
            raise StoryVoiceoverError("Story sibling narration claim identity invalid")
        claims.append(receipt)
    return claims


def verified_cached_voice(data, claims, cap):
    # A matching key alone is not a byte-level proof. A prepared/verified
    # receipt written before upload binds the cached bytes to the paid attempt.
    sha = hashlib.sha256(data).hexdigest()
    known = {claim["sha256"] for claim in claims if claim.get("sha256")}
    if known != {sha}:
        raise StoryVoiceoverError("Story narration cache has no unambiguous checksum receipt")
    return checked_voice(data, cap)


def ensure_story_voiceover(client,output,parent, *, allow_generate=True):
    """Return updated in-memory exact output. No parent mutation; no approval."""
    if not needs_story_voiceover(output):
        return output
    if not parent or not parent.get("id"):
        raise StoryVoiceoverError("Story narration parent unavailable")
    cap=story_seconds(output)
    reserved_highline = output.get("id") in HIGHLINE_RESERVED_DATES and bool(field_str(output,"Scheduled_Post_Date"))
    if reserved_highline and not reserved_highline_identity(output,parent):
        raise StoryVoiceoverError("Reserved High Line Story source or reservation changed")
    if reserved_highline:
        allow_generate = False
    existing=field_str(output,"Voiceover_URL")
    parent_url=field_str(parent,"Voiceover_URL")
    receipt=parse_json_field(field(output,RECEIPT)) or {}
    if not isinstance(receipt,dict):
        raise StoryVoiceoverError("Story narration receipt malformed; reconcile before synthesis")
    binding_cache = field_str(output, "Remotion_Error_Message") in STORY_BINDING_CACHE_ERRORS
    if binding_cache:
        if not binding_cache_receipt(output, parent["id"]):
            raise StoryVoiceoverError("Story binding recovery receipt unavailable; no new synthesis")
        allow_generate = False
    # A terminal-render repair is explicitly same-creative and cached-only.
    # Losing its narration receipt cannot authorize a new paid generation.
    from studio_produce.verified_story_terminal_retry import MARKER, SIGNATURE
    retry=field(output,MARKER)
    if retry is not None:
        audit=parse_json_field(retry)
        if (not isinstance(audit,dict) or audit.get("signature")!=SIGNATURE
                or audit.get("output_record_id")!=output.get("id")
                or audit.get("paid_synthesis_authorized") is not False
                or receipt.get("state")!="verified"
                or receipt.get("fingerprint")!=audit.get("fingerprint")
                or receipt.get("sha256")!=audit.get("narration_sha256")
                or receipt.get("claim_token")!=audit.get("claim_token")):
            raise StoryVoiceoverError("Terminal render retry narration proof changed; no new synthesis")
        allow_generate=False

    exact_cache = output.get("id") in EXACT_3159_CACHED_STORIES
    if exact_cache and not exact_3159_cache_receipt(output, parent["id"], receipt):
        raise StoryVoiceoverError("Exact cached Story receipt or hold changed; no new synthesis")
    if output.get("id") in {i for v in MARKET_STORY_REVISIONS.values() for i in v["outputs"]}:
        market_story_revision(output,parent)
        if existing and existing!=parent_url and not receipt:
            raise StoryVoiceoverError("Market Story has unexpected existing narration; no new synthesis")
    if existing and existing!=parent_url and not receipt:
        # A different URL, or an audible/short clip, does not prove an owner
        # override or the provider voice. Preserve bytes; reconcile the exact
        # attempt instead of silently accepting it or paying for another.
        raise StoryVoiceoverError("Story narration provenance unavailable; reconcile exact existing audio")
    from p2.elevenlabs_client import resolve_content_voice_id,synthesize_voiceover_by_id
    from studio_produce.story_generation_claim import StoryGenerationClaim, verified_cached_provenance
    from p2.normalizer_client import normalize_voiceover
    from p2.constants import PIPELINE_SETTING_NORMALIZER_URL
    from item4.settings import pipeline_settings
    from integrations.r2_upload import R2UploadClient
    from studio_produce.workload_governor import resource_slot, enabled

    if not enabled():
        raise StoryVoiceoverError("Story narration requires the durable runner governor")
    voice_id=resolve_content_voice_id(parent, client=client)
    exact_revision = exact_3094_narration_revision(output, parent)
    if exact_revision and voice_id != exact_revision["voice"]:
        raise StoryVoiceoverError("3094 Story narrator changed")
    text=story_text_for_output(output,parent)
    digest=fingerprint(parent["id"],voice_id,text,cap)
    if receipt and receipt.get("fingerprint") != digest:
        raise StoryVoiceoverError("Story narration receipt belongs to a different voice or source revision; reconcile before synthesis")
    key=f"studio/previews/story-voiceover/{parent['id']}/{digest}.mp3"
    url="https://media.chicagoshining.com/"+key
    snapshot=exact_story_snapshot(output,parent["id"])
    with resource_slot("story_voiceover",key=parent["id"],limit=1,wait_seconds=0):
        current=client.get_record(PLATFORM_OUTPUTS_TABLE,output["id"])
        live_parent=client.get_record(CONTENT_ITEMS_TABLE,parent["id"])
        if (exact_story_snapshot(current,parent["id"])!=snapshot or story_seconds(current)!=cap
                or fingerprint(parent["id"],resolve_content_voice_id(live_parent, client=client),
                    story_text_for_output(current,live_parent),cap)!=digest):
            raise StoryVoiceoverError("Story or parent revision changed before narration preparation")
        if still_held_storage(current) and (
                not held_storage_identity(current, live_parent)
                or HELD_STORAGE_RECOVERY[current["id"]] != (live_parent["id"], digest)):
            raise StoryVoiceoverError("Audited held storage recovery identity changed")
        claims=matching_story_claims(client,live_parent,current["id"],digest,url)
        if current.get("id") in CHESS_STORIES_4632:
            # The pre-revision failure occurred before generation. Refuse any
            # different durable attempt rather than silently authorizing a new key.
            from studio_produce.story_generation_claim import _authority, _rest, TABLE
            attempts=_rest(_authority(client),TABLE+"?content_record_id=eq."+CHESS_PARENT_4632+
                "&select=fingerprint,output_record_id&limit=2","GET")
            if (not isinstance(attempts,list) or len(attempts)>1
                    or any(x.get("fingerprint")!=digest or x.get("output_record_id") not in CHESS_STORIES_4632 for x in attempts)):
                raise StoryVoiceoverError("Chess Story historical narration attempt requires reconciliation")
        known = {claim["sha256"] for claim in claims if claim.get("sha256")}
        if binding_cache and (not binding_cache_receipt(current, parent["id"])
                or parse_json_field(field(current, RECEIPT)) != receipt
                or known != {receipt.get("sha256")}):
            raise StoryVoiceoverError("Story binding recovery checksum changed; no new synthesis")
        from studio_produce.story_history_recovery import HISTORY_RECOVERY, download_audited_history, fit_short_audited_history
        history = HISTORY_RECOVERY.get(parent["id"])
        provenance = {}
        if exact_cache:
            own = parse_json_field(field(current, RECEIPT)) or {}
            if (not exact_3159_cache_receipt(current, live_parent["id"], own)
                    or own.get("fingerprint") != digest or own.get("url") != url
                    or known != {own.get("sha256")} or own.get("sha256") != receipt.get("sha256")):
                raise StoryVoiceoverError("Exact cached Story fingerprint or checksum changed; no new synthesis")
        if ((not exact_cache and field_str(current, "Remotion_Error_Message") == STORY_VERIFIED_CACHE_ERROR)
                or (current["id"] == "recoheiAMq2vG48V3" and live_parent["id"] == "rec9qS53G7HDoyCL5"
                    and field(current, "Do_Not_Publish") is True)):
            # Also enforce the exact held probe after rearm, when R4 may
            # clear the original error label before checking narration.
            own = parse_json_field(field(current, RECEIPT)) or {}
            if (not isinstance(own, dict) or own.get("state") != "verified"
                    or own.get("fingerprint") != digest or own.get("url") != url
                    or known != {own.get("sha256")}
                    or not re.fullmatch(r"[a-f0-9]{64}", str(own.get("sha256") or ""))):
                raise StoryVoiceoverError("Story verified cache receipt changed; no regeneration")
        if claims:
            if not known and history and current["id"] in history["outputs"]:
                # Only explicitly audited exact pairs, their original failed
                # receipt and independently verified provider bytes. Default
                # remains held for the earlier incident; Echo Park is unheld.
                expected_hold = history.get("held", True)
                if ((history.get("cached_only_required") and allow_generate)
                        or digest != history["fingerprint"] or len(claims)!=1
                        or claims[0].get("state")!="failed"
                        or field(current,"Do_Not_Publish") is not expected_hold
                        or not story_sentence_recovery_candidate(current,live_parent,cached_only=True)):
                    raise StoryVoiceoverError("Story history recovery identity changed")
                history_stage = "storage_preflight"
                try:
                    settings = pipeline_settings(client)
                    storage = R2UploadClient(settings)
                    if storage.story_audio_exists(key):
                        raise StoryVoiceoverError("Unexpected existing Story audio without receipt checksum")
                    history_stage = "original_provider_get"
                    raw = download_audited_history(history,text,voice_id)
                    history_stage = "audited_original_byte_verification"
                    original = fit_short_audited_history(raw,history)
                    history_stage = "normalize"
                    _,data=normalize_voiceover(original,filename="story-history-"+digest[:16]+".mp3",
                        normalizer_base_url=settings.get(PIPELINE_SETTING_NORMALIZER_URL))
                    history_stage = "normalized_duration_and_peak"
                    measured=checked_voice(data,cap)
                    history_stage = "revision_readback"
                    latest=client.get_record(PLATFORM_OUTPUTS_TABLE,current["id"])
                    latest_parent=client.get_record(CONTENT_ITEMS_TABLE,parent["id"])
                    if (not story_sentence_recovery_candidate(latest,latest_parent,cached_only=True)
                            or field(latest,"Do_Not_Publish") is not expected_hold
                            or exact_story_snapshot(latest,parent["id"])!=snapshot
                            or fingerprint(parent["id"],resolve_content_voice_id(latest_parent, client=client),
                                story_text_for_output(latest,latest_parent),cap)!=digest
                            or matching_story_claims(client,latest_parent,latest["id"],digest,url)!=claims):
                        raise StoryVoiceoverError("Story history recovery changed before write")
                    provenance={"history_original_sha256":history["sha256"],
                                "history_created_at":history["created_at"]}
                    prepared={"fingerprint":digest,"state":"prepared","url":url,
                              "sha256":hashlib.sha256(data).hexdigest(),**provenance}
                    history_stage = "persist_prepared_checksum"
                    client.update_record(PLATFORM_OUTPUTS_TABLE,latest["id"],{RECEIPT:json.dumps(prepared)},typecast=True)
                    if parse_json_field(field(client.get_record(PLATFORM_OUTPUTS_TABLE,latest["id"]),RECEIPT))!=prepared:
                        raise StoryVoiceoverError("Story history checksum receipt not durable")
                    history_stage = "checksum_bound_storage"
                    if not storage.story_audio_exists(key):
                        storage.put_object(key,data,"audio/mpeg")
                    if storage.read_story_audio(key,prepared["sha256"])!=data:
                        raise StoryVoiceoverError("Recovered Story history storage readback failed")
                except (OSError, RuntimeError, ValueError, requests.RequestException, TimeoutError) as exc:
                    error=StoryVoiceoverError("Exact Story history recovery failed; no new synthesis")
                    error.history_stage=history_stage
                    raise error from exc
            elif not known and not history and not allow_generate:
                # Recover an actual durable provider receipt, not a guessed
                # historical match. No new TTS call or release of the claim.
                from studio_produce.story_generation_claim import load_receipted_story_recovery, prepare_receipted_story_recovery
                from studio_produce.story_history_recovery import download_receipted_history
                history_stage="durable_receipt"
                try:
                    if not story_sentence_recovery_candidate(current,live_parent,cached_only=True):
                        raise RuntimeError("Story recovery eligibility changed")
                    durable=load_receipted_story_recovery(client,live_parent,claims,voice_id=voice_id,text=text,
                        frames=round(cap*30),fingerprint=digest)
                    owner=client.get_record(PLATFORM_OUTPUTS_TABLE,durable.identity["output_record_id"])
                    if (not story_sentence_recovery_candidate(owner,live_parent,cached_only=True)
                            or (parse_json_field(field(owner,RECEIPT)) or {})!=claims[0]
                            or story_text_for_output(owner,live_parent)!=text or story_seconds(owner)!=cap):
                        raise RuntimeError("Story original output receipt changed")
                    history_stage="original_provider_get"
                    raw=download_receipted_history(durable.provider_receipt,text,voice_id)
                    container_differs=hashlib.sha256(raw).hexdigest()!=str((durable.provider_receipt or {}).get("audio_sha256") or "")
                    settings=pipeline_settings(client)
                    storage=R2UploadClient(settings)
                    history_stage="normalized_cache_or_recovery"
                    if storage.story_audio_exists(key):
                        if not durable.normalized_sha256:
                            raise RuntimeError("Story cache has no durable checksum")
                        data=storage.read_story_audio(key,durable.normalized_sha256)
                    else:
                        _,data=normalize_voiceover(raw,filename="story-history-"+digest[:16]+".mp3",
                            normalizer_base_url=settings.get(PIPELINE_SETTING_NORMALIZER_URL))
                    measured=checked_voice(data,cap)
                    history_stage="revision_readback"
                    latest=client.get_record(PLATFORM_OUTPUTS_TABLE,current["id"])
                    latest_parent=client.get_record(CONTENT_ITEMS_TABLE,parent["id"])
                    latest_owner=client.get_record(PLATFORM_OUTPUTS_TABLE,owner["id"])
                    if (not story_sentence_recovery_candidate(latest,latest_parent,cached_only=True)
                            or not story_sentence_recovery_candidate(latest_owner,latest_parent,cached_only=True)
                            or exact_story_snapshot(latest,parent["id"])!=snapshot
                            or exact_story_snapshot(latest_owner,parent["id"])!=exact_story_snapshot(owner,parent["id"])
                            or fingerprint(parent["id"],resolve_content_voice_id(latest_parent,client=client),
                                story_text_for_output(latest,latest_parent),cap)!=digest
                            or matching_story_claims(client,latest_parent,latest["id"],digest,url)!=claims):
                        raise RuntimeError("Story recovery revision changed")
                    checked=load_receipted_story_recovery(client,latest_parent,claims,voice_id=voice_id,text=text,
                        frames=round(cap*30),fingerprint=digest)
                    if (checked.identity!=durable.identity or checked.provider_receipt!=durable.provider_receipt
                            or checked.normalized_sha256!=durable.normalized_sha256 or checked.state!=durable.state):
                        raise RuntimeError("Story recovery receipt changed")
                    history_stage="persist_and_verify_recovered_bytes"
                    sha=prepare_receipted_story_recovery(checked,raw,data,history_container_verified=container_differs)
                    if not storage.story_audio_exists(key):
                        storage.put_object(key,data,"audio/mpeg")
                    readback=storage.read_story_audio(key,sha)
                    if readback!=data:
                        raise RuntimeError("Story recovered audio readback changed")
                    if checked.state=="prepared":
                        checked.verify(readback)
                    provenance=checked.provenance()
                except (OSError, RuntimeError, ValueError, requests.RequestException, TimeoutError) as exc:
                    error=StoryVoiceoverError("Exact receipted Story history recovery failed; no new synthesis")
                    error.history_stage=history_stage
                    raise error from exc
            else:
                if len(known) != 1:
                    raise StoryVoiceoverError("Story narration attempt already recorded on a sibling; reconcile before retrying paid generation")
                try:
                    storage = R2UploadClient(pipeline_settings(client))
                    data = storage.read_story_audio(key, next(iter(known)))
                    measured = verified_cached_voice(data, claims, cap)
                    provenance=verified_cached_provenance(client,live_parent,claims,voice_id=voice_id,text=text,
                        frames=round(cap*30),fingerprint=digest,audio_sha256=hashlib.sha256(data).hexdigest())
                    if binding_cache and provenance.get("provenance_version") != 1:
                        raise StoryVoiceoverError("Story binding recovery durable provenance unavailable")
                    if history and any(c.get("history_original_sha256")==history["sha256"] for c in claims):
                        provenance={**provenance,"history_original_sha256":history["sha256"],
                                    "history_created_at":history["created_at"]}
                except (OSError, RuntimeError, ValueError, requests.RequestException) as exc:
                    raise StoryVoiceoverError("Story narration cache unavailable; refuse duplicate paid attempt") from exc
        else:
            if not allow_generate or (history and current["id"] in history["outputs"]):
                raise StoryVoiceoverError("Existing Story narration cache unavailable; no paid regeneration")
            try:
                settings = pipeline_settings(client)
                storage = R2UploadClient(settings)
                if storage.story_audio_exists(key):
                    raise StoryVoiceoverError("Story audio already exists without a verified receipt")
            except (OSError, RuntimeError, ValueError, requests.RequestException) as exc:
                raise StoryVoiceoverError("Story narration storage existence not safely resolved") from exc
            try:
                durable=StoryGenerationClaim.begin(client,live_parent,current,voice_id,text,round(cap*30),digest)
            except Exception as exc:
                raise StoryVoiceoverError("Story narration atomic generation claim unavailable; reconcile before paid synthesis") from exc
            claim={"fingerprint":digest,"state":"generating","url":url,
                   "claim_token":durable.identity["claim_token"]}
            try:
                client.update_record(PLATFORM_OUTPUTS_TABLE,current["id"],{RECEIPT:json.dumps(claim)},typecast=True)
                persisted=client.get_record(PLATFORM_OUTPUTS_TABLE,current["id"])
                if (parse_json_field(field(persisted,RECEIPT))!=claim
                        or exact_story_snapshot(persisted,parent["id"])!=snapshot):
                    raise StoryVoiceoverError("Story narration claim not durably recorded")
                paid_parent=client.get_record(CONTENT_ITEMS_TABLE,parent["id"])
                paid_output=client.get_record(PLATFORM_OUTPUTS_TABLE,current["id"])
                if (exact_story_snapshot(paid_output,parent["id"])!=snapshot
                        or story_seconds(paid_output)!=cap
                        or fingerprint(parent["id"],resolve_content_voice_id(paid_parent, client=client),
                            story_text_for_output(paid_output,paid_parent),cap)!=digest
                        or parse_json_field(field(paid_output,RECEIPT))!=claim):
                    raise StoryVoiceoverError("Story voice or claim changed before paid synthesis")
                durable.assert_current_source(client, paid_parent)
                # LLM prompts require a 10–16-word opening. Existing source
                # revisions may legitimately be shorter; never rearm a paid
                # claim or stop production solely for this creative concern.
                if len(text.split()) < 10:
                    logger.info("Story narration below preferred 10-word opening; final review may assess it")
                raw=synthesize_voiceover_by_id(text,voice_id=voice_id,on_provider_receipt=durable.record_provider)
                settings=pipeline_settings(client)
                _,data=normalize_voiceover(raw,filename="story-"+digest[:16]+".mp3",
                    normalizer_base_url=settings.get(PIPELINE_SETTING_NORMALIZER_URL))
                measured=checked_voice(data,cap)
                durable.prepare(raw,data)
                provenance=durable.provenance()
                claim={**claim,"state":"prepared","sha256":hashlib.sha256(data).hexdigest(),**provenance}
                client.update_record(PLATFORM_OUTPUTS_TABLE,current["id"],{RECEIPT:json.dumps(claim)},typecast=True)
                persisted=client.get_record(PLATFORM_OUTPUTS_TABLE,current["id"])
                if parse_json_field(field(persisted,RECEIPT))!=claim:
                    raise StoryVoiceoverError("Story narration checksum receipt not durably recorded")
                storage.put_object(key,data,"audio/mpeg")
                readback=storage.read_story_audio(key,claim["sha256"])
                if readback!=data:
                    raise StoryVoiceoverError("Story narration upload readback not confirmed")
                durable.verify(readback)
            except Exception as exc:
                # An ambiguous receipt or transport failure cannot release the
                # atomic claim. Only the still-owned exact output may be annotated.
                try:
                    durable.fail()
                except Exception:
                    logger.warning("Story durable claim failure transition unverified")
                try:
                    latest=client.get_record(PLATFORM_OUTPUTS_TABLE,current["id"])
                    latest_claim=parse_json_field(field(latest,RECEIPT)) or {}
                    if (isinstance(latest_claim,dict) and latest_claim.get("claim_token")==claim["claim_token"]
                            and latest_claim.get("fingerprint")==digest
                            and exact_story_snapshot(latest,parent["id"])==snapshot):
                        client.update_record(PLATFORM_OUTPUTS_TABLE,current["id"],{
                            RECEIPT:json.dumps({**claim,"state":"failed"})},typecast=True)
                except Exception:
                    logger.warning("Story output failure receipt readback unavailable")
                raise StoryVoiceoverError("Story narration preparation failed; reconcile its exact attempt") from exc
        fresh=client.get_record(PLATFORM_OUTPUTS_TABLE,current["id"])
        live_parent=client.get_record(CONTENT_ITEMS_TABLE,parent["id"])
        if fingerprint(parent["id"],resolve_content_voice_id(live_parent, client=client),
                story_text_for_output(current,live_parent),cap)!=digest:
            raise StoryVoiceoverError("Parent script or voice changed before narration binding")
        if exact_story_snapshot(fresh,parent["id"])!=snapshot or story_seconds(fresh)!=cap:
            raise StoryVoiceoverError("Story changed before narration binding")
        revision = market_story_revision(fresh, live_parent)
        if revision:
            provenance = {**provenance, "creative_revision": "3159-market-story-v1",
                "previous_fingerprint": revision["previous_fingerprint"],
                "original_caption_sha256": hashlib.sha256(revision["old_caption"].encode()).hexdigest(),
                "original_script_sha256": hashlib.sha256(revision["source"].encode()).hexdigest()}
        patch={"Voiceover_URL":url,"Voiceover_Duration_Seconds":measured,
               "Studio_Effective_Voiceover_Duration_Seconds":measured,"Voiceover_Render_Volume":1,
               "Voiceover_Tail_Seconds":0,"Studio_Effective_Voiceover_Tail_Seconds":0,
               RECEIPT:json.dumps({"fingerprint":digest,"state":"verified","url":url,"text":text,
                    "seconds":measured,"sha256":hashlib.sha256(data).hexdigest(),**provenance},separators=(",",":"))}
        if reserved_highline:
            if not reserved_highline_identity(fresh, live_parent) or not provenance.get("history_original_sha256"):
                raise StoryVoiceoverError("Reserved High Line original narration or creative identity unverified")
            patch["Output_Caption"] = HIGHLINE_RESERVED_CAPTION
            patch["Output_Hashtags"] = HIGHLINE_RESERVED_CAPTION.rsplit("\n\n",1)[-1]
        if revision:
            patch["Output_Caption"] = revision["caption"]
            patch["Output_Hashtags"] = revision["caption"].rsplit("\n\n",1)[-1]
        client.update_record(PLATFORM_OUTPUTS_TABLE,fresh["id"],patch,typecast=True)
        if reserved_highline:
            confirmed = client.get_record(PLATFORM_OUTPUTS_TABLE,fresh["id"])
            if (not reserved_highline_identity(confirmed,live_parent)
                    or field_str(confirmed,"Output_Caption").replace("\\n","\n") != HIGHLINE_RESERVED_CAPTION
                    or parse_json_field(field(confirmed,RECEIPT)) != json.loads(patch[RECEIPT])):
                raise StoryVoiceoverError("Reserved High Line narration and copy not durably bound")
            return confirmed
        if revision:
            confirmed = client.get_record(PLATFORM_OUTPUTS_TABLE,fresh["id"])
            if (field_str(confirmed,"Output_Caption") != revision["caption"]
                    or field_str(confirmed,"Output_Hashtags") != patch["Output_Hashtags"]
                    or parse_json_field(field(confirmed,RECEIPT)) != json.loads(patch[RECEIPT])
                    or not held_storage_identity(confirmed,live_parent)):
                raise StoryVoiceoverError("Market Story caption and narration receipt not durably bound")
            return confirmed
        expected = {**fresh,"fields":{**fresh["fields"],**patch}}
        if provenance.get("provenance_version") == 1:
            return confirm_new_story_binding(client, expected, live_parent, digest, cap)
        return expected


def confirm_new_story_binding(client, expected, parent, digest, cap):
    """New narration must be persisted and still match current voice before render."""
    from p2.elevenlabs_client import resolve_content_voice_id
    confirmed = client.get_record(PLATFORM_OUTPUTS_TABLE, expected["id"])
    live_parent = client.get_record(CONTENT_ITEMS_TABLE, parent["id"])
    if (confirmed.get("id") != expected["id"]
            or live_parent.get("id") != parent["id"]
            or exact_story_snapshot(confirmed, parent["id"]) != exact_story_snapshot(expected, parent["id"])
            or story_seconds(confirmed) != cap
            or parse_json_field(field(confirmed, RECEIPT)) != parse_json_field(field(expected, RECEIPT))
            or field_str(confirmed, "Review_Status").strip().lower() == "approved"
            or field_str(confirmed, "Output_Status").strip().lower() in {"approved for publishing", "published", "cancelled"}
            or field_str(confirmed, "Published_At") or field_str(confirmed, "Platform_Post_URL")
            or fingerprint(parent["id"], resolve_content_voice_id(live_parent, client=client),
                           story_text_for_output(confirmed, live_parent), cap) != digest):
        raise StoryVoiceoverError("New Story narration binding readback or canonical voice changed")
    return confirmed


def private_story_render_url(output, parent):
    """Build only the exact verified source URL for same-host Remotion."""
    if not needs_story_voiceover(output):
        return None
    receipt = parse_json_field(field(output, RECEIPT)) or {}
    if not receipt:
        return None  # explicitly supplied Story voiceover
    if not isinstance(receipt, dict) or receipt.get("state") != "verified":
        raise StoryVoiceoverError("Story narration receipt is not verified")
    digest, sha = receipt.get("fingerprint"), receipt.get("sha256")
    parent_id = (parent or {}).get("id", "")
    if not (re.fullmatch(r"rec[A-Za-z0-9]{14}", parent_id)
            and isinstance(digest, str) and re.fullmatch(r"[a-f0-9]{64}", digest)
            and isinstance(sha, str) and re.fullmatch(r"[a-f0-9]{64}", sha)):
        raise StoryVoiceoverError("Story narration receipt identity invalid")
    url = f"https://media.chicagoshining.com/studio/previews/story-voiceover/{parent_id}/{digest}.mp3"
    if receipt.get("url") != url or field_str(output, "Voiceover_URL") != url:
        raise StoryVoiceoverError("Story narration receipt/source mismatch")
    return f"http://127.0.0.1:3350/internal/story-audio/{parent_id}/{digest}/{sha}.mp3"
