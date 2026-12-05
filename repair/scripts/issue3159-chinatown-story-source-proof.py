"""Bounded, read-only candidate source verification for 3159 Chicago Chinatown Story repairs."""
import hashlib, json, os, re, sys, tempfile, warnings
from pathlib import Path
import requests
from dotenv import load_dotenv
from PIL import Image

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
LIMIT = 24 * 1024 * 1024
TARGETS = (
    ("chinatown-square", "recp6BZfz6GvH34tY", "1rryXX3YrzhbaYDNr1E0tIm5pG3oF_los", "Chinatown", "Chicago", "recd4RMBO2byiMHiE", "1gm70rB4i2qDO4ex1vOyWnpaHL3pRxN7x", "Chinatown Square 1", 44450, "ITEM4-VARIANT-fill-crop-v2-recssDt9kkBJCzQo1-b0d1eab318f0498f82-9x16"),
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

def verify_variant_size(row, original, expected_size, original_id, original_drive, original_name, transfer_id):
    meta = row.get("metadata") or {}
    if isinstance(meta, str):
        meta = json.loads(meta)
    require(row.get("file_size_bytes") == original.get("file_size_bytes") == expected_size
            and original.get("airtable_record_id") == original_id
            and original.get("google_drive_file_id") == original_drive
            and original.get("asset_name") == original_name
            and row.get("google_drive_file_id") != original_drive
            and meta.get("studio_transfer_id") == transfer_id, "variant_size_provenance_changed")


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
    for topic, ident, drive_id, place, district, original_id, original_drive, original_name, original_size, transfer_id in TARGETS:
        row = read(ident)
        original = read(original_id)
        verify_variant_size(row, original, original_size, original_id, original_drive, original_name, transfer_id)
        meta = row.get("metadata") or {}
        if isinstance(meta, str):
            meta = json.loads(meta)
        require(row["asset_status"] == "Available" and row["active"] is True and row["do_not_use"] is not True
                and row["mime_type"] == "image/jpeg" and row["google_drive_file_id"] == drive_id
                and meta.get("rights_status") == "Owned" and place in meta.get("location", "")
                and district in meta.get("location", "") and row["asset_name"]=="Chinatown-Square-1__9x16__fill-crop-v2.jpg"
                and meta.get("content_profile_airtable_id")=="recT2rbKX3MF7cVFU"
                and "restaurant signs" in meta.get("visible_subjects","") and "Chinatown Square" in meta.get("visible_subjects","")
                and original["asset_status"]=="Available" and original["active"] is True and original["do_not_use"] is not True
                and original["metadata"].get("content_profile_airtable_id")=="recT2rbKX3MF7cVFU"
                and original["metadata"].get("rights_status")=="Owned", "source_authority_changed")
        with tempfile.TemporaryDirectory(prefix="3159-chinatown-source-") as tmp:
            path = Path(tmp) / "source.jpg"
            with g.resource_slot("transfer", key="3159-chinatown-source-" + topic, limit=1, wait_seconds=5):
                fields = "id,size,mimeType,trashed,md5Checksum"
                dm = drive.get_file(drive_id, fields=fields)
                size = int(dm.get("size") or 0)
                require(dm.get("id") == drive_id and dm.get("trashed") is False and dm.get("mimeType") == "image/jpeg"
                        and 0 < size <= LIMIT, "drive_identity")
                # The exact variant row inherited the original photo size.
                # Drive size and checksum govern the actual transformed bytes.
                require(re.fullmatch(r"[a-f0-9]{32}", str(dm.get("md5Checksum") or "")), "drive_checksum_missing")
                with requests.get("https://www.googleapis.com/drive/v3/files/" + drive_id,
                    params={"alt": "media", "supportsAllDrives": "true"},
                    headers={"Authorization": "Bearer " + drive.access_token()},
                    stream=True, timeout=(5,45), allow_redirects=False) as response:
                    stream_exact_media(response, path, size)
                with path.open("rb") as f:
                    actual_md5 = hashlib.file_digest(f, "md5").hexdigest()
                require(actual_md5 == dm["md5Checksum"], "drive_checksum_mismatch")
                require(drive.get_file(drive_id, fields=fields) == dm, "drive_metadata_changed")
            evidence = inspect(path)
        require(read(ident) == row and read(original_id) == original, "canonical_changed")
        print("RECOVERY3159_CHINATOWN_SOURCE=" + json.dumps({"topic": topic, "asset": ident, **evidence,
            "catalog_original_size": original_size, "drive_variant_size": size, "drive_md5_verified": True,
            "canonical_unchanged": True, "output_writes": 0, "provider_writes": 0}, separators=(",", ":")), flush=True)
    print("RECOVERY3159_CHINATOWN_SOURCE_PROOF=PASS", flush=True)

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("RECOVERY3159_CHINATOWN_SOURCE_ERROR=" + (str(exc) if isinstance(exc, RuntimeError) and re.fullmatch(r"[a-z_]+", str(exc)) else type(exc).__name__), flush=True)
        sys.exit(1)
