"""Exact three-output corrective CDN source re-admission after signed canary completion. Same source, new native revision only.
No renderer/provider calls, no approval, publication, or schedule. Two bounded DB calls.
"""
import argparse,hashlib,json,os,re,sys,time,tempfile,subprocess
from pathlib import Path
SCOPE=json.loads(r'''[{"number":10806,"id":"acf515c9-c4ef-4ca8-b544-70133b157ab3","record":"recsnaD0cpxlyGMZS","prior_revision":"e241b487-e420-4f90-9e29-7b54adcf0806","next_revision":"eed6d9b6-4798-42b9-92e7-0f29e4d255e3","job":"job-20261222164507-85b76f9a-79a13930d284e57a0c52658b7f002180","frames":300,"quiet_revision":"53f388ab-d6e5-4d24-bc5a-7c518cfb5f31","quiet_job":"job-20261222160845-d821116f-6468a76855e00c9c6903836768cd656a","quiet_sha":"8282efd125674838f27d1e5b6f9150f503e20459e50eab271801c4b8f140e228"},{"number":10807,"id":"9998766a-a01d-4bcf-92c4-6d45c31bf12a","record":"recT4GaFiBYbJHcyT","prior_revision":"91da1ed2-2e27-45e9-9c97-52f497370807","next_revision":"54bde565-926e-43f7-bfcd-fd8db85da392","job":"job-20261222164628-0709d0b1-4a174ddb715610efe545942cb15cad45","frames":1072,"quiet_revision":"30f12354-a3c6-4c74-a379-cad3cfa5b346","quiet_job":"job-20261222160916-f11d5edf-726d8f0b7d7e4454f869ad5722894e26","quiet_sha":"37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a"},{"number":10808,"id":"a7745eee-866d-47cc-9f28-1c65c9b1ad7d","record":"recijHHakl6aez5b6","prior_revision":"bdb3f1b9-db23-47be-9a32-431c52200808","next_revision":"c0d151ad-a1a7-4281-bc82-68994cef5e8c","job":"job-20261222164803-38eddb8d-59544072a5ff6781d3649876be2e5886","frames":300,"quiet_revision":"b30f3591-520a-43e3-83d2-3f7dfb88299b","quiet_job":"job-20261222161010-fed1a433-a8e1964cafdf374f1b00dc7d7d0577e5","quiet_sha":"d509353657b7206d32306ed25e55e0010a8f69aaefc0d6086dce7a477b9ec321"}]''')
AUDIO=json.loads(r'''{"original_asset_record":"recGi7dAEYQpjJE1Y","original_asset_id":"23b539bd-bd05-4a5d-a58e-e6998d8fbe01","original_drive_id":"1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI","original_sha256":"6f7ec975072e0f7e8ab0b1714b831fa045a9f62f2f7c6802509eff691b66697c","derivative_drive_id":"1yQbvLadgO-GzaQHLekA1lmTN24ZzSQrE","derivative_sha256":"d3937d08d9745651cf51a48d7ddd87a05cbc366d31bae7485babd5ad61062bbe","derivative_bytes":5189215,"duration_seconds":216.189388,"gain_db":12,"source_lufs":-11.8,"source_peak_db":-2.16,"rights":"Owned","publishing_authorized":false}''')
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
PHASE='startup'
def require(ok,reason):
    if not ok:raise RuntimeError(reason)
def versions(rows):
    require(isinstance(rows,list) and len(rows)==3,'scope_changed')
    expected={}
    for r in rows:
        s=next((x for x in SCOPE if x['id']==r['id']),None)
        require(s and r['output_number']==s['number'] and r['airtable_record_id']==s['record'] and r['revision']==s['prior_revision'] and r['remotion_job_id']==s['job'],'identity_changed')
        require(r['do_not_publish'] is True and r['auto_publish_enabled'] is False and r['render_status']=='Failed' and r['output_status']=='In Production' and r['review_status']=='Changes Requested' and r['publish_status']=='Not Ready','held_state_changed')
        require(r['updated_at'],'version_missing')
        expected[str(s['number'])]=r['updated_at']
    require(len(expected)==3,'scope_changed')
    return expected
def verify_result(body):
    require(isinstance(body,dict) and body.get('accepted') is True and body.get('publishing_authorized') is False and body.get('human_approval_required') is True,'admission_unconfirmed')
    require({(x.get('output_number'),x.get('revision_id'),x.get('state')) for x in body.get('outputs',[])}=={(x['number'],x['next_revision'],'accepted') for x in SCOPE} and len(body['outputs'])==3,'receipt_mismatch')
    return body
def fixture():
    rows=[{'id':s['id'],'output_number':s['number'],'airtable_record_id':s['record'],'revision':s['prior_revision'],'remotion_job_id':s['job'],'do_not_publish':True,'auto_publish_enabled':False,'render_status':'Failed','output_status':'In Production','review_status':'Changes Requested','publish_status':'Not Ready','updated_at':'2026-12-22T16:00:00Z'} for s in SCOPE]
    assert len(versions(rows))==3
    rows[0]['auto_publish_enabled']=True
    try:versions(rows)
    except RuntimeError:pass
    else:raise AssertionError('unsafe state accepted')
    assert len({s['next_revision'] for s in SCOPE})==3 and all(s['prior_revision']!=s['next_revision'] for s in SCOPE)
    assert AUDIO['gain_db']==12 and AUDIO['source_peak_db']<0
    print('ECHO_CDN_SOURCE_REMAINDER_FIXTURE_PASS')
def main():
    global PHASE
    import requests
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as g
    from render.remotion_client import RemotionClient
    require(os.environ.get('SUPABASE_URL','').rstrip('/')==PROJECT,'canonical_project')
    headers={'apikey':os.environ['SUPABASE_SERVICE_ROLE_KEY'],'Authorization':'Bearer '+os.environ['SUPABASE_SERVICE_ROLE_KEY']}
    metric={'db_calls':0,'db_rows':0,'db_decoded_bytes':0,'cdn_reads':0,'provider_writes':0,'render_dispatches':0,'approval_actions':0,'schedule_actions':0}
    def safe():require(g.enabled() and not g.recovery_read_only_active() and not g.circuit_open(),'governor_unavailable')
    PHASE='host_health';safe()
    h=requests.get('http://127.0.0.1:3350/health',timeout=12).json()
    require(h.get('ok') is True and h.get('studio_write_source')==h.get('studio_runner_output_read_source')=='supabase','canonical_runner')
    require(RemotionClient('http://127.0.0.1:3333').selected_photo_admission_ready(),'native_keyed_renderer_unavailable')
    with g.resource_slot('recovery_media_stage',key='issue4874-echo-cdn-source-retry',limit=1,wait_seconds=30):
        PHASE='verify_exact_normalized_music'
        with requests.get('https://media.chicagoshining.com/studio/previews/item4/recDcsvN9hM2YGrF2/RECOVERY-4874-AUDIO-d3937d08d9745651cf51a48d7ddd87a05cbc366d31bae7485babd5ad61062bbe.mp3',headers={'Cache-Control':'no-cache','Accept-Encoding':'identity'},stream=True,timeout=(5,45),allow_redirects=False) as response:
            metric['cdn_reads']+=1;require(response.status_code==200,'cdn_unavailable')
            buf=bytearray()
            for chunk in response.iter_content(65536):
                buf.extend(chunk);require(len(buf)<=AUDIO['derivative_bytes'],'cdn_size_changed')
            b=bytes(buf)
        require(len(b)==AUDIO['derivative_bytes'] and hashlib.sha256(b).hexdigest()==AUDIO['derivative_sha256'],'normalized_cdn_digest_changed')
        # Reuse exact original and derivative byte identity. Verify duration via native ffprobe; no catalog or media writes.
        with tempfile.TemporaryDirectory(prefix='echo-4874-') as td:
            p=Path(td)/'track.mp3';p.write_bytes(b)
            ret=subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','json',str(p)],capture_output=True,timeout=30,check=True)
            duration=float(json.loads(ret.stdout)['format']['duration'])
            require(abs(duration-AUDIO['duration_seconds'])<.2,'normalized_duration_changed')
        def db(method,path,**kwargs):
            safe();require(metric['db_calls']<2,'db_call_budget')
            start=None;failed=True;size=None
            try:
                with g.resource_slot('supabase_read' if method=='GET' else 'supabase_write',limit=g.max_db_reads() if method=='GET' else g.max_db_writes(),wait_seconds=60):
                    safe();metric['db_calls']+=1;start=time.monotonic()
                    with requests.request(method,PROJECT+'/rest/v1/'+path,headers=headers,timeout=(5,25),allow_redirects=False,**kwargs) as r:
                        size=len(r.content);metric['db_decoded_bytes']+=size
                        if r.status_code!=200:
                            try:err=r.json()
                            except ValueError:err={}
                            code=str(err.get('code',''));msg=str(err.get('message',''))
                            reason=msg if re.fullmatch(r'Echo (?:original music authority changed|preserved image artifact changed|CDN source (?:exact output/version or retry conflict|prior artifact or active authority changed|frozen source changed|held retry readback failed))',msg) else 'unclassified_no_replay'
                            print('ECHO_ADMISSION_DB_REJECTION='+json.dumps({'http':r.status_code,'sqlstate':code if re.fullmatch('[A-Z0-9]{5}',code) else 'unknown','reason':reason}),flush=True)
                        require(r.status_code==200 and size<=8192,'bounded_db_response_unconfirmed')
                        b=r.json();failed=False;return b
            finally:
                if start is not None:g.record_db_request(method,failed=failed,latency_ms=(time.monotonic()-start)*1000,decoded_bytes=size)
        PHASE='exact_output_versions'
        rows=db('GET','platform_outputs',params={'id':'in.('+','.join(x['id'] for x in SCOPE)+')','select':'id,output_number,airtable_record_id,updated_at,do_not_publish,auto_publish_enabled,render_status,output_status,review_status,publish_status,remotion_job_id,revision:error_messages->Studio_Scoped_Mix_4324->>revision_id','limit':4})
        metric['db_rows']=len(rows);expected=versions(rows)
        print('ECHO_ADMISSION_PRECONDITIONS='+json.dumps({'outputs':sorted(map(int,expected)),'derivative_verified':True,'db_calls':metric['db_calls'],'publishing_authorized':False},separators=(',',':')),flush=True)
        PHASE='single_atomic_admission'
        result=verify_result(db('POST','rpc/studio_4874_retry_echo_cdn_source',json={'p_expected':expected}))
        print('ECHO_ADMISSION_PROOF='+json.dumps({'receipt':result,'metrics':metric},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();fixture()
    if not a.self_test:
        try:main()
        except Exception as e:
            print('ECHO_ADMISSION_FAILURE='+json.dumps({'phase':PHASE,'type':type(e).__name__,'no_replay':True},separators=(',',':')),flush=True);sys.exit(1)
