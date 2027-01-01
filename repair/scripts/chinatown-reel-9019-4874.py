"""Replace three photos in the finished Chinatown Reel #9019 (#4874).

Owner, Jan 1 2027: fix it and send it back for review. Two photos show Chelsea
Market, one shows a lantern street that is not recognizably New York. The saved
narration and music are copied unchanged. Stores one new public video and its
Drive copy. No post is written, no provider is called.
"""
import argparse, hashlib, json, os, subprocess, sys, tempfile
from pathlib import Path

PROJECT = 'https://vkwvscgisqsbuwagdvtb.supabase.co'
OUTPUT = 'recJDMpoktrnfQoax'
FOLDER = '1xHzT7-GwWT_izdeWQX0RRUqs3uHqzLgC'
CDN = 'https://media.chicagoshining.com/studio/previews/'
SOURCE = CDN + OUTPUT + '/jobs/job-20261023194245-91964357.mp4'
SOURCE_SHA = '9c091561030a202b34e8546ff6c092e476327d83e5568094d7974c5ae1bb9ada'
ITEM4 = CDN + 'item4/'
PHOTOS = [('recrDFEwScJmTNiBA', ITEM4 + 'recNPNrqovA1uoEGy/ITEM4-VARIANT-fill-crop-v2-recNPNrqovA1uoEGy-9b240c7c290d4053ba-9x16-192chtpPdV_nONmwiS7CjKYPwOlQPZF8n.jpg'),
          ('recDfklM128RqeyCc', ITEM4 + 'recNPNrqovA1uoEGy/ITEM4-VARIANT-fill-crop-v2-recNPNrqovA1uoEGy-680c428e72b74a3d81-9x16-1k5kP2J_zrLTIRib_1okXMjClbCLqHtLX.jpg'),
          ('recMJ1jIhE268gCCc', ITEM4 + 'recvLlJlaoQxRbnFo/ITEM4-VARIANT-fill-crop-v2-recvLlJlaoQxRbnFo-fb2c848d47bd4bf590-9x16-1pGCu-UG2_HEzFtELmEWFn60oSjXUM6Gx.jpg')]
# photo, first second it starts to appear, second it is gone; 0.4 s fades
WINDOWS = [(0, 6.6, 14.3), (1, 13.9, 21.8), (2, 45.4, 51.3)]
FADE = 0.4


def need(ok, why):
    if not ok:
        raise RuntimeError(why)


def command():
    args, chain, last = ['ffmpeg', '-v', 'error', '-nostdin', '-y', '-i', 'source.mp4'], [], '0:v'
    for n, (photo, start, end) in enumerate(WINDOWS, 1):
        length = round(end - start, 3)
        args += ['-loop', '1', '-framerate', '30', '-t', str(length), '-i', 'photo%d.jpg' % photo]
        # the second photo fades in over the first, so the first stays solid under it
        fade_out = '' if n == 1 else ',fade=t=out:st=%s:d=%s:alpha=1' % (round(length - FADE, 3), FADE)
        chain.append("[%d:v]scale=1080:1920,format=yuva420p,fade=t=in:st=0:d=%s:alpha=1%s,setpts=PTS-STARTPTS+%s/TB[p%d]" % (n, FADE, fade_out, start, n))
        chain.append("[%s][p%d]overlay=0:0:eof_action=pass:enable='between(t,%s,%s)'[v%d]" % (last, n, start, end, n))
        last = 'v%d' % n
    chain.append('[%s]format=yuv420p[out]' % last)
    return args + ['-filter_complex', ';'.join(chain), '-map', '[out]', '-map', '0:a', '-c:a', 'copy', '-c:v', 'libx264',
                   '-threads', '2', '-preset', 'veryfast', '-crf', '18', '-movflags', '+faststart', 'fixed.mp4']


def probe(path):
    info = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(path)],
                                     capture_output=True, check=True, timeout=60).stdout)
    video = [s for s in info['streams'] if s['codec_type'] == 'video']
    audio = [s for s in info['streams'] if s['codec_type'] == 'audio']
    need(len(video) == len(audio) == 1, 'one_video_one_audio')
    return dict(width=video[0]['width'], height=video[0]['height'], frames=int(video[0]['nb_frames']), fps=video[0]['r_frame_rate'],
                seconds=round(float(info['format']['duration']), 3), audio=audio[0]['codec_name'])


def render(folder):
    subprocess.run(command(), cwd=folder, check=True, timeout=900)
    before, after = probe(Path(folder) / 'source.mp4'), probe(Path(folder) / 'fixed.mp4')
    need(all(before[k] == after[k] for k in ('width', 'height', 'fps', 'audio')) and abs(before['seconds'] - after['seconds']) < 0.1
         and abs(before['frames'] - after['frames']) <= 1, 'shape_changed')
    sound = [subprocess.run(['ffmpeg', '-v', 'error', '-nostdin', '-i', n, '-map', '0:a', '-c', 'copy', '-f', 'md5', '-'], cwd=folder,
                            capture_output=True, check=True, timeout=120).stdout for n in ('source.mp4', 'fixed.mp4')]
    need(sound[0] and sound[0] == sound[1], 'sound_changed')
    return after


def self_test():
    need(len({p[0] for p in PHOTOS}) == 3 and all(b - a > 5 for _, a, b in WINDOWS), 'fixed_plan')
    print('CHINATOWN_REEL_SELF_TEST_PASS')


def main():
    import requests
    from dotenv import load_dotenv
    runner = Path.cwd() / 'Services' / 'pipeline-runner' / 'service'
    load_dotenv(runner / '.env', override=False)
    if not os.environ.get('PORT', '').strip():
        os.environ['PORT'] = '3350'
    sys.path.insert(0, str(runner))
    from branding.watermark import FALLBACK_SMALL_WATERMARK_DRIVE_ID, apply_watermark_bytes
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from studio_produce import workload_governor as governor
    need(os.environ['SUPABASE_URL'].rstrip('/') == PROJECT, 'canonical_project')
    need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(), 'governor_unavailable')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']

    def public(url):
        res = requests.get(url, timeout=120, allow_redirects=False)
        need(res.status_code == 200 and len(res.content) > 1000, 'public_media')
        return res.content
    with governor.resource_slot('recovery_media_stage', key='4874-chinatown-9019', limit=1, wait_seconds=0), tempfile.TemporaryDirectory() as folder:
        res = requests.get(PROJECT + '/rest/v1/media_assets', headers={'apikey': key, 'Authorization': 'Bearer ' + key}, timeout=25, params={
            'airtable_record_id': 'in.(' + ','.join(p[0] for p in PHOTOS) + ')', 'active': 'eq.true', 'do_not_use': 'eq.false',
            'select': 'airtable_record_id,rights:metadata->>rights_status', 'limit': 4})
        need(res.status_code == 200 and {(r['airtable_record_id'], r['rights']) for r in res.json()} == {(p[0], 'Owned') for p in PHOTOS}, 'photo_rights')
        data = public(SOURCE)
        need(hashlib.sha256(data).hexdigest() == SOURCE_SHA, 'source_changed')
        (Path(folder) / 'source.mp4').write_bytes(data)
        drive = GoogleDriveClient()
        mark, _ = drive.download_file(FALLBACK_SMALL_WATERMARK_DRIVE_ID, timeout=60)
        for n, (_, url) in enumerate(PHOTOS):
            (Path(folder) / ('photo%d.jpg' % n)).write_bytes(apply_watermark_bytes(public(url), mark, output_format='jpeg'))
        shape = render(folder)
        fixed = (Path(folder) / 'fixed.mp4').read_bytes()
        sha = hashlib.sha256(fixed).hexdigest()
        object_key = 'studio/previews/%s/jobs/job-9019-%s.mp4' % (OUTPUT, sha)
        file_id = drive.generate_file_id()
        drive.ensure_reserved_video(FOLDER, 'chinatown-reel-9019-' + sha[:16] + '.mp4', fixed, reserved_id=file_id)
        R2UploadClient().ensure_render_preview(object_key, fixed)
        need(hashlib.sha256(public('https://media.chicagoshining.com/' + object_key)).hexdigest() == sha, 'public_copy')
    print('CHINATOWN_REEL_OUTCOME=' + json.dumps(dict(shape, sha256=sha, size_bytes=len(fixed), drive=file_id, key=object_key), separators=(',', ':')), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--self-test', action='store_true')
    self_test()
    if not parser.parse_args().self_test:
        main()
