"""Verify fifteen fixed Echo Park Lake original photo candidates; no production writes."""
import argparse, base64, hashlib, importlib.util, io, json, os, sys
from pathlib import Path
TARGETS=json.loads(r'''[{"id":"1neyDsw7QrtCifptkwXehNqy3hfu8Fq-_","name":"Echo-Park-20.webp","bytes":697526,"sha256":"369f1d5eb8ba7007cb2428be68eae683985e842d631d842b9e96ed112d5fc9ae","record":"reclgHudgyjh9PSYO"},{"id":"15hAA-ggE4QNOGSb9Z2pEt_dr8qt-6rIZ","name":"Echo-Park-19.jpg","bytes":1414328,"sha256":"b32079f4133e829a0ddaed7989670aff522aea4fe4265deffdf63d43ba24fe19","record":"recC3gk2HImc4Ejh0"},{"id":"1lcdgbf_5bIk73RjO-Yx2NL4ymd2tYHY_","name":"Echo-Park-17.jpg","bytes":24764,"sha256":"cba62a72c48dd3be8c180e6be648aab1ee1b9e22f41e629db7d26b0d0e445efb","record":"rec7sAFiU8B4yT4AV"},{"id":"1uXV5m6FNeeW_IcscdZ3lH2sTLmzg5R0h","name":"Echo-Park-16.jpg","bytes":16220,"sha256":"8b9ebe25709ad00bafb9d12b6464869f8f277f538414193d95896005bb83cb65","record":"reccPwRQmhFGqFUmZ"},{"id":"1I0xSeAYd-8YJ_CwUQleDzkqPxtAgXNzq","name":"Echo-Park-10.jpg","bytes":34862,"sha256":"7c7e26ab938e63d21c31583b8a1904335f94985a9e5f6784de2cc95f713deda7","record":"recvNZUxyBp0rtHl8"},{"id":"1FDNOMiWcX83uwFvmg1fKL5b8Y3mELKy-","name":"Echo-Park-15.jpg","bytes":33086,"sha256":"24a57504fc3a1faf0375eb015d92ffe94710c1a6d7531b9c5f67de6e69c8f461","record":"recouYRrepNmjZv8v"},{"id":"13qCMZDgOkcXjNbj_SgMb-qaQ2Z15604a","name":"Echo-Park-18.jpg","bytes":31813,"sha256":"12934b38ad19c23a44f0d0e2d45b3763d0d405d582431880a1c5cd319474df9a","record":"recBwxxcXBNfJlpBl"},{"id":"1sEUYiLa1hQIu_TLSb3ZgRnd4jXu4eF5g","name":"Echo-Park-21.jpg","bytes":18126,"sha256":"1d303ea8a0af810454f474e9463511d5e82dc51867f83dfc3c37c5faa0af947e","record":"recA0QGQZRqVl8Mpa"},{"id":"1HdnMZ3PflGoKWd9aMpLVOXLOSXQ-xof3","name":"Echo-Park-14.webp","bytes":204560,"sha256":"1fcb2cafb142171a5d6339cd58c5cb91e42cc8ef7715473aab87c6879fcfc1e0","record":"recxALG4pEa7wO98B"},{"id":"1gMWrW6PscfnRCeEa3KwKkL3mjeL64G5n","name":"Echo-Park-12.jpg","bytes":32131,"sha256":"e2eb6517ccad971eb024df644a5bfa15d5ec8fd9eeff55d26c3c253d22633972","record":"recw9LfkdnmS0NTiG"},{"id":"1iVerZmCM5VJt1tm4pujT9u_MziGjcPQ4","name":"Echo-Park-3.jpg","bytes":49084,"sha256":"e7a492e9168b47def03f37e29e3ed946922df3854b47402728bb4d4b781e020f","record":"recbvxNuQw1pPz01Y"},{"id":"1Qqs28UsyDMDRUX8RvtoekchCqsPTEmn2","name":"Echo-Park-6.jpg","bytes":173495,"sha256":"4276b3069fa3ae98a7819ec305ac8de614b821af26c8f82f4fc12df3662337a2","record":"rec9S63alkMVBq1Nn"},{"id":"1ZSXVqjUUN2ODOzyHt-YfCzOOlKDsOzji","name":"Echo-Park-1.jpg","bytes":8589,"sha256":"1237150c2eef99a04ed02892c2e81db54a15761e097ea1d60dce8bd386b05210","record":"recaUbn0EcQJYCkhk"},{"id":"1KYPmz5yLmN2_bhVW1GEo5hNLtPlD6cHS","name":"Echo-Park-2.jpg","bytes":95848,"sha256":"7330ed183b6c2fcd7f5da4b2f379f418380927a51060162e32a57e4d4f9d0f79","record":"recK143MfMkbfPPzb"},{"id":"1Q_TiQtI4kUYDqPSy-_8I4iG9QKwrZUEH","name":"Echo-Park-13.jpg","bytes":41307,"sha256":"e4dd7c2a6fa0955c7af80ee21f6b1c6bbdcb2701a57d790ce73f2825556009ce","record":"recGLpo3qYSeugDh6"}]''')
def fixture():
    assert len(TARGETS)==15 and len({x['id'] for x in TARGETS})==15 and len({x['sha256'] for x in TARGETS})==15
    assert all(x['name'].startswith('Echo-Park-') and x['name'].endswith(('.jpg','.webp')) and 0<x['bytes']<=20_000_000 for x in TARGETS)
    print('ECHO_OWNED_FIXTURE_PASS')
def main(qualifier):
    from dotenv import load_dotenv
    from PIL import Image,ImageDraw,ImageOps
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False)
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    sys.path.insert(0,str(base))
    spec=importlib.util.spec_from_file_location('qualification',qualifier);q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as governor
    assert governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open()
    drive=GoogleDriveClient();grid=Image.new('RGB',(750,555),'white');draw=ImageDraw.Draw(grid);proof=[]
    with governor.resource_slot('recovery_media_stage',key='issue4874-echo-owned-candidate-proof',limit=1,wait_seconds=0):
        for i,t in enumerate(TARGETS):
            q.owner(drive,t['id']);b,_=drive.download_file(t['id'],timeout=90)
            assert len(b)==t['bytes'] and hashlib.sha256(b).hexdigest()==t['sha256'],'source_content_changed'
            with Image.open(io.BytesIO(b)) as im:
                assert im.format in ('JPEG','WEBP') and min(im.size)>0 and max(im.size)<=15000,'source_geometry'
                dims=list(im.size);im.load();thumb=ImageOps.exif_transpose(im);thumb.thumbnail((145,145));grid.paste(thumb,((i%5)*150+2,(i//5)*185+24))
            draw.text(((i%5)*150+4,(i//5)*185+7),'Echo '+t['name'].split('-')[-1].split('.')[0]+' '+str(dims[0])+'x'+str(dims[1]),fill='black')
            proof.append({'id':t['id'],'sha256':t['sha256'],'bytes':len(b),'dimensions':dims,'record':t['record'],'owned_verified':True,'min_dimension_720':min(dims)>=720})
    out=io.BytesIO();grid.save(out,format='JPEG',quality=40)
    assert out.tell()<=48000
    print('ECHO_CONTACT_SHEET='+base64.b64encode(out.getvalue()).decode(),flush=True)
    print('ECHO_OWNED_PROOF='+json.dumps({'images':proof,'database_calls':0,'provider_calls':0,'approval_actions':0,'schedule_actions':0},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');args=p.parse_args();fixture()
    if not args.self_test:main(args.qualifier)

