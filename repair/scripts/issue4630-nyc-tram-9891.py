"""One NYC Facebook repair #9891. Preserve original
gallery links and exact historical metadata. Native JPEG preparation only;
no render job, provider action, synthetic approval, or schedule writes."""
import argparse,copy,datetime as dt,hashlib,io,json,os,re,sys
from pathlib import Path
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
T=json.loads(r'''[{"output_number":9891,"id":"484b97f4-559c-48d0-9e82-d6b054c2704c","airtable_record_id":"recsSnG7KWnCcM5h2","content_item_id":"bff50fe9-6180-4930-ab07-198be07c2193","content_profile_id":"63c2e81b-0cd1-423d-a033-11366e69bdee","output_title":"Roosevelt Tram Mini Plan","output_caption":"A quick NYC micro-itinerary built around the Roosevelt Island Tram: glide over the East River, explore parks and architecture, catch sweeping skyline views, and cruise back by ferry. Perfect for a laid‑back afternoon with big city moments. Save this for your next Midtown escape and tell us what you’d add!\n#NewYorkCity #RooseveltIsland #RooseveltTram #FourFreedomsPark #NYCFerry","output_hashtags":"#NewYorkCity #RooseveltIsland #RooseveltTram #FourFreedomsPark #NYCFerry","updated_at":"2026-11-21 23:56:09.865319+00","platform":"Facebook","platform_output_type":"Facebook Photo Set","studio_output_type":"Multi-Image Post","output_status":"In Production","review_status":null,"publish_status":"Not Ready","render_status":"Native Photo Route","do_not_publish":true,"auto_publish_enabled":false,"selected_clip_count":8,"image_count":8,"aspect_ratio":"4:5","image_output_selected":null,"assets_ready_count":null,"publish_retry_eligible":false,"studio_preview_url":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/0.jpg","thumbnail_url":"https://media.chicagoshining.com/studio/previews/thumbnails/recC7iONGqZopARcv/cover-4x5.png","production_approved_at":null,"platform_post_url":null,"published_at":null,"studio_scheduled_at":null,"publish_hold_reason":null,"history":{"Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/0.jpg","Output_Notes":"Studio single-parent output seed. Production Request Output PRO-20261106095204-HMX0BR is the per-platform execution authority.","Carousel Slides":["rec5f0RfVg6S3PBRp","recO8v3HnGJfQIlXa","recFpU8gBOtvg1G5c","rec6V4c7VhmBFTKi9","recNvcbkSfz3WCaVR","rechaHC6CA8NValt1","recPKRXSahwBMlzxa","recswWTS3oaFWakJd"],"FB_Publish_Status":"Ready for Assets","Review_Decision_At":"2026-11-06T12:46:42.666Z","Publish_Error_Stage":"RESCUE_SKIP","Selected_Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/0.jpg","Auto_Publish_Enabled":true,"Publish_Error_Message":"overdue-rescue: skipped: facebook_not_ready_for_assets","Studio_Publish_Dispatch_At":"2026-11-20T10:31:30.668Z","Studio_Publish_Dispatch_Note":"overdue-rescue: skipped: facebook_not_ready_for_assets","Studio_Publish_Dispatch_Count":2,"Studio_Overdue_Evidence_Audit_20261120":{"category":"prior_dispatch_without_confirmed_remote_publication","checked_at":"2026-11-21T03:55:15Z","evidence_scope":"Supabase saved state only; live provider status not yet verified","action_required":"reconcile provider feed or job receipt before any retry or state change","last_known_due_at":"2026-11-20T10:30:00+00:00","provider_verification":"NOT VERIFIED","automatic_provider_retry_authorized":false},"SM_False_Changes_Requested_Recovery_2563":{"at":"2026-11-21T23:56:09.865259+00:00","issue":2563,"reason":"provider_reconciliation_required","operation":"false_human_revision_reclassification","publishing_authorized":false,"previous_output_status":"Changes Requested","previous_render_status":"Native Photo Route","previous_review_status":"Changes Requested","publish_hold_preserved":true,"previous_publish_status":"Not Ready","previous_auto_publish_enabled":false,"editorial_recovery_was_automatic":false},"Studio_Overdue_Preflight_Repair_20261120":{"stage":"FB0 photo asset preparation","action":"Rebuild approved 1:1 photo set with actual selected images and ready counts; preview and fresh Factory review, then authenticated provider duplicate check before MAE rescheduling","reason":"Facebook Photo Set: zero selected gallery/image assets, no final/publish file, no Facebook child IDs, last receipt skipped before assets, previously Approved/Ready with an overdue date","audited_at":"2026-11-21T06:59:55Z","prior_schedule":"2026-11-20T10:30:00+00:00","prior_dispatch_note":"overdue-rescue: skipped: facebook_not_ready_for_assets","prior_output_status":"Approved for Publishing","prior_review_status":"Approved","prior_dispatch_count":2,"prior_publish_status":"Ready to Publish","prior_fb_publish_status":"Ready for Assets","publish_retry_authorized":false,"prior_auto_publish_enabled":true,"prior_publish_retry_eligible":null,"fresh_human_approval_required":true,"provider_publication_unverified":true,"no_saved_creation_identity_found":true},"Studio_Overdue_Provider_Lane_V2_20261120":{"lane":"prior_dispatch_no_exact_remote_id","audited_at":"2026-11-21T04:08:16Z","identity_evidence":"saved Supabase state only (no external published receipt)","new_upload_authorized":false,"provider_visibility_proven":false},"Studio_Recovery_Source_Gallery_Verified_20261121":{"type":"FB0 source gallery cardinality metadata repair ONLY","updated_at":"2026-11-21T08:08:59Z","published_at_saved":false,"source_image_count":8,"all_source_images_4x5":true,"cdn_verified_artifact":14699275591,"media_file_transformed":false,"publish_retry_authorized":false,"canonical_source_manifest":"repair/manifests/issue2374-fb-source-gallery-36-20261121.json","cdn_http_headers_verified":true,"source_gallery_fingerprint":"5497899bfa6d83d5737a4820bc0a1e98","fb_platform_asset_package_ready":false,"fb_provider_photo_ids_confirmed":false,"cdn_verified_http_readonly_action_run":44883330741,"fresh_human_factory_approval_required":true,"source_order_unique_and_cover_verified":true}},"parent_rid":"recC7iONGqZopARcv","old":[{"id":"d2131eea-b862-457e-a3b5-dd60971b4a90","airtable_record_id":"rec5f0RfVg6S3PBRp","current_order":1,"updated_at":"2026-11-13T17:52:19.637398+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/0.jpg","deleted_from_carousel":false},{"id":"23db395a-08d5-4c29-9c1b-cb6648d0ec8f","airtable_record_id":"recO8v3HnGJfQIlXa","current_order":2,"updated_at":"2026-11-13T17:52:19.637398+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/1.jpg","deleted_from_carousel":false},{"id":"9e11013a-fcd4-4026-a1ac-c5eddbe0ccbb","airtable_record_id":"recFpU8gBOtvg1G5c","current_order":3,"updated_at":"2026-11-13T17:52:19.637398+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/2.jpg","deleted_from_carousel":false},{"id":"5f5346ae-9c3c-466b-b053-9ce451ba2543","airtable_record_id":"rec6V4c7VhmBFTKi9","current_order":4,"updated_at":"2026-11-13T17:52:19.637398+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/3.jpg","deleted_from_carousel":false},{"id":"603a21c1-2375-4edb-942d-d4bc7ff75335","airtable_record_id":"recNvcbkSfz3WCaVR","current_order":5,"updated_at":"2026-11-13T17:52:19.637398+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/4.jpg","deleted_from_carousel":false},{"id":"88e2c656-aea7-4d99-b027-d514674c1cc5","airtable_record_id":"rechaHC6CA8NValt1","current_order":6,"updated_at":"2026-11-13T17:52:22.197122+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/5.jpg","deleted_from_carousel":false},{"id":"6c68718e-675e-4eba-b3f0-935d7bc18ece","airtable_record_id":"recPKRXSahwBMlzxa","current_order":7,"updated_at":"2026-11-13T17:52:19.637398+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/6.jpg","deleted_from_carousel":false},{"id":"bf5e5939-2a8f-4ae6-9027-a23a9fac62f9","airtable_record_id":"recswWTS3oaFWakJd","current_order":8,"updated_at":"2026-11-13T17:52:22.197122+00:00","url":"https://media.chicagoshining.com/studio/previews/lettered/recsSnG7KWnCcM5h2/7.jpg","deleted_from_carousel":false}],"sources":[{"name":"Roosevelt-Island-Tram-6__4x5__fill-crop-v2.jpg","record":"recbSOxcETGsTQDeK","id":"1duRsMcTcA4MdFOnp7Rd8nLY3mu2JJZUU","sha256":"bd981b87141ade730ebf35819f4e8838f121b983665e1c5e957679ab039a5fbc","bytes":216553,"url":"https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/recpbC3jF58j4vjYn/16a492ee42e8193c317f21c5f5b73e91f7f449652ea319340d51f861478999f1.jpg","final":"16a492ee42e8193c317f21c5f5b73e91f7f449652ea319340d51f861478999f1"},{"name":"Roosevelt-Island-Tram-5__4x5__fill-crop-v2.jpg","record":"recvfax57XeCBuwd9","id":"1r_WL-YBcM9eo5tJSzEzrOc-LyHgWE9Q1","sha256":"64b80af8cc5af3a1d6679660b858f0094ce74f282f8b529ee75191fbae8cf695","bytes":371946,"url":"https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/recpbC3jF58j4vjYn/08b0b345d4bba65cc2dcaa58779e06e63820cb54adc7d737383ef4df5fdc4330.jpg","final":"08b0b345d4bba65cc2dcaa58779e06e63820cb54adc7d737383ef4df5fdc4330"},{"name":"Roosevelt-Island-Tram-1__4x5__fill-crop-v2.jpg","record":"reccjNwThP3ibW3KT","id":"128SP21Wob6aqnJStAyIg4QSTufl5TVSL","sha256":"241ec94eb828d9392393d6844e2cefe3d2b25fbbda763785d0265e5b3cd3cb5e","bytes":191682,"url":"https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/recpbC3jF58j4vjYn/94a2c574b7a5a0446b3284fbf6f7e719db810a0a95c7b256a0fdf84b66595831.jpg","final":"94a2c574b7a5a0446b3284fbf6f7e719db810a0a95c7b256a0fdf84b66595831"},{"name":"Roosevelt-Island-Tram-4__4x5__fill-crop-v2.jpg","record":"recIHCtJE7rf1zuuP","id":"1qGqMsTF6ARopnpskv7NGMp0Pt6Ts9Z4H","sha256":"f9556792384a4ca60421860006038037959bffaa6405306378b51b93cd4a6ca3","bytes":294745,"url":"https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/recpbC3jF58j4vjYn/b31a8af17a2d495d3c6cbe22e157445bd4bc2af3f043c9eae783cea1a1fac364.jpg","final":"b31a8af17a2d495d3c6cbe22e157445bd4bc2af3f043c9eae783cea1a1fac364"}],"new_hashtags":"#NYC #RooseveltIsland #EastRiver #RooseveltIslandTram","new_caption":"Start in Manhattan, ride the Roosevelt Island Tram across the East River, then take a walk along the waterfront. Look back at the Queensboro Bridge from the island for a different view of the crossing. Which side has your favorite skyline view?\n#NYC #RooseveltIsland #EastRiver #RooseveltIslandTram","reason":"Replace Gantry Plaza images with four verified Roosevelt Island Tram images from the same NYC profile. Independent Facebook comparison and fresh review required.","proof_run":0}]''')
SETTINGS={'FACEBOOK_GRAPH_API_VERSION':'rec9GezMFUC7UMGf9','NYC_FACEBOOK_PAGE_ACCESS_TOKEN':'rec0RcNPp5mCV7kYk','NYC_FACEBOOK_PAGE_ID':'rec6hn6V2xR6k877V'}
KEY='SM_4630_Current_Visibility_Review_Handoff_v1'
RKEY='SM_4630_Legacy_Owned_Replacement_v1'
PREF='SM_Scheduling_Approval_Preflight_v1'
LIMIT={'calls':64,'rows':160,'bytes':512*1024}
def need(ok,why):
    if not ok:raise RuntimeError(why)
def compact(v):return json.dumps(v,ensure_ascii=False,separators=(',',':'))
def instant(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00'))
EXPECTED={'platform':'Facebook','platform_output_type':'Facebook Photo Set','studio_output_type':'Multi-Image Post','aspect_ratio':'4:5','output_status':'In Production','render_status':'Native Photo Route','publish_status':'Not Ready','do_not_publish':True,'auto_publish_enabled':False,'selected_clip_count':8,'image_count':4,'publish_retry_eligible':False,'selected_assets':None,'render_clip_list':None,'image_output_selected':None,'assets_ready_count':None}
EMPTY=('review_status','fb_publish_status','publish_hold_reason','publish_hold_source','publish_hold_set_at','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','published_at','platform_post_url','platform_publish_response','platform_publish_response_text','publish_asset_url','test_run_id','production_approved_at','final_file_url','publish_next_retry_at')
STALE=('FB_Publish_Status','Review_Decision_At','Auto_Publish_Enabled','Studio_Publish_Dispatch_At','Studio_Publish_Dispatch_Note','Studio_Publish_Dispatch_Count','Publish_Error_Stage','Publish_Error_Message')
def identity(t,r):
    need(all(r.get(k)==(t['image_count'] if k=='image_count' else v) for k,v in EXPECTED.items()) and all(r.get(k)==t[k] for k in ('id','airtable_record_id','output_number','content_item_id','content_profile_id','output_title','output_caption','output_hashtags','studio_preview_url','thumbnail_url')) and instant(r['updated_at'])==instant(t['updated_at']),'exact_revision_or_state_changed')
    need(not any(r.get(k) for k in EMPTY),'new_hold_provider_schedule')
    b=r['error_messages']
    need(b==t['history'] and b['Studio_Overdue_Preflight_Repair_20261120']['no_saved_creation_identity_found'] is True and b['Studio_Overdue_Preflight_Repair_20261120']['prior_dispatch_count']==2 and b['Studio_Publish_Dispatch_Note']=='overdue-rescue: skipped: facebook_not_ready_for_assets' and b['Studio_Overdue_Provider_Lane_V2_20261120']['lane']=='prior_dispatch_no_exact_remote_id','existing_history_evidence')
    need(not any(b.get(k) for k in ('Publish_Attempt_Count','Platform_Post_ID','Platform_Media_ID','Publish_Locked_At','Publish_Started_At',RKEY,KEY,PREF)),'unreconciled_provider_or_approval_or_hold')
def sid(t,i):return 'rec'+hashlib.sha256(f"4630-nyc-tram:{t['output_number']}:{i}".encode()).hexdigest()[:14]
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
    b[KEY]={'at':at,'output_number':t['output_number'],'prior_local_dispatch_history':old,'original_gallery_preserved':True,'actual_provider_attempt_count_was_absent':True,'historical_nonpublication_proved':False,'current_visible_page_album_and_caption_reconciliation':{'proof_run':t['proof_run'],'correct_owner':True,'published_posts_bounded_complete':True,'exact_caption_match':False,'complete_album_match':False,'no_visual_candidate':True,'scope':'new_replacement_package_only','reference_ig_output':8502,'coverage':t['proof']},'original_gallery_receipt':('Studio_Recovery_Source_Gallery_Verified_20261121' if 'Studio_Recovery_Source_Gallery_Verified_20261121' in b else None),'original_caption':t['output_caption'],'original_hashtags':t['output_hashtags'],'copy_revision_reason':t['reason'],'source_image_order_unchanged':False,'replacement_receipt':RKEY,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'fresh_authenticated_approval_required':True,'publishing_authorized':False}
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
    need([t['output_number'] for t in T]==[9891] and sum(len(t['old']) for t in T)==8 and len({sid(t,i) for t in T for i in range(1,5)})==4,'fixed_scope')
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
    print('TRAM_GALLERY_FIXTURE_PASS')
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
    with governor.resource_slot('recovery_media_stage',key='issue4630-nyc-tram-9891',limit=1,wait_seconds=0):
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
                x=assets[s['record']];need(x['asset_name']==s['name'] and x['google_drive_file_id']==s['id'] and x['active'] is True and x['do_not_use'] is False and x['asset_status']=='Available' and x['media_class']=='Image' and x['rights']=='Owned' and x['profile']=='recgtK8Z7eNADNtVy','source_rights')
        need(call('GET','carousel_slides',{'airtable_record_id':'in.('+','.join(sid(t,i) for t in T for i in range(1,5))+')','select':'airtable_record_id','limit':13},0)==[],'deterministic_ids_already_exist')
        drive=GoogleDriveClient();uploader=R2UploadClient()
        donor=batch('platform_outputs','id',['2d849d7d-5073-4981-8828-9ef05aa3d4b3'],'id,output_number,content_profile_id,platform,output_status,updated_at,clips:selected_assets->selected_clips')['2d849d7d-5073-4981-8828-9ef05aa3d4b3']
        need(donor['output_number']==8502 and donor['platform']=='Instagram' and donor['content_profile_id']==T[0]['content_profile_id'] and donor['output_status']=='Approved for Publishing' and instant(donor['updated_at'])==instant('2026-12-23 00:04:15.195+00'),'donor_identity')
        need([(x['google_drive_file_id'],x['sha256'],x['url']) for x in donor['clips']]==[(z['id'],z['final'],z['url']) for z in T[0]['sources']],'donor_lineage')

        # Read a single bounded owner-visible history window for all proposed sources; no provider mutations.
        settings=batch('engagement_settings','airtable_record_id',list(SETTINGS.values()),'airtable_record_id,name:payload->>Setting_Name,source:payload->>source,active:payload->>Active,value:payload->>Setting_Value')
        creds={}
        for name,rid in SETTINGS.items():
            x=settings[rid];need(x['name']==name and x['source']=='pipeline' and str(x['active']).lower()=='true' and x['value'],'credential_identity');creds[name]=x['value']
        owner=creds['NYC_FACEBOOK_PAGE_ID'];version=creds['FACEBOOK_GRAPH_API_VERSION'];token=creds['NYC_FACEBOOK_PAGE_ACCESS_TOKEN']
        need(re.fullmatch(r'\d{6,30}',owner) and owner!='831080826745798' and re.fullmatch(r'v\d{1,2}\.\d',version),'provider_account')
        root='https://graph.facebook.com/'+version+'/'+owner
        graph_gets=0
        def graph(url,params=None):
            nonlocal graph_gets
            allowed();u=urlsplit(url);need(u.scheme=='https' and u.hostname=='graph.facebook.com' and not u.username and not u.password and u.path in (urlsplit(root).path,urlsplit(root+'/published_posts').path),'provider_read_scope')
            graph_gets+=1;need(graph_gets<=5,'provider_read_budget')
            with requests.get(url,params=params,headers={'Authorization':'Bearer '+token},timeout=30,allow_redirects=False) as res:
                need(res.status_code==200,'provider_read_incomplete');return res.json()
        need(graph(root,{'fields':'id'}).get('id')==owner,'owner_verified')
        url=root+'/published_posts';params={'fields':'id,created_time,message,full_picture,attachments{media_type,media,subattachments{media_type,media}}','since':str(int(instant('2026-10-30T00:00:00Z').timestamp())),'until':str(int(dt.datetime.now(dt.timezone.utc).timestamp())),'limit':100}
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
                need(len(data)==src['bytes'] and hashlib.sha256(data).hexdigest()==src['sha256'] and m['drive_bytes']<=32*1024*1024,'reviewed_source_changed')
                need(ng._image_proof(data)==src['sha256'],'native_original_geometry')
                need(src['url'].startswith('https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/') and src['url'].endswith(src['final']+'.jpg'),'reference_origin')
                with requests.get(src['url'],timeout=30,allow_redirects=False) as resp:
                    need(resp.status_code==200 and 0<len(resp.content)<=4*1024*1024 and ng._image_proof(resp.content)==src['final'],'reference_bytes')
                    final=resp.content
                source_fp=a.fingerprints(data);final_fp=a.fingerprints(final)
                if any(a.candidate(a.scores(f,h)) for f in (source_fp,final_fp) for h in remote+fingers):continue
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
            done.append(t['output_number']);print('TRAM_REVIEW_READY='+str(t['output_number']),flush=True)
        print('TRAM_OUTCOME='+compact({'outputs':done,'review_ready':len(done),'new_slides':4*len(done),'archived_slides':sum(len(t['old']) for t in T if t['output_number'] in done),'withheld':withheld,'provider_read':{'graph_gets':graph_gets,'posts':len(posts),'images':len(remote),'image_bytes':a.COUNTS['image_bytes']},'original_source_identities_retained':0,'replacement_source_identities':4*len(done),'provider_writes':0,'approval_writes':0,'schedule_writes':0,'video_renders':0,'db':m}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');p.add_argument('--qualifier');p.add_argument('--audit');p.add_argument('--proof-run',type=int,default=0);args=p.parse_args();selftest()
    if not args.self_test:main(args.qualifier,args.audit,args.proof_run)
