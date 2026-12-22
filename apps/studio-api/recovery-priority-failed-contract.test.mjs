import test from 'node:test';
import assert from 'node:assert/strict';
import {FAILED_TRANSFER_PROTOCOL,failedTransferProtocolAllowed,failedLegacyTransferReady,unarmedFailedDenial} from './recovery-priority-failed-contract.mjs';
const slot=29965900,scheduledAt=slot*60000,receipt={
 slot:slot-1,at:scheduledAt-5000,owner:'legacy',epoch:1,outcome:'returned',
 native:{status:'checked',eligible:0,examined:0,attempted:0,metadataRepaired:[],downstreamCompletionVerified:false}
};
const state={owner:'legacy',epoch:1,inFlight:false,lastSlot:slot-1,lastReceipt:receipt};
test('exact dedicated protocol only',()=>{
 assert.equal(failedTransferProtocolAllowed(FAILED_TRANSFER_PROTOCOL),true);
 for(const value of [null,'','past-due-readiness-agent-epoch2-v1','FAILED-PHOTO-ROUTE-AGENT-EPOCH2-V1',true])assert.equal(failedTransferProtocolAllowed(value),false);
});
test('only settled immediately preceding natural legacy slot can transfer',()=>{
 assert.equal(failedLegacyTransferReady(state,scheduledAt),true);
 for(const patch of [{owner:'agent'},{epoch:2},{inFlight:true},{inFlight:null},{lastSlot:slot-6},{lastReceipt:null}])assert.equal(failedLegacyTransferReady({...state,...patch},scheduledAt),false);
 for(const patch of [{slot:slot-6},{owner:'agent'},{epoch:2},{outcome:'blocked_before_execution'},{at:scheduledAt},{at:scheduledAt-61000},{native:{status:'scope_or_health_unverified'}},{native:{status:'checked',downstreamCompletionVerified:true}}])assert.equal(failedLegacyTransferReady({...state,lastReceipt:{...receipt,...patch}},scheduledAt),false);
 assert.equal(failedLegacyTransferReady(state,scheduledAt+60000),false);
});
test('unarmed target only receives existing owner denial',()=>{
 assert.deepEqual(unarmedFailedDenial(state),{status:'not_owner',owner:'legacy',epoch:1});
 assert.deepEqual(unarmedFailedDenial(null),{status:'not_owner',owner:null,epoch:null});
});
