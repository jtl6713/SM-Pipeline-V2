import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from control_server import decode_command
from journal import Journal
from lifecycle import Lifecycle, Refused
from source_identity import blob, matches, safe_file, verify
from test_lifecycle import Fake, SECRET, SOURCE
from windows_runner import drain_idle, health_matches, SCOPES, AUTHORITY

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
        self.assertEqual(decode_command(json.dumps({"operation":"start","source":SOURCE,"token":"a"*64}).encode())["source"], SOURCE)
        for bad in (b'{"operation":"start","pid":42}', b'{"operation":"status","operation":"begin"}',
                    b'{"operation":"status","command":"powershell"}', b'{"operation":"stop","token":123}',
                    b'{"operation":"restart","token":"x","source":"main"}', b'[]'):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                decode_command(bad)

    def test_drain_and_authority_are_strict(self):
        idle = {"ok": True, "enabled": True, "smv1_maintenance_active": True,
                "active_jobs": 0, "active_resource_slots": dict.fromkeys(SCOPES, 0)}
        self.assertTrue(drain_idle(idle))
        self.assertFalse(drain_idle(dict(idle, active_jobs=1)))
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
