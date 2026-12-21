"""Read only. Never send a maintenance or configuration request."""
import os,sys,json,re
JOB='b24af33b-ec19-49c4-a010-afcead126eb8'
def safe(log):
    return [x for x in log.splitlines() if re.fullmatch(r'(?:REMOTION2846|PROTECTED_MAINTENANCE)_[A-Z_]+(?:=[a-z0-9_]+)?',x) or re.fullmatch(r'REMOTION2846_DEPLOY_PASS=\{[a-z0-9_,":. -]+\}',x)]
def main():
 if "--check" in sys.argv:
  assert safe("PROTECTED_MAINTENANCE_EXECUTION_TIMEOUT\nraw\nREMOTION2846_LOCAL_ERROR=failure")==["PROTECTED_MAINTENANCE_EXECUTION_TIMEOUT","REMOTION2846_LOCAL_ERROR=failure"]
  return
 import runpy
 req=runpy.run_path('repair/scripts/issue2846-remotion-retry-cutover.py')['req']
 ops="https://ops.chicagoshining.com"
 token=None
 for name in ("OPS_TOKEN_A","OPS_TOKEN_B","OPS_TOKEN_C"):
  candidate=os.environ.get(name)
  if candidate:
   code,d=req(ops+"/api/catalog",token=candidate)
   print("REMOTION2846_OPS_AUTH_HTTP="+str(code),flush=True)
   if code==200 and d.get("ok") is True:token=candidate;break
 if not token:raise RuntimeError("ops_auth_unavailable")

 code,d=req(ops+"/api/jobs/"+JOB,token=token)
 j=d.get('job') or {}
 assert code==200 and j.get("id")==JOB and j.get("action")=="protected-maintenance"
 assert j.get("status") in ('ok','failed','quarantined','running')
 print("JOB_STATE",j["status"])
 print(*safe(j.get('log',''))[-18:],sep="\n")
 print("PHASE_EVENTS",re.findall(r'^(REMOTION2846_[A-Z_]+)=',j.get('log',''),re.M)[-15:])
 code,h=req("https://render.chicagoshining.com/health")
 cap=h.get("remotionExecutionCapacity") or {}
 print("RENDERER",code,h.get('ok') is True, "fenced",(h.get("admissionFence") or {}).get("admissionClosed") is True,"enabled",cap.get("enabled") is True,"three",cap.get('configured')==3,"available",int(cap.get("available",-1)))
if __name__=="__main__":main()
