"""Exact saved-Reel operation; never call generic create/upload on deployment skew."""
from airtable.client import AirtableClient
from config import StageRequest, StageResult
from fbs3.saved_finish import process_saved_finish, poll_saved_finish
from stages._carousel import run_named_stage
from fbs3.constants import MAKE_SCENARIO_ID

def run(request: StageRequest):
    extra = request.extra or {}
    mode = extra.get("mode")
    if mode not in ("finish", "poll") or request.test_run_id or extra.get("test_run_id"):
        return StageResult(stage="fbs3_saved_finish", status="skipped", message="Exact saved-session scope required")
    fn = process_saved_finish if mode == "finish" else poll_saved_finish
    return run_named_stage(
        "fbs3_saved_finish", request, make_id=MAKE_SCENARIO_ID,
        process=lambda **kwargs: fn(AirtableClient(), **kwargs),
        kwargs={"record_id": str(request.output_record_id or "").strip(), "dry_run": extra.get("dry_run") is True},
        skip_message="Saved Reel recovery deferred",
        ok_message="Saved Reel recovery processed {video_id}",
        dry_run_message="Saved Reel recovery preview; no provider or database writes",
    )
