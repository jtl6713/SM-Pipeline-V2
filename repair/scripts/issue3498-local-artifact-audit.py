"""Issue 3498: read-only Windows inventory. No cleanup or provider writes."""
import json
import os
import stat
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
                "private_ledger": d.get("supports_private_scratch_ledger") is True,
                "renderer_fence": (d.get("cleanup") or {}).get("artifactLifecycleV1") is True,
                "rendering": d.get("remotionInFlightJobs"),
                "preparing": d.get("remotionPreparingJobs"),
                "queued": d.get("remotionQueuedRenders")}
    except Exception:
        return {"ok": False, "http": None}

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
    emit("HEALTH", {"frame": local_health(3334), "remotion": local_health(3333), "runner": local_health(3350)})
    fe = dotenv_values(frames / ".env") if (frames / ".env").is_file() else {}
    def scoped(base, configured, default):
        p = Path(configured or default)
        return p if p.is_absolute() else base / p
    work = scoped(frames, fe.get("WORK_DIR"), "work")
    public = scoped(frames, fe.get("FRAME_DIR"), "public/frames")
    targets = (
        ("frame_public", public),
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
    emit("PASS", {"read_only": True, "roots_requested": len(targets), "canonical_project_verified": True})

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        emit("ERROR", {"category": type(exc).__name__})
        raise SystemExit(1)
