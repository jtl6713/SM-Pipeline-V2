"""First Runner boundary for #4090 versioned selected-photo production.

The canonical request's accepted revision and ordered source marker travel
inside the existing production_job JSON. This does not create a queue, replace
the governor, verify the Idea acceptance receipt, or fence individual renderer
side effects. Unversioned jobs retain their existing behavior.
"""
from __future__ import annotations

import re
from typing import Any

_REVISION = "[selected-vo-revision.1]"
_SELECTION = "[selected-vo-intake.1]"
_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
_RECORD = re.compile(r"rec[A-Za-z0-9]{14}")
_FIELD = "selected_photo_identity"


class SelectedPhotoJobConflict(RuntimeError):
    """Never relabel an existing job or overwrite a replacement revision."""


def selected_photo_identity(request: dict[str, Any]) -> dict[str, Any] | None:
    notes = str((request.get("fields") or {}).get("Production_Notes") or "")
    lines = [line.strip() for line in notes.splitlines()]
    revisions = [line for line in lines if line.startswith(_REVISION)]
    if not revisions:
        return None
    selections = [line for line in lines if line.startswith(_SELECTION)]
    if len(revisions) != 1 or len(selections) != 1:
        raise SelectedPhotoJobConflict("ambiguous selected-photo markers")
    revision = revisions[0].removeprefix(_REVISION + " ")
    ids = selections[0].removeprefix(_SELECTION + " ").split(",")
    request_id = str(request.get("id") or "")
    if (not _UUID.fullmatch(revision) or not _RECORD.fullmatch(request_id)
            or not 2 <= len(ids) <= 10 or len(set(ids)) != len(ids)
            or not all(_RECORD.fullmatch(value) for value in ids)):
        raise SelectedPhotoJobConflict("invalid selected-photo identity")
    return {"selection_revision": revision, "production_request_id": request_id,
            "selected_ids": ids}


def bind_selected_photo_job(request: dict[str, Any], job: dict[str, Any]) -> dict[str, Any]:
    identity = selected_photo_identity(request)
    if _FIELD in job:
        verify_selected_photo_job(request, job)
        return job
    if identity is None:
        return job
    # Only an untouched initial job can be adopted. Advanced unbound jobs
    # require explicit migration/reconciliation rather than relabeling work.
    if job.get("step") != "themes" or job.get("attempt") != 1 or not job.get("job_id"):
        raise SelectedPhotoJobConflict("advanced unbound selected-photo job")
    return {**job, _FIELD: identity}


def verify_selected_photo_job(request: dict[str, Any], job: dict[str, Any]) -> dict[str, Any] | None:
    identity = selected_photo_identity(request)
    if identity is None and _FIELD not in job:
        return None
    if identity is None or job.get(_FIELD) != identity or not job.get("job_id"):
        raise SelectedPhotoJobConflict("selected-photo job identity mismatch")
    return identity


def same_selected_photo_attempt(request, job, fresh_request, fresh_job) -> bool:
    identity = verify_selected_photo_job(request, job)
    if identity is None:
        return True
    try:
        return (verify_selected_photo_job(fresh_request, fresh_job) == identity
                and all(fresh_job.get(key) == job.get(key)
                        for key in ("job_id", "step", "attempt")))
    except SelectedPhotoJobConflict:
        return False
