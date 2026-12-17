import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PRODUCTION_AGENT_PROFILE_IDS,exactProductionAgentProfiles,scopedProductionPair,sanitizeProductionAgentEvaluation} from './recovery-priority-production-contract.mjs';
const ids=[...PRODUCTION_AGENT_PROFILE_IDS];
const base={status:'adapter_evaluated',scanned:2,examined:1,attempted:1,confirmedPromoted:1,deferred:0,scopeWithheld:0,healthDeferred:false};
test('agent profile authorization is exactly the four active authorizations, and pair must agree',()=>{
 assert.equal(exactProductionAgentProfiles(ids),true);assert.equal(exactProductionAgentProfiles([...ids,ids[0]]),false);
 assert.equal(exactProductionAgentProfiles([ids[0],ids[1],ids[2],ids[0]]),false);
 assert.equal(scopedProductionPair(ids,[ids[0]],[ids[0]]),ids[0]);
 for(const [i,p] of [[[],[ids[0]]],[[ids[0]],[ids[1]]],[[ids[0],ids[1]],[ids[0]]],[['rec00000000000000'],['rec00000000000000']]])assert.equal(scopedProductionPair(ids,i,p),null);
});
test('receipt cannot certify an absent/incomplete scan or duplicate producer attempt',()=>{
 assert.deepEqual(sanitizeProductionAgentEvaluation(base),base);
 assert.deepEqual(sanitizeProductionAgentEvaluation({status:'scan_unavailable'}),{status:'scan_unavailable'});
 for(const x of [{status:'adapter_returned'},{...base,scanned:25},{...base,examined:3},{...base,attempted:2},{...base,confirmedPromoted:2},{...base,deferred:1},{...base,healthDeferred:null}])assert.equal(sanitizeProductionAgentEvaluation(x).status,'unverified');
 assert.deepEqual(sanitizeProductionAgentEvaluation({status:'adapter_evaluated',scanned:0,examined:0,attempted:0,confirmedPromoted:0,deferred:0,scopeWithheld:0,healthDeferred:false}),{status:'adapter_evaluated',scanned:0,examined:0,attempted:0,confirmedPromoted:0,deferred:0,scopeWithheld:0,healthDeferred:false});
});
test('source adapter preflights authorization before ownership and requests only the existing guarded producer evaluation',()=>{
 const s=fs.readFileSync(new URL('./recovery-priority-adapters.mjs',import.meta.url),'utf8').split('export async function runRecoveryPriorityProduction')[1];
 assert.ok(s.indexOf('if(actor===\'agent\')try{if(!await verifyAgentAuthorization())')<s.indexOf("runPriorityAdmission(env.STUDIO_MEDIA,'stuck_production'"));
 assert.match(s,/if\(!await verifyAgentAuthorization\(\)\)return \{status:'scope_or_health_unverified'\}/);
 assert.match(s,/guardedSelectedPhotoOnly:true,\s*agentRecoveryProfiles:PRODUCTION_AGENT_PROFILE_IDS/);
 const f=fs.readFileSync(new URL('./worker-functions-03.mjs',import.meta.url),'utf8').split('export async function studioHealPromotedMissingFanout')[1].split('/*__STUDIO_WORKER_END:studioHealPromotedMissingFanout__*/')[0];
 assert.match(f,/if\(!scanVerified\)return \{status:'scan_unavailable'\}/);
 assert.match(f,/scopedProductionPair\(agentRecoveryProfiles,f\(idea,'Content_Profile'\),f\(parent,'Content_Profile'\)\)/);
 assert.match(f,/scopedProductionPair\(agentRecoveryProfiles,f\(currentIdea,'Content_Profile'\),f\(currentParent,'Content_Profile'\)\)/);
 assert.match(f,/if\(agentEvaluation\)agentEvaluation\.confirmedPromoted\+\+/);
 assert.match(f,/attemptedSubmitted\?1:0/);
 assert.match(f,/if \(guardedSelectedPhotoOnly\).*return \[\]/);
});

test('gate distinguishes agent scan unavailability and exact receipts from a legacy adapter return',async()=>{
 const {nativePriorityReceipt}=await import('./recovery-priority-admission.mjs');
 assert.deepEqual(nativePriorityReceipt('stuck_production','legacy',{status:'adapter_returned'}),{status:'adapter_returned'});
 assert.deepEqual(nativePriorityReceipt('stuck_production','agent',{status:'adapter_returned'}),{status:'unverified'});
 assert.deepEqual(nativePriorityReceipt('stuck_production','agent',{status:'scan_unavailable'}),{status:'scan_unavailable'});
 assert.deepEqual(nativePriorityReceipt('stuck_production','agent',base),base);
});
