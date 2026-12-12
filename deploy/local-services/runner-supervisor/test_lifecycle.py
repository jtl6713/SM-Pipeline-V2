import unittest
from lifecycle import Lifecycle, Refused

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

if __name__ == "__main__":
    unittest.main()
