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
import os,json,hashlib,urllib.request,urllib.parse,urllib.error,sqlite3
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
 if "load_receipted_story_recovery" not in (root/"studio_produce"/"story_voiceover.py").read_text(encoding="utf-8"): raise ValueError("history_runtime_not_installed")
 return w
cohort=[
 ("miami","recDIt6Tb4w2sLRJb","recOjzuUGYCrM6Zxn","spj-50ff0bb9dd14",11524,11525,"receHjqos2JP7G998","a1e88940d53b2cea5b66f2f9147899339ee110538fb852fd1af9bf5555051e54","78923b84-738f-4920-aaa6-3f804f72254e","c19c39f633ae624c0250e8b8abff47eba943c62e4eed8482b8600942dd8dada4"),
 ("chicago","recto4mNG058JxHgW","rec8Krr0B0EDqcIeM","spj-14ff01fba828",11612,11613,"recoLKKfLUZOPJ1kp","5ea4df477e8462032c279f32edec8ad4f1aa936631a601046c554ab7947d96dd","adc65935-c961-4380-86de-8132d4eca622","f85b4802cc9c08fcc57231260952677f826d257404d1c17a2c38710387c97c3b")]
def admission(rid,job):
 db=sqlite3.connect(Path(os.environ["STORY_RESUME_DB"]).resolve().as_uri()+"?mode=ro",uri=True,timeout=3)
 try:
  return bool(db.execute("SELECT 1 FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(rid,job)).fetchone())
 finally: db.close()
def receipt_json(v):
 for _ in range(2):
  if isinstance(v,str): v=json.loads(v)
 if not isinstance(v,dict): raise ValueError("receipt_gate")
 return v
for name,rid,pid,job,a,b,owner,digest,token,raw_sha in cohort:
 result={"pair":name,"outputs":[a,b],"status":"not_submitted"}
 try:
  work()
  state,yields=queue(rid)
  result.update(queue_state=state,admission_consumed=admission(rid,job))
  r=one("production_requests",{"airtable_record_id":"eq."+rid,"select":"production_job,request_status,promoted_content_item_id"})
  p=one("content_items",{"airtable_record_id":"eq."+pid,"select":"id,airtable_record_id,content_profile_id"})
  j=r["production_job"] or {}
  if not (r["request_status"]=="Promoted" and j.get("job_id")==job and j.get("step")=="render" and not j.get("error") and not j.get("paused") and str(r["promoted_content_item_id"]) in (str(p["id"]),pid)): raise ValueError("parent_gate")
  rows=rest("platform_outputs",{"content_item_id":"eq."+str(p["id"]),"select":"airtable_record_id,output_number,content_profile_id,output_status,render_status,do_not_publish,auto_publish_enabled,review_status,production_approved_at,published_at,studio_scheduled_at,youtube_scheduled_publish_at,remotion_job_id,final_file_url,studio_preview_url,platform_post_url,platform_publish_response,error_messages","limit":7})
  pair={x["output_number"]:x for x in rows if x["output_number"] in (a,b)}
  if len(rows)!=6 or set(pair)!={a,b} or sum(x["render_status"]=="Rendered" and bool(x["final_file_url"]) and bool(x["studio_preview_url"]) for x in rows if x["output_number"] not in (a,b))!=4: raise ValueError("cohort_gate")
  for x in pair.values():
   e=x["error_messages"] or {}
   if not (x["output_status"]=="In Production" and x["render_status"]=="Blocked" and x["content_profile_id"]==p["content_profile_id"] and x["do_not_publish"] is False and x["auto_publish_enabled"] in (None,False) and x["review_status"] in (None,"","Pending Review","Review Sent") and e.get("Remotion_Error_Message") in ("Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt","Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation") and not any(x[k] for k in ("production_approved_at","published_at","studio_scheduled_at","youtube_scheduled_publish_at","remotion_job_id","final_file_url","studio_preview_url","platform_post_url","platform_publish_response")) and not any(e.get(k) for k in ("Studio_Publish_Dispatch_At","Last_Publish_Attempt_At","Publish_Attempt_Count","Studio_Publish_Dispatch_Count","IG_Story_Container_ID","IG_Story_Post_ID"))): raise ValueError("output_gate")
  receipt=receipt_json(pair[a]["error_messages"]["Studio_Story_Voiceover_Receipt_JSON"])
  if not (pair[a]["airtable_record_id"]==owner and receipt.get("fingerprint")==digest and receipt.get("state")=="failed" and receipt.get("claim_token")==token and not receipt.get("sha256") and not (pair[b]["error_messages"] or {}).get("Studio_Story_Voiceover_Receipt_JSON")): raise ValueError("receipt_gate")
  d=one("studio_story_narration_claims",{"content_record_id":"eq."+pid,"fingerprint":"eq."+digest,"claim_token":"eq."+token,"select":"output_record_id,state,profile_id,voice_id,script_sha256,timeline_frames,normalized_sha256,provider_receipt"})
  pr=d["provider_receipt"] or {}
  if not (d["output_record_id"]==owner and d["profile_id"]==p["content_profile_id"] and d["state"]=="failed" and d["timeline_frames"]==300 and d["normalized_sha256"] is None and pr.get("provider")=="elevenlabs" and pr.get("audio_sha256")==raw_sha and pr.get("history_item_id") and pr.get("request_id") and pr.get("requested_voice_id")==d["voice_id"]): raise ValueError("durable_receipt_gate")
  if state!="paused" or result["admission_consumed"]:
   result["status"]="not_eligible_no_submit"
  elif queue(rid)!=(state,yields) or admission(rid,job):
   result["status"]="queue_changed_no_submit"
  else:
   work()
   reply=json.loads(get(local+"/jobs/studio-produce",auth,body={"production_request_record_id":rid,"resume":False}))
   reason=reply.get("reason")
   result.update(status="rearmed" if reply.get("accepted") is True and reply.get("recovery")=="corrected_story_rearmed" and admission(rid,job) else "admission_unverified",accepted=reply.get("accepted") is True,reason=reason if reason in ("producer_parked_requires_reconciliation","story_recovery_budget_exhausted","recovery_admission_unavailable","parked_claim_unverified","not_parked") else None,queue_after=queue(rid)[0],admission_after=admission(rid,job))
 except Exception as exc:
  result["status"]="guard_or_read_failed"
  result["reason"]=str(exc) if isinstance(exc,ValueError) and str(exc).endswith(("_gate","_installed")) else type(exc).__name__
 print("story3094_recovery="+json.dumps(result,separators=(",",":")))
print("story3094_recovery_proof=COMPLETE")
'@
$code | & python -
if($LASTEXITCODE -ne 0){throw 'story_resume_python_failed'}
}finally{
Remove-Item Env:STORY_RESUME_SB,Env:STORY_RESUME_KEY,Env:STORY_RESUME_RUNNER,Env:STORY_RESUME_DB,Env:STORY_RESUME_ROOT -ErrorAction SilentlyContinue
}
