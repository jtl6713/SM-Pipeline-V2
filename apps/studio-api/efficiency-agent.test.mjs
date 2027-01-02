import test from "node:test";
import assert from "node:assert/strict";
import {EFFICIENCY_AGENT, classifyEfficiencyCandidate,runEfficiencyAgentEvents,runEfficiencyAgentScheduled,releaseVerifiedR2Object} from "./efficiency-agent.mjs";
const artifact={id:"duplicate",sha256:"a".repeat(64),bytes:25,original:false,irreplaceable:false};
const event={eventId:"evt1",kind:"job_private_temporary",artifact,survivor:{...artifact,id:"survivor"}};
const receipt={eventId:"evt1",artifactId:"duplicate",owner:EFFICIENCY_AGENT,dependencyFenceVerified:true,physicalReadbackVerified:true,catalogReconciliationVerified:true,bytes:25,state:"completed"};
test("idle has zero authority calls; unknown protected",async()=>{
 let n=0;const authority={claimAndRelease:async()=>{n++;return receipt;}};
 assert.equal((await runEfficiencyAgentEvents({authority})).status,"idle");
 const blocked=await runEfficiencyAgentEvents({events:[{...event,artifact:{...artifact,original:true}}],authority});
 assert.equal(blocked.blocked,1);assert.equal(n,0);
});
test("requires byte-equivalent survivor and provider publication",()=>{
 assert.equal(classifyEfficiencyCandidate({...event,kind:"intake_duplicate",survivor:{...event.survivor,sha256:"b".repeat(64)}}),"survivor_unverified");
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

import {efficiencyTick,runGuardedEfficiencyAgent,verifyEfficiencyAgentReceipt,EFFICIENCY_RECEIPT_KEY,EFFICIENCY_JUDY_KEY} from "./efficiency-agent.mjs";
function fakeEfficiencyBucket(){
 const objects=new Map(); let seq=0;
 return {objects,async get(k){return objects.get(k)||null;},async put(k,s,o){
   const old=objects.get(k);if(old?o.onlyIf?.etagMatches!==old.etag:o.onlyIf?.get?.("If-None-Match")!=="*")return null;
   const value={etag:String(++seq),size:Buffer.byteLength(s),text:async()=>s};objects.set(k,value);return value;
 }};
}
const slot=Date.parse("2026-12-31T18:01:00Z");
const idle={status:"private_temp_idle_no_release_evidence",observed_sweep:true,physical_cleanup_verified:false,examined:0,released:0,blocked:0,files_removed:0,bytes_removed:0};
test("guarded Efficiency and Judy slots are fresh and distinct",()=>{
 assert.equal(efficiencyTick({cron:"* * * * *",scheduledMs:slot,nowMs:slot+100}),true);
 assert.equal(efficiencyTick({cron:"* * * * *",scheduledMs:slot,nowMs:slot+60000}),false);
 assert.equal(efficiencyTick({cron:"* * * * *",scheduledMs:slot,nowMs:slot+100,offset:2}),false);
});
test("autonomous receipt is idempotent; Judy verifies heartbeat without claiming deletion",async()=>{
 const bucket=fakeEfficiencyBucket();let calls=0;
 const args={bucket,scheduledMs:slot,now:()=>slot+100,observeNative:async()=>{calls++;return idle;}};
 assert.equal((await runGuardedEfficiencyAgent(args)).status,"receipt_recorded");
 assert.equal((await runGuardedEfficiencyAgent(args)).status,"already_observed");
 assert.equal(calls,1);
 const q=await verifyEfficiencyAgentReceipt({bucket,scheduledMs:slot+60000,now:()=>slot+60100});
 assert.equal(q.receipt.status,"autonomous_receipt_observed");
 assert.equal(q.receipt.native_physical_cleanup_reported,false);
 assert.equal(q.receipt.independent_provider_deletion_verified,false);
 assert.equal(bucket.objects.size,2);
 const stale=await verifyEfficiencyAgentReceipt({bucket,scheduledMs:slot+600000,now:()=>slot+600100});
 assert.equal(stale.receipt.status,"stale_or_invalid");
});
test("invalid native result never writes an execution receipt",async()=>{
 const bucket=fakeEfficiencyBucket();
 const r=await runGuardedEfficiencyAgent({bucket,scheduledMs:slot,now:()=>slot+100,observeNative:async()=>({...idle,physical_cleanup_verified:true})});
 assert.equal(r.status,"invalid_native_evidence");assert.equal(bucket.objects.size,0);
});

import {validateCloudCandidateClaim,verifyEfficiencyCloudOutcome} from "./efficiency-agent.mjs";
const d="d".repeat(64),t=1798810000000;
const cloud={schema:2,eventId:"cloud1",kind:"superseded_preview",ownerId:"recFixture",producerReceiptSha256:d,publicationVerified:true,
 artifact:{...artifact,provider:"r2",providerId:"studio/previews/recFixture/jobs/old.mp4",providerRevision:"etag-old",role:"superseded_preview_revision"},
 survivor:{...artifact,id:"survivor",provider:"r2",providerId:"studio/previews/recFixture/current.mp4",providerRevision:"etag-current",role:"retained_current_preview"}};
function claimFor(e=cloud){return {schema:2,eventId:e.eventId,owner:EFFICIENCY_AGENT,ownerId:e.ownerId,producerReceiptSha256:e.producerReceiptSha256,manifestDigest:d,
 artifact:e.artifact,survivor:e.survivor,fenceId:"fence1",fenceEpoch:1,observedAt:t-100,expiresAt:t+1000,
 dependencyCoverageDigest:d,dependencyCoverageComplete:true,acquisitionFenceVerified:true,exclusiveFenceVerified:true,canonicalCasVerified:true,disposableVerified:true,
 hold:false,original:false,irreplaceable:false,sharedItem4:false,currentPreview:false,canonicalDelivery:false,activeDependency:false,providerIdentityVerified:true,survivorIdentityVerified:true,
 publicationReceiptSha256:d,independentPublicationVerified:true,
 publicationProof:{ownerId:e.ownerId,receiptSha256:d,dispatchReceiptSha256:"b".repeat(64),profileId:"profileFixture",
 platform:"youtube",remoteId:"remoteFixture",canonicalOwnerVerified:true,publishedArtifact:e.survivor},
 recoveryManifestSha256:d,recoveryCopyVerified:true,retainedDriveFinalVerified:true,
 retainedDriveFinal:{...artifact,id:"drive-final",provider:"google_drive",providerId:"drive_final_fixture",providerRevision:"3",role:"retained_final"},
 providerWriteFenceVerified:true,providerWriteFenceDigest:d,inflightProviderWrites:0,recreationFenced:true,conditionalProviderVerified:true};}
function receiptFor(e=cloud,c=claimFor(e)){return {...receipt,eventId:e.eventId,artifactId:e.artifact.id,manifestDigest:c.manifestDigest,fenceId:c.fenceId,fenceEpoch:c.fenceEpoch,attemptDigest:d,
 artifact:e.artifact,survivor:e.survivor,survivorVerified:true,newIntentVerified:true,providerOutcome:e.artifact.provider==="r2"?"absent":"recoverably_trashed",
 executorReceiptSha256:d,intentCommittedAt:t-50,finishedAt:t-1,retainedDriveFinal:c.retainedDriveFinal,
 ...(e.artifact.provider==="google_drive"?{providerOutcomeRevision:"2"}:{}),
 publicationReceiptSha256:c.publicationReceiptSha256,publicationDispatchReceiptSha256:c.publicationProof?.dispatchReceiptSha256};}
test("cloud admission requires exact producer identity, retains current, excludes Item4 and cross-owner preview",()=>{
 assert.equal(classifyEfficiencyCandidate(cloud),"candidate");
 for(const a of [{providerId:"studio/previews/recFixture/current.mp4"},{providerId:"studio/previews/item4/jobs/old.mp4"},{providerId:"studio/previews/recFixture/jobs/../old.mp4"},{providerRevision:null},{role:"retained_final"}])
  assert.notEqual(classifyEfficiencyCandidate({...cloud,artifact:{...cloud.artifact,...a}}),"candidate");
 assert.notEqual(classifyEfficiencyCandidate({...cloud,survivor:{...cloud.survivor,providerId:"studio/previews/recOther/current.mp4"}}),"candidate");
 assert.notEqual(classifyEfficiencyCandidate({...cloud,schema:1}),"candidate");
 assert.notEqual(classifyEfficiencyCandidate({...event,kind:"intake_duplicate"}),"candidate");
});
test("cloud claim is candidate-specific, fresh, complete and fenced; no missing evidence defaults",()=>{
 assert.equal(validateCloudCandidateClaim(cloud,claimFor(),t),true);
 for(const change of [{eventId:"other"},{ownerId:"other"},{producerReceiptSha256:"e".repeat(64)},{dependencyCoverageComplete:false},{acquisitionFenceVerified:false},{exclusiveFenceVerified:false},{canonicalCasVerified:false},{hold:true},{sharedItem4:true},{currentPreview:true},{canonicalDelivery:true},{activeDependency:true},{providerIdentityVerified:false},{survivorIdentityVerified:false},{independentPublicationVerified:false},{recoveryCopyVerified:false},{retainedDriveFinalVerified:false},{observedAt:t-60001},{expiresAt:t},{artifact:{...cloud.artifact,providerRevision:"changed"}}])
  assert.equal(validateCloudCandidateClaim(cloud,{...claimFor(),...change},t),false);
});
test("unregistered authority or incomplete claim cannot execute cloud release",async()=>{
 let mutations=0;
 const release=async()=>{mutations++;return receiptFor();};
 assert.equal((await runEfficiencyAgentEvents({events:[cloud],authority:{claimAndRelease:release},now:()=>t})).deferred,1);
 assert.equal((await runEfficiencyAgentEvents({events:[cloud],authority:{readExactClaim:async()=>({...claimFor(),dependencyCoverageComplete:false}),claimAndRelease:release},now:()=>t})).deferred,1);
 assert.equal(mutations,0);
});
test("exact claim reaches existing executor once; alias and mismatched receipt cannot double count",async()=>{
 let reads=0,writes=0;
 const authority={readExactClaim:async(e)=>{reads++;return claimFor(e);},claimAndRelease:async(e,c)=>{writes++;return receiptFor(e,c);}};
 const out=await runEfficiencyAgentEvents({events:[cloud,{...cloud,eventId:"cloud2"}],authority,now:()=>t});
 assert.equal(out.released,1);assert.equal(out.blocked,1);assert.equal(out.bytes_reconciled,25);assert.equal(reads,1);assert.equal(writes,1);
 const bad=await runEfficiencyAgentEvents({events:[cloud,{...cloud,eventId:"cloud3"}],authority:{...authority,claimAndRelease:async(e,c)=>({...receiptFor(e,c),newIntentVerified:false})},now:()=>t});
 assert.equal(bad.released,0);assert.equal(bad.deferred,1);
});
test("Drive duplicate must have exact distinct survivor, and recoverable trash is not absence",async()=>{
 const e={...cloud,kind:"intake_duplicate",artifact:{...cloud.artifact,provider:"google_drive",providerId:"drive_old_fixture",providerRevision:"1",role:"disposable_working_copy"},
 survivor:{...cloud.survivor,provider:"google_drive",providerId:"drive_keep_fixture",providerRevision:"2",role:"retained_final"}};
 assert.equal(classifyEfficiencyCandidate(e),"candidate");
 assert.equal(validateCloudCandidateClaim(e,claimFor(e),t),true);
 const o=await runEfficiencyAgentEvents({events:[e],authority:{readExactClaim:async()=>claimFor(e),claimAndRelease:async()=>({...receiptFor(e),providerOutcome:"absent"})},now:()=>t});
 assert.equal(o.released,0);assert.equal(o.deferred,1);
});

test("R2 exact write exclusion and no in-flight writes are required; Drive needs conditional provider",()=>{
 for(const change of [{providerWriteFenceVerified:false},{providerWriteFenceDigest:null},{inflightProviderWrites:1},{recreationFenced:false},{retainedDriveFinal:null}])
   assert.equal(validateCloudCandidateClaim(cloud,{...claimFor(),...change},t),false);
 assert.notEqual(classifyEfficiencyCandidate({...cloud,ownerId:"anotherOwner"}),"candidate");
 const e={...cloud,kind:"intake_duplicate",artifact:{...cloud.artifact,provider:"google_drive",providerId:"drive_old_fixture",providerRevision:"1",role:"disposable_working_copy"},
 survivor:{...cloud.survivor,provider:"google_drive",providerId:"drive_keep_fixture",providerRevision:"2",role:"retained_final"}};
 assert.equal(validateCloudCandidateClaim(e,{...claimFor(e),conditionalProviderVerified:false},t),false);
});
function judyFixture(e=cloud){
 const c=claimFor(e),r=receiptFor(e,c);
 let reads=0,records=0;
 const retained=a=>({...a,state:"retained"});
 const provider=new Map([[e.artifact.providerId,e.artifact.provider==="r2"?null:{...e.artifact,providerRevision:"2",state:"recoverably_trashed"}],
 [e.survivor.providerId,retained(e.survivor)],[c.retainedDriveFinal.providerId,retained(c.retainedDriveFinal)]]);
 const authority={readCommittedExecution:async(id)=>{reads++;assert.equal(id,e.eventId);return {event:e,claim:c,receipt:r};},
 recordIndependentReceipt:async(p)=>{assert.equal(p.owner,"Judy");assert.equal(p.attemptDigest,r.attemptDigest);records++;return records===1?"new":"already_verified";}};
 return {c,r,provider,authority,readProvider:async({providerId})=>provider.get(providerId),now:()=>t,counts:()=>({reads,records})};
}
test("Judy exact provider readback independently verifies R2 absence and both survivors, deduplicates",async()=>{
 const f=judyFixture();
 const idle=await verifyEfficiencyCloudOutcome(f);
 assert.equal(idle.status,"idle");assert.deepEqual(f.counts(),{reads:0,records:0});
 const first=await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId});
 assert.equal(first.status,"verified");assert.equal(first.verified,1);assert.equal(first.bytes,25);assert.equal(first.providerCalls,3);
 const replay=await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId});
 assert.equal(replay.status,"already_verified");assert.equal(replay.verified,0);assert.equal(replay.bytes,0);
});
test("Judy fails closed on present candidate, missing survivor, changed final and uncommitted intent",async()=>{
 for(const [key,value,status] of [[cloud.artifact.providerId,{...cloud.artifact,state:"retained"},"candidate_outcome_unverified"],
 [cloud.survivor.providerId,null,"survivor_unverified"],[claimFor().retainedDriveFinal.providerId,null,"retained_final_unverified"]]){
  const f=judyFixture();f.provider.set(key,value);
  const result=await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId});
  assert.equal(result.status,status);assert.equal(result.verified,0);assert.equal(f.counts().records,0);
 }
 const f=judyFixture();f.r.newIntentVerified=false;
 const result=await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId});
 assert.equal(result.status,"execution_unverified");assert.equal(result.providerCalls,0);
});
test("Judy rejects Drive absence in place of recoverable trash and never counts provider failure",async()=>{
 const e={...cloud,kind:"intake_duplicate",artifact:{...cloud.artifact,provider:"google_drive",providerId:"drive_old_fixture",providerRevision:"1",role:"disposable_working_copy"},
 survivor:{...cloud.survivor,provider:"google_drive",providerId:"drive_keep_fixture",providerRevision:"2",role:"retained_final"}};
 const f=judyFixture(e);f.provider.set(e.artifact.providerId,null);
 assert.equal((await verifyEfficiencyCloudOutcome({...f,eventId:e.eventId})).status,"candidate_outcome_unverified");
 const failure=await verifyEfficiencyCloudOutcome({...f,eventId:e.eventId,readProvider:async()=>{throw Error("transport");}});
 assert.equal(failure.status,"independent_readback_unavailable");assert.equal(failure.verified,0);assert.equal(f.counts().records,0);
});

import {createEfficiencyCloudJudyReceiptStore} from "./efficiency-agent.mjs";
function storedJudyProof(){
 const f=judyFixture();let captured;
 f.authority.recordIndependentReceipt=async p=>{captured=p;return "new";};
 return {f,async proof(){await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId});return captured;}};
}
test("Judy durable receipt CAS deduplicates across event aliases and revisions",async()=>{
 const p=await storedJudyProof().proof(),bucket=fakeEfficiencyBucket();
 const store=createEfficiencyCloudJudyReceiptStore({bucket});
 assert.equal(await store.recordIndependentReceipt(p),"new");
 assert.equal(await store.recordIndependentReceipt({...p,observedAt:p.observedAt+10}),"already_verified");
 assert.equal(await store.recordIndependentReceipt({...p,eventId:"alias"}),"receipt_identity_conflict");
 assert.equal(await store.recordIndependentReceipt({...p,artifact:{...p.artifact,providerRevision:"new-revision"}}),"receipt_identity_conflict");
 assert.equal(bucket.objects.size,1);
});
test("Judy durable receipt concurrent writers count one only; no retry on ambiguous put",async()=>{
 const p=await storedJudyProof().proof(),bucket=fakeEfficiencyBucket();
 const a=createEfficiencyCloudJudyReceiptStore({bucket}),b=createEfficiencyCloudJudyReceiptStore({bucket});
 assert.deepEqual((await Promise.all([a.recordIndependentReceipt(p),b.recordIndependentReceipt(p)])).sort(),["already_verified","new"]);
 const other=fakeEfficiencyBucket(),put=other.put.bind(other);let writes=0;
 other.put=async(...args)=>{writes++;await put(...args);throw Error("lost response");};
 const store=createEfficiencyCloudJudyReceiptStore({bucket:other});
 assert.equal(await store.recordIndependentReceipt(p),"receipt_acceptance_ambiguous");
 assert.equal(writes,1);
 assert.equal(await store.recordIndependentReceipt(p),"already_verified");
 assert.equal(writes,1);
});
test("Judy real receipt store binds to existing verifier and never writes failed provider proof",async()=>{
 const f=judyFixture(),bucket=fakeEfficiencyBucket();
 Object.assign(f.authority,createEfficiencyCloudJudyReceiptStore({bucket}));
 f.provider.set(cloud.survivor.providerId,null);
 assert.equal((await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId})).status,"survivor_unverified");
 assert.equal(bucket.objects.size,0);
 f.provider.set(cloud.survivor.providerId,{...cloud.survivor,state:"retained"});
 assert.equal((await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId})).status,"verified");
 const replay=await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId});
 assert.equal(replay.status,"already_verified");assert.equal(replay.bytes,0);
 assert.equal(bucket.objects.size,1);
});

test("Judy durable store projects only exact receipt fields",async()=>{
 const p=await storedJudyProof().proof(),bucket=fakeEfficiencyBucket(),store=createEfficiencyCloudJudyReceiptStore({bucket});
 assert.equal(await store.recordIndependentReceipt({...p,extra:"omit",artifact:{...p.artifact,extra:"omit"}}),"new");
 const raw=await [...bucket.objects.values()][0].text(),saved=JSON.parse(raw);
 assert.equal(saved.extra,undefined);assert.equal(saved.artifact.extra,undefined);
 assert.equal(saved.artifact.providerId,p.artifact.providerId);
});

import {createEfficiencyCloudProviderReader} from "./efficiency-agent.mjs";
test("Judy exact R2 provider reader uses native SHA and version, not ETag or custom metadata",async()=>{
 const calls=[];
 const actual={key:cloud.survivor.providerId,version:"native-version-1",etag:"not-the-version",size:25,
   checksums:{sha256:new Uint8Array(32).fill(0xaa).buffer}};
 const read=createEfficiencyCloudProviderReader({bucket:{head:async key=>{calls.push(key);return key===cloud.artifact.providerId?null:actual;}}});
 assert.equal(await read({provider:"r2",providerId:cloud.artifact.providerId}),null);
 assert.deepEqual(await read({provider:"r2",providerId:cloud.survivor.providerId}),
  {provider:"r2",providerId:cloud.survivor.providerId,providerRevision:"native-version-1",sha256:"a".repeat(64),bytes:25,state:"retained"});
 actual.checksums={md5:new Uint8Array(16).buffer};actual.customMetadata={sha256:"a".repeat(64)};
 await assert.rejects(read({provider:"r2",providerId:cloud.survivor.providerId}),/native_sha256_missing/);
 await assert.rejects(read({provider:"r2",providerId:"studio/previews/item4/jobs/anything.mp4"}),/reader_unavailable/);
 assert.equal(calls.length,3);
 const unavailable=createEfficiencyCloudProviderReader({bucket:{head:async()=>undefined}});
 await assert.rejects(unavailable({provider:"r2",providerId:cloud.artifact.providerId}),/identity_unverified/);
});
test("Judy Drive exact metadata requires native SHA, MD5, size, version and explicit recoverable trash",async()=>{
 const a=claimFor().retainedDriveFinal;
 const metadata={id:a.providerId,version:"3",size:"25",sha256Checksum:a.sha256,md5Checksum:"b".repeat(32),trashed:false,explicitlyTrashed:false,mimeType:"video/mp4"};
 let count=0;
 const read=createEfficiencyCloudProviderReader({readDriveMetadata:async(id,fields)=>{count++;assert.equal(id,a.providerId);assert.equal(fields,"id,version,size,sha256Checksum,md5Checksum,trashed,explicitlyTrashed,mimeType");return metadata;}});
 assert.equal((await read({provider:"google_drive",providerId:a.providerId})).state,"retained");
 metadata.trashed=true;
 assert.equal((await read({provider:"google_drive",providerId:a.providerId})).state,"parent_trashed");
 metadata.explicitlyTrashed=true;
 assert.equal((await read({provider:"google_drive",providerId:a.providerId})).state,"recoverably_trashed");
 delete metadata.sha256Checksum;
 await assert.rejects(read({provider:"google_drive",providerId:a.providerId}),/identity_unverified/);
 assert.equal(count,4);
 const missing=createEfficiencyCloudProviderReader({readDriveMetadata:async()=>null});
 await assert.rejects(missing({provider:"google_drive",providerId:a.providerId}),/identity_unverified/);
});
test("Judy provider adapter integrates with exact outcome and immutable receipt store",async()=>{
 const f=judyFixture(),bucket=fakeEfficiencyBucket();
 Object.assign(f.authority,createEfficiencyCloudJudyReceiptStore({bucket}));
 const r2={head:async key=>key===cloud.artifact.providerId?null:{key,version:cloud.survivor.providerRevision,size:25,checksums:{sha256:new Uint8Array(32).fill(0xaa).buffer}}};
 const final=claimFor().retainedDriveFinal;
 const readProvider=createEfficiencyCloudProviderReader({bucket:r2,readDriveMetadata:async id=>({id,version:final.providerRevision,size:"25",sha256Checksum:final.sha256,md5Checksum:"b".repeat(32),trashed:false,explicitlyTrashed:false,mimeType:"video/mp4"})});
 const proof=await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId,readProvider});
 assert.equal(proof.status,"verified");assert.equal(proof.providerCalls,3);assert.equal(bucket.objects.size,1);
 const replay=await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId,readProvider});
 assert.equal(replay.verified,0);assert.equal(replay.bytes,0);
});


test("output-only publication receipts and wrong revision cannot authorize cloud cleanup",async()=>{
 const c=claimFor(),q=c.publicationProof;
 for(const publicationProof of [undefined,{...q,ownerId:"otherOwner"},{...q,receiptSha256:"f".repeat(64)},
   {...q,dispatchReceiptSha256:null},{...q,canonicalOwnerVerified:false},{...q,remoteId:""},
   {...q,publishedArtifact:{...q.publishedArtifact,providerRevision:"another-revision"}},
   {...q,publishedArtifact:{...q.publishedArtifact,sha256:"c".repeat(64)}}]){
   let calls=0;
   const result=await runEfficiencyAgentEvents({events:[cloud],now:()=>t,authority:{
     readExactClaim:async()=>({...c,publicationProof}),claimAndRelease:async()=>{calls++;return receiptFor();}}});
   assert.equal(result.deferred,1);assert.equal(calls,0);
 }
 assert.equal(validateCloudCandidateClaim(cloud,{...c,publicationProof:{...q,publishedArtifact:c.retainedDriveFinal}},t),true);
});
test("Judy rejects an executor receipt not bound to the exact publication dispatch",async()=>{
 for(const field of ["publicationReceiptSha256","publicationDispatchReceiptSha256"]){
   const f=judyFixture();f.r[field]="e".repeat(64);
   const result=await verifyEfficiencyCloudOutcome({...f,eventId:cloud.eventId});
   assert.equal(result.status,"execution_unverified");assert.equal(result.providerCalls,0);
 }
});

test("Judy requires an exact explicitly trashed Drive post-mutation version, not parent trash or a later version",async()=>{
 const e={...cloud,kind:"intake_duplicate",artifact:{...cloud.artifact,provider:"google_drive",providerId:"drive_old_fixture",providerRevision:"1",role:"disposable_working_copy"},
 survivor:{...cloud.survivor,provider:"google_drive",providerId:"drive_keep_fixture",providerRevision:"2",role:"retained_final"}};
 for(const version of [undefined,"1","0","invalid","9223372036854775808"]){
   const f=judyFixture(e);f.r.providerOutcomeRevision=version;
   const result=await verifyEfficiencyCloudOutcome({...f,eventId:e.eventId});
   assert.equal(result.status,"execution_unverified");assert.equal(result.providerCalls,0);
 }
 for(const change of [{providerRevision:"3"},{state:"parent_trashed"}]){
   const f=judyFixture(e);f.provider.set(e.artifact.providerId,{...f.provider.get(e.artifact.providerId),...change});
   const result=await verifyEfficiencyCloudOutcome({...f,eventId:e.eventId});
   assert.equal(result.status,"candidate_outcome_unverified");assert.equal(f.counts().records,0);
 }
 const f=judyFixture(e),bucket=fakeEfficiencyBucket(),store=createEfficiencyCloudJudyReceiptStore({bucket});
 Object.assign(f.authority,store);
 assert.equal((await verifyEfficiencyCloudOutcome({...f,eventId:e.eventId})).status,"verified");
 const saved=JSON.parse(await [...bucket.objects.values()][0].text());
 assert.equal(saved.providerOutcomeRevision,"2");
 assert.equal(await store.recordIndependentReceipt({...saved,providerOutcomeRevision:"3"}),"receipt_identity_conflict");
 assert.equal((await verifyEfficiencyCloudOutcome({...f,eventId:e.eventId})).status,"already_verified");
});
test("Drive reader rejects missing explicit trash evidence or a contradictory flag",async()=>{
 const a=claimFor().retainedDriveFinal;
 const metadata={id:a.providerId,version:"3",size:"25",sha256Checksum:a.sha256,md5Checksum:"b".repeat(32),trashed:false,mimeType:"video/mp4"};
 const read=createEfficiencyCloudProviderReader({readDriveMetadata:async()=>metadata});
 await assert.rejects(read({provider:"google_drive",providerId:a.providerId}),/identity_unverified/);
 metadata.explicitlyTrashed=true;
 await assert.rejects(read({provider:"google_drive",providerId:a.providerId}),/identity_unverified/);
});

test("cloud batch protects any candidate also named as a retained survivor before authority access",async()=>{
 const a={...cloud,kind:"intake_duplicate",artifact:{...cloud.artifact,provider:"google_drive",providerId:"drive_old_fixture",providerRevision:"1",role:"disposable_working_copy"},
  survivor:{...cloud.survivor,provider:"google_drive",providerId:"drive_keep_fixture",providerRevision:"2",role:"retained_final"}};
 const b={...a,eventId:"cloud2",artifact:{...a.survivor,role:"disposable_working_copy"},survivor:{...a.survivor,id:"other-final",providerId:"drive_other_fixture"}};
 assert.equal(classifyEfficiencyCandidate(a),"candidate");
 assert.equal(classifyEfficiencyCandidate(b),"candidate");
 for(const events of [[a,b],[b,a]]){
  let calls=0;
  const out=await runEfficiencyAgentEvents({events,authority:{readExactClaim:async()=>{calls++;},claimAndRelease:async()=>{calls++;}},now:()=>t});
  assert.equal(out.status,"conflicting_batch_identity");assert.equal(out.blocked,2);assert.equal(out.released,0);assert.equal(calls,0);
 }
});
test("cloud batch rejects contradictory event or provider aliases without first-entry mutation",async()=>{
 const conflicts=[
  {...cloud,producerReceiptSha256:"e".repeat(64)},
  {...cloud,eventId:"cloud2",artifact:{...cloud.artifact,providerRevision:"different"}},
  {...cloud,eventId:"cloud2",artifact:{...cloud.artifact,original:true}},
  {...cloud,eventId:"cloud2",survivor:{...cloud.survivor,providerRevision:"different"}},
  {...event,eventId:cloud.eventId}
 ];
 for(const conflict of conflicts){
  let calls=0;
  const out=await runEfficiencyAgentEvents({events:[cloud,conflict],authority:{readExactClaim:async()=>{calls++;},claimAndRelease:async()=>{calls++;}},now:()=>t});
  assert.equal(out.status,"conflicting_batch_identity");assert.equal(out.blocked,2);assert.equal(out.released,0);assert.equal(calls,0);
 }
});
