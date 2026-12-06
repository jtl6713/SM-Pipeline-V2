import pytest

from studio_produce.job import new_job, with_step
from studio_produce.selected_photo_identity import (
    SelectedPhotoJobConflict, bind_selected_photo_job, same_selected_photo_attempt,
    selected_photo_identity, verify_selected_photo_job,
)

REV = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
REQUEST = "rec00000000000001"
IDS = ["rec00000000000002", "rec00000000000003"]


def request(revision=REV, ids=IDS, request_id=REQUEST):
    return {"id": request_id, "fields": {"Production_Notes":
            f"[selected-vo-intake.1] {','.join(ids)}\n[selected-vo-revision.1] {revision}"}}


def test_new_job_preserves_identity_through_retry():
    original = new_job(route="uploaded:photo_sequence")
    bound = bind_selected_photo_job(request(), original)
    assert bound["job_id"] == original["job_id"]
    assert verify_selected_photo_job(request(), bound)["selected_ids"] == IDS
    resumed = with_step(bound, "render")
    assert bind_selected_photo_job(request(), resumed) == resumed
    assert resumed["job_id"] == original["job_id"]


def test_legacy_jobs_unchanged_and_no_downgrade():
    old = {"id": REQUEST, "fields": {"Production_Notes": "[selected-vo-intake.1] " + ",".join(IDS)}}
    original = new_job(route="uploaded:photo_sequence")
    assert bind_selected_photo_job(old, original) is original
    assert verify_selected_photo_job(old, original) is None
    with pytest.raises(SelectedPhotoJobConflict):
        verify_selected_photo_job(old, bind_selected_photo_job(request(), original))


@pytest.mark.parametrize("changed", [request(OTHER), request(ids=list(reversed(IDS))),
                                    request(request_id="rec00000000000004")])
def test_changed_revision_order_or_request_never_relabels(changed):
    job = bind_selected_photo_job(request(), new_job(route="uploaded:photo_sequence"))
    with pytest.raises(SelectedPhotoJobConflict):
        bind_selected_photo_job(changed, job)
    assert not same_selected_photo_attempt(request(), job, changed, job)


def test_advanced_unbound_job_requires_reconciliation():
    with pytest.raises(SelectedPhotoJobConflict):
        bind_selected_photo_job(request(), new_job(route="uploaded:photo_sequence", step="render"))


@pytest.mark.parametrize("notes", [
    "[selected-vo-revision.1] invalid",
    f"[selected-vo-revision.1] {REV}\n[selected-vo-revision.1] {REV}",
    f"[selected-vo-revision.1] {REV}\n[selected-vo-intake.1] {IDS[0]},{IDS[0]}",
])
def test_invalid_markers_fail_closed(notes):
    with pytest.raises(SelectedPhotoJobConflict):
        selected_photo_identity({"id": REQUEST, "fields": {"Production_Notes": notes}})


def test_stale_attempt_does_not_stamp_replacement_progress():
    job = bind_selected_photo_job(request(), new_job(route="uploaded:photo_sequence"))
    assert same_selected_photo_attempt(request(), job, request(), job)
    assert not same_selected_photo_attempt(request(), job, request(), {**job, "job_id": "replacement"})
    assert not same_selected_photo_attempt(request(), job, request(), with_step(job, "render"))
    assert not same_selected_photo_attempt(request(), job, request(), with_step(job, job["step"]))



def accepted_request():
    item = request()
    item["fields"]["Request_Status"] = "Promoted"
    item["_selected_photo_acceptance"] = {
        "request_profile_id": "profile-a",
        "idea": {
            "content_profile_id": "profile-a", "status": "Promoted",
            "production_mode": None, "production_source": "idea",
            "photo_wait_status": "Not Needed", "hold_at": None,
            "receipt": {
                "schema": "studio.selected-vo.1", "request_id": REQUEST,
                "actor_id": "rec00000000000004", "accepted_at": "2026-12-06T00:00:00Z",
                "selected_ids": list(IDS), "selection_revision": REV,
            },
        },
    }
    return item


def test_canonical_acceptance_allows_exact_promoted_or_approved_idea():
    from studio_produce.selected_photo_identity import verify_selected_photo_acceptance
    item = accepted_request()
    verify_selected_photo_acceptance(item)
    item["_selected_photo_acceptance"]["idea"]["status"] = "Approved"
    verify_selected_photo_acceptance(item)
    verify_selected_photo_acceptance({"id": REQUEST, "fields": {}})


@pytest.mark.parametrize("key,value", [
    ("status", "On Hold"), ("hold_at", "2026-12-06T00:01:00Z"),
    ("production_mode", "manual"), ("production_source", "other"),
    ("photo_wait_status", "Waiting"), ("content_profile_id", "profile-b"),
])
def test_canonical_acceptance_stops_changed_idea(key, value):
    from studio_produce.selected_photo_identity import verify_selected_photo_acceptance
    item = accepted_request()
    item["_selected_photo_acceptance"]["idea"][key] = value
    with pytest.raises(SelectedPhotoJobConflict):
        verify_selected_photo_acceptance(item)


@pytest.mark.parametrize("key,value", [
    ("request_id", "rec00000000000005"), ("selected_ids", list(reversed(IDS))),
    ("selection_revision", OTHER), ("actor_id", ""), ("accepted_at", "invalid"),
])
def test_canonical_acceptance_stops_changed_receipt(key, value):
    from studio_produce.selected_photo_identity import verify_selected_photo_acceptance
    item = accepted_request()
    item["_selected_photo_acceptance"]["idea"]["receipt"][key] = value
    with pytest.raises(SelectedPhotoJobConflict):
        verify_selected_photo_acceptance(item)


def test_missing_canonical_context_is_not_authority():
    from studio_produce.selected_photo_identity import verify_selected_photo_acceptance
    with pytest.raises(SelectedPhotoJobConflict):
        verify_selected_photo_acceptance(request())
