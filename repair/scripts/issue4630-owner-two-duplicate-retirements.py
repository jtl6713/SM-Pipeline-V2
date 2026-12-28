"""Owner-authorized retirement of two proven exact duplicate Facebook Stories.
Preserves all records, original hold state and history; no approval, schedule or provider writes.
"""
import argparse,copy,datetime as dt,hashlib,json,os,re,sys
from pathlib import Path
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
ROWS=json.loads(r'''[{"output_number":10198,"id":"178b1a48-24c6-423c-961e-be8e1d4cbd26","airtable_record_id":"recpH5eEds9CHcLSN","content_item_id":"ecbf758a-ab71-4ee2-9a09-3cf06171f7e2","content_profile_id":"63c2e81b-0cd1-423d-a033-11366e69bdee","platform":"Facebook","platform_output_type":"Facebook Story","output_title":"Coney Island Color Burst","updated_at":"2026-11-10 04:43:13.62776+00","output_status":"Approved for Publishing","review_status":"Approved","publish_status":"Ready to Schedule","render_status":"Rendered","do_not_publish":false,"auto_publish_enabled":true,"publish_retry_eligible":null,"scheduled_post_date":"2026-12-30 16:40:00+00","studio_scheduled_at":null,"published_at":null,"platform_post_url":null,"final_file_url":"https://drive.google.com/file/d/1H3RfdZrMClUvbAx0WQWbjaXRDJjLGvf_/view","studio_preview_url":"https://media.chicagoshining.com/studio/previews/recpH5eEds9CHcLSN/jobs/job-20261110044524-174dcbfa.mp4","production_approved_at":null,"publish_hold_reason":null,"publish_hold_source":null,"publish_hold_set_at":null,"publish_next_retry_at":null,"test_run_id":null,"caption_md5":"318351f682b2839a4042bec4d03e8405","marker":null,"preflight":null},{"output_number":10200,"id":"ffd345b7-1056-447e-95b2-53736e76b164","airtable_record_id":"recxQL3vE3pBxJ2X4","content_item_id":"ecbf758a-ab71-4ee2-9a09-3cf06171f7e2","content_profile_id":"63c2e81b-0cd1-423d-a033-11366e69bdee","platform":"Facebook","platform_output_type":"Facebook Story","output_title":"Coney Island Color Burst","updated_at":"2026-11-21 23:56:09.918554+00","output_status":"In Production","review_status":null,"publish_status":"Not Ready","render_status":"Rendered","do_not_publish":true,"auto_publish_enabled":false,"publish_retry_eligible":null,"scheduled_post_date":null,"studio_scheduled_at":null,"published_at":null,"platform_post_url":null,"final_file_url":"https://drive.google.com/file/d/1YbWUztd_lIOs4NtFMdsG24Zzc3IQVze6/view","studio_preview_url":"https://media.chicagoshining.com/studio/previews/recOZjvNXlZgf9koT/jobs/job-20261110044326-f06c9c96.mp4","production_approved_at":null,"publish_hold_reason":null,"publish_hold_source":null,"publish_hold_set_at":null,"publish_next_retry_at":null,"test_run_id":null,"caption_md5":null,"marker":{"at":"2026-11-21T23:56:09.918461+00:00","issue":2563,"reason":"production_media_recovery_required","operation":"false_human_revision_reclassification","publishing_authorized":false,"previous_output_status":"Changes Requested","previous_render_status":"Rendered","previous_review_status":"Changes Requested","publish_hold_preserved":true,"previous_publish_status":"Not Ready","previous_auto_publish_enabled":false,"editorial_recovery_was_automatic":false},"preflight":{"at":"2026-11-21T04:00:41Z","action":"Rebuild media/preview or caption, verify relevance, obtain fresh human approval before rescheduling","reason":"source_topic_mismatch_and_caption_missing","prior_schedule":"2026-11-30T19:15:00+00:00","provider_mutations":0,"original_review_status":"Approved","original_publish_status":"Ready to Schedule"}},{"output_number":10529,"id":"c5fb1495-01c7-47d8-80af-e99eb4066524","airtable_record_id":"recErPLY7hdOeXgyq","content_item_id":"39e02504-a0d6-4929-9968-b5b24e02ac02","content_profile_id":"3d0d5221-9e53-4513-972c-67b70963a97d","platform":"Facebook","platform_output_type":"Facebook Story","output_title":"Chinatown Snack Crawl","updated_at":"2026-11-17 03:20:17.749+00","output_status":"Approved for Publishing","review_status":"Approved","publish_status":"Ready to Schedule","render_status":"Rendered","do_not_publish":false,"auto_publish_enabled":true,"publish_retry_eligible":null,"scheduled_post_date":"2027-01-05 22:40:00+00","studio_scheduled_at":null,"published_at":null,"platform_post_url":null,"final_file_url":"https://drive.google.com/file/d/1rMcWuKEEuYXH1zCHTl7IMqbHtDOc-bcB/view","studio_preview_url":"https://media.chicagoshining.com/studio/previews/recErPLY7hdOeXgyq/jobs/job-20261112050001-59ac5c24.mp4","production_approved_at":null,"publish_hold_reason":null,"publish_hold_source":null,"publish_hold_set_at":null,"publish_next_retry_at":null,"test_run_id":null,"caption_md5":"c514abe3a4cf760a6c330706ba686c2f","marker":null,"preflight":null},{"output_number":10532,"id":"c0583a19-30a9-4b32-9d8d-d6291e51fed4","airtable_record_id":"reclhcJR1vi9NbQg2","content_item_id":"39e02504-a0d6-4929-9968-b5b24e02ac02","content_profile_id":"3d0d5221-9e53-4513-972c-67b70963a97d","platform":"Facebook","platform_output_type":"Facebook Story","output_title":"Chinatown Snack Crawl","updated_at":"2026-11-21 23:56:09.940014+00","output_status":"In Production","review_status":null,"publish_status":"Not Ready","render_status":"Rendered","do_not_publish":true,"auto_publish_enabled":false,"publish_retry_eligible":null,"scheduled_post_date":null,"studio_scheduled_at":null,"published_at":null,"platform_post_url":null,"final_file_url":"https://drive.google.com/file/d/1pOcIdlX9TOkccentUPpVeGgvcZwZAm5q/view","studio_preview_url":"https://media.chicagoshining.com/studio/previews/reczLwKN0EE2qIy2o/jobs/job-20261112045918-fc50dc7d.mp4","production_approved_at":null,"publish_hold_reason":null,"publish_hold_source":null,"publish_hold_set_at":null,"publish_next_retry_at":null,"test_run_id":null,"caption_md5":null,"marker":{"at":"2026-11-21T23:56:09.939915+00:00","issue":2563,"reason":"production_media_recovery_required","operation":"false_human_revision_reclassification","publishing_authorized":false,"previous_output_status":"Changes Requested","previous_render_status":"Rendered","previous_review_status":"Changes Requested","publish_hold_preserved":true,"previous_publish_status":"Not Ready","previous_auto_publish_enabled":false,"editorial_recovery_was_automatic":false},"preflight":{"at":"2026-11-21T04:00:41Z","action":"Rebuild media/preview or caption, verify relevance, obtain fresh human approval before rescheduling","reason":"source_topic_mismatch_and_caption_missing","prior_schedule":"2026-12-03T09:41:00+00:00","provider_mutations":0,"original_review_status":"Approved","original_publish_status":"Ready to Schedule"}}]''')
FIELDS=["output_number","id","airtable_record_id","content_item_id","content_profile_id","platform","platform_output_type","output_title","updated_at","output_status","review_status","publish_status","render_status","do_not_publish","auto_publish_enabled","publish_retry_eligible","scheduled_post_date","studio_scheduled_at","published_at","platform_post_url","final_file_url","studio_preview_url","production_approved_at","publish_hold_reason","publish_hold_source","publish_hold_set_at","publish_next_retry_at","test_run_id"]
PAIRS={10200:(10198,'06f9b482e24372383aded9ac9bb33cae0df0fe17f4aef42c1f1ef972bc762f80'),10532:(10529,'6757476d04552c3ffa16a1db8e8ae57d4422944e9891fbe10ce27ab61722d863')}
E={x['output_number']:x for x in ROWS}
KEY='SM_4630_Owner_Duplicate_Disposition_v1'
MARK='SM_False_Changes_Requested_Recovery_2563'
PREF='Studio_Future_Preflight_Repair_20261120'
LIMIT={'calls':8,'rows':24,'bytes':192*1024,'cdn_gets':4,'cdn_bytes':150*1024*1024}
def need(x,why):
    if not x:raise RuntimeError(why)
def stamp(x):return dt.datetime.fromisoformat(x.replace('Z','+00:00')) if x else None
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def exact(got,want):
    for k in FIELDS:
        a,b=got[k],want[k]
        need((stamp(a)==stamp(b) if k.endswith('_at') or k=='scheduled_post_date' else a==b),'exact_revision_or_state_changed:'+str(want['output_number'])+':'+k)
    need((None if got["output_caption"] is None else hashlib.md5(got['output_caption'].encode()).hexdigest())==want['caption_md5'],'caption_identity_changed')
def clean_history(b,want):
    need(isinstance(b,dict) and b.get(MARK)==want['marker'] and b.get(PREF)==want['preflight'] and b[PREF].get('provider_mutations')==0 and not b.get(KEY),'existing_history_evidence')
    for k,v in b.items():
        if re.search(r'(publish.*(attempt|dispatch|lock)|container.*id|post.*id|creation.*id|provider.*receipt|factory.*safety.*hold)',k,re.I):
            need(v in (None,False,0,'','0','false','null','{}','[]',{},[]),'unreconciled_provider_or_approval_or_hold:'+k)
def body(t,s,at):
    n=t['output_number'];want=E[n];sn,sha=PAIRS[n];exact(t,want);exact(s,E[sn])
    need(t['output_status']=='In Production' and t['do_not_publish'] is True and t['auto_publish_enabled'] is False and t['publish_retry_eligible'] is None and t['review_status'] is None and t['publish_status']=='Not Ready','unsafe_target')
    need(all(t[k]==s[k] for k in ('content_item_id','content_profile_id','platform','platform_output_type','output_title')),'counterpart_identity')
    need(s['review_status']=='Approved' and s['do_not_publish'] is False and ((s['output_status']==s['publish_status']=='Published' and s['published_at']) or (s['output_status']=='Approved for Publishing' and s['scheduled_post_date'] and stamp(s['scheduled_post_date'])>stamp(at))),'counterpart_not_preserved')
    clean_history(t['error_messages'],want)
    b=copy.deepcopy(t['error_messages'])
    b[KEY]={'schema':'studio.owner-exact-duplicate-disposition.1','at':at,'owner_authorized':True,'owner_decision':'Retire the two duplicates safely; preserve original records and no replay','action':'retired_exact_duplicate_not_published','output_number':n,'output_id':t['id'],'counterpart_output_number':sn,'counterpart_output_id':s['id'],'content_item_id':t['content_item_id'],'content_profile_id':t['content_profile_id'],'platform':t['platform'],'platform_output_type':t['platform_output_type'],'caption_md5':want['caption_md5'],'exact_media_sha256':sha,'read_only_proof_run':51330208010,'read_only_proof_job':158575176523,'target_preview':t['studio_preview_url'],'counterpart_preview':s['studio_preview_url'],'counterpart_revision':s['updated_at'],'counterpart_status':s['output_status'],'counterpart_stored_published_at':s['published_at'],'counterpart_scheduled_at':s['scheduled_post_date'],'prior_output_status':t['output_status'],'prior_review_status':t['review_status'],'prior_publish_status':t['publish_status'],'prior_revision':t['updated_at'],'historical_provider_nonpublication_proved':False,'original_history_preserved':True,'original_hold_preserved':True,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'publishing_authorized':False}
    return {'output_status':'Skipped','error_messages':b,'updated_at':at}
def selftest():
    need(set(PAIRS)=={10200,10532} and len(E)==4 and set(E)==set(PAIRS)|{v[0] for v in PAIRS.values()},'fixed_scope')
    for n,(sn,sha) in PAIRS.items():
        need(E[n]['caption_md5'] is None and E[sn]['caption_md5'] and len(sha)==64 and E[n]['do_not_publish'] and not E[sn]['do_not_publish'],'pair_fixture')
        b={MARK:E[n]['marker'],PREF:E[n]['preflight'],'untouched':True};clean_history(b,E[n])
        for k in ('Publish_Attempt_Count','Platform_Post_ID','Publish_Locked_At','Factory_Review_Handoff_Safety_Hold_At'):
            try:clean_history({**b,k:'unexpected'},E[n])
            except RuntimeError:pass
            else:raise AssertionError('unexpected_history_accepted')
    print('ISSUE4630_DUPLICATE_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    from studio_produce import workload_governor as governor
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJECT,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    m={k:0 for k in LIMIT}
    def allowed():need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),'governor_unavailable')
    def call(method,params,n,patch=None):
        allowed();m['calls']+=1;need(m['calls']<=LIMIT['calls'],'call_budget')
        with requests.request(method,PROJECT+'/rest/v1/platform_outputs',headers={**headers,**({'Prefer':'return=representation'} if patch else {})},params=params,json=patch,timeout=25,allow_redirects=False) as res:
            need(res.ok,'mutation_or_read_unconfirmed_do_not_replay');m['bytes']+=len(res.content);a=res.json()
            need(isinstance(a,list) and len(a)==n,'exact_cardinality_do_not_replay');m['rows']+=len(a)
            need(all(m[k]<=LIMIT[k] for k in ('rows','bytes')),'db_budget');return a
    def batch(numbers,extra):
        ids=[E[n]['id'] for n in numbers];return {x['output_number']:x for x in call('GET',{'id':'in.('+','.join(ids)+')','select':','.join(FIELDS+extra),'limit':len(ids)+1},len(ids))}
    def current_media(url,sha):
        allowed();need(re.fullmatch(r'https://media\.chicagoshining\.com/studio/previews/rec[A-Za-z0-9]{14}/jobs/job-[0-9]{14}-[a-f0-9]{8}\.mp4',url),'media_url_scope')
        m['cdn_gets']+=1;need(m['cdn_gets']<=LIMIT['cdn_gets'],'cdn_count')
        digest=hashlib.sha256()
        with requests.get(url,stream=True,timeout=(10,30),allow_redirects=False) as r:
            need(r.status_code==200,'media_unavailable')
            for c in r.iter_content(65536):
                digest.update(c);m['cdn_bytes']+=len(c);need(m['cdn_bytes']<=LIMIT['cdn_bytes'],'cdn_budget')
        need(digest.hexdigest()==sha,'mutable_media_changed')
    h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner_unverified')
    with governor.resource_slot('recovery_media_stage',key='issue4630-owner-two-duplicates',limit=1,wait_seconds=0):
        targets=batch(PAIRS,['output_caption','error_messages']);sources=batch([v[0] for v in PAIRS.values()],['output_caption'])
        at=dt.datetime.now(dt.timezone.utc).isoformat()
        plans={n:body(targets[n],sources[sn],at) for n,(sn,_) in PAIRS.items()}
        for n,(sn,sha) in PAIRS.items():
            for row in (targets[n],sources[sn]):
                current_media(row['studio_preview_url'],sha)
        for n,patch in plans.items():
            t=targets[n]
            ack=call('PATCH',{'id':'eq.'+t['id'],'updated_at':'eq.'+t['updated_at'],'output_status':'eq.In Production','review_status':'is.null','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','publish_retry_eligible':'is.null','publish_status':'eq.Not Ready','published_at':'is.null','platform_post_url':'is.null','scheduled_post_date':'is.null','studio_scheduled_at':'is.null','select':'id'},1,patch)
            need(ack==[{'id':t['id']}],'output_cas_unconfirmed_do_not_replay')
        after=batch(PAIRS,['output_caption','error_messages']);srcafter=batch([v[0] for v in PAIRS.values()],['output_caption'])
        for n,(sn,_) in PAIRS.items():
            t=targets[n];a=after[n]
            need(a['output_status']=='Skipped' and a['error_messages']==plans[n]['error_messages'] and stamp(a['updated_at'])==stamp(at),'disposition_readback')
            need(all(a[k]==t[k] for k in FIELDS if k not in ('output_status','updated_at')),'non_disposition_field_changed')
            exact(srcafter[sn],E[sn])
        print('ISSUE4630_DUPLICATE_DISPOSITION_OUTCOME='+compact({'outputs':sorted(PAIRS),'retired':2,'counterparts_preserved':2,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'deleted':0,'db':m}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()
