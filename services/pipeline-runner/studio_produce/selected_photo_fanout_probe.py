"""Independent readback of a newly committed exact fanout recovery checkpoint.
No writes, no provider calls, no circuit bypass: the shared governor still
requires the live token and original cooled outage epoch before reopening.
"""
from datetime import datetime, timezone
import hashlib
import re


def confirm_fanout_checkpoint(settings, idea_id, token, epoch):
    from supabase_pipeline import _rest, supabase_configured, studio_write_source
    if not supabase_configured(settings) or studio_write_source(settings) != "supabase":
        return False
    def one(path):
        rows = _rest(settings, path, "GET")
        return rows[0] if isinstance(rows, list) and len(rows) == 1 and isinstance(rows[0], dict) else None
    idea = one(f"idea_candidates?airtable_record_id=eq.{idea_id}&select=id,airtable_record_id,status,content_profile_id,production_mode,production_source,payload&limit=2")
    if not idea or idea.get("airtable_record_id") != idea_id or not idea.get("id"):
        return False
    fields = idea.get("payload") or {}
    if (idea.get("status") != "Promoted" or idea.get("production_mode") == "manual"
            or idea.get("production_source") not in (None, "", "idea")
            or fields.get("Studio_Production_Mode") == "manual"
            or fields.get("Studio_Production_Source") not in (None, "", "idea")
            or fields.get("Studio_Hold_At") or fields.get("Test_Run_ID")
            or fields.get("Studio_Photo_Wait_Status") not in (None, "", "Not Needed")):
        return False
    req = one(f"production_requests?idea_candidate_id=eq.{idea['id']}&request_status=in.(Draft,Ready,Submitted)&select=id,airtable_record_id,idea_candidate_id,request_status,production_notes,production_job,publish_status,promoted_content_item_id,master_asset_status,output_plan_status,variant_status,master_assets&limit=2")
    if not req or not req.get("id") or req.get("idea_candidate_id") != idea["id"] or req.get("request_status") != "Submitted":
        return False
    bag = req.get("publish_status") or {}
    job = req.get("production_job") or {}
    identity = job.get("selected_photo_identity") or {}
    receipt = fields.get("Studio_Selected_VO_Receipt") or {}
    proof = job.get("fanout_recovery_probe") or {}
    rid = req.get("airtable_record_id")
    revision = identity.get("selection_revision")
    selected = identity.get("selected_ids")
    notes = [line.strip() for line in str(req.get("production_notes") or "").splitlines()]
    if (bag.get("Active") is not True or bag.get("Test_Run_ID") or job.get("step") != "stamp"
            or not re.fullmatch(r"spj-[0-9a-f]{12}", str(job.get("job_id") or ""))
            or (job.get("heal") or {}).get("recovery_class") == "review_required"
            or (job.get("heal") or {}).get("selected_photo_escalation")
            or not re.fullmatch(r"rec[A-Za-z0-9]{14}", str(rid or ""))
            or identity.get("production_request_id") != rid
            or not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", str(revision or ""))
            or not isinstance(selected, list) or not 2 <= len(selected) <= 10
            or not all(isinstance(x, str) and re.fullmatch(r"rec[A-Za-z0-9]{14}", x) for x in selected)
            or len(set(selected)) != len(selected)
            or "origin=prepare-to-review" not in notes
            or [x for x in notes if x.startswith("[selected-vo-revision.1]")] != ["[selected-vo-revision.1] " + revision]
            or [x for x in notes if x.startswith("[selected-vo-intake.1]")] != ["[selected-vo-intake.1] " + ",".join(selected)]
            or any(x.startswith(("[factory-revision-open", "[factory-producer-revision")) for x in notes)
            or receipt.get("schema") != "studio.selected-vo.1" or receipt.get("request_id") != rid
            or not re.fullmatch(r"rec[A-Za-z0-9]{14}", str(receipt.get("actor_id") or ""))
            or not receipt.get("accepted_at") or receipt.get("selection_revision") != revision
            or receipt.get("selected_ids") != selected
            or any(req.get(k) != "Ready" for k in ("master_asset_status", "output_plan_status", "variant_status"))):
        return False
    masters = req.get("master_assets")
    if (not isinstance(masters, list) or len(masters) != len(selected)
            or any(not isinstance(m, dict) or not m.get("google_drive_file_id") or m.get("media_kind") == "video" for m in masters)
            or [m.get("media_asset_record_id") for m in masters] != selected):
        return False
    parent = one(f"content_items?production_request_id=eq.{req['id']}&select=id,airtable_record_id,production_request_id,content_profile_id,content_status,extras&limit=2")
    if not parent:
        return False
    pid, profile = parent.get("airtable_record_id"), idea.get("content_profile_id")
    if (not profile or parent.get("content_profile_id") != profile or parent.get("production_request_id") != req["id"]
            or parent.get("content_status") == "Archived"
            or req.get("promoted_content_item_id") not in (None, parent.get("id"))
            or fields.get("Promoted_Content_Record_ID") != pid or fields.get("Content Items") != [pid]
            or fields.get("Production Requests") != [rid] or (parent.get("extras") or {}).get("Source_Candidate") != [idea_id]):
        return False
    expected = {"schema":"studio.selected-photo.fanout-recovery-probe.1",
                "token_sha256":hashlib.sha256(token.encode()).hexdigest(), "idea_id":idea_id,
                "request_id":rid, "parent_id":pid, "profile_id":profile, "job_id":job["job_id"],
                "selection_revision":revision}
    if any(proof.get(k) != v for k,v in expected.items()):
        return False
    try:
        ts = datetime.fromisoformat(proof["confirmed_at"].replace("Z", "+00:00")).timestamp()
    except (KeyError, TypeError, ValueError, AttributeError):
        return False
    return epoch <= ts <= datetime.now(timezone.utc).timestamp() + 30
