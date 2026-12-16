from unittest.mock import MagicMock, patch

from fb.eligibility import fb2_eligibility_reason, is_retry_for
from fb.fb2 import process_request
from fb.invalid_media import fb2_invalid_media_error, fb_photo_ids_look_corrupted


def test_invalid_parameter_and_corrupted_ids_helpers():
    assert fb2_invalid_media_error("FB2 Attached Media publish failed. HTTP 400: Invalid parameter")
    assert fb2_invalid_media_error("x", {"error": {"message": "Invalid parameter"}})
    assert not fb2_invalid_media_error("transient timeout")
    assert fb_photo_ids_look_corrupted(
        ["122136253881474000", "122136253935474000", "122136253983474000", "122136254043474000"]
    )
    assert not fb_photo_ids_look_corrupted(
        ["122136090741476558", "122136090801476558", "122136090849476558", "122136090897476558"]
    )


def test_fb2_retry_eligibility_refuses_invalid_parameter():
    record = {
        "id": "recABCDEFGHIJKLMN",
        "fields": {
            "FB_Publish_Status": "Retry Pending",
            "Publish_Error_Stage": "FB2_PUBLISH",
            "Publish_Error_Message": "FB2 Attached Media publish failed. HTTP 400: Invalid parameter",
            "FB_Photo_Count": 4,
            "Image_Count": 4,
        },
    }
    assert is_retry_for(record, "FB2_PUBLISH") is False
    assert fb2_eligibility_reason(record) == "facebook_photo_media_not_ready"


def test_fb2_invalid_parameter_rewinds_to_ready_for_assets_instead_of_retry_storm():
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
    final_patch = client.update_record.call_args_list[-1]
    fields = final_patch.args[2]
    assert fields["FB_Publish_Status"] == "Ready for Assets"
    assert fields["Publish_Status"] == "Ready to Publish"
    assert fields["FB_Photo_IDs_JSON"] == ""
    assert fields["Publish_Error_Stage"] == "FB2_INVALID_MEDIA"
    assert fields["Publish_Retry_Eligible"] is False
