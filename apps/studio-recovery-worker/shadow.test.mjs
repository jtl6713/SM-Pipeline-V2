import './prevention.test.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {projectRecoveryShadowInventory,RECOVERY_METRICS,readScopeVerifiedRecoveryInventory,recoveryInventoryFailureReason} from '../studio-api/recovery-shadow-inventory.mjs';
import {AGENTS,agentModes,validateInventory,summarizeAgent,slotFor} from './shadow.mjs';
import worker,{RecoveryShadowState} from './worker.mjs';
import fs from 'node:fs';
import {invokePriorityIntervention} from './recovery-priority-target.mjs';
import {PRODUCTION_TRANSFER_PROTOCOL} from '../studio-api/recovery-priority-production-contract.mjs';

const rid=n=>'rec'+String(n).padStart(14,'0');
const profiles=[1,2,3,4].map(rid);
const generation=at=>at+'-00000000-0000-4000-8000-000000000001';
function example(at=Date.now()) {
  const records={},members={},points=[];
  for(const [i,[agent,spec]] of Object.entries(RECOVERY_METRICS).entries()) {
    const id=rid(20+i); records[id]={id,entity:spec.entity,profileId:profiles[i]};
    members[spec.metric]=[id];points.push({count:1,drilldown:{metricId:spec.metric}});
  }
  const head={schema:1,scope:profiles.join(','),base:generation(at),observedAt:at,aggregate:{panels:[{points}]},homePastDueCount:1};
  const index={schema:1,scope:head.scope,base:head.base,observedAt:at,profiles:profiles.map(id=>({id})),records,members};
  return {head,index};
}
function snapshot(at=Date.now()) {const {head,index}=example(at);return projectRecoveryShadowInventory(head,index,profiles,at);}
const shadowEnv={RECOVERY_SHADOW_ENABLED:'true',RECOVERY_PAST_DUE_MODE:'shadow',RECOVERY_FAILED_MODE:'shadow',RECOVERY_IDEAS_MODE:'shadow',RECOVERY_PRODUCTION_MODE:'shadow'};

test('reuse exact Home metric membership for all four scopes; ideas and production are explicitly unqualified',()=>{
 const s=snapshot();assert.deepEqual(Object.keys(s.buckets),AGENTS);assert.equal(s.buckets.past_due.rawCount,1);
 assert.equal(s.buckets.asset_ready_ideas.coverage,'unpromoted_inventory_only');
 assert.equal(s.buckets.stuck_production.coverage,'active_inventory_only');
 assert.equal(s.buckets.asset_ready_ideas.unit,'idea');
 assert.equal(s.buckets.failed.unit,'output');
 assert.equal(validateInventory(s,Date.now()),s);
});
test('reject mismatched counts, missing IDs, cross-profile records, stale and mixed generations',()=>{
 for(const damage of [x=>x.head.homePastDueCount++,x=>x.head.aggregate.panels[0].points[0].count++,x=>delete x.index.records[rid(20)],x=>x.index.records[rid(20)].profileId=rid(9),x=>x.index.base='different',x=>x.index.members['attention.failed'].push(rid(21))]) {
  const x=example();damage(x);assert.throws(()=>projectRecoveryShadowInventory(x.head,x.index,profiles));
 }
 const x=example(Date.now()-600000);assert.throws(()=>projectRecoveryShadowInventory(x.head,x.index,profiles));
 const y=example();assert.throws(()=>projectRecoveryShadowInventory(y.head,y.index,profiles.slice(0,3)));
});
test('true zero from a complete pinned generation is distinct from missing data',()=>{
 const {head,index}=example();head.aggregate.panels[0].points[0].count=0;head.homePastDueCount=0;
 index.members['attention.past_due']=[];
 assert.equal(projectRecoveryShadowInventory(head,index,profiles).buckets.past_due.rawCount,0);
 delete index.members['attention.past_due'];assert.throws(()=>projectRecoveryShadowInventory(head,index,profiles));
});
test('modes are independent and unknown modes pause and action still requires separate authorization',()=>{
 assert.deepEqual(Object.values(agentModes({})),Array(4).fill('paused'));
 assert.equal(agentModes({...shadowEnv,RECOVERY_FAILED_MODE:'unknown'}).failed,'paused');
 assert.equal(agentModes({...shadowEnv,RECOVERY_FAILED_MODE:'action'}).failed,'action');
 assert.equal(agentModes({...shadowEnv,RECOVERY_FAILED_MODE:'action'}).past_due,'shadow');
 assert.deepEqual(Object.values(agentModes({...shadowEnv,RECOVERY_SHADOW_ENABLED:'false'})),Array(4).fill('paused'));
});
test('departure is not counted as recovery; repeat generation is not a new observation',()=>{
 const t=Date.now()-1000,s=snapshot(t),first=summarizeAgent('past_due',s,null,t);
 const t2=t+1000,next=snapshot(t2);next.buckets.past_due={...next.buckets.past_due,rows:[],rawCount:0};
 const second=summarizeAgent('past_due',next,first,t2);
 assert.equal(second.departuresObserved,1);assert.equal(second.verifiedRecoveries,null);assert.equal(second.actionableCount,null);
 assert.equal(summarizeAgent('past_due',next,second,t2).departuresObserved,null);
});
test('overlapping explicit failure is visible, but no agent acquires mutation ownership',()=>{
 const s=snapshot();s.buckets.stuck_production.rows=s.buckets.failed.rows;
 const state=summarizeAgent('stuck_production',s,null,Date.now());
 assert.equal(state.failedOverlap,1);assert.equal(state.mutationOwner,'legacy');assert.equal(state.mutationsEnabled,false);
});
test('stale and future events cannot be admitted',()=>{
 const now=Date.now();assert.equal(slotFor(now+1,now),null);assert.equal(slotFor(now-300000,now),null);assert.equal(slotFor(now,now),Math.floor(now/300000));
});

function storageMock() {
 const data=new Map();let tail=Promise.resolve();
 const storage={get:async key=>Array.isArray(key)?new Map(key.filter(k=>data.has(k)).map(k=>[k,data.get(k)])):data.get(key),put:async(k,v)=>{data.set(k,structuredClone(v));}};
 storage.transaction=fn=>{const task=tail.then(()=>fn(storage));tail=task.catch(()=>{});return task;};return storage;
}
const tick=t=>new Request('https://internal/tick',{method:'POST',body:JSON.stringify({scheduledTime:t})});
test('duplicate tick is durably fenced across coordinator instances; observations survive restart',async()=>{
 const storage=storageMock(),t=Date.now();let calls=0,release;const wait=new Promise(r=>release=r);
 const env={...shadowEnv,STUDIO_RECOVERY_SOURCE:{readInventory:async()=>{calls++;await wait;return snapshot();}}};
 const a=new RecoveryShadowState({storage},env),b=new RecoveryShadowState({storage},env);
 const pending=a.fetch(tick(t));await new Promise(r=>setImmediate(r));
 assert.equal((await (await b.fetch(tick(t))).json()).status,'duplicate_or_busy');release();
 assert.equal((await (await pending).json()).status,'observed');assert.equal(calls,1);
 const health=await (await b.fetch(new Request('https://internal/health'))).json();
 assert.equal(health.agents.length,4);assert.ok(health.agents.every(a=>a.status==='shadow'&&a.rawCount===1));
});
test('unavailable source is degraded/unknown, never a synthetic zero; paused agent still paused',async()=>{
 const storage=storageMock(),env={...shadowEnv,RECOVERY_FAILED_MODE:'paused',STUDIO_RECOVERY_SOURCE:{readInventory:async()=>{throw Error('offline');}}};
 const state=new RecoveryShadowState({storage},env);assert.equal((await (await state.fetch(tick(Date.now()))).json()).status,'source_unavailable');
 const h=await (await state.fetch(new Request('https://internal/health'))).json();
 assert.equal(h.agents.find(a=>a.agent==='failed').status,'paused');assert.equal(h.agents.find(a=>a.agent==='past_due').rawCount,null);
 assert.equal(h.agents.find(a=>a.agent==='past_due').status,'degraded');
});
test('public request is unavailable and default release cannot schedule anything or grant mutation credentials',async()=>{
 assert.equal(worker.fetch().status,404);
 const config=JSON.parse(fs.readFileSync(new URL('./wrangler.jsonc',import.meta.url),'utf8'));
 assert.deepEqual(config.triggers.crons,[]);assert.equal(config.workers_dev,false);assert.equal(config.preview_urls,false);
 assert.ok(Object.values(agentModes(config.vars)).every(mode=>mode==='paused'));
 assert.deepEqual(config.services.map(s=>s.entrypoint),['RecoveryShadowSource']);
 assert.equal(config.r2_buckets,undefined);assert.equal(config.vars.SUPABASE_SERVICE_ROLE_KEY,undefined);
 let calls=0;await worker.scheduled({cron:'*/5 * * * *'},{...config.vars,RECOVERY_SHADOW_STATE:{get:()=>calls++}},{waitUntil:()=>{}});assert.equal(calls,0);
});

test('priority triage preserves raw membership, separates incomplete evidence and Failed precedence',()=>{
 const {head,index}=example();const iid=rid(22),oid=rid(23);
 index.priorityIdeas={[iid]:'native_selection_candidate'};
 index.records[oid].mode='automatic';index.records[oid].productionDiagnostic={state:'submitted',owner:'system'};
 const s=projectRecoveryShadowInventory(head,index,profiles);
 assert.equal(validateInventory(s,Date.now()),s);
 const ideas=summarizeAgent('asset_ready_ideas',s,null,Date.now());
 const prod=summarizeAgent('stuck_production',s,null,Date.now());
 assert.equal(ideas.triageByReason.native_selection_candidate,1);
 assert.equal(prod.triageByReason.renderer_job_recorded,1);
 assert.equal(ideas.actionableCount,null);assert.equal(prod.actionableCount,null);
 assert.equal(ideas.rawCount,1);assert.equal(prod.rawCount,1);
 s.buckets.stuck_production.rows=s.buckets.failed.rows;
 assert.equal(summarizeAgent('stuck_production',s,null,Date.now()).triageByReason.failed_precedence,1);
 s.buckets.asset_ready_ideas.rows[0].triage='asset_ready_confirmed';
 assert.throws(()=>validateInventory(s,Date.now()));
 const old=snapshot();
 assert.equal(summarizeAgent('asset_ready_ideas',old,null,Date.now()).triageByReason.unobserved,1);
});

test('separate submitted family commitment receipt is never added to physical Home output count',()=>{
 const t=Date.now(),s=snapshot(t);
 s.familyInventory={coverage:'submitted_unpromoted_pressure_inventory',complete:true,observedAt:t,rows:[{requestId:'00000000-0000-4000-8000-000000000001',profileId:profiles[0],reservedDestinations:3,verifiedPlan:true}]};
 const a=validateInventory(s,t);const state=summarizeAgent('stuck_production',a,null,t);
 assert.equal(state.rawCount,1);assert.equal(state.familySummary.reservedDestinations,3);
 assert.equal(state.familySummary.familyCount,1);assert.equal(state.actionableCount,null);
 assert.equal(summarizeAgent('asset_ready_ideas',a,null,t).familySummary,null);
 s.familyInventory.rows[0].profileId=rid(999);
 assert.equal(validateInventory(s,t).familyInventory,null);
});

test('existing Ideas catalog qualification evidence remains partial, revision-scoped, deduplicated at idea level',()=>{
 const t=Date.now(),s=snapshot(t),ideaId=rid(22),revision=new Date(t-1000).toISOString();
 s.ideaQualifications={coverage:'observed_existing_route_qualification_partial',observedRoutes:['native','narrated'],rows:[{ideaId,profileId:profiles[2],revision,observedAt:t,route:'native',outcome:'catalog_route_qualified'},{ideaId,profileId:profiles[2],revision,observedAt:t,route:'narrated',outcome:'catalog_route_qualified'}]};
 const state=summarizeAgent('asset_ready_ideas',validateInventory(s,t),null,t);
 assert.equal(state.rawCount,1);assert.equal(state.qualificationSummary.routeObservationCount,2);assert.equal(state.qualificationSummary.matchedIdeaCount,1);assert.equal(state.qualificationSummary.catalogRouteQualifiedIdeas,1);assert.equal(state.actionableCount,null);
 s.ideaQualifications.rows[0].profileId=rid(999);
 assert.equal(validateInventory(s,t).ideaQualifications,null);
});


test('Past Due receives existing structural 60 minute risks without changing any Home bucket or action owner',()=>{
 const t=Date.now(),s=snapshot(t),id=s.buckets.failed.rows[0].id,profileId=s.buckets.failed.rows[0].profileId;
 s.predueObservation={coverage:'existing_structural_predue_receipt_60m',observedAt:t,rows:[{id,profileId,dueAt:t+60*60000,reasons:['missing_studio_clock']}]};
 const x=validateInventory(s,t),p=summarizeAgent('past_due',x,null,t);
 assert.equal(p.rawCount,1);assert.equal(p.predueSummary.scanned,1);assert.equal(p.predueSummary.atRisk,1);
 assert.equal(p.predueSummary.failedOverlap,1);assert.equal(p.verifiedRecoveries,null);assert.equal(p.actionableCount,null);assert.equal(p.mutationsEnabled,false);
 assert.equal(summarizeAgent('failed',x,null,t).predueSummary,null);
 s.predueObservation.rows[0].profileId=rid(999);
 assert.equal(validateInventory(s,t).predueObservation,null);
});

test('priority intervention requests are independent, disabled by default, source decides ownership, duplicate tick is fenced',async()=>{
 const storage=storageMock();let ideas=0,production=0;const now=Date.now();
 const binding={runIdeas:async t=>{assert.equal(t,now);ideas++;return {status:'not_owner',owner:'legacy',epoch:1};},runProduction:async()=>{production++;return {status:'returned',owner:'agent',epoch:2};}};
 const env={...shadowEnv,STUDIO_RECOVERY_SOURCE:{readInventory:async()=>snapshot()},STUDIO_RECOVERY_ACTIONS:binding,RECOVERY_IDEAS_INTERVENTION:'true'};
 const state=new RecoveryShadowState({storage},env);
 const result=await(await state.fetch(tick(now))).json();assert.equal(result.status,'observed');assert.equal(result.interventions.asset_ready_ideas.status,'not_owner');assert.equal(ideas,1);assert.equal(production,0);
 assert.equal((await(await state.fetch(tick(now))).json()).status,'duplicate_or_busy');
 const health=await(await state.fetch(new Request('https://internal/health'))).json();
 assert.equal(health.mutationsEnabled,true);assert.equal(health.agents.find(a=>a.agent==='asset_ready_ideas').intervention.owner,'legacy');
 assert.equal(health.agents.find(a=>a.agent==='stuck_production').mutationsEnabled,false);
});
test('priority action is never requested if observations are unavailable or flags absent',async()=>{
 let calls=0;const binding={runIdeas:async()=>{calls++;return {status:'returned'};}};
 for(const env of [{...shadowEnv,STUDIO_RECOVERY_SOURCE:{readInventory:async()=>snapshot()},STUDIO_RECOVERY_ACTIONS:binding},
 {...shadowEnv,RECOVERY_IDEAS_INTERVENTION:'true',STUDIO_RECOVERY_SOURCE:{readInventory:async()=>{throw Error('offline');}},STUDIO_RECOVERY_ACTIONS:binding}]){
  const state=new RecoveryShadowState({storage:storageMock()},env);await state.fetch(tick(Date.now()));
 }
 assert.equal(calls,0);
});

test('Production transfer protocol is absent from existing canary; only exact separately configured target sends fixed protocol',async()=>{
 const scheduled=Date.now(),calls=[];
 const env={...shadowEnv,RECOVERY_IDEAS_INTERVENTION:'true',RECOVERY_PRODUCTION_INTERVENTION:'true',STUDIO_RECOVERY_ACTIONS:{
  runIdeas:async(...a)=>{calls.push(['ideas',...a]);return {status:'returned'};},
  runProduction:async(...a)=>{calls.push(['production',...a]);return {status:'not_owner',owner:'legacy',epoch:1};}
 }};
 for(const value of [undefined,'true','wrong',PRODUCTION_TRANSFER_PROTOCOL]){
  await invokePriorityIntervention({...env,RECOVERY_PRODUCTION_TRANSFER_PROTOCOL:value},'stuck_production',scheduled);
 }
 await invokePriorityIntervention({...env,RECOVERY_PRODUCTION_TRANSFER_PROTOCOL:PRODUCTION_TRANSFER_PROTOCOL},'asset_ready_ideas',scheduled);
 assert.deepEqual(calls,[['production',scheduled],['production',scheduled],['production',scheduled],['production',scheduled,PRODUCTION_TRANSFER_PROTOCOL],['ideas',scheduled]]);
});

test('receipt-first source spends zero canonical queries on missing/stale inventory or open circuit',async()=>{
 const t=Date.now();let scopeReads=0;
 const readProfiles=async()=>{scopeReads++;return profiles.map(id=>({id}));};
 for(const [readInventory,circuitOpen,reason] of [
  [async()=>{throw Error('recovery_home_snapshot_unavailable');},()=>false,'recovery_home_snapshot_unavailable'],
  [async()=>({observedAt:t-600000}),()=>false,'recovery_home_snapshot_stale'],
  [async()=>{throw Error('recovery_home_index_unavailable');},()=>false,'recovery_home_index_unavailable'],
  [async()=>snapshot(t),()=>true,'recovery_scope_circuit_open']
 ]){
  await assert.rejects(readScopeVerifiedRecoveryInventory(profiles,{readInventory,readProfiles,circuitOpen,now:()=>t}),{message:reason});
 }
 assert.equal(scopeReads,0);
});
test('fresh receipt requires exactly one current canonical verification before returning any inventory',async()=>{
 const t=Date.now(),s=snapshot(t);let reads=0,scopeReads=0,clock=t;
 const readInventory=async p=>{reads++;assert.deepEqual(p,profiles.map(id=>({id})));return s;};
 const readProfiles=async()=>{scopeReads++;return profiles.map(id=>({id})).reverse();};
 const args={readInventory,readProfiles,now:()=>clock};
 assert.equal(await readScopeVerifiedRecoveryInventory(profiles,args),s);
 assert.equal(reads,1);assert.equal(scopeReads,1);
 await assert.rejects(readScopeVerifiedRecoveryInventory(profiles,{...args,readProfiles:async()=>[...profiles.map(id=>({id})),{id:rid(99)}]}),/scope_unverified/);
 await assert.rejects(readScopeVerifiedRecoveryInventory(profiles,{...args,readProfiles:async()=>null}),/live_scope_unavailable/);
 await assert.rejects(readScopeVerifiedRecoveryInventory(profiles,{...args,readProfiles:async()=>{throw Error('secret provider response');}}),/live_scope_unavailable/);
 await assert.rejects(readScopeVerifiedRecoveryInventory(profiles,{...args,readProfiles:async()=>{clock=t+600000;return profiles.map(id=>({id}));}}),/snapshot_stale/);
});
test('source failure telemetry is restricted to fixed non-sensitive reasons',()=>{
 assert.equal(recoveryInventoryFailureReason(Error('recovery_scope_circuit_open')),'recovery_scope_circuit_open');
 assert.equal(recoveryInventoryFailureReason(Error('recovery_incomplete_metric_past_due')),'recovery_incomplete_metric_past_due');
 assert.equal(recoveryInventoryFailureReason(Error('credential=private')),'recovery_inventory_unavailable');
 assert.equal(recoveryInventoryFailureReason(null),'recovery_inventory_unavailable');
});


test('identical full observation suppresses canonical scope read; changed auxiliary receipt never does', async()=>{
 const t=Date.now();let calls=0;let current=snapshot(t);
 const opts={readInventory:async()=>current,readProfiles:async()=>{calls++;return profiles.map(id=>({id}));},now:()=>t};
 const first=await readScopeVerifiedRecoveryInventory(profiles,{...opts,previousFingerprint:null});
 assert.match(first.sourceFingerprint,/^[a-f0-9]{64}$/);assert.equal(calls,1);
 assert.deepEqual(await readScopeVerifiedRecoveryInventory(profiles,{...opts,previousFingerprint:first.sourceFingerprint}),
   {unchanged:true,fingerprint:first.sourceFingerprint});
 assert.equal(calls,1);
 current={...current,predueObservation:{observedAt:t}};
 const second=await readScopeVerifiedRecoveryInventory(profiles,{...opts,previousFingerprint:first.sourceFingerprint});
 assert.notEqual(second.sourceFingerprint,first.sourceFingerprint);assert.equal(calls,2);
 await assert.rejects(readScopeVerifiedRecoveryInventory(profiles,{...opts,previousFingerprint:second.sourceFingerprint,circuitOpen:()=>true}),/circuit_open/);
 assert.equal(calls,2);
});

test('unchanged observation preserves previous heartbeat and does not invoke interventions',async()=>{
 const t=Date.now(),storage=storageMock(),fingerprint='a'.repeat(64),modeKey=AGENTS.join(',');
 await storage.put('shadow:slot',{slot:Math.floor(t/300000)-1,state:'complete',fingerprint,modeKey,verifiedAt:t-1000});
 const old={status:'shadow',heartbeatAt:t-1000,rawCount:2};
 await storage.put('shadow:agent:past_due',old);
 let calls=0;const state=new RecoveryShadowState({storage},{...shadowEnv,STUDIO_RECOVERY_SOURCE:{
    readInventory:async opts=>{calls++;assert.equal(opts.previousFingerprint,fingerprint);return {unchanged:true,fingerprint};}
 }});
 assert.equal((await (await state.fetch(tick(t))).json()).status,'unchanged_no_new_observation');
 assert.equal(calls,1);assert.deepEqual(await storage.get('shadow:agent:past_due'),old);
});

test('active intervention always requests full current scope verification even with matching fingerprint',async()=>{
 const t=Date.now(),storage=storageMock(),fingerprint='a'.repeat(64);
 await storage.put('shadow:slot',{slot:Math.floor(t/300000)-1,state:'complete',fingerprint,modeKey:AGENTS.join(','),verifiedAt:t-1000});
 let called=0,actions=0;
 const state=new RecoveryShadowState({storage},{...shadowEnv,RECOVERY_IDEAS_INTERVENTION:'true',
   STUDIO_RECOVERY_SOURCE:{readInventory:async(...args)=>{assert.equal(args.length,0);called++;return snapshot(t);}},
   STUDIO_RECOVERY_ACTIONS:{runIdeas:async()=>{actions++;return {status:'returned'};}}});
 assert.equal((await (await state.fetch(tick(t))).json()).status,'observed');
 assert.equal(called,1);assert.equal(actions,1);
});

test("natural scheduled target forwards actual persisted coordinator health only after tick; reporting failure cannot alter ownership",async()=>{
 const h={schema:1,agents:AGENTS.map(agent=>({agent,mode:"action",status:"shadow",lastHeartbeatAt:Date.now()-10,observedAt:Date.now()-20}))};
 const persisted={...h,agents:h.agents.map(a=>({...a,rawCount:1,intervention:{private:"not forwarded"}}))};
 let calls=[],pending;
 const stub={async fetch(url){calls.push(new URL(url).pathname);return Response.json(url.endsWith("/tick")?{status:"observed"}:persisted);}};
 const env={RECOVERY_SHADOW_ENABLED:"true",RECOVERY_SHADOW_IDEAS_MODE:"action",RECOVERY_SHADOW_STATE:{idFromName:x=>x,get:()=>stub},
  STUDIO_RECOVERY_SOURCE:{async recordHeartbeat(value,at){calls.push("record");assert.deepEqual(value,h);assert.ok(at>=h.agents[0].lastHeartbeatAt);throw Error("test telemetry failure");}}};
 // Use the exact mode flag names defined by the target's actual config.
 Object.assign(env,JSON.parse(fs.readFileSync(new URL("./wrangler.priority-all-active.jsonc",import.meta.url),"utf8")).vars);
 await worker.scheduled({cron:"*/5 * * * *",scheduledTime:Date.now()},env,{waitUntil:p=>{pending=p;}});
 assert.ok(pending);await pending;assert.deepEqual(calls,["/tick","/health","record"]);
});
