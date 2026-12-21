import json,urllib.request,urllib.error
base='http://127.0.0.1:3333'
targets={11204:'job-20261125052526-923be5ce',11709:'job-20261209143205-807a3c16-359265d45be8bb61ee5d15f7e3313e1b'}
def read(path):
    try:
        with urllib.request.urlopen(urllib.request.Request(base+path,headers={'Accept':'application/json','Cache-Control':'no-cache'}),timeout=20) as r:
            return r.status,json.load(r)
    except urllib.error.HTTPError as exc:
        return exc.code,{}
    except Exception:
        return 0,{}
code,h=read('/health')
counters={k:h.get(k) if type(h.get(k)) in (int,float) else None for k in ('remotionActiveRenders','remotionInFlightJobs','remotionQueuedRenders','remotionMaxConcurrent')}
print('4273_CAPACITY='+json.dumps({'http':code,**counters},sort_keys=True),flush=True)
for output,job in targets.items():
    code,data=read('/status/'+job)
    p=data.get('data') if isinstance(data.get('data'),dict) else data
    state=str(p.get('status','')).lower()
    allowed={'completed','complete','done','rendered','failed','processing','rendering','queued','pending','running','cancelled','canceled'}
    print('4273_JOB='+json.dumps({'output':output,'http':code,'exact_job':p.get('jobId')==job,'state':state if state in allowed else 'unknown','render_url_present':bool(p.get('renderUrl')),'progress':p.get('progress') if type(p.get('progress')) in (int,float) else None},sort_keys=True),flush=True)
