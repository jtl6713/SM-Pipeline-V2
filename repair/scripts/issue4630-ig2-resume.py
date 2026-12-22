"""#4630 exact two incomplete NYC galleries; existing approved originals only.
Museum: owner requested FOUR, AI grid counted as fifth. Subway: restore inactive original links,
but retain explicit #2340 provider ambiguity hold, never authorize a replay.
No media writes, renders, approval, or scheduling; bounded protected operation.
"""
import argparse,copy,datetime as dt,hashlib,importlib.util,io,json,os,re,sys,threading
from pathlib import Path
from urllib.parse import urlsplit
from concurrent.futures import ThreadPoolExecutor
D=json.loads(Path(__file__).with_name('issue4630-ig2-resume-scope.json').read_text(encoding='utf-8'))
O={x['output_number']:x for x in D['outputs']};S={n:sorted([s for s in D['slides'] if s['output_numbers']==[n]],key=lambda s:s['current_order']) for n in O}
IDS=[9275,9318];PROFILE='63c2e81b-0cd1-423d-a033-11366e69bdee';PROJ='https://vkwvscgisqsbuwagdvtb.supabase.co'
SETTINGS={'META_GRAPH_API_VERSION':'recUsExLNk9dinsg2','NYC_META_GRAPH_API_ACCESS_TOKEN':'recqXts7S5UqeHo8R','NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID':'recDlfIDfRbpNjh2h'}
NATIVE='SM_Studio_Native_Gallery_2873'
KEY='SM_4630_IG_Incomplete_Original_Source_Repair_v1'
HAND='SM_4630_IG_AP1C_Original_Review_Handoff_v1'
PREF='SM_Scheduling_Approval_Preflight_v1'
HOLD='P1_2340_Ambiguous_Child_Retry_Hold'
STALE={'Auto_Publish_Enabled','Last_Publish_Attempt_At','Publish_Locked_At','Publish_Started_At','Publish_Attempt_Count','Studio_Publish_Dispatch_At','Studio_Publish_Dispatch_Note','Studio_Publish_Dispatch_Count','IG_Carousel_Status','IG_Carousel_Error_Stage','IG_Carousel_Error_Message','IG_Carousel_Retry_Count','IG_Carousel_Parent_Status','IG_Carousel_Last_Completed_Stage','IG_Carousel_Next_Retry_At','IG_Carousel_Child_Count','IG_Carousel_Children_Ready_Count','Studio_Overdue_Provider_Lane_V2_20261120','IG_Carousel_All_Children_Ready'}
CAP={'calls':14,'rows':59,'bytes':512*1024,'drive_gets':4,'drive_bytes':32*1024*1024,'source_gets':4,'graph_gets':6,'provider_gets':650,'image_bytes':512*1024*1024}
def need(x,m):
    if not x:raise RuntimeError(m)
def instant(s):return dt.datetime.fromisoformat(str(s).replace('Z','+00:00'))
def compact(o):return json.dumps(o,ensure_ascii=False,separators=(',',':'))
def sha(b):return hashlib.sha256(b).hexdigest()
def norm(s):return ' '.join(str(s or '').casefold().split())
def did(s):
    m=re.fullmatch(r'https://drive\.google\.com/file/d/([A-Za-z0-9_-]{20,})/view\?usp=drivesdk',s['drive_url']);need(m,'original_drive_uri');return m.group(1)
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(path));a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a);return a
def exact(n,r):
    e=O[n]
    for k,v in e.items():
        if k in ('selected_missing','manifest_missing','error_messages') or (n in (9276,9319) and k=='updated_at'):continue
        if n in (9276,9319) and k not in ('id','output_number','airtable_record_id','content_item_id','content_profile_id','output_title','platform','platform_output_type','review_status','image_count'):continue
        need(instant(r[k])==instant(v) if k=='updated_at' else r[k]==v,'output_revision_or_state:'+str(n)+':'+k)
    if n not in IDS:
        need(r['review_status']=='Approved' and r['output_status'] in ('Published','Approved for Publishing'),'sibling_approval_drift');return
    need(r['do_not_publish'] is True and r['auto_publish_enabled'] is False and r['publish_retry_eligible'] is False,'unsafe_target')
    need(r['error_messages']==e['error_messages'] and KEY not in r['error_messages'] and HAND not in r['error_messages'] and PREF not in r['error_messages'],'immutable_history_or_replay')
    need((r['selected_assets'] is None)==e['selected_missing'] and (r['render_clip_list'] is None)==e['manifest_missing'],'manifest_state')
    if n==9275:
        b=r['error_messages'];p=b['Studio_Overdue_Preflight_Repair_20261120']
        need(r['selected_assets']==D['museum_manifest']['selected_assets'] and r['render_clip_list']==D['museum_manifest']['render_clip_list'],'original_owner_manifest_changed')
        need(b['Requested_Carousel_Slide_Count_Mode']=='Exact' and b['Requested_Carousel_Slide_Count_Exact']==4 and p['no_saved_creation_identity_found'] is True and 'not creating an incomplete carousel' in p['prior_ig_carousel_error_message'] and HOLD not in b,'museum_precreation_count_mismatch')
    else:
        need(r['error_messages'][HOLD]['disposition']=='hold_until_exact_provider_reconciliation' and r['error_messages']['Publish_Error_Stage']=='AP1C_MISSING_CHILD_RECEIPTS_REQUIRES_RECONCILIATION','subway_hold_changed')
def project_slide(row):
    f=row['fields']
    return dict(id=row['id'],airtable_record_id=row['airtable_record_id'],current_order=row['current_order'],updated_at=row['updated_at'],deleted_from_carousel=row['deleted_from_carousel'],ig_child_container_id=row['ig_child_container_id'],output_numbers=f.get('PO_Output_ID'),output_link=f.get('Platform Output'),slide_number=str(f.get('Slide Number')),final_url=f.get('Final Image URL'),current_url=f.get('Current Image URL'),public_url=f.get('Asset_4x5_Public_URL'),public_status=f.get('Asset_4x5_Public_Status'),drive_url=f.get('Asset_4x5_File_URL'),review=f.get('Review Status'),shared=f.get('Shared_Asset_Approved'),cover=f.get('Is Cover'),existing_drive=f.get('Google Drive File ID'),existing_family=f.get('Asset_Family_Key'))
def slides_exact(rows):
    byid={s['id']:s for s in rows};need(set(byid)=={s['id'] for s in D['slides']},'slide_exact_membership')
    for e in D['slides']:
        s=byid[e['id']];p=project_slide(s)
        need(all(instant(p[k])==instant(v) if k=='updated_at' else p[k]==v for k,v in e.items()),'slide_revision_or_source_changed')
        need(p['review']=='Final Approved' and p['shared'] is True and p['public_status']=='Ready' and p['final_url']==p['public_url'] and not p['ig_child_container_id'] and KEY not in s['fields'],'slide_approval_or_identity')
        need(not any(v not in (None,False,0,'','0','false','null',{},[]) for k,v in s['fields'].items() if re.search(r'child.container.id|published.media.id|platform.post.id|platform.media.id|remote.id',k,re.I)),'saved_provider_identity')
    for n in IDS:
        need([s['current_order'] for s in S[n]]==[1,2,3,4] and [did(s) for s in S[n]]==[did(s) for s in S[n+1]],'exact_sibling_original_order')
        need([s['airtable_record_id'] for s in S[n]]==O[n]['error_messages']['Carousel Slides'],'historic_original_slide_membership')
    need([s['current_order'] for s in S[9318] if s['deleted_from_carousel']]==[3,4] and not any(s['deleted_from_carousel'] for s in S[9275]),'archive_scope')
    return byid
def resume_slides(rows):
    byid={s['id']:s for s in rows};need(set(byid)=={s['id'] for s in D['slides']},'slide_exact_membership')
    prior={s['id']:s for s in D['partial']}
    for e in D['slides']:
        row=byid[e['id']];p=project_slide(row);n=e['output_numbers'][0]
        if n not in IDS:
            need(all(instant(p[k])==instant(v) if k=='updated_at' else p[k]==v for k,v in e.items()),'sibling_slide_changed');continue
        q=prior[e['id']];f=row['fields'];saved=q['proof']
        need(instant(p['updated_at'])==instant(q['updated_at']) and not p['deleted_from_carousel'] and f[KEY]==saved and NATIVE not in f,'resume_receipt_changed')
        need(saved['original_drive_link']==e['drive_url'] and saved['original_order']==e['current_order'] and saved['prior_deleted_from_carousel']==e['deleted_from_carousel'] and saved['existing_source_only'] is True and saved['publishing_authorized'] is False,'source_receipt')
        need(p['final_url']==p['current_url']==p['public_url']==q['final_url'] and p['existing_drive']==q['drive_id']==did(e) and p['existing_family'] and p['review']=='Final Approved' and p['shared'] is True and p['public_status']=='Ready' and not p['ig_child_container_id'],'exact_completed_slide_readback')
        for k in ('id','airtable_record_id','current_order','output_numbers','output_link','slide_number','drive_url','cover','review','shared','public_status'):
            need(p[k]==e[k],'resume_original_membership')
        need(not any(v not in (None,False,0,'','0','false','null',{},[]) for k,v in f.items() if re.search(r'child.container.id|published.media.id|platform.post.id|platform.media.id|remote.id',k,re.I)),'saved_provider_identity')
    return byid
def native_resume(n,byid,patches,body,at):
    if n==9318:return {},body
    clips=body['selected_assets']['selected_clips'];rid=body['selected_assets']['production_request_record_id'];digest=sha(compact([[c["order"],c["media_asset_record_id"],c["google_drive_file_id"],c["url"],c["sha256"]] for c in clips]).encode())
    marker={"complete":True,"request_id":rid,"package_sha256":digest,"prepared_at":at,"slide_count":4,"human_approval_required":True,"provider_writes":0,"skipped_exact_duplicate_sources":[]}
    body["selected_assets"][NATIVE]=marker;body["error_messages"][NATIVE]=marker;body["selected_assets"]["target_total_frames"]=4;body["selected_assets"]["render_prep"]["render_total_frames"]=4
    body["thumbnail_url"]=clips[0]["url"]
    body["error_messages"][KEY]["native_repair_package_sha256"]=digest
    if PREF in body["error_messages"]:body["error_messages"][PREF]["signature"]=compact([O[n]["airtable_record_id"],O[n]["platform"],O[n]["studio_output_type"],"Native Photo Route",O[n]["final_file_url"],clips[0]["url"],clips[0]["url"],4,O[n]["output_caption"]])
    newpatch={}
    for e,c in zip(S[n],clips):
        f=copy.deepcopy(byid[e["id"]]["fields"])
        f[NATIVE]={"request_id":rid,"package_sha256":digest,"sha256":c["sha256"],"owned_media_verified":True,"human_approval_required":True}
        f["Is Cover"]=c["order"]==1
        newpatch[e["id"]]={"fields":f,"updated_at":at}
    return newpatch,body
def manifest_orig():
    old=D['museum_manifest']['selected_assets'];clips=old['selected_clips'];render=D['museum_manifest']['render_clip_list']
    need(old['authority']=='studio_owner_uploaded_exact_source' and len(clips)==len(render)==5 and clips[0]['source']=='studio_ai_grid_cover' and clips[0].get('google_drive_file_id') is None,'owner_grid_count')
    need([c['order'] for c in clips]==[0,1,2,3,4] and [c['google_drive_file_id'] for c in clips[1:]]==[did(s) for s in S[9275]],'owner_original_four_order')
    need([c['google_drive_file_id'] for c in render[1:]]==[did(s) for s in S[9275]],'owner_render_order')
    return old,clips[1:],render[1:]
def safeurl(u,source):
    p=urlsplit(u or '');h=p.hostname or ''
    if p.scheme!='https' or p.username or p.password or p.port:return False
    if source:return h=='media.chicagoshining.com' and bool(re.fullmatch(r'/studio/previews/(?:lettered|watermarked)/rec[A-Za-z0-9]{14}/[0-9]+\.jpg|/studio/previews/thumbnails/rec[A-Za-z0-9]{14}/cover-4x5\.png',p.path))
    return any(h==a or h.endswith('.'+a) for a in ('cdninstagram.com','fbcdn.net','fbsbx.com'))
def patch_plans(n,r,byid,chosen,at,proof):
    clips=[];patches={};e=O[n];old,c0,r0=manifest_orig()
    for i,(s,p) in enumerate(zip(S[n],chosen),1):
        need(s['current_order']==i and did(s)==p['drive_id'],'chosen_original_order')
        f=copy.deepcopy(byid[s['id']]['fields']);orig={k:{'present':k in f,'value':f.get(k)} for k in ('Final Image URL','Current Image URL','Asset_4x5_Public_URL','Google Drive File ID','Asset_Family_Key','Deleted From Carousel','Deleted_From_Carousel')}
        f[KEY]={'at':at,'prior_deleted_from_carousel':s['deleted_from_carousel'],'original_order':i,'original_fields':orig,'original_drive_link':s['drive_url'],'source_sha256':p['raw_sha256'],'public_sha256':p['public_sha256'],'existing_source_only':True,'publishing_authorized':False}
        f.update({'Final Image URL':p['url'],'Current Image URL':p['url'],'Asset_4x5_Public_URL':p['url'],'Google Drive File ID':p['drive_id'],'Asset_Family_Key':p['asset_record']})
        for k in ('Deleted From Carousel','Deleted_From_Carousel'):
            if k in f:f[k]=False
        patches[s['id']]={'fields':f,'deleted_from_carousel':False,'updated_at':at}
        c=copy.deepcopy(c0[i-1]) if n==9275 else {}
        c.update({'order':i,'is_cover':i==1,'url':p['url'],'src':p['url'],'aspect_ratio':'4:5','google_drive_file_id':p['drive_id'],'googleDriveFileId':p['drive_id'],'media_asset_record_id':p['asset_record'],'mediaAssetRecordId':p['asset_record'],'asset_name':p['asset_name'],'sha256':p['public_sha256'],'source_sha256':p['raw_sha256'],'motionStyle':'none'})
        if n==9318:c['source']='legacy_approved_slide_reconstruction'
        clips.append(c)
    need(len({c['sha256'] for c in clips})==4,'four_distinct_final_images')
    b=copy.deepcopy(r['error_messages'])
    b[KEY]={'at':at,'original_slide_ids':[s['id'] for s in S[n]],'restored_archive_ids':[s['id'] for s in S[n] if s['deleted_from_carousel']],'four_original_ordered_photos':True,'original_approved_sibling_output':n+1,'source_packages':clips,'owner_original_order_preserved':True,'owned_source_and_public_bytes_verified':True,'publishing_authorized':False,'fresh_authenticated_approval_required':True}
    base={'selected_assets':{'authority':'legacy_approved_slide_reconstruction','selected_clips':clips,'aspect_ratio':'4:5','target_total_frames':4},'render_clip_list':clips,'image_output_selected':True,'asset_aspect_family':'4:5','image_count':4,'selected_clip_count':4,'studio_preview_url':clips[0]['url'],'error_messages':b,'updated_at':at}
    if n==9318:
        # Explicit #2340 hard hold and all historical provider fields remain untouched.
        need(b[HOLD]==r['error_messages'][HOLD],'subway_hold_preserved')
        b[KEY]['provider_hold_preserved']=True;b[KEY]['provider_visibility']=proof
        return patches,base
    # Original owner manifest included a synthetic grid beyond the requested four.
    # Preserve complete originals in the immutable receipt, then normalize all active native clip counts.
    b[KEY].update({'prior_selected_assets':r['selected_assets'],'prior_render_clip_list':r['render_clip_list'],'prior_typed_selected_clip_count':r['selected_clip_count'],'prior_image_count':r['image_count'],'prior_preview_url':r['studio_preview_url'],'owner_requested_count':4,'removed_synthetic_grid_from_native_count_only':True})
    new=copy.deepcopy(old);new.update({'selected_clips':clips,'selected_clip_count':4,'selection_summary':'Four owner-uploaded prepared original variants, preserved in user order; synthetic grid excluded from native carousel.'})
    rp=new['render_prep'];rp['render_clip_count']=4;rp['render_clip_list_json']=compact(clips)
    for i in range(1,4):
        rp['compatibility_clip_'+str(i)+'_url']=clips[i-1]['url'];rp['compatibility_clip_'+str(i)+'_duration_frames']=clips[i-1].get('durationFrames',225)
    base['selected_assets']=new
    b[KEY]['original_legacy_count_and_urls']={k:b.get(k) for k in ('Image_Count','Clip_1_URL','Clip_2_URL','Clip_3_URL','Selected_Clip_1_URL','Selected_Clip_2_URL','Selected_Clip_3_URL')}
    b['Image_Count']=4
    for i in range(1,4):
        b['Clip_'+str(i)+'_URL']=clips[i-1]['url'];b['Selected_Clip_'+str(i)+'_URL']=clips[i-1]['url'];b['Selected_Clip_'+str(i)+'_Media_Asset_ID']=clips[i-1]['media_asset_record_id']
    # Keep hold when current visibility is incomplete or any material visual/caption duplication is detected.
    if not proof['review_eligible']:
        b[KEY]['provider_visibility']=proof
        return patches,base
    oldhist={k:b.pop(k) for k in STALE if k in b}
    b[HAND]={'at':at,'original_local_history':oldhist,'original_typed_ig_status':r['ig_carousel_status'],'original_child_count':r['ig_carousel_child_count'],'original_children_ready_count':r['ig_carousel_children_ready_count'],'prior_preflight':r['error_messages']['Studio_Overdue_Preflight_Repair_20261120'],'complete_current_owner_visible_no_material_duplicate':True,'current_owner_proof':proof,'historical_nonpublication_proved':False,'fresh_authenticated_approval_required':True,'publishing_authorized':False,'retry_authorized':False,'provider_writes':0,'approval_writes':0,'schedule_writes':0}
    b[PREF]={'version':1,'status':'verified','checked_at':at,'signature':compact([r['airtable_record_id'],'Instagram','Carousel','Native Photo Route',None,clips[0]['url'],r['thumbnail_url'],4,r['output_caption']]),'evidence':'public_media_full_bytes_and_geometry_verified','native_source_count':4,'scope':'technical_media_only','requires_human_approval':True,'scheduling_authorized':False,'publishing_authorized':False}
    base.update({'ig_carousel_status':None,'ig_carousel_next_retry_at':None,'ig_carousel_child_count':4,'ig_carousel_children_ready_count':0,'output_status':'Ready for Review','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'publish_retry_eligible':False,'publish_hold_release_actor':'pipeline-exact-current-visibility-recovery-4630','publish_hold_release_note':'Four exact owner-selected approved original photographs, synthetic grid count corrected and complete current-visible owner comparison. Fresh authenticated Factory review required; no historical nonpublication claim.'})
    return patches,base
def selftest():
    need(sorted(O)==[9275,9276,9318,9319] and len(D['slides'])==16 and len({did(s) for s in D['slides']})==8,'scope')
    manifest_orig()
    def reject(fn):
        try:fn()
        except RuntimeError:return
        raise RuntimeError('negative_fixture')
    for n in IDS:
        r={**O[n],'selected_assets':D['museum_manifest']['selected_assets'] if n==9275 else None,'render_clip_list':D['museum_manifest']['render_clip_list'] if n==9275 else None};exact(n,r)
        reject(lambda:exact(n,{**r,'auto_publish_enabled':True}))
        chosen=[{'drive_id':did(s),'url':s['final_url'],'asset_record':'asset'+str(i),'asset_name':'original','raw_sha256':'r'+str(i),'public_sha256':'p'+str(i)} for i,s in enumerate(S[n])]
        byid={s['id']:{'fields':{'Original':'keep'}} for s in S[n]}
        p,o=patch_plans(n,r,byid,chosen,'2026-12-23T00:00:00Z',{'review_eligible':True})
        need(len(p)==4 and all(not x['deleted_from_carousel'] for x in p.values()) and len(o['render_clip_list'])==4 and not any(k in o for k in ('scheduled_post_date','studio_scheduled_at','published_at','platform_post_url')),'repair_fixture')
        if n==9275:
            need(o['output_status']=='Ready for Review' and o['selected_assets']['authority']=='studio_owner_uploaded_exact_source' and o['auto_publish_enabled'] is False and o['error_messages'][KEY]['prior_selected_assets']==r['selected_assets'],'owner_fixture')
            _,h=patch_plans(n,r,byid,chosen,'x',{'review_eligible':False});need('do_not_publish' not in h and 'output_status' not in h,'provider_overlap_hold_fixture')
        else:need('output_status' not in o and 'do_not_publish' not in o and o['error_messages'][HOLD]==r['error_messages'][HOLD] and len(o['error_messages'][KEY]['restored_archive_ids'])==2,'hard_hold_fixture')
        np,no=native_resume(n,byid,p,o,'2026-12-23T00:00:00Z')
        if n==9275:
            marker=no['selected_assets'][NATIVE];need(marker==no['error_messages'][NATIVE] and marker['slide_count']==4 and marker['human_approval_required'] is True and marker['provider_writes']==0,'native_guard_fixture')
            need(no['thumbnail_url']==no['studio_preview_url']==no['selected_assets']['selected_clips'][0]['url'] and len(np)==4 and all(x['fields'][NATIVE]['package_sha256']==marker['package_sha256'] and x['fields']['Original']=='keep' for x in np.values()),'native_slide_marker_fixture')
        else:need(np=={} and no['error_messages'][HOLD]==r['error_messages'][HOLD],'resume_no_replay_fixture')
    print('IG2_RESUME_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as gov
    from integrations.google_drive import GoogleDriveClient
    a=module('hashing','issue4630-album13-exact-reconciliation.py');qual=module('qualification','issue3096-historical-qualify.py')
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJ,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key};m={k:0 for k in CAP};lock=threading.Lock()
    def tick(k,n=1):
        with lock:m[k]+=n;need(m[k]<=CAP[k],'budget_'+k)
    def guard():need(gov.enabled() and not gov.recovery_read_only_active() and not gov.circuit_open(),'governor_unavailable')
    def call(method,table,params,n,patch=None):
        guard();tick('calls')
        with requests.request(method,PROJ+'/rest/v1/'+table,headers={**headers,**({'Prefer':'return=representation'} if patch else {})},params=params,json=patch,timeout=25,allow_redirects=False) as r:
            if not r.ok:
                try:code=r.json().get('code','unknown');msg=r.json().get('message','')
                except Exception:code='unknown';msg=''
                # Only existing known constraint classifications; never print request data.
                tag='native_review_guard' if str(msg).startswith('4522 native review rejected') else 'other'
                raise RuntimeError('read_or_mutation_unconfirmed_no_replay:'+method+':'+table+':'+str(r.status_code)+':'+str(code)+':'+tag)
            tick('bytes',len(r.content));v=r.json();need(isinstance(v,list) and len(v)==n,'exact_cardinality_no_replay');tick('rows',len(v));return v
    def batch(table,k,ids,fields):
        ids=sorted(set(ids));v=call('GET',table,{k:'in.('+','.join(ids)+')','select':fields,'limit':len(ids)+1},len(ids));need({x[k] for x in v}==set(ids),'exact_ids');return {x[k]:x for x in v}
    def center(b):
        with Image.open(io.BytesIO(b)) as im:
            w,h=im.size;c=io.BytesIO();im.crop((int(w*.15),int(h*.2),int(w*.85),int(h*.8))).convert('RGB').save(c,format='JPEG',quality=95);return a.fingerprints(c.getvalue())
    def picture(u,source=True):
        guard();need(safeurl(u,source),'media_host')
        tick('source_gets' if source else 'provider_gets')
        with requests.get(u,stream=True,timeout=(10,18),allow_redirects=False) as r:
            if r.status_code in (404,410):return None
            need(r.status_code==200,'media_read_failed');b=bytearray()
            for c in r.iter_content(65536):
                tick('image_bytes',len(c));b.extend(c);need(len(b)<=4*1024*1024,'media_size')
        b=bytes(b)
        with Image.open(io.BytesIO(b)) as im:
            if im.width*im.height>24000000 or (source and (im.width*5!=im.height*4 or im.width<720)):return None
            im.load()
        return {'sha':sha(b),'fp':a.fingerprints(b),'center':center(b) if source else None}
    def graph(root,token,fields):
        guard();tick('graph_gets')
        with requests.get(root,headers={'Authorization':'Bearer '+token},params=fields,timeout=25,allow_redirects=False) as r:need(r.ok and len(r.content)<=8*1024*1024,'provider_history_unavailable');return r.json()
    health=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(health.get('ok') is True and health.get('studio_write_source')==health.get('studio_runner_output_read_source')=='supabase','canonical_runner')
    guard()
    with gov.resource_slot('recovery_media_stage',key='issue4630-ig2-incomplete',limit=1,wait_seconds=0):
        fields=','.join([k for k in O[9275] if k not in ('selected_missing','manifest_missing')]+['selected_assets','render_clip_list'])
        before=batch('platform_outputs','id',[O[n]['id'] for n in IDS],fields)
        siblings=batch('platform_outputs','id',[O[n+1]['id'] for n in IDS],'id,output_number,airtable_record_id,content_item_id,content_profile_id,output_title,platform,platform_output_type,review_status,image_count,output_status')
        for n in IDS:exact(n,before[O[n]['id']]);exact(n+1,siblings[O[n+1]['id']])
        rows=batch('carousel_slides','id',[s['id'] for s in D['slides']],'id,airtable_record_id,current_order,updated_at,deleted_from_carousel,ig_child_container_id,fields');byid=resume_slides(list(rows.values()))
        # Ensure complete active memberships including no unseen additions, using existing indexed expression.
        active=call('GET','carousel_slides',{'deleted_from_carousel':'eq.false','or':'('+','.join('fields->PO_Output_ID.cs.['+str(n)+']' for n in O)+')','select':'id','limit':17},16)
        need({s['id'] for s in active}=={s['id'] for s in D['slides']},'active_membership_changed')
        drives=sorted({did(s) for s in D['slides']})
        assets=batch('media_assets','google_drive_file_id',drives,'airtable_record_id,asset_name,google_drive_file_id,active,do_not_use,asset_status,media_class,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id')
        settings=batch('engagement_settings','airtable_record_id',SETTINGS.values(),'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active')
        cfg={k:settings[v]['value'] for k,v in SETTINGS.items() if settings[v]['name']==k and settings[v]['source']=='pipeline' and settings[v]['active']=='true'};need(set(cfg)==set(SETTINGS) and re.fullmatch(r'v\d{1,2}\.\d',cfg['META_GRAPH_API_VERSION']),'owner_configuration')
        rawhash={};rawfp={};drive=GoogleDriveClient()
        verify_drives={did(s) for s in S[9275]}
        for d in drives:
            z=assets[d];need(z['active'] is True and z['do_not_use'] is False and z['asset_status']=='Available' and z['media_class']=='Image' and z['rights']=='Owned' and z['profile']=='recgtK8Z7eNADNtVy','original_owned_asset')
            if d not in verify_drives:continue
            guard();qual.owner(drive,d);tick('drive_gets');raw,_=drive.download_file(d,timeout=60);tick('drive_bytes',len(raw));need(0<len(raw)<=4*1024*1024,'raw_size')
            with Image.open(io.BytesIO(raw)) as im:need(im.format=='JPEG' and im.width*5==im.height*4 and im.width>=720,'raw_geometry');im.load()
            rawfp[d]={'fp':a.fingerprints(raw),'center':center(raw)};rawhash[d]=sha(raw)
        _,original,_=manifest_orig();pics={};chosen={};blocked={}
        partial={s['id']:s for s in D['partial']}
        for n in IDS:
            batchpics=[]
            for i,e in enumerate(S[n]):
                p=partial[e['id']];stored=p['proof'];d=did(e);z=assets[d];u=p['final_url']
                need(byid[e['id']]['fields']['Asset_Family_Key']==z['airtable_record_id'],'source_asset_identity')
                if n==9275:
                    need(original[i]['media_asset_record_id']==z['airtable_record_id'] and rawhash[d]==stored['source_sha256'],'owner_manifest_asset_or_raw_drift')
                    pic=picture(u);need(pic and pic['sha']==stored['public_sha256'],'existing_public_bytes_changed')
                    need(a.strict(rawfp[d]['center'],pic['center']) or a.candidate(a.scores(rawfp[d]['fp'],pic['fp'])),'source_visual_identity')
                    pics[u]=pic
                batchpics.append({'url':u,'drive_id':d,'asset_record':z['airtable_record_id'],'asset_name':z['asset_name'],'raw_sha256':stored['source_sha256'],'public_sha256':stored['public_sha256']})
            need(len({p['public_sha256'] for p in batchpics})==4,'four_distinct_photos')
            chosen[n]=batchpics
        proof={}
        if 9275 in chosen:
            # One profile, complete current-visible owner window from original approval.
            # No DB history scan; all media GETs go to existing public CDN.
            own=cfg['NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID'];tok=cfg['NYC_META_GRAPH_API_ACCESS_TOKEN'];need(re.fullmatch(r'\d{6,30}',own),'owner_id')
            root='https://graph.facebook.com/'+cfg['META_GRAPH_API_VERSION']+'/'+own;need(str(graph(root,tok,{'fields':'id'}).get('id'))==own,'owner_mismatch')
            since=instant('2026-10-24T00:00:00Z');posts=[];seen=set();after=None;complete=False
            for _ in range(5):
                params={'fields':'id,caption,media_type,timestamp,media_url,children.limit(20){id,media_type,media_url}','limit':100}
                if after:params['after']=after
                data=graph(root+'/media',tok,params);need(isinstance(data.get('data'),list),'provider_page_shape')
                old=False
                for post in data['data']:
                    if instant(post['timestamp'])<since:old=True;continue
                    if post['id'] not in seen:seen.add(post['id']);posts.append(post)
                pg=data.get('paging',{})
                if not pg.get('next') or old:complete=True;break
                cursor=pg.get('cursors',{}).get('after');need(cursor and cursor!=after,'provider_page_cursor');after=cursor
            need(complete,'provider_window_incomplete')
            albums={}
            for post in posts:
                typ=post.get('media_type')
                if typ=='IMAGE':us=[post['media_url']]
                elif typ=='CAROUSEL_ALBUM':
                    ch=post.get('children',{});need(not ch.get('paging',{}).get('next') and isinstance(ch.get('data'),list) and 2<=len(ch['data'])<=20,'provider_album_incomplete')
                    us=[x['media_url'] for x in ch['data'] if x['media_type']=='IMAGE'];need(all(x['media_type'] in ('IMAGE','VIDEO') for x in ch['data']),'provider_child_type')
                else:need(typ=='VIDEO','provider_type');us=[]
                albums[post['id']]=us
            urls=sorted({u for us in albums.values() for u in us});need(len(urls)<=CAP['provider_gets'],'provider_image_budget')
            with ThreadPoolExecutor(max_workers=6) as pool:remote=dict(zip(urls,pool.map(lambda u:picture(u,False),urls)))
            need(all(remote.values()),'provider_image_unavailable')
            for n,ss in chosen.items():
                if n!=9275:continue
                fp=[pics[p['url']]['fp'] for p in ss];same=0;best=0;overlap=set();hits=[]
                for post in posts:
                    cap=bool(norm(post.get('caption'))) and norm(post.get('caption'))==norm(O[n]['output_caption']);same+=int(cap);us=albums[post['id']]
                    edges=[[j for j,u in enumerate(us) if a.strict(f,remote[u]['fp'])] for f in fp];count=a.matching(edges,0,set())
                    overlap.update(i for i,e in enumerate(edges) if e);best=max(best,count)
                    if cap or count:hits.append({'provider_id':post['id'],'timestamp':post['timestamp'],'caption_exact':cap,'distinct_overlap':count})
                proof[n]={'owner_verified':True,'complete_current_visible':True,'since':'2026-10-24','posts':len(posts),'provider_stills':len(urls),'exact_caption_matches':same,'max_same_album_overlap':best,'distinct_source_photos_seen':len(overlap),'candidates':hits[:10],'historical_nonpublication_proved':False,'review_eligible':n==9275 and same==0 and best<=1 and len(overlap)<=1}
        for n in chosen:
            if n not in proof:proof[n]={'owner_verified':False,'review_eligible':False,'historical_nonpublication_proved':False}
        at=dt.datetime.now(dt.timezone.utc).isoformat();plans={}
        for n,ss in chosen.items():plans[n]=native_resume(n,byid,*patch_plans(n,before[O[n]['id']],byid,ss,at,proof[n]),at)
        # Media first, while exact output holds still active; no publication or schedule side effects.
        for n,(patches,p) in plans.items():
            for sid,body in patches.items():
                e=byid[sid]
                ack=call('PATCH','carousel_slides',{'id':'eq.'+sid,'updated_at':'eq.'+e['updated_at'],'deleted_from_carousel':'eq.false','select':'id'},1,body);need(ack==[{'id':sid}],'slide_cas_unconfirmed_no_replay')
        out=[]
        if plans:
            allpatch={sid:b for pp,_ in plans.values() for sid,b in pp.items()}
            checked=batch('carousel_slides','id',allpatch,'id,current_order,deleted_from_carousel,fields')
            for sid,b in allpatch.items():need(checked[sid]['fields']==b['fields'] and checked[sid]['deleted_from_carousel'] is False,'slide_readback_no_replay')
            for n in (9318,9275):
                if n not in plans:continue
                patches,p=plans[n];x=O[n];ack=call('PATCH','platform_outputs',{'id':'eq.'+x['id'],'updated_at':'eq.'+before[x['id']]['updated_at'],'do_not_publish':'eq.true','auto_publish_enabled':'eq.false','output_status':'eq.In Production','published_at':'is.null','platform_post_url':'is.null','scheduled_post_date':'is.null','studio_scheduled_at':'is.null','select':'id'},1,p);need(ack==[{'id':x['id']}],'output_cas_unconfirmed_no_replay')
            checked=batch('platform_outputs','id',[O[n]['id'] for n in plans],'id,output_number,output_status,review_status,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,selected_assets,render_clip_list,image_count,selected_clip_count,hold:error_messages->'+HOLD+',proof:error_messages->'+KEY+',handoff:error_messages->'+HAND)
            for n,(_,p) in plans.items():
                x=checked[O[n]['id']];ready=proof[n]['review_eligible']
                need(x['selected_assets']==p['selected_assets'] and x['render_clip_list']==p['render_clip_list'] and x['proof']==p['error_messages'][KEY] and x['image_count']==x['selected_clip_count']==4 and x['auto_publish_enabled'] is False and not any(x[k] for k in ('scheduled_post_date','studio_scheduled_at','published_at')),'output_readback_no_replay')
                if ready:need(x['output_status']=='Ready for Review' and x['review_status']=='Review Sent' and x['do_not_publish'] is False and x['handoff']==p['error_messages'][HAND],'review_readback_no_replay')
                else:need(x['output_status']=='In Production' and x['do_not_publish'] is True and (n!=9318 or x['hold']==O[n]['error_messages'][HOLD]),'held_readback_no_replay')
                out.append({'n':n,'images':4,'restored_archived':2 if n==9318 else 0,'review_ready':ready,'provider_hold_retained':not ready,'provider_proof':proof[n]})
        print('IG2_RESUME_OUTCOME='+compact({'scope':IDS,'repaired':out,'blocked':blocked,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'video_renders':0,'historical_nonpublication_proved':False,'db':m}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();selftest()
    if not a.self_test:main()
