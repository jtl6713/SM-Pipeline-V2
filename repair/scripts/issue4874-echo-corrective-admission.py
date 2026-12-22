"""One exact protected Echo Park corrective admission; no render dispatch or provider actions.
The existing durable #4324/#2593 native pipeline owns rendering and independent QA.
No unbounded polling; one projected read and one atomic RPC, no ambiguous replay.
"""
import argparse,hashlib,json,os,re,sys,time
from pathlib import Path
from urllib.parse import urlsplit,urlunsplit
from contextlib import nullcontext
MANIFEST=json.loads(r'''{"run":51092319494,"commit":"3159211658e3be53806583b99e2b9aecc32235ca","images":[{"family":"Echo","record":"reclgHudgyjh9PSYO","raw_drive_id":"1neyDsw7QrtCifptkwXehNqy3hfu8Fq-_","original_sha256":"369f1d5eb8ba7007cb2428be68eae683985e842d631d842b9e96ed112d5fc9ae","original_dimensions":[2500,3334],"url":"https://media.chicagoshining.com/studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-248e2f1547d58e12dbc1e5dd3fe6bc5cf528687e6dac87c311040a0f6a5ee2d2.jpg","sha256":"248e2f1547d58e12dbc1e5dd3fe6bc5cf528687e6dac87c311040a0f6a5ee2d2","bytes":409364,"dimensions":[1080,1920],"stage_result":"created","name":"Echo Park 20"},{"family":"Echo","record":"recC3gk2HImc4Ejh0","raw_drive_id":"15hAA-ggE4QNOGSb9Z2pEt_dr8qt-6rIZ","original_sha256":"b32079f4133e829a0ddaed7989670aff522aea4fe4265deffdf63d43ba24fe19","original_dimensions":[1920,1440],"url":"https://media.chicagoshining.com/studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-a961688b7909de7311fc26d3cbc0b808dd761634ef0a467fb935524758117b16.jpg","sha256":"a961688b7909de7311fc26d3cbc0b808dd761634ef0a467fb935524758117b16","bytes":338174,"dimensions":[1080,1920],"stage_result":"created","name":"Echo Park 19"},{"family":"Echo","record":"recxALG4pEa7wO98B","raw_drive_id":"1HdnMZ3PflGoKWd9aMpLVOXLOSXQ-xof3","original_sha256":"1fcb2cafb142171a5d6339cd58c5cb91e42cc8ef7715473aab87c6879fcfc1e0","original_dimensions":[1170,2239],"url":"https://media.chicagoshining.com/studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-69a7295e3836f8d5585ef4487300c496a1c0e190cc8f8cd1c9d2c25cb7c304d0.jpg","sha256":"69a7295e3836f8d5585ef4487300c496a1c0e190cc8f8cd1c9d2c25cb7c304d0","bytes":343059,"dimensions":[1080,1920],"stage_result":"created","name":"Echo Park 14"},{"family":"Echo","record":"rec9S63alkMVBq1Nn","raw_drive_id":"1Qqs28UsyDMDRUX8RvtoekchCqsPTEmn2","original_sha256":"4276b3069fa3ae98a7819ec305ac8de614b821af26c8f82f4fc12df3662337a2","original_dimensions":[960,1280],"url":"https://media.chicagoshining.com/studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-f1d0261a32e0304763d0e0d13ec6a89d426a9cdb58b41debdf52e5ece3ab2364.jpg","sha256":"f1d0261a32e0304763d0e0d13ec6a89d426a9cdb58b41debdf52e5ece3ab2364","bytes":336731,"dimensions":[1080,1920],"stage_result":"created","name":"Echo Park 6"}],"outputs":[{"number":10794,"record":"recgUcGLy1Ep3CpGH","job":"job-20261118034441-0836c2e0","old_asset_ids":["recANjBPNH1GHB9P2","recg88HMjiteeeVfm","rechFS7WKCWm5AorE","recUFNZY4yQZWvgLT","recInJsN4NgS3ctFm","reciSas7SmTss6s5Z","rec3HSrqWu4r89Pnc","rec0rm8I0NAmg3g8x","rec2xl5bwk0ImrQtU","recUN7zZwpUtETGVb"],"old_filename":"studio-PR-20261118033320-DTL5PD-instagram-reel.mp4","frames":1072,"n":10,"platform":"Instagram","type":"Reel","id":"33ce74ab-09db-4573-92d2-cd4431f78ec9","revision":"7bd6285a-84dd-4e8d-a67e-72eace5596a5","image_order":[0,1,3,2,0,3,1,2,3,0]},{"number":10806,"record":"recsnaD0cpxlyGMZS","job":"job-20261118034700-cf8e85dc","old_asset_ids":["recANjBPNH1GHB9P2"],"old_filename":"studio-PR-20261118033320-DTL5PD-facebook-story.mp4","frames":300,"n":1,"platform":"Facebook","type":"Story","id":"acf515c9-c4ef-4ca8-b544-70133b157ab3","revision":"53f388ab-d6e5-4d24-bc5a-7c518cfb5f31","image_order":[0]},{"number":10807,"record":"recT4GaFiBYbJHcyT","job":"job-20261118034752-abe505ed","old_asset_ids":["recANjBPNH1GHB9P2","recg88HMjiteeeVfm","rechFS7WKCWm5AorE","recUFNZY4yQZWvgLT","recInJsN4NgS3ctFm","reciSas7SmTss6s5Z","rec3HSrqWu4r89Pnc","rec0rm8I0NAmg3g8x","rec2xl5bwk0ImrQtU","recUN7zZwpUtETGVb"],"old_filename":"studio-PR-20261118033320-DTL5PD-facebook-reel.mp4","frames":1072,"n":10,"platform":"Facebook","type":"Reel","id":"9998766a-a01d-4bcf-92c4-6d45c31bf12a","revision":"30f12354-a3c6-4c74-a379-cad3cfa5b346","image_order":[0,1,3,2,0,3,1,2,3,0]},{"number":10808,"record":"recijHHakl6aez5b6","job":"job-20261118034912-86cd90d5","old_asset_ids":["recANjBPNH1GHB9P2"],"old_filename":"studio-PR-20261118033320-DTL5PD-instagram-story.mp4","frames":300,"n":1,"platform":"Instagram","type":"Story","id":"a7745eee-866d-47cc-9f28-1c65c9b1ad7d","revision":"b30f3591-520a-43e3-83d2-3f7dfb88299b","image_order":[1]}]}''')
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
PHASE='startup'
def require(condition,code):
    if not condition: raise RuntimeError(code)
def versions(rows):
    require(isinstance(rows,list) and len(rows)==4,'exact_scope_changed')
    expected={}
    for r in rows:
        s=next((x for x in MANIFEST['outputs'] if x['id']==r['id']),None)
        require(s and r['output_number']==s['number'] and r['airtable_record_id']==s['record'],'identity_changed')
        require(r['do_not_publish'] is True and r['auto_publish_enabled'] is False,'hold_changed')
        require(r['render_status']=='Rendered' and r['output_status']==('Changes Requested' if s['job'] is None else 'Ready for Review'),'already_admitted_or_scope_changed')
        require(r['updated_at'] and r['incident_topic']=='Echo Park' and not r['revision'],'hold_owner_changed')
        expected[str(s['number'])]=r['updated_at']
    require(len(expected)==4,'exact_scope_changed')
    return expected
def verify_result(body):
    require(isinstance(body,dict) and body.get('accepted') is True and body.get('already_accepted') is False
            and body.get('publishing_authorized') is False and body.get('human_approval_required') is True,'admission_unconfirmed')
    require({(x.get('output_number'),x.get('revision_id'),x.get('state')) for x in body.get('outputs',[])}
            =={(x['number'],x['revision'],'accepted') for x in MANIFEST['outputs']} and len(body['outputs'])==4,'receipt_mismatch')
    return body
def fixture():
    require(len(MANIFEST['images'])==4 and len(MANIFEST['outputs'])==4,'manifest_scope')
    require(len({x['id'] for x in MANIFEST['outputs']})==4 and len({x['revision'] for x in MANIFEST['outputs']})==4,'manifest_scope')
    rows=[{'id':s['id'],'output_number':s['number'],'airtable_record_id':s['record'],'do_not_publish':True,'auto_publish_enabled':False,
           'render_status':'Rendered','output_status':'Changes Requested' if s['job'] is None else 'Ready for Review',
           'updated_at':'2026-12-22T14:00:00Z','incident_topic':'Echo Park','revision':None} for s in MANIFEST['outputs']]
    assert len(versions(rows))==4
    rows[1]['revision']='active'
    try:versions(rows)
    except RuntimeError:pass
    else:raise AssertionError('active correction accepted')
    body={'accepted':True,'already_accepted':False,'publishing_authorized':False,'human_approval_required':True,'outputs':[{'output_number':s['number'],'revision_id':s['revision'],'state':'accepted'} for s in MANIFEST['outputs']]}
    assert verify_result(body)==body
    body['publishing_authorized']=True
    try:verify_result(body)
    except RuntimeError:pass
    else:raise AssertionError('publishing authorization accepted')
    print('ECHO_ADMIT_FIXTURE_PASS')
def main():
    global PHASE
    PHASE='host_setup'
    import requests
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service'
    load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip(): os.environ['PORT']='3350'
    from studio_produce import workload_governor as g
    from integrations.r2_upload import R2UploadClient
    from render.remotion_client import RemotionClient
    require(os.environ.get('SUPABASE_URL','').rstrip('/')==PROJECT,'canonical_project')
    headers={'apikey':os.environ['SUPABASE_SERVICE_ROLE_KEY'],'Authorization':'Bearer '+os.environ['SUPABASE_SERVICE_ROLE_KEY']}
    metric={'db_calls':0,'db_rows':0,'db_decoded_bytes':0,'storage_heads':0,'cdn_gets':0,'provider_writes':0,'render_dispatches':0,'approval_actions':0,'schedule_actions':0}
    def safe():require(g.enabled() and not g.recovery_read_only_active() and not g.circuit_open(),'governor_unavailable')
    PHASE='host_health';safe()
    h=requests.get('http://127.0.0.1:3350/health',timeout=12).json()
    require(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner')
    require(RemotionClient('http://127.0.0.1:3333').selected_photo_admission_ready(),'native_keyed_renderer_unavailable')
    with g.resource_slot('recovery_media_stage',key='issue4874-la-corrected-video-candidates',limit=1,wait_seconds=0):
        PHASE='verify_storage';up=R2UploadClient()
        origin=urlsplit(up._upload_url())
        require(origin.scheme=='https' and origin.hostname and not origin.username and not origin.password,'storage_authority')
        endpoint=urlunsplit((origin.scheme,origin.netloc,'/lifecycle/object','',''))
        for x in MANIFEST['images']:
            safe();key=up.preview_key('recDcsvN9hM2YGrF2','RECOVERY-4874-'+x['sha256'],'.jpg')
            require(up.preview_url(key)==x['url'],'candidate_identity')
            with requests.get(endpoint,params={'key':key},headers=up._headers(),timeout=(5,20),allow_redirects=False) as r:
                metric['storage_heads']+=1
                b=r.json();require(r.status_code==200 and b.get('ok') is True and b.get('object',{}).get('key')==key and b['object'].get('size')==x['bytes'],'candidate_storage_changed')
            with requests.get(x['url'],headers={'Cache-Control':'no-cache','Accept-Encoding':'identity'},stream=True,timeout=(5,25),allow_redirects=False) as r:
                metric['cdn_gets']+=1;require(r.status_code==200,'candidate_media_unavailable')
                sha=hashlib.sha256();size=0
                for chunk in r.iter_content(65536):
                    size+=len(chunk);require(size<=x['bytes'],'candidate_size_changed');sha.update(chunk)
                require(size==x['bytes'] and sha.hexdigest()==x['sha256'],'candidate_hash_changed')
        def db(method,path,**kwargs):
            safe();require(metric['db_calls']<2,'db_call_budget')
            start=None;failed=True;size=None
            try:
                with g.resource_slot('supabase_read' if method=='GET' else 'supabase_write',limit=g.max_db_reads() if method=='GET' else g.max_db_writes(),wait_seconds=60):
                    safe();metric['db_calls']+=1;start=time.monotonic()
                    with requests.request(method,PROJECT+'/rest/v1/'+path,headers=headers,timeout=(5,25),allow_redirects=False,**kwargs) as r:
                        size=len(r.content);metric['db_decoded_bytes']+=size
                        if r.status_code!=200:
                            # Only fixed SQLSTATE and tightly allowlisted incident failure text.
                            try: err=r.json()
                            except ValueError: err={}
                            code=str(err.get('code',''))
                            message=str(err.get('message',''))
                            allowed=re.fullmatch(r'Echo Park (?:exact output identity changed|correction revision collision|exact owned source changed|prior shared artifact lineage changed|held scope or version changed for (?:10794|1080[678])|historical sources incomplete|shared legacy package changed|Meta historical media hold changed|exact creative package changed|ordered source/timing changed|timing mismatch|correction readback not verified)',message)
                            print('ECHO_ADMISSION_DB_REJECTION='+json.dumps({'http':r.status_code,'sqlstate':code if re.fullmatch(r'[A-Z0-9]{5}',code) else 'unknown','reason':message if allowed else 'unclassified_no_replay'},separators=(',',':')),flush=True)
                        require(r.status_code==200 and size<=8192,'bounded_db_response_unconfirmed')
                        b=r.json();failed=False;return b
            finally:
                if start is not None:g.record_db_request(method,failed=failed,latency_ms=(time.monotonic()-start)*1000,decoded_bytes=size)
        PHASE='exact_output_versions'
        rows=db('GET','platform_outputs',params={'id':'in.('+','.join(x['id'] for x in MANIFEST['outputs'])+')','select':'id,output_number,airtable_record_id,updated_at,do_not_publish,auto_publish_enabled,render_status,output_status,incident_topic:error_messages->Studio_LA_Media_Mismatch_Repair->>correct_topic,revision:error_messages->Studio_Scoped_Mix_4324->>revision_id','limit':5})
        metric['db_rows']=len(rows)
        expected=versions(rows)
        print('ECHO_ADMISSION_PRECONDITIONS='+json.dumps({'outputs':sorted(map(int,expected)),'verified_images':4,'db_calls':metric['db_calls'],'publishing_authorized':False},separators=(',',':')),flush=True)
        PHASE='single_atomic_admission'
        result=verify_result(db('POST','rpc/studio_4874_admit_echo_corrective',json={'p_expected':expected}))
        print('ECHO_ADMISSION_PROOF='+json.dumps({'receipt':result,'metrics':metric},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();fixture()
    if not a.self_test:
        try:main()
        except Exception as e:
            print('ECHO_ADMISSION_FAILURE='+json.dumps({'phase':PHASE,'type':type(e).__name__,'no_replay':True},separators=(',',':')),flush=True)
            sys.exit(1)
