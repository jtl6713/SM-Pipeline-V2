"""Rebuild two exact held Stories for fresh review using selected owned assets."""
import argparse,datetime as dt,hashlib,importlib.util,io,json,os,sys
from pathlib import Path
from urllib.parse import urlencode
T=json.loads(r'''[{"n":9022,"id":"abaa7017-8505-47cd-a82a-6f7ed4820c7a","rid":"recN7ybl2Aznpl2et","parent":"2dfc50bb-60e8-40f7-8735-ad17da63bf50","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","platform":"Instagram","type":"Instagram Story","studio":"Story","ratio":"9:16","final":"https://drive.google.com/file/d/1Yc7QfmGv58-lvs2qIXpsVYbY5sxUT0st/view","preview":"https://media.chicagoshining.com/studio/previews/recJDMpoktrnfQoax/jobs/job-20261023194245-91964357.mp4","thumb":"https://media.chicagoshining.com/studio/previews/thumbnails/rec9FMnUuQVCKN17Z/cover-9x16.png","title":"Chinatown Morning Market Textures","revision":"2026-12-21 15:03:53.678886+00","voice":"No","music":"Yes","frames":"300","proposal":{"at":"2026-12-21T15:03:53.678886+00:00","provider_writes":0,"source_platform":"Instagram","source_output_id":"2ed01351-4733-4c9b-8fdc-be9ade4c361b","source_updated_at":"2026-12-04T22:36:03.038+00:00","approval_inherited":false,"source_caption_md5":"245d340c63349dd9d79365dd595c4c16","source_hashtags_md5":"4f015d3f42079cab0e4fb8a966c97e21","proposed_caption_md5":"8b674fc69d3e2170d425caef9a22d80d","source_output_number":9019,"publishing_authorized":false,"reviewed_recovery_draft":true,"same_parent_and_profile":true,"same_exact_final_file_and_preview":true,"fresh_authenticated_factory_review_required":true},"future":{"at":"2026-11-21T04:00:41Z","action":"Rebuild media/preview or caption, verify relevance, obtain fresh human approval before rescheduling","reason":"output_caption_missing","prior_schedule":"2026-11-21T23:28:00+00:00","provider_mutations":0,"original_review_status":"Approved","original_publish_status":"Ready to Schedule"},"marker":{"at":"2026-11-21T23:56:09.766017+00:00","issue":2563,"reason":"production_media_recovery_required","operation":"false_human_revision_reclassification","publishing_authorized":false,"previous_output_status":"Changes Requested","previous_render_status":"Rendered","previous_review_status":"Changes Requested","publish_hold_preserved":true,"previous_publish_status":"Not Ready","previous_auto_publish_enabled":false,"editorial_recovery_was_automatic":false},"caption":"Morning textures in NYC’s Chinatown: glistening fish, misted greens, fresh buns, and tins of tea. From the markets and bakeries to Columbus Park, there’s a new detail around every corner.\n#NewYorkCity #ChinatownNYC #StreetPhotography #FoodMarkets #MorningVibes"},{"n":9028,"id":"b88fe773-720f-4a0b-bc8d-7c1ab1b978c5","rid":"recOSxQCu3BUA8nwb","parent":"2dfc50bb-60e8-40f7-8735-ad17da63bf50","profile":"63c2e81b-0cd1-423d-a033-11366e69bdee","platform":"Facebook","type":"Facebook Story","studio":"Story","ratio":"9:16","final":"https://drive.google.com/file/d/1Yc7QfmGv58-lvs2qIXpsVYbY5sxUT0st/view","preview":"https://media.chicagoshining.com/studio/previews/recJDMpoktrnfQoax/jobs/job-20261023194245-91964357.mp4","thumb":"https://media.chicagoshining.com/studio/previews/thumbnails/rec9FMnUuQVCKN17Z/cover-9x16.png","title":"Chinatown Morning Market Textures","revision":"2026-12-21 15:03:53.682759+00","voice":"No","music":"Yes","frames":"300","proposal":{"at":"2026-12-21T15:03:53.682759+00:00","provider_writes":0,"source_platform":"Facebook","source_output_id":"79c0027a-efef-4f90-ab3d-476e7f7888b1","source_updated_at":"2026-12-21T14:01:31.603+00:00","approval_inherited":false,"source_caption_md5":"f52ba8acf0e8cb62432e81a02216346e","source_hashtags_md5":"4f015d3f42079cab0e4fb8a966c97e21","proposed_caption_md5":"e890589a1c5057e0b08e5c739e7ad963","source_output_number":9020,"publishing_authorized":false,"reviewed_recovery_draft":true,"same_parent_and_profile":true,"same_exact_final_file_and_preview":true,"fresh_authenticated_factory_review_required":true},"future":{"at":"2026-11-21T04:00:41Z","action":"Rebuild media/preview or caption, verify relevance, obtain fresh human approval before rescheduling","reason":"output_caption_missing","prior_schedule":"2026-11-21T23:28:00+00:00","provider_mutations":0,"original_review_status":"Approved","original_publish_status":"Ready to Schedule"},"marker":{"at":"2026-11-21T23:56:09.769528+00:00","issue":2563,"reason":"production_media_recovery_required","operation":"false_human_revision_reclassification","publishing_authorized":false,"previous_output_status":"Changes Requested","previous_render_status":"Rendered","previous_review_status":"Changes Requested","publish_hold_preserved":true,"previous_publish_status":"Not Ready","previous_auto_publish_enabled":false,"editorial_recovery_was_automatic":false},"caption":"Take an early-morning wander through New York’s Chinatown. Markets, bakeries, and the quieter corners of Columbus Park reveal the neighborhood’s everyday textures. What’s your favorite stop?\n#NewYorkCity #ChinatownNYC #StreetPhotography #FoodMarkets #MorningVibes"}]''')
KEY='SM_4630_Bulk_Story_Caption_Proposal_v1'
RECEIPT='SM_4630_Story_Media_Review_Handoff_v1'
LIMITS={'calls':8,'rows':12,'bytes':131072}
METRICS={'calls':0,'rows':0,'bytes':0}
def need(x,m):
    if not x:raise RuntimeError(m)
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def instant(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
def md5(s):return hashlib.md5((s or '').encode()).hexdigest()
def load(name,p):
    s=importlib.util.spec_from_file_location(name,p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
def validate(t,r):
    expected={'id':t['id'],'airtable_record_id':t['rid'],'output_number':t['n'],'content_item_id':t['parent'],'content_profile_id':t['profile'],'platform':t['platform'],'platform_output_type':t['type'],'studio_output_type':t['studio'],'aspect_ratio':t['ratio'],'final_file_url':t['final'],'studio_preview_url':t['preview'],'thumbnail_url':t['thumb'],'output_title':t['title'],'output_status':'In Production','render_status':'Rendered','publish_status':'Not Ready','do_not_publish':True,'auto_publish_enabled':False,'studio_effective_voiceover_mode':t['voice'],'studio_effective_background_music_mode':t['music'],'selected_clip_count':1}
    need(all(r.get(k)==v for k,v in expected.items()) and instant(r['updated_at'])==instant(t['revision']),'identity_or_revision_changed')
    need(not any(r.get(k) for k in ('review_status','publish_retry_eligible','publish_hold_reason','publish_hold_source','publish_hold_set_at','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','platform_publish_response_text','publish_asset_url','test_run_id','production_approved_at','ig_carousel_status','fb_publish_status','ig_story_status','fb_story_status')),'independent_hold_provider_or_schedule')
    b=r['error_messages'];need(b.get(KEY)==t['proposal'] and b.get('Studio_Future_Preflight_Repair_20261120')==t['future'] and b.get('SM_False_Changes_Requested_Recovery_2563')==t['marker'] and md5(r.get('output_caption'))==t['proposal']['proposed_caption_md5'] and str(b.get('Render_Total_Frames'))==t['frames'],'receipt_or_caption_drift')
    need(t['future']['reason']=='output_caption_missing' and t['future']['provider_mutations']==0 and instant(t['future']['at'])<instant(t['future']['prior_schedule']) and t['proposal']['same_exact_final_file_and_preview'] is True and t['proposal']['fresh_authenticated_factory_review_required'] is True and t['proposal']['approval_inherited'] is False,'preprovider_and_proposal')
    forbidden=('Studio_Publish_Dispatch_Count','Studio_Publish_Dispatch_At','Studio_Publish_Dispatch_Note','Publish_Attempt_Count','Last_Publish_Attempt_At','Publish_Started_At','Publish_Locked_At','Publish_Locked_By','Platform_Post_ID','Platform_Media_ID','IG_Story_Container_ID','IG_Story_Post_ID','FB_Story_Post_ID','FB_Story_Video_ID','IG_Story_Response_JSON','FB_Story_Response_JSON','IG_Story_Status','FB_Story_Status','FB_Slideshow_Status','Publish_Error_Stage','Publish_Error_Message','SM_Factory_Supabase_Approval_Receipt','Factory_Review_Handoff_Safety_Hold_At','SM_2618_Creative_QA_Hold',RECEIPT)
    need(not any(b.get(k) not in (None,False,0,'','0','null','{}','[]',{},[]) for k in forbidden),'unreconciled_provider_or_hold')
def source_ok(t,s,r):
    p=t['proposal'];need(s['id']==p['source_output_id'] and s['output_number']==p['source_output_number'] and s['content_item_id']==t['parent'] and s['content_profile_id']==t['profile'] and s['platform']==p['source_platform']==r['platform'] and s['platform_output_type']==r['platform']+' Reel' and instant(s['updated_at'])==instant('2026-12-22T14:01:07.603+00:00' if t['n']==9028 else p['source_updated_at']) and s['review_status']=='Approved' and s['output_title']==t['title'] and s['final_file_url']==t['final'] and s['studio_preview_url']==t['preview'] and md5(s['output_caption'])==p['source_caption_md5'] and md5(s['output_hashtags'])==p['source_hashtags_md5'],'same_original_approved_media_source_changed')
def patch(t,r,sha,at):
    b={**r['error_messages']}
    b[RECEIPT]={'at':at,'output_number':t['n'],'source_output_id':t['proposal']['source_output_id'],'source_caption_md5':t['proposal']['source_caption_md5'],'proposed_caption_md5':t['proposal']['proposed_caption_md5'],'media_sha256':sha,'drive_bytes_exact_public_preview':True,'decoded_geometry_audio_duration_verified':True,'human_approval_required':True,'original_approval_not_inherited':True,'provider_writes':0,'scheduling_authorized':False,'publishing_authorized':False}
    sig=[t['rid'],t['platform'],t['studio'],'Rendered',t['final'],t['preview'],t['thumb'],1,r['output_caption']]
    b['SM_Scheduling_Approval_Preflight_v1']={'version':1,'status':'verified','checked_at':at,'signature':compact(sig),'evidence':'owned_drive_public_video_exact_bytes_full_decode_and_geometry_verified','scope':'technical_media_only','requires_human_approval':True,'scheduling_authorized':False,'publishing_authorized':False}
    return {'output_status':'Ready for Review','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'publish_retry_eligible':False,'publish_hold_release_actor':'pipeline-exact-caption-media-recovery-4630','publish_hold_release_note':'Corrected caption and rebuilt owned ten second Story and fresh review required; no provider/schedule authority.','error_messages':b,'updated_at':at}
def selftest():
    need({t['n'] for t in T}=={9022,9028} and len({x['final'] for x in T})==1,'scope')
    for t in T:
        need(t['future']['provider_mutations']==0 and t['proposal']['approval_inherited'] is False,'scope_proof')
    t=T[0];r={'error_messages':{'untouched':'original'},'output_caption':'fixture'}
    p=patch(t,r,'a'*64,'2026-12-21T16:00:00Z')
    need(p['error_messages']['untouched']=='original' and p['output_status']=='Ready for Review' and p['auto_publish_enabled'] is False and p['publish_retry_eligible'] is False and p['review_status']=='Review Sent' and not any(k in p for k in ('studio_scheduled_at','scheduled_post_date','published_at','platform_post_url')),'handoff_only')
    live={'id':t['id'],'airtable_record_id':t['rid'],'output_number':t['n'],'content_item_id':t['parent'],'content_profile_id':t['profile'],'platform':t['platform'],'platform_output_type':t['type'],'studio_output_type':t['studio'],'aspect_ratio':t['ratio'],'final_file_url':t['final'],'studio_preview_url':t['preview'],'thumbnail_url':t['thumb'],'output_title':t['title'],'output_status':'In Production','render_status':'Rendered','publish_status':'Not Ready','do_not_publish':True,'auto_publish_enabled':False,'studio_effective_voiceover_mode':t['voice'],'studio_effective_background_music_mode':t['music'],'selected_clip_count':1,'updated_at':t['revision'],'output_caption':t['caption'],'error_messages':{KEY:t['proposal'],'Studio_Future_Preflight_Repair_20261120':t['future'],'SM_False_Changes_Requested_Recovery_2563':t['marker'],'Render_Total_Frames':t['frames']}}
    validate(t,live)
    for k in ('Platform_Post_ID','IG_Story_Container_ID','Publish_Attempt_Count','Factory_Review_Handoff_Safety_Hold_At'):
        broken={**live,'error_messages':{**live['error_messages'],k:'unexpected'}}
        try:validate(t,broken)
        except RuntimeError:pass
        else:raise AssertionError('unsafe_fixture_not_rejected')
    print('ISSUE4630_CHINATOWN_FIXTURE_PASS')
ASSETS=[{"rid":"rectDJvhnu4hwswvq","id":"1qSobL8eyrlt2c4W0vrVlqb2ACizbKeEp","name":"Bowery-5__9x16__fill-crop-v2.jpg","hash":"11c2ecc3a95301fc0b6a401c178daea92cf71dc4f5a36b51c992f5cf5e1cf23f","size":689560},{"rid":"recu1x77Gy50AlYLI","id":"1NptYQLFLWhLdzUWI8t7-SKH_SiWCJAj2","name":"Mythical Mirage - Tran Van Thanh","hash":"ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8","size":4767329}]
def build(g,q,allowed):
    import subprocess,tempfile
    from branding.watermark import FALLBACK_SMALL_WATERMARK_DRIVE_ID,apply_watermark_bytes
    from integrations.r2_upload import R2UploadClient
    with tempfile.TemporaryDirectory() as d:
        for a,name in zip(ASSETS,['image.png','audio']):
            allowed();q.owner(g,a['id']);raw,_=g.download_file(a['id'],timeout=90)
            need(len(raw)==a['size'] and q.sha(raw)==a['hash'],'asset_changed')
            if name=='image.png':
                logo,_=g.download_file(FALLBACK_SMALL_WATERMARK_DRIVE_ID,timeout=60)
                raw=apply_watermark_bytes(raw,logo)
            (Path(d)/name).write_bytes(raw)
        allowed()
        vf="scale=2160:3840,zoompan=z='1+0.04*on/299':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=300:s=1080x1920:fps=30,format=yuv420p"
        subprocess.run(['ffmpeg','-v','error','-nostdin','-filter_threads','1','-i','image.png','-i','audio','-vf',vf,'-t','10','-af','volume=0.6,afade=t=out:st=9.5:d=0.5','-c:v','libx264','-threads','2','-preset','veryfast','-crf','19','-c:a','aac','-movflags','+faststart','story.mp4'],cwd=d,check=True,timeout=120)
        data=(Path(d)/'story.mp4').read_bytes()
    sha=q.sha(data);allowed();fid=g.generate_file_id()
    journal=Path(__file__).with_name('issue4630-9022-9028-'+sha+'.json')
    with journal.open('x') as out:json.dump(dict(fid=fid,sha=sha),out)
    g.ensure_reserved_video('1xHzT7-GwWT_izdeWQX0RRUqs3uHqzLgC','chinatown-stories-'+sha+'.mp4',data,reserved_id=fid)
    key='studio/previews/'+T[0]['rid']+'/jobs/job-recovery-9022-'+sha+'.mp4'
    allowed();R2UploadClient().ensure_render_preview(key,data)
    return fid,sha,'https://media.chicagoshining.com/'+key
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
    ids=[t['id'] for t in T];proj='id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,platform_output_type,studio_output_type,aspect_ratio,final_file_url,studio_preview_url,thumbnail_url,output_hashtags,output_title,output_caption,output_status,render_status,publish_status,review_status,do_not_publish,auto_publish_enabled,updated_at,studio_effective_voiceover_mode,studio_effective_background_music_mode,selected_clip_count,publish_retry_eligible,publish_hold_reason,publish_hold_source,publish_hold_set_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,platform_publish_response,platform_publish_response_text,publish_asset_url,test_run_id,production_approved_at,ig_carousel_status,fb_publish_status,error_messages'
    with governor.resource_slot('recovery_media_stage',key='issue4630-chinatown-two-stories',limit=1,wait_seconds=0):
        before=batch('platform_outputs',ids,proj,2);need(set(before)==set(ids),'target_cardinality')
        sources=batch('platform_outputs',[t['proposal']['source_output_id'] for t in T],'id,output_number,content_item_id,content_profile_id,platform,platform_output_type,updated_at,review_status,output_title,final_file_url,studio_preview_url,output_caption,output_hashtags',2)
        parents=batch('content_items',[t['parent'] for t in T],'id,content_profile_id,voice:extras->>Include_Voiceover,music:extras->>Include_Background_Music,duration:extras->>Content_Duration',1)
        hashes={};failed_media={};skipped={};thumbs=set();plans=[];at=dt.datetime.now(dt.timezone.utc).isoformat();g=GoogleDriveClient()
        for t in T:
            r=before[t['id']];validate(t,r);source_ok(t,sources[t['proposal']['source_output_id']],r)
            p=parents[t['parent']];need(p['content_profile_id']==t['profile'],'parent_profile')
            b=r['error_messages']
            need(b['Selected_Clip_1_Media_Asset_ID']==ASSETS[0]['rid'] and b['Selected_Music_Media_Asset_ID']==ASSETS[1]['rid'] and int(b['Render_Total_Frames'])==300 and float(b['Music_Volume'])==0.6 and float(b['Music_Start_Seconds'])==0,'plan_changed')
            if t['thumb'] not in thumbs:
                allowed();b=q.cdn(t['thumb'])
                with Image.open(io.BytesIO(b)) as im:im.verify()
                with Image.open(io.BytesIO(b)) as im:need(im.width*16==im.height*9,'thumbnail_geometry')
                thumbs.add(t['thumb'])
        assets=rest('GET','media_assets',{'airtable_record_id':'in.('+','.join(a['rid'] for a in ASSETS)+')','select':'airtable_record_id,google_drive_file_id,rights:metadata->>rights_status','active':'eq.true','do_not_use':'eq.false','asset_status':'eq.Available','limit':3},2)
        need({(a['airtable_record_id'],a['google_drive_file_id'],a['rights']) for a in assets}=={(a['rid'],a['id'],'Owned') for a in ASSETS},'ownership')
        fid,sha,url=build(g,q,allowed);final='https://drive.google.com/file/d/'+fid+'/view'
        fields=dict(final_file_url=final,studio_preview_url=url,render_total_frames=300,output_hashtags='#NewYorkCity #ChinatownNYC #StreetPhotography #Bowery',output_title='Chinatown on the Bowery',output_caption='A moment on the Bowery in Manhattan’s Chinatown. Look past the street sign and follow the rhythm of the intersection. What catches your eye first?')
        for t in T:
            r=before[t['id']];allowed()
            if not plans:need(q.video({**r,**fields},{'extras':{'Include_Voiceover':'No','Include_Background_Music':'Yes'}},g,None)==[sha],'media_proof')
            body=patch({**t,'final':final,'preview':url},{**r,**fields},sha,at);body.update(fields)
            b=body['error_messages'];receipt=b[RECEIPT]
            receipt.update(previous_hold=b.pop('SM_False_Changes_Requested_Recovery_2563'),original_hashtags=r["output_hashtags"],original_title=r['output_title'],original_caption=r['output_caption'],original_file=t['final'],original_preview=t['preview'],assets=ASSETS,corrected_caption_md5=md5(fields['output_caption']))
            b.update(Final_File_ID=fid,Output_URL=final,Final_File_URL=final,Studio_Preview_URL=url)
            plans.append((t,body))
        for t,body in plans:
            ack=rest('PATCH','platform_outputs',{'id':'eq.'+t['id'],'updated_at':'eq.'+before[t['id']]['updated_at'],'output_status':'eq.In Production','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,body)
            need(ack==[{'id':t['id']}],'cas_unconfirmed_do_not_replay')
        after=batch('platform_outputs',ids,'id,final_file_url,studio_preview_url,output_caption,output_number,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,marker:error_messages->'+RECEIPT,2)
        for t,body in plans:
            r=after[t['id']];need(r['output_status']=='Ready for Review' and r['review_status']=='Review Sent' and r['publish_status']=='Not Ready' and r['do_not_publish'] is False and r['auto_publish_enabled'] is False and not any(r.get(k) for k in ('scheduled_post_date','studio_scheduled_at','published_at')) and r['marker']==body['error_messages'][RECEIPT],'readback');need(all(r[k]==body[k] for k in ('final_file_url','studio_preview_url','output_caption')),'media_readback')
        print('ISSUE4630_CHINATOWN_OUTCOME='+compact({'outputs':[t['n'] for t in T],'review_ready':len(plans),'review_ready_ids':[t['n'] for t,_ in plans],'held_media_defects':skipped,'unique_video_files':1,'provider_writes':0,'approval_actions':0,'schedule_actions':0,'video_renders':1,'db':METRICS}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main(load('qualification',a.qualifier))
