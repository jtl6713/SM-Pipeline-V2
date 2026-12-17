import test from 'node:test';
import assert from 'node:assert/strict';
import {openIdeasAgentWatchWindow} from './recovery-priority-admission.mjs';
const at=Date.parse('2026-12-17T20:45:00Z');
const bucket=(owner='agent',epoch=2)=>({get:async()=>({etag:'fixed',json:async()=>({schema:1,owner,epoch,lastSlot:0,inFlight:null,lastReceipt:null})}),put:()=>assert.fail('read only')});
const options=(offset,overrides={})=>({cron:'* * * * *',scheduledAt:at+Math.floor(offset/60000)*60000,now:at+offset,guarded:true,outageActive:false,routingEnabled:true,...overrides});
test('verified dedicated owner reserves only current slot and lead-in, ordinary earlier watch has a fixed deadline',async()=>{
 for(const offset of [0,30000,255000,270000,299999])assert.equal((await openIdeasAgentWatchWindow(bucket(),options(offset))).reserved,true);
 for(const offset of [60000,90000,120000,180000,254999])assert.deepEqual(await openIdeasAgentWatchWindow(bucket(),options(offset)),{reserved:false,deadlineAt:at+255000});
 assert.equal((await openIdeasAgentWatchWindow(bucket(),options(61000,{scheduledAt:at}))).deadlineAt,at+255000);
});
test('unknown/legacy/outage/rollback/unguarded retains original watch behavior',async()=>{
 const ordinary={reserved:false,deadlineAt:null};
 for(const b of [bucket('legacy',1),bucket('legacy',3),{get:async()=>{throw Error('unavailable')}}])assert.deepEqual(await openIdeasAgentWatchWindow(b,options(0)),ordinary);
 for(const o of [{guarded:false},{outageActive:true},{routingEnabled:false},{cron:'*/5 * * * *'}])assert.deepEqual(await openIdeasAgentWatchWindow(bucket(),options(0,o)),ordinary);
});
