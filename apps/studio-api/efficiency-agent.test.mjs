import test from "node:test";
import assert from "node:assert/strict";
import {EFFICIENCY_AGENT, classifyEfficiencyCandidate,runEfficiencyAgentEvents,runEfficiencyAgentScheduled,releaseVerifiedR2Object} from "./efficiency-agent.mjs";
const artifact={id:"duplicate",sha256:"a".repeat(64),bytes:25,original:false,irreplaceable:false};
const event={eventId:"evt1",kind:"intake_duplicate",artifact,survivor:{...artifact,id:"survivor"}};
const receipt={eventId:"evt1",artifactId:"duplicate",owner:EFFICIENCY_AGENT,dependencyFenceVerified:true,physicalReadbackVerified:true,catalogReconciliationVerified:true,bytes:25,state:"completed"};
test("idle has zero authority calls; unknown protected",async()=>{
 let n=0;const authority={claimAndRelease:async()=>{n++;return receipt;}};
 assert.equal((await runEfficiencyAgentEvents({authority})).status,"idle");
 const blocked=await runEfficiencyAgentEvents({events:[{...event,artifact:{...artifact,original:true}}],authority});
 assert.equal(blocked.blocked,1);assert.equal(n,0);
});
test("requires byte-equivalent survivor and provider publication",()=>{
 assert.equal(classifyEfficiencyCandidate({...event,survivor:{...event.survivor,sha256:"b".repeat(64)}}),"survivor_unverified");
 assert.equal(classifyEfficiencyCandidate({...event,kind:"published_output_copy"}),"publication_unverified");
});
test("exact completed durable receipt only; repeated event deduplicated",async()=>{
 let n=0;const result=await runEfficiencyAgentEvents({events:[event,event],authority:{claimAndRelease:async()=>{n++;return receipt;}}});
 assert.equal(n,1);assert.equal(result.released,1);assert.equal(result.bytes_reconciled,25);
});
test("ambiguous or incomplete receipt stops the batch; never reports release",async()=>{
 let n=0;const result=await runEfficiencyAgentEvents({events:[event,{...event,eventId:"evt2"}],authority:{claimAndRelease:async()=>{n++;return {...receipt,catalogReconciliationVerified:false};}}});
 assert.equal(n,1); assert.equal(result.released,0);assert.equal(result.status,"pending_authority_or_receipt");
});
test("scheduled ownership keeps one existing bounded adapter call; not reclamation proof",async()=>{
 let n=0;const result=await runEfficiencyAgentScheduled({release:async({limit})=>{n++;assert.equal(limit,8);return {ok:true,dry_run:true,released:[{}]};}});
 assert.equal(n,1);assert.equal(result.owner,EFFICIENCY_AGENT);assert.equal(result.dry_run,true);assert.equal(result.physical_reclamation_verified,false);
});

test("R2 unavailable lookup must never call delete or report absence",async()=>{
 let deletes=0;await assert.rejects(releaseVerifiedR2Object({head:async()=>{throw Error("unavailable");},delete:async()=>{deletes++;}},"exact"),/unavailable/);assert.equal(deletes,0);
});
test("R2 requires verified absence after delete and distinguishes preexisting absence",async()=>{
 let deletes=0;await assert.rejects(releaseVerifiedR2Object({head:async()=>({size:1}),delete:async()=>{deletes++;}},"exact"),/readback/);
 assert.equal(deletes,1);assert.equal(await releaseVerifiedR2Object({head:async()=>null,delete:async()=>{deletes++;}},"exact"),"missing");assert.equal(deletes,1);
 let first=true;assert.equal(await releaseVerifiedR2Object({head:async()=>{if(first){first=false;return {size:1};}return null;},delete:async()=>{deletes++;}},"exact"),"deleted");
});
