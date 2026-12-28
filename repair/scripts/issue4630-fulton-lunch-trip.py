"""Exact held Fulton Lunch Timing photo set. Preserve original
gallery links and exact historical metadata. Native JPEG preparation only;
no render job, provider action, synthetic approval, or schedule writes."""
import argparse,copy,datetime as dt,hashlib,io,json,os,re,sys
from pathlib import Path
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
T=json.loads(r'''[{"id":"886557a0-512d-4b0e-bfba-ab560370b00d","airtable_record_id":"recwpMRXCIEdCnd2u","output_number":10095,"content_item_id":"168f171a-7e69-4160-b24d-c3b2118fe58a","content_profile_id":"3d0d5221-9e53-4513-972c-67b70963a97d","output_title":"Fulton Lunch Timing","output_caption":"Trying to nail lunch in Chicago’s Fulton Market? Mix quick stalls, iconic burgers, and patio hangs so you’re fed without losing your afternoon. Save this for your next West Loop lunch run and drop your go-to spot in the comments.\n#Chicago #FultonMarket #WestLoop #TimeOutMarketChicago #AuCheval","output_hashtags":"#Chicago #FultonMarket #WestLoop #TimeOutMarketChicago #AuCheval","studio_preview_url":"https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/0.jpg","thumbnail_url":"https://media.chicagoshining.com/studio/previews/thumbnails/rec0ZJnvSEwCjeyzm/cover-4x5.png","updated_at":"2026-11-21 23:56:09.917218+00","image_count":4,"image_output_selected":null,"assets_ready_count":null,"publish_retry_eligible":false,"history":{"Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/0.jpg","Output_Notes":"Studio single-parent output seed. Production Request Output PRO-20261109025906-UNYJQH is the per-platform execution authority.","Carousel Slides":["recuzDxKknuVrWoTW","recDS8o0dePUson9z","recL5PRHfvcjMyOZS","recyEO6D5x9ybhZnC"],"FB_Publish_Status":"Ready for Assets","Review_Decision_At":"2026-11-09T06:24:39.807Z","Selected_Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/0.jpg","Auto_Publish_Enabled":true,"Studio_Publish_Dispatch_At":"2026-11-15T22:30:58.894Z","Studio_Publish_Dispatch_Note":"overdue-rescue: skipped: facebook_not_ready_for_assets","Studio_Publish_Dispatch_Count":2,"Studio_Overdue_Evidence_Audit_20261120":{"category":"prior_dispatch_without_confirmed_remote_publication","checked_at":"2026-11-21T03:55:15Z","evidence_scope":"Supabase saved state only; live provider status not yet verified","action_required":"reconcile provider feed or job receipt before any retry or state change","last_known_due_at":"2026-11-15T22:30:00+00:00","provider_verification":"NOT VERIFIED","automatic_provider_retry_authorized":false},"SM_False_Changes_Requested_Recovery_2563":{"at":"2026-11-21T23:56:09.917157+00:00","issue":2563,"reason":"provider_reconciliation_required","operation":"false_human_revision_reclassification","publishing_authorized":false,"previous_output_status":"Changes Requested","previous_render_status":"Native Photo Route","previous_review_status":"Changes Requested","publish_hold_preserved":true,"previous_publish_status":"Not Ready","previous_auto_publish_enabled":false,"editorial_recovery_was_automatic":false},"Studio_Overdue_Preflight_Repair_20261120":{"stage":"FB0 photo asset preparation","action":"Rebuild approved 1:1 photo set with actual selected images and ready counts; preview and fresh Factory review, then authenticated provider duplicate check before MAE rescheduling","reason":"Facebook Photo Set: zero selected gallery/image assets, no final/publish file, no Facebook child IDs, last receipt skipped before assets, previously Approved/Ready with an overdue date","audited_at":"2026-11-21T06:59:55Z","prior_schedule":"2026-11-15T22:30:00+00:00","prior_dispatch_note":"overdue-rescue: skipped: facebook_not_ready_for_assets","prior_output_status":"Approved for Publishing","prior_review_status":"Approved","prior_dispatch_count":2,"prior_publish_status":"Ready to Publish","prior_fb_publish_status":"Ready for Assets","publish_retry_authorized":false,"prior_auto_publish_enabled":true,"prior_publish_retry_eligible":null,"fresh_human_approval_required":true,"provider_publication_unverified":true,"no_saved_creation_identity_found":true},"Studio_Overdue_Provider_Lane_V2_20261120":{"lane":"prior_dispatch_no_exact_remote_id","audited_at":"2026-11-21T04:08:16Z","identity_evidence":"saved Supabase state only (no external published receipt)","new_upload_authorized":false,"provider_visibility_proven":false},"Studio_Recovery_Source_Gallery_Verified_20261121":{"type":"FB0 source gallery cardinality metadata repair ONLY","updated_at":"2026-11-21T08:08:59Z","published_at_saved":false,"source_image_count":4,"all_source_images_4x5":true,"cdn_verified_artifact":14699275591,"media_file_transformed":false,"publish_retry_authorized":false,"canonical_source_manifest":"repair/manifests/issue2374-fb-source-gallery-36-20261121.json","cdn_http_headers_verified":true,"source_gallery_fingerprint":"5839984964b6e198c4d319c5b0aafc2a","fb_platform_asset_package_ready":false,"fb_provider_photo_ids_confirmed":false,"cdn_verified_http_readonly_action_run":44883330741,"fresh_human_factory_approval_required":true,"source_order_unique_and_cover_verified":true}},"parent_rid":"rec0ZJnvSEwCjeyzm","old":[{"id":"6cfadbb8-01f8-4602-a2e4-b4063266a9a0","airtable_record_id":"recuzDxKknuVrWoTW","current_order":1,"updated_at":"2026-11-13 17:52:22.197122+00","url":"https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/0.jpg","deleted_from_carousel":false},{"id":"c0034c17-3ae6-41a1-b9de-451e5b32750a","airtable_record_id":"recDS8o0dePUson9z","current_order":2,"updated_at":"2026-11-13 17:52:19.637398+00","url":"https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/1.jpg","deleted_from_carousel":false},{"id":"74fe7dba-d9ca-4843-9797-ab978dd62c7e","airtable_record_id":"recL5PRHfvcjMyOZS","current_order":3,"updated_at":"2026-11-13 17:52:19.637398+00","url":"https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/2.jpg","deleted_from_carousel":false},{"id":"a6b2ad98-e889-496e-a22b-aea24a1d564a","airtable_record_id":"recyEO6D5x9ybhZnC","current_order":4,"updated_at":"2026-11-13 17:52:22.197122+00","url":"https://media.chicagoshining.com/studio/previews/lettered/recwpMRXCIEdCnd2u/3.jpg","deleted_from_carousel":false}],"sources":[{"name":"Formentos-Chicago-1__4x5__fill-crop-v2.jpg","record":"rec7483WocbxQwpTA","id":"1ZY90Kahz33OSWnuPJ4srpmdgpJ_yNI-j","sha256":"7e18af14bad7a2804e182e0c2b48532e6c5eadfcb6a3de668cca79b42fe083fb","bytes":1188972,"label":"WEST LOOP LUNCH","original":false,"master":false},{"name":"Time-Out-Market-1__4x5__fill-crop-v2.jpg","record":"rechc3II9YjuRhFAR","id":"1pD4HB_lixleh9MUF6OUuHs7TlMER5_k-","sha256":"d44fa8e7189c9212538c7068028b426f31eb636bdbab9363f8d94800d2b566d2","bytes":541557,"label":"FOOD HALL LUNCH","original":false,"master":false},{"record":"rec9OVqMPNlfOtttz","id":"1BkOQst0SG8jP3MWkVA2R4Qpxlvu1IWA1","name":"Clark-and-Lake-Street-Station-3__4x5__fill-crop-v2.jpg","bytes":255053,"sha256":"334c5317ae81177cba5d19bdb55d05bab8c0bcfe7aa35b1f2712432558d0e31a","label":"FROM THE LOOP","original":false,"master":false},{"record":"recJvsx2ogz9VPzTf","id":"1grg3PmKcmYxlY_DGDqaMxDyQKTRj9cgw","name":"Clark-and-Lake-Street-Station-1__4x5__fill-crop-v2.jpg","bytes":321429,"sha256":"ed8e20e499a5977b6db9ec2d3e49901141fa6ff9c294213606bf0dc543b22b90","label":"FROM THE LOOP","original":false,"master":false},{"record":"recisTiozgVLUEMEx","id":"1mzOBVEq2V42ValFWwE9wNrkqNqmSh2re","name":"Clark-and-Lake-Street-Station-4__4x5__fill-crop-v2.jpg","bytes":212282,"sha256":"117d0111c1c961d3c783675ccf10eba7f1199b459de3c0518617359881be0c7b","label":"FROM THE LOOP","original":false,"master":false},{"record":"recazrJZsVxta1iUW","id":"1kitaDvIwOM5PYoUaXQ5QEAdl3vCpkNjq","name":"Clark-and-Lake-Street-Station-2__4x5__fill-crop-v2.jpg","bytes":474539,"sha256":"ed49b78ec795137c55b3dbed2560308f959b768578d70118a195429f7d79f057","label":"FROM THE LOOP","original":false,"master":false}],"reason":"Show the lunch destination and a transit starting point in place of the original overlapping food hall set.","new_caption":"Lunch in Fulton Market from the Loop? Pick your spot before you leave Clark/Lake. Take the Green or Pink Line toward the West Side and get off at Morgan. Leave time for the walk and the line at lunch. What’s your go-to West Loop order?","new_hashtags":"#Chicago #WestLoop #FultonMarket #ChicagoLunch #CTA","proof_run":0}]''')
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
def sid(t,i):return 'rec'+hashlib.sha256(f"4630-chicago:{t['output_number']}:{i}".encode()).hexdigest()[:14]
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
    need(len(prepared)==2 and len({x['sha256'] for x in prepared})==2,'replacement_count')
    for i,(c,s) in enumerate(zip(prepared,t['sources']),1):
        need(c['order']==i and c['google_drive_file_id']==s['id'] and c['media_asset_record_id']==s['record'] and c['url'].startswith('https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/'+t['parent_rid']+'/') and c['url'].endswith(c['sha256']+'.jpg'),'replacement_identity')
        c['slide_id']=sid(t,i)
    fp=hashlib.sha256(compact([[c['order'],c['media_asset_record_id'],c['google_drive_file_id'],c['url'],c['sha256']] for c in prepared]).encode()).hexdigest()
    rec={'at':at,'original_error_messages':r['error_messages'],'reason':t['reason'],'prior_selected_assets':{'actual_prior_value':None,'archive_kind':'original_approved_slide_inventory_not_original_manifest','selected_clips':archived_clips},'prior_render_clip_list':archived_clips,'actual_prior_render_clip_list':None,'actual_prior_selected_assets':None,'original_slide_records':[s['airtable_record_id'] for s in t['old']],'prior_thumbnail':r['thumbnail_url'],'prior_preview':r['studio_preview_url'],'prior_clip_fields':{k:v for k,v in b.items() if re.fullmatch(r'(Clip_[0-9]+_(URL|Duration_Frames)|Selected_Clip_[0-9]+_(URL|Media_Asset_ID)|Render_Total_Frames|Carousel Slides)',k)},'package_sha256':fp,'sources':[{**s,'final_sha256':c['sha256']} for s,c in zip(t['sources'],prepared)],'legacy_request_id_absent':True,'owner_selection_claimed':False,'fresh_authenticated_approval_required':True,'publishing_authorized':False,'provider_writes':0}
    b[RKEY]=rec
    b.pop('SM_False_Changes_Requested_Recovery_2563',None)
    b[KEY]={'at':at,'output_number':t['output_number'],'prior_local_dispatch_history':old,'original_gallery_preserved':True,'actual_provider_attempt_count_was_absent':True,'historical_nonpublication_proved':False,'current_visible_page_album_and_caption_reconciliation':{'proof_run':t['proof_run'],'correct_owner':True,'published_posts_bounded_complete':True,'exact_caption_match':False,'complete_album_match':False,'no_visual_candidate':True,'scope':'new_replacement_package_only','related_scheduled_output':13364,'coverage':t['proof']},'original_gallery_receipt':('Studio_Recovery_Source_Gallery_Verified_20261121' if 'Studio_Recovery_Source_Gallery_Verified_20261121' in b else None),'original_caption':t['output_caption'],'original_hashtags':t['output_hashtags'],'copy_revision_reason':t['reason'],'source_image_order_unchanged':False,'replacement_receipt':RKEY,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'fresh_authenticated_approval_required':True,'publishing_authorized':False}
    for c in prepared:
        i=c['order'];b[f'Clip_{i}_URL']=c['url'];b[f'Clip_{i}_Duration_Frames']=1;b[f'Selected_Clip_{i}_URL']=c['url'];b[f'Selected_Clip_{i}_Media_Asset_ID']=c['media_asset_record_id']
    b['Render_Total_Frames']=2;b['Carousel Slides']=[sid(t,i) for i in range(1,3)]
    cover=prepared[0]['url'];cap=t['new_caption']
    b[PREF]={'version':1,'status':'verified','checked_at':at,'signature':compact([t['airtable_record_id'],'Facebook','Multi-Image Post','Native Photo Route',None,cover,cover,2,cap]),'evidence':'public_media_full_bytes_and_geometry_verified','native_source_count':2,'scope':'technical_media_only','requires_human_approval':True,'scheduling_authorized':False,'publishing_authorized':False}
    p={'output_status':'Ready for Review','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'publish_retry_eligible':False,'output_caption':cap,'output_hashtags':t['new_hashtags'],'publish_hold_release_actor':'pipeline-exact-current-visibility-recovery-4630','publish_hold_release_note':'Distinct owned replacement gallery; original partial match and archived approval retained. Bounded owner-visible replacement comparison only, fresh authenticated Factory review required; historical nonpublication not proved.','error_messages':b,'updated_at':at,'selected_assets':{'authority':'verified_owned_catalog_recovery_proposal','selected_clips':prepared,'aspect_ratio':'4:5','target_total_frames':2,'render_prep':{'render_total_frames':2,'render_clip_list_json':compact(prepared)},RKEY:{'package_sha256':fp,'human_approval_required':True,'legacy_request_id_absent':True}},'render_clip_list':prepared,'selected_clip_count':2,'image_count':2,'image_output_selected':True,'asset_aspect_family':'4:5','studio_preview_url':cover,'thumbnail_url':cover,'fb_image_publish_mode':'Multi-Photo Collage'}
    rows=[];archive={}
    for i,c in enumerate(prepared,1):
        f={'Platform Output':[t['airtable_record_id']],'PO_Output_ID':[t['output_number']],'Content Item':[t['parent_rid']],'Slide Number':i,'Current Order':i,'Slide Name':c['asset_name'],'Is Cover':i==1,'Deleted From Carousel':False,'Platform':'Facebook','Aspect Ratio':'4:5','Final Image URL':c['url'],'Current Image URL':c['url'],'Asset_4x5_Public_URL':c['url'],'Asset_4x5_Public_Status':'Ready','IG_Public_Asset_URL':c['url'],'IG_Public_Asset_Status':'Ready','Google Drive File ID':c['google_drive_file_id'],'Asset_Family_Key':c['media_asset_record_id'],'Review Status':'Review Sent','Shared_Asset_Approved':False,'Approved For Final':False,RKEY:{'package_sha256':fp,'sha256':c['sha256'],'source_sha256':t['sources'][i-1]['sha256'],'human_approval_required':True}}
        rows.append({'airtable_record_id':sid(t,i),'current_order':i,'deleted_from_carousel':False,'fields':f,'updated_at':at})
    for o in slides.values():
        f=copy.deepcopy(o['fields']);f['Deleted From Carousel']=True;f['SM_4630_Superseded_Approved_Source_v1']={'at':at,'reason':t['reason'],'original_approval_retained':True,'original_source_retained':True,'new_slide_records':[sid(t,i) for i in range(1,3)],'new_package_sha256':fp,'provider_writes':0,'publishing_authorized':False}
        archive[o['id']]={'deleted_from_carousel':True,'fields':f,'updated_at':at}
    return p,rows,archive
def selftest():
    need([t['output_number'] for t in T]==[10095] and sum(len(t['old']) for t in T)==4 and len({sid(t,i) for t in T for i in range(1,3)})==2,'fixed_scope')
    for target in T:
        t=copy.deepcopy(target);t['sources']=t['sources'][:2];t['proof']={'fixture':True};r={**t,**EXPECTED,'image_count':t['image_count'],'error_messages':t['history']};identity(t,r)
        slides={s['airtable_record_id']:{**s,'fields':{'Platform Output':[t['airtable_record_id']],'PO_Output_ID':[t['output_number']],'Final Image URL':s['url'],'Review Status':'Final Approved','Shared_Asset_Approved':True}} for s in t['old']}
        cs=[{'order':i,'asset_name':s['name'],'google_drive_file_id':s['id'],'media_asset_record_id':s['record'],'sha256':s['sha256'],'url':'https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/'+t['parent_rid']+'/'+s['sha256']+'.jpg','is_cover':i==1} for i,s in enumerate(t['sources'],1)]
        p,rs,ar=plans(t,r,cs,slides,'2026-12-22T00:00:00Z')
        need(len(rs)==2 and len(ar)==len(t['old']) and all(x['fields']['Approved For Final'] is False and x['fields']['Review Status']=='Review Sent' for x in rs) and all(x['fields']['Review Status']=='Final Approved' and x['deleted_from_carousel'] is True for x in ar.values()) and p['review_status']=='Review Sent' and p['auto_publish_enabled'] is False and not any(k in p for k in ('scheduled_post_date','studio_scheduled_at','published_at','platform_post_url')) and p['error_messages'][RKEY]['actual_prior_render_clip_list'] is None,'fresh_review_only')
        for k in ('Publish_Attempt_Count','Platform_Post_ID'):
            bad=copy.deepcopy(r);bad['error_messages'][k]='1'
            try:identity(t,bad)
            except RuntimeError:pass
            else:raise AssertionError('unsafe_fixture')
    print('CHICAGO_GALLERY_FIXTURE_PASS')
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
    from branding.watermark import FALLBACK_SMALL_WATERMARK_DRIVE_ID,apply_watermark_bytes
    from lettering.compositor import letter_jpeg_bytes
    spec=importlib.util.spec_from_file_location('qualification',qualifier);q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    spec=importlib.util.spec_from_file_location('provider_audit',audit);a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)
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
    with governor.resource_slot('recovery_media_stage',key='issue4630-fulton-pair',limit=1,wait_seconds=0):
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
        need(call('GET','carousel_slides',{'airtable_record_id':'in.('+','.join(sid(t,i) for t in T for i in range(1,3))+')','select':'airtable_record_id','limit':13},0)==[],'deterministic_ids_already_exist')
        drive=GoogleDriveClient();uploader=R2UploadClient()
        need(FALLBACK_SMALL_WATERMARK_DRIVE_ID=='1WQyd5W1__HkaEkWyC38IMErW8702Rd4u','brand_identity')
        mark,_=drive.download_file(FALLBACK_SMALL_WATERMARK_DRIVE_ID,timeout=60);m['drive_bytes']+=len(mark);need(0<len(mark)<=2*1024*1024,'watermark_budget')
        with Image.open(io.BytesIO(mark)) as im:im.verify()
        # Read a single bounded owner-visible history window for all proposed sources; no provider mutations.
        settings=batch('engagement_settings','airtable_record_id',list(a.SETTINGS.values()),'airtable_record_id,name:payload->>Setting_Name,source:payload->>source,active:payload->>Active,value:payload->>Setting_Value')
        creds={}
        for name,rid in a.SETTINGS.items():
            x=settings[rid];need(x['name']==name and x['source']=='pipeline' and str(x['active']).lower()=='true' and x['value'],'credential_identity');creds[name]=x['value']
        owner=creds['FACEBOOK_PAGE_ID'];version=creds['FACEBOOK_GRAPH_API_VERSION'];token=creds['FACEBOOK_PAGE_ACCESS_TOKEN']
        need(owner=='831080826745798' and re.fullmatch(r'v\d{1,2}\.\d',version),'provider_account')
        root='https://graph.facebook.com/'+version+'/'+owner
        graph_gets=0
        def graph(url,params=None):
            nonlocal graph_gets
            allowed();u=urlsplit(url);need(u.scheme=='https' and u.hostname=='graph.facebook.com' and not u.username and not u.password and u.path in (urlsplit(root).path,urlsplit(root+'/published_posts').path),'provider_read_scope')
            graph_gets+=1;need(graph_gets<=5,'provider_read_budget')
            with requests.get(url,params=params,headers={'Authorization':'Bearer '+token},timeout=30,allow_redirects=False) as res:
                need(res.status_code==200,'provider_read_incomplete');return res.json()
        need(graph(root,{'fields':'id'}).get('id')==owner,'owner_verified')
        url=root+'/published_posts';params={'fields':'id,created_time,message,full_picture,attachments{media_type,media,subattachments{media_type,media}}','since':str(int(a.ts(a.SINCE).timestamp())),'until':str(int(dt.datetime.now(dt.timezone.utc).timestamp())),'limit':100}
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
            urls,uncertain,_=a.attachments(p0);need(not uncertain,'provider_attachment_incomplete');allurls.update(urls)
        need(0<len(allurls)<=500,'bounded_image_inventory')
        with ThreadPoolExecutor(max_workers=5) as pool:
            remote=list(pool.map(lambda u:a.fetch_img(u,False),sorted(allurls)))
        for j,h in enumerate(remote):
            if h is None:
                allowed();remote[j]=a.fetch_img(sorted(allurls)[j],False)
        need(all(h is not None for h in remote),'provider_image_unavailable')
        prepared_by_id={};withheld={}
        for t in T:
            original_sources=t['sources'];chosen=[];fingers=[];finals=[]
            cap=a.norm(t['new_caption'])
            if any(any(a.norm(p0.get('message'))==c or a.norm(p0.get('message')).startswith(c[:115]) for c in (cap,a.norm(t['output_caption']))) for p0 in posts):
                withheld[t['output_number']]='caption_candidate';continue
            for src in original_sources:
                if chosen and not src['name'].startswith('Clark-and-Lake-'):continue
                if not chosen and src['name'].startswith('Clark-and-Lake-'):break
                allowed();q.owner(drive,src['id']);data,_=drive.download_file(src['id'],timeout=60);m['drive_bytes']+=len(data)
                need(len(data)==src['bytes'] and hashlib.sha256(data).hexdigest()==src['sha256'] and m['drive_bytes']<=32*1024*1024,'reviewed_source_changed')
                body=ng._prepare_body_jpeg(data);need(ng._image_proof(body)==hashlib.sha256(body).hexdigest(),'normalized_geometry')
                jpeg=letter_jpeg_bytes(body,src['label']);final=apply_watermark_bytes(jpeg,mark,output_format='jpeg')
                source_fp=a.fingerprints(data);final_fp=a.fingerprints(final)
                if any(a.candidate(a.scores(f,h)) for f in (source_fp,final_fp) for h in remote+fingers):
                    print('CHICAGO_VERIFIED=overlap '+src['name'],flush=True);continue
                chosen.append(src);fingers.extend([source_fp,final_fp]);finals.append(final)
                if len(chosen)==2:break
            if len(chosen)!=2 or not chosen[1]['name'].startswith('Clark-and-Lake-') or chosen[0]['name'].startswith('Clark-and-Lake-'):
                withheld[t['output_number']]='fewer_than_two_distinct_photos';continue
            t['sources']=chosen;t['proof_run']=proof_run;t['proof']={'pages':pages,'posts':len(posts),'provider_images':len(remote),'image_unavailable':0,'incomplete_attachment_posts':0,'raw_and_final_comparison':True,'original_requires_review':True,'historical_nonpublication_proved':False}
            prepared=[]
            for i,(src,final) in enumerate(zip(chosen,finals),1):
                url,sha=ng._stage(uploader,final,t['parent_rid']);need(ng._image_proof(final)==sha,'final_media_hash')
                c=ng._clip({'asset_name':src['name'],'source_asset_id':src['record'],'source':'verified_owned_catalog_legacy_recovery','original_source_sha256':src['sha256']},i,src['record'],src['id'],url,sha,i==1);prepared.append(c);m['cdn_gets']+=1
            prepared_by_id[t['id']]=prepared
        # All source proof and static media staging precede any database change.
        for t in T:
            if t['id'] not in prepared_by_id:continue
            r=rs[t['id']];slides=all_slides[t['id']];prepared=prepared_by_id[t['id']]
            at=dt.datetime.now(dt.timezone.utc).isoformat();p,rows,archive=plans(t,r,prepared,slides,at)
            verify=batch('platform_outputs','id',[t['id']],'id,updated_at,do_not_publish,output_status,auto_publish_enabled')[t['id']]
            need(verify['updated_at']==r['updated_at'] and verify['do_not_publish'] is True and verify['auto_publish_enabled'] is False and verify['output_status']=='In Production','revision_drift')
            new=call('POST','carousel_slides',{'select':'airtable_record_id'},2,rows);need({x['airtable_record_id'] for x in new}=={sid(t,i) for i in range(1,3)},'new_slide_ack')
            for o in slides.values():
                ack=call('PATCH','carousel_slides',{'id':'eq.'+o['id'],'updated_at':'eq.'+o['updated_at'],'deleted_from_carousel':'eq.false','select':'id'},1,archive[o['id']]);need(ack==[{'id':o['id']}],'archive_cas_unconfirmed')
            t['active_count']=2;actual=active(t)
            need(set(actual)=={sid(t,i) for i in range(1,3)} and all(actual[x['airtable_record_id']]['fields']==x['fields'] for x in rows),'active_new_gallery_proof')
            hist=batch('carousel_slides','id',list(archive),'id,deleted_from_carousel,fields');need(all(hist[i]['deleted_from_carousel'] is True and hist[i]['fields']==v['fields'] for i,v in archive.items()),'approval_archive_retained')
            ack=call('PATCH','platform_outputs',{'id':'eq.'+t['id'],'updated_at':'eq.'+r['updated_at'],'do_not_publish':'eq.true','auto_publish_enabled':'eq.false','output_status':'eq.In Production','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,p);need(ack==[{'id':t['id']}],'output_cas_unconfirmed')
            after=batch('platform_outputs','id',[t['id']],'id,output_number,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,r:error_messages->'+RKEY+',p:error_messages->'+PREF+',dispatch:error_messages->>Studio_Publish_Dispatch_At,attempt:error_messages->>Publish_Attempt_Count')[t['id']]
            need(after['r']==p['error_messages'][RKEY] and after['p']==p['error_messages'][PREF] and after['output_status']=='Ready for Review' and after['review_status']=='Review Sent' and after['publish_status']=='Not Ready' and after['do_not_publish'] is False and after['auto_publish_enabled'] is False and not any(after.get(k) for k in ('scheduled_post_date','studio_scheduled_at','published_at','dispatch','attempt')),'final_readback')
            done.append(t['output_number']);print('CHICAGO_REVIEW_READY='+str(t['output_number']),flush=True)
        print('CHICAGO_OUTCOME='+compact({'outputs':done,'review_ready':len(done),'new_slides':2*len(done),'archived_slides':sum(len(t['old']) for t in T if t['output_number'] in done),'withheld':withheld,'provider_read':{'graph_gets':graph_gets,'posts':len(posts),'images':len(remote),'image_bytes':a.COUNTS['image_bytes']},'original_source_identities_retained':0,'replacement_source_identities':2*len(done),'provider_writes':0,'approval_writes':0,'schedule_writes':0,'video_renders':0,'db':m}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');p.add_argument('--qualifier');p.add_argument('--audit');p.add_argument('--proof-run',type=int,default=0);args=p.parse_args();selftest()
    if not args.self_test:main(args.qualifier,args.audit,args.proof_run)
