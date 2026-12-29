"""One-off #4630 current-visible Instagram source and owner media audit.
No database/output/provider mutations. A negative result never authorizes retry.
"""
import argparse,datetime as dt,hashlib,io,json,os,re,threading,unicodedata,importlib.util
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
SCOPE=[{"id":"64532f36-13d4-4df7-a835-e894153672b6","n":8277,"profile":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5"},{"id":"24769b1f-3b69-4b7b-add3-bb47f3f2f329","n":9037,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee"},{"id":"529d99c8-9cd1-4878-b869-acb1cc261ed0","n":9051,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee"},{"id":"87de61e3-f7cd-4226-966f-e8156b2fd4de","n":9171,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee"},{"id":"138f5fdf-2710-456c-817b-e1c81cbec418","n":9318,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee"},{"id":"be0ff358-5884-4b1f-8344-8270b5c0e5df","n":9875,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee"},{"id":"d472f083-1883-4568-8e07-539f920eccb8","n":9908,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee"},{"id":"814cb1d2-ae81-432f-85df-b4909c29f862","n":9919,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee"},{"id":"97e63617-0b38-41bc-a01c-479192c1520d","n":9934,"profile":"63c2e81b-0cd1-423d-a033-11366e69bdee"},{"id":"a52b4a9d-954a-4e6f-a404-66ca3dfb51f3","n":10216,"profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff"}]
IDS=[8277,9037,9051,9171,9318,9875,9908,9919,9934,10216]
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
PROFILES={"65e9071a-d2fd-4898-88a4-111bf8a3bfb5":"MIAMI_","63c2e81b-0cd1-423d-a033-11366e69bdee":"NYC_","aa4b857d-e588-46aa-97ba-77cdd3c25dff":"LA_"}
SETTINGS={'META_GRAPH_API_VERSION':'recUsExLNk9dinsg2','NYC_META_GRAPH_API_ACCESS_TOKEN':'recqXts7S5UqeHo8R','NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recDlfIDfRbpNjh2h','LA_META_GRAPH_API_ACCESS_TOKEN':'recr8FNuhSU9qGS01','LA_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recow1qgZiNQSzAgP','MIAMI_META_GRAPH_API_ACCESS_TOKEN':'recYzVIQ4nYA46HzV','MIAMI_INSTAGRAM_BUSINESS_ACCOUNT_ID':'reckEjqg7uyTnPpeC'}
SINCE=dt.datetime(2026,11,1,tzinfo=dt.timezone.utc)
LIMIT={'db_calls':3,'db_rows':220,'db_bytes':256*1024,'graph_gets':36,'source_gets':188,'provider_gets':1500,'image_bytes':512*1024*1024}
def need(x,m):
    if not x:raise RuntimeError(m)
def ts(s):return dt.datetime.fromisoformat(str(s).replace('Z','+00:00'))
def norm(t):return ' '.join(unicodedata.normalize('NFKC',str(t or '')).casefold().split())
def compact(o):return json.dumps(o,separators=(',',':'),ensure_ascii=True)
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
    need([x['n'] for x in SCOPE]==IDS and len({x['id'] for x in SCOPE})==10 and {x['profile'] for x in SCOPE}==set(PROFILES),'fixed_scope')
    need(len(ARCHIVES)==3 and set(ARCHIVES)==set(PROFILES.values()),'archive scope')
    print('EXPORT_SCOPE_PASS')
ARCHIVES={
    'NYC_':('newyorkshining','a25b8a788943b486f3f750f1081ccf8c050c17a0c92e2320e2020dd3cc50d371'),
    'MIAMI_':('miamishining','a763f401193cfa4808335f588d5684fcf9e3f6b2ebaa5fa7f36d62f07b6c430e'),
    'LA_':('losangelesshining','2efc784dba1d3e1153e704850731273283b45d5970d9f56d976c4f15144dea74'),
}
def main():
    import requests
    from dotenv import load_dotenv
    import importlib.util
    spec=importlib.util.spec_from_file_location('review',Path(__file__).with_name('issue4630-export-library.py'))
    review_module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(review_module)
    read_posts,reconcile,caption_key=review_module.read_posts,review_module.reconcile,review_module.caption_key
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
    m={k:0 for k in LIMIT};lock=threading.Lock()
    def tick(k,n=1):
        with lock:m[k]+=n;need(m[k]<=LIMIT[k],'budget_'+k)
    def guarded():governor_guard(governor)
    def db(table,params,n):
        guarded();tick('db_calls')
        with requests.get(PROJECT+'/rest/v1/'+table,headers=headers,params=params,timeout=25,allow_redirects=False) as r:
            need(r.status_code==200,'indexed_read');tick('db_bytes',len(r.content));v=r.json()
            need(isinstance(v,list) and len(v)==n,'exact_cardinality');tick('db_rows',len(v));return v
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
    with governor.resource_slot('recovery_media_stage',key='issue4630-export-provider',limit=1,wait_seconds=0):
        fields='id,output_number,content_profile_id,platform,platform_output_type,output_status,do_not_publish,auto_publish_enabled,published_at,platform_post_url,studio_scheduled_at,attempts:error_messages->>Publish_Attempt_Count,dispatch:error_messages->>Studio_Publish_Dispatch_Count,ambiguous:error_messages->P1_2340_Ambiguous_Child_Retry_Hold'
        outputs=db('platform_outputs',{'id':'in.('+','.join(x['id'] for x in SCOPE)+')','select':fields,'limit':11},10)
        byid={o['id']:o for o in outputs}
        for t in SCOPE:
            o=byid[t['id']]
            need(o['output_number']==t['n'] and o['content_profile_id']==t['profile'] and o['platform']=='Instagram' and o['platform_output_type']=='Instagram Carousel' and o['output_status']=='Ready for Review' and o['do_not_publish'] is True and o['auto_publish_enabled'] is False and not any(o[k] for k in ('published_at','platform_post_url','studio_scheduled_at')),'output_drift')
        history=db('platform_outputs',{'platform':'eq.Instagram','platform_output_type':'eq.Instagram Carousel','content_profile_id':'in.('+','.join(PROFILES)+')','publish_status':'eq.Published','and':'(published_at.gte.2026-11-01T00:00:00Z,published_at.lt.2026-12-01T00:00:00Z)','limit':67,'select':'output_number,content_profile_id,published_at,output_caption,mid:error_messages->>Platform_Media_ID,pid:error_messages->>Platform_Post_ID'},66)
        r=db('engagement_settings',{'airtable_record_id':'in.('+','.join(SETTINGS.values())+')','select':'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active','limit':8},7)
        v={x['name']:x['value'] for x in r if SETTINGS.get(x['name'])==x['airtable_record_id'] and x['source']=='pipeline' and x['active']=='true' and x['value']};need(set(v)==set(SETTINGS),'config_identity')
        vers=v['META_GRAPH_API_VERSION'];need(re.fullmatch(r'v\d{1,2}\.\d',vers),'graph_version')
        accounts=[]
        downloads=Path(r'C:\Users\Joe\Downloads')
        for profile,prefix in PROFILES.items():
            user,sha=ARCHIVES[prefix]
            archive=None
            for path in sorted(downloads.glob('instagram-'+user+'-2026-12-28-*.zip'))[:4]:
                if path.is_symlink() or path.stat().st_size>350000000:continue
                with path.open('rb') as src:
                    digest=hashlib.sha256()
                    for block in iter(lambda:src.read(1024*1024),b''):digest.update(block)
                    if digest.hexdigest()==sha:
                        archive=path
                        break
            published=[r for r in history if r['content_profile_id']==profile]
            ids={r['mid'] or r['pid']:r['output_number'] for r in published}
            need(len(ids)==len(published) and all(re.fullmatch(r'\d{6,30}',k or '') for k in ids),'receipt_identity')
            rows=[dict(n=r['output_number'],owner=profile,t=int(ts(r['published_at']).timestamp()),c=caption_key(r['output_caption'])) for r in published]
            review=None
            if archive:
                try:review=reconcile(read_posts(archive,user),rows,1793491200,1796083200)
                except (ValueError, KeyError):review={'inventory_balanced':False,'error':'incomplete_archive'}
            owner=v[prefix+'INSTAGRAM_BUSINESS_ACCOUNT_ID'];token=v[prefix+'META_GRAPH_API_ACCESS_TOKEN'];need(re.fullmatch(r'\d{6,30}',owner),'provider_owner_config')
            root='https://graph.facebook.com/'+vers+'/'+owner
            identity=get_graph(root,token,{'fields':'id'})
            if not isinstance(identity,dict) or str(identity.get('id'))!=owner:
                accounts.append({'profile':profile,'owner_verified':False});continue
            posts=[];seen=set();after=None;complete=False
            for i in range(10):
                p={'fields':'id,media_type,timestamp','limit':100}
                if after:p['after']=after
                data=get_graph(root+'/media',token,p)
                if not isinstance(data,dict) or not isinstance(data.get('data'),list):break
                old=False
                for item in data['data']:
                    need(isinstance(item,dict) and re.fullmatch(r'\d{6,30}',str(item.get('id',''))) and item.get('timestamp'),'provider_item_identity')
                    if item['id'] in seen:continue
                    seen.add(item['id'])
                    if ts(item['timestamp'])<SINCE:old=True;continue
                    if ts(item['timestamp']).timestamp()<1796083200 and item.get('media_type')=='CAROUSEL_ALBUM':posts.append(item)
                pg=data.get('paging',{})
                if not pg.get('next') or old:complete=True;break
                cursor=pg.get('cursors',{}).get('after')
                if not cursor or cursor==after:break
                after=cursor
            visible={item['id'] for item in posts}
            absent=sorted(ids[mid] for mid in ids.keys()-visible)
            checks={}
            for mid,n in ids.items():
                if n not in (8726,8760,8861):continue
                direct=get_graph('https://graph.facebook.com/'+vers+'/'+mid,token,{'fields':'id,owner,media_type,timestamp'})
                checks[n]=bool(direct and direct.get('id')==mid and (direct.get('owner') or {}).get('id')==owner and direct.get('media_type')=='CAROUSEL_ALBUM' and 1793491200<=ts(direct['timestamp']).timestamp()<1796083200)
            accounts.append(dict(city=prefix,owner_verified=True,complete=complete,visible=len(visible),missing=absent,unattributed=len(visible-ids.keys()),gap_lookup=checks,export_review=review))
        result=dict(scope=IDS,accounts=accounts,db_provider_budgets=m,provider_writes=0,output_writes=0,retry_authorized=False)
        print('ISSUE4630_EXPORT_OUTCOME='+compact(result),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();test()
    if not a.self_test:main()
