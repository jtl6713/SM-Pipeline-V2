from studio_produce.thumbnail_prompt import build_finished_thumbnail_prompt
from its1.prompt import build_timed_script_prompt
from sai1.prompt import build_themer_prompt


def test_same_profile_shared_guidance_steers_both_formats():
    creative = {
        "shared_direction": "Look and sound like a local city guide",
        "thumbnail_instructions": "Use restrained architectural details",
        "narration_instructions": "Use short conversational hooks",
    }
    thumbnail = build_finished_thumbnail_prompt(
        {"fields": {"Requested_Title": "River lights"}},
        None,
        creative_guidance=creative,
    )
    narration = build_timed_script_prompt(
        title="River lights", summary="Night scene", location="Riverwalk",
        market="Chicago", catalog=[], creative_guidance=creative,
    )
    assert "local city guide" in thumbnail
    assert "local city guide" in narration
    assert "architectural details" in thumbnail
    assert "architectural details" not in narration
    assert "conversational hooks" in narration
    assert "conversational hooks" not in thumbnail
    assert "platform cover" in thumbnail


def test_blank_fields_preserve_original_prompts_and_sai1_voice_style():
    before = build_finished_thumbnail_prompt({}, None)
    assert build_finished_thumbnail_prompt({}, None, creative_guidance={}) == before
    prompt = build_themer_prompt(
        title="Coastal walk", covered_text="", needed=2, total=2, market="Miami",
        creative_guidance={"narration_instructions": "Warm concise local tone"},
    )
    assert "Warm concise local tone" in prompt


def test_owner_global_prompt_precedes_profile_and_type_specific_in_all_generators():
    from studio_produce.creative_guidance import creative_prompt_suffix

    guidance = {
        "owner_global_direction": "Maintain consistent city-brand standards",
        "shared_direction": "Use specific local architecture",
        "thumbnail_instructions": "Extreme close-up on one landmark feature",
        "narration_instructions": "A brief conversational hook",
    }
    for mode, specific in (
        ("thumbnail", "Extreme close-up"),
        ("narration", "brief conversational hook"),
    ):
        suffix = creative_prompt_suffix(guidance, mode=mode)
        assert suffix.index("Maintain consistent") < suffix.index("specific local architecture")
        assert suffix.index("specific local architecture") < suffix.index(specific)
        assert "safety requirements" in suffix


def test_i1_idea_prompt_includes_owner_and_profile_but_not_thumbnail_only_text():
    from studio_produce.creative_guidance import creative_prompt_suffix

    prompt = creative_prompt_suffix({
        "owner_global_direction": "Shared standards for all owned cities",
        "shared_direction": "Specific local places",
        "thumbnail_instructions": "Big 3D cover lettering",
        "narration_instructions": "Spoken outro",
    }, mode="ideas")
    assert "Shared standards for all owned cities" in prompt
    assert "Specific local places" in prompt
    assert "Big 3D cover lettering" not in prompt
    assert "Spoken outro" not in prompt


def test_seasonal_accuracy_does_not_depend_on_saved_settings():
    from its1.prompt import build_creative_first_prompt

    subject = dict(title="Buckingham Fountain", summary="Winter look back",
                   location="Grant Park", market="Chicago")
    for settings in (None, {"shared_direction": "Use a local voice"}):
        prompts = (
            build_creative_first_prompt(**subject, creative_guidance=settings),
            build_timed_script_prompt(**subject, catalog=[], creative_guidance=settings),
            build_themer_prompt(title="Centennial Fountain", covered_text="", needed=2,
                                total=2, creative_guidance=settings),
            build_finished_thumbnail_prompt({}, None, creative_guidance=settings),
        )
        for prompt in prompts:
            assert prompt.count("SEASONAL ACCURACY") == 1
            assert "intended publication date" in prompt
            assert "confirmed in-season date" in " ".join(prompt.split())
            assert "look back or preview" in prompt
            assert "current official confirmation" in prompt
            assert "Label earlier footage as archival" in prompt
            assert "May" not in prompt
