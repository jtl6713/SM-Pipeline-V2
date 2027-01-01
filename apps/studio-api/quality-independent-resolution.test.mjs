import test from "node:test";
import assert from "node:assert/strict";
import {archiveIndependentPublication,verifyIndependentPublication,validIndependentPublication,compactFanoutObservation,verifyIndependentFactory,validIndependentFactory} from "./quality-independent-resolution.mjs";
const now=Date.parse("2026-12-31T18:00:00Z"),id="recAAAAAAAAAAAAAA",profileId="recBBBBBBBBBBBBBB";
const r={id,profileId,platform:"Facebook",disposition:"published",remoteId:"exact-provider",evidence:"provider_and_canonical",firstSeen:now-30000,checkedAt:now-10000,publishedAt:now-20000,resolvedAt:now-9000};
const bucket=proof=>({calls:[],async get(key){this.calls.push(key);return {json:async()=>proof}}});
test("exact immutable receipt verified once; idle/duplicated ring emits no extra read or false publication",async()=>{
 const b=bucket({schema:1,...r});
 let p=await verifyIndependentPublication({ledger:{entries:[],resolved:[r],factoryReceiptCohortResolved:[r]},bucket:b,now});
 assert.equal(p.published,1);assert.equal(p.verifiedThisCycle,1);assert.equal(p.distinctSourceOutputs,1);assert.ok(validIndependentPublication(p,now));
 assert.equal(b.calls.length,1);assert.ok(b.calls[0].includes(id+"/"+r.checkedAt));
 p=await verifyIndependentPublication({ledger:{entries:[],resolved:[r]},prior:p,bucket:b,now:now+1000});
 assert.equal(p.published,1);assert.equal(p.verifiedThisCycle,0);assert.equal(b.calls.length,1);
});
test("refuse mismatched original provider ID or a reopened case; never confuse TikTok inbox with public posting",async()=>{
 let b=bucket({schema:1,...r,remoteId:"other"});
 let p=await verifyIndependentPublication({ledger:{entries:[],resolved:[r]},bucket:b,now});
 assert.equal(p.verified.length,0);assert.equal(p.status,"missing_or_mismatched_receipt");
 p=await verifyIndependentPublication({ledger:{entries:[],resolved:[r]},prior:p,bucket:b,now:now+1000});
 assert.equal(b.calls.length,1);assert.equal(p.verified.length,0);
 b=bucket({schema:1,...r});p=await verifyIndependentPublication({ledger:{entries:[{id}],resolved:[r]},bucket:b,now});
 assert.equal(b.calls.length,0);
 const t={...r,platform:"TikTok",disposition:"delivered_to_inbox",publishedAt:null};
 p=await verifyIndependentPublication({ledger:{entries:[],resolved:[t]},bucket:bucket({schema:1,...t}),now});
 assert.equal(p.deliveredToInbox,1);assert.equal(p.published,0);
});
test("independent exact current PRO/PO plan + saved boundary + positive Factory membership; no creative clearance",()=>{
 const q="11111111-1111-1111-1111-111111111111",c="22222222-2222-2222-2222-222222222222",o="33333333-3333-3333-3333-333333333333";
 const request={id:q,airtable_record_id:id,promoted_content_item_id:c,output_plan:{schema_version:"item4.output-plan.1",items:[{platform:"Facebook",output_type:"Story"}]}};
 const outputs=[{id:o,airtable_record_id:"recCCCCCCCCCCCCCC",content_item_id:c,platform:"Facebook",studio_output_type:"Story",output_number:5}];
 const links=[{enabled:true,production_request_id:q,content_item_id:c,platform_output_id:o,platform:"Facebook",output_type:"Story"}];
 const report={expected_count:1,actual_count:1,linked_count:1,findings:[]};
 const obs=compactFanoutObservation(request,outputs,links,report);assert.ok(obs.complete);
 assert.equal(compactFanoutObservation(request,outputs,[{...links[0],platform_output_id:q}],report).complete,false);
 const boundary={proofs:[{requestId:id,outputIds:[outputs[0].airtable_record_id],verifiedAt:now-1000}]};
 const projection={schema:1,source:"authenticated_factory_desk_needs_eyes",observedAt:now-500,positiveCount:1,sample:[{recordId:outputs[0].airtable_record_id,requestId:id,outputNumber:5}]};
 const qualityState={cases:[{requestId:id,contentId:c,lastBlockingStage:"fanout",planIdentity:obs.plan,lastBlockingAt:now-2000}]};
 const v=verifyIndependentFactory({observations:[obs],boundary,projection,qualityState,now});
 assert.equal(v.milestones.length,1);assert.equal(v.milestones[0].factoryVisibilityVerified,true);assert.equal(v.milestones[0].fanoutResolutionVerified,true);
 assert.equal(v.creativeClearance,false);assert.ok(validIndependentFactory(v,now));
 const invalid=verifyIndependentFactory({observations:[obs],boundary:{proofs:[{...boundary.proofs[0],outputIds:[id]}]},projection,qualityState,now});
 assert.equal(invalid.milestones.length,0);
});

test("one bounded pass drains 49 distinct immutable receipts, deduplicates, and never rereads on idle",async()=>{
 const records=Array.from({length:50},(_,i)=>({...r,id:"rec"+String(i).padStart(14,"0")}));
 const byKey=new Map(records.map(x=>["studio/state/recovery-4874/overdue-resolutions-v1/"+x.id+"/"+x.checkedAt+".json",{schema:1,...x}]));
 const calls=[],b={get:async k=>{calls.push(k);const proof=byKey.get(k);return proof?{json:async()=>proof}:null;}};
 const prior=await verifyIndependentPublication({ledger:{entries:[],resolved:[records[0]]},bucket:b,now});
 const ledger={entries:[],resolved:records,factoryReceiptCohortResolved:records};
 const next=await verifyIndependentPublication({ledger,prior,bucket:b,now:now+1});
 assert.equal(next.attempted,49);assert.equal(next.verifiedThisCycle,49);assert.equal(next.remainingDistinctOutputs,0);
 assert.equal(next.published,50);assert.equal(new Set(calls).size,50);assert.ok(validIndependentPublication(next,now+1));
 const idle=await verifyIndependentPublication({ledger,prior:next,bucket:b,now:now+2});
 assert.equal(idle.attempted,0);assert.equal(calls.length,50);
});
test("mixed missing receipts do not prevent other distinct verifications or bypass cooldown",async()=>{
 const records=Array.from({length:55},(_,i)=>({...r,id:"rec"+String(i).padStart(14,"0")}));
 const calls=[],b={get:async k=>{calls.push(k);const v=records.find(x=>k.includes(x.id));if(v===records[0])throw Error("unavailable");
  return v===records[1]?null:{json:async()=>({schema:1,...v})};}};
 const ledger={entries:[],resolved:records};
 const first=await verifyIndependentPublication({ledger,bucket:b,now});
 assert.equal(first.attempted,50);assert.equal(first.verifiedThisCycle,48);assert.equal(first.remainingDistinctOutputs,7);
 assert.equal(first.unavailableThisCycle,1);assert.equal(first.mismatchedThisCycle,1);assert.ok(validIndependentPublication(first,now));
 const second=await verifyIndependentPublication({ledger,prior:first,bucket:b,now:now+1});
 assert.equal(second.attempted,5);assert.equal(second.remainingDistinctOutputs,2);assert.equal(new Set(calls).size,55);
 assert.ok(validIndependentPublication(second,now+1));
});

test("a full Judy live window archives only exact historical proof and drains new receipts",async()=>{
 const priorRecords=Array.from({length:80},(_,i)=>({...r,id:"rec"+String(i).padStart(14,"0"),verifiedAt:now}));
 const nextRecord={...r,id:"rec"+String(999).padStart(14,"0")};
 const source={entries:[],resolved:[priorRecords[79],nextRecord]};
 const b=bucket({schema:1,...nextRecord});
 const attempted=[];
 const next=await verifyIndependentPublication({ledger:source,prior:{verified:priorRecords},bucket:b,now:now+1,archive:async p=>{attempted.push(p.id);return true;}});
 assert.equal(attempted.length,1);assert.equal(next.archived[0].id,priorRecords[0].id);
 assert.equal(next.verified.length,80);assert.equal(next.remainingDistinctOutputs,0);
 assert.equal(next.verifiedThisCycle,1);assert.equal(next.capacityLimited,false);
 assert.ok(next.verified.some(p=>p.id===priorRecords[79].id));assert.ok(validIndependentPublication(next,now+1));
 const failed=await verifyIndependentPublication({ledger:source,prior:{verified:priorRecords},bucket:b,now:now+1,archive:async()=>false});
 assert.equal(failed.verified.length,80);assert.equal(failed.archived.length,0);
 assert.equal(failed.archiveAttempted,16);assert.equal(failed.remainingDistinctOutputs,1);assert.equal(failed.capacityLimited,true);
});
test("archive requires immutable acknowledgement or identical historical readback, never overwrites",async()=>{
 const proof={...r,verifiedAt:now};
 let saved=null;
 const b={async put(key,body,opts){assert.ok(key.endsWith(id+"/"+r.checkedAt+".json"));assert.equal(opts.onlyIf.etagDoesNotMatch,"*");
   if(saved)return null;saved=JSON.parse(body);return {};},async get(){return {size:512,json:async()=>saved}}};
 assert.equal(await archiveIndependentPublication(b,proof,now),true);
 assert.equal(await archiveIndependentPublication(b,proof,now),true);
 assert.equal(await archiveIndependentPublication(b,{...proof,verifiedAt:now+1},now+1),true);
 assert.equal(await archiveIndependentPublication(b,{...proof,platform:"Instagram"},now+1),false);
});

test("stale positive Factory membership only proves historical arrival for unchanged exact canonical row revisions",()=>{
 const recordId="recCCCCCCCCCCCCCC",contentId="22222222-2222-2222-2222-222222222222",rowUpdatedAt=now-1000000;
 const obs={requestId:id,contentId,plan:"a".repeat(64),complete:true,outputs:[{id:recordId,number:5,rowUpdatedAt}]};
 const boundary={proofs:[{requestId:id,outputIds:[recordId],verifiedAt:now-1100000}]};
 const projection={schema:1,source:"authenticated_factory_desk_needs_eyes",observedAt:now-900000,positiveCount:1,sample:[{recordId,requestId:id,outputNumber:5,rowUpdatedAt}]};
 const v=verifyIndependentFactory({observations:[obs],boundary,projection,now});
 assert.equal(v.milestones[0].factoryVisibilityVerified,true);assert.equal(v.milestones[0].factoryVisibilityBasis,"historical_same_row_revision");
 assert.equal(v.milestones[0].factoryVisibilityAt,projection.observedAt);assert.ok(validIndependentFactory(v,now));
 const invalid=verifyIndependentFactory({observations:[{...obs,outputs:[{...obs.outputs[0],rowUpdatedAt:now-500}]}],boundary,projection,now});
 assert.equal(invalid.milestones[0].factoryVisibilityVerified,false);
});
