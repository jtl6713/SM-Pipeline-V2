import test from 'node:test';
import assert from 'node:assert/strict';
import {makePreDueMembershipHead,readPreDueMembershipHead} from './recovery-predue-head.mjs';
import {preventionPlan,preDueRiskPlan} from './recovery-prevention.mjs';
import {projectRecoveryShadowInventory} from './recovery-shadow-inventory.mjs';
const id=n=>'rec'+String(n).padStart(14,'0'),at=1797955000000;
const profiles=[1,2,3,4].map(n=>({id:id(n)})),scope=profiles.map(p=>p.id).join(',');
const map=profiles.map((p,i)=>({id:p.id,uuid:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0')}));
const members={'attention.failed':[id(11)],'attention.past_due':[id(12)],'ideas.total':[id(13)],'production.total':[id(14)]};
const records=Object.fromEntries(Object.entries(members).flatMap(([k,ids])=>ids.map(id=>[id,{id,profileId:profiles[0].id,entity:k==='ideas.total'?'idea':'output'}])));
const aggregate={panels:[{points:Object.entries(members).map(([k,v])=>({count:v.length,drilldown:{metricId:k}}))}]};
const index={schema:1,scope,base:at+'-00000000-0000-4000-8000-000000000000',observedAt:at,profiles,members,records,homePastDueCount:1,recoveryProfileMap:map};
const head={schema:1,scope,base:index.base,observedAt:at,aggregate,homePastDueCount:1,priorityPreDueMembership:makePreDueMembershipHead(index,aggregate)};
const risks=([11,12,15].map(n=>({id:id(n),profileId:profiles[0].id,dueAt:at+900000,reasons:['ready_to_schedule_unarmed']})));
const receipt={observedAt:at,rows:risks};
test('sealed exclusion projection preserves exact existing positive and idle plan',()=>{
 const compact=readPreDueMembershipHead(head,profiles,at);
 const full=projectRecoveryShadowInventory(head,index,profiles.map(p=>p.id),at);
 assert.deepEqual(preDueRiskPlan({...compact,predueObservation:receipt},at),preventionPlan({...full,predueObservation:receipt},at).past_due);
 assert.deepEqual(preDueRiskPlan({...compact,predueObservation:receipt},at).risks.map(x=>x.id),[id(15)]);
 assert.deepEqual(preDueRiskPlan({...compact,predueObservation:{...receipt,rows:[]}},at).risks,[]);
});
test('bad membership/count/identity/generation/age and mapping fail closed',()=>{
 for(const x of [
  {...head,priorityPreDueMembership:null},
  {...head,priorityPreDueMembership:{...head.priorityPreDueMembership,base:'other'}},
  {...head,priorityPreDueMembership:{...head.priorityPreDueMembership,failedIds:[]}},
  {...head,priorityPreDueMembership:{...head.priorityPreDueMembership,profileMap:[map[0],map[1],map[2],map[2]]}},
  {...head,homePastDueCount:2}
 ])assert.throws(()=>readPreDueMembershipHead(x,profiles,at));
 assert.throws(()=>readPreDueMembershipHead(head,profiles,at+600000));
 assert.equal(makePreDueMembershipHead({...index,members:{...members,'ideas.total':[]}},aggregate),null);
 assert.equal(makePreDueMembershipHead({...index,recoveryProfileMap:[]},aggregate),null);
});


test('actual cached historical identities are bound to the complete existing membership',()=>{
 const r={...records[id(12)],platform:'Instagram',scheduledAt:new Date(at-30000).toISOString()};
 const next={...index,records:{...records,[id(12)]:r}};
 const seal=makePreDueMembershipHead(next,aggregate);
 assert.deepEqual(seal.historicalPastDueRows,[{id:id(12),profileId:profiles[0].id,platform:'Instagram',dueAt:at-30000}]);
 assert.deepEqual(readPreDueMembershipHead({...head,priorityPreDueMembership:seal},profiles,at).historicalPastDueRows,seal.historicalPastDueRows);
 assert.equal(makePreDueMembershipHead({...next,records:{...next.records,[id(12)]:{...r,scheduledAt:new Date(at+30000).toISOString()}}},aggregate).historicalPastDueRows,null);
});
