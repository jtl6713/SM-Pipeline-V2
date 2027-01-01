import test from "node:test";
import assert from "node:assert/strict";
import {classifyCustomerRecovery,recordCustomerRecoverySignals,readCustomerRecoveryWorklist,selectCustomerRecoveryTargets,settleCustomerRecoverySignals,RECOVERY_WORKLIST_KEY} from "./customer-production-recovery.mjs";
const now=Date.parse("2027-01-01T14:45:00Z"),id="recAAAAAAAAAAAAAA",content="recBBBBBBBBBBBBBB",out="recCCCCCCCCCCCCCC",other="recDDDDDDDDDDDDDD";
const request={id,fields:{Request_Status:"Promoted",Active:true,Promoted_Content_Item:[content]}};
const job={job_id:"spj-0f0f0f0f0f0f",step:"stamp",updated_at:new Date(now-10*60000).toISOString()};
const classify=(overrides={})=>classifyCustomerRecovery({request,job,now,...overrides});
const output=fields=>({id:out,fields});
test("lost wake, missing job, stale stamp, changed checkpoint, queue and held states",()=>{
 assert.equal(classify().reason,"checkpoint_overdue");
 assert.equal(classify().can_safely_nudge,true);
 assert.equal(classify({job:null}).reason,"missing_producer_identity");
 assert.equal(classify({job:{...job,updated_at:new Date(now-1000).toISOString()}}).status,"working");
 assert.equal(classify({output:output({Render_Status:"Waiting in Render Queue"})}).status,"waiting");
 assert.equal(classify({output:output({Render_Status:"Waiting in Render Queue"}),job:{...job,updated_at:new Date(now-31*60000).toISOString()}}).reason,"capacity_wait_exceeded");
 assert.equal(classify({opsPaused:true}).customer_action_required,true);
 assert.equal(classify({output:output({Do_Not_Publish:true})}).can_safely_nudge,false);
 assert.equal(classify({job:{...job,step:"blocked",error:"voiceover_claim_or_attempt_reconciliation_required"}}).reason,"side_effect_reconciliation_required");
 assert.equal(classify({job:{...job,step:"blocked",error:"invalid media rights"}}).can_safely_nudge,false);
 assert.equal(classify({output:output({Output_Status:"Failed",Render_Status:"Failed"})}).status,"system_attention");
 assert.equal(classify({output:output({Output_Status:"Ready for Review"})}).reason,"normal_creative_review");
 assert.equal(classify({job:{...job,step:"done"}}).status,"verification");
 assert.equal(classify({output:output({Output_Status:"Published",Platform_Post_ID:"known"})}).can_request_recovery,false);
 assert.equal(classify({request:{...request,fields:{...request.fields,Request_Status:"Cancelled"}}}).can_request_recovery,false);
 assert.equal(classify({request:{...request,fields:{...request.fields,Test_Run_ID:"test"}}}).can_request_recovery,false);
});
function fake(){
 let stored=null,version=0,writes=0;
 return {async get(k){assert.equal(k,RECOVERY_WORKLIST_KEY);return stored===null?null:{size:stored.length,etag:"v"+version,json:async()=>JSON.parse(stored)}},
 async put(k,v,o){assert.equal(k,RECOVERY_WORKLIST_KEY);const expected=stored===null?{etagDoesNotMatch:"*"}:{etagMatches:"v"+version};if(JSON.stringify(o.onlyIf)!==JSON.stringify(expected))return null;stored=v;version++;writes++;return {etag:"v"+version}},writes:()=>writes};
}
test("two requests from sibling outputs dedupe; concurrent clicks cannot reserve repeated nudges",async()=>{
 const b=fake(),sig={requestId:id,outputId:out,stage:"stamp",nudge:true};
 const result=await Promise.all([recordCustomerRecoverySignals(b,[sig],{now}),recordCustomerRecoverySignals(b,[{...sig,outputId:other}],{now})]);
 assert.equal(result.flat().filter(r=>r.nudge).length,1);
 assert.equal((await readCustomerRecoveryWorklist(b,now)).cases.length,1);
 assert.equal((await recordCustomerRecoverySignals(b,[sig],{now:now+1000}))[0].nudge,false);
 assert.equal(selectCustomerRecoveryTargets((await readCustomerRecoveryWorklist(b,now)).cases,4,now).length,1);
});
test("exact full output identity and fresh independent Factory receipt required to settle",async()=>{
 const b=fake();await recordCustomerRecoverySignals(b,[{requestId:id,outputId:out,stage:"stamp"}],{now});
 const check=now+1000,cid="aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
 const targets=[{requestId:id,contentId:null}];
 const report={status:"ok",scope:"exact_retained_quality_cases",checked_at:new Date(check).toISOString(),reports:[{request_id:id,content_item_id:cid,status:"awaiting_human_factory_approval",expected_count:2,actual_count:2,linked_count:2}]};
 const observations=[{requestId:id,contentId:cid,complete:true,outputs:[{id:out},{id:other}]}];
 const governance={independentVerification:{factory:{milestones:[{requestId:id,contentId:cid,outputCount:2,boundaryAt:check,verifiedAt:check,factoryVisibilityVerified:true}]}}};
 for(const invalid of [
  {report:{...report,reports:[]}},
  {report:{...report,reports:[{...report.reports[0],actual_count:1}]}},
  {observations:[{...observations[0],outputs:[{id:out},{id:out}]}]},
  {governance:{independentVerification:{factory:{milestones:[]}}}},
  {report:{...report,reports:[{...report.reports[0],status:"in_progress"}]}}
 ]){
  const r=await settleCustomerRecoverySignals(b,{targets,report,observations,governance,now:check,...invalid});
  assert.equal(r[0].state,"open");
 }
 const r=await settleCustomerRecoverySignals(b,{targets,report,observations,governance,now:check});
 assert.equal(r[0].state,"factory_verified");
 assert.equal(selectCustomerRecoveryTargets((await readCustomerRecoveryWorklist(b,check)).cases,2,check).length,0);
});

test("request/parent/output authorization rejects cross-profile and ambiguous ownership",async()=>{
 const {loadCustomerRecoveryContext}=await import("./customer-production-recovery.mjs");
 const profile="recEEEEEEEEEEEEEE";const parent={id:content,fields:{Production_Request:[id],Content_Profile:[profile]}};
 const o={id:out,fields:{Content_Item:[content],Production_Request:[id],Content_Profile:[profile]}};
 const p={...request,fields:{...request.fields,Content_Profile:[profile]}};
 const args={kind:"outputs",id:out,loadRequest:async x=>{assert.equal(x,id);return p;},loadOutput:async()=>o,loadParent:async()=>parent,authorizeProfile:async x=>x===profile};
 assert.equal((await loadCustomerRecoveryContext(args)).reciprocal,true);
 assert.equal(await loadCustomerRecoveryContext({...args,authorizeProfile:async()=>false}),null);
 assert.equal(await loadCustomerRecoveryContext({...args,loadOutput:async()=>({...o,fields:{...o.fields,Content_Profile:[other]}})}),null);
 assert.equal(await loadCustomerRecoveryContext({...args,loadParent:async()=>({...parent,fields:{...parent.fields,Production_Request:[id,other]}})}),null);
 const pending=await loadCustomerRecoveryContext({...args,loadRequest:async()=>({...p,fields:{...p.fields,Request_Status:"Submitted",Promoted_Content_Item:[]}})});
 assert.equal(pending.reciprocal,false);
});


test("a crossed 30-minute canonical Production-to-Factory target escalates without a duplicate nudge",()=>{
 const p={...request,fields:{...request.fields,Studio_Production_Handoff_Receipt:{request_id:id,entered_production_at:new Date(now-31*60000).toISOString()}}};
 const d=classify({request:p,job:{...job,updated_at:new Date(now-1000).toISOString()}});
 assert.equal(d.reason,"factory_target_exceeded");assert.equal(d.can_safely_nudge,false);
 assert.equal(classify({request:p,job:{...job,step:"done"}}).status,"verification");
});

test("P0: exact terminal job remains durable across retry exhaustion, ownership inspection and missing Factory evidence",async()=>{
 const {productionIncidentSignal,selectProductionOwnerTargets,summarizeProductionAccountability}=await import("./customer-production-recovery.mjs");
 const b=fake(),job={job_id:"spj-97cb226282fc",step:"escalated",updated_at:new Date(now-6*60*60000).toISOString(),heal:{resume_count:5}};
 const enteredAt=now-8*60*60000;
 const signal=productionIncidentSignal({requestId:id,job,reason:"side_effect_reconciliation_required",enteredAt,oldestOutputAt:enteredAt,outputNumbers:[15219,15220,15221,15222,15223,15224],now,source:"quality_scan"});
 assert(signal);
 assert.equal((await recordCustomerRecoverySignals(b,[signal],{now}))[0].incidentJobId,job.job_id);
 let work=(await readCustomerRecoveryWorklist(b,now)).cases;
 let m=summarizeProductionAccountability(work,now);
 assert.equal(m.openRequests,1);assert.equal(m.distinctKnownOutputNumbers,6);assert.equal(m.verifiedSlaBreaches,1);assert.equal(m.ownerInspectionOverdue,1);assert.equal(m.executionUnconfirmed,1);
 assert.deepEqual(selectProductionOwnerTargets(work,2,now).map(x=>x.requestId),[id]);
 assert.deepEqual(selectCustomerRecoveryTargets(work,2,now).map(x=>x.requestId),[id]);
 const later=now+60000,inspection=productionIncidentSignal({requestId:id,job,reason:"side_effect_reconciliation_required",now:later,source:"production_owner",ownerChecked:true});
 await recordCustomerRecoverySignals(b,[inspection],{now:later});
 work=(await readCustomerRecoveryWorklist(b,later)).cases;
 assert.equal(work[0].firstSeen,now);assert.equal(work[0].incident.enteredAt,enteredAt);assert.equal(work[0].incident.outputNumbers.length,6);assert.equal(work[0].incident.ownerCheckedAt,later);
 m=summarizeProductionAccountability(work,later);
 assert.equal(m.ownerInspectionOverdue,0);assert.equal(m.executionUnconfirmed,1);assert.equal(m.coverageComplete,false);
 assert.equal(selectProductionOwnerTargets(work,2,later).length,0);
 assert.equal(selectProductionOwnerTargets(work,2,later+15*60000).length,1);
 const result=await settleCustomerRecoverySignals(b,{targets:[{requestId:id}],report:{status:"ok",scope:"exact_retained_quality_cases",checked_at:new Date(later).toISOString(),reports:[]},now:later});
 assert.equal(result[0].state,"open");assert.equal(selectCustomerRecoveryTargets((await readCustomerRecoveryWorklist(b,later)).cases,2,later+15*60000).length,1);
 assert.equal(productionIncidentSignal({requestId:id,job:{...job,paused:true},reason:"producer_blocked",now}),null);
 assert.equal(productionIncidentSignal({requestId:id,job:{...job,job_id:"invalid"},reason:"producer_blocked",now}),null);
});


test("P0 native Judy retained produce cases without exact owner proof remain actionable and rotate bounded slots",async()=>{
 const {unroutedQualityProductionCases,selectUnroutedQualityProductionTargets,productionIncidentSignal}=await import("./customer-production-recovery.mjs");
 const a="recAAAAAAAAAAAAAA",b="recBBBBBBBBBBBBBB",c="recCCCCCCCCCCCCCC";
 const row=requestId=>({requestId,lastStage:"produce",lastStatus:"repair_required",firstSeen:now-31*60000});
 const quality={cases:[row(a),row(b),row(c)]};
 assert.equal(unroutedQualityProductionCases(quality,[],now).length,3);
 const one=selectUnroutedQualityProductionTargets(quality,[],1,now,0),two=selectUnroutedQualityProductionTargets(quality,[],1,now,1);
 assert.equal(one[0].requestId,a);assert.equal(two[0].requestId,b);assert.equal(one[0].jobId,null);
 const exact=productionIncidentSignal({requestId:a,job:{job_id:"spj-97cb226282fc",step:"escalated",updated_at:new Date(now-60000).toISOString()},reason:"side_effect_reconciliation_required",now});
 assert.equal(unroutedQualityProductionCases(quality,[{requestId:a,state:"open",incident:exact.incident}],now).length,2);
 assert.deepEqual(selectUnroutedQualityProductionTargets(quality,[],0,now,0),[]);
 assert.equal(unroutedQualityProductionCases({cases:[row(a),row(a),row(b)]},[],now).length,1);
 assert.equal(unroutedQualityProductionCases({cases:[{...row(a),lastStage:"holds"}]},[],now).length,0);
});
