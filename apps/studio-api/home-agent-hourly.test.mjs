import test from 'node:test';
import assert from 'node:assert/strict';
import {agentAttentionCounts,recordAgentHourly,readAgentHourly} from './home-agent-hourly.mjs';
import {dashboardV2Request} from './home-dashboard-v2-http.mjs';
const H=3600_000,T=Math.floor(1798500000000/H)*H,profiles=[{id:'rec00000000000001'}];
const iso=n=>new Date(n).toISOString();
function bucket(){const m=new Map();let n=0;return {m,async get(k){const v=m.get(k);return v?{etag:v.etag,json:async()=>JSON.parse(v.body)}:null;},
 async put(k,body,o){const v=m.get(k),c=o?.onlyIf||{};if(c.etagMatches&&c.etagMatches!==v?.etag||c.etagDoesNotMatch==='*'&&v)return null;m.set(k,{body,etag:String(++n)});return {};}};}
const counts=(a,b=0,c=0,d=0,e=0)=>({past_due:a,failed:b,ideas:c,production:d,quality:e});
const head=(at,c)=>({observedAt:at,agentAttention:c});
test('counts only items in bad condition',()=>{
 const row=(state,moved,owner='system',job=null)=>({productionDiagnostic:{state,owner},lastRecordUpdateAt:iso(moved),productionRequestEvidence:job?{jobUpdatedAt:iso(job)}:null});
 const index={observedAt:T,homePastDueCount:4,members:{'attention.failed':['f1','f2'],'ideas.total':['ready','fresh','photos'],
  'production.total':['blocked','idle','moving','jobMoving','user'],},qualityAttention:[{id:'q1'},{id:'q2'}],
  priorityIdeas:{ready:'native_selection_candidate',fresh:'native_selection_candidate',photos:'unsupported_or_unqualified_route'},
  priorityIdeaRevisions:{ready:iso(T-31*60_000),fresh:iso(T-29*60_000),photos:iso(T-9*H)},
  records:{blocked:row('blocked',T),idle:row('queued',T-H),moving:row('submitted',T-H+1),jobMoving:row('preparing',T-5*H,'system',T-60_000),user:row('blocked',T-9*H,'user')}};
 assert.deepEqual(agentAttentionCounts(index),{past_due:4,failed:2,ideas:1,production:2,quality:2});
 assert.deepEqual(agentAttentionCounts({observedAt:T,members:{},records:{}}),{past_due:null,failed:null,ideas:null,production:null,quality:null});
});
test('one sample per closed hour, shown beside the hour before',async()=>{
 const b=bucket();
 assert.equal((await recordAgentHourly(b,profiles,head(T-H+60_000,counts(9,3)))).status,'recorded');
 assert.equal((await recordAgentHourly(b,profiles,head(T-H+360_000,counts(1)))).status,'already_recorded');
 assert.equal((await recordAgentHourly(b,profiles,head(T-60_000,counts(1)))).status,'outside_window');
 assert.equal((await recordAgentHourly(b,profiles,head(T+60_000,counts(5,4)))).status,'recorded');
 const out=await readAgentHourly(b,profiles,T+600_000);
 assert.equal(out.hourEnd,T);assert.equal(out.late,false);
 assert.deepEqual(out.agents.slice(0,2),[{id:'past_due',current:5,previous:9},{id:'failed',current:4,previous:3}]);
});
test('a missed hour is shown as missing, never guessed',async()=>{
 const b=bucket();
 await recordAgentHourly(b,profiles,head(T-2*H+1,counts(9)));await recordAgentHourly(b,profiles,head(T+1,counts(5)));
 assert.deepEqual((await readAgentHourly(b,profiles,T+2)).agents[0],{id:'past_due',current:5,previous:null});
 assert.equal((await readAgentHourly(b,profiles,T+2*H)).late,true);
 const old=JSON.parse([...b.m.values()][0].body);for(const e of old.entries)delete e.qualityRule;const k=[...b.m.keys()][0];b.m.set(k,{body:JSON.stringify(old),etag:'x'});
 const changed=(await readAgentHourly(b,profiles,T+2)).agents;assert.equal(changed[0].current,5);assert.equal(changed[4].current,null,'a sample under the old quality rule reads as missing');
 const none=await readAgentHourly(bucket(),profiles,T);assert.equal(none.hourEnd,null);assert.equal(none.agents[0].current,null);
 assert.equal((await recordAgentHourly(b,profiles,{observedAt:T+H})).status,'unavailable');
});
test('endpoint is exact, read-only and scoped to the caller profiles',async()=>{
 const b=bucket();await recordAgentHourly(b,profiles,head(T+1,counts(5)));
 const call=(q,p=profiles)=>dashboardV2Request({STUDIO_MEDIA:b},new URL('https://x/api/profiles/overview/v2?'+q),p,{clock:()=>T+5});
 const before=b.m.size,ok=await call('agents_hourly=1');
 assert.equal(ok.status,200);assert.equal(ok.body.agents[0].current,5);assert.equal(b.m.size,before);
 assert.equal((await call('agents_hourly=1&refresh=1')).status,400);
 assert.equal((await call('agents_hourly=1',[{id:'rec00000000000002'}])).body.agents[0].current,null);
});
