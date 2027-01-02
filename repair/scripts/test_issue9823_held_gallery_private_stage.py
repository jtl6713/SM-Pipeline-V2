import importlib.util
import io
from pathlib import Path
import unittest
from PIL import Image

spec=importlib.util.spec_from_file_location("stage",Path(__file__).with_name("issue9823-held-gallery-private-stage.py"))
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class Safety(unittest.TestCase):
    def test_private_bundle_reproducible_and_exact_geometry(self):
        plan={"sources":[{"action":"replace" if i in {1,2,7} else "retain",
                          "airtable_record_id":str(i),"google_drive_file_id":str(i)} for i in range(1,9)]}
        sources=[]
        for i in range(1,9):
            b=io.BytesIO();Image.new("RGB",(387,516) if i==3 else (800,1000),(i*25,180,10)).save(b,format="JPEG");sources.append(b.getvalue())
        logo=Image.new("RGBA",(1024,1536),(255,255,255,140))
        bundle, receipt=m.make_bundle(plan,sources,logo,"a"*64)
        self.assertEqual(len(receipt["assets"]),8)
        self.assertEqual([a["order"] for a in receipt["assets"] if a["low_resolution_retained"]],[3])
        with self.assertRaises(m.Blocked):
            m.make_bundle(plan,[sources[2]]+sources[1:],logo,"a"*64)
        self.assertEqual(m.digest(bundle),m.digest(m.make_bundle(plan,sources,logo,"a"*64)[0]))
        m.verify_bundle(bundle,receipt,sources,logo)
        with self.assertRaises(m.Blocked):
            m.verify_bundle(bundle, receipt, list(reversed(sources)), logo)
        receipt["owner_hold_active"]=False
        with self.assertRaises(m.Blocked):
            m.verify_bundle(bundle,receipt,sources,logo)
    def test_non_manifest_denied(self):
        with self.assertRaises(m.Blocked):
            m.verify_plan(b"{}")
    def test_private_owner_permission_rejects_shared(self):
        class Drive:
            def get_file(self,*a,**k):
                return {"ownedByMe":True,"shared":False,"trashed":False}
            def list_file_permissions(self,*a):
                return [{"role":"owner","type":"user"},{"role":"reader","type":"anyone"}]
        with self.assertRaises(m.Blocked):
            m.owner_only(Drive(),"file")
    def test_snapshot_counts_fail_closed(self):
        with self.assertRaises(m.Blocked):
            m.verify_snapshot({},[],[],[])
    def test_geometry_fail_closed(self):
        b=io.BytesIO();Image.new("RGB",(300,300)).save(b,format="JPEG")
        with self.assertRaises(m.Blocked):
            m.verify_jpeg(b.getvalue())
if __name__=="__main__":
    unittest.main()
