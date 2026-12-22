"""One exact protected Venice corrective admission; no render dispatch or provider actions.
The existing durable #4324/#2593 native pipeline owns rendering and independent QA.
No unbounded polling; one projected read and one atomic RPC, no ambiguous replay.
"""
import argparse,hashlib,json,os,re,sys,time
from pathlib import Path
from urllib.parse import urlsplit,urlunsplit
from contextlib import nullcontext
MANIFEST=json.loads(r'''{"run":51076974231,"commit":"1bbacdf50f64fdce56bb193ce6228a25de495caf","images":[{"family":"Venice","record":"recoHsPELqNrUVW4a","raw_drive_id":"1lDD-SJIKABPgHG-qYWANggn4H5R-SH6M","original_sha256":"d9d38aa6a150a4db92f75a505dbd7c5a402a6c41bdee9cf8a4fdeb2beda40d7b","original_dimensions":[3024,4032],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-f99e60d327374796b57c3a60763d7980820fd343d6acd65ef74999c0b9ec829d.jpg","sha256":"f99e60d327374796b57c3a60763d7980820fd343d6acd65ef74999c0b9ec829d","bytes":294592,"dimensions":[1080,1920],"stage_result":"reused","name":"Los Angeles Venice Canals 12"},{"family":"Venice","record":"recgLdyGGZOFvksom","raw_drive_id":"1YlgkHp-kpRcpZ3bDlRVz-F0p70MTSDU_","original_sha256":"9d85630c7d2b297cb887474a70c4d7f784309447c8cadeb77ffecb0a81b2c75f","original_dimensions":[2431,3646],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-a54d22b23912151a830b97ef195327bc1234800054e04765e81eca3e84bf0bec.jpg","sha256":"a54d22b23912151a830b97ef195327bc1234800054e04765e81eca3e84bf0bec","bytes":731233,"dimensions":[1080,1920],"stage_result":"reused","name":"Los Angeles Venice Canals 11"},{"family":"Venice","record":"recVWP3x44kUwvO5q","raw_drive_id":"1KMdC3yJwssaHhaeAM5Tzb57Y41Rw34m5","original_sha256":"c6b07d2766e5675fd8c1da06a18b00ff6ce75f1eee6c4e4c434952e6cd3af083","original_dimensions":[3400,5094],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-2ba2b4dfcb0da08f7f53412621ba73849a9aa723b500616c23f169409daaedb9.jpg","sha256":"2ba2b4dfcb0da08f7f53412621ba73849a9aa723b500616c23f169409daaedb9","bytes":658828,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 10"},{"family":"Venice","record":"recniKMqVxjfFK4Pr","raw_drive_id":"1JoOYsk0vGNrYhpXChB0MCFWlZMjrQs-y","original_sha256":"cdd598718dfca5f79d99800bd59b65b48c06d92d5c71185bb3269aa55ecd420f","original_dimensions":[3000,4000],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-064afe58d8b896b8573333ff145c40a57cb1f3c7bcabc603d8a987ab8f5067aa.jpg","sha256":"064afe58d8b896b8573333ff145c40a57cb1f3c7bcabc603d8a987ab8f5067aa","bytes":305036,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 9"},{"family":"Venice","record":"rec9nE4iz4KdZhNdm","raw_drive_id":"1kU8xATKwHFDYnnP1u30jXSKs1qilJoUd","original_sha256":"a5e4fd582d7add3747ea8b795f5d1f00705053a99334f599c04721e1bfda3afa","original_dimensions":[4160,6240],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-f90790eceeb5763b17fb50461f87f151523b12f1275bbc1984471113a560aa5d.jpg","sha256":"f90790eceeb5763b17fb50461f87f151523b12f1275bbc1984471113a560aa5d","bytes":602269,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 8"},{"family":"Venice","record":"recIZvRX6e0z9tSH5","raw_drive_id":"1qaKeOoJyXln9IOFx6Aij-1Xic_bS_Q5K","original_sha256":"5c64e6c92af49777ec9bb6f4c546464730df12149067c00d942a2d8096157029","original_dimensions":[3670,5505],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-ec883255620e9cb5e1b738e5148ee407a34fdcf3626fc87266a79edd1737d96c.jpg","sha256":"ec883255620e9cb5e1b738e5148ee407a34fdcf3626fc87266a79edd1737d96c","bytes":397230,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 7"},{"family":"Venice","record":"recc9vczyy5uMMUwk","raw_drive_id":"1iSnu0kEtJgwDWe3pjwaSzN0sdTF2K2dV","original_sha256":"7e48b3f35185825a4ed8c1716d1fd4a6965c02d05a99fd87a57b4a0c8daf5fd8","original_dimensions":[3024,4032],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-f788a17304b6c07eb09c63e05ca74d2d63f4ee9f5b187d2cbcb19f463b405a6f.jpg","sha256":"f788a17304b6c07eb09c63e05ca74d2d63f4ee9f5b187d2cbcb19f463b405a6f","bytes":391930,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 6"},{"family":"Venice","record":"recS3oCn7gIOJ8kud","raw_drive_id":"1k4z8Zb1N8nFzjffvS-cUStGAiLL4jfWO","original_sha256":"73fb56624d4c768513967af163c6c813f47e82cb0b21536f039e9bc35c32dfa1","original_dimensions":[3489,5234],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-bff8b6e3d8f25376a19adbc3307956699d8fe022e7b5b24c256687ed06753990.jpg","sha256":"bff8b6e3d8f25376a19adbc3307956699d8fe022e7b5b24c256687ed06753990","bytes":631145,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 5"},{"family":"Venice","record":"recxxcSYu0fACyHie","raw_drive_id":"1HCVaKptLUAKLrUPjU6Pkc3dmRGry6mi4","original_sha256":"8f6208d198ff068fe046462645d6e164f5a4bd6938d479d93d7ff8c9f2e40585","original_dimensions":[2961,3951],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-c4e872d319ce43db907e853040d3179fe99d749cd8ed4dedb3f477145b33026b.jpg","sha256":"c4e872d319ce43db907e853040d3179fe99d749cd8ed4dedb3f477145b33026b","bytes":568117,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 4"},{"family":"Venice","record":"reckfQETr7rYWzeC4","raw_drive_id":"1emtobdW01d2YvkS2GCiGtd4CYaaUqPrW","original_sha256":"b6e405efa90f0b528fd0f377d345c15dcc369014b17bb054af8dea9079fb2dd4","original_dimensions":[3000,4000],"url":"https://media.chicagoshining.com/studio/previews/item4/recTdRt2oiZUmL21V/RECOVERY-4874-cdb1dfe4762ad5445f79e9c6cd329decaf337603fa9407c1caa80133e28efa19.jpg","sha256":"cdb1dfe4762ad5445f79e9c6cd329decaf337603fa9407c1caa80133e28efa19","bytes":338726,"dimensions":[1080,1920],"stage_result":"created","name":"Los Angeles Venice Canals 3"}],"outputs":[{"number":10796,"record":"recTVyRzJFB9ZzJzK","job":"job-20261118033833-cb819bc3","old_asset_ids":["recTQKJjx1AiAA8Uu"],"old_filename":"studio-PR-20261118033157-8Y5159-instagram-story.mp4","frames":300,"n":1,"platform":"Instagram","type":"Story","id":"97576348-64ca-41b1-8dcd-2b2e87bdcd09","revision":"1cd5db42-e78c-419b-8d2b-18eaca1845f9"},{"number":10797,"record":"recvhqYrMfAFBIntZ","job":null,"old_asset_ids":["recTQKJjx1AiAA8Uu","recKWxy8gKyVjL70U","rec5ilVvySmecrEHZ","recNpmepXtSAKJdJF","rec4eF2mtmCMv5QfB","recSY5yanQkf3Wi2l","recRzQO9Cpsh3KO35","recUUMpeaS3EkuI1t","recG82JwJ12sBVazW","recY2N8cV09qn7vcF"],"old_filename":"studio-PR-20261118033157-8Y5159-youtube-short.mp4","frames":1524,"n":10,"platform":"YouTube","type":"Short","id":"ac19bcdc-8060-42fd-9277-6e9ac39cdb4f","revision":"3dc4b343-c8d7-4935-beeb-3a05b04d7b9a"},{"number":10798,"record":"recXR2YH9OgDc74gO","job":"job-20261118033926-3a9856da","old_asset_ids":["recTQKJjx1AiAA8Uu","recKWxy8gKyVjL70U","rec5ilVvySmecrEHZ","recNpmepXtSAKJdJF","rec4eF2mtmCMv5QfB","recSY5yanQkf3Wi2l","recRzQO9Cpsh3KO35","recUUMpeaS3EkuI1t","recG82JwJ12sBVazW","recY2N8cV09qn7vcF"],"old_filename":"studio-PR-20261118033157-8Y5159-instagram-reel.mp4","frames":1524,"n":10,"platform":"Instagram","type":"Reel","id":"6f70f9de-8882-41d1-9264-400b59b4747c","revision":"3ce66090-9cd9-4aa0-b56f-d5512ec9265c"},{"number":10799,"record":"reczqX7ld3D9ahVrT","job":null,"old_asset_ids":["recTQKJjx1AiAA8Uu","recKWxy8gKyVjL70U","rec5ilVvySmecrEHZ","recNpmepXtSAKJdJF","rec4eF2mtmCMv5QfB","recSY5yanQkf3Wi2l","recRzQO9Cpsh3KO35","recUUMpeaS3EkuI1t","recG82JwJ12sBVazW","recY2N8cV09qn7vcF"],"old_filename":"studio-PR-20261118033157-8Y5159-tiktok-video-draft.mp4","frames":1524,"n":10,"platform":"TikTok","type":"Video Draft","id":"06aca9eb-984d-422f-9e40-53b0fc22fa4a","revision":"a7b9c0e5-86dc-480c-9b74-8802d5be9ddc"}]}''')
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
        require(r['updated_at'] and r['incident_topic']=='Venice Canals' and not r['revision'],'hold_owner_changed')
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
    require(len(MANIFEST['images'])==10 and len(MANIFEST['outputs'])==4,'manifest_scope')
    require(len({x['id'] for x in MANIFEST['outputs']})==4 and len({x['revision'] for x in MANIFEST['outputs']})==4,'manifest_scope')
    rows=[{'id':s['id'],'output_number':s['number'],'airtable_record_id':s['record'],'do_not_publish':True,'auto_publish_enabled':False,
           'render_status':'Rendered','output_status':'Changes Requested' if s['job'] is None else 'Ready for Review',
           'updated_at':'2026-12-22T14:00:00Z','incident_topic':'Venice Canals','revision':None} for s in MANIFEST['outputs']]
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
    print('VENICE_ADMIT_FIXTURE_PASS')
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
            safe();key=up.preview_key('recTdRt2oiZUmL21V','RECOVERY-4874-'+x['sha256'],'.jpg')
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
            safe();metric['db_calls']+=1;require(metric['db_calls']<=2,'db_call_budget')
            start=time.monotonic();failed=True;size=None
            try:
                with g.resource_slot('supabase_read' if method=='GET' else 'supabase_write',limit=g.max_db_reads() if method=='GET' else g.max_db_writes(),wait_seconds=0):
                    with requests.request(method,PROJECT+'/rest/v1/'+path,headers=headers,timeout=(5,25),allow_redirects=False,**kwargs) as r:
                        size=len(r.content);metric['db_decoded_bytes']+=size
                        if r.status_code!=200:
                            # Only fixed SQLSTATE and tightly allowlisted incident failure text.
                            try: err=r.json()
                            except ValueError: err={}
                            code=str(err.get('code',''))
                            message=str(err.get('message',''))
                            allowed=re.fullmatch(r'Venice (?:exact output identity changed|correction revision collision|exact owned source changed|prior shared artifact lineage changed|held scope or version changed for 1079[6789]|historical sources incomplete|shared legacy package changed|Meta historical media hold changed|exact creative package changed|ordered source/timing changed|timing mismatch|correction readback not verified)',message)
                            print('VENICE_ADMISSION_DB_REJECTION='+json.dumps({'http':r.status_code,'sqlstate':code if re.fullmatch(r'[A-Z0-9]{5}',code) else 'unknown','reason':message if allowed else 'unclassified_no_replay'},separators=(',',':')),flush=True)
                        require(r.status_code==200 and size<=8192,'bounded_db_response_unconfirmed')
                        b=r.json();failed=False;return b
            finally:g.record_db_request(method,failed=failed,latency_ms=(time.monotonic()-start)*1000,decoded_bytes=size)
        PHASE='exact_output_versions'
        rows=db('GET','platform_outputs',params={'id':'in.('+','.join(x['id'] for x in MANIFEST['outputs'])+')','select':'id,output_number,airtable_record_id,updated_at,do_not_publish,auto_publish_enabled,render_status,output_status,incident_topic:error_messages->Studio_LA_Media_Mismatch_Repair->>correct_topic,revision:error_messages->Studio_Scoped_Mix_4324->>revision_id','limit':5})
        metric['db_rows']=len(rows)
        expected=versions(rows)
        print('VENICE_ADMISSION_PRECONDITIONS='+json.dumps({'outputs':sorted(map(int,expected)),'verified_images':10,'db_calls':metric['db_calls'],'publishing_authorized':False},separators=(',',':')),flush=True)
        PHASE='single_atomic_admission'
        result=verify_result(db('POST','rpc/studio_4874_admit_venice_corrective',json={'p_expected':expected}))
        print('VENICE_ADMISSION_PROOF='+json.dumps({'receipt':result,'metrics':metric},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();fixture()
    if not a.self_test:
        try:main()
        except Exception as e:
            print('VENICE_ADMISSION_FAILURE='+json.dumps({'phase':PHASE,'type':type(e).__name__,'no_replay':True},separators=(',',':')),flush=True)
            sys.exit(1)
