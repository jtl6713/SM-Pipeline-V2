import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FACEBOOK_STORY_RETIREMENT_SCOPE,FACEBOOK_STORY_RETIREMENT_REASON,FACEBOOK_STORY_RETIREMENT_AUDITED_AT} from './factory-facebook-story-retirement-proof.mjs';
import {OVERDUE_LEDGER_KEY,applyOverdueOutcomes,readOverdueLedger,recordOverdueObservation} from './recovery-overdue-accountability.mjs';
import {PRODUCTION_PROFILE_UUIDS} from './fbs4-exact-receipt-3096.mjs';
const now=FACEBOOK_STORY_RETIREMENT_AUDITED_AT+60000;
const entries=FACEBOOK_STORY_RETIREMENT_SCOPE.map(p=>({id:p.id,platform:'Facebook',profileId:Object.keys(PRODUCTION_PROFILE_UUIDS).find(k=>PRODUCTION_PROFILE_UUIDS[k]===p.profileUuid),state:'verification_required',source:'factory_diagnostic_story_no_media',firstSeen:now-60000,lastSeen:now-60000}));
const fixture=p=>({id:p.uuid,airtable_record_id:p.id,content_profile_id:p.profileUuid,output_number:p.number,platform:'Facebook',platform_output_type:'Facebook Story',output_status:'Skipped',review_status:'Approved',publish_status:'Not Ready',do_not_publish:true,auto_publish_enabled:false,publish_retry_eligible:false,test_run_id:null,publish_hold_source:'owner_retired',publish_hold_actor:'joseph',publish_hold_reason:FACEBOOK_STORY_RETIREMENT_REASON,publish_hold_set_at:p.holdSetAt,publish_hold_released_at:null,published_at:null,platform_post_url:null,error_messages:{Publish_Error_Stage:'FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING',Studio_Publish_Dispatch_Note:'past-due-arm: counted FB Story with no media id stays unpublished (no replay)',Studio_Publish_Dispatch_Count:p.dispatchCount,Studio_Publish_Dispatch_At:p.dispatchAt}});
const initial=()=>({schema:1,observedAt:now-60000,entries:structuredClone(entries),resolved:[],factoryDiagnosticObservations:FACEBOOK_STORY_RETIREMENT_SCOPE.map(p=>({id:p.id,number:p.number,kind:'story',status:'story_registered',checkedAt:now-60000}))});
function bucketFixture({loseCAS=false,loseReceipt=false,mutate=()=>{}}={}){
 const ledger=initial();mutate(ledger);let seq=0;
 const objects=new Map([[OVERDUE_LEDGER_KEY,{etag:'initial',body:JSON.stringify(ledger)}]]);
 return {objects,async get(k){const o=objects.get(k);return o?{etag:o.etag,json:async()=>JSON.parse(o.body)}:null;},async put(k,body,{onlyIf}){if(k===OVERDUE_LEDGER_KEY&&loseCAS||k!==OVERDUE_LEDGER_KEY&&loseReceipt)return null;const o=objects.get(k);if(onlyIf.etagMatches&&onlyIf.etagMatches!==o?.etag||onlyIf.etagDoesNotMatch==='*'&&o)return null;objects.set(k,{etag:String(++seq),body});return {etag:String(seq)};}};
}
const outcome=(p,row=fixture(p))=>({id:p.id,ownerRetirement:{row,checkedAt:now}});
test('84 exact owner retirements settle separately, persist receipts, never create publication counts',async()=>{
 const b=bucketFixture(),scope=FACEBOOK_STORY_RETIREMENT_SCOPE;
 for(let i=0;i<scope.length;i+=8){const r=await applyOverdueOutcomes(b,scope.slice(i,i+8).map(p=>outcome(p)),now);assert.equal(r.status,'recorded');assert.deepEqual(r.resolved,[]);assert.equal(r.retired.length,scope.slice(i,i+8).length);}
 const {ledger}=await readOverdueLedger(b,now);assert.equal(ledger.entries.length,0);assert.equal(ledger.resolved.length,0);assert.equal(ledger.factoryDiagnosticObservations.filter(o=>o.ownerRetirement).length,84);assert.equal([...b.objects.keys()].filter(k=>k.includes('/owner-retirement-resolutions-v1/')).length,84);
 assert.ok(ledger.factoryDiagnosticObservations.every(o=>!o.receipt));
});
test('changed hold, wrong row, wrong profile, active overdue, missing receipt and lost CAS fail closed',async()=>{
 const [p,q]=FACEBOOK_STORY_RETIREMENT_SCOPE;
 for(const [options,row] of [[{},fixture(q)],[{}, {...fixture(p),publish_hold_released_at:new Date(now).toISOString()}],[{mutate:l=>l.entries[0].profileId=Object.keys(PRODUCTION_PROFILE_UUIDS).find(k=>PRODUCTION_PROFILE_UUIDS[k]!==p.profileUuid)},fixture(p)],[{mutate:l=>l.entries[0].state='overdue'},fixture(p)],[{loseCAS:true},fixture(p)],[{loseReceipt:true},fixture(p)]]){
  const b=bucketFixture(options);const r=await applyOverdueOutcomes(b,[outcome(p,row)],now);assert.equal(r.retired?.length??0,0);const {ledger}=await readOverdueLedger(b,now);assert.equal(ledger.entries.length,84);assert.equal(ledger.resolved.length,0);assert.ok(!ledger.factoryDiagnosticObservations[0].ownerRetirement);
 }
});

test('cached Home membership cannot reopen audited retirement; newer observation reacquires original verification source',async()=>{
 const p=FACEBOOK_STORY_RETIREMENT_SCOPE[0],b=bucketFixture();
 assert.deepEqual((await applyOverdueOutcomes(b,[outcome(p)],now)).retired,[p.id]);
 const profileId=entries[0].profileId,profiles=Object.keys(PRODUCTION_PROFILE_UUIDS);
 const row={id:p.id,platform:'Facebook',profileId,dueAt:now-60000};
 const sealed=(at,rows)=>({schema:1,generation:'fixture',observedAt:at,profiles,rows});
 await recordOverdueObservation(b,sealed(now-1000,[row]),now);
 assert.ok(!(await readOverdueLedger(b,now)).ledger.entries.some(e=>e.id===p.id));
 await recordOverdueObservation(b,sealed(now+1000,[row]),now+1000);
 const reopened=(await readOverdueLedger(b,now+1000)).ledger.entries.find(e=>e.id===p.id);
 assert.equal(reopened.state,'overdue');
 assert.equal(reopened.source,'factory_diagnostic_story_no_media');
 await recordOverdueObservation(b,sealed(now+2000,[]),now+2000);
 const pending=(await readOverdueLedger(b,now+2000)).ledger.entries.find(e=>e.id===p.id);
 assert.equal(pending.state,'verification_required');
 assert.equal(pending.source,'factory_diagnostic_story_no_media');
 assert.equal((await applyOverdueOutcomes(b,[{id:p.id,ownerRetirement:{row:fixture(p),checkedAt:now+2000}}],now+2000)).retired.length,1);
});
