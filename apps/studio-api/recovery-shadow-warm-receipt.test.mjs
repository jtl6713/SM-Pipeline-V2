import test from 'node:test';
import assert from 'node:assert/strict';
import {recordDashboardWarmReceipt,readDashboardWarmReceipts,validWarmReceipt,warmOutcome} from './recovery-shadow-warm-receipt.mjs';
const start=Date.parse('2026-12-17T13:01:00Z'),cadence=300000;
function mock(){const data=new Map();let serial=0;return {data,get:async k=>data.has(k)?{etag:data.get(k).etag,json:async()=>JSON.parse(data.get(k).body)}:null,put:async(k,body,{onlyIf})=>{const prior=data.get(k);if(prior?onlyIf.etagMatches!==prior.etag:onlyIf.etagDoesNotMatch!=='*')return null;data.set(k,{body,etag:String(++serial)});return {etag:String(serial)}}};}
const item=(t,extra={})=>({scheduledAt:t,startedAt:t+2000,completedAt:t+3000,outcome:'refreshed',profileCount:4,headObservedAt:t+2500,...extra});
test('record exact natural slot outcome, distinguish genuine absence and refuse duplicate/older writes',async()=>{
 const b=mock();assert.equal(await recordDashboardWarmReceipt(b,item(start)),true);
 assert.equal(await recordDashboardWarmReceipt(b,item(start,{outcome:'fresh'})),false);
 assert.equal(await recordDashboardWarmReceipt(b,item(start+cadence,{outcome:'circuit_open',profileCount:null,headObservedAt:null})),true);
 const val=await readDashboardWarmReceipts(b,start+cadence+5000);
 assert.equal(val.slots.filter(x=>x.receipt).length,2);
 assert.equal(val.slots.at(-2).receipt.outcome,'refreshed');
 assert.equal(val.slots.at(-1).receipt.outcome,'circuit_open');
 assert.equal(val.slots[0].receipt,null);
 assert.equal(await recordDashboardWarmReceipt(b,item(start+12*cadence)),true);
 assert.equal(await recordDashboardWarmReceipt(b,item(start)),false);
 assert.equal(b.data.size,2);
});
test('invalid clocks, unsupported outcomes and non-warmer events never create receipts',async()=>{
 const b=mock();
 for(const x of [item(start+60000),item(start,{outcome:'arbitrary raw error'}),item(start,{startedAt:start-1}),item(start,{profileCount:99}),item(start,{headObservedAt:start+4000})])assert.equal(await recordDashboardWarmReceipt(b,x),false);
 assert.equal(b.data.size,0);
 assert.equal(warmOutcome({ok:true}),'refreshed');assert.equal(warmOutcome({skipped:'refresh_busy'}),'refresh_busy');
 assert.equal(warmOutcome({skipped:'unknown message'}),'warm_exception');
 assert.equal(warmOutcome({skipped:'source_timeout'}),'source_timeout');
});
