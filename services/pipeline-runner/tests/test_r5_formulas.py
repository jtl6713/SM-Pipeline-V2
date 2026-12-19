from r5.constants import COMPLETE_STATUSES
from r5.formulas import r5_exact_output_formula, r5_production_formula
from r5.processor import review_fields_after_successful_render


def test_r5_production_formula_blank_test_run():
    assert r5_production_formula() == '{Test_Run_ID}=BLANK()'


def test_r5_exact_output_formula_pins_record():
    formula = r5_exact_output_formula("recR5TEST", "ITEM7")
    assert 'RECORD_ID()="recR5TEST"' in formula
    assert '{Test_Run_ID}="ITEM7"' in formula


def test_complete_statuses_include_renderer_values():
    assert "completed" in COMPLETE_STATUSES
    assert "rendered" in COMPLETE_STATUSES


def test_successful_render_restores_changes_requested_to_review_sent():
    output = {"id": "rec255", "fields": {"Review_Status": "Changes Requested"}}
    assert review_fields_after_successful_render(output) == {"Review_Status": "Review Sent"}


def test_successful_render_leaves_other_review_statuses_alone():
    assert review_fields_after_successful_render({"fields": {"Review_Status": "Review Sent"}}) == {}
    assert review_fields_after_successful_render({"fields": {"Review_Status": "Approved"}}) == {}
    assert review_fields_after_successful_render({"fields": {}}) == {}


def test_batch_and_exact_poll_receive_only_initial_fence_fields():
    from supabase_reads import R5_DISCOVERY_FIELDS
    from r5.processor import select_outputs

    class Client:
        def __init__(self):
            self.calls = []
        def list_records(self, table, **kwargs):
            self.calls.append(kwargs)
            return []

    client = Client()
    select_outputs(client, max_records=2)
    assert client.calls[0]["fields"] == list(R5_DISCOVERY_FIELDS)
    client.calls.clear()
    select_outputs(client, max_records=2, after_output_number=55)
    assert len(client.calls) == 2
    assert all(call["fields"] == list(R5_DISCOVERY_FIELDS) for call in client.calls)
    assert "{Output_ID}>55" in client.calls[0]["formula"]
    assert "{Output_ID}>0" in client.calls[1]["formula"]
    client.calls.clear()
    select_outputs(client, output_record_id="recExact", test_run_id="T")
    assert client.calls[0]["fields"] == list(R5_DISCOVERY_FIELDS)
    assert 'RECORD_ID()="recExact"' in client.calls[0]["formula"]
    assert '{Test_Run_ID}="T"' in client.calls[0]["formula"]
    assert client.calls[0]["max_records"] == 1


def test_r5_targeted_entry_preserves_test_run_fence(monkeypatch):
    import r5.processor as processor
    seen = []

    class Client:
        def get_r5_discovery_record(self, record_id):
            seen.append(record_id)
            return {"id": record_id, "fields": {"Test_Run_ID": "T"}}

    monkeypatch.setattr(processor, "AirtableClient", Client)
    monkeypatch.setattr(processor, "process_one_output", lambda client, output, **kwargs: {"processed": True})
    assert processor.process_one(output_record_id="recExact")["processed"] is False
    assert processor.process_one(output_record_id="recExact", test_run_id="wrong")["processed"] is False
    assert processor.process_one(output_record_id="recExact", test_run_id="T")["processed"] is True
    assert seen == ["recExact"] * 3
