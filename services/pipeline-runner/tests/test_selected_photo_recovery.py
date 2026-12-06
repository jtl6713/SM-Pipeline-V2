from datetime import datetime, timezone, timedelta

from studio_produce.selected_photo_recovery import (
    blocked_selected_photo_job, prepare_selected_photo_resume, selected_photo_resume_reason,
)

NOW = datetime(2026, 12, 6, tzinfo=timezone.utc)
JOB = {"job_id": "spj-aaaaaaaaaaaa", "step": "render", "attempt": 1,
       "selected_photo_identity": {"selection_revision": "revision-a"}}


def test_known_dependency_budget_consumed_only_at_resume():
    job = blocked_selected_photo_job(JOB, "503 timeout", now=NOW)
    assert job["heal"]["resume_count"] == 0
    assert selected_photo_resume_reason(job, resume=True, now=NOW) == "selected_photo_retry_cooldown"
    assert selected_photo_resume_reason(job, resume=True, now=NOW + timedelta(minutes=1)) is None
    for count in range(1, 7):
        resumed = prepare_selected_photo_resume(job, now=NOW)
        assert resumed["heal"]["resume_count"] == count
        assert resumed["job_id"] == JOB["job_id"]
        job = blocked_selected_photo_job({**resumed, "step": "render"}, "503 timeout", now=NOW)
    assert job["heal"]["selected_photo_escalation"]["status"] == "pending"
    assert selected_photo_resume_reason(job, resume=True, now=NOW + timedelta(hours=1)) == "selected_photo_recovery_exhausted"


def test_unknown_three_and_real_creative_block_no_retry():
    unknown = blocked_selected_photo_job({**JOB, "heal": {"resume_count": 3}}, "unexpected failure", now=NOW)
    assert unknown["heal"]["selected_photo_escalation"]["status"] == "pending"
    creative = blocked_selected_photo_job(JOB, "Insufficient distinct source imagery", now=NOW)
    assert "next_resume_at" not in creative["heal"]
    assert selected_photo_resume_reason(creative, resume=True, now=NOW) == "selected_photo_review_required"
