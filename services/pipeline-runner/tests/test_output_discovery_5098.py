from unittest.mock import Mock, call
from urllib.parse import parse_qs, urlsplit
import pytest
from r3 import processor as r3
from p3 import processor as p3
from airtable.constants import PLATFORM_OUTPUTS_TABLE, CONTENT_ITEMS_TABLE
import supabase_reads as reads
import settings_store


def test_batch_discovers_ids_then_rechecks_current_authority(monkeypatch):
    client = Mock()
    monkeypatch.setattr(r3, "AirtableClient", lambda: client)
    ids = ["rec00000000000001", "rec00000000000002"]
    client.list_records.return_value = [{"id": i, "fields": {}} for i in ids]
    client.get_record.side_effect = [{"id": i, "fields": {"Render_Status": "Rendering"}} for i in ids]
    result = r3.process_batch(max_runs=2)
    client.list_records.assert_called_once_with(PLATFORM_OUTPUTS_TABLE,
        formula=r3.r3_production_formula(), max_records=2, fields=["Output_ID"])
    assert client.get_record.call_args_list == [call(PLATFORM_OUTPUTS_TABLE, i) for i in ids]
    assert [x["processed"] for x in result] == [False, False]
    client.update_record.assert_not_called()
    r3.select_outputs(client, max_records=1)
    assert "fields" not in client.list_records.call_args.kwargs


def test_duplicate_read_preserves_parent_and_missing_result():
    client = Mock()
    client.list_records.return_value = [{"id": "recExisting"}]
    assert p3._load_one(client, PLATFORM_OUTPUTS_TABLE, "duplicate")["id"] == "recExisting"
    client.list_records.assert_called_once_with(PLATFORM_OUTPUTS_TABLE, formula="duplicate",
        max_records=1, view=None, fields=["Output_ID"])
    client.list_records.return_value = []
    assert p3._load_one(client, CONTENT_ITEMS_TABLE, "parent") is None
    assert "fields" not in client.list_records.call_args.kwargs


@pytest.mark.parametrize("typed,expected", [(None, 7), (8, 8)])
def test_wire_projection_and_legacy_identity(monkeypatch, typed, expected):
    monkeypatch.setattr(settings_store, "list_settings", lambda *a: None)
    monkeypatch.setattr(reads, "runner_table_read_source", lambda *a: "supabase")
    rest = Mock(return_value=[{"airtable_record_id":"recOne", "output_number":typed, "compat_output_id":7}])
    monkeypatch.setattr(reads, "_rest", rest)
    rows = reads.try_list_supabase_records({}, PLATFORM_OUTPUTS_TABLE, fields=["Output_ID"], max_records=2)
    assert rows == [{"id":"recOne", "fields":{"Output_ID":expected}}]
    assert rest.call_count == 1
    query = parse_qs(urlsplit(rest.call_args.args[1]).query)
    assert query["select"] == ["airtable_record_id,output_number,compat_output_id:error_messages->Output_ID"]
    assert query["limit"] == ["2"]
