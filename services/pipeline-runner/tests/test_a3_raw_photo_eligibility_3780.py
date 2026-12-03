import pytest
from a3.metadata_merge import reconcile_raw_photo_eligibility
from a3.prompt import image_prompt


@pytest.mark.parametrize("reasons", [
    ["Wrong Subject", "Low Quality"], ["Wrong Subject", "Burned-in Text/Captions"],
    ["Watermarked/Branded"], ["Rights/Permission"], ["Duplicate"], ["Other"],
])
def test_raw_photo_hard_exclusions_are_not_eligible(reasons):
    original = {"Asset_Role": "Raw Photo", "Raw_Source_Eligibility": "Eligible",
                "Exclusion_Reasons": reasons}
    result = reconcile_raw_photo_eligibility(original)
    assert result["Raw_Source_Eligibility"] == "Needs Review"
    assert result["Exclusion_Reasons"] == reasons
    assert original["Raw_Source_Eligibility"] == "Eligible"


@pytest.mark.parametrize("reasons", [[], ["Low Quality"]])
def test_manual_low_quality_exception_unchanged(reasons):
    fields = {"Asset_Role": "Raw Photo", "Raw_Source_Eligibility": "Eligible",
              "Exclusion_Reasons": reasons}
    assert reconcile_raw_photo_eligibility(fields) == fields


@pytest.mark.parametrize("role,eligibility", [
    ("Raw Photo", "Ineligible"), ("Raw Photo", "Needs Review"),
    ("Raw Footage", "Eligible"), ("Logo", "Not Applicable"),
])
def test_existing_restrictions_and_nonphoto_policy_preserved(role, eligibility):
    fields = {"Asset_Role": role, "Raw_Source_Eligibility": eligibility,
              "Exclusion_Reasons": ["Watermarked/Branded"]}
    assert reconcile_raw_photo_eligibility(fields) == fields


def test_image_prompt_distinguishes_scene_signage_and_idea_relevance():
    prompt = image_prompt({"id": "recGeneva", "fields": {"Asset Name": "Geneva Illinois 07.JPG"}}, image_metadata={})
    assert "Physical shop signs, plaques, chalkboards" in prompt
    assert "R2 decides idea relevance" in prompt
    assert "Do not mark a Raw Photo Eligible" in prompt
    assert "Do not remove real" in prompt

def test_exact_owner_overlay_receipt_preserves_other_exclusions():
    from a3.metadata_merge import respect_owner_overlay_override
    fields = {"Asset_Role": "Raw Photo", "Raw_Source_Eligibility": "Eligible",
              "Exclusion_Reasons": ["Watermarked/Branded", "Low Quality", "Wrong Subject"]}
    current = {"id": "recGeneva03", "fields": {
        "Google Drive File ID": "prepared123", "Content_Profile": ["recChicago"],
        "Potential_Match_Notes": "QA-ASSET-THIRD-PARTY-OVERLAY: OPERATOR_OVERRIDE; prepared_drive_id=prepared123; evidence retained.",
        "Existing_Overlay_Override": {"state": "completed", "asset_id": "recGeneva03",
            "profile_id": "recChicago", "prepared_drive_id": "prepared123", "rights_confirmed": True,
            "prepared_bytes": 1024, "prepared_sha256": "a" * 64},
        "Rights_Status": "Owned", "File_Size_Bytes": 1024, "Active": True, "Do_Not_Use": False}}
    result = respect_owner_overlay_override(fields, current)
    assert result["Exclusion_Reasons"] == ["Low Quality", "Wrong Subject"]
    assert reconcile_raw_photo_eligibility(result)["Raw_Source_Eligibility"] == "Needs Review"
    current["fields"]["Google Drive File ID"] = "different123"
    assert respect_owner_overlay_override(fields, current) == fields
    current["fields"]["Google Drive File ID"] = "prepared123"
    current["fields"]["Do_Not_Use"] = True
    assert respect_owner_overlay_override(fields, current) == fields
    current["fields"]["Do_Not_Use"] = False
    hard = {**fields, "Raw_Source_Eligibility": "Ineligible"}
    assert respect_owner_overlay_override(hard, current) == hard

    advisory = {**fields, "Raw_Source_Eligibility": "Needs Review", "Exclusion_Reasons": ["Watermarked/Branded"]}
    assert respect_owner_overlay_override(advisory, current)["Raw_Source_Eligibility"] == "Eligible"
    current["fields"]["File_Size_Bytes"] = 1025
    assert respect_owner_overlay_override(advisory, current) == advisory
