// Protected release verification only. Never calls a provider, a production
// mutating route, or any arbitrary path. Temporary bridge is random-token
// protected and removed in finally. The actual Workers remain private.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {validateInventory,AGENTS} from '../../apps/studio-recovery-worker/shadow.mjs';

const API_WORKER='chicagoshining-studio-api';
const RECOVERY_WORKER='studio-recovery-worker';
const PROFILE_IDS=['recT2rbKX3MF7cVFU','recF7UAn0LkMZZrWZ','recpNlNn6U6eq0M9r','recgtK8Z7eNADNtVy'].sort();
const EXPECTED_VARS=['RECOVERY_SHADOW_ENABLED','RECOVERY_PAST_DUE_MODE','RECOVERY_FAILED_MODE','RECOVERY_IDEAS_MODE','RECOVERY_PRODUCTION_MODE'];
export function verifySourceSnapshot(value,now=Date.now()) {
 const s=validateInventory(value,now);
 if([...s.profiles].sort().join(',')!==PROFILE_IDS.join(','))throw Error('source_profile_scope_mismatch');
 return {schema:1,generation:s.generation,observedAt:s.observedAt,profiles:s.profiles,buckets:s.buckets};
}
export function verifyDormantHealth(value) {
 if(value?.schema!==1||value.mutationsEnabled!==false||!Array.isArray(value.agents)||value.agents.length!==4||
    AGENTS.some(agent=>value.agents.filter(a=>a.agent===agent&&a.mode==='paused'&&a.status==='paused'&&a.mutationsEnabled===false).length!==1))throw Error('dormant_agent_health_mismatch');
 return value;
}
export function verifyDormantBindings(bindings,crons,subdomain) {
 if(!Array.isArray(bindings)||!Array.isArray(crons)||crons.length!==0||subdomain?.enabled!==false||subdomain?.previews_enabled!==false)throw Error('dormant_runtime_public_or_scheduled');
 const service=bindings.filter(b=>b.type==='service'&&b.name==='STUDIO_RECOVERY_SOURCE'&&b.service===API_WORKER&&b.entrypoint==='RecoveryShadowSource');
 const state=bindings.filter(b=>b.type==='durable_object_namespace'&&b.name==='RECOVERY_SHADOW_STATE');
 if(service.length!==1||state.length!==1||bindings.length!==EXPECTED_VARS.length+2)throw Error('dormant_runtime_binding_mismatch');
 for(const name of EXPECTED_VARS)if(bindings.filter(b=>b.name===name&&b.type==='plain_text'&&b.text===(name==='RECOVERY_SHADOW_ENABLED'?'false':'paused')).length!==1)throw Error('dormant_runtime_flags_mismatch');
}
export function buildBridgeSource(token,mode) {
 if(!/^[a-f0-9]{64}$/.test(token)||!['source','health'].includes(mode))throw Error('bridge_scope_invalid');
 const method=mode==='source'?'readInventory':'readHealth';
 return `export default {async fetch(request,env){const u=new URL(request.url);if(request.method!=='GET'||u.pathname!=='/probe'||u.search||request.headers.get('Authorization')!=='Bearer ${token}')return new Response('Not found',{status:404});try{return Response.json(await env.SCOPED.${method}(),{headers:{'Cache-Control':'no-store'}});}catch{return Response.json({error:'scoped_probe_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}}};`;
}
async function main(mode) {
 if(!['preflight','verify-dormant'].includes(mode))throw Error('unknown_mode');
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,apiToken=process.env.CLOUDFLARE_API_TOKEN;
 if(!/^[a-f0-9]{32}$/i.test(account||'')||!apiToken||process.env.GITHUB_REF!=='refs/heads/main'||!/^\d{1,18}$/.test(process.env.GITHUB_RUN_ID||''))throw Error('protected_context_required');
 const api='https://api.cloudflare.com/client/v4/accounts/'+account;
 async function cf(path,options={},allow404=false) {
  const response=await fetch(api+path,{...options,headers:{Authorization:'Bearer '+apiToken,...options.headers},signal:AbortSignal.timeout(30000)});
  if(allow404&&response.status===404)return null;
  let body;try{body=await response.json();}catch{throw Error('cloudflare_non_json_'+response.status);}
  if(!response.ok||body.success!==true)throw Error('cloudflare_api_'+response.status);
  return body.result;
 }
 async function version(worker) {
  const d=await cf('/workers/scripts/'+worker+'/deployments');
  const v=d?.deployments?.[0]?.versions;
  if(!Array.isArray(v)||v.length!==1||v[0].percentage!==100||!v[0].version_id)throw Error('active_version_ambiguous');
  return v[0].version_id;
 }
 const target=mode==='preflight'?API_WORKER:RECOVERY_WORKER;
 const bridge='studio-recovery-4874-probe-'+process.env.GITHUB_RUN_ID+'-'+(mode==='preflight'?'src':'health');
 const token=crypto.randomBytes(32).toString('hex');
 const report={schema:1,mode,status:'unavailable',startedAt:new Date().toISOString(),providerWrites:0,outputWrites:0,temporaryBridgeDeleted:false};
 let created=false;
 try {
  if(await cf('/workers/scripts/'+bridge+'/settings',{},true)!==null)throw Error('temporary_bridge_already_exists');
  if(mode==='preflight'&&await cf('/workers/scripts/'+RECOVERY_WORKER+'/settings',{},true)!==null)throw Error('existing_recovery_worker_requires_reconciliation');
  const before=await version(target);report.targetVersion=before;
  if(mode==='verify-dormant') {
   const [settings,schedules,subdomain]=await Promise.all([
    cf('/workers/scripts/'+target+'/versions/'+before),cf('/workers/scripts/'+target+'/schedules'),cf('/workers/scripts/'+target+'/subdomain')]);
   verifyDormantBindings(settings?.resources?.bindings,schedules?.schedules,subdomain);
  }
  const entrypoint=mode==='preflight'?'RecoveryShadowSource':'RecoveryShadowHealth';
  const source=buildBridgeSource(token,mode==='preflight'?'source':'health');
  const form=new FormData();
  form.append('metadata',new Blob([JSON.stringify({main_module:'worker.js',compatibility_date:'2026-08-02',bindings:[{type:'service',name:'SCOPED',service:target,entrypoint}]})],{type:'application/json'}),'metadata.json');
  form.append('worker.js',new Blob([source],{type:'application/javascript+module'}),'worker.js');
  await cf('/workers/scripts/'+bridge+'/content',{method:'PUT',body:form});created=true;
  await cf('/workers/scripts/'+bridge+'/subdomain',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:true,previews_enabled:false})});
  const {subdomain}=await cf('/workers/subdomain');
  if(!/^[a-z0-9-]+$/.test(subdomain||''))throw Error('bridge_subdomain_invalid');
  const url='https://'+bridge+'.'+subdomain+'.workers.dev/probe';
  // Only retry routing propagation, never a source assessment failure.
  let v;
  for(let i=0;i<8;i++){
   const response=await fetch(url,{method:'GET',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)});
   const body=await response.text();
   if(body.includes('error code: 1042')||(response.status===404&&!body.trim().startsWith('{'))){await new Promise(r=>setTimeout(r,3000));continue;}
   if(!response.ok)throw Error('scoped_probe_http_'+response.status);
   try{v=JSON.parse(body);}catch{throw Error('scoped_probe_non_json');}break;
  }
  if(!v)throw Error('bridge_routing_unavailable');
  const denied=await fetch(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(denied.status!==404)throw Error('temporary_bridge_auth_boundary_failed');
  if(await version(target)!==before)throw Error('target_version_changed_during_probe');
  report.evidence=mode==='preflight'?verifySourceSnapshot(v):verifyDormantHealth(v);
  report.status='verified';
 }catch(error){report.error=String(error?.message||'probe_failed').replace(/[^a-zA-Z0-9_]/g,'_').slice(0,80);process.exitCode=1;}
 finally {
  if(created)try{await cf('/workers/scripts/'+bridge,{method:'DELETE'});report.temporaryBridgeDeleted=true;}catch{report.status='unavailable';report.error='temporary_bridge_cleanup_failed';process.exitCode=1;}
  report.completedAt=new Date().toISOString();
  await fs.writeFile('recovery-shadow-4874-'+mode+'.json',JSON.stringify(report,null,2),{mode:0o600});
  console.log(JSON.stringify({mode,status:report.status,error:report.error??null,targetVersion:report.targetVersion??null,temporaryBridgeDeleted:report.temporaryBridgeDeleted,counts:report.evidence?.buckets?Object.fromEntries(Object.entries(report.evidence.buckets).map(([k,v])=>[k,v.rawCount])):null}));
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv[2]);
