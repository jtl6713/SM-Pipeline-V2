"""Fixed four previously held Instagram originals, no new images or provider writes.
Prove exact existing Drive sources and current visible delta before CAS review handoff.
All duplicate records survive as soft-archived original links. No approval/schedule.
"""
import argparse, copy, datetime as dt, hashlib, importlib.util, io, json, os, re, sys
from pathlib import Path
from urllib.parse import urlsplit
D=json.loads(Path(__file__).with_name('issue4630-ig4-original-scope.json').read_text(encoding='utf-8'))
T=D['targets']; IDS=[9352,9400,9765,9807]
KEY='SM_4630_IG_Original_Drive_Provenance_v1'
HAND='SM_4630_IG_AP1C_Original_Review_Handoff_v1'
PREF='SM_Scheduling_Approval_Preflight_v1'
PROJ='https://vkwvscgisqsbuwagdvtb.supabase.co'
PROFILE={'3d0d5221-9e53-4513-972c-67b70963a97d':('recT2rbKX3MF7cVFU',''),'63c2e81b-0cd1-423d-a033-11366e69bdee':('recgtK8Z7eNADNtVy','NYC_'),'65e9071a-d2fd-4898-88a4-111bf8a3bfb5':('recpNlNn6U6eq0M9r','MIAMI_')}
SETTINGS={'META_GRAPH_API_VERSION':'recUsExLNk9dinsg2','META_GRAPH_API_ACCESS_TOKEN':'recn6pXDsLNaazQvp','INSTAGRAM_BUSINESS_ACCOUNT_ID':'recmjseiCeT9DHqNI','NYC_META_GRAPH_API_ACCESS_TOKEN':'recqXts7S5UqeHo8R','NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recDlfIDfRbpNjh2h','MIAMI_META_GRAPH_API_ACCESS_TOKEN':'recYzVIQ4nYA46HzV','MIAMI_INSTAGRAM_BUSINESS_ACCOUNT_ID':'reckEjqg7uyTnPpeC'}
CAP={'calls':36,'rows':110,'bytes':512*1024,'drive_gets':14,'drive_bytes':64*1024*1024,'source_gets':18,'provider_gets':100,'image_bytes':96*1024*1024,'graph_gets':9}
HIST=re.compile('publish|provider|approval|container|lock|remote|photo_id|hold|repair|recovery',re.I)
STALE={'Auto_Publish_Enabled','Last_Publish_Attempt_At','Publish_Locked_At','Publish_Started_At','Publish_Attempt_Count','Studio_Publish_Dispatch_At','Studio_Publish_Dispatch_Note','Studio_Publish_Dispatch_Count','IG_Carousel_Status','IG_Carousel_Error_Stage','IG_Carousel_Error_Message','IG_Carousel_Retry_Count','IG_Carousel_Parent_Status','IG_Carousel_Last_Completed_Stage','IG_Carousel_Next_Retry_At','IG_Carousel_Child_Count','IG_Carousel_Children_Ready_Count','Studio_Overdue_Provider_Lane_V2_20261120'}
EMPTY=('publish_asset_url','final_file_url','production_approved_at','test_run_id','youtube_scheduled_publish_at')
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def instant(x):return dt.datetime.fromisoformat(str(x).replace('Z','+00:00'))
def clean(v):return v in (None,False,0,'','0','false','null','{}','[]',{},[])
def sha(b):return hashlib.sha256(b).hexdigest()
def norm(s):return ' '.join(str(s or '').casefold().split())
def output_exact(t,r):
    mismatch=[k for k,v in t.items() if k not in ('historical','slides','selected_missing','manifest_missing') and not (instant(r[k])==instant(v) if k=='updated_at' else r[k]==v)]
    need(not mismatch,'output_revision_or_state:'+','.join(mismatch))
    need(r['platform']=='Instagram' and r['selected_assets'] is None and r['render_clip_list'] is None and all(clean(r[k]) for k in EMPTY),'manifest_or_schedule_or_remote_drift')
    b=r['error_messages'];need({k:v for k,v in b.items() if HIST.search(k)}==t['historical'] and not any(b.get(k) for k in (KEY,HAND,PREF)),'original_history_changed')
    p=b['Studio_Overdue_Preflight_Repair_20261120'];err=p['prior_ig_carousel_error_message']
    need(p['no_saved_creation_identity_found'] is True and p['stage']=='AP1C Instagram Carousel child preparation' and p['publish_retry_authorized'] is False and b['Studio_Publish_Dispatch_Count']==2,'original_stage_receipt')
    if t['output_number'] in (9352,9765):
        need('not creating an incomplete carousel' in err and clean(b.get('Publish_Attempt_Count')),'precreation_duplicate_rows')
    else:
        need(err=='AP1C child creation failed for slide 1. HTTP 400: (#100) The parameter image_url is required' and b['Publish_Attempt_Count']==1 and b['Studio_Recovery_IG_Source_Gallery_Verified_20261121']['graph_child_create_authorized'] is False,'first_child_rejected_receipt')
    # No parent/media identity, ambiguous children, or completed provider stage.
    for k,v in b.items():
        if (HIST.search(k) or 'ig_carousel' in k.lower()) and k not in t['historical'] and k not in STALE:need(clean(v),'unexpected_remote_or_provider_field')
    need(clean(b.get('IG_Carousel_Parent_Status')) or b['IG_Carousel_Parent_Status']=='Not Created','parent_state')
    need(clean(b.get('IG_Carousel_Last_Completed_Stage')) or b['IG_Carousel_Last_Completed_Stage'] in ('None','AP0C Asset Preparation','AP0C'),'completed_provider_stage')
    need(clean(b.get('IG_Carousel_Error_Message')) or b['IG_Carousel_Error_Message']==err,'error_receipt_mismatch')
    need(clean(b.get('IG_Carousel_Error_Stage')) or b['IG_Carousel_Error_Stage'] in ('AP1C Instagram Carousel child preparation','AP1C Child Creation','AP1C','AP1C Prepare Carousel Children'),'unexpected_error_stage')
    need(clean(b.get('IG_Carousel_Children_Ready_Count')) and clean(b.get('IG_Carousel_Next_Retry_At')),'child_ready_or_active_retry')
    need(not any(not clean(v) for k,v in b.items() if re.search(r'parent.container.id|published.media.id|platform.post.id|platform.media.id|remote.id|ambiguous.child',k,re.I)),'saved_provider_identity')
def source_records(t,rows,assets):
    byid={s['id']:s for s in rows};need(set(byid)=={s['id'] for s in t['slides']},'active_slide_identity')
    groups={}
    for old in t['slides']:
        s=byid[old['id']];f=s['fields'];need(s['airtable_record_id']==old['airtable_record_id'] and instant(s['updated_at'])==instant(old['updated_at']) and s['current_order']==old['current_order'] and not s['deleted_from_carousel'] and not s['ig_child_container_id'],'slide_revision')
        expect={'PO_Output_ID':old['output_numbers'],'Platform Output':old['output_link'],'Final Image URL':old['final_url'],'Asset_4x5_Public_URL':old['public_url'],'Asset_4x5_Public_Status':old['public_status'],'Asset_4x5_File_URL':old['drive_url'],'Review Status':old['review'],'Shared_Asset_Approved':old['shared'],'Is Cover':old['cover']}
        need(all(f.get(k)==v for k,v in expect.items()) and str(f['Slide Number'])==old['slide_number'] and f['Review Status']=='Final Approved' and f['Shared_Asset_Approved'] is True and f['Asset_4x5_Public_Status']=='Ready' and f['Final Image URL']==f['Asset_4x5_Public_URL'] and not any(f.get(k) for k in ('Google Drive File ID','Asset_Family_Key',KEY)),'original_slide_drift')
        need(not any(not clean(v) for k,v in f.items() if re.search(r'child.container.id|fb.photo.id|published.media.id|platform.post.id|platform.media.id|remote.id',k,re.I)),'saved_slide_provider')
        a=assets[old['drive_id']];need(a['airtable_record_id']==old['asset_record'] and a['asset_name']==old['asset_name'] and a['google_drive_file_id']==old['drive_id'] and a['active'] is True and a['do_not_use'] is False and a['asset_status']=='Available' and a['media_class']=='Image' and a['rights']=='Owned' and a['profile']==PROFILE[t['content_profile_id']][0],'original_owned_asset_drift')
        groups.setdefault(s['current_order'],[]).append((s,old))
    n=t['selected_clip_count'];need(sorted(groups)==list(range(1,n+1)) and all(len({o['drive_id'] for _,o in rs})==1 for rs in groups.values()) and len({rs[0][1]['drive_id'] for rs in groups.values()})==n,'ambiguous_original_source_order')
    return groups
def choose(groups,pictures,raw_matches):
    # Exactly one visual SHA per original Drive identity, no photograph reused.
    choices=[]
    for i,rs in sorted(groups.items()):
        d=rs[0][1]['drive_id'];matches=raw_matches[d]
        need(len({pictures[u]['sha'] for u in matches})==1,'source_visual_match_not_unique')
        u=sorted(matches,key=lambda x:(not any(o['final_url']==x for _,o in rs),x))[0]
        keeper=sorted(rs,key=lambda x:(x[1]['final_url']!=u,x[0]['id']))[0]
        choices.append((i,keeper,rs,u))
    need(len({pictures[u]['sha'] for _,_,_,u in choices})==len(choices),'duplicate_final_bytes')
    return choices
def plans(t,r,choices,pictures,raw_hashes,at,delta):
    clips=[];patches={};archived=[]
    for i,(s,o),rs,u in choices:
        d=o['drive_id'];c={'order':i,'is_cover':i==1,'url':u,'aspect_ratio':'4:5','source':'legacy_approved_slide_reconstruction','google_drive_file_id':d,'googleDriveFileId':d,'media_asset_record_id':o['asset_record'],'mediaAssetRecordId':o['asset_record'],'asset_name':o['asset_name'],'sha256':pictures[u]['sha'],'source_sha256':raw_hashes[d],'motionStyle':'none'};clips.append(c)
        for row,old in rs:
            f=copy.deepcopy(row['fields']);orig={k:{'present':k in f,'value':f.get(k)} for k in ['Final Image URL','Current Image URL','Asset_4x5_Public_URL','Google Drive File ID','Asset_Family_Key']}
            keep=row['id']==s['id']
            f[KEY]={'at':at,'original_order':i,'original_source_fields':orig,'original_drive_link':old['drive_url'],'original_approval_preserved':True,'archive_duplicate_link':not keep,'retained_slide_id':s['id'],'source_sha256':raw_hashes[d],'public_sha256':pictures[u]['sha'],'proof_run':D['proof_run'],'publishing_authorized':False}
            if keep:f.update({'Final Image URL':u,'Current Image URL':u,'Asset_4x5_Public_URL':u,'Google Drive File ID':d,'Asset_Family_Key':o['asset_record']})
            else:archived.append(row['id'])
            patches[row['id']]={'fields':f,'deleted_from_carousel':not keep,'updated_at':at}
    b=copy.deepcopy(r['error_messages']);old={k:b.pop(k) for k in STALE if k in b}
    b[KEY]={'at':at,'original_slide_ids':[s['id'] for s in t['slides']],'archived_duplicate_links':archived,'source_packages':clips,'original_drive_order_preserved':True,'owned_source_and_public_bytes_verified':True,'original_approved_labels_preserved':True,'publishing_authorized':False,'fresh_authenticated_approval_required':True}
    b[HAND]={'at':at,'original_local_history':old,'original_typed_ig_status':r['ig_carousel_status'],'original_child_count':r['ig_carousel_child_count'],'original_children_ready_count':r['ig_carousel_children_ready_count'],'prior_preflight':t['historical']['Studio_Overdue_Preflight_Repair_20261120'],'owner_history_run':D['proof_run'],'complete_current_owner_visible_no_candidates':True,'delta':delta,'historical_nonpublication_proved':False,'fresh_authenticated_approval_required':True,'publishing_authorized':False,'retry_authorized':False,'provider_writes':0,'approval_writes':0,'schedule_writes':0}
    b[PREF]={'version':1,'status':'verified','checked_at':at,'signature':compact([t['airtable_record_id'],'Instagram','Carousel','Native Photo Route',None,clips[0]['url'],t['thumbnail_url'],len(clips),t['output_caption']]),'evidence':'public_media_full_bytes_and_geometry_verified','native_source_count':len(clips),'scope':'technical_media_only','requires_human_approval':True,'scheduling_authorized':False,'publishing_authorized':False}
    p={'selected_assets':{'authority':'legacy_approved_slide_reconstruction','selected_clips':clips,'aspect_ratio':'4:5','target_total_frames':len(clips)},'render_clip_list':clips,'image_output_selected':True,'asset_aspect_family':'4:5','image_count':len(clips),'studio_preview_url':clips[0]['url'],'ig_carousel_status':None,'ig_carousel_next_retry_at':None,'ig_carousel_child_count':len(clips),'ig_carousel_children_ready_count':0,'output_status':'Ready for Review','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'publish_retry_eligible':False,'publish_hold_release_actor':'pipeline-exact-current-visibility-recovery-4630','publish_hold_release_note':'Existing original approved Drive images and exact visible owner media reconciliation; historical nonpublication not proved. Fresh authenticated Factory review required.','error_messages':b,'updated_at':at}
    return patches,p
def profile_scope(ready,prof):
    return [n for n,(t,r,c) in ready.items() if t['content_profile_id']==prof]
def selftest():
    need([x['output_number'] for x in T]==IDS and sum(len(x['slides']) for x in T)==22 and sum(x['selected_clip_count'] for x in T)==14,'fixed_scope')
    need({p['n'] for p in D['proof']}==set(IDS) and all(p['matches_total']==0 and p['all_owner_visible_complete'] and p['source_rows_verified']==p['active_slides'] for p in D['proof']),'exact_prior_proof')
    for t in T:
        groups={}
        for o in t['slides']:groups.setdefault(o['current_order'],[]).append(({'id':o['id'],'fields':{'source':'original'}},o))
        pic={f'u{i}':{'sha':str(i)} for i in groups};match={rs[0][1]['drive_id']:[f'u{i}'] for i,rs in groups.items()}
        a=choose(groups,pic,match);p,o=plans(t,{'error_messages':t['historical'],'ig_carousel_status':t['ig_carousel_status'],'ig_carousel_child_count':None,'ig_carousel_children_ready_count':None},a,pic,{k:'hash' for k in match},'2026-12-22T17:20:00Z',{})
        need(len(p)==len(t['slides']) and sum(not v['deleted_from_carousel'] for v in p.values())==t['selected_clip_count'] and o['auto_publish_enabled'] is False and o['review_status']=='Review Sent' and not any(k in o for k in ('scheduled_post_date','studio_scheduled_at','published_at','platform_post_url')),'fresh_review_fixture')
        bad=copy.deepcopy(match);bad[next(iter(bad))]=[]
        try:choose(groups,pic,bad)
        except RuntimeError:pass
        else:raise RuntimeError('missing_source_fixture')
    # Multiple profiles must retain stable preflight tuples while delta evidence is collected.
    ready={t['output_number']:(t,{},[]) for t in T};delta_by_n={}
    for prof in PROFILE:
        for n in profile_scope(ready,prof):delta_by_n[n]={'complete':True}
    need(set(delta_by_n)==set(IDS) and all(len(x)==3 for x in ready.values()),'multi_profile_delta_fixture')
    print('IG4_ORIGINAL_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as gov
    from integrations.google_drive import GoogleDriveClient
    def module(name,file):
        spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
    a=module('hashing','issue4630-album13-exact-reconciliation.py');qual=module('qualification','issue3096-historical-qualify.py')
    # Rely on the fresh bounded complete proof only in this same recovery window.
    need(dt.datetime.now(dt.timezone.utc)-instant(D['proof_at'])<dt.timedelta(minutes=30),'audit_expired')
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJ,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key};m={k:0 for k in CAP}
    def tick(k,n=1):m[k]+=n;need(m[k]<=CAP[k],'budget_'+k)
    def guard():need(gov.enabled() and not gov.recovery_read_only_active() and not gov.circuit_open(),'governor_unavailable')
    def call(method,table,params,n,patch=None):
        guard();tick('calls')
        with requests.request(method,PROJ+'/rest/v1/'+table,headers={**headers,**({'Prefer':'return=representation'} if patch else {})},params=params,json=patch,timeout=25,allow_redirects=False) as r:
            need(r.ok,'read_or_mutation_unconfirmed_no_replay');tick('bytes',len(r.content));v=r.json();need(isinstance(v,list) and len(v)==n,'exact_cardinality_no_replay');tick('rows',len(v));return v
    def batch(table,k,ids,fields):
        ids=sorted(set(ids));return {x[k]:x for x in call('GET',table,{k:'in.('+','.join(ids)+')','select':fields,'limit':len(ids)+1},len(ids))}
    def center(b):
        with Image.open(io.BytesIO(b)) as im:
            w,h=im.size;b2=io.BytesIO();im.crop((int(w*.15),int(h*.2),int(w*.85),int(h*.8))).convert('RGB').save(b2,format='JPEG',quality=95);return a.fingerprints(b2.getvalue())
    def picture(u,source=True):
        guard();v=urlsplit(u);igcdn=(not source and v.scheme=='https' and not v.username and not v.password and not v.port and (v.hostname or '').endswith('.cdninstagram.com'));need(a.allowed_url(u,source) or igcdn or (source and re.fullmatch(r'https://media\.chicagoshining\.com/studio/previews/thumbnails/rec[A-Za-z0-9]{14}/cover-4x5\.png',u)),'media_host')
        tick('source_gets' if source else 'provider_gets')
        with requests.get(u,stream=True,timeout=(10,18),allow_redirects=False) as r:
            need(r.status_code==200,'media_unavailable');b=bytearray()
            for c in r.iter_content(65536):
                tick('image_bytes',len(c));b.extend(c);need(len(b)<=4*1024*1024,'media_size')
        b=bytes(b)
        with Image.open(io.BytesIO(b)) as im:
            need(im.width*im.height<=24000000 and (not source or (im.width*5==im.height*4 and im.width>=720)),'media_geometry');im.load()
        return {'sha':sha(b),'fp':a.fingerprints(b),'center':center(b)}
    def graph(root,token,fields):
        guard();tick('graph_gets')
        with requests.get(root,headers={'Authorization':'Bearer '+token},params=fields,timeout=25,allow_redirects=False) as r:need(r.ok and len(r.content)<=4*1024*1024,'provider_history_unavailable');return r.json()
    health=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(health.get('ok') is True and health.get('studio_write_source')==health.get('studio_runner_output_read_source')=='supabase','canonical_runner')
    guard()
    with gov.resource_slot('recovery_media_stage',key='issue4630-ig4-original-review',limit=1,wait_seconds=0):
        fields=','.join([k for k in T[0] if k not in ('historical','slides','selected_missing','manifest_missing')]+['platform','selected_assets','render_clip_list','error_messages',*EMPTY])
        before=batch('platform_outputs','id',[t['id'] for t in T],fields)
        rows=call('GET','carousel_slides',{'deleted_from_carousel':'eq.false','or':'('+','.join('fields->PO_Output_ID.cs.['+str(n)+']' for n in IDS)+')','select':'id,airtable_record_id,current_order,updated_at,deleted_from_carousel,ig_child_container_id,fields','limit':23},22)
        drives=sorted({s['drive_id'] for t in T for s in t['slides']});need(len(drives)==14,'fixed_original_drive_scope')
        assets=batch('media_assets','google_drive_file_id',drives,'airtable_record_id,asset_name,google_drive_file_id,active,do_not_use,asset_status,media_class,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id')
        settings=batch('engagement_settings','airtable_record_id',SETTINGS.values(),'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active')
        cfg={k:settings[v]['value'] for k,v in SETTINGS.items() if settings[v]['name']==k and settings[v]['source']=='pipeline' and settings[v]['active']=='true'}
        need(set(cfg)==set(SETTINGS) and re.fullmatch(r'v\d{1,2}\.\d',cfg['META_GRAPH_API_VERSION']),'owner_configuration')
        drive=GoogleDriveClient();ready={};blocked={};pictures={};rawhash={}
        for t in T:
            try:
                r=before[t['id']];output_exact(t,r);groups=source_records(t,[s for s in rows if s['fields'].get('PO_Output_ID')==[t['output_number']]],assets)
                urls=sorted({s['final_url'] for s in t['slides']})
                for u in urls:
                    if u not in pictures:pictures[u]=picture(u)
                # Match all existing final URLs to the declared original Drive order.
                matches={}
                for i,rs in groups.items():
                    d=rs[0][1]['drive_id'];guard();qual.owner(drive,d);tick('drive_gets');raw,_=drive.download_file(d,timeout=60);tick('drive_bytes',len(raw));need(0<len(raw)<=4*1024*1024,'owned_raw_size')
                    with Image.open(io.BytesIO(raw)) as im:need(im.format=='JPEG' and im.width*5==im.height*4 and im.width>=720,'owned_raw_geometry');im.load()
                    rawhash[d]=sha(raw);cf=center(raw);fp=a.fingerprints(raw)
                    matches[d]=[u for u in urls if a.strict(cf,pictures[u]['center']) or a.candidate(a.scores(fp,pictures[u]['fp']))]
                picked=choose(groups,pictures,matches)
                need(picked[0][3]==t['studio_preview_url'],'cover_source_mismatch')
                picture(t['thumbnail_url'])
                ready[t['output_number']]=(t,r,picked)
            except RuntimeError as e:
                # Never continue after service errors/budget/governor uncertainty.
                reason=str(e)
                if reason.startswith(('governor','budget','read_or_mutation','exact_cardinality')):raise
                blocked[t['output_number']]=reason
        # Current-visible delta since the prior complete account proof, no provider write.
        delta_by_n={}
        for prof,(_,prefix) in PROFILE.items():
            cohort=profile_scope(ready,prof)
            if not cohort:continue
            own=cfg[prefix+'INSTAGRAM_BUSINESS_ACCOUNT_ID'];tok=cfg[prefix+'META_GRAPH_API_ACCESS_TOKEN'];need(re.fullmatch(r'\d{6,30}',own),'owner_id')
            root='https://graph.facebook.com/'+cfg['META_GRAPH_API_VERSION']+'/'+own;need(str(graph(root,tok,{'fields':'id'}).get('id'))==own,'owner_mismatch')
            posts=[];after=None;complete=False
            for _ in range(2):
                params={'fields':'id,caption,media_type,timestamp,media_url,children.limit(20){id,media_type,media_url}','limit':50}
                if after:params['after']=after
                d=graph(root+'/media',tok,params);need(isinstance(d.get('data'),list),'delta_shape')
                old=False
                for item in d['data']:
                    if instant(item['timestamp'])<instant(D['delta_since']):old=True
                    else:posts.append(item)
                pg=d.get('paging',{})
                if not pg.get('next') or old:complete=True;break
                after=pg.get('cursors',{}).get('after');need(after,'delta_page_cursor')
            need(complete,'delta_incomplete')
            remote=[]
            for post in posts:
                for n in cohort:
                    if norm(post.get('caption')) and norm(post.get('caption'))==norm(ready[n][0]['output_caption']):blocked[n]='new_caption_candidate'
                typ=post.get('media_type')
                if typ=='IMAGE':remote.append(post['media_url'])
                elif typ=='CAROUSEL_ALBUM':
                    ch=post.get('children',{});need(not ch.get('paging',{}).get('next') and isinstance(ch.get('data'),list) and 2<=len(ch['data'])<=20,'delta_album_incomplete')
                    for i in ch['data']:
                        need(i['media_type'] in ('IMAGE','VIDEO'),'delta_child_type')
                        if i['media_type']=='IMAGE':remote.append(i['media_url'])
                else:need(typ=='VIDEO','delta_media_type')
            for u in sorted(set(remote)):
                fr=picture(u,False)['fp']
                for n in cohort:
                    if any(a.candidate(a.scores(pictures[u2]['fp'],fr)) for _,_,_,u2 in ready[n][2]):blocked[n]='new_visual_candidate'
            for n in cohort:
                if n not in blocked:
                    delta_by_n[n]={'since':D['delta_since'],'posts':len(posts),'images':len(set(remote)),'complete':True,'candidate_count':0}
        at=dt.datetime.now(dt.timezone.utc).isoformat();outcomes=[];maps={}
        for n,x in ready.items():
            if n in blocked:continue
            t,r,c=x;maps[n]=(t,r,*plans(t,r,c,pictures,rawhash,at,delta_by_n[n]))
        # All image/rights/provider proof complete before any write. CAS all
        # slide rows while outputs are held; independent readback, then handoff.
        for n,(t,r,patch,p) in maps.items():
            byid={s['id']:s for s in t['slides']}
            for sid,body in patch.items():
                ack=call('PATCH','carousel_slides',{'id':'eq.'+sid,'updated_at':'eq.'+byid[sid]['updated_at'],'deleted_from_carousel':'eq.false','select':'id'},1,body);need(ack==[{'id':sid}],'slide_cas_unconfirmed_no_replay')
        if maps:
            allpatch={sid:v for _,_,patch,_ in maps.values() for sid,v in patch.items()}
            checked=batch('carousel_slides','id',allpatch,'id,current_order,deleted_from_carousel,fields')
            for sid,x in allpatch.items():need(checked[sid]['fields']==x['fields'] and checked[sid]['deleted_from_carousel']==x['deleted_from_carousel'],'slide_readback_no_replay')
            for n,(t,r,patch,p) in maps.items():
                ack=call('PATCH','platform_outputs',{'id':'eq.'+t['id'],'updated_at':'eq.'+r['updated_at'],'do_not_publish':'eq.true','auto_publish_enabled':'eq.false','output_status':'eq.In Production','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,p);need(ack==[{'id':t['id']}],'output_cas_unconfirmed_no_replay')
            checked=batch('platform_outputs','id',[t['id'] for t,_,_,_ in maps.values()],'id,output_number,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,selected_assets,render_clip_list,ig_carousel_status,proof:error_messages->'+KEY+',handoff:error_messages->'+HAND)
            for n,(t,r,patch,p) in maps.items():
                x=checked[t['id']];need(x['selected_assets']==p['selected_assets'] and x['render_clip_list']==p['render_clip_list'] and x['proof']==p['error_messages'][KEY] and x['handoff']==p['error_messages'][HAND] and x['output_status']=='Ready for Review' and x['review_status']=='Review Sent' and x['publish_status']=='Not Ready' and x['do_not_publish'] is False and x['auto_publish_enabled'] is False and not any(x[k] for k in ('scheduled_post_date','studio_scheduled_at','published_at','ig_carousel_status')),'output_readback_no_replay')
                outcomes.append({'n':n,'retained':t['selected_clip_count'],'archived':sum(v['deleted_from_carousel'] for v in patch.values())})
        print('IG4_ORIGINAL_OUTCOME='+compact({'scope':IDS,'review_ready':outcomes,'blocked':blocked,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'video_renders':0,'historical_nonpublication_proved':False,'db':m}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');z=p.parse_args();selftest()
    if not z.self_test:main()
