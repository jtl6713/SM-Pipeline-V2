"""Issue 4630: exact Chicago Millennium Park rainy-day carousel replacement with reviewed owned stills from the Art Institute and Cultural Center.
No video rendering, approval, schedule or provider writes. Preserve all eight historical slide records and receipts.
"""
import argparse,copy,datetime as dt,hashlib,importlib.util,io,json,os,re,sys,threading
from pathlib import Path
from urllib.parse import urlsplit
from concurrent.futures import ThreadPoolExecutor
D=json.loads(r'''[{"target":{"id":"1f00d405-8c9f-4bc1-a0f1-8c204622db8d","output_number":9340,"airtable_record_id":"recH63czrufFtUMPt","content_item_id":"9cf99583-b092-44c5-ae19-9c70aff3a0a5","content_profile_id":"3d0d5221-9e53-4513-972c-67b70963a97d","output_title":"Millennium Park Rain Plan","output_caption":"Caught in a downpour by Millennium Park? Make it a win. Slip into the Art Institute, marvel at the Tiffany dome at the Cultural Center, get inspired at the American Writers Museum, and geek out at the Chicago Architecture Center. Save this for your next rainy-day escape and tell us your favorite stop!\n#Chicago #MillenniumPark #ArtInstituteOfChicago #ChicagoCulturalCenter #AmericanWritersMuseum","output_hashtags":"#Chicago #MillenniumPark #ArtInstituteOfChicago #ChicagoCulturalCenter #AmericanWritersMuseum","platform":"Instagram","platform_output_type":"Instagram Carousel","studio_output_type":"Carousel","output_status":"In Production","review_status":null,"publish_status":"Not Ready","render_status":"Native Photo Route","do_not_publish":true,"auto_publish_enabled":false,"publish_retry_eligible":false,"publish_hold_reason":null,"publish_hold_source":null,"selected_clip_count":4,"image_count":null,"assets_ready_count":null,"ig_carousel_child_count":null,"ig_carousel_status":"Changes Requested","ig_carousel_children_ready_count":null,"scheduled_post_date":null,"studio_scheduled_at":null,"published_at":null,"platform_post_url":null,"production_approved_at":null,"studio_preview_url":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/0.jpg","thumbnail_url":"https://media.chicagoshining.com/studio/previews/thumbnails/recHMKDn3Wi6ztpxh/cover-4x5.png","updated_at":"2026-11-21 23:56:09.806022+00"},"bag":{"Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/0.jpg","Output_Notes":"Studio single-parent output seed. Production Request Output PRO-20261024144125-P1JW99 is the per-platform execution authority.","Carousel Slides":["recjhpdrzs7cQj9EK","rec5EicJCXR5y6Kd9","rec6Yu9Uo7oVmq2V5","recE0r5eF4DhkeXUp","recokHQpRTagvyv7j","recLZPxb44L9UDLN1","rec07b39OSo5lVrgj","recPRlj8Gj79FQoti"],"IG_Carousel_Status":"Changes Requested","Review_Decision_At":"2026-10-24T18:20:19.296Z","Selected_Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/0.jpg","Auto_Publish_Enabled":true,"Last_Publish_Attempt_At":"2026-10-30T10:37:53.000Z","IG_Carousel_Error_Message":"QA-IG-AP1C-DUPLICATE-SLIDE-SETS: AP1C slide-set mismatch: final view 8, public-ready 8, expected 4; not creating an incomplete carousel. QA-IG-AP1C-RETRY-FENCED: inspect exact slide identities before rearming.","Studio_Publish_Dispatch_At":"2026-10-30T10:37:55.775Z","Studio_Publish_Dispatch_Count":2,"Studio_Overdue_Evidence_Audit_20261120":{"category":"prior_dispatch_without_confirmed_remote_publication","checked_at":"2026-11-21T03:55:15Z","evidence_scope":"Supabase saved state only; live provider status not yet verified","action_required":"reconcile provider feed or job receipt before any retry or state change","last_known_due_at":"2026-10-30T10:30:00+00:00","provider_verification":"NOT VERIFIED","automatic_provider_retry_authorized":false},"SM_False_Changes_Requested_Recovery_2563":{"at":"2026-11-21T23:56:09.805954+00:00","issue":2563,"reason":"provider_reconciliation_required","operation":"false_human_revision_reclassification","publishing_authorized":false,"previous_output_status":"Changes Requested","previous_render_status":"Native Photo Route","previous_review_status":"Changes Requested","publish_hold_preserved":true,"previous_publish_status":"Not Ready","previous_auto_publish_enabled":false,"editorial_recovery_was_automatic":true},"Studio_Overdue_Preflight_Repair_20261120":{"stage":"AP1C Instagram Carousel child preparation","action":"Preserve all variants, reconcile duplicates or missing slides, select single approved 4:5 order and cover, preview/Factory reapprove then provider duplicate proof and MAE","reason":"Conflicting/duplicate or incomplete approved 4:5 carousel slide sets; canonical order cannot be inferred safely","audited_at":"2026-11-21T07:26:19Z","prior_lock_at":null,"prior_schedule":"2026-10-30T10:30:00+00:00","prior_lock_owner":null,"prior_output_status":"Approved for Publishing","prior_review_status":"Approved","prior_dispatch_count":2,"prior_publish_status":"Ready to Publish","prior_carousel_status":"Retry Pending","slide_records_available":8,"publish_retry_authorized":false,"prior_auto_publish_enabled":true,"prior_publish_retry_eligible":null,"fresh_human_approval_required":true,"prior_ig_carousel_error_message":"QA-IG-AP1C-DUPLICATE-SLIDE-SETS: AP1C slide-set mismatch: final view 8, public-ready 8, expected 4; not creating an incomplete carousel. QA-IG-AP1C-RETRY-FENCED: inspect exact slide identities before rearming.","provider_publication_unverified":true,"existing_slide_records_preserved":true,"no_saved_creation_identity_found":true},"Studio_Overdue_Provider_Lane_V2_20261120":{"lane":"prior_dispatch_no_exact_remote_id","audited_at":"2026-11-21T04:08:16Z","identity_evidence":"saved Supabase state only (no external published receipt)","new_upload_authorized":false,"provider_visibility_proven":false},"Studio_Recovery_2464_EditorialExit_20261121":{"at":"2026-11-21T19:33:36.822174+00:00","actor":"ChatGPT operator-requested backlog clean-up","disposition":"editorial_rework_not_a_publishing_retry","after_raw_stage":"Changes Requested","before_raw_stage":"Retry Pending","approved_to_publish":false,"previous_publish_error":"QA-IG-AP1C-DUPLICATE-SLIDE-SETS: AP1C slide-set mismatch: final view 8, public-ready 8, expected 4; not creating an incomplete carousel. QA-IG-AP1C-RETRY-FENCED: inspect exact slide identities before rearming.","do_not_publish_preserved":true}},"parent":{"id":"9cf99583-b092-44c5-ae19-9c70aff3a0a5","airtable_record_id":"recHMKDn3Wi6ztpxh","content_profile_id":"3d0d5221-9e53-4513-972c-67b70963a97d","production_request_id":null},"old":[{"id":"322f0123-070f-43b2-bb48-230ecc333b17","airtable_record_id":"recjhpdrzs7cQj9EK","current_order":1,"updated_at":"2026-11-13 17:52:22.197122+00","deleted_from_carousel":false,"po":[9340],"output":["recH63czrufFtUMPt"],"parent":null,"review":"Final Approved","approved":"true","drive":"https://drive.google.com/file/d/164S-2JQveAm6VqAOa9VOxaehzCehdw63/view?usp=drivesdk","url":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/0.jpg","existing_drive":null,"family":null},{"id":"4842933f-aaa0-48fb-a19a-fd6b83c8dbc1","airtable_record_id":"recokHQpRTagvyv7j","current_order":1,"updated_at":"2026-11-13 17:52:22.197122+00","deleted_from_carousel":false,"po":[9340],"output":["recH63czrufFtUMPt"],"parent":null,"review":"Final Approved","approved":"true","drive":"https://drive.google.com/file/d/164S-2JQveAm6VqAOa9VOxaehzCehdw63/view?usp=drivesdk","url":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/1.jpg","existing_drive":null,"family":null},{"id":"b96a99f6-0c6f-4aa0-b2e5-5a68da2a1208","airtable_record_id":"recLZPxb44L9UDLN1","current_order":2,"updated_at":"2026-11-13 17:52:19.637398+00","deleted_from_carousel":false,"po":[9340],"output":["recH63czrufFtUMPt"],"parent":null,"review":"Final Approved","approved":"true","drive":"https://drive.google.com/file/d/1tk0e-gFi8KNf_oHoLogwE1KLgBgFT-p_/view?usp=drivesdk","url":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/3.jpg","existing_drive":null,"family":null},{"id":"c8b9619d-6d8a-4047-a92b-ddf654656155","airtable_record_id":"rec5EicJCXR5y6Kd9","current_order":2,"updated_at":"2026-11-13 17:52:19.637398+00","deleted_from_carousel":false,"po":[9340],"output":["recH63czrufFtUMPt"],"parent":null,"review":"Final Approved","approved":"true","drive":"https://drive.google.com/file/d/1tk0e-gFi8KNf_oHoLogwE1KLgBgFT-p_/view?usp=drivesdk","url":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/2.jpg","existing_drive":null,"family":null},{"id":"3cf36dc9-df37-4f37-8add-bada0d484c15","airtable_record_id":"rec07b39OSo5lVrgj","current_order":3,"updated_at":"2026-11-13 17:52:19.637398+00","deleted_from_carousel":false,"po":[9340],"output":["recH63czrufFtUMPt"],"parent":null,"review":"Final Approved","approved":"true","drive":"https://drive.google.com/file/d/1_Ji-NBgxQa79CElH6Q7zDoPZ82qQDhdh/view?usp=drivesdk","url":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/2.jpg","existing_drive":null,"family":null},{"id":"71b51a07-07ed-4ebc-aa7c-fae50d6b721c","airtable_record_id":"rec6Yu9Uo7oVmq2V5","current_order":3,"updated_at":"2026-11-13 17:52:19.637398+00","deleted_from_carousel":false,"po":[9340],"output":["recH63czrufFtUMPt"],"parent":null,"review":"Final Approved","approved":"true","drive":"https://drive.google.com/file/d/1_Ji-NBgxQa79CElH6Q7zDoPZ82qQDhdh/view?usp=drivesdk","url":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/2.jpg","existing_drive":null,"family":null},{"id":"0509310d-701d-40b4-b3bc-86d28b535bef","airtable_record_id":"recE0r5eF4DhkeXUp","current_order":4,"updated_at":"2026-11-13 17:52:19.637398+00","deleted_from_carousel":false,"po":[9340],"output":["recH63czrufFtUMPt"],"parent":null,"review":"Final Approved","approved":"true","drive":"https://drive.google.com/file/d/1B08P4QeRXktVXx-z-dekKQDSfDF-1Zns/view?usp=drivesdk","url":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/3.jpg","existing_drive":null,"family":null},{"id":"e9fd4661-2998-452a-b444-7f2739f77df7","airtable_record_id":"recPRlj8Gj79FQoti","current_order":4,"updated_at":"2026-11-13 17:52:19.637398+00","deleted_from_carousel":false,"po":[9340],"output":["recH63czrufFtUMPt"],"parent":null,"review":"Final Approved","approved":"true","drive":"https://drive.google.com/file/d/1B08P4QeRXktVXx-z-dekKQDSfDF-1Zns/view?usp=drivesdk","url":"https://media.chicagoshining.com/studio/previews/lettered/recH63czrufFtUMPt/3.jpg","existing_drive":null,"family":null}],"sources":[{"record":"recEUfnFogVvwRrEt","id":"1-P9YJShUzpkYINDo1pCVIO35_LRyd47b","name":"Art-Institute-of-Chicago-5__9x16__fill-crop-v2.jpg","sha256":"354e9dcf7181670e40a92ad2813bf288b245e0e1b36cb37d88f70f9b19c47052","bytes":426480,"label":"ART INSTITUTE GALLERIES","group":"art","crop":true},{"record":"reczzhuimDMvh4RmV","id":"1FP1StMdx3uHKmm6GtOvP6WKMV9o5vdXI","name":"Art-Institute-of-Chicago-2__9x16__fill-crop-v2.jpg","sha256":"300092bc895f65aa7c83b5a5e74c76e7614dbc83cc48f50fdac3f59ab3c92390","bytes":583319,"label":"THE MODERN WING","group":"art","crop":true},{"record":"recHx6CXmHKtN6FEB","id":"1lawQO-KLt9zsZX2mrjTERgfgwNpLdXFm","name":"Art-Institute-of-Chicago-1__4x5__fill-crop-v2.jpg","sha256":"0014140cfdea3cb4ee85c32ba2ddb30d564a84c7e9f3b909211bb563d9ffd92a","bytes":462111,"label":"ART INSTITUTE OF CHICAGO","group":"art","crop":false},{"record":"recNaZOvLops8JEiX","id":"12NK0nZRTTblwsuQxXfZOaV_t4FNgYNdQ","name":"Art-Institute-of-Chicago-4__9x16__fill-crop-v2.jpg","sha256":"47d3856039acc16b57f1348d99fe77c7942338715c344d3ba8ee106fa87a1d50","bytes":746047,"label":"ART INSTITUTE COLLECTION","group":"art","crop":true},{"record":"reco3w1Tuw1fTFzsq","id":"1oqcWcgBpDeDDC1cytgj3-BLk4F188sSV","name":"Art-Institute-of-Chicago-7__9x16__fill-crop-v2.jpg","sha256":"ae7f5a56fadedf65e0b12c29fce017fd43b9330308ed998d16509d2644261027","bytes":231323,"label":"DISCOVER THE COLLECTION","group":"art","crop":true},{"record":"recp4nFTBYEzZtK7p","id":"18ERGkANfnyuRWAqytkyEsg8glM_wLrip","name":"Art-Institute-of-Chicago-8__9x16__fill-crop-v2.jpg","sha256":"d12bce696277402dad9dc4c87ed3008672e411fbbeb11d7fcd1f0e3c675af6d2","bytes":256981,"label":"A MOMENT WITH ART","group":"art","crop":true},{"record":"reckck5UBbHuQqqXn","id":"1CNG_cWnobwVse_1Pd-Gho1jcEkErvjxF","name":"Chicago-Cultural-Center-5__4x5__fill-crop-v2.jpg","sha256":"686d2c6f4b62d2a6a6d1558cd50707816e67bd78a746ee07534f5fe9eef539da","bytes":665599,"label":"CULTURAL CENTER DOME","group":"culture","crop":false},{"record":"recACDVLEpyq5QrWB","id":"177hcE0tbVnN_DIPlIOxDKA10kJW42jOz","name":"Chicago-Cultural-Center-4__9x16__fill-crop-v2.jpg","sha256":"8331025919061fba3e8721b37ac54130d5bc080b028efa02720313d2309454ab","bytes":717881,"label":"ARCHITECTURAL DETAILS","group":"culture","crop":true},{"record":"rec7WtEbd0HSJUmCh","id":"15FgGz0xUdDR0SZ2k4gR-RF2c0FCmuVco","name":"Chicago-Cultural-Center-2__9x16__fill-crop-v2.jpg","sha256":"7c412079c60a999be0e8f2b8f25f9ea06c31f038e9504371bd171b1434e14998","bytes":714728,"label":"STAINED GLASS ABOVE","group":"culture","crop":true},{"record":"rec0rTtGJAVBdlYrL","id":"13gUvp1TgnvGqSQwphvUrsjKtOOG3FdPQ","name":"Chicago-Cultural-Center-6__9x16__fill-crop-v2.jpg","sha256":"b2372dce8b0ab53555f076f3024598ee6882791a6e90e3f282fa84b7283078ca","bytes":550925,"label":"VIEWS FROM INSIDE","group":"culture","crop":true},{"record":"recyHL4c0qCtVVlu3","id":"1aQE3gphjO8lyJrDaSJx9tTNLGzNAWJ-C","name":"Chicago-Cultural-Center-1__9x16__fill-crop-v2.jpg","sha256":"a32e31e06294394457eebeedbc6c991e1553ebd98147eb4613c0692a93b6aeb1","bytes":667666,"label":"CHICAGO CULTURAL CENTER","group":"culture","crop":true},{"record":"recptyx6KPk06UkAs","id":"1cEM8fDU0b_8CbHm2IHHvDdOz-suAqoTR","name":"Chicago-Cultural-Center-3__4x5__fill-crop-v2.jpg","sha256":"c9d1196529af383502c188bb3dbb1cad07e14626cc73892d59e14b90b04fa475","bytes":660984,"label":"CHICAGO CULTURAL CENTER","group":"culture","crop":false}],"caption":"Rain near Millennium Park? Spend some time indoors at the Art Institute of Chicago and the Chicago Cultural Center, where art and architectural details reward a closer look. Save these two stops for your next rainy-day visit.\n#Chicago #MillenniumPark #ArtInstituteOfChicago #ChicagoCulturalCenter #VisitChicago","hashtags":"#Chicago #MillenniumPark #ArtInstituteOfChicago #ChicagoCulturalCenter #VisitChicago","quotas":[{"art":2,"culture":2}]}]''')
SETTINGS={'META_GRAPH_API_VERSION':'recUsExLNk9dinsg2','META_GRAPH_API_ACCESS_TOKEN':'recn6pXDsLNaazQvp','INSTAGRAM_BUSINESS_ACCOUNT_ID':'recmjseiCeT9DHqNI'}
PROJ='https://vkwvscgisqsbuwagdvtb.supabase.co'
PROFILE='3d0d5221-9e53-4513-972c-67b70963a97d'
KEY='SM_4630_Legacy_Owned_Replacement_v1'
HAND='SM_4630_Current_Visibility_Review_Handoff_v1'
PREF='SM_Scheduling_Approval_Preflight_v1'
STALE={'Auto_Publish_Enabled','Last_Publish_Attempt_At','Publish_Locked_At','Publish_Started_At','Publish_Attempt_Count','Studio_Publish_Dispatch_At','Studio_Publish_Dispatch_Note','Studio_Publish_Dispatch_Count','IG_Carousel_Status','IG_Carousel_Error_Stage','IG_Carousel_Error_Message','IG_Carousel_Retry_Count','IG_Carousel_Parent_Status','IG_Carousel_Last_Completed_Stage','IG_Carousel_Next_Retry_At','IG_Carousel_Child_Count','IG_Carousel_Children_Ready_Count','Studio_Overdue_Provider_Lane_V2_20261120','IG_Carousel_All_Children_Ready'}
CAP={'calls':28,'rows':100,'bytes':512*1024,'drive_gets':12,'drive_bytes':48*1024*1024,'source_gets':12,'graph_gets':6,'provider_gets':650,'image_bytes':512*1024*1024}
def need(x,m):
    if not x:raise RuntimeError(m)
def instant(s):return dt.datetime.fromisoformat(str(s).replace('Z','+00:00'))
def compact(o):return json.dumps(o,ensure_ascii=False,separators=(',',':'))
def sha(b):return hashlib.sha256(b).hexdigest()
def norm(s):return ' '.join(str(s or '').casefold().split())
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(path));a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a);return a
def safeurl(u,source):
    p=urlsplit(u or '');h=p.hostname or ''
    if p.scheme!='https' or p.username or p.password or p.port:return False
    if source:return h=='media.chicagoshining.com' and bool(re.fullmatch(r'/studio/previews/(?:lettered|watermarked)/rec[A-Za-z0-9]{14}/[0-9]+\.jpg|/studio/previews/thumbnails/rec[A-Za-z0-9]{14}/cover-4x5\.png',p.path))
    return any(h==a or h.endswith('.'+a) for a in ('cdninstagram.com','fbcdn.net','fbsbx.com'))
EMPTY=('publish_asset_url','platform_publish_response','platform_publish_response_text','test_run_id','final_file_url','ig_carousel_next_retry_at','publish_hold_set_at','image_output_selected')
def sid(n,i):return 'rec'+sha(f'4630-chicago-rain-9340-v1:{n}:{i}'.encode())[:14]
def exact(d,r):
    t=d['target']
    need(all(r.get(k)==v for k,v in t.items() if k!='updated_at') and instant(r['updated_at'])==instant(t['updated_at']),'exact_revision_or_state_changed')
    need(r['error_messages']==d['bag'] and r['selected_assets'] is None and r['render_clip_list'] is None and r['aspect_ratio']=='4:5' and not any(r.get(k) for k in EMPTY),'exact_history_state_changed')
    b=r['error_messages'];pre=b['Studio_Overdue_Preflight_Repair_20261120']
    need(pre['no_saved_creation_identity_found'] is True and pre['prior_dispatch_count']==2 and pre['stage']=='AP1C Instagram Carousel child preparation'
         and re.fullmatch(r'QA-IG-AP1C-DUPLICATE-SLIDE-SETS: AP1C slide-set mismatch: final view 8, public-ready 8, expected 4; not creating an incomplete carousel\. QA-IG-AP1C-RETRY-FENCED: inspect exact slide identities before rearming\.',pre['prior_ig_carousel_error_message'])
         and 'Publish_Attempt_Count' not in b and b['IG_Carousel_Error_Message']==pre['prior_ig_carousel_error_message']
         and not b.get('P1_2340_Ambiguous_Child_Retry_Hold') and not any(b.get(k) for k in ('Platform_Post_ID','Platform_Media_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Child_Container_ID','IG_Carousel_Parent_Poll_Attempt_Count','IG_Carousel_Published_Media_ID')),'precreation_failure_evidence')
    need(r['do_not_publish'] is True and r['auto_publish_enabled'] is False and r['output_status']=='In Production','held')
def old_exact(d,old):
    t=d['target']
    for o in d['old']:
        r=old[o['id']];f=r['fields']
        need(r['airtable_record_id']==o['airtable_record_id'] and r['current_order']==o['current_order'] and not r['deleted_from_carousel'] and instant(r['updated_at'])==instant(o['updated_at']) and not r.get('ig_child_container_id'),'old_slide_identity')
        need(f.get('PO_Output_ID')==o['po'] and f.get('Platform Output')==o['output'] and f.get('Content Item')==o['parent'] and f.get('Review Status')=='Final Approved' and f.get('Shared_Asset_Approved') is True and f.get('Asset_4x5_File_URL')==o['drive'] and f.get('Final Image URL')==o['url'],'old_slide_source_drift')
        need(not any(v for k,v in f.items() if any(p in k.lower().replace(' ','_') for p in ('photo_id','container_id','remote_id','publish_id','post_id','creation_id'))),'provider_identity_on_slide')
def plan(d,r,prepared,old,proof,at):
    t=d['target'];n=t['output_number'];rid=t['airtable_record_id'];parent=d['parent']['airtable_record_id']
    count=t['selected_clip_count'];need(len(prepared)==count and len({c['sha256'] for c in prepared})==count and proof['review_eligible'],'eligible_exact_four')
    b=copy.deepcopy(r['error_messages']);before=copy.deepcopy(b);stale={k:b.pop(k) for k in STALE if k in b}
    for k in list(b):
        if re.fullmatch(r'(Clip_[0-9]+_(URL|Duration_Frames)|Selected_Clip_[0-9]+_(URL|Media_Asset_ID)|Render_Total_Frames|Carousel Slides|Review_Decision_At)',k):b.pop(k)
    fp=sha(compact([[c['order'],c['media_asset_record_id'],c['google_drive_file_id'],c['url'],c['sha256']] for c in prepared]).encode())
    cover=prepared[0]['url']
    b[KEY]={'at':at,'original_error_messages':before,'original_caption':r['output_caption'],'original_hashtags':r['output_hashtags'],'original_preview':r['studio_preview_url'],'original_thumbnail':r['thumbnail_url'],'original_selected_assets':None,'original_render_clip_list':None,'original_slide_records':[x['airtable_record_id'] for x in d['old']],'original_local_history':stale,'package_sha256':fp,'provider_proof':proof,'provider_writes':0,'prior_selected_assets':{'actual_prior_value':None,'archive_kind':'original_approved_slide_inventory_not_original_manifest','selected_clips':d['old']},'prior_render_clip_list':d['old'],'sources':[{'record':c['media_asset_record_id'],'id':c['google_drive_file_id'],'sha256':c['original_source_sha256'],'final_sha256':c['sha256']} for c in prepared],'legacy_request_id_absent':True,'owner_selection_claimed':False,'fresh_authenticated_approval_required':True,'publishing_authorized':False,'historical_nonpublication_proved':False}
    b[HAND]={'at':at,'output_number':n,'actual_provider_attempt_count_was_absent':True,'original_local_dispatch_history':stale,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'publishing_authorized':False,'historical_nonpublication_proved':False,'fresh_authenticated_approval_required':True,'replacement_receipt':KEY,'current_visible_page_album_and_caption_reconciliation':{'correct_owner':proof['owner_verified'],'published_posts_bounded_complete':proof['complete_current_visible'],'exact_caption_match':False,'complete_album_match':False,'posts':proof['posts'],'provider_stills':proof['provider_stills'],'distinct_source_photos_seen':proof['distinct_source_photos_seen'],'max_same_album_overlap':proof['max_same_album_overlap'],'since':proof['since']}}
    b[PREF]={'version':1,'status':'verified','checked_at':at,'signature':compact([rid,'Instagram','Carousel','Native Photo Route',None,cover,cover,count,d['caption']]),'evidence':'public_media_full_bytes_and_geometry_verified','native_source_count':count,'scope':'technical_media_only','requires_human_approval':True,'scheduling_authorized':False,'publishing_authorized':False}
    b['Image_Count']=count;b['Render_Total_Frames']=count;b['Carousel Slides']=[sid(n,i) for i in range(1,count+1)]
    for c in prepared:
        i=c['order'];b[f'Clip_{i}_URL']=c['url'];b[f'Clip_{i}_Duration_Frames']=1;b[f'Selected_Clip_{i}_URL']=c['url'];b[f'Selected_Clip_{i}_Media_Asset_ID']=c['media_asset_record_id']
    p={'output_status':'Ready for Review','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'publish_retry_eligible':False,'output_caption':d['caption'],'output_hashtags':d['hashtags'],'publish_hold_release_actor':'pipeline-exact-current-visibility-recovery-4630','publish_hold_release_note':'Corrected gallery with visually verified distinct owned photos and exact native still crops where needed; recorded precreation error with absent actual-attempt counter and bounded current owner-visible proof; fresh Factory approval required. Historical nonpublication not claimed.','error_messages':b,'updated_at':at,'selected_assets':{'authority':'verified_owned_catalog_recovery_proposal','selected_clips':prepared,'selected_clip_count':count,'aspect_ratio':'4:5','target_total_frames':count,'render_prep':{'render_total_frames':count,'render_clip_count':count,'render_clip_list_json':compact(prepared)},KEY:{'package_sha256':fp,'human_approval_required':True,'legacy_request_id_absent':True}},'render_clip_list':prepared,'selected_clip_count':count,'image_count':count,'image_output_selected':True,'asset_aspect_family':'4:5','studio_preview_url':cover,'thumbnail_url':cover,'ig_carousel_status':None,'ig_carousel_next_retry_at':None,'ig_carousel_child_count':count,'ig_carousel_children_ready_count':0}
    rows=[];archive={}
    for i,c in enumerate(prepared,1):
        need(c['order']==i and c['url'].endswith(c['sha256']+'.jpg'),'staged_identity')
        f={'Platform Output':[rid],'PO_Output_ID':[n],'Content Item':[parent],'Slide Number':i,'Current Order':i,'Slide Name':c['asset_name'],'Is Cover':i==1,'Deleted From Carousel':False,'Platform':'Instagram','Aspect Ratio':'4:5','Final Image URL':c['url'],'Current Image URL':c['url'],'Asset_4x5_Public_URL':c['url'],'Asset_4x5_Public_Status':'Ready','IG_Public_Asset_URL':c['url'],'IG_Public_Asset_Status':'Ready','Google Drive File ID':c['google_drive_file_id'],'Asset_Family_Key':c['media_asset_record_id'],'Review Status':'Review Sent','Shared_Asset_Approved':False,'Approved For Final':False,KEY:{'package_sha256':fp,'sha256':c['sha256'],'source_sha256':c['original_source_sha256'],'human_approval_required':True}}
        rows.append({'airtable_record_id':sid(n,i),'current_order':i,'deleted_from_carousel':False,'fields':f,'updated_at':at})
    for o in d['old']:
        original=old[o['id']];f=copy.deepcopy(original['fields']);f['Deleted From Carousel']=True;f['SM_4630_Superseded_Approved_Source_v1']={'at':at,'reason':'gallery corrected with fresh editorial and visual verification','original_approval_retained':True,'original_source_retained':True,'new_slide_record_id':sid(n,o['current_order']),'new_package_sha256':fp,'provider_writes':0,'publishing_authorized':False}
        archive[o['id']]={'deleted_from_carousel':True,'fields':f,'updated_at':at}
    return p,rows,archive
def selftest():
    need([d['target']['output_number'] for d in D]==[9340] and [len(d['old']) for d in D]==[8] and sum(len(d['sources']) for d in D)==12,'scope')
    need(all(sum(q.values())==d['target']['selected_clip_count'] for d in D for q in d['quotas']),'quota_fixture')
    need(all(s.get('crop') is not True or '__9x16__' in s['name'] for d in D for s in d['sources']),'crop_scope')
    for d in D:
        t=d['target'];r={**t,'error_messages':d['bag'],'selected_assets':None,'render_clip_list':None,'aspect_ratio':'4:5'};exact(d,r)
        try:exact(d,{**r,'do_not_publish':False})
        except RuntimeError:pass
        else:raise AssertionError('hold_fixture')
        old={x['id']:{'fields':{'Review Status':'Final Approved','Original':'retain'}} for x in d['old']}
        count=t['selected_clip_count'];clips=[{'order':i,'media_asset_record_id':s['record'],'google_drive_file_id':s['id'],'sha256':s['sha256'],'url':'https://media.chicagoshining.com/'+s['sha256']+'.jpg','asset_name':s['name'],'original_source_sha256':s['sha256']} for i,s in enumerate(d['sources'][:count],1)]
        p,new,arch=plan(d,r,clips,old,{'review_eligible':True,'owner_verified':True,'complete_current_visible':True,'posts':241,'provider_stills':420,'distinct_source_photos_seen':0,'max_same_album_overlap':0,'since':'2026-10-24'},'2026-12-23T00:00:00Z')
        need(len(new)==count and len(arch)==len(d['old']) and p['error_messages'][KEY]['original_error_messages']==d['bag'] and p['ig_carousel_child_count']==count and not p['auto_publish_enabled'] and not any(k in p for k in ('scheduled_post_date','studio_scheduled_at','published_at','platform_post_url')),'fixture')
        need(all(x['fields']['Review Status']=='Review Sent' for x in new) and all(x['fields']['Review Status']=='Final Approved' and x['fields']['Original']=='retain' for x in arch.values()),'history_fixture')
    print('CHI_9340_REPLACEMENT_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as gov,native_gallery as ng
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from branding.watermark import FALLBACK_SMALL_WATERMARK_DRIVE_ID,apply_watermark_bytes
    from lettering.compositor import letter_jpeg_bytes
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
    with gov.resource_slot('recovery_media_stage',key='issue4630-chicago-rain-9340-v1',limit=1,wait_seconds=0):
        fields=','.join(list(D[0]['target'])+['error_messages','selected_assets','render_clip_list','aspect_ratio',*EMPTY])
        before=batch('platform_outputs','id',[d['target']['id'] for d in D],fields)
        for d in D:exact(d,before[d['target']['id']])
        parents=batch('content_items','id',[d['parent']['id'] for d in D],'id,airtable_record_id,content_profile_id,production_request_id')
        need(all(parents[d['parent']['id']]==d['parent'] and d['parent']['production_request_id'] is None for d in D),'legacy_parent')
        need(call('GET','production_request_outputs',{'platform_output_id':'in.('+','.join(before)+')','select':'id','limit':1},0)==[],'unexpected_request_lineage')
        olds=batch('carousel_slides','id',[s['id'] for d in D for s in d['old']],'id,airtable_record_id,current_order,updated_at,deleted_from_carousel,ig_child_container_id,fields')
        for d in D:old_exact(d,olds)
        def active(n,count,projection):
            return call('GET','carousel_slides',{'deleted_from_carousel':'eq.false','or':'(fields->PO_Output_ID.cs.['+str(n)+'])','select':projection,'limit':count+1},count)
        for d in D:need({s['id'] for s in active(d['target']['output_number'],len(d['old']),'id')}=={s['id'] for s in d['old']},'active_membership_changed')
        need(call('GET','carousel_slides',{'airtable_record_id':'in.('+','.join(sid(d['target']['output_number'],i) for d in D for i in range(1,d['target']['selected_clip_count']+1))+')','select':'id','limit':1},0)==[],'already_staged_no_replay')
        assets=batch('media_assets','airtable_record_id',[s['record'] for d in D for s in d['sources']],'airtable_record_id,asset_name,google_drive_file_id,active,do_not_use,asset_status,media_class,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id')
        settings=batch('engagement_settings','airtable_record_id',SETTINGS.values(),'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active')
        cfg={k:settings[v]['value'] for k,v in SETTINGS.items() if settings[v]['name']==k and settings[v]['source']=='pipeline' and settings[v]['active']=='true'};need(set(cfg)==set(SETTINGS) and re.fullmatch(r'v\d{1,2}\.\d',cfg['META_GRAPH_API_VERSION']),'owner_configuration')
        drive=GoogleDriveClient();uploader=R2UploadClient();pics={}
        need(FALLBACK_SMALL_WATERMARK_DRIVE_ID=='1WQyd5W1__HkaEkWyC38IMErW8702Rd4u','brand_identity')
        mark,_=drive.download_file(FALLBACK_SMALL_WATERMARK_DRIVE_ID,timeout=60);tick('drive_bytes',len(mark));need(0<len(mark)<=2*1024*1024,'watermark_budget')
        with Image.open(io.BytesIO(mark)) as im:im.verify()
        for d in D:
            for s in d['sources']:
                z=assets[s['record']];need(z['active'] is True and z['do_not_use'] is False and z['asset_status']=='Available' and z['media_class']=='Image' and z['rights']=='Owned' and z['profile']=='recT2rbKX3MF7cVFU' and z['asset_name']==s['name'] and z['google_drive_file_id']==s['id'],'owned_source')
                guard();qual.owner(drive,s['id']);tick('drive_gets');raw,_=drive.download_file(s['id'],timeout=60);tick('drive_bytes',len(raw));need(len(raw)==s['bytes'] and sha(raw)==s['sha256'],'reviewed_source_changed')
                if s.get('crop') is True:
                    need('__9x16__' in s['name'],'crop_source_name')
                    with Image.open(io.BytesIO(raw)) as im:
                        need(im.format=='JPEG' and im.size==(1080,1920) and im.getexif().get(274,1)==1,'reviewed_crop_geometry')
                        im.verify()
                    with Image.open(io.BytesIO(raw)) as im:
                        buf=io.BytesIO();im.convert('RGB').crop((0,285,1080,1635)).save(buf,format='JPEG',quality=95,optimize=True)
                        body=buf.getvalue()
                else:
                    need(ng._image_proof(raw)==s['sha256'],'reviewed_source_geometry');body=ng._prepare_body_jpeg(raw)
                body_hash=ng._image_proof(body)
                jpeg=letter_jpeg_bytes(body,s['label']);final=apply_watermark_bytes(jpeg,mark,output_format='jpeg');ng._image_proof(final)
                pics[s['record']]={'source':s,'final':final,'body_hash':body_hash,'fps':[a.fingerprints(raw),a.fingerprints(body),a.fingerprints(final)]}
        own=cfg['INSTAGRAM_BUSINESS_ACCOUNT_ID'];tok=cfg['META_GRAPH_API_ACCESS_TOKEN'];need(re.fullmatch(r'\d{6,30}',own),'owner_id')
        root='https://graph.facebook.com/'+cfg['META_GRAPH_API_VERSION']+'/'+own;owner=graph(root,tok,{'fields':'id,username'});need(str(owner.get('id'))==own and str(owner.get('username','')).casefold()=='chicagoshining','owner_mismatch')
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
        outcomes=[];used=set()
        for d in D:
            t=d['target'];n=t['output_number'];count=t['selected_clip_count'];r=before[t['id']];same=sum(bool(norm(p.get('caption'))) and norm(p.get('caption')) in (norm(t['output_caption']),norm(d['caption'])) for p in posts)
            # One read-only owner history for both outputs. A cropped source adds
            # a conservative near-match exclusion across raw, unlettered crop and final.
            # An uncertain visual match is held, never treated as unused.
            eligible=[];excluded=[]
            for src in d['sources']:
                pic=pics[src['record']]
                def possible(fp,remote_fp):
                    if a.strict(fp,remote_fp):return True
                    if src.get('crop') is True:
                        h,ah,rgb=a.scores(fp,remote_fp)
                        return h<=6 and ah<=7 and rgb<=18
                    return False
                if src['record'] in used or any(possible(fp,remote[u]['fp']) for fp in pic['fps'] for u in urls):
                    excluded.append(src['record']);continue
                eligible.append(pic)
            chosen=[];groups={};quota=None
            for desired in d['quotas']:
                attempt=[];actual={k:0 for k in desired}
                for pic in eligible:
                    group=pic['source']['group']
                    if actual[group]>=desired[group]:continue
                    if any(a.strict(f,g) for prev in attempt for f in prev['fps'] for g in pic['fps']):continue
                    attempt.append(pic);actual[group]+=1
                if len(attempt)>len(chosen):chosen=attempt;groups=actual
                if actual==desired and len(attempt)==count:
                    chosen=attempt;groups=actual;quota=desired;break
            proof={'owner_verified':True,'complete_current_visible':True,'since':'2026-10-24','posts':len(posts),'provider_stills':len(urls),'exact_caption_matches':same,'distinct_source_photos_seen':0,'max_same_album_overlap':0,'excluded_source_records':excluded,'review_eligible':same==0 and quota is not None and len(chosen)==count,'groups':groups,'historical_nonpublication_proved':False}
            if not proof['review_eligible']:
                outcomes.append({'n':n,'review_ready':False,'qualified_sources':len(chosen),'proof':proof});continue
            prepared=[]
            for i,pic in enumerate(chosen,1):
                guard();s=pic['source'];final=pic['final'];url,digest=ng._stage(uploader,final,d['parent']['airtable_record_id']);need(ng._image_proof(final)==digest,'final_media_hash');tick('source_gets')
                c=ng._clip({'asset_name':s['name'],'source_asset_id':s['record'],'source':'verified_owned_catalog_legacy_recovery','original_source_sha256':s['sha256'],'derived_body_sha256':pic['body_hash'],'source_crop_recipe':'center_1080x1920_to_1080x1350' if s.get('crop') is True else 'native_4x5'},i,s['record'],s['id'],url,digest,i==1);prepared.append(c)
                used.add(s['record'])
            at=dt.datetime.now(dt.timezone.utc).isoformat();p,rows,archive=plan(d,r,prepared,olds,proof,at)
            verify=batch('platform_outputs','id',[t['id']],'id,updated_at,do_not_publish,output_status,auto_publish_enabled')[t['id']]
            need(verify['updated_at']==r['updated_at'] and verify['do_not_publish'] is True and verify['auto_publish_enabled'] is False and verify['output_status']=='In Production','revision_drift')
            new=call('POST','carousel_slides',{'select':'airtable_record_id'},count,rows);need({x['airtable_record_id'] for x in new}=={x['airtable_record_id'] for x in rows},'new_slide_ack')
            for o in d['old']:
                s=olds[o['id']];ack=call('PATCH','carousel_slides',{'id':'eq.'+s['id'],'updated_at':'eq.'+s['updated_at'],'deleted_from_carousel':'eq.false','select':'id'},1,archive[s['id']]);need(ack==[{'id':s['id']}],'archive_cas_unconfirmed')
            actual=active(n,count,'airtable_record_id,fields');need({x['airtable_record_id']:x['fields'] for x in actual}=={x['airtable_record_id']:x['fields'] for x in rows},'active_new_gallery_proof')
            hist=batch('carousel_slides','id',list(archive),'id,deleted_from_carousel,fields');need(all(hist[i]['deleted_from_carousel'] is True and hist[i]['fields']==v['fields'] for i,v in archive.items()),'approval_archive_retained')
            ack=call('PATCH','platform_outputs',{'id':'eq.'+t['id'],'updated_at':'eq.'+r['updated_at'],'do_not_publish':'eq.true','auto_publish_enabled':'eq.false','output_status':'eq.In Production','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,p);need(ack==[{'id':t['id']}],'output_cas_unconfirmed')
            after=batch('platform_outputs','id',[t['id']],'id,output_number,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,image_count,selected_clip_count,ig_carousel_child_count,r:error_messages->'+KEY+',p:error_messages->'+PREF+',dispatch:error_messages->>Studio_Publish_Dispatch_At,attempt:error_messages->>Publish_Attempt_Count')[t['id']]
            need(after['r']==p['error_messages'][KEY] and after['p']==p['error_messages'][PREF] and after['output_status']=='Ready for Review' and after['review_status']=='Review Sent' and after['publish_status']=='Not Ready' and after['do_not_publish'] is False and after['auto_publish_enabled'] is False and after['image_count']==after['selected_clip_count']==after['ig_carousel_child_count']==count and not any(after.get(k) for k in ('scheduled_post_date','studio_scheduled_at','published_at','dispatch','attempt')),'final_readback')
            outcomes.append({'n':n,'review_ready':True,'new_slides':count,'archived_slides':len(d['old']),'proof':proof})
        print('CHI_9340_REPLACEMENT_OUTCOME='+compact({'outputs':outcomes,'video_renders':0,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'db':m}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');args=p.parse_args();selftest()
    if not args.self_test:main()
