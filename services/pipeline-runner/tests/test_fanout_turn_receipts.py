"""Real local governor transactions, no remote services."""
import os
import tempfile
import time
import unittest
from unittest.mock import patch

from studio_produce import workload_governor as g


class FanoutTurnReceipts(unittest.TestCase):
    def test_new_signal_only_and_no_grant_on_capacity_denial(self):
        with tempfile.TemporaryDirectory() as folder, patch.dict(os.environ, {
            "STUDIO_GOVERNOR_DB_PATH": os.path.join(folder, "turn.sqlite"),
            "STUDIO_WORKLOAD_GOVERNOR_ENABLED":"true", "STUDIO_MAX_PRODUCER_JOBS":"2"
        }), patch.object(g,"recovery_read_only_active",return_value=False):
            with g._connect() as db:
                for rid in ("a","b"):
                    db.execute("INSERT INTO producer_jobs(request_id,state,lease_until,enqueued_at) VALUES(?,?,?,?)",
                               (rid,"running",time.time()+500,time.time()))
            for expected in ("fanout_turn_created","global_capacity"):
                reasons=[]
                self.assertFalse(g.claim_worker_fanout_heavy("idea","token",denial=reasons))
                self.assertEqual(reasons,[expected])
            with g._connect() as db:
                self.assertEqual(db.execute("select count(*) from resource_leases where scope=?",(g.WORKER_HEAVY_SCOPE,)).fetchone()[0],0)
                db.execute("delete from producer_jobs where request_id='b'")
            self.assertFalse(g.claim_worker_heavy("other","other"))
            self.assertTrue(g.claim_worker_fanout_heavy("idea","token"))
            with g._connect() as db:
                self.assertFalse(g._fanout_turn_pending(db,time.time()))
