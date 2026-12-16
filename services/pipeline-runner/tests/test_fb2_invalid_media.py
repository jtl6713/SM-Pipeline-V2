from unittest.mock import MagicMock, patch

from fb.eligibility import fb2_eligibility_reason, is_retry_for
from fb.fb2 import process_request
from fb.invalid_media import (
    fb2_already_posted_error,
    fb2_error_operator_message,
    fb2_invalid_media_error,
)


def test_invalid_parameter_helpers_distinguish_already_posted():
    payload = {
        "error": {
            "message": "Invalid parameter",
            "error_subcode": 1366051,
            "error_user_msg": "These photos were already posted.",
            "is_transient": False,
        }
    }
    assert fb2_invalid_media_error("HTTP 400: Invalid parameter", payload)
    assert fb2_already_posted_error("HTTP 400: Invalid parameter", payload)
    assert "already posted" in fb2_error_operator_message("HTTP 400: Invalid parameter", payload).casefold()
    assert "subcode=1366051" in fb2_error_operator_message("HTTP 400: Invalid parameter", payload)
    assert not fb2_already_posted_error("HTTP 400: Invalid parameter", {"error": {"message": "Invalid parameter"}})
    assert not fb2_invalid_media_error("transient timeout")


def test_fb2_retry_eligibility_refuses_invalid_parameter_and_already_posted():
    invalid = {
        "id": "recABCDEFGHIJKLMN",
        "fields": {
            "FB_Publish_Status": "Retry Pending",
            "Publish_Error_Stage": "FB2_PUBLISH",
            "Publish_Error_Message": "FB2 Attached Media publish failed. HTTP 400: Invalid parameter",
            "FB_Photo_Count": 4,
            "Image_Count": 4,
        },
    }
    assert is_retry_for(invalid, "FB2_PUBLISH") is False
    assert fb2_eligibility_reason(invalid) == "facebook_photo_media_not_ready"
    posted = {
        "id": "recABCDEFGHIJKLMN",
        "fields": {
            "FB_Publish_Status": "Retry Pending",
            "Publish_Error_Stage": "FB2_ALREADY_POSTED",
            "Publish_Error_Message": "These photos were already posted. subcode=1366051",
            "FB_Photo_Count": 4,
            "Image_Count": 4,
        },
    }
    assert is_retry_for(posted, "FB2_PUBLISH") is False


def test_fb2_already_posted_goes_to_reconcile_not_recreate():
    output = {
        "id": "recABCDEFGHIJKLMN",
        "fields": {
            "Output_ID": 11043,
            "Platform": "Facebook",
            "FB_Publish_Status": "Photo Media Ready",
            "FB_Photo_Count": 4,
            "Image_Count": 4,
            "FB_Package_Revision": "rev",
            "FB_Resolved_Publish_Mode": "Multi-Photo Collage",
            "Publish_Attempt_Count": 10,
        },
    }
    photo = {"id": "recSlide000000001", "fields": {"FB_Photo_ID": "122136090741476558", "FB_Photo_Status": "Ready"}}
    client = MagicMock()
    client.get_record.return_value = output
    graph = MagicMock()
    graph.publish_attached_media.return_value = (
        400,
        {
            "error": {
                "message": "Invalid parameter",
                "error_subcode": 1366051,
                "error_user_msg": "These photos were already posted.",
            }
        },
    )
    with patch("fb.fb2.AirtableClient", return_value=client), \
         patch("fb.fb2.PipelineSettings"), \
         patch("fb.fb2.list_ready_photos", return_value=[photo] * 4), \
         patch("fb.fb2.photo_ids", return_value=["122136090741476558"] * 4), \
         patch("fb.fb2.facebook_message", return_value="caption"), \
         patch("fb.fb2.post_fingerprint", return_value="fingerprint"), \
         patch("fb.fb2.load_facebook_page_settings", return_value={"page_id": "123", "token": "test"}), \
         patch("fb.fb2.resolve_publish_location", return_value=None), \
         patch("fb.fb2.FacebookPhotoClient", return_value=graph), \
         patch("fb.fb2.clear_slide_unpublished_photo_ids") as clear_ids:
        response = process_request(output_record_id=output["id"])
    assert response["processed"] is True
    assert response["reason"] == "already_posted_reconcile"
    assert response["needs_reconcile"] is True
    clear_ids.assert_not_called()
    fields = client.update_record.call_args_list[-1].args[2]
    assert fields["FB_Publish_Status"] == "Reconcile Pending"
    assert fields["Publish_Error_Stage"] == "FB2_ALREADY_POSTED"
    assert fields["Publish_Retry_Eligible"] is True


def test_fb2_generic_invalid_parameter_rewinds_to_ready_for_assets():
    output = {
        "id": "recABCDEFGHIJKLMN",
        "fields": {
            "Output_ID": 11043,
            "Platform": "Facebook",
            "FB_Publish_Status": "Photo Media Ready",
            "FB_Photo_Count": 4,
            "Image_Count": 4,
            "FB_Package_Revision": "rev",
            "FB_Resolved_Publish_Mode": "Multi-Photo Collage",
            "Publish_Attempt_Count": 10,
        },
    }
    photo = {"id": "recSlide000000001", "fields": {"FB_Photo_ID": "122136090741476558", "FB_Photo_Status": "Ready"}}
    client = MagicMock()
    client.get_record.return_value = output
    graph = MagicMock()
    graph.publish_attached_media.return_value = (
        400,
        {"error": {"message": "Invalid parameter", "type": "OAuthException", "code": 100}},
    )
    with patch("fb.fb2.AirtableClient", return_value=client), \
         patch("fb.fb2.PipelineSettings"), \
         patch("fb.fb2.list_ready_photos", return_value=[photo] * 4), \
         patch("fb.fb2.photo_ids", return_value=["122136090741476558"] * 4), \
         patch("fb.fb2.facebook_message", return_value="caption"), \
         patch("fb.fb2.post_fingerprint", return_value="fingerprint"), \
         patch("fb.fb2.load_facebook_page_settings", return_value={"page_id": "123", "token": "test"}), \
         patch("fb.fb2.resolve_publish_location", return_value=None), \
         patch("fb.fb2.FacebookPhotoClient", return_value=graph), \
         patch("fb.fb2.clear_slide_unpublished_photo_ids", return_value=4) as clear_ids:
        response = process_request(output_record_id=output["id"])
    assert response["processed"] is True
    assert response["reason"] == "invalid_media_rewind"
    assert response["retry"] is False
    clear_ids.assert_called_once()
    fields = client.update_record.call_args_list[-1].args[2]
    assert fields["FB_Publish_Status"] == "Ready for Assets"
    assert fields["Publish_Status"] == "Ready to Publish"
    assert fields["FB_Photo_IDs_JSON"] == ""
    assert fields["Publish_Error_Stage"] == "FB2_INVALID_MEDIA"
    assert fields["Publish_Retry_Eligible"] is False
