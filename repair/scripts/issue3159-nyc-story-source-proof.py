"""Bounded, read-only candidate source verification for 3159 NYC Story repairs."""
import hashlib, json, os, re, sys, tempfile, warnings
from pathlib import Path
import requests
from dotenv import load_dotenv
from PIL import Image

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
LIMIT = 24 * 1024 * 1024
TARGETS = (
    ("museum", "recJq3RjwfjQvwCuK", "1NWgTiLdQZ1wv3hK-AGeQv2S-tgewZnwE", "Guggenheim", "Manhattan"),
    ("gantry", "recsuMTFNjxQt7CzS", "1lcwH0Ote_NK70j6H9S9dniyd3vPH5FPB", "Gantry Plaza State Park", "Queens"),
)
def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def stream_exact_media(response, path, expected_size):
    require(0 < expected_size <= LIMIT, "source_size_budget")
    require(response.status_code == 200, "source_unavailable")
    declared = response.headers.get("Content-Length")
    require(declared is None or (declared.isdecimal() and int(declared) == expected_size), "source_content_length")
    n = 0
    with path.open("wb") as f:
        for chunk in response.iter_content(1024 * 1024):
            n += len(chunk)
            require(n <= expected_size, "source_byte_budget")
            f.write(chunk)
    require(n == expected_size, "source_length_mismatch")

def inspect(path):
    Image.MAX_IMAGE_PIXELS = 25_000_000
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        with Image.open(path) as im:
            require(im.format == "JPEG", "source_not_jpeg")
            im.verify()
        with Image.open(path) as im:
            w, h = im.size
            require(w >= 540 and h >= 960 and abs(w / h - 9 / 16) <= .003, "source_not_vertical")
            im.load()
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    return {"width": w, "height": h, "bytes": path.stat().st_size, "sha256": digest}

def main():
    require((BASE / ".env").is_file(), "env_missing")
    load_dotenv(BASE / ".env", override=False)
    require(os.getenv("SUPABASE_URL", "").rstrip("/") == PROJECT, "wrong_project")
    if not os.getenv("PORT"):
        os.environ["PORT"] = "3350"
    sys.path.insert(0, str(BASE))
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as g
    require(g.enabled() and not g.recovery_read_only_active() and not g.circuit_open(), "governor_unavailable")
    drive = GoogleDriveClient()
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    def read(ident):
        r = requests.get(PROJECT + "/rest/v1/media_assets",
            params={"airtable_record_id": "eq." + ident, "select": "airtable_record_id,asset_name,asset_status,active,do_not_use,mime_type,google_drive_file_id,file_size_bytes,metadata", "limit": 2},
            headers={"apikey": key, "Authorization": "Bearer " + key}, timeout=20, allow_redirects=False)
        require(r.status_code == 200, "canonical_read_failed")
        rows = r.json()
        require(len(rows) == 1 and rows[0]["airtable_record_id"] == ident, "row_identity")
        return rows[0]
    for topic, ident, drive_id, place, district in TARGETS:
        row = read(ident)
        meta = row.get("metadata") or {}
        if isinstance(meta, str):
            meta = json.loads(meta)
        require(row["asset_status"] == "Available" and row["active"] is True and row["do_not_use"] is not True
                and row["mime_type"] == "image/jpeg" and row["google_drive_file_id"] == drive_id
                and meta.get("rights_status") == "Owned" and place in meta.get("location", "")
                and district in meta.get("location", "") and "9x16" in row["asset_name"], "source_authority_changed")
        with tempfile.TemporaryDirectory(prefix="3159-nyc-source-") as tmp:
            path = Path(tmp) / "source.jpg"
            with g.resource_slot("transfer", key="3159-nyc-source-" + topic, limit=1, wait_seconds=5):
                fields = "id,size,mimeType,trashed"
                dm = drive.get_file(drive_id, fields=fields)
                size = int(dm.get("size") or 0)
                require(dm.get("id") == drive_id and dm.get("trashed") is False and dm.get("mimeType") == "image/jpeg"
                        and 0 < size <= LIMIT, "drive_identity")
                if row["file_size_bytes"] is not None:
                    require(int(row["file_size_bytes"]) == size, "canonical_size_mismatch")
                with requests.get("https://www.googleapis.com/drive/v3/files/" + drive_id,
                    params={"alt": "media", "supportsAllDrives": "true"},
                    headers={"Authorization": "Bearer " + drive.access_token()},
                    stream=True, timeout=(5,45), allow_redirects=False) as response:
                    stream_exact_media(response, path, size)
                require(drive.get_file(drive_id, fields=fields) == dm, "drive_metadata_changed")
            evidence = inspect(path)
        require(read(ident) == row, "canonical_changed")
        print("RECOVERY3159_NYC_SOURCE=" + json.dumps({"topic": topic, "asset": ident, **evidence,
            "canonical_unchanged": True, "output_writes": 0, "provider_writes": 0}, separators=(",", ":")), flush=True)
    print("RECOVERY3159_NYC_SOURCE_PROOF=PASS", flush=True)

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("RECOVERY3159_NYC_SOURCE_ERROR=" + (str(exc) if isinstance(exc, RuntimeError) and re.fullmatch(r"[a-z_]+", str(exc)) else type(exc).__name__), flush=True)
        sys.exit(1)
