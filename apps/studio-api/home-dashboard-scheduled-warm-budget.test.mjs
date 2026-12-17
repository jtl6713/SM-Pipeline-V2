import test from 'node:test';
import assert from 'node:assert/strict';
import {readScheduledDashboardSource,DASHBOARD_SCHEDULED_WARM_SOURCE_TIMEOUT_MS,dashboardRefreshNeeded} from './home-dashboard-refresh-policy.mjs';
test('existing scheduled warmer gets one bounded 35s source budget inside 60s lease, UI freshness stays unchanged',async()=>{
 const ids=['scope-a','scope-b'],env={},signal={aborted:false};let attempts=0,budget;
 const result=await readScheduledDashboardSource(async(e,scope,options)=>{attempts++;assert.equal(e,env);assert.equal(scope,ids);assert.equal(options.signal,signal);return {ideas:[],outputs:[]};},env,ids,{makeSignal:ms=>{budget=ms;return signal;}});
 assert.equal(attempts,1);assert.equal(budget,35000);assert.equal(budget,DASHBOARD_SCHEDULED_WARM_SOURCE_TIMEOUT_MS);assert.deepEqual(result,{source:{ideas:[],outputs:[]}});
 assert.equal(dashboardRefreshNeeded({observedAt:1000},1000+240000,{scheduledWarm:true}),true);assert.equal(dashboardRefreshNeeded({observedAt:1000},1000+240000),false);
});
test('exhausted source budget is a diagnostic skip, never a synthetic complete inventory or retry',async()=>{
 let calls=0;const signal={aborted:false};const result=await readScheduledDashboardSource(async()=>{calls++;signal.aborted=true;throw Error('untrusted details');},{},[],{makeSignal:()=>signal});
 assert.equal(calls,1);assert.deepEqual(result,{skipped:'source_timeout'});assert.equal('source' in result,false);
});
test('non-timeout scope or identity failures still fail closed, without another attempt',async()=>{
 let calls=0;await assert.rejects(readScheduledDashboardSource(async()=>{calls++;throw Error('Dashboard source identity mismatch');},{},[],{makeSignal:()=>({aborted:false})}),/identity mismatch/);assert.equal(calls,1);
});
