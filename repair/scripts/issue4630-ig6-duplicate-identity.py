"""Read-only exact six ordered visual duplicate candidate/canonical receipt proof.
No disposition or provider mutation. For owner decision only; a different caption
or canonical content item is not proof of publication of the target itself.
"""
import argparse,datetime as dt,json,os,re,sys
from pathlib import Path
from urllib.parse import urlsplit
S=json.loads(Path(__file__).with_name('issue4630-ig6-duplicate-identity-scope.json').read_text(encoding='utf-8'))
IDS=[8525,9261,9788,9811,9821,9912]
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
PROFILES={'3d0d5221-9e53-4513-972c-67b70963a97d':'','63c2e81b-0cd1-423d-a033-11366e69bdee':'NYC_','65e9071a-d2fd-4898-88a4-111bf8a3bfb5':'MIAMI_'}
SETTINGS={'META_GRAPH_API_VERSION':'recUsExLNk9dinsg2','META_GRAPH_API_ACCESS_TOKEN':'recn6pXDsLNaazQvp','INSTAGRAM_BUSINESS_ACCOUNT_ID':'recmjseiCeT9DHqNI','NYC_META_GRAPH_API_ACCESS_TOKEN':'recqXts7S5UqeHo8R','NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recDlfIDfRbpNjh2h','MIAMI_META_GRAPH_API_ACCESS_TOKEN':'recYzVIQ4nYA46HzV','MIAMI_INSTAGRAM_BUSINESS_ACCOUNT_ID':'reckEjqg7uyTnPpeC'}
def need(x,m):
    if not x:raise RuntimeError(m)
def stamp(s):return dt.datetime.fromisoformat(str(s).replace('Z','+00:00'))
def permalink(s):
    u=urlsplit(s or '')
    need(u.scheme=='https' and u.hostname in ('instagram.com','www.instagram.com') and not u.username and not u.password and not u.port and re.fullmatch(r'/p/[A-Za-z0-9_-]+/?',u.path),'invalid_permalink')
    return u.path.rstrip('/')
def exact(t,r,c):
    h=t['held'];p=t['counterpart'];v=t['visual_proof']
    need(r['id']==h['id'] and r['output_number']==t['n'] and r['content_profile_id']==h['profile'] and r['output_title']==h['title'] and stamp(r['updated_at'])==stamp(h['revision']) and r['platform']=='Instagram' and r['output_status']=='In Production' and r['do_not_publish'] is True and r['auto_publish_enabled'] is False and not any(r[k] for k in ('published_at','platform_post_url','scheduled_post_date','studio_scheduled_at')),'target_revision_or_state')
    need(c['id']==p['id'] and c['output_number']==p['output_number'] and c['content_item_id']==p['content_item_id']!=r['content_item_id'] and c['content_profile_id']==h['profile'] and c['platform']=='Instagram' and c['output_status']=='Published' and c['output_title']==p['output_title'] and stamp(c['published_at'])==stamp(t['provider_timestamp']) and permalink(c['platform_post_url'])==permalink(p['platform_post_url']) and stamp(c['updated_at'])==stamp(p['updated_at']),'counterpart_state')
    need(v['id']==t['provider_id'] and v['ordered_full_candidate'] is True and v['album_complete'] is True and v['matched_distinct']==v['remote_stills']==h['expected'] and v['caption_exact'] is False,'ordered_visual_proof')
def provider_exact(t,g,owner):
    need(str(g.get('id'))==t['provider_id'] and g.get('media_type')=='CAROUSEL_ALBUM' and stamp(g['timestamp'])==stamp(t['provider_timestamp']) and permalink(g['permalink'])==permalink(t['counterpart']['platform_post_url']),'exact_live_permalink_identity')
    # Direct-object owner field may be absent; the prior complete verified
    # account /media edge establishes membership of this exact provider ID.
    if g.get('owner') is not None:need(str(g['owner'].get('id'))==owner,'owner_mismatch')
    need(isinstance(g.get('children',{}).get('data'),list) and len(g['children']['data'])==t['held']['expected'] and not g['children'].get('paging',{}).get('next') and all(x['media_type']=='IMAGE' for x in g['children']['data']),'current_album_shape')
def test():
    need([t['n'] for t in S]==IDS and len({x['provider_id'] for x in S})==6 and all(x['visual_proof']['ordered_full_candidate'] and not x['visual_proof']['caption_exact'] for x in S),'fixed_scope')
    t=S[0];g={'id':t['provider_id'],'media_type':'CAROUSEL_ALBUM','timestamp':t['provider_timestamp'],'permalink':t['counterpart']['platform_post_url'],'owner':{'id':'12345'},'children':{'data':[{'media_type':'IMAGE'} for _ in range(t['held']['expected'])]}}
    provider_exact(t,g,'12345');g['owner']['id']='wrong'
    try:provider_exact(t,g,'12345')
    except RuntimeError:pass
    else:raise RuntimeError('wrong_owner_fixture')
    print('IG6_DUPLICATE_IDENTITY_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as gov
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJECT,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    m={'calls':0,'rows':0,'bytes':0,'graph_gets':0}
    def guard():need(gov.enabled() and not gov.recovery_read_only_active() and not gov.circuit_open(),'governor_unavailable')
    def db(table,k,ids,fields):
        guard();m['calls']+=1;need(m['calls']<=2,'db_call_budget')
        ids=sorted(set(ids));n=len(ids)
        with requests.get(PROJECT+'/rest/v1/'+table,headers=headers,params={k:'in.('+','.join(ids)+')','select':fields,'limit':n+1},timeout=25,allow_redirects=False) as r:
            need(r.ok,'read_failed');m['bytes']+=len(r.content);need(m['bytes']<=64*1024,'db_byte_budget');v=r.json();need(isinstance(v,list) and len(v)==n,'cardinality');m['rows']+=len(v);need(m['rows']<=19,'row_budget');return {a[k]:a for a in v}
    def graph(path,token,fields):
        guard();m['graph_gets']+=1;need(m['graph_gets']<=9,'graph_budget')
        with requests.get('https://graph.facebook.com/'+vers+'/'+path,headers={'Authorization':'Bearer '+token},params={'fields':fields},timeout=25,allow_redirects=False) as r:
            need(r.ok and len(r.content)<=128*1024,'exact_provider_read_failed');return r.json()
    h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner')
    guard()
    with gov.resource_slot('recovery_media_stage',key='issue4630-ig6-duplicate-identity',limit=1,wait_seconds=0):
        rows=db('platform_outputs','id',[str(t[k]['id']) for t in S for k in ('held','counterpart')],'id,output_number,content_item_id,content_profile_id,output_title,platform,output_status,updated_at,do_not_publish,auto_publish_enabled,published_at,platform_post_url,scheduled_post_date,studio_scheduled_at')
        settings=db('engagement_settings','airtable_record_id',SETTINGS.values(),'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active')
        c={k:settings[v]['value'] for k,v in SETTINGS.items() if settings[v]['name']==k and settings[v]['source']=='pipeline' and settings[v]['active']=='true'};need(set(c)==set(SETTINGS),'configuration')
        vers=c['META_GRAPH_API_VERSION'];need(re.fullmatch(r'v\d{1,2}\.\d',vers),'version')
        out=[];blocked={}
        for prof,prefix in PROFILES.items():
            own=c[prefix+'INSTAGRAM_BUSINESS_ACCOUNT_ID'];token=c[prefix+'META_GRAPH_API_ACCESS_TOKEN'];need(re.fullmatch(r'\d{6,30}',own) and str(graph(own,token,'id').get('id'))==own,'current_owner_identity')
            for t in S:
                if t['held']['profile']!=prof:continue
                try:
                    exact(t,rows[t['held']['id']],rows[t['counterpart']['id']])
                    g=graph(t['provider_id'],token,'id,media_type,timestamp,permalink,children.limit(20){id,media_type}')
                    provider_exact(t,g,own)
                    out.append({'target':t['n'],'counterpart':t['counterpart']['output_number'],'provider_id':t['provider_id'],'permalink':g['permalink'],'ordered_source_count':t['held']['expected'],'different_caption_and_content_item':True,'canonical_publication_timestamp_matches':True,'current_owner_identity_verified':True})
                except RuntimeError as e:
                    if str(e) in ('governor_unavailable','graph_budget'):raise
                    blocked[t['n']]=str(e)
        print('IG6_DUPLICATE_IDENTITY='+json.dumps({'scope':IDS,'confirmed':out,'blocked':blocked,'owner_decision_required':True,'target_publication_claim':False,'writes':0,'provider_writes':0,'video_renders':0,'db':m},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');z=p.parse_args();test()
    if not z.self_test:main()
