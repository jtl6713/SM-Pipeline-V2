"""Non-production Windows ownership fixtures. No real service or port is used."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest

from owned_job import OwnedJob, PreTerminationBusy

class OwnershipTests(unittest.TestCase):
    def test_descendant_ownership_and_refused_stop(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            marker = root / "child.pid"
            # Mimic the Windows venv redirector: launcher stays alive while
            # its separate descendant owns the service.
            code = ("import subprocess,sys,pathlib;"
                    "p=subprocess.Popen([sys.executable,'-c','import time;time.sleep(120)']);"
                    "pathlib.Path(sys.argv[1]).write_text(str(p.pid));p.wait()")
            job = OwnedJob([sys.executable, "-c", code, str(marker)], root,
                           dict(os.environ), root / "test.log")
            unrelated = subprocess.Popen([sys.executable, "-c", "import time;time.sleep(120)"])
            try:
                deadline = time.monotonic() + 15
                while not marker.exists() and time.monotonic() < deadline:
                    time.sleep(.05)
                self.assertTrue(marker.exists())
                pid = int(marker.read_text())
                self.assertNotEqual(pid, job.root_pid)
                with self.assertRaises(RuntimeError):
                    job.bind_listener(unrelated.pid)
                job.bind_listener(pid)
                self.assertTrue(job.owns_listener(pid))
                self.assertFalse(job.owns_listener(unrelated.pid))
                with self.assertRaises(PreTerminationBusy):
                    job.stop_drained(lambda: pid, lambda: False)
                self.assertTrue(job.owns_listener(pid))
                with self.assertRaises(RuntimeError) as invalid:
                    job.stop_drained(lambda: pid, lambda: None)
                self.assertNotIsInstance(invalid.exception, PreTerminationBusy)
                self.assertTrue(job.owns_listener(pid))
                with self.assertRaises(RuntimeError):
                    job.stop_drained(lambda: unrelated.pid, lambda: True)
                self.assertTrue(job.owns_listener(pid))
                # Synthetic observer returns the bound PID only while live.
                job.stop_drained(lambda: pid if job.owns_listener(pid) else None, lambda: True)
                self.assertFalse(job.owns_listener(pid))
                self.assertIsNone(unrelated.poll())
            finally:
                # Fixture cleanup only, not production lifecycle behavior.
                from owned_job import terminate_job
                terminate_job(job.job, 1)
                job.close()
                unrelated.kill()
                unrelated.wait(timeout=10)

if __name__ == "__main__":
    unittest.main()
