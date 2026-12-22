"""Exact approved #9275 count reconciliation, no approval/schedule/provider writes."""
import argparse,datetime as dt,hashlib,json,os,re,sys
from pathlib import Path
D=json.loads(Path(__file__).with_name('issue4630-ig9275-approved-count-scope.json').read_text())
KEY='SM_Studio_Native_Gallery_2873'
PROJ='https://vkwvscgisqsbuwagdvtb.supabase.co'
def need(x,m):
    if not x:raise RuntimeError(m)
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def inst(x):return dt.datetime.fromisoformat(str(x).replace('Z','+00:00'))
def package(r,ss):
    need(r['output_number']==9275 and r['id']==D['id'] and r['airtable_record_id']==D['airtable_record_id'],'output_identity')
    need(r['output_status']=='Approved for Publishing' and r['review_status']=='Approved' and r['publish_status']=='Ready to Schedule' and r['auto_publish_enabled'] is True and r['do_not_publish'] is False and r['publish_retry_eligible'] is False and r['render_status']=='Native Photo Route' and r['platform']=='Instagram' and r['platform_output_type']=='Instagram Carousel','output_revision_or_state')
    need(inst(r['scheduled_post_date'])==inst(D['date']) and inst(r['scheduled_post_date'])>dt.datetime.now(dt.timezone.utc)+dt.timedelta(days=30),'schedule_unchanged')
    need(not any(r[k] for k in ('published_at','platform_post_url','platform_publish_response','platform_publish_response_text','ig_carousel_next_retry_at','publish_next_retry_at')),'saved_provider_identity')
    b=r['error_messages'];need(not any(v not in (None,'',False,0,'0','false','null',[],{}) for k,v in b.items() if re.search(r'^(Studio_Publish_Dispatch_(At|Note|Count)|Publish_(Started_At|Locked_By|Locked_At|Attempt_Count)|Last_Publish_Attempt_At|Platform_(Post|Media)_ID|IG_Carousel_(Parent_Container_ID|Published_Media_ID))$',k)),'saved_provider_identity')
    sa=r['selected_assets'];clips=sa['selected_clips'];need(sa['authority']=='studio_owner_uploaded_exact_source' and sa['aspect_ratio']=='4:5' and len(clips)==r['selected_clip_count']==4 and r['render_clip_list']==clips and sa[KEY]==b[KEY]==D['marker'],'manifest_integrity')
    need(b['Requested_Carousel_Slide_Count_Exact']==4 and b['Image_Count']==4 and r['ig_carousel_children_ready_count']==0 and r['ig_carousel_status']=='Assets Ready','native_original_count')
    digest=hashlib.sha256(compact([[c['order'],c['media_asset_record_id'],c['google_drive_file_id'],c['url'],c['sha256']] for c in clips]).encode()).hexdigest()
    need(digest==D['marker']['package_sha256'] and len(ss)==4 and len({c['google_drive_file_id'] for c in clips})==4 and len({c['sha256'] for c in clips})==4,'package_fingerprint')
    for i,(s,c) in enumerate(zip(sorted(ss,key=lambda x:x['current_order']),clips),1):
        f=s['fields'];need(s['id']==D['slides'][i-1] and s['current_order']==c['order']==i and not s['deleted_from_carousel'] and not s['ig_child_container_id'],'exact_slide_membership')
        need(f['PO_Output_ID']==[9275] and f['Platform Output']==[D['airtable_record_id']] and f['Final Image URL']==f['Asset_4x5_Public_URL']==c['url'] and f['Asset_4x5_Public_Status']=='Ready' and f['Google Drive File ID']==c['google_drive_file_id'] and f['Asset_Family_Key']==c['media_asset_record_id'] and f[KEY]['package_sha256']==digest and f[KEY]['sha256']==c['sha256'] and f[KEY]['owned_media_verified'] is True,'slide_readback_no_replay')
    return digest
def selftest():
    need(D['n']==9275 and len(D['slides'])==4 and len(set(D['slides']))==4 and D['marker']['slide_count']==4 and D['expected_old']['image_count']==3 and D['expected_old']['ig_carousel_child_count']==3,'scope')
    print('IG9275_COUNT_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    p=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(p/'.env',override=False);sys.path.insert(0,str(p))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as gov
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJ,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];h={'apikey':key,'Authorization':'Bearer '+key};m={'calls':0,'rows':0,'bytes':0}
    def guard():need(gov.enabled() and not gov.recovery_read_only_active() and not gov.circuit_open(),'governor_unavailable')
    def call(method,table,params,n,patch=None):
        guard();m['calls']+=1;need(m['calls']<=4,'call_budget')
        with requests.request(method,PROJ+'/rest/v1/'+table,headers={**h,**({'Prefer':'return=representation'} if patch else {})},params=params,json=patch,timeout=25,allow_redirects=False) as r:
            need(r.ok,'output_cas_unconfirmed_no_replay:'+str(r.status_code));m['bytes']+=len(r.content);need(m['bytes']<=256*1024,'byte_budget');v=r.json();need(isinstance(v,list) and len(v)==n,'exact_cardinality_no_replay');m['rows']+=len(v);need(m['rows']<=7,'row_budget');return v
    guard()
    with gov.resource_slot('recovery_media_stage',key='issue4630-approved-count-9275',limit=1,wait_seconds=0):
        sel='id,output_number,airtable_record_id,updated_at,output_status,review_status,publish_status,auto_publish_enabled,do_not_publish,publish_retry_eligible,render_status,platform,platform_output_type,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,platform_publish_response,platform_publish_response_text,ig_carousel_next_retry_at,publish_next_retry_at,selected_assets,render_clip_list,selected_clip_count,image_count,assets_ready_count,ig_carousel_child_count,ig_carousel_children_ready_count,ig_carousel_status,error_messages'
        q={'id':'eq.'+D['id'],'select':sel,'limit':2}
        r=call('GET','platform_outputs',q,1)[0]
        need(inst(r['updated_at'])==inst(D['revision']) and all(r[k]==v for k,v in D['expected_old'].items()),'output_revision_or_state')
        ss=call('GET','carousel_slides',{'deleted_from_carousel':'eq.false','fields->PO_Output_ID':'cs.[9275]','select':'id,current_order,deleted_from_carousel,ig_child_container_id,fields','order':'current_order','limit':5},4)
        digest=package(r,ss)
        at=dt.datetime.now(dt.timezone.utc).isoformat()
        b=dict(r['error_messages']);b['SM_4630_Approved_Native_Count_Reconciliation_v1']={'at':at,'package_sha256':digest,'previous_counts':D['expected_old'],'verified_count':4,'approval_and_schedule_preserved':True,'provider_writes':0}
        changes={'image_count':4,'assets_ready_count':4,'ig_carousel_child_count':4,'updated_at':at,'error_messages':b}
        ack=call('PATCH','platform_outputs',{'id':'eq.'+D['id'],'updated_at':'eq.'+r['updated_at'],'output_status':'eq.Approved for Publishing','review_status':'eq.Approved','scheduled_post_date':'eq.'+r['scheduled_post_date'],'published_at':'is.null','platform_post_url':'is.null','image_count':'eq.3','ig_carousel_child_count':'eq.3','select':'id'},1,changes);need(ack==[{'id':D['id']}],'output_cas_unconfirmed_no_replay')
        v=call('GET','platform_outputs',q,1)[0];need(package(v,ss)==digest and all(v[k]==4 for k in ('image_count','assets_ready_count','ig_carousel_child_count')) and v['error_messages']==b and v['studio_scheduled_at']==r['studio_scheduled_at'],'output_readback_no_replay')
        print('IG9275_COUNT_OUTCOME='+compact({'output_number':9275,'count':4,'scheduled_post_date':v['scheduled_post_date'],'approved':True,'schedule_writes':0,'provider_writes':0,'video_renders':0,'db':m}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()
