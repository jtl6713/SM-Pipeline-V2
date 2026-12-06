import pytest
from studio_produce.job import new_job, with_step
from studio_produce.selected_photo_identity import bind_selected_photo_job, SelectedPhotoJobConflict
from studio_produce.selected_photo_checkpoint import commit_selected_photo_checkpoint
from tests.test_selected_photo_identity import accepted_request


def fixture():
    request = accepted_request()
    request["_selected_photo_acceptance"].update({
        "request_uuid": "request-uuid", "idea_uuid": "idea-uuid",
        "request_job": {}, "request_notes": request["fields"]["Production_Notes"],
    })
    job = bind_selected_photo_job(request, new_job(route="uploaded:photo_sequence"))
    class Client:
        _settings = {}
        def update_record(self, *args, **kwargs):
            raise AssertionError("no generic patch")
    return request, job, Client()


def test_atomic_checkpoint_updates_exact_snapshot(monkeypatch):
    import supabase_pipeline
    request, job, client = fixture()
    calls = []
    def rest(settings, path, method, body, *, prefer):
        calls.append(body)
        assert path == "rpc/studio_4090_selected_photo_job_cas"
        assert method == "POST" and prefer == "return=representation"
        assert body["p_expected_receipt"] == request["_selected_photo_acceptance"]["idea"]["receipt"]
        return [{"request_id": "request-uuid", "production_job": body["p_next_job"], "updated_at": "2026-12-06"}]
    monkeypatch.setattr(supabase_pipeline, "_rest", rest)
    commit_selected_photo_checkpoint(client, request["id"], request, job)
    assert calls[0]["p_expected_job"] == {}
    next_job = with_step(job, "audio")
    commit_selected_photo_checkpoint(client, request["id"], request, next_job)
    assert calls[1]["p_expected_job"] == job


def test_zero_rows_does_not_patch_or_advance(monkeypatch):
    import supabase_pipeline
    request, job, client = fixture()
    monkeypatch.setattr(supabase_pipeline, "_rest", lambda *a, **k: [])
    with pytest.raises(SelectedPhotoJobConflict, match="lost or unverified"):
        commit_selected_photo_checkpoint(client, request["id"], request, job)
    assert request["_selected_photo_acceptance"]["request_job"] == {}
