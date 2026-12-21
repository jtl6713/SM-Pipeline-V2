import unittest
from lifecycle import Lifecycle, Refused, PreStopDeferred
from journal import Journal
from pathlib import Path
import tempfile

SECRET = "a" * 32
SOURCE = "1" * 40

class Fake:
    live = False
    foreign = False
    drained = True
    valid = True
    healthy = True
    launches = 0
    def port_empty(self): return not (self.live or self.foreign)
    def verify_source(self, source): return self.valid and source == SOURCE
    def start_owned(self, source):
        self.launches += 1
        self.live = True
        return True
    def verify_running(self, source): return self.live and self.healthy and self.verify_source(source)
    def stop_drained(self):
        if not self.drained: return False
        self.live = False
        return True
    def child_exited(self): return not self.live

class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.fake = Fake()
        self.now = 0
        self.control = Lifecycle(self.fake, SECRET, lambda: self.now)
    def cmd(self, op, **kw): return self.control.command(SECRET, op, **kw)
    def boot(self):
        token = self.cmd("begin")["token"]
        self.cmd("start", token=token, source=SOURCE)
        self.cmd("finish", token=token)
    def test_auth_and_single_lease(self):
        with self.assertRaises(Refused): self.control.command("invalid", "status")
        token = self.cmd("begin")["token"]
        with self.assertRaises(Refused): self.cmd("begin")
        with self.assertRaises(Refused): self.cmd("start", token="wrong", source=SOURCE)
        with self.assertRaises(Refused): self.cmd("start", token=token, source="bad")
        self.assertEqual(self.fake.launches, 0)
        self.cmd("start", token=token, source=SOURCE)
        self.cmd("finish", token=token)
        self.assertEqual(self.cmd("status")["state"], "running")
    def test_deployment_fences_recovery(self):
        self.boot()
        token = self.cmd("begin")["token"]
        self.cmd("stop", token=token)
        self.assertFalse(self.control.recover())
        self.assertFalse(self.fake.live)
        with self.assertRaises(Refused): self.cmd("finish", token=token)
        self.cmd("start", token=token, source=SOURCE)
        self.cmd("finish", token=token)
        self.assertEqual(self.fake.launches, 2)
    def test_busy_and_foreign_listener_fail_closed(self):
        self.boot()
        token = self.cmd("begin")["token"]
        self.fake.drained = False
        with self.assertRaises(Refused): self.cmd("stop", token=token)
        self.assertTrue(self.fake.live)
        self.assertEqual(self.cmd("status")["state"], "uncertain")
        foreign = Fake()
        foreign.foreign = True
        control = Lifecycle(foreign, SECRET)
        with self.assertRaises(Refused): control.command(SECRET, "begin")
    def test_recovery_budget_and_backoff(self):
        self.boot()
        self.fake.live = False
        self.assertTrue(self.control.recover())
        self.fake.live = False
        self.assertFalse(self.control.recover())
        self.now = 30
        self.assertTrue(self.control.recover())
        self.fake.live = False
        self.now = 90
        self.assertTrue(self.control.recover())
        self.fake.live = False
        self.now = 1000
        self.assertFalse(self.control.recover())
        self.assertEqual(self.fake.launches, 4)
    def test_uncertain_launch_never_retries(self):
        token = self.cmd("begin")["token"]
        self.fake.healthy = False
        with self.assertRaises(Refused): self.cmd("start", token=token, source=SOURCE)
        self.assertFalse(self.control.recover())
        with self.assertRaises(Refused): self.cmd("start", token=token, source=SOURCE)
        self.assertEqual(self.fake.launches, 1)
    def test_restart_and_exact_source(self):
        self.boot()
        token = self.cmd("begin")["token"]
        with self.assertRaises(Refused): self.cmd("restart", token=token, source="2"*40)
        self.cmd("restart", token=token, source=SOURCE)
        self.cmd("finish", token=token)
        self.assertEqual(self.fake.launches, 2)

class RetainedFake(Fake):
    owned = True
    receipt = True
    session = 0
    maintenance = False
    release_ok = True
    release_calls = 0
    stop_calls = 0
    ambiguous = False
    def running_observation(self): return self.live and self.owned
    def evidence(self): return {"session": self.session}
    def verify_receipt(self, source): return self.receipt and source == SOURCE
    def finish_maintenance(self):
        self.release_calls += 1
        if self.release_ok:
            self.maintenance = False
        return self.release_ok
    def stop_drained(self):
        self.stop_calls += 1
        self.maintenance = True
        if self.ambiguous:
            raise RuntimeError("ambiguous termination")
        raise PreStopDeferred("no termination attempted")


class PreStopAbortTests(unittest.TestCase):
    def setup_control(self, directory):
        journal = Journal(Path(directory) / "intent.json")
        journal.save(SOURCE, False)
        fake = RetainedFake()
        control = Lifecycle(fake, SECRET, journal=journal)
        control.boot()
        token = control.command(SECRET, "begin")["token"]
        return control, fake, journal, token

    def test_proven_timeout_aborts_without_restart_or_pending_fence(self):
        with tempfile.TemporaryDirectory() as directory:
            control, fake, journal, token = self.setup_control(directory)
            with self.assertRaises(PreStopDeferred):
                control.command(SECRET, "stop", token=token)
            status = control.command(SECRET, "status")
            self.assertEqual(status["state"], "running")
            self.assertFalse(status["deployment_fenced"])
            self.assertFalse(journal.load()["pending"])
            self.assertEqual(journal.load()["source"], SOURCE)
            self.assertTrue(fake.live)
            self.assertEqual(fake.launches, 1)
            self.assertEqual(fake.stop_calls, 1)
            self.assertEqual(fake.release_calls, 1)
            self.assertFalse(fake.maintenance)
            self.assertEqual(status["last_failure"]["stage"], "pre-stop-deferred-incumbent-restored")
            with self.assertRaises(Refused):
                control.command(SECRET, "stop", token=token)
            self.assertIsNotNone(control.command(SECRET, "begin")["token"])

    def test_ambiguous_termination_never_releases_fence(self):
        with tempfile.TemporaryDirectory() as directory:
            control, fake, journal, token = self.setup_control(directory)
            fake.ambiguous = True
            with self.assertRaises(RuntimeError):
                control.command(SECRET, "stop", token=token)
            self.assertEqual(control.state, "uncertain")
            self.assertIsNotNone(control.lease)
            self.assertTrue(journal.load()["pending"])
            self.assertEqual(fake.release_calls, 0)
            self.assertFalse(control.recover())

    def test_incumbent_proof_refusals_preserve_pending_intent(self):
        for attr, value in (("owned",False),("healthy",False),("receipt",False),
                            ("session",1),("release_ok",False)):
            with self.subTest(attr=attr), tempfile.TemporaryDirectory() as directory:
                control, fake, journal, token = self.setup_control(directory)
                setattr(fake,attr,value)
                with self.assertRaises(Refused):
                    control.command(SECRET, "stop", token=token)
                self.assertEqual(control.state,"uncertain")
                self.assertIsNotNone(control.lease)
                self.assertTrue(journal.load()["pending"])
                self.assertEqual(fake.launches,1)
                self.assertEqual(fake.release_calls, int(attr=="release_ok"))

    def test_changed_journal_is_never_rewritten(self):
        with tempfile.TemporaryDirectory() as directory:
            control, fake, journal, token = self.setup_control(directory)
            journal.save("2"*40,True)
            with self.assertRaises(Refused):
                control.command(SECRET,"stop",token=token)
            self.assertEqual(journal.load()["source"],"2"*40)
            self.assertTrue(journal.load()["pending"])
            self.assertEqual(fake.release_calls,0)
            self.assertIsNotNone(control.lease)


if __name__ == "__main__":
    unittest.main()
