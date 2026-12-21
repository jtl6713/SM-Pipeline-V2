"""Release only the b24af33b public route after independent host cleanup."""
import runpy, os, json, re, sys, time
from pathlib import Path
lib=runpy.run_path("repair/scripts/issue2846-remotion-retry-cutover.py")
req,health,tunnel_api_token,remove_rule,RULE=[lib[k] for k in ("req","health","tunnel_api_token","remove_rule","RULE")]
JOB="b24af33b-ec19-49c4-a010-afcead126eb8"
COMMIT="755f3e3934e5b594562b51319e1cb0529a8c68df"
def need(ok,reason):
 if not ok:raise RuntimeError(reason)
def evidence(j):
 need(j.get("status")=="ok" and j.get("exitCode")==0 and j.get("action")=="shell" and j.get("endedAt") and
      "EXACT_B24_CLEANUP_VERIFIED" in j.get("log","").splitlines(),"host_receipt_unverified")
def check():
 fixture={"status":"ok","exitCode":0,"action":"shell","endedAt":"fixture","log":"EXACT_B24_CLEANUP_VERIFIED"}
 evidence(fixture)
 for patch in ({"status":"running"},{"log":"$ echo EXACT_B24_CLEANUP_VERIFIED"},{"exitCode":1},{"action":"unknown"}):
  try:evidence({**fixture,**patch})
  except RuntimeError:continue
  raise AssertionError()
 safe={"hostname":"fixture"}
 assert remove_rule({"ingress":[RULE,safe]})=={"ingress":[safe]}
 for rows in ([safe],[safe,RULE],[RULE,RULE]):
  try:remove_rule({"ingress":rows})
  except RuntimeError:continue
  raise AssertionError()
def main():
 need(os.getenv("GITHUB_EVENT_NAME")=="workflow_dispatch" and os.getenv("GITHUB_REF")=="refs/heads/main" and os.getenv("GITHUB_RUN_ATTEMPT")=="1","dispatch_only")
 mapping=json.loads(Path("deploy/cloud-vm/hostname-map.json").read_text())
 account=os.environ["CLOUDFLARE_ACCOUNT_ID"]
 if account!=mapping["account_id"]:raise RuntimeError("account_unverified")
 cf=tunnel_api_token(os.environ)
 endpoint="https://api.cloudflare.com/client/v4/accounts/"+account+"/cfd_tunnel/"+mapping["tunnel_id"]+"/configurations"
 ops="https://ops.chicagoshining.com"
 token=None
 for name in ("OPS_TOKEN_A","OPS_TOKEN_B","OPS_TOKEN_C"):
  candidate=os.environ.get(name)
  if candidate:
   code,d=req(ops+"/api/catalog",token=candidate)
   print("REMOTION2846_OPS_AUTH_HTTP="+str(code),flush=True)
   if code==200 and d.get("ok") is True:token=candidate;break
 if not token:raise RuntimeError("ops_auth_unavailable")
 def get_cfg():
  code,d=req(endpoint,token=cf)
  if code!=200 or d.get("success") is not True:raise RuntimeError("tunnel_read_unavailable_"+str(code))
  cfg=d["result"]["config"]
  if not isinstance(cfg.get("ingress"),list):raise RuntimeError("invalid_config")
  return cfg
 def put(cfg):
  code,d=req(endpoint,"PUT",cf,{"config":cfg})
  if code!=200 or d.get("success") is not True:raise RuntimeError("tunnel_update_unverified_"+str(code))

 def ready():
  code,d=req(ops+"/api/protected-maintenance/capability",token=token)
  lib["require_capability"](code,d,"same-cap-three")
  lib["wait_ops_idle"](ops,token,request=req,max_wait=30)
  h=health()
  cap=h.get("remotionExecutionCapacity") or {}
  need(h.get("version")==lib["NEW"] and h.get("remotionMaxConcurrent")==3 and cap.get("enabled") is True and cap.get("configured")==3 and (h.get("admissionFence") or {}).get("admissionClosed") is False,"renderer_unverified")
 ready()
 cfg=get_cfg()
 new=remove_rule(cfg)
 command=r"""
$ErrorActionPreference='Stop'
$dir='D:\Content Creation\ChicagoShining Pipeline\Services'
$p=Join-Path $dir 'ops-dashboard\logs\protected-maintenance-@JOB@'
$r=Get-Content -Raw -LiteralPath ($p+'.result.json')|ConvertFrom-Json
$m=Get-Content -Raw -LiteralPath ($p+'.quarantine.json')|ConvertFrom-Json
$d=Get-Content -Raw -LiteralPath (Join-Path $dir 'Remotion_Renderer\.smv2-deployment.json')|ConvertFrom-Json
if($r.id -cne '@JOB@' -or $m.id -cne $r.id -or $m.status -cne 'quarantined' -or $m.request.commit -cne '@COMMIT@' -or $d.deployed_commit -cne '@COMMIT@' -or $r.cleanup -cne 'verified' -or $r.status -cne 'failed' -or $r.action -cne 'protected-maintenance' -or $r.log -cnotmatch 'ISSUE5217_EXACT_MARKER_RECOVERY=independently_verified'){throw 'wrong_receipt'}
if(Test-Path -LiteralPath (Join-Path $dir 'ops-dashboard\logs\protected-maintenance-active.json')){throw 'protected_job_active'}
Write-Output ('EXACT_B24_'+'CLEANUP_VERIFIED')
""".replace("@JOB@",JOB).replace("@COMMIT@",COMMIT)
 code,d=req(ops+"/api/shell","POST",token,{"confirm":True,"command":command})
 jid=(d.get("job") or {}).get("id","")
 need(code==202 and re.fullmatch("[a-f0-9-]{36}",jid),"receipt_read_unavailable")
 for _ in range(12):
  time.sleep(3)
  code,d=req(ops+"/api/jobs/"+jid,token=token)
  j=d.get("job") or {}
  need(code==200 and j.get("id")==jid,"job_unverified")
  if j.get("status")!="running":break
 evidence(j)
 ready()
 need(get_cfg()==cfg,"ingress_changed")
 put(new)
 need(get_cfg()==new,"readback_failed")
 for _ in range(15):
  if req(lib["BASE"]+"/render?cutover="+str(time.time_ns()))[0]==404:
   health()
   print("PUBLIC_RENDER_GATE_RELEASED")
   return
  time.sleep(3)
 raise RuntimeError("public_route_not_confirmed")
if __name__=="__main__":
 check()
 if "--check" not in sys.argv:main()
