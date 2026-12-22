// Protected exact Failed photo-route target activation. No source, R2,
// or provider mutation; all runtime operations are read-only before/after target deployment.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {verifyProductionActiveBindings} from './recovery-shadow-canary-4874.mjs';
const PAST_DUE={RECOVERY_PAST_DUE_MODE:'action',RECOVERY_PAST_DUE_INTERVENTION:'true',RECOVERY_PAST_DUE_TRANSFER_PROTOCOL:'past-due-readiness-agent-epoch2-v1'};
const FLAGS={RECOVERY_FAILED_MODE:'action',RECOVERY_FAILED_INTERVENTION:'true',RECOVERY_FAILED_TRANSFER_PROTOCOL:'failed-photo-route-agent-epoch2-v1'};
export function validatePriorOwner(row,now=Date.now()){
 assert.equal(row?.schema,1);assert.equal(row.owner,'legacy');assert.equal(row.epoch,1);assert.equal(row.inFlight,null);
 assert.ok(!Object.hasOwn(row,'quarantine'));
 const r=row.lastReceipt;assert.ok(Number.isSafeInteger(row.lastSlot)&&row.lastSlot>=0&&row.lastSlot%5===4);
 assert.equal(r?.owner,'legacy');assert.equal(r.epoch,1);assert.equal(r.slot,row.lastSlot);
 assert.equal(r.outcome,'returned');assert.equal(r.native?.status,'checked');assert.equal(r.native.downstreamCompletionVerified,false);
 assert.ok(Number.isSafeInteger(r.at)&&r.at>=row.lastSlot*60000&&r.at<=now&&now-r.at<600000);
 return {owner:'legacy',epoch:1,lastSlot:row.lastSlot,at:r.at};
}
export function validateExistingOwner(row,lane,now=Date.now()){
 const archived={asset_ready_ideas:29964880,stuck_production:29959231};
 assert.equal(row?.owner,'agent');assert.equal(row.epoch,2);assert.equal(row.inFlight,null);
 if(lane in archived){assert.equal(row.schema,2);assert.equal(row.quarantine?.original?.lastSlot,archived[lane]);}
 else{assert.equal(lane,'past_due');assert.equal(row.schema,1);assert.ok(!Object.hasOwn(row,'quarantine'));}
 const r=row.lastReceipt;assert.ok(Number.isSafeInteger(row.lastSlot)&&row.lastSlot>=0&&row.lastSlot%5===0);
 assert.equal(r?.owner,'agent');assert.equal(r.epoch,2);assert.equal(r.slot,row.lastSlot);assert.equal(r.outcome,'returned');
 assert.ok(Number.isSafeInteger(r.at)&&r.at>=row.lastSlot*60000&&r.at<=now&&now-r.at<600000);
 if(lane==='asset_ready_ideas'){assert.equal(r.native?.status,'returned');assert.equal(r.native.errors,0);}
 else if(lane==='stuck_production'){assert.equal(r.native?.status,'adapter_evaluated');assert.equal(r.native.healthDeferred,false);}
 else assert.ok(['no_verified_repair','readiness_repaired'].includes(r.native?.status));
 return {owner:'agent',epoch:2,lastSlot:row.lastSlot,at:r.at};
}
function requireFlags(bindings,flags){
 for(const [name,text] of Object.entries(flags)){
  const found=bindings.filter(b=>b.name===name);assert.equal(found.length,1);assert.equal(found[0].type,'plain_text');assert.equal(found[0].text,text);
 }
}
export function validateTarget(bindings,crons,subdomain,active){
 assert.ok(Array.isArray(bindings));requireFlags(bindings,PAST_DUE);
 if(active)requireFlags(bindings,FLAGS);
 else{
  requireFlags(bindings,{RECOVERY_FAILED_MODE:'shadow'});
  assert.ok(!bindings.some(b=>['RECOVERY_FAILED_INTERVENTION','RECOVERY_FAILED_TRANSFER_PROTOCOL'].includes(b.name)));
 }
 const prior=bindings.filter(b=>!['RECOVERY_FAILED_INTERVENTION','RECOVERY_FAILED_TRANSFER_PROTOCOL','RECOVERY_PAST_DUE_INTERVENTION','RECOVERY_PAST_DUE_TRANSFER_PROTOCOL'].includes(b.name))
  .map(b=>['RECOVERY_FAILED_MODE','RECOVERY_PAST_DUE_MODE'].includes(b.name)?{...b,text:'shadow'}:b);
 verifyProductionActiveBindings(prior,crons,subdomain);
}
export function validateConfig(a,b){assert.deepEqual(b,{...a,vars:{...a.vars,...FLAGS}});}
async function selftest(){
 const slot=29965874,now=slot*60000+5000,settled={schema:1,owner:'legacy',epoch:1,lastSlot:slot,inFlight:null,lastReceipt:{owner:'legacy',epoch:1,slot,at:now-10,outcome:'returned',native:{status:'checked',downstreamCompletionVerified:false}}};
 assert.equal(validatePriorOwner(settled,now).lastSlot,slot);
 for(const bad of [{...settled,inFlight:{}},{...settled,owner:'agent'},{...settled,epoch:2},{...settled,lastReceipt:null},{...settled,lastSlot:slot-1},{...settled,lastReceipt:{...settled.lastReceipt,native:{status:'checked',downstreamCompletionVerified:true}}}])assert.throws(()=>validatePriorOwner(bad,now));
 assert.throws(()=>validatePriorOwner(settled,now+600000));
 const activeSlot=slot-4,activeAt=activeSlot*60000+500;
 const other={schema:2,owner:'agent',epoch:2,lastSlot:activeSlot,inFlight:null,quarantine:{original:{lastSlot:29964880}},lastReceipt:{owner:'agent',epoch:2,slot:activeSlot,at:activeAt,outcome:'returned',native:{status:'returned',errors:0}}};
 assert.equal(validateExistingOwner(other,'asset_ready_ideas',now).lastSlot,activeSlot);
 assert.throws(()=>validateExistingOwner({...other,inFlight:{}},'asset_ready_ideas',now));
 assert.throws(()=>validateExistingOwner({...other,quarantine:{original:{lastSlot:29959231}}},'asset_ready_ideas',now));
 const a=JSON.parse(await fs.readFile('apps/studio-recovery-worker/wrangler.priority-ideas-production-predue-active.jsonc'));
 const b=JSON.parse(await fs.readFile('apps/studio-recovery-worker/wrangler.priority-all-active.jsonc'));
 validateConfig(a,b);assert.throws(()=>validateConfig(a,{...b,name:'other'}));assert.throws(()=>validateConfig(a,{...b,vars:{...b.vars,RECOVERY_PAST_DUE_MODE:'shadow'}}));
 const bindings=config=>[...Object.entries(config.vars).map(([name,text])=>({name,text,type:'plain_text'})),...config.services.map(x=>({name:x.binding,type:'service',service:x.service,entrypoint:x.entrypoint})),...config.durable_objects.bindings.map(x=>({name:x.name,type:'durable_object_namespace',class_name:x.class_name}))];
 const crons=[{cron:'*/5 * * * *'}],sub={enabled:false,previews_enabled:false};
 validateTarget(bindings(a),crons,sub,false);validateTarget(bindings(b),crons,sub,true);
 assert.throws(()=>validateTarget(bindings(a),crons,sub,true));assert.throws(()=>validateTarget(bindings(b),crons,sub,false));
 assert.throws(()=>validateTarget(bindings({...b,vars:{...b.vars,RECOVERY_IDEAS_INTERVENTION:'false'}}),crons,sub,true));
 assert.throws(()=>validateTarget(bindings(b),[{cron:'* * * * *'}],sub,true));
 console.log('exact Failed legacy fence and single target configuration delta fixtures passed');
}
async function main(phase){
 if(!['before','after'].includes(phase)||process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_EVENT_NAME!=='push')throw Error('protected_context_required');
 const m=JSON.parse(await fs.readFile('deploy/recovery-priority-failed-activation-4874.json'));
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
 let owner=null,existingOwners=null;
 if(phase==='before'){
  const s=await cf('/workers/scripts/'+source+'/versions/'+m.expected_source_version);
  const bs=s?.resources?.bindings?.filter(b=>b.type==='r2_bucket'&&b.name==='STUDIO_MEDIA')??[];
  assert.equal(bs.length,1);assert.match(bs[0].bucket_name,/^[a-z0-9][a-z0-9-]{0,62}$/);
  const row=await raw('/r2/buckets/'+bs[0].bucket_name+'/objects/'+encodeURIComponent('studio/state/recovery-4874/priority-admission-v1/failed.json'),16384);
  owner=validatePriorOwner(row);
  existingOwners={};
  for(const lane of ['asset_ready_ideas','stuck_production','past_due']){
   const existing=await raw('/r2/buckets/'+bs[0].bucket_name+'/objects/'+encodeURIComponent('studio/state/recovery-4874/priority-admission-v1/'+lane+'.json'),16384);
   existingOwners[lane]=validateExistingOwner(existing,lane);
  }
 }
 await pins();
 const report={schema:1,status:'verified',phase,sourceVersion:m.expected_source_version,targetVersion:expected,owner,existingOwners,observedAt:Date.now(),supabaseReads:0};
 await fs.writeFile('recovery-priority-failed-activation-'+phase+'.json',JSON.stringify(report,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(report));
}
if(process.argv[2]==='--self-test')await selftest();else await main(process.argv[2]);
