"""One exact issue4630 pre-provider stale-stage archival. No approval, scheduling,
publication, upload or provider calls. Historical skip and zero counts retained.
"""
import argparse,copy,datetime as dt,json,os,sys
from pathlib import Path
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
ID='c4de52eb-1844-43b9-92cb-7041fb602d6c'
REV='2026-12-21T14:15:29.744448+00:00'
RECEIPT='SM_4630_PreProvider_Review_Handoff_v1'
ARCHIVE='SM_4630_Archived_PreProvider_Stage_v1'
HANDOFF=json.loads(r'''{"at":"2026-12-21T14:15:29.744448+00:00","source":"issue4630 protected pre-provider original media handoff","evidence_scope":"prior_preflight_no_provider_call_zero_attempts","package_sha256":"4f8bc3eabbdd6d4a41ae5aca03fbe125dc36fc11b98ed692030bc9aea45b7363","prior_schedule":"2026-11-21T00:30:00+00:00","provider_writes":0,"schedule_writes":0,"retry_authorized":false,"approval_required":true,"fresh_review_only":true,"owner_history_run":50815919244,"prior_preflight_at":"2026-11-21T04:09:25Z","owner_history_result":"no_candidate_in_bounded_prior_dispatch_window","publishing_authorized":false,"staged_package_sha256":"d7c6534da1524c7d54ff4ec7460b4632aa246e926ae79bf7aca02fb01ae04730","historical_dispatch_at":"2026-11-21T01:00:58.283Z","historical_attempt_count":0,"historical_dispatch_count":0,"remote_nonpublication_proven":false,"historical_attempts_preserved":true,"historical_approval_is_not_current":true}''')
PREFLIGHT=json.loads(r'''{"action":"Repair media/caption, preview, fresh human approval, then MAE reschedule after provider duplicate preflight","reason":"native Facebook Photo Set missing prepared carousel slides","audited_at":"2026-11-21T04:09:25Z","prior_status":"Ready to Publish","prior_schedule":"2026-11-21T00:30:00+00:00","prior_review_status":"Approved","no_provider_call_executed":true,"prior_publish_retry_eligible":true,"provider_publication_unverified":true}''')
LANE=json.loads(r'''{"lane":"no_saved_dispatch_preflight_required","audited_at":"2026-11-21T04:08:16Z","identity_evidence":"saved Supabase state only (no external published receipt)","new_upload_authorized":false,"provider_visibility_proven":false}''')
STALE={'Studio_Publish_Dispatch_At':'2026-11-21T01:00:58.283Z','Studio_Publish_Dispatch_Note':'facebook-native-reel: skipped=fbs3_retry_stage_mismatch','Studio_Publish_Dispatch_Count':'0','Publish_Attempt_Count':'0','FB_Slideshow_Status':'Retry Pending','FB_Slideshow_Error_Message':'FB0 did not find the expected complete ordered 4:5 asset set.'}
EXPECTED={'id':ID,'output_number':10746,'platform':'Facebook','platform_output_type':'Facebook Photo Set','output_status':'Ready for Review','render_status':'Native Photo Route','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'fb_publish_status':'Manual Fallback Required','selected_clip_count':4,'publish_retry_eligible':False}
EMPTY=('studio_scheduled_at','scheduled_post_date','published_at','platform_post_url','platform_publish_response','platform_publish_response_text','publish_hold_reason','publish_hold_source','publish_hold_set_at','publish_asset_url')
KNOWN={'SM_Scheduling_Approval_Preflight_v1',RECEIPT,'Studio_Overdue_Provider_Lane_V2_20261120',*STALE}
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def instant(v):return dt.datetime.fromisoformat(v.replace('Z','+00:00'))
def validate(r):
    need(all(r.get(k)==v for k,v in EXPECTED.items()) and instant(r['updated_at'])==instant(REV),'exact_revision_or_state_changed')
    need(not any(r.get(k) for k in EMPTY),'new_provider_or_hold_or_schedule')
    b=r['error_messages'];need(b.get(RECEIPT)==HANDOFF and b.get('Studio_Overdue_Preflight_Repair_20261120')==PREFLIGHT and b.get('Studio_Overdue_Provider_Lane_V2_20261120')==LANE,'durable_handoff_changed')
    need(HANDOFF['historical_attempt_count']==HANDOFF['historical_dispatch_count']==0 and PREFLIGHT['no_provider_call_executed'] is True and HANDOFF['fresh_review_only'] is True and HANDOFF['publishing_authorized'] is False and HANDOFF['remote_nonpublication_proven'] is False,'preprovider_proof')
    need(all(str(b.get(k))==v for k,v in STALE.items()) and not b.get(ARCHIVE) and (b.get('SM_Scheduling_Approval_Preflight_v1') or {}).get('status')=='verified','stale_fields_or_media_changed')
    for k,v in b.items():
        if k not in KNOWN and any(x in k.lower() for x in ('publish','slideshow','remote','provider','approval','container','lock','facebook_post','fb_post','platform_media','platform_post')):
            need(v in (None,False,0,'','0','false','null','{}','[]',{},[]),'unreconciled_provider_or_approval_evidence')
def patch(r,at):
    b=copy.deepcopy(r['error_messages']);original={k:b.pop(k) for k in STALE}
    b[ARCHIVE]={'at':at,'output_number':10746,'reason':'FB0 incomplete gallery preflight; zero provider calls, dispatches and attempts; verified repaired package; initial Factory gate needs inactive metadata archived','original_fb_publish_status':r['fb_publish_status'],'preserved_exact_original_values':original,'prior_handoff_receipt':RECEIPT,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'historical_nonpublication_proved':False,'fresh_authenticated_approval_required':True}
    return {'fb_publish_status':None,'error_messages':b,'updated_at':at}
def selftest():
    b={**STALE,RECEIPT:HANDOFF,'Studio_Overdue_Preflight_Repair_20261120':PREFLIGHT,'Studio_Overdue_Provider_Lane_V2_20261120':LANE,'SM_Scheduling_Approval_Preflight_v1':{'status':'verified'},'untouched':'retain'}
    r={**EXPECTED,'updated_at':REV,'error_messages':b}
    validate(r);p=patch(r,REV);need(p['error_messages'][ARCHIVE]['preserved_exact_original_values']==STALE and p['error_messages']['untouched']=='retain' and p['error_messages'][RECEIPT]==HANDOFF and set(p)=={'fb_publish_status','error_messages','updated_at'},'stage_only_archive')
    q=copy.deepcopy(r);q['error_messages']['Publish_Attempt_Count']='1'
    try:validate(q)
    except RuntimeError:pass
    else:raise AssertionError('attempted_output_not_rejected')
    q=copy.deepcopy(r);q['platform_post_url']='https://example.invalid/post'
    try:validate(q)
    except RuntimeError:pass
    else:raise AssertionError('remote_not_rejected')
    print('ISSUE4630_UNION_STAGE_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    from studio_produce import workload_governor as governor
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJECT,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    metrics={'calls':0,'rows':0,'bytes':0}
    def allowed():need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),'governor_unavailable')
    def call(method,params,body=None):
        allowed();metrics['calls']+=1;need(metrics['calls']<=3,'call_budget')
        with requests.request(method,PROJECT+'/rest/v1/platform_outputs',headers={**headers,**({'Prefer':'return=representation'} if body else {})},params=params,json=body,timeout=25,allow_redirects=False) as res:
            need(res.ok,'mutation_or_read_unconfirmed_do_not_replay');metrics['bytes']+=len(res.content)
            a=res.json();need(isinstance(a,list) and len(a)==1,'exact_cardinality_do_not_replay');metrics['rows']+=len(a)
            need(metrics['rows']<=3 and metrics['bytes']<=96*1024,'db_budget');return a[0]
    h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner_unverified')
    with governor.resource_slot('recovery_media_stage',key='issue4630-union-stale-stage',limit=1,wait_seconds=0):
        r=call('GET',{'id':'eq.'+ID,'select':','.join([*EXPECTED,*EMPTY,'updated_at','error_messages']),'limit':1});validate(r)
        body=patch(r,dt.datetime.now(dt.timezone.utc).isoformat())
        ack=call('PATCH',{'id':'eq.'+ID,'updated_at':'eq.'+r['updated_at'],'output_status':'eq.Ready for Review','auto_publish_enabled':'eq.false','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},body);need(ack['id']==ID,'mutation_unconfirmed_do_not_replay')
        after=call('GET',{'id':'eq.'+ID,'select':'id,output_number,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,fb_publish_status,scheduled_post_date,studio_scheduled_at,published_at,a:error_messages->'+ARCHIVE+',h:error_messages->'+RECEIPT+',stage:error_messages->>FB_Slideshow_Status,dispatch:error_messages->>Studio_Publish_Dispatch_At','limit':1})
        need(after['a']==body['error_messages'][ARCHIVE] and after['h']==HANDOFF and after['fb_publish_status'] is None and after['stage'] is None and after['dispatch'] is None and after['output_status']=='Ready for Review' and after['review_status']=='Review Sent' and after['publish_status']=='Not Ready' and after['do_not_publish'] is False and after['auto_publish_enabled'] is False and not any(after.get(k) for k in ('scheduled_post_date','studio_scheduled_at','published_at')),'readback')
        print('ISSUE4630_UNION_STAGE_OUTCOME='+json.dumps({'outputs':[10746],'archived':1,'approval_writes':0,'provider_writes':0,'schedule_writes':0,'db':metrics},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()
