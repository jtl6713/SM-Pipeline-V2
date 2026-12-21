"""Contention tests against isolated SQLite. No external services."""
import os
import tempfile
import time
import unittest
from unittest.mock import patch
from studio_produce import workload_governor as g


class ReadyTurn(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for ctx in (patch.dict(os.environ, {
                "STUDIO_GOVERNOR_DB_PATH": os.path.join(tmp.name, "test.sqlite"),
                "STUDIO_WORKLOAD_GOVERNOR_ENABLED": "true", "STUDIO_MAX_PRODUCER_JOBS": "2"}),
                patch.object(g, "recovery_read_only_active", return_value=False),
                patch.object(g, "producer_only_recovery_enabled", return_value=False),
                patch.object(g, "admission_paused", return_value=False)):
            ctx.start()
            self.addCleanup(ctx.stop)
        self.now = time.time()
        with g._connect() as db:
            for rid in ("a","b","c"):
                db.execute("INSERT INTO producer_jobs(request_id,state,lease_until,enqueued_at,available_at) VALUES(?,?,?,?,?)",
                           (rid,"queued" if rid=="c" else "running",self.now+2000,self.now,self.now-1))

    def deny(self):
        reasons=[]
        self.assertFalse(g.claim_worker_heavy("idea","token",denial=reasons))
        self.assertEqual(reasons,["global_capacity"])

    def free(self):
        with g._connect() as db:
            db.execute("DELETE FROM producer_jobs WHERE request_id='b'")

    def test_yield_and_consume_only_one_slot(self):
        self.deny()
        self.free()
        self.assertIsNone(g.claim_next())
        self.assertTrue(g.claim_worker_heavy("idea","token"))
        self.assertFalse(g.claim_worker_heavy("other","new"))
        with g._connect() as db:
            self.assertFalse(g._ready_turn_pending(db,time.time()))
            self.assertEqual(db.execute("SELECT count(*) FROM resource_leases WHERE scope='worker_heavy'").fetchone()[0],1)
        self.assertIsNone(g.claim_next())

    def test_expiry_no_refresh_and_cooldown(self):
        self.deny()
        with patch.object(g.time,"time",return_value=self.now+100):
            self.deny()
        with patch.object(g.time,"time",return_value=self.now+160):
            self.deny()
            self.free()
            self.assertEqual(g.claim_next()[0],"c")

    def test_preserve_fanout(self):
        self.deny()
        self.assertFalse(g.claim_worker_fanout_heavy("fan","f"))
        self.free()
        self.assertFalse(g.claim_worker_heavy("idea","token"))
        self.assertTrue(g.claim_worker_fanout_heavy("fan","f"))

    def test_no_single_slot_or_probe_turn(self):
        with patch.object(g,"max_jobs",return_value=1):
            self.assertFalse(g.claim_worker_heavy("idea","token"))
        with g._connect() as db:
            self.assertFalse(g._ready_turn_pending(db,time.time()))
            db.execute("INSERT INTO governor_control(name,until_at) VALUES('database',?)",(self.now+30,))
        self.assertFalse(g.claim_worker_heavy("idea","token"))
        with g._connect() as db:
            self.assertFalse(g._ready_turn_pending(db,time.time()))

    def test_one_python_slot_survives_and_no_denial_grants_a_lease(self):
        self.deny()
        with g._connect() as db:
            self.assertTrue(g._ready_turn_pending(db,time.time()))
            self.assertEqual(db.execute("SELECT count(*) FROM resource_leases WHERE scope='worker_heavy'").fetchone()[0],0)
            db.execute("DELETE FROM producer_jobs WHERE state='running'")
        self.assertEqual(g.claim_next()[0],"c")
        self.assertTrue(g.claim_worker_heavy("idea","token"))
