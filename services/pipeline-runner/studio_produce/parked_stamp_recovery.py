"""One bounded recovery for six audited committed destination handoffs.

No output state, hold, provider receipt, or creative configuration is changed
here. Only the existing governor may re-admit the original producer job.
"""
import json

from render.fields import field, field_str, first_linked_id
from studio_produce.context import read_committed_fanout
from studio_produce.job import job_is_stale
from studio_produce.selected_photo_identity import needs_selected_photo_acceptance
from render.concurrent_claim import claim_marker, producer_claim_route, snapshot, LEDGER
from studio_produce.story_voiceover import STORY_MISSING_SENTENCE, RECEIPT

WAIT_DETAIL = "Waiting for complete committed platform destination handoff"
PUBLISH_ONLY_HOLD = "Recovery fanout requires separate safety verification before publishing."
# Request -> exact logical job, exact parent, all six output numbers, existing holds.
SCOPE = {
    "recqvPmwhrKK1ueg3": ("spj-8a4b508f32a1", "rechRAYB6Q2SnftqJ", {11862,11900,11904,11905,11906,11907}, {11862,11900}),
    "recdc9FYxIJ5SsFtO": ("spj-8dc33da3328a", "recaI5JBdqBiEY1KH", {11864,11865,11875,11876,11898,11899}, {11865,11875,11876}),
    "recWxCfVaMCIVhV2A": ("spj-c09171dd0be1", "rec6dlN7ly18sTJie", {11866,11867,11877,11878,11896,11897}, {11867,11877,11878}),
    "recG7NDedGsCJgQYA": ("spj-323d473a372d", "recNHrJzF52ozMX8c", {11870,11890,11891,11892,11893,11894}, {11870}),
    "recqeJ2ax1elP6VA2": ("spj-b4796a29fc0c", "reckc1jfGle33OPNy", {11871,11885,11886,11887,11888,11889}, {11871}),
    "recBzNNWEUWJkTLYe": ("spj-e45147bdbbc0", "rec8DqT3Ffn2JYu3t", {11872,11873,11881,11882,11883,11884}, {11873,11881,11882}),
}

VENTANITA_REQUEST = "rec472ww2ehPCcbVk"
VENTANITA_TARGETS = {11879: "recW2VkcH90JzQfg3", 11880: "recMOhu5hzfwlsEpa", 11895: "recggwvhfSKio0Hwc"}
VENTANITA_SIBLINGS = {11868: "rec7y4hvWglNTWjJa", 11869: "rec2cAtxxyPz5XO1Z", 11874: "recUL9sCg5QbulaNS"}
VENTANITA_HOLD = "Voiceover URL missing; repair before rendering."
SCOPE[VENTANITA_REQUEST] = ("spj-095038538309", "recymBDnQWmENz3PG",
    set(VENTANITA_TARGETS) | set(VENTANITA_SIBLINGS), {11879,11880})


# Exact already-committed Script a Short family. Its two Story jobs are
# immutable; only the four unfinished destinations enter producer stamping.
CHICAGO_REQUEST = "recQ1IeNnnKIZDC2v"
CHICAGO_TARGETS = {
    12079: "reccIGYW37gEzHG6Y", 12517: "recYbKL6U9zW2sZuT",
    12518: "recAVRj6s8QwilJsp", 12519: "recHYqniug6lXYkPF",
}
CHICAGO_STORIES = {
    12520: ("recqOhT52QiWUIWPl", "job-20261213173351-e8655d34-c353e376d0b260984bbc7c7434f2295a"),
    12521: ("recVHLkIbpn1yneBK", "job-20261213173414-28dae79f-e562d9bbe5cbd2525fa33b202e14ac82"),
}
CHICAGO_ASSETS = ["rec5RVevXSg1o1fci", "recwynNrg4b7jXeyl", "recuGp0rvCUV2PHd3",
                  "recgymC3PL4fWpGz2", "recjsVvAyfkkWhep5"]
SCOPE[CHICAGO_REQUEST] = ("spj-1ac76aba4f59", "recjz8fo0DDSCwia6",
    set(CHICAGO_TARGETS) | set(CHICAGO_STORIES), set())


def chicago_storyboard_authority(request):
    notes = field_str(request, "Production_Notes")
    prefix = "[story-first-production.1] "
    markers = [line[len(prefix):] for line in notes.splitlines() if line.startswith(prefix)]
    if ("story-first-auto-approved=1" not in notes.splitlines()
            or len(markers) != 1 or field_str(request, "Script_Mode") != "Force exact"):
        return False
    try:
        storyboard = json.loads(markers[0])
        master = field(request, "Studio_Master_Assets_JSON")
        if isinstance(master, str):
            master = json.loads(master)
        scenes = storyboard["scenes"]
        return (storyboard["schema"] == "story-first-production.1"
                and storyboard["profile_id"] == "recT2rbKX3MF7cVFU"
                and storyboard["target_seconds"] == 20
                and [scene["time"] for scene in scenes] == ["0-4", "4-8", "8-12", "12-16", "16-20"]
                and [scene["asset_id"] for scene in scenes] == CHICAGO_ASSETS
                and [a["media_asset_record_id"] for a in sorted(master, key=lambda a: int(a["order"]))] == CHICAGO_ASSETS
                and " ".join(scene["voiceover"].strip() for scene in scenes) == field_str(request, "Requested_Script"))
    except (TypeError, ValueError, KeyError, AttributeError):
        return False


def chicago_storyboard_targets(request, job, parent, outputs):
    if request.get("id") != CHICAGO_REQUEST:
        return None
    scope = SCOPE[CHICAGO_REQUEST]
    expected = set(CHICAGO_TARGETS.values()) | {v[0] for v in CHICAGO_STORIES.values()}
    if (job.get("job_id") != scope[0] or (parent or {}).get("id") != scope[1]
            or not chicago_storyboard_authority(request)
            or len(outputs) != 6 or {row.get("id") for row in outputs} != expected):
        raise RuntimeError("Chicago storyboard recovery identity changed")
    by_id = {row["id"]: row for row in outputs}
    for number, (oid, existing_job) in CHICAGO_STORIES.items():
        row = by_id[oid]
        if (str(field(row, "Output_ID")) != str(number)
                or first_linked_id(field(row, "Content_Item")) != scope[1]
                or field_str(row, "Remotion_Job_ID") != existing_job
                or field_str(row, "Render_Status") != "Rendered"
                or not field_str(row, "Final_File_URL") or not field_str(row, "Studio_Preview_URL")):
            raise RuntimeError("Chicago storyboard Story artifact identity changed")
    for number, oid in CHICAGO_TARGETS.items():
        if str(field(by_id[oid], "Output_ID")) != str(number):
            raise RuntimeError("Chicago storyboard main destination identity changed")
    return set(CHICAGO_TARGETS.values())


def ventanita_targets(request, job, parent, outputs):
    """Exact original family only; completed siblings never enter mutable stages."""
    if request.get("id") != VENTANITA_REQUEST:
        return None
    scope = SCOPE[VENTANITA_REQUEST]
    if job.get("job_id") != scope[0] or (parent or {}).get("id") != scope[1]:
        raise RuntimeError("Ventanita recovery identity changed")
    ids = {o.get("id") for o in outputs}
    if len(outputs) != 6 or ids != set(VENTANITA_TARGETS.values()) | set(VENTANITA_SIBLINGS.values()):
        raise RuntimeError("Ventanita destination identities changed")
    return set(VENTANITA_TARGETS.values())


def scope_matches(request, job, parent, *, scope=None):
    scope = scope if scope is not None else SCOPE.get(request.get("id"))
    return bool(scope and parent and parent.get("id") == scope[1]
        and first_linked_id(field(request,"Promoted_Content_Item")) == scope[1]
        and job.get("job_id") == scope[0] and job.get("step") == "stamp"
        and job.get("route") == "uploaded:photo_sequence"
        and not job.get("paused") and not job.get("error")
        and field_str(request,"Request_Status") == "Promoted"
        and not field_str(request,"Test_Run_ID")
        and not needs_selected_photo_acceptance(request)
        and (request.get("id") != CHICAGO_REQUEST or chicago_storyboard_authority(request)))

# Exact readback after #4693 deployment: these two unrendered Adler Stories
# already received ordinary AI-decides captions (parent text plus hashtags).
# Caption existence alone must not strand their otherwise untouched handoff.
_CAPTIONED_ADLER_STORIES = {
    "recxbbF5CAvflOE33": (13104, "reckyptLLErwXTAWx", "Instagram"),
    "recpjK0MGJqP6ICxr": (13105, "rec0YgJk5d6EkxJXb", "Facebook"),
}
_CAPTIONED_ADLER_SHA256 = "00af9e12d1d7597beffbebeef94204cf895f80bb685695eb53d211d862668f65"


def exact_captioned_adler_seed(request, row):
    import hashlib
    expected = _CAPTIONED_ADLER_STORIES.get(row.get("id"))
    if request.get("id") != "recU4nBGtdQDgVc2P" or not expected:
        return False
    number, destination, platform = expected
    caption = field(row, "Output_Caption")
    return bool(
        field_str(row, "Output_ID") == str(number)
        and first_linked_id(field(row, "Content_Item")) == "recgHD6vQpiMZjF87"
        and first_linked_id(field(row, "Production_Request_Output")) == destination
        and field_str(row, "Platform") == platform
        and field_str(row, "Studio_Effective_Caption_Mode").lower() == "ai decides"
        and not field_str(row, "Studio_Effective_Requested_Caption")
        and isinstance(caption, str)
        and hashlib.sha256(caption.encode("utf-8")).hexdigest() == _CAPTIONED_ADLER_SHA256
    )


def untouched_ready_story_seed(request, row):
    """Ready is a fanout seed, not an admitted render, only with exact source evidence."""
    if (field_str(row,"Studio_Output_Type") != "Story"
            or field_str(row,"Render_Status") != "Ready for Render"
            or field_str(row,"Platform") not in {"Instagram","Facebook"}
            or field(row,"Do_Not_Publish") is not False
            or field(row,"Auto_Publish_Enabled") is not False
            or field_str(row,"Publish_Status") not in {"Not Ready","Ready to Publish"}
            or field_str(row,"Review_Status") not in {"","Pending Review"}
            or (field_str(row,"Publish_Status") == "Ready to Publish"
                and field_str(row,"Review_Status") != "Pending Review")
            # Legacy Story fanout seeds have a Ready to Publish label even
            # before approval or media exists. It is not publishing authority.
            or any(field_str(row,k) for k in (
                "Scheduled_Post_Date","Studio_Scheduled_At","YouTube_Scheduled_Publish_At",
                "Production_Approved_At","Review_Decision_At","SM_Factory_Supabase_Approval_Receipt",
                "Published_At","Platform_Post_ID","Platform_Post_URL","Platform_Media_ID",
                "Platform_Publish_Response","Platform_Publish_Response_JSON","Publish_Next_Retry_At",
                "Publish_Started_At","Publish_Locked_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At",
                "IG_Story_Container_ID","IG_Story_Post_ID","Facebook_Story_ID",
                "Studio_Selected_Photo_R5_Artifact_Reservation","Publish_Hold_Reason"))
            or any(field_str(row,k) not in {"","0"} for k in
                ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count"))
            or field_str(row,"Composition_ID") != "ChicagoShiningPhotoSequence"
            or any(field_str(row,k) for k in ("Voiceover_URL",RECEIPT,"Remotion_Error_Message",
                "Remotion_Job_ID","Remotion_Status_URL","Final_File_URL","Final_File_ID",
                "Studio_Preview_URL","Publish_Asset_URL",
                "Studio_Selected_Photo_Render_Claim"))
            or (field_str(row,"Output_Caption") and not exact_captioned_adler_seed(request,row))):
        return False
    try:
        selected=field(row,"Selected_Assets_JSON")
        clips=field(row,"Render_Clip_List_JSON")
        selected=json.loads(selected) if isinstance(selected,str) else selected
        clips=json.loads(clips) if isinstance(clips,str) else clips
        dest=first_linked_id(field(row,"Production_Request_Output"))
        if (not dest or not isinstance(selected,dict) or not isinstance(clips,list)
                or selected.get("authority") != "studio_owner_uploaded_exact_source"
                or selected.get("production_request_record_id") != request.get("id")
                or selected.get("production_request_output_record_id") != dest
                or selected.get("platform") != field_str(row,"Platform")
                or selected.get("output_type") != "Story"
                or selected.get("selection_status") != "Selected"
                or selected.get("validation_status") != "Valid"):
            return False
        planned=selected.get("selected_clips")
        if not isinstance(planned,list) or not planned or len(planned)!=len(clips):
            return False
        def identity(c,render=False):
            asset=c.get("mediaAssetRecordId") or c.get("media_asset_record_id") if render else c.get("media_asset_record_id")
            url=c.get("url") or c.get("src")
            frames=int(c.get("durationFrames") or 0)
            if not asset or not isinstance(url,str) or not url.startswith("https://") or frames<=0:
                raise ValueError("incomplete Story source")
            return asset,url,int(c.get("order")),int(c.get("startFrame") or 0),frames
        a=[identity(c) for c in planned]
        b=[identity(c,True) for c in clips]
        return a==b and sum(c[4] for c in b)==int(selected.get("target_total_frames"))==300
    except (TypeError,ValueError,KeyError,AttributeError):
        return False


# Protected read-only audit #4690, run 49448375337: exact committed
# production-seed slots, no initial publish fence or live approval lease.
# This grants ordinary production admission only, never lane clearance.
_RESERVED_STAMP = {
    "recjhtrlC274jC7k5": ("spj-39b2546b522e", "recYbRGfioOUQ8vjs", 12925,
        "rectRcm1Lbp8Ht6gw", "rec5yJNsWwWm1z7Ui", "2027-01-12T15:00:00+00:00"),
    "recU4nBGtdQDgVc2P": ("spj-7e8929ba6f30", "recgHD6vQpiMZjF87", 12932,
        "recoAfzH56VazUKFQ", "recVXG9HkB4NGQoM9", "2027-01-07T20:00:00+00:00"),
}


def exact_reserved_stamp_seed(request, job, parent, row):
    from datetime import datetime, timezone
    expected = _RESERVED_STAMP.get(request.get("id"))
    if not expected:
        return False
    logical, parent_id, number, oid, destination, instant = expected
    if (job.get("job_id") != logical or (parent or {}).get("id") != parent_id
            or row.get("id") != oid or field_str(row,"Output_ID") != str(number)
            or first_linked_id(field(row,"Production_Request_Output")) != destination
            or field_str(row,"Platform") != "Instagram"
            or field_str(row,"Studio_Output_Type") != "Reel"
            or field_str(row,"Output_Status") != "In Production"
            or field_str(row,"Render_Status") != ""
            or field(row,"Do_Not_Publish") is not False
            or field(row,"Auto_Publish_Enabled") not in (None, False)
            or field_str(row,"Publish_Status") != "Ready to Publish"
            or field_str(row,"Review_Status") != ""
            or any(field_str(row,k) for k in (
                "SM_Factory_Supabase_Approval_Receipt","Review_Decision_At",
                "Platform_Publish_Response","Platform_Publish_Response_JSON",
                "Publish_Next_Retry_At","Studio_Selected_Photo_R5_Artifact_Reservation",
                "Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Held_Review_Receipt",
                "Voiceover_URL","Studio_Render_Review_Hold_Active"))):
        return False
    try:
        actual = datetime.fromisoformat(field_str(row,"Scheduled_Post_Date").replace("Z","+00:00"))
        return actual == datetime.fromisoformat(instant) and actual > datetime.now(timezone.utc)
    except ValueError:
        return False


def _repaired_video_plan(request, job, parent, outputs):
    from studio_produce.repaired_video_2770 import REQUEST, exact_family
    if request.get("id") != REQUEST:
        return False
    from studio_produce.context import master_assets
    from studio_produce.wabash_native_recovery import ordinary_plan
    return exact_family(request, job, parent, outputs, ordinary_plan(request),
                        master_assets(request), untouched_ready_story_seed)


def committed_stamp_candidate(client, request, job, parent, outputs, *, parity=read_committed_fanout, rest=None, admission=True, ordinary_scope=None):
    from studio_produce.wabash_native_recovery import seed as native_seed, ordinary_plan_matches
    repaired = ordinary_scope is not None and _repaired_video_plan(request,job,parent,outputs)
    variable = ordinary_scope is not None and (repaired or ordinary_plan_matches(request,outputs))
    count = len(ordinary_scope[2]) if variable else 6
    if (not scope_matches(request,job,parent,scope=ordinary_scope)
            or (admission and (job.get("detail") != WAIT_DETAIL or not job_is_stale(job)))
            or len(outputs) != count
            or len({o.get("id") for o in outputs}) != count
            or any(field_str(request,k) != "Ready" for k in
                ("Studio_Master_Asset_Status","Studio_Variant_Status","Studio_Output_Plan_Status"))):
        return False
    scope = ordinary_scope if ordinary_scope is not None else SCOPE[request["id"]]
    try:
        if {int(field_str(o,"Output_ID")) for o in outputs} != scope[2]:
            return False
        if request["id"] == CHICAGO_REQUEST:
            chicago_storyboard_targets(request,job,parent,outputs)
        pending = []
        for o in outputs:
            number = int(field_str(o,"Output_ID"))
            held = number in scope[3]
            ventanita = request["id"] == VENTANITA_REQUEST
            if ventanita and number in VENTANITA_SIBLINGS:
                allowed = {"Published"} if number == 11868 else (
                    {"Approved for Publishing", "Published"} if number == 11869 else {"Ready for Review"})
                if (o["id"] != VENTANITA_SIBLINGS[number]
                        or first_linked_id(field(o,"Content_Item")) != parent["id"]
                        or field_str(o,"Output_Status") not in allowed
                        or field_str(o,"Render_Status") != "Rendered"
                        or not all(field_str(o,k) for k in ("Remotion_Job_ID","Final_File_URL","Studio_Preview_URL"))):
                    return False
                continue
            if ventanita and o.get("id") != VENTANITA_TARGETS.get(number):
                return False
            if (not o.get("id") or first_linked_id(field(o,"Content_Item")) != parent["id"]
                    or field(o,"Do_Not_Publish") is not held
                    or field(o,"Auto_Publish_Enabled") is True
                    or (held and (field_str(o,"Publish_Hold_Reason") != (VENTANITA_HOLD if ventanita else PUBLISH_ONLY_HOLD)
                                  or field_str(o,"Publish_Hold_Source") != "pipeline"))
                    or (not held and field_str(o,"Publish_Hold_Reason"))
                    or field(o,"Studio_Render_Review_Hold_Active") is True
                    or (request["id"] == CHICAGO_REQUEST and field_str(o,"Scheduled_Post_Date"))
                    or field_str(o,"Review_Status") not in {"","Pending Review","Review Sent"}
                    or field_str(o,"Publish_Status") not in {"","Not Ready","Ready to Publish"}
                    or any(field_str(o,k) for k in (
                        "Test_Run_ID","Production_Approved_At","Published_At","Studio_Scheduled_At",
                        "YouTube_Scheduled_Publish_At","Platform_Post_ID","Platform_Post_URL",
                        "Platform_Media_ID","Platform_Publish_Response","Platform_Publish_Response_JSON",
                        "Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At",
                        "Publish_Locked_At","IG_Story_Container_ID","IG_Story_Post_ID",
                        "Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Replace_Transaction_ID"))
                    or any(field_str(o,k) not in {"","0"} for k in ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count"))
                    or producer_claim_route(o)):
                return False
            status = field_str(o,"Render_Status")
            native = variable and native_seed(request,o)
            if status == "Rendered":
                if (field_str(o,"Output_Status") != "Ready for Review"
                        or not all(field_str(o,k) for k in ("Remotion_Job_ID","Final_File_URL","Studio_Preview_URL"))):
                    return False
                continue
            if (field_str(o,"Output_Status") != "In Production"
                    or (status not in {"","Blocked"} and not (ordinary_scope is not None
                        and (untouched_ready_story_seed(request,o) or native)))
                    or (status == "Blocked" and (
                        (ventanita and (field_str(o,"Studio_Output_Type") != ("Video Draft" if number == 11895 else "Reel")
                                       or field_str(o,"Remotion_Error_Message")
                                       or field_str(o,"Final_File_Error_Message")))
                        or (not ventanita and (field_str(o,"Studio_Output_Type") != "Story"
                            or field_str(o,"Remotion_Error_Message") != STORY_MISSING_SENTENCE))))
                    or any(field_str(o,k) for k in ("Remotion_Job_ID","Remotion_Status_URL",
                        "Final_File_URL","Final_File_ID","Publish_Asset_URL",
                        RECEIPT,"Studio_Selected_Photo_Render_Claim"))
                    or (field_str(o,"Studio_Preview_URL") and not native)
                    or (field_str(o,"Scheduled_Post_Date") and not (ordinary_scope is not None
                        and (repaired or exact_reserved_stamp_seed(request,job,parent,o))))
                    or claim_marker(o) is not None):
                return False
            pending.append(snapshot(o)["id"])
        if not pending or not parity(client,request,parent,outputs):
            return False
        # Never treat an empty marker as proof a canonical render attempt did
        # not occur. One bounded read covers the exact unfinished UUIDs.
        if rest is None:
            from supabase_pipeline import _rest
            rest = lambda path: _rest(client._settings,path,"GET")
        claims = rest(LEDGER+"?output_id=in.("+",".join(pending)+")&select=claim_id&limit=1")
        if not isinstance(claims,list) or claims:
            return False
        if variable:
            stories = rest("studio_story_narration_claims?content_record_id=eq."+parent["id"]+"&select=claim_token&limit=1")
            if not isinstance(stories,list) or stories:
                return False
        return True
    except (TypeError,ValueError,KeyError,RuntimeError):
        return False


def ordinary_committed_stamp_candidate(client, request, job, parent, outputs, *,
                                       parity=read_committed_fanout, rest=None):
    """Re-admit only an untouched automatic photo family after typed fanout catches up.

    The ordinary stamp checkpoint owns parent narration. No new creative or
    output mutation occurs here. The governor independently enforces an
    exhausted yield budget, no active lease and a one-shot logical-job receipt.
    """
    from studio_produce.wabash_native_recovery import seed as native_seed, ordinary_plan_matches
    variable = ordinary_plan_matches(request,outputs) or _repaired_video_plan(request,job,parent,outputs)
    if (not parent or request.get("id") in SCOPE
            or field_str(request,"Production_Notes").strip() != "origin=autonomous"
            or field_str(request,"Script_Mode").lower() != "ai decides"
            or field_str(request,"Voiceover_Mode").lower() != "yes"
            or field_str(parent,"Voiceover_URL")
            or (variable and (field_str(parent,"Voiceover_Normalization_Details")
                              or field(parent,"Do_Not_Produce") is True or field(request,"Do_Not_Produce") is True))
            or job.get("detail") != WAIT_DETAIL
            or not job.get("job_id") or (len(outputs) != 6 and not variable)
            or not job_is_stale(job)):
        return False
    try:
        numbers=set()
        held=set()
        for row in outputs:
            number=int(field_str(row,"Output_ID"))
            if (number in numbers or field_str(row,"Output_Status") != "In Production"
                    or (field_str(row,"Render_Status") not in {"","Blocked"}
                        and not untouched_ready_story_seed(request,row)
                        and not (variable and native_seed(request,row)))
                    or field_str(row,"Voiceover_URL")
                    or field(row,"Do_Not_Publish") not in (True,False)):
                return False
            numbers.add(number)
            if field(row,"Do_Not_Publish") is True:
                held.add(number)
        if len(held)==len(numbers) or (variable and len(outputs) != 6 and held):
            return False
        scope=(job["job_id"],parent["id"],numbers,held)
        return committed_stamp_candidate(client,request,job,parent,outputs,
            parity=parity,rest=rest,ordinary_scope=scope)
    except (KeyError,TypeError,ValueError,RuntimeError):
        return False
