import test from 'node:test';
import assert from 'node:assert/strict';
import {recordCommittedFamilyObservation,readCommittedFamilyObservation} from './recovery-shadow-family-observation.mjs';
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),rid=n=>'rec'+String(n).padStart(14,'0');
const profiles=[1,2,3,4].map(rid),profileMap=profiles.map((id,i)=>({id,uuid:uuid(i+1)}));
const now=Date.parse('2026-12-17T12:00:00Z');
const receipt={schema:1,observedAt:now,complete:true,families:[{requestId:uuid(8),profileUuid:uuid(1),reservedDestinations:3,verifiedPlan:true},{requestId:uuid(9),profileUuid:uuid(9),reservedDestinations:6,verifiedPlan:false}]};
function mock(){let value=null,serial=0;return {get:async()=>value&&{etag:value.etag,json:async()=>JSON.parse(value.body)},put:async(k,body,{onlyIf})=>{if(value?onlyIf.etagMatches!==value.etag:onlyIf.etagDoesNotMatch!=='*')return null;value={body,etag:String(++serial)};return {etag:value.etag};}}}
test('global committed pressure receipt projects only exact approved profile scope and expires independently',async()=>{
 const b=mock();assert.equal(await readCommittedFamilyObservation(b,profiles,profileMap,now),null);
 assert.equal(await recordCommittedFamilyObservation(b,receipt,now),true);
 const result=await readCommittedFamilyObservation(b,profiles,profileMap,now+1000);
 assert.deepEqual(result,{coverage:'submitted_unpromoted_pressure_inventory',observedAt:now,complete:true,rows:[{requestId:uuid(8),profileId:profiles[0],reservedDestinations:3,verifiedPlan:true}]});
 assert.equal(await readCommittedFamilyObservation(b,profiles,profileMap.slice(1),now+1000),null);
 assert.equal(await readCommittedFamilyObservation(b,profiles,profileMap,now+600000),null);
 assert.equal(await recordCommittedFamilyObservation(b,{...receipt,observedAt:now-1},now),false);
 assert.equal(await recordCommittedFamilyObservation(b,{...receipt,observedAt:now+2000,complete:false},now+2000),true);
 assert.equal((await readCommittedFamilyObservation(b,profiles,profileMap,now+2000)).complete,false);
});
