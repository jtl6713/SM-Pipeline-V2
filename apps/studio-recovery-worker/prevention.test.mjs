import test from 'node:test';
import assert from 'node:assert/strict';
import {agentModes} from './shadow.mjs';
import {requestedInterventions} from './recovery-priority-target.mjs';
import {preventionPlan,repairPreDue} from '../studio-api/recovery-prevention.mjs';
import {runPriorityAdmission,PRIORITY_OWNERS} from '../studio-api/recovery-priority-admission.mjs';
const now=1800000000000, id='rec00000000000001', reasons=['ready_to_schedule_unarmed'];
const risk={id,dueAt:now+1800000,reasons};
const fixture=()=>({observedAt:now,predueObservation:{observedAt:now,rows:[risk]},
 buckets:{failed:{rows:[]},past_due:{rows:[]},asset_ready_ideas:{rows:[]},stuck_production:{rows:[]}}});
const receipt=()=>({checked_at:new Date(now).toISOString(),status:'structural_scan_only',
 publication_authorized:false,output_writes:0,provider_writes:0,scanned:1,
 items:[{id,platform:'Facebook',due:new Date(risk.dueAt).toISOString(),window:'2h',reasons}]});
const opts=()=>({now:()=>now,healthy:()=>true,admit:fn=>fn(),readSnapshot:fixture,readReadiness:receipt,
 repair:()=>assert.fail('unexpected write')});
test('action supports independent stop and never enables Failed without an adapter',()=>{
 const env={RECOVERY_SHADOW_ENABLED:'true',RECOVERY_PAST_DUE_MODE:'action',RECOVERY_FAILED_MODE:'action'};
 assert.equal(agentModes(env).past_due,'action');
 assert.equal(requestedInterventions(env).past_due,false);
 env.RECOVERY_PAST_DUE_INTERVENTION='true';
 assert.equal(requestedInterventions(env).past_due,true);
 assert.ok(!requestedInterventions(env).failed);
 env.RECOVERY_PAST_DUE_MODE='shadow';
 assert.equal(requestedInterventions(env).past_due,false);
 env.RECOVERY_SHADOW_ENABLED='false';
 assert.equal(agentModes(env).failed,'paused');
});
test('idle, stale, crossed and Failed overlap never load readiness',async()=>{
 for(const change of [s=>s.predueObservation=null,s=>s.predueObservation.observedAt-=600000,
   s=>s.buckets.failed.rows.push({id}),s=>s.buckets.past_due.rows.push({id}),s=>s.predueObservation.rows=[]]){
   const s=fixture();change(s);
   assert.equal((await repairPreDue({...opts(),readSnapshot:()=>s,readReadiness:()=>assert.fail()})).status,'idle');
 }
});
test('proposals exclude failed, manual and existing handoffs',()=>{
 const s=fixture();
 s.buckets.failed.rows=[{id}];
 s.buckets.stuck_production.rows=[{id,triage:'recorded_blocker'},{id:'b',triage:'manual_owner'}];
 s.buckets.asset_ready_ideas.rows=[{id,triage:'native_selection_candidate'}];
 s.ideaQualifications={rows:['existing_request','catalog_route_qualified'].map(outcome=>({ideaId:id,observedAt:now,outcome}))};
 const p=preventionPlan(s,now);
 assert.equal(p.stuck_production.verifyLease,0);
 assert.equal(p.asset_ready_ideas.verifyHandoff,0);
 assert.equal(p.failed.verifySignature,1);
});
test('canary denies changed evidence, disabled health and other providers',async()=>{
 for(const change of [r=>r.items[0].platform='TikTok',r=>r.publication_authorized=true,
  r=>r.items[0].reasons=['wrong_fb_video_stage'],r=>r.checked_at=null]){
  const r=receipt();change(r);await repairPreDue({...opts(),readReadiness:()=>r});
 }
 await repairPreDue({...opts(),healthy:()=>false,admit:()=>assert.fail()});
});
test('legacy policy never initializes agent, even on an eligible case',async()=>{
 assert.equal(PRIORITY_OWNERS.past_due.owner,'legacy');
 const bucket={get:async()=>null,put:()=>assert.fail()};
 const r=await repairPreDue({...opts(),admit:fn=>runPriorityAdmission(bucket,'past_due','agent',now,fn,{now:()=>now})});
 assert.equal(r.status,'ownership_uninitialized');
});
test('exact committed readiness receipt only, never delivery',async()=>{
 const repair=r=>{
   assert.deepEqual(r.items.map(i=>i.id),[id]);
   return {status:'repaired',provider_calls:0,output_writes:1,repaired:[{output_record_id:id}]};
 };
 assert.deepEqual(await repairPreDue({...opts(),repair}),{status:'readiness_repaired',id});
 await assert.rejects(repairPreDue({...opts(),repair:r=>({...repair(r),provider_calls:1})}),/unconfirmed/);
 assert.equal((await repairPreDue({...opts(),repair:()=>({output_writes:0,provider_calls:0})})).status,'no_verified_repair');
});

import {RecoveryShadowState} from './worker.mjs';
test('scheduled coordinator stays awake at zero and suppresses duplicate slots',async()=>{
 const time=Date.now(),profiles=[1,2,3,4].map(n=>'rec'+String(n).padStart(14,'0'));
 const bucket=coverage=>({unit:'output',coverage,rawCount:0,rows:[]});
 const snapshot={schema:1,source:'supabase_home_cache',observedAt:time,profiles,
   generation:time+'-00000000-0000-0000-0000-000000000000',
   buckets:{past_due:bucket('home_exception_membership'),failed:bucket('home_exception_membership'),
    asset_ready_ideas:{...bucket('unpromoted_inventory_only'),unit:'idea'},stuck_production:bucket('active_inventory_only')}};
 const map=new Map(),storage={transaction:fn=>fn(storage),get:key=>Array.isArray(key)?map:map.get(key),put:(k,v)=>map.set(k,v)};
 let reads=0,calls=0;
 const env={RECOVERY_SHADOW_ENABLED:'true',RECOVERY_PAST_DUE_MODE:'action',RECOVERY_PAST_DUE_INTERVENTION:'true',
   STUDIO_RECOVERY_SOURCE:{readInventory:()=>{reads++;return snapshot;}},
   STUDIO_RECOVERY_ACTIONS:{runPreDue:()=>{calls++;return {status:'not_owner'};}}};
 const state=new RecoveryShadowState({storage},env);
 const tick=async()=> (await state.fetch(new Request('https://internal/tick',{method:'POST',body:JSON.stringify({scheduledTime:time})}))).json();
 assert.equal((await tick()).status,'observed');
 assert.equal((await tick()).status,'duplicate_or_busy');
 assert.equal(reads,1);
 assert.equal(calls,0);
 const health=await (await state.fetch(new Request('https://internal/health'))).json();
 assert.equal(health.agents[0].proposedChecks.checkReadiness,0);
 assert.equal(health.agents[0].mode,'action');
 snapshot.predueObservation={coverage:'existing_structural_predue_receipt_60m',observedAt:time,
   rows:[{...risk,profileId:profiles[0],dueAt:time+1200000}]};
 map.clear();
 const fresh=new RecoveryShadowState({storage},env);
 const response=await fresh.fetch(new Request('https://internal/tick',{method:'POST',body:JSON.stringify({scheduledTime:time})}));
 assert.equal((await response.json()).interventions.past_due.status,'not_owner');
 assert.equal(calls,1);
});
