"""Read-only exact initial source and receipt check before supervisor activation."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from source_identity import safe_file, verify

BASE = Path(r"D:\Content Creation\ChicagoShining Pipeline")

def main():
    if len(sys.argv) != 2:
        raise ValueError("exact source required")
    source = sys.argv[1]
    root = BASE / "Services/pipeline-runner/service"
    identity = verify(root, BASE / "Source Control/SM-Pipeline-V2", source)
    receipt = json.loads(safe_file(root, ".smv2-deployment.json").read_text(encoding="utf-8-sig"))
    files = receipt.get("managed_files")
    if (receipt.get("schema_version") != 1 or receipt.get("service") != "pipeline-runner"
            or receipt.get("deployed_commit") != source
            or not isinstance(files, list) or not all(isinstance(p, str) for p in files)
            or sorted(p.replace("\\", "/") for p in files) != identity["managed_files"]):
        raise ValueError("initial source receipt not reconciled")
    print("RUNNER3396_ACTIVATION_SOURCE=" + json.dumps(
        {k: identity[k] for k in ("commit", "version", "digest")}, separators=(",", ":")))

if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit("Initial source/receipt verification failed; no activation")
