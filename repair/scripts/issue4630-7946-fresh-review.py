"""Exact 7946 review-only reconciliation after lane check 52250797788."""
import argparse,datetime as dt,hashlib,importlib.util,io,json,os,sys
from pathlib import Path
from urllib.parse import urlencode
LIMITS={'calls':8,'rows':12,'bytes':131072}
METRICS={'calls':0,'rows':0,'bytes':0}
def need(x,m):
    if not x:raise RuntimeError(m)
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def instant(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def md5(s):return hashlib.md5((s or '').encode()).hexdigest()
def load(name,p):
    s=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
T={"id":"df6649e3-a985-4026-a021-ba818bc9b5b9","n":7946,"revision":"2026-11-21 23:56:09.729015+00","profile":"3d0d5221-9e53-4513-972c-67b70963a97d","parent":"30792a28-e748-4689-b00f-3489be7d995b","rid":"recBTVt1pIjmxUERU","type":"Instagram Story","final":"https://drive.google.com/file/d/1NiI2lRUsEhsJWRdcAp3CU2StE8AjbHPr/view","preview":"https://media.chicagoshining.com/studio/previews/recBTVt1pIjmxUERU/jobs/job-20261021141308-6b891a47.mp4","thumb":"https://media.chicagoshining.com/studio/previews/thumbnails/recBIET6mYFlv6GS6/cover-9x16.png","sha":"40be1474b6ec208d6c9fad1c6681864a457a34be843d7252be03fd79e645e767"}
MAIN='97d08af5-e5be-4f43-8d9b-6ce7936c9390'
HOLD='This finished video or Story is under an existing Do_Not_Publish hold. Moved out of active Production into Changes Requested; no approval or schedule was inferred.'
MARK='SM_False_Changes_Requested_Recovery_2563'
def safe(r):
    need(r['do_not_publish'] is True and r['auto_publish_enabled'] is False,'hold')
    need(not any(r.get(k) for k in ('review_status','publish_retry_eligible','publish_hold_reason','publish_hold_source','publish_hold_set_at','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','platform_publish_response_text','publish_asset_url','test_run_id','production_approved_at','ig_carousel_status','fb_publish_status')),'other_fence')
    for k,v in r['error_messages'].items():
        if any(x in k.lower() for x in ('dispatch','attempt','container','provider','published','platform_post','lock','human','decision','quarantine','approval','hold','reject')):need(not v,'history')
def selftest():
    r=dict(do_not_publish=True,auto_publish_enabled=False,error_messages={})
    safe(r)
    for x in [dict(published_at='x'),dict(error_messages={'Publish_Attempt_Count':1}),dict(studio_scheduled_at='x'),dict(publish_hold_reason='stop')]:
        try:safe({**r,**x})
        except RuntimeError:continue
        raise AssertionError('fence')
def main(q):
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);q.bootstrap_port();sys.path.insert(0,str(base))
    need(os.environ['SUPABASE_URL'].rstrip('/')==q.PROJECT,'canonical_project')
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as governor
    def allowed():need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),'governor_unavailable')
    def tally(res,cap):
        need(res.ok,'read_or_mutation_unconfirmed_no_replay')
        METRICS['bytes']+=len(res.content);v=res.json();need(isinstance(v,list) and len(v)<=cap,'response_budget')
        METRICS['rows']+=len(v);need(all(METRICS[k]<=LIMITS[k] for k in LIMITS),'db_budget');return v
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    def rest(method,table,params,cap,body=None):
        allowed();METRICS['calls']+=1;need(METRICS['calls']<=LIMITS['calls'],'call_budget')
        with requests.request(method,q.PROJECT+'/rest/v1/'+table,params=params,json=body,headers={**headers,'Prefer':'return=representation'} if body else headers,timeout=25,allow_redirects=False) as res:return tally(res,cap)
    def batch(table,ids,projection,cap):
        return {x['id']:x for x in rest('GET',table,{'id':'in.('+','.join(sorted(set(ids)))+')','select':projection,'limit':cap+1},cap)}
    allowed();h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner_unverified')
    t=T;oid=t['id'];proj='render_total_frames,id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,platform_output_type,studio_output_type,aspect_ratio,final_file_url,studio_preview_url,thumbnail_url,output_hashtags,output_title,output_caption,output_status,render_status,publish_status,review_status,do_not_publish,auto_publish_enabled,updated_at,studio_effective_voiceover_mode,studio_effective_background_music_mode,selected_clip_count,publish_retry_eligible,publish_hold_reason,publish_hold_source,publish_hold_set_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,platform_publish_response,platform_publish_response_text,publish_asset_url,test_run_id,production_approved_at,ig_carousel_status,fb_publish_status,error_messages'
    with governor.resource_slot('recovery_media_stage',key='issue4630-7946-review',limit=1,wait_seconds=0):
        r=batch('platform_outputs',[oid],proj,1)[oid];b=dict(r['error_messages'])
        need(b.pop('Studio_Production_Hold_Reason')==HOLD and b[MARK]['reason']=='production_media_recovery_required' and b[MARK]['previous_review_status'] is None,'legacy_machine_hold')
        safe({**r,'error_messages':b})
        need(r['output_number']==7946 and r['airtable_record_id']==t['rid'] and r['content_item_id']==t['parent'] and r['content_profile_id']==t['profile'] and r['platform_output_type']==t['type'] and instant(r['updated_at'])==instant(t['revision']),'identity')
        need(r['output_status']=='In Production' and r['render_status']=='Rendered' and r['publish_status'] is None and r['selected_clip_count']==1 and instant(r['scheduled_post_date'])==instant('2026-10-24T19:10:00Z'),'clock')
        need(r['studio_preview_url']==t['preview'] and r['thumbnail_url']==t['thumb'] and r['final_file_url']==t['final'] and 'matching Instagram main post is live' in b['Output_Notes'],'media_changed')
        allowed();g=GoogleDriveClient()
        need(q.video(r,{'extras':{'Include_Background_Music':'Yes'}},g,None)==[t['sha']],'media_identity')
        raw=q.cdn(t['thumb'])
        with Image.open(io.BytesIO(raw)) as im:need(im.width*16==im.height*9,'thumb');im.verify()
        m=batch('platform_outputs',[MAIN],'id,output_number,content_item_id,scheduled_post_date,studio_scheduled_at,auto_publish_enabled,do_not_publish,review_status,updated_at',1)[MAIN]
        need(m['output_number']==7942 and m['content_item_id']==t['parent'] and m['review_status']=='Approved' and m['auto_publish_enabled'] and not m['do_not_publish'] and instant(m['updated_at'])==instant('2026-12-11T21:45:46.189Z') and instant(m['scheduled_post_date'])==instant(m['studio_scheduled_at'])==instant('2027-03-10T22:30:00Z'),'main_drift')
        now=dt.datetime.now(dt.timezone.utc);at=now.isoformat()
        need(0<=(now-instant('2026-12-28T07:48:03Z')).total_seconds()<3600,'repeat_lane_check')
        cap='A look back at a late October night when fireworks lit up Navy Pier and reflected across Lake Michigan.'
        b['SM_4630_Fireworks_Reconciliation_v1']=dict(at=at,version=1,output_number=7946,lane_run=52250797788,lane_job=161581450879,lane_clear=True,first_send_fence='not_found',provider_writes=0,media_sha256=t['sha'],archived_markers={MARK:b.pop(MARK),'Studio_Production_Hold_Reason':HOLD},prior_caption=r['output_caption'],prior_date=r['scheduled_post_date'],prior_status=r['output_status'],main_output=7942,main_time=m['studio_scheduled_at'],fresh_approval_required=True,publishing_authorized=False)
        b['SM_Scheduling_Approval_Preflight_v1']=dict(version=1,status='verified',checked_at=at,signature=compact([t['rid'],'Instagram','Story','Rendered',t['final'],t['preview'],t['thumb'],1,cap]),evidence='owned_drive_public_video_exact_bytes_full_decode_and_geometry_verified')
        body=dict(error_messages=b,updated_at=at,publish_hold_release_actor='pipeline-4630-verified-story',publish_hold_release_note='Verified archived Story for fresh review only. Link matching Instagram Reel 7942 after it goes live.',scheduled_post_date=None,output_caption=cap,output_status='Ready for Review',review_status='Review Sent',publish_status='Not Ready',do_not_publish=False,auto_publish_enabled=False,publish_retry_eligible=False)
        ack=rest('PATCH','platform_outputs',{'id':'eq.'+oid,'updated_at':'eq.'+r['updated_at'],'output_status':'eq.In Production','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,body)
        need(ack==[{'id':oid}],'cas_no_replay')
        a=batch('platform_outputs',[oid],'id,output_status,review_status,output_caption,do_not_publish,auto_publish_enabled,publish_status,scheduled_post_date,studio_scheduled_at',1)[oid]
        need(all(v==body.get(k) for k,v in a.items() if k!='id'),'readback')
        print('ISSUE4630_FIREWORKS_OUTCOME='+compact(dict(outputs=[7946],review_ready=1,review_ready_ids=[7946],held_media_defects={},provider_writes=0,approval_actions=0,schedule_actions=0,video_renders=0,db=METRICS)),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main(load('qualification',a.qualifier))
