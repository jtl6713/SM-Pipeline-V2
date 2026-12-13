"""One bounded recovery for six audited committed destination handoffs.

No output state, hold, provider receipt, or creative configuration is changed
here. Only the existing governor may re-admit the original producer job.
"""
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

def scope_matches(request, job, parent):
    scope = SCOPE.get(request.get("id"))
    return bool(scope and parent and parent.get("id") == scope[1]
        and first_linked_id(field(request,"Promoted_Content_Item")) == scope[1]
        and job.get("job_id") == scope[0] and job.get("step") == "stamp"
        and job.get("route") == "uploaded:photo_sequence"
        and not job.get("paused") and not job.get("error")
        and field_str(request,"Request_Status") == "Promoted"
        and not field_str(request,"Test_Run_ID")
        and not needs_selected_photo_acceptance(request))

def committed_stamp_candidate(client, request, job, parent, outputs, *, parity=read_committed_fanout, rest=None, admission=True):
    if (not scope_matches(request,job,parent)
            or (admission and (job.get("detail") != WAIT_DETAIL or not job_is_stale(job)))
            or len(outputs) != 6
            or len({o.get("id") for o in outputs}) != 6
            or any(field_str(request,k) != "Ready" for k in
                ("Studio_Master_Asset_Status","Studio_Variant_Status","Studio_Output_Plan_Status"))):
        return False
    scope = SCOPE[request["id"]]
    try:
        if {int(field_str(o,"Output_ID")) for o in outputs} != scope[2]:
            return False
        pending = []
        for o in outputs:
            number = int(field_str(o,"Output_ID"))
            held = number in scope[3]
            if (not o.get("id") or first_linked_id(field(o,"Content_Item")) != parent["id"]
                    or field(o,"Do_Not_Publish") is not held
                    or field(o,"Auto_Publish_Enabled") is True
                    or (held and (field_str(o,"Publish_Hold_Reason") != PUBLISH_ONLY_HOLD
                                  or field_str(o,"Publish_Hold_Source") != "pipeline"))
                    or (not held and field_str(o,"Publish_Hold_Reason"))
                    or field(o,"Studio_Render_Review_Hold_Active") is True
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
            if status == "Rendered":
                if (field_str(o,"Output_Status") != "Ready for Review"
                        or not all(field_str(o,k) for k in ("Remotion_Job_ID","Final_File_URL","Studio_Preview_URL"))):
                    return False
                continue
            if (field_str(o,"Output_Status") != "In Production"
                    or status not in {"","Blocked"}
                    or (status == "Blocked" and (field_str(o,"Studio_Output_Type") != "Story"
                        or field_str(o,"Remotion_Error_Message") != STORY_MISSING_SENTENCE))
                    or any(field_str(o,k) for k in ("Remotion_Job_ID","Remotion_Status_URL",
                        "Final_File_URL","Final_File_ID","Studio_Preview_URL","Publish_Asset_URL",
                        "Scheduled_Post_Date", RECEIPT,"Studio_Selected_Photo_Render_Claim"))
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
        return isinstance(claims,list) and not claims
    except (TypeError,ValueError,KeyError,RuntimeError):
        return False
