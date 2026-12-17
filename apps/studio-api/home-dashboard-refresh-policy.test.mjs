import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardRefreshNeeded,DASHBOARD_UI_FRESH_MS,DASHBOARD_SCHEDULED_WARM_FRESH_MS} from './home-dashboard-refresh-policy.mjs';
test('scheduled warm has bounded headroom while ordinary UI freshness is unchanged',()=>{
 const t=1700000000000,head={observedAt:t};
 assert.equal(DASHBOARD_UI_FRESH_MS,300000);assert.equal(DASHBOARD_SCHEDULED_WARM_FRESH_MS,240000);
 assert.equal(dashboardRefreshNeeded(head,t+239999,{scheduledWarm:true}),false);
 assert.equal(dashboardRefreshNeeded(head,t+240000,{scheduledWarm:true}),true);
 assert.equal(dashboardRefreshNeeded(head,t+265000),false);
 assert.equal(dashboardRefreshNeeded(head,t+299999),false);
 assert.equal(dashboardRefreshNeeded(head,t+300000),true);
 assert.equal(dashboardRefreshNeeded(head,t+265000,{scheduledWarm:'true'}),false);
 assert.equal(dashboardRefreshNeeded(head,t,{force:true}),true);
 assert.equal(dashboardRefreshNeeded(null,t,{scheduledWarm:true}),true);
});
