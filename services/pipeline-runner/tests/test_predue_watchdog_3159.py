import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from studio_produce import predue_watchdog as w

class TestLocalWatchdog(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)/"Services"/"pipeline-runner"/"service"
        d=self.root/w.PACKAGE;d.mkdir(parents=True)
        hashes={}
        for name in (w.CORE,w.AUDIT):
            (d/name).write_bytes(b"fixture")
            hashes[name]=hashlib.sha256(b"fixture").hexdigest()
        self.commit="a"*40
        self.manifest={"schema_version":1,"source_commit":self.commit,"qualification_enabled":True,"sha256":hashes}
        (d/w.MANIFEST).write_text(json.dumps(self.manifest))
        (self.root/".smv2-deployment.json").write_text(json.dumps({"service":"pipeline-runner","deployed_commit":self.commit,"managed_files":[w.PACKAGE+chr(92)+n for n in (w.CORE,w.AUDIT,w.MANIFEST)]}))
    def test_exact_source_and_safe_arguments(self):
        def process(args,**kw):
            self.assertIn("--catch-up",args)
            self.assertIn("--durable-heartbeat",args)
            self.assertEqual(kw["cwd"],self.root.parents[2])
            self.assertEqual(kw["timeout"],900)
            run=args[args.index("--run")+1]
            self.assertRegex(run,r"^9[0-9]{19}$")
            evidence={"workflow_run":run,"source_commit":self.commit,"publication_authorized":False,
                      "provider_writes":0,"schedule_writes":0,"output_writes":0,
                      "qualification_writes":0,"selected":0,"outcomes":[]}
            return SimpleNamespace(returncode=0,stdout="ISSUE3159_PREDUE_EVIDENCE="+json.dumps(evidence))
        self.assertEqual(w.run_once(self.root,process=process,clock_ns=lambda:100)["status"],"complete")
    def test_ambiguous_or_failed_never_replayed(self):
        calls=[]
        def process(*a,**kw):
            calls.append(a)
            return SimpleNamespace(returncode=1,stdout="private")
        result=w.run_once(self.root,process=process)
        self.assertEqual(result["status"],"execution_failed_no_replay")
        self.assertEqual(len(calls),1)
        self.assertNotIn("private",str(result))
    def test_fresh_or_uncertain_predecessor_skip(self):
        for reason in ("fresh","running","unconfirmed_requires_reconciliation","stalled_requires_reconciliation"):
            def process(*a,**kw):
                return SimpleNamespace(returncode=0,stdout="ISSUE3159_LOCAL_CATCHUP="+json.dumps({"status":"not_admitted","reason":reason}))
            self.assertEqual(w.run_once(self.root,process=process),{"status":"not_admitted","reason":reason})
    def test_tamper_and_stale_manifest_fail_closed(self):
        (self.root/w.PACKAGE/w.CORE).write_bytes(b"tampered")
        with self.assertRaisesRegex(ValueError,"hash_mismatch"):
            w.run_once(self.root,process=lambda *a,**kw:self.fail("child started"))
        (self.root/w.PACKAGE/w.CORE).write_bytes(b"fixture")
        self.manifest["source_commit"]="b"*40
        (self.root/w.PACKAGE/w.MANIFEST).write_text(json.dumps(self.manifest))
        with self.assertRaisesRegex(ValueError,"deployment_unverified"):
            w.run_once(self.root,process=lambda *a,**kw:self.fail("child started"))
    def test_unactivated_package_never_starts(self):
        self.manifest["qualification_enabled"]=False
        (self.root/w.PACKAGE/w.MANIFEST).write_text(json.dumps(self.manifest))
        with self.assertRaisesRegex(ValueError,"deployment_unverified"):
            w.run_once(self.root,process=lambda *a,**kw:self.fail("child started"))

    def test_protected_release_opt_in_and_host_kill_switch(self):
        env={"SUPABASE_URL":w.PROJECT}
        def requested():
            return w.activation_requested(self.root,environ=env,platform="nt")
        self.assertFalse(requested())  # old packages remain off
        self.manifest["local_catchup_enabled"]=True
        marker=self.root/w.PACKAGE/w.MANIFEST
        marker.write_text(json.dumps(self.manifest))
        self.assertTrue(requested())
        self.assertFalse(w.activation_requested(self.root,environ=env,platform="posix"))
        env[w.FLAG]="false"
        self.assertFalse(requested())
        env[w.FLAG]="invalid"
        self.assertFalse(requested())
        env.pop(w.FLAG)
        self.manifest["qualification_enabled"]=False
        marker.write_text(json.dumps(self.manifest))
        self.assertFalse(requested())
        self.manifest["qualification_enabled"]=True
        self.manifest["local_catchup_enabled"]="true"
        marker.write_text(json.dumps(self.manifest))
        self.assertFalse(requested())
        marker.write_bytes(b"x"*16385)
        self.assertFalse(requested())
        marker.write_text("{broken")
        self.assertFalse(requested())
        env[w.FLAG]="true"  # preserve the explicit existing host opt-in
        self.assertTrue(requested())
        env["SUPABASE_URL"]="https://wrong.invalid"
        self.assertFalse(requested())

    def test_release_opt_in_does_not_bypass_deployed_source_fence(self):
        self.manifest["local_catchup_enabled"]=True
        (self.root/w.PACKAGE/w.MANIFEST).write_text(json.dumps(self.manifest))
        (self.root/w.PACKAGE/w.CORE).write_bytes(b"tampered")
        self.assertTrue(w.activation_requested(self.root,environ={"SUPABASE_URL":w.PROJECT},platform="nt"))
        with self.assertRaisesRegex(ValueError,"hash_mismatch"):
            w.run_once(self.root,process=lambda *a,**kw:self.fail("child started"))
