$ErrorActionPreference='Stop'
$envPath='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service\.env'
function Read-Setting([string]$name){
 $line=Get-Content -LiteralPath $envPath | Where-Object {$_ -match ('^\s*'+[regex]::Escape($name)+'\s*=')} | Select-Object -Last 1
 if(-not $line){throw 'resume_setting_missing'}
 return ([string]$line -split '=',2)[1].Trim().Trim('"').Trim("'")
}
try{
$env:STORY_RESUME_SB=Read-Setting 'SUPABASE_URL'
if($env:STORY_RESUME_SB.TrimEnd('/') -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co'){throw 'unexpected_project'}
$env:STORY_RESUME_KEY=Read-Setting 'SUPABASE_SERVICE_ROLE_KEY'
$env:STORY_RESUME_RUNNER=Read-Setting 'PIPELINE_RUNNER_SHARED_SECRET'
$env:STORY_RESUME_DB=Read-Setting 'STUDIO_GOVERNOR_DB_PATH'
$env:STORY_RESUME_ROOT=Split-Path -Parent $envPath
$code=@'
import os,json,hashlib,re,urllib.request,urllib.parse,urllib.error,sqlite3
from pathlib import Path
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*a,**k): return None
opener=urllib.request.build_opener(NoRedirect())
base=os.environ["STORY_RESUME_SB"].rstrip("/")
key=os.environ["STORY_RESUME_KEY"]
auth={"X-Pipeline-Secret":os.environ["STORY_RESUME_RUNNER"]}
local="http://127.0.0.1:3350"
def get(url,headers=None,params=None,body=None,bound=1048576):
 if params: url+="?"+urllib.parse.urlencode(params)
 data=None if body is None else json.dumps(body).encode()
 h=dict(headers or {})
 if data is not None: h["Content-Type"]="application/json"
 with opener.open(urllib.request.Request(url,data=data,headers=h),timeout=30) as r:
  b=r.read(bound+1)
  if len(b)>bound: raise ValueError("response_bound")
  return b
def rest(table,params):
 return json.loads(get(base+"/rest/v1/"+table,{"apikey":key,"Authorization":"Bearer "+key},params))
def one(table,params):
 a=rest(table,{**params,"limit":2})
 if len(a)!=1: raise ValueError("identity")
 return a[0]
def queue(rid):
 db=sqlite3.connect(Path(os.environ["STORY_RESUME_DB"]).resolve().as_uri()+"?mode=ro",uri=True,timeout=3)
 try:
  r=db.execute("SELECT state,consecutive_yields FROM producer_jobs WHERE request_id=?",(rid,)).fetchone()
  return tuple(r) if r else (None,None)
 finally: db.close()
def work():
 h=json.loads(get(local+"/health"))
 w=json.loads(get(local+"/admin/workload",auth))
 if not (h.get("ok") and h.get("studio_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("workload_governor_enabled") is True and h.get("i1_durable_jobs") is True and h.get("recovery_read_only") is False and w.get("ok") and w.get("enabled") and w.get("database_circuit_phase")=="closed" and isinstance(w.get("max_jobs"),int) and 1<=w["max_jobs"]<=2 and not w.get("admission_paused") and not w.get("smv1_maintenance_active")): raise ValueError("admission_gate")
 root=Path(os.environ["STORY_RESUME_ROOT"])
 # Owner-local controlled deployment is a supported alternative to the
 # failed limited-identity Ops deployment; never trust a substring alone.
 deployed=json.loads((root/".smv2-deployment.json").read_text(encoding="utf-8-sig"))
 qualification=json.loads((root/"qualification_runtime"/"source-manifest.json").read_text(encoding="utf-8-sig"))
 expected=os.environ.get("STORY_RESUME_APPROVED_COMMIT","")
 if not re.fullmatch(r"[a-f0-9]{40}",expected):raise ValueError("approved_commit_gate")
 if not (deployed.get("schema_version")==1 and deployed.get("service")=="pipeline-runner" and deployed.get("deployed_commit")==expected and qualification.get("source_commit")==expected):raise ValueError("deployment_manifest_gate")
 raw=(root/"studio_produce"/"story_voiceover.py").read_bytes().replace(b"\r\n",b"\n")
 blob=hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()
 if blob!="4e7e22c8a311043c8069bb9251af118652597b7f":raise ValueError("revision_source_gate")
 public=json.loads(get("https://pipeline.chicagoshining.com/health"))
 if not (public.get("ok") and public.get("version")==h.get("version") and public.get("studio_write_source")=="supabase" and public.get("supabase_pipeline_writes") is True):raise ValueError("public_health_gate")
 return w
cohort=[
 ("miami","recDIt6Tb4w2sLRJb","recOjzuUGYCrM6Zxn","spj-50ff0bb9dd14",11524,11525,"a1e88940d53b2cea5b66f2f9147899339ee110538fb852fd1af9bf5555051e54","78923b84-738f-4920-aaa6-3f804f72254e","070dc51f7e702313c7c8f3f1fcfd217bde650dc646cb19b5c7410e28eeedf90a"),
 ("chicago","recto4mNG058JxHgW","rec8Krr0B0EDqcIeM","spj-14ff01fba828",11612,11613,"5ea4df477e8462032c279f32edec8ad4f1aa936631a601046c554ab7947d96dd","adc65935-c961-4380-86de-8132d4eca622","458fec4bda97fcf6ce3963079a241e916052a9c23ffae78727c41f039eccc842")]
def admission(rid,job):
 db=sqlite3.connect(Path(os.environ["STORY_RESUME_DB"]).resolve().as_uri()+"?mode=ro",uri=True,timeout=3)
 try:return bool(db.execute("SELECT 1 FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(rid,job)).fetchone())
 finally:db.close()
for name,rid,pid,job,a,b,old,token,new in cohort:
 result={"pair":name,"outputs":[a,b],"status":"not_submitted"}
 try:
  work()
  state,yields=queue(rid)
  r=one("production_requests",{"airtable_record_id":"eq."+rid,"select":"production_job,request_status,promoted_content_item_id"})
  p=one("content_items",{"airtable_record_id":"eq."+pid,"select":"id,content_profile_id"})
  j=r["production_job"] or {}
  if not (r["request_status"]=="Promoted" and j.get("job_id")==job and j.get("step")=="render" and not j.get("error") and not j.get("paused") and str(r["promoted_content_item_id"]) in (str(p["id"]),pid)):raise ValueError("parent_gate")
  rows=rest("platform_outputs",{"content_item_id":"eq."+str(p["id"]),"select":"output_number,content_profile_id,output_status,render_status,do_not_publish,auto_publish_enabled,review_status,publish_status,publish_retry_eligible,production_approved_at,published_at,studio_scheduled_at,youtube_scheduled_publish_at,scheduled_post_date,remotion_job_id,final_file_url,studio_preview_url,platform_post_url,platform_publish_response,error_messages","limit":7})
  pair={x["output_number"]:x for x in rows if x["output_number"] in (a,b)}
  if len(rows)!=6 or set(pair)!={a,b} or sum(x["render_status"]=="Rendered" and bool(x["final_file_url"]) and bool(x["studio_preview_url"]) for x in rows if x["output_number"] not in (a,b))!=4:raise ValueError("cohort_gate")
  if any(x["render_status"]!="Blocked" for x in pair.values()):
   result["status"]="progress_observed_no_submit"
  else:
   for x in pair.values():
    e=x["error_messages"] or {};arch=e.get("Studio_Story_Narration_Original_Receipt_3094")
    if not (x["output_status"]=="In Production" and x["content_profile_id"]==p["content_profile_id"] and x["do_not_publish"] is False and x["auto_publish_enabled"] is False and x["review_status"] in (None,"","Pending Review") and x["publish_status"]=="Not Ready" and x["publish_retry_eligible"] is False and x["scheduled_post_date"] and e.get("Studio_Story_Narration_Revision_3094")=="owner-approved-3094-v1" and isinstance(arch,dict) and arch.get("fingerprint")==old and arch.get("claim_token")==token and arch.get("state")=="failed" and not arch.get("sha256") and not e.get("Studio_Story_Voiceover_Receipt_JSON") and e.get("Remotion_Error_Message")=="Studio Story narration integrity guard: Story needs a complete concise narration sentence" and not any(x[k] for k in ("production_approved_at","published_at","studio_scheduled_at","youtube_scheduled_publish_at","remotion_job_id","final_file_url","studio_preview_url","platform_post_url","platform_publish_response"))):raise ValueError("output_gate")
   claims=rest("studio_story_narration_claims",{"content_record_id":"eq."+pid,"select":"fingerprint,claim_token,state","limit":10})
   if sum(x["fingerprint"]==old and x["claim_token"]==token and x["state"]=="failed" for x in claims)!=1:raise ValueError("old_claim_gate")
   marker=Path(os.environ["STORY_RESUME_DB"]).resolve().parent/("issue3094-story-revision-"+job+".once")
   if state!="paused" or not admission(rid,job) or marker.exists() or any(x["fingerprint"]==new for x in claims):
    result.update(status="not_eligible_no_submit",queue_state=state,marker_exists=marker.exists())
   else:
    work()
    if queue(rid)!=(state,yields):raise ValueError("queue_changed")
    with marker.open("x",encoding="utf-8") as m:m.write(job+" "+new+"\n")
    reply=json.loads(get(local+"/jobs/studio-produce/resume",auth,body={"production_request_record_id":rid}))
    after=queue(rid)[0]
    result.update(status="resume_observed" if after in ("queued","running") else "resume_unverified",accepted=reply.get("accepted") is True,queue_after=after,marker_created=True)
 except Exception as exc:
  result["status"]="guard_or_read_failed"
  result["reason"]=str(exc) if isinstance(exc,ValueError) and str(exc).endswith(("_gate","_installed","_changed")) else type(exc).__name__
 print("story3094_revision="+json.dumps(result,separators=(",",":")))
print("story3094_revision_proof=COMPLETE")
'@
$code | & python -
if($LASTEXITCODE -ne 0){throw 'story_resume_python_failed'}
}finally{
Remove-Item Env:STORY_RESUME_SB,Env:STORY_RESUME_KEY,Env:STORY_RESUME_RUNNER,Env:STORY_RESUME_DB,Env:STORY_RESUME_ROOT -ErrorAction SilentlyContinue
}
