"""Exact-version protected Remotion retry release; no legacy bootstrap.
Only exact render path is temporarily fenced; no unrelated ingress edits.
For the new scoped transport, an ambiguous/failed accepted operation retains the public gate pending exact owner reconciliation.
"""
import argparse,copy,hashlib,json,os,re,time
from pathlib import Path
from urllib.request import Request,build_opener,HTTPRedirectHandler
from urllib.error import HTTPError
class NoRedirect(HTTPRedirectHandler):
 def redirect_request(self,*a,**k):return None
opener=build_opener(NoRedirect)
HOST="render.chicagoshining.com"
BASE="https://"+HOST
RULE={"hostname":HOST,"path":"(?i)^/render/?$","service":"http_status:503"}
LEGACY="2026-12-06-4090-interrupted-recovery-v1"
NEW="2026-12-09-4403-concurrent-memory-v1"
def req(url,method="GET",token=None,body=None):
 # Match the proven Ops audit transport (curl, no redirects). Never log
 # token values, bodies, raw response or stderr.
 import subprocess
 args=["curl","-sS","--max-time","25","--max-filesize","4000000",
       "-w","\n%{http_code}","-X",method,"-H","Accept: application/json","-H","Cache-Control: no-cache"]
 if token:args+=["-H","Authorization: Bearer "+token]
 if body is not None:args+=["-H","Content-Type: application/json","--data-binary","@-"]
 args.append(url)
 p=subprocess.run(args,input=None if body is None else json.dumps(body).encode(),capture_output=True,timeout=30)
 if p.returncode: return 0,{}
 raw,sep,status=p.stdout.rpartition(b"\n")
 if not sep or not re.fullmatch(rb"[0-9]{3}",status):return 0,{}
 try:d=json.loads(raw)
 except ValueError:d={}
 return int(status),d
def wait_ops_idle(ops,token,request=req,sleep=time.sleep,clock=time.monotonic,max_wait=180):
 # The global status fan-out probes every service. Read it only to establish
 # actual lock ownership; while occupied use that exact Ops job receipt.
 # No unlock, shell, write, or retry of a dispatch is authorized here.
 deadline=clock()+max_wait
 settled=set()
 def pause():
  remaining=deadline-clock()
  if remaining<=0:raise RuntimeError("ops_idle_busy_timeout")
  sleep(min(15,remaining))
 while True:
  if clock()>=deadline:raise RuntimeError("ops_idle_busy_timeout")
  code,status=request(ops+"/api/status",token=token)
  verified=code==200 and isinstance(status,dict) and status.get("ok") is True and "activeJobId" in status
  print("REMOTION2846_OPS_IDLE_HTTP="+str(code)+" verified="+str(verified).lower(),flush=True)
  if not verified:raise RuntimeError("ops_idle_status_unverified_"+str(code))
  active=status["activeJobId"]
  if active is None:
   print("REMOTION2846_OPS_IDLE_PASS",flush=True)
   return
  if not isinstance(active,str) or not re.fullmatch(r"[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}",active):
   raise RuntimeError("ops_idle_lock_identity_invalid")
  if active in settled:raise RuntimeError("ops_idle_lock_stale")
  print("REMOTION2846_OPS_BUSY_JOB="+active,flush=True)
  while True:
   if clock()>=deadline:raise RuntimeError("ops_idle_busy_timeout")
   code,body=request(ops+"/api/jobs/"+active,token=token)
   j=body.get("job") if isinstance(body,dict) else None
   if code!=200 or not isinstance(body,dict) or body.get("ok") is not True or not isinstance(j,dict) or j.get("id")!=active or j.get("status") not in ("running","ok","failed"):
    raise RuntimeError("ops_idle_job_unverified_"+str(code))
   state=j["status"]
   print("REMOTION2846_OPS_BUSY_STATE="+state,flush=True)
   if state in ("ok","failed"):
    if not isinstance(j.get("endedAt"),str) or not j["endedAt"] or type(j.get("exitCode")) is not int or ((state=="ok")!=(j["exitCode"]==0)):
     raise RuntimeError("ops_idle_job_terminal_unverified")
    settled.add(active)
    break
   pause()

def health():
 code,d=req(BASE+"/health?cutover="+str(time.time_ns()))
 if code!=200 or d.get("ok") is not True:raise RuntimeError("public_health_unverified")
 return d
def remove_rule(cfg):
 out=copy.deepcopy(cfg)
 rows=out["ingress"]
 if not rows or rows[0]!=RULE or rows.count(RULE)!=1:raise RuntimeError("owned_gate_not_exact")
 out["ingress"]=rows[1:]
 return out
def release_mode(owner_assisted_stop=False, adaptive_two=False, adaptive_three=False, same_cap_three=False):
 if same_cap_three and (owner_assisted_stop or adaptive_two or adaptive_three):raise RuntimeError("same_cap_stop_mode_invalid")
 if adaptive_three and (adaptive_two or owner_assisted_stop):raise RuntimeError("adaptive_three_stop_mode_invalid")
 adaptive=adaptive_two or adaptive_three or same_cap_three
 return (adaptive, NEW if adaptive else LEGACY, 3 if same_cap_three else 2 if adaptive_three else 1,
         3 if same_cap_three or adaptive_three else 2 if adaptive_two else 1, adaptive_three or same_cap_three)

def tunnel_api_token(env):
 # Worker deployment credentials are intentionally not reused for tunnel writes.
 token=env.get("CLOUDFLARE_TUNNEL_API_TOKEN","")
 if not token or token!=token.strip() or any(c in token for c in "\r\n"):
  raise RuntimeError("dedicated_tunnel_credential_unavailable")
 return token

def should_restore_public_fence(attempted, scoped, dispatch_uncertain, protected_success):
 return attempted and (not scoped or not dispatch_uncertain or protected_success)

def main(owner_assisted_stop=False, adaptive_two=False, adaptive_three=False, same_cap_three=False):
 adaptive,prior,prior_cap,expected_cap,prior_enabled=release_mode(owner_assisted_stop,adaptive_two,adaptive_three,same_cap_three)
 if (owner_assisted_stop or adaptive) and (os.environ.get("GITHUB_EVENT_NAME")!="workflow_dispatch" or os.environ.get("GITHUB_REF")!="refs/heads/main" or os.environ.get("GITHUB_RUN_ATTEMPT")!="1"):
  raise RuntimeError("owner_assisted_dispatch_required")
 sha=os.environ["GITHUB_SHA"]
 if not re.fullmatch("[a-f0-9]{40}",sha):raise RuntimeError("commit_unverified")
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
   if code==200 and d.get("ok") is True:
    if same_cap_three and (d.get("protectedRendererProtocol")!="remotion-same-cap-4891-v1" or d.get("protectedRendererPending") is not False):
     raise RuntimeError("protected_renderer_transport_unverified")
    token=candidate;break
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
 wait_ops_idle(ops,token,request=req)
 before=health()
 if before.get("version")!=prior or before.get("cleanup",{}).get("privateRenderTempV1") is not True or before.get("cleanup",{}).get("cleanupAuthorizationConfigured") is not True:raise RuntimeError("prior_version_unverified")
 if adaptive and (before.get("remotionMaxConcurrent")!=prior_cap or before.get("remotionExecutionCapacity",{}).get("configured")!=prior_cap or before.get("remotionExecutionCapacity",{}).get("enabled") is not prior_enabled or before.get("admissionFence",{}).get("admissionClosed") is not False):raise RuntimeError("dual_prior_capacity_unverified")
 rows=before.get("remotionJobs")
 if not isinstance(rows,list):raise RuntimeError("consumer_inventory_unverified")
 counters={k:before.get(k) for k in ("remotionActiveRenders","remotionInFlightJobs","remotionPreparingJobs","remotionQueuedRenders")}
 print("REMOTION2846_READINESS="+json.dumps({"version":before["version"],"job_count":len(rows),"states":{s:sum(isinstance(x,dict) and x.get("status")==s for x in rows) for s in ("completed","failed","queued","preparing","rendering")},"counters":counters}),flush=True)
 if any(not isinstance(x,dict) or x.get("status") not in ("completed","failed") or x.get("holdsRemotionSlot") is not False for x in rows):raise RuntimeError("nonterminal_consumer_preserve_listener")
 if any(type(v) is not int or v!=0 for v in counters.values()):raise RuntimeError("renderer_busy_or_unverified")
 original=get_cfg()
 hits=[x for x in original["ingress"] if x.get("hostname")==HOST]
 if len(hits)!=1 or hits[0].get("path") or hits[0].get("service") not in ("http://localhost:3333","http://127.0.0.1:3333"):
  raise RuntimeError("unexpected_renderer_ingress")
 if req(BASE+"/render?cutover="+str(time.time_ns()))[0]!=404:raise RuntimeError("unexpected_unfenced_route")
 if get_cfg()!=original:raise RuntimeError("concurrent_tunnel_change")
 fenced=copy.deepcopy(original);fenced["ingress"].insert(0,RULE)
 attempted=False;job=None;dispatch_uncertain=False;protected_success=False
 try:
  attempted=True;put(fenced)
  if get_cfg()!=fenced:raise RuntimeError("fence_readback_unverified")
  good=0
  for _ in range(15):
   if req(BASE+"/render?cutover="+str(time.time_ns()))[0]==503 and health().get("version")==prior:good+=1
   else:good=0
   if good>=3:break
   time.sleep(3)
  if good<3:raise RuntimeError("public_fence_propagation_unverified")
  print("REMOTION2846_PUBLIC_FENCE_PASS",flush=True)
  paths=["repair/scripts/issue2846-remotion-retry-cutover.ps1","deploy/local-services/Deploy-SMService.ps1","repair/scripts/issue2846-remotion-terminal-handoff.py","deploy/local-services/RemotionDeploymentSafety.ps1"]
  pieces=["$ErrorActionPreference='Stop';"]
  for i,path in enumerate(paths):
   digest=hashlib.sha256(Path(path).read_bytes()).hexdigest()
   var="$p"+str(i)
   suffix='.py' if path.endswith('.py') else '.ps1'
   pieces.append(f"{var}=Join-Path $env:TEMP ('2846-cutover-{i}-'+[guid]::NewGuid()+'{suffix}');")
   pieces.append(f"Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/jtl6713/SM-Pipeline-V2/{sha}/{path}' -UseBasicParsing -OutFile {var} -TimeoutSec 55;")
   pieces.append(f"if((Get-FileHash -LiteralPath {var} -Algorithm SHA256).Hash.ToLowerInvariant() -ne '{digest}'){{throw 'source_hash_mismatch'}};")
  owner_flag=(" -OwnerAssistedStop" if owner_assisted_stop else "")+(" -AdaptiveTwoTrial" if adaptive_two else "")+(" -AdaptiveThreeTrial" if adaptive_three else "")+(" -SameCapThreeRelease" if same_cap_three else "")
  pieces.append(f"try{{& $p0 -Commit '{sha}' -DeployScript $p1 -HandoffScript $p2 -DeploymentSafetyScript $p3{owner_flag}}}finally{{Remove-Item -LiteralPath $p0,$p1,$p2,$p3 -Force -ErrorAction SilentlyContinue}}")
  # Retry only explicit lock refusals (no command accepted). Bound the
  # interval with the public fence installed. Ambiguous responses stop.
  if same_cap_three:
   # No legacy fallback or retry of a potentially accepted request.
   dispatch_uncertain=True
   code,d=req(ops+"/api/protected-renderer-4891","POST",token,{"commit":sha,"hashes":[hashlib.sha256(Path(path).read_bytes()).hexdigest() for path in paths],"confirm":True})
   if code==409 and d.get("ok") is False and d.get("error")=="Protected renderer operation or Ops job already active.":
    dispatch_uncertain=False
   if code!=202:raise RuntimeError("protected_renderer_submit_unverified")
  else:
   for _ in range(12):
    code,d=req(ops+"/api/shell","POST",token,{"command":"".join(pieces),"confirm":True})
    if code!=409:break
    if d.get("ok") is not False or d.get("error")!="Another Ops job is still running. Wait or Unlock actions first." or not isinstance(d.get("jobId"),str):
     raise RuntimeError("ops_conflict_unverified")
    time.sleep(5)
  if code not in (200,202):raise RuntimeError("ops_submit_"+str(code))
  job=d.get("job",{}).get("id") or d.get("jobId")
  if not isinstance(job,str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}",job):raise RuntimeError("ops_job_identity")
  print("REMOTION2846_OPS_JOB="+job,flush=True)
  deadline=time.monotonic()+(615 if same_cap_three else 600)
  while time.monotonic()<deadline:
   code,d=req(ops+"/api/jobs/"+job,token=token)
   if code==200:
    j=d.get("job",{})
    if same_cap_three and (j.get("id")!=job or j.get("action")!="remotion-same-cap-4891-v1"):raise RuntimeError("protected_renderer_job_identity_unverified")
    if j.get("status") in ("ok","failed"):
     lines=[x for x in str(j.get("log","")).splitlines() if x.startswith("REMOTION2846_")]
     for x in lines:print(x,flush=True)
     if j.get("status")!="ok" or not any(x.startswith("REMOTION2846_DEPLOY_PASS=") for x in lines) or "REMOTION2846_RUNNER_RELEASE_PASS" not in lines or "REMOTION2846_LOCAL_AUTH_GATE_PASS" not in lines or not any(x.startswith("REMOTION2846_HANDOFF_READBACK=") for x in lines):raise RuntimeError("local_cutover_not_verified")
     h=health()
     c=h.get("cleanup",{})
     if h.get("version")!=NEW or h.get("remotionMaxConcurrent")!=expected_cap or h.get("remotionExecutionCapacity",{}).get("configured")!=expected_cap or h.get("remotionExecutionCapacity",{}).get("enabled") is not adaptive or not isinstance(h.get("remotionMemoryIncident"),dict) or h.get("selectedPhotoAdmissionV1") is not True or h.get("selectedPhotoTerminalJournalV1") is not True or h.get("selectedPhotoTerminalProofV1") is not True or h.get("selectedPhotoInterruptedRecoveryV1") is not True or c.get("privateRenderTempV1") is not True or c.get("privateRenderTempEnabled") is not True or c.get("cleanupAuthorizationConfigured") is not True or h.get("admissionFence",{}).get("admissionClosed") is not False:raise RuntimeError("public_new_version_unverified")
     protected_success=True
     break
   time.sleep(4)
  else:raise RuntimeError("ops_terminal_unverified")
 finally:
  if attempted and not should_restore_public_fence(attempted,same_cap_three,dispatch_uncertain,protected_success):
   print("REMOTION4891_PUBLIC_FENCE_RETAINED=protected_operation_unverified_owner_reconciliation_required",flush=True)
  elif attempted:
   current=get_cfg()
   if current==original:pass
   elif current==fenced:put(original)
   elif current.get("ingress",[]).count(RULE)==1 and current["ingress"][0]==RULE:
    # Remove only our exact first rule, preserving any unrelated latest edits.
    put(remove_rule(current))
   else:raise RuntimeError("owned_fence_restore_unverified")
   if RULE in get_cfg()["ingress"]:raise RuntimeError("owned_fence_still_present")
   print("REMOTION2846_PUBLIC_FENCE_RELEASED",flush=True)
   for _ in range(15):
    if req(BASE+"/render?cutover="+str(time.time_ns()))[0]==404:break
    time.sleep(3)
   else:raise RuntimeError("public_admission_restore_unverified")
 print("REMOTION2846_CUTOVER_PASS",flush=True)
if __name__=="__main__":
 parser=argparse.ArgumentParser()
 parser.add_argument("--owner-assisted-stop",action="store_true")
 parser.add_argument("--adaptive-two",action="store_true")
 parser.add_argument("--adaptive-three",action="store_true")
 parser.add_argument("--same-cap-three",action="store_true")
 args=parser.parse_args()
 try:main(args.owner_assisted_stop,args.adaptive_two,args.adaptive_three,args.same_cap_three)
 except Exception as e:
  print("REMOTION2846_CUTOVER_ERROR="+(str(e) if isinstance(e,RuntimeError) and re.fullmatch("[a-zA-Z0-9_]{1,100}",str(e)) else type(e).__name__),flush=True)
  raise SystemExit(1)
