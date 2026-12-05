"""Run the exact existing private extractor launcher under a persistent task.
No changes to legacy service, no process termination, no media operations.
"""
import hashlib
import importlib.util
from pathlib import Path
import re
import sys
import time

COMMIT="695627e66c84472c9af2010d0f27a717f9ab69cf"

def main():
    root=Path(__file__).resolve().parent
    if root.name!="Frame_Extractor_Private" or root.parent.name!="Services":
        raise RuntimeError("unexpected_root")
    launcher=root/"start-private-frame.py"
    digest=sys.argv[1]
    if not re.fullmatch(r"[a-f0-9]{64}",digest) or hashlib.sha256(launcher.read_bytes()).hexdigest()!=digest:
        raise RuntimeError("unverified_launcher")
    spec=importlib.util.spec_from_file_location("verified_frame_launcher",launcher)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    while True:
        try:
            manifest=module.check_manifest(root)
            if manifest["commit"]!=COMMIT or manifest["files"][module.LAUNCHER]!=digest:
                raise RuntimeError("unexpected_manifest")
            module.start(root)
        except Exception:
            # Unknown port owner, bad manifest, unavailable interpreter etc:
            # never terminate anything, and back off before trying again.
            pass
        time.sleep(60)

if __name__=="__main__":
    main()
