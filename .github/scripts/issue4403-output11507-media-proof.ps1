$ErrorActionPreference='Stop'
$root='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
Set-Location -LiteralPath $root
$py=Join-Path $root '.venv\Scripts\python.exe'
$code=@'
import hashlib,json,os,re,subprocess
from pathlib import Path
import requests
from dotenv import load_dotenv
ROOT=Path.cwd()
load_dotenv(ROOT/".env",override=False)
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
ID="5a7d3280-7433-4744-b7ce-2cc6a0c6578c"
RECORD="recf7tWSubUEjSgWL"
JOB="job-20261210232127-52fec3c6-a89bdde36ca6db65771c9dea7a0612c3"
NAME="studio-PR-20261207180059-LUJ9J1-facebook-story.mp4"
FILE="managed-v1-job-20261210232127-52fec3c6-a89bdde36ca6db65771c9dea7a0612c3-545095797dc7ae0578585a7cf9557ce7.mp4"
URL="https://render.chicagoshining.com/out/"+FILE
PREVIEW="https://media.chicagoshining.com/studio/previews/"+RECORD+"/jobs/"+JOB+".mp4"
phase="authority"
def need(ok,why):
 if not ok: raise ValueError(why)
def get(url,headers=None,params=None):
 r=requests.get(url,headers=headers,params=params,timeout=30,allow_redirects=False)
 need(r.status_code==200,"read_http_"+str(r.status_code))
 return r.json()
try:
 need(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
 key=os.environ.get("SUPABASE_SERVICE_ROLE_KEY","")
 need(len(key)>=32,"missing_credentials")
 sb={"apikey":key,"Authorization":"Bearer "+key}
 def row():
  a=get(PROJECT+"/rest/v1/platform_outputs",sb,{"id":"eq."+ID,"select":"*","limit":2})
  need(isinstance(a,list) and len(a)==1,"row_identity")
  return a[0]
 def check(x):
  e=x["error_messages"]
  need(x["output_number"]==11507 and x["airtable_record_id"]==RECORD and x["remotion_job_id"]==JOB and x["output_filename"]==NAME and x["render_status"]=="Failed" and x["output_status"]=="In Production" and x["platform"]=="Facebook" and x["format"]=="Story" and x["publish_status"]=="Not Ready" and x["auto_publish_enabled"] is False and x["publish_retry_eligible"] is False and x["do_not_publish"] is False and x["review_status"] in (None,"","Pending Review") and not any(x.get(k) for k in ("test_run_id","final_file_url","studio_preview_url","publish_asset_url","production_approved_at","published_at","platform_post_url","platform_publish_response","publish_hold_reason","studio_scheduled_at","youtube_scheduled_publish_at")) and e["Render_Server_URL"]==URL and e["Remotion_Status_URL"]=="https://render.chicagoshining.com/status/"+JOB,"canonical_fence")
  need(not get(PROJECT+"/rest/v1/studio_render_claims_4403",sb,{"output_id":"eq."+ID,"select":"claim_id","limit":1}),"keyed_claim_present")
 h=get("http://127.0.0.1:3350/health")
 need(h["ok"] is True and h["version"]=="2026-12-10-4324-story-remix" and h["studio_write_source"]=="supabase" and h["supabase_pipeline_writes"] is True and h["workload_governor_enabled"] is True and h["recovery_read_only"] is False,"runner_health")
 x=row();check(x)
 phase="terminal"
 s=get("http://127.0.0.1:3333/status/"+JOB)
 need(s.get("found") is True and s.get("jobId")==JOB and s.get("status")=="completed" and s.get("filename")==FILE and not s.get("holdsRemotionSlot") and not s.get("childPid"),"terminal_identity")
 p=ROOT.parent.parent/"Remotion_Renderer"/"out"/FILE
 need(p.is_file() and not p.is_symlink() and p.resolve()==p.absolute() and p.stat().st_size==33248234,"local_media_identity")
 b=p.read_bytes()
 sha=hashlib.sha256(b).hexdigest();md5=hashlib.md5(b,usedforsecurity=False).hexdigest()
 phase="encoded_contract"
 from airtable.client import AirtableClient
 from airtable.constants import PLATFORM_OUTPUTS_TABLE
 from render.media_quality import verify_rendered_media,RECEIPT_FIELD
 from audio.leading_silence import ffmpeg_bin
 from studio_produce import workload_governor as g
 client=AirtableClient()
 output=client.get_record(PLATFORM_OUTPUTS_TABLE,RECORD)
 need(output["id"]==RECORD,"adapter_identity")
 with g.resource_slot("r5_harvest",key=RECORD,limit=1,wait_seconds=0):
  proof=json.loads(verify_rendered_media(output,b,job_id=JOB)[RECEIPT_FIELD])
  need(proof["sha256"]==sha and proof["size_bytes"]==len(b) and proof["contract"]["frames"]==300 and proof["encoded"]["encoded_frames"]==300 and proof["contract"]["required_audio"]=={"voiceover":True,"music":True},"encoded_contract")
  result=subprocess.run([ffmpeg_bin(),"-nostdin","-v","error","-xerror","-threads","1","-i",str(p),"-map","0:v:0","-map","0:a:0","-f","null","-"],capture_output=True,timeout=120)
  need(result.returncode==0,"full_decode")
  phase="drive_lookup"
  from integrations.google_drive import GoogleDriveClient
  from render.settings import get_google_drive_folder_id
  drive=GoogleDriveClient()
  folder=get_google_drive_folder_id(client)
  need(re.fullmatch(r"[A-Za-z0-9_-]{10,200}",folder),"folder_identity")
  matches=drive.list_files(query="trashed = false and name = '"+NAME+"' and '"+folder+"' in parents",page_size=20,fields="files(id,name,mimeType,size,parents,md5Checksum,sha256Checksum,trashed)")
  need(len(matches)<=10,"drive_candidate_bound")
  candidates=[]
  for f in matches:
   candidates.append({"id":f["id"],"matching_bytes":str(f.get("size"))==str(len(b)) and f.get("md5Checksum")==md5 and (not f.get("sha256Checksum") or f["sha256Checksum"]==sha)})
  phase="preview_lookup"
  r=requests.get(PREVIEW,headers={"User-Agent":"chicagoshining-studio-api/publish-dispatch"},stream=True,timeout=(10,30),allow_redirects=False)
  with r:
   pc=0;ph=hashlib.sha256()
   if r.status_code==200:
    for chunk in r.iter_content(128*1024):
     pc+=len(chunk);need(pc<=len(b),"preview_size_conflict");ph.update(chunk)
   need(r.status_code in (200,404),"preview_read_unverified")
   preview_match=r.status_code==200 and pc==len(b) and ph.hexdigest()==sha
   preview_http=r.status_code
  need(row()==x and get("http://127.0.0.1:3333/status/"+JOB)==s,"identity_drift")
  print("OUTPUT11507_PROOF="+json.dumps({"output":11507,"job":JOB,"sha256":sha,"bytes":len(b),"encoded":proof["encoded"],"contract":proof["contract"],"full_decode":True,"drive_candidates":candidates,"preview_http":preview_http,"preview_matches":preview_match,"read_only":True,"render_submissions":0},separators=(",",":")),flush=True)
except Exception as e:
 print("OUTPUT11507_ERROR="+phase+":"+ (str(e) if isinstance(e,ValueError) and re.fullmatch(r"[a-z0-9_]+",str(e)) else type(e).__name__),flush=True)
 raise SystemExit(1)
'@
$code | & $py -
if($LASTEXITCODE -ne 0){throw 'output11507_verification_failed'}
