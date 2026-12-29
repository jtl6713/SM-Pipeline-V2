"""Stage reviewed branded derivatives in R2 and verify exact public bytes. No output or provider changes."""
import argparse,datetime as dt,hashlib,io,json,os,re,threading,unicodedata,importlib.util
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
SCOPE=[{"n":8277,"id":"64532f36-13d4-4df7-a835-e894153672b6","profile":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","title":"Metromover Hack","revision":"2026-11-21 23:56:09.739121+00","expected":4,"slide_count":4},{"n":9037,"id":"24769b1f-3b69-4b7b-add3-bb47f3f2f329","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Hudson River Sunset Spots","revision":"2026-11-21 23:56:09.770419+00","expected":4,"slide_count":12},{"n":9051,"id":"529d99c8-9cd1-4878-b869-acb1cc261ed0","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"High Line Fall Plants","revision":"2026-11-21 23:56:09.773661+00","expected":8,"slide_count":16},{"n":9171,"id":"87de61e3-f7cd-4226-966f-e8156b2fd4de","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Hudson River Park Sunset Guide","revision":"2026-11-21 23:56:09.778936+00","expected":8,"slide_count":16},{"n":9875,"id":"be0ff358-5884-4b1f-8344-8270b5c0e5df","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Brooklyn Bridge Sunrise Frame","revision":"2026-11-21 23:56:09.861776+00","expected":4,"slide_count":8},{"n":9908,"id":"d472f083-1883-4568-8e07-539f920eccb8","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"High Line Art Now","revision":"2026-11-21 23:56:09.874303+00","expected":8,"slide_count":8},{"n":9919,"id":"814cb1d2-ae81-432f-85df-b4909c29f862","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Chinatown Noodles Three Ways","revision":"2026-11-21 23:56:09.883374+00","expected":8,"slide_count":16},{"n":9934,"id":"97e63617-0b38-41bc-a01c-479192c1520d","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Times Square Blue Hour","revision":"2026-11-21 23:56:09.887046+00","expected":4,"slide_count":4},{"n":10216,"id":"a52b4a9d-954a-4e6f-a404-66ca3dfb51f3","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","title":"Little Tokyo Vs Arts District","revision":"2026-11-21 23:56:09.923561+00","expected":7,"slide_count":14}]
IDS=[8277,9037,9051,9171,9875,9908,9919,9934,10216]
PLANS={"8277":[[4,"DOWNTOWN MIAMI","recrod8Yah8rhDDdF","1ifmm5KxqJ03PAbzIVw2vTKoo42ftAKgS","Metromover 4","ae1e34effa45e7fc5cd6c6dc6f2e5cf6f3954f2f758b147c746edcb011db54e8"],[3,"ELEVATED TRACKS","recTOcMAH5ucqbZ8M","1nY6OD_R8AcrTTs-AXMPsM1bKUqjao5oJ","Metromover 3","b939bc9241358fc00fcf136fd23795d2cf04e497f3cb2442cb533c596660ac60"],[2,"STATION LIGHTS","recJj7SlRQEWhMuLg","1H_7g7VDwS499n5hn8JLf7swzueXjEiiV","Metromover 2","cf13519a1f14a502b4451db2b5536573196d278a6a6a7a9ad082cc5061fbacdf"]],"9037":[[4,"SUNSET ON THE HUDSON","recQBNDIKuNJRYRsZ","1U0Zvpz5BdHK2K_w8RFnaWSeMYi6ymX2M","Hudson River 3","85b9f7830a697660059fb5a2ae8474c8fc4dc5198cf494aea18e23b3fdbd98b6"],[2,"GLASS AND SAILS","recV6wK53DYflyS1c","1ML77yUU7DJ2Tt0qguZsr9cs6c1-HTn7v","Hudson River 10","b3960a0c0d1d9517a8014e6332a0961b6dd7dc038e4ddfea99a15c7c86bc9085"],[1,"AFTER BLUE HOUR","recJGiNWVXLPWcxvC","1D-YzCoVZ6-LO3tEdWVtoXLXI4fhOHbC_","Hudson River 1","8f8dad800aa30973ce8e62e11ea31cf3c32d2187f21bf3e5406097f85f7b0fbe"]],"9051":[[1,"HIGH LINE IN CHELSEA","recy732mBeiIdQR9F","1VRtroztJ-412DfKPTWCwxb6-elRehPqF","Chelsea - New York 1","fca769241a95c0921e928fb89f6a19826e17a2a53e58584b1005cd79ed5f6dbe"],[3,"THE STREETS BELOW","recPhcxUWpVN7jtGU","13kcXbPognT3g0FAu7OzP-qnLwVqjqLw3","Chelsea - New York 4","5e0c5dcf5035adae1ed7fbcf67aa085a13b4fa0d6357e6e7d82758263623bd88"],[2,"CHELSEA MARKET","rechu9pZZ6qIQrimj","1Ato65ANHx0W35gYPcaqubErJn4rAH2C3","Chelsea - New York 3","33f090ceb337dcce8b3b6e4ac6dd439aa93b0676bf167605c1e07dd6d9277295"]],"9171":[[4,"THE HUDSON FROM ABOVE","reckUe3IKhVWpz3zS","1lrNTTAFDKCohhR_yLpkknoljw4n45WbS","Hudson River 7","1fa866f9296afce7acf33b1ebaabdd1712c34ed5cf6271eed4185b74e58e71e4"],[2,"THE CITY SHORE","recMzoq2keesrBTit","1Ai5Cj-KYCs3_XbtQm1YT-CNtJr6xO_rN","Hudson River 5","c95311d2d309270e5fbe7c2c1becfb3e815da4a35635f96bf51fe6ba9d522a6c"],[3,"GREEN HILLS","recKmH93dQmEpjwru","1BTwh6gg-uu6dJ6tyPObzYWSgek0AnsJp","Hudson River 6","b93f790e1e505ff585616b198211b8124c066e93e7f2609be5d60dd2c44f4e32"],[1,"AUTUMN CROSSING","reccdadr1HYwjYVHF","1BSOoi5chWUsjKYcgOEo-oy4yw1164s4V","Hudson River 4","5703ee02cdf77111d75a5a45a577ef3996cf626872ee2b9ca7838e85bcf598c1"]],"9875":[[3,"BROOKLYN BRIDGE","reccGn6F3GsGA1fR2","1M3I8zKuorDdKw81rOgB7rF3dg1jj8KFL","Brooklyn Bridge 2","d21bf8677c73f76c1f1be6b49936c38182ab9cf6fafe6bda09a5c7272688e791"],[2,"A VIEW FROM ABOVE","recn5VGSQEDPxr3Oc","1AmDeMK5OyItB-_wHVii9wmgb_xRB6H-k","Brooklyn Bridge 10","bf91cf9e66fa429c45b10e82fe1bfc4e4621dfb7b76cd85e9a5531e187ef7db5"]],"9908":[[4,"ABOVE THE HIGH LINE","recbhE2qEDlEq16oY","1BhlYA08cJw1V0Fw3dba3Ia3Il6U6pLrI","Meatpacking District 9","7a49ed2d997c1dfe188fb4e760208ad60d23dd3f9d65cd3f24bccc72d41e3776"],[3,"GLASS ON CONCRETE","recGv5AJYFJGEbUfa","1dvTyLu9q6-qQz6IbO7CEHAJ8uU3ZaCdD","Meatpacking District 7","831a7b6b80c859d080889eed6bffe982c079e000d3966aa01f03f8c5f8013c7a"],[1,"BRICK AND WOOD","recCQA55cMAXaCrG3","1mAPOy4zlzFMjb4PSzvJYLA-zRvlsEScM","Meatpacking District 2","c962408603f23170855a8393cb0643e7f386decf8ab5d92e8d78fc733508848c"]],"9919":[[1,"CHINATOWN IN COLOR","recMJ1jIhE268gCCc","1e0QC7Ww1VXQVhIS8JrZeZSeCKdPzIPp_","Chinatown New York City 1","294620044e5630d7f15c72429ce0ab1d117e488fa3f32789e19aba58f126cf4a"],[4,"UNDER THE SIGNS","recCfYueR0YwuWVye","1HEhsJuwiY3EfgTMj2aJYazcOpIiJTdza","Chinatown New York City 6","716506fa76f14482a705f00b89333e3ebdb95d9f5c5c9f8a858be19830f873d7"],[6,"DUMPLING STOP","recrDFEwScJmTNiBA","1hLa8aHT6d437mWP_Zlt9VFAHISzdWqY_","Chinatown NYC 1","5f45b4e5958897a8d3f1d145a0081eb9dc01c92ce96d9878a2790c95238e4370"],[7,"FIRE ESCAPES","recA350cRtbDisx56","1hkQxV8B0NJNREzB3gMGNQQ4VebxD3RB-","Chinatown NYC 10","21a600e80824cb06180d81973d978f4e1e1b4b35a332c9c149e1884704ba47d4"],[5,"A QUIETER TURN","recG0VHSLBmOCuujq","1a27dNJFL-y4Xb0jF-9aMJghXPcklFMYb","Chinatown New York City 7","657f4107ec7bdfd96d8c5185d399aa182c1a94f5883bf52429cfc3341c8041c6"]],"9934":[[2,"TIMES SQUARE","recWLeX5COlWz38cM","1ENOV6yVdR6LeP9BxdWO3PkLqxMxclxft","Times Square 2","ec15c0c106164a3536525f9ceadcbb269b027458ba83b2eff8faf97d81022bd8"],[4,"STREET LEVEL","reckdavaLs3xu486Z","1pTWfn30u6SpOdSpfMeGYqSaZS2MzoCxa","Times Square 4","6039a62f7649a1692e97ed9ce79ae445dfb0c16d2f2590953089277633102b2b"]],"10216":[[1,"LITTLE TOKYO","recR7FCRGgy4YFHQ9","1gXy3c_AQRPJ9UTxRvBbfpk-MpGBtekMl","Little Tokyo 6","2d657fdc09ae76bbf00923740a3496cc45e6cb24d45132b83d183866addd69ee"],[2,"PAPER AND COLOR","recpgB26bPhEiv26Y","1AgXXxzV0ylDzxCm52CK1Yo2PuvM30aqd","Little Tokyo 9","69c0e9c5683fe9ce22283d7849958fb684f5fd7260520fccd98691c5c7247a8a"]]}
PARENTS={"8277":"rechNK46opxxg0AoF","9037":"recfraTmhivy9gJhA","9051":"recJ4pFCfElkx6yBk","9171":"rec6v0tqTGlUxTcau","9875":"rec0Sz4YnfikBnS35","9908":"reczp6xE1Gk0Ghcxm","9919":"rec1QNRThPWKqwFh6","9934":"recONqBt6X1WAMlRH","10216":"recRj2lzkLv6cOK2i"}
TOPIC=dict(zip(IDS,['Metromover','Hudson River','NYC Highline','Hudson River','Brooklyn Bridge','NYC Highline','Chinatown','Times Square','Little Tokyo']))
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
PROFILES={"65e9071a-d2fd-4898-88a4-111bf8a3bfb5":"MIAMI_","63c2e81b-0cd1-423d-a033-11366e69bdee":"NYC_","aa4b857d-e588-46aa-97ba-77cdd3c25dff":"LA_"}
SETTINGS={'META_GRAPH_API_VERSION':'recUsExLNk9dinsg2','NYC_META_GRAPH_API_ACCESS_TOKEN':'recqXts7S5UqeHo8R','NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recDlfIDfRbpNjh2h','LA_META_GRAPH_API_ACCESS_TOKEN':'recr8FNuhSU9qGS01','LA_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recow1qgZiNQSzAgP','MIAMI_META_GRAPH_API_ACCESS_TOKEN':'recYzVIQ4nYA46HzV','MIAMI_INSTAGRAM_BUSINESS_ACCOUNT_ID':'reckEjqg7uyTnPpeC'}
SINCE=dt.datetime(2026,11,1,tzinfo=dt.timezone.utc)
LIMIT={'db_calls':5,'db_rows':220,'db_bytes':256*1024,'graph_gets':33,'source_gets':188,'provider_gets':1500,'image_bytes':512*1024*1024}
def need(x,m):
    if not x:raise RuntimeError(m)
def ts(s):return dt.datetime.fromisoformat(str(s).replace('Z','+00:00'))
def norm(t):return ' '.join(unicodedata.normalize('NFKC',str(t or '')).casefold().split())
def compact(o):return json.dumps(o,separators=(',',':'),ensure_ascii=True)
def accepted_source(u):
    p=urlsplit(u or '')
    return p.scheme=='https' and p.hostname=='media.chicagoshining.com' and not p.username and not p.password and not p.port and bool(re.fullmatch(r'/studio/previews/(?:lettered|watermarked|item4)/rec[A-Za-z0-9]{14}/[A-Za-z0-9_.-]+\.jpg',p.path))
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
    need([x['n'] for x in SCOPE]==IDS and len({x['id'] for x in SCOPE})==9 and sum(x['slide_count'] for x in SCOPE)==98 and {x['profile'] for x in SCOPE}==set(PROFILES),'fixed_scope')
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
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from branding.watermark import FALLBACK_SMALL_WATERMARK_DRIVE_ID,apply_watermark_bytes
    from studio_produce import native_gallery as ng
    from lettering.compositor import letter_jpeg_bytes
    base=Path.home()/'Pictures'/'Factory-Drafts-4630-20261228-195939'
    with governor.resource_slot('recovery_media_stage',key='issue4630-gallery-brand',limit=1,wait_seconds=0):
        guarded()
        probe=db('platform_outputs',{'id':'in.('+','.join(t['id'] for t in SCOPE)+')','select':'id,updated_at','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','output_status':'eq.In Production','limit':10},9)
        need({(x['id'],ts(x['updated_at'])) for x in probe}=={(x['id'],ts(x['revision'])) for x in SCOPE},'drift')
        need(FALLBACK_SMALL_WATERMARK_DRIVE_ID=='1WQyd5W1__HkaEkWyC38IMErW8702Rd4u','brand')
        mark,_=GoogleDriveClient().download_file(FALLBACK_SMALL_WATERMARK_DRIVE_ID,timeout=60)
        uploader=R2UploadClient();results={}
        for n,plan in PLANS.items():
            folder=base/n
            clips=[]
            for i,(pos,label,rid,fid,name,sha) in enumerate(plan,1):
                guarded()
                raw=(folder/f'{pos:02d}.jpg').read_bytes()
                need(hashlib.sha256(raw).hexdigest()==sha,'draft_changed')
                jpeg=letter_jpeg_bytes(ng._prepare_body_jpeg(raw),label)
                final=apply_watermark_bytes(jpeg,mark,output_format='jpeg')
                ng._image_proof(final)
                url,digest=ng._stage(uploader,final,PARENTS[n])
                need(ng._image_proof(final)==digest and url.startswith('https://media.chicagoshining.com/') and url.endswith(digest+'.jpg'),'staged')
                res=requests.get(url,timeout=30,allow_redirects=False)
                need(res.status_code==200 and res.content==final,'public_readback')
                c=ng._clip({'asset_name':name,'source_asset_id':rid,'source':'verified_owned_catalog_legacy_recovery','original_source_sha256':sha},i,rid,fid,url,digest,i==1)
                clips.append(c)
                (folder/f'brand-{i:02d}.jpg').write_bytes(final)
            (folder/'package.json').write_text(compact(clips),encoding='utf8')
            results[n]=len(clips)
        print('ISSUE4630_FRESH_DRAFTS_OUTCOME='+compact(dict(scope=IDS,results=results,db_provider_budgets=m,output_writes=0,provider_writes=0,retry_authorized=False)),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();test()
    if not a.self_test:main()
