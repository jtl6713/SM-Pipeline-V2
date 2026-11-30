"""Exact #3373 post-intake classification admission; no ingestion or publishing."""
import os
import sys
import json
from pathlib import Path
import re
import requests
from dotenv import load_dotenv

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
PROFILE = "recT2rbKX3MF7cVFU"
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
EXPECTED = {fid for ids in TARGETS.values() for fid in ids}
HELD = {TARGETS["Geneva"][0], TARGETS["Geneva"][2], TARGETS["Woodstock"][0],
        TARGETS["Woodstock"][5], TARGETS["Long Grove"][6]}

def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def evidence(kind, value):
    print("CLASSIFY3373_" + kind + "=" + json.dumps(value), flush=True)

def read_rows():
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    r = requests.get(PROJECT + "/rest/v1/media_assets",
        headers={"apikey": key, "Authorization": "Bearer " + key},
        params={"google_drive_file_id": "in.(" + ",".join(sorted(EXPECTED)) + ")",
                "select": "airtable_record_id,google_drive_file_id,media_class,asset_role,active,do_not_use,metadata",
                "limit": "100"}, timeout=25, allow_redirects=False)
    require(r.status_code == 200, "canonical_read_failed")
    rows = r.json()
    require(isinstance(rows, list) and len(rows) == 24, "cohort_count")
    result = {x["google_drive_file_id"]: x for x in rows}
    require(set(result) == EXPECTED, "cohort_identity")
    return result

def preflight(rows):
    require(len(EXPECTED) == 24 and len(HELD) == 5, "cohort_definition")
    require(all(x["active"] is True and x["media_class"] == "Image" and
                x["asset_role"] == "Raw Photo" and
                re.fullmatch(r"rec[A-Za-z0-9]+", x["airtable_record_id"])
                for x in rows.values()), "asset_identity")
    require({fid for fid,x in rows.items() if x["do_not_use"] is True} == HELD, "hold_set_changed")
    for fid, x in rows.items():
        meta = x.get("metadata") or {}
        require(meta.get("classification_status") == "Needs Classification", "classification_state_changed")
        require(not meta.get("content_profile_airtable_id"), "profile_state_changed")
        if fid not in HELD:
            require(x["do_not_use"] is False and
                str(meta.get("potential_match_notes") or "").startswith("QA-ASSET-THIRD-PARTY-OVERLAY: CLEAN"),
                "screening_not_clean")
    return [rows[fid]["airtable_record_id"] for fid in sorted(EXPECTED - HELD)]

def main():
    require((BASE / ".env").is_file(), "runner_env_missing")
    load_dotenv(BASE / ".env", override=False)
    require(os.getenv("SUPABASE_URL", "").rstrip("/") == PROJECT, "wrong_project")
    sys.path.insert(0, str(BASE))
    from airtable.client import AirtableClient
    from airtable.constants import MEDIA_ASSETS_TABLE, CONTENT_PROFILES_TABLE
    client = AirtableClient()
    profile = client.get_record(CONTENT_PROFILES_TABLE, PROFILE)
    require(profile.get("id") == PROFILE, "profile_identity")
    rows = read_rows()
    ids = preflight(rows)
    require(len(ids) == 19 and len(set(ids)) == 19, "clean_cohort")
    # The normal Studio classify path stamps Processing before A3 admission;
    # this also excludes these rows from the periodic Needs Classification scan.
    for rid in ids:
        client.update_record(MEDIA_ASSETS_TABLE, rid, {
            "Content_Profile": [PROFILE], "Classification_Status": "Processing"
        }, typecast=True)
    fresh = read_rows()
    for fid,x in fresh.items():
        meta = x.get("metadata") or {}
        if fid in HELD:
            require(x == rows[fid], "held_asset_changed")
        else:
            require(x["do_not_use"] is False and meta.get("content_profile_airtable_id") == PROFILE
                and meta.get("classification_status") == "Processing", "profile_stamp_unconfirmed")
    evidence("PROFILE_STAMP", {"count": 19, "held_unchanged": 5})
    r = requests.post("http://127.0.0.1:3350/stages/a3",
        headers={"X-Pipeline-Secret": os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},
        json={"extra": {"record_ids": ids, "background": True, "trigger_a4": False,
                       "wait_for_next": False, "drain": False}},
        timeout=30, allow_redirects=False)
    require(r.status_code in (200,202), "classification_admission_rejected")
    data = r.json()
    detail = data.get("details") or {}
    require(data.get("status") == "ok" and detail.get("background") is True
        and detail.get("requested_count") == 19, "classification_admission_unconfirmed")
    evidence("PASS", {"admitted": 19, "held_unchanged": 5,
                      "meaning": "admission only; canonical completion must be verified separately"})

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        evidence("ERROR", {"category": str(exc) if isinstance(exc, RuntimeError)
                 and re.fullmatch(r"[a-z_]+", str(exc)) else type(exc).__name__})
        sys.exit(1)
