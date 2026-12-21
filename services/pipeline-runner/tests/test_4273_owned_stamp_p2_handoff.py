"""Keep the committed Studio stamp as the sole downstream handoff owner."""
import inspect
from unittest.mock import Mock

import pytest
from p2 import processor as p2
from studio_produce import steps


@pytest.mark.parametrize("owned", [False, True])
def test_p2_call_preserves_default_and_scoped_handoff(monkeypatch, owned):
    parent = {"id": "recParent", "fields": {"Voiceover_URL": "https://example.invalid/audio.mp3"}}
    ctx = {"request": {"id": "recRequest", "fields": {}}, "parent": parent,
           "producer_lease_valid": lambda: True}
    monkeypatch.setattr(steps, "rearm_voiceover_parent", lambda *args: parent)
    process = Mock(return_value={"processed": True})
    monkeypatch.setattr(p2, "process_request", process)
    client = Mock()
    client.get_record.return_value = parent
    assert steps.run_voiceover_p2(client, ctx, owned_stamp=owned) is parent
    expected = {"content_item_record_id": "recParent", "test_run_id": None}
    if owned:
        expected["trigger_p3"] = False
    process.assert_called_once_with(**expected)


def test_lost_stamp_lease_cannot_rearm_or_generate(monkeypatch):
    rearm = Mock()
    process = Mock()
    monkeypatch.setattr(steps, "rearm_voiceover_parent", rearm)
    monkeypatch.setattr(p2, "process_request", process)
    with pytest.raises(steps.StepWait):
        steps.run_voiceover_p2(Mock(), {"request": {}, "parent": {},
                              "producer_lease_valid": lambda: False}, owned_stamp=True)
    rearm.assert_not_called()
    process.assert_not_called()


def test_ordinary_p2_default_and_both_handoffs_preserved():
    assert inspect.signature(p2.process_request).parameters["trigger_p3"].default is True
    source = inspect.getsource(p2.process_request)
    assert source.count('if trigger_p3 else {"skipped": "owned_producer_handoff"}') == 2
    assert "run_voiceover_p2(client,ctx,owned_stamp=True)" in inspect.getsource(steps.step_stamp)
