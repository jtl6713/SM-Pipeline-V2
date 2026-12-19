import importlib.util
from pathlib import Path
import unittest
s=importlib.util.spec_from_file_location("phase",Path(__file__).with_name("issue4874-protected-bryant-phase.py"))
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class Contract(unittest.TestCase):
    def receipt(self,phase,**kwargs):
        return dict(phase=phase,alias=m.ALIAS,transfer_id=m.KEY,revision=m.REVISION,outputs=list(m.OUTPUTS),**kwargs)
    def test_committed(self):
        self.assertEqual(m.validate("rebind",{"ok":True,"result":{"receipt":self.receipt("rebind",applied=True),"readback":self.receipt("committed",eligible=False)}}),"committed")
    def test_inspection(self):
        for p in ("unreserved","reserved_pending","ready_uncommitted"):
            self.assertEqual(m.validate("inspect",{"ok":True,"result":self.receipt(p,eligible=True)}),p)
    def test_no_false_success(self):
        for v in ({"processed":False,"queue_record_id":m.ALIAS,"transfer_id":m.KEY,"route":"crop"},self.receipt("rebind",applied=True),{"phase":"unreserved"},{}):
            with self.assertRaises(ValueError):m.validate("crop",{"ok":True,"result":v})
    def test_crossed_routes(self):
        for phase,route in (("crop","preview_pending"),("preview","variant_pending"),("crop",""),("preview","unknown")):
            with self.assertRaises(ValueError):
                m.validate(phase,{"ok":True,"result":{"queue_record_id":m.ALIAS,"transfer_id":m.KEY,"route":route}})
        for phase,route in (("crop","variant_pending"),("preview","preview_pending")):
            self.assertEqual(m.validate(phase,{"ok":True,"result":{"queue_record_id":m.ALIAS,"transfer_id":m.KEY,"route":route}}),"phase_returned_readback_required")
    def test_active_worker_pin(self):
        receipt={"version_id":"exact-version","core_ok":True}
        def live(version,percentage=100):
            return {"success":True,"result":{"deployments":[{"versions":[{"version_id":version,"percentage":percentage}]}]}}
        self.assertEqual(m.verify_active_worker(receipt,live("exact-version")),"exact-version")
        for stale in (live("rollback"),live("exact-version",90),{"success":False}):
            with self.assertRaises(ValueError):m.verify_active_worker(receipt,stale)
    def test_original_resume(self):
        good={"ok":True,"accepted":True,"queued":True,"production_request_record_id":m.REQUEST,
              "job":{"job_id":m.ORIGINAL_JOB},"already_running":False}
        self.assertEqual(m.validate_resume(good),"original_producer_queued")
        self.assertEqual(m.validate_resume({**good,"already_running":True}),"already_admitted")
        for changed in ({"job":{}},{"production_request_record_id":"other"},{"queued":False},
                        {"accepted":False},{"deferred_due_to_database_circuit":True},{"already_running":None}):
            with self.assertRaises(ValueError):m.validate_resume({**good,**changed})
    def test_wrong_identity(self):
        r=self.receipt("reserve",applied=True);r["outputs"]=["other","other"]
        with self.assertRaises(ValueError):m.validate("reserve",{"ok":True,"result":r})
if __name__=="__main__":unittest.main()
