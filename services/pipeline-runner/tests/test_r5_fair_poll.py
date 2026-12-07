"""Canonical R5 polling must rotate without increasing the render budget."""
from unittest.mock import Mock
import re

import pytest
from r5 import processor
from r5.constants import MAX_RECORDS
from studio_produce import workload_governor as gov
from airtable.constants import PLATFORM_OUTPUTS_TABLE
from supabase_formula import formula_to_postgrest_filter


@pytest.fixture
def governed(tmp_path, monkeypatch):
    monkeypatch.setenv("STUDIO_WORKLOAD_GOVERNOR_ENABLED", "true")
    monkeypatch.setenv("STUDIO_GOVERNOR_DB_PATH", str(tmp_path / "governor.sqlite3"))
    monkeypatch.delenv("PIPELINE_RUNNER_RECOVERY_READ_ONLY", raising=False)
    return gov


class Queue:
    def __init__(self, numbers):
        self.numbers = numbers
        self.calls = []

    def list_records(self, table, **kwargs):
        self.calls.append(kwargs)
        assert table == PLATFORM_OUTPUTS_TABLE
        assert kwargs["view"] == processor.R5_VIEW
        assert kwargs["sort_field"] == "Output_ID"
        assert kwargs["sort_direction"] == "asc"
        n = int(re.search(r"\{Output_ID\}>(\d+)", kwargs["formula"]).group(1))
        translated = formula_to_postgrest_filter(table, kwargs["formula"])
        assert "output_number.gt." + str(n) in translated
        assert "test_run_id" in translated
        return [{"id": f"rec{v}", "fields":{"Output_ID":v}}
                for v in sorted(self.numbers) if v > n][:kwargs["max_records"]]


def test_rotation_reaches_tail_even_when_every_head_job_remains_processing(governed, monkeypatch):
    q = Queue(list(range(100,108)))
    monkeypatch.setattr(processor, "AirtableClient", lambda:q)
    def pending(client,row,**kwargs):
        return {"processed":False,"output_record_id":row["id"],"reason":"still_rendering"}
    monkeypatch.setattr(processor,"process_one_output",pending)
    first = processor.process_batch()
    assert [r["output_record_id"] for r in first] == [f"rec{v}" for v in range(100,105)]
    assert gov.read_r5_poll_cursor() == 104
    second = processor.process_batch()
    assert [r["output_record_id"] for r in second] == ["rec105","rec106","rec107","rec100","rec101"]
    assert gov.read_r5_poll_cursor() == 101
    assert all(c["max_records"] <= MAX_RECORDS for c in q.calls)
    assert len(q.calls)==3


def test_dry_run_does_not_advance_or_take_harvest_lease(governed,monkeypatch):
    q=Queue([100,101,102])
    gov.advance_r5_poll_cursor(100)
    monkeypatch.setattr(processor,"AirtableClient",lambda:q)
    poll=Mock(return_value={"processed":False,"dry_run":True})
    monkeypatch.setattr(processor,"process_one_output",poll)
    processor.process_batch(dry_run=True)
    assert gov.read_r5_poll_cursor()==100
    assert poll.call_count==3


def test_capacity_deferral_preserves_cursor_and_does_not_poll_followers(governed,monkeypatch):
    q=Queue([100,101,102])
    gov.advance_r5_poll_cursor(100)
    monkeypatch.setattr(processor,"AirtableClient",lambda:q)
    poll=Mock(return_value={"processed":False,"reason":"r5_harvest_capacity_deferred"})
    monkeypatch.setattr(processor,"process_one_output",poll)
    processor.process_batch()
    assert gov.read_r5_poll_cursor()==100
    assert poll.call_count==1


def test_exact_and_producer_finalizers_share_one_governed_harvest_slot(governed,monkeypatch):
    poll=Mock(return_value={"processed":True})
    monkeypatch.setattr(processor,"_process_one_output",poll)
    with gov.resource_slot("r5_harvest",key="recOther",limit=1):
        result=processor.process_one_output(Mock(),{"id":"recTest"})
        assert result["reason"]=="r5_harvest_capacity_deferred"
        poll.assert_not_called()
    assert processor.process_one_output(Mock(),{"id":"recTest"})["processed"]
    poll.assert_called_once()


def test_exact_replay_skips_already_finalized_media(monkeypatch):
    row={"id":"recTest","fields":{"Remotion_Job_ID":"job-test","Remotion_Status_URL":"https://render/status/job-test",
          "Render_Status":"Rendered","Final_File_URL":"https://drive/file","Studio_Preview_URL":"https://media/preview"}}
    client=Mock()
    client.get_record.return_value=row
    remotion=Mock()
    monkeypatch.setattr(processor,"RemotionClient",remotion)
    result=processor._process_one_output(client,row)
    assert result["reason"]=="r5_already_finalized"
    remotion.assert_not_called()
    client.update_record.assert_not_called()


def test_exact_completion_cannot_recover_or_mutate_wrong_job(monkeypatch):
    row={"id":"recTest","fields":{"Remotion_Job_ID":"job-existing","Remotion_Status_URL":"https://render.chicagoshining.com/status/job-existing",
          "Render_Status":"Rendering","Output_Status":"In Production"}}
    client=Mock()
    client.get_record.return_value=row
    remote=Mock()
    monkeypatch.setattr(processor,"RemotionClient",remote)
    result=processor._process_one_output(client,row,expected_existing_job_id="job-different")
    assert result["reason"]=="r5_exact_completion_precondition_changed"
    remote.assert_not_called()
    client.update_record.assert_not_called()


def test_exact_completion_provider_failed_cannot_write_or_launch(monkeypatch):
    row={"id":"recTest","fields":{"Remotion_Job_ID":"job-existing","Remotion_Status_URL":"https://render.chicagoshining.com/status/job-existing",
          "Render_Status":"Rendering","Output_Status":"In Production"}}
    client=Mock()
    client.get_record.return_value=row
    monkeypatch.setattr(processor,"get_render_server_url",lambda _:"https://render.chicagoshining.com")
    remote=Mock()
    remote.get_status.return_value={"status":"failed","jobId":"job-existing"}
    monkeypatch.setattr(processor,"RemotionClient",lambda _:remote)
    result=processor._process_one_output(client,row,expected_existing_job_id="job-existing")
    assert result["reason"]=="r5_exact_terminal_completion_unverified"
    client.update_record.assert_not_called()
    remote.download_render.assert_not_called()


def test_exact_completion_refuses_approved_or_published_state():
    row={"id":"recTest","fields":{"Remotion_Job_ID":"job-existing","Remotion_Status_URL":"https://render.chicagoshining.com/status/job-existing",
         "Render_Status":"Rendering","Output_Status":"In Production"}}
    assert processor._exact_existing_completion_allowed(row,"job-existing")
    for field,value in (("Review_Status","Approved"),("Auto_Publish_Enabled",True),("Platform_Post_ID","x"),("Final_File_URL","x")):
        assert not processor._exact_existing_completion_allowed({"fields":{**row["fields"],field:value}},"job-existing")
