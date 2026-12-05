from item4.media_assets import classification_fields_from_source


def test_classification_copy_marks_classified_when_keywords_exist():
    copied = classification_fields_from_source(
        {
            "Search_Keywords": "navy pier, chicago",
            "Shot_Type": "Wide",
            "Visible_Subjects": "pier, lake",
            "Content_Profile": ["recProfile1"],
            "Asset Name": "Navy Pier 1",
        }
    )
    assert copied["Classification_Status"] == "Classified"
    assert copied["Search_Keywords"] == "navy pier, chicago"
    assert copied["Shot_Type"] == "Wide"
    assert copied["Content_Profile"] == ["recProfile1"]
    assert "Asset Name" not in copied


def test_classification_copy_needs_a3_when_source_has_no_tags():
    copied = classification_fields_from_source({"Asset Name": "Central Park from Above Day 2"})
    assert copied == {"Classification_Status": "Needs Classification"}
    assert classification_fields_from_source(None)["Classification_Status"] == "Needs Classification"


def test_transfer_lookup_uses_supabase_translatable_formula():
    from airtable.constants import MEDIA_ASSETS_TABLE
    from item4.media_assets import find_by_transfer_id
    from supabase_formula import formula_to_postgrest_filter

    class Client:
        def __init__(self):
            self.calls = []

        def list_records(self, table, **options):
            self.calls.append((table, options))
            return []

    client = Client()
    transfer_id = "ITEM4-VARIANT-fill-crop-v2-recZ9Yh5VCjGltC8V-62ee20247ff24429a1-9x16"
    assert find_by_transfer_id(client, transfer_id) is None
    table, options = client.calls[0]
    assert table == MEDIA_ASSETS_TABLE
    formula = options["formula"]
    assert formula == '{Studio_Transfer_ID}="' + transfer_id + '"'
    translated = formula_to_postgrest_filter(table, formula)
    assert translated is not None
    assert "metadata->>studio_transfer_id.eq." + transfer_id in translated
    # The old single-quoted literal must not silently fall back to Airtable.
    assert formula_to_postgrest_filter(
        table, "{Studio_Transfer_ID}='" + transfer_id + "'",
    ) is None


def test_variant_lifecycle_receipt_uses_actual_bytes_and_remains_protected():
    from unittest.mock import MagicMock
    from item4.media_assets import create_variant_media_asset
    from supabase_pipeline import _media_row

    client = MagicMock()
    client.get_record.return_value = {"id": "recOriginal", "fields": {"Search_Keywords": "Chicago"}}
    client.create_records.return_value = [{"id": "recVariant"}]
    fields = {
        "Source_Media_Asset": ["recOriginal"], "Source_Drive_File_ID": "source-drive",
        "Source_Asset_ID": "source-key", "Source_Extension": "jpg",
        "Aspect_Ratio": "9:16", "Source_Size_Bytes": 999999,
        "_artifact_receipt": {"source_sha256": "a" * 64, "output_sha256": "b" * 64,
                              "output_bytes": 123, "gravity": "center"},
    }
    create_variant_media_asset(client, fields, "variant-drive", "https://fixture.invalid/variant", "ITEM4-VARIANT-fixture")
    body = client.create_records.call_args.args[1][0]
    assert body["File_Size_Bytes"] == 123
    assert body["Asset_Role"] == "Other" and body["Active"] is True
    receipt = body["Artifact_Lifecycle"]
    assert receipt["source_media_asset_id"] == "recOriginal"
    assert receipt["source_drive_file_id"] == "source-drive"
    assert receipt["provider_file_id"] == "variant-drive"
    assert receipt["source_sha256"] == "a" * 64 and receipt["output_sha256"] == "b" * 64
    assert receipt["target_dimensions"] == {"width": 1080, "height": 1920}
    assert receipt["retention_state"] == "protected_pending_dependency_verification"
    assert _media_row({"fields": body})["metadata"]["artifact_lifecycle_v1"] == receipt

    del fields["_artifact_receipt"]
    create_variant_media_asset(client, fields, "recovered-drive", "https://fixture.invalid/recovered", "ITEM4-VARIANT-recovered")
    recovered = client.create_records.call_args.args[1][0]
    assert recovered["File_Size_Bytes"] is None
    assert recovered["Artifact_Lifecycle"]["recipe_version"] is None
    assert recovered["Artifact_Lifecycle"]["retention_state"] == "protected_pending_dependency_verification"
