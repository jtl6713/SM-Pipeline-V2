"""#4630 exact four previously staged originals -> ordinary Factory review.
Technical hold disposition only; no approval, schedule, publication or provider call.
Use the existing native-gallery contract and shared protected Ops lane.
"""
import argparse, datetime as dt, hashlib, importlib.util, io, json, os, re, sys
from pathlib import Path
from urllib.parse import urlencode

KEY='SM_Studio_Native_Gallery_2873'
DISPOSITION='SM_4630_Exact_Media_Review_Handoff_v1'
STAGE='SM_4630_Original_Held_Slide_Stage_v1'
REV={10356:'2026-12-21T13:38:39.506618+00:00',10782:'2026-12-21T03:59:16.817254+00:00',10784:'2026-12-21T03:59:16.955537+00:00',10790:'2026-12-21T03:59:17.106381+00:00'}
FINGERPRINT={10356:'96b84e1eec5f5db27c76c5f490d8b79d5cf586fbbd310f96be3a250364dc07e1',10782:'5db1d0fc55f8fc3b66c80625f5fe2b04bf8bd317137ffaaeaf6def1c2d876d0e',10784:'0f61f6f7cff5db55c58a858078a8030680aea0b9da9fd6848e7cedbf846d4088',10790:'8b88c5888d26631152b374e04cb87077d232fe44ac5b06b7d7d9e22e8c417fa2'}
PREVIOUS='SM_False_Changes_Requested_Recovery_2563'
HIST='SM_Factory_User_Submitted_Approval_Reconciled_20261117'
RECEIPT='SM_Factory_Supabase_Approval_Receipt'
LA='Studio_LA_Gallery_Preflight_Repair'
FUTURE='Studio_Future_Preflight_Repair_20261120'
COUNTS={'calls':0,'rows':0,'bytes':0}
MAX={'calls':35,'rows':110,'bytes':512*1024}

def need(ok, msg):
    if not ok: raise RuntimeError(msg)

def stamp(value):return dt.datetime.fromisoformat(str(value).replace('Z','+00:00'))
def compact(value):return json.dumps(value,ensure_ascii=False,separators=(',',':'))
def sha(value):return hashlib.sha256(compact(value).encode()).hexdigest()
def tally(rows):
    need(isinstance(rows,list),'response_shape')
    COUNTS['rows']+=len(rows);COUNTS['bytes']+=len(compact(rows).encode())
    need(all(COUNTS[k]<=MAX[k] for k in MAX),'db_budget')
    return rows

def call():
    COUNTS['calls']+=1;need(COUNTS['calls']<=MAX['calls'],'call_budget')

def read(q,table,params,cap):
    call();rows=q.request(table+'?'+urlencode({**params,'limit':str(cap+1)}))
    need(isinstance(rows,list) and len(rows)<=cap,'row_budget');return tally(rows)

def batch(q,table,key,ids,select,cap):
    vv=sorted(set(ids));need(vv and len(vv)<=cap and all(re.fullmatch('[A-Za-z0-9_-]+',v) for v in vv),'exact_scope')
    return read(q,table,{key:'in.('+','.join(vv)+')','select':select},cap)

def by(rows,key):
    result={r[key]:r for r in rows};need(len(result)==len(rows),'duplicate_identity');return result

def historical_no_attempt(row,t):
    bag=row['error_messages'];n=t['n'];m=bag.get(PREVIOUS) or {}
    need(m.get('issue')==2563 and m.get('reason')=='production_media_recovery_required' and m.get('operation')=='false_human_revision_reclassification' and m.get('publishing_authorized') is False and m.get('publish_hold_preserved') is True,'system_hold_provenance')
    # Explicit human, rights, legal, provider, dispatch, retry and other safety fences remain hard stops.
    known={PREVIOUS,HIST,RECEIPT,LA,FUTURE,'FB_Resolved_Publish_Mode'}
    fence=re.compile(r'(^|_)(hold|held|fence|rehold|lock|locked|started|attempt|dispatch|provider|container|published|retry)(_|$)|(?:post|media|publish)_id$|approval_receipt|approval_reconciled|legal.?block|rights.?block|copyright',re.I)
    need(not any(v for k,v in bag.items() if k not in known and fence.search(k)),'unrecognized_incident_evidence')
    need(not any(row.get(k) for k in ('publish_hold_reason','publish_hold_source','publish_hold_set_at','published_at','platform_post_url','platform_publish_response','platform_publish_response_text','publish_asset_url','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','test_run_id','production_approved_at','publish_retry_eligible')),'provider_or_independent_hold')
    if n==10356:
        p=bag.get(FUTURE) or {};h=bag.get(HIST) or {}
        need(p.get('reason')=='native_gallery_has_zero_prepared_slides' and p.get('provider_mutations')==0 and h.get('external_platform_publish_attempted') is False and h.get('factory_server_batch_accepted') is False and not bag.get(RECEIPT),'cloud_gate_prior_preflight')
    else:
        p=bag.get(LA) or {};h=bag.get(RECEIPT) or {}
        need(p.get('cause')=='Zero required Carousel Slides rows and image preparation counters missing despite approved native photo route' and h.get('authority')=='supabase' and h.get('output_number')==n and h.get('output_record_id')==t['rid'] and h.get('approved_at')==t['prior_receipt_at'] and h.get('scheduled') is False and h.get('published') is False,'historical_approval_not_delivery')
    need(stamp(p['at']) < stamp(p['prior_schedule']) and stamp(p['at']) < stamp(m['at']) and 'fresh' in p['action'].lower(),'preflight_before_original_due')
    return {'prior_preflight_at':p['at'],'prior_schedule':p['prior_schedule'],'prior_schedule_withdrawn_before_due':True,'evidence_scope':'no_attempt_technical_preflight_only','historical_approval_is_not_current':True}

def prepared_clip(c,variant,proof,i):
    # Preserve original creative and asset metadata; authoritative family is the exact available variant row.
    url=c.get('url') or c.get('src');fid=c.get('google_drive_file_id') or c.get('googleDriveFileId')
    old=c.get('media_asset_record_id') or c.get('mediaAssetRecordId')
    return {**c,'order':i,'url':url,'src':url,'google_drive_file_id':fid,'googleDriveFileId':fid,'media_asset_record_id':variant,'mediaAssetRecordId':variant,'original_media_asset_record_id':old,'aspect_ratio':'4:5','is_cover':i==1,'sha256':proof,'media_kind':'photo','mediaKind':'photo'}

def build(stage,row,t,slides,variants,hashes,parent,at):
    n=t['n'];selected=row['selected_assets'];request_id=selected['production_request_record_id'];cs=selected['selected_clips']
    evidence=historical_no_attempt(row,t)
    need(len(cs)==len(slides)==len(hashes)==4 and len(set(hashes))==4,'count')
    clips=[];fields=[]
    for i,(c,s,h) in enumerate(zip(cs,slides,hashes),1):
        f=s['fields'];p=f.get(STAGE) or {};u,d,original,order=stage.ident(c);v=variants[d]
        need(s.get('airtable_record_id')==stage.sid(t['rid'],i) and s.get('current_order')==i and s.get('deleted_from_carousel') is False and f.get('Platform Output')==[t['rid']] and f.get('PO_Output_ID')==[n] and f.get('Content Item')==[parent] and f.get('Slide Number')==i and f.get('Final Image URL')==f.get('Current Image URL')==f.get('Asset_4x5_Public_URL')==u and f.get('Google Drive File ID')==d and f.get('Asset_Family_Key')==original and f.get('Is Cover')==(i==1) and f.get('Review Status')=='Pending Review' and f.get('Approved For Final') is False and f.get('Shared_Asset_Approved') is False and not f.get('FB_Photo_ID') and not f.get('IG_Child_Container_ID') and not f.get(KEY),'staged_slide_changed')
        need(p.get('request_id')==request_id and p.get('source_asset_id')==c.get('source_asset_id') and p.get('sha256')==h and p.get('package_sha256')==FINGERPRINT[n] and p.get('technical_only') is True and p.get('human_approval_required') is True and p.get('publishing_authorized') is False,'staged_byte_receipt')
        clips.append(prepared_clip(c,v,h,i));fields.append(f)
    need(len({c['media_asset_record_id'] for c in clips})==4,'variant_identity')
    fp=sha([[c['order'],c['media_asset_record_id'],c['google_drive_file_id'],c['url'],c['sha256']] for c in clips])
    marker={'complete':True,'request_id':request_id,'package_sha256':fp,'prepared_at':at,'slide_count':4,'human_approval_required':True,'provider_writes':0,'skipped_exact_duplicate_sources':[]}
    result=[]
    for c,f in zip(clips,fields):
        result.append({**f,'Asset_Family_Key':c['media_asset_record_id'],'Review Status':'Review Sent',KEY:{'request_id':request_id,'package_sha256':fp,'sha256':c['sha256'],'owned_media_verified':True,'human_approval_required':True}})
    bag={**row['error_messages']};need(not bag.get(KEY) and not bag.get(DISPOSITION),'already_disposed')
    # All historical audit records remain intact; only this exact obsolete system media hold is disposed.
    bag[DISPOSITION]={**evidence,'at':at,'staged_package_sha256':FINGERPRINT[n],'package_sha256':fp,'approval_required':True,'publishing_authorized':False,'provider_writes':0,'schedule_writes':0,'source':'issue4630 protected original media handoff'}
    bag[KEY]=marker
    cover=clips[0]['url'];caption=row['output_caption']
    sig=[t['rid'],t['platform'],row.get('studio_output_type'),'Native Photo Route',row.get('final_file_url'),cover,cover,4,caption]
    bag['SM_Scheduling_Approval_Preflight_v1']={'version':1,'status':'verified','checked_at':at,'signature':compact(sig),'evidence':'public_media_full_bytes_and_geometry_verified','native_source_count':4,'scope':'technical_media_only','requires_human_approval':True,'scheduling_authorized':False,'publishing_authorized':False}
    package={**selected,'selected_clips':clips,'aspect_ratio':'4:5','target_total_frames':4,'render_prep':{**(selected.get('render_prep') or {}),'render_total_frames':4,'render_clip_list_json':compact(clips)},KEY:marker}
    patch={'selected_assets':package,'render_clip_list':clips,'selected_clip_count':4,'aspect_ratio':'4:5','thumbnail_url':cover,'studio_preview_url':cover,'output_status':'Ready for Review','review_status':'Review Sent','publish_status':'Not Ready','image_output_selected':True,'image_count':4,'asset_aspect_family':'4:5','auto_publish_enabled':False,'publish_retry_eligible':False,'do_not_publish':False,'publish_hold_release_actor':'pipeline-media-recovery-4630','publish_hold_release_note':'Exact previously missing owned gallery media verified. Fresh authenticated Factory approval required; no publishing authority granted.','error_messages':bag,'updated_at':at}
    if t['platform']=='Facebook':patch['fb_image_publish_mode']='Multi-Photo Collage'
    need(not any(k in patch for k in ('scheduled_post_date','studio_scheduled_at','published_at','platform_post_url','production_approved_at')),'schedule_write_forbidden')
    return result,patch

def runner_port(value):
    return value if str(value or "").strip() else "3350"

def load_mod(path,name):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

def selftest(stage):
    assert runner_port(None)==runner_port('')==runner_port('  ')=='3350' and runner_port('3360')=='3360'
    # Exercise the real conversion, including approved, prior-attempt and unknown-hold rejection.
    t=stage.TARGETS[0];n=t['n'];p='rec12345678901234';rid=t['rid'];at='2026-12-21T13:40:00+00:00'
    cs=[{'order':i,'url':f'https://media.chicagoshining.com/studio/previews/lettered/{rid}/{i-1}.jpg','google_drive_file_id':f'drive_file_01234567{i}','media_asset_record_id':f'rec{i:014d}','source_asset_id':t['source'][i-1]} for i in range(1,5)];h=[str(i)*64 for i in range(1,5)]
    row={'selected_assets':{'production_request_record_id':p,'selected_clips':cs},'output_caption':stage.NEW_CAPTION,'error_messages':{PREVIOUS:{'issue':2563,'reason':'production_media_recovery_required','operation':'false_human_revision_reclassification','publishing_authorized':False,'publish_hold_preserved':True,'at':'2026-11-21T23:56:09+00:00'},FUTURE:{'reason':'native_gallery_has_zero_prepared_slides','provider_mutations':0,'at':'2026-11-21T04:00:41Z','prior_schedule':'2027-02-09T11:30:00Z','action':'obtain fresh human approval'},HIST:{'external_platform_publish_attempted':False,'factory_server_batch_accepted':False}}}
    slides,_=stage.slide_rows(t,p,cs,h,row)
    for s in slides:s['fields'][STAGE]['package_sha256']=FINGERPRINT[n]
    vv={c['google_drive_file_id']:f'rec{i+4:014d}' for i,c in enumerate(cs,1)}
    frames,patch=build(stage,row,t,slides,vv,h,p,at)
    assert len(frames)==4 and patch['output_status']=='Ready for Review' and patch['auto_publish_enabled'] is False and patch['publish_status']=='Not Ready' and patch['do_not_publish'] is False and all(f['Approved For Final'] is False and f['Shared_Asset_Approved'] is False for f in frames)
    assert patch['error_messages'][HIST]==row['error_messages'][HIST] and patch['error_messages'][PREVIOUS]==row['error_messages'][PREVIOUS]
    for bad in ({**row,'publish_hold_source':'owner'},{**row,'error_messages':{**row['error_messages'],'Publish_Started_At':'yes'}},{**row,'error_messages':{**row['error_messages'],'Unrelated_Review_Hold':True}}):
        try:build(stage,bad,t,slides,vv,h,p,at)
        except RuntimeError:pass
        else:raise AssertionError('unsafe_release')
    changed=[{**slides[0],'fields':{**slides[0]['fields'],'Approved For Final':True}},*slides[1:]]
    try:build(stage,row,t,changed,vv,h,p,at)
    except RuntimeError:pass
    else:raise AssertionError('approved_slide_mutation')
    print('ISSUE4630_REVIEW_HANDOFF_FIXTURE_PASS')

def main(stage,args):
    import requests
    from PIL import Image
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False)
    os.environ['PORT']=runner_port(os.environ.get('PORT'))
    sys.path.insert(0,str(base))
    q=load_mod(args.qualifier,'qualification');need(os.environ['SUPABASE_URL'].rstrip('/')==q.PROJECT,'wrong_project')
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as governor
    def allowed():need(governor.enabled() and not governor.recovery_read_only_active() and not governor.circuit_open(),'governor_unavailable')
    def patch(table,params,body,select):
        allowed();call();key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];res=requests.patch(q.PROJECT+'/rest/v1/'+table,params={**params,'select':select},headers={'apikey':key,'Authorization':'Bearer '+key,'Prefer':'return=representation'},json=body,timeout=25,allow_redirects=False)
        need(res.ok,'mutation_unconfirmed_do_not_replay');ack=tally(res.json());need(len(ack)==1,'cas_unconfirmed_do_not_replay');return ack[0]
    allowed();health=requests.get('http://127.0.0.1:3350/health',timeout=15).json();need(health.get('ok') is True and health.get('studio_write_source')==health.get('studio_runner_output_read_source')=='supabase','canonical_runner_unverified')
    ts=stage.TARGETS;ids=[t['id'] for t in ts]
    out=stage.OUT+',error_messages,publish_hold_set_at,publish_asset_url,platform_publish_response_text,studio_output_type,final_file_url'
    with governor.resource_slot('recovery_media_stage',key='issue4630-four-held-native-review-handoff',limit=1,wait_seconds=0):
        allowed();before=by(batch(q,'platform_outputs','id',ids,out,4),'id')
        need(set(before)==set(ids),'output_cardinality')
        # Idle/no-op: one exact read; no automatic replay after partial results.
        if all(r.get('output_status')=='Ready for Review' and r.get('error_messages',{}).get(DISPOSITION) for r in before.values()):
            print('ALREADY_HANDED_OFF_DO_NOT_REPLAY');return
        for t in ts:
            r=before[t['id']];n=t['n'];need(stamp(r['updated_at'])==stamp(REV[n]),'new_output_revision')
            stage.validate(r,{**t,'updated_at':REV[n],'caption':stage.NEW_CAPTION if n==10356 else t['caption']});historical_no_attempt(r,t)
        profiles=by(batch(q,'content_profiles','id',[t['profile'] for t in ts],'id,airtable_record_id',2),'id')
        parents=by(batch(q,'content_items','id',[t['parent'] for t in ts],'id,airtable_record_id,content_profile_id',3),'id')
        allcs=[c for t in ts for c in before[t['id']]['selected_assets']['selected_clips']]
        families=by(batch(q,'media_assets','airtable_record_id',[stage.ident(c)[2] for c in allcs],stage.ASSET,16),'airtable_record_id')
        variants=by(batch(q,'media_assets','google_drive_file_id',[stage.ident(c)[1] for c in allcs],stage.ASSET,16),'google_drive_file_id')
        link_or='('+','.join('fields->PO_Output_ID.cs.'+compact([t['n']]) for t in ts)+')'
        sel='id,airtable_record_id,current_order,deleted_from_carousel,fields,updated_at'
        slides=read(q,'carousel_slides',{'deleted_from_carousel':'eq.false','or':link_or,'select':sel},16);need(len(slides)==16,'linked_inventory')
        groups={t['n']:[] for t in ts}
        for s in slides:
            ns=s['fields'].get('PO_Output_ID');need(isinstance(ns,list) and len(ns)==1 and ns[0] in groups,'slide_owner');groups[ns[0]].append(s)
        drive=GoogleDriveClient();plans=[];at=dt.datetime.now(dt.timezone.utc).isoformat();cache={}
        for t in ts:
            r=before[t['id']];profile=profiles[t['profile']]['airtable_record_id'];parent=parents[t['parent']];need(parent['content_profile_id']==t['profile'],'parent_profile');cs=r['selected_assets']['selected_clips'];mapping={};hashes=[]
            for c in cs:
                allowed();u,f,a,i=stage.ident(c);orig=families[a];v=variants[f];need(stage.owned(orig,profile) and stage.owned(v,profile),'source_rights')
                if orig['google_drive_file_id']!=f:need(c.get('source')=='studio_platform_variant' and str(v.get('transfer') or '').startswith('ITEM4-VARIANT-') and str(v.get('transfer') or '').endswith('-'+c['source_asset_id']+'-4x5'),'variant_lineage')
                if f not in cache:q.owner(drive,f);cache[f]=True
                data=bytearray()
                with requests.get(u,stream=True,allow_redirects=False,timeout=(10,15)) as res:
                    need(res.status_code==200,'cdn');
                    for chunk in res.iter_content(65536):data.extend(chunk);need(len(data)<=12*1024*1024,'media_budget')
                with Image.open(io.BytesIO(data)) as im:need(im.format=='JPEG' and im.size==(1080,1350),'geometry');im.verify()
                with Image.open(io.BytesIO(data)) as im:im.load()
                hashes.append(hashlib.sha256(data).hexdigest());mapping[f]=v['airtable_record_id']
            ss=sorted(groups[t['n']],key=lambda s:s['current_order']);frames,body=build(stage,r,t,ss,mapping,hashes,parent['airtable_record_id'],at);plans.append((t,r,ss,frames,body))
        # All four complete/qualified before first mutation. Slide CAS then indexed readback;
        # parent remains fenced during incomplete or ambiguous slide updates. Never retry blindly.
        current=by(batch(q,'platform_outputs','id',ids,'id,updated_at,output_status,do_not_publish,auto_publish_enabled',4),'id');need(all(current[t['id']]['updated_at']==before[t['id']]['updated_at'] and current[t['id']]['do_not_publish'] is True and current[t['id']]['auto_publish_enabled'] is False for t in ts),'revision_drift')
        for t,r,ss,frames,body in plans:
            for s,f in zip(ss,frames):
                ack=patch('carousel_slides',{'id':'eq.'+s['id'],'updated_at':'eq.'+s['updated_at'],'deleted_from_carousel':'eq.false'},{'fields':f,'updated_at':at},'id');need(ack['id']==s['id'],'slide_ack')
        actual=by(read(q,'carousel_slides',{'deleted_from_carousel':'eq.false','or':link_or,'select':sel},16),'id');need(len(actual)==16 and all(actual[s['id']]['fields']==f for _,_,ss,frames,_ in plans for s,f in zip(ss,frames)),'slide_readback')
        for t,r,ss,frames,body in plans:
            ack=patch('platform_outputs',{'id':'eq.'+r['id'],'updated_at':'eq.'+r['updated_at'],'do_not_publish':'eq.true','auto_publish_enabled':'eq.false','published_at':'is.null','studio_scheduled_at':'is.null','output_status':'eq.In Production'},body,'id');need(ack['id']==r['id'],'output_ack')
        actual=by(batch(q,'platform_outputs','id',ids,'id,output_number,output_status,review_status,publish_status,auto_publish_enabled,do_not_publish,scheduled_post_date,studio_scheduled_at,published_at,marker:error_messages->'+KEY+',disposition:error_messages->'+DISPOSITION,4),'id')
        for t,r,ss,frames,body in plans:
            a=actual[r['id']];need(a['output_status']=='Ready for Review' and a['review_status']=='Review Sent' and a['publish_status']=='Not Ready' and a['auto_publish_enabled'] is False and a['do_not_publish'] is False and not any(a.get(k) for k in ('scheduled_post_date','studio_scheduled_at','published_at')) and a['marker']==body['error_messages'][KEY] and a['disposition']==body['error_messages'][DISPOSITION],'handoff_readback')
        print('ISSUE4630_HANDOFF_OUTCOME='+compact({'outputs':[t['n'] for t in ts],'review_ready':4,'slides':16,'technical_hold_releases':4,'approval_actions':0,'schedule_actions':0,'provider_writes':0,'db':COUNTS}),flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--stage',required=True);parser.add_argument('--qualifier');parser.add_argument('--self-test',action='store_true');args=parser.parse_args();stage=load_mod(args.stage,'stage');selftest(stage)
    if not args.self_test:main(stage,args)
