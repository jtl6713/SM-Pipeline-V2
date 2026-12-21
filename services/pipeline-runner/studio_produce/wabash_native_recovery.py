"""Exact native seed proof for original committed producer continuation.

Wabash retains its separate exact one-shot scope; ordinary accepted plans may use the
same native seed proof. Only pre-review seed rows are eligible; this module never changes production
records, leases, media, approval, scheduling, or provider state.
"""
from render.fields import field, field_str, first_linked_id, parse_json_field
from render.concurrent_claim import LEDGER, claim_marker, producer_claim_route
from studio_produce.context import master_assets, read_committed_fanout
from studio_produce.job import job_is_stale
from studio_produce.native_gallery import native_review_manifest_ready
from studio_produce.selected_photo_identity import needs_selected_photo_acceptance

REQUEST = "recYRODQWRRkZYjHG"
PARENT = "recguvicBU92scw6L"
JOB = "spj-2929248cc319"
SOURCES = ["d37d03f369d74c6ab6", "e84c00753efc40ca8b", "e56ccb71e2cd41c7be", "ef7669d0b37b44f791", "af48e137bc95455298", "9be1fdf26464464bab", "f2aece61d2214105a2", "c054753e0f9d4aeeba"]
OUTPUTS = {
    "rec0fm2C82wa0ELcG": (13230, "Instagram", "Carousel", "recxmDeAxreo7N7bp", "4:5"),
    "recoTdPF21NopcWSK": (13232, "TikTok", "Multi-Photo", "recHoo5zaSBWrJ3GL", "9:16"),
    "recgVYSGISz4e9oj5": (13233, "Facebook", "Multi-Image Post", "recJA78DbXyRvWoPB", "4:5"),
}
OUTPUT_UUIDS = {
    "rec0fm2C82wa0ELcG": "be9a1550-39db-4918-8f10-f1eb344ba042",
    "recoTdPF21NopcWSK": "7c8fc0f1-5f3f-4881-8971-c6945fb0cf77",
    "recgVYSGISz4e9oj5": "2757a542-acea-4e7e-a4b6-3bcb13849419",
}
WAIT_DETAIL = "Waiting for complete committed platform destination handoff"

_NATIVE = {("Instagram","Carousel","4:5"), ("Facebook","Multi-Image Post","4:5"), ("TikTok","Multi-Photo","9:16")}
_VIDEO = {("Instagram","Reel","9:16"), ("Instagram","Story","9:16"), ("Facebook","Reel","9:16"),
          ("Facebook","Story","9:16"), ("TikTok","Video Draft","9:16"), ("YouTube","Short","9:16")}


def ordinary_plan(request):
    """Use the accepted original plan, not a globally fixed six-output count."""
    if (field_str(request,"Request_Status") != "Promoted"
            or field_str(request,"Production_Notes").strip() != "origin=autonomous"
            or field_str(request,"Test_Run_ID") or needs_selected_photo_acceptance(request)
            or field_str(request,"Script_Mode").lower() != "ai decides"
            or field_str(request,"Voiceover_Mode").lower() != "yes"):
        return None
    kind = field_str(request,"Master_Content_Type")
    allowed = _NATIVE if kind in {"Carousel","Photo Set"} else _VIDEO if kind == "Vertical Short Video" else set()
    plan = parse_json_field(field(request,"Studio_Output_Plan_JSON"))
    if (not isinstance(plan,dict) or plan.get("schema_version") != "item4.output-plan.1"
            or plan.get("production_request_record_id") != request.get("id")):
        return None
    items = plan.get("items")
    if not isinstance(items,list) or not 1 <= len(items) <= len(allowed):
        return None
    keys = [(p.get("platform"),p.get("output_type"),p.get("aspect_ratio")) for p in items if isinstance(p,dict)]
    if (len(keys) != len(items) or any(not all(isinstance(v,str) for v in k) for k in keys)
            or len(set(keys)) != len(items) or not set(keys) <= allowed):
        return None
    if any((p,"Reel",ratio) not in keys for p,t,ratio in keys if t == "Story"):
        return None
    return set(keys)


def ordinary_plan_matches(request, outputs):
    plan = ordinary_plan(request)
    if not plan or len(outputs) != len(plan):
        return False
    sources = [a.get("id") for a in master_assets(request)]
    if not sources or not all(isinstance(s,str) and s for s in sources) or len(set(sources)) != len(sources):
        return False
    keys, destinations = [], []
    for row in outputs:
        selected = parse_json_field(field(row,"Selected_Assets_JSON"))
        dest = first_linked_id(field(row,"Production_Request_Output"))
        if (not isinstance(selected,dict) or not dest
                or selected.get("authority") != "studio_owner_uploaded_exact_source"
                or selected.get("selection_status") != "Selected" or selected.get("validation_status") != "Valid"
                or selected.get("production_request_record_id") != request.get("id")
                or selected.get("production_request_output_record_id") != dest
                or selected.get("platform") != field_str(row,"Platform")
                or selected.get("output_type") != field_str(row,"Studio_Output_Type")):
            return False
        clips = selected.get("selected_clips")
        expected = sources[:1] if field_str(row,"Studio_Output_Type") == "Story" else sources
        if (not isinstance(clips,list) or
                [clip.get("source_asset_id") if isinstance(clip,dict) else None for clip in clips] != expected):
            return False
        ratio = selected.get("aspect_ratio")
        if not isinstance(ratio,str):
            return False
        keys.append((field_str(row,"Platform"),field_str(row,"Studio_Output_Type"),ratio))
        destinations.append(dest)
    return len(set(destinations)) == len(outputs) and set(keys) == plan



def scoped_job(request, job):
    return request.get("id") == REQUEST and job.get("job_id") == JOB


def seed(request, row):
    """Prove a single original, unapproved native seed, including its preview."""
    request_id = request.get("id")
    selected = parse_json_field(field(row,"Selected_Assets_JSON"))
    if not isinstance(selected,dict):
        return False
    if request_id == REQUEST:
        spec = OUTPUTS.get(row.get("id"))
        if not spec:
            return False
        number, platform, kind, destination, ratio = spec
        parent_id, sources = PARENT, SOURCES
    else:
        plan = ordinary_plan(request)
        platform, kind, ratio = field_str(row,"Platform"), field_str(row,"Studio_Output_Type"), selected.get("aspect_ratio")
        if not isinstance(ratio,str):
            return False
        key = (platform,kind,ratio)
        if not plan or key not in plan or key not in _NATIVE:
            return False
        number = field_str(row,"Output_ID")
        destination = first_linked_id(field(row,"Production_Request_Output"))
        parent_id = first_linked_id(field(request,"Promoted_Content_Item"))
        sources = [a.get("id") for a in master_assets(request)]
        if (not number or not destination or not parent_id or not sources
                or not all(isinstance(s,str) and s for s in sources)
                or len(set(sources)) != len(sources) or selected.get("SM_Studio_Native_Gallery_2873")):
            return False
    clips = selected.get("selected_clips")
    if (not isinstance(clips,list) or len(clips) != len(sources)
            or [c.get("source_asset_id") if isinstance(c,dict) else None for c in clips] != sources
            or selected.get("authority") != "studio_owner_uploaded_exact_source"
            or selected.get("production_request_record_id") != request_id
            or selected.get("production_request_output_record_id") != destination
            or selected.get("platform") != platform or selected.get("output_type") != kind
            or selected.get("aspect_ratio") != ratio or selected.get("selection_status") != "Selected"
            or selected.get("validation_status") != "Valid"
            or not native_review_manifest_ready(row)):
        return False
    preview = field_str(row, "Studio_Preview_URL")
    if preview and not (platform == "TikTok" and preview == str(clips[0].get("url") or "")):
        return False
    if (field_str(row, "Output_ID") != str(number) or field_str(row, "Platform") != platform
            or field_str(row, "Studio_Output_Type") != kind
            or first_linked_id(field(row, "Production_Request_Output")) != destination
            or first_linked_id(field(row, "Content_Item")) != parent_id
            or field_str(row, "Output_Status") != "In Production"
            or field_str(row, "Render_Status") != "Native Photo Route"
            or field_str(row, "Review_Status") != "Pending Review"
            or field_str(row, "Publish_Status") not in {"Not Ready", "Ready to Publish"}
            or field(row, "Do_Not_Publish") is not False or field(row, "Auto_Publish_Enabled") is True
            or field(row, "Studio_Render_Review_Hold_Active") is True
            or any(field_str(row, key) for key in (
                "Test_Run_ID", "Production_Approved_At", "Published_At", "Scheduled_Post_Date",
                "Studio_Scheduled_At", "YouTube_Scheduled_Publish_At", "Platform_Post_URL", "Platform_Post_ID",
                "Platform_Media_ID", "Platform_Publish_Response", "Platform_Publish_Response_JSON",
                "Publish_Started_At", "Last_Publish_Attempt_At", "Studio_Publish_Dispatch_At", "Publish_Locked_At",
                "Publish_Hold_Reason", "Studio_Review_Hold_ID", "Studio_Render_Review_Hold_ID",
                "SM_Factory_Supabase_Approval_Receipt", "Factory_Review_Handoff_Safety_Hold_At",
                "Remotion_Job_ID", "Remotion_Status_URL", "Final_File_URL", "Final_File_ID", "Publish_Asset_URL",
                "Studio_Story_Voiceover_Receipt_JSON", "Studio_Selected_Photo_Render_Claim"))
            or any(field_str(row, key) not in {"", "0"} for key in ("Publish_Attempt_Count", "Studio_Publish_Dispatch_Count"))
            or claim_marker(row) is not None or producer_claim_route(row) is not None):
        return False
    return True


def candidate(client, request, job, parent, outputs, *, parity=read_committed_fanout, rest=None):
    """No mutation: prove complete committed fanout before the one-shot rearm."""
    if (not scoped_job(request, job) or not parent or parent.get("id") != PARENT
            or job.get("step") != "stamp" or job.get("route") != "uploaded:photo_sequence"
            or job.get("detail") != WAIT_DETAIL or job.get("paused") or job.get("error") or not job_is_stale(job)
            or needs_selected_photo_acceptance(request)
            or field_str(request, "Request_Status") != "Promoted"
            or field_str(request, "Production_Notes").strip() != "origin=autonomous"
            or field_str(request, "Master_Content_Type") != "Carousel"
            or first_linked_id(field(request, "Promoted_Content_Item")) != PARENT
            or any(field_str(request, key) != "Ready" for key in ("Studio_Master_Asset_Status", "Studio_Output_Plan_Status", "Studio_Variant_Status"))
            or any(field_str(parent, key) for key in ("Voiceover_URL", "Voiceover_Normalization_Details"))
            or [a.get("id") for a in master_assets(request)] != SOURCES
            or len(outputs) != len(OUTPUTS) or {o.get("id") for o in outputs} != set(OUTPUTS)
            or not all(seed(request, row) for row in outputs)):
        return False
    try:
        if not parity(client, request, parent, outputs):
            return False
        if rest is None:
            from supabase_pipeline import _rest
            rest = lambda path: _rest(client._settings, path, "GET")
        uuids = list(OUTPUT_UUIDS.values())
        typed = rest("platform_outputs?id=in.(" + ",".join(uuids) + ")&select=id,airtable_record_id&limit=4")
        if not isinstance(typed, list) or len(typed) != len(OUTPUT_UUIDS) or {x.get("airtable_record_id"):x.get("id") for x in typed} != OUTPUT_UUIDS:
            return False
        claims = rest(LEDGER + "?output_id=in.(" + ",".join(uuids) + ")&select=claim_id&limit=1")
        stories = rest("studio_story_narration_claims?content_record_id=eq." + PARENT + "&select=claim_token&limit=1")
        return isinstance(claims, list) and not claims and isinstance(stories, list) and not stories
    except (KeyError, TypeError, ValueError, RuntimeError):
        return False
