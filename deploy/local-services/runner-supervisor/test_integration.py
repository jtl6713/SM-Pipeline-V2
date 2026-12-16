import hashlib
import io
from email.message import Message
import urllib.error
import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import MagicMock, patch

from control_server import decode_command
from journal import Journal
from lifecycle import Lifecycle, Refused, PreStopDeferred
from owned_job import DrainBecameBusy
from windows_runner import WindowsRunner, MAINT
from source_identity import blob, matches, safe_file, verify
from test_lifecycle import Fake, SECRET, SOURCE
from windows_runner import (drain_idle, health_matches, health_observation, request,
                            LOCAL, PUBLIC, PUBLIC_HEALTH_CLIENT, SCOPES, AUTHORITY, NoRedirect)

class IntegrationFixtures(unittest.TestCase):
    def test_durable_intent_and_clean_boot(self):
        with tempfile.TemporaryDirectory() as temp:
            journal = Journal(Path(temp) / "intent.json")
            with self.assertRaises(FileNotFoundError):
                journal.load()
            journal.save(SOURCE, False)
            fake = Fake()
            first = Lifecycle(fake, SECRET, journal=journal)
            first.boot()
            self.assertEqual(journal.load(), {"schema": 1, "source": SOURCE, "pending": False})
            token = first.command(SECRET, "begin")["token"]
            self.assertTrue(journal.load()["pending"])
            first.command(SECRET, "stop", token=token)
            # Supervisor crash while deployed files could be partially copied.
            second = Lifecycle(fake, SECRET, journal=journal)
            self.assertEqual(second.state, "uncertain")
            with self.assertRaises(Refused):
                second.boot()
            with self.assertRaises(Refused):
                second.command(SECRET, "begin")
            self.assertEqual(fake.launches, 1)
            # Only an independently reconciled clean state permits boot.
            journal.save(SOURCE, False)
            third = Lifecycle(fake, SECRET, journal=journal)
            third.boot()
            self.assertEqual(fake.launches, 2)
            # A live orphan is never adopted or replaced even with a clean journal.
            fourth = Lifecycle(fake, SECRET, journal=journal)
            self.assertEqual(fourth.state, "uncertain")

    def test_reject_malformed_rpc(self):
        self.assertEqual(decode_command(b'{"operation":"status"}'), {"operation":"status"})
        self.assertEqual(decode_command(b'{"operation":"reconcile-startup"}'), {"operation":"reconcile-startup"})
        self.assertEqual(decode_command(json.dumps({"operation":"start","source":SOURCE,"token":"a"*64}).encode())["source"], SOURCE)
        for bad in (b'{"operation":"start","pid":42}', b'{"operation":"status","operation":"begin"}',
                    b'{"operation":"status","command":"powershell"}', b'{"operation":"stop","token":123}',
                    b'{"operation":"restart","token":"x","source":"main"}',
                    b'{"operation":"reconcile-startup","pid":42}',
                    b'{"operation":"reconcile-startup","token":"x"}',
                    b'{"operation":"reconcile-startup","source":"main"}', b'[]'):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                decode_command(bad)

    def test_drain_and_authority_are_strict(self):
        idle = {"ok": True, "enabled": True, "smv1_maintenance_active": True,
                "active_jobs": 0, "active_resource_slots": dict.fromkeys(SCOPES, 0)}
        self.assertTrue(drain_idle(idle))
        self.assertFalse(drain_idle(dict(idle, active_jobs=1)))
        self.assertEqual(set(SCOPES), {"worker_heavy", "smv1_drain", "photo_group",
                         "transfer", "ratio", "supabase_read", "supabase_write",
                         "library_image_upload", "library_image_classify"})
        for scope in SCOPES:
            with self.subTest(scope=scope):
                self.assertFalse(drain_idle(dict(idle, active_resource_slots=dict(idle["active_resource_slots"], **{scope: 1}))))
                missing = dict(idle["active_resource_slots"])
                del missing[scope]
                with self.assertRaises(RuntimeError):
                    drain_idle(dict(idle, active_resource_slots=missing))
        self.assertFalse(drain_idle(dict(idle, active_resource_slots=dict(idle["active_resource_slots"], future_scope=1))))
        for bad in (dict(idle, active_jobs=False), dict(idle, active_resource_slots={}),
                    dict(idle, smv1_maintenance_active=False)):
            with self.assertRaises(RuntimeError):
                drain_idle(bad)
        h = dict.fromkeys(AUTHORITY, "supabase")
        h.update(ok=True, version="v", supabase_pipeline_writes=True, workload_governor_enabled=True,
                 recovery_read_only=False, recovery_producer_only_enabled=False,
                 studio_concurrent_render_trial=True, studio_concurrent_render_claim_protocol=1)
        self.assertTrue(health_matches(h, "v"))
        self.assertFalse(health_matches(dict(h, studio_write_source="airtable"), "v"))
        self.assertFalse(health_matches(dict(h, studio_concurrent_render_claim_protocol=True), "v"))
        self.assertFalse(health_matches(h, "wrong"))


    def test_supervisor_final_drain_busy_retries_only_pretermination(self):
        idle = {"ok":True,"enabled":True,"smv1_maintenance_active":True,
                "active_jobs":0,"active_resource_slots":dict.fromkeys(SCOPES,0)}
        for scenario in ("transient","timeout","ambiguous","invalid","expired"):
            with self.subTest(scenario=scenario):
                runner = object.__new__(WindowsRunner)
                runner.job = MagicMock()
                runner.job.owns_listener.return_value = True
                runner.observe_listener = MagicMock(return_value=123)
                runner._secret = MagicMock(return_value="fixture")
                runner.maintenance = None
                runner.maintenance_started = None
                clock = [0]
                events = []
                samples = [0]
                def sleep(seconds):
                    clock[0] += seconds
                def req(base, path, secret=None, body=None):
                    if path == MAINT:
                        events.append(body["action"])
                        return {"ok":True}
                    samples[0] += 1
                    if scenario == "expired" and samples[0] == 2:
                        clock[0] = 481
                    if samples[0] % 2 == 0:
                        if scenario == "invalid":
                            return dict(idle,active_jobs=None)
                        if scenario == "timeout" or (scenario == "transient" and samples[0]==2):
                            return dict(idle,active_jobs=1)
                    return idle
                stops = []
                def stop(observe, verify):
                    if verify() is False:
                        raise DrainBecameBusy("busy")
                    if scenario=="ambiguous":
                        raise RuntimeError("termination unverified")
                    stops.append(observe())
                runner.job.stop_drained.side_effect = stop
                with patch("windows_runner.request",side_effect=req), patch("windows_runner.time.monotonic",side_effect=lambda:clock[0]), patch("windows_runner.time.sleep",side_effect=sleep):
                    if scenario == "transient":
                        self.assertTrue(runner.stop_drained())
                        self.assertEqual(stops,[123])
                        self.assertEqual(runner.job.stop_drained.call_count,2)
                    elif scenario in ("timeout","expired"):
                        with self.assertRaises(PreStopDeferred):
                            runner.stop_drained()
                        self.assertFalse(stops)
                        self.assertGreaterEqual(clock[0],480)
                    else:
                        with self.assertRaises(RuntimeError) as caught:
                            runner.stop_drained()
                        self.assertNotIsInstance(caught.exception,PreStopDeferred)
                        self.assertEqual(runner.job.stop_drained.call_count,1)
                        self.assertFalse(stops)
                self.assertEqual(events,["begin"])
                self.assertIsNotNone(runner.maintenance)

    def test_public_health_transport_and_sanitized_error(self):
        opener = MagicMock()
        response = opener.open.return_value.__enter__.return_value
        response.status = 200
        response.read.return_value = b'{"ok":true}'
        with patch("windows_runner.urllib.request.build_opener", return_value=opener) as build:
            self.assertEqual(request(PUBLIC, "/health"), {"ok": True})
            outgoing = opener.open.call_args.args[0]
            self.assertEqual(outgoing.full_url, PUBLIC + "/health")
            self.assertEqual(outgoing.get_header("User-agent"), PUBLIC_HEALTH_CLIENT)
            self.assertIsNone(outgoing.get_header("X-pipeline-secret"))
            self.assertIsNone(outgoing.get_header("Cf-access-client-secret"))
            self.assertEqual(build.call_args.args[0].proxies, {})
            self.assertIsInstance(build.call_args.args[1], NoRedirect)
            self.assertIsNone(build.call_args.args[1].redirect_request())
            for path, secret, body in (("/admin", None, None), ("/health", "sensitive", None), ("/health", None, {})):
                with self.assertRaises(RuntimeError):
                    request(PUBLIC, path, secret, body)
            request(LOCAL, "/health")
            self.assertIsNone(opener.open.call_args.args[0].get_header("User-agent"))
        hdr = Message()
        hdr["cf-ray"] = "a68b582d1dd5112f-ORD"
        error = urllib.error.HTTPError(PUBLIC + "/health", 403, "do-not-log", hdr,
                                      io.BytesIO(b'{"error_code":1010,"secret":"do-not-log"}'))
        with patch("windows_runner.request", side_effect=error):
            self.assertEqual(health_observation(PUBLIC, "v"),
                             {"result": "http_error", "status": 403,
                              "cf_ray": "a68b582d1dd5112f-ORD",
                              "classification": "cloudflare_browser_signature_banned"})

    def test_reconcile_only_retained_same_instance_startup(self):
        class OwnedFake(Fake):
            owned = True
            receipt = True
            session = 0
            def running_observation(self): return self.live and self.owned
            def verify_receipt(self, source): return self.receipt and source == SOURCE
            def evidence(self): return {"session": self.session}
        with tempfile.TemporaryDirectory() as temp:
            journal = Journal(Path(temp) / "intent.json")
            journal.save(SOURCE, False)
            fake = OwnedFake()
            fake.healthy = False
            control = Lifecycle(fake, SECRET, journal=journal)
            with self.assertRaises(Refused):
                control.boot()
            self.assertEqual(control.state, "uncertain")
            self.assertEqual(control.command(SECRET, "status")["last_failure"]["stage"], "verify-running")
            self.assertTrue(journal.load()["pending"])
            self.assertEqual(fake.launches, 1)
            with self.assertRaises(Refused):
                control.command("wrong", "reconcile-startup")
            with self.assertRaises(Refused):
                control.command(SECRET, "begin")
            with self.assertRaises(Refused):
                control.command(SECRET, "reconcile-startup")
            fake.healthy = True
            fresh = Lifecycle(fake, SECRET, journal=journal)
            with self.assertRaises(Refused):
                fresh.command(SECRET, "reconcile-startup")
            fake.owned = False
            with self.assertRaises(Refused):
                control.command(SECRET, "reconcile-startup")
            fake.owned = True
            fake.receipt = False
            with self.assertRaises(Refused):
                control.command(SECRET, "reconcile-startup")
            fake.receipt = True
            fake.session = 1
            with self.assertRaises(Refused):
                control.command(SECRET, "reconcile-startup")
            self.assertTrue(journal.load()["pending"])
            fake.session = 0
            journal.save("2" * 40, True)
            with self.assertRaises(Refused):
                control.command(SECRET, "reconcile-startup")
            journal.save(SOURCE, True)
            self.assertEqual(control.command(SECRET, "reconcile-startup")["state"], "running")
            self.assertEqual(journal.load(), {"schema": 1, "source": SOURCE, "pending": False})
            self.assertEqual(fake.launches, 1)
            self.assertTrue(fake.live)
            with self.assertRaises(Refused):
                control.command(SECRET, "reconcile-startup")
            token = control.command(SECRET, "begin")["token"]
            with self.assertRaises(Refused):
                control.command(SECRET, "reconcile-startup")
            self.assertTrue(journal.load()["pending"])
            control.command(SECRET, "finish", token=token)

    def test_exact_original_activation_recovery_is_one_time(self):
        with patch.dict("os.environ", {"ProgramData": tempfile.gettempdir()}):
            from supervisor import initial_activation_permit, ORIGINAL_RUNNER, ORIGINAL_SUPERVISOR
        digest = "d" * 64
        marker = {
            "schema": 1, "supervisor_commit": "2" * 40,
            "initial_runner_commit": ORIGINAL_RUNNER, "inventory_digest": digest,
            "initial_activation_recovery": {
                "prior_supervisor": ORIGINAL_SUPERVISOR, "source": ORIGINAL_RUNNER,
                "nonce": "3" * 32, "expires_utc": int(time.time()) + 300,
            }
        }
        class RecoveryFake(Fake):
            receipt = True
            def verify_source(self, source): return self.valid and source == ORIGINAL_RUNNER
            def verify_receipt(self, source): return self.receipt and self.verify_source(source)
            def verify_activation_recovery(self, source, requested_digest):
                return self.verify_receipt(source) and requested_digest == digest
            def running_observation(self): return self.live and not self.foreign
            def evidence(self): return {"session": 0}

        with tempfile.TemporaryDirectory() as temp:
            journal = Journal(Path(temp) / "intent.json")
            journal.save(ORIGINAL_RUNNER, True)
            fake = RecoveryFake()
            control = Lifecycle(fake, SECRET, journal=journal)
            permit = initial_activation_permit(marker, temp)
            self.assertFalse(permit[0])
            self.assertEqual(control.state, "uncertain")
            with self.assertRaises(Refused):
                control.boot()
            with self.assertRaises(Refused):
                control.command(SECRET, "recover-initial-activation")
            with self.assertRaises(Refused):
                control.recover_initial_activation(ORIGINAL_RUNNER, "e"*64, permit[3])
            fake.receipt = False
            with self.assertRaises(Refused):
                control.recover_initial_activation(*permit[1:])
            fake.receipt = True
            fake.foreign = True
            with self.assertRaises(Refused):
                control.recover_initial_activation(*permit[1:])
            fake.foreign = False
            journal.save("4"*40, True)
            with self.assertRaises(Refused):
                control.recover_initial_activation(*permit[1:])
            journal.save(ORIGINAL_RUNNER, True)
            self.assertEqual(fake.launches, 0)
            self.assertFalse(initial_activation_permit(marker, temp)[0])
            status = control.recover_initial_activation(*permit[1:])
            self.assertEqual(status["state"], "running")
            self.assertFalse(journal.load()["pending"])
            self.assertEqual(fake.launches, 1)
            self.assertTrue(initial_activation_permit(marker, temp)[0])
            with self.assertRaises(FileExistsError):
                permit[3]()
            # Subsequent interrupted deployment is not original activation.
            journal.save(ORIGINAL_RUNNER, True)
            fake.live = False
            fresh = Lifecycle(fake, SECRET, journal=journal)
            with self.assertRaises(Refused):
                fresh.boot()
            with self.assertRaises(FileExistsError):
                fresh.recover_initial_activation(*permit[1:])
            self.assertEqual(fake.launches, 1)

        with tempfile.TemporaryDirectory() as temp:
            journal = Journal(Path(temp) / "intent.json")
            journal.save(ORIGINAL_RUNNER, True)
            fake = RecoveryFake()
            fake.healthy = False
            control = Lifecycle(fake, SECRET, journal=journal)
            permit = initial_activation_permit(marker, temp)
            with self.assertRaises(Refused):
                control.recover_initial_activation(*permit[1:])
            self.assertTrue(initial_activation_permit(marker, temp)[0])
            self.assertTrue(journal.load()["pending"])
            self.assertEqual(fake.launches, 1)
            fake.healthy = True
            self.assertEqual(control.command(SECRET, "reconcile-startup")["state"], "running")
            self.assertEqual(fake.launches, 1)

        with tempfile.TemporaryDirectory() as temp:
            for bad in ({"source": "4"*40}, {"prior_supervisor": "4"*40},
                        {"nonce": "../not-a-permit"}, {"expires_utc": True}):
                changed = dict(marker, initial_activation_recovery=dict(marker["initial_activation_recovery"], **bad))
                with self.assertRaises(ValueError):
                    initial_activation_permit(changed, temp)
            expired = dict(marker, initial_activation_recovery=dict(marker["initial_activation_recovery"], expires_utc=int(time.time())-1))
            with self.assertRaises(ValueError):
                initial_activation_permit(expired, temp)[3]()
            self.assertFalse((Path(temp) / "initial-activation-recovery.used").exists())

    def test_source_identity_and_generated_manifest(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "qualification_runtime").mkdir()
            blobs = {"app.py": b"pass\n", "config.py": b'PIPELINE_RUNNER_CODE_VERSION = "v"\n',
                     "qualification_runtime/issue3159-predue-evidence.py": b"pass\n",
                     "qualification_runtime/issue3096-historical-qualify.py": b"pass\n"}
            for name, data in blobs.items():
                (root / name).write_bytes(data.replace(b"\n", b"\r\n"))
            generated = root / "qualification_runtime/source-manifest.json"
            record = {"schema_version":1, "source_commit":SOURCE, "qualification_enabled":False,
                      "local_catchup_enabled":False,
                      "sha256":{Path(k).name:hashlib.sha256((root/k).read_bytes()).hexdigest()
                                for k in blobs if k.startswith("qualification_runtime/")}}
            generated.write_text(json.dumps(record), encoding="utf-8")
            expected = {k:blob(v) for k,v in blobs.items()}
            with patch("source_identity.inventory", return_value=expected), patch("source_identity.marker", return_value=False):
                self.assertEqual(verify(root, root, SOURCE)["version"], "v")
                generated.write_text(json.dumps(dict(record, local_catchup_enabled=True)), encoding="utf-8")
                with self.assertRaises(ValueError):
                    verify(root, root, SOURCE)
                generated.write_text(json.dumps(record), encoding="utf-8")
                (root/"app.py").write_bytes(b"changed")
                with self.assertRaises(ValueError):
                    verify(root, root, SOURCE)
            self.assertFalse(matches("x.bin", b"a\r\n", blob(b"a\n")))
            with self.assertRaises(ValueError):
                safe_file(root, "../outside")
            with self.assertRaises(ValueError):
                safe_file(root, "C:/outside")

if __name__ == "__main__":
    unittest.main()
