import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {HISTORICAL_RETIREMENT_ROSTER as roster,HISTORICAL_RETIREMENT_AT as at,HISTORICAL_RETIREMENT_SOURCE as source,HISTORICAL_RETIREMENT_PROOF as symbol,historicalCurrentProof,historicalRetirementProof} from './recovery-historical-exception-retirement.mjs';
import {reconcileOverdueReceipts} from './recovery-overdue-receipt-reconciliation.mjs';
import {OVERDUE_LEDGER_KEY,readOverdueLedger} from './recovery-overdue-accountability.mjs';
import {AUTHORIZED_RETIREMENT_PREFIX} from './recovery-authorized-publication-retirement.mjs';
import {excludeVerifiedFactoryPublications} from './factory-verified-publication-exits.mjs';
const raw=JSON.parse('['+readFileSync(new URL('./recovery-historical-exception-retirement.mjs',import.meta.url),'utf8').match(/const snapshots=\[\n([\s\S]*?)\n\];/)[1]+']');
const now=at+60000;
function bucket(){
 const objects=new Map();let i=0;
 const entries=roster.filter(p=>[2886,11012,13122,13265].includes(p.number)).map(p=>({id:p.id,profileId:p.profileId,platform:p.platform,state:'verification_required',source:'factory_diagnostic_hold_verification',firstSeen:at-60000,lastSeen:at-60000,nextCheckAt:now+3600000,reason:'owner_or_safety_hold'}));
 const b={objects,async get(k){const o=objects.get(k);return o?{etag:o.etag,json:async()=>JSON.parse(o.body)}:null;},async put(k,body,{onlyIf}={}){
  const o=objects.get(k);if(onlyIf?.etagMatches&&o?.etag!==onlyIf.etagMatches||onlyIf?.etagDoesNotMatch==='*'&&o)return null;
  const etag='e'+(++i);objects.set(k,{etag,body});return {etag};}};
 objects.set(OVERDUE_LEDGER_KEY,{etag:'initial',body:JSON.stringify({schema:1,observedAt:at-60000,entries,resolved:[],factoryReceiptCohortVersion:1})});
 return b;
}
function project(q,rows){
 const ids=q.match(/airtable_record_id=in\.\(([^)]+)\)/)?.[1]?.split(',')||[];
 assert.ok(ids.length<=8);
 return rows.filter(r=>ids.includes(r.airtable_record_id)).map(r=>Object.fromEntries(q.split('&select=')[1].split('&limit=')[0].split(',').map(f=>{const k=f.split(':')[0];return [k,f.includes(':')?r.error_messages[k]??null:r[k]??null];})));
}
test('17 exact records drain through existing 8-row lane; 4 prior owners preserved, no provider or output writes',async()=>{
 assert.equal(roster.length,17);assert.equal(new Set(roster.map(p=>p.number)).size,17);
 const b=bucket(),calls=[];
 for(let i=0;i<3;i++){
  const r=await reconcileOverdueReceipts({bucket:b,readRows:async q=>{calls.push(q);return project(q,raw);},verify:()=>assert.fail('provider'),now:()=>now+i*300000});
  assert.equal(r.providers,0);assert.equal(r.resolved.length,0);
 }
 const t=now+900000,{ledger}=await readOverdueLedger(b,t);
 assert.equal(ledger.entries.length,0);assert.equal(ledger.factoryHistoricalRetired.length,17);
 assert.equal(calls.length,3);assert.equal([...b.objects.keys()].filter(k=>k.startsWith(AUTHORIZED_RETIREMENT_PREFIX)).length,17);
 const rows=raw.map(r=>{const card={id:r.airtable_record_id,fields:{Output_ID:r.output_number}};Object.defineProperty(card,symbol,{value:historicalCurrentProof(r,t)});return card;});
 const result=await excludeVerifiedFactoryPublications(rows,b,t);
 assert.equal(result.retiredOutputNumbers.length,17);assert.equal(result.verifiedOutputNumbers.length,0);assert.equal(result.rows.length,0);
 const changed={id:rows[0].id,fields:rows[0].fields};
 assert.equal((await excludeVerifiedFactoryPublications([changed],b,t)).rows.length,1);
 await reconcileOverdueReceipts({bucket:b,readRows:()=>assert.fail('idle read'),verify:()=>assert.fail('provider'),now:()=>t});
});
test('fails closed on changed revision, active lock, new ID, hold release, future schedule, absent fields or identity',()=>{
 const r=raw[0],e={...roster[0],source,state:'verification_required'};
 assert.ok(historicalRetirementProof(e,r,now));
 for(const change of [
  {updated_at:'2026-12-31T15:00:00Z'},{do_not_publish:false},{publish_hold_released_at:new Date(now).toISOString()},
  {scheduled_post_date:new Date(now+60000).toISOString()},{content_profile_id:raw[4].content_profile_id},
  {error_messages:{...r.error_messages,Publish_Locked_By:'new'}},{error_messages:{...r.error_messages,Platform_Post_ID:'123456789'}},
  {error_messages:{...r.error_messages,Studio_Publish_Dispatch_Count:9}}
 ])assert.equal(historicalRetirementProof(e,{...r,...change},now),null);
 const missing={...r};delete missing.publish_hold_actor;assert.equal(historicalCurrentProof(missing,now),null);
 assert.equal(historicalRetirementProof({...e,source:'other_lane'},r,now),null);
});
