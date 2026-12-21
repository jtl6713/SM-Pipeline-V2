"""Verify exactly four owned CTA candidate JPEGs in Drive, zero database calls.
No source replacement, storage upload, approval, publishing or scheduling.
"""
import argparse, base64, hashlib, importlib.util, io, json, os, sys
from pathlib import Path
TARGETS=json.loads(r'''[{"id":"1YAqICmycRC5WUACSbYGkUmp9uli-b1Ol","name":"CTA-Brown-Line-2__4x5__fill-crop-v2.jpg","bytes":341943,"sha256":"2b0b14724e1a3ba4c4dc0761be4647797511ddfef41875c7d471edb8c5b94594"},{"id":"1rSTVgkC_1_KvZhGQr3_fhtUnvrOtL7iz","name":"CTA-Brown-Line-3__4x5__fill-crop-v2.jpg","bytes":412182,"sha256":"389942d1af6bcaa1f76b884489cf3dc1064d4b5da263082c0fda32a5c85dbf34"},{"id":"12JBxDO-ZRhGq7WgrC6cuA5evsssrjvj-","name":"CTA-Brown-Line-4__4x5__fill-crop-v2.jpg","bytes":318823,"sha256":"6eaaca8f100db74ab7dc1a9fcf0ea529f28a49bdaac597e7018b8135b7e1fc0d"},{"id":"1cyoWn44g5J6iqIFpw7Xmh2tgbvufr_rr","name":"CTA-Brown-Line-5__4x5__fill-crop-v2.jpg","bytes":300501,"sha256":"ba5e8f1922551536689d8f7a4900ef479dd2fbf452550e21b91575de8218ca49"}]''')
def fixture():
    assert len(TARGETS)==4 and len({x['id'] for x in TARGETS})==4 and len({x['sha256'] for x in TARGETS})==4
    assert all(x['name'].startswith('CTA-Brown-Line-') and x['name'].endswith('__4x5__fill-crop-v2.jpg') and x['bytes']<600000 for x in TARGETS)
    print('CTA_OWNED_FIXTURE_PASS')
def main(qualifier):
    from dotenv import load_dotenv
    from PIL import Image,ImageDraw
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False)
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    sys.path.insert(0,str(base))
    spec=importlib.util.spec_from_file_location('qualification',qualifier);q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as governor
    assert governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open()
    drive=GoogleDriveClient();grid=Image.new('RGB',(720,250),'white');draw=ImageDraw.Draw(grid);proof=[]
    with governor.resource_slot('recovery_media_stage',key='issue4630-cta-owned-candidate-proof',limit=1,wait_seconds=0):
        for i,t in enumerate(TARGETS):
            q.owner(drive,t['id']);b,_=drive.download_file(t['id'],timeout=60)
            assert len(b)==t['bytes'] and hashlib.sha256(b).hexdigest()==t['sha256'],'source_content_changed'
            with Image.open(io.BytesIO(b)) as im:
                assert im.format=='JPEG' and im.size==(1080,1350),'source_geometry'
                im.load();im.thumbnail((172,215));grid.paste(im,(i*180+4,24))
            draw.text((i*180+7,7),t['name'].split('__')[0],fill='black')
            proof.append({'id':t['id'],'sha256':t['sha256'],'bytes':len(b),'dimensions':[1080,1350],'owned_verified':True})
    out=io.BytesIO();grid.save(out,format='JPEG',quality=58)
    assert out.tell()<=48000
    print('CTA_CONTACT_SHEET='+base64.b64encode(out.getvalue()).decode(),flush=True)
    print('CTA_OWNED_PROOF='+json.dumps({'images':proof,'database_calls':0,'provider_calls':0,'approval_actions':0,'schedule_actions':0},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');args=p.parse_args();fixture()
    if not args.self_test:main(args.qualifier)
