"""#4056: exact route never falls through to the generic Reel publisher."""
from unittest.mock import patch
from config import StageRequest
from stages.registry import get_handler, is_implemented

def test_saved_finish_route_registered_and_invalid_mode_denied():
    assert is_implemented("fbs3_saved_finish")
    handler = get_handler("fbs3_saved_finish")
    with patch("stages.fbs3_saved_finish.AirtableClient") as client:
        result = handler(StageRequest.from_dict({"output_record_id":"recABCDEFGHIJKLMN","extra":{"mode":"upload"}}))
        assert result.status == "skipped"
        client.assert_not_called()

def test_saved_finish_route_does_not_admit_test_run():
    with patch("stages.fbs3_saved_finish.AirtableClient") as client:
        result = get_handler("fbs3_saved_finish")(StageRequest.from_dict({"output_record_id":"recABCDEFGHIJKLMN","test_run_id":"fixture","extra":{"mode":"finish"}}))
        assert result.status == "skipped"
        client.assert_not_called()

def test_saved_finish_route_calls_only_selected_native_operation():
    with patch("stages.fbs3_saved_finish.AirtableClient") as client, patch("stages.fbs3_saved_finish.process_saved_finish",return_value={"processed":False,"dry_run":True}) as finish, patch("stages.fbs3_saved_finish.poll_saved_finish",return_value={"processed":False,"dry_run":True}) as poll:
        handler = get_handler("fbs3_saved_finish")
        for mode in ("finish","poll"):
            result=handler(StageRequest.from_dict({"output_record_id":"recABCDEFGHIJKLMN","extra":{"mode":mode,"dry_run":True}}))
            assert result.status=="ok"
        finish.assert_called_once_with(client.return_value,record_id="recABCDEFGHIJKLMN",dry_run=True)
        poll.assert_called_once_with(client.return_value,record_id="recABCDEFGHIJKLMN",dry_run=True)
