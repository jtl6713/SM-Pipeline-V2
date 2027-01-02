import tempfile,unittest,json,sqlite3,hashlib
from contextlib import closing
from pathlib import Path
from quality_agent.artifact_release import enqueue,claim,settle,snapshot,reconcile_once,projected_release_matches,current_due_jobs,fast_release_allowed,stage_enrollment,projected_release_state

def fixture():
    return {"job_id":"job-fixture","filename":"managed-v1-job-fixture-"+"a"*32+".mp4","output_id":"output","drive_file_id":"fixture-drive-file","preview_key":"studio/previews/fixture/jobs/new.mp4","final_url":"https://drive.google.com/file/d/fixture-drive-file/view","sha256":"b"*64,"drive_md5":"c"*32,"size_bytes":7,"canonical_readback":True,"drive_readback":True}

class TestReleaseSpool(unittest.TestCase):
    def test_r5_hashlib_is_module_bound(self):
        # A branch-local import binds the name for the entire function, leaving
        # ordinary (non-selected-photo) cleanup enrollment unbound at runtime.
        # Check the compiler's actual name resolution without R5 network setup.
        import symtable
        source_path = Path(__file__).resolve().parents[1] / "r5" / "processor.py"
        table = symtable.symtable(source_path.read_text(encoding="utf-8"), str(source_path), "exec")
        self.assertTrue(table.lookup("hashlib").is_imported())
        fn = next(child for child in table.get_children() if child.get_name() == "_process_one_output")
        symbol = fn.lookup("hashlib")
        self.assertTrue(symbol.is_global())
        self.assertFalse(symbol.is_local())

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

    def test_exact_scope_and_batch_projection(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db";a=fixture();b={**a,"job_id":"job-other","filename":"managed-v1-job-other-"+"a"*32+".mp4"}
            enqueue(a,db,now=100);enqueue(b,db,now=101)
            got=claim(db,now=102,eligible_jobs=["job-other"])
            self.assertEqual(got[0],"job-other")
            self.assertIsNone(claim(db,now=103,eligible_jobs=["job-fixture"]))
            self.assertTrue(settle(got[0],got[1],got[2],"recorded",db,now=104))
        r={"airtable_record_id":a["output_id"],"remotion_job_id":a["job_id"],"final_file_url":a["final_url"],"final_file_storage_status":"Uploaded","studio_preview_url":"https://media.chicagoshining.com/"+a["preview_key"],"drive_id":a["drive_file_id"],"preview_key":a["preview_key"]}
        def rest(query):
            self.assertIn("airtable_record_id=eq.output",query);self.assertIn("limit=1",query);self.assertNotIn("*",query);return [r]
        self.assertTrue(projected_release_matches(a,rest))
        self.assertFalse(projected_release_matches(a,lambda q:[{**r,"studio_preview_url":"changed"}]))
        with self.assertRaises(RuntimeError):projected_release_matches(a,lambda q:[{}])

    def test_live_current_scope_skips_old_pending(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db";old=fixture();job="job-20270101010203-12345678-"+"a"*32
            live={**old,"job_id":job,"filename":"managed-v1-"+job+"-"+"b"*32+".mp4"}
            enqueue(old,db,now=1);enqueue(live,db,now=2)
            h={"ok":True,"service":"SM Pipeline V2 Remotion Render Server","remotionJobs":[{"jobId":job,"filename":live["filename"],"status":"completed","holdsRemotionSlot":False}]}
            self.assertEqual(current_due_jobs(db,h,now=3),[job])
            self.assertEqual(current_due_jobs(db,{**h,"remotionJobs":[]},now=3),[])

    def test_fast_release_only_spare_capacity_and_healthy_database(self):
        g={"enabled":True,"admission_paused":False,"database_circuit_phase":"closed",
           "supabase_quota_cooldown_until":None,"smv1_maintenance_active":False,
           "active_exact_preparation":0,"exact_preparation_waiter_pending":False,
           "runnable_queued_jobs":0,"combined_heavy_active":1,"max_jobs":3}
        self.assertTrue(fast_release_allowed(g))
        for k,v in {"enabled":False,"admission_paused":True,"database_circuit_phase":"open",
                    "supabase_quota_cooldown_until":1,"smv1_maintenance_active":True,
                    "active_exact_preparation":1,"exact_preparation_waiter_pending":True,
                    "runnable_queued_jobs":1,"combined_heavy_active":3,"max_jobs":None}.items():
            self.assertFalse(fast_release_allowed({**g,k:v}),k)
        self.assertFalse(fast_release_allowed({}))

    def test_precommit_enrollment_survives_reopen_and_requires_fresh_proof(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            p=fixture()
            candidate={k:v for k,v in p.items() if k not in ("canonical_readback","drive_readback")}
            stage_enrollment(candidate,db,now=1)
            stage_enrollment(candidate,db,now=2)
            self.assertEqual(snapshot(db)["pending"],1)
            with self.assertRaises(RuntimeError):
                stage_enrollment({**candidate,"size_bytes":8},db)
            def uncommitted(staged):
                self.assertTrue(staged["precommit"])
                self.assertIs(staged["canonical_readback"],False)
                self.assertIs(staged["drive_readback"],False)
                return "pending_commit"
            self.assertEqual(reconcile_once(uncommitted,lambda p:self.fail("uncommitted release"),db),"pending")
            with closing(sqlite3.connect(db)) as c, c:
                self.assertEqual(c.execute("SELECT reason FROM release_outcomes").fetchone()[0],"canonical_pending_commit")
            # Simulate a later tick, after the authoritative finalization readback.
            with closing(sqlite3.connect(db)) as c, c:
                c.execute("UPDATE releases SET next_at=0")
            def verified_release(proof):
                self.assertEqual(proof,p)
                return True
            self.assertEqual(reconcile_once(lambda staged:True,verified_release,db),"recorded")
            with closing(sqlite3.connect(db)) as c, c:
                saved=json.loads(c.execute("SELECT payload FROM releases").fetchone()[0])
                self.assertEqual(c.execute("SELECT reason FROM release_outcomes").fetchone()[0],"receipt_recorded")
            self.assertEqual(saved,p)
            # Producer retry after a completed consumer must not downgrade proof.
            stage_enrollment(candidate,db)
            self.assertEqual(snapshot(db)["recorded"],1)
            self.assertEqual(reconcile_once(lambda p:self.fail("replayed"),lambda p:False,db),"idle")

    def test_precommit_rejects_caller_supplied_verification(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            with self.assertRaises(ValueError):
                stage_enrollment(fixture(),db)
            self.assertFalse(db.exists())

    def test_staged_owner_change_or_drive_mismatch_is_not_retried(self):
        for outcome,reason in (("mismatch","canonical_identity_mismatch"),("drive_identity_mismatch","drive_identity_mismatch")):
            with self.subTest(outcome=outcome), tempfile.TemporaryDirectory() as root:
                db=Path(root)/"spool.db"
                p={k:v for k,v in fixture().items() if k not in ("canonical_readback","drive_readback")}
                stage_enrollment(p,db)
                self.assertEqual(reconcile_once(lambda p:outcome,lambda p:self.fail("unsafe release"),db),"protected")
                with closing(sqlite3.connect(db)) as c, c:
                    self.assertEqual(c.execute("SELECT reason FROM release_outcomes").fetchone()[0],reason)
                self.assertEqual(reconcile_once(lambda p:self.fail("protected replay"),lambda p:False,db),"idle")

    def test_exact_precommit_projection_only_defers_nonconflicting_current_owner(self):
        p={**fixture(),"precommit":True,"canonical_readback":False,"drive_readback":False}
        row={"airtable_record_id":p["output_id"],"remotion_job_id":p["job_id"],
             "final_file_url":None,"final_file_storage_status":None,"studio_preview_url":None,
             "drive_id":None,"preview_key":None}
        self.assertEqual(projected_release_state(p,lambda q:[row]),"pending_commit")
        for change in ({"remotion_job_id":"other"},{"drive_id":"different"},{"final_file_storage_status":"Uploaded"}):
            self.assertEqual(projected_release_state(p,lambda q:[{**row,**change}]),"mismatch")
        self.assertEqual(projected_release_state(p,lambda q:[]),"mismatch")

    def test_new_enrollment_origin_survives_settlement_and_replay(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            p=fixture()
            candidate={k:v for k,v in p.items() if k not in ("canonical_readback","drive_readback")}
            stage_enrollment(candidate,db,now=1)
            def provenance():
                with closing(sqlite3.connect(db)) as c:
                    return c.execute("SELECT origin,identity_sha256,created FROM release_enrollment_origin WHERE job=?",(p["job_id"],)).fetchone()
            expected=("precommit_intent",hashlib.sha256(json.dumps(p,sort_keys=True,separators=(",",":")).encode()).hexdigest(),1)
            self.assertEqual(provenance(),expected)
            self.assertEqual(reconcile_once(lambda p:True,lambda p:True,db),"recorded")
            enqueue(p,db)
            stage_enrollment(candidate,db)
            with self.assertRaises(RuntimeError):
                stage_enrollment({**candidate,"size_bytes":8},db)
            self.assertEqual(provenance(),expected)

    def test_legacy_rows_do_not_acquire_inferred_provenance(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            p=fixture()
            enqueue(p,db,now=1)
            with closing(sqlite3.connect(db)) as c,c:
                c.execute("DROP TABLE release_enrollment_origin")
            stage_enrollment({k:v for k,v in p.items() if k not in ("canonical_readback","drive_readback")},db)
            self.assertEqual(reconcile_once(lambda p:True,lambda p:True,db),"recorded")
            with closing(sqlite3.connect(db)) as c:
                self.assertEqual(c.execute("SELECT COUNT(*) FROM release_enrollment_origin").fetchone()[0],0)

    def test_verified_enqueue_cannot_be_relabelled_as_precommit(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            p=fixture()
            enqueue(p,db,now=1)
            stage_enrollment({k:v for k,v in p.items() if k not in ("canonical_readback","drive_readback")},db,now=2)
            with closing(sqlite3.connect(db)) as c:
                self.assertEqual(c.execute("SELECT origin,created FROM release_enrollment_origin").fetchone(),("verified_enqueue",1))

    def test_native_ack_only_for_successful_scheduled_record(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            p=fixture()
            enqueue(p,db)
            self.assertEqual(reconcile_once(lambda p:True,lambda p:False,db,scheduled_consumer=True),"pending")
            with closing(sqlite3.connect(db)) as c,c:
                self.assertEqual(c.execute("SELECT COUNT(*) FROM release_native_ack").fetchone()[0],0)
                c.execute("UPDATE releases SET next_at=0")
            self.assertEqual(reconcile_once(lambda p:True,lambda p:True,db,scheduled_consumer=True),"recorded")
            with closing(sqlite3.connect(db)) as c:
                ack=c.execute("SELECT identity_sha256,claimed_at,recorded_at,attempts FROM release_native_ack").fetchone()
                self.assertEqual(ack[0],hashlib.sha256(json.dumps(p,sort_keys=True,separators=(",",":")).encode()).hexdigest())
                self.assertLessEqual(ack[1],ack[2])
                self.assertEqual(ack[3],2)
            self.assertEqual(reconcile_once(lambda p:self.fail("replay"),lambda p:False,db,scheduled_consumer=True),"idle")
            enqueue(p,db)
            with closing(sqlite3.connect(db)) as c:
                self.assertEqual(c.execute("SELECT identity_sha256,claimed_at,recorded_at,attempts FROM release_native_ack").fetchone(),ack)

    def test_manual_and_legacy_records_never_get_native_ack(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            p=fixture()
            enqueue(p,db)
            self.assertEqual(reconcile_once(lambda p:True,lambda p:True,db),"recorded")
            self.assertEqual(reconcile_once(lambda p:self.fail("relabel"),lambda p:False,db,scheduled_consumer=True),"idle")
            with closing(sqlite3.connect(db)) as c:
                self.assertEqual(c.execute("SELECT COUNT(*) FROM release_native_ack").fetchone()[0],0)

    def test_expired_claim_cannot_create_native_ack(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            p=fixture()
            enqueue(p,db,now=100)
            a=claim(db,now=100)
            b=claim(db,now=401)
            self.assertFalse(settle(a[0],a[1],a[2],"recorded",db,now=402,confirmed=p,reason="receipt_recorded",native_ack=True))
            self.assertTrue(settle(b[0],b[1],b[2],"recorded",db,now=402,confirmed=p,reason="receipt_recorded",native_ack=True))
            with closing(sqlite3.connect(db)) as c:
                self.assertEqual(c.execute("SELECT claimed_at,recorded_at,attempts FROM release_native_ack").fetchone(),(401,402,2))

    def test_native_preview_origin_is_immutable_and_not_renderer_payload(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            p=fixture()
            p["preview_key"]="studio/previews/output/jobs/job-fixture.mp4"
            candidate={k:v for k,v in p.items() if k not in ("canonical_readback","drive_readback")}
            receipt={"schema":"studio.r2-native-preview.1","key":p["preview_key"],
                     "version":"exact-r2-version","sha256":p["sha256"],"size_bytes":p["size_bytes"]}
            stage_enrollment(candidate,db,now=1,preview_receipt=receipt)
            stage_enrollment(candidate,db,now=2,preview_receipt=receipt)
            with self.assertRaises(RuntimeError):
                stage_enrollment(candidate,db,now=3,preview_receipt={**receipt,"version":"changed"})
            def verify(staged):
                self.assertNotIn("native_preview_receipt",staged)
                return True
            def release(confirmed):
                self.assertEqual(confirmed,p)
                return True
            self.assertEqual(reconcile_once(verify,release,db),"recorded")
            stage_enrollment(candidate,db,preview_receipt=receipt)
            with closing(sqlite3.connect(db)) as c:
                saved,created=c.execute("SELECT receipt,created FROM release_preview_origin").fetchone()
                self.assertEqual(json.loads(saved),receipt)
                self.assertEqual(created,1)
    def test_native_preview_origin_rejects_mismatch_and_does_not_backfill(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            p=fixture()
            p["preview_key"]="studio/previews/output/jobs/job-fixture.mp4"
            candidate={k:v for k,v in p.items() if k not in ("canonical_readback","drive_readback")}
            receipt={"schema":"studio.r2-native-preview.1","key":p["preview_key"],
                     "version":"exact-r2-version","sha256":p["sha256"],"size_bytes":p["size_bytes"]}
            for change in ({"key":"studio/previews/output/current.mp4"},{"version":""},{"sha256":"a"*64},{"size_bytes":8}):
                with self.subTest(change=change), self.assertRaises(ValueError):
                    stage_enrollment(candidate,db,preview_receipt={**receipt,**change})
            self.assertFalse(db.exists())
            stage_enrollment(candidate,db,now=1)
            stage_enrollment(candidate,db,now=2,preview_receipt=receipt)
            with closing(sqlite3.connect(db)) as c:
                self.assertEqual(c.execute("SELECT count(*) FROM release_preview_origin").fetchone()[0],0)

    def _preview_transition_fixture(self,job,sha="b"):
        p={**fixture(),"job_id":job,"filename":"managed-v1-"+job+"-"+"a"*32+".mp4",
           "preview_key":"studio/previews/output/jobs/"+job+".mp4","sha256":sha*64}
        candidate={k:v for k,v in p.items() if k not in ("canonical_readback","drive_readback")}
        receipt={"schema":"studio.r2-native-preview.1","key":p["preview_key"],"version":"v-"+job,
                 "sha256":p["sha256"],"size_bytes":p["size_bytes"]}
        return p,candidate,receipt

    def test_preview_transition_uses_first_native_origin_and_confirms_only_on_scheduled_ack(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            old,old_candidate,old_receipt=self._preview_transition_fixture("job-old")
            new,new_candidate,new_receipt=self._preview_transition_fixture("job-new")
            stage_enrollment(old_candidate,db,preview_receipt=old_receipt)
            self.assertEqual(reconcile_once(lambda p:True,lambda p:True,db,scheduled_consumer=True),"recorded")
            def read():
                with closing(sqlite3.connect(db)) as c:
                    return c.execute("SELECT event,event_sha256,created,confirmed_at FROM release_preview_transition WHERE job=?",(new["job_id"],)).fetchone()
            handoff=stage_enrollment(new_candidate,db,preview_receipt=new_receipt,previous_preview_key=old["preview_key"],
                             previous_preview_url="https://media.chicagoshining.com/"+old["preview_key"])
            staged=read()
            self.assertEqual(handoff,{"schema":"studio.preview-transition-handoff.1","event_json":staged[0],
                                      "event_sha256":staged[1],"deletion_authority":False})
            e=json.loads(staged[0])
            self.assertEqual(e["reason"],"awaiting_publication_dependency_proof")
            self.assertEqual(e["previous_origin"],old_receipt)
            self.assertEqual(e["replacement_origin"],new_receipt)
            self.assertFalse(e["deletion_authority"])
            self.assertIsNone(staged[3])
            self.assertEqual(staged[1],hashlib.sha256(staged[0].encode()).hexdigest())
            self.assertEqual(reconcile_once(lambda p:"pending_commit",lambda p:self.fail("not committed"),db,scheduled_consumer=True),"pending")
            self.assertEqual(read(),staged)
            with closing(sqlite3.connect(db)) as c,c:
                c.execute("UPDATE releases SET next_at=0")
            self.assertEqual(reconcile_once(lambda p:True,lambda p:True,db,scheduled_consumer=True),"recorded")
            confirmed=read()
            self.assertEqual(confirmed[:3],staged[:3]);self.assertIsNotNone(confirmed[3])
            replay=stage_enrollment(new_candidate,db,preview_receipt=new_receipt,
                             previous_preview_key=new["preview_key"],previous_preview_url="https://media.chicagoshining.com/"+new["preview_key"])
            self.assertEqual(read(),confirmed)
            self.assertEqual(replay,handoff)
            with closing(sqlite3.connect(db)) as conn,conn:
                conn.execute("UPDATE release_preview_transition SET event_sha256=? WHERE job=?",("0"*64,new["job_id"]))
            with self.assertRaisesRegex(RuntimeError,"invalid_preview_transition_digest"):
                stage_enrollment(new_candidate,db,preview_receipt=new_receipt)

    def test_preview_transition_protects_unverified_and_nonidentical_old_revision(self):
        for old_native,sha,reason in ((False,"b","previous_native_lineage_missing"),(True,"c","previous_preview_bytes_differ")):
            with self.subTest(old_native=old_native,sha=sha), tempfile.TemporaryDirectory() as root:
                db=Path(root)/"spool.db"
                old,candidate,receipt=self._preview_transition_fixture("job-old",sha)
                new,new_candidate,new_receipt=self._preview_transition_fixture("job-new")
                stage_enrollment(candidate,db,preview_receipt=receipt if old_native else None)
                self.assertEqual(reconcile_once(lambda p:True,lambda p:True,db,scheduled_consumer=True),"recorded")
                stage_enrollment(new_candidate,db,preview_receipt=new_receipt,previous_preview_key=old["preview_key"],
                                 previous_preview_url="https://media.chicagoshining.com/"+old["preview_key"])
                with closing(sqlite3.connect(db)) as c:
                    event=json.loads(c.execute("SELECT event FROM release_preview_transition").fetchone()[0])
                    self.assertEqual(event["reason"],reason)
                    self.assertFalse(event["deletion_authority"])

    def test_preview_transition_never_backfills_or_accepts_unrelated_owner(self):
        with tempfile.TemporaryDirectory() as root:
            db=Path(root)/"spool.db"
            new,candidate,receipt=self._preview_transition_fixture("job-new")
            stage_enrollment(candidate,db,preview_receipt=receipt,previous_preview_key="studio/previews/item4/jobs/job-old.mp4",
                             previous_preview_url="https://media.chicagoshining.com/studio/previews/item4/jobs/job-old.mp4")
            stage_enrollment(candidate,db,preview_receipt=receipt,previous_preview_key="studio/previews/output/jobs/job-old.mp4",
                             previous_preview_url="https://media.chicagoshining.com/studio/previews/output/jobs/job-old.mp4")
            with closing(sqlite3.connect(db)) as c:
                self.assertEqual(c.execute("SELECT count(*) FROM release_preview_transition").fetchone()[0],0)
