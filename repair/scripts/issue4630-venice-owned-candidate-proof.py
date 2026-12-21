"""Verify exactly ten owned Venice Canals candidate JPEGs in Drive, zero database calls.
No source replacement, storage upload, approval, publishing or scheduling.
"""
import argparse, base64, hashlib, importlib.util, io, json, os, sys
from pathlib import Path
TARGETS=json.loads(r'''[{"id":"1lDD-SJIKABPgHG-qYWANggn4H5R-SH6M","name":"Los-Angeles-Venice-Canals-12.jpeg","bytes":2852115,"sha256":"d9d38aa6a150a4db92f75a505dbd7c5a402a6c41bdee9cf8a4fdeb2beda40d7b"},{"id":"1YlgkHp-kpRcpZ3bDlRVz-F0p70MTSDU_","name":"Los-Angeles-Venice-Canals-11.jpeg","bytes":5524981,"sha256":"9d85630c7d2b297cb887474a70c4d7f784309447c8cadeb77ffecb0a81b2c75f"},{"id":"1KMdC3yJwssaHhaeAM5Tzb57Y41Rw34m5","name":"Los-Angeles-Venice-Canals-10.jpeg","bytes":9945862,"sha256":"c6b07d2766e5675fd8c1da06a18b00ff6ce75f1eee6c4e4c434952e6cd3af083"},{"id":"1JoOYsk0vGNrYhpXChB0MCFWlZMjrQs-y","name":"Los-Angeles-Venice-Canals-9.jpeg","bytes":2646614,"sha256":"cdd598718dfca5f79d99800bd59b65b48c06d92d5c71185bb3269aa55ecd420f"},{"id":"1kU8xATKwHFDYnnP1u30jXSKs1qilJoUd","name":"Los-Angeles-Venice-Canals-8.jpeg","bytes":15898022,"sha256":"a5e4fd582d7add3747ea8b795f5d1f00705053a99334f599c04721e1bfda3afa"},{"id":"1qaKeOoJyXln9IOFx6Aij-1Xic_bS_Q5K","name":"Los-Angeles-Venice-Canals-7.jpeg","bytes":7459364,"sha256":"5c64e6c92af49777ec9bb6f4c546464730df12149067c00d942a2d8096157029"},{"id":"1iSnu0kEtJgwDWe3pjwaSzN0sdTF2K2dV","name":"Los-Angeles-Venice-Canals-6.jpeg","bytes":3136608,"sha256":"7e48b3f35185825a4ed8c1716d1fd4a6965c02d05a99fd87a57b4a0c8daf5fd8"},{"id":"1k4z8Zb1N8nFzjffvS-cUStGAiLL4jfWO","name":"Los-Angeles-Venice-Canals-5.jpeg","bytes":8905234,"sha256":"73fb56624d4c768513967af163c6c813f47e82cb0b21536f039e9bc35c32dfa1"},{"id":"1HCVaKptLUAKLrUPjU6Pkc3dmRGry6mi4","name":"Los-Angeles-Venice-Canals-4.jpeg","bytes":6256950,"sha256":"8f6208d198ff068fe046462645d6e164f5a4bd6938d479d93d7ff8c9f2e40585"},{"id":"1emtobdW01d2YvkS2GCiGtd4CYaaUqPrW","name":"Los-Angeles-Venice-Canals-3.jpeg","bytes":2701863,"sha256":"b6e405efa90f0b528fd0f377d345c15dcc369014b17bb054af8dea9079fb2dd4"}]''')
def fixture():
    assert len(TARGETS)==10 and len({x['id'] for x in TARGETS})==10 and len({x['sha256'] for x in TARGETS})==10
    assert all(x['name'].startswith('Los-Angeles-Venice-Canals-') and x['name'].endswith('.jpeg') and 0<x['bytes']<=20_000_000 for x in TARGETS)
    print('VENICE_OWNED_FIXTURE_PASS')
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
    drive=GoogleDriveClient();grid=Image.new('RGB',(750,370),'white');draw=ImageDraw.Draw(grid);proof=[]
    with governor.resource_slot('recovery_media_stage',key='issue4630-venice-owned-candidate-proof',limit=1,wait_seconds=0):
        for i,t in enumerate(TARGETS):
            q.owner(drive,t['id']);b,_=drive.download_file(t['id'],timeout=90)
            assert len(b)==t['bytes'] and hashlib.sha256(b).hexdigest()==t['sha256'],'source_content_changed'
            with Image.open(io.BytesIO(b)) as im:
                assert im.format=='JPEG' and min(im.size)>=720 and max(im.size)<=15000,'source_geometry'
                dims=list(im.size);im.load();thumb=ImageOps.exif_transpose(im);thumb.thumbnail((145,145));grid.paste(thumb,((i%5)*150+2,(i//5)*185+24))
            draw.text(((i%5)*150+4,(i//5)*185+7),'Venice '+t['name'].split('-')[-1].split('.')[0],fill='black')
            proof.append({'id':t['id'],'sha256':t['sha256'],'bytes':len(b),'dimensions':dims,'owned_verified':True})
    out=io.BytesIO();grid.save(out,format='JPEG',quality=53)
    assert out.tell()<=48000
    print('VENICE_CONTACT_SHEET='+base64.b64encode(out.getvalue()).decode(),flush=True)
    print('VENICE_OWNED_PROOF='+json.dumps({'images':proof,'database_calls':0,'provider_calls':0,'approval_actions':0,'schedule_actions':0},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');args=p.parse_args();fixture()
    if not args.self_test:main(args.qualifier)
