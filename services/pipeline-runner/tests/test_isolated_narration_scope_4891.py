import hashlib
import tempfile
import unittest
from pathlib import Path
from render.isolated_narration_scope_4891 import SOURCE_FILES,source_identity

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

if __name__=="__main__":
    unittest.main()
