import test from 'node:test';import assert from 'node:assert/strict';
import {auditHistoricalLanes} from './issue3096-historical-durable-readonly.mjs';
const profiles=['recT2rbKX3MF7cVFU','recF7UAn0LkMZZrWZ','recgtK8Z7eNADNtVy','recpNlNn6U6eq0M9r'];
const platforms=['Instagram','Facebook','YouTube','TikTok'];
const targets=Array.from({length:235},(_,i)=>({record_id:'rec'+String(i).padStart(14,'A'),profile_id:profiles[Math.floor(i/4)%4],platform:platforms[i%4]}));
test('only fixed GET route reaches sixteen existing lane status reads and exposes scoped keys',async()=>{
 const calls=[];const env={STUDIO_SCHEDULE_RESERVATIONS:{idFromName:k=>k,get:key=>({fetch:async req=>{
  calls.push([key,req.method,new URL(req.url).pathname]);const [content_profile_id,platform]=key.split('::');
  return Response.json({ok:true,schema:'studio.schedule-reservation-lane.1',lane:{content_profile_id,platform},recent_reservations:[{reservation_id:'exact',platform_output_record_id:targets[0].record_id,fencing_generation:7,unrelated_secret:'never_export'},{platform_output_record_id:'recZZZZZZZZZZZZZZ'}]});
 }})}};
 for(const req of [new Request('https://audit/denied'),new Request('https://audit/private',{method:'POST'}),new Request('https://audit/private?lane=anything')])assert.equal((await auditHistoricalLanes(req,env,targets,'/private')).status,404);
 assert.equal(calls.length,0);
 const result=await auditHistoricalLanes(new Request('https://audit/private'),env,targets,'/private');const body=await result.json();
 assert.equal(calls.length,16);assert.ok(calls.every(c=>c[1]==='GET'&&c[2]==='/status'));assert.equal(body.schedule_writes,0);assert.equal(body.provider_writes,0);
 assert.ok(!JSON.stringify(body).includes('never_export'));assert.ok(body.lanes.every(l=>l.lane_identity_verified));
 assert.equal(body.lanes[0].reservations[0].scope_lane_matches,true);
 assert.equal(body.lanes[1].reservations[0].scope_lane_matches,false);
 assert.ok(body.lanes.every(l=>l.reservations.length===1));
 await assert.rejects(()=>auditHistoricalLanes(new Request('https://audit/private'),env,targets.slice(1),'/private'),/exact_frozen_scope/);
});
