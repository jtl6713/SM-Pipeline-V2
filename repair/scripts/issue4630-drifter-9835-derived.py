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
TARGET='8454a776-bdea-43fd-8f26-07badb8f78e7'
SOURCE='01bc993f-20d7-4565-b35e-a4b847e83a98'
HOLD='SM_False_Changes_Requested_Recovery_2563'
REPEAT='SM_False_Changes_Requested_Recurrence_2563'
PROOF='SM_4630_Drifter_Story_Review_v1'
def safe(r):
    need(not any(r.get(k) for k in ('review_status','publish_retry_eligible','publish_hold_reason','publish_hold_source','publish_hold_set_at','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','platform_publish_response_text','publish_asset_url','test_run_id','production_approved_at','ig_carousel_status','fb_publish_status','auto_publish_enabled','studio_preview_url')),'hold_or_publication')
    for k,v in r['error_messages'].items():
        if any(x in k.lower() for x in ('dispatch','attempt','container','provider','published','platform_post','lock','human','decision','quarantine','approval')):need(not v,'history')
def selftest():
    safe({'error_messages':{}})
    for x in [{'published_at':'x'},{'error_messages':{'Publish_Attempt_Count':1}},{'studio_scheduled_at':'x'}]:
        try:safe({'error_messages':{},**x})
        except RuntimeError:continue
        raise AssertionError('hold')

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
        if not res.ok:raise RuntimeError('unconfirmed_no_replay_'+str(res.status_code)+'_'+str(res.json().get('code',''))[:12])
        METRICS['bytes']+=len(res.content);v=res.json();need(isinstance(v,list) and len(v)<=cap,'response_budget')
        METRICS['rows']+=len(v);need(all(METRICS[k]<=LIMITS[k] for k in LIMITS),'db_budget');return v
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    def rest(method,table,params,cap,body=None):
        allowed();METRICS['calls']+=1;need(METRICS['calls']<=LIMITS['calls'],'call_budget')
        with requests.request(method,q.PROJECT+'/rest/v1/'+table,params=params,json=body,headers={**headers,'Prefer':'return=representation'} if body else headers,timeout=25,allow_redirects=False) as res:return tally(res,cap)
    def batch(table,ids,projection,cap):
        return {x['id']:x for x in rest('GET',table,{'id':'in.('+','.join(sorted(set(ids)))+')','select':projection,'limit':cap+1},cap)}
    allowed();h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner_unverified')
    ids=[TARGET,SOURCE];proj='render_clip_list,render_clip_list_text,render_total_frames,remotion_job_id,id,output_number,airtable_record_id,content_item_id,content_profile_id,platform,platform_output_type,studio_output_type,aspect_ratio,final_file_url,studio_preview_url,thumbnail_url,output_hashtags,output_title,output_caption,output_status,render_status,publish_status,review_status,do_not_publish,auto_publish_enabled,updated_at,studio_effective_voiceover_mode,studio_effective_background_music_mode,selected_clip_count,publish_retry_eligible,publish_hold_reason,publish_hold_source,publish_hold_set_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,platform_publish_response,platform_publish_response_text,publish_asset_url,test_run_id,production_approved_at,ig_carousel_status,fb_publish_status,error_messages'
    with governor.resource_slot('recovery_media_stage',key='issue4630-drifter-9835',limit=1,wait_seconds=0):
        rows=batch('platform_outputs',ids,proj,2);r=rows[TARGET];src=rows[SOURCE];safe(r)
        need(r['output_number']==9835 and src['output_number']==10138 and r['airtable_record_id']=='recCMfrVX2k46J9qL' and r['platform_output_type']=='Instagram Story' and src['platform_output_type']=='Facebook Story','scope')
        need(instant(r['updated_at'])==instant('2026-12-28T05:01:00.188Z') and instant(src['updated_at'])==instant('2026-12-25T04:30:51.041Z'),'revision')
        need(all(r[k]==src[k] and r[k] for k in ('content_item_id','content_profile_id','output_title','thumbnail_url','aspect_ratio','studio_output_type')) and src['review_status']=='Approved' and not src['do_not_publish'] and src['render_status']=='Rendered','source')
        need(r['do_not_publish'] and r['output_status']=='In Production' and r['publish_status']=='Not Ready' and r['render_status']=='Ready for Render' and instant(r['scheduled_post_date'])==instant('2026-12-29T22:30:00Z'),'target')
        b=dict(r['error_messages']);a=src['error_messages']
        need(b[HOLD]['reason']=='production_media_recovery_required' and b[REPEAT]['source']=='automatic_status_provenance_guard' and b['Studio_Production_Hold_Reason'].startswith('Existing Do_Not_Publish hold'),'provenance')
        need(r['render_clip_list'][0]['url']=='/api/media-assets/rec0y4wDBEQ3qWw7A/stream' and a['Selected_Clip_1_Media_Asset_ID']=='rec0y4wDBEQ3qWw7A' and a['Selected_Music_Media_Asset_ID']=='recGi7dAEYQpjJE1Y' and int(a['Render_Total_Frames'])==300 and len(src['render_clip_list'])==1,'plan')
        assets=rest('GET','media_assets',{'airtable_record_id':'in.(rec0y4wDBEQ3qWw7A,recGi7dAEYQpjJE1Y)','select':'google_drive_file_id,rights:metadata->>rights_status','active':'eq.true','do_not_use':'eq.false','asset_status':'eq.Available','limit':3},2)
        need({x['google_drive_file_id'] for x in assets if x['rights']=='Owned'}=={'1_8bamaUi2TrJ5_u41i_AsGNyE6SvYtf4','1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI'},'assets')
        allowed();g=GoogleDriveClient()
        fields={k:src[k] for k in ('final_file_url','studio_preview_url','render_clip_list','studio_effective_voiceover_mode','studio_effective_background_music_mode')}
        fields.update(render_total_frames=300,render_status='Rendered',remotion_job_id=None)
        sha,=q.video({**r,**fields},{'extras':{'Include_Background_Music':'Yes'}},g,None)
        with Image.open(io.BytesIO(q.cdn(r['thumbnail_url']))) as im:
            need(im.width*16==im.height*9,'thumbnail');im.verify()
        at=dt.datetime.now(dt.timezone.utc).isoformat()
        tags='#Chicago #TheDrifter #RiverNorth #ChicagoNightlife #Speakeasy'
        caption=r['output_caption'].split('#')[0].strip()
        need('green door' in caption and 'Drifter' in r['output_title'],'caption')
        b[PROOF]=dict(at=at,source=SOURCE,sha256=sha,approval_inherited=False,old={k:r[k] for k in list(fields)+['scheduled_post_date','output_caption','output_hashtags']},prior={k:b.pop(k) for k in (HOLD,REPEAT,'Studio_Production_Hold_Reason','Render_Total_Frames')})
        for k in ('Selected_Clip_1_Media_Asset_ID','Selected_Music_Media_Asset_ID','Selected_Clip_1_URL','Selected_Music_URL','Music_Volume','Music_Start_Seconds','Studio_Effective_Video_Duration_Seconds','Clip_1_Duration_Frames','Studio_Effective_Background_Music_Mode','Studio_Effective_Voiceover_Mode'):
            if k in a:b[k]=a[k]
        b.update(Render_Total_Frames=300,Final_File_ID=q.drive_id(src['final_file_url']),Output_URL=src['final_file_url'],Studio_Preview_URL=src['studio_preview_url'])
        sig=[r['airtable_record_id'],'Instagram','Story','Rendered',src['final_file_url'],src['studio_preview_url'],r['thumbnail_url'],1,caption]
        b['SM_Scheduling_Approval_Preflight_v1']=dict(version=1,status='verified',checked_at=at,signature=compact(sig),evidence='owned_drive_public_video_exact_bytes_full_decode_and_geometry_verified')
        body=dict(**fields,error_messages=b,output_caption=caption,output_hashtags=tags,scheduled_post_date=None,output_status='Ready for Review',review_status='Review Sent',do_not_publish=False,auto_publish_enabled=False,publish_hold_release_actor='pipeline-exact-story-recovery-4630',publish_hold_release_note='Verified same selected photo in owned ten-second Story. Fresh approval required.',updated_at=at)
        allowed();need(batch('platform_outputs',ids,'id,updated_at',2)=={k:dict(id=k,updated_at=v['updated_at']) for k,v in rows.items()},'drift')
        ack=rest('PATCH','platform_outputs',{'id':'eq.'+TARGET,'updated_at':'eq.'+r['updated_at'],'output_status':'eq.In Production','do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,body)
        need(ack==[{'id':TARGET}],'cas_no_replay')
        check=batch('platform_outputs',[TARGET],'id,output_status,review_status,auto_publish_enabled,studio_preview_url,scheduled_post_date,do_not_publish',1)[TARGET]
        need(all(body[k]==v for k,v in check.items() if k!='id'),'readback')
        print('ISSUE4630_DRIFTER_OUTCOME='+compact(dict(review_ready_ids=[9835],video_renders=0,provider_writes=0,db=METRICS)),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--qualifier');p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main(load('qualification',a.qualifier))
