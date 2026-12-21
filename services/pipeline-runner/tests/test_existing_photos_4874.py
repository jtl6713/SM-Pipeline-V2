from unittest import TestCase
from unittest.mock import patch

from i1 import asset_sourcing as source


class ExistingPhotos(TestCase):
    def test_propose_only_distinct_in_scope_originals(self):
        def row(i, **kw):
            return dict({"airtable_record_id": f"rec{i:014d}", "profile": "A",
                         "google_drive_file_id": str(i), "asset_role": "Raw Photo",
                         "media_class": "Image", "classification": "Classified",
                         "eligibility": "Eligible", "rights": "Owned", "asset_status": "Available",
                         "do_not_use": False, "active": True, "location": "Riverwalk, Chicago"}, **kw)
        rows = [row(i) for i in range(4)] + [
            row(4, google_drive_file_id="1"), row(5, profile="B"), row(6, rights="Unknown"),
            row(7, eligibility="Ineligible"), row(8, media_class="Video"),
            row(9, asset_role="Raw Footage"), row(10, do_not_use=True), row(11, active=False),
            row(12, location="Riverwalk East, Chicago"), row(13, location="Chicago")]
        with patch.object(source, "_request", side_effect=[
                [{"id": "uuid", "airtable_record_id": "A"}], rows]) as read:
            ctx = source.load_sourcing_context({"enabled": True}, "A", "existing", automatic_existing=True)
            self.assertEqual(read.call_count, 2)
            self.assertNotIn(",metadata&", read.call_args.args[1])
            self.assertIn("limit=1000", read.call_args.args[1])
        self.assertTrue(ctx["available"])
        self.assertEqual(len(ctx["assets"]), 5)
        self.assertIn("Riverwalk, Chicago (4 photos)", source.sourcing_prompt(ctx))
        candidate = {"Studio_Production_Mode": "automatic", "Primary_Location": "Riverwalk, Chicago",
                     "Production_Carousel_Slide_Count_Min": 5}
        self.assertFalse(source.existing_route_supported(candidate, ctx))
        candidate["Production_Carousel_Slide_Count_Min"] = 1
        self.assertTrue(source.existing_route_supported(candidate, ctx))
        candidate["Primary_Location"] = "Riverwalk West"
        self.assertFalse(source.existing_route_supported(candidate, ctx))
        self.assertTrue(source.existing_route_supported(candidate, {"mode":"balanced"}))
        self.assertTrue(source.existing_route_supported(candidate, {"mode":"explore"}))
        self.assertTrue(source.existing_route_supported({"Studio_Production_Mode":"manual"}, ctx))
        fields = source.idea_sourcing_fields({"primary_location":"Riverwalk, Chicago"}, ctx)
        self.assertEqual(len(fields["Suggested_Library_Asset_IDs"]), 4)
        self.assertEqual(fields["Verified_Library_Asset_IDs"], [])

    def test_capped_inventory_can_prove_presence_only(self):
        with patch.object(source, "_request", side_effect=[
                [{"id":"uuid", "airtable_record_id":"A"}], RuntimeError("unavailable")]):
            ctx = source.load_sourcing_context({"enabled":True}, "A", "existing", automatic_existing=True)
        self.assertFalse(ctx["available"])
        self.assertFalse(source.existing_route_supported({"Studio_Production_Mode":"automatic"}, ctx))
