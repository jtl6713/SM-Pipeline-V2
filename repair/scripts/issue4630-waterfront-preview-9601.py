"""Restore the exact missing Chicago Facebook Story preview for review only."""
import argparse,datetime as dt,hashlib,importlib.util,io,json,os,sys
from pathlib import Path
from urllib.parse import urlencode
X=json.loads(r'''{"id":"419dc4d9-d3cd-43be-9331-3a02257a022a","output_number":9601,"airtable_record_id":"recR3vMI3BdUB1phi","updated_at":"2026-11-21 23:56:09.821742+00","platform_output_type":"Facebook Story","studio_output_type":"Story","content_item_id":"3334643c-5c8d-4f4c-8628-5606f0c430e5","content_profile_id":"3d0d5221-9e53-4513-972c-67b70963a97d","aspect_ratio":"9:16","render_status":"Rendered","review_status":null,"publish_status":"Not Ready","publish_retry_eligible":null,"final_file_url":"https://drive.google.com/file/d/1Cqo0giQbSh-jM8S65WC6mNQDPyrWEE6B/view","thumbnail_url":"https://media.chicagoshining.com/studio/previews/thumbnails/recWEuq66jiHYeaW6/cover-9x16.png","cap":"50de0047deda99de942b90274c18477b","note":"Studio single-parent output seed. Production Request Output PRO-20261031061030-9P1BYS is the per-platform execution authority. Companion 10-second Story teaser from the first photo, slight zoom, music, no voiceover. After the matching Facebook main post is live, attach that post URL as the Story link.\nP3 v4.8 STUDIO_P3_REMOTION_HANDOFF_V4: Multi-Photo / Instagram Carousel / Facebook Multi-Image Post stay Ready for Review; Instagram and Facebook Story plus other Remotion Studio outputs stay In Production with assets Selected so R3/R4 can render the 15-second Story teaser. Enrichment from Content Item 1865.","pre":{"at":"2026-11-21T04:00:41Z","action":"Rebuild media/preview or caption, verify relevance, obtain fresh human approval before rescheduling","reason":"studio_preview_missing","prior_schedule":"2026-11-29T09:41:00+00:00","provider_mutations":0,"original_review_status":"Approved","original_publish_status":"Ready to Schedule"},"u":"https://drive.google.com/file/d/1Cqo0giQbSh-jM8S65WC6mNQDPyrWEE6B/view","publish_asset_url":null,"studio_effective_voiceover_mode":null,"studio_effective_background_music_mode":null,"selected_clip_count":1}''')
SHA='b7b946f969d09d189eda8996f38632f06b154810eaa823c96756cf7f36749d3e'
PREVIEW_KEY='studio/previews/'+X['airtable_record_id']+'/jobs/job-recovery-9601-'+SHA+'.mp4'
URL='https://media.chicagoshining.com/'+PREVIEW_KEY
RECEIPT='SM_4630_Story_Media_Review_Handoff_v1'
LIMITS={'calls':6,'rows':9,'bytes':98304}
METRICS={'calls':0,'rows':0,'bytes':0}
def need(x,m):
    if not x:raise RuntimeError(m)
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def instant(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def md5(s):return hashlib.md5((s or '').encode()).hexdigest()
def load(name,p):
    s=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def validate(r):
    need(all(r[k]==X[k] for k in X if k not in ('note','pre','u','cap','updated_at')) and instant(r['updated_at'])==instant(X['updated_at']),'revision_or_identity')
    need(r['platform']=='Facebook' and r['do_not_publish'] is True and r['auto_publish_enabled'] is False and r['output_status']=='In Production' and not r['studio_preview_url'] and md5(r['output_caption'])==X['cap'],'unsafe_target')
    need(not any(r.get(k) for k in ('review_status','publish_retry_eligible','publish_hold_reason','publish_hold_source','publish_hold_set_at','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','platform_publish_response_text','publish_asset_url','test_run_id','production_approved_at','ig_carousel_status','fb_publish_status','ig_story_status','fb_story_status')),'independent_hold_provider_or_schedule')
    b=r['error_messages']
    need(b['Studio_Future_Preflight_Repair_20261120']==X['pre'] and X['pre']['provider_mutations']==0 and X['pre']['reason']=='studio_preview_missing' and b['SM_False_Changes_Requested_Recovery_2563']['reason']=='production_media_recovery_required' and b['Output_Notes']==X['note'] and b['Final_File_ID']=='1Cqo0giQbSh-jM8S65WC6mNQDPyrWEE6B' and not b.get(RECEIPT),'original_preflight')
    forbidden=('Studio_Publish_Dispatch_Count','Studio_Publish_Dispatch_At','Studio_Publish_Dispatch_Note','Publish_Attempt_Count','Last_Publish_Attempt_At','Publish_Started_At','Publish_Locked_At','Publish_Locked_By','Platform_Post_ID','Platform_Media_ID','IG_Story_Container_ID','IG_Story_Post_ID','FB_Story_Post_ID','FB_Story_Video_ID','IG_Story_Response_JSON','FB_Story_Response_JSON','IG_Story_Status','FB_Story_Status','FB_Slideshow_Status','Publish_Error_Stage','Publish_Error_Message','SM_Factory_Supabase_Approval_Receipt','Factory_Review_Handoff_Safety_Hold_At','SM_2618_Creative_QA_Hold',RECEIPT)
    need(not any(b.get(k) not in (None,False,0,'','0','null','{}','[]',{},[]) for k in forbidden),'unreconciled_provider_or_hold')
def patch(r,at):
    b=dict(r['error_messages'])
    b[RECEIPT]={'at':at,'output_number':9601,'prior_hold':b.pop('SM_False_Changes_Requested_Recovery_2563'),'media_sha256':SHA,'drive_bytes_exact_public_preview':True,'decoded_geometry_audio_duration_verified':True,'human_approval_required':True,'original_approval_not_inherited':True,'provider_writes':0,'publishing_authorized':False}
    sig=[X['airtable_record_id'],'Facebook','Story','Rendered',X['final_file_url'],URL,X['thumbnail_url'],1,r['output_caption']]
    b['SM_Scheduling_Approval_Preflight_v1']={'version':1,'status':'verified','checked_at':at,'signature':compact(sig),'evidence':'owned_drive_public_video_exact_bytes_full_decode_and_geometry_verified','scope':'technical_media_only','requires_human_approval':True,'scheduling_authorized':False,'publishing_authorized':False}
    return {'output_status':'Ready for Review','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'publish_retry_eligible':False,'publish_hold_release_actor':'pipeline-exact-caption-media-recovery-4630','publish_hold_release_note':'Missing preview restored from exact existing file, existing owned rendered Story and fresh review required; no provider/schedule authority.','studio_preview_url':URL,'error_messages':b,'updated_at':at}
def selftest():
    p=patch({'error_messages':{'SM_False_Changes_Requested_Recovery_2563':{'issue':2563}},'output_caption':'test'},'fixture')
    assert X['output_number']==9601 and p['studio_preview_url']==URL and p['output_status']=='Ready for Review' and not p['auto_publish_enabled'] and not any(k in p for k in ('scheduled_post_date','studio_scheduled_at','published_at','final_file_url'))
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
    ids=[X['id']];proj='id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,platform_output_type,studio_output_type,aspect_ratio,final_file_url,studio_preview_url,thumbnail_url,output_title,output_caption,output_status,render_status,publish_status,review_status,do_not_publish,auto_publish_enabled,updated_at,studio_effective_voiceover_mode,studio_effective_background_music_mode,selected_clip_count,publish_retry_eligible,publish_hold_reason,publish_hold_source,publish_hold_set_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,platform_publish_response,platform_publish_response_text,publish_asset_url,test_run_id,production_approved_at,ig_carousel_status,fb_publish_status,error_messages'
    from integrations.r2_upload import R2UploadClient
    with governor.resource_slot('recovery_media_stage',key='issue4630-waterfront-preview',limit=1,wait_seconds=0):
        r=batch('platform_outputs',ids,proj,1)[X['id']];validate(r)
        linked=batch('platform_outputs',['52c202f9-9b91-4425-87ba-1aa33eedd7ff'],'id,content_item_id,platform,output_number,final_file_url,published_at',1)
        other=next(iter(linked.values()))
        need(other['output_number']==9441 and other['platform']=='Instagram' and other['content_item_id']==r['content_item_id'] and other['published_at'] and other['final_file_url']==r['final_file_url'],'shared_source')
        g=GoogleDriveClient();fid=q.drive_id(r['final_file_url']);allowed();q.owner(g,fid)
        data,mime=g.download_file(fid,timeout=90)
        need(len(data)==7645983 and hashlib.sha256(data).hexdigest()==SHA and mime.startswith('video/'),'source_changed')
        with Image.open(io.BytesIO(q.cdn(r['thumbnail_url']))) as im:
            need(im.width*16==im.height*9,'thumb');im.verify()
        allowed();R2UploadClient().ensure_render_preview(PREVIEW_KEY,data)
        allowed();proof=q.video({**r,'studio_preview_url':URL,'render_total_frames':300},{'extras':{'Include_Background_Music':'yes'}},g,None)
        need(proof==[SHA],'full_decode')
        body=patch(r,dt.datetime.now(dt.timezone.utc).isoformat())
        ack=rest('PATCH','platform_outputs',{'id':'eq.'+r['id'],'updated_at':'eq.'+r['updated_at'],'studio_preview_url':'is.null','output_status':'eq.In Production','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,body)
        need(ack==[{'id':r['id']}],'cas_unconfirmed')
        after=batch('platform_outputs',ids,'id,studio_preview_url,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,marker:error_messages->'+RECEIPT,1)
        r=after[X['id']];need(r['studio_preview_url']==URL,'saved_preview')
        need(r['output_status']=='Ready for Review' and r['review_status']=='Review Sent' and r['publish_status']=='Not Ready' and r['do_not_publish'] is False and r['auto_publish_enabled'] is False and not any(r.get(k) for k in ('scheduled_post_date','studio_scheduled_at','published_at')) and r['marker']==body['error_messages'][RECEIPT],'readback')
        print('ISSUE4630_WATERFRONT_OUTCOME='+compact({'outputs':[9601],'review_ready':1,'review_ready_ids':[9601],'held_media_defects':{},'provider_writes':0,'approval_actions':0,'schedule_actions':0,'video_renders':0,'db':METRICS}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main(load('qualification',a.qualifier))
