import test from 'node:test';
import assert from 'node:assert/strict';
import {makeHistoricalPastDueMembership,historicalPastDueHandoff,sanitizeHistoricalPastDueHandoff,readHistoricalPastDuePriority,orderHistoricalPastDueRows,historicalPastDueRank} from './recovery-past-due-handoff.mjs';
const id=n=>'rec'+String(n).padStart(14,'0'),now=1797990000000,profiles=[1,2,3,4].map(id);
const platforms=['Facebook','Instagram','TikTok','YouTube'];
const ids=Array.from({length:14},(_,i)=>id(i+10));
const records=Object.fromEntries(ids.map((id,i)=>[id,{id,profileId:profiles[i%4],platform:platforms[i%4],scheduledAt:new Date(now-(i+1)*60000).toISOString()}]));
const membership=makeHistoricalPastDueMembership({profiles:profiles.map(id=>({id})),records,observedAt:now},ids);
const snapshot={historicalPastDueRows:membership,profiles,observedAt:now,generation:'test-generation',buckets:{past_due:{rows:ids.map(id=>({id}))},failed:{rows:[]}}};
const handoff=historicalPastDueHandoff(snapshot,now);
test('four-platform fourteen-exact-output cohort is retained, no duplicate or omitted identity',()=>{
 assert.equal(handoff.rows.length,14);
 assert.equal(new Set(handoff.rows.map(r=>r.id)).size,14);
 assert.deepEqual([...new Set(handoff.rows.map(r=>r.platform))].sort(),[...platforms].sort());
 assert.deepEqual(historicalPastDueHandoff({...snapshot,buckets:{...snapshot.buckets,past_due:{rows:[]}},historicalPastDueRows:[]},now).rows,[]);
 assert.equal(historicalPastDueHandoff({...snapshot,historicalPastDueRows:membership.slice(1)},now),null);
 assert.equal(historicalPastDueHandoff({...snapshot,buckets:{...snapshot.buckets,failed:{rows:[{id:ids[0]}]}}},now),null);
 assert.equal(historicalPastDueHandoff(snapshot,now+600000),null);
 assert.equal(sanitizeHistoricalPastDueHandoff({...handoff,rows:[...membership,membership[0]]},now),null);
});
test('existing owner receipt must be settled and fresh; no database call or invented action',async()=>{
 const state={schema:1,owner:'agent',epoch:2,inFlight:null,lastSlot:100,lastReceipt:{
  owner:'agent',epoch:2,outcome:'returned',slot:100,at:now,native:{status:'no_verified_repair',historical:handoff}}};
 let reads=0;
 const bucket=s=>({get:async key=>{reads++;assert.match(key,/past_due\.json$/);return {json:async()=>s}}});
 assert.deepEqual(await readHistoricalPastDuePriority(bucket(state),now),handoff);
 for(const invalid of [{...state,inFlight:{}},{...state,owner:'legacy'},
  {...state,lastReceipt:{...state.lastReceipt,slot:99}},{...state,lastReceipt:{...state.lastReceipt,at:now+1}}]){
  assert.equal(await readHistoricalPastDuePriority(bucket(invalid),now),null);
 }
 assert.equal(await readHistoricalPastDuePriority(bucket(state),now+600000),null);
 assert.equal(reads,6);
});
test('handoff orders only existing candidates, preserves moved or unrelated records, and cannot expand caps',()=>{
 const row=i=>({airtable_record_id:ids[i],platform:records[ids[i]].platform,scheduled_post_date:records[ids[i]].scheduledAt});
 const unrelated={airtable_record_id:id(99),platform:'Facebook',scheduled_post_date:records[ids[0]].scheduledAt};
 const moved={...row(0),scheduled_post_date:new Date(now+60000).toISOString()};
 const input=[unrelated,moved,row(4),row(3),row(1)];
 assert.deepEqual(orderHistoricalPastDueRows(input,handoff),[row(4),row(3),row(1),unrelated,moved]);
 assert.deepEqual(orderHistoricalPastDueRows(input,null),input);
 assert.equal(historicalPastDueRank(handoff,{...row(0),platform:'YouTube'}),1);
 assert.equal(historicalPastDueRank(handoff,moved),1);
 assert.equal(orderHistoricalPastDueRows(input,handoff).length,input.length);
});
