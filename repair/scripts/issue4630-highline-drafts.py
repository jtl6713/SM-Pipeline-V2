"""One-off #4630 current-visible Instagram source and owner media audit.
No database/output/provider mutations. A negative result never authorizes retry.
"""
import argparse,datetime as dt,hashlib,io,json,os,re,threading,unicodedata,importlib.util
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
SCOPE=[{"n":8277,"id":"64532f36-13d4-4df7-a835-e894153672b6","profile":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","title":"Metromover Hack","revision":"2026-11-21 23:56:09.739121+00","expected":4,"slide_count":4},{"n":9037,"id":"24769b1f-3b69-4b7b-add3-bb47f3f2f329","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Hudson River Sunset Spots","revision":"2026-11-21 23:56:09.770419+00","expected":4,"slide_count":12},{"n":9051,"id":"529d99c8-9cd1-4878-b869-acb1cc261ed0","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"High Line Fall Plants","revision":"2026-11-21 23:56:09.773661+00","expected":8,"slide_count":16},{"n":9171,"id":"87de61e3-f7cd-4226-966f-e8156b2fd4de","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Hudson River Park Sunset Guide","revision":"2026-11-21 23:56:09.778936+00","expected":8,"slide_count":16},{"n":9875,"id":"be0ff358-5884-4b1f-8344-8270b5c0e5df","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Brooklyn Bridge Sunrise Frame","revision":"2026-11-21 23:56:09.861776+00","expected":4,"slide_count":8},{"n":9908,"id":"d472f083-1883-4568-8e07-539f920eccb8","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"High Line Art Now","revision":"2026-11-21 23:56:09.874303+00","expected":8,"slide_count":8},{"n":9919,"id":"814cb1d2-ae81-432f-85df-b4909c29f862","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Chinatown Noodles Three Ways","revision":"2026-11-21 23:56:09.883374+00","expected":8,"slide_count":16},{"n":9934,"id":"97e63617-0b38-41bc-a01c-479192c1520d","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","title":"Times Square Blue Hour","revision":"2026-11-21 23:56:09.887046+00","expected":4,"slide_count":4},{"n":10216,"id":"a52b4a9d-954a-4e6f-a404-66ca3dfb51f3","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","title":"Little Tokyo Vs Arts District","revision":"2026-11-21 23:56:09.923561+00","expected":7,"slide_count":14}]
IDS=[8277,9037,9051,9171,9875,9908,9919,9934,10216]
RAW=[{"name":"Chelsea - New York 1","rid":"recy732mBeiIdQR9F","fid":"1VRtroztJ-412DfKPTWCwxb6-elRehPqF","p":"recgtK8Z7eNADNtVy"},{"name":"Chelsea - New York 3","rid":"rechu9pZZ6qIQrimj","fid":"1Ato65ANHx0W35gYPcaqubErJn4rAH2C3","p":"recgtK8Z7eNADNtVy"},{"name":"Chelsea - New York 4","rid":"recPhcxUWpVN7jtGU","fid":"13kcXbPognT3g0FAu7OzP-qnLwVqjqLw3","p":"recgtK8Z7eNADNtVy"},{"name":"Meatpacking District 2","rid":"recCQA55cMAXaCrG3","fid":"1mAPOy4zlzFMjb4PSzvJYLA-zRvlsEScM","p":"recgtK8Z7eNADNtVy"},{"name":"Meatpacking District 5","rid":"recUSgVj3CNsyXl1e","fid":"1FhHf5ISJ6L9RwxCvrEsp2aRFlbq-TuF4","p":"recgtK8Z7eNADNtVy"},{"name":"Meatpacking District 7","rid":"recGv5AJYFJGEbUfa","fid":"1dvTyLu9q6-qQz6IbO7CEHAJ8uU3ZaCdD","p":"recgtK8Z7eNADNtVy"},{"name":"Meatpacking District 9","rid":"recbhE2qEDlEq16oY","fid":"1BhlYA08cJw1V0Fw3dba3Ia3Il6U6pLrI","p":"recgtK8Z7eNADNtVy"}]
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
    with governor.resource_slot('recovery_media_stage',key='issue4630-highline-drafts',limit=1,wait_seconds=0):
        fields='id,output_number,airtable_record_id,content_profile_id,output_title,updated_at,platform,platform_output_type,output_status,do_not_publish,auto_publish_enabled,published_at,platform_post_url,output_caption,selected_clip_count'
        outputs=db('platform_outputs',{'id':'in.('+','.join(x['id'] for x in SCOPE)+')','select':fields,'limit':10},9)
        byid={o['id']:o for o in outputs}
        for t in SCOPE:
            o=byid[t['id']]
            need(o['output_number']==t['n'] and o['content_profile_id']==t['profile'] and o['output_title']==t['title'] and ts(o['updated_at'])==ts(t['revision']) and o['platform']=='Instagram' and o['platform_output_type']=='Instagram Carousel' and o['output_status']=='In Production' and o['do_not_publish'] is True and o['auto_publish_enabled'] is False and not o['published_at'] and not o['platform_post_url'] and o['selected_clip_count']==t['expected'],'output_drift')
        sf='id,airtable_record_id,current_order,updated_at,ig_child_container_id,outputs:fields->PO_Output_ID,link:fields->"Platform Output",url:fields->>"Final Image URL",drive:fields->>Asset_4x5_File_URL,review:fields->>"Review Status",shared:fields->>Shared_Asset_Approved'
        slides=db('carousel_slides',{'deleted_from_carousel':'eq.false','or':'('+','.join('fields->PO_Output_ID.cs.['+str(n)+']' for n in IDS)+')','select':sf,'limit':99},98)
        rows={n:[] for n in IDS}
        for s in slides:
            n=s['outputs'][0];need(s['outputs']==[n] and n in rows and not s['ig_child_container_id'] and s['review']=='Final Approved' and s['shared']=='true','slide_identity')
            rows[n].append(s)
        for t in SCOPE:
            need(len(rows[t['n']])==t['slide_count'] and all(s['link']==[byid[t['id']]['airtable_record_id']] for s in rows[t['n']]),'active_slide_membership')
        r=db('engagement_settings',{'airtable_record_id':'in.('+','.join(SETTINGS.values())+')','select':'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active','limit':8},7)
        v={x['name']:x['value'] for x in r if SETTINGS.get(x['name'])==x['airtable_record_id'] and x['source']=='pipeline' and x['active']=='true' and x['value']};need(set(v)==set(SETTINGS),'config_identity')
        vers=v['META_GRAPH_API_VERSION'];need(re.fullmatch(r'v\d{1,2}\.\d',vers),'graph_version')
        urls=sorted({s['url'] for s in slides if accepted_source(s['url'])})
        with ThreadPoolExecutor(max_workers=6) as pool:src=dict(zip(urls,pool.map(lambda u:photo(u,True),urls)))
        from integrations.google_drive import GoogleDriveClient
        from PIL import ImageOps
        profiles={'NYC_':'recgtK8Z7eNADNtVy','LA_':'recF7UAn0LkMZZrWZ','MIAMI_':'recpNlNn6U6eq0M9r'}
        for chunk in [RAW]:
            assets=db('media_assets',{'airtable_record_id':'in.('+','.join(a['rid'] for a in chunk)+')','active':'eq.true','asset_status':'eq.Available','do_not_use':'eq.false','select':'airtable_record_id,google_drive_file_id,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id','limit':50},len(chunk))
            need({(r['airtable_record_id'],r['google_drive_file_id'],r['profile']) for r in assets if r['rights']=='Owned'}=={(a['rid'],a['fid'],a['p']) for a in chunk},'owned')
        drive=GoogleDriveClient()
        base=Path.home()/'Pictures'/'Factory-Drafts-4630-20261228-195939'
        need((base/'8277'/'draft.json').is_file() and all(not (base/str(n)).exists() for n in [9051,9908]),'resume_state')
        results=[];accounts=[]
        for profile,prefix in PROFILES.items():
            if prefix!='NYC_':continue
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
            incomplete=sum(not ok for p,us,ok in albums.values())+sum(x is None for x in rh.values())
            accounts.append({'profile':profile,'owner_verified':True,'complete':complete,'posts':len(posts),'remote_images':len(rh),'unavailable_or_incomplete':incomplete})
            if complete and any(x is None for x in rh.values()):
                for url in list(rh):
                    if rh[url] is None:rh[url]=photo(url,False)
                incomplete=sum(not ok for p,us,ok in albums.values())+sum(x is None for x in rh.values())
                accounts[-1]['unavailable_or_incomplete']=incomplete
            if incomplete or not complete:continue
            remoteprints=[v['hash'] for v in rh.values()]
            previous=[src.get(s['url']) for t in SCOPE if t['profile']==profile for s in rows[t['n']]]
            need(all(previous),'source_missing')
            exclude=remoteprints+[x['hash'] for x in previous]
            for topic in ['Chelsea','Meatpacking']:
                targets=[t for t in SCOPE if t['n']==(9051 if topic=='Chelsea' else 9908)]
                pool=[]
                for a in RAW:
                    if not a['name'].startswith(topic+' ') or a['p']!=profiles[prefix]:continue
                    guarded()
                    try:
                        data,mime=drive.download_file(a['fid'],timeout=45)
                        with Image.open(io.BytesIO(data)) as im:
                            if im.width*im.height>60000000:continue
                            im=ImageOps.exif_transpose(im).convert('RGB')
                            if min(im.size)<720:continue
                            frame=ImageOps.fit(im,(1080,1350),method=Image.Resampling.LANCZOS)
                            buf=io.BytesIO();frame.save(buf,'JPEG',quality=94)
                            b=buf.getvalue();fp=hashing.fingerprints(b)
                    except Exception:continue
                    if any(hashing.strict(fp,x) for x in exclude):continue
                    exclude.append(fp);pool.append((a,b))
                    if len(pool)>=sum(t['expected'] for t in targets):break
                for i,t in enumerate(targets):
                    group=pool[i::len(targets)][:t['expected']] if len(pool)>=4 and len(targets)>1 else (pool[:t['expected']] if i==0 else [])
                    if len(targets)>1 and len(pool)>8 and i==1:group=pool[4:]
                    if len(targets)>1 and len(pool)>8 and i==0:group=pool[:4]
                    n=t['n'];manifest=[]
                    if len(group)>=1:
                        dest=base/str(n);dest.mkdir()
                        for j,(a,b) in enumerate(group,1):
                            file=dest/f'{j:02d}.jpg';file.write_bytes(b);need(file.read_bytes()==b,'readback')
                            manifest.append(dict(position=j,asset=a['rid'],name=a['name'],sha256=hashlib.sha256(b).hexdigest()))
                        (dest/'draft.json').write_text(compact(dict(output=n,topic=topic,slides=manifest,status='draft_only_requires_editorial_review_and_branding')),encoding='utf8')
                    results.append([n,len(manifest),len(pool)])
        print('ISSUE4630_FRESH_DRAFTS_OUTCOME='+compact(dict(scope=IDS,accounts=accounts,results=results,folder=str(base),db_provider_budgets=m,output_writes=0,provider_writes=0,retry_authorized=False)),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();test()
    if not a.self_test:main()
