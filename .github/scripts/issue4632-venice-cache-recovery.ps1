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
RID="recSqY1xDzNDkiLgT"
PID="recRjTnBn0hk21xFM"
OID="recVXbV3PA356lF2K"
JOB="spj-7468c22eb463"
DIGEST="85c22d5f7821c15b9bac0764b8a7d2b08921072f51d3b133c064c7c013a84146"
SHA="28fa38e1c93855b9c4f4ae362b768350ba71ea45ac3676308563ad62a92f8d46"
TOKEN="975879e8-25ab-4c6a-8fee-fc8018eae739"
SIBLINGS={12901,12972,12973,12975,12976}
def admission():
 db=sqlite3.connect(Path(os.environ["STORY_RESUME_DB"]).resolve().as_uri()+"?mode=ro",uri=True,timeout=3)
 try:
  return bool(db.execute("SELECT 1 FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(RID,JOB)).fetchone())
 finally: db.close()
def receipt_json(v):
 for _ in range(2):
  if isinstance(v,str): v=json.loads(v)
 if not isinstance(v,dict): raise ValueError("receipt_gate")
 return v
def evidence():
 r=one("production_requests",{"airtable_record_id":"eq."+RID,"select":"id,production_job,request_status,promoted_content_item_id"})
 p=one("content_items",{"airtable_record_id":"eq."+PID,"select":"id,airtable_record_id,content_profile_id,production_request_id"})
 j=r["production_job"] or {}
 if not (r["request_status"]=="Promoted" and r["promoted_content_item_id"]==p["id"] and p["production_request_id"]==r["id"] and j.get("job_id")==JOB and j.get("step")=="render" and j.get("route")=="uploaded:photo_sequence" and not j.get("error") and not j.get("paused")): raise ValueError("parent_gate")
 rows=rest("platform_outputs",{"content_item_id":"eq."+p["id"],"select":"airtable_record_id,output_number,content_profile_id,studio_output_type,platform,output_status,render_status,do_not_publish,auto_publish_enabled,review_status,publish_status,production_approved_at,published_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,remotion_job_id,final_file_url,studio_preview_url,platform_post_url,platform_publish_response,error_messages","limit":7})
 by={x["output_number"]:x for x in rows}
 if len(rows)!=6 or set(by)!=SIBLINGS|{12974} or any(x["content_profile_id"]!=p["content_profile_id"] for x in rows): raise ValueError("cohort_gate")
 for n in SIBLINGS:
  x=by[n]
  if not (x["render_status"]=="Rendered" and x["output_status"] in ("Approved for Publishing","Published","Ready for Review") and x["final_file_url"] and x["studio_preview_url"]): raise ValueError("completed_sibling_gate")
 x=by[12974];e=x["error_messages"] or {}
 if not (x["airtable_record_id"]==OID and x["studio_output_type"]=="Story" and x["platform"]=="Instagram" and x["output_status"]=="In Production" and x["render_status"]=="Blocked" and x["do_not_publish"] is False and x["auto_publish_enabled"] is False and x["review_status"] in (None,"","Pending Review","Review Sent") and x["publish_status"]=="Not Ready" and e.get("Remotion_Error_Message")=="Studio Story narration integrity guard: Story changed before narration binding" and not any(x[k] for k in ("production_approved_at","published_at","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","remotion_job_id","final_file_url","studio_preview_url","platform_post_url","platform_publish_response")) and not any(e.get(k) for k in ("SM_Factory_Supabase_Approval_Receipt","Studio_Publish_Dispatch_At","Last_Publish_Attempt_At","Publish_Attempt_Count","Studio_Publish_Dispatch_Count","IG_Story_Container_ID","IG_Story_Post_ID"))): raise ValueError("output_gate")
 receipt=receipt_json(e.get("Studio_Story_Voiceover_Receipt_JSON"))
 if not (receipt.get("state")=="prepared" and receipt.get("provenance_version")==1 and receipt.get("fingerprint")==DIGEST and receipt.get("claim_token")==TOKEN and receipt.get("sha256")==SHA and receipt.get("url")=="https://media.chicagoshining.com/studio/previews/story-voiceover/"+PID+"/"+DIGEST+".mp3"): raise ValueError("receipt_gate")
 d=one("studio_story_narration_claims",{"content_record_id":"eq."+PID,"fingerprint":"eq."+DIGEST,"claim_token":"eq."+TOKEN,"select":"output_record_id,state,profile_id,voice_id,script_sha256,timeline_frames,normalized_sha256,provider_receipt"})
 pr=d["provider_receipt"] or {}
 if not (d["output_record_id"]==OID and d["profile_id"]==p["content_profile_id"] and d["state"]=="verified" and d["timeline_frames"]==300 and d["normalized_sha256"]==SHA and d["voice_id"]==receipt.get("voice_id") and d["script_sha256"]==receipt.get("script_sha256") and pr==receipt.get("provider_receipt") and pr.get("provider")=="elevenlabs" and pr.get("history_item_id") and pr.get("request_id") and pr.get("audio_sha256")): raise ValueError("durable_receipt_gate")
 # No direct record changes or new synthesis. Ordinary admission rechecks the
 # current source fingerprint, exact sibling set and cached-only eligibility.
 return j,by,d
result={"output":12974,"status":"not_submitted"}
try:
 work()
 state=queue(RID)
 used=admission()
 result.update(queue_state=state[0],admission_consumed=used)
 before=evidence()
 if state[0]!="paused" or used:
  result["status"]="not_eligible_no_submit"
 else:
  work()
  if evidence()!=before or queue(RID)!=state or admission():
   result["status"]="queue_changed_no_submit"
  else:
   reply=json.loads(get(local+"/jobs/studio-produce",auth,body={"production_request_record_id":RID,"resume":False}))
   result.update(status="rearmed" if reply.get("accepted") is True and reply.get("recovery")=="corrected_story_rearmed" and admission() else "admission_unverified",accepted=reply.get("accepted") is True,queue_after=queue(RID)[0],admission_after=admission())
except Exception as exc:
 result["status"]="guard_or_read_failed"
 result["reason"]=str(exc) if isinstance(exc,ValueError) and str(exc).endswith(("_gate","_installed")) else type(exc).__name__
print("venice4632_recovery="+json.dumps(result,separators=(",",":")))
print("venice4632_recovery_proof=COMPLETE")
'@
$code | & python -
if($LASTEXITCODE -ne 0){throw 'venice_resume_python_failed'}
}finally{
Remove-Item Env:STORY_RESUME_SB,Env:STORY_RESUME_KEY,Env:STORY_RESUME_RUNNER,Env:STORY_RESUME_DB,Env:STORY_RESUME_ROOT -ErrorAction SilentlyContinue
}
