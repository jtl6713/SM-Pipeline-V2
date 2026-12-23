"""Exact original Facebook #9401 metadata reconstruction, existing media only."""
import argparse,copy,datetime as dt,hashlib,importlib.util,io,json,os,re,sys,threading
from pathlib import Path
from urllib.parse import urlsplit
from concurrent.futures import ThreadPoolExecutor
D=json.loads(r'''{"target":{"output_number":9401,"id":"90d7b4ec-17cf-440b-9ece-e0ceae88e6ca","airtable_record_id":"recDytuTgIUVlHEiK","content_item_id":"2ecb087d-f797-4c42-8b87-ea2025a9cacd","content_profile_id":"63c2e81b-0cd1-423d-a033-11366e69bdee","output_title":"NYC Tap Water Facts","output_caption":"NYC tap water isn’t just safe—it’s famously good. Fed by protected upstate reservoirs, finely treated, and tested constantly, it’s a smart sip whether you’re at a bodega or a park fountain. Bring a reusable bottle and taste why New Yorkers brag about their water.\n#NewYorkCity #NYC #NYCWater #SustainableTravel #Catskills","output_hashtags":"#NewYorkCity #NYC #NYCWater #SustainableTravel #Catskills","platform":"Facebook","platform_output_type":"Facebook Photo Set","studio_output_type":"Multi-Image Post","output_status":"In Production","review_status":null,"publish_status":"Not Ready","render_status":"Native Photo Route","do_not_publish":true,"auto_publish_enabled":false,"publish_retry_eligible":false,"publish_hold_reason":null,"publish_hold_source":null,"selected_clip_count":2,"image_count":2,"assets_ready_count":null,"aspect_ratio":"4:5","fb_image_publish_mode":null,"scheduled_post_date":null,"studio_scheduled_at":null,"published_at":null,"platform_post_url":null,"production_approved_at":null,"studio_preview_url":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/0.jpg","thumbnail_url":"https://media.chicagoshining.com/studio/previews/thumbnails/rec3Qfb5PUT122yMn/cover-4x5.png","updated_at":"2026-11-21 23:56:09.81967+00"},"bag":{"Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/0.jpg","Output_Notes":"Studio single-parent output seed. Production Request Output PRO-20261031043614-VK1C26 is the per-platform execution authority.","Carousel Slides":["recQSUWTkIdOVz0HM","recVIJeP1HAFhHGyY"],"FB_Publish_Status":"Ready for Assets","Review_Decision_At":"2026-10-31T05:35:30.487Z","Selected_Clip_1_URL":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/0.jpg","Auto_Publish_Enabled":true,"Studio_Publish_Dispatch_At":"2026-11-14T10:30:49.281Z","Studio_Publish_Dispatch_Note":"overdue-rescue: skipped: facebook_not_ready_for_assets","Studio_Publish_Dispatch_Count":2,"Studio_Overdue_Evidence_Audit_20261120":{"category":"prior_dispatch_without_confirmed_remote_publication","checked_at":"2026-11-21T03:55:15Z","evidence_scope":"Supabase saved state only; live provider status not yet verified","action_required":"reconcile provider feed or job receipt before any retry or state change","last_known_due_at":"2026-11-14T10:30:00+00:00","provider_verification":"NOT VERIFIED","automatic_provider_retry_authorized":false},"SM_False_Changes_Requested_Recovery_2563":{"at":"2026-11-21T23:56:09.819582+00:00","issue":2563,"reason":"provider_reconciliation_required","operation":"false_human_revision_reclassification","publishing_authorized":false,"previous_output_status":"Changes Requested","previous_render_status":"Native Photo Route","previous_review_status":"Changes Requested","publish_hold_preserved":true,"previous_publish_status":"Not Ready","previous_auto_publish_enabled":false,"editorial_recovery_was_automatic":false},"Studio_Overdue_Preflight_Repair_20261120":{"stage":"FB0 photo asset preparation","action":"Rebuild approved 1:1 photo set with actual selected images and ready counts; preview and fresh Factory review, then authenticated provider duplicate check before MAE rescheduling","reason":"Facebook Photo Set: zero selected gallery/image assets, no final/publish file, no Facebook child IDs, last receipt skipped before assets, previously Approved/Ready with an overdue date","audited_at":"2026-11-21T06:59:55Z","prior_schedule":"2026-11-14T10:30:00+00:00","prior_dispatch_note":"overdue-rescue: skipped: facebook_not_ready_for_assets","prior_output_status":"Approved for Publishing","prior_review_status":"Approved","prior_dispatch_count":2,"prior_publish_status":"Ready to Publish","prior_fb_publish_status":"Ready for Assets","publish_retry_authorized":false,"prior_auto_publish_enabled":true,"prior_publish_retry_eligible":null,"fresh_human_approval_required":true,"provider_publication_unverified":true,"no_saved_creation_identity_found":true},"Studio_Overdue_Provider_Lane_V2_20261120":{"lane":"prior_dispatch_no_exact_remote_id","audited_at":"2026-11-21T04:08:16Z","identity_evidence":"saved Supabase state only (no external published receipt)","new_upload_authorized":false,"provider_visibility_proven":false},"Studio_Recovery_Source_Gallery_Verified_20261121":{"type":"FB0 source gallery cardinality metadata repair ONLY","updated_at":"2026-11-21T08:08:59Z","published_at_saved":false,"source_image_count":2,"all_source_images_4x5":true,"cdn_verified_artifact":14699275591,"media_file_transformed":false,"publish_retry_authorized":false,"canonical_source_manifest":"repair/manifests/issue2374-fb-source-gallery-36-20261121.json","cdn_http_headers_verified":true,"source_gallery_fingerprint":"4dff282b3f747fc10571e4d8487ca51d","fb_platform_asset_package_ready":false,"fb_provider_photo_ids_confirmed":false,"cdn_verified_http_readonly_action_run":44883330741,"fresh_human_factory_approval_required":true,"source_order_unique_and_cover_verified":true}},"parent":{"id":"2ecb087d-f797-4c42-8b87-ea2025a9cacd","airtable_record_id":"rec3Qfb5PUT122yMn","content_profile_id":"63c2e81b-0cd1-423d-a033-11366e69bdee","production_request_id":null},"donor":{"id":"0c59d9bd-76ed-4073-9f51-b5ce7aadf0d4","updated_at":"2026-12-23 00:46:46.377+00","platform":"Instagram","output_status":"Approved for Publishing","review_status":"Approved","scheduled_post_date":"2026-12-23 01:14:00+00","do_not_publish":false,"content_item_id":"2ecb087d-f797-4c42-8b87-ea2025a9cacd","content_profile_id":"63c2e81b-0cd1-423d-a033-11366e69bdee","output_caption":"NYC tap water isn’t just safe—it’s famously good. Fed by protected upstate reservoirs, finely treated, and tested constantly, it’s a smart sip whether you’re at a bodega or a park fountain. Bring a reusable bottle and taste why New Yorkers brag about their water.\n#NewYorkCity #NYC #NYCWater #SustainableTravel #Catskills","output_hashtags":"#NewYorkCity #NYC #NYCWater #SustainableTravel #Catskills","clips":[{"url":"https://media.chicagoshining.com/studio/previews/lettered/recckxlmG8R3BkLGE/0.jpg","order":1,"sha256":"cd78fe73e263cf2250cd9e74ba9ec9fe895d610bb29c463539ab3b92b0e31403","source":"legacy_approved_slide_reconstruction","is_cover":true,"asset_name":"Brooklyn-Bridge-6__4x5__fill-crop-v2.jpg","motionStyle":"none","aspect_ratio":"4:5","source_sha256":"84ed70221a61eb2618989d810dd5f48397198c382ae05689f5fc9a52fea7dbd6","googleDriveFileId":"1twiVdmLaEsaKzJswM9_2mQ-TsrPfPW1D","mediaAssetRecordId":"recL863yLgkl5uIKJ","google_drive_file_id":"1twiVdmLaEsaKzJswM9_2mQ-TsrPfPW1D","media_asset_record_id":"recL863yLgkl5uIKJ"},{"url":"https://media.chicagoshining.com/studio/previews/lettered/recckxlmG8R3BkLGE/1.jpg","order":2,"sha256":"eb33390c69e9eb222c02bd53f58d75f43cb58e2b846499a3b600f602d75e9d17","source":"legacy_approved_slide_reconstruction","is_cover":false,"asset_name":"World-Trade-Center-New-Night-5__4x5__fill-crop-v2.jpg","motionStyle":"none","aspect_ratio":"4:5","source_sha256":"aa134e17987fe767d5eb7990fea8277cd8c8462f8a8862434447cd8f33b36ddd","googleDriveFileId":"12X5zOT3sEgliDTcNDuqVF7Rp2HKOLZZy","mediaAssetRecordId":"recKW7woNj2qCapvX","google_drive_file_id":"12X5zOT3sEgliDTcNDuqVF7Rp2HKOLZZy","media_asset_record_id":"recKW7woNj2qCapvX"}],"receipt":{"authority":"supabase","published":false,"scheduled":true,"request_id":"3aefb1f7-9090-4eea-aef3-9dd1b39ef71b","approved_at":"2026-12-22T17:34:30.413Z","output_number":9400,"scheduled_for":"2026-12-23T01:14:00.000Z","actor_provenance":"authenticated_factory_submission","output_record_id":"recckxlmG8R3BkLGE","profile_record_id":"recgtK8Z7eNADNtVy","scheduled_timezone":"America/New_York","approval_actor_record_id":"recaKAksAFrEv21RO"}},"slides":[{"id":"ea094875-fee5-496e-ba05-f30f0ec826f2","airtable_record_id":"recQSUWTkIdOVz0HM","current_order":1,"updated_at":"2026-11-13 17:52:19.637398+00","deleted_from_carousel":false,"ig_child_container_id":null,"fields":{"Is Cover":true,"Slide Name":"Facebook 9401 slide 1","PO_Output_ID":[9401],"Slide Number":1,"Current Order":1,"Review Status":"Final Approved","Final Image URL":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/0.jpg","Platform Output":["recDytuTgIUVlHEiK"],"Current Image URL":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/0.jpg","Asset_4x5_File_URL":"https://drive.google.com/file/d/1twiVdmLaEsaKzJswM9_2mQ-TsrPfPW1D/view?usp=drivesdk","Asset_4x5_Public_URL":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/0.jpg","Shared_Asset_Approved":true,"Watermarked Image URL":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/0.jpg","Asset_4x5_Public_Status":"Ready"}},{"id":"01d123d9-73cb-4c53-ab8f-08818f8c91cf","airtable_record_id":"recVIJeP1HAFhHGyY","current_order":2,"updated_at":"2026-11-13 17:52:19.637398+00","deleted_from_carousel":false,"ig_child_container_id":null,"fields":{"Is Cover":false,"Slide Name":"Facebook 9401 slide 2","PO_Output_ID":[9401],"Slide Number":2,"Current Order":2,"Review Status":"Final Approved","Final Image URL":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/1.jpg","Platform Output":["recDytuTgIUVlHEiK"],"Current Image URL":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/1.jpg","Asset_4x5_File_URL":"https://drive.google.com/file/d/12X5zOT3sEgliDTcNDuqVF7Rp2HKOLZZy/view?usp=drivesdk","Asset_4x5_Public_URL":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/1.jpg","Shared_Asset_Approved":true,"Watermarked Image URL":"https://media.chicagoshining.com/studio/previews/lettered/recDytuTgIUVlHEiK/1.jpg","Asset_4x5_Public_Status":"Ready"}}]}''')
SETTINGS={'FACEBOOK_GRAPH_API_VERSION':'rec9GezMFUC7UMGf9','NYC_FACEBOOK_PAGE_ACCESS_TOKEN':'rec0RcNPp5mCV7kYk','NYC_FACEBOOK_PAGE_ID':'rec6hn6V2xR6k877V'}
PROJ='https://vkwvscgisqsbuwagdvtb.supabase.co'
PROFILE='63c2e81b-0cd1-423d-a033-11366e69bdee'
KEY='SM_4630_Duplicate_Original_Gallery_v1'
HAND='SM_4630_Current_Visibility_Review_Handoff_v1'
PREF='SM_Scheduling_Approval_Preflight_v1'
STALE={'FB_Publish_Status','Auto_Publish_Enabled','Studio_Publish_Dispatch_At','Studio_Publish_Dispatch_Note','Studio_Publish_Dispatch_Count','Publish_Error_Stage','Publish_Error_Message','Studio_Overdue_Provider_Lane_V2_20261120'}
CAP={'calls':20,'rows':50,'bytes':192*1024,'drive_gets':2,'drive_bytes':16*1024*1024,'source_gets':5,'graph_gets':7,'provider_gets':900,'image_bytes':512*1024*1024}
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
    if source:return h=='media.chicagoshining.com' and bool(re.fullmatch(r'/studio/previews/(?:lettered/rec[A-Za-z0-9]{14}/[01]\.jpg|thumbnails/rec[A-Za-z0-9]{14}/cover-4x5\.png)',p.path))
    return any(h==a or h.endswith('.'+a) for a in ('cdninstagram.com','fbcdn.net','fbsbx.com'))
EMPTY=('publish_asset_url','platform_publish_response','platform_publish_response_text','test_run_id','final_file_url','ig_carousel_next_retry_at','publish_hold_set_at','image_output_selected')
def exact(d,r):
    t=d['target']
    need(all(r.get(k)==v for k,v in t.items() if k!='updated_at') and instant(r['updated_at'])==instant(t['updated_at']),'exact_revision_or_state_changed')
    need(r['error_messages']==d['bag'] and r['selected_assets'] is None and r['render_clip_list'] is None and not any(r.get(k) for k in EMPTY),'exact_history_state_changed')
    b=r['error_messages'];pre=b['Studio_Overdue_Preflight_Repair_20261120']
    need(pre['no_saved_creation_identity_found'] is True and pre['prior_dispatch_count']==2 and pre['prior_dispatch_note']=='overdue-rescue: skipped: facebook_not_ready_for_assets' and b.get('Publish_Attempt_Count') is None and b['Studio_Publish_Dispatch_Count']==2 and not any(v for k,v in b.items() if re.search(r'(?:photo|container|remote|creation|post|media)_id$',k,re.I)),'precreation_failure_evidence')
    need(r['do_not_publish'] is True and r['auto_publish_enabled'] is False and r['output_status']=='In Production','held')
def slide_exact(s,r):
    need(all(r.get(k)==v for k,v in s.items() if k!='updated_at') and instant(r['updated_at'])==instant(s['updated_at']),'exact_slide_revision')
    f=r['fields'];i=s['current_order']
    need(f['PO_Output_ID']==[9401] and f['Platform Output']==[D['target']['airtable_record_id']] and f['Final Image URL']==f['Current Image URL']==f['Asset_4x5_Public_URL'] and f['Asset_4x5_Public_Status']=='Ready' and f['Review Status']=='Final Approved' and f['Shared_Asset_Approved'] is True and f['Is Cover']==(i==1) and not s['deleted_from_carousel'] and not r.get('ig_child_container_id'),'original_slide_identity')
    need(not any(v for k,v in f.items() if any(p in k.lower().replace(' ','_') for p in ('photo_id','container_id','remote_id','publish_id','post_id','creation_id'))),'provider_identity_on_slide')
def plan(r,slides,proof,at):
    need(proof['review_eligible'],'no_provider_release')
    clips=[];patches={};retained=[]
    for s in slides:
        i=s['current_order'];c=copy.deepcopy(D['donor']['clips'][i-1]);f=copy.deepcopy(s['fields']);url=f['Final Image URL']
        changes={'Google Drive File ID':c['google_drive_file_id'],'Asset_Family_Key':c['media_asset_record_id']}
        f[KEY]={'at':at,'source_output_number':9400,'source_sha256':c['source_sha256'],'sha256':c['sha256'],'original_fields':{k:{'present':k in f,'value':f.get(k)} for k in changes},'original_slide_approval_preserved':True,'publishing_authorized':False}
        f.update(changes);patches[s['id']]={'fields':f,'updated_at':at}
        retained.append({'slide_record':s['airtable_record_id'],'order':i,'source_url':c['url'],'target_url':url,'asset_record':c['media_asset_record_id'],'drive_id':c['google_drive_file_id'],'sha256':c['sha256']})
        c['url']=url;clips.append(c)
    need(len(clips)==2 and len({c['sha256'] for c in clips})==2,'exact_distinct_media')
    b=copy.deepcopy(r['error_messages']);before=copy.deepcopy(b);stale={k:b.pop(k) for k in STALE if k in b}
    b[KEY]={'at':at,'source_output_number':9400,'source_output_id':D['donor']['id'],'source_approval_receipt':D['donor']['receipt'],'original_error_messages':before,'original_image_count':2,'original_selected_assets':None,'original_render_clip_list':None,'slides':retained,'archived_slide_records':[],'original_approval_labels_preserved':True,'fresh_authenticated_approval_required':True,'publishing_authorized':False}
    b[HAND]={'at':at,'output_number':9401,'prior_local_dispatch_history':stale,'actual_provider_attempt_count_was_absent':True,'historical_nonpublication_proved':False,'current_visible_page_album_and_caption_reconciliation':{'correct_owner':True,'published_posts_bounded_complete':True,'exact_caption_match':False,'complete_album_match':False,'no_visual_candidate':True,**proof},'original_gallery_receipt':KEY,'original_caption':r['output_caption'],'original_hashtags':r['output_hashtags'],'source_image_order_restored_from_same_parent_approved_sibling':True,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'fresh_authenticated_approval_required':True,'publishing_authorized':False}
    b[PREF]={'version':1,'status':'verified','checked_at':at,'signature':compact([r['airtable_record_id'],'Facebook','Multi-Image Post','Native Photo Route',None,r['studio_preview_url'],r['thumbnail_url'],2,r['output_caption']]),'evidence':'public_media_full_bytes_and_geometry_verified','native_source_count':2,'scope':'technical_media_only','requires_human_approval':True,'scheduling_authorized':False,'publishing_authorized':False}
    out={'image_count':2,'image_output_selected':True,'selected_assets':{'authority':'legacy_approved_slide_reconstruction','aspect_ratio':'4:5','selected_clips':clips,KEY:{'source_output_number':9400,'publishing_authorized':False}},'render_clip_list':clips,'output_status':'Ready for Review','review_status':'Review Sent','publish_status':'Not Ready','do_not_publish':False,'auto_publish_enabled':False,'publish_retry_eligible':False,'publish_hold_release_actor':'pipeline-exact-current-visibility-recovery-4630','publish_hold_release_note':'Two original approved source images proven against same-parent companion and current owner-page reconciliation; fresh Factory approval required. Historical nonpublication not claimed.','error_messages':b,'updated_at':at}
    return patches,out
def selftest():
    t=D['target'];need(t['output_number']==9401 and D['donor']['receipt']['output_number']==9400 and len(D['slides'])==2,'exact_scope')
    r={**t,'error_messages':D['bag'],'selected_assets':None,'render_clip_list':None};exact(D,r)
    for s in D['slides']:slide_exact(s,s)
    p,o=plan(r,D['slides'],{'review_eligible':True},'2026-12-23T00:00:00Z')
    need(len(p)==2 and len(o['render_clip_list'])==2 and o['error_messages'][KEY]['original_error_messages']==D['bag'] and all(v['fields']['Review Status']=='Final Approved' for v in p.values()) and not o['auto_publish_enabled'] and not any(k in o for k in ('scheduled_post_date','studio_scheduled_at','published_at','platform_post_url')),'fresh_review_only')
    try:plan(r,D['slides'],{'review_eligible':False},'2026-12-23T00:00:00Z')
    except RuntimeError:pass
    else:raise RuntimeError('unsafe_provider_fixture')
    print('FB9401_ORIGINAL_FIXTURE_PASS')
def main():
    import requests
    from dotenv import load_dotenv
    from PIL import Image
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as gov,native_gallery as ng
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
    with gov.resource_slot('recovery_media_stage',key='issue4630-fb9401-original-review',limit=1,wait_seconds=0):
        t=D['target'];d=D['donor'];fields=','.join(list(t)+['error_messages','selected_assets','render_clip_list',*EMPTY])
        r=batch('platform_outputs','id',[t['id']],fields)[t['id']];exact(D,r)
        parent=batch('content_items','id',[D['parent']['id']],'id,airtable_record_id,content_profile_id,production_request_id')
        need(parent[D['parent']['id']]==D['parent'] and D['parent']['production_request_id'] is None,'legacy_parent')
        need(call('GET','production_request_outputs',{'platform_output_id':'eq.'+t['id'],'select':'id','limit':1},0)==[],'unexpected_request_lineage')
        def active():
            return call('GET','carousel_slides',{'deleted_from_carousel':'eq.false','or':'(fields->PO_Output_ID.cs.[9401])','select':'id,airtable_record_id,current_order,updated_at,deleted_from_carousel,ig_child_container_id,fields','limit':3},2)
        olds={s['id']:s for s in active()};need(set(olds)=={s['id'] for s in D['slides']},'active_membership_changed')
        for s in D['slides']:slide_exact(s,olds[s['id']])
        q=batch('platform_outputs','id',[d['id']],'id,updated_at,platform,output_status,review_status,scheduled_post_date,do_not_publish,content_item_id,content_profile_id,output_caption,output_hashtags,clips:selected_assets->selected_clips,receipt:error_messages->SM_Factory_Supabase_Approval_Receipt')[d['id']]
        need(all(q.get(k)==v for k,v in d.items() if k not in ('updated_at','scheduled_post_date')) and instant(q['updated_at'])==instant(d['updated_at']) and instant(q['scheduled_post_date'])==instant(d['scheduled_post_date']) and q['receipt']['actor_provenance']=='authenticated_factory_submission' and q['content_item_id']==t['content_item_id'] and q['output_caption']==t['output_caption'],'companion_revision')
        assets=batch('media_assets','airtable_record_id',[s['media_asset_record_id'] for s in d['clips']],'airtable_record_id,asset_name,google_drive_file_id,active,do_not_use,asset_status,media_class,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id')
        settings=batch('engagement_settings','airtable_record_id',SETTINGS.values(),'airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value,source:payload->>source,active:payload->>Active')
        cfg={k:settings[v]['value'] for k,v in SETTINGS.items() if settings[v]['name']==k and settings[v]['source']=='pipeline' and settings[v]['active']=='true'};need(set(cfg)==set(SETTINGS) and re.fullmatch(r'v\d{1,2}\.\d',cfg['FACEBOOK_GRAPH_API_VERSION']),'owner_configuration')
        drive=GoogleDriveClient();pics={}
        for s in D['slides']:
            i=s['current_order'];c=d['clips'][i-1];rec=c['media_asset_record_id'];z=assets[rec];fid=c['google_drive_file_id'];f=s['fields']
            need(z['active'] is True and z['do_not_use'] is False and z['asset_status']=='Available' and z['media_class']=='Image' and z['rights']=='Owned' and z['profile']=='recgtK8Z7eNADNtVy' and z['asset_name']==c['asset_name'] and z['google_drive_file_id']==fid and '/d/'+fid+'/' in f['Asset_4x5_File_URL'],'owned_source')
            guard();qual.owner(drive,fid);tick('drive_gets');raw,_=drive.download_file(fid,timeout=60);tick('drive_bytes',len(raw));need(sha(raw)==c['source_sha256'],'original_source_changed')
            donorpic=picture(c['url']);final=picture(f['Final Image URL']);need(donorpic and final and final['sha']==donorpic['sha']==c['sha256'],'companion_media_changed')
            pics[rec]=[a.fingerprints(raw),final['fp'],final['center']]
        need(picture(t['thumbnail_url']),'thumbnail_missing')
        own=cfg['NYC_FACEBOOK_PAGE_ID'];tok=cfg['NYC_FACEBOOK_PAGE_ACCESS_TOKEN'];need(re.fullmatch(r'\d{6,30}',own),'owner_id')
        root='https://graph.facebook.com/'+cfg['FACEBOOK_GRAPH_API_VERSION']+'/'+own;ident=graph(root,tok,{'fields':'id'});need(str(ident.get('id'))==own,'owner_mismatch')
        since=instant('2026-10-30T00:00:00Z');posts=[];seen=set();after=None;complete=False;albums={}
        for _ in range(6):
            params={'fields':'id,created_time,message,full_picture,attachments{media_type,media,subattachments{media_type,media}}','since':int(since.timestamp()),'limit':100}
            if after:params['after']=after
            data=graph(root+'/published_posts',tok,params);need(isinstance(data.get('data'),list),'provider_page_shape')
            for post in data['data']:
                need(str(post['id']).startswith(own+'_'),'owner_post_identity')
                if post['id'] not in seen and instant(post['created_time'])>=since:seen.add(post['id']);posts.append(post)
            pg=data.get('paging',{})
            if not pg.get('next'):complete=True;break
            cursor=pg.get('cursors',{}).get('after');need(cursor and cursor!=after,'provider_page_cursor');after=cursor
        need(complete,'provider_window_incomplete')
        for post in posts:
            us,uncertain,photo=a.attachments(post);need(not uncertain,'provider_album_incomplete');albums[post['id']]=us if photo else set()
        urls=sorted({u for us in albums.values() for u in us});need(0<len(urls)<=CAP['provider_gets'],'provider_image_budget')
        with ThreadPoolExecutor(max_workers=6) as pool:remote=dict(zip(urls,pool.map(lambda u:picture(u,False),urls)))
        need(all(remote.values()),'provider_image_unavailable')
        same=sum(bool(norm(p.get('message'))) and norm(p.get('message'))==norm(t['output_caption']) for p in posts)
        excluded=[rec for rec,fs in pics.items() if any(a.strict(fp,remote[u]['fp']) or a.candidate(a.scores(fp,remote[u]['fp'])) for fp in fs for u in urls)]
        proof={'owner_verified':True,'complete_current_visible':True,'since':'2026-10-30','posts':len(posts),'provider_stills':len(urls),'exact_caption_matches':same,'excluded_source_records':excluded,'distinct_source_photos_seen':len(excluded),'max_same_album_overlap':0 if not excluded else None,'review_eligible':same==0 and not excluded,'historical_nonpublication_proved':False}
        outcome={'n':9401,'review_ready':False,'proof':proof}
        if proof['review_eligible']:
            fresh=batch('platform_outputs','id',[t['id']],'id,updated_at,output_status,do_not_publish,auto_publish_enabled')[t['id']]
            need(fresh['updated_at']==r['updated_at'] and fresh['output_status']=='In Production' and fresh['do_not_publish'] is True and fresh['auto_publish_enabled'] is False,'revision_drift')
            at=dt.datetime.now(dt.timezone.utc).isoformat();patches,p=plan(r,D['slides'],proof,at)
            for s in D['slides']:
                ack=call('PATCH','carousel_slides',{'id':'eq.'+s['id'],'updated_at':'eq.'+s['updated_at'],'deleted_from_carousel':'eq.false','select':'id'},1,patches[s['id']]);need(ack==[{'id':s['id']}],'slide_cas_unconfirmed')
            current=active();need({s['id']:s['fields'] for s in current}=={sid:p['fields'] for sid,p in patches.items()},'source_slide_readback')
            ack=call('PATCH','platform_outputs',{'id':'eq.'+t['id'],'updated_at':'eq.'+r['updated_at'],'do_not_publish':'eq.true','auto_publish_enabled':'eq.false','output_status':'eq.In Production','published_at':'is.null','studio_scheduled_at':'is.null','select':'id'},1,p);need(ack==[{'id':t['id']}],'output_cas_unconfirmed')
            after=batch('platform_outputs','id',[t['id']],'id,output_number,output_status,review_status,publish_status,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,image_count,selected_clip_count,receipt:error_messages->'+KEY+',p:error_messages->'+PREF+',dispatch:error_messages->>Studio_Publish_Dispatch_At,attempt:error_messages->>Publish_Attempt_Count')[t['id']]
            need(after['receipt']==p['error_messages'][KEY] and after['p']==p['error_messages'][PREF] and after['output_status']=='Ready for Review' and after['review_status']=='Review Sent' and after['publish_status']=='Not Ready' and after['do_not_publish'] is False and after['auto_publish_enabled'] is False and after['image_count']==after['selected_clip_count']==2 and not any(after.get(k) for k in ('scheduled_post_date','studio_scheduled_at','published_at','dispatch','attempt')),'final_readback')
            outcome.update({'review_ready':True,'retained_slides':2,'new_slides':0,'archived_slides':0})
        print('FB9401_ORIGINAL_OUTCOME='+compact({'outputs':[outcome],'video_renders':0,'provider_writes':0,'approval_writes':0,'schedule_writes':0,'db':m}),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');args=p.parse_args();selftest()
    if not args.self_test:main()
