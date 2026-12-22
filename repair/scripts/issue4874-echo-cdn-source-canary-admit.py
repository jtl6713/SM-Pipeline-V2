"""Exact one-output corrective CDN source re-admission. Same source, new native revision only.
No renderer/provider calls, no approval, publication, or schedule. Two bounded DB calls.
"""
import argparse,hashlib,json,os,re,sys,time,tempfile,subprocess
from pathlib import Path
SCOPE=json.loads(r'''[{"number":10794,"id":"33ce74ab-09db-4573-92d2-cd4431f78ec9","record":"recgUcGLy1Ep3CpGH","prior_revision":"294ac7ed-0323-49bf-9c83-eda5db5d0794","next_revision":"e5bc22d3-af79-4ea2-91dc-ab9bcb7ab566","job":"job-20261222164337-ae059995-9df30b628769a8f89ad5a3ea00435f03","frames":1072,"quiet_revision":"7bd6285a-84dd-4e8d-a67e-72eace5596a5","quiet_job":"job-20261222160750-6aea06bd-9a904add163bab5f83996002a0dc39e9","quiet_sha":"37307d5777a6779cf8e4c90c848da3a96b4ff528ecb90122ea86d578862c1b9a"}]''')
AUDIO=json.loads(r'''{"original_asset_record":"recGi7dAEYQpjJE1Y","original_asset_id":"23b539bd-bd05-4a5d-a58e-e6998d8fbe01","original_drive_id":"1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI","original_sha256":"6f7ec975072e0f7e8ab0b1714b831fa045a9f62f2f7c6802509eff691b66697c","derivative_drive_id":"1yQbvLadgO-GzaQHLekA1lmTN24ZzSQrE","derivative_sha256":"d3937d08d9745651cf51a48d7ddd87a05cbc366d31bae7485babd5ad61062bbe","derivative_bytes":5189215,"duration_seconds":216.189388,"gain_db":12,"source_lufs":-11.8,"source_peak_db":-2.16,"rights":"Owned","publishing_authorized":false}''')
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
PHASE='startup'
def require(ok,reason):
    if not ok:raise RuntimeError(reason)
def versions(rows):
    require(isinstance(rows,list) and len(rows)==1,'scope_changed')
    expected={}
    for r in rows:
        s=next((x for x in SCOPE if x['id']==r['id']),None)
        require(s and r['output_number']==s['number'] and r['airtable_record_id']==s['record'] and r['revision']==s['prior_revision'] and r['remotion_job_id']==s['job'],'identity_changed')
        require(r['do_not_publish'] is True and r['auto_publish_enabled'] is False and r['render_status']=='Failed' and r['output_status']=='In Production' and r['review_status']=='Changes Requested' and r['publish_status']=='Not Ready','held_state_changed')
        require(r['updated_at'],'version_missing')
        expected[str(s['number'])]=r['updated_at']
    require(len(expected)==1,'scope_changed')
    return expected
def verify_result(body):
    require(isinstance(body,dict) and body.get('accepted') is True and body.get('publishing_authorized') is False and body.get('human_approval_required') is True,'admission_unconfirmed')
    require({(x.get('output_number'),x.get('revision_id'),x.get('state')) for x in body.get('outputs',[])}=={(x['number'],x['next_revision'],'accepted') for x in SCOPE} and len(body['outputs'])==1,'receipt_mismatch')
    return body
def fixture():
    rows=[{'id':s['id'],'output_number':s['number'],'airtable_record_id':s['record'],'revision':s['prior_revision'],'remotion_job_id':s['job'],'do_not_publish':True,'auto_publish_enabled':False,'render_status':'Failed','output_status':'In Production','review_status':'Changes Requested','publish_status':'Not Ready','updated_at':'2026-12-22T16:00:00Z'} for s in SCOPE]
    assert len(versions(rows))==1
    rows[0]['auto_publish_enabled']=True
    try:versions(rows)
    except RuntimeError:pass
    else:raise AssertionError('unsafe state accepted')
    assert len({s['next_revision'] for s in SCOPE})==1 and all(s['prior_revision']!=s['next_revision'] for s in SCOPE)
    assert AUDIO['gain_db']==12 and AUDIO['source_peak_db']<0
    print('ECHO_CDN_SOURCE_CANARY_FIXTURE_PASS')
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
        rows=db('GET','platform_outputs',params={'id':'in.('+','.join(x['id'] for x in SCOPE)+')','select':'id,output_number,airtable_record_id,updated_at,do_not_publish,auto_publish_enabled,render_status,output_status,review_status,publish_status,remotion_job_id,revision:error_messages->Studio_Scoped_Mix_4324->>revision_id','limit':2})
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
