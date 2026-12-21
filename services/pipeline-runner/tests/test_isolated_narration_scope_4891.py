import hashlib
import inspect
import tempfile
import unittest
from pathlib import Path
from render.isolated_narration_scope_4891 import SOURCE_FILES,source_identity,OUTPUTS,GROUPS,exact_request,fixed_id
from render.isolated_narration_render_4891 import governed_exact_render

class SourceIdentityTest(unittest.TestCase):
    def test_git_checkout_lf_and_windows_crlf_are_identical(self):
        with tempfile.TemporaryDirectory() as working:
            root=Path(working)
            lf=root/"lf"; windows=root/"crlf"
            expected=hashlib.sha256()
            for index,name in enumerate(SOURCE_FILES):
                # Literal backslash escapes inside Python source must remain
                # unchanged. Only actual line-ending bytes normalize.
                raw=(f"file={index}\n").encode()+b'escaped = "\\r\\n"\n'
                expected.update(name.encode()+bytes([0])+raw+bytes([0]))
                for folder,body in ((lf,raw),(windows,raw.replace(b"\n",b"\r\n"))):
                    dest=folder/name
                    dest.parent.mkdir(parents=True,exist_ok=True)
                    dest.write_bytes(body)
            self.assertEqual(source_identity(lf),expected.hexdigest())
            self.assertEqual(source_identity(windows),expected.hexdigest())
            victim=windows/SOURCE_FILES[0]
            victim.write_bytes(victim.read_bytes()+b"changed=1\r\n")
            self.assertNotEqual(source_identity(windows),expected.hexdigest())
            victim.unlink()
            self.assertIsNone(source_identity(windows))

class IndividualOperationContractTest(unittest.TestCase):
    def test_every_individual_operation_binds_real_adapter_signature(self):
        # The production Flask route splats this exact scope into the adapter.
        # Binding its real signature fails before any provider/database call.
        for op,phase in (("launch_output","launch"),("harvest_output","harvest")):
            for number,row in OUTPUTS.items():
                with self.subTest(operation=op,output=number):
                    operation,scope=exact_request({"operation":op,"target":int(number)})
                    expected={"record_id":row["record_id"],"revision":fixed_id("revision",number),
                              "claim_id":fixed_id("audio",row["group"])}
                    self.assertEqual(operation,op)
                    self.assertEqual(scope,expected)
                    inspect.signature(governed_exact_render).bind(client=object(),settings={},**scope,phase=phase)
                    # The individual launch/harvest must reuse the exact staged
                    # revision and cohort claim; no new provider identity.
                    _,group=exact_request({"operation":"audio_launch_group","target":row["group"]})
                    member=next(m for m in group["members"] if m["record_id"]==row["record_id"])
                    self.assertEqual(member["revision_id"],scope["revision"])
                    self.assertEqual(group["claim_id"],scope["claim_id"])
            for rejected in (12917,13157,13158,"13192",True):
                with self.assertRaises(ValueError):
                    exact_request({"operation":op,"target":rejected})

if __name__=="__main__":
    unittest.main()
