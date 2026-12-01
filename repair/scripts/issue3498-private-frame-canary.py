"""Synthetic-only host canary for exact merged Frame Extractor code.

No running service restart, real-media read, canonical writes, paid calls or
publishing. Source is fetched at the exact GitHub workflow commit and each
file is verified against a SHA-256 manifest supplied by the workflow.
"""
import base64
import hashlib
import http.server
import importlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import traceback
import urllib.request

def emit(kind, data):
    print("FRAMECANARY3498_" + kind + "=" + json.dumps(data, separators=(",", ":")), flush=True)

def main():
    manifest = json.loads(base64.b64decode(sys.argv[1], validate=True))
    commit = manifest["commit"]
    assert re.fullmatch(r"[a-f0-9]{40}", commit)
    required = {"app.py", "private_scratch.py", "scratch_ttl.py", "image_metadata.py"}
    assert set(manifest["files"]) == required
    runtime = Path.cwd() / "Services" / "Frame_Extractor"
    python = runtime / ".venv" / "Scripts" / "python.exe"
    if not python.is_file():
        raise RuntimeError("frame_runtime_venv_missing")
    with tempfile.TemporaryDirectory(prefix="3498-frame-fixture-") as temp:
        root = Path(temp)
        source = root / "code"
        source.mkdir()
        for name, expected in manifest["files"].items():
            assert re.fullmatch(r"[a-f0-9]{64}", expected)
            url = f"https://raw.githubusercontent.com/jtl6713/SM-Pipeline-V2/{commit}/services/frame-extractor/{name}"
            with urllib.request.urlopen(url, timeout=30) as response:
                data = response.read(1_000_001)
            assert len(data) <= 1_000_000 and hashlib.sha256(data).hexdigest() == expected
            (source / name).write_bytes(data)
        # Re-execute only the synthetic worker using the deployed service's
        # Python dependencies. Work and frame roots are entirely isolated.
        env = dict(os.environ)
        env.update({"PORT": "3334", "WORK_DIR": str(root / "work"), "FRAME_DIR": str(root / "public_frames"),
                    "PUBLIC_BASE_URL": "", "PYTHONPATH": str(source),
                    "FRAME_EXTRACTOR_FAILED_RETENTION_HOURS": "48"})
        result = subprocess.run([str(python), str(Path(__file__).resolve()), "--fixture", str(root)],
                                cwd=root, env=env, capture_output=True, text=True, timeout=100)
        for line in result.stdout.splitlines():
            if line.startswith("FRAMECANARY3498_"):
                print(line, flush=True)
        if result.returncode or "FRAMECANARY3498_PASS=" not in result.stdout:
            raise RuntimeError("fixture_not_verified")
        emit("COMMIT", {"commit": commit, "source_files_verified": len(required)})

def fixture(root):
    root = Path(root).resolve()
    sys.path.insert(0, str(root / 'code'))
    # Local synthetic downloads must never traverse an inherited proxy.
    os.environ['NO_PROXY'] = '127.0.0.1,localhost'
    os.environ['no_proxy'] = '127.0.0.1,localhost'
    original = root / "synthetic.mp4"
    # A deterministic, tiny video is the only original involved in this test.
    subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-f","lavfi","-i",
                    "testsrc2=size=320x240:rate=12","-t","3","-c:v","mpeg4","-y",str(original)],
                   check=True, capture_output=True, timeout=20)
    before = hashlib.sha256(original.read_bytes()).hexdigest()
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(root), **kwargs)
        def log_message(self, *_):
            pass
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        app = importlib.import_module("app")
        client = app.app.test_client()
        health = client.get("/health").get_json()
        assert health["supports_inline_frames"] and health["supports_private_scratch_ledger"]
        url = f"http://127.0.0.1:{server.server_port}/synthetic.mp4"
        data = client.post("/extract", json={"record_id":"synthetic-fixture","download_url":url,
              "inline_frames":True,"frame_selection_mode":"hybrid","frame_count":5,"slot_count":8}).get_json()
        assert data["ok"] is True and data["frame_delivery"] == "inline"
        assert len(data["unique_frames"]) == len(data["frame_timestamps_seconds"]) == 5
        assert len(data["frames"]) == 8
        for frame in data["unique_frames"]:
            prefix = "data:image/jpeg;base64,"
            assert frame.startswith(prefix)
            decoded = base64.b64decode(frame[len(prefix):], validate=True)
            assert decoded.startswith(b"\xff\xd8") and decoded.endswith(b"\xff\xd9")
        assert not list(app.FRAME_DIR.iterdir())
        assert not list(app.WORK_DIR.iterdir())
        report = app._private_scratch().report()
        assert report["counts"] == {"deleted": 1}
        assert not list(app._private_scratch().files.iterdir())
        assert hashlib.sha256(original.read_bytes()).hexdigest() == before
        # Metadata uses the same private ledger; a caller-controlled record ID
        # must never affect filesystem identity.
        from PIL import Image
        photo = root / "synthetic.jpg"
        Image.new("RGB", (16, 16), (25, 50, 75)).save(photo)
        photo_hash = hashlib.sha256(photo.read_bytes()).hexdigest()
        photo_url = f"http://127.0.0.1:{server.server_port}/synthetic.jpg"
        meta = client.post("/image-metadata", json={"download_url":photo_url, "record_id":"../../fixture", "asset_name":"synthetic.jpg"}).get_json()
        assert meta["ok"] and meta["width"] == 16 and meta["height"] == 16
        assert app._private_scratch().report()["counts"] == {"deleted": 2}
        assert not list(app._private_scratch().files.iterdir())
        assert hashlib.sha256(photo.read_bytes()).hexdigest() == photo_hash
        emit("PASS", {"synthetic_only":True,"actual_ffmpeg":True,"samples":5,"slots":8,
                      "public_frames_created":0,"private_working_copies_remaining":0,
                      "original_sha256_unchanged":True,"durable_deleted_receipts":2,"image_metadata_verified":True,
                      "production_assets_touched":0,"paid_calls":0,"publish_actions":0})
    finally:
        server.shutdown()
        server.server_close()

if __name__ == "__main__":
    try:
        if sys.argv[1] == "--fixture":
            fixture(sys.argv[2])
        else:
            main()
    except Exception as exc:
        # Fixed source-only stack locations; never print environment values,
        # request bodies, paths, credentials, or raw exception messages.
        allowed={"issue3498-private-frame-canary.py","app.py","private_scratch.py","serving.py","test.py","wrappers.py","http.py","parse.py","subprocess.py","pathlib.py","socketserver.py","server.py"}
        stack=[{"file":Path(f.filename).name,"line":f.lineno,"function":f.name} for f in traceback.extract_tb(exc.__traceback__) if Path(f.filename).name in allowed]
        emit("ERROR", {"category":type(exc).__name__,"stack":stack[-8:]})
        raise SystemExit(1)
