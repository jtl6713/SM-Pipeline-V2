import test from "node:test";
import assert from "node:assert/strict";
import {authorizedAgentActivityScope,summarizePriorityActivity,summarizeOverdueAccountability,readHomeAgentActivity,attachHomeAgentActivity} from "./recovery-agent-activity-home.mjs";
const now=Date.parse("2026-12-27T23:00:00Z");
const profiles=["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recpNlNn6U6eq0M9r","recgtK8Z7eNADNtVy"].map(id=>({id}));
const row=(native,at=now-1)=>({owner:"agent",epoch:2,inFlight:false,lastSlot:Math.floor(at/60000),desired:{owner:"agent",epoch:2},lastReceipt:{owner:"agent",epoch:2,slot:Math.floor(at/60000),at,outcome:"returned",native}});
test("full exact profile scope only; never read global agent receipts for filtered or partial scopes",async()=>{
 let reads=0;
 const deps={readOwner:async()=>{reads++;},readLedger:async()=>{reads++;}};
 for(const [scope,filter] of [[profiles.slice(1),{}],[profiles,{profileId:profiles[0].id}],[profiles,{platform:"Facebook"}],[profiles,{mode:"automatic"}],[profiles,{outputType:"Story"}]]){
  assert.equal(await readHomeAgentActivity({get(){}},scope,filter,now,deps),null);
 }
 assert.equal(reads,0);assert.equal(authorizedAgentActivityScope(profiles,{}),true);
});
test("latest real owner settlement is distinct from stale, blocked, mismatched and in-flight evidence",()=>{
 const live=summarizePriorityActivity("asset_ready_ideas","Ideas",row({status:"returned",examined:4,queued:2,errors:0}),now);
 assert.equal(live.status,"recent_settlement");assert.equal(live.lastInvocation.queued,2);assert.equal(live.heartbeatAt,null);
 assert.equal(summarizePriorityActivity("asset_ready_ideas","Ideas",row({status:"returned"},now-600000),now).status,"stale");
 assert.equal(summarizePriorityActivity("asset_ready_ideas","Ideas",row({status:"busy"}),now).status,"blocked_or_degraded");
 assert.equal(summarizePriorityActivity("asset_ready_ideas","Ideas",{...row({status:"returned"}),owner:"legacy"},now).lastSettledAt,null);
 assert.equal(summarizePriorityActivity("asset_ready_ideas","Ideas",{...row({status:"returned"}),inFlight:true,startedAt:now-3000},now).status,"in_flight_unsettled");
});
test("case ledger retains verification-required cases; recent bounded verified exits not counted as pending",()=>{
 const ledger={observedAt:now-60000,entries:[{id:"a",firstSeen:now-600000,state:"overdue"},{id:"b",firstSeen:now-120000,state:"verification_required"}],resolved:[{id:"c",resolvedAt:now-1000},{id:"c",resolvedAt:now-1000}]};
 const s=summarizeOverdueAccountability(ledger,now);
 assert.equal(s.open,2);assert.equal(s.awaitingVerification,1);assert.equal(s.recentVerifiedExits,1);assert.equal(s.oldestOpenSince,now-600000);
});
test("only ten bounded reads, six explicit logical responsibilities, no synthetic Factory or QA activity",async()=>{
 let reads=0;
 const data=await readHomeAgentActivity({get(){}},profiles,{},now,{readOwner:async(_,id)=>{reads++;return id==="failed"?row({status:"checked",eligible:5,examined:2,attempted:1,metadataRepaired:["one"],downstreamCompletionVerified:false}):null;},readLedger:async()=>{reads++;return {ledger:{observedAt:now-1,entries:[],resolved:[]}};},readQuality:async()=>{reads++;return null;},readBoundary:async()=>{reads++;return null;},readHeartbeat:async()=>{reads++;return null;},readFactoryTerminal:async()=>{reads++;return null;},readWatch:async()=>{reads++;return null;}});
 assert.equal(reads,10);assert.equal(data.lanes.length,6);
 assert.equal(data.lanes.find(x=>x.id==="failed").lastInvocation.downstreamCompletionVerified,false);
 assert.equal(data.lanes.find(x=>x.id==="factory").status,"separate_responsibility_not_verified");
 assert.equal(data.lanes.find(x=>x.id==="quality").status,"live_activity_unavailable");
 const old={panels:[{id:"agents",title:"Historical",note:"Recorded history.",points:[],extras:[]},{id:"production",points:[]}]};
 const report=attachHomeAgentActivity(old,data);
 assert.equal(report.panels[0].title,"Individual Agent Activity");assert.equal(report.panels[0].agentActivity,data);assert.equal(old.panels[0].title,"Historical");
 assert.equal(report.panels[1],old.panels[1]);
});


test("actual Quality scan reported separately from Factory runtime, stale scan not counted as fresh",async()=>{
 const sample={schema:1,lastAttempt:{startedAt:now-2000,settledAt:now-1000,status:"checked",repairStatus:"unknown"},
  lastScan:{checkedAt:now-1900,scanned:2,repairRequired:1,verificationRequired:1,findings:1,priorFactoryReview:0,independentlyReadyForApproval:0},
  cases:[],coverageLimited:false};
 const report=await readHomeAgentActivity({get(){}},profiles,{},now,{readOwner:async()=>null,readLedger:async()=>null,readQuality:async()=>({state:sample})});
 const quality=report.lanes.find(l=>l.id==="quality"),factory=report.lanes.find(l=>l.id==="factory");
 assert.equal(quality.status,"recent_settlement");assert.equal(quality.lastInvocation.examined,2);assert.equal(quality.heartbeatAt,now-1000);assert.equal(quality.heartbeatHealth.status,"healthy");
 assert.equal(factory.observedBy,"quality_agent");assert.equal(factory.lastSettledAt,null);assert.equal(factory.status,"separate_responsibility_not_verified");
});


test("historical quarantined slot never masquerades as a current hold; exact newer settlement required",()=>{
 const current=row({status:"returned",examined:0,queued:0,errors:0});
 const historical=current.lastSlot-500;
 const good=summarizePriorityActivity("asset_ready_ideas","Ideas",{...current,quarantinedSlot:historical},now);
 assert.equal(good.status,"recent_settlement");assert.equal(good.historicalQuarantinedSlot,historical);
 const active=summarizePriorityActivity("asset_ready_ideas","Ideas",{...current,quarantinedSlot:current.lastSlot},now);
 assert.equal(active.status,"quarantined");assert.equal(active.lastSettledAt,null);
 const mismatch=summarizePriorityActivity("asset_ready_ideas","Ideas",{...current,lastSlot:current.lastSlot+1,quarantinedSlot:historical},now);
 assert.equal(mismatch.status,"no_verified_invocation");assert.equal(mismatch.lastSettledAt,null);
 const running=summarizePriorityActivity("asset_ready_ideas","Ideas",{...current,lastSlot:current.lastSlot+1,inFlight:true,startedAt:now-1,quarantinedSlot:historical},now);
 assert.equal(running.status,"in_flight_unsettled");assert.equal(running.lastSettledAt,current.lastReceipt.at);
});

test("Home displays independently received actual coordinator heartbeat separately from owner settlement, with age",async()=>{
 const {compactCoordinatorHealth}=await import("./recovery-coordinator-health-5787.mjs");
 const hs=compactCoordinatorHealth({schema:1,agents:["past_due","failed","asset_ready_ideas","stuck_production"].map(agent=>({agent,mode:"action",status:"shadow",lastHeartbeatAt:now-3000,observedAt:now-4000}))},now-2000,now);
 const opts={readOwner:async()=>row({status:"returned"}),readLedger:async()=>null,readQuality:async()=>null,readBoundary:async()=>null,readHeartbeat:async()=>({state:hs})};
 const activity=await readHomeAgentActivity({get(){}},profiles,{},now,opts);
 const ideas=activity.lanes.find(l=>l.id==="asset_ready_ideas");
 assert.equal(ideas.heartbeatAt,now-3000);assert.equal(ideas.lastSettledAt,now-1);assert.equal(ideas.coordinatorHealth.fresh,true);
 assert.equal(activity.lanes.find(l=>l.id==="quality").heartbeatAt,null);
 const aged=await readHomeAgentActivity({get(){}},profiles,{},now+600000,opts);
 assert.equal(aged.lanes[0].coordinatorHealth.fresh,false);
});

test("authenticated Home shows real native Factory recovery separately from independent QA and coordinator heartbeat",async()=>{
 const terminal={latestAt:now-1000,fresh:true,uniqueOutputIds:3,verifiedPriorDisposition:1,retryQueued:1,unresolvedOrRouted:1,historyLimit:24};
 const report=await readHomeAgentActivity({get(){}},profiles,{},now,{readOwner:async()=>null,readLedger:async()=>null,readFactoryTerminal:async()=>terminal});
 const factory=report.lanes.find(l=>l.id==="factory");
 assert.equal(factory.owner,null);assert.equal(factory.status,"separate_responsibility_not_verified");assert.equal(factory.lastSettledAt,null);
 assert.equal(factory.terminalRecovery.unresolvedOrRouted,1);assert.equal(factory.heartbeatAt,null);
});

test("Home distinguishes journaled positive return from unknown in-flight receipt and preserves original time after reconciliation",()=>{
 const current=row({status:"returned",examined:3,queued:1,errors:0});
 const pending=summarizePriorityActivity("asset_ready_ideas","Ideas",{...current,lastSlot:current.lastSlot+1,inFlight:true,settlementRecoveryAvailable:true,startedAt:now-1000},now);
 assert.equal(pending.status,"returned_receipt_awaiting_settlement");
 const reconciled=summarizePriorityActivity("asset_ready_ideas","Ideas",{...current,settlementReconciledSlot:current.lastSlot+1,deadClaim:{releasedAt:now-5000}},now);
 assert.equal(reconciled.lastSettledAt,current.lastReceipt.at);
 assert.equal(reconciled.recoveredSettlementSlot,current.lastSlot+1);
 assert.equal(reconciled.lastDeadClaimReleaseAt,now-5000);
});

test("Factory natural idle settlement is active, stale terminal history remains unverified",async()=>{
 const terminal={latestAt:now-86400000,fresh:false,uniqueOutputIds:3,unresolvedOrRouted:1,
 invocation:{source:"natural_factory_cron",status:"returned",settledAt:now-1000,fresh:true,dispatchedProfiles:0,terminalAttempts:0}};
 const report=await readHomeAgentActivity({get(){}},profiles,{},now,{readOwner:async()=>null,readLedger:async()=>null,readFactoryTerminal:async()=>terminal});
 const factory=report.lanes.find(l=>l.id==="factory");
 assert.equal(factory.owner,"factory_approval_recovery");assert.equal(factory.status,"recent_settlement");
 assert.equal(factory.heartbeatHealth.status,"healthy");assert.equal(factory.lastSettledAt,now-1000);
 assert.equal(factory.terminalRecovery.unresolvedOrRouted,1);
});
