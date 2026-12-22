"""#4630 owner-authorized exact six IG ordered-image duplicate dispositions.
One-time bounded lane; no publish, approval, scheduling, media or slide mutation.
All preconditions and fresh image/owner proof before any CAS; no replay.
"""
import argparse,copy,datetime as dt,hashlib,io,json,os,re,sys,threading,unicodedata,importlib.util
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
def module(name):
    p=Path(__file__).with_name(name+'.py');s=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
I=module('issue4630-ig6-duplicate-identity')
H=module('issue4630-album13-exact-reconciliation')
S=I.S;IDS=[8525,9261,9788,9811,9821,9912]
PROJECT=I.PROJECT
KEY='SM_4630_Owner_Duplicate_Disposition_v1'
MARK='SM_False_Changes_Requested_Recovery_2563'
PREF='Studio_Overdue_Preflight_Repair_20261120'
HISTORY=r'(publish.*(attempt|dispatch|lock)|container.*id|post.*id|creation.*id|provider.*receipt|factory.*safety.*hold|SM_4630_Owner_Duplicate_Disposition)'
EXPECTED_HISTORY={
8525: {'Publish_Locked_At':'2026-11-16T08:01:40Z','Publish_Attempt_Count':1,'Last_Publish_Attempt_At':'2026-11-16T08:01:40Z','Studio_Publish_Dispatch_At':'2026-10-31T11:05:41.143Z','Studio_Publish_Dispatch_Count':8},
9261: {'Last_Publish_Attempt_At':'2026-10-31T10:36:55.000Z','Studio_Publish_Dispatch_At':'2026-10-31T10:36:58.785Z','Studio_Publish_Dispatch_Count':2},
9788: {'Publish_Locked_At':'2026-11-15T21:32:18Z','Publish_Attempt_Count':1,'Last_Publish_Attempt_At':'2026-11-15T21:32:18Z','Studio_Publish_Dispatch_At':'2026-11-15T21:32:23.242Z','Studio_Publish_Dispatch_Note':'overdue-rescue: target=AP1C | webhook=ok','Studio_Publish_Dispatch_Count':2},
9811: {'Publish_Locked_At':'2026-11-15T10:31:18Z','Publish_Attempt_Count':1,'Last_Publish_Attempt_At':'2026-11-15T10:31:18Z','Studio_Publish_Dispatch_At':'2026-11-15T10:31:23.540Z','Studio_Publish_Dispatch_Note':'overdue-rescue: target=AP1C | webhook=ok','Studio_Publish_Dispatch_Count':2},
9821: {'Publish_Locked_At':'2026-11-14T21:33:16Z','Publish_Attempt_Count':1,'Last_Publish_Attempt_At':'2026-11-14T21:33:16Z','Studio_Publish_Dispatch_At':'2026-11-14T21:33:20.768Z','Studio_Publish_Dispatch_Note':'overdue-rescue: target=AP1C | webhook=ok','Studio_Publish_Dispatch_Count':2},
9912: {'Publish_Locked_At':'2026-11-16T21:34:03Z','Publish_Attempt_Count':2,'Last_Publish_Attempt_At':'2026-11-16T21:34:03Z','Studio_Publish_Dispatch_At':'2026-11-16T21:34:07.304Z','Studio_Publish_Dispatch_Note':'overdue-rescue: target=AP1C | webhook=ok','Studio_Publish_Dispatch_Count':2}}
LIMIT={'calls':13,'rows':117,'bytes':256*1024,'graph_gets':9,'source_gets':40,'provider_gets':28,'image_bytes':256*1024*1024}
BASE='id,output_number,airtable_record_id,content_item_id,content_profile_id,output_title,platform,platform_output_type,output_status,updated_at,do_not_publish,auto_publish_enabled,published_at,platform_post_url,scheduled_post_date,studio_scheduled_at,review_status,publish_status,output_caption'
NULLS=('publish_hold_reason','publish_hold_source','publish_hold_set_at','publish_next_retry_at','production_approved_at','test_run_id','platform_publish_response','platform_publish_response_text','ig_carousel_child_count','ig_carousel_children_ready_count')
TARGET=BASE+',publish_retry_eligible,selected_clip_count,ig_carousel_status,'+','.join(NULLS)+',error_messages'
SLIDES='id,airtable_record_id,current_order,updated_at,ig_child_container_id,outputs:fields->PO_Output_ID,link:fields->"Platform Output",url:fields->>"Final Image URL",review:fields->>"Review Status",shared:fields->>Shared_Asset_Approved'
def need(x,m):
    if not x:raise RuntimeError(m)
def norm(x):return ' '.join(unicodedata.normalize('NFKC',str(x or '')).casefold().split())
def accepted_source(u):
    p=urlsplit(u or '')
    return p.scheme=='https' and p.hostname=='media.chicagoshining.com' and not p.username and not p.password and not p.port and bool(re.fullmatch(r'/studio/previews/(?:lettered|watermarked|item4)/rec[A-Za-z0-9]{14}/[A-Za-z0-9_.-]+\.jpg',p.path))
def accepted_provider(u):
    p=urlsplit(u or '');h=p.hostname or ''
    return p.scheme=='https' and not p.username and not p.password and not p.port and any(h==a or h.endswith('.'+a) for a in ('cdninstagram.com','fbcdn.net','fbsbx.com'))
def history_exact(t,r):
    n=t['n'];e=r['error_messages']
    need(isinstance(e,dict) and KEY not in e,'replay_or_missing_history')
    m=e.get(MARK,{});p=e.get(PREF,{})
    need(m.get('issue')==2563 and m.get('reason')=='provider_reconciliation_required' and m.get('publishing_authorized') is False and m.get('publish_hold_preserved') is True,'existing_hold_history')
    need(p.get('no_saved_creation_identity_found') is True and p.get('publish_retry_authorized') is False and p.get('fresh_human_approval_required') is True and p.get('slide_records_available')==t['held']['slide_count'] and p.get('provider_publication_unverified') is True,'existing_preflight')
    need({k:v for k,v in e.items() if re.search(HISTORY,k,re.I)}==EXPECTED_HISTORY[n],'unreconciled_provider_or_hold')
def held_exact(t,r,c):
    I.exact(t,r,c)
    need(r['platform_output_type']==c['platform_output_type']=='Instagram Carousel' and r['review_status'] is None and r['publish_status']=='Not Ready' and r['publish_retry_eligible'] is False and r['selected_clip_count']==t['held']['expected'] and all(r[k] is None for k in NULLS),'unsafe_target')
    need(r['ig_carousel_status']==('Changes Requested' if t['n'] in (8525,9261) else 'Ready for Asset Prep'),'typed_history_changed')
    need(c['review_status']=='Approved' and c['publish_status']=='Published' and c['do_not_publish'] is False and norm(r['output_caption']) and norm(r['output_caption'])!=norm(c['output_caption']),'counterpart_not_preserved')
    history_exact(t,r)
def slide_groups(t,r,rs):
    n=t['n'];count=t['held']['expected']
    need(len(rs)==t['held']['slide_count'] and len({s['id'] for s in rs})==len(rs),'exact_slide_count')
    need(all(s['outputs']==[n] and s['link']==[r['airtable_record_id']] and s['review']=='Final Approved' and s['shared']=='true' and not s['ig_child_container_id'] and accepted_source(s['url']) for s in rs),'slide_identity')
    groups={i:sorted({s['url'] for s in rs if s['current_order']==i}) for i in range(1,count+1)}
    need(all(groups.values()) and set(s['current_order'] for s in rs)==set(groups),'exact_slide_order')
    return list(groups.values())
def ordered(groups,src,remote,strict=H.strict):
    need(len(groups)==len(remote) and all(src.get(u) for g in groups for u in g) and all(remote),'complete_image_proof')
    need(len({src[u]['sha'] for g in groups for u in g})==len(groups),'additional_or_missing_distinct_source')
    edges=[[j for j,v in enumerate(remote) if any(strict(src[u]['hash'],v['hash']) for u in group)] for group in groups]
    need(all(i in e for i,e in enumerate(edges)) and H.matching(edges,0,set())==len(groups),'fresh_ordered_duplicate_proof')
    # Preserve all historical slide variants, including conflicting repeated links.
    return len(groups)
def plan(t,r,c,rs,proof,at):
    held_exact(t,r,c);need(proof['ordered_count']==t['held']['expected'] and proof['provider_id']==t['provider_id'],'proof_binding')
    e=copy.deepcopy(r['error_messages'])
    e[KEY]={'schema':'studio.owner-exact-duplicate-disposition.1','at':at,'owner_authorized':True,'owner_decision':'Yes yes please (response to explicit six confirmed ordered-image duplicate retirement request, 2026-12-22)','action':'retired_exact_ordered_image_set_duplicate_not_published','output_number':t['n'],'output_id':r['id'],'content_item_id':r['content_item_id'],'content_profile_id':r['content_profile_id'],'platform':r['platform'],'platform_output_type':r['platform_output_type'],'caption_sha256':hashlib.sha256(r['output_caption'].encode()).hexdigest(),'counterpart_output_number':c['output_number'],'counterpart_output_id':c['id'],'published_counterparts':[{'output_number':c['output_number'],'output_id':c['id'],'content_item_id':c['content_item_id'],'output_title':c['output_title'],'revision':c['updated_at'],'published_at':c['published_at'],'platform_post_url':c['platform_post_url'],'provider_post_id':t['provider_id']}],'read_only_proof_run':51120830472,'read_only_proof_job':157866284822,'canonical_identity_proof_run':51123927193,'canonical_identity_proof_job':157878165500,'fresh_ordered_proof':proof,'slide_ids':sorted(s['id'] for s in rs),'prior_output_status':r['output_status'],'prior_review_status':r['review_status'],'prior_publish_status':r['publish_status'],'prior_revision':r['updated_at'],'different_caption_and_content_item':True,'historical_provider_nonpublication_proved':False,'visual_match_not_byte_identity':True,'original_history_preserved':True,'original_hold_preserved':True,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'publishing_authorized':False}
    return {'output_status':'Skipped','updated_at':at,'error_messages':e}
def selftest():
    I.test()
    need([t['n'] for t in S]==IDS and sum(t['held']['slide_count'] for t in S)==40 and sum(t['held']['expected'] for t in S)==28 and set(EXPECTED_HISTORY)==set(IDS),'fixed_scope')
    def reject(fn):
        try:fn()
        except RuntimeError:return
        raise RuntimeError('negative_fixture_failed')
    t=S[0];h=t['held'];p=t['counterpart'];r={**{k:None for k in NULLS},'id':h['id'],'output_number':t['n'],'content_profile_id':h['profile'],'content_item_id':'target-exclusive','airtable_record_id':'rec12345678901234','output_title':h['title'],'updated_at':h['revision'],'platform':'Instagram','platform_output_type':'Instagram Carousel','output_status':'In Production','do_not_publish':True,'auto_publish_enabled':False,'published_at':None,'platform_post_url':None,'scheduled_post_date':None,'studio_scheduled_at':None,'review_status':None,'publish_status':'Not Ready','publish_retry_eligible':False,'selected_clip_count':h['expected'],'ig_carousel_status':'Changes Requested','output_caption':'distinct old caption','error_messages':{MARK:{'issue':2563,'reason':'provider_reconciliation_required','publishing_authorized':False,'publish_hold_preserved':True},PREF:{'no_saved_creation_identity_found':True,'publish_retry_authorized':False,'fresh_human_approval_required':True,'slide_records_available':h['slide_count'],'provider_publication_unverified':True},**EXPECTED_HISTORY[t['n']],'retained':'history'}}
    c={**p,'platform':'Instagram','platform_output_type':'Instagram Carousel','output_status':'Published','publish_status':'Published','review_status':'Approved','do_not_publish':False,'output_caption':'already published different caption'}
    g=[['u0'],['u1']];src={'u0':{'sha':'a','hash':'a'},'u1':{'sha':'b','hash':'b'}};rem=[src['u0'],src['u1']]
    need(ordered(g,src,rem,lambda a,b:a==b)==2,'positive_ordered_fixture')
    reject(lambda:ordered(g,src,rem[::-1],lambda a,b:a==b))
    reject(lambda:ordered(g,{**src,'u1':src['u0']},rem,lambda a,b:a==b))
    proof={'ordered_count':h['expected'],'provider_id':t['provider_id']}
    q=plan(t,r,c,[],proof,'2026-12-22T18:00:00Z')
    need(set(q)=={'output_status','updated_at','error_messages'} and q['output_status']=='Skipped' and q['error_messages']['retained']=='history' and KEY not in r['error_messages'] and r['do_not_publish'] is True,'positive_patch_fixture')
    reject(lambda:plan(t,{**r,'output_status':'Skipped'},c,[],proof,'x'))
    reject(lambda:plan(t,{**r,'error_messages':{**r['error_messages'],'Platform_Post_ID':'unreconciled'}},c,[],proof,'x'))
    reject(lambda:plan(t,{**r,'auto_publish_enabled':True},c,[],proof,'x'))
    reject(lambda:plan(t,r,{**c,'content_profile_id':'wrong'},[],proof,'x'))
    reject(lambda:plan(t,r,c,[],{**proof,'ordered_count':3},'x'))
    print('IG6_OWNER_RETIREMENT_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as gov
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJECT and os.environ.get('SUPABASE_SERVICE_ROLE_KEY'),'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    m={k:0 for k in LIMIT};lock=threading.Lock()
    def tick(k,n=1):
        with lock:m[k]+=n;need(m[k]<=LIMIT[k],'budget_'+k)
    def guard():need(gov.enabled() and not gov.recovery_read_only_active() and not gov.circuit_open(),'governor_unavailable')
    def call(method,table,params,n,body=None):
        guard();tick('calls')
        with requests.request(method,PROJECT+'/rest/v1/'+table,headers={**headers,**({'Prefer':'return=representation'} if method=='PATCH' else {})},params=params,json=body,timeout=25,allow_redirects=False) as r:
            need(r.status_code==200,'db_unconfirmed_do_not_replay' if method=='PATCH' else 'read_failed')
            tick('bytes',len(r.content));v=r.json();need(isinstance(v,list) and len(v)==n,'exact_cardinality_do_not_replay');tick('rows',len(v));return v
    def batch(table,ids,fields,k='id'):
        ids=sorted(set(ids));rows=call('GET',table,{k:'in.('+','.join(ids)+')','select':fields,'limit':len(ids)+1},len(ids))
        need({x[k] for x in rows}==set(ids),'exact_id_set');return {x[k]:x for x in rows}
    def slides():
        rows=call('GET','carousel_slides',{'deleted_from_carousel':'eq.false','or':'('+','.join('fields->PO_Output_ID.cs.['+str(n)+']' for n in IDS)+')','select':SLIDES,'limit':41},40)
        need(len({x['id'] for x in rows})==40,'slide_membership');return {x['id']:x for x in rows}
    def graph(path,token,fields):
        guard();tick('graph_gets')
        with requests.get('https://graph.facebook.com/'+vers+'/'+path,headers={'Authorization':'Bearer '+token,'Accept':'application/json'},params={'fields':fields},timeout=25,allow_redirects=False) as r:
            need(r.status_code==200 and len(r.content)<=256*1024,'exact_graph_read_failed');return r.json()
    def photo(u,source):
        guard();need((accepted_source(u) if source else accepted_provider(u)),'unexpected_image_host');tick('source_gets' if source else 'provider_gets')
        with requests.get(u,stream=True,timeout=(8,15),allow_redirects=False) as r:
            need(r.status_code==200,'image_read_failed');b=bytearray()
            for ch in r.iter_content(65536):
                tick('image_bytes',len(ch));b.extend(ch);need(len(b)<=4*1024*1024,'image_size')
        with Image.open(io.BytesIO(b)) as im:
            w,h=im.size;need(im.format in ('JPEG','WEBP','PNG') and w*h<=24000000,'image_shape')
            if source:need(im.format=='JPEG' and w*5==h*4 and w>=720,'source_geometry')
            im.load()
        return {'hash':H.fingerprints(b),'sha':hashlib.sha256(b).hexdigest()}
    health=requests.get('http://127.0.0.1:3350/health',timeout=15).json()
    need(health.get('ok') is True and health.get('studio_write_source')==health.get('studio_runner_output_read_source')=='supabase','canonical_runner')
    guard()
    with gov.resource_slot('recovery_media_stage',key='issue4630-ig6-owner-retirement',limit=1,wait_seconds=0):
        ts=[t['held']['id'] for t in S];cs=[t['counterpart']['id'] for t in S]
        before=batch('platform_outputs',ts,TARGET);sources=batch('platform_outputs',cs,BASE);ss=slides()
        groups={};members={}
        for t in S:
            r=before[t['held']['id']];c=sources[t['counterpart']['id']];held_exact(t,r,c)
            members[t['n']]=[s for s in ss.values() if s['outputs']==[t['n']]]
            groups[t['n']]=slide_groups(t,r,members[t['n']])
        settings=batch('engagement_settings',I.SETTINGS.values(),'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active',k='airtable_record_id')
        cfg={k:settings[v]['value'] for k,v in I.SETTINGS.items() if settings[v]['name']==k and settings[v]['source']=='pipeline' and settings[v]['active']=='true'};need(set(cfg)==set(I.SETTINGS),'configuration')
        vers=cfg['META_GRAPH_API_VERSION'];need(re.fullmatch(r'v\d{1,2}\.\d',vers),'graph_version')
        urls=sorted({u for gg in groups.values() for g in gg for u in g})
        with ThreadPoolExecutor(max_workers=4) as pool:src=dict(zip(urls,pool.map(lambda u:photo(u,True),urls)))
        proofs={}
        for prof,prefix in I.PROFILES.items():
            own=cfg[prefix+'INSTAGRAM_BUSINESS_ACCOUNT_ID'];token=cfg[prefix+'META_GRAPH_API_ACCESS_TOKEN']
            need(re.fullmatch(r'\d{6,30}',own) and str(graph(own,token,'id').get('id'))==own,'current_owner_identity')
            for t in (t for t in S if t['held']['profile']==prof):
                g=graph(t['provider_id'],token,'id,media_type,timestamp,permalink,caption,children.limit(20){id,media_type,media_url}')
                I.provider_exact(t,g,own)
                need(norm(before[t['held']['id']]['output_caption'])!=norm(g.get('caption')),'caption_identity_changed')
                ru=[x['media_url'] for x in g['children']['data']]
                with ThreadPoolExecutor(max_workers=4) as pool:remote=list(pool.map(lambda u:photo(u,False),ru))
                count=ordered(groups[t['n']],src,remote)
                proofs[t['n']]={'provider_id':t['provider_id'],'ordered_count':count,'current_owner_verified':True,'current_permalink':g['permalink'],'source_rows':len(members[t['n']]),'all_source_sha_distinct_count':count}
        need(set(proofs)==set(IDS),'all_six_proved')
        at=dt.datetime.now(dt.timezone.utc).isoformat()
        plans={t['held']['id']:plan(t,before[t['held']['id']],sources[t['counterpart']['id']],members[t['n']],proofs[t['n']],at) for t in S}
        for t in S:
            x=t['held']['id'];r=before[x]
            ack=call('PATCH','platform_outputs',{'id':'eq.'+x,'updated_at':'eq.'+r['updated_at'],'output_status':'eq.In Production','review_status':'is.null','publish_status':'eq.Not Ready','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','publish_retry_eligible':'eq.false','published_at':'is.null','platform_post_url':'is.null','scheduled_post_date':'is.null','studio_scheduled_at':'is.null','select':'id'},1,plans[x])
            need(ack==[{'id':x}],'cas_unconfirmed_do_not_replay')
        after=batch('platform_outputs',ts,TARGET);sourceafter=batch('platform_outputs',cs,BASE);ssafter=slides()
        need(sourceafter==sources and ssafter==ss,'counterpart_or_slide_changed')
        for x,r in before.items():
            a=after[x];want=plans[x]
            need(a['output_status']=='Skipped' and a['error_messages']==want['error_messages'] and I.stamp(a['updated_at'])==I.stamp(at),'disposition_readback')
            need(all(a[k]==r[k] for k in r if k not in ('output_status','updated_at','error_messages')),'non_disposition_field_changed')
        print('IG6_OWNER_RETIREMENT='+json.dumps({'scope':IDS,'retired':6,'counterparts_preserved':6,'slides_preserved':40,'ordered_images':28,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'deleted':0,'video_renders':0,'target_publication_claim':False,'db':m},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()
