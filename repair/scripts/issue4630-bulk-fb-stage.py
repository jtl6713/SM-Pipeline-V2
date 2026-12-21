"""Reviewed fixed-scope bounded bulk pre-provider stage archival.
General algorithm accepts at most 50 prequalified manifest entries; this release
is fixed to exact two, with no automatic approval, schedule, or provider calls.
No runtime selector or wider fallback. Exact zero-attempt historical flags stay in
the immutable archive receipt.
"""
import argparse,copy,datetime as dt,json,os,sys
from pathlib import Path
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
T=json.loads(r'''[{"id":"f8f79563-4c72-4dcb-b29e-afa6ba4ecf36","n":10750,"revision":"2026-12-21 14:33:05.884821+00","preflight":{"action":"Repair media/caption, preview, fresh human approval, then MAE reschedule after provider duplicate preflight","reason":"E Line beach-run concept uses Union Station imagery","audited_at":"2026-11-21T04:09:25Z","prior_status":"Ready to Publish","prior_schedule":"2026-11-20T06:16:56.844+00:00","prior_review_status":"Approved","no_provider_call_executed":true,"prior_publish_retry_eligible":true,"provider_publication_unverified":true},"lane":{"lane":"no_saved_dispatch_preflight_required","audited_at":"2026-11-21T04:08:16Z","identity_evidence":"saved Supabase state only (no external published receipt)","new_upload_authorized":false,"provider_visibility_proven":false},"qa_reason":"Approved manifest source image names show Los Angeles Union Station, but current caption describes E Line beach route/Venice","media_receipt":{"scope":"technical_media_only","status":"verified","version":1,"evidence":"public_media_full_bytes_and_geometry_verified","checked_at":"2026-12-21T14:33:05.884821+00:00","native_source_count":4,"publishing_authorized":false,"scheduling_authorized":false,"requires_human_approval":true},"stale":{"Studio_Publish_Dispatch_At":"2026-11-20T06:01:55.039Z","Studio_Publish_Dispatch_Note":"facebook-native-reel: skipped=qa_1050_verification_required","Studio_Publish_Dispatch_Count":"0","Publish_Attempt_Count":"0","FB_Slideshow_Status":"Retry Pending","FB_Slideshow_Error_Message":"FB0 did not find the expected complete ordered 4:5 asset set."},"assets":[{"rid":"recHqxzj8dEXF5N7B","order":"1","name":"Santa-Monica-Beach-2__4x5__fill-crop-v2.jpg"},{"rid":"reckII7cMYG6nNFbX","order":"2","name":"Santa-Monica-Beach-13__4x5__fill-crop-v2.jpg"},{"rid":"recHV6aDrs26dJ6pa","order":"3","name":"Santa-Monica-Beach-15__4x5__fill-crop-v2.jpg"},{"rid":"recb4PzJpiNib2AT4","order":"4","name":"Santa-Monica-Beach-19__4x5__fill-crop-v2.jpg"}]},{"id":"eac42a22-6836-40a3-97d5-ff9d0c8f6931","n":10760,"revision":"2026-12-21 14:33:05.884821+00","preflight":{"action":"Repair media/caption, preview, fresh human approval, then MAE reschedule after provider duplicate preflight","reason":"Hollywood Sign angles concept uses Walk of Fame imagery","audited_at":"2026-11-21T04:09:25Z","prior_status":"Ready to Publish","prior_schedule":"2026-11-20T13:30:00+00:00","prior_review_status":"Approved","no_provider_call_executed":true,"prior_publish_retry_eligible":true,"provider_publication_unverified":true},"lane":{"lane":"no_saved_dispatch_preflight_required","audited_at":"2026-11-21T04:08:16Z","identity_evidence":"saved Supabase state only (no external published receipt)","new_upload_authorized":false,"provider_visibility_proven":false},"qa_reason":"Approved manifest source image names show Walk of Fame, but current caption describes Hollywood Sign viewpoint spots","media_receipt":{"scope":"technical_media_only","status":"verified","version":1,"evidence":"public_media_full_bytes_and_geometry_verified","checked_at":"2026-12-21T14:33:05.884821+00:00","native_source_count":4,"publishing_authorized":false,"scheduling_authorized":false,"requires_human_approval":true},"stale":{"Studio_Publish_Dispatch_At":"2026-11-20T14:01:12.849Z","Studio_Publish_Dispatch_Note":"facebook-native-reel: skipped=fbs3_retry_stage_mismatch","Studio_Publish_Dispatch_Count":"0","Publish_Attempt_Count":"0","FB_Slideshow_Status":"Retry Pending","FB_Slideshow_Error_Message":"FB0 did not find the expected complete ordered 4:5 asset set."},"assets":[{"rid":"recIThic5sLumMvMP","order":"1","name":"Hollywood-Signs-6__4x5__fill-crop-v2.jpg"},{"rid":"receWvjcFHdX6yxcY","order":"2","name":"Hollywood-Signs-2__4x5__fill-crop-v2.jpg"},{"rid":"recZ1MqgExG4Iztaz","order":"3","name":"Hollywood-Signs-4__4x5__fill-crop-v2.jpg"},{"rid":"recNaqc6Pugn7cCFH","order":"4","name":"Hollywood-Signs-10__4x5__fill-crop-v2.jpg"}]}]''')
ARCHIVE='SM_4630_Archived_PreProvider_Stage_v1'
EXPECTED={'platform':'Facebook','platform_output_type':'Facebook Photo Set','output_status':'Ready for Review','render_status':'Native Photo Route','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'fb_publish_status':'Manual Fallback Required','selected_clip_count':4,'publish_retry_eligible':False}
EMPTY=('studio_scheduled_at','scheduled_post_date','published_at','platform_post_url','platform_publish_response','platform_publish_response_text','publish_hold_reason','publish_hold_source','publish_hold_set_at','publish_asset_url')
def need(ok,why):
    if not ok:raise RuntimeError(why)
def instant(v):return dt.datetime.fromisoformat(v.replace('Z','+00:00'))
def validate(t,r,assets):
    need(r['id']==t['id'] and r['output_number']==t['n'] and instant(r['updated_at'])==instant(t['revision']) and all(r.get(k)==v for k,v in EXPECTED.items()),'exact_revision_or_state_changed')
    need(not any(r.get(k) for k in EMPTY),'new_provider_or_hold_or_schedule')
    b=r['error_messages'];known={'SM_Scheduling_Approval_Preflight_v1','Studio_Overdue_Provider_Lane_V2_20261120',*t['stale']}
    need(b.get('Studio_Overdue_Preflight_Repair_20261120')==t['preflight'] and b.get('Studio_Overdue_Provider_Lane_V2_20261120')==t['lane'] and t['preflight']['no_provider_call_executed'] is True and t['lane']['lane']=='no_saved_dispatch_preflight_required','preprovider_proof')
    mr=b.get('SM_Scheduling_Approval_Preflight_v1') or {};need({k:v for k,v in mr.items() if k!='signature'}==t['media_receipt'] and mr.get('signature'),'durable_media_receipt_changed')
    need(b.get('Backlog_20261120_Asset_Caption_Mismatch_Hold') is False and b.get('Backlog_20261120_Requires_Visual_Caption_Review') is False and b.get('Backlog_20261120_Asset_Caption_Mismatch_Reason')==t['qa_reason'],'qa_not_reconciled')
    need(all(str(b.get(k))==v for k,v in t['stale'].items()) and not b.get(ARCHIVE),'stale_stage_changed')
    c=(r.get('selected_assets') or {}).get('selected_clips') or []
    need(len(c)==4 and [str(x.get('order')) for x in c]==[x['order'] for x in t['assets']] and [x.get('mediaAssetRecordId') or x.get('media_asset_record_id') for x in c]==[x['rid'] for x in t['assets']],'ordered_manifest_changed')
    for a in t['assets']:
        q=assets[a['rid']];need(q['asset_name']==a['name'] and q['active'] is True and q['do_not_use'] is False and q['asset_status']=='Available' and q.get('rights')=='Owned' and q.get('profile')=='recF7UAn0LkMZZrWZ','asset_authority_changed')
    for k,v in b.items():
        if k not in known and any(x in k.lower() for x in ('publish','slideshow','remote','provider','approval','container','lock','facebook_post','fb_post','platform_media','platform_post')):
            need(v in (None,False,0,'','0','false','null','{}','[]',{},[]),'unreconciled_provider_or_approval_evidence')
def patch(t,r,at):
    b=copy.deepcopy(r['error_messages']);old={k:b.pop(k) for k in t['stale']}
    b[ARCHIVE]={'at':at,'output_number':t['n'],'reason':'FB0 incomplete gallery preflight; zero provider calls, dispatches and attempts; corrected owned ordered package, inactive stage archived before fresh Factory review','original_fb_publish_status':r['fb_publish_status'],'preserved_exact_original_values':old,'prior_preflight_receipt':'Studio_Overdue_Preflight_Repair_20261120','owner_history_run':50815919244,'owner_history_result':'no_candidate_in_bounded_prior_dispatch_window','asset_catalog_names':[a['name'] for a in t['assets']],'provider_writes':0,'approval_writes':0,'schedule_writes':0,'historical_nonpublication_proved':False,'fresh_authenticated_approval_required':True}
    return {'fb_publish_status':None,'error_messages':b,'updated_at':at}
def selftest():
    need(0<len(T)<=50 and {t['n'] for t in T}=={10750,10760},'fixed_scope')
    t=T[0];r={**EXPECTED,'id':t['id'],'output_number':t['n'],'updated_at':t['revision'],'selected_assets':{'selected_clips':[{'order':a['order'],'mediaAssetRecordId':a['rid']} for a in t['assets']]},'error_messages':{**t['stale'],'Studio_Overdue_Preflight_Repair_20261120':t['preflight'],'Studio_Overdue_Provider_Lane_V2_20261120':t['lane'],'SM_Scheduling_Approval_Preflight_v1':{**t['media_receipt'],'signature':'fixture'},'Backlog_20261120_Asset_Caption_Mismatch_Hold':False,'Backlog_20261120_Requires_Visual_Caption_Review':False,'Backlog_20261120_Asset_Caption_Mismatch_Reason':t['qa_reason'],'untouched':'retain'}}
    a={z['rid']:{'asset_name':z['name'],'active':True,'do_not_use':False,'asset_status':'Available','rights':'Owned','profile':'recF7UAn0LkMZZrWZ'} for z in t['assets']}
    validate(t,r,a);n=patch(t,r,'2026-12-21T17:00:00Z');need(n['error_messages'][ARCHIVE]['preserved_exact_original_values']==t['stale'] and n['error_messages']['untouched']=='retain' and set(n)=={'fb_publish_status','error_messages','updated_at'},'stage_only_archive')
    for key,value in [('Publish_Attempt_Count','1'),('Platform_Post_ID','12345'),('Backlog_20261120_Requires_Visual_Caption_Review',True)]:
        bad=copy.deepcopy(r);bad['error_messages'][key]=value
        try:validate(t,bad,a)
        except RuntimeError:pass
        else:raise AssertionError('unsafe_fixture_not_rejected')
    print('ISSUE4630_BULK_STAGE_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    from studio_produce import workload_governor as governor
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJECT,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    metrics={'calls':0,'rows':0,'bytes':0}
    def allowed():need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),'governor_unavailable')
    def call(method,table,params,n,body=None):
        allowed();metrics['calls']+=1;need(metrics['calls']<=5,'call_budget')
        with requests.request(method,PROJECT+'/rest/v1/'+table,headers={**headers,**({'Prefer':'return=representation'} if body else {})},params=params,json=body,timeout=25,allow_redirects=False) as res:
            need(res.ok,'mutation_or_read_unconfirmed_do_not_replay');metrics['bytes']+=len(res.content)
            a=res.json();need(isinstance(a,list) and len(a)==n,'exact_cardinality_do_not_replay');metrics['rows']+=len(a)
            need(metrics['rows']<=14 and metrics['bytes']<=128*1024,'db_budget');return a
    h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner_unverified')
    with governor.resource_slot('recovery_media_stage',key='issue4630-two-fb-stale-stage',limit=1,wait_seconds=0):
        ids=','.join(t['id'] for t in T);aid=sorted({a['rid'] for t in T for a in t['assets']})
        before={r['id']:r for r in call('GET','platform_outputs',{'id':'in.('+ids+')','select':','.join(['id','output_number',*EXPECTED,*EMPTY,'updated_at','error_messages','selected_assets']),'limit':len(T)},len(T))}
        assets={a['airtable_record_id']:a for a in call('GET','media_assets',{'airtable_record_id':'in.('+','.join(aid)+')','select':'airtable_record_id,asset_name,active,do_not_use,asset_status,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id','limit':len(aid)},len(aid))}
        plans={}
        for t in T:
            r=before[t['id']];validate(t,r,assets);plans[t['id']]=patch(t,r,dt.datetime.now(dt.timezone.utc).isoformat())
        for t in T:
            r=before[t['id']];ack=call('PATCH','platform_outputs',{'id':'eq.'+t['id'],'updated_at':'eq.'+r['updated_at'],'output_status':'eq.Ready for Review','review_status':'eq.Review Sent','auto_publish_enabled':'eq.false','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,plans[t['id']]);need(ack[0]['id']==t['id'],'mutation_unconfirmed_do_not_replay')
        after=call('GET','platform_outputs',{'id':'in.('+ids+')','select':'id,output_number,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,fb_publish_status,scheduled_post_date,studio_scheduled_at,published_at,a:error_messages->'+ARCHIVE+',stage:error_messages->>FB_Slideshow_Status,dispatch:error_messages->>Studio_Publish_Dispatch_At','limit':len(T)},len(T))
        for r in after:
            need(r['a']==plans[r['id']]['error_messages'][ARCHIVE] and r['fb_publish_status'] is None and r['stage'] is None and r['dispatch'] is None and r['output_status']=='Ready for Review' and r['review_status']=='Review Sent' and r['publish_status']=='Not Ready' and r['do_not_publish'] is False and r['auto_publish_enabled'] is False and not any(r.get(k) for k in ('scheduled_post_date','studio_scheduled_at','published_at')),'readback')
        print('ISSUE4630_BULK_STAGE_OUTCOME='+json.dumps({'outputs':[t['n'] for t in T],'archived':len(after),'approval_writes':0,'provider_writes':0,'schedule_writes':0,'db':metrics},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()
