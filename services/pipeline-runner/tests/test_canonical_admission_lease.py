"""SQLite integration tests; no network, no media, no credentials."""
import os
import tempfile
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
from studio_produce import workload_governor as g

def idea(n): return "rec"+str(n).zfill(14)
def token(): return str(uuid.uuid4())

class CanonicalAdmissionTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.env=patch.dict(os.environ,{"STUDIO_GOVERNOR_DB_PATH":self.tmp.name+"/leases.sqlite",
            "STUDIO_WORKLOAD_GOVERNOR_ENABLED":"1","STUDIO_CANONICAL_ADMISSION_ENABLED":"1",
            "STUDIO_CANONICAL_ADMISSION_MAX":"3","STUDIO_MAX_DB_WRITES":"3","STUDIO_MAX_DB_READS":"6",
            "STUDIO_MAX_PRODUCER_JOBS":"2","PIPELINE_RUNNER_RECOVERY_READ_ONLY":"0"},clear=False)
        self.env.start()
    def tearDown(self):
        self.env.stop(); self.tmp.cleanup()
    def test_ten_ideas_with_two_render_slots_busy(self):
        # Existing native producer ownership remains untouched.
        with g._connect() as db:
            db.execute("INSERT INTO producer_jobs(request_id,state,token,lease_until,enqueued_at) VALUES(?,?,?,?,?)",("live-render-1","running",token(),g.time.time()+3600,g.time.time()))
            db.execute("INSERT INTO producer_jobs(request_id,state,token,lease_until,enqueued_at) VALUES(?,?,?,?,?)",("live-render-2","running",token(),g.time.time()+3600,g.time.time()))
        entries=[(idea(n),token()) for n in range(10)]
        def claim(pair):return g.canonical_admission_lease("claim",*pair)[0]
        done=[]
        # Three overlapping exact metadata admissions per wave, 10 unique.
        while entries:
            with ThreadPoolExecutor(max_workers=10) as pool: results=list(pool.map(claim,entries))
            granted=[p for p,ok in zip(entries,results) if ok]
            self.assertEqual(len(granted),min(3,len(entries)))
            self.assertEqual(g.claim_worker_heavy(idea(99),token()),False)
            for p in granted:
                self.assertTrue(g.canonical_admission_lease("renew",*p)[0])
                self.assertTrue(g.canonical_admission_lease("release",*p)[0])
            done+=granted; entries=[p for p,ok in zip(entries,results) if not ok]
        self.assertEqual(len({i for i,_ in done}),10)
        with g._connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM producer_jobs WHERE state='running'").fetchone()[0],2)
    def test_same_idea_cross_lane_conflict(self):
        a,b=token(),token()
        self.assertTrue(g.claim_worker_heavy(idea(1),a))
        self.assertFalse(g.canonical_admission_lease("claim",idea(1),b)[0])
        self.assertTrue(g.release_worker_heavy(idea(1),a))
        self.assertTrue(g.canonical_admission_lease("claim",idea(1),b)[0])
        self.assertFalse(g.claim_worker_heavy(idea(1),a))
        self.assertFalse(g.canonical_admission_lease("release",idea(1),a)[0])
        self.assertFalse(g.canonical_admission_lease("renew",idea(1),a)[0])
        self.assertTrue(g.canonical_admission_lease("release",idea(1),b)[0])
    def test_circuit_and_feature_fences(self):
        a=token()
        with patch.dict(os.environ,{"STUDIO_CANONICAL_ADMISSION_ENABLED":"0"}):
            self.assertFalse(g.canonical_admission_lease("claim",idea(1),a)[0])
        self.assertTrue(g.canonical_admission_lease("claim",idea(1),a)[0])
        with g._connect() as db: db.execute("INSERT INTO governor_control(name,until_at) VALUES('database',?)",(g.time.time()-1,))
        self.assertFalse(g.canonical_admission_lease("renew",idea(1),a)[0])
        self.assertFalse(g.canonical_admission_lease("claim",idea(2),token())[0])
        self.assertIsNone(g.claim_idle_database_probe())
        self.assertTrue(g.canonical_admission_lease("release",idea(1),a)[0])
        # Disabled during active release must still allow exact token release.
        with g._connect() as db:db.execute("DELETE FROM governor_control WHERE name='database'")
        self.assertTrue(g.canonical_admission_lease("claim",idea(1),a)[0])
        with patch.dict(os.environ,{"STUDIO_CANONICAL_ADMISSION_ENABLED":"0"}):
            self.assertTrue(g.canonical_admission_lease("release",idea(1),a)[0])
    def test_expired_claim_cannot_renew(self):
        a=token()
        self.assertTrue(g.canonical_admission_lease("claim",idea(1),a)[0])
        with g._connect() as db:db.execute("UPDATE resource_leases SET lease_until=0 WHERE scope=?",(g.CANONICAL_ADMISSION_SCOPE,))
        self.assertFalse(g.canonical_admission_lease("renew",idea(1),a)[0])
        self.assertTrue(g.canonical_admission_lease("claim",idea(1),token())[0])
if __name__=="__main__":unittest.main()
