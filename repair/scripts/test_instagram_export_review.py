import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from instagram_export_review import assess, caption_key, reconcile


class ExportReview(unittest.TestCase):
    def setUp(self):
        self.row = dict(n=1, owner="city", t=1000, c=caption_key("A walk #city"))
        self.target = dict(n=2, owner="city", first=700, last=1100,
                           captions=[caption_key("different")], ambiguous_child=False,
                           slides_verified=True, history_verified=False)
        self.snapshot = dict(owner="city", username="city", start=500, end=1500,
                             published=[self.row], targets=[self.target])

    def test_missing_publication(self):
        other = dict(self.row, n=3, c=caption_key("Missing"))
        result = reconcile([(1000, self.row["c"])], [self.row, other], 500, 1500)
        self.assertEqual(result["missing"], [3])
        self.assertFalse(result["inventory_balanced"])

    def test_double_claim_and_timestamp(self):
        post = (1000, self.row["c"])
        for posts in [[post, post], [(1400, post[1])], [(1000, "different")]]:
            self.assertFalse(reconcile(posts, [self.row], 500, 1500)["inventory_balanced"])

    def test_owner_mismatch(self):
        with self.assertRaises(ValueError):
            assess("instagram-other-date.zip", self.snapshot)

    def test_history_is_independent(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "instagram-city-date.zip"
            with zipfile.ZipFile(path, "w") as archive:
                archive.writestr("a.jpg", b"fixture")
                archive.writestr("your_instagram_activity/media/posts_1.json", json.dumps([
                    dict(title="A walk", creation_timestamp=1001, media=[dict(uri="a.jpg")])]))
            result = assess(path, self.snapshot)
            self.assertTrue(result["inventory_balanced"])
            self.assertEqual(result["review_blockers"][2], ["provider_history_unresolved"])
            self.assertFalse(result["retry_authorized"])
            self.target.update(history_verified=True, ambiguous_child=True)
            self.assertEqual(assess(path, self.snapshot)["review_blockers"][2],
                             ["child_receipts_unresolved"])
            self.target.update(ambiguous_child=False, captions=[self.row["c"]])
            self.assertEqual(assess(path, self.snapshot)["review_blockers"][2],
                             ["caption_unresolved"])


if __name__ == "__main__":
    unittest.main()
