import test from "node:test";
import assert from "node:assert/strict";
import {hourlyRenderHistory,sampleActivity} from "./work-activity.mjs";
import {renderHistoryView} from "../studio-web/assets/work-activity.mjs";

const hour=3600000;
const now=Date.parse("2026-12-21T00:44:00Z");
const current=Math.floor(now/hour)*hour;
const start=current-23*hour;
const iso=t=>new Date(t).toISOString();
const job=(jobId,status,createdAt,updatedAt,more={})=>({jobId,status,createdAt:iso(createdAt),updatedAt:iso(updatedAt),...more});

test("24 clock-hour periods, current partial, count distinct renderer jobs at event timestamps",()=>{
  const records=[
    job("A","completed",start,current-hour),
    job("A","completed",start,current-hour), // duplicated telemetry does not inflate
    job("B","failed",current-2*hour,current),
    job("C","preparing",current,current,{renderAttempts:3}), // retry is not a terminal outcome
    job("D","completed",start-hour,current,{completedAt:iso(current)}), // accepted outside window
    job("E","completed",start-hour,start-1), // both outside
    job("F","failed",now+1,now+1), // future rejected
    job("G","completed",current,current,{completedAt:iso(current-1)}), // completion actual timestamp
    {jobId:"bad",status:"failed",createdAt:"invalid",updatedAt:null},
    {status:"completed",createdAt:iso(now),updatedAt:iso(now)}
  ];
  const history=hourlyRenderHistory(records,now);
  assert.equal(history.start,start);
  assert.equal(history.buckets.length,24);
  assert.deepEqual(history.buckets[0],[1,0,0]);
  assert.deepEqual(history.buckets[21],[1,0,0]);
  assert.deepEqual(history.buckets[22],[0,2,0]);
  assert.deepEqual(history.buckets[23],[2,1,1]);
  const view=renderHistoryView(history);
  assert.deepEqual(view.totals,[4,3,1]);
  assert.equal(view.rows[0].at,current);
  assert.equal(view.rows[23].at,start);
});
test("unknown telemetry is not zero; empty retained records are zero observed only",()=>{
  assert.equal(hourlyRenderHistory(null,now),null);
  assert.equal(renderHistoryView(null),null);
  assert.equal(renderHistoryView({start,buckets:Array(24).fill([0,0,-1])}),null);
  assert.deepEqual(renderHistoryView(hourlyRenderHistory([],now)).totals,[0,0,0]);
});
test("existing health call feeds fixed-size count summary, no extra fetch, identity or media leaks",async()=>{
  const requests=[];
  const result=await sampleActivity({},async url=>{
    requests.push(url);
    return Response.json({ok:true,remotionJobs:[job("private-id","completed",Date.now()-1000,Date.now()-500,{filename:"private.mp4"})]});
  });
  assert.deepEqual(requests,["https://render.chicagoshining.com/health"]);
  assert.equal(result.renderHistory.buckets.length,24);
  assert.deepEqual(renderHistoryView(result.renderHistory).totals,[1,1,0]);
  const output=JSON.stringify(result);
  assert.doesNotMatch(output,/private-id|private.mp4/);
  assert.ok(output.length<1024);
});
