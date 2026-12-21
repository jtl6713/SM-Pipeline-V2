import test from 'node:test';
import assert from 'node:assert/strict';
import {projectPredueObservation,readPredueObservation,validPredueObservation,summarizePredueObservation} from './recovery-shadow-predue.mjs';
const at=Date.parse('2026-12-17T14:00:00Z'),id=n=>'rec'+String(n).padStart(14,'0'),uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const profiles=[1,2,3,4].map(id),map=profiles.map((p,i)=>({id:p,uuid:uuid(i+1)}));
const item=(n,minutes,reasons=[],profile=uuid(1))=>({id:id(n),output:n,profile,platform:'Facebook',due:new Date(at+minutes*60000).toISOString(),window:minutes<=120?'2h':minutes<=1440?'24h':'48h',reasons});
const receipt=(items)=>({status:'structural_scan_only',checked_at:new Date(at).toISOString(),publication_authorized:false,output_writes:0,provider_writes:0,scanned:items.length,risk_count:items.filter(i=>i.reasons.length).length,items});
test('consume prior scanner only; count 60m scoped readiness without interpreting outside window or foreign profile',()=>{
 const r=receipt([item(11,10,['missing_studio_clock','existing_hold']),item(12,60),item(13,61,['missing_video_pointer']),item(14,15,['existing_hold'],uuid(5))]);
 const v=projectPredueObservation(r,profiles,map,at+2000);
 assert.ok(validPredueObservation(v,profiles,at+2000));assert.deepEqual(v.rows.map(r=>r.id),[id(11),id(12)]);
 const s=summarizePredueObservation(v,[{id:id(11),profileId:profiles[0]}]);
 assert.equal(s.scanned,2);assert.equal(s.atRisk,1);assert.equal(s.failedOverlap,1);assert.equal(s.reasons.existing_hold,1);
});
test('true observed zero distinct from missing/stale receipt',()=>{
 assert.equal(summarizePredueObservation(projectPredueObservation(receipt([]),profiles,map,at),[]).atRisk,0);
 assert.equal(projectPredueObservation(receipt([]),profiles,map,at+600000),null);
 assert.equal(projectPredueObservation(receipt([]),profiles,map,at-1),null);
 assert.equal(projectPredueObservation(null,profiles,map,at),null);
 assert.equal(summarizePredueObservation(null,[]),null);
});
test('reject incomplete, malformed, duplicate, wrong window or unsafe receipt and ambiguous profile mapping',()=>{
 for(const damage of [r=>r.scanned++,r=>r.risk_count++,r=>r.output_writes=1,r=>r.publication_authorized=true,r=>r.items.push(r.items[0]),r=>r.items[0].window='48h',r=>r.items[0].reasons=['bad reason'],r=>r.items[0].id='invalid',r=>r.items[0].profile='invalid',r=>r.items[0].due=new Date(at).toISOString()]){
  const r=receipt([item(11,30,['missing_studio_clock'])]);damage(r);assert.equal(projectPredueObservation(r,profiles,map,at),null);
 }
 const bad=[...map];bad[0]={...bad[0],uuid:bad[1].uuid};
 assert.equal(projectPredueObservation(receipt([]),profiles,bad,at),null);
});
test('single bounded get, no put or new scan; invalid/oversize read returns unknown',async()=>{
 let calls=0;const r=receipt([item(11,3,['missing_video_pointer'])]),key='existing-receipt';
 const b={get:async k=>{calls++;assert.equal(k,key);return {size:100,json:async()=>r};},put(){throw Error('no write');}};
 const v=await readPredueObservation(b,key,profiles,map,at);assert.equal(calls,1);assert.equal(v.rows.length,1);
 assert.equal(await readPredueObservation({get:async()=>({size:512001,json:async()=>{throw Error('should not parse');}})},key,profiles,map,at),null);
 assert.equal(await readPredueObservation({get:async()=>{throw Error('offline');}},key,profiles,map,at),null);
});
