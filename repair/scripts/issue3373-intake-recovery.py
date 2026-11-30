"""Owner-authorized bounded A2 recovery for #3373 via the existing local stage API.

No direct DB writes, no credential output, no classification, idea promotion or
publishing. A dry run must see exactly the missing uploaded cohort before a
single normal A2 submission; only exact canonical readback proves completion.
"""
import json
import os
from pathlib import Path
import re
import sys
import time
from collections import Counter

import requests
from dotenv import load_dotenv

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
FOLDER = "1VpjoRDHbwUlQrrEjfEpkGrIz1HFFtNNX"
TARGETS = {
    "Geneva": [
        "1LTM9gkkLRW2ANWzh36urdOIoN2ecz-d7","1d34f11w9l3Nvxj2UBPTNs-MteZJQoBEz",
        "1pQVyrIa3ytzepNylz9EQOOqJd4zZlrzP","10SUnJ6Aos18hbDmTseMNqLqmyuvLhWpb",
        "1seL7Dv7DPPtjmvZN_FeP2bpXHzWunB3U","1WU30uKpF2kaGuBgZLFT9OMtI_b24a5nh",
        "1_laL1GyFt5Db3E_jmOF3oI-nsFhrgguj","1eRJdZ6-QtIX18osWZsdyRoK94ZAo3TV-"],
    "Woodstock": [
        "1uSAuvLyB2e4IOCSR5BEaITnYsEXgKtjP","13wR5P_ulamU6wlpQndHryH_isPbsSQKt",
        "1iY8But_x1F6FF6HYFNi6S7a79samgQLI","1vxhQl-hlPi0n_9RZ3RdBGRpe-A_HEUi8",
        "1y0_FEFLqGI9Yryyp9_qpA-MMdeL0IrZy","1Y5sdzA8DVy37bMef0QkgtXN_GOSwR6wq",
        "1-OWgO5ZGhjkGSJ7P4i0MnX2g26CUHiQl","1zA-dDhTg3Fri9SJnoEM493QRGt8S1y3D"],
    "Long Grove": [
        "1yzsM5Jm_Y6O7jS3AD5zlfz-mP-O1KStC","1y06SBoawM-GvOjmdRqQUOZKrJjM7fUSD",
        "1Lf4-A6CpZEGI5UAJYC_gcZtNyMPIk-de","1ikZJMNDp8mEyHYCCjJNscL0nDPhX4Qab",
        "1RtMW-dLqORk-H_HGLyt-hMrCO10n9362","1nFJzv6N1pjOdQJ6GOPnsuvkwNB1IjIfI",
        "18-vSJDGRA22tIk73uOKffwiQbfn0pF0u","1fRz2x6-NZ02vscGa6WqmpaDnjDiWtHvQ"],
}
EXPECTED = {fid: f"{batch} Illinois {n:02d}" for batch, ids in TARGETS.items()
            for n, fid in enumerate(ids, 1)}
def require(value, code):
    if not value:
        raise RuntimeError(code)

def evidence(kind, data):
    print("INTAKE3373_" + kind + "=" + json.dumps(data), flush=True)

def read_rows():
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    r = requests.get(PROJECT + "/rest/v1/media_assets",
        headers={"apikey":key,"Authorization":"Bearer "+key},
        params={"google_drive_file_id":"in.("+",".join(EXPECTED)+")",
                "select":"google_drive_file_id,asset_name,media_class,asset_role,asset_status,active,do_not_use,metadata",
                "limit":"100"}, timeout=25, allow_redirects=False)
    require(r.status_code == 200, "canonical_read_failed")
    rows = r.json()
    require(isinstance(rows,list), "canonical_shape")
    require(all(x["google_drive_file_id"] in EXPECTED for x in rows), "canonical_scope")
    require(len({x["google_drive_file_id"] for x in rows}) == len(rows), "duplicate_canonical_records")
    return {x["google_drive_file_id"]:x for x in rows}

def summarize(rows):
    return {b: {"registered":sum(f in rows for f in ids),
                "routed":sum(f in rows and rows[f].get("media_class")=="Image" and rows[f].get("asset_role")=="Raw Photo" for f in ids),
                "screening_hold":sum(f in rows and rows[f].get("do_not_use") is True for f in ids),
                "classification":dict(Counter(str((rows[f].get("metadata") or {}).get("Classification_Status") or "unknown") for f in ids if f in rows))}
            for b,ids in TARGETS.items()}

def validate_preview(run, missing):
    routes = run.get("routes")
    require(run.get("dry_run") is True and isinstance(routes,list), "a2_preview_unverified")
    found = {r.get("id") for r in routes}
    require(len(found)==len(routes), "duplicate_drive_listing")
    evidence("PREVIEW", {"visible":len(found),"expected_visible":len(found & set(EXPECTED)),
                        "missing_visible":len(found & missing),"unexpected":len(found-set(EXPECTED)),
                        "duplicate_matches":sum(bool(r.get("existing_media_asset_id")) for r in routes)})
    require(found == missing, "drive_inventory_mismatch")
    for r in routes:
        fid=r["id"]
        require(re.fullmatch(re.escape(EXPECTED[fid])+r"\.(jpg|jpeg|webp|png)",str(r.get("name")),re.I)
                and r.get("route")=="image" and str(r.get("mime") or "").startswith("image/")
                and FOLDER in (r.get("parents") or []) and 0<int(r.get("size") or 0)<100_000_000
                and not r.get("existing_media_asset_id"), "unsafe_intake_route")

def stage(extra):
    r=requests.post("http://127.0.0.1:3350/stages/a2",
        headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},
        json={"extra":extra},timeout=90,allow_redirects=False)
    evidence("STAGE",{"dry_run":bool(extra.get("dry_run")),"http":r.status_code})
    if r.status_code not in (200,202):
        # Enumerated diagnostics only; do not export arbitrary exception text.
        try:
            msg = str(r.json().get("message") or "").lower()
        except (ValueError, AttributeError):
            msg = ""
        category = "other"
        if "supabase list query unsupported or unavailable" in msg:
            category = "supabase_list_query"
        elif "invalid_grant" in msg:
            category = "drive_oauth"
        elif "permission" in msg or "forbidden" in msg:
            category = "permission"
        evidence("STAGE_REJECTION", {"category": category})
        raise RuntimeError("runner_stage_rejected")
    j=r.json()
    require(isinstance(j,dict), "runner_stage_shape")
    run=(j.get("details") or {}).get("run") or {}
    evidence("RECEIPT",{"status":j.get("status") if j.get("status") in ("ok","skipped","deferred","error") else "unknown",
        "draining":run.get("draining") is True,"processed":run.get("processed") is True,
        "files_found":run.get("files_found") is True,
        "file_count":len(run.get("file_ids") or []),
        "intaken":int(run.get("intaken_count") or 0)})
    require(j.get("status")=="ok", "runner_stage_not_ok")
    return run

def log_counts():
    path=Path.cwd()/"Deployment Logs"/"Local Services"/"hidden-pipeline-runner.err.log"
    if not path.is_file(): return {"present":False}
    with path.open("rb") as f:
        f.seek(max(0,path.stat().st_size-2*1024*1024))
        tail=f.read(2*1024*1024).decode("utf-8","replace")
    lines=tail.splitlines()
    return {"present":True,
            "exact_file_errors":sum("A2 intake failed" in l and any(fid in l for fid in EXPECTED) for l in lines),
            "drain_errors":sum("A2 intake drain failed" in l for l in lines),
            "oauth_rejections":sum("invalid_grant" in l.lower() for l in lines),
            "db_errors":sum("Supabase mutation not confirmed" in l or "Supabase update uncommitted" in l for l in lines)}

def main():
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    require(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    require(len(EXPECTED)==24,"cohort_size")
    rows=read_rows()
    evidence("BEFORE",summarize(rows))
    missing=set(EXPECTED)-set(rows)
    if missing:
        # Existing authenticated runner admission is authoritative. Do not bypass
        # its controls by importing the processor or manipulating database rows.
        preview=stage({"dry_run":True,"trigger_a2b":False})
        validate_preview(preview,missing)
        require(set(read_rows())==set(rows),"concurrent_canonical_change")
        run=stage({"drain":True,"wait":False,"trigger_a2b":False,"wait_for_next":False})
        require(run.get("processed") is True and run.get("draining") is True,"drain_not_accepted")
        require(set(run.get("file_ids") or [])==missing,"accepted_inventory_changed")
        for _ in range(60):
            rows=read_rows()
            if len(rows)==24 and all(x.get("media_class")=="Image" and x.get("asset_role")=="Raw Photo" for x in rows.values()):
                break
            time.sleep(5)
    evidence("AFTER",summarize(rows))
    require(len(rows)==24 and all(x.get("media_class")=="Image" and x.get("asset_role")=="Raw Photo" for x in rows.values()),"registration_not_verified")
    evidence("PASS",{"registered":24,"routed":24,"no_duplicates":True})

if __name__=="__main__":
    try:
        main()
    except Exception as e:
        evidence("ERROR",{"category":str(e) if isinstance(e,RuntimeError) and re.fullmatch(r"[a-z_]+",str(e)) else type(e).__name__})
        try: evidence("LOG_COUNTS",log_counts())
        except Exception: pass
        sys.exit(1)
