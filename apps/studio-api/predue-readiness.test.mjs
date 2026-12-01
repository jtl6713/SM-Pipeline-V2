import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {classifyPreDue,preDueTick,runPreDueReadiness,PRE_DUE_KEY} from "./predue-readiness.mjs";
const at=Date.parse("2026-12-01T22:09:00Z"),due=new Date(at+3600000).toISOString();
const row={airtable_record_id:"rec00000000000001",output_number:1,content_profile_id:"profile",platform:"Instagram",platform_output_type:"Instagram Reel",review_status:"Approved",output_status:"Approved for Publishing",do_not_publish:false,auto_publish_enabled:true,publish_status:"Ready to Schedule",scheduled_post_date:due,studio_scheduled_at:due,final_file_url:"present"};
test("lead time and independent risk flags never imply publish readiness",()=>{
  assert.equal(classifyPreDue(row,at).window,"2h");
  const r=classifyPreDue({...row,studio_scheduled_at:null,dispatch_at:"2026-10-01T00:00:00Z",publish_hold_reason:"owner hold"},at);
  assert.deepEqual(r.reasons,["missing_studio_clock","historical_dispatch_without_native_attempt","existing_hold"]);
  assert.equal(classifyPreDue({...row,scheduled_post_date:new Date(at+3*3600000).toISOString()},at).window,"24h");
  assert.equal(classifyPreDue({...row,scheduled_post_date:new Date(at+30*3600000).toISOString()},at).window,"48h");
  for(const bad of [{published_at:due},{scheduled_post_date:new Date(at).toISOString()},{review_status:"Pending"},{do_not_publish:true},{auto_publish_enabled:false}])assert.equal(classifyPreDue({...row,...bad},at),null);
});
test("minute fence, no emergency or unhealthy admission",()=>{
 const t={cron:"* * * * *",scheduledMs:at,nowMs:at+1000,healthy:true};
 assert.equal(preDueTick(t),true);
 for(const bad of [{disabled:true},{healthy:false},{nowMs:at+60000},{nowMs:at-1},{cron:"*/5 * * * *"}])assert.equal(preDueTick({...t,...bad}),false);
});
test("one bounded canonical read and durable evidence; no false complete on duplicate or truncated scope",async()=>{
 let writes=0,reads=0,receipt;
 const bucket={put:async(key,body)=>{assert.equal(key,PRE_DUE_KEY);writes++;receipt=JSON.parse(body);return {etag:"test"};}};
 const args={bucket,now:()=>at,healthy:()=>true,read:async q=>{reads++;assert.match(q,/platform_outputs\?/);assert.match(q,/limit=601/);return [row];}};
 const out=await runPreDueReadiness(args);
 assert.equal(out.status,"structural_scan_only");assert.equal(out.publication_authorized,false);assert.equal(receipt.items.length,1);assert.equal(reads,1);assert.equal(writes,1);
 for(const bad of [[row,row],Array(601).fill(row),null])assert.equal((await runPreDueReadiness({...args,read:async()=>bad})).status,"unavailable");
 assert.equal(writes,1);
 assert.equal((await runPreDueReadiness({...args,healthy:()=>false})).status,"unavailable");
});
test("worker wiring never dispatches or mutates output schedules",()=>{
 const w=readFileSync(new URL("worker.js",import.meta.url),"utf8");
 const block=w.split("// #3159 preventive readiness inventory")[1].split("const qualityLanes")[0];
 assert.match(block,/runPreDueReadiness/);assert.match(block,/runNormalCapacityMaintenance/);
 assert.doesNotMatch(block,/studioDispatchApprovedPublish|runStagedFreshVideoPublish|runOutageMaeRebookCron|factoryBatchCronResume/);
});
