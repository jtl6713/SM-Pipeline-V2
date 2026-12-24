from settings_store import settings_filter


def test_named_and_active_job_filters():
    assert settings_filter('{Setting_Name}="YOUTUBE_API_KEY"')["name"] == "YOUTUBE_API_KEY"
    assert settings_filter("AND({Active}=1,{Setting_Name}='A1_JOB_file1')")["name"] == "A1_JOB_file1"
    assert settings_filter('AND({Active}=1,{Setting_Name}="A1_POLLER_WEBHOOK_URL")')["active"] is True
    assert settings_filter("AND({Setting_Name}='X',{Active}=1)")["name"] == "X"
    assert settings_filter("AND({Active}=1,FIND('A1_JOB_',{Setting_Name})=1)")["prefix"] == "A1_JOB_"
    assert settings_filter("FIND('A1_JOB_',{Setting_Name})=1")["active"] is False
    assert settings_filter(
        'AND({Active}=1,OR({Setting_Name}="MAKE_API_BASE_URL",{Setting_Name}="MAKE_API_TOKEN"))'
    )["names"] == ["MAKE_API_BASE_URL", "MAKE_API_TOKEN"]
    assert settings_filter('{Platform}="Instagram"') is None


def test_stage_settings_pair_uses_one_exact_bounded_read_and_no_shared_cache():
    from item4.settings import PipelineSettings
    from airtable.constants import PIPELINE_SETTINGS_TABLE
    class Client:
        def __init__(self):
            self.calls = []
        def list_records(self, table, *, formula, max_records):
            self.calls.append((table, formula, max_records))
            return [
                {"fields": {"Setting_Name": "FB_IMAGE_STAGE_MAX_RETRIES", "Setting_Value": " 7 "}},
                {"fields": {"Setting_Name": "FB_MAX_PHOTOS", "Setting_Value": "10"}},
            ]
    client = Client()
    settings = PipelineSettings(client)
    names = ("FB_MAX_PHOTOS", "FB_IMAGE_STAGE_MAX_RETRIES")
    assert settings.get_pair(*names) == ("10", "7")
    assert settings.get(names[0]) == "10"
    assert len(client.calls) == 1
    table, formula, limit = client.calls[0]
    assert table == PIPELINE_SETTINGS_TABLE and limit == 3
    assert settings_filter(formula)["names"] == list(names)
    assert settings_filter(formula)["active"] is True
    assert PipelineSettings(client).get_pair(*names) == ("10", "7")
    assert len(client.calls) == 2


def test_stage_settings_pair_preserves_missing_defaults_and_duplicate_fallback():
    from item4.settings import PipelineSettings
    class Client:
        def __init__(self, duplicate=False):
            self.calls = []
            self.duplicate = duplicate
        def list_records(self, table, *, formula, max_records):
            self.calls.append((formula, max_records))
            parsed = settings_filter(formula)
            if parsed["names"]:
                return [{"fields": {"Setting_Name": "FIRST", "Setting_Value": "one"}}] * (3 if self.duplicate else 1)
            return [{"fields": {"Setting_Value": parsed["name"].lower()}}]
    client = Client()
    assert PipelineSettings(client).get_pair("FIRST", "SECOND") == ("one", "")
    assert len(client.calls) == 1
    uncertain = Client(duplicate=True)
    assert PipelineSettings(uncertain).get_pair("FIRST", "SECOND") == ("first", "second")
    assert [x[1] for x in uncertain.calls] == [3, 1, 1]
