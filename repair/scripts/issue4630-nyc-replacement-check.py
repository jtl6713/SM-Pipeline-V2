"""One-off #4630 current-visible Instagram source and owner media audit.
No database/output/provider mutations. A negative result never authorizes retry.
"""
import argparse,datetime as dt,hashlib,io,json,os,re,threading,unicodedata,importlib.util
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
SCOPE=[{"n":9037,"title":"Hudson River waterfront views","caption":"Sailboats, glass towers and a skyline reflected in the Hudson. Which view would make you stop along the waterfront?","tags":"#HudsonRiver #NYCWaterfront #Manhattan #NYShining","images":[{"name":"Hudson-River-7","rid":"reckvharVk2tNoqhK","fid":"1DIQTqWms9suI1Bw1uEhGm-6J3CGzn-pf","subjects":"Hudson River, Manhattan skyline, piers, boats, waterfront buildings","sha":"4690a68ad002a8407078c1e3d5b69d75b796ddc1eaa45516832530417d5df710","bytes":358778},{"name":"Hudson-River-10","rid":"recefAiFFYre581vY","fid":"1gpVcr7S52EaPB3FBUXOzEYKA5P6oPjUD","subjects":"skyscrapers, waterfront, river, sailboats, boats, cranes, modern glass buildings, skyline","sha":"be0c583d28990437ba2e6bfbea3779239e95b0bb329d8fba3355acbefff5d311","bytes":545467},{"name":"Hudson-River-8","rid":"recaakTmEQpm1U72H","fid":"1hxf_cKDxRawW6R2kHLOqd45Q1m0QcOy3","subjects":"skyline, skyscrapers, waterfront, river, building reflections","sha":"c3c06a2c73285f1883a7e0403bff2b2d03b527e9dacba83885cf53b0772aef9a","bytes":322033},{"name":"Hudson-River-9","rid":"recekqYlCDBd5kgOf","fid":"1faREh_bfunuvyxJ0gDpk4BThTpTvrJLn","subjects":"skyline, skyscrapers, One World Trade Center, river, waterfront, city lights","sha":"cbaf8be3a7d15a1ef99df9bbc744ff820a74216f3a8157552576cb0e72890af8","bytes":340831}]},{"n":9051,"title":"Along the High Line","caption":"Follow the old rails through grasses and flowers, past benches and rooftops, to a view of the Hudson. Which stretch of the High Line is your favorite?","tags":"#HighLine #NYCParks #Manhattan #NYShining","images":[{"name":"NYC-Highline-6","rid":"rec9MdgGviNt4XQ15","fid":"1YpuC4YRSAuijSPxCw8xkV5I3hj8kYtpe","subjects":"railway tracks, people, buildings, plants, walkway, benches","sha":"be71aa29eda42dfa3c856ef6212c30bf26a51974e2204fc8462ad7b98b564832","bytes":355053},{"name":"NYC-Highline-1","rid":"recAt688oKcrtDX5f","fid":"1yTfHSdZ-VMuDmhg2mNrw9kVDNvcoFyhT","subjects":"High Line, flowers, urban buildings, street, railing, sky","sha":"1d1f265dba371aa811ea68ee939ec014a3a602eb4f328b4a3331a86d96c4bdd0","bytes":392318},{"name":"NYC-Highline-7","rid":"rec146XaoicJSyx3N","fid":"1dSlAieeDpC7yvX2etqhSd_YwRGHAKSer","subjects":"elevated park walkway, buildings, railings, people (unidentifiable), ornamental grasses","sha":"23565564ccc5b605843f92ca7a696f0297475b19a1e5841d40f9dd673490e7ee","bytes":548579},{"name":"NYC-Highline-10","rid":"rec3QvYBI68qbQB6x","fid":"1n_TQ6NuHDP2jbx8cdqsVBqJ69KRbGJcr","subjects":"elevated park, walkway, benches, plants, modern buildings, glass facade","sha":"6821aa8806d8b907f779c129743a62c4d5369ad9782b6daddfdd924a970174df","bytes":360029},{"name":"NYC-Highline-5","rid":"rec3lzTlHzzvO4N9H","fid":"1izjWBwBaijNXCptami0dO36fMfc_kSwn","subjects":"park, elevated walkway, plants, buildings, people","sha":"60d9cd396fa3a2b674a3993d4947c6806dab09161584919e6dbf8dbb41a549f4","bytes":541005},{"name":"NYC-Highline-9","rid":"rec0eAZXvaxLIO3rx","fid":"1XoFjVmpql89Xu-GELdORORt-bx2dZQ6V","subjects":"elevated park walkway, old rail tracks, skyscrapers, benches, pedestrians","sha":"d4193141482a853b0093fa94e2d0369f466dc83274a53d1c674f999dc10f1cce","bytes":490510},{"name":"NYC-Highline-8","rid":"rec5b7wvjeXs0lBpY","fid":"1P1_dDWkkupETekT5hPXk5HGC12YMRh1Z","subjects":"High Line, city buildings, pedestrians, streets, rooftops","sha":"fa451aaacb5e636b88eea5d8b3c81602815ca8fa22907f16715974a382f306a4","bytes":402652},{"name":"NYC-Highline-3","rid":"rec1FjO82dE1F2Ll0","fid":"1933S3AWFUiRNh0USoz0tok2tpgZP4g_w","subjects":"cityscape, High Line, Hudson River, buildings, streets, skyline, waterfront, sunset sky","sha":"beb0b6fb92d9c4106e3e79f5f60013af980a9d605ee7eb6e50b53012124dd5a9","bytes":415366}]},{"n":9875,"title":"Brooklyn Bridge from four angles","caption":"Start with the full span, then look closer at the stone towers and the lines of the cables. Swipe through to see the arches lit up.","tags":"#BrooklynBridge #EastRiver #NYCArchitecture #NYShining","images":[{"name":"Brooklyn-Bridge-6","rid":"recAsF9yu8S5A1Ezq","fid":"12t8H_8Z2brmWOMAmm72rJ5cpV0TbVELv","subjects":"Brooklyn Bridge, stone bridge tower, suspension cables, East River, Manhattan skyscrapers, wate","sha":"84ed70221a61eb2618989d810dd5f48397198c382ae05689f5fc9a52fea7dbd6","bytes":494537},{"name":"Brooklyn-Bridge-4","rid":"recAEzYkErmqln40x","fid":"1MPcgvivpc5c_cZz3Sf8i4Ag5lFT28nwc","subjects":"Brooklyn Bridge tower, stone bridge architecture, suspension cables, American flag, blue sky, f","sha":"9b2b26bc2652391dab21cb704a5f6d9c7d956e04e82d8dae9922b3da582b8754","bytes":703681},{"name":"Brooklyn-Bridge-11","rid":"recYc2ARswYSn4ojX","fid":"1mI425AXufWCuVecDkGwiIpzCVLT140rP","subjects":"Brooklyn Bridge, Lower Manhattan skyline, One World Trade Center, East River, ice on water, cit","sha":"a973fe26122bcda565899bb3c6709fa5fa8f8ef7786e73c383453ec841b8ef1d","bytes":288774},{"name":"Brooklyn-Bridge-8","rid":"recFkVUdMurWRWMP0","fid":"1PCqFBuUbLGo9g60RrtuXEyEX0A_Ok8te","subjects":"Brooklyn Bridge stone tower, bridge suspension cables, illuminated arches, pedestrian walkway, ","sha":"f02f8d369b002b44f1652243331f483880eabbe8066469646d0dc26cd6916f9a","bytes":259019}]}]
IDS=[9037,9051,9875]
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
PROFILES={'63c2e81b-0cd1-423d-a033-11366e69bdee':'NYC_'}
SETTINGS={'META_GRAPH_API_VERSION':'recUsExLNk9dinsg2','NYC_META_GRAPH_API_ACCESS_TOKEN':'recqXts7S5UqeHo8R','NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recDlfIDfRbpNjh2h'}
SINCE=dt.datetime(2026,11,1,tzinfo=dt.timezone.utc)
LIMIT={'db_calls':3,'db_rows':220,'db_bytes':256*1024,'graph_gets':15,'source_gets':188,'provider_gets':1500,'image_bytes':512*1024*1024}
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
    need([t['n'] for t in SCOPE]==IDS and len({x['sha'] for t in SCOPE for x in t['images']})==16,'scope')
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
    def guarded():governor_guard(governor)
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
    with governor.resource_slot('recovery_media_stage',key='issue4630-nyc-replacement-check',limit=1,wait_seconds=0):
        r=db('engagement_settings',{'airtable_record_id':'in.('+','.join(SETTINGS.values())+')','select':'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active','limit':4},3)
        v={x['name']:x['value'] for x in r if SETTINGS.get(x['name'])==x['airtable_record_id'] and x['source']=='pipeline' and x['active']=='true' and x['value']};need(set(v)==set(SETTINGS),'config_identity')
        vers=v['META_GRAPH_API_VERSION'];need(re.fullmatch(r'v\d{1,2}\.\d',vers),'graph_version')
        from integrations.google_drive import GoogleDriveClient
        drive=GoogleDriveClient();src={}
        for t in SCOPE:
            for a in t['images']:
                guarded();data,mime=drive.download_file(a['fid'],timeout=60)
                need(mime=='image/jpeg' and hashlib.sha256(data).hexdigest()==a['sha'],'revision')
                src[a['rid']]=hashing.fingerprints(data)
        results=[];accounts=[]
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
            incomplete=sum(not ok for p,us,ok in albums.values())+sum(x is None for x in rh.values())
            accounts.append({'profile':profile,'owner_verified':True,'complete':complete,'posts':len(posts),'remote_images':len(rh),'unavailable_or_incomplete':incomplete})
            for t in SCOPE:
                hits=set();peak=0;exact=False;full=False
                for post,remote,ok in albums.values():
                    cap=norm(post.get('caption'))
                    exact |= cap in (norm(t['caption']),norm(t['caption']+' '+t['tags']))
                    edges=[[j for j,u in enumerate(remote) if rh.get(u) and hashing.strict(src[a['rid']],rh[u]['hash'])] for a in t['images']]
                    hits.update(i+1 for i,e in enumerate(edges) if e)
                    peak=max(peak,hashing.matching(edges,0,set()))
                    full |= len(remote)==len(edges) and all(i in e for i,e in enumerate(edges))
                results.append(dict(n=t['n'],positions_seen=sorted(hits),max_same_album=peak,ordered=full,caption=exact))
        print('ISSUE4630_NYC_REPLACEMENTS_OUTCOME='+compact({'read_only':True,'scope':IDS,'accounts':accounts,'results':results,'db_provider_budgets':m,'output_writes':0,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'video_renders':0,'historical_nonpublication_proved':False,'retry_authorized':False}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();test()
    if not a.self_test:main()
