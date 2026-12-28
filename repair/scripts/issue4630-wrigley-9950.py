"""Wrigleyville Facebook #9950. Preserve original
gallery links and exact historical metadata. Native JPEG preparation only;
no render job, provider action, synthetic approval, or schedule writes."""
import argparse,copy,datetime as dt,hashlib,io,json,os,re,sys
from pathlib import Path
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
T=json.loads(r'''[{"output_number":9950,"id":"1a645590-7c3d-49d5-a4a9-33a3d8800423","airtable_record_id":"recky4jsco3sTZmlC","content_item_id":"69a23089-b3fe-4ebd-86c7-b609b0c17ded","content_profile_id":"3d0d5221-9e53-4513-972c-67b70963a97d","output_title":"Wrigleyville Game Day Eats","output_caption":"Craving Wrigleyville game day eats? From pregame bites to post-win snacks, this neighborhood has everything you need around the Friendly Confines. Save this for your next Cubs day and tell us your go-to spot!\n#Chicago #Wrigleyville #Cubs #GamedayEats #TravelTips","output_hashtags":"#Chicago #Wrigleyville #Cubs #GamedayEats #TravelTips","updated_at":"2026-11-21 23:56:09.891907+00","platform":"Facebook","platform_output_type":"Facebook Photo Set","studio_output_type":"Multi-Image Post","output_status":"In Production","review_status":null,"publish_status":"Not Ready","render_status":"Native Photo Route","do_not_publish":true,"auto_publish_enabled":false,"selected_clip_count":4,"image_count":4,"aspect_ratio":"4:5","image_output_selected":null,"assets_ready_count":null,"publish_retry_eligible":false,"studio_preview_url":"https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/0.jpg","thumbnail_url":"https://media.chicagoshining.com/studio/previews/thumbnails/recUrQFFAJsZg7Pix/cover-4x5.png","production_approved_at":null,"platform_post_url":null,"published_at":null,"studio_scheduled_at":null,"publish_hold_reason":null,"history":{"Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/0.jpg","Output_Notes":"Studio single-parent output seed. Production Request Output PRO-20261106132911-TF8MNV is the per-platform execution authority.","Carousel Slides":["recINu0NkX17pwlxT","recAfzK4VmqXjWZek","rec7DoHegVtC1s1lc","recgzmQFOoeUe6lHE"],"FB_Publish_Status":"Ready for Assets","Review_Decision_At":"2026-11-07T12:51:21.047Z","Selected_Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/0.jpg","Auto_Publish_Enabled":true,"Studio_Publish_Dispatch_At":"2026-11-13T22:31:32.380Z","Studio_Publish_Dispatch_Note":"overdue-rescue: skipped: facebook_not_ready_for_assets","Studio_Publish_Dispatch_Count":2,"Studio_Overdue_Evidence_Audit_20261120":{"category":"prior_dispatch_without_confirmed_remote_publication","checked_at":"2026-11-21T03:55:15Z","evidence_scope":"Supabase saved state only; live provider status not yet verified","action_required":"reconcile provider feed or job receipt before any retry or state change","last_known_due_at":"2026-11-13T22:30:00+00:00","provider_verification":"NOT VERIFIED","automatic_provider_retry_authorized":false},"SM_False_Changes_Requested_Recovery_2563":{"at":"2026-11-21T23:56:09.891845+00:00","issue":2563,"reason":"provider_reconciliation_required","operation":"false_human_revision_reclassification","publishing_authorized":false,"previous_output_status":"Changes Requested","previous_render_status":"Native Photo Route","previous_review_status":"Changes Requested","publish_hold_preserved":true,"previous_publish_status":"Not Ready","previous_auto_publish_enabled":false,"editorial_recovery_was_automatic":false},"Studio_Overdue_Preflight_Repair_20261120":{"stage":"FB0 photo asset preparation","action":"Rebuild approved 1:1 photo set with actual selected images and ready counts; preview and fresh Factory review, then authenticated provider duplicate check before MAE rescheduling","reason":"Facebook Photo Set: zero selected gallery/image assets, no final/publish file, no Facebook child IDs, last receipt skipped before assets, previously Approved/Ready with an overdue date","audited_at":"2026-11-21T06:59:55Z","prior_schedule":"2026-11-13T22:30:00+00:00","prior_dispatch_note":"overdue-rescue: skipped: facebook_not_ready_for_assets","prior_output_status":"Approved for Publishing","prior_review_status":"Approved","prior_dispatch_count":2,"prior_publish_status":"Ready to Publish","prior_fb_publish_status":"Ready for Assets","publish_retry_authorized":false,"prior_auto_publish_enabled":true,"prior_publish_retry_eligible":null,"fresh_human_approval_required":true,"provider_publication_unverified":true,"no_saved_creation_identity_found":true},"Studio_Overdue_Provider_Lane_V2_20261120":{"lane":"prior_dispatch_no_exact_remote_id","audited_at":"2026-11-21T04:08:16Z","identity_evidence":"saved Supabase state only (no external published receipt)","new_upload_authorized":false,"provider_visibility_proven":false},"Studio_Recovery_Source_Gallery_Verified_20261121":{"type":"FB0 source gallery cardinality metadata repair ONLY","updated_at":"2026-11-21T08:08:59Z","published_at_saved":false,"source_image_count":4,"all_source_images_4x5":true,"cdn_verified_artifact":14699275591,"media_file_transformed":false,"publish_retry_authorized":false,"canonical_source_manifest":"repair/manifests/issue2374-fb-source-gallery-36-20261121.json","cdn_http_headers_verified":true,"source_gallery_fingerprint":"8d2a8c57539c45fd5c27c7ccbc08ea07","fb_platform_asset_package_ready":false,"fb_provider_photo_ids_confirmed":false,"cdn_verified_http_readonly_action_run":44883330741,"fresh_human_factory_approval_required":true,"source_order_unique_and_cover_verified":true}},"parent_rid":"recUrQFFAJsZg7Pix","pro":null,"old":[{"id":"0633b446-5178-4b3e-a442-e481f636241a","airtable_record_id":"recINu0NkX17pwlxT","current_order":1,"updated_at":"2026-11-13T17:52:19.637398+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/0.jpg","deleted_from_carousel":false},{"id":"556af229-83c7-4343-a9ab-8efc6cded9fc","airtable_record_id":"recAfzK4VmqXjWZek","current_order":2,"updated_at":"2026-11-13T17:52:19.637398+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/1.jpg","deleted_from_carousel":false},{"id":"4d8175bf-3236-4b7e-a485-d846eca72b01","airtable_record_id":"rec7DoHegVtC1s1lc","current_order":3,"updated_at":"2026-11-13T17:52:19.637398+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/2.jpg","deleted_from_carousel":false},{"id":"abc25408-57bc-4eab-a063-dfb303d42c80","airtable_record_id":"recgzmQFOoeUe6lHE","current_order":4,"updated_at":"2026-11-13T17:52:22.197122+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recky4jsco3sTZmlC/3.jpg","deleted_from_carousel":false}],"sources":[{"id":"1lo2OzgodTjBFpciyPzH7p__2i27R03aJ","record":"recJ6uj6tBB94ouNb","name":"Wrigley Field 10","bytes":1175575,"sha256":"c76a8cf77c93b764e9043da74ebe6fc33c68fbaaa42be9620194b7dbc3a6e9ef","label":"WRIGLEYVILLE GAME DAY","crop":"center 4:5"},{"id":"1UL65bJBSJVs67r41xpTc9V9Sdh4ntll7","record":"recMQ6e5Pi0uHr3rl","name":"Wrigley Field 9","bytes":1491500,"sha256":"fda03d1f7c12beffc1f4184a986e2be94bfe401406fd08fce66712156387b6eb","label":"WRIGLEYVILLE GAME DAY","crop":"center 4:5"},{"id":"1czjHGEDwNoJFV4j9wHr6H3dXNJ4mSLWk","record":"recOI6GetnS84U3Sv","name":"Wrigley Field 11","bytes":2482588,"sha256":"166af7c3ed38b19ed20dd79884b27f49833ead7be040390fc63f9c81e12b88bf","label":"WRIGLEYVILLE GAME DAY","crop":"center 4:5"},{"id":"1fqCX4uMqtzpp6z79AKHuaah5VXlblRUC","record":"rectklVcBbCGsdYrh","name":"Wrigley Field 8","bytes":2560199,"sha256":"1ebf716f7462c95c1cb7d88c3cd957d1eed1f9ed2d971c247424e0bdc1838b0a","label":"WRIGLEYVILLE GAME DAY","crop":"center 4:5"},{"id":"1gVdCkS1eiMv-EJT29xKZiV9pg-RvQ6ev","record":"recGIynkSoPInIJuj","name":"Wrigley Field 12","bytes":6471209,"sha256":"0c7c4bdb5a0e375151f86df40f065a196bd8bd2269f4079b00c75a774d040a94","label":"WRIGLEYVILLE GAME DAY","crop":"center 4:5"},{"id":"1GrYmOacsmsMM9JMDpWcUqFlTHmqtlP4z","record":"recSsGCjFyHdjQ0zY","name":"Wrigley Field 7","bytes":8701584,"sha256":"4e7cc8ab39d68286faa47865670084981ef8defa7f173e6a3baffa3380f30b3e","label":"WRIGLEYVILLE GAME DAY","crop":"center 4:5"},{"id":"16Jprp9dy8L4zyblj3Cc84xs6cno4eqWG","record":"rec7jaeuCTAr3qqMs","name":"Wrigley Field 13","bytes":8813633,"sha256":"c2618432f33d7147f6d6ca8b18450fc35ac6dfcf0f38aade847ac1339f0f049d","label":"WRIGLEYVILLE GAME DAY","crop":"center 4:5"},{"id":"16kn1xLFM9xuBwI0Ezw-Kcx7OVlxEM605","record":"recFFWBnAg5WkPfrx","name":"Wrigley Field 14","bytes":10267847,"sha256":"c715ad38e589711ec6aaceb2832523f25fc63a023628054c99a448801b862786","label":"WRIGLEYVILLE GAME DAY","crop":"center 4:5"}],"reason":"Replace unrelated downtown images with Wrigley Field catalog photographs. Game day food discussion, no restaurant or dish identification. Require fresh editorial review.","new_hashtags":"#WrigleyField #Wrigleyville #Chicago #Cubs","new_caption":"Planning a game day around Wrigley Field? Leave time for a bite in Wrigleyville before you head through the gates. Do you stop for a neighborhood favorite or save room for a ballpark hot dog?\n#WrigleyField #Wrigleyville #Chicago #Cubs","proof_run":0}]''')

KEY='SM_4630_Current_Visibility_Review_Handoff_v1'
RKEY='SM_4630_Legacy_Owned_Replacement_v1'
PREF='SM_Scheduling_Approval_Preflight_v1'
LIMIT={'calls':64,'rows':160,'bytes':512*1024}
def need(ok,why):
    if not ok:raise RuntimeError(why)
def compact(v):return json.dumps(v,ensure_ascii=False,separators=(',',':'))
def instant(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
EXPECTED={'platform':'Facebook','platform_output_type':'Facebook Photo Set','studio_output_type':'Multi-Image Post','aspect_ratio':'4:5','output_status':'In Production','render_status':'Native Photo Route','publish_status':'Not Ready','do_not_publish':True,'auto_publish_enabled':False,'selected_clip_count':4,'image_count':4,'publish_retry_eligible':False,'selected_assets':None,'render_clip_list':None,'image_output_selected':None,'assets_ready_count':None}
EMPTY=('review_status','fb_publish_status','publish_hold_reason','publish_hold_source','publish_hold_set_at','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','platform_publish_response_text','publish_asset_url','test_run_id','production_approved_at','final_file_url','publish_next_retry_at')
STALE=('FB_Publish_Status','Review_Decision_At','Auto_Publish_Enabled','Studio_Publish_Dispatch_At','Studio_Publish_Dispatch_Note','Studio_Publish_Dispatch_Count','Publish_Error_Stage','Publish_Error_Message')
def identity(t,r):
    need(all(r.get(k)==(t['image_count'] if k=='image_count' else v) for k,v in EXPECTED.items()) and all(r.get(k)==t[k] for k in ('id','airtable_record_id','output_number','content_item_id','content_profile_id','output_title','output_caption','output_hashtags','studio_preview_url','thumbnail_url')) and instant(r['updated_at'])==instant(t['updated_at']),'exact_revision_or_state_changed')
    need(not any(r.get(k) for k in EMPTY),'new_hold_provider_schedule')
    b=r['error_messages']
    need(b==t['history'] and b['Studio_Overdue_Preflight_Repair_20261120']['no_saved_creation_identity_found'] is True and b['Studio_Overdue_Preflight_Repair_20261120']['prior_dispatch_count']==2 and b['Studio_Publish_Dispatch_Note']=='overdue-rescue: skipped: facebook_not_ready_for_assets' and b['Studio_Overdue_Provider_Lane_V2_20261120']['lane']=='prior_dispatch_no_exact_remote_id','existing_history_evidence')
    need(not any(b.get(k) for k in ('Publish_Attempt_Count','Platform_Post_ID','Platform_Media_ID','Publish_Locked_At','Publish_Started_At',RKEY,KEY,PREF)),'unreconciled_provider_or_approval_or_hold')
def sid(t,i):return 'rec'+hashlib.sha256(f"4630-nyc-times-square:{t['output_number']}:{i}".encode()).hexdigest()[:14]
def originals(t,slides):
    need(len(slides)==len(t['old']) and set(slides)=={s['airtable_record_id'] for s in t['old']},'active_inventory')
    for s in t['old']:
        q=slides[s['airtable_record_id']];f=q['fields']
        need(q['id']==s['id'] and q['current_order']==s['current_order'] and instant(q['updated_at'])==instant(s['updated_at']) and q['deleted_from_carousel'] is False and f['Platform Output']==[t['airtable_record_id']] and f['PO_Output_ID']==[t['output_number']] and f['Final Image URL']==s['url'] and f['Review Status']=='Final Approved' and f['Shared_Asset_Approved'] is True and not q.get('ig_child_container_id'),'original_approved_link_drift')
        need(not any(v not in (None,False,0,'','0','false','null','{}','[]',{},[]) for k,v in f.items() if re.search(r'(child_container_id|fb_photo_id|published_media_id|platform_post_id|platform_media_id|remote_id)',k,re.I)),'saved_slide_provider_identity')
def plans(t,r,prepared,slides,at):
    originals(t,slides)
    b=copy.deepcopy(r['error_messages']);old={k:b.pop(k) for k in STALE if k in b}
    archived_clips=[{'order':s['current_order'],'url':s['url'],'slide_record':s['airtable_record_id'],'source':'reconstructed_original_approved_slide_inventory'} for s in t['old']]
    need(r['selected_assets'] is None and r['render_clip_list'] is None,'original_manifest_state')
    need(len(prepared)==4 and len({x['sha256'] for x in prepared})==4,'replacement_count')
    for i,(c,s) in enumerate(zip(prepared,t['sources']),1):
        need(c['order']==i and c['google_drive_file_id']==s['id'] and c['media_asset_record_id']==s['record'] and c['url'].startswith('https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/'+t['parent_rid']+'/') and c['url'].endswith(c['sha256']+'.jpg'),'replacement_identity')
        c['slide_id']=sid(t,i)
    fp=hashlib.sha256(compact([[c['order'],c['media_asset_record_id'],c['google_drive_file_id'],c['url'],c['sha256']] for c in prepared]).encode()).hexdigest()
    rec={'at':at,'reason':t['reason'],'prior_selected_assets':{'actual_prior_value':None,'archive_kind':'original_approved_slide_inventory_not_original_manifest','selected_clips':archived_clips},'prior_render_clip_list':archived_clips,'actual_prior_render_clip_list':None,'actual_prior_selected_assets':None,'original_slide_records':[s['airtable_record_id'] for s in t['old']],'prior_thumbnail':r['thumbnail_url'],'prior_preview':r['studio_preview_url'],'prior_clip_fields':{k:v for k,v in b.items() if re.fullmatch(r'(Clip_[0-9]+_(URL|Duration_Frames)|Selected_Clip_[0-9]+_(URL|Media_Asset_ID)|Render_Total_Frames|Carousel Slides)',k)},'package_sha256':fp,'sources':[{**s,'final_sha256':c['sha256']} for s,c in zip(t['sources'],prepared)],'legacy_request_id_absent':True,'owner_selection_claimed':False,'fresh_authenticated_approval_required':True,'publishing_authorized':False,'provider_writes':0}
    b[RKEY]=rec
    b[KEY]={'at':at,'output_number':t['output_number'],'prior_local_dispatch_history':old,'original_gallery_preserved':True,'actual_provider_attempt_count_was_absent':True,'historical_nonpublication_proved':False,'current_visible_page_album_and_caption_reconciliation':{'proof_run':t['proof_run'],'correct_owner':True,'published_posts_bounded_complete':True,'exact_caption_match':False,'complete_album_match':False,'no_visual_candidate':True,'scope':'new_replacement_package_only','coverage':t['proof']},'original_gallery_receipt':('Studio_Recovery_Source_Gallery_Verified_20261121' if 'Studio_Recovery_Source_Gallery_Verified_20261121' in b else None),'original_caption':t['output_caption'],'original_hashtags':t['output_hashtags'],'copy_revision_reason':t['reason'],'source_image_order_unchanged':False,'replacement_receipt':RKEY,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'fresh_authenticated_approval_required':True,'publishing_authorized':False}
    for c in prepared:
        i=c['order'];b[f'Clip_{i}_URL']=c['url'];b[f'Clip_{i}_Duration_Frames']=1;b[f'Selected_Clip_{i}_URL']=c['url'];b[f'Selected_Clip_{i}_Media_Asset_ID']=c['media_asset_record_id']
    b['Render_Total_Frames']=4;b['Carousel Slides']=[sid(t,i) for i in range(1,5)]
    cover=prepared[0]['url'];cap=t['new_caption']
    b[PREF]={'version':1,'status':'verified','checked_at':at,'signature':compact([t['airtable_record_id'],'Facebook','Multi-Image Post','Native Photo Route',None,cover,cover,4,cap]),'evidence':'public_media_full_bytes_and_geometry_verified','native_source_count':4,'scope':'technical_media_only','requires_human_approval':True,'scheduling_authorized':False,'publishing_authorized':False}
    p={'output_status':'Ready for Review','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'publish_retry_eligible':False,'output_caption':cap,'output_hashtags':t['new_hashtags'],'publish_hold_release_actor':'pipeline-exact-current-visibility-recovery-4630','publish_hold_release_note':'Distinct owned replacement gallery; original gallery and archived approval retained. Bounded owner-visible replacement comparison only, fresh authenticated Factory review required; historical nonpublication not proved.','error_messages':b,'updated_at':at,'selected_assets':{'authority':'verified_owned_catalog_recovery_proposal','selected_clips':prepared,'aspect_ratio':'4:5','target_total_frames':4,'render_prep':{'render_total_frames':4,'render_clip_list_json':compact(prepared)},RKEY:{'package_sha256':fp,'human_approval_required':True,'legacy_request_id_absent':True}},'render_clip_list':prepared,'selected_clip_count':4,'image_count':4,'image_output_selected':True,'asset_aspect_family':'4:5','studio_preview_url':cover,'thumbnail_url':cover,'fb_image_publish_mode':'Multi-Photo Collage'}
    rows=[];archive={}
    for i,c in enumerate(prepared,1):
        f={'Platform Output':[t['airtable_record_id']],'PO_Output_ID':[t['output_number']],'Content Item':[t['parent_rid']],'Slide Number':i,'Current Order':i,'Slide Name':c['asset_name'],'Is Cover':i==1,'Deleted From Carousel':False,'Platform':'Facebook','Aspect Ratio':'4:5','Final Image URL':c['url'],'Current Image URL':c['url'],'Asset_4x5_Public_URL':c['url'],'Asset_4x5_Public_Status':'Ready','IG_Public_Asset_URL':c['url'],'IG_Public_Asset_Status':'Ready','Google Drive File ID':c['google_drive_file_id'],'Asset_Family_Key':c['media_asset_record_id'],'Review Status':'Review Sent','Shared_Asset_Approved':False,'Approved For Final':False,RKEY:{'package_sha256':fp,'sha256':c['sha256'],'source_sha256':t['sources'][i-1]['sha256'],'human_approval_required':True}}
        rows.append({'airtable_record_id':sid(t,i),'current_order':i,'deleted_from_carousel':False,'fields':f,'updated_at':at})
    for o in slides.values():
        f=copy.deepcopy(o['fields']);f['Deleted From Carousel']=True;f['SM_4630_Superseded_Approved_Source_v1']={'at':at,'reason':t['reason'],'original_approval_retained':True,'original_source_retained':True,'new_slide_records':[sid(t,i) for i in range(1,5)],'new_package_sha256':fp,'provider_writes':0,'publishing_authorized':False}
        archive[o['id']]={'deleted_from_carousel':True,'fields':f,'updated_at':at}
    return p,rows,archive
def selftest():
    need([t['output_number'] for t in T]==[9950] and sum(len(t['old']) for t in T)==4 and len({sid(t,i) for t in T for i in range(1,5)})==4,'fixed_scope')
    for target in T:
        t=copy.deepcopy(target);t['sources']=t['sources'][:4];t['proof']={'fixture':True};r={**t,**EXPECTED,'image_count':t['image_count'],'error_messages':t['history']};identity(t,r)
        slides={s['airtable_record_id']:{**s,'fields':{'Platform Output':[t['airtable_record_id']],'PO_Output_ID':[t['output_number']],'Final Image URL':s['url'],'Review Status':'Final Approved','Shared_Asset_Approved':True}} for s in t['old']}
        cs=[{'order':i,'asset_name':s['name'],'google_drive_file_id':s['id'],'media_asset_record_id':s['record'],'sha256':s['sha256'],'url':'https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/'+t['parent_rid']+'/'+s['sha256']+'.jpg','is_cover':i==1} for i,s in enumerate(t['sources'],1)]
        p,rs,ar=plans(t,r,cs,slides,'2026-12-22T00:00:00Z')
        need(len(rs)==4 and len(ar)==len(t['old']) and all(x['fields']['Approved For Final'] is False and x['fields']['Review Status']=='Review Sent' for x in rs) and all(x['fields']['Review Status']=='Final Approved' and x['deleted_from_carousel'] is True for x in ar.values()) and p['review_status']=='Review Sent' and p['auto_publish_enabled'] is False and not any(k in p for k in ('scheduled_post_date','studio_scheduled_at','published_at','platform_post_url')) and p['error_messages'][RKEY]['actual_prior_render_clip_list'] is None,'fresh_review_only')
        for k in ('Publish_Attempt_Count','Platform_Post_ID'):
            bad=copy.deepcopy(r);bad['error_messages'][k]='1'
            try:identity(t,bad)
            except RuntimeError:pass
            else:raise AssertionError('unsafe_fixture')
    print('WRIGLEY_GALLERY_FIXTURE_PASS')
def main(qualifier,audit,proof_run):
    import importlib.util,requests
    from concurrent.futures import ThreadPoolExecutor
    from urllib.parse import urlsplit
    from PIL import Image,ImageOps
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as governor,native_gallery as ng
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    spec=importlib.util.spec_from_file_location('qualification',qualifier);q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    spec=importlib.util.spec_from_file_location('provider_audit',audit);a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a);SETTINGS=a.SETTINGS
    need(proof_run>0,'proof_run_required')
    need(os.environ['SUPABASE_URL'].rstrip('/')==PROJECT,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];headers={'apikey':key,'Authorization':'Bearer '+key}
    m={'calls':0,'rows':0,'bytes':0,'drive_bytes':0,'cdn_gets':0}
    def allowed():need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),'governor_unavailable')
    def call(method,table,params,n,body=None):
        allowed();m['calls']+=1;need(m['calls']<=LIMIT['calls'],'call_budget')
        with requests.request(method,PROJECT+'/rest/v1/'+table,headers={**headers,**({'Prefer':'return=representation'} if body is not None else {})},params=params,json=body,timeout=25,allow_redirects=False) as res:
            need(res.ok,'mutation_or_read_unconfirmed_do_not_replay');m['bytes']+=len(res.content)
            a=res.json();need(isinstance(a,list) and len(a)==n,'exact_cardinality_do_not_replay');m['rows']+=len(a);need(m['rows']<=LIMIT['rows'] and m['bytes']<=LIMIT['bytes'],'db_budget');return a
    def batch(table,key,ids,projection):
        ids=sorted(set(ids));return {x[key]:x for x in call('GET',table,{key:'in.('+','.join(ids)+')','select':projection,'limit':len(ids)+1},len(ids))}
    def active(t):
        return {x['airtable_record_id']:x for x in call('GET','carousel_slides',{'deleted_from_carousel':'eq.false','or':'(fields->PO_Output_ID.cs.['+str(t['output_number'])+'])','select':'id,airtable_record_id,current_order,deleted_from_carousel,updated_at,fields,ig_child_container_id','limit':len(t['old'])+5},t.get('active_count',len(t['old'])))}
    h=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner_unverified')
    done=[]
    with governor.resource_slot('recovery_media_stage',key='issue4630-wrigley-9950',limit=1,wait_seconds=0):
        rs=batch('platform_outputs','id',[t['id'] for t in T],','.join(dict.fromkeys(['id','airtable_record_id','output_number','content_item_id','content_profile_id','output_title','output_caption','output_hashtags','studio_preview_url','thumbnail_url','updated_at','error_messages',*EXPECTED,*EMPTY])))
        assets=batch('media_assets','airtable_record_id',[x['record'] for t in T for x in t['sources']],'airtable_record_id,asset_name,google_drive_file_id,active,do_not_use,asset_status,media_class,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id')
        parents=batch('content_items','id',[t['content_item_id'] for t in T],'id,airtable_record_id,content_profile_id,production_request_id')
        all_slides={}
        for t in T:
            identity(t,rs[t['id']]);parent=parents[t['content_item_id']]
            need(parent['airtable_record_id']==t['parent_rid'] and parent['content_profile_id']==t['content_profile_id'] and parent['production_request_id'] is None,'legacy_parent_identity')
            need(call('GET','production_request_outputs',{'platform_output_id':'eq.'+t['id'],'select':'id','limit':1},0)==[],'unexpected_request_lineage')
            all_slides[t['id']]=active(t);originals(t,all_slides[t['id']])
            for s in t['sources']:
                x=assets[s['record']];need(x['asset_name']==s['name'] and x['google_drive_file_id']==s['id'] and x['active'] is True and x['do_not_use'] is False and x['asset_status']=='Available' and x['media_class']=='Image' and x['rights']=='Owned' and x['profile']=='recT2rbKX3MF7cVFU','source_rights')
        need(call('GET','carousel_slides',{'airtable_record_id':'in.('+','.join(sid(t,i) for t in T for i in range(1,5))+')','select':'airtable_record_id','limit':13},0)==[],'deterministic_ids_already_exist')
        drive=GoogleDriveClient();uploader=R2UploadClient()
        from branding.watermark import FALLBACK_SMALL_WATERMARK_DRIVE_ID,apply_watermark_bytes
        from lettering.compositor import letter_jpeg_bytes
        mark,_=drive.download_file(FALLBACK_SMALL_WATERMARK_DRIVE_ID,timeout=60);m['drive_bytes']+=len(mark)
        need(0<len(mark)<=2*1024*1024,'watermark_budget')



        # Read a single bounded owner-visible history window for all proposed sources; no provider mutations.
        settings=batch('engagement_settings','airtable_record_id',list(SETTINGS.values()),'airtable_record_id,name:payload->>Setting_Name,source:payload->>source,active:payload->>Active,value:payload->>Setting_Value')
        creds={}
        for name,rid in SETTINGS.items():
            x=settings[rid];need(x['name']==name and x['source']=='pipeline' and str(x['active']).lower()=='true' and x['value'],'credential_identity');creds[name]=x['value']
        owner=creds['FACEBOOK_PAGE_ID'];version=creds['FACEBOOK_GRAPH_API_VERSION'];token=creds['FACEBOOK_PAGE_ACCESS_TOKEN']
        need(re.fullmatch(r'\d{6,30}',owner) and owner=='831080826745798' and re.fullmatch(r'v\d{1,2}\.\d',version),'provider_account')
        root='https://graph.facebook.com/'+version+'/'+owner
        graph_gets=0
        def graph(url,params=None):
            nonlocal graph_gets
            allowed();u=urlsplit(url);need(u.scheme=='https' and u.hostname=='graph.facebook.com' and not u.username and not u.password and u.path in (urlsplit(root).path,urlsplit(root+'/published_posts').path),'provider_read_scope')
            graph_gets+=1;need(graph_gets<=5,'provider_read_budget')
            with requests.get(url,params=params,headers={'Authorization':'Bearer '+token},timeout=30,allow_redirects=False) as res:
                need(res.status_code==200,'provider_read_incomplete');return res.json()
        need(graph(root,{'fields':'id'}).get('id')==owner,'owner_verified')
        url=root+'/published_posts';params={'fields':'id,created_time,message,full_picture,attachments{media_type,media,subattachments{media_type,media}}','since':str(int(instant('2026-11-12T00:00:00Z').timestamp())),'until':str(int(dt.datetime.now(dt.timezone.utc).timestamp())),'limit':100}
        posts=[];pages=0
        while url:
            need(pages<4,'provider_page_budget');data=graph(url,params);params=None;pages+=1
            need(isinstance(data.get('data'),list),'provider_posts_incomplete')
            for post in data['data']:
                need(str(post.get('id','')).startswith(owner+'_'),'provider_post_owner');posts.append(post)
            url=(data.get('paging') or {}).get('next')
        need(0<len(posts)<=400,'provider_post_count')
        allurls=set()
        for p0 in posts:
            urls,uncertain,photo=a.attachments(p0);need(not uncertain,'provider_attachment_incomplete')
            # Same scope as #5683. All captions, all photos, exclude only explicit video previews.
            items=(p0.get('attachments') or {}).get('data') or []
            if photo or not items or not all(str(z.get('media_type','')).lower() in ('video','video_inline','video_autoplay') and not z.get('subattachments') for z in items):
                allurls.update(urls)
        print('NYC_INVENTORY',len(posts),len(allurls),flush=True)
        need(0<len(allurls)<=900,'bounded_image_inventory')
        with ThreadPoolExecutor(max_workers=5) as pool:
            remote=list(pool.map(lambda u:a.fetch_img(u,False),sorted(allurls)))
        need(all(h is not None for h in remote),'provider_image_unavailable')
        prepared_by_id={};withheld={}
        for t in T:
            original_sources=t['sources'];chosen=[];fingers=[];finals=[]
            cap=a.norm(t['new_caption'])
            if any(any(a.norm(p0.get('message'))==v or a.norm(p0.get('message')).startswith(v[:115]) for v in (cap,a.norm(t['output_caption']))) for p0 in posts):
                withheld[t['output_number']]='caption_candidate';continue
            for src in original_sources:
                allowed();q.owner(drive,src['id']);data,_=drive.download_file(src['id'],timeout=60);m['drive_bytes']+=len(data)
                need(len(data)==src['bytes'] and hashlib.sha256(data).hexdigest()==src['sha256'] and m['drive_bytes']<=48*1024*1024,'reviewed_source_changed')
                with Image.open(io.BytesIO(data)) as im:
                    if im.width*im.height>24000000:
                        im.draft('RGB',(1350,1350))
                    if im.width*im.height>24000000:continue
                    original=ImageOps.exif_transpose(im)
                    full=io.BytesIO();original.convert('RGB').save(full,'JPEG',quality=95,subsampling=0)
                    if original.width<1080 or original.height<1350:continue
                    buf=io.BytesIO();ImageOps.fit(original.convert('RGB'),(1080,1350),method=Image.Resampling.LANCZOS).save(buf,'JPEG',quality=95,subsampling=0)
                    cropped=buf.getvalue();ng._image_proof(cropped)
                jpeg=letter_jpeg_bytes(ng._prepare_body_jpeg(cropped),src['label'])
                final=apply_watermark_bytes(jpeg,mark,output_format='jpeg');ng._image_proof(final)



                source_fp=a.fingerprints(full.getvalue());final_fp=a.fingerprints(final)
                if any(a.candidate(a.scores(f,h)) for f in (source_fp,a.fingerprints(cropped),final_fp) for h in remote+fingers):continue
                chosen.append(src);fingers.extend([source_fp,final_fp]);finals.append(final)
                if len(chosen)==4:break
            if len(chosen)!=4:
                withheld[t['output_number']]='fewer_than_four_distinct_photos';continue
            t['sources']=chosen;t['proof_run']=proof_run;t['proof']={'pages':pages,'posts':len(posts),'provider_images':len(remote),'image_unavailable':0,'incomplete_attachment_posts':0,'raw_and_final_comparison':True,'since':'2026-10-30','historical_nonpublication_proved':False}
            prepared=[]
            for i,(src,final) in enumerate(zip(chosen,finals),1):
                url,sha=ng._stage(uploader,final,t['parent_rid']);need(ng._image_proof(final)==sha,'final_media_hash')
                c=ng._clip({'asset_name':src['name'],'source_asset_id':src['record'],'source':'verified_owned_catalog_legacy_recovery','original_source_sha256':src['sha256']},i,src['record'],src['id'],url,sha,i==1);c['original_source_sha256']=src['sha256'];prepared.append(c);m['cdn_gets']+=1
            prepared_by_id[t['id']]=prepared
        # All source proof and static media staging precede any database change.
        for t in T:
            if t['id'] not in prepared_by_id:continue
            r=rs[t['id']];slides=all_slides[t['id']];prepared=prepared_by_id[t['id']]
            at=dt.datetime.now(dt.timezone.utc).isoformat();p,rows,archive=plans(t,r,prepared,slides,at)
            verify=batch('platform_outputs','id',[t['id']],'id,updated_at,do_not_publish,output_status,auto_publish_enabled')[t['id']]
            need(verify['updated_at']==r['updated_at'] and verify['do_not_publish'] is True and verify['auto_publish_enabled'] is False and verify['output_status']=='In Production','revision_drift')
            new=call('POST','carousel_slides',{'select':'airtable_record_id'},4,rows);need({x['airtable_record_id'] for x in new}=={sid(t,i) for i in range(1,5)},'new_slide_ack')
            for o in slides.values():
                ack=call('PATCH','carousel_slides',{'id':'eq.'+o['id'],'updated_at':'eq.'+o['updated_at'],'deleted_from_carousel':'eq.false','select':'id'},1,archive[o['id']]);need(ack==[{'id':o['id']}],'archive_cas_unconfirmed')
            t['active_count']=4;actual=active(t)
            need(set(actual)=={sid(t,i) for i in range(1,5)} and all(actual[x['airtable_record_id']]['fields']==x['fields'] for x in rows),'active_new_gallery_proof')
            hist=batch('carousel_slides','id',list(archive),'id,deleted_from_carousel,fields');need(all(hist[i]['deleted_from_carousel'] is True and hist[i]['fields']==v['fields'] for i,v in archive.items()),'approval_archive_retained')
            ack=call('PATCH','platform_outputs',{'id':'eq.'+t['id'],'updated_at':'eq.'+r['updated_at'],'do_not_publish':'eq.true','auto_publish_enabled':'eq.false','output_status':'eq.In Production','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,p);need(ack==[{'id':t['id']}],'output_cas_unconfirmed')
            after=batch('platform_outputs','id',[t['id']],'id,output_number,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,r:error_messages->'+RKEY+',p:error_messages->'+PREF+',dispatch:error_messages->>Studio_Publish_Dispatch_At,attempt:error_messages->>Publish_Attempt_Count')[t['id']]
            need(after['r']==p['error_messages'][RKEY] and after['p']==p['error_messages'][PREF] and after['output_status']=='Ready for Review' and after['review_status']=='Review Sent' and after['publish_status']=='Not Ready' and after['do_not_publish'] is False and after['auto_publish_enabled'] is False and not any(after.get(k) for k in ('scheduled_post_date','studio_scheduled_at','published_at','dispatch','attempt')),'final_readback')
            done.append(t['output_number']);print('WRIGLEY_REVIEW_READY='+str(t['output_number']),flush=True)
        print('WRIGLEY_OUTCOME='+compact({'outputs':done,'review_ready':len(done),'new_slides':4*len(done),'archived_slides':sum(len(t['old']) for t in T if t['output_number'] in done),'withheld':withheld,'provider_read':{'graph_gets':graph_gets,'posts':len(posts),'images':len(remote),'image_bytes':a.COUNTS['image_bytes']},'original_source_identities_retained':0,'replacement_source_identities':4*len(done),'provider_writes':0,'approval_writes':0,'schedule_writes':0,'video_renders':0,'db':m}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');p.add_argument('--qualifier');p.add_argument('--audit');p.add_argument('--proof-run',type=int,default=0);args=p.parse_args();selftest()
    if not args.self_test:main(args.qualifier,args.audit,args.proof_run)
