import tempfile,unittest
from pathlib import Path
from quality_agent.artifact_release import enqueue,claim,settle,snapshot,reconcile_once

def fixture():
    return {"job_id":"job-fixture","filename":"managed-v1-job-fixture-"+"a"*32+".mp4","output_id":"output","drive_file_id":"fixture-drive-file","preview_key":"studio/previews/fixture/jobs/new.mp4","final_url":"https://drive.google.com/file/d/fixture-drive-file/view","sha256":"b"*64,"drive_md5":"c"*32,"size_bytes":7,"canonical_readback":True,"drive_readback":True}

class TestReleaseSpool(unittest.TestCase):
    def test_idempotent_and_conflict(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db";p=fixture()
            enqueue(p,db);enqueue(p,db)
            self.assertEqual(snapshot(db)["pending"],1)
            with self.assertRaises(RuntimeError):enqueue({**p,"size_bytes":8},db)
            self.assertEqual(reconcile_once(lambda p:True,lambda p:True,db),"recorded")
            self.assertEqual(snapshot(db)["recorded"],1)
            self.assertEqual(reconcile_once(lambda p:True,lambda p:self.fail("duplicate"),db),"idle")
    def test_protect_changed_and_retry_transport(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db";enqueue(fixture(),db)
            self.assertEqual(reconcile_once(lambda p:False,lambda p:self.fail("not authorized"),db),"protected")
            self.assertEqual(snapshot(db)["protected"],1)
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db";enqueue(fixture(),db)
            self.assertEqual(reconcile_once(lambda p:True,lambda p:False,db),"pending")
            self.assertEqual(reconcile_once(lambda p:True,lambda p:self.fail("backoff"),db),"idle")
    def test_lease_and_fenced_settlement(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db";enqueue(fixture(),db,now=100)
            a=claim(db,now=100);self.assertIsNone(claim(db,now=101))
            b=claim(db,now=401);self.assertNotEqual(a[1],b[1])
            self.assertFalse(settle(a[0],a[1],a[2],"recorded",db,now=402))
            self.assertTrue(settle(b[0],b[1],b[2],"recorded",db,now=402))
    def test_invalid_identity_is_never_enqueued(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            with self.assertRaises(ValueError):enqueue({**fixture(),"filename":"shared.mp4"},db)
            self.assertFalse(db.exists())
