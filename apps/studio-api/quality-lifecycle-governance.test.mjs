import test from "node:test";
import assert from "node:assert/strict";
import {GOVERNANCE_PROFILES,GOVERNANCE_STAGE_IDS,evaluateQualityGovernance,retainGovernance,validQualityGovernance,governanceReadBucket,collectQualityGovernance,savedFinishEvidence} from "./quality-lifecycle-governance.mjs";
const now=Date.parse("2026-12-31T16:04:00Z");
const ids=["asset_ready_ideas","stuck_production","failed","past_due"];
const saved=(output=null)=>({version:1,status:"returned",checked_at:"2026-12-31T16:01:15Z",scheduled_at:"2026-12-31T16:01:00Z",results:[{mode:"poll",scanned:1,status:output?"returned":"no_eligible_candidate",...(output?{output_id:output}:{})},{mode:"finish",scanned:0,status:"no_eligible_candidate"}]});
const metric=(metricId,count)=>({count,drilldown:{metricId}});
const input=({healthy=true,head=true,source=saved(),time=now}={})=>({
 activity:{lanes:[...ids.map(id=>({id,owner:"agent",epoch:2,status:"recent_settlement",lastSettledAt:time-60000,heartbeatAt:time-60000,heartbeatHealth:{status:healthy?"healthy":"missing"},lastInvocation:{examined:2,errors:0},...(id==="past_due"?{currentCaseOwnership:{observedAt:time-60000,open:8,awaitingVerification:7,recentVerifiedExits:1}}:{})})),{id:"factory",owner:"factory_approval_recovery",status:"recent_settlement",lastSettledAt:time-60000,heartbeatAt:time-60000,heartbeatHealth:{status:healthy?"healthy":"missing"},lastInvocation:{},terminalRecovery:{latestAt:time-60000,unresolvedOrRouted:2}}]},
 head:head?{schema:1,scope:GOVERNANCE_PROFILES.join(","),observedAt:time-60000,agentAttention:{ideas:1,production:2},aggregate:{panels:[{segments:[metric("ideas.total",9),metric("production.total",12),metric("factory.stage.2",1),metric("factory.stage.3",2),metric("factory.stage.4",3),metric("attention.no_date",4),metric("attention.past_due",5),metric("attention.failed",6),metric("attention.manual",0)]}]}}:null,
 report:{status:"ok",scanned:4,incomplete_count:0,verification_required_count:0},receipt:{status:"checked"},saved:source,budget:{r2Reads:14,r2Bytes:200,supabaseReads:0,providerWrites:0}
});
test("all stage and native owner observations stay separate from global clearance",()=>{
 const g=retainGovernance(null,evaluateQualityGovernance(input(),now));
 assert.deepEqual(g.stages.map(s=>s.id),GOVERNANCE_STAGE_IDS);
 assert.equal(g.agents.length,5);assert.ok(g.agents.every(x=>x.status==="observed"));
 assert.equal(g.stages.find(x=>x.id==="factory_review").count,6);
 assert.equal(g.stages.find(x=>x.id==="delivery_verification").count,7);
 assert.equal(g.stages.find(x=>x.id==="asset_arming").unit,"observed_errors");
 assert.equal(g.coverageComplete,false);assert.equal(g.stages.find(s=>s.id==="owner_handoff").owner,"past_due");assert.equal(g.mutationAuthority,false);
 assert.equal(g.savedFinish.status,"fresh_no_candidate_observed");
 assert.ok(validQualityGovernance(g,now));
});
test("missing Home or unhealthy owner never passes an empty stage",()=>{
 const g=retainGovernance(null,evaluateQualityGovernance(input({healthy:false,head:false,source:null}),now));
 assert.ok(g.agents.every(x=>x.status==="attention_required"));
 assert.equal(g.stages.find(x=>x.id==="idea_to_production").status,"verification_required");
 assert.equal(g.stages.find(x=>x.id==="owner_handoff").count,null);
 assert.equal(g.savedFinish.status,"unverified");
 assert.ok(validQualityGovernance(g,now));
});
test("candidate signals survive idle/duplicate observations and never imply provider completion",()=>{
 let g=retainGovernance(null,evaluateQualityGovernance(input({source:saved(1234)}),now));
 assert.equal(g.savedFinish.pending.length,1);
 g=retainGovernance(g,evaluateQualityGovernance(input({source:saved(1234)}),now));
 assert.equal(g.savedFinish.pending.length,1);
 g=retainGovernance(g,evaluateQualityGovernance(input(),now+300000));
 assert.equal(g.savedFinish.pending[0].outputNumber,1234);
 assert.equal(g.savedFinish.providerCompletionVerified,false);
 assert.ok(validQualityGovernance(g,now+300000));
 assert.equal(savedFinishEvidence(saved(),now+3600000).status,"stale");
 assert.equal(savedFinishEvidence({...saved(),scheduled_at:"2026-12-31T16:02:00Z"},now).status,"unverified");
});
test("only fixed exact receipts and bounded bytes; no scans or mutations",async()=>{
 const keys=[];
 const bucket={get:async k=>{keys.push(k); return {size:10,json:async()=>saved()}}};
 const bounded=governanceReadBucket(bucket);
 await assert.rejects(bounded.get("unexpected"));
 await bounded.get("studio/state/fbs3-saved-finish-cron-v1.json");
 await assert.rejects(bounded.get("studio/state/fbs3-saved-finish-cron-v1.json"));
 assert.deepEqual(bounded.budget(),{r2Reads:1,r2Bytes:10,supabaseReads:0,providerWrites:0});
 const g=await collectQualityGovernance(bucket,{readActivity:async()=>null,readHome:async()=>null,clock:()=>now});
 assert.equal(g.budget.r2Reads,5);assert.equal(g.budget.supabaseReads,0);
 assert.equal(g.savedFinish.status,"fresh_no_candidate_observed");
 const oversized=governanceReadBucket({get:async()=>({size:8193,json:()=>{throw Error("must not decode")}})});
 await assert.rejects(oversized.get("studio/state/fbs3-saved-finish-cron-v1.json"));
});

test("bounded immutable receipt burst permits 50 exact keys, never repeats or exceeds cap",async()=>{
 const calls=[],b=governanceReadBucket({get:async key=>{calls.push(key);return {size:1,json:async()=>({})}}});
 const k=i=>"studio/state/recovery-4874/overdue-resolutions-v1/rec"+String(i).padStart(14,"0")+"/1798732800000.json";
 for(let i=0;i<50;i++)await b.get(k(i));
 await assert.rejects(b.get(k(50)));await assert.rejects(b.get(k(0)));
 assert.equal(calls.length,50);assert.equal(b.budget().supabaseReads,0);
});


import {verifyIdeaAdmissionEvents,recordIdeaArmingEvent,IDEA_ARMING_EVENTS_KEY} from "./idea-admission-event-evidence.mjs";
const eventId=i=>"rec"+String(i).padStart(14,"0");
const arming={idea_id:eventId(1),profile_id:GOVERNANCE_PROFILES[0],request_id:null,source:"library_selection_ready",selection_revision:"12345678-1234-4abc-8abc-123456789abc",armed_at:"2026-12-31T16:00:00.000001Z"};
const eventHead={schema:1,evicted:0,events:[arming]};
const promoted={idea_id:arming.idea_id,profile_id:arming.profile_id,request_id:eventId(2),content_item_id:eventId(3),fully_armed_revision:arming.selection_revision,fully_armed_at:arming.armed_at,entered_production_at:"2026-12-31T16:01:00.000000Z",output_count:6};
const proofs=(...rows)=>({schema:1,source:"canonical_promoted_write_response",within_target:rows,late:[],armed_fast_successes:[]});
test("Judy independently joins exact original arming revision and microsecond entry, not dispatch claim",()=>{
 const good=verifyIdeaAdmissionEvents(eventHead,proofs(promoted,promoted),now,GOVERNANCE_PROFILES);
 assert.equal(good.within60s,1);assert.equal(good.cases[0].elapsed_ms,59999.999);
 assert.equal(verifyIdeaAdmissionEvents(eventHead,proofs({...promoted,entered_production_at:"2026-12-31T16:01:00.000001Z"}),now,GOVERNANCE_PROFILES).late,1);
 for(const bad of [{fully_armed_revision:"other"},{fully_armed_at:"2026-12-31T16:00:00.000002Z"},{output_count:0},{profile_id:eventId(9)}]){
  const g=verifyIdeaAdmissionEvents(eventHead,proofs({...promoted,...bad}),now,GOVERNANCE_PROFILES);
  assert.equal(g.within60s,0);assert.equal(g.overdueUnverified,1);
 }
 assert.equal(verifyIdeaAdmissionEvents(eventHead,null,now,GOVERNANCE_PROFILES).overdueUnverified,1);
 assert.equal(verifyIdeaAdmissionEvents(eventHead,proofs(promoted,{...promoted,request_id:eventId(4)}),now,GOVERNANCE_PROFILES).overdueUnverified,1);
});
test("event receipt CAS emits only on first exact revision; duplicate cannot reset arming or trigger a second turn",async()=>{
 let stored=null,writes=0;
 const bucket={get:async k=>{assert.equal(k,IDEA_ARMING_EVENTS_KEY);return stored?{etag:String(writes),size:stored.length,text:async()=>stored}:null;},
 put:async(k,v,opts)=>{assert.equal(k,IDEA_ARMING_EVENTS_KEY);assert.ok(opts.onlyIf);stored=v;writes++;return {etag:String(writes)};}};
 assert.equal(await recordIdeaArmingEvent(bucket,arming),true);
 assert.equal(await recordIdeaArmingEvent(bucket,{...arming,armed_at:"2026-12-31T16:02:00Z"}),false);
 assert.equal(writes,1);assert.equal(JSON.parse(stored).events[0].armed_at,arming.armed_at);
});
