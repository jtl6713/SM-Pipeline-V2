"""Hermetic Runner contract; no live credentials, HTTP, Drive or Supabase."""
import contextlib
import importlib.util
import io
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch
from PIL import Image

def photo(w,h):
    b=io.BytesIO();Image.new("RGB",(w,h),"red").save(b,"JPEG");return b.getvalue()

def module(events, enabled=True):
    gov=types.ModuleType("workload_governor")
    gov.AdmissionDeferred=type("AdmissionDeferred",(RuntimeError,),{})
    gov.enabled=lambda:enabled
    @contextlib.contextmanager
    def exact(**kw):
        events.append(("exact",kw));yield lambda:events.append("owned")
    @contextlib.contextmanager
    def slot(name,**kw):
        events.append((name,kw));yield
    gov.exact_preparation_slot=exact;gov.resource_slot=slot
    def mod(name,**attrs):
        m=types.ModuleType(name);m.__dict__.update(attrs);return m
    stubs={"studio_produce":mod("studio_produce",workload_governor=gov),
           "supabase_pipeline":mod("supabase_pipeline",_rest=lambda *a,**kw:None),
           "airtable.client":mod("airtable.client",AirtableClient=lambda:object()),
           "airtable.constants":mod("airtable.constants",MEDIA_TRANSFER_QUEUE_TABLE="queue"),
           "integrations.google_drive":mod("integrations.google_drive",GoogleDriveClient=lambda:object()),
           "integrations.r2_upload":mod("integrations.r2_upload",R2UploadClient=lambda *a:None),
           "item4.settings":mod("item4.settings",pipeline_settings=lambda *a:None)}
    spec=importlib.util.spec_from_file_location("isolated_bryant",Path(__file__).parents[1]/"item4"/"bryant_replacement_4874.py")
    m=importlib.util.module_from_spec(spec)
    with patch.dict(sys.modules,stubs):spec.loader.exec_module(m)
    return m

class Contract(unittest.TestCase):
    def test_disabled_no_io(self):
        events=[];m=module(events,False)
        with self.assertRaises(m.governor.AdmissionDeferred):m.run("reserve")
        self.assertEqual(events,[])
    def test_inspect_one_rpc_under_both_leases(self):
        events=[];m=module(events);m._rpc=lambda client,phase:events.append(phase) or {"phase":"unreserved"}
        self.assertEqual(m.run("inspect"),{"phase":"unreserved"})
        self.assertEqual(events,[("exact",{"wait_seconds":0}),("smv1_drain",{"limit":1,"wait_seconds":0}),"owned","inspect"])
    def test_reserve_bad_bytes_no_write(self):
        events=[];m=module(events);m._drive_bytes=lambda *a:photo(720,900);m._rpc=lambda client,phase,*a:{"phase":"unreserved","eligible":True} if phase=="inspect" else events.append("rpc")
        with self.assertRaises(ValueError):m.run("reserve")
        self.assertNotIn("rpc",events)
    def test_reserve_proof_derived_and_single_call(self):
        events=[];m=module(events);data=photo(720,900);m.SHA=m.hashlib.sha256(data).hexdigest()
        m._drive_bytes=lambda drive,ident:events.append(ident) or data
        m._rpc=lambda client,phase,proof=None:{"phase":"unreserved","eligible":True} if phase=="inspect" else events.append((phase,proof)) or {"applied":True}
        self.assertEqual(m.run("reserve"),{"applied":True})
        self.assertEqual(events[-1][0],"reserve");self.assertEqual(events[-1][1]["old_sha256"],m.SHA)
        self.assertEqual(events.count(m.SOURCE),1);self.assertEqual(events.count(m.OLD),1)
    def test_crop_rejects_nonpending_and_unknown_identity(self):
        events=[];m=module(events);m._rpc=lambda *a:{"alias":m.ALIAS,"transfer_id":m.KEY,"status":"Ready"}
        with self.assertRaises(ValueError):m.run("crop")
        m._rpc=lambda *a:{"alias":"wrong","transfer_id":m.KEY,"status":"Pending"}
        with self.assertRaises(ValueError):m.run("crop")
    def test_actual_rpc_receipt_identity(self):
        m=module([]);client=types.SimpleNamespace(_settings={})
        valid={"phase":"reserve","applied":True,"alias":m.ALIAS,"transfer_id":m.KEY,
               "revision":m.REVISION,"outputs":list(m.OUTPUT_IDS)}
        for phase in ("reserve","rebind"):
            base=dict(valid,phase=phase)
            m._rest=lambda *a,**k:base
            self.assertEqual(m._rpc(client,phase),base)
            for bad in ({k:v for k,v in base.items() if k not in ("revision","outputs")},
                        dict(base,revision="wrong"),dict(base,outputs=[next(iter(m.OUTPUT_IDS))]),
                        dict(base,outputs=[next(iter(m.OUTPUT_IDS))]*2),dict(base,outputs=["wrong","wrong2"]),
                        dict(base,outputs=[{},{}])):
                m._rest=lambda *a,**k:bad
                with self.assertRaises(RuntimeError):m._rpc(client,phase)
    def test_committed_lost_ack_zero_media_io_or_second_mutation(self):
        events=[];m=module(events)
        state={"phase":"committed","eligible":False,"alias":m.ALIAS,"transfer_id":m.KEY,
               "revision":m.REVISION,"outputs":list(m.OUTPUT_IDS)}
        m.AirtableClient=lambda:types.SimpleNamespace(_settings={})
        m._rest=lambda settings,path,method,body,**kw:events.append(body["p_phase"]) or state
        def forbidden(*a,**kw):raise AssertionError("media I/O after commit")
        m.GoogleDriveClient=m.R2UploadClient=m._drive_bytes=m._preview_bytes=forbidden
        self.assertEqual(m.run("rebind"),state)
        self.assertEqual(events.count("inspect"),1)
        self.assertNotIn("rebind",events)
    def test_legacy_or_conflict_inspection_no_media_io(self):
        events=[];m=module(events)
        m.AirtableClient=lambda:types.SimpleNamespace(_settings={})
        m.GoogleDriveClient=lambda: self.fail("unexpected I/O")
        m._rest=lambda *a,**kw:{"phase":"reserved","alias":m.ALIAS,"transfer_id":m.KEY}
        for phase in ("reserve","crop","preview","rebind"):
            with self.assertRaises(RuntimeError):m.run(phase)
    def test_media_phase_drift_before_rpc_or_register(self):
        events=[];m=module(events); rr=types.SimpleNamespace(register_claim=lambda *a:events.append("claim"))
        pkg=types.ModuleType("item4");pkg.restart_recovery=rr
        m._rpc=lambda *args:events.append("rpc")
        row={"id":m.ALIAS,"fields":{"Transfer_ID":m.KEY,"Production_Request_Record_ID":m.REQUEST,
             "Source_Drive_File_ID":m.SOURCE,"Aspect_Ratio":"4:5","Asset_Kind":"Platform Variant",
             "Transfer_Status":"Ready","Preview_Status":"Pending"}}
        with patch.dict(sys.modules,{"item4":pkg}):
            with self.assertRaises(m.governor.AdmissionDeferred):m.admit_media(object(),row,"crop")
        self.assertEqual(events,[])
    def test_media_admission_receipt(self):
        events=[];m=module(events); rr=types.SimpleNamespace(register_claim=lambda *a:events.append("claim"))
        pkg=types.ModuleType("item4");pkg.restart_recovery=rr
        m._rpc=lambda client,phase,proof:events.append(phase) or {"claim_at":proof["claim_at"]}
        row={"id":m.ALIAS,"fields":{"Transfer_ID":m.KEY,"Production_Request_Record_ID":m.REQUEST,
             "Source_Drive_File_ID":m.SOURCE,"Aspect_Ratio":"4:5","Asset_Kind":"Platform Variant",
             "Transfer_Status":"Pending","Preview_Status":"Pending"}}
        with patch.dict(sys.modules,{"item4":pkg}):m.admit_media(object(),row,"crop")
        self.assertEqual(events,["claim","admit_crop"])
    def test_boot_runtime_identity_denies_drift(self):
        import tempfile,runpy
        source=Path(__file__).parents[1]/"item4"/"bryant_runtime_identity.py"
        identity=runpy.run_path(str(source))
        with tempfile.TemporaryDirectory() as root:
            root=Path(root)
            for name in identity["FILES"]:
                path=root/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(b"fixture")
            boot=identity["fingerprint"](root)
            self.assertTrue(identity["matches"](boot,boot,root))
            self.assertFalse(identity["matches"]("0"*64,boot,root))
            (root/"item4"/"processor.py").write_bytes(b"changed dependency")
            self.assertFalse(identity["matches"](boot,boot,root))
    def test_decode_rejects_truncated_and_wrong_format(self):
        m=module([])
        with self.assertRaises(Exception):m._image(photo(1080,1350)[:-100])
        b=io.BytesIO();Image.new("RGB",(1080,1350)).save(b,"PNG")
        with self.assertRaises(ValueError):m._image(b.getvalue())

if __name__=="__main__":unittest.main()

