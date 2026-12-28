import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectStagedProductionRequestHealth,verifyProductionActiveBindings,readInitialScopedBridge,verifyBothActiveEvidence,verifyBothActiveOwnership,verifyProductionActiveHealth,RECOVERY_PROBE_SUFFIXES,recoveryProbeName,inspectPriorityOwnership,inspectIdeasRequestHealth,verifyProductionCanaryBindings,verifyProductionDeniedHealth,verifyIdeasActiveHealth,verifyActiveIdeasOwnership,verifyIdeasCanaryBindings,verifyIdeasDeniedHealth,verifyLegacyPriorityOwnership,verifySourceSnapshot,verifyDormantBindings,verifyDormantHealth,verifyShadowBindings,verifyShadowHealth,verifyActivationWindow,buildBridgeSource,scopedProbeError,inspectShadowHealth,recordNaturalFreshCycle,verifyWarmStatus,verifyPrioritySourceSnapshot,verifyPriorityTriageHealth,readShadowHealthWithRoutingRetry} from './recovery-shadow-canary-4874.mjs';
import {AGENTS} from '../../apps/studio-recovery-worker/shadow.mjs';
import {PRIORITY_TRIAGE} from '../../apps/studio-api/recovery-shadow-priority-contract.mjs';
const profiles=['recT2rbKX3MF7cVFU','recF7UAn0LkMZZrWZ','recpNlNn6U6eq0M9r','recgtK8Z7eNADNtVy'].sort();
const vars=['RECOVERY_SHADOW_ENABLED','RECOVERY_PAST_DUE_MODE','RECOVERY_FAILED_MODE','RECOVERY_IDEAS_MODE','RECOVERY_PRODUCTION_MODE'];
const bindings=()=>[...vars.map((name,i)=>({type:'plain_text',name,text:i?'paused':'false'})),{type:'service',name:'STUDIO_RECOVERY_SOURCE',service:'chicagoshining-studio-api',entrypoint:'RecoveryShadowSource'},{type:'durable_object_namespace',name:'RECOVERY_SHADOW_STATE'}];
const subdomain={enabled:false,previews_enabled:false};
test('dormant verification rejects any cron, public path, action flag or broad service binding',()=>{
 assert.doesNotThrow(()=>verifyDormantBindings(bindings(),[],subdomain));
 for(const bad of [b=>b[0].text='true',b=>delete b[5].entrypoint,b=>b.push({type:'secret_text',name:'SUPABASE_SERVICE_ROLE_KEY'}),b=>b[6].type='r2_bucket']){
  const b=bindings();bad(b);assert.throws(()=>verifyDormantBindings(b,[],subdomain));
 }
 assert.throws(()=>verifyDormantBindings(bindings(),[{cron:'*/5 * * * *'}],subdomain));
 assert.throws(()=>verifyDormantBindings(bindings(),[],{...subdomain,enabled:true}));
});
test('all four private health states must be paused with mutation disabled',()=>{
 const health={schema:1,mutationsEnabled:false,agents:AGENTS.map(agent=>({agent,mode:'paused',status:'paused',mutationsEnabled:false}))};
 assert.equal(verifyDormantHealth(health),health);
 assert.throws(()=>verifyDormantHealth({...health,agents:health.agents.slice(0,3)}));
 health.agents[0].mode='shadow';assert.throws(()=>verifyDormantHealth(health));
});
test('complete pinned snapshot must contain EXACT approved scope, not any four profiles',()=>{
 const now=Date.now(),buckets=Object.fromEntries(AGENTS.map((agent,i)=>[agent,{coverage:['home_exception_membership','home_exception_membership','unpromoted_inventory_only','active_inventory_only'][i],unit:i===2?'idea':'output',rawCount:0,rows:[]}]));
 const snapshot={schema:1,source:'supabase_home_cache',generation:now+'-00000000-0000-4000-8000-000000000001',observedAt:now,profiles,buckets};
 assert.equal(verifySourceSnapshot(snapshot,now).buckets.failed.rawCount,0);
 assert.throws(()=>verifySourceSnapshot({...snapshot,profiles:[...profiles.slice(0,3),'rec00000000000000']},now));
 assert.throws(()=>verifySourceSnapshot({...snapshot,observedAt:now-600000},now));
});
test('ephemeral bridge routes only credentialed exact GET with no caller input to the approved method',async()=>{
 const token='a'.repeat(64);const source=buildBridgeSource(token,'source');const {default:bridge}=await import('data:text/javascript,'+encodeURIComponent(source));let calls=0;
 const env={SCOPED:{readInventory:async()=>{calls++;return {ok:true};}}};
 for(const [url,init] of [['https://bridge/probe',{}],['https://bridge/other',{headers:{Authorization:'Bearer '+token}}],['https://bridge/probe?query=anything',{headers:{Authorization:'Bearer '+token}}],['https://bridge/probe',{method:'POST',headers:{Authorization:'Bearer '+token}}]])assert.equal((await bridge.fetch(new Request(url,init),env)).status,404);
 assert.equal(calls,0);
 assert.deepEqual(await (await bridge.fetch(new Request('https://bridge/probe',{headers:{Authorization:'Bearer '+token}}),env)).json(),{ok:true});assert.equal(calls,1);
 assert.throws(()=>buildBridgeSource('not-a-token','source'));assert.throws(()=>buildBridgeSource(token,'mutate'));
});
test('shadow activation allows exactly one read-only cadence and no action flags',()=>{
 const active=bindings().map(b=>b.type==='plain_text'?{...b,text:b.name==='RECOVERY_SHADOW_ENABLED'?'true':'shadow'}:b);
 assert.doesNotThrow(()=>verifyShadowBindings(active,[{cron:'*/5 * * * *'}],subdomain));
 assert.throws(()=>verifyShadowBindings(active,[],subdomain));
 assert.throws(()=>verifyShadowBindings(active,[{cron:'* * * * *'}],subdomain));
 active[1].text='action';assert.throws(()=>verifyShadowBindings(active,[{cron:'*/5 * * * *'}],subdomain));
});
test('shadow health requires a naturally scheduled fresh observation after activation for all four agents',()=>{
 const now=Date.now();const byProfile=Object.fromEntries(profiles.map(id=>[id,0]));
 const health={schema:1,mutationsEnabled:false,agents:AGENTS.map((agent,i)=>({agent,mode:'shadow',status:'shadow',mutationsEnabled:false,lastHeartbeatAt:now,observedAt:now,rawCount:0,actionableCount:null,byProfile,coverage:['home_exception_membership','home_exception_membership','unpromoted_inventory_only','active_inventory_only'][i]}))};
 assert.equal(verifyShadowHealth(health,now-10,now),health);
 assert.throws(()=>verifyShadowHealth(health,now+1,now));
 const stale=structuredClone(health);stale.agents[0].lastHeartbeatAt=now-10000;
 assert.throws(()=>verifyShadowHealth(stale,now-10,now));
 const fake=structuredClone(health);fake.agents[2].actionableCount=0;
 assert.throws(()=>verifyShadowHealth(fake,now-10,now));
 const unavailable=structuredClone(health);unavailable.agents[1].rawCount=null;
 assert.throws(()=>verifyShadowHealth(unavailable,now-10,now));
});

test('follow-up verifies an exact previously deployed version beyond the initial propagation interval',()=>{
 const now=Date.now(),version='96675949-0974-4f7a-b4a2-f012af58b699';
 assert.doesNotThrow(()=>verifyActivationWindow(now-20*60000,version,'verify-existing-shadow',now));
 assert.throws(()=>verifyActivationWindow(now-20*60000,version,'verify-shadow',now));
 assert.throws(()=>verifyActivationWindow(now-20*60000,'wrong','verify-existing-shadow',now));
 assert.throws(()=>verifyActivationWindow(now-86400001,version,'verify-existing-shadow',now));
 assert.throws(()=>verifyActivationWindow(now+1,version,'verify-existing-shadow',now));
});

test('diagnostic bridge only returns exact safe error codes, never raw exception details',async()=>{
 const token='a'.repeat(64),source=buildBridgeSource(token,'source');
 const {default:bridge}=await import('data:text/javascript,'+encodeURIComponent(source));
 const request=new Request('https://bridge/probe',{headers:{Authorization:'Bearer '+token}});
 for(const [message,expected] of [['recovery_snapshot_unavailable_or_stale','recovery_snapshot_unavailable_or_stale'],['secret data and recovery_snapshot_unavailable_or_stale','scoped_rpc_unavailable']]){
   const r=await bridge.fetch(request,{SCOPED:{readInventory:async()=>{throw Error(message);}}});
   assert.equal(r.status,503);assert.equal(scopedProbeError(r.status,await r.text()),expected);
 }
 assert.equal(scopedProbeError(503,JSON.stringify({error:'untrusted message'})),'scoped_probe_http_503');
});
test('diagnostic-only health reports null distinctly and cannot certify unauthorized action',()=>{
 const now=Date.now(),v={schema:1,mutationsEnabled:false,agents:AGENTS.map(agent=>({agent,mode:'shadow',status:'degraded',mutationsEnabled:false,actionableCount:null,lastHeartbeatAt:now,observedAt:null,rawCount:null}))};
 assert.equal(inspectShadowHealth(v,now)[0].rawCount,null);
 assert.throws(()=>verifyShadowHealth(v,now-1,now));
 v.agents[0].mode='action';assert.throws(()=>inspectShadowHealth(v,now));
});

test('post-release verifier counts consecutive distinct fresh natural generations only',()=>{
 const t=Date.now()-600000,minimum=t-1000,scope=Object.fromEntries(profiles.map(id=>[id,0]));
 const health=(heartbeatAt,observedAt,status='shadow')=>({schema:1,mutationsEnabled:false,agents:AGENTS.map((agent,i)=>({agent,mode:'shadow',status,mutationsEnabled:false,lastHeartbeatAt:heartbeatAt,observedAt,rawCount:status==='shadow'?0:null,actionableCount:null,byProfile:scope,coverage:['home_exception_membership','home_exception_membership','unpromoted_inventory_only','active_inventory_only'][i]}))});
 let seq=recordNaturalFreshCycle([],health(t,t-10),minimum,minimum,t+10);
 assert.equal(seq.length,1);
 assert.deepEqual(recordNaturalFreshCycle(seq,health(t,t-10),minimum,minimum,t+200),seq);
 assert.equal(recordNaturalFreshCycle(seq,health(t+300000,t-10),minimum,minimum,t+300010).length,1);
 assert.equal(recordNaturalFreshCycle(seq,health(t+300000,t+290000),minimum,minimum,t+300010).length,2);
 assert.deepEqual(recordNaturalFreshCycle(seq,health(t+300000, null,'degraded'),minimum,minimum,t+300010),[]);
 assert.equal(recordNaturalFreshCycle(seq,health(t+600000,t+590000),minimum,minimum,t+600010).length,1);
 assert.equal(recordNaturalFreshCycle([],health(t,t-1001),minimum,minimum,t+10).length,0);
});

test('warm status only recognizes exact bounded natural-slot receipts; missing is not a refresh',()=>{
 const at=Date.parse('2026-12-17T13:01:00Z'),now=at+4000,slot=Math.floor(at/300000);
 const receipt={schema:1,slot,scheduledAt:at,startedAt:at+1000,completedAt:at+3000,outcome:'fresh',profileCount:4,headObservedAt:at-1000};
 const v={schema:1,source:'existing_home_warmer',asOf:now,slots:[{slot:slot-3,receipt:null},{slot:slot-2,receipt:null},{slot:slot-1,receipt:null},{slot,receipt}]};
 assert.deepEqual(verifyWarmStatus(v,now),v);
 assert.throws(()=>verifyWarmStatus({...v,slots:[...v.slots.slice(0,3),{slot,receipt:{...receipt,outcome:'raw SQL or exception'}}]},now));
 assert.throws(()=>verifyWarmStatus(v,now+61000));
 const bridge=buildBridgeSource('a'.repeat(64),'warm');
 assert.match(bridge,/env\.SCOPED\.readWarmStatus\(\)/);
 assert.doesNotMatch(bridge,/env\.SCOPED\.readInventory\(\)|env\.SCOPED\.readHealth\(\)/);
});

test('target refresh requires exact reconciled priority triage, not a raw count or actionable claim',()=>{
 const agents=[{agent:'asset_ready_ideas',rawCount:1,actionableCount:null,mutationsEnabled:false,triageByReason:{manual_or_held:0,existing_handoff_reference:0,selected_intent_reference:0,native_selection_candidate:1,narrated_selection_candidate:0,unsupported_or_unqualified_route:0,unobserved:0}},{agent:'stuck_production',rawCount:1,actionableCount:null,mutationsEnabled:false,triageByReason:{manual_owner:0,unverified_owner:0,user_review:0,renderer_job_recorded:1,queued_capacity_unverified:0,reconciliation_indicated:0,recorded_blocker:0,recorded_preparation:0,failed_precedence:0,unobserved:0}}];
 assert.doesNotThrow(()=>verifyPriorityTriageHealth({agents}));
 assert.throws(()=>verifyPriorityTriageHealth({agents:[{...agents[0],actionableCount:1},agents[1]]}));
 assert.throws(()=>verifyPriorityTriageHealth({agents:[{...agents[0],triageByReason:null},agents[1]]}));
 assert.throws(()=>verifyPriorityTriageHealth({agents:[agents[0],{...agents[1],rawCount:2}]}));
});

test('priority source refresh rejects old prefilter generations and missing triage evidence',()=>{
 const now=Date.now(),buckets=Object.fromEntries(AGENTS.map((agent,i)=>[agent,{coverage:['home_exception_membership','home_exception_membership','unpromoted_inventory_only','active_inventory_only'][i],unit:i===2?'idea':'output',rawCount:0,rows:[]}]));
 const snapshot={schema:1,source:'supabase_home_cache',generation:now+'-00000000-0000-4000-8000-000000000001',observedAt:now,profiles,buckets};
 buckets.asset_ready_ideas={...buckets.asset_ready_ideas,rawCount:1,rows:[{id:'rec00000000000001',entity:'idea',profileId:profiles[0],triage:'native_selection_candidate'}]};
 assert.equal(verifyPrioritySourceSnapshot(snapshot,now,now).buckets.asset_ready_ideas.rawCount,1);
 assert.throws(()=>verifyPrioritySourceSnapshot(snapshot,now,now+1));
 delete buckets.asset_ready_ideas.rows[0].triage;
 assert.throws(()=>verifyPrioritySourceSnapshot(snapshot,now,now));
});

test('post-activation health probe tolerates only bounded 404 transport interruption with pinned identity',async()=>{
 let attempts=0,checks=0,waits=0,retries=0;
 const result=await readShadowHealthWithRoutingRetry({
  request:async()=>++attempts===1?new Response('routing temporarily unavailable',{status:404}):Response.json({schema:1,mutationsEnabled:false}),
  verifyPinned:async()=>{checks++;return true;},wait:async ms=>{assert.equal(ms,3000);waits++;},onRetry:()=>retries++});
 assert.deepEqual(result,{schema:1,mutationsEnabled:false});assert.deepEqual([attempts,checks,waits,retries],[2,1,1,1]);
});
test('no retry for invalid pinned bridge, other status or malformed successful response; 404 exhaustion fails',async()=>{
 for(const [status,pinned,wanted,n] of [[404,false,'shadow_probe_route_or_version_changed',1],[503,true,'shadow_health_http_503',1],[403,true,'shadow_health_http_403',1],[404,true,'shadow_health_http_404',3]]){
  let attempts=0;
  await assert.rejects(readShadowHealthWithRoutingRetry({request:async()=>{attempts++;return new Response('failure',{status});},verifyPinned:async()=>pinned,wait:async()=>{}}),new RegExp(wanted));
  assert.equal(attempts,n);
 }
 let attempts=0;
 await assert.rejects(readShadowHealthWithRoutingRetry({request:async()=>{attempts++;return new Response('invalid json');},verifyPinned:async()=>true,wait:async()=>{}}));assert.equal(attempts,1);
});

test('ownership readback proves exact legacy epoch, natural returned receipt and drained state',()=>{
 const now=Date.now(),slot=Math.floor((now-120000)/60000);
 const row={owner:'legacy',epoch:1,desired:{owner:'legacy',epoch:1},inFlight:false,startedAt:null,lastSlot:slot,lastReceipt:{slot,at:now-120000,outcome:'returned'}};
 const data={asset_ready_ideas:structuredClone(row),stuck_production:structuredClone(row)};
 assert.equal(verifyLegacyPriorityOwnership(data,now,now-180000),data);
 for(const mutate of [r=>r.inFlight=true,r=>r.owner='agent',r=>r.epoch=2,r=>r.lastSlot++,r=>r.desired.epoch=2,r=>r.lastReceipt.outcome='blocked_before_execution',r=>r.lastReceipt.at=now-180001]){
  const bad=structuredClone(data);mutate(bad.asset_ready_ideas);assert.throws(()=>verifyLegacyPriorityOwnership(bad,now,now-180000));
 }
 assert.throws(()=>verifyLegacyPriorityOwnership({...data,failed:{}},now));
 const bridge=buildBridgeSource('a'.repeat(64),'ownership');
 assert.match(bridge,/env.SCOPED.readOwnership\(\)/);
 assert.doesNotMatch(bridge,/runIdeas|runProduction|readInventory/);
});

test('Ideas denied canary requires exactly one action flag, a fixed private binding and unchanged natural cadence',()=>{
 const b=bindings();for(const x of b.slice(0,5))x.text=x.name==='RECOVERY_SHADOW_ENABLED'?'true':'shadow';
 b.push({name:'RECOVERY_IDEAS_INTERVENTION',type:'plain_text',text:'true'},{name:'STUDIO_RECOVERY_ACTIONS',type:'service',service:'chicagoshining-studio-api',entrypoint:'RecoveryPriorityIntervention'});
 const crons=[{cron:'*/5 * * * *'}];
 assert.doesNotThrow(()=>verifyIdeasCanaryBindings(b,crons,subdomain));
 const dual=[...b,{name:'RECOVERY_PRODUCTION_INTERVENTION',type:'plain_text',text:'true'}];assert.doesNotThrow(()=>verifyProductionCanaryBindings(dual,crons,subdomain));assert.throws(()=>verifyProductionCanaryBindings(b,crons,subdomain));assert.throws(()=>verifyProductionCanaryBindings([...dual,{name:'RECOVERY_FAILED_INTERVENTION',type:'plain_text',text:'true'}],crons,subdomain));
 for(const mutate of [x=>x.push({name:'RECOVERY_PRODUCTION_INTERVENTION',type:'plain_text',text:'true'}),x=>delete x.at(-1).entrypoint,x=>x.at(-2).text='false',x=>x.push({name:'SUPABASE_SERVICE_ROLE_KEY',type:'secret_text'})]){
  const bad=structuredClone(b);mutate(bad);assert.throws(()=>verifyIdeasCanaryBindings(bad,crons,subdomain));
 }
});
test('Ideas denied canary cannot confuse target configuration or stale/accepted action with natural source denial',()=>{
 const now=Date.now(),byProfile=Object.fromEntries(profiles.map(id=>[id,0]));
 const value={schema:1,mutationsEnabled:true,agents:AGENTS.map((agent,i)=>({agent,mode:'shadow',status:'shadow',mutationsEnabled:agent==='asset_ready_ideas',lastHeartbeatAt:now-1000,observedAt:now-2000,rawCount:0,actionableCount:null,byProfile,coverage:['home_exception_membership','home_exception_membership','unpromoted_inventory_only','active_inventory_only'][i],triageByReason:Object.fromEntries((PRIORITY_TRIAGE[agent]||[]).map(k=>[k,0])),intervention:agent==='asset_ready_ideas'?{status:'not_owner',owner:'legacy',epoch:1,startedAt:now-900,finishedAt:now-800}:null}))};
 assert.equal(verifyIdeasDeniedHealth(value,now-3000,now,now-3000),value);
 const active=structuredClone(value);Object.assign(active.agents.find(a=>a.agent==='asset_ready_ideas').intervention,{status:'returned',owner:'agent',epoch:2});
 assert.equal(verifyIdeasActiveHealth(active,now-3000,now,now-3000),active);assert.equal(inspectIdeasRequestHealth(active,now).ideasReceipt.owner,'agent');assert.throws(()=>verifyIdeasActiveHealth(value,now-3000,now,now-3000));
 const dual=structuredClone(active);Object.assign(dual.agents.find(a=>a.agent==='stuck_production'),{mutationsEnabled:true,intervention:{status:'not_owner',owner:'legacy',epoch:1,startedAt:now-800,finishedAt:now-700}});assert.equal(verifyProductionDeniedHealth(dual,now-3000,now,now-3000),dual);
 const badDual=structuredClone(dual);badDual.agents.find(a=>a.agent==='stuck_production').intervention.status='returned';assert.throws(()=>verifyProductionDeniedHealth(badDual,now-3000,now,now-3000));
 const both=structuredClone(dual);Object.assign(both.agents.find(a=>a.agent==='stuck_production').intervention,{status:'returned',owner:'agent',epoch:2});
 assert.equal(verifyProductionActiveHealth(both,now-3000,now,now-3000),both);
 for(const mutate of [r=>r.status='not_owner',r=>r.owner='legacy',r=>r.epoch=1,r=>r.startedAt=now-10000]){const bad=structuredClone(both);mutate(bad.agents.find(a=>a.agent==='stuck_production').intervention);assert.throws(()=>verifyProductionActiveHealth(bad,now-3000,now,now-3000));}
 assert.throws(()=>verifyProductionActiveHealth(dual,now-3000,now,now-3000));
 const noIdeas=structuredClone(dual);noIdeas.agents.find(a=>a.agent==='asset_ready_ideas').intervention.status='not_owner';assert.throws(()=>verifyProductionDeniedHealth(noIdeas,now-3000,now,now-3000));
 for(const mutate of [r=>r.status='returned',r=>r.owner='agent',r=>r.epoch=2,r=>r.startedAt=now-10000]){
  const bad=structuredClone(value);mutate(bad.agents.find(a=>a.agent==='asset_ready_ideas').intervention);assert.throws(()=>verifyIdeasDeniedHealth(bad,now-3000,now,now-3000));
 }
 const bad=structuredClone(value);bad.agents.find(a=>a.agent==='stuck_production').mutationsEnabled=true;assert.throws(()=>verifyIdeasDeniedHealth(bad,now-3000,now,now-3000));
});

test('active Ideas readback needs new source-owned epoch2 actual native evaluation, not busy or stale receipt',()=>{
 const now=Date.now(),slot=Math.floor((now-120000)/60000);
 const mk=(owner,epoch,native)=>({owner,epoch,desired:{owner,epoch},inFlight:false,startedAt:null,lastSlot:slot,lastReceipt:{slot,at:now-120000,owner,epoch,outcome:'returned',native}});
 const value={asset_ready_ideas:mk('agent',2,{status:'returned',examined:2,queued:1,errors:0}),stuck_production:mk('legacy',1,{status:'adapter_returned'})};
 assert.equal(verifyActiveIdeasOwnership(value,now,now-180000,slot-1),value);const busy=structuredClone(value);busy.asset_ready_ideas.lastReceipt.native={status:'busy'};assert.equal(inspectPriorityOwnership(busy).asset_ready_ideas.lastReceipt.native.status,'busy');
 for(const mutate of [r=>r.lastReceipt.native={status:'busy'},r=>r.lastReceipt.owner='legacy',r=>r.lastReceipt.epoch=1,r=>r.inFlight=true,r=>r.lastReceipt.native.queued=3]){
  const bad=structuredClone(value);mutate(bad.asset_ready_ideas);assert.throws(()=>verifyActiveIdeasOwnership(bad,now,now-180000,slot-1));
 }
 assert.throws(()=>verifyActiveIdeasOwnership(value,now,now-180000,slot));
});

test('every supported recovery mode and maximum valid run/attempt has a unique bounded Cloudflare name',()=>{
 const run='999999999999999999',attempt='9999';
 const modes=Object.keys(RECOVERY_PROBE_SUFFIXES);
 assert.equal(modes.length,18);
 assert.equal(recoveryProbeName(run,'inspect-active-runtime',attempt),'studio-recovery-4874-probe-'+run+'-'+attempt+'-peek-active');
 const names=modes.map(mode=>recoveryProbeName(run,mode,attempt));
 assert.equal(new Set(names).size,modes.length);
 for(const name of names){assert.ok(name.startsWith('studio-recovery-4874-probe-'));assert.ok(name.length<=63);}
 assert.equal(recoveryProbeName('50110723280','priority-production-denied','1'),'studio-recovery-4874-probe-50110723280-1-prod-denied');
 assert.notEqual(recoveryProbeName(run,'priority-production-denied','1'),recoveryProbeName(run,'priority-production-denied','2'));
 assert.throws(()=>recoveryProbeName('unsafe/id','preflight'));
 assert.throws(()=>recoveryProbeName(run,'preflight','10000'));
 assert.throws(()=>recoveryProbeName(run,'unknown'));
 assert.throws(()=>recoveryProbeName('1'.repeat(19),'preflight'));
});

test('both active lanes require two scoped native receipts, no failed scan, stale slot, or health-deferred result',()=>{
 const now=Date.now(),slot=Math.floor((now-120000)/60000);
 const mk=native=>({owner:'agent',epoch:2,desired:{owner:'agent',epoch:2},inFlight:false,startedAt:null,lastSlot:slot,lastReceipt:{slot,at:now-120000,owner:'agent',epoch:2,outcome:'returned',native}});
 const v={asset_ready_ideas:mk({status:'returned',examined:2,queued:0,errors:0}),stuck_production:mk({status:'adapter_evaluated',scanned:4,examined:2,attempted:1,confirmedPromoted:0,deferred:1,scopeWithheld:0,healthDeferred:false})};
 assert.equal(verifyBothActiveOwnership(v,now,now-180000,slot-1),v);
 for(const mutate of [x=>x.asset_ready_ideas.lastReceipt.native.errors=1,x=>x.asset_ready_ideas.lastReceipt.native={status:'busy'},x=>x.stuck_production.lastReceipt.native={status:'adapter_returned'},x=>x.stuck_production.lastReceipt.native={status:'scan_unavailable'},x=>x.stuck_production.lastReceipt.native.healthDeferred=true,x=>x.stuck_production.lastReceipt.native.attempted=2,x=>x.stuck_production.lastReceipt.native.confirmedPromoted=2,x=>x.stuck_production.owner='legacy',x=>x.stuck_production.desired.epoch=1,x=>x.stuck_production.inFlight=true]){
  const bad=structuredClone(v);mutate(bad);assert.throws(()=>verifyBothActiveOwnership(bad,now,now-180000,slot-1));
 }
 assert.throws(()=>verifyBothActiveOwnership(v,now,now-180000,slot));
 const source={status:'verified',temporaryBridgeDeleted:true,targetVersion:'source-pin',evidence:v};
 const target={status:'verified',temporaryBridgeDeleted:true,sourceVersion:'source-pin',evidence:{agents:Object.entries(v).map(([agent,r])=>({agent,intervention:{status:'returned',owner:'agent',epoch:2,startedAt:slot*60000,finishedAt:r.lastReceipt.at+1}}))}};
 assert.equal(verifyBothActiveEvidence(target,source).productionSlot,slot);
 for(const mutate of [x=>x.sourceVersion='wrong',x=>x.temporaryBridgeDeleted=false,x=>x.evidence.agents[0].intervention.finishedAt=now-120001,x=>x.evidence.agents[1].intervention.startedAt=(slot-1)*60000]){
  const bad=structuredClone(target);mutate(bad);assert.throws(()=>verifyBothActiveEvidence(bad,source));
 }
});

test('initial private bridge tolerates delayed routing only while exact pin remains true',async()=>{
 let calls=0,pins=0,delays=[],retries=0;
 const result=await readInitialScopedBridge({request:async()=>{calls++;return calls<=8?new Response(calls%2?'error code: 1042':'Not found',{status:calls%2?530:404}):Response.json({ok:true});},verifyPinned:async()=>{pins++;return true;},wait:async d=>delays.push(d),onRetry:()=>retries++});
 assert.deepEqual(result,{ok:true});assert.equal(calls,9);assert.equal(pins,8);assert.equal(retries,8);assert.deepEqual(delays,Array(8).fill(5000));
 for(const [response,pin,pattern] of [[Response.json({error:'scope_mismatch'},{status:503}),true,/shadow_source_http_503|scoped_probe/],[Response.json({error:'scope_mismatch'},{status:404}),true,/shadow_source_http_404|scoped_probe/],[new Response('Not found',{status:404}),false,/shadow_probe_route_or_version_changed/],[new Response('bad JSON',{status:200}),true,/scoped_probe_non_json/]]){
  let requests=0;await assert.rejects(()=>readInitialScopedBridge({request:async()=>{requests++;return response;},verifyPinned:async()=>pin,wait:async()=>assert.fail('must not retry')}),pattern);assert.equal(requests,1);
 }
 let attempts=0;
 await assert.rejects(()=>readInitialScopedBridge({request:async()=>{attempts++;return new Response('Not found',{status:404});},verifyPinned:async()=>true,wait:async()=>{}}),/bridge_routing_unavailable/);
 assert.equal(attempts,12);
});

test('separately activated Production target must expose exactly the fixed transfer protocol, no extra binding',()=>{
 const b=[...bindings(),{name:'RECOVERY_IDEAS_INTERVENTION',type:'plain_text',text:'true'},{name:'RECOVERY_PRODUCTION_INTERVENTION',type:'plain_text',text:'true'},{name:'STUDIO_RECOVERY_ACTIONS',type:'service',service:'chicagoshining-studio-api',entrypoint:'RecoveryPriorityIntervention'}];
 for(const v of b.filter(x=>x.type==='plain_text').slice(0,5))v.text=v.name==='RECOVERY_SHADOW_ENABLED'?'true':'shadow';
 const cron=[{cron:'*/5 * * * *'}];
 assert.doesNotThrow(()=>verifyProductionCanaryBindings(b,cron,subdomain));
 assert.throws(()=>verifyProductionActiveBindings(b,cron,subdomain));
 const protocol={name:'RECOVERY_PRODUCTION_TRANSFER_PROTOCOL',type:'plain_text',text:'production-agent-epoch2-v1'};
 assert.doesNotThrow(()=>verifyProductionActiveBindings([...b,protocol],cron,subdomain));
 assert.throws(()=>verifyProductionCanaryBindings([...b,protocol],cron,subdomain));
 for(const bad of [[{...protocol,text:'true'}],[protocol,protocol],[protocol,{name:'unexpected',type:'plain_text',text:'true'}]])assert.throws(()=>verifyProductionActiveBindings([...b,...bad],cron,subdomain));
});

test('staged Production diagnostic reports stale or degraded health without claiming acceptance',()=>{
 const now=Date.now();
 const h={schema:1,mutationsEnabled:true,agents:AGENTS.map(agent=>({agent,mode:'shadow',status:'degraded',lastHeartbeatAt:now-900000,observedAt:null,rawCount:null,actionableCount:null,mutationsEnabled:['asset_ready_ideas','stuck_production'].includes(agent),intervention:null}))};
 const ideas=h.agents.find(a=>a.agent==='asset_ready_ideas'),production=h.agents.find(a=>a.agent==='stuck_production');
 ideas.intervention={status:'returned',owner:'agent',epoch:2,startedAt:now-900000,finishedAt:now-899000,extra:'not part of report'};
 production.intervention={status:'not_owner',owner:'legacy',epoch:1,startedAt:now-899000,finishedAt:now-898000};
 const d=inspectStagedProductionRequestHealth(h,now);
 assert.equal(d.agents.length,4);assert.equal(d.agents[0].status,'degraded');
 assert.equal(d.productionReceipt.owner,'legacy');assert.equal(d.ideasReceipt.owner,'agent');
 assert.equal(Object.hasOwn(d.ideasReceipt,'extra'),false);
 const noProduction=structuredClone(h);noProduction.agents.find(a=>a.agent==='stuck_production').mutationsEnabled=false;
 assert.throws(()=>inspectStagedProductionRequestHealth(noProduction,now));
 const extra=structuredClone(h);extra.agents.find(a=>a.agent==='failed').mutationsEnabled=true;
 assert.throws(()=>inspectStagedProductionRequestHealth(extra,now));
 const falseFresh=structuredClone(h);falseFresh.agents[0].lastHeartbeatAt=now+1;
 assert.throws(()=>inspectStagedProductionRequestHealth(falseFresh,now));
 const missing=structuredClone(h);missing.agents.find(a=>a.agent==='asset_ready_ideas').intervention=null;
 assert.equal(inspectStagedProductionRequestHealth(missing,now).ideasReceipt,null);
 assert.throws(()=>inspectIdeasRequestHealth(h,now));
 assert.equal(recoveryProbeName('50223508872','inspect-staged-production','1'),'studio-recovery-4874-probe-50223508872-1-peek-prod');
});


test("active runtime readback preserves four actual heartbeats and does not infer completions",async()=>{
 const {inspectActiveRuntimeHealth,verifyAllActiveInspectionBindings}=await import("./recovery-shadow-canary-4874.mjs");
 const now=Date.now(),modes={past_due:"action",failed:"action",asset_ready_ideas:"shadow",stuck_production:"shadow"};
 const profiles=["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recpNlNn6U6eq0M9r","recgtK8Z7eNADNtVy"];
 const v={schema:1,mutationsEnabled:true,agents:AGENTS.map((agent,i)=>({agent,mode:modes[agent],status:"shadow",mutationsEnabled:true,actionableCount:null,lastHeartbeatAt:now-1000,observedAt:now-2000,
 rawCount:4,coverage:["home_exception_membership","home_exception_membership","unpromoted_inventory_only","active_inventory_only"][i],
 byProfile:Object.fromEntries(profiles.map(id=>[id,1])),intervention:{status:"returned",owner:"agent",epoch:2,startedAt:now-900,finishedAt:now-800,secret:"private"}}))};
 const rows=inspectActiveRuntimeHealth(v,now);
 assert.equal(rows.length,4);assert.equal(rows[0].rawCount,4);assert.equal(rows[0].heartbeatFresh,true);
 assert.equal(rows[0].intervention.currentHeartbeatBound,true);assert.equal(rows[0].downstreamCompletionVerified,false);assert.ok(!JSON.stringify(rows).includes("private"));
 v.agents[0].lastHeartbeatAt=now-900000;v.agents[0].status="degraded";
 assert.equal(inspectActiveRuntimeHealth(v,now)[0].rawCount,null);
 v.agents[0].mutationsEnabled=false;assert.throws(()=>inspectActiveRuntimeHealth(v,now));
 const values={RECOVERY_SHADOW_ENABLED:"true",RECOVERY_PAST_DUE_MODE:"action",RECOVERY_FAILED_MODE:"action",RECOVERY_IDEAS_MODE:"shadow",RECOVERY_PRODUCTION_MODE:"shadow",
  RECOVERY_IDEAS_INTERVENTION:"true",RECOVERY_PRODUCTION_INTERVENTION:"true",RECOVERY_PRODUCTION_TRANSFER_PROTOCOL:"production-agent-epoch2-v1",
  RECOVERY_PAST_DUE_INTERVENTION:"true",RECOVERY_PAST_DUE_TRANSFER_PROTOCOL:"past-due-readiness-agent-epoch2-v1",RECOVERY_FAILED_INTERVENTION:"true",RECOVERY_FAILED_TRANSFER_PROTOCOL:"failed-photo-route-agent-epoch2-v1"};
 const bindings=[...Object.entries(values).map(([name,text])=>({name,type:"plain_text",text})),
  {type:"service",name:"STUDIO_RECOVERY_SOURCE",service:"chicagoshining-studio-api",entrypoint:"RecoveryShadowSource"},
  {type:"service",name:"STUDIO_RECOVERY_ACTIONS",service:"chicagoshining-studio-api",entrypoint:"RecoveryPriorityIntervention"},
  {type:"durable_object_namespace",name:"RECOVERY_SHADOW_STATE"}];
 const cron=[{cron:"*/5 * * * *"}],subdomain={enabled:false,previews_enabled:false};
 assert.doesNotThrow(()=>verifyAllActiveInspectionBindings(bindings,cron,subdomain));
 assert.throws(()=>verifyAllActiveInspectionBindings(bindings.filter(b=>b.name!=="RECOVERY_FAILED_TRANSFER_PROTOCOL"),cron,subdomain));
 assert.throws(()=>verifyAllActiveInspectionBindings(bindings,cron,{...subdomain,enabled:true}));
});
