"""Bounded retries on the existing selected-photo producer job.

Only actual admitted resumes consume budget. Capacity/circuit deferrals and
waiting on an existing render do not. Exhaustion remains visible in the
existing job for the Worker watchdog/Quality Agent, not a second queue.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import re

from studio_produce.job import with_step


def _now(now):
    return now or datetime.now(timezone.utc)


def _iso(now):
    return now.isoformat().replace("+00:00", "Z")


def _heal(job):
    old = job.get("heal")
    return dict(old) if isinstance(old, dict) else {}


def classify_selected_photo_failure(error):
    message = str(error or "")
    if re.search(r"insufficient distinct|replace or add relevant|rights|copyright|creative review|authorization changed|identity mismatch|selection changed|profile mismatch|owner hold", message, re.I):
        return "review_required", 0
    if re.search(r"timed?\s*out|timeout|connectionpool|connection reset|temporarily unavailable|\b(408|425|429|502|503|504)\b", message, re.I):
        return "transient_dependency", 6
    return "unknown_technical_failure", 3


def blocked_selected_photo_job(job, error, *, now=None):
    current = _now(now)
    kind, limit = classify_selected_photo_failure(error)
    heal = _heal(job)
    count = max(0, int(heal.get("resume_count") or 0))
    heal.update(schema="studio.produce-heal.1", resume_count=count, max_resumes=limit,
                recovery_class=kind, last_block_error=str(error), last_step=job.get("step"))
    heal.pop("next_resume_at", None)
    if kind != "review_required" and count >= limit:
        previous = heal.get("selected_photo_escalation")
        if not isinstance(previous, dict):
            identity = job.get("selected_photo_identity") or {}
            heal["selected_photo_escalation"] = {
                "schema": "studio.selected-photo-escalation.1",
                "id": str(job.get("job_id")) + ":" + str(identity.get("selection_revision")),
                "status": "pending", "created_at": _iso(current),
                "owner": "quality_agent", "reason": "technical_recovery_exhausted",
            }
    elif kind != "review_required":
        heal["next_resume_at"] = _iso(current + timedelta(minutes=min(30, 2 ** min(count, 5))))
    return with_step({**job, "heal": heal}, "blocked", error=str(error))


def selected_photo_resume_reason(job, *, resume, now=None):
    step = job.get("step")
    if step in {"done", "escalated"}:
        return "terminal"
    if step != "blocked":
        return None
    if not resume:
        return "terminal"
    heal = _heal(job)
    if heal.get("selected_photo_escalation"):
        return "selected_photo_recovery_exhausted"
    if heal.get("recovery_class") == "review_required":
        return "selected_photo_review_required"
    due = heal.get("next_resume_at")
    if due:
        try:
            if datetime.fromisoformat(due.replace("Z", "+00:00")) > _now(now):
                return "selected_photo_retry_cooldown"
        except (TypeError, ValueError):
            return "selected_photo_retry_receipt_unverified"
    return None


def prepare_selected_photo_resume(job, *, now=None):
    heal = _heal(job)
    kind, limit = classify_selected_photo_failure(job.get("error"))
    count = max(0, int(heal.get("resume_count") or 0))
    if kind == "review_required" or count >= limit:
        return blocked_selected_photo_job(job, job.get("error") or "Recovery exhausted", now=now)
    heal.update(schema="studio.produce-heal.1", recovery_class=kind, max_resumes=limit,
                resume_count=count + 1, last_resume_at=_iso(_now(now)),
                last_block_error=job.get("error"), last_step=job.get("step"))
    heal.pop("next_resume_at", None)
    # Existing processor picks the first missing stage after this admitted
    # attempt; do not generate another job or reset completed receipts.
    return {**job, "step": "resuming", "heal": heal}
