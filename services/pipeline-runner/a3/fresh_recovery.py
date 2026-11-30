"""Quality Agent recovery policy QA_A3_FRESH_VISUAL_3462.

Historical missing receipts justify ONE new visual classification, not
reconstruction of the old outcome. Existing live attempts, policy rejections,
screening holds and ambiguous NEW attempts remain fenced. No profile assignment
or source eligibility promotion. A canonical marker survives runner restarts.
"""
from render.fields import field, field_str
from asset.routing import a3_mime_route

MARKER = "fresh_visual_v1"
VIDEO_REPAIR_MARKER = "fresh_visual_v2_local_frames"
# Exact historical video cohort that failed the original remote frame path.
# Same provider and original source; one new locally decoded visual attempt only.
VIDEO_REPAIR_SOURCES = {
    "rec0BFVvmdJvMkGVk": "1jG2wdlloZIHRRvgX7woVHxuZU98TY7aj",
    "rec1HiWDlTlgLwHC5": "1s-ryC4fj8t0F4tMh_INwNcU1Xvag5U0Z",
    "rec1vBebDFCZOyo9g": "1xJu9fyGN3spygRimN2gMyiOuulkPHI36",
    "rec3pjs7W61d98sJK": "11n6igndDDC3wFXUXDsrIJPBo6TAkMPEJ",
    "rec4VsR9DHKnJioUI": "1LqYtwPdeP_GCpZ8nhQCDHxSxuEL--Doq",
    "recLR0WTa8dwgWj7s": "1kogF7LQu2XkpT2H3TwbaKIZaLHrCPQqD",
    "recqkz326emWEJEFu": "1QXoP6TPy5w4hu1WAv3OOIbCyusWwjEEW",
    "recTAloGG8UoOK7xo": "1E2l3a8YUWX2MSAo7V6TEdg_gqPrODzVY",
    "rectV8GEI98zzoXdk": "1Xcmwp6I24lrnhrH-CDdS6vvtrfEI16N9",
    "recUndjKN4gM5aKYR": "1gJnr4UpqQ6YEdT8txXr2JQFEk5L6bCEw",
    "recZzxTA8HyIVMMs3": "1Q9ceq60sNCWPzEj3Gz3WPoEPfeDHP9MD",
}
REASONS = frozenset({
    "legacy_attempt_outcome_unverified",
    "provider_timeout_outcome_unverified",
    "canonical_commit_unverified",
})
DESCRIPTIVE = (
    "Topic", "Subtopic", "Location", "Orientation", "Aspect_Ratio",
    "Visible_Subjects", "Mood", "Weather", "Season", "Time_Of_Day",
    "Shot_Type", "Movement", "AI_Tags", "Search_Keywords", "Asset_Description",
    "Quality_Score", "Usefulness_Score", "Metadata_Used", "Frame_Images_Used",
    "Frames_Analyzed_Count", "Evidence_From_Metadata", "Evidence_From_Frames",
    "Visual_Details_Not_In_Metadata",
)

def _safe(record):
    audit = field(record, "Classification_Reconciliation_Audit")
    notes = field_str(record, "Potential_Match_Notes").lower()
    return (
        isinstance(audit, dict) and audit.get("reason") in REASONS
        and field(record, "Active") is True and field(record, "Do_Not_Use") is False
        and field_str(record, "Asset_Status") == "Available"
        and field_str(record, "Rights_Status") in {"Owned", "Licensed"}
        and bool(field_str(record, "Google Drive File ID"))
        and a3_mime_route(field_str(record, "MIME_Type")) in {"image", "video"}
        and not field_str(record, "Studio_Transfer_ID").startswith("ITEM4-VARIANT-")
        and not any(s in notes for s in ("policy rejection", "content policy", "screening hold", "overlay: hold", "overlay: review"))
    )

def retry_eligible(record):
    return (_safe(record)
            and VIDEO_REPAIR_SOURCES.get(record.get("id")) == field_str(record, "Google Drive File ID")
            and a3_mime_route(field_str(record, "MIME_Type")) == "video"
            and field_str(record, "Classification_Status") == "Classification Error"
            and field_str(record, "Classification_Execution_State") == "review"
            and field_str(record, "Classification_Recovery_Attempt") == MARKER)


def next_marker(record):
    return VIDEO_REPAIR_MARKER if retry_eligible(record) else MARKER


def eligible(record):
    return retry_eligible(record) or (_safe(record)
            and field_str(record, "Classification_Status") in {"Classification Error", "Needs Classification"}
            and field_str(record, "Classification_Execution_State") == "review"
            and not field_str(record, "Classification_Recovery_Attempt"))

def in_progress(record):
    return (_safe(record)
            and field_str(record, "Classification_Status") == "Processing"
            and field_str(record, "Classification_Execution_State") == "active"
            and field_str(record, "Classification_Recovery_Attempt") in {MARKER, VIDEO_REPAIR_MARKER})

def prompt_record(record):
    # Keep immutable source context and the assigned market, not old AI guesses.
    return {**record, "fields": {k: v for k, v in (record.get("fields") or {}).items()
            if k not in DESCRIPTIVE}}

def replacement_fields(fields, marker=MARKER):
    if (fields.get("Classification_Status") != "Classified"
            or fields.get("Frame_Images_Used") is not True
            or not fields.get("AI_Tags") or not fields.get("Search_Keywords")
            or not fields.get("Asset_Description")):
        raise RuntimeError("Fresh classification result incomplete")
    # Replace prior AI descriptors (including empty optional descriptors).
    # Never overwrite manually curated data, source identity, rights, profile,
    # existing source role/eligibility, screening or publishing state.
    return {**{k: fields.get(k) for k in DESCRIPTIVE},
            "Classification_Status": "Classified",
            "Classification_Recovery_Attempt": marker}
