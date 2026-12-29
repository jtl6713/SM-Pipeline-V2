"""Exact owned-photo staging for ten retired originals. No publishing calls."""
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
import importlib.util,unicodedata
import argparse,datetime as dt,hashlib,io,json,os,re,threading
from pathlib import Path
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
IDS=[8277,9037,9051,9171,9318,9875,9908,9919,9934,10216]
SCOPE=[{"n":8277,"rev":"2026-12-29 05:54:49.352061+00","id":"64532f36-13d4-4df7-a835-e894153672b6","rid":"recIsQOyT3b139ySl"},{"n":9037,"rev":"2026-12-29 05:54:49.352061+00","id":"24769b1f-3b69-4b7b-add3-bb47f3f2f329","rid":"recRBQgb6cTewTJvv"},{"n":9051,"rev":"2026-12-29 05:54:49.352061+00","id":"529d99c8-9cd1-4878-b869-acb1cc261ed0","rid":"rectaRkYWdWj1DJou"},{"n":9171,"rev":"2026-12-29 05:54:49.352061+00","id":"87de61e3-f7cd-4226-966f-e8156b2fd4de","rid":"recGMGutkv25SbMbe"},{"n":9318,"rev":"2026-12-29 05:54:49.352061+00","id":"138f5fdf-2710-456c-817b-e1c81cbec418","rid":"rec6K2spC0fZEFpkX"},{"n":9875,"rev":"2026-12-29 05:54:49.352061+00","id":"be0ff358-5884-4b1f-8344-8270b5c0e5df","rid":"recDqAoP8BCeQfKKu"},{"n":9908,"rev":"2026-12-29 05:54:49.352061+00","id":"d472f083-1883-4568-8e07-539f920eccb8","rid":"recweABtPaHMMmovC"},{"n":9919,"rev":"2026-12-29 05:54:49.352061+00","id":"814cb1d2-ae81-432f-85df-b4909c29f862","rid":"rec6NLq5oW1m5h57u"},{"n":9934,"rev":"2026-12-29 05:54:49.352061+00","id":"97e63617-0b38-41bc-a01c-479192c1520d","rid":"recfwQHCbt0EvSLNY"},{"n":10216,"rev":"2026-12-29 05:54:49.352061+00","id":"a52b4a9d-954a-4e6f-a404-66ca3dfb51f3","rid":"recmocnmj0BrQv7p1"}]
PARENTS={"8277":"rechNK46opxxg0AoF","9037":"recfraTmhivy9gJhA","9051":"recJ4pFCfElkx6yBk","9171":"rec6v0tqTGlUxTcau","9318":"recvWXmza4SZ0RoGK","9875":"rec0Sz4YnfikBnS35","9908":"reczp6xE1Gk0Ghcxm","9919":"rec1QNRThPWKqwFh6","9934":"recONqBt6X1WAMlRH","10216":"recRj2lzkLv6cOK2i"}
PLAN=[[8277,"rechhpsu9v42Rk89p","recpNlNn6U6eq0M9r"],[8277,"reccqlSsdFW4k5rc3","recpNlNn6U6eq0M9r"],[8277,"recBOMT5QwhVc7OgU","recpNlNn6U6eq0M9r"],[8277,"recHi77HuixtLIYCs","recpNlNn6U6eq0M9r"],[9037,"recDqFW50Au6Junbt","recgtK8Z7eNADNtVy"],[9037,"recbE18CH9CjYhNL8","recgtK8Z7eNADNtVy"],[9037,"recf28QotzzuAKbbN","recgtK8Z7eNADNtVy"],[9037,"rec84zrD7HJyvOs7y","recgtK8Z7eNADNtVy"],[9037,"recnT4CqIbtYLwfiw","recgtK8Z7eNADNtVy"],[9051,"recT7gohwbhkJ8HsN","recgtK8Z7eNADNtVy"],[9051,"rec768KX9tuam3c0q","recgtK8Z7eNADNtVy"],[9051,"recPIObJ4A5itS8wN","recgtK8Z7eNADNtVy"],[9051,"receaa64lQT0odrSX","recgtK8Z7eNADNtVy"],[9051,"rec3mHP1LeF9HBMUf","recgtK8Z7eNADNtVy"],[9171,"rec9TbqZND6HpIGVn","recgtK8Z7eNADNtVy"],[9171,"rec6R8cq8bRQmGiZx","recgtK8Z7eNADNtVy"],[9171,"rec9khUF1tcEVqwaq","recgtK8Z7eNADNtVy"],[9318,"rece7Qjkv4nJsvFii","recgtK8Z7eNADNtVy"],[9318,"recciaNFFv2qmWvGz","recgtK8Z7eNADNtVy"],[9318,"recv4kDroNRBqbx50","recgtK8Z7eNADNtVy"],[9318,"rec1ljCVu3aasUBqf","recgtK8Z7eNADNtVy"],[9318,"recDSo6VFREnFlTOQ","recgtK8Z7eNADNtVy"],[9875,"recuhOc4ACldiX3m4","recgtK8Z7eNADNtVy"],[9875,"recTY1rzYykQWdcvC","recgtK8Z7eNADNtVy"],[9875,"recxYSsfCsqm3XauM","recgtK8Z7eNADNtVy"],[9875,"recKnodaL0AFCiyJk","recgtK8Z7eNADNtVy"],[9875,"recR34nILpKDepB4u","recgtK8Z7eNADNtVy"],[9908,"rec6tRaLkqRKFHKvA","recgtK8Z7eNADNtVy"],[9908,"recfaHMl8nIbFRt7U","recgtK8Z7eNADNtVy"],[9908,"recUSgVj3CNsyXl1e","recgtK8Z7eNADNtVy"],[9908,"recVUoKrTxa0nyigJ","recgtK8Z7eNADNtVy"],[9908,"rec9gfdOrVcb5gh5i","recgtK8Z7eNADNtVy"],[9919,"rec1KW8dPLqAScPb1","recgtK8Z7eNADNtVy"],[9919,"recFMKwDf7R4lKVpI","recgtK8Z7eNADNtVy"],[9919,"recIYWk3jEdgxj9Sv","recgtK8Z7eNADNtVy"],[9919,"rec6isdKhw6NKToYY","recgtK8Z7eNADNtVy"],[9919,"reczvj9tkZkFIMhLA","recgtK8Z7eNADNtVy"],[9934,"recKS9sFcZZiFkUd6","recgtK8Z7eNADNtVy"],[9934,"recWLeX5COlWz38cM","recgtK8Z7eNADNtVy"],[9934,"recwNbEuoQRNCBUXv","recgtK8Z7eNADNtVy"],[9934,"reckdavaLs3xu486Z","recgtK8Z7eNADNtVy"],[9934,"recROyyW6XLXPu7nW","recgtK8Z7eNADNtVy"],[10216,"recBombYsQCBkQ8PA","recF7UAn0LkMZZrWZ"],[10216,"reckAW4YxXN2JvbvQ","recF7UAn0LkMZZrWZ"],[10216,"recpTuLYvpxspzrG1","recF7UAn0LkMZZrWZ"],[10216,"recEI4CjXOYufSO4c","recF7UAn0LkMZZrWZ"],[10216,"recPUiF5kq2sbGVv1","recF7UAn0LkMZZrWZ"]]
PROFILES={"65e9071a-d2fd-4898-88a4-111bf8a3bfb5":"MIAMI_","63c2e81b-0cd1-423d-a033-11366e69bdee":"NYC_","aa4b857d-e588-46aa-97ba-77cdd3c25dff":"LA_"}
SETTINGS={'META_GRAPH_API_VERSION':'recUsExLNk9dinsg2','NYC_META_GRAPH_API_ACCESS_TOKEN':'recqXts7S5UqeHo8R','NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recDlfIDfRbpNjh2h','LA_META_GRAPH_API_ACCESS_TOKEN':'recr8FNuhSU9qGS01','LA_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recow1qgZiNQSzAgP','MIAMI_META_GRAPH_API_ACCESS_TOKEN':'recYzVIQ4nYA46HzV','MIAMI_INSTAGRAM_BUSINESS_ACCOUNT_ID':'reckEjqg7uyTnPpeC'}
SINCE=dt.datetime(2026,11,1,tzinfo=dt.timezone.utc)
LIMIT={'db_calls':3,'db_rows':220,'db_bytes':256*1024,'graph_gets':33,'source_gets':188,'provider_gets':1500,'image_bytes':512*1024*1024}

def need(x,m):
    if not x:raise RuntimeError(m)
def ts(s):return dt.datetime.fromisoformat(str(s).replace('Z','+00:00'))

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
    need([x['n'] for x in SCOPE]==IDS and len(set(IDS))==10,'scope')
    need(len(PLAN)==len(set(x[1] for x in PLAN))<=50,'assets')
    need(all(2<=sum(x[0]==n for x in PLAN)<=5 and PARENTS[str(n)] for n in IDS),'profile')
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

    base=Path.home()/'Pictures'/'Factory-Replacements-4630-20261229-Crops'
    with governor.resource_slot('recovery_media_stage',key='issue4630-new-ten',limit=1,wait_seconds=0):
        probe=db('platform_outputs',{'id':'in.('+','.join(t['id'] for t in SCOPE)+')','select':'id,updated_at','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','output_status':'eq.Skipped','limit':10},10)
        need({(x['id'],ts(x['updated_at'])) for x in probe}=={(x['id'],ts(x['rev'])) for x in SCOPE},'retirement_drift')
        assets=db('media_assets',{'airtable_record_id':'in.('+','.join(x[1] for x in PLAN)+')','active':'eq.true','asset_status':'eq.Available','do_not_use':'eq.false','media_class':'eq.Image','select':'airtable_record_id,asset_name,google_drive_file_id,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id','limit':50},len(PLAN))
        byid={r['airtable_record_id']:r for r in assets}
        need(all(byid[r]['rights']=='Owned' and byid[r]['profile']==p and byid[r]['google_drive_file_id'] for _,r,p in PLAN),'ownership')
        r=db('engagement_settings',{'airtable_record_id':'in.('+','.join(SETTINGS.values())+')','select':'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active','limit':8},7)
        v={x['name']:x['value'] for x in r if SETTINGS.get(x['name'])==x['airtable_record_id'] and x['source']=='pipeline' and x['active']=='true' and x['value']};need(set(v)==set(SETTINGS),'config_identity')
        vers=v['META_GRAPH_API_VERSION'];need(re.fullmatch(r'v\d{1,2}\.\d',vers),'graph_version')
        from PIL import ImageOps
        base.mkdir(exist_ok=False)
        drive=GoogleDriveClient()
        mark,_=drive.download_file(FALLBACK_SMALL_WATERMARK_DRIVE_ID,timeout=60)
        uploader=R2UploadClient()
        results={}
        for n,rid,p in PLAN:
            guarded()
            row=byid[rid]
            fid=row['google_drive_file_id']
            try:
                raw,_=drive.download_file(fid,timeout=45)
                with Image.open(io.BytesIO(raw)) as im:
                    need(im.width*im.height<=60000000 and min(im.size)>=720,'source_geometry')
                    frame=ImageOps.fit(ImageOps.exif_transpose(im).convert('RGB'),(1080,1350),method=Image.Resampling.LANCZOS)
                    buf=io.BytesIO()
                    frame.save(buf,'JPEG',quality=94)
                jpeg=ng._prepare_body_jpeg(buf.getvalue())
                final=apply_watermark_bytes(jpeg,mark,output_format='jpeg')
                sha=ng._image_proof(final)
            except Exception as exc:
                print('source_unavailable',n,rid,type(exc).__name__,flush=True)
                continue
            url,digest=ng._stage(uploader,final,PARENTS[str(n)])
            need(sha==digest and url.startswith('https://media.chicagoshining.com/') and url.endswith(digest+'.jpg'),'staged')
            res=requests.get(url,timeout=30,allow_redirects=False)
            need(res.status_code==200 and res.content==final,'public_readback')
            folder=base/str(n)
            folder.mkdir(exist_ok=True)
            (folder/(rid+'.jpg')).write_bytes(final)
            proof=dict(name=row['asset_name'],fid=fid,rid=rid,url=url,sha256=sha,original=hashlib.sha256(raw).hexdigest())
            (folder/(rid+'.json')).write_text(compact(proof),encoding='utf8')
            results[n]=results.get(n,0)+1
        accounts=[]
        overlap=[]
        groups={8277:'65e9071a-d2fd-4898-88a4-111bf8a3bfb5',9037:'63c2e81b-0cd1-423d-a033-11366e69bdee',9051:'63c2e81b-0cd1-423d-a033-11366e69bdee',9171:'63c2e81b-0cd1-423d-a033-11366e69bdee',9318:'63c2e81b-0cd1-423d-a033-11366e69bdee',9875:'63c2e81b-0cd1-423d-a033-11366e69bdee',9908:'63c2e81b-0cd1-423d-a033-11366e69bdee',9919:'63c2e81b-0cd1-423d-a033-11366e69bdee',9934:'63c2e81b-0cd1-423d-a033-11366e69bdee',10216:'aa4b857d-e588-46aa-97ba-77cdd3c25dff'}
        for profile,prefix in PROFILES.items():
            owner=v[prefix+'INSTAGRAM_BUSINESS_ACCOUNT_ID'];token=v[prefix+'META_GRAPH_API_ACCESS_TOKEN'];need(re.fullmatch(r'\d{6,30}',owner),'provider_owner_config')
            root='https://graph.facebook.com/'+vers+'/'+owner
            identity=get_graph(root,token,{'fields':'id'})
            if not isinstance(identity,dict) or str(identity.get('id'))!=owner:
                accounts.append({'profile':profile,'owner_verified':False});continue
            posts=[];seen=set();after=None;complete=False
            for i in range(10):
                p={'fields':'id,caption,media_type,timestamp,media_url,children.limit(20){id,media_type,media_url}','limit':100}
                if after:p['after']=after
                data=get_graph(root+'/media',token,p)
                if not isinstance(data,dict) or not isinstance(data.get('data'),list):break
                old=False
                for item in data['data']:
                    need(isinstance(item,dict) and re.fullmatch(r'\d{6,30}',str(item.get('id',''))) and item.get('timestamp'),'provider_item_identity')
                    if item['id'] in seen:continue
                    seen.add(item['id'])
                    if ts(item['timestamp'])<SINCE:old=True;continue
                    posts.append(item)
                pg=data.get('paging',{})
                if not pg.get('next') or old:complete=True;break
                cursor=pg.get('cursors',{}).get('after')
                if not cursor or cursor==after:break
                after=cursor
            # Include still images across all currently visible formats, not video thumbnails.
            albums={p['id']:(p,*album(p)) for p in posts}
            remote_urls=sorted({u for p,us,ok in albums.values() for u in us})
            if len(remote_urls)+m['provider_gets']>LIMIT['provider_gets']:
                accounts.append({'profile':profile,'owner_verified':True,'complete':False,'reason':'remote_image_count_budget','posts':len(posts)});continue
            with ThreadPoolExecutor(max_workers=6) as pool:rh=dict(zip(remote_urls,pool.map(lambda u:photo(u,False),remote_urls)))
            for u in list(rh):
                if rh[u] is None:rh[u]=photo(u,False)
            incomplete=sum(not ok for p,us,ok in albums.values())+sum(x is None for x in rh.values())
            accounts.append({'profile':profile,'owner_verified':True,'complete':complete,'posts':len(posts),'remote_images':len(rh),'unavailable_or_incomplete':incomplete})
            for n,rid,_ in PLAN:
                file=base/str(n)/(rid+'.jpg')
                if groups[n]!=profile or not file.is_file():continue
                fp=hashing.fingerprints(file.read_bytes())
                if any(hashing.strict(fp,x['hash']) for x in rh.values() if x):
                    overlap.append(rid)
            keys=sorted(hashlib.sha256(' '.join((item.get('caption') or '').casefold().split()).encode()).hexdigest() for item in posts)
            (base/(prefix+'caption-hashes.json')).write_text(compact(keys))
        print('ISSUE4630_FRESH_DRAFTS_OUTCOME='+compact(dict(scope=IDS,accounts=accounts,overlap=overlap,results=results,db_provider_budgets=m,output_writes=0,provider_writes=0,retry_authorized=False)),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();test()
    if not a.self_test:main()
