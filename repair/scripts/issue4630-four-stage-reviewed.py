"""Stage seven exact reviewed derivatives and verify public bytes. No output or provider writes."""
import argparse,datetime as dt,hashlib,io,json,os,re,threading,unicodedata,importlib.util
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
SCOPE=[{"n":9318,"id":"138f5fdf-2710-456c-817b-e1c81cbec418","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Subway Etiquette Myths","revision":"2026-12-22 23:21:01.604858+00","expected":4,"slide_count":4,"prior":"00ed348e786f2d09bdb209eae40f53da"},{"n":9908,"id":"d472f083-1883-4568-8e07-539f920eccb8","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Above the High Line in Meatpacking","revision":"2026-12-29 02:16:58.638488+00","expected":3,"slide_count":3,"prior":"92c19746f73d05a956a062afd02c95d0"},{"n":9919,"id":"814cb1d2-ae81-432f-85df-b4909c29f862","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"A Walk Through Chinatown","revision":"2026-12-29 02:16:58.638488+00","expected":5,"slide_count":5,"prior":"c02ef2f2bc3df662fbc25dbb3dc8e9a4"},{"n":10216,"id":"a52b4a9d-954a-4e6f-a404-66ca3dfb51f3","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","title":"Color in Little Tokyo","revision":"2026-12-29 02:16:58.638488+00","expected":2,"slide_count":2,"prior":"207553b6d8fe49b1cf875011b4272d25"}]
IDS=[9318,9908,9919,10216]
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
PROFILES={"63c2e81b-0cd1-423d-a033-11366e69bdee":"NYC_","aa4b857d-e588-46aa-97ba-77cdd3c25dff":"LA_"}
SETTINGS={'META_GRAPH_API_VERSION':'recUsExLNk9dinsg2','NYC_META_GRAPH_API_ACCESS_TOKEN':'recqXts7S5UqeHo8R','NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recDlfIDfRbpNjh2h','LA_META_GRAPH_API_ACCESS_TOKEN':'recr8FNuhSU9qGS01','LA_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recow1qgZiNQSzAgP'}
SINCE=dt.datetime(2026,11,1,tzinfo=dt.timezone.utc)
LIMIT={'db_calls':4,'db_rows':220,'db_bytes':256*1024,'graph_gets':33,'source_gets':188,'provider_gets':1500,'image_bytes':512*1024*1024}
def need(x,m):
    if not x:raise RuntimeError(m)
def ts(s):return dt.datetime.fromisoformat(str(s).replace('Z','+00:00'))
def norm(t):return ' '.join(unicodedata.normalize('NFKC',str(t or '')).casefold().split())
def compact(o):return json.dumps(o,separators=(',',':'),ensure_ascii=True)
def accepted_source(u):
    p=urlsplit(u or '')
    return p.scheme=='https' and p.hostname=='media.chicagoshining.com' and not p.username and not p.password and not p.port and bool(re.fullmatch(r'/studio/previews/(?:lettered|watermarked|watermarked/studio-gallery-2873|item4)/rec[A-Za-z0-9]{14}/[A-Za-z0-9_.-]+\.jpg',p.path))
def accepted_provider(u):
    p=urlsplit(u or '');h=p.hostname or ''
    return p.scheme=='https' and not p.username and not p.password and not p.port and any(h==a or h.endswith('.'+a) for a in ('cdninstagram.com','fbcdn.net','fbsbx.com'))
def album(p):
    typ=p.get('media_type')
    if typ=='CAROUSEL_ALBUM':
        c=p.get('children')
        if not isinstance(c,dict) or c.get('paging',{}).get('next'):return [],False
        rows=c.get('data')
        if not isinstance(rows,list) or not 2<=len(rows)<=20:return [],False
        if any(x.get('media_type') not in ('IMAGE','VIDEO') or (x['media_type']=='IMAGE' and not accepted_provider(x.get('media_url'))) for x in rows):return [],False
        return [x['media_url'] for x in rows if x['media_type']=='IMAGE'],True
    if typ=='IMAGE':return ([p['media_url']],True) if accepted_provider(p.get('media_url')) else ([],False)
    return [],typ=='VIDEO'
def governor_guard(governor):
    need(governor.enabled(),'governor_unavailable:disabled')
    need(not governor.recovery_read_only_active(),'governor_unavailable:recovery_read_only')
    need(not governor.circuit_open(),'governor_unavailable:circuit_open')
def test():
    from types import SimpleNamespace
    for flags,expected in [((True,False,False),None),((False,False,False),'disabled'),((True,True,False),'recovery_read_only'),((True,False,True),'circuit_open')]:
        g=SimpleNamespace(enabled=lambda:flags[0],recovery_read_only_active=lambda:flags[1],circuit_open=lambda:flags[2])
        try:governor_guard(g)
        except RuntimeError as e:need(expected is not None and str(e)=='governor_unavailable:'+expected,'governor_negative_fixture')
        else:need(expected is None,'governor_positive_fixture')
    need([x['n'] for x in SCOPE]==IDS and len({x['id'] for x in SCOPE})==4 and sum(x['slide_count'] for x in SCOPE)==14 and {x['profile'] for x in SCOPE}==set(PROFILES),'fixed_scope')
    need(accepted_source('https://media.chicagoshining.com/studio/previews/lettered/rec12345678901234/0.jpg') and not accepted_source('https://other.test/studio/previews/lettered/rec12345678901234/0.jpg') and not accepted_provider('https://cdninstagram.com.other.test/a') and accepted_provider('https://scontent.cdninstagram.com/a'),'hosts')
    p={'media_type':'CAROUSEL_ALBUM','children':{'data':[{'media_type':'IMAGE','media_url':'https://scontent.cdninstagram.com/a'},{'media_type':'VIDEO'}]}}
    need(album(p)==(['https://scontent.cdninstagram.com/a'],True),'album_fixture')
    p['children']['paging']={'next':'some'};need(album(p)==([],False),'truncation_fixture')
    need(norm(' Same\nCAPTION ')==norm('same caption'),'caption_fixture')
    print('IG25_SCOPE_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    import sys
    runner=Path.cwd()/'Services'/'pipeline-runner'/'service'
    # Load the existing service environment BEFORE importing the governor,
    # exactly as the previously successful #4630 FB2 protected repair does.
    # Do not override existing process variables or change live governor policy.
    load_dotenv(runner/'.env',override=False)
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    sys.path.insert(0,str(runner))
    from studio_produce import workload_governor as governor
    need(str(os.environ.get('SUPABASE_URL') or '').rstrip('/')==PROJECT and os.environ.get('SUPABASE_SERVICE_ROLE_KEY'),'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    spec=importlib.util.spec_from_file_location('proofhash',Path(__file__).with_name('issue4630-album13-exact-reconciliation.py'));hashing=importlib.util.module_from_spec(spec);spec.loader.exec_module(hashing)
    m={k:0 for k in LIMIT};lock=threading.Lock()
    def tick(k,n=1):
        with lock:m[k]+=n;need(m[k]<=LIMIT[k],'budget_'+k)
    def guarded():
        import time
        for attempt in range(60):
            try:governor_guard(governor);return
            except RuntimeError as exc:
                if str(exc)!='governor_unavailable:circuit_open':raise
                time.sleep(10)
        governor_guard(governor)

    def db(table,params,n):
        guarded();tick('db_calls')
        with requests.get(PROJECT+'/rest/v1/'+table,headers=headers,params=params,timeout=25,allow_redirects=False) as r:
            need(r.status_code==200,'indexed_read');tick('db_bytes',len(r.content));v=r.json()
            need(isinstance(v,list) and len(v)==n,'exact_cardinality');tick('db_rows',len(v));return v
    def photo(u,source):
        if not (accepted_source(u) if source else accepted_provider(u)):return None
        tick('source_gets' if source else 'provider_gets')
        try:
            with requests.get(u,stream=True,timeout=(8,15),allow_redirects=False) as r:
                if r.status_code!=200:return None
                b=bytearray()
                for c in r.iter_content(65536):
                    tick('image_bytes',len(c));b.extend(c)
                    if len(b)>4*1024*1024:return None
                with Image.open(io.BytesIO(b)) as im:
                    w,h=im.size
                    if im.format not in ('JPEG','WEBP','PNG') or w*h>24000000:return None
                    if source and (im.format!='JPEG' or w*5!=h*4 or w<720):return None
                    im.load()
                return {'hash':hashing.fingerprints(b),'sha':hashlib.sha256(b).hexdigest(),'geometry':[w,h]}
        except (requests.RequestException,ValueError,OSError):return None
    def get_graph(root,token,params):
        guarded();tick('graph_gets')
        try:
            with requests.get(root,headers={'Authorization':'Bearer '+token,'Accept':'application/json'},params=params,timeout=25,allow_redirects=False) as r:
                if r.status_code!=200:return None
                if len(r.content)>8*1024*1024:return None
                return r.json()
        except (requests.RequestException,ValueError):return None
    h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner')
    guarded()
    from integrations.r2_upload import R2UploadClient
    from studio_produce import native_gallery as ng
    base=Path.home()/'Pictures'/'Factory-Drafts-4630-20261228-195939'/'final-art'
    PLANS={"9908":[[14,"recg67Seu9Pvyf3y2","15Wd5P3bpajuX8tep8hsvBGnDNMssyUw1","Meatpacking District 3","b7b65776aaa34ee386ee18a274f723b4547ef10c7b677eb4e2e7316b778f3711","e4ee947fb2bdbaa032dc065b91a9aad3bb19cb4d1df829b33c54c79fd14cd35d"]],"9919":[[2,"recooC4DkgAZYHrmd","163btoFr4-WCkmpS0SnP1-OQCUKMIkAoH","Chinatown New York City 5","b63104ebaf9f5bdce0d5880231bec44c21caee4d3c5648b8b588d6c491d8f8b7","37a71382070a8d9ad49a5296a9ce0ff7ed834c09a547a8909810a295d4e487a9"],[4,"rec5UAY2PgU4ogdKJ","10JbZLIFphT8grVrdvbRZVtdI98ZF4pT4","Chinatown NYC 11","504cbe61f30af1c130ce3b16dfbae1e87f40c34fe0eaedcea5a15a747c0c5716","62c24301c5be6f4361a2dfa383a865bd0d54ac4ef00df5ea3272a397f98a71c4"]],"10216":[[10,"recvwbA1vpzXZYOfP","11125y6JvEIw3o04bvwLlYMbp2TWwZJZ0","Los Angeles Art District 5","28a7054ab33d5a4da0ea9b71788d52fe821f70e5cce098c32d351b57f59b6b8f","7b24598481450c1a4730fd7081661e1584e5d4d2bbcc5180cd8f99ff0969519a"],[13,"rec22Bav3K9rUTJNU","1v36V08uIRfCZfVRouenVcyXOEqK1kPk7","Los Angeles Art District 9","fc0640d8145f7659f1ee6701094e8b122f3f80952474d9388061186202c62f5a","9f7e845c65b5f31fe22b63e1150e76a2da2973d7c7511c4ae0a1cc7d3abcd9be"],[7,"recZcPwLQUU8OE0ef","1S3syxNxrvsH0oinwWNmTGdn1jy9cKibo","Los Angeles Art District 2","3c2b80d8bd3e3fcc221cca477b441c34aee24e814494e5d7763daff83be4f046","2c7dc13fafc90b476467f23e3ac5758d6ca1b129a576ddffc79506c0e7f6c824"],[6,"recYrWPUKIX4C6uvv","1l48LQ6wu0lz-wS6tDZ_JboKtaf5HFDKc","Los Angeles Art District 10","5424571334453c7e9b2f7ce795280c933234cfb2205fa1d7dcb0c50ebf154623","9c88cf79de5afc94e1afd363b46996baefae23da72bfd1173240f7e5918643c1"]]}
    PARENTS={"8277":"rechNK46opxxg0AoF","9037":"recfraTmhivy9gJhA","9051":"recJ4pFCfElkx6yBk","9171":"rec6v0tqTGlUxTcau","9875":"rec0Sz4YnfikBnS35","9908":"reczp6xE1Gk0Ghcxm","9919":"rec1QNRThPWKqwFh6","9934":"recONqBt6X1WAMlRH","10216":"recRj2lzkLv6cOK2i"}
    with governor.resource_slot('recovery_media_stage',key='issue4630-stage-reviewed',limit=1,wait_seconds=0):
        probe=db('platform_outputs',{'id':'in.('+','.join(t['id'] for t in SCOPE)+')','select':'id,updated_at','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','output_status':'eq.In Production','limit':5},4)
        need({(x['id'],ts(x['updated_at'])) for x in probe}=={(x['id'],ts(x['revision'])) for x in SCOPE},'drift')
        uploader=R2UploadClient();results={}
        for n,plan in PLANS.items():
            clips=[]
            for i,(ix,rid,fid,name,sha,source) in enumerate(plan,1):
                guarded()
                final=(base/f'{ix}.jpg').read_bytes()
                need(ng._image_proof(final)==sha,'draft_changed')
                url,digest=ng._stage(uploader,final,PARENTS[n])
                need(digest==sha and url.startswith('https://media.chicagoshining.com/') and url.endswith(sha+'.jpg'),'stage')
                res=requests.get(url,timeout=30,allow_redirects=False)
                need(res.status_code==200 and res.content==final,'public_readback')
                clips.append(ng._clip({'asset_name':name,'source_asset_id':rid,'source':'verified_owned_catalog_legacy_recovery','original_source_sha256':source},i,rid,fid,url,digest,i==1))
            (base/f'{n}-package.json').write_text(compact(clips),encoding='utf8')
            results[n]=len(clips)
        print('ISSUE4630_FRESH_DRAFTS_OUTCOME='+compact(dict(scope=IDS,results=results,db_provider_budgets=m,output_writes=0,provider_writes=0,retry_authorized=False)),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();test()
    if not a.self_test:main()
