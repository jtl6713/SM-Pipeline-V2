"""P0 #3088: narration authority must be exact, fresh and fail closed."""
import pytest

import supabase_pipeline
from p2.elevenlabs_client import (
    NarrationVoiceConfigurationError,
    resolve_content_voice_id,
    voice_id_for_name,
)


class Client:
    _settings = {"test": True}


@pytest.fixture
def authority(monkeypatch):
    content = {"airtable_record_id": "recContent", "content_profile_id": "profile-1"}
    profile = {"id": "profile-1", "platform_setup": {"Default_Narration_Voice_ID": "voice-current"}}
    monkeypatch.setattr(supabase_pipeline, "studio_write_source", lambda _: "supabase")
    monkeypatch.setattr(supabase_pipeline, "supabase_configured", lambda _: True)

    def rest(settings, path, method):
        assert method == "GET"
        assert settings == Client._settings
        if path.startswith("content_items?airtable_record_id=eq.recContent&"):
            return [content]
        if path.startswith("content_profiles?id=eq.profile-1&"):
            return [profile]
        raise AssertionError(path)

    monkeypatch.setattr(supabase_pipeline, "_rest", rest)
    return content, profile


@pytest.mark.parametrize("configured", ["fixture-chicago", "fixture-miami", "fixture-la", "fixture-nyc"])
@pytest.mark.parametrize("stored", ["", "stale-kate", "stale-other"])
def test_exact_current_profile_not_content_snapshot(authority, configured, stored):
    _, profile = authority
    profile["platform_setup"]["Default_Narration_Voice_ID"] = configured
    item = {"id": "recContent", "fields": {"Voice_ID": stored, "Voice_Name": "Kate"}}
    assert resolve_content_voice_id(item, client=Client()) == configured


def test_changed_profile_default_is_read_again(authority):
    _, profile = authority
    item = {"id": "recContent"}
    assert resolve_content_voice_id(item, client=Client()) == "voice-current"
    profile["platform_setup"]["Default_Narration_Voice_ID"] = "replacement"
    assert resolve_content_voice_id(item, client=Client()) == "replacement"


@pytest.mark.parametrize("bad", ["missing-link", "wrong-profile", "missing-id", "name-only"])
def test_invalid_authority_never_falls_back(authority, bad):
    content, profile = authority
    if bad == "missing-link":
        content["content_profile_id"] = None
    elif bad == "wrong-profile":
        profile["id"] = "different-profile"
    elif bad == "missing-id":
        profile["platform_setup"] = {}
    else:
        profile["platform_setup"] = {"Default_Narration_Voice_Name": "Kate"}
    with pytest.raises(NarrationVoiceConfigurationError):
        resolve_content_voice_id({"id": "recContent", "fields": {"Voice_ID": "stale"}}, client=Client())


def test_no_global_name_fallback():
    for name in ("", "Kate", "George", "Briony"):
        with pytest.raises(NarrationVoiceConfigurationError):
            voice_id_for_name(name)


def test_non_supabase_authority_rejected(authority, monkeypatch):
    monkeypatch.setattr(supabase_pipeline, "studio_write_source", lambda _: "airtable")
    with pytest.raises(NarrationVoiceConfigurationError):
        resolve_content_voice_id({"id": "recContent"}, client=Client())
