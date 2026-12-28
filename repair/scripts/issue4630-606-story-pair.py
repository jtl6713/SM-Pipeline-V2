"""Fresh-review repair for two Chicago 606 Stories. No scheduling or dispatch."""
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
T={10559:('b1af4d3c-b580-4daf-ae05-d39bdf85bdd3','Instagram','2026-12-06T18:31:10.723Z','Ready for Review'),10560:('1e15ce95-5af5-40c0-9569-7acfa7afd276','Facebook','2026-11-21T23:56:09.950268Z','In Production')}
MARK='SM_False_Changes_Requested_Recovery_2563'
PROOF='SM_4630_606_Trailhead_Review'
TITLE='The 606 | Two ways onto the trail'
CAP='Start at Ridgeway Avenue on the west end or Walsh Park on the east. The full Bloomingdale Trail is 2.7 miles one way. Which end would you start from?'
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
def design():
    from PIL import Image,ImageDraw,ImageFont
    im=Image.new('RGB',(1080,1920),'#102f39');d=ImageDraw.Draw(im)
    cream='#fff4da';mint='#a5edc4';gold='#ffc361';ink='#102f39'
    def label(x,y,txt,size,color=cream,bold=True):
        font=ImageFont.truetype('arialbd.ttf' if bold else 'arial.ttf',size)
        need(x+d.textlength(txt,font=font)<1030,'text_bounds')
        d.text((x,y),txt,font=font,fill=color)
    label(90,255,'CHICAGO   /   TRAIL GUIDE',38,mint)
    label(80,315,'The 606',178)
    label(90,545,'Two ways onto the trail',66)
    d.ellipse((765,695,933,863),fill=gold)
    for x,h,w in [(0,115,105),(115,185,95),(220,110,68),(300,155,120),(432,210,78),(521,135,160),(694,85,92),(865,92,124),(999,138,81)]:
        d.rectangle((x,940-h,x+w,960),fill='#285260')
        for i in range(x+14,x+w-10,24):
            d.line((i,960-h,i,972-h),fill=mint,width=6)
    d.rectangle((0,935,1080,960),fill=mint)
    for x in (105,475,845):d.rectangle((x,960,x+58,1005),fill=mint)
    d.rounded_rectangle((74,1040,1006,1460),radius=36,fill=cream)
    d.line((144,1140,144,1355),fill=ink,width=9)
    for y,direction,street in [(1140,'WEST TRAILHEAD','Ridgeway Avenue'),(1355,'EAST TRAILHEAD','Walsh Park')]:
        d.ellipse((120,y-24,168,y+24),fill=gold,outline=ink,width=7)
        label(211,y-62,direction,32,'#236454')
        label(208,y-18,street,66,ink)
    label(95,1505,'2.7 miles one way',54,gold)
    label(95,1590,'ChicagoShining',38,mint)
    out=io.BytesIO();im.save(out,format='JPEG',quality=96);return out.getvalue()
def build(g,q,allowed):
    import subprocess,tempfile
    from integrations.r2_upload import R2UploadClient
    cover=design()
    with tempfile.TemporaryDirectory() as d:
        (Path(d)/'cover.jpg').write_bytes(cover)
        vf="scale=2160:3840,zoompan=z='1+0.025*on/299':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=300:s=1080x1920:fps=30,format=yuv420p"
        subprocess.run(['ffmpeg','-v','error','-nostdin','-filter_threads','1','-i','cover.jpg','-vf',vf,'-frames:v','300','-an','-c:v','libx264','-threads','2','-preset','veryfast','-crf','17','-movflags','+faststart','story.mp4'],cwd=d,check=True,timeout=120)
        data=(Path(d)/'story.mp4').read_bytes()
    allowed();sha=q.sha(data);fid=g.generate_file_id()
    journal=Path(__file__).with_name('issue4630-606-'+sha+'.json')
    with journal.open('x') as out:json.dump(dict(fid=fid,sha=sha),out)
    g.ensure_reserved_video('1xHzT7-GwWT_izdeWQX0RRUqs3uHqzLgC','606-story-'+sha+'.mp4',data,reserved_id=fid)
    r2=R2UploadClient();allowed()
    thumb='studio/previews/thumbnails/recIgWhFkTMqKfF5Q/606-'+q.sha(cover)+'.jpg'
    r2.put_object(thumb,cover,'image/jpeg')
    domain='https://media.chicagoshining.com/'
    need(q.sha(q.cdn(domain+thumb))==q.sha(cover),'thumbnail')
    return data,sha,fid,domain+thumb,r2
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
    ids=[t[0] for t in T.values()];proj='render_total_frames,render_clip_list,remotion_props,selected_assets,remotion_job_id,id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,platform_output_type,studio_output_type,aspect_ratio,final_file_url,studio_preview_url,thumbnail_url,output_hashtags,output_title,output_caption,output_status,render_status,publish_status,review_status,do_not_publish,auto_publish_enabled,updated_at,studio_effective_voiceover_mode,studio_effective_background_music_mode,selected_clip_count,publish_retry_eligible,publish_hold_reason,publish_hold_source,publish_hold_set_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,platform_publish_response,platform_publish_response_text,publish_asset_url,test_run_id,production_approved_at,ig_carousel_status,fb_publish_status,error_messages'
    with governor.resource_slot('recovery_media_stage',key='issue4630-606-two-stories',limit=1,wait_seconds=0):
        before=batch('platform_outputs',ids,proj,2);need(len(before)==2,'scope')
        for n,(oid,platform,revision,status) in T.items():
            r=before[oid];safe(r);b=r['error_messages']
            need(instant(r['updated_at'])==instant(revision) and r['output_number']==n and r['content_item_id']=='aed44c9e-8d7f-49e7-8d72-12896a777e09' and r['content_profile_id']=='3d0d5221-9e53-4513-972c-67b70963a97d','revision')
            need(r['output_status']==status and r['publish_status']=='Not Ready' and r['render_status']=='Rendered' and r['platform_output_type']==platform+' Story' and r['studio_output_type']=='Story','state')
            need(b[MARK]['reason']=='production_media_recovery_required' and b['Selected_Clip_1_Media_Asset_ID']=='rec9qit5dtV4cIe3u' and r['render_clip_list'][0]['assetName'].startswith('Tribune-Tower-8') and r['selected_clip_count']==1,'defect')
            need(int(b['Render_Total_Frames'])==300 and r['studio_effective_background_music_mode']==r['studio_effective_voiceover_mode']=='No','plan')
        allowed();g=GoogleDriveClient();data,sha,fid,cover,r2=build(g,q,allowed)
        at=dt.datetime.now(dt.timezone.utc).isoformat();plans=[]
        for n,(oid,platform,revision,status) in T.items():
            r=before[oid];rid=r['airtable_record_id'];allowed()
            key='studio/previews/'+rid+'/jobs/job-606-'+sha+'.mp4'
            r2.ensure_render_preview(key,data)
            url='https://media.chicagoshining.com/'+key;final='https://drive.google.com/file/d/'+fid+'/view'
            clip=dict(id='606-guide',src=cover,url=cover,order=1,mediaKind='photo',media_kind='photo',assetName='ChicagoShining-606-guide.jpg',startFrame=0,durationFrames=300,inSeconds=0,outSeconds=10,motion={'type':'slowZoom'},fitMode='fill_crop')
            assets=dict(fps=30,aspect_ratio='9:16',selected_clips=[clip],target_total_frames=300,platform=platform,output_type='Story',selection_status='Selected',authority='original_606_guide',production_request_record_id='recIH9qBVHQuoiVuA')
            body=dict(render_clip_list=[clip],selected_assets=assets,remotion_props=None,remotion_job_id=None,render_total_frames=300,aspect_ratio='9:16',output_title=TITLE,output_caption=CAP,studio_preview_url=url,final_file_url=final,thumbnail_url=cover,scheduled_post_date=None,output_status='Ready for Review',review_status='Review Sent',auto_publish_enabled=False,do_not_publish=False,publish_retry_eligible=False)
            need(q.video({**r,**body},{'extras':{}},g,None)==[sha],'drive_preview_proof')
            b=dict(r['error_messages'])
            b[PROOF]=dict(at=at,source='https://www.the606.org/wp-content/uploads/2015/05/PocketGuide_5.27.15_NoCrops.pdf',original_graphic=True,sha256=sha,prior={k:r.get(k) for k in body},previous_metadata=r['error_messages'],approval_inherited=False)
            for k in (MARK,'Selected_Clip_1_Media_Asset_ID','Remotion_Status_URL','Remotion_Job_ID'):b.pop(k,None)
            b.update(Clip_1_URL=cover,Selected_Clip_1_URL=cover,Studio_Preview_R2_Key=key,Studio_Preview_Updated_At=at,Final_File_ID=fid,Final_File_URL=final,Output_URL=final,Studio_Preview_URL=url)
            b['SM_Scheduling_Approval_Preflight_v1']=dict(version=1,status='verified',checked_at=at,signature=compact([rid,platform,'Story','Rendered',final,url,cover,1,CAP]),evidence='owned_drive_public_video_exact_bytes_full_decode_and_geometry_verified')
            body.update(error_messages=b,updated_at=at,publish_hold_release_actor='pipeline-story-606-4630',publish_hold_release_note='Replaced unrelated Tribune Tower with original trailhead guide. Fresh review only.')
            plans.append((oid,body))
        for oid,body in plans:
            r=before[oid]
            ack=rest('PATCH','platform_outputs',{'id':'eq.'+oid,'updated_at':'eq.'+r['updated_at'],'output_status':'eq.'+r['output_status'],'do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,body)
            need(ack==[{'id':oid}],'cas_no_replay')
        after=batch('platform_outputs',ids,'id,output_status,review_status,studio_preview_url,final_file_url,thumbnail_url,scheduled_post_date,do_not_publish,auto_publish_enabled',2)
        for oid,body in plans:need(all(body[k]==v for k,v in after[oid].items() if k!='id'),'readback')
        print('ISSUE4630_TRAIL_OUTCOME='+compact(dict(outputs=list(T),review_ready=2,review_ready_ids=list(T),held_media_defects={},provider_writes=0,approval_actions=0,schedule_actions=0,video_renders=1,db=METRICS)),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main(load('qualification',a.qualifier))
