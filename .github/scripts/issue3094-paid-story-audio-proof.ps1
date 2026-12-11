$ErrorActionPreference='Stop'
$envPath='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service\.env'
function Read-Setting([string]$name){
  $line=Get-Content -LiteralPath $envPath | Where-Object {$_ -match ('^\s*'+[regex]::Escape($name)+'\s*=')} | Select-Object -Last 1
  if(-not $line){throw 'story_history_setting_missing'}
  return ([string]$line -split '=',2)[1].Trim().Trim('"').Trim("'")
}
try{
$env:STORY_PROBE_SB=Read-Setting 'SUPABASE_URL'
if($env:STORY_PROBE_SB.TrimEnd('/') -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co'){throw 'unexpected_project'}
$env:STORY_PROBE_KEY=Read-Setting 'SUPABASE_SERVICE_ROLE_KEY'
$env:STORY_PROBE_EL=Read-Setting 'ELEVENLABS_API_KEY'
$code=@'
import os,json,re,hashlib,urllib.request,urllib.parse,urllib.error,datetime
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs): return None
opener=urllib.request.build_opener(NoRedirect())
sb=os.environ["STORY_PROBE_SB"].rstrip("/")
key=os.environ["STORY_PROBE_KEY"]
el=os.environ["STORY_PROBE_EL"]
def get(url,headers,params=None,bound=1048576):
 if params: url+="?"+urllib.parse.urlencode(params)
 req=urllib.request.Request(url,headers=headers)
 with opener.open(req,timeout=20) as r:
  data=r.read(bound+1)
  if len(data)>bound: raise ValueError("response_bound")
  return data
def row(table,params):
 params={**params,"limit":2}
 result=json.loads(get(sb+"/rest/v1/"+table,{"apikey":key,"Authorization":"Bearer "+key},params))
 if not isinstance(result,list) or len(result)!=1: raise ValueError("row_identity")
 return result[0]
import subprocess,tempfile
from pathlib import Path
for number,parent,owner,fingerprint,token,raw_sha in [
 (11524,"recOjzuUGYCrM6Zxn","receHjqos2JP7G998","a1e88940d53b2cea5b66f2f9147899339ee110538fb852fd1af9bf5555051e54","78923b84-738f-4920-aaa6-3f804f72254e","c19c39f633ae624c0250e8b8abff47eba943c62e4eed8482b8600942dd8dada4"),
 (11612,"rec8Krr0B0EDqcIeM","recoLKKfLUZOPJ1kp","5ea4df477e8462032c279f32edec8ad4f1aa936631a601046c554ab7947d96dd","adc65935-c961-4380-86de-8132d4eca622","f85b4802cc9c08fcc57231260952677f826d257404d1c17a2c38710387c97c3b")]:
 result={"output":number,"status":"unverified","phase":"canonical"}
 try:
  d=row("studio_story_narration_claims",{"content_record_id":"eq."+parent,"fingerprint":"eq."+fingerprint,"claim_token":"eq."+token,"select":"output_record_id,state,profile_id,voice_id,script_sha256,timeline_frames,normalized_sha256,provider_receipt"})
  p=row("content_items",{"airtable_record_id":"eq."+parent,"select":"id,content_profile_id,extras"})
  o=row("platform_outputs",{"output_number":"eq."+str(number),"select":"airtable_record_id,content_item_id,content_profile_id,output_status,render_status,do_not_publish,auto_publish_enabled,review_status,production_approved_at,published_at,remotion_job_id,final_file_url,error_messages"})
  receipt=o["error_messages"]["Studio_Story_Voiceover_Receipt_JSON"]
  for _ in range(2):
   if isinstance(receipt,str): receipt=json.loads(receipt)
  if not (o["airtable_record_id"]==owner==d["output_record_id"] and o["content_item_id"]==p["id"] and o["content_profile_id"]==p["content_profile_id"]==d["profile_id"] and o["output_status"]=="In Production" and o["render_status"]=="Blocked" and o["do_not_publish"] is False and o["auto_publish_enabled"] in (None,False) and o["review_status"] in (None,"","Pending Review","Review Sent") and not any(o[k] for k in ("production_approved_at","published_at","remotion_job_id","final_file_url")) and receipt.get("state")=="failed" and receipt.get("claim_token")==token and receipt.get("fingerprint")==fingerprint and d["state"]=="failed" and d["normalized_sha256"] is None and d["timeline_frames"]==300):raise ValueError("revision_changed")
  text=next(" ".join(x.split()) for x in re.findall(r".+?[.!?]+(?=\s|$)",p["extras"]["Voiceover_Script"].strip(),flags=re.S) if 3<=len(x.split())<=20)
  if hashlib.sha256(text.encode()).hexdigest()!=d["script_sha256"]:raise ValueError("script_changed")
  pr=d["provider_receipt"];item=pr["history_item_id"]
  if not (re.fullmatch(r"[A-Za-z0-9_-]{8,128}",item) and pr["provider"]=="elevenlabs" and pr["requested_voice_id"]==d["voice_id"] and pr["audio_sha256"]==raw_sha):raise ValueError("receipt_changed")
  result["phase"]="history"
  url="https://api.elevenlabs.io/v1/history/"+item
  m=json.loads(get(url,{"xi-api-key":el,"Accept":"application/json"}))
  expected={"history_item_id":item,"request_id":pr["request_id"],"text":text,"voice_id":d["voice_id"],"model_id":"eleven_multilingual_v2","source":"TTS"}
  result["identity_match"]={k:m.get(k)==v for k,v in expected.items()}
  if not all(result["identity_match"].values()):raise ValueError("provider_identity_changed")
  result["phase"]="raw_bytes"
  data=get(url+"/audio",{"xi-api-key":el,"Accept":"audio/mpeg"},bound=8388608)
  result["bytes"]=len(data);result["raw_sha_match"]=hashlib.sha256(data).hexdigest()==raw_sha
  result["history_format"]=m.get("output_format") if m.get("output_format") in ("mp3_44100_128","mp3_44100_192","mp3_44100_64","mp3_22050_32","pcm_44100","pcm_24000") else "other_or_missing"
  result["history_sha256"]=hashlib.sha256(data).hexdigest()
  # The documented download endpoint retrieves existing history, not synthesis.
  # Test exactly one original item in its default representation, never a new generation.
  result["phase"]="alternate_download"
  try:
   request=urllib.request.Request("https://api.elevenlabs.io/v1/history/download",data=json.dumps({"history_item_ids":[item],"output_format":"default"}).encode(),headers={"xi-api-key":el,"Accept":"audio/mpeg","Content-Type":"application/json"})
   with opener.open(request,timeout=30) as response:
    alternate=response.read(8388609)
   if not 32<=len(alternate)<=8388608:raise ValueError("alternate_size")
   result["alternate_sha256"]=hashlib.sha256(alternate).hexdigest()
   result["alternate_bytes"]=len(alternate)
   result["alternate_matches_original"]=result["alternate_sha256"]==raw_sha
   result["alternate_matches_get"]=alternate==data
   if result["alternate_matches_original"]:data=alternate
  except urllib.error.HTTPError as exc:result["alternate_http"]=exc.code
  except Exception as exc:result["alternate_error"]=type(exc).__name__
  result["phase"]="raw_media"
  with tempfile.TemporaryDirectory(prefix="3094-history-read-") as tmp:
   path=Path(tmp)/"original.mp3";path.write_bytes(data)
   duration=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=nk=1:nw=1",str(path)],timeout=20))
   proc=subprocess.run(["ffmpeg","-hide_banner","-nostats","-xerror","-i",str(path),"-af","volumedetect","-f","null","NUL"],capture_output=True,text=True,timeout=30)
   peak=re.search(r"max_volume:\s*(-?[0-9.]+) dB",proc.stderr)
   result.update(duration=duration,peak_db=float(peak.group(1)) if peak else None,decode_ok=proc.returncode==0,raw_duration_contract=2<=duration<=9.9)
  result["status"]="original_bytes_verified" if hashlib.sha256(data).hexdigest()==raw_sha else "provider_identity_verified_checksum_mismatch"
 except urllib.error.HTTPError as exc:result["status"]="http_"+str(exc.code)
 except Exception as exc:result["status"]=str(exc) if isinstance(exc,ValueError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__
 print("story3094_history="+json.dumps(result,separators=(",",":")))
print("story3094_history_proof=PASS_READONLY")
'@
$lines=$code | & python -
if($LASTEXITCODE -ne 0){throw 'story_history_python_failed'}
$lines
}finally{
Remove-Item Env:STORY_PROBE_SB,Env:STORY_PROBE_KEY,Env:STORY_PROBE_EL -ErrorAction SilentlyContinue
}
