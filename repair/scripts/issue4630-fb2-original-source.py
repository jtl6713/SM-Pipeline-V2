"""Restore only 9319 and 9909 from their existing Final Approved linked 4:5
source media. Existing account proof 50847752406/50850320900, no candidates.
Check current visible delta, exact rights, original ordered photo bytes and
strictly pre-provider historical dispatch receipt. No video/approval/schedule.
"""
import argparse,copy,datetime as dt,hashlib,io,json,os,re,sys,importlib.util
from pathlib import Path
from urllib.parse import urlsplit
SCOPE=json.loads(Path(__file__).with_name('issue4630-fb2-scope.json').read_text(encoding='utf-8'))
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
KEY='SM_4630_Original_Drive_Gallery_Provenance_v1'
HANDOFF='SM_4630_Current_Visibility_Review_Handoff_v1'
PREF='SM_Scheduling_Approval_Preflight_v1'
STALE={'FB_Publish_Status','Auto_Publish_Enabled','Studio_Publish_Dispatch_At','Studio_Publish_Dispatch_Note','Studio_Publish_Dispatch_Count','Publish_Error_Stage','Publish_Error_Message','Studio_Overdue_Provider_Lane_V2_20261120'}
PROOF={'FB_Caption_Run':50847752406,'FB_Image_Run':50850320900,'FB_Image_Job':156945441809,'exact_caption_match':False,'complete_album_match':False,'original_candidate_count':0,'correct_owner':True,'published_posts_bounded_complete':True}
LIMIT={'calls':24,'rows':60,'bytes':256*1024,'source_gets':14,'provider_gets':80,'image_bytes':64*1024*1024,'graph_gets':3,'drive_gets':12,'drive_bytes':32*1024*1024}
def need(v,code):
    if not v:raise RuntimeError(code)
def compact(v):return json.dumps(v,ensure_ascii=False,separators=(',',':'))
def stamp(x):return dt.datetime.fromisoformat(str(x).replace('Z','+00:00'))
def clean(v):return v in (None,False,0,'','0','false','null','{}','[]',{},[])
def norm(s):return ' '.join(str(s or '').casefold().split())
def hsh(v):return hashlib.sha256(v).hexdigest()
def exact(t,r):
    exclude={'history','oldSlides','assetNames','has_selected','has_render'}
    mismatch=[k for k,v in t.items() if k not in exclude and not (stamp(r[k])==stamp(v) if k=='updated_at' else r[k]==v)]
    need(not mismatch,'exact_output_revision_or_state_changed:'+','.join(mismatch))
    need(r['platform']=='Facebook' and r['platform_output_type']=='Facebook Photo Set' and r['selected_assets'] is None and r['render_clip_list'] is None and r['youtube_scheduled_publish_at'] is None and r['publish_next_retry_at'] is None,'scope_or_manifest_drift')
    b=r['error_messages']
    current={k:v for k,v in b.items() if re.search(r'publish|provider|approval|container|lock|remote|photo_id|hold|repair|recovery',k,re.I)}
    need(current==t['history'] and not any(b.get(k) for k in (KEY,HANDOFF,PREF)),'historical_receipt_changed')
    need(b['Studio_Overdue_Preflight_Repair_20261120']['no_saved_creation_identity_found'] is True and b['Studio_Publish_Dispatch_Count']==2 and b['Studio_Publish_Dispatch_Note']=='overdue-rescue: skipped: facebook_not_ready_for_assets','preprovider_receipt')
    need(all(clean(b.get(k)) for k in ("Platform_Post_ID","Platform_Media_ID","Publish_Attempt_Count","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","FB_Photo_ID","FB_Post_ID","Publish_Locked_At","Publish_Started_At","Last_Publish_Attempt_At")),"saved_provider_identity_or_attempt")
    for k,v in b.items():
        if k not in t['history'] and re.search(r'publish|provider|approval|container|lock|remote|photo_id|hold|slideshow',k,re.I):need(clean(v),'unexpected_provider_or_hold')
def source_plan(t,slides,assets):
    ordered=sorted(slides,key=lambda s:s['current_order']);need(len(ordered)==t['selected_clip_count']==len(t['assetNames'])==len(t['oldSlides']),'slide_cardinality')
    clips=[]
    for i,(s,old,name) in enumerate(zip(ordered,t['oldSlides'],t['assetNames']),1):
        f=s['fields'];need(s['id']==old['slide_id'] and s['current_order']==old['order']==i and s['deleted_from_carousel'] is False and f['Platform Output']==[t['airtable_record_id']] and f['PO_Output_ID']==[t['output_number']] and int(f['Slide Number'])==i and f['Is Cover']==(i==1) and f['Final Image URL']==f['Asset_4x5_Public_URL']==old['public_4x5_url'] and f['Asset_4x5_Public_Status']=='Ready' and f['Review Status']=='Final Approved' and f['Shared_Asset_Approved'] is True and not s['ig_child_container_id'],'historic_approved_slide_drift')
        need(all(clean(v) for k,v in f.items() if re.search(r'child.container.id|fb.photo.id|published.media.id|platform.post.id|platform.media.id|remote.id',k,re.I)),'saved_slide_provider_evidence')
        g=re.fullmatch(r'https://drive\.google\.com/file/d/([A-Za-z0-9_-]{15,})/view(?:\?usp=drivesdk)?',f.get('Asset_4x5_File_URL',''));need(g,'drive_identity_missing')
        a=assets.get(g[1]);need(a and a['asset_name']==name and a['active'] is True and a['do_not_use'] is False and a['asset_status']=='Available' and a['media_class']=='Image' and a['rights']=='Owned' and a['profile']=='recgtK8Z7eNADNtVy' and re.fullmatch('rec[A-Za-z0-9]{14}',a['airtable_record_id']),'exact_owned_catalog_identity')
        need(clean(f.get('Google Drive File ID')) and clean(f.get('Asset_Family_Key')),'existing_provenance_conflict')
        clips.append({'order':i,'is_cover':i==1,'url':f['Final Image URL'],'google_drive_file_id':g[1],'media_asset_record_id':a['airtable_record_id'],'asset_name':a['asset_name'],'motionStyle':'none'})
    need(len({x['url'] for x in clips})==len({x['google_drive_file_id'] for x in clips})==len(clips),'duplicate_source')
    return ordered,clips
def patches(t,r,ordered,clips,at,delta):
    b=copy.deepcopy(r['error_messages']);old={k:b.pop(k) for k in STALE if k in b}
    b[KEY]={'at':at,'original_slide_ids':[s['id'] for s in ordered],'original_source_fields':'Asset_4x5_File_URL','owned_catalog_and_public_bytes_verified':True,'distinct_source_count':len(clips),'original_order_preserved':True,'original_approved_labels_preserved':True,'source_packages':clips,'provider_writes':0,'publishing_authorized':False,'fresh_authenticated_approval_required':True}
    b[HANDOFF]={'at':at,'prior_local_dispatch_history':old,'actual_provider_attempt_count_was_absent':True,'historical_nonpublication_proved':False,'current_visible_page_album_and_caption_reconciliation':{**PROOF,'delta':delta},'original_caption':t['output_caption'],'original_hashtags':t['output_hashtags'],'original_gallery_receipt':KEY,'source_image_order_unchanged':True,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'fresh_authenticated_approval_required':True,'publishing_authorized':False}
    b[PREF]={'version':1,'status':'verified','checked_at':at,'signature':compact([t['airtable_record_id'],'Facebook','Multi-Image Post','Native Photo Route',None,t['studio_preview_url'],t['thumbnail_url'],len(clips),t['output_caption']]),'evidence':'public_media_full_bytes_and_geometry_verified','native_source_count':len(clips),'scope':'technical_media_only','requires_human_approval':True,'scheduling_authorized':False,'publishing_authorized':False}
    return {'selected_assets':{'authority':'verified_original_approved_slide_catalog_recovery','selected_clips':clips,'aspect_ratio':'4:5','target_total_frames':len(clips)},'render_clip_list':clips,'image_output_selected':True,'asset_aspect_family':'4:5','fb_image_publish_mode':'Multi-Photo Collage','output_status':'Ready for Review','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'publish_retry_eligible':False,'publish_hold_release_actor':'pipeline-exact-current-visibility-recovery-4630','publish_hold_release_note':'Rebound exact original approved linked media to owned catalog; historic current-owner checks and current-visible delta passed; fresh authenticated Factory approval required. Historical nonpublication not proven.','error_messages':b,'updated_at':at}
def test():
    need([t['output_number'] for t in SCOPE]==[9319,9909] and sum(t['selected_clip_count'] for t in SCOPE)==12,'scope')
    need('doesn\u2019t' in SCOPE[0]['output_caption'] and '\U0001f306' in SCOPE[1]['output_caption'],'utf8_caption_fixture')
    t=SCOPE[0];r={**{k:v for k,v in t.items() if k not in ('history','assetNames','oldSlides','has_selected','has_render')},'platform':'Facebook','platform_output_type':'Facebook Photo Set','selected_assets':None,'render_clip_list':None,'youtube_scheduled_publish_at':None,'publish_next_retry_at':None,'error_messages':copy.deepcopy(t['history'])}
    exact(t,r)
    slides=[];assets={}
    for i,(o,name) in enumerate(zip(t['oldSlides'],t['assetNames']),1):
        d='abcde1234567XYZ'+str(i);rid='rec'+str(i).zfill(14);assets[d]={'airtable_record_id':rid,'asset_name':name,'active':True,'do_not_use':False,'asset_status':'Available','media_class':'Image','rights':'Owned','profile':'recgtK8Z7eNADNtVy'}
        slides.append({'id':o['slide_id'],'current_order':i,'deleted_from_carousel':False,'ig_child_container_id':None,'fields':{'Platform Output':[t['airtable_record_id']],'PO_Output_ID':[t['output_number']],'Slide Number':i,'Is Cover':i==1,'Final Image URL':o['public_4x5_url'],'Asset_4x5_Public_URL':o['public_4x5_url'],'Asset_4x5_Public_Status':'Ready','Review Status':'Final Approved','Shared_Asset_Approved':True,'Asset_4x5_File_URL':'https://drive.google.com/file/d/'+d+'/view'}})
    ordered,clips=source_plan(t,slides,assets);need(len(clips)==4,'positive_source_fixture')
    bad=copy.deepcopy(slides);bad[0]['fields']['Final Image URL']='https://wrong.test/0.jpg'
    try:source_plan(t,bad,assets)
    except RuntimeError:pass
    else:raise RuntimeError('wrong_media_fixture')
    p=patches(t,r,ordered,clips,'2026-12-22T00:00:00Z',{'complete':True})
    need(p['auto_publish_enabled'] is False and p['review_status']=='Review Sent' and p['error_messages'][HANDOFF]['historical_nonpublication_proved'] is False and p['error_messages'][HANDOFF]['prior_local_dispatch_history']['Studio_Publish_Dispatch_Count']==2 and not any(k in p for k in ('scheduled_post_date','studio_scheduled_at','published_at','platform_post_url')),'safe_output_patch')
    r['error_messages']['Platform_Post_ID']='12345'
    try:exact(t,r)
    except RuntimeError:pass
    else:raise RuntimeError('remote_identity_fixture')
    print('FB2_ORIGINAL_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as governor
    from integrations.google_drive import GoogleDriveClient
    qual_spec=importlib.util.spec_from_file_location('qualification',Path(__file__).with_name('issue3096-historical-qualify.py'));qual=importlib.util.module_from_spec(qual_spec);qual_spec.loader.exec_module(qual)
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJECT,'canonical_project')
    spec=importlib.util.spec_from_file_location('hashing',Path(__file__).with_name('issue4630-album13-exact-reconciliation.py'));a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key};m={k:0 for k in LIMIT}
    def tick(k,n=1):m[k]+=n;need(m[k]<=LIMIT[k],'budget_'+k)
    def allow():need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),'governor_unavailable')
    def call(method,table,params,n,patch=None):
        allow();tick('calls')
        with requests.request(method,PROJECT+'/rest/v1/'+table,headers={**headers,**({'Prefer':'return=representation'} if patch else {})},params=params,json=patch,timeout=25,allow_redirects=False) as r:
            need(r.ok,'mutation_or_read_unconfirmed_do_not_replay');tick('bytes',len(r.content));v=r.json();need(isinstance(v,list) and len(v)==n,'exact_cardinality_do_not_replay');tick('rows',len(v));return v
    def batch(table,k,keys,fields):
        keys=sorted(set(keys));return {x[k]:x for x in call('GET',table,{k:'in.('+','.join(keys)+')','select':fields,'limit':len(keys)+1},len(keys))}
    def picture(url,source):
        allow();need(a.allowed_url(url,source) or (source and re.fullmatch(r'https://media\.chicagoshining\.com/studio/previews/thumbnails/rec[A-Za-z0-9]{14}/cover-4x5\.png',url)),'media_host_or_path')
        tick('source_gets' if source else 'provider_gets')
        with requests.get(url,stream=True,timeout=(10,18),allow_redirects=False) as r:
            need(r.status_code==200,'media_unavailable');b=bytearray()
            for x in r.iter_content(65536):
                tick('image_bytes',len(x));b.extend(x);need(len(b)<=4*1024*1024,'image_size')
        with Image.open(io.BytesIO(b)) as im:
            need(im.width*im.height<=24000000 and (not source or (im.width*5==im.height*4 and im.width>=720)),'geometry');im.load()
        return hsh(b),a.fingerprints(b),bytes(b)
    def graph(root,token,params):
        allow();tick('graph_gets')
        with requests.get(root,headers={'Authorization':'Bearer '+token},params=params,timeout=25,allow_redirects=False) as r:
            need(r.status_code==200 and len(r.content)<=2*1024*1024,'owner_history_unavailable');return r.json()
    h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner')
    with governor.resource_slot('recovery_media_stage',key='issue4630-fb2-original-source',limit=1,wait_seconds=0):
        fields=','.join([k for k in SCOPE[0] if k not in ('history','oldSlides','assetNames','has_selected','has_render')]+['platform','platform_output_type','selected_assets','render_clip_list','youtube_scheduled_publish_at','publish_next_retry_at','error_messages'])
        before=batch('platform_outputs','id',[t['id'] for t in SCOPE],fields)
        slides=call('GET','carousel_slides',{'deleted_from_carousel':'eq.false','or':'(fields->PO_Output_ID.cs.[9319],fields->PO_Output_ID.cs.[9909])','select':'id,airtable_record_id,current_order,updated_at,deleted_from_carousel,ig_child_container_id,fields','limit':13},12)
        for t in SCOPE:exact(t,before[t['id']])
        drives=[]
        for s in slides:
            g=re.fullmatch(r'https://drive\.google\.com/file/d/([A-Za-z0-9_-]{15,})/view(?:\?usp=drivesdk)?',s['fields'].get('Asset_4x5_File_URL',''));need(g,'drive_link');drives.append(g[1])
        need(len(set(drives))==12,'distinct_drive_ids')
        assets=batch('media_assets','google_drive_file_id',drives,'airtable_record_id,asset_name,google_drive_file_id,active,do_not_use,asset_status,media_class,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id')
        drive=GoogleDriveClient();mapping={};source={}
        for t in SCOPE:
            ordered,clips=source_plan(t,[s for s in slides if s['fields'].get('PO_Output_ID')==[t['output_number']]],assets)
            for c in clips:
                need(next(x for x in a.TARGETS if x['n']==t['output_number'])['urls'][c['order']-1]==c['url'],'historic_source_url_changed')
                sha,fp,final=picture(c['url'],True)
                allow();qual.owner(drive,c['google_drive_file_id']);tick('drive_gets');raw,_=drive.download_file(c['google_drive_file_id'],timeout=60);tick('drive_bytes',len(raw))
                need(0<len(raw)<=4*1024*1024,'owned_source_size')
                rawfp=a.fingerprints(raw)
                with Image.open(io.BytesIO(raw)) as im:need(im.format=='JPEG' and im.width*5==im.height*4 and im.width>=720,'owned_source_geometry');im.load()
                def center(b):
                    with Image.open(io.BytesIO(b)) as im:
                        w,h=im.size;buf=io.BytesIO();im.crop((int(w*.15),int(h*.2),int(w*.85),int(h*.8))).convert('RGB').save(buf,format='JPEG',quality=95);return a.fingerprints(buf.getvalue())
                need(a.strict(center(raw),center(final)) or a.candidate(a.scores(rawfp,fp)),'original_drive_and_final_visual_mismatch')
                c['sha256']=sha;c['source_sha256']=hsh(raw);source[c['url']]=fp
            picture(t['thumbnail_url'],True);need(len({c['sha256'] for c in clips})==len(clips),'duplicate_photo_bytes')
            mapping[t['id']]=(ordered,clips)
        # Reuse previous full account-visible proof and cover only the new interval.
        keys={k:v for k,v in a.SETTINGS.items() if k in ('FACEBOOK_GRAPH_API_VERSION','NYC_FACEBOOK_PAGE_ACCESS_TOKEN','NYC_FACEBOOK_PAGE_ID')}
        settings=batch('engagement_settings','airtable_record_id',keys.values(),'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active')
        config={k:settings[v]['value'] for k,v in keys.items() if settings[v]['name']==k and settings[v]['source']=='pipeline' and settings[v]['active']=='true'}
        need(set(config)==set(keys),'config_identity')
        own=config['NYC_FACEBOOK_PAGE_ID'];token=config['NYC_FACEBOOK_PAGE_ACCESS_TOKEN'];vers=config['FACEBOOK_GRAPH_API_VERSION']
        need(re.fullmatch(r'\d{6,30}',own) and re.fullmatch(r'v\d{1,2}\.\d',vers),'owner_configuration')
        root='https://graph.facebook.com/'+vers+'/'+own
        need(str(graph(root,token,{'fields':'id'}).get('id'))==own,'owner_mismatch')
        after=None;posts=[];complete=False
        for _ in range(2):
            p={'fields':'id,created_time,message,full_picture,attachments{media_type,media,subattachments{media_type,media}}','since':str(int(dt.datetime(2026,12,21,tzinfo=dt.timezone.utc).timestamp())),'limit':100}
            if after:p['after']=after
            d=graph(root+'/published_posts',token,p);need(isinstance(d.get('data'),list),'incomplete_delta')
            posts.extend(d['data']);pg=d.get('paging',{})
            if not pg.get('next'):complete=True;break
            cursor=pg.get('cursors',{}).get('after');need(cursor and cursor!=after,'incomplete_delta');after=cursor
        need(complete,'delta_pagination_incomplete')
        remote=set()
        for p in posts:
            need(str(p['id']).startswith(own+'_'),'wrong_page_post')
            need(not any(norm(t['output_caption']) and norm(t['output_caption'])==norm(p.get('message')) for t in SCOPE),'delta_caption_candidate')
            us,uncertain,_=a.attachments(p);need(not uncertain,'attachment_incomplete')
            remote.update(us)
        for u in sorted(remote):
            _,fp,_=picture(u,False);need(not any(a.candidate(a.scores(f,fp)) for f in source.values()),'delta_visual_candidate')
        delta={'since':'2026-12-21T00:00:00Z','posts':len(posts),'image_urls':len(remote),'complete':True,'candidate_count':0}
        at=dt.datetime.now(dt.timezone.utc).isoformat()
        plans={t['id']:patches(t,before[t['id']],*mapping[t['id']],at,delta) for t in SCOPE}
        # CAS original slides first while all outputs remain held. Old approval labels
        # and all fields preserved; only add catalog identity and durable source proof.
        for t in SCOPE:
            ordered,clips=mapping[t['id']]
            for s,c in zip(ordered,clips):
                f=copy.deepcopy(s['fields']);f['Google Drive File ID']=c['google_drive_file_id'];f['Asset_Family_Key']=c['media_asset_record_id'];f[KEY]={'at':at,'public_sha256':c['sha256'],'original_drive_link':s['fields']['Asset_4x5_File_URL'],'original_approval_preserved':True}
                ack=call('PATCH','carousel_slides',{'id':'eq.'+s['id'],'updated_at':'eq.'+s['updated_at'],'deleted_from_carousel':'eq.false','select':'id'},1,{'fields':f,'updated_at':at});need(ack==[{'id':s['id']}],'slide_cas_unconfirmed_no_replay')
        checked=batch('carousel_slides','id',[s['id'] for s in slides],'id,current_order,deleted_from_carousel,fields')
        for t in SCOPE:
            ordered,clips=mapping[t['id']]
            for s,c in zip(ordered,clips):
                f=checked[s['id']]['fields'];need(f['Google Drive File ID']==c['google_drive_file_id'] and f['Asset_Family_Key']==c['media_asset_record_id'] and f[KEY]['public_sha256']==c['sha256'] and all(f[k]==v for k,v in s['fields'].items()) and checked[s['id']]['deleted_from_carousel'] is False,'source_readback')
        for t in SCOPE:
            r=before[t['id']]
            ack=call('PATCH','platform_outputs',{'id':'eq.'+t['id'],'updated_at':'eq.'+r['updated_at'],'do_not_publish':'eq.true','auto_publish_enabled':'eq.false','output_status':'eq.In Production','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,plans[t['id']]);need(ack==[{'id':t['id']}],'output_cas_unconfirmed_no_replay')
        after=batch('platform_outputs','id',[t['id'] for t in SCOPE],'id,output_number,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,selected_assets,render_clip_list,proof:error_messages->'+KEY+',handoff:error_messages->'+HANDOFF)
        for t in SCOPE:
            x=after[t['id']];p=plans[t['id']]
            need(x['selected_assets']==p['selected_assets'] and x['render_clip_list']==p['render_clip_list'] and x['proof']==p['error_messages'][KEY] and x['handoff']==p['error_messages'][HANDOFF] and x['output_status']=='Ready for Review' and x['review_status']=='Review Sent' and x['publish_status']=='Not Ready' and x['do_not_publish'] is False and x['auto_publish_enabled'] is False and not any(x[k] for k in ('scheduled_post_date','studio_scheduled_at','published_at')),'output_readback')
        print('FB2_ORIGINAL_OUTCOME='+compact({'outputs':[9319,9909],'review_ready':2,'slides_preserved':12,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'video_renders':0,'historical_nonpublication_proved':False,'delta':delta,'db':m}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();test()
    if not a.self_test:main()
