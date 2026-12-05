"""Issue 3498: read-only Windows inventory. No cleanup or provider writes."""
import json
import hashlib
import os
import re
import tempfile
import sys
import stat
import subprocess
import time
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlparse

import requests
from dotenv import dotenv_values

ROOT = Path.cwd() / "Services"
MAX_ENTRIES = 250_000
SECONDS_PER_ROOT = 20
NOW = time.time()

def emit(kind, value):
    print("ARTIFACT3498_" + kind + "=" + json.dumps(value, separators=(",", ":")), flush=True)

def local_health(port):
    try:
        r = requests.get(f"http://127.0.0.1:{port}/health", timeout=8, allow_redirects=False)
        d = r.json() if r.ok else {}
        return {"http": r.status_code, "ok": d.get("ok") is True,
                "inline": d.get("supports_inline_frames") is True,
                "private_only": d.get("private_only") is True,
                "expected_private_commit": d.get("deployment_commit") == "695627e66c84472c9af2010d0f27a717f9ab69cf",
                "ffmpeg": d.get("ffmpeg") is True,
                "ffprobe": d.get("ffprobe") is True,
                "private_ledger": d.get("supports_private_scratch_ledger") is True,
                "renderer_fence": (d.get("cleanup") or {}).get("artifactLifecycleV1") is True,
                "renderer_admission_fence": isinstance(d.get("admissionFence"),dict) and d["admissionFence"].get("version")==1,
                "renderer_admission_closed": (d.get("admissionFence") or {}).get("admissionClosed") is True,
                "renderer_accepted_operations": (d.get("admissionFence") or {}).get("activeAcceptedOperations"),
                "rendering": d.get("remotionInFlightJobs"),
                "preparing": d.get("remotionPreparingJobs"),
                "queued": d.get("remotionQueuedRenders")}
    except Exception:
        return {"ok": False, "http": None}

def supervisor_status():
    # Query only the named task. Never expose principal, arguments or paths.
    command=r"""$ErrorActionPreference='Stop';$t=Get-ScheduledTask -TaskName 'SMV2-Private-Frame-3372' -TaskPath '\';$i=Get-ScheduledTaskInfo -TaskName 'SMV2-Private-Frame-3372' -TaskPath '\';@{state=[string]$t.State;startup_trigger=[bool](@($t.Triggers | Where-Object {$_.CimClass.CimClassName -eq 'MSFT_TaskBootTrigger'}).Count);limited=[bool]($t.Principal.RunLevel -eq 'Limited');passwordless=[bool]($t.Principal.LogonType -eq 'S4U');last_result=$i.LastTaskResult}|ConvertTo-Json -Compress"""
    try:
        p=subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-Command",command],capture_output=True,text=True,timeout=15,check=True)
        d=json.loads(p.stdout)
        if d.get("state") not in ("Running","Ready","Disabled","Queued","Unknown"):return {"verified":False}
        return {"verified":True,"state":d["state"],"startup_trigger":d.get("startup_trigger") is True,
                "limited":d.get("limited") is True,"passwordless":d.get("passwordless") is True,
                "last_result":d.get("last_result") if type(d.get("last_result")) is int else None,
                "reboot_tested":False}
    except Exception:return {"verified":False,"reason":"task_query_unavailable"}

def is_link(s):
    return stat.S_ISLNK(s.st_mode) or bool(getattr(s, "st_file_attributes", 0) & 0x400)

def census(label, root):
    out = {"root": label, "status": "complete", "files": 0, "bytes": 0,
           "errors": 0, "reparse_skipped": 0, "by_age": {}, "by_type": {},
           "eligibility": "unverified_retained"}
    if not root.exists():
        out["status"] = "missing_or_unavailable"
        return out
    # Never traverse a symlink/junction, including a parent of the scoped root.
    for parent in (root, *root.parents):
        try:
            if is_link(parent.lstat()):
                out["status"] = "reparse_root_retained"
                return out
        except OSError:
            out["status"] = "unavailable"
            return out
    deadline = time.monotonic() + SECONDS_PER_ROOT
    pending = [root]
    entries = 0
    by_age, by_type = defaultdict(lambda: [0,0]), defaultdict(lambda: [0,0])
    while pending and out["status"] == "complete":
        directory = pending.pop()
        try:
            with os.scandir(directory) as children:
                for child in children:
                    entries += 1
                    if entries > MAX_ENTRIES or time.monotonic() >= deadline:
                        out["status"] = "bounded_partial"
                        break
                    try:
                        s = child.stat(follow_symlinks=False)
                        if is_link(s):
                            out["reparse_skipped"] += 1
                            continue
                        if stat.S_ISDIR(s.st_mode):
                            pending.append(Path(child.path))
                        elif stat.S_ISREG(s.st_mode):
                            out["files"] += 1
                            out["bytes"] += s.st_size
                            age = max(0, (NOW - s.st_mtime) / 86400)
                            age_key = "under_2d" if age < 2 else "2_to_7d" if age < 7 else "7_to_30d" if age < 30 else "30d_plus"
                            ext = Path(child.name).suffix.lower()
                            typ = ext if ext in {".jpg",".jpeg",".png",".mp4",".mov",".json",".wav",".mp3",".sqlite3",".bin",".webp"} else "other"
                            for bucket in (by_age[age_key], by_type[typ]):
                                bucket[0] += 1
                                bucket[1] += s.st_size
                    except OSError:
                        out["errors"] += 1
        except OSError:
            out["errors"] += 1
    if out["errors"] or out["reparse_skipped"]:
        if out["status"] == "complete":
            out["status"] = "partial_unverified"
    out["by_age"] = dict(by_age)
    out["by_type"] = dict(by_type)
    return out

CACHE_NAME=re.compile(r"^(?:puppeteer_dev_chrome_profile-[A-Za-z0-9]+|remotion-webpack-bundle-[A-Za-z0-9]+|remotion-v\d+\.\d+\.\d+-assets[A-Za-z0-9]+)$")

def temp_cache_inventory(root):
    # Scope matches the renderer helper exactly; inventory only. No age-only
    # deletion, no path disclosure, no reading media contents.
    out={"status":"complete","root_scope":"ops_process_temp_not_renderer_runtime_verified","directories":0,
         "files":0,"bytes":0,"errors":0,"reparse_skipped":0,"by_age":{},"deletion_authority":False}
    try:
        if any(is_link(p.lstat()) for p in (root,*root.parents)):
            out["status"]="reparse_root_retained";return out
        deadline=time.monotonic()+60
        by_age=defaultdict(lambda:[0,0,0])
        seen=0
        with os.scandir(root) as entries:
            for entry in entries:
                seen+=1
                if seen>MAX_ENTRIES or time.monotonic()>=deadline:
                    out["status"]="bounded_partial";break
                if not CACHE_NAME.fullmatch(entry.name):continue
                st=entry.stat(follow_symlinks=False)
                if is_link(st):
                    out["reparse_skipped"]+=1;continue
                if not stat.S_ISDIR(st.st_mode):continue
                row=census("remotion_temp_cache",Path(entry.path))
                out["directories"]+=1;out["files"]+=row["files"];out["bytes"]+=row["bytes"]
                out["errors"]+=row["errors"];out["reparse_skipped"]+=row["reparse_skipped"]
                if row["status"]!="complete":out["status"]="partial_unverified"
                age=max(0,(NOW-st.st_mtime)/86400)
                bucket=by_age["under_2d" if age<2 else "2_to_7d" if age<7 else "7_to_30d" if age<30 else "30d_plus"]
                bucket[0]+=1;bucket[1]+=row["files"];bucket[2]+=row["bytes"]
        out["by_age"]=dict(by_age)
    except OSError:
        out["errors"]+=1;out["status"]="partial_unverified"
    if out["errors"] or out["reparse_skipped"]:
        if out["status"]=="complete":out["status"]="partial_unverified"
    return out

def self_test():
    with tempfile.TemporaryDirectory() as d:
        root=Path(d)
        cache=root/"remotion-webpack-bundle-ABC123";cache.mkdir()
        (cache/"fixture.bin").write_bytes(b"test")
        other=root/"not-a-render-cache";other.mkdir()
        (other/"fixture.bin").write_bytes(b"protected")
        report=temp_cache_inventory(root)
        assert report["directories"]==1 and report["files"]==1 and report["bytes"]==4
        assert not report["deletion_authority"]
        assert (cache/"fixture.bin").exists() and (other/"fixture.bin").exists()
    print("local cache inventory fixtures passed")

def main():
    runner = ROOT / "pipeline-runner" / "service"
    frames = ROOT / "Frame_Extractor"
    render = ROOT / "Remotion_Renderer"
    if not (runner / ".env").is_file():
        raise RuntimeError("runner_env_missing")
    env = dotenv_values(runner / ".env")
    correct_project = str(env.get("SUPABASE_URL") or "").rstrip("/") == "https://vkwvscgisqsbuwagdvtb.supabase.co"
    emit("CONFIG", {"canonical_project_verified": correct_project,
                    "r2_worker_configured": bool(env.get("R2_UPLOAD_WORKER_URL")),
                    "r2_direct_inventory_credentials_configured": bool(env.get("R2_ACCESS_KEY_ID") and env.get("R2_SECRET_ACCESS_KEY")),
                    "onedrive_configured": any("ONEDRIVE" in k.upper() and bool(v) for k,v in env.items())})
    if not correct_project:
        raise RuntimeError("wrong_project")
    # Local health only; never call a cleanup endpoint or submit a render.
    emit("SUPERVISOR",supervisor_status())
    # Do not expose or hash credentials in logs. .env presence is not proof
    # a running Node process inherited a value; report that gap explicitly.
    render_env=dotenv_values(render / ".env") if (render / ".env").is_file() else {}
    runner_token=str(env.get("REMOTION_CLEANUP_TOKEN") or "").strip()
    renderer_token=str(render_env.get("REMOTION_CLEANUP_TOKEN") or "").strip()
    emit("REMOTION_RELEASE_READINESS",{
        "runner_config_token_present":len(runner_token)>=32,
        "renderer_env_token_present":len(renderer_token)>=32,
        "config_tokens_match":len(runner_token)>=32 and len(renderer_token)>=32 and runner_token==renderer_token,
        "renderer_runtime_token_verified":False,
        "admission_token_env_present":len(str(render_env.get("REMOTION_ADMISSION_TOKEN") or "").strip())>=32,
        "release_receipt_root_present":(render / "artifact-release-receipts-v1").is_dir(),
        "deletion_authority":False})
    private = local_health(3372)
    emit("HEALTH", {"frame": local_health(3334), "private_frame": private, "remotion": local_health(3333), "runner": local_health(3350)})
    # Compare installed routing source against the exact audited Git blob.
    # A matching file is not proof that the running process loaded it.
    route_source = runner / "a3" / "frames.py"
    source_match = False
    try:
        raw = route_source.read_bytes().replace(b"\r\n", b"\n")
        blob = hashlib.sha1(b"blob " + str(len(raw)).encode("ascii") + b"\0" + raw, usedforsecurity=False).hexdigest()
        source_match = blob == "24fbf59522aa680b89d6d675eb24301238400a6a"
    except OSError:
        pass
    emit("A3_ROUTE", {"installed_audited_source": source_match,
                      "private_capability_verified": all(private.get(k) is True for k in ("ok","private_only","expected_private_commit","inline","private_ledger","ffmpeg","ffprobe")),
                      "runner_env_explicitly_disabled": env.get("FRAME_EXTRACTOR_PRIVATE_ENABLED") not in (None,"1"),
                      "running_route_verified": False,
                      "requires_canonical_receipt_readback": True})
    private_root = ROOT / "Frame_Extractor_Private"
    fe = dotenv_values(frames / ".env") if (frames / ".env").is_file() else {}
    def scoped(base, configured, default):
        p = Path(configured or default)
        return p if p.is_absolute() else base / p
    work = scoped(frames, fe.get("WORK_DIR"), "work")
    public = scoped(frames, fe.get("FRAME_DIR"), "public/frames")
    targets = (
        ("frame_public", public),
        ("private_frame_public", private_root / "public_frames"),
        ("private_frame_work", private_root / "work"),
        ("private_frame_copies", private_root / "extractor-private-scratch-v1" / "copies"),
        ("frame_work", work),
        ("frame_private_ledger", work.parent / "extractor-private-scratch-v1"),
        ("render_out", render / "out"),
        ("render_props", render / "render-props"),
        ("render_job_assets", render / "job-assets"),
        ("render_legacy_public_assets", render / "public" / "render-assets"),
        ("render_release_receipts", render / "artifact-release-receipts-v1"),
        ("compressor_work", ROOT / "Video_Compressor" / "work"),
        ("compressor_output", ROOT / "Video_Compressor" / "compressed"),
        ("timing_work", ROOT / "timing-engine" / "service" / "work"),
    )
    seen = set()
    for label, path in targets:
        # Protect against unexpected configuration; do not enumerate arbitrary
        # paths from environment values outside known service runtime trees.
        normal = os.path.normcase(os.path.abspath(path))
        known = os.path.normcase(os.path.abspath(ROOT))
        if os.path.commonpath([normal, known]) != known or normal == known:
            emit("ROOT", {"root": label, "status": "out_of_scope", "eligibility":"unverified_retained"})
            continue
        if normal in seen:
            emit("ROOT", {"root": label, "status": "duplicate_root", "eligibility":"unverified_retained"})
            continue
        seen.add(normal)
        emit("ROOT", census(label, path))
    emit("REMOTION_TEMP_CACHE",temp_cache_inventory(Path(tempfile.gettempdir())))
    emit("PASS", {"read_only": True, "roots_requested": len(targets), "canonical_project_verified": True})

if __name__ == "__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        else:main()
    except Exception as exc:
        emit("ERROR", {"category": type(exc).__name__})
        raise SystemExit(1)
