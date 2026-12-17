from studio_produce.inherited_copy_alignment import assess_inherited_copy


def record(caption="Broadway Then/Now in Chicago: Chicago theater", script="Chicago theater scene"):
    return {"fields": {"Caption": caption, "Voiceover_Script": script,
                       "Hashtags": "#Chicago #BroadwayInChicago"}}


def check(parent=None, *, market="Los Angeles", assets=None, reviewer=None, title="Broadway Then/Now"):
    return assess_inherited_copy(market=market, title=title, parent=parent or record(),
        assets=assets if assets is not None else [{"location": "Downtown Los Angeles", "description": "LA Broadway theater"}],
        reviewer=reviewer or (lambda p: {"verdict":"confirmed_mismatch", "field":"caption",
                    "excerpt":"in Chicago", "reason":"LA profile and LA assets but copy is about Chicago"}))


def test_11842_is_confirmed_only_with_exact_review_evidence():
    assert check()["status"] == "confirmed_mismatch"
    assert check(reviewer=lambda p:{"verdict":"confirmed_mismatch", "field":"caption",
        "excerpt":"invented Chicago", "reason":"wrong"})["status"] == "uncertain"


def test_city_comparison_and_unavailable_reviewer_are_nonblocking():
    assert check(parent=record("Chicago vs Los Angeles architecture", ""),
        reviewer=lambda p:{"verdict":"pass"})["status"] == "clear_or_uncertain"
    def broken(_):
        raise TimeoutError()
    assert check(reviewer=broken)["reason"] == "review_unavailable"


def test_insufficient_asset_evidence_never_blocks_or_calls_model():
    def forbidden(_):
        raise AssertionError("review must not run")
    assert check(assets=[], reviewer=forbidden)["status"] == "clear_or_uncertain"
    assert check(assets=[{"location":"Los Angeles and Chicago"}], reviewer=forbidden)["status"] == "clear_or_uncertain"
    assert check(market="unknown",reviewer=forbidden)["status"] == "uncertain"


def test_four_profile_fixture_and_explicit_title_comparison_reach_semantic_reviewer():
    for target, foreign in [("Chicago","Miami"),("Miami","Chicago"),("New York","Chicago"),("Los Angeles","Chicago")]:
        seen=[]
        result=check(parent=record(f"Scenes in {foreign}",""), market=target,
          title=f"{target} vs {foreign}", assets=[{"location":target}],
          reviewer=lambda prompt: seen.append(prompt) or {"verdict":"uncertain"})
        assert not seen and result["reason"] == "explicit_city_comparison"


def test_producer_stops_before_voice_or_render_on_confirmed_mismatch(monkeypatch):
    from studio_produce import steps, inherited_copy_alignment as alignment
    parent = record()
    ctx = {"request": {"fields": {}}, "parent": parent, "job": {"route": "uploaded:photo_sequence"}, "outputs": []}
    monkeypatch.setattr(steps, "studio_market_for_request", lambda *args: "Los Angeles")
    monkeypatch.setattr(steps, "master_assets", lambda *args: [{"location":"Los Angeles"}])
    monkeypatch.setattr(alignment, "review_inherited_copy", lambda prompt: {
        "verdict":"confirmed_mismatch", "field":"caption", "excerpt":"in Chicago", "reason":"Wrong city"})
    try:
        steps.step_themes(object(), ctx)
    except steps.StepBlocked as exc:
        assert "inherited caption" in str(exc)
    else:
        raise AssertionError("confirmed mismatch reached downstream production")


def test_all_profiles_detect_confirmed_cross_city_copy():
    for target, foreign in [("Chicago", "Miami"), ("Miami", "Chicago"),
                            ("New York", "Miami"), ("Los Angeles", "Chicago")]:
        parent = record(f"Explore {foreign} today", "")
        verdict = lambda p: {"verdict": "confirmed_mismatch", "field": "caption",
                             "excerpt": foreign, "reason": "Copy identifies an unrelated city"}
        assert check(parent=parent, market=target, assets=[{"location": target}], reviewer=verdict)["status"] == "confirmed_mismatch"


def test_sai1_stage_does_not_default_missing_market_to_chicago(monkeypatch):
    from stages import sai1
    from types import SimpleNamespace
    captured = {}
    def fake_stage(*args, **kwargs):
        captured.update(kwargs["kwargs"])
        return captured
    monkeypatch.setattr(sai1, "run_named_stage", fake_stage)
    sai1.run(SimpleNamespace(extra={"title":"Broadway"}))
    assert captured["market"] == ""


def test_factory_stage_reports_exact_output_copy_without_writes(monkeypatch):
    from stages import sai1
    from studio_produce import inherited_copy_alignment as alignment
    from types import SimpleNamespace
    monkeypatch.setattr(alignment, "review_inherited_copy", lambda prompt: {
        "verdict":"confirmed_mismatch", "field":"caption", "excerpt":"Chicago", "reason":"Wrong city"})
    request=SimpleNamespace(extra={"source":"studio-factory-copy-alignment", "market":"Los Angeles",
        "title":"Broadway Then/Now", "caption":"Broadway in Chicago", "assets":[{"location":"Los Angeles"}]})
    result=sai1.run(request)
    assert result.status == "ok"
    assert result.details["copy_alignment"]["status"] == "confirmed_mismatch"
    request.extra["assets"]=[{"location":"Los Angeles"}]*26
    assert sai1.run(request).status == "error"


def test_its1_stage_requires_explicit_market_instead_of_defaulting_to_chicago():
    from stages import its1
    from types import SimpleNamespace
    result=its1.run(SimpleNamespace(extra={"title":"Broadway"}))
    assert result.status == "error"
    assert "explicit content-profile market" in result.message


def test_camelcase_city_hashtag_is_reviewed_but_not_assumed_wrong():
    parent = {"fields": {"Caption": "Historic theaters", "Hashtags": "#ChicagoTheatre"}}
    seen = []
    result = check(parent=parent, reviewer=lambda p: seen.append(p) or {
        "verdict":"confirmed_mismatch", "field":"hashtags", "excerpt":"#ChicagoTheatre",
        "reason":"Chicago theater hashtag conflicts with LA subject"})
    assert seen and result["status"] == "confirmed_mismatch"
    assert check(parent=parent, reviewer=lambda p:{"verdict":"uncertain"})["status"] == "clear_or_uncertain"


def test_unrelated_long_word_is_not_treated_as_city_hashtag():
    from studio_produce.inherited_copy_alignment import _contains
    assert not _contains("#Chicagoan", "chicago")
    assert _contains("#ChicagoTheatre", "chicago")
    assert _contains("#LosAngelesHistory", "los angeles")


def test_one_local_asset_cannot_certify_other_missing_locations():
    def forbidden(_):
        raise AssertionError("review must not run with incomplete asset geography")
    result = check(assets=[{"location":"Los Angeles"}, {"location":""}], reviewer=forbidden)
    assert result["status"] == "clear_or_uncertain"
    assert result["reason"] == "insufficient_contradictory_evidence"


def test_all_selected_assets_must_have_local_location():
    result = check(assets=[{"location":"Downtown Los Angeles"}, {"location":"Los Angeles"}])
    assert result["status"] == "confirmed_mismatch"
