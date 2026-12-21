from unittest.mock import Mock, call
from m1 import processor as m


def test_stale_render_identity_only(monkeypatch):
    client = Mock()
    url = "https://renderer.example"
    monkeypatch.setattr(m, "AirtableClient", lambda: client)
    monkeypatch.setattr(m, "get_render_server_url", lambda _: url)
    monkeypatch.setattr(m, "_health_ok", lambda _: (True, 200))
    old = {"Remotion_Status_URL": "https://old.example/status/x", "Render_Server_URL": "https://old.example/out/x"}
    client.list_records.return_value = [
        {"id": "local", "fields": {**old, "Remotion_Status_URL": "http://127.0.0.1:3333/status/x"}},
        {"id": "artifact", "fields": {**old, "Render_Server_URL": "http://127.0.0.1:3333/out/x"}},
        {"id": "unknown", "fields": {"Output_ID": 80}},
        {"id": "recOne", "fields": {**old, "Output_ID": 72}},
        {"id": "recTwo", "fields": {**old, "Output_ID": "73"}},
    ]
    preview = m.process_request(dry_run=True)
    assert preview["matched_ids"] == ["recOne", "recTwo"]
    client.update_record.assert_not_called()
    result = m.process_request()
    assert result["output_ids"] == ["72", "73"]
    assert client.list_records.call_args_list == [call(
        m.PLATFORM_OUTPUTS_TABLE, formula=m.stale_render_formula(url),
        max_records=m.M1_MAX_RECORDS, fields=["Output_ID", "Remotion_Status_URL", "Render_Server_URL"],
    )] * 2
    assert client.update_record.call_args_list == [
        call(m.PLATFORM_OUTPUTS_TABLE, key, m._reset_fields(url), typecast=True)
        for key in preview["matched_ids"]
    ]
    client.list_records.return_value = []
    assert m.process_request()["reason"] == "no_stale_jobs"
    assert client.update_record.call_count == 2
