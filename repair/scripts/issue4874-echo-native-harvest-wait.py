"""Four exact already-attached Echo Park revisions, using only the native R5 existing harvest route.
No new claim identity, renderer direct POST, provider actions, approvals or schedules.
One bounded invocation: max 32 projected Supabase reads, 128KiB decoded, zero R4 calls, max 4 dry-run R5 and 4 live R5, native guarded harvest only.
"""
import argparse,hashlib,json,os,re,sys,time
from pathlib import Path
TARGETS=json.loads(r'''[{"number":10794,"id":"33ce74ab-09db-4573-92d2-cd4431f78ec9","record":"recgUcGLy1Ep3CpGH","revision":"7bd6285a-84dd-4e8d-a67e-72eace5596a5","frames":1072,"old_job":"job-20261118034441-0836c2e0"},{"number":10806,"id":"acf515c9-c4ef-4ca8-b544-70133b157ab3","record":"recsnaD0cpxlyGMZS","revision":"53f388ab-d6e5-4d24-bc5a-7c518cfb5f31","frames":300,"old_job":"job-20261118034700-cf8e85dc"},{"number":10807,"id":"9998766a-a01d-4bcf-92c4-6d45c31bf12a","record":"recT4GaFiBYbJHcyT","revision":"30f12354-a3c6-4c74-a379-cad3cfa5b346","frames":1072,"old_job":"job-20261118034752-abe505ed"},{"number":10808,"id":"a7745eee-866d-47cc-9f28-1c65c9b1ad7d","record":"recijHHakl6aez5b6","revision":"b30f3591-520a-43e3-83d2-3f7dfb88299b","frames":300,"old_job":"job-20261118034912-86cd90d5"}]''')
EXPECTED_JOBS={"10794":"job-20261222160750-6aea06bd-9a904add163bab5f83996002a0dc39e9","10806":"job-20261222160845-d821116f-6468a76855e00c9c6903836768cd656a","10807":"job-20261222160916-f11d5edf-726d8f0b7d7e4454f869ad5722894e26","10808":"job-20261222161010-fed1a433-a8e1964cafdf374f1b00dc7d7d0577e5"}
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
LOCAL='http://127.0.0.1:3350'
RENDER='http://127.0.0.1:3333'
JOB=re.compile(r'^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$')
PHASE='startup'
def require(value,reason):
    if not value:raise RuntimeError(reason)
def check(s,o,r):
    require(o['id']==s['id'] and o['output_number']==s['number'] and o['airtable_record_id']==s['record'] and o['content_number']==2163 and
        r['revision_id']==s['revision'] and r['output_id']==o['id'] and r['output_record_id']==s['record'] and r['previous_job']==s['old_job'] and
        r['incident']=='4874-echo' and int(r['frames'])==s['frames'] and o['revision']==s['revision'] and o['corrective']=='true' and o['marker_state']==r['state'] and
        o['do_not_publish'] is True and o['auto_publish_enabled'] is False and o['publish_status']=='Not Ready' and o['publish_hold_source']=='factory-scoped-mix-4324' and
        not any(o[x] for x in ('published_at','platform_post_url','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','production_approved_at')),
        'exact_revision_or_publication_fence')
    if r['state'] in ('accepted','claimed'):
        require(o['render_status']=='Ready for Render' and o['output_status']=='In Production' and o['review_status']=='Changes Requested' and
            not any(o[x] for x in ('remotion_job_id','final_file_url','studio_preview_url','job_marker','status_url')) and not r['job_id'],'launch_fence')
        return 'launch'
    require(r['state']=='attached' and JOB.fullmatch(r['job_id'] or '') and r['job_id']!=s['old_job'] and o['remotion_job_id']==o['job_marker']==r['job_id'] and
        r['status_url']==o['status_url']==RENDER+'/status/'+r['job_id'],'attached_job_fence')
    if o['render_status']=='Rendered':
        require(o['output_status']=='Ready for Review' and o['final_file_url'] and o['studio_preview_url'] and r['artifact_job']==r['job_id'],'harvest_fence')
        return 'harvested'
    require(o['render_status']=='Rendering' and not o['final_file_url'] and not o['studio_preview_url'],'render_fence')
    return 'attached'
def fixture():
    require(len(TARGETS)==4 and len({s['revision'] for s in TARGETS})==4,'target_scope')
    s=TARGETS[0];o={'id':s['id'],'output_number':s['number'],'airtable_record_id':s['record'],'content_number':2163,'revision':s['revision'],'corrective':'true','marker_state':'accepted',
        'do_not_publish':True,'auto_publish_enabled':False,'publish_status':'Not Ready','publish_hold_source':'factory-scoped-mix-4324','render_status':'Ready for Render','output_status':'In Production','review_status':'Changes Requested'}
    o.update({k:None for k in ('published_at','platform_post_url','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','production_approved_at','remotion_job_id','final_file_url','studio_preview_url','job_marker','status_url')})
    r={'revision_id':s['revision'],'output_id':s['id'],'output_record_id':s['record'],'previous_job':s['old_job'],'incident':'4874-echo','frames':str(s['frames']),'state':'accepted','job_id':None}
    assert check(s,o,r)=='launch'
    assert len(EXPECTED_JOBS)==4 and len(set(EXPECTED_JOBS.values()))==4 and all(JOB.fullmatch(j) for j in EXPECTED_JOBS.values())
    o['do_not_publish']=False
    try:check(s,o,r)
    except RuntimeError:pass
    else:raise AssertionError('unheld output accepted')
    print('ECHO_NATIVE_RENDER_FIXTURE_PASS')
def main():
    global PHASE
    import requests
    from dotenv import load_dotenv
    base=Path.cwd()/'Services'/'pipeline-runner'/'service';load_dotenv(base/'.env',override=False);sys.path.insert(0,str(base))
    if not os.environ.get('PORT','').strip():os.environ['PORT']='3350'
    from studio_produce import workload_governor as g
    require(os.environ.get('SUPABASE_URL','').rstrip('/')==PROJECT,'canonical_project')
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY'];sb={'apikey':key,'Authorization':'Bearer '+key};rh={'X-Pipeline-Secret':os.environ['PIPELINE_RUNNER_SHARED_SECRET']}
    meter={'db_calls':0,'db_rows':0,'db_decoded_bytes':0,'r4_calls':0,'r5_dry_runs':0,'r5_calls':0,'local_status_reads':0,'capacity_reads':0,'publishing_authorized':False}
    def get(url,**kw):
        r=requests.get(url,timeout=25,allow_redirects=False,**kw);r.raise_for_status();return r.json()
    def health():
        h=get(LOCAL+'/health');require(h.get('ok') is True and h.get('studio_write_source')=='supabase' and h.get('studio_runner_output_read_source')=='supabase' and h.get('studio_concurrent_render_claim_protocol')==1 and h.get('workload_governor_enabled') is True and h.get('recovery_read_only') is False,'runner_health')
        w=get(LOCAL+'/admin/workload',headers=rh);require(w.get('ok') is True and w.get('enabled') is True and w.get('database_circuit_phase')=='closed' and w.get('admission_paused') is False and w.get('smv1_maintenance_active') is False,'governor_fence')
    def one(table,params):
        require(g.enabled() and not g.recovery_read_only_active() and not g.circuit_open(),'governor_fence')
        require(meter['db_calls']<32,'db_call_budget')
        t=None;failed=True;size=None
        try:
            with g.resource_slot('supabase_read',limit=g.max_db_reads(),wait_seconds=30):
                require(g.enabled() and not g.recovery_read_only_active() and not g.circuit_open(),'governor_fence')
                meter['db_calls']+=1;t=time.monotonic()
                with requests.get(PROJECT+'/rest/v1/'+table,headers=sb,params={**params,'limit':2},timeout=25,allow_redirects=False) as res:
                    size=len(res.content);meter['db_decoded_bytes']+=size;require(res.status_code==200 and size<=8192 and meter['db_decoded_bytes']<=131072,'db_bound')
                    rows=res.json();require(len(rows)==1,'canonical_identity');meter['db_rows']+=1;failed=False;return rows[0]
        finally:
            if t is not None:g.record_db_request('GET',failed=failed,latency_ms=(time.monotonic()-t)*1000,decoded_bytes=size)
    def state(s):
        o=one('platform_outputs',{'id':'eq.'+s['id'],'select':'id,output_number,airtable_record_id,content_number,render_status,output_status,review_status,do_not_publish,auto_publish_enabled,publish_status,publish_hold_source,remotion_job_id,final_file_url,studio_preview_url,published_at,platform_post_url,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,production_approved_at,revision:error_messages->Studio_Scoped_Mix_4324->>revision_id,corrective:error_messages->Studio_Scoped_Mix_4324->>corrective,marker_state:error_messages->Studio_Scoped_Mix_4324->>state,job_marker:error_messages->Studio_Scoped_Mix_4324->>job_id,status_url:error_messages->>Remotion_Status_URL'})
        r=one('factory_scoped_mix_4324',{'revision_id':'eq.'+s['revision'],'select':'revision_id,output_id,output_record_id,previous_job,state,job_id,status_url,artifact_job:artifact_reservation->>job_id,incident:mix->corrective->plan->>incident,frames:mix->corrective->plan->payload->>durationInFrames'})
        return check(s,o,r),o,r
    def wait_harvest_capacity():
        # #4327 single shared native harvest slot, not the renderer slot.
        # Observe locally only, never take the slot or bypass its owner.
        deadline=time.monotonic()+180
        first=True
        while time.monotonic()<deadline:
            w=get(LOCAL+'/admin/workload',headers=rh)
            require(w.get('ok') is True and w.get('enabled') is True and w.get('database_circuit_phase')=='closed' and w.get('admission_paused') is False and w.get('smv1_maintenance_active') is False,'governor_fence')
            slots=w.get('active_resource_slots')
            require(isinstance(slots,dict),'harvest_capacity_unverified')
            active=slots.get('r5_harvest',0)
            require(isinstance(active,int) and active>=0,'harvest_capacity_unverified')
            if first or active==0:
                print('ECHO_NATIVE_CAPACITY_GATE='+json.dumps({'r5_harvest_active':active,'available':active==0,'publishing_authorized':False},separators=(',',':')),flush=True)
                first=False
            meter['capacity_reads']+=1
            if active==0:return True
            time.sleep(6)
        return False
    def stage(s,name,dry):
        require(name=='r5','stage_fence')
        count='r4_calls' if name=='r4' else ('r5_dry_runs' if dry else 'r5_calls')
        meter[count]+=1;require(meter[count]<=4,'stage_count')
        health()
        res=requests.post(LOCAL+'/stages/'+name,headers=rh,json={'output_record_id':s['record'],'extra':{'max_runs':1,'dry_run':dry}},timeout=180,allow_redirects=False)
        data=res.json();d=data.get('details',{});runs=d.get('runs') or [d.get('run') or {}];run=runs[0] if len(runs)==1 else {}
        why=str(run.get('reason') or 'none');reason=why if re.fullmatch(r'[a-z0-9_]+',why) else 'unclassified'
        print('ECHO_NATIVE_STAGE='+json.dumps({'output_number':s['number'],'stage':name,'dry_run':dry,'http':res.status_code,'reason':reason,'processed':run.get('processed') is True},separators=(',',':')),flush=True)
        return run
    PHASE='native_harvest_only'
    harvested=[];pending=[]
    for s in TARGETS:
        kind,o,r=state(s)
        job=EXPECTED_JOBS[str(s['number'])]
        require(kind in ('attached','harvested') and r['job_id']==job,'already_attached_exact_job_only')
        if kind=='harvested':
            harvested.append(s['number']);continue
        meter['local_status_reads']+=1
        data=get(RENDER+'/status/'+job);data=data.get('data') if isinstance(data.get('data'),dict) else data
        require(data.get('jobId')==job,'provider_identity')
        if str(data.get('status','')).lower() not in ('completed','complete','done','rendered') or not data.get('renderUrl'):
            pending.append({'output_number':s['number'],'job_id':job,'reason':'native_terminal_not_ready'});continue
        if not wait_harvest_capacity():
            pending.append({'output_number':s['number'],'job_id':job,'reason':'shared_native_harvest_slot_busy'});continue
        dry=stage(s,'r5',True)
        if not (dry.get('dry_run') is True and dry.get('route')=='complete' and dry.get('output_record_id')==s['record']):
            pending.append({'output_number':s['number'],'job_id':job,'reason':'native_r5_dry_run_not_ready'});continue
        # Existing R5 claims/reservations own all upload/commit effects.
        # Never invoke R4, change job identity, bypass governor, force a lock, or retry an ambiguous response.
        result=stage(s,'r5',False)
        # Explicit capacity deferral precedes the R5 owner mutation; no replay in this invocation.
        if result.get('reason')=='r5_harvest_capacity_deferred':
            pending.append({'output_number':s['number'],'job_id':job,'reason':'native_slot_race_deferred_no_replay'});continue
        kind,o,r=state(s);require(r['job_id']==job,'job_drift')
        if kind=='harvested':
            harvested.append(s['number'])
            print('ECHO_NATIVE_HARVESTED='+json.dumps({'output_number':s['number'],'revision_id':s['revision'],'job_id':job,'held':True},separators=(',',':')),flush=True)
        else:
            pending.append({'output_number':s['number'],'job_id':job,'reason':'native_harvest_not_verified_no_replay'})
    print('ECHO_NATIVE_PROOF='+json.dumps({'harvested':sorted(harvested),'pending':pending,'metrics':meter,'fresh_human_review_required':True,'publishing_authorized':False},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();fixture()
    if not a.self_test:
        try:main()
        except Exception as e:
            reason=str(e) if isinstance(e,RuntimeError) and re.fullmatch(r'[a-z0-9_]+',str(e)) else type(e).__name__
            print('ECHO_NATIVE_BLOCKED='+json.dumps({'phase':PHASE,'reason':reason,'no_replay':True},separators=(',',':')),flush=True);sys.exit(1)
