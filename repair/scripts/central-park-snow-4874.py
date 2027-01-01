"""Make four titled, branded Central Park snow photos for #10921 and #10922 (#4874).

Owner, Dec 31 2026: replace the autumn photos; both posts return to him for approval.
Reads four public-domain (CC0) library photos and stores new public images. No post
is written, no provider is called.
"""
import argparse, hashlib, io, json, os, sys
from pathlib import Path

PROJECT = 'https://vkwvscgisqsbuwagdvtb.supabase.co'
PARENT = 'recJhu1RjdxN0PMDr'
# library id, Drive file, saved checksum, words on the slide
PHOTOS = [('122ff0c7-db9f-4025-a382-c90b8a598c98', '1JUCIosP57U_eDiuloVsXGLGYbL1zMRfd', '8d9ae42030c22c18c98d6658632ea8ca84025d053f31fa03239356883721fda8', 'Winter in Central Park'),
          ('f570c101-cdff-4ca7-8009-161017633a7e', '1j0U05LGWezg4ODTkZlCY2muFs5YoLIk8', 'b49384b10066578a73194b7e96c5d51d443e7fc871f8229d130795ba6cc388e7', 'Greywacke Arch, 2013'),
          ('287bc382-5ba8-4f85-af9b-df30b8ff485c', '1ybS8jgFJ3GfFslmr9wgxOW3rGDFZ7rGz', '29b754b146362617874acf7b029ef2ea15a44c50e753bed449cb2a28d8a49900', 'Cabinet Bridge, 2013'),
          ('70e17125-4660-4e95-a9fd-d478eee82d43', '1YRfYIYZWDnMrHEvTUszOXg_5WylsIH__', '8f215e66cd2ed1479cc4de8cb298a4830b60da53b559f80abd9e018998e8c4e5', 'Central Park Carousel, 2009')]


def need(ok, why):
    if not ok:
        raise RuntimeError(why)


def self_test():
    need(len({p[0] for p in PHOTOS}) == len({p[1] for p in PHOTOS}) == 4, 'four_distinct_photos')
    print('SNOW_SWAP_SELF_TEST_PASS')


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
    with governor.resource_slot('recovery_media_stage', key='4874-snow-swap', limit=1, wait_seconds=0):
        res = requests.get(PROJECT + '/rest/v1/media_assets', headers={'apikey': key, 'Authorization': 'Bearer ' + key}, timeout=25, params={
            'id': 'in.(' + ','.join(p[0] for p in PHOTOS) + ')', 'do_not_use': 'eq.false', 'limit': 5,
            'select': 'id,asset_name,google_drive_file_id,sha:metadata->>sha256,rights:metadata->>copyright'})
        need(res.status_code == 200, 'library_read')
        rows = {r['id']: r for r in res.json()}
        drive, uploader = GoogleDriveClient(), R2UploadClient()
        mark, _ = drive.download_file(FALLBACK_SMALL_WATERMARK_DRIVE_ID, timeout=60)
        out = []
        for order, (record, file_id, source_sha, title) in enumerate(PHOTOS, 1):
            row = rows.get(record) or {}
            need(row.get('google_drive_file_id') == file_id and row['sha'] == source_sha and row['rights'].startswith('CC0'), 'photo_rights:%d' % order)
            raw, _ = drive.download_file(file_id, timeout=60)
            need(hashlib.sha256(raw).hexdigest() == source_sha, 'photo_changed:%d' % order)
            with Image.open(io.BytesIO(raw)) as image:
                size = list(image.size)
                need(size == [1080, 1350], 'photo_size:%d' % order)
                buf = io.BytesIO()
                ImageOps.exif_transpose(image).convert('RGB').save(buf, 'JPEG', quality=95)
            final = letter_jpeg_bytes(apply_watermark_bytes(buf.getvalue(), mark, output_format='jpeg'), title)
            url, sha = ng._stage(uploader, final, PARENT)
            out.append({'order': order, 'id': record, 'drive': file_id, 'url': url, 'sha256': sha, 'source_sha256': source_sha, 'source_size': size})
    print('SNOW_SWAP_OUTCOME=' + json.dumps(out, separators=(',', ':')), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--self-test', action='store_true')
    self_test()
    if not parser.parse_args().self_test:
        main()
