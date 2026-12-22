// Protected exact Past Due readiness-arm target activation. No source, R2,
// or provider mutation; all runtime operations are read-only before/after target deployment.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {verifyProductionActiveBindings} from './recovery-shadow-canary-4874.mjs';
const FLAGS={RECOVERY_PAST_DUE_MODE:'action',RECOVERY_PAST_DUE_INTERVENTION:'true',RECOVERY_PAST_DUE_TRANSFER_PROTOCOL:'past-due-readiness-agent-epoch2-v1'};
export function validatePriorOwner(row){
  assert.equal(row?.schema,1);assert.equal(row.owner,'legacy');assert.equal(row.epoch,1);assert.equal(row.inFlight,null);
  if(row.lastSlot===-1){assert.equal(row.lastReceipt,null);return {owner:'legacy',epoch:1,lastSlot:-1};}
  const r=row.lastReceipt;assert.ok(Number.isSafeInteger(row.lastSlot)&&row.lastSlot>=0);
  assert.equal(r?.owner,'legacy');assert.equal(r.epoch,1);assert.equal(r.slot,row.lastSlot);
  assert.equal(r.outcome,'returned');assert.equal(r.native?.status,'legacy_checked');
  assert.ok(Number.isSafeInteger(r.at)&&r.at>=0&&r.at<=Date.now());
  return {owner:'legacy',epoch:1,lastSlot:row.lastSlot};
}
export function validateTarget(bindings,crons,subdomain,active){
  if(!active)return verifyProductionActiveBindings(bindings,crons,subdomain);
  assert.ok(Array.isArray(bindings));for(const [name,text] of Object.entries(FLAGS)){
    const found=bindings.filter(b=>b.name===name);
    assert.equal(found.length,1);assert.equal(found[0].type,'plain_text');assert.equal(found[0].text,text);
  }
  // Keep exactly the old binding verification for everything except reviewed
  // Past Due delta; shadow mode is restored only in this comparison.
  const prior=bindings.filter(b=>!['RECOVERY_PAST_DUE_INTERVENTION','RECOVERY_PAST_DUE_TRANSFER_PROTOCOL'].includes(b.name))
    .map(b=>b.name==='RECOVERY_PAST_DUE_MODE'?{...b,text:'shadow'}:b);
  verifyProductionActiveBindings(prior,crons,subdomain);
}
export function validateConfig(a,b){assert.deepEqual(b,{...a,vars:{...a.vars,...FLAGS}});}
async function selftest(){
 const initial={schema:1,owner:'legacy',epoch:1,lastSlot:-1,inFlight:null,lastReceipt:null};
 assert.equal(validatePriorOwner(initial).lastSlot,-1);
 const settled={...initial,lastSlot:12,lastReceipt:{owner:'legacy',epoch:1,slot:12,outcome:'returned',at:Date.now()-10,native:{status:'legacy_checked'}}};
 assert.equal(validatePriorOwner(settled).lastSlot,12);
 for(const bad of [{...initial,inFlight:{}},{...initial,owner:'agent'},{...initial,epoch:2},{...initial,lastReceipt:{}},{...settled,lastReceipt:{...settled.lastReceipt,outcome:'blocked_before_execution'}},{...settled,lastReceipt:{...settled.lastReceipt,slot:11}}])assert.throws(()=>validatePriorOwner(bad));
 const a=JSON.parse(await fs.readFile('apps/studio-recovery-worker/wrangler.priority-ideas-production-active.jsonc'));
 const b=JSON.parse(await fs.readFile('apps/studio-recovery-worker/wrangler.priority-ideas-production-predue-active.jsonc'));
 validateConfig(a,b);assert.throws(()=>validateConfig(a,{...b,name:'other'}));assert.throws(()=>validateConfig(a,{...b,vars:{...b.vars,RECOVERY_FAILED_MODE:'action'}}));
 console.log('exact Past Due fence and configuration fixtures passed');
}
async function main(phase){
 if(!['before','after'].includes(phase)||process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_EVENT_NAME!=='push')throw Error('protected_context_required');
 const m=JSON.parse(await fs.readFile('deploy/recovery-priority-predue-activation-4874.json'));
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 if(!/^[a-f0-9]{32}$/i.test(account||'')||!token)throw Error('credentials_missing');
 const source='chicagoshining-studio-api',target='studio-recovery-worker';
 const expected=phase==='before'?m.expected_worker_version:process.env.DEPLOYED_TARGET_VERSION;
 for(const v of [expected,m.expected_source_version,m.expected_worker_version])if(!/^[a-f0-9-]{36}$/.test(v||''))throw Error('version_pin_invalid');
 if(phase==='after'&&expected===m.expected_worker_version)throw Error('target_version_not_changed');
 async function raw(path,cap=1048576){
  const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+path,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('configuration_read_http_'+r.status);
  const reader=r.body.getReader();const chunks=[];let n=0;
  for(;;){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>cap){await reader.cancel();throw Error('response_budget');}chunks.push(Buffer.from(value));}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }
 async function cf(path){const body=await raw(path);if(body.success!==true)throw Error('configuration_read_unverified');return body.result;}
 async function version(script){const d=await cf('/workers/scripts/'+script+'/deployments');const v=d?.deployments?.[0]?.versions;if(!Array.isArray(v)||v.length!==1||v[0].percentage!==100||!v[0].version_id)throw Error('active_version_ambiguous');return v[0].version_id;}
 async function pins(){assert.equal(await version(source),m.expected_source_version);assert.equal(await version(target),expected);}
 await pins();
 const [settings,schedules,subdomain]=await Promise.all([cf('/workers/scripts/'+target+'/versions/'+expected),cf('/workers/scripts/'+target+'/schedules'),cf('/workers/scripts/'+target+'/subdomain')]);
 validateTarget(settings?.resources?.bindings,schedules?.schedules,subdomain,phase==='after');
 let owner=null;
 if(phase==='before'){
  const s=await cf('/workers/scripts/'+source+'/versions/'+m.expected_source_version);
  const bs=s?.resources?.bindings?.filter(b=>b.type==='r2_bucket'&&b.name==='STUDIO_MEDIA')??[];
  assert.equal(bs.length,1);assert.match(bs[0].bucket_name,/^[a-z0-9][a-z0-9-]{0,62}$/);
  const row=await raw('/r2/buckets/'+bs[0].bucket_name+'/objects/'+encodeURIComponent('studio/state/recovery-4874/priority-admission-v1/past_due.json'),16384);
  owner=validatePriorOwner(row);
 }
 await pins();
 const report={schema:1,status:'verified',phase,sourceVersion:m.expected_source_version,targetVersion:expected,owner,observedAt:Date.now(),supabaseReads:0};
 await fs.writeFile('recovery-priority-predue-activation-'+phase+'.json',JSON.stringify(report,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(report));
}
if(process.argv[2]==='--self-test')await selftest();else await main(process.argv[2]);
