"""New Studio (#6221): subject profiles, ideas that wait for a tick, and cleanup."""
from unittest.mock import patch

import pytest

from i1 import durable_jobs, processor
from i1.asset_sourcing import existing_route_supported

PROFILE, BATCH = "rec" + "P" * 14, "rec" + "B" * 14
CITY = {"Brand_Name": "Chicago", "Market_Name": "Chicago", "Active": True, "Daily_Idea_Limit": 10}
BAKING = {"Brand_Name": "Test brand", "Subject": "Home baking", "Active": False, "Ideas_Wait_For_Approval": True}


def run(monkeypatch, fields, mode="explore", context=None, idea=None, **options):
    saved, prompts = [], []

    class Client:
        _settings = {}
        def get_record(self, table, record):
            return {"id": record, "fields": fields}
        def create_records(self, table, rows, **kwargs):
            saved.extend(rows)
            return [{"id": "rec" + "N" * 14}]

    monkeypatch.setattr(processor, "AirtableClient", Client)
    monkeypatch.setattr(processor, "production_mode_capture_enabled", lambda: True)
    monkeypatch.setattr(processor, "_title_used_in_last_year", lambda *a: False)
    wrong = lambda *a, **k: pytest.fail("used the other kind of history")
    subject = bool(fields.get("Subject"))
    monkeypatch.setattr(processor, "load_sourcing_context" if subject else "load_subject_context", wrong)
    monkeypatch.setattr(processor, "load_subject_context" if subject else "load_sourcing_context", lambda *a, **k: context or {
        "mode": mode, "available": True, "assets": [], "overused": [],
        "recent": [{"candidate_title": "How to score rye"}], "published": [{"content_title": "Cold butter tricks"}]})
    monkeypatch.setattr(processor, "generate_ideas", lambda prompt: prompts.append(prompt) or {
        "parsed": {"ideas": [idea or {"candidate_title": "Three crusts compared", "idea_summary": "Three loaves cut open.", "suggested_format": ["Carousel"]}]}})
    result = processor.process_request(profile_record_id=PROFILE, batch_record_id=BATCH, requested_count=1,
                                       quality="Highest Quality", asset_sourcing_mode=mode, trigger_i2=False, **options)
    return result, saved, prompts


def test_subject_profile_gets_subject_ideas_that_wait_for_the_tick(monkeypatch):
    result, saved, prompts = run(monkeypatch, BAKING)
    assert result["created_count"] == 1
    idea = saved[0]
    assert (idea["Studio_Production_Mode"], idea["Studio_Production_Source"]) == ("manual", "idea")
    assert idea["Studio_Waits_For_Tick"] is True
    assert idea["Production_Content_Type"] == "Vertical Short Video"
    assert idea["Production_Target_Platforms"] == ["Instagram", "Facebook", "TikTok", "YouTube"]
    assert (idea["Asset_Sourcing_Mode"], idea["Asset_Readiness"]) == ("explore", "Needs new media")
    assert idea["Primary_Location"] == ""
    prompt = prompts[0]
    assert "Subject: Home baking" in prompt and "How to score rye" in prompt and "Cold butter tricks" in prompt
    for city in ("ChicagoShining", "Navy Pier", "Riverwalk", "neighborhoods/landmarks"):
        assert city not in prompt


def test_existing_profiles_keep_their_prompt_and_automatic_mode(monkeypatch):
    _, saved, prompts = run(monkeypatch, CITY)
    assert "Studio_Waits_For_Tick" not in saved[0]
    assert saved[0]["Studio_Production_Mode"] == "automatic"
    assert "ChicagoShining idea candidate generator" in prompts[0]
    assert "ASSET SOURCING STRATEGY V1" in prompts[0]


@pytest.mark.parametrize("value", ["true", 1, "Yes", None])
def test_only_an_exact_true_setting_changes_the_mode(monkeypatch, value):
    _, saved, _ = run(monkeypatch, {**CITY, "Ideas_Wait_For_Approval": value})
    assert saved[0]["Studio_Production_Mode"] == "automatic"


def test_subject_profile_never_pretends_photos_exist_or_that_history_is_empty(monkeypatch):
    result, saved, prompts = run(monkeypatch, BAKING, mode="existing")
    assert (result["reason"], saved, prompts) == ("no_eligible_existing_photos", [], [])
    result, saved, prompts = run(monkeypatch, BAKING, context={"mode": "explore", "available": False, "assets": [], "overused": []})
    assert (result["reason"], saved, prompts) == ("idea_history_unavailable", [], [])


def test_waiting_ideas_still_need_enough_real_photos():
    context = {"mode": "existing", "available": True, "assets": [{"key": "navy pier"}] * 3}
    for mode in ({"Studio_Production_Mode": "automatic"}, {"Studio_Production_Mode": "manual", "Studio_Waits_For_Tick": True}):
        fields = {**mode, "Production_Carousel_Slide_Count_Min": 5, "Primary_Location": "Navy Pier"}
        assert existing_route_supported(fields, context) is False


def test_cleanup_only_forgets_finished_work_of_a_deleted_profile(tmp_path, monkeypatch):
    monkeypatch.setenv("I1_DURABLE_ENABLED", "true")
    monkeypatch.setenv("I1_JOB_DB_PATH", str(tmp_path / "jobs.sqlite"))
    monkeypatch.setattr(durable_jobs, "start_consumer", lambda: None)
    other = "rec" + "Q" * 14
    durable_jobs.enqueue(BATCH, PROFILE, 3, "Balanced", "explore")
    durable_jobs.enqueue("rec" + "C" * 14, other, 3, "Balanced", "explore")
    with patch("supabase_pipeline._rest", return_value=[{"id": "x"}]), pytest.raises(ValueError, match="still exists"):
        durable_jobs.forget_deleted_profile({}, PROFILE)
    with patch("supabase_pipeline._rest", return_value=None), pytest.raises(RuntimeError):
        durable_jobs.forget_deleted_profile({}, PROFILE)
    with patch("supabase_pipeline._rest", return_value=[]):
        with pytest.raises(ValueError, match="unfinished"):
            durable_jobs.forget_deleted_profile({}, PROFILE)
        with durable_jobs._db() as db:
            db.execute("UPDATE jobs SET status='complete'")
        assert durable_jobs.forget_deleted_profile({}, PROFILE) == 1
    assert durable_jobs.status(BATCH) is None
    assert durable_jobs.status("rec" + "C" * 14)["status"] == "complete"


def test_cleanup_endpoint_needs_the_secret_and_an_exact_body(monkeypatch):
    from app import app, settings
    monkeypatch.setitem(settings, "pipeline_runner_shared_secret", "a-long-test-secret-for-cleanup-1")
    url, head = "/jobs/i1-durable/forget-deleted-profile", {"X-Pipeline-Secret": "a-long-test-secret-for-cleanup-1"}
    with patch("app.i1_durable_enabled", return_value=True), patch("app.forget_i1_profile", return_value=2) as forget:
        client = app.test_client()
        assert client.post(url, json={"profile_record_id": PROFILE}).status_code == 401
        assert client.post(url, json={"profile_record_id": PROFILE, "all": True}, headers=head).status_code == 400
        forget.assert_not_called()
        assert client.post(url, json={"profile_record_id": PROFILE}, headers=head).json == {"ok": True, "removed": 2}
        forget.side_effect = ValueError("profile still exists")
        assert client.post(url, json={"profile_record_id": PROFILE}, headers=head).status_code == 409


@pytest.mark.parametrize("mode,marked,ok", [("manual", True, True), ("automatic", False, True), ("manual", False, False),
                                            ("manual", "true", False), ("automatic", True, False), ("approved", True, False)])
def test_a_waiting_idea_needs_its_marker_and_is_inserted_once(monkeypatch, mode, marked, ok):
    import supabase_pipeline as pipeline
    monkeypatch.setenv("STUDIO_PRODUCTION_MODE_CAPTURE", "true")
    record, writes = "rec" + "I" * 14, []

    def rest(settings, path, method, body=None, *, prefer=None):
        if method == "GET":
            return []
        writes.append(body[0])
        return [{"airtable_record_id": record, "production_mode": mode, "production_source": "idea"}]

    monkeypatch.setattr(pipeline, "_rest", rest)
    args = ({"supabase_url": "https://example.supabase.co", "supabase_service_role_key": "fake"},
            [{"id": record, "fields": {"Candidate_Title": "A", "Studio_Production_Mode": mode, "Studio_Production_Source": "idea",
                                     **({"Studio_Waits_For_Tick": marked} if marked else {})}}])
    if ok:
        assert pipeline.commit_idea_candidates(*args, creating=True)["ok"]
        assert [(row["production_mode"], row["production_source"]) for row in writes] == [(mode, "idea")]
        assert writes[0]["payload"].get("Studio_Waits_For_Tick") is (True if marked else None)
    else:
        with pytest.raises(RuntimeError):
            pipeline.commit_idea_candidates(*args, creating=True)
        assert writes == []


def test_subject_history_is_two_small_title_reads_and_fails_closed(monkeypatch):
    from i1 import asset_sourcing as source
    paths = []

    def rest(settings, path, method, *a, **k):
        paths.append(path)
        if path.startswith("content_profiles"):
            return [{"id": "0b9f", "airtable_record_id": PROFILE}]
        return [{"candidate_title": "Rye"}] if path.startswith("idea_candidates") else [{"content_title": "Butter"}]

    monkeypatch.setattr(source, "_rest", rest)
    context = source.load_subject_context({"x": 1}, PROFILE, "explore")
    assert context["available"] is True and source.recent_titles(context) == ("Rye", "Butter")
    assert len(paths) == 3
    for path in paths[1:]:
        assert "+" not in path and "payload" not in path and path.endswith("limit=60")
    monkeypatch.setattr(source, "_rest", lambda *a, **k: None)
    assert source.load_subject_context({"x": 1}, PROFILE, "explore")["available"] is False
    assert source.load_subject_context({}, PROFILE, "explore")["available"] is False


def test_one_search_on_a_city_profile_can_wait_for_the_tick_without_changing_others(monkeypatch):
    _, saved, _ = run(monkeypatch, CITY, wait_for_tick=True)
    assert (saved[0]["Studio_Production_Mode"], saved[0]["Studio_Waits_For_Tick"]) == ("manual", True)
    for other in (False, "true", 1, None):
        _, saved, _ = run(monkeypatch, CITY, wait_for_tick=other)
        assert saved[0]["Studio_Production_Mode"] == "automatic"


@pytest.mark.parametrize("marker,expected", [(True, True), ("true", False), (None, False)])
def test_the_queue_passes_on_the_saved_batch_marker(monkeypatch, marker, expected):
    seen = []
    links = []

    class Client:
        def get_record(self, table, record):
            return {"id": record, "fields": {"Content_Profile": [PROFILE], "Requested_Count": 1, "Idea Candidates": list(links),
                                              "Asset_Sourcing_Mode": "existing", "Waits_For_Tick": marker}}
        def update_record(self, *a, **k):
            return {}

    def process(**kwargs):
        seen.append(kwargs["wait_for_tick"])
        links.append("rec" + "N" * 14)
        return {"processed": True}

    monkeypatch.setattr(durable_jobs, "AirtableClient", Client)
    monkeypatch.setattr(durable_jobs, "process_request", process)
    monkeypatch.setattr(durable_jobs, "_clear_own_override", lambda *a: None)
    durable_jobs._work({"batch_id": BATCH, "profile_id": PROFILE, "requested_count": 1, "quality": "Highest Quality",
                        "asset_sourcing_mode": "existing"})
    assert seen == [expected]


def test_a_new_idea_about_a_photographed_place_is_not_saved(monkeypatch):
    idea = {"candidate_title": "Pier at dusk", "primary_location": "Navy Pier", "suggested_format": ["Carousel"]}
    context = {"available": True, "overused": [], "assets": [{"id": "rec" + "A" * 14, "key": "navy pier"}]}
    result, saved, _ = run(monkeypatch, CITY, mode="explore", context={**context, "mode": "explore"}, idea=idea)
    assert saved == [] and result["skipped_duplicate_titles"]
    _, saved, _ = run(monkeypatch, CITY, mode="balanced", context={**context, "mode": "balanced"}, idea=idea)
    assert len(saved) == 1
