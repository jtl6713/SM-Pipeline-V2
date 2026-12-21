$ErrorActionPreference='Stop'
$envPath='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service\.env'
function Read-Setting([string]$name){
 $line=Get-Content -LiteralPath $envPath | Where-Object {$_ -match ('^\s*'+[regex]::Escape($name)+'\s*=')} | Select-Object -Last 1
 if(-not $line){throw 'probe_setting_missing'}
 return ([string]$line -split '=',2)[1].Trim().Trim('"').Trim("'")
}
try {
 $env:COPY4891_SB=Read-Setting 'SUPABASE_URL'
 if($env:COPY4891_SB.TrimEnd('/') -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co'){throw 'unexpected_project'}
 $env:COPY4891_KEY=Read-Setting 'SUPABASE_SERVICE_ROLE_KEY'
 $env:COPY4891_SECRET=Read-Setting 'PIPELINE_RUNNER_SHARED_SECRET'
 $root=Split-Path -Parent $envPath
 $paths=@((Join-Path $root '.venv\Scripts\python.exe'),(Join-Path $root 'venv\Scripts\python.exe'),(Join-Path (Split-Path $root -Parent) '.venv\Scripts\python.exe'))
 $python=$paths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
 if(-not $python){throw 'runner_python_missing'}
 $code=@'
import json, os, urllib.parse, urllib.request, hashlib
base=os.environ['COPY4891_SB'].rstrip('/')
key=os.environ['COPY4891_KEY']
headers={'apikey':key,'Authorization':'Bearer '+key}
def get(path,params):
 url=base+'/rest/v1/'+path+'?'+urllib.parse.urlencode(params)
 with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=20) as r:
  return json.load(r)
def one(table,params):
 rows=get(table,params)
 if len(rows)!=1: raise RuntimeError('canonical_identity_not_unique')
 return rows[0]
def snapshot():
 out=one('platform_outputs',{'select':'id,output_number,content_item_id,content_profile_id,output_title,output_caption,output_hashtags,selected_assets,updated_at','output_number':'eq.11842'})
 item=one('content_items',{'select':'id,production_request_id','id':'eq.'+out['content_item_id']})
 profile=one('content_profiles',{'select':'id,market_name','id':'eq.'+out['content_profile_id']})
 req=one('production_requests',{'select':'id,production_request_id,master_assets,origin,production_notes','id':'eq.'+item['production_request_id']})
 if profile['market_name']!='Los Angeles' or req['production_request_id']!='PR-20261212030902-ZDFDEO': raise RuntimeError('case_identity_changed')
 clips=(out.get('selected_assets') or {}).get('selected_clips') or []
 masters=req.get('master_assets') or []
 if not clips or len(clips)>25 or not isinstance(masters,list): raise RuntimeError('source_unavailable')
 assets=[]
 for clip in clips:
  ids={str(clip[k]) for k in ('source_asset_id','media_asset_record_id','mediaAssetRecordId') if clip.get(k)}
  matches=[m for m in masters if ids.intersection(str(m[k]) for k in ('id','media_asset_record_id','mediaAssetRecordId') if m.get(k))]
  if len(matches)!=1: raise RuntimeError('source_identity_ambiguous')
  assets.append({k:str(matches[0].get(k) or '') for k in ('location','description','topic')})
 return out,profile,req,assets
out,profile,req,assets=snapshot()
copy='\n'.join(x for x in (out.get('output_caption'),out.get('output_hashtags')) if x)
if 'chicago' not in copy.lower() or not all('los angeles' in a['location'].lower() for a in assets): raise RuntimeError('case_evidence_changed')
health=json.load(urllib.request.urlopen('http://127.0.0.1:3350/health',timeout=15))
if health.get('ok') is not True or health.get('studio_write_source')!='supabase': raise RuntimeError('runner_authority_unverified')
payload={'source':'studio-factory-copy-alignment','market':profile['market_name'],'title':out.get('output_title') or '','caption':copy,'assets':assets}
request=urllib.request.Request('http://127.0.0.1:3350/stages/sai1',data=json.dumps(payload).encode(),headers={'Content-Type':'application/json','X-Pipeline-Secret':os.environ['COPY4891_SECRET']},method='POST')
with urllib.request.urlopen(request,timeout=40) as r: result=json.load(r)
check=result.get('details',{}).get('copy_alignment',{})
if result.get('status')!='ok' or check.get('status')!='confirmed_mismatch' or check.get('field')!='caption': raise RuntimeError('live_reviewer_not_confirmed:'+str(check.get('status'))+':'+str(check.get('reason')))
out2,profile2,req2,assets2=snapshot()
if (out,profile,req,assets)!=(out2,profile2,req2,assets2): raise RuntimeError('case_changed_during_review')
print('COPY4891_REALCASE=PASS output=11842 assets='+str(len(assets))+' decision=confirmed_mismatch no_writes=true')
'@
 $code | & $python -
 if($LASTEXITCODE -ne 0){throw 'realcase_probe_failed'}
} finally {
 Remove-Item Env:COPY4891_SB,Env:COPY4891_KEY,Env:COPY4891_SECRET -ErrorAction SilentlyContinue
}
