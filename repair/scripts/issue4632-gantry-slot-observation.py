"""Read-only observation of the two already-attached Gantry renderer jobs.

Do not treat an absent or running renderer as proof that its owner has died.
"""
import json,os,sqlite3,time
from pathlib import Path

ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
JOBS={"13237":"job-20261217052106-f60f1de0-a5eae380d49c2a7e9d1f9d6c875808f2",
      "13240":"job-20261217052416-6c349fb3-394d3a5e75097a8cc6e2409335c8d323"}

def main():
    import requests
    from dotenv import dotenv_values
    cfg=dotenv_values(ROOT/'.env')
    if str(cfg.get('SUPABASE_URL','')).rstrip('/')!=PROJECT: raise RuntimeError('wrong_project')
    path=Path(str(cfg.get('STUDIO_GOVERNOR_DB_PATH') or ''))
    if not path.is_absolute() or not path.is_file():raise RuntimeError('governor_store_missing')
    secret=cfg.get('PIPELINE_RUNNER_SHARED_SECRET') or ''
    if not secret:raise RuntimeError('runner_secret_missing')
    with sqlite3.connect(path.as_uri()+'?mode=ro',uri=True,timeout=5) as db:
        db.execute('PRAGMA query_only=ON')
        owners=[{'request':r,'state':s,'lease_remaining_s':round(exp-time.time()) if exp else None}
                for r,s,exp in db.execute("SELECT request_id,state,lease_until FROM producer_jobs WHERE state='running'")]
        row=db.execute("SELECT state,token IS NOT NULL,lease_until,available_at,consecutive_yields,resume_requested FROM producer_jobs WHERE request_id=?",('recAPc7latcrSRAI6',)).fetchone()
        pine={'state':row[0],'owner_present':bool(row[1]),'lease_remaining_s':round(row[2]-time.time()) if row[2] else None,
              'available_in_s':round(row[3]-time.time()) if row[3] else None,'consecutive_yields':row[4],'resume_requested':bool(row[5])} if row else None
    with requests.Session() as session:
        session.trust_env=False
        health=session.get('http://127.0.0.1:3350/admin/workload',headers={'X-Pipeline-Secret':secret},timeout=15,allow_redirects=False)
        health.raise_for_status();w=health.json()
        results=[]
        for number,job in JOBS.items():
            response=session.get('http://127.0.0.1:3333/status/'+job,timeout=15,allow_redirects=False)
            if response.status_code==404:
                results.append({'output':number,'http':404,'state':'unknown_not_proof_of_failure'});continue
            response.raise_for_status();body=response.json()
            if body.get('jobId')!=job or body.get('found') is not True:raise RuntimeError('renderer_identity_mismatch')
            results.append({'output':number,'http':200,**{k:body.get(k) for k in ('status','createdAt','updatedAt','startedAt','completedAt','progress')}})
    print('GANTRY_SLOT_OBSERVATION='+json.dumps({'write_actions':0,'owners':owners,'pinecrest_queue':pine,'renderer_jobs':results,
        'workload':{k:w.get(k) for k in ('ok','active_jobs','queued_jobs','exact_preparation_wait_reason','database_circuit_phase')}},separators=(',',':')),flush=True)

if __name__=='__main__':main()
