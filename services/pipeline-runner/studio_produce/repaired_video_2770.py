"""Read-only pre-stamp proof for the exact repaired #2770 family.

The existing producer (not this predicate) builds the missing packages.
Reservation evidence: protected 50651210027. Never changes a slot or hold.
"""
from datetime import datetime, timezone
import json

REQUEST = "recpiiBAAK7XfjEym"
PARENT = "recYYv14OYZxaDzs9"
JOB = "spj-c7defc72391e"
SOURCES = [
    ("0c28e641d476457789", "recDZsrhftqqXiru0"),
    ("b868ee058c734b3081", "recJBe9C9nNnrMoId"),
    ("b823183fe53d4e9c9a", "reccZyRHzQqaBbaip"),
    ("a8f114f140694082b1", "rec9yxrLKEkDrpSGL"),
    ("9c4cff309ad74f8a89", "recivNbCsw3BirkXw"),
    ("b8233cb82c6f413f9c", "rec5Mj3QnTBNPiCvT"),
    ("d7472e39214f4d6eae", "rec7Cq1m6DdGQuFdV"),
    ("842864010ec8411c96", "recQ7tuH5fBrimWW2"),
    ("3a811e0026b24afc8d", "reczvaJDET3yS7Ins"),
    ("79696a43d3a94c71be", "rec7Iiw1hVvmTwSU4"),
]
ROWS = {
    "recIEwTo7U137FazY": (13324, "recgYClBMGldMIYBQ", "TikTok", "Video Draft", "2027-01-18T11:30:00+00:00"),
    "recMD5FxeGesPmeud": (13325, "recqGv1BtR7KbGyp2", "YouTube", "Short", "2027-01-15T09:31:00+00:00"),
    "recDExA1WIDpXoovH": (13326, "rechZQ02YSY69UzdD", "Instagram", "Reel", None),
    "recAjVoa2mIGJaGKl": (13367, "recBh5KxesRqN7eWM", "Instagram", "Story", None),
}


def exact_seed(row, now):
    spec = ROWS.get(row.get("id"))
    if not spec:
        return False
    number, dest, platform, kind, scheduled = spec
    f = row.get("fields") or {}
    if (str(f.get("Output_ID")) != str(number) or f.get("Production_Request_Output") != [dest]
            or f.get("Platform") != platform or f.get("Studio_Output_Type") != kind
            or f.get("Content_Item") != [PARENT] or f.get("Output_Status") != "In Production"
            or f.get("Do_Not_Publish") is not False or f.get("Auto_Publish_Enabled") not in (None, False)
            or any(f.get(k) for k in ("SM_Factory_Supabase_Approval_Receipt","Review_Decision_At",
                "Production_Approved_At","Publish_Next_Retry_At","Studio_Selected_Photo_R5_Artifact_Reservation",
                "Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Held_Review_Receipt",
                "Platform_Publish_Response","Platform_Publish_Response_JSON","Publish_Hold_Reason",
                "Studio_Render_Review_Hold_Active","Studio_Scheduled_At","Published_At","Platform_Post_ID",
                "Platform_Post_URL","Voiceover_URL","Test_Run_ID","Remotion_Job_ID","Final_File_URL"))):
        return False
    if scheduled:
        when = datetime.fromisoformat(scheduled)
        try:
            if when <= now or datetime.fromisoformat(str(f.get("Scheduled_Post_Date")).replace("Z","+00:00")) != when:
                return False
        except (TypeError, ValueError):
            return False
    elif f.get("Scheduled_Post_Date"):
        return False
    if kind == "Story":
        # The caller also requires the full untouched Story timeline proof.
        selected = f.get("Selected_Assets_JSON")
        if isinstance(selected, str):
            try:
                selected = json.loads(selected)
            except ValueError:
                return False
        clips = selected.get("selected_clips") if isinstance(selected,dict) else None
        return (f.get("Render_Status")=="Ready for Render" and isinstance(clips,list)
                and len(clips)==1 and isinstance(clips[0],dict)
                and clips[0].get("source_asset_id")==SOURCES[0][0]
                and clips[0].get("media_asset_record_id")==SOURCES[0][1])
    return (f.get("Aspect_Ratio")=="9:16" and not f.get("Render_Status") and not f.get("Review_Status")
            and f.get("Publish_Status") in (None, "", "Ready to Publish")
            and f.get("Selected_Clip_Count") in (0, None, "0")
            and all(f.get(key) in (None,"") for key in (
                "Selected_Assets_JSON","Render_Clip_List_JSON","Output_Caption","Composition_ID",
                "Remotion_Status_URL","Studio_Preview_URL","Publish_Asset_URL","Selected_Clip_1_URL")))


def exact_family(request, job, parent, outputs, plan, masters, story_proof):
    if (request.get("id") != REQUEST or job.get("job_id") != JOB or (parent or {}).get("id") != PARENT
            or len(outputs)!=4 or {r.get("id") for r in outputs} != set(ROWS)
            or plan != {(p,t,"9:16") for _,_,p,t,_ in ROWS.values()}
            or [(a.get("id"),a.get("media_asset_record_id")) for a in masters] != SOURCES
            or len({a.get("google_drive_file_id") for a in masters})!=len(SOURCES)
            or any(a.get("order")!=i or a.get("source")!="idea_photo_wait" or
                   a.get("authoritative_storage")!="google_drive" or not a.get("google_drive_file_id")
                   for i,a in enumerate(masters,1))):
        return False
    now = datetime.now(timezone.utc)
    return all(exact_seed(o,now) and (ROWS[o["id"]][3]!="Story" or story_proof(request,o)) for o in outputs)
