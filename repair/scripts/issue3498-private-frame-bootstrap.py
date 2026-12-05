"""Stage a new loopback-only Frame Extractor without touching legacy service.
Exact source hash manifest, no existing process stops or live asset access.
The copied launcher supports idempotent startup by the existing companion.
"""
import base64
import hashlib
import http.server
import json
import os
from pathlib import Path
import re
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

import requests

PORT = 3372
OLD = "http://127.0.0.1:3334"
NEW = f"http://127.0.0.1:{PORT}"
REQUIRED = {"app.py", "private_scratch.py", "scratch_ttl.py", "image_metadata.py"}
LAUNCHER = "start-private-frame.py"
MANIFEST = ".smv2-private-frame.json"

def emit(kind, row):
    print("FRAMEBOOT3498_"+kind+"="+json.dumps(row,separators=(",",":")),flush=True)

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def safe_path(path):
    for p in (path,*path.parents):
        s=p.lstat()
        if stat.S_ISLNK(s.st_mode) or getattr(s,"st_file_attributes",0)&0x400:
            raise RuntimeError("unexpected_reparse_point")

def session():
    s=requests.Session()
    s.trust_env=False
    return s

def read_health(url):
    with session() as s:
        try:
            r=s.get(url+"/health",timeout=3,allow_redirects=False)
            return r.json() if r.status_code==200 else {}
        except (requests.RequestException,ValueError):
            return {}

def ready(h, commit):
    return (h.get("ok") is True and h.get("service")=="chicagoshining-local-frame-extractor"
            and h.get("private_only") is True and h.get("deployment_commit")==commit
            and h.get("supports_inline_frames") is True and h.get("supports_private_scratch_ledger") is True
            and h.get("ffmpeg") is True and h.get("ffprobe") is True)

def check_manifest(root):
    safe_path(root)
    path=root/MANIFEST
    safe_path(path)
    m=json.loads(path.read_text(encoding="utf-8"))
    if not re.fullmatch(r"[a-f0-9]{40}",m.get("commit","")) or set(m.get("files",{}))!=REQUIRED|{LAUNCHER}:
        raise RuntimeError("manifest_unverified")
    for name,digest in m["files"].items():
        p=root/name
        safe_path(p)
        if not p.is_file() or sha(p)!=digest:
            raise RuntimeError("installed_source_hash_mismatch")
    return m

def start(root):
    m=check_manifest(root)
    h=read_health(NEW)
    if ready(h,m["commit"]):
        return m
    # Never kill an incumbent, even if the health endpoint is unavailable.
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
        probe.bind(("127.0.0.1",PORT))
    python=root.parent/"Frame_Extractor"/".venv"/"Scripts"/"python.exe"
    safe_path(python)
    if not python.is_file():
        raise RuntimeError("existing_python_unavailable")
    env=dict(os.environ)
    for key in ("PYTHONPATH","PYTHONHOME","FLASK_DEBUG","FLASK_ENV"):
        env.pop(key,None)
    env.update({"PORT":str(PORT),"FRAME_EXTRACTOR_PRIVATE_ONLY":"1",
                "FRAME_EXTRACTOR_DEPLOYMENT_COMMIT":m["commit"],
                "WORK_DIR":str(root/"work"),"FRAME_DIR":str(root/"public_frames"),
                "PUBLIC_BASE_URL":"","PYTHONDONTWRITEBYTECODE":"1",
                "FRAME_EXTRACTOR_FAILED_RETENTION_HOURS":"48",
                "NO_PROXY":"127.0.0.1,localhost"})
    # New process only; don't reuse or alter the legacy interpreter's environment.
    with (root/"private-listener.log").open("ab") as log:
        child=subprocess.Popen([str(python),"-B",str(root/"app.py")],cwd=root,env=env,
            stdin=subprocess.DEVNULL,stdout=log,stderr=log,close_fds=True,
            creationflags=subprocess.DETACHED_PROCESS|subprocess.CREATE_NEW_PROCESS_GROUP)
    deadline=time.monotonic()+25
    while time.monotonic()<deadline:
        if child.poll() is not None:
            raise RuntimeError("private_listener_exited")
        if ready(read_health(NEW),m["commit"]):
            return m
        time.sleep(.5)
    raise RuntimeError("private_listener_unconfirmed_no_restart")

def fixture(root):
    # Dedicated new listener has no A3 traffic until separate routing change.
    with tempfile.TemporaryDirectory(prefix="3498-loopback-fixture-") as tmp:
        directory=Path(tmp)
        source=directory/"fixture.mp4"
        subprocess.run(["ffmpeg","-hide_banner","-loglevel","error","-f","lavfi","-i",
                        "testsrc2=size=320x240:rate=12","-t","3","-c:v","mpeg4","-y",str(source)],
                       check=True,capture_output=True,timeout=20)
        before=sha(source)
        class Handler(http.server.SimpleHTTPRequestHandler):
            def __init__(self,*args,**kw): super().__init__(*args,directory=str(directory),**kw)
            def log_message(self,*_): pass
        server=http.server.ThreadingHTTPServer(("127.0.0.1",0),Handler)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            url=f"http://127.0.0.1:{server.server_port}/fixture.mp4"
            with session() as s:
                report=s.get(NEW+"/cleanup/report",timeout=10).json()["private_scratch"]["counts"]
                response=s.post(NEW+"/extract",json={"download_url":url,"record_id":"3498-fixture",
                    "inline_frames":True,"frame_selection_mode":"hybrid","frame_count":5,"slot_count":8},
                    timeout=45,allow_redirects=False)
                data=response.json()
                if response.status_code!=200 or data.get("ok") is not True or data.get("frame_delivery")!="inline":
                    raise RuntimeError("private_http_extract_unverified")
                assert len(data["unique_frames"])==5 and len(data["frames"])==8
                for frame in data["unique_frames"]:
                    assert frame.startswith("data:image/jpeg;base64,")
                    raw=base64.b64decode(frame.split(",",1)[1],validate=True)
                    assert raw.startswith(b"\xff\xd8") and raw.endswith(b"\xff\xd9")
                after=s.get(NEW+"/cleanup/report",timeout=10).json()["private_scratch"]["counts"]
                assert after.get("deleted",0)==report.get("deleted",0)+1
                assert not list((root/"public_frames").iterdir()) and not list((root/"work").iterdir())
                assert not list((root/"extractor-private-scratch-v1"/"copies").iterdir())
                assert s.post(NEW+"/extract",json={"download_url":url},timeout=5).status_code==400
                assert s.get(NEW+"/frames/fixture.jpg",timeout=5).status_code==404
                assert sha(source)==before
        finally:
            server.shutdown()
            server.server_close()

def bootstrap(encoded):
    m=json.loads(base64.b64decode(encoded,validate=True))
    commit=m["commit"]
    assert re.fullmatch(r"[a-f0-9]{40}",commit) and set(m["files"])==REQUIRED
    services=Path.cwd()/"Services"
    safe_path(services)
    root=services/"Frame_Extractor_Private"
    old=read_health(OLD)
    if old.get("ok") is not True:
        raise RuntimeError("legacy_baseline_unverified")
    if root.exists():
        installed=check_manifest(root)
        if installed["commit"]!=commit or any(installed["files"].get(n)!=v for n,v in m["files"].items()):
            raise RuntimeError("existing_install_preserved_upgrade_requires_separate_gate")
    else:
        stage=Path(tempfile.mkdtemp(prefix="3498-private-stage-",dir=services))
        # Stage only approved source and the exact workflow-verified launcher.
        for name,expected in m["files"].items():
            assert re.fullmatch(r"[a-f0-9]{64}",expected)
            url=f"https://raw.githubusercontent.com/jtl6713/SM-Pipeline-V2/{commit}/services/frame-extractor/{name}"
            with urllib.request.urlopen(url,timeout=30) as response:
                data=response.read(1_000_001)
            assert len(data)<=1_000_000 and hashlib.sha256(data).hexdigest()==expected
            (stage/name).write_bytes(data)
        launcher=Path(__file__).read_bytes()
        (stage/LAUNCHER).write_bytes(launcher)
        m["files"][LAUNCHER]=hashlib.sha256(launcher).hexdigest()
        (stage/MANIFEST).write_text(json.dumps(m,sort_keys=True),encoding="utf-8")
        check_manifest(stage)
        # Windows rename fails if target exists. No replace, no historical delete.
        stage.rename(root)
    deployed=start(root)
    fixture(root)
    assert ready(read_health(NEW),deployed["commit"]) and read_health(OLD).get("ok") is True
    emit("PASS",{"commit":commit,"private_port":PORT,"loopback_only":True,
                 "legacy_health_preserved":True,"samples":5,"slots":8,
                 "public_frames_created":0,"working_copies_remaining":0,
                 "synthetic_receipt_increment":1,"original_unchanged":True,
                 "production_routing_changed":False,"existing_services_stopped":0,
                 "historical_files_deleted":0})

if __name__=="__main__":
    try:
        if sys.argv[1]=="--start-only":
            root=Path(__file__).resolve().parent
            if root.name!="Frame_Extractor_Private" or root.parent.name!="Services":
                raise RuntimeError("unexpected_runtime")
            m=start(root)
            emit("READY",{"commit":m["commit"],"private_port":PORT})
        else:
            bootstrap(sys.argv[1])
    except Exception as exc:
        emit("ERROR",{"category":type(exc).__name__})
        raise SystemExit(1)
