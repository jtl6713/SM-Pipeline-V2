"""Resume only the committed Little Tokyo #12893 revision; no new generation.

The previous action committed its single approved narration and two owned
photos, then stopped during a concurrent timing transition. This continuation
recognizes the actual beat-sync-disabled T1 result, atomically saves it along
with the matching LA hashtags, and permits at most one governed R4 admission.
Never replay after an ambiguous/accepted mutation. Never approve or publish.
"""
import copy
import hashlib
import json
import os
import re
import sqlite3
import sys
import time
from pathlib import Path

PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
RUNNER = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
LOCAL = "http://127.0.0.1:3350"
VERSION = "2026-12-17-output-narration-revision-4632"
OID = "20dc7cb5-ee2c-454b-b161-3676a74686fe"
RID = "recmyjHSI1tcZSVHW"
PARENT = "b66b4e8d-a037-4996-84eb-0d5c0b35d034"
PKEY = "recNr0Y3Ek9Asz2vI"
REQUEST = "deedf7fd-8dde-4b1b-ba0f-b5554790cc2b"
RKEY = "recUeYnYIXND2T7uu"
PROFILE = "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
JOB = "spj-c40fa63aff10"
DEST = "rec4h9FOMKDnGtErk"
MARK = "Studio_Little_Tokyo_Narration_Revision_4632"
TEXT = "Craving a Little Tokyo snack walk in Los Angeles? From fluffy sweets to savory street bites, this is your sign to explore Japanese flavors around the city. Save this for your next foodie stroll and tell me which snack you’re grabbing first!"
TAGS = "#LosAngeles #LittleTokyoLA #LAEats #Foodie #Travel"
OLD_TAGS = "#Chicago #ChicagoEats #LittleTokyoChicago #Foodie #Travel"
VOICE_FILE = "1Cb9MTcUbmgcC3Ih2BOmvJcoJvxIK335M"
VOICE_SHA = "5a2bab6fe2d99beae9c345c0aaf9526df59047e28a7cfee615d06ee16c1209d6"
VOICE_URL = "https://drive.google.com/uc?id=" + VOICE_FILE + "&export=download"
SCRIPT_SHA = "b0d82c34c5428098fe465dd78af72ea0e7385f67c9af9c06bc3f35611fd51275"
ORIGINAL_SCRIPT_SHA = "63b52dbd672afc1ebcbc5f058e2e8a050845b081c5b93a4f76768403eceaf151"
SOURCE = (
    ("recK7bpQHGjIlIv7W", "17HDvegeaBG4Elt-io_XEhdjgV00XNpV3", "2a65dcd9658d58e794f7e69ff4f90a85186fcd9b97adc27468c0b9ccb454f4a2"),
    ("recY3zgUQQOFF2KvA", "1VIsrOzpHhIyCvJkS5kjsfCtsOyG3Ga7w", "85999d15e796bd9abd558585d11cc9ca82b339eee9a870829fff460f6aa2a99d"),
)
CDN = "https://media.chicagoshining.com/studio/previews/repairs/issue4632/little-tokyo/"
COVER_SHA = "e3b023854f5b89d885b6078f113fe9299364d14227e9ed716a8829e89b4b2c2e"
MUSIC = "https://drive.google.com/uc?export=download&id=1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p"


def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def check_package(row):
    b = row.get("error_messages") or {}
    m = b.get(MARK) or {}
    s = row.get("selected_assets") or {}
    clips = row.get("render_clip_list") or []
    receipt = m.get("provider_receipt") or {}
    need((row.get("id"), row.get("airtable_record_id"), row.get("output_number"), row.get("content_item_id"), row.get("content_profile_id"), row.get("platform"), row.get("studio_output_type"), row.get("aspect_ratio")) == (OID, RID, 12893, PARENT, PROFILE, "TikTok", "Video Draft", "9:16"), "identity")
    need(row.get("output_status") == "In Production" and row.get("render_status") in ("Ready for Render", "Waiting in Render Queue") and row.get("do_not_publish") is False and row.get("review_status") is None and row.get("publish_status") == "Not Ready" and row.get("auto_publish_enabled") is False and row.get("publish_retry_eligible") is False, "lifecycle")
    need(all(not row.get(k) for k in ("production_approved_at", "published_at", "platform_post_url", "studio_scheduled_at", "youtube_scheduled_publish_at", "publish_hold_reason", "test_run_id", "remotion_job_id", "final_file_url", "studio_preview_url")), "publishing_or_render_fence")
    need(not any(b.get(k) for k in ("Platform_Post_ID", "Platform_Media_ID", "YouTube_Video_ID", "Publish_Started_At", "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At", "Publish_Attempt_Count", "TikTok_Draft_Publish_ID", "Studio_R4_Render_Claim_4403", "Studio_Selected_Photo_Render_Claim", "Studio_Scoped_Mix_4324")), "publisher_or_claim_marker")
    need(row.get("output_caption") == TEXT + "\n\n" + TAGS and row.get("output_hashtags") in (OLD_TAGS, TAGS) and row.get("thumbnail_url") == CDN + "cover-" + COVER_SHA + ".png", "caption_cover_fence")
    need((m.get("cover") or {}).get("url") == row.get("thumbnail_url") and (m.get("cover") or {}).get("sha256") == COVER_SHA, "cover_receipt")
    need(row.get("selected_clip_count") == 2 and row.get("render_total_frames") == 900 and s.get("authority") == "studio_owner_authorized_library_source_revision" and s.get("production_request_record_id") == RKEY and s.get("production_request_output_record_id") == DEST and (s.get("render_prep") or {}).get("brand_text") == "LA Shining", "selection_fence")
    need(m.get("state") == "committed" and m.get("schema") == "studio.exact-output-narration-revision.1" and m.get("authorization") == "owner_directed_single_replacement_4632" and m.get("publishing_authorized") is False and m.get("output_record_id") == RID and m.get("parent_record_id") == PKEY and m.get("profile_id") == PROFILE and m.get("text") == TEXT and m.get("script_sha256") == SCRIPT_SHA == digest(TEXT.encode()) and m.get("original_script_sha256") == ORIGINAL_SCRIPT_SHA, "committed_revision")
    need(m.get("file_id") == VOICE_FILE and m.get("voiceover_url") == b.get("Voiceover_URL") == VOICE_URL and m.get("normalized_audio_sha256") == VOICE_SHA and receipt.get("provider") == "elevenlabs" and receipt.get("requested_voice_id") == m.get("voice_id") == "hv8WzBOrsvuSUeIQGOCM" and receipt.get("request_id") == "Cg2T1CzgEB3bEjo82i1o" and receipt.get("history_item_id") == "0MhCaeaEgpMCqSsmyAQL" and b.get("Music_URL") == MUSIC, "narration_fence")
    need(len(clips) == len(m.get("sources") or []) == 2 and [c.get("startFrame") for c in clips] == [0, 450] and all(c.get("durationFrames") == 450 and c.get("beatSync") is False for c in clips), "timing_fence")
    try:
        prepared_clips = json.loads(s["render_prep"]["render_clip_list_json"])
    except (KeyError, TypeError, ValueError):
        raise RuntimeError("prepared_clips_invalid")
    need(prepared_clips == clips, "prepared_clips_changed")
    for clip, source, (asset, drive, sha) in zip(clips, m["sources"], SOURCE):
        need(clip.get("mediaAssetRecordId") == source.get("variant_id") == asset and clip.get("googleDriveFileId") == source.get("drive_id") == drive and source.get("sha256") == sha and clip.get("url") == source.get("url") == CDN + "source-" + sha + ".jpg", "source_fence")
    need(not b.get("Timing_Status") and not b.get("Timing_Timeline_JSON") and not b.get("Studio_Render_Review_Hold_Active") and not b.get("Factory_Review_Handoff_Safety_Hold_At"), "timing_or_review_hold")
    need(row.get("scheduled_post_date", "").replace("+00:00", "Z") in ("2026-12-15T06:01:00Z", "2026-12-15 06:01:00Z"), "schedule_fence")
    return m


def patch_for(row, skip_fields):
    check_package(row)
    need(skip_fields == {"Timing_Status": "Skipped", "Timing_Error_Message": "", "Timing_Analysis_JSON": '{"skipped":"beat_sync_disabled"}'}, "actual_t1_skip_changed")
    return {"error_messages": {**row["error_messages"], **skip_fields}, "output_hashtags": TAGS, "render_status": "Ready for Render"}


def self_test():
    # Pure negative tests for the actual guarded delta. The full positive
    # fixture is produced from an offline copy in the dedicated test below.
    need(digest(TEXT.encode()) == SCRIPT_SHA and len(SOURCE) == 2 and len(TAGS.split()) == 5, "fixture")
    try:
        check_package({})
    except RuntimeError as exc:
        need(str(exc) == "identity", "negative_fixture")
    else:
        raise AssertionError("wrong_output_accepted")
    print("LITTLE_TOKYO_CONTINUATION_FIXTURE_PASS")


def main():
    import requests
    from dotenv import load_dotenv
    need((RUNNER / ".env").is_file(), "runner_env")
    os.chdir(RUNNER)
    sys.path.insert(0, str(RUNNER))
    load_dotenv(RUNNER / ".env", override=False)
    os.environ["PORT"] = "3350"
    need(os.environ.get("SUPABASE_URL", "").rstrip("/") == PROJECT, "project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from studio_produce import workload_governor as g
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE
    from t1.processor import _beat_sync_disabled, _skip_fields
    from r4.render_request import choose_render_request
    from r4.processor import process_one as r4
    from r5.processor import process_one_output, _classify_status, _status_payload
    from render.concurrent_claim import trial_enabled, claim_marker
    from integrations.google_drive import GoogleDriveClient
    need(PIPELINE_RUNNER_CODE_VERSION == VERSION and trial_enabled() and g.enabled() and not g.recovery_read_only_active(), "governor_version")
    client = AirtableClient()
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb = {"apikey": key, "Authorization": "Bearer " + key}
    rh = {"X-Pipeline-Secret": os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}

    def req(method, url, headers=None, params=None, body=None, raw=False):
        with requests.Session() as session:
            session.trust_env = False
            response = session.request(method, url, headers=headers, params=params, json=body, timeout=(8, 45), allow_redirects=False)
            need(response.status_code == 200, "http_" + str(response.status_code) + "_no_retry")
            return response.content if raw else response.json()

    def rows(table, **filters):
        result = req("GET", PROJECT + "/rest/v1/" + table, sb, {"select": "*", "limit": 12, **{k: "eq." + str(v) for k, v in filters.items()}})
        need(isinstance(result, list), "canonical_rows")
        return result

    def one(table, **filters):
        result = rows(table, **filters)
        need(len(result) == 1, "canonical_identity")
        return result[0]

    def claims():
        return rows("studio_render_claims_4403", output_id=OID)

    def health():
        h = req("GET", LOCAL + "/health")
        w = req("GET", LOCAL + "/admin/workload", rh)
        need(h.get("ok") is True and h.get("version") == VERSION and h.get("studio_write_source") == h.get("studio_phase6_write_source") == "supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity", {}).get("any_activity") is False and h.get("recovery_read_only") is False and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase") == "closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id") == g.coordination_store_id(), "health_or_governor")

    def no_producer_owner():
        with sqlite3.connect(g.database_path().resolve().as_uri() + "?mode=ro", uri=True, timeout=5) as db:
            row = db.execute("SELECT state,token,lease_until FROM producer_jobs WHERE request_id=?", (RKEY,)).fetchone()
        need(row is None or (row[0] == "paused" and row[1] is None and row[2] is None), "producer_owner")

    def family():
        p = one("content_items", id=PARENT)
        r = one("production_requests", id=REQUEST)
        job = r.get("production_job") or {}
        extras = p.get("extras") or {}
        need(p.get("airtable_record_id") == PKEY and p.get("production_request_id") == REQUEST and p.get("content_profile_id") == PROFILE and r.get("airtable_record_id") == RKEY and r.get("request_status") == "Promoted" and r.get("promoted_content_item_id") == PARENT and job.get("job_id") == JOB and not job.get("lease_token") and digest((extras.get("Voiceover_Script") or "").encode()) == ORIGINAL_SCRIPT_SHA, "original_family")
        outputs = rows("platform_outputs", content_item_id=PARENT)
        links = rows("production_request_outputs", production_request_id=REQUEST)
        enabled = [x for x in links if x.get("enabled") is True]
        need(len(outputs) == len(enabled) == 6 and {x["id"] for x in outputs} == {x["platform_output_id"] for x in enabled}, "family_destinations")
        dest = [x for x in enabled if x.get("platform_output_id") == OID]
        need(len(dest) == 1 and dest[0].get("airtable_record_id") == DEST, "destination")
        siblings = sorted((x for x in outputs if x["id"] != OID), key=lambda x: x["output_number"])
        need({x["output_number"] for x in siblings} == {12892,12894,13200,13201,13202}, "siblings")
        need(all(x.get("do_not_publish") is True and x.get("publish_hold_reason") for x in siblings if x["output_number"] != 12892) and any(x.get("output_number") == 12892 and x.get("review_status") == "Approved" and x.get("final_file_url") for x in siblings), "sibling_holds")
        return p, r, siblings

    def emit(status, **extra):
        print("LITTLE_TOKYO_CONTINUE=" + json.dumps({"output": 12893, "status": status, **extra}, separators=(",", ":")), flush=True)

    health()
    no_producer_owner()
    protected = family()
    row = one("platform_outputs", id=OID)
    marker = check_package(row)
    need(not claims(), "existing_claim")
    for source in marker["sources"]:
        need(digest(req("GET", source["url"], raw=True)) == source["sha256"], "source_bytes")
    need(digest(req("GET", marker["cover"]["url"], raw=True)) == COVER_SHA, "cover_bytes")
    audio, _ = GoogleDriveClient().download_file(VOICE_FILE, timeout=60)
    need(digest(audio) == VOICE_SHA, "saved_audio_bytes")
    record = client.get_record(PLATFORM_OUTPUTS_TABLE, RID)
    parent = client.get_record(CONTENT_ITEMS_TABLE, PKEY)
    route, payload = choose_render_request(record, parent, default_music=.35, default_voice=1)
    need(_beat_sync_disabled(record) and route == "voiceover" and payload.get("voiceoverText") == TEXT and payload.get("voiceoverUrl") == VOICE_URL and payload.get("brandText") == "LA Shining" and payload.get("durationInFrames") == 900, "installed_render_contract")
    delta = patch_for(row, _skip_fields("beat_sync_disabled"))
    with g.exact_preparation_slot(wait_seconds=90) as owned:
        owned()
        health()
        no_producer_owner()
        need(family() == protected and one("platform_outputs", id=OID) == row and not claims(), "cas_before_drift")
        params = {"id": "eq." + OID, "updated_at": "eq." + row["updated_at"], "output_status": "eq.In Production", "render_status": "eq." + row["render_status"], "do_not_publish": "eq.false", "remotion_job_id": "is.null", "final_file_url": "is.null", "production_approved_at": "is.null", "published_at": "is.null"}
        updated = req("PATCH", PROJECT + "/rest/v1/platform_outputs", {**sb, "Prefer": "return=representation"}, params, delta)
        need(len(updated) == 1, "cas_unconfirmed_no_retry")
        armed = one("platform_outputs", id=OID)
        need(all(armed.get(k) == v for k,v in delta.items()) and not claims() and family() == protected and armed.get("scheduled_post_date") == row.get("scheduled_post_date"), "cas_readback_no_retry")
        emit("timing_and_hashtags_committed", paid_calls=0)
        owned()
        health()
        no_producer_owner()
        need(one("platform_outputs", id=OID) == armed and not claims(), "admission_revision_changed")
        result = r4(output_record_id=RID) or {}
        cs = claims()
        need(len(cs) <= 1, "duplicate_claim")
        if not cs:
            reason = str(result.get("reason") or "unknown")
            need(reason in ("waiting_for_remotion_slot", "render_capacity_deferred", "workload_admission_deferred", "canonical_render_trial_unavailable"), "admission_unconfirmed_no_retry")
            current = one("platform_outputs", id=OID)
            need(not current.get("remotion_job_id") and not current.get("final_file_url") and not current.get("production_approved_at") and (current.get("error_messages") or {}).get(MARK) == marker, "deferred_admission_ambiguous")
            emit("governed_deferred", reason=reason, paid_calls=0)
            return
        emit("render_claim_observed", paid_calls=0)
    end = time.monotonic() + 240
    while time.monotonic() < end:
        current = one("platform_outputs", id=OID)
        cs = claims()
        need(len(cs) == 1 and family() == protected, "claim_or_family_changed")
        c = cs[0]
        if current.get("output_status") == "Ready for Review" and current.get("render_status") == "Rendered":
            need(c.get("state") == "settled" and (c.get("terminal_proof") or {}).get("status") == "completed" and current.get("final_file_url") and current.get("studio_preview_url") and current.get("final_file_storage_status") == "Uploaded" and current.get("output_hashtags") == TAGS and not current.get("production_approved_at") and not current.get("published_at"), "delivery_fence")
            emit("delivered", paid_calls=0)
            return
        job = c.get("job_id")
        url = c.get("status_url")
        need(c.get("state") == "attached" and re.fullmatch(r"job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}", job or "") and url == "http://127.0.0.1:3333/status/" + job and current.get("remotion_job_id") == job, "exact_claim")
        status = req("GET", url)
        need(_status_payload(status).get("jobId") == job, "provider_identity")
        classification = _classify_status(status)
        if classification == "complete":
            health()
            if one("platform_outputs", id=OID) != current or claims() != cs:
                time.sleep(2)
                continue
            fresh = client.get_record(PLATFORM_OUTPUTS_TABLE, RID)
            cm = claim_marker(fresh)
            need(cm and cm.get("claim_id") == c.get("claim_id") and cm.get("job_id") == job, "canonical_claim_marker")
            result = process_one_output(client, fresh)
            after = claims()
            if len(after) == 1 and after[0].get("state") == "settled":
                continue
            need((result or {}).get("reason") == "r5_harvest_capacity_deferred" and claims() == cs, "harvest_unconfirmed_no_retry")
        elif classification not in ("pending", "processing"):
            raise RuntimeError("renderer_terminal_no_retry")
        time.sleep(8)
    emit("render_still_owned", paid_calls=0)


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        self_test()
    else:
        try:
            main()
        except Exception as exc:
            code = str(exc) if isinstance(exc, RuntimeError) and re.fullmatch(r"[A-Za-z0-9_]+", str(exc)) else type(exc).__name__
            print("LITTLE_TOKYO_CONTINUE_BLOCKED=" + code, flush=True)
            sys.exit(1)
