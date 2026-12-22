import test from 'node:test';
import assert from 'node:assert/strict';
import {agentModes} from './shadow.mjs';
import {requestedInterventions,invokePriorityIntervention} from './recovery-priority-target.mjs';
import {preventionPlan,repairPreDue,runPreDueNativeRepair,preDueFacebookReadinessEntrySafe,PAST_DUE_TRANSFER_PROTOCOL,pastDueTransferProtocolAllowed,unarmedPastDueDenial} from '../studio-api/recovery-prevention.mjs';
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
test('staged agent policy never initializes a missing legacy ownership record, even on an eligible case',async()=>{
 assert.equal(PRIORITY_OWNERS.past_due.owner,'agent');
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
 assert.equal(calls,1); // active request establishes/observes ownership even at zero
 const health=await (await state.fetch(new Request('https://internal/health'))).json();
 assert.equal(health.agents[0].proposedChecks.checkReadiness,0);
 assert.equal(health.agents[0].mode,'action');
 snapshot.predueObservation={coverage:'existing_structural_predue_receipt_60m',observedAt:time,
   rows:[{...risk,profileId:profiles[0],dueAt:time+1200000}]};
 map.clear();
 const fresh=new RecoveryShadowState({storage},env);
 const response=await fresh.fetch(new Request('https://internal/tick',{method:'POST',body:JSON.stringify({scheduledTime:time})}));
 assert.equal((await response.json()).interventions.past_due.status,'not_owner');
 assert.equal(calls,2);
});

const nativeReadiness=()=>({...receipt(),items:[{...receipt().items[0],profile:"profile-A",output:123}]});
const nativeArgs=()=>({
  readiness:nativeReadiness(), healthy:()=>true, now:()=>now,
  acquire:async fn=>({status:'returned',result:await fn()}),
  readReadiness:nativeReadiness, rest:()=>assert.fail('unexpected CAS'),
  execute:()=>assert.fail('unexpected native execution'), notify:()=>assert.fail('unexpected dirty notification')
});
const casQuery='platform_outputs?id=eq.output-uuid&airtable_record_id=eq.'+id;
const casOptions={method:'PATCH',body:{publish_status:'Ready to Publish'}};
test('Past Due agent does not enter native maintenance while its existing lease is busy; changed receipt denies before canonical read',async()=>{
  const args=nativeArgs();
  const busy=await runPreDueNativeRepair({...args,acquire:()=>({status:'busy'}),readReadiness:()=>assert.fail()});
  assert.equal(busy.status,'busy');
  for(const change of [
    s=>s.checked_at=new Date(now-60000).toISOString(),
    s=>s.items[0].due=new Date(now+1200000).toISOString(),
    s=>s.items[0].reasons=['wrong_fb_video_stage'],
    s=>s.items.push({...s.items[0]}),
  ]){
    const latest=nativeReadiness();change(latest);
    assert.equal((await runPreDueNativeRepair({...args,readReadiness:()=>latest})).status,'unavailable');
  }
  assert.equal((await repairPreDue({...opts(),readSnapshot:()=>{throw Error('cache unavailable')}})).status,'unavailable');
  assert.equal((await repairPreDue({...opts(),readReadiness:()=>{throw Error('receipt read unavailable')}})).status,'unavailable');
});
test('Past Due exact native correction returns minimal CAS columns and dirty-notifies only the verified identity',async()=>{
  const args=nativeArgs();let writes=0,notifications=0;
  const result=await runPreDueNativeRepair({...args,
    execute:async(r,rest)=>{
      const committed=await rest(casQuery,casOptions);
      assert.equal(committed.length,1);
      return {status:'repaired',provider_calls:0,output_writes:1,repaired:[{output_record_id:id}]};
    },
    rest:async(query,options)=>{
      assert.equal(query,casQuery+'&select=airtable_record_id,publish_status');
      assert.deepEqual(options,casOptions);writes++;
      return [{airtable_record_id:id,publish_status:'Ready to Publish'}];
    },
    notify:async(found)=>{assert.equal(found,id);notifications++;}
  });
  assert.equal(result.output_writes,1);assert.equal(writes,1);assert.equal(notifications,1);
});
test('Lost or conflicting native CAS acknowledgement stays unconfirmed even if legacy weed catches failure',async()=>{
  for(const rest of [()=>{throw Error('transport lost')},()=>null,()=>[{airtable_record_id:'foreign',publish_status:'Ready to Publish'}]]){
    await assert.rejects(runPreDueNativeRepair({...nativeArgs(),rest,
      execute:async(r,exactRest)=>{
        try{await exactRest(casQuery,casOptions);}catch{}
        return {status:'no_predue_weed_repair',provider_calls:0,output_writes:0,repaired:[]};
      },
    }),/predue_native_outcome_unconfirmed/);
  }
  const empty=await runPreDueNativeRepair({...nativeArgs(),rest:()=>[],
    execute:async(r,exactRest)=>{
      assert.deepEqual(await exactRest(casQuery,casOptions),[]);
      return {status:'no_predue_weed_repair',provider_calls:0,output_writes:0,repaired:[]};
    }
  });
  assert.equal(empty.output_writes,0);
});
test('Past Due first readiness arm never touches approval, holds, existing provider evidence or active dispatch',()=>{
  const item=nativeReadiness().items[0];
  const row={airtable_record_id:id,platform:'Facebook',content_profile_id:item.profile,output_number:item.output,
    review_status:'Approved',output_status:'Approved for Publishing',publish_status:'Ready to Schedule',
    publish_method:'Automated',do_not_publish:false,auto_publish_enabled:true,scheduled_post_date:item.due,
    error_messages:{}};
  assert.equal(preDueFacebookReadinessEntrySafe({row},item,now),true);
  for(const fields of [
    {publish_hold_reason:'QA hold'},{publish_hold_set_at:new Date(now).toISOString()},
    {platform_post_id:'saved-post'},{auto_publish_enabled:false},{do_not_publish:true},
    {review_status:'Pending Review'},{publish_error_stage:'FB2R_RECONCILE'},
    {error_messages:{Platform_Media_ID:'saved-media'}},{error_messages:{FB_Photo_IDs_JSON:'["saved-photo"]'}},
    {error_messages:{Publish_Started_At:new Date(now).toISOString()}},
    {error_messages:{Studio_Publish_Dispatch_Count:1}},{publish_next_retry_at:new Date(now+60000).toISOString()},
    {content_profile_id:'foreign'}
  ])assert.equal(preDueFacebookReadinessEntrySafe({row:{...row,...fields}},item,now),false);
});

test('Ambiguous native correction retains epoch-2 R2 claim and cannot replay next scheduled tick',async()=>{
  const policy={epoch:2,owner:'agent'},slot=Math.floor(now/60000);
  let state={schema:1,...policy,lastSlot:slot-5,inFlight:null,lastReceipt:null},etag=1,calls=0;
  const bucket={
    get:async()=>({etag:String(etag),json:async()=>structuredClone(state)}),
    put:async(key,body,options)=>{
      assert.equal(options.onlyIf.etagMatches,String(etag));
      state=JSON.parse(body);etag++;return {etag:String(etag)};
    }
  };
  const native=()=>runPreDueNativeRepair({...nativeArgs(),rest:()=>{calls++;throw Error('lost CAS response');},
    execute:async(r,exactRest)=>{
      try{await exactRest(casQuery,casOptions);}catch{}
      return {status:'no_predue_weed_repair',provider_calls:0,output_writes:0,repaired:[]};
    }});
  const first=await runPriorityAdmission(bucket,'past_due','agent',now,native,
    {policy,now:()=>now,uuid:()=>'exact-claim'});
  assert.equal(first.status,'execution_unconfirmed');
  assert.equal(state.inFlight.token,'exact-claim');
  assert.equal(state.lastReceipt,null);
  const later=now+300000;
  const second=await runPriorityAdmission(bucket,'past_due','agent',later,()=>assert.fail('no replay'),
    {policy,now:()=>later});
  assert.equal(second.status,'unsettled');
  assert.equal(calls,1);
});

test('Existing target cannot transfer Past Due ownership; only exact independently activated protocol is passed',async()=>{
  assert.equal(pastDueTransferProtocolAllowed(PAST_DUE_TRANSFER_PROTOCOL),true);
  for(const bad of [undefined,null,'',true,'production-agent-epoch2-v1','past-due-readiness-agent-epoch1-v1'])
    assert.equal(pastDueTransferProtocolAllowed(bad),false);
  assert.deepEqual(unarmedPastDueDenial({owner:'legacy',epoch:1}),{status:'not_owner',owner:'legacy',epoch:1});
  assert.deepEqual(unarmedPastDueDenial({owner:'agent',epoch:2}),{status:'unavailable'});
  let calls=[];
  const env={RECOVERY_SHADOW_ENABLED:'true',RECOVERY_PAST_DUE_MODE:'action',RECOVERY_PAST_DUE_INTERVENTION:'true',
    STUDIO_RECOVERY_ACTIONS:{runPreDue:(...args)=>{calls.push(args);return {status:'not_owner',owner:'legacy',epoch:1};}}};
  await invokePriorityIntervention(env,'past_due',now,()=>now);
  env.RECOVERY_PAST_DUE_TRANSFER_PROTOCOL=PAST_DUE_TRANSFER_PROTOCOL;
  await invokePriorityIntervention(env,'past_due',now,()=>now);
  assert.deepEqual(calls,[[now],[now,PAST_DUE_TRANSFER_PROTOCOL]]);
  env.RECOVERY_PAST_DUE_INTERVENTION='false';
  assert.equal(await invokePriorityIntervention(env,'past_due',now,()=>now),null);
  assert.equal(calls.length,2);
});

import '../studio-api/recovery-youtube-first-readiness-4874.test.mjs';

test('Failed action requires explicit action mode, flag and exact protocol; shadow never calls source',async()=>{
 const at=29965900*60000,calls=[];
 const protocol='failed-photo-route-agent-epoch2-v1';
 const env={RECOVERY_SHADOW_ENABLED:'true',RECOVERY_FAILED_MODE:'shadow',RECOVERY_FAILED_INTERVENTION:'true',RECOVERY_FAILED_TRANSFER_PROTOCOL:protocol,
 STUDIO_RECOVERY_ACTIONS:{runFailed:(...args)=>{calls.push(args);return {status:'not_owner',owner:'legacy',epoch:1};}}};
 assert.equal(requestedInterventions(env).failed,false);
 assert.equal(await invokePriorityIntervention(env,'failed',at,()=>at),null);
 env.RECOVERY_FAILED_MODE='action';env.RECOVERY_FAILED_INTERVENTION='false';
 assert.equal(requestedInterventions(env).failed,false);
 env.RECOVERY_FAILED_INTERVENTION='true';env.RECOVERY_FAILED_TRANSFER_PROTOCOL='wrong';
 await invokePriorityIntervention(env,'failed',at,()=>at);assert.deepEqual(calls,[[at]]);
 env.RECOVERY_FAILED_TRANSFER_PROTOCOL=protocol;
 await invokePriorityIntervention(env,'failed',at,()=>at);assert.deepEqual(calls,[[at],[at,protocol]]);
});
