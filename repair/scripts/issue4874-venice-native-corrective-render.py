"""Four exact already-accepted Venice revisions, using the existing native R4/R5 stage route.
No new claim identity, renderer direct POST, provider actions, approvals or schedules.
One bounded invocation: max 32 projected Supabase reads, 128KiB decoded, 4 R4 calls, 4 R5 dry runs, 4 R5 actual calls; local status polls only.
"""
import argparse,hashlib,json,os,re,sys,time
from pathlib import Path
TARGETS=json.loads(r'''[{"number":10796,"id":"97576348-64ca-41b1-8dcd-2b2e87bdcd09","record":"recTVyRzJFB9ZzJzK","revision":"1cd5db42-e78c-419b-8d2b-18eaca1845f9","frames":300,"old_job":"job-20261118033833-cb819bc3"},{"number":10797,"id":"ac19bcdc-8060-42fd-9277-6e9ac39cdb4f","record":"recvhqYrMfAFBIntZ","revision":"3dc4b343-c8d7-4935-beeb-3a05b04d7b9a","frames":1524,"old_job":"job-20261118033926-3a9856da"},{"number":10798,"id":"6f70f9de-8882-41d1-9264-400b59b4747c","record":"recXR2YH9OgDc74gO","revision":"3ce66090-9cd9-4aa0-b56f-d5512ec9265c","frames":1524,"old_job":"job-20261118033926-3a9856da"},{"number":10799,"id":"06aca9eb-984d-422f-9e40-53b0fc22fa4a","record":"reczqX7ld3D9ahVrT","revision":"a7b9c0e5-86dc-480c-9b74-8802d5be9ddc","frames":1524,"old_job":"job-20261118033926-3a9856da"}]''')
PROJECT='https://vkwvscgisqsbuwagdvtb.supabase.co'
LOCAL='http://127.0.0.1:3350'
RENDER='http://127.0.0.1:3333'
JOB=re.compile(r'^job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}$')
PHASE='startup'
def require(value,reason):
    if not value:raise RuntimeError(reason)
def check(s,o,r):
    require(o['id']==s['id'] and o['output_number']==s['number'] and o['airtable_record_id']==s['record'] and o['content_number']==2175 and
        r['revision_id']==s['revision'] and r['output_id']==o['id'] and r['output_record_id']==s['record'] and r['previous_job']==s['old_job'] and
        r['incident']=='4874-venice' and int(r['frames'])==s['frames'] and o['revision']==s['revision'] and o['corrective']=='true' and o['marker_state']==r['state'] and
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
    s=TARGETS[0];o={'id':s['id'],'output_number':s['number'],'airtable_record_id':s['record'],'content_number':2175,'revision':s['revision'],'corrective':'true','marker_state':'accepted',
        'do_not_publish':True,'auto_publish_enabled':False,'publish_status':'Not Ready','publish_hold_source':'factory-scoped-mix-4324','render_status':'Ready for Render','output_status':'In Production','review_status':'Changes Requested'}
    o.update({k:None for k in ('published_at','platform_post_url','scheduled_post_date','studio_scheduled_at','youtube_scheduled_publish_at','production_approved_at','remotion_job_id','final_file_url','studio_preview_url','job_marker','status_url')})
    r={'revision_id':s['revision'],'output_id':s['id'],'output_record_id':s['record'],'previous_job':s['old_job'],'incident':'4874-venice','frames':str(s['frames']),'state':'accepted','job_id':None}
    assert check(s,o,r)=='launch'
    o['do_not_publish']=False
    try:check(s,o,r)
    except RuntimeError:pass
    else:raise AssertionError('unheld output accepted')
    print('VENICE_NATIVE_RENDER_FIXTURE_PASS')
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
        meter['db_calls']+=1;require(meter['db_calls']<=32,'db_call_budget')
        t=time.monotonic();failed=True;size=None
        try:
            with g.resource_slot('supabase_read',limit=g.max_db_reads(),wait_seconds=0):
                with requests.get(PROJECT+'/rest/v1/'+table,headers=sb,params={**params,'limit':2},timeout=25,allow_redirects=False) as res:
                    size=len(res.content);meter['db_decoded_bytes']+=size;require(res.status_code==200 and size<=8192 and meter['db_decoded_bytes']<=131072,'db_bound')
                    rows=res.json();require(len(rows)==1,'canonical_identity');meter['db_rows']+=1;failed=False;return rows[0]
        finally:g.record_db_request('GET',failed=failed,latency_ms=(time.monotonic()-t)*1000,decoded_bytes=size)
    def state(s):
        o=one('platform_outputs',{'id':'eq.'+s['id'],'select':'id,output_number,airtable_record_id,content_number,render_status,output_status,review_status,do_not_publish,auto_publish_enabled,publish_status,publish_hold_source,remotion_job_id,final_file_url,studio_preview_url,published_at,platform_post_url,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,production_approved_at,revision:error_messages->Studio_Scoped_Mix_4324->>revision_id,corrective:error_messages->Studio_Scoped_Mix_4324->>corrective,marker_state:error_messages->Studio_Scoped_Mix_4324->>state,job_marker:error_messages->Studio_Scoped_Mix_4324->>job_id,status_url:error_messages->>Remotion_Status_URL'})
        r=one('factory_scoped_mix_4324',{'revision_id':'eq.'+s['revision'],'select':'revision_id,output_id,output_record_id,previous_job,state,job_id,status_url,artifact_job:artifact_reservation->>job_id,incident:mix->corrective->plan->>incident,frames:mix->corrective->plan->payload->>durationInFrames'})
        return check(s,o,r),o,r
    def verify_existing_journal(s):
        # Exact renderer-owned journal key, never a directory scan or new write.
        root=Path(r'D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer')/'selected-photo-render-admission-v1'
        require(root.is_dir() and not root.is_symlink() and root.resolve()==root,'journal_directory_unverified')
        path=root/(hashlib.sha256(s['revision'].encode()).hexdigest()+'.json')
        try: st=path.lstat()
        except FileNotFoundError:return None
        require(path.is_file() and not path.is_symlink() and path.resolve()==path and 0<st.st_size<=4096 and st.st_nlink==1,'journal_unverified')
        data=path.read_bytes();after=path.lstat()
        require(len(data)==st.st_size and after.st_size==st.st_size and after.st_mtime_ns==st.st_mtime_ns and after.st_ino==st.st_ino,'journal_changed')
        v=json.loads(data);require(v.get('schema')==1 and v.get('claim')==s['revision'] and JOB.fullmatch(v.get('jobId') or '') and re.fullmatch(r'[a-f0-9]{64}',v.get('digest') or ''),'journal_unverified')
        return v['jobId']
    def wait_capacity():
        # The renderer reserves capacity BEFORE creating a journal. Never
        # allocate an additional canonical claim or bypass admission.
        from quality_agent.housekeeping_config import selected_photo_admission_token
        token=selected_photo_admission_token();require(token,'renderer_capacity_authority')
        deadline=time.monotonic()+420
        while time.monotonic()<deadline:
            with requests.Session() as session:
                session.trust_env=False
                with session.get(RENDER+'/internal/render-capacity',headers={'Authorization':'Bearer '+token},timeout=10,allow_redirects=False) as res:
                    require(res.status_code==200,'capacity_unverified')
                    h=res.json();meter['capacity_reads']+=1
            c=h.get('execution') or {};require(h.get('ok') is True and h.get('mode')=='execution_reservation_trial' and c.get('enabled') is True and c.get('configured') in (1,2,3) and isinstance(c.get('available'),int),'capacity_unverified')
            if c['available']>0 and not c.get('exclusive'):return
            time.sleep(12)
        raise RuntimeError('capacity_deferred_no_replay')
    def stage(s,name,dry):
        require(name in ('r4','r5') and (name!='r4' or not dry),'stage_fence')
        count='r4_calls' if name=='r4' else ('r5_dry_runs' if dry else 'r5_calls')
        meter[count]+=1;require(meter[count]<=4,'stage_count')
        health()
        res=requests.post(LOCAL+'/stages/'+name,headers=rh,json={'output_record_id':s['record'],'extra':{'max_runs':1,'dry_run':dry}},timeout=180,allow_redirects=False)
        data=res.json();d=data.get('details',{});runs=d.get('runs') or [d.get('run') or {}];run=runs[0] if len(runs)==1 else {}
        why=str(run.get('reason') or 'none');reason=why if re.fullmatch(r'[a-z0-9_]+',why) else 'unclassified'
        print('VENICE_NATIVE_STAGE='+json.dumps({'output_number':s['number'],'stage':name,'dry_run':dry,'http':res.status_code,'reason':reason,'processed':run.get('processed') is True},separators=(',',':')),flush=True)
        return run
    PHASE='native_launch'
    pending=[];harvested=[]
    for s in TARGETS:
        kind,o,r=state(s)
        if kind=='launch':
            known_job=verify_existing_journal(s)
            if known_job is None:wait_capacity()
            elif r['state']!='claimed':raise RuntimeError('unexpected_journal_requires_reconciliation')
            print('VENICE_NATIVE_CAPACITY_GATE='+json.dumps({'output_number':s['number'],'existing_renderer_job':known_job,'same_revision':True},separators=(',',':')),flush=True)
            stage(s,'r4',False)
            kind,o,r=state(s)
            require(kind in ('attached','harvested'),'attach_not_verified')
        job=r['job_id']
        print('VENICE_NATIVE_ATTACHED='+json.dumps({'output_number':s['number'],'revision_id':s['revision'],'job_id':job,'status':kind},separators=(',',':')),flush=True)
        if kind=='harvested':harvested.append(s['number'])
        else:pending.append((s,job))
    require(len({job for s,job in pending})==len(pending),'duplicate_renderer_job')
    PHASE='native_harvest'
    # Poll renderer, not Supabase. Once terminal *per job*, use exact R5 binding and dry-run.
    deadline=time.monotonic()+420
    while pending and time.monotonic()<deadline:
        for s,job in pending[:]:
            meter['local_status_reads']+=1
            data=get(RENDER+'/status/'+job);data=data.get('data') if isinstance(data.get('data'),dict) else data
            require(data.get('jobId')==job,'provider_identity')
            st=str(data.get('status','')).lower()
            if st in ('failed','error','cancelled'):raise RuntimeError('native_render_failed_no_replay')
            if st not in ('completed','complete','done','rendered') or not data.get('renderUrl'):continue
            kind,o,r=state(s);require(r['job_id']==job,'job_drift')
            if kind!='harvested':
                require(kind=='attached','harvest_fence')
                dry=stage(s,'r5',True)
                require(dry.get('dry_run') is True and dry.get('route')=='complete' and dry.get('output_record_id')==s['record'],'r5_dry_run_fenced')
                stage(s,'r5',False)
                kind,o,r=state(s);require(kind=='harvested' and r['job_id']==job,'harvest_not_verified')
            harvested.append(s['number']);pending.remove((s,job))
            print('VENICE_NATIVE_HARVESTED='+json.dumps({'output_number':s['number'],'revision_id':s['revision'],'job_id':job,'held':True},separators=(',',':')),flush=True)
        if pending:time.sleep(12)
    print('VENICE_NATIVE_PROOF='+json.dumps({'harvested':sorted(harvested),'pending':[{'output_number':s['number'],'job_id':j} for s,j in pending],'metrics':meter,'fresh_human_review_required':True,'publishing_authorized':False},separators=(',',':')),flush=True)
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');a=p.parse_args();fixture()
    if not a.self_test:
        try:main()
        except Exception as e:
            reason=str(e) if isinstance(e,RuntimeError) and re.fullmatch(r'[a-z0-9_]+',str(e)) else type(e).__name__
            print('VENICE_NATIVE_BLOCKED='+json.dumps({'phase':PHASE,'reason':reason,'no_replay':True},separators=(',',':')),flush=True);sys.exit(1)
