"""Owner-authorized editorial near-duplicate retirement, #4630.
Do not relabel historical publication, delete media, release holds or approve/schedule.
Replay of any accepted or ambiguous mutation is prohibited.
"""
import argparse,copy,datetime as dt,hashlib,json,os,re,sys,io,contextlib,importlib.util
from pathlib import Path
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
ROWS=json.loads(r'''[{"id":"18efcb64-c120-45d7-aedc-600f0a9b21fe","output_number":10277,"content_item_id":"8e6985a2-2727-43f8-9a71-44c5963b2d19","content_profile_id":"3d0d5221-9e53-4513-972c-67b70963a97d","airtable_record_id":"recy8190kbc4U267a","platform":"Facebook","platform_output_type":"Facebook Photo Set","output_title":"Windy City Myth","updated_at":"2026-12-01 21:00:52.462+00","output_status":"Published","review_status":"Approved","publish_status":"Published","render_status":"Native Photo Route","do_not_publish":false,"auto_publish_enabled":true,"publish_retry_eligible":false,"scheduled_post_date":"2026-11-20 17:30:00+00","studio_scheduled_at":null,"published_at":"2026-11-20 17:34:06+00","platform_post_url":"https://www.facebook.com/ChicagoShining/posts/122152073013022170","production_approved_at":null,"publish_hold_reason":null,"publish_hold_source":null,"publish_hold_set_at":null,"publish_next_retry_at":null,"test_run_id":null,"caption_md5":"1b923ead47e714813d2d10a72e29f46e"},{"id":"d52f1fc4-6820-4a78-80f5-947854a1ef48","output_number":5438,"content_item_id":"39e596a3-df75-4cd3-91cc-80ad2e49dd6a","content_profile_id":"3d0d5221-9e53-4513-972c-67b70963a97d","airtable_record_id":"recHYseZNYeA81aWC","platform":"Facebook","platform_output_type":"Facebook Photo Set","output_title":"Windy City Name Myth","updated_at":"2026-12-21 16:24:52.477849+00","output_status":"In Production","review_status":null,"publish_status":"Not Ready","render_status":"Native Photo Route","do_not_publish":true,"auto_publish_enabled":false,"publish_retry_eligible":false,"scheduled_post_date":null,"studio_scheduled_at":null,"published_at":null,"platform_post_url":null,"production_approved_at":null,"publish_hold_reason":null,"publish_hold_source":null,"publish_hold_set_at":null,"publish_next_retry_at":null,"test_run_id":null,"caption_md5":"f72c477674320c2284d9ccd49de5c735"}]''')
SLIDES=json.loads(r'''[{"id":"4d34c1a8-a9f2-4773-876f-747a1c60d1f6","airtable_record_id":"recRqOSFrK7cjiq2o","current_order":1,"updated_at":"2026-12-21 16:24:52.477849+00","ig_child_container_id":null,"output_link":[5438],"record_link":["recHYseZNYeA81aWC"],"url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/0.jpg","current_url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/0.jpg","review":"Final Approved","approved":"true"},{"id":"0edd4496-e76f-4312-bbc4-bc17e3ea7347","airtable_record_id":"recZWTvwZQuCD63NK","current_order":2,"updated_at":"2026-12-21 16:24:52.477849+00","ig_child_container_id":null,"output_link":[5438],"record_link":["recHYseZNYeA81aWC"],"url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/1.jpg","current_url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/1.jpg","review":"Final Approved","approved":"true"},{"id":"51c5b79d-e893-4881-bae9-02488201fcab","airtable_record_id":"recKHTzFDEz9kKGY9","current_order":3,"updated_at":"2026-12-21 16:24:52.477849+00","ig_child_container_id":null,"output_link":[5438],"record_link":["recHYseZNYeA81aWC"],"url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/2.jpg","current_url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/2.jpg","review":"Final Approved","approved":"true"},{"id":"13c94ce3-e31d-4652-bd3b-df7276e06b8a","airtable_record_id":"rec1S3X9amssYogY3","current_order":4,"updated_at":"2026-12-21 16:24:52.477849+00","ig_child_container_id":null,"output_link":[5438],"record_link":["recHYseZNYeA81aWC"],"url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/3.jpg","current_url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/3.jpg","review":"Final Approved","approved":"true"}]''')
HISTORY=json.loads(r'''{"Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/0.jpg","Output_Notes":"Studio single-parent output seed. Production Request Output PRO-20261017124956-D3M74S is the per-platform execution authority.","Carousel Slides":["recRqOSFrK7cjiq2o","recZWTvwZQuCD63NK","recKHTzFDEz9kKGY9","rec1S3X9amssYogY3"],"FB_Publish_Status":"Ready for Assets","Review_Decision_At":"2026-10-17T14:51:12.854Z","Selected_Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/0.jpg","Auto_Publish_Enabled":true,"Studio_Publish_Dispatch_At":"2026-11-15T01:46:52.600Z","Studio_Publish_Dispatch_Note":"overdue-rescue: skipped: facebook_not_ready_for_assets","Studio_Publish_Dispatch_Count":2,"SM_4630_Sibling_Gallery_Provenance_v1":{"at":"2026-12-21T16:24:52.477849+00:00","slides":[{"order":1,"sha256":"6341dd4f1de002d2fb48685d35088c3feee8036f6ffa61ba377d87407bb43a89","drive_id":"1x4F5jVFkyvtIi7HL3Am1quAaPE6GWnH4","source_url":"https://media.chicagoshining.com/studio/previews/lettered/rec400MhnHObWREzn/0.jpg","target_url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/0.jpg","asset_record":"recPj9hF3TBz0nuwe","slide_record":"recRqOSFrK7cjiq2o"},{"order":2,"sha256":"f81fcc5f1b06d5211c00714adc6e8bfe05b26733f16cf8c3e0fdd5836ee47baa","drive_id":"1XBW_7TZFZISIEDYQUtENooZQd2yI64t3","source_url":"https://media.chicagoshining.com/studio/previews/lettered/rec400MhnHObWREzn/1.jpg","target_url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/1.jpg","asset_record":"rece8Caj5VboCDYsJ","slide_record":"recZWTvwZQuCD63NK"},{"order":3,"sha256":"369b74c9d0410267e946b7064f340d4edb15d8f4765b75a9dad2d674bb7445c9","drive_id":"1F5_uD-fKQZqrmVY8lGZwAX9mwC5kc9Xp","source_url":"https://media.chicagoshining.com/studio/previews/lettered/rec400MhnHObWREzn/2.jpg","target_url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/2.jpg","asset_record":"rec9yDte24qlnf1II","slide_record":"recKHTzFDEz9kKGY9"},{"order":4,"sha256":"0b778ae68412447bc7fe4f86bff5c78cb9e9dae375bbdde4e6bdb9b4d426354d","drive_id":"11hKglnxD-VoBPiaoe9T2cytUzRsclyeg","source_url":"https://media.chicagoshining.com/studio/previews/lettered/rec400MhnHObWREzn/3.jpg","target_url":"https://media.chicagoshining.com/studio/previews/lettered/recHYseZNYeA81aWC/3.jpg","asset_record":"recVgJTi0lurSrKYS","slide_record":"rec1S3X9amssYogY3"}],"proof_run":"50843668143","hold_preserved":true,"source_output_id":"1dfcb519-7c33-46de-a352-f8c2ea4af964","approval_unchanged":true,"publishing_authorized":false,"provider_reconciliation_required":true},"Studio_Overdue_Evidence_Audit_20261120":{"category":"prior_dispatch_without_confirmed_remote_publication","checked_at":"2026-11-21T03:55:15Z","evidence_scope":"Supabase saved state only; live provider status not yet verified","action_required":"reconcile provider feed or job receipt before any retry or state change","last_known_due_at":"2026-11-15T01:45:00+00:00","provider_verification":"NOT VERIFIED","automatic_provider_retry_authorized":false},"SM_False_Changes_Requested_Recovery_2563":{"at":"2026-11-21T23:56:09.700788+00:00","issue":2563,"reason":"provider_reconciliation_required","operation":"false_human_revision_reclassification","publishing_authorized":false,"previous_output_status":"Changes Requested","previous_render_status":"Native Photo Route","previous_review_status":"Changes Requested","publish_hold_preserved":true,"previous_publish_status":"Not Ready","previous_auto_publish_enabled":false,"editorial_recovery_was_automatic":false},"Studio_Overdue_Preflight_Repair_20261120":{"stage":"FB0 photo asset preparation","action":"Rebuild approved 1:1 photo set with actual selected images and ready counts; preview and fresh Factory review, then authenticated provider duplicate check before MAE rescheduling","reason":"Facebook Photo Set: zero selected gallery/image assets, no final/publish file, no Facebook child IDs, last receipt skipped before assets, previously Approved/Ready with an overdue date","audited_at":"2026-11-21T06:59:55Z","prior_schedule":"2026-11-15T01:45:00+00:00","prior_dispatch_note":"overdue-rescue: skipped: facebook_not_ready_for_assets","prior_output_status":"Approved for Publishing","prior_review_status":"Approved","prior_dispatch_count":2,"prior_publish_status":"Ready to Publish","prior_fb_publish_status":"Ready for Assets","publish_retry_authorized":false,"prior_auto_publish_enabled":true,"prior_publish_retry_eligible":null,"fresh_human_approval_required":true,"provider_publication_unverified":true,"no_saved_creation_identity_found":true},"Studio_Overdue_Provider_Lane_V2_20261120":{"lane":"prior_dispatch_no_exact_remote_id","audited_at":"2026-11-21T04:08:16Z","identity_evidence":"saved Supabase state only (no external published receipt)","new_upload_authorized":false,"provider_visibility_proven":false},"Studio_Recovery_Source_Gallery_Verified_20261121":{"type":"FB0 source gallery cardinality metadata repair ONLY","updated_at":"2026-11-21T08:08:59Z","published_at_saved":false,"source_image_count":4,"all_source_images_4x5":true,"cdn_verified_artifact":14699275591,"media_file_transformed":false,"publish_retry_authorized":false,"canonical_source_manifest":"repair/manifests/issue2374-fb-source-gallery-36-20261121.json","cdn_http_headers_verified":true,"source_gallery_fingerprint":"3be8e78ec0365e8f01d13848a7d3e10c","fb_platform_asset_package_ready":false,"fb_provider_photo_ids_confirmed":false,"cdn_verified_http_readonly_action_run":44883330741,"fresh_human_factory_approval_required":true,"source_order_unique_and_cover_verified":true}}''')
FIELDS=["id","output_number","content_item_id","content_profile_id","airtable_record_id","platform","platform_output_type","output_title","updated_at","output_status","review_status","publish_status","render_status","do_not_publish","auto_publish_enabled","publish_retry_eligible","scheduled_post_date","studio_scheduled_at","published_at","platform_post_url","production_approved_at","publish_hold_reason","publish_hold_source","publish_hold_set_at","publish_next_retry_at","test_run_id"]
PAIRS={5438:[10277]}
E={x['output_number']:x for x in ROWS}
SOURCES=sorted({v for vv in PAIRS.values() for v in vv})
KEY='SM_4630_Owner_Duplicate_Disposition_v1'
MARK='SM_False_Changes_Requested_Recovery_2563'
PREF='Studio_Overdue_Preflight_Repair_20261120'
PROFILE='3d0d5221-9e53-4513-972c-67b70963a97d'
OWNER='831080826745798'
LIMIT={'calls':8,'rows':16,'bytes':128*1024}
HISTORY_PATTERN=r'(publish.*(attempt|dispatch|lock)|container.*id|post.*id|creation.*id|provider.*receipt|factory.*safety.*hold|SM_4630_Owner_Duplicate_Disposition)'
SLIDE_SELECT='id,airtable_record_id,current_order,updated_at,fields,ig_child_container_id'
SLIDE_REV_SELECT='id,airtable_record_id,current_order,updated_at,ig_child_container_id'
def need(x,why):
    if not x:raise RuntimeError(why)
def stamp(x):return dt.datetime.fromisoformat(x.replace('Z','+00:00')) if x else None
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def exact(got,want):
    for k in FIELDS:
        a,b=got[k],want[k]
        need((stamp(a)==stamp(b) if k.endswith('_at') or k=='scheduled_post_date' else a==b),'exact_revision_or_state_changed:'+str(want['output_number'])+':'+k)
    need(isinstance(got['output_caption'],str) and hashlib.md5(got['output_caption'].encode()).hexdigest()==want['caption_md5'],'caption_identity_changed')
def clean_history(b,want):
    need(isinstance(b,dict) and KEY not in b and b==HISTORY,'existing_history_evidence')
    need(b[PREF]['no_saved_creation_identity_found'] is True and b[PREF]['publish_retry_authorized'] is False,'unreconciled_provider_or_approval_or_hold')
def verify_slide_inventory(rows):
    want={s['id']:s for s in SLIDES};got={s['id']:s for s in rows}
    need(len(rows)==len(want)==4 and set(got)==set(want),'active_slide_inventory_changed')
    for i,s in want.items():
        a=got[i]
        for k,v in s.items():
            need((stamp(a[k])==stamp(v) if k=='updated_at' else a[k]==v),'active_slide_changed:'+str(s['output_link'][0])+':'+k)
        need(s['ig_child_container_id'] is None and s['review']=='Final Approved' and s['approved']=='true','slide_history_changed')
    return True
def expected_post(n):
    return OWNER+'_'+E[n]['platform_post_url'].rsplit('/',1)[1]
def proof_check(p):
    need(p['outputs']==sorted(PAIRS) and p['provider_writes']==p['output_writes']==0 and p['retry_authorized'] is False and p['nonpublication_proved'] is False,'proof_scope')
    c=p['coverage'];need(len(c)==1 and c[0]['profile']==PROFILE and c[0]['owner_verified'] is True and c[0]['expected_posts']==c[0]['verified_posts']==1 and c[0]['remote_unavailable']==0,'provider_coverage')
    need(p['db']['db_calls']==1 and p['db']['db_rows']==3 and p['db']['db_bytes']<=32*1024 and p['db']['graph_gets']==2 and p['db']['source_image_gets']==4 and p['db']['provider_image_gets']<=4,'proof_budget')
    for n,ss in PAIRS.items():
        ms=p['results'][str(n)];need(len(ms)==len(ss) and {m['id'] for m in ms}=={expected_post(s) for s in ss},'exact_candidate_scope')
        for sn in ss:
            m=next(a for a in ms if a['id']==expected_post(sn))
            count=len({sl['url'] for sl in SLIDES if sl['output_link']==[n]})
            need(m.get('full_set_match') is False and m.get('ordered_full_match') is False and m.get('incomplete') is False and m['target_photos']==count==4 and m['strict_distinct_matches']==3 and stamp(m['date'])==stamp(E[sn]['published_at']),'near_duplicate_or_receipt_changed')
    return p
def validate_pair(t,sources):
    n=t['output_number'];exact(t,E[n])
    need(t['output_status']=='In Production' and t['do_not_publish'] is True and t['auto_publish_enabled'] is False and t['publish_retry_eligible'] is False and t['review_status'] is None and t['publish_status']=='Not Ready' and not any(t[k] for k in ('published_at','platform_post_url','scheduled_post_date','studio_scheduled_at','publish_next_retry_at','production_approved_at','test_run_id','publish_hold_reason','publish_hold_source','publish_hold_set_at')),'unsafe_target')
    clean_history(t['error_messages'],E[n])
    for sn in PAIRS[n]:
        s=sources[sn];exact(s,E[sn])
        need(all(t[k]==s[k] for k in ('content_profile_id','platform','platform_output_type')) and t['content_item_id']!=s['content_item_id'] and s['review_status']=='Approved' and s['do_not_publish'] is False and s['output_status']==s['publish_status']=='Published' and s['published_at'] and s['platform_post_url'],'counterpart_not_preserved')
def body(t,sources,p,at):
    validate_pair(t,sources);n=t['output_number']
    b=copy.deepcopy(t['error_messages'])
    ss=[{'output_number':sn,'output_id':sources[sn]['id'],'content_item_id':sources[sn]['content_item_id'],'output_title':sources[sn]['output_title'],'revision':sources[sn]['updated_at'],'published_at':sources[sn]['published_at'],'platform_post_url':sources[sn]['platform_post_url'],'provider_post_id':expected_post(sn)} for sn in PAIRS[n]]
    b[KEY]={'schema':'studio.owner-exact-duplicate-disposition.1','at':at,'owner_authorized':True,'owner_decision':'Retire please; repeated explicit authorization to retire #5438; https://github.com/jtl6713/SM-Pipeline-V2/issues/4630#issuecomment-8120471078','action':'retired_owner_editorial_near_duplicate_not_published','output_number':n,'output_id':t['id'],'content_item_id':t['content_item_id'],'content_profile_id':t['content_profile_id'],'platform':t['platform'],'platform_output_type':t['platform_output_type'],'caption_md5':E[n]['caption_md5'],'counterpart_output_number':ss[0]['output_number'],'counterpart_output_id':ss[0]['output_id'],'published_counterparts':ss,'prior_audit':'https://github.com/jtl6713/SM-Pipeline-V2/issues/4630#issuecomment-7930993468','revalidated_provider_matches':p['results'][str(n)],'slide_ids':[sl['id'] for sl in SLIDES if sl['output_link']==[n]],'prior_output_status':t['output_status'],'prior_review_status':t['review_status'],'prior_publish_status':t['publish_status'],'prior_revision':t['updated_at'],'different_caption_and_content_item':True,'active_slide_order_conflict_preserved':False,'distinct_source_urls_verified':4,'visual_match_not_byte_identity':True,'historical_provider_nonpublication_proved':False,'original_history_preserved':True,'original_hold_preserved':True,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'publishing_authorized':False}
    return {'output_status':'Skipped','error_messages':b,'updated_at':at}
def load_audit():
    path=Path(__file__).with_name('issue4630-album13-exact-reconciliation.py')
    spec=importlib.util.spec_from_file_location('audit',path);a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a);return a
def scope_audit(a):
    a.ACCOUNTS=((PROFILE,''),)
    a.SETTINGS={k:v for k,v in a.SETTINGS.items() if k=='FACEBOOK_GRAPH_API_VERSION' or k.startswith('FACEBOOK_PAGE_')}
    a.TARGETS=[t for t in a.TARGETS if t['n'] in PAIRS]
    a.CANDIDATES={str(n):{'title':E[n]['output_title'],'ids':[expected_post(sn) for sn in PAIRS[n]]} for n in PAIRS}
    need({t['n'] for t in a.TARGETS}==set(PAIRS) and len({i for v in a.CANDIDATES.values() for i in v['ids']})==1,'fixed_proof_scope')
    for t in a.TARGETS:
        n=t['n'];expected=sorted({s['url'] for s in SLIDES if s['output_link']==[n]});need(len(expected)==4 and t['urls']==expected and all(s['record_link']==[E[n]['airtable_record_id']] and s['current_url']==s['url'] for s in SLIDES if s['output_link']==[n]),'proof_lineage')
def selftest():
    need(set(PAIRS)=={5438} and set(E)=={5438,10277},'fixed_scope')
    a=load_audit();a.selftest();scope_audit(a);verify_slide_inventory(SLIDES)
    p={'outputs':[5438],'results':{'5438':[{'id':expected_post(10277),'date':E[10277]['published_at'],'full_set_match':False,'ordered_full_match':False,'incomplete':False,'target_photos':4,'remote_photos':4,'strict_distinct_matches':3}]},'coverage':[{'profile':PROFILE,'owner_verified':True,'expected_posts':1,'verified_posts':1,'remote_unavailable':0}],'db':{'db_calls':1,'db_rows':3,'db_bytes':618,'graph_gets':2,'source_image_gets':4,'provider_image_gets':4},'provider_writes':0,'output_writes':0,'retry_authorized':False,'nonpublication_proved':False}
    proof_check(p);clean_history(HISTORY,E[5438])
    for changes in ({'strict_distinct_matches':2},{'incomplete':True},{'id':'unexpected'}):
        bad=copy.deepcopy(p);bad['results']['5438'][0].update(changes)
        try:proof_check(bad)
        except RuntimeError:pass
        else:raise AssertionError('unsafe_fixture_accepted')
    for h in ({**HISTORY,KEY:{}},{**HISTORY,'Publish_Attempt_Count':1}):
        try:clean_history(h,E[5438])
        except RuntimeError:pass
        else:raise AssertionError('unexpected_history_accepted')
    old=globals()['exact']
    try:
        globals()['exact']=lambda got,want:need(all(got[k]==want[k] for k in FIELDS),'fixture_revision')
        t=copy.deepcopy(E[5438]);t['error_messages']=copy.deepcopy(HISTORY)
        q=body(t,E,p,'2026-12-27T12:00:00Z')
        need(set(q)=={'output_status','updated_at','error_messages'} and q['output_status']=='Skipped' and t['do_not_publish'] and KEY not in t['error_messages'],'positive_patch_fixture')
        t['output_status']='Skipped'
        try:body(t,E,p,'2026-12-27T12:00:00Z')
        except RuntimeError:pass
        else:raise AssertionError('replay_accepted')
    finally:globals()['exact']=old
    print('ISSUE4630_5438_DISPOSITION_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    from studio_produce import workload_governor as governor
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJECT,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    m={k:0 for k in LIMIT}
    def allowed():need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),'governor_unavailable')
    def call(method,table,params,n,patch=None):
        allowed();m['calls']+=1;need(m['calls']<=LIMIT['calls'],'call_budget')
        with requests.request(method,PROJECT+'/rest/v1/'+table,headers={**headers,**({'Prefer':'return=representation'} if patch else {})},params=params,json=patch,timeout=25,allow_redirects=False) as res:
            need(res.ok,'mutation_or_read_unconfirmed_do_not_replay');m['bytes']+=len(res.content);a=res.json()
            need(isinstance(a,list) and len(a)==n,'exact_cardinality_do_not_replay');m['rows']+=len(a)
            need(all(m[k]<=LIMIT[k] for k in ('rows','bytes')),'db_budget');return a
    def batch(numbers,extra):
        ids=[E[n]['id'] for n in numbers];return {x['output_number']:x for x in call('GET','platform_outputs',{'id':'in.('+','.join(ids)+')','select':','.join(FIELDS+extra),'limit':len(ids)+1},len(ids))}
    def active_slides(full=True):
        raw=call('GET','carousel_slides',{'deleted_from_carousel':'eq.false','or':'('+','.join('fields->PO_Output_ID.cs.['+str(n)+']' for n in PAIRS)+')','select':SLIDE_SELECT if full else SLIDE_REV_SELECT,'limit':5},4)
        if not full:
            expected={s['id']:{k:s[k] for k in SLIDE_REV_SELECT.split(',')} for s in SLIDES}
            for row in raw:
                w=expected.pop(row['id'])
                need(all(stamp(row[k])==stamp(v) if k=='updated_at' else row[k]==v for k,v in w.items()),'slide_revision_changed')
            need(not expected,'slide_membership_changed');return
        out=[]
        for row in raw:
            f=row.pop('fields')
            row.update(output_link=f.get('PO_Output_ID'),record_link=f.get('Platform Output'),url=f.get('Final Image URL'),current_url=f.get('Current Image URL'),review=f.get('Review Status'),approved=str(f.get('Shared_Asset_Approved')).lower())
            out.append(row)
        return out
    h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner_unverified')
    with governor.resource_slot('recovery_media_stage',key='issue4630-owner-5438-retirement',limit=1,wait_seconds=0):
        targets=batch(PAIRS,['output_caption','error_messages']);sources=batch(SOURCES,['output_caption']);verify_slide_inventory(active_slides())
        for t in targets.values():validate_pair(t,sources)
        # Recheck only the two known Meta posts; never traverse account history.
        allowed();audit=load_audit();scope_audit(audit)
        log=io.StringIO()
        with contextlib.redirect_stdout(log):audit.main()
        lines=[l for l in log.getvalue().splitlines() if l.startswith('ISSUE4630_ALBUM13_OUTCOME=')]
        need(len(lines)==1,'provider_proof_missing')
        p=proof_check(json.loads(lines[0].split('=',1)[1]))
        m['calls']+=p['db']['db_calls'];m['rows']+=p['db']['db_rows'];m['bytes']+=p['db']['db_bytes'];need(all(m[k]<=LIMIT[k] for k in LIMIT),'db_budget')
        at=dt.datetime.now(dt.timezone.utc).isoformat()
        plans={n:body(targets[n],sources,p,at) for n in PAIRS}
        for n,patch in plans.items():
            t=targets[n]
            ack=call('PATCH','platform_outputs',{'id':'eq.'+t['id'],'updated_at':'eq.'+t['updated_at'],'output_status':'eq.In Production','review_status':'is.null','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','publish_retry_eligible':'eq.false','publish_status':'eq.Not Ready','published_at':'is.null','platform_post_url':'is.null','scheduled_post_date':'is.null','studio_scheduled_at':'is.null','select':'id'},1,patch)
            need(ack==[{'id':t['id']}],'output_cas_unconfirmed_do_not_replay')
        after=batch(PAIRS,['output_caption','error_messages']);srcafter=batch(SOURCES,['output_caption']);active_slides(False)
        for n in PAIRS:
            t=targets[n];a=after[n]
            need(a['output_status']=='Skipped' and a['error_messages']==plans[n]['error_messages'] and stamp(a['updated_at'])==stamp(at) and a['output_caption']==t['output_caption'],'disposition_readback')
            need(all(a[k]==t[k] for k in FIELDS if k not in ('output_status','updated_at')),'non_disposition_field_changed')
        for sn in SOURCES:exact(srcafter[sn],E[sn])
        print('ISSUE4630_5438_DISPOSITION_OUTCOME='+compact({'outputs':sorted(PAIRS),'retired':1,'counterparts_preserved':1,'slides_preserved':4,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'deleted':0,'video_renders':0,'db':m,'provider':p['db']}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()

