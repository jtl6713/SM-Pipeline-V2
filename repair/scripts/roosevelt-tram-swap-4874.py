"""Make four titled, branded Roosevelt Island Tram photos for #7997 and #7999 (#4874).

Owner, Dec 29 2026: swap in real tram photos; both posts return to him for approval.
Reads four owned library photos and stores new public images. No post is written,
no provider is called.
"""
import argparse, hashlib, io, json, os, sys
from pathlib import Path

PROJECT = 'https://vkwvscgisqsbuwagdvtb.supabase.co'
PARENT = 'recRBClDqeSlwR420'
PROFILE = 'recgtK8Z7eNADNtVy'
TITLE = 'Roosevelt Island Tram Still'
PHOTOS = [('recKzBcPW9PowLlZL', '1vliu39bDh6WaY4Wv_AOjQS4nIY7tZm_X', 'Roosevelt-Island-Tram-9'),
          ('recPXatv6Zx0pSU7a', '1BeJYW04NN9I40viOd1iV4Y1MkQEcCHtF', 'Roosevelt-Island-Tram-2'),
          ('reccGGSWdjZ1QsWqe', '1Gr3U1tPVxPvIHHitAu6sQ6OkDfF4vBMe', 'Roosevelt-Island-Tram-10'),
          ('rec2zcE0gQ9qJMwPh', '1c8eBourFTmMP-v71YdR1ldPzRPFjR0Ms', 'Roosevelt-Island-Tram-8')]


def need(ok, why):
    if not ok:
        raise RuntimeError(why)


def self_test():
    need(len({p[0] for p in PHOTOS}) == len({p[1] for p in PHOTOS}) == 4, 'four_distinct_photos')
    print('TRAM_SWAP_SELF_TEST_PASS')


def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image, ImageOps
    runner = Path.cwd() / 'Services' / 'pipeline-runner' / 'service'
    load_dotenv(runner / '.env', override=False)
    if not os.environ.get('PORT', '').strip():
        os.environ['PORT'] = '3350'
    sys.path.insert(0, str(runner))
    from branding.watermark import FALLBACK_SMALL_WATERMARK_DRIVE_ID, apply_watermark_bytes
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from lettering.compositor import letter_jpeg_bytes
    from studio_produce import native_gallery as ng, workload_governor as governor
    need(os.environ['SUPABASE_URL'].rstrip('/') == PROJECT, 'canonical_project')
    need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(), 'governor_unavailable')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    with governor.resource_slot('recovery_media_stage', key='4874-tram-swap', limit=1, wait_seconds=0):
        res = requests.get(PROJECT + '/rest/v1/media_assets', headers={'apikey': key, 'Authorization': 'Bearer ' + key}, timeout=25, params={
            'airtable_record_id': 'in.(' + ','.join(p[0] for p in PHOTOS) + ')', 'active': 'eq.true', 'do_not_use': 'eq.false',
            'asset_status': 'eq.Available', 'limit': 5,
            'select': 'airtable_record_id,asset_name,google_drive_file_id,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id'})
        need(res.status_code == 200, 'library_read')
        rows = {r['airtable_record_id']: r for r in res.json()}
        drive, uploader = GoogleDriveClient(), R2UploadClient()
        mark, _ = drive.download_file(FALLBACK_SMALL_WATERMARK_DRIVE_ID, timeout=60)
        out = []
        for order, (record, file_id, name) in enumerate(PHOTOS, 1):
            row = rows.get(record) or {}
            need(row.get('google_drive_file_id') == file_id and row['asset_name'].startswith(name + '__') and row['rights'] == 'Owned'
                 and row['profile'] == PROFILE, 'photo_rights:' + name)
            raw, _ = drive.download_file(file_id, timeout=60)
            with Image.open(io.BytesIO(raw)) as image:
                size = list(image.size)
                need(min(size) >= 720, 'photo_too_small:' + name)
                buf = io.BytesIO()
                ImageOps.fit(ImageOps.exif_transpose(image).convert('RGB'), (1080, 1350), method=Image.Resampling.LANCZOS).save(buf, 'JPEG', quality=95)
            final = letter_jpeg_bytes(apply_watermark_bytes(buf.getvalue(), mark, output_format='jpeg'), TITLE)
            url, sha = ng._stage(uploader, final, PARENT)
            out.append({'order': order, 'record': record, 'drive': file_id, 'name': row['asset_name'], 'url': url, 'sha256': sha,
                        'source_sha256': hashlib.sha256(raw).hexdigest(), 'source_size': size})
    print('TRAM_SWAP_OUTCOME=' + json.dumps(out, separators=(',', ':')), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--self-test', action='store_true')
    self_test()
    if not parser.parse_args().self_test:
        main()
