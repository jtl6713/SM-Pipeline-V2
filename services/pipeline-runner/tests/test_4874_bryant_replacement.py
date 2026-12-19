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
        events=[];m=module(events);m._drive_bytes=lambda *a:photo(720,900);m._rpc=lambda *a:events.append("rpc")
        with self.assertRaises(ValueError):m.run("reserve")
        self.assertNotIn("rpc",events)
    def test_reserve_proof_derived_and_single_call(self):
        events=[];m=module(events);data=photo(720,900);m.SHA=m.hashlib.sha256(data).hexdigest()
        m._drive_bytes=lambda drive,ident:events.append(ident) or data
        m._rpc=lambda client,phase,proof:events.append((phase,proof)) or {"applied":True}
        self.assertEqual(m.run("reserve"),{"applied":True})
        self.assertEqual(events[-1][0],"reserve");self.assertEqual(events[-1][1]["old_sha256"],m.SHA)
        self.assertEqual(events.count(m.SOURCE),1);self.assertEqual(events.count(m.OLD),1)
    def test_crop_rejects_nonpending_and_unknown_identity(self):
        events=[];m=module(events);m._rpc=lambda *a:{"alias":m.ALIAS,"transfer_id":m.KEY,"status":"Ready"}
        with self.assertRaises(ValueError):m.run("crop")
        m._rpc=lambda *a:{"alias":"wrong","transfer_id":m.KEY,"status":"Pending"}
        with self.assertRaises(ValueError):m.run("crop")
    def test_decode_rejects_truncated_and_wrong_format(self):
        m=module([])
        with self.assertRaises(Exception):m._image(photo(1080,1350)[:-100])
        b=io.BytesIO();Image.new("RGB",(1080,1350)).save(b,"PNG")
        with self.assertRaises(ValueError):m._image(b.getvalue())

if __name__=="__main__":unittest.main()
