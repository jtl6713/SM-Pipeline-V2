"""Bounded CDN-only qualification for exact historical Subway Mistakes sibling galleries.
No database calls, provider actions, approvals or mutation. Old slide URLs were
independently verified on the eight exact canonical numeric-link records.
"""
import argparse, hashlib, io, json
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from PIL import Image, ImageDraw
TARGETS={9882:'rec77qGRwv3DadiFm',9883:'recLieXCv4IHYwWQn'}
CAP=4*1024*1024
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
def candidate(n,i):
    assert n in TARGETS and type(i) is int and 0<=i<4
    return f'https://media.chicagoshining.com/studio/previews/lettered/{TARGETS[n]}/{i}.jpg'
def test():
    assert len({candidate(n,i) for n in TARGETS for i in range(4)})==8
    for args in [(0,0),(9882,4),(9883,-1)]:
        try: candidate(*args)
        except AssertionError: pass
        else: raise AssertionError('scope')
    print('FIXTURE_PASS')
def audit():
    result=[]; canvas=Image.new('RGB',(1000,660),'white');draw=ImageDraw.Draw(canvas);opener=build_opener(NoRedirect())
    for row,n in enumerate(TARGETS):
        for i in range(4):
            url=candidate(n,i); evidence={'output':n,'order':i+1,'url':url,'qualified':False}
            try:
                request=Request(url,method='GET',headers={'Accept':'image/jpeg','User-Agent':'Studio-exact-gallery-audit'})
                with opener.open(request,timeout=20) as response:
                    evidence['status']=response.status
                    if response.status!=200 or response.headers.get_content_type()!='image/jpeg':raise ValueError('unexpected_http_or_mime')
                    b=response.read(CAP+1)
                if len(b)>CAP:raise ValueError('byte_cap')
                evidence.update(bytes=len(b),sha256=hashlib.sha256(b).hexdigest())
                with Image.open(io.BytesIO(b)) as im:
                    if im.format!='JPEG':raise ValueError('not_jpeg')
                    evidence['dimensions']=list(im.size);im.load()
                    evidence['qualified']=im.width*5==im.height*4 and im.width>=1080
                    im.thumbnail((230,280));canvas.paste(im,(i*250+10,row*330+28))
                draw.text((i*250+10,row*330+8),f'{n} / {i+1}',fill='black')
            except (HTTPError,ValueError,OSError) as e:
                evidence['error']=type(e).__name__+':'+str(e)[:100]
            result.append(evidence)
    matches=[result[i]['qualified'] and result[i+4]['qualified'] and result[i].get('sha256')==result[i+4].get('sha256') for i in range(4)]
    counts={str(n):sum(x['qualified'] for x in result if x['output']==n) for n in TARGETS}
    report={'outputs':counts,'checked':len(result),'qualified':sum(counts.values()),'ordered_sha_matches':matches,'distinct_source_bytes':len({x.get('sha256') for x in result[:4] if x['qualified']})==4,'database_calls':0,'provider_calls':0,'approvals':0,'schedule_actions':0,'images':result}
    out=Path('/tmp/issue4630-9883-sibling');out.mkdir(exist_ok=True)
    (out/'evidence.json').write_text(json.dumps(report,indent=2))
    canvas.save(out/'contact-sheet.jpg',quality=82)
    print('ISSUE4630_9883_READONLY='+json.dumps(report,separators=(',',':')))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--live',action='store_true');args=p.parse_args();test()
    if args.live:audit()