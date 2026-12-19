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
    def test_wrong_identity(self):
        r=self.receipt("reserve",applied=True);r["outputs"]=["other","other"]
        with self.assertRaises(ValueError):m.validate("reserve",{"ok":True,"result":r})
if __name__=="__main__":unittest.main()
