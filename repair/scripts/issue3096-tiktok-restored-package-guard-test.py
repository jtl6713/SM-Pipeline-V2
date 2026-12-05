"""Hermetic tests; no network, credentials, writes or provider calls."""
import copy
import hashlib
import importlib.util
import io
import pathlib
import unittest
from PIL import Image
spec = importlib.util.spec_from_file_location("guard", pathlib.Path(__file__).with_name("issue3096-tiktok-restored-package-guard.py"))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)

def image_bytes(size=(1080, 1920), color="red"):
    b = io.BytesIO()
    Image.new("RGB", size, color).save(b, format="JPEG")
    return b.getvalue()

def fixture():
    rid = "recAAAAAAAAAAAAAA"
    approval = "2026-11-22T03:02:05.977Z"
    row = dict(platform="TikTok", platform_output_type="TikTok Slideshow",
               render_status="Native Photo Route", review_status="Approved",
               output_status="Approved for Publishing", publish_method="Automated",
               auto_publish_enabled=True, do_not_publish=False, output_number=10916,
               airtable_record_id=rid, selected_clip_count=2)
    bag = {"Review_Decision_At": approval, "Carousel Slides": [],
           "Studio_3096_TikTok_Original_Links_v1": dict(version="3096-tiktok-original-links-v1",
               creative_changed=False, qualification_required=True, provider_writes=0,
               original_approval_at=approval, source_workflow="46361232094", sources=[])}
    row["error_messages"] = bag
    row["selected_assets"] = {"selected_clips": []}
    row["render_clip_list"] = []
    slides, pairs = [], []
    for i, color in enumerate(("red", "blue"), 1):
        family = "rec" + str(i) * 14
        slide_id = "rec" + str(i + 2) * 14
        fid = "drive_" + str(i)
        url = "https://media.chicagoshining.com/studio/test-" + str(i) + ".jpg"
        data = image_bytes(color=color)
        digest = hashlib.sha256(data).hexdigest()
        source = dict(order=i, family=family, drive_id=fid, url=url, sha=digest)
        bag["Studio_3096_TikTok_Original_Links_v1"]["sources"].append(source)
        bag["Carousel Slides"].append(slide_id)
        clip = dict(order=i, mediaAssetRecordId=family, googleDriveFileId=fid, url=url)
        row["selected_assets"]["selected_clips"].append(clip)
        row["render_clip_list"].append(copy.deepcopy(clip))
        f = {"PO_Output_ID": [10916], "Platform Output": [rid], "Slide Number": i,
             "Current Order": i, "Asset_Family_Key": family, "Google Drive File ID": fid,
             "Final Image URL": url, "Asset_9x16_Public_URL": url,
             "Asset_9x16_Public_Status": "Ready", "Review Status": "Final Approved",
             "Approved For Final": True, "Shared_Asset_Approved": True,
             "Studio_3096_Original_Approval_Restoration": dict(sha256=digest,
                 drive_public_identical=True, creative_changed=False,
                 original_output_record=rid, original_approval_at=approval,
                 source_workflow="46361232094")}
        slides.append(dict(airtable_record_id=slide_id, current_order=i,
                           deleted_from_carousel=False, fields=f))
        pairs.append((data, data))
    return row, slides, pairs

class GuardTest(unittest.TestCase):
    def test_exact_package(self):
        r,s,p = fixture()
        self.assertEqual(guard.verify_original_package(r,s,p),
                         [hashlib.sha256(x[0]).hexdigest() for x in p])
    def test_reject_changed_bytes(self):
        r,s,p = fixture()
        p[0] = (p[0][0], p[1][1])
        with self.assertRaisesRegex(ValueError, "exact_original_bytes_changed"):
            guard.verify_original_package(r,s,p)
    def test_reject_wrong_geometry_even_when_hash_matches(self):
        r,s,p = fixture()
        data = image_bytes((1080, 1350))
        digest = hashlib.sha256(data).hexdigest()
        p[0] = (data,data)
        r["error_messages"]["Studio_3096_TikTok_Original_Links_v1"]["sources"][0]["sha"] = digest
        s[0]["fields"]["Studio_3096_Original_Approval_Restoration"]["sha256"] = digest
        with self.assertRaisesRegex(ValueError, "invalid_native_photo_geometry"):
            guard.verify_original_package(r,s,p)
    def test_reject_reordered_links(self):
        r,s,p = fixture()
        with self.assertRaisesRegex(ValueError, "linked_slide_approval_or_identity_changed"):
            guard.verify_original_package(r,list(reversed(s)),p)
    def test_reject_unapproved_slide(self):
        r,s,p = fixture()
        s[0]["fields"]["Approved For Final"] = False
        with self.assertRaisesRegex(ValueError, "linked_slide_approval_or_identity_changed"):
            guard.verify_original_package(r,s,p)
    def test_reject_previous_dispatch(self):
        r,s,p = fixture()
        r["error_messages"]["Studio_Publish_Dispatch_Count"] = 1
        with self.assertRaisesRegex(ValueError, "saved_provider_or_hold_evidence"):
            guard.verify_original_package(r,s,p)
    def test_reject_retry_disabled(self):
        r,s,p = fixture()
        r["publish_retry_eligible"] = False
        with self.assertRaisesRegex(ValueError, "not_untouched_approved_native_photo"):
            guard.verify_original_package(r,s,p)
    def test_reject_missing_link(self):
        r,s,p = fixture()
        with self.assertRaisesRegex(ValueError, "exact_package_count"):
            guard.verify_original_package(r,s[:1],p)

if __name__ == "__main__":
    unittest.main()
