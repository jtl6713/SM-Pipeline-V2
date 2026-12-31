import pytest

from item4.media_assets import create_variant_media_asset
from studio_produce.native_gallery import _owned


class Client:
    def __init__(self, source):
        self.source, self.body = source, None

    def get_record(self, _table, _id):
        return self.source

    def create_records(self, _table, rows):
        self.body = rows[0]
        return [{"id": "recNew", "fields": rows[0]}]


@pytest.mark.parametrize("rights,expected", [("Licensed", "Licensed"), ("Public Domain", "Public Domain"), ("Owned", "Owned")])
def test_crop_keeps_the_source_photo_rights(rights, expected):
    client = Client({"id": "recSource", "fields": {"Rights_Status": rights}})
    create_variant_media_asset(client, {"Source_Media_Asset": ["recSource"], "Aspect_Ratio": "4:5"}, "drive", "https://d", "T-1")
    assert client.body["Rights_Status"] == expected
    assert client.body["Capture_Source"] == ("Self Filmed" if rights == "Owned" else "Web Photo")


@pytest.mark.parametrize("rights,allowed", [("Owned", True), ("Licensed", True), ("Public Domain", True), ("Unknown", False), (None, False)])
def test_photo_sets_accept_only_cleared_rights(rights, allowed):
    asset = {"active": True, "do_not_use": False, "asset_status": "Available", "google_drive_file_id": "d",
             "metadata": {"rights_status": rights, "content_profile_airtable_id": "recP"}}
    assert _owned(asset, "recP", "d") is allowed
