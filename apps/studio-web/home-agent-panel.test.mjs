import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {countText,timeText} from './assets/home-agent-panel.mjs';
import {AGENT_HOURLY_IDS} from '../studio-api/home-agent-hourly.mjs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8'),H=3600_000,T=500_000*H;
test('panel sits under the upload panel with one card per agent',()=>{
 const upload=html.indexOf('id="ezPathFork"'),panel=html.indexOf('id="homeAgentPanel"'),board=html.indexOf('id="page-dashboard"');
 assert.ok(upload<panel&&panel<board);
 assert.deepEqual([...html.matchAll(/class="agent-card" data-agent="([^"]+)"/g)].map(m=>m[1]),[...AGENT_HOURLY_IDS]);
});
test('unknown counts never read as zero',()=>{
 assert.equal(countText(0),'0');assert.equal(countText(1234),'1,234');
 for(const v of [null,undefined,-1,1.5,'3'])assert.equal(countText(v),'–');
});
test('time line names both hours, a missing hour and a late update',()=>{
 const at=(previous,late=false)=>timeText({hourEnd:T,late,agents:[{id:'failed',current:1,previous}]});
 assert.match(at(2),/^As of .+ · In parentheses: /);assert.match(at(null),/No count for /);assert.match(at(2,true),/late$/);
 assert.equal(timeText({hourEnd:null,agents:[]}),'First hourly count is on its way');
});
test('loads with the page and on Refresh only, never by itself',()=>{
 const source=readFileSync(new URL('./assets/home-agent-panel.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(source,/setInterval|setTimeout|visibilitychange|'focus'/);
 assert.match(html,/data-agent-refresh/);
});
