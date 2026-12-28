"""Fresh-review repair for two Chicago 606 Reels. No scheduling or dispatch."""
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
T={10553:('c67aeace-20fe-479e-9c23-8c8fbf7a6f2f','Instagram','2026-12-28T04:51:01.611Z','In Production'),10561:('c4c344e7-e471-45f3-b223-7a00b294b8e0','Facebook','2026-12-28T04:51:02.686Z','In Production')}
MARK='SM_False_Changes_Requested_Recovery_2563'
PROOF='SM_4630_606_Reel_Review'
TITLE='Where to get on The 606'
CAP='Walk the full 2.7 miles from Ridgeway Avenue to Walsh Park, or turn back after half a mile for a one-mile outing. Save this Chicago trail guide for your next meetup.'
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
CARDS=[
('THE 606','Where to','get on','Two trailheads. One elevated path.','Pick the end closest to you.'),
('WEST TRAILHEAD','Ridgeway','Avenue','Start here and head east','toward Walsh Park.'),
('EAST TRAILHEAD','Walsh','Park','Start here and head west','toward Ridgeway Avenue.'),
('END TO END','2.7 miles','one way','Back to your starting point?','Plan for 5.4 miles on the trail.'),
('SHORTER WALK','One mile','round trip','Walk half a mile from either end,','then turn around.'),
('MEETING FRIENDS','Which','end?','Send the trailhead name with','your meetup time.')]
def design(i):
    from PIL import Image,ImageDraw,ImageFont
    ink='#102f39';cream='#fff4da';mint='#a5edc4';gold='#ffc361';red='#f68160'
    bg=[ink,'#154b43','#253754',ink,'#234b54','#183d38'][i]
    im=Image.new('RGB',(1080,1920),bg);d=ImageDraw.Draw(im)
    def label(x,y,txt,size,color=cream):
        while True:
            font=ImageFont.truetype('arialbd.ttf',size)
            if x+d.textlength(txt,font=font)<930:break
            size-=1
            need(size>=30,'text_bounds')
        d.text((x,y),txt,font=font,fill=color)
    topic,top,bottom,one,two=CARDS[i]
    label(92,260,topic,43,mint)
    label(80,340,top,148)
    label(80,495,bottom,148)
    d.rounded_rectangle((88,735,924,1135),radius=44,fill=cream)
    if i in (0,1,2):
        cx=[725,272,690][i]
        d.ellipse((cx-93,784,cx+93,970),fill=gold)
        for j in range(11):
            x=102+74*j;h=42+(j*37+58*i)%122
            d.rectangle((x,997-h,x+66,997),fill='#77b8ac')
            for k in range(3):d.line((x+12+k*15,1012-h,x+12+k*15,1024-h),fill=ink,width=5)
        d.rectangle((91,992,921,1016),fill=ink)
        for x in (166,482,798):d.rectangle((x,1016,x+46,1082),fill=ink)
        for x in ([190,820] if i==0 else [190 if i==1 else 820]):
            d.polygon([(x-43,894),(x+43,894),(x,985)],fill=red)
            d.ellipse((x-50,820,x+50,920),fill=red)
            d.ellipse((x-20,850,x+20,890),fill=ink)
    elif i in (3,4):
        end=814 if i==3 else 470
        d.line((188,912,815,912),fill='#b1ccc2',width=18)
        d.line((188,912,end,912),fill=ink,width=20)
        d.arc((end-50,912,end+50,1012),270,90,fill=ink,width=14)
        d.line((end,1006,213,1006),fill=ink,width=14)
        d.polygon([(170,1006),(230,975),(230,1037)],fill=ink)
        for x in (188,end):d.ellipse((x-23,889,x+23,935),fill=red,outline=ink,width=6)
        label(150,801,'2.7 mi' if i==3 else '0.5 mi',52,ink)
    else:
        for j,txt in enumerate(['Ridgeway Ave','Walsh Park']):
            x=142+150*j;y=793+152*j
            d.rounded_rectangle((x,y,x+570,y+118),radius=46,fill=mint if j==0 else gold)
            label(x+46,y+25,txt,52,ink)
    label(90,1210,one,53);label(90,1290,two,53)
    for j in range(6):
        d.rounded_rectangle((90+j*140,1470,216+j*140,1482),radius=6,fill=gold if j==i else '#618489')
    label(90,1520,'ChicagoShining   /   The 606',38,mint)
    out=io.BytesIO();im.save(out,format='JPEG',quality=96);return out.getvalue()
def build(g,q,allowed):
    import subprocess,tempfile
    from integrations.r2_upload import R2UploadClient
    cards=[design(i) for i in range(6)];need(len(set(cards))==6,'distinct_art')
    with tempfile.TemporaryDirectory() as d:
        for i,card in enumerate(cards):(Path(d)/('card%d.jpg'%i)).write_bytes(card)
        vf="scale=2160:3840,zoompan=z='1+0.025*mod(on,150)/149':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=150:s=1080x1920:fps=30,format=yuv420p"
        subprocess.run(['ffmpeg','-v','error','-nostdin','-filter_threads','1','-i','card%d.jpg','-vf',vf,'-frames:v','900','-an','-c:v','libx264','-threads','2','-preset','veryfast','-crf','17','-movflags','+faststart','story.mp4'],cwd=d,check=True,timeout=120)
        data=(Path(d)/'story.mp4').read_bytes()
    allowed();sha=q.sha(data);fid=g.generate_file_id()
    journal=Path(__file__).with_name('issue4630-606-'+sha+'.json')
    with journal.open('x') as out:json.dump(dict(fid=fid,sha=sha),out)
    g.ensure_reserved_video('1xHzT7-GwWT_izdeWQX0RRUqs3uHqzLgC','606-reel-'+sha+'.mp4',data,reserved_id=fid)
    r2=R2UploadClient();allowed()
    covers=[]
    for card in cards:
        allowed();thumb='studio/previews/thumbnails/recIgWhFkTMqKfF5Q/reel-'+q.sha(card)+'.jpg'
        r2.put_object(thumb,card,'image/jpeg')
        url='https://media.chicagoshining.com/'+thumb
        need(q.sha(q.cdn(url))==q.sha(card),'art_verification');covers.append(url)
    return data,sha,fid,covers,r2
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
    with governor.resource_slot('recovery_media_stage',key='issue4630-606-two-reels',limit=1,wait_seconds=0):
        before=batch('platform_outputs',ids,proj,2);need(len(before)==2,'scope')
        for n,(oid,platform,revision,status) in T.items():
            r=before[oid];safe(r);b=r['error_messages']
            need(instant(r['updated_at'])==instant(revision) and r['output_number']==n and r['content_item_id']=='aed44c9e-8d7f-49e7-8d72-12896a777e09' and r['content_profile_id']=='3d0d5221-9e53-4513-972c-67b70963a97d','revision')
            need(r['output_status']==status and r['publish_status']=='Not Ready' and r['render_status']==('Blocked' if n==10553 else 'Waiting in Render Queue') and not any(r.get(k) for k in ('remotion_job_id','studio_preview_url','final_file_url')) and r['platform_output_type']==platform+' Reel' and r['studio_output_type']=='Reel','state')
            need(b[MARK]['reason']=='production_media_recovery_required' and b['Selected_Clip_1_Media_Asset_ID']=='rec9qit5dtV4cIe3u' and r['render_clip_list'][0]['assetName'].startswith('Tribune-Tower-8') and r['selected_clip_count']==1,'defect')
            need(int(b['Render_Total_Frames'])==900 and r['studio_effective_background_music_mode']==r['studio_effective_voiceover_mode']=='No','plan')
        def unclaimed():
            need(not rest('GET','studio_render_claims_4403',{'select':'state','output_id':'in.('+','.join(ids)+')','limit':1},1),'renderer_claim')
        unclaimed();allowed();g=GoogleDriveClient();data,sha,fid,covers,r2=build(g,q,allowed);cover=covers[0]
        at=dt.datetime.now(dt.timezone.utc).isoformat();plans=[]
        for n,(oid,platform,revision,status) in T.items():
            r=before[oid];rid=r['airtable_record_id'];allowed()
            key='studio/previews/'+rid+'/jobs/job-606-'+sha+'.mp4'
            r2.ensure_render_preview(key,data)
            url='https://media.chicagoshining.com/'+key;final='https://drive.google.com/file/d/'+fid+'/view'
            clips=[dict(id='606-guide-'+str(i),src=u,url=u,order=i+1,mediaKind='photo',media_kind='photo',assetName='606-guide-%d.jpg'%i,startFrame=i*150,durationFrames=150,inSeconds=0,outSeconds=5,motion={'type':'slowZoom'},fitMode='fill_crop') for i,u in enumerate(covers)]
            assets=dict(fps=30,aspect_ratio='9:16',selected_clips=clips,target_total_frames=900,platform=platform,output_type='Reel',selection_status='Selected',authority='original_606_guide',production_request_record_id='recIH9qBVHQuoiVuA')
            body=dict(render_clip_list=clips,selected_clip_count=6,render_status='Rendered',final_file_storage_status='Uploaded',selected_assets=assets,remotion_props=None,remotion_job_id=None,render_total_frames=900,aspect_ratio='9:16',output_title=TITLE,output_caption=CAP,studio_preview_url=url,final_file_url=final,thumbnail_url=cover,scheduled_post_date=None,output_status='Ready for Review',review_status='Review Sent',auto_publish_enabled=False,do_not_publish=False,publish_retry_eligible=False)
            need(q.video({**r,**body},{'extras':{}},g,None)==[sha],'drive_preview_proof')
            b=dict(r['error_messages'])
            b[PROOF]=dict(at=at,source='https://www.the606.org/wp-content/uploads/2015/05/PocketGuide_5.27.15_NoCrops.pdf',original_graphic=True,sha256=sha,prior={k:r.get(k) for k in body},previous_metadata=r['error_messages'],approval_inherited=False)
            for k in (MARK,'Remotion_Error_Message','Selected_Clip_1_Media_Asset_ID','Remotion_Status_URL','Remotion_Job_ID'):b.pop(k,None)
            b.update(Clip_1_URL=cover,Selected_Clip_1_URL=cover,Studio_Preview_R2_Key=key,Studio_Preview_Updated_At=at,Final_File_ID=fid,Final_File_URL=final,Output_URL=final,Studio_Preview_URL=url)
            for j,u in enumerate(covers,1):b.update({f'Clip_{j}_URL':u,f'Selected_Clip_{j}_URL':u,f'Clip_{j}_Duration_Frames':150})
            b.update(Final_File_Storage_Status='Uploaded',Render_Total_Frames=900,Selected_Clip_Count=6)
            b['SM_Scheduling_Approval_Preflight_v1']=dict(version=1,status='verified',checked_at=at,signature=compact([rid,platform,'Reel','Rendered',final,url,cover,6,CAP]),evidence='owned_drive_public_video_exact_bytes_full_decode_and_geometry_verified')
            body.update(error_messages=b,updated_at=at,publish_hold_release_actor='pipeline-reel-606-4630',publish_hold_release_note='Replaced unrelated Tribune Tower with original trailhead guide. Fresh review only.')
            plans.append((oid,body))
        unclaimed()
        for oid,body in plans:
            r=before[oid]
            ack=rest('PATCH','platform_outputs',{'id':'eq.'+oid,'updated_at':'eq.'+r['updated_at'],'output_status':'eq.'+r['output_status'],'do_not_publish':'eq.true','auto_publish_enabled':'eq.false','remotion_job_id':'is.null','render_status':'eq.'+r['render_status'],'published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,body)
            need(ack==[{'id':oid}],'cas_no_replay')
        after=batch('platform_outputs',ids,'id,render_status,selected_clip_count,output_status,review_status,studio_preview_url,final_file_url,thumbnail_url,scheduled_post_date,do_not_publish,auto_publish_enabled',2)
        for oid,body in plans:need(all(body[k]==v for k,v in after[oid].items() if k!='id'),'readback')
        print('ISSUE4630_TRAIL_OUTCOME='+compact(dict(outputs=list(T),review_ready=2,review_ready_ids=list(T),held_media_defects={},provider_writes=0,approval_actions=0,schedule_actions=0,video_renders=1,db=METRICS)),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main(load('qualification',a.qualifier))
