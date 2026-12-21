import json
import tempfile
import unittest
from datetime import datetime,timezone,timedelta
from pathlib import Path
from render.isolated_narration_scope_4891 import activation_lease_valid,ACTIVATION_LEASE_FILE

class ActivationLeaseTest(unittest.TestCase):
    def test_exact_source_bounded_lease_and_fail_closed(self):
        source='a'*64; now=datetime(2026,12,19,3,0,tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as work:
            root=Path(work); folder=root/'logs';folder.mkdir()
            path=folder/ACTIVATION_LEASE_FILE
            self.assertFalse(activation_lease_valid(source,root,now))
            lease={"schema":"studio.4891-execution-lease.1","scope":"exact-la-nine",
                "source_sha256":source,"manifest_sha256":"b"*64,"review_run_id":"50123",
                "issued_at":now.isoformat(),"expires_at":(now+timedelta(hours=2)).isoformat(),
                "enabled":True,"publishing_authorized":False}
            path.write_text(json.dumps(lease),encoding="utf-8")
            self.assertTrue(activation_lease_valid(source,root,now))
            self.assertFalse(activation_lease_valid('c'*64,root,now))
            self.assertFalse(activation_lease_valid(source,root,now+timedelta(hours=2)))
            self.assertFalse(activation_lease_valid(source,root,now-timedelta(seconds=1)))
            for change in ({"publishing_authorized":True},{"enabled":False},{"scope":"all-profiles"},
                {"manifest_sha256":"not-a-hash"},{"review_run_id":"invalid"},
                {"expires_at":(now+timedelta(hours=2,seconds=1)).isoformat()},
                {"issued_at":"not-a-time"},{"issued_at":now.replace(tzinfo=None).isoformat()},{"extra":1}):
                path.write_text(json.dumps({**lease,**change}),encoding="utf-8")
                self.assertFalse(activation_lease_valid(source,root,now),change)
            path.write_bytes(b"x"*4097)
            self.assertFalse(activation_lease_valid(source,root,now))

if __name__=="__main__":
    unittest.main()
