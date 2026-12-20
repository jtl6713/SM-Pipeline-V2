import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {classifyPreDue,preDueTick,runPreDueReadiness,PRE_DUE_KEY,runPreDueCrossingEvidence,PRE_DUE_CROSSING_KEY,classifyQualificationHeartbeat,runQualificationWatchdog,PRE_DUE_HEARTBEAT_KEY} from "./predue-readiness.mjs";
const at=Date.parse("2026-12-01T22:09:00Z"),due=new Date(at+3600000).toISOString();
const row={airtable_record_id:"rec00000000000001",output_number:1,content_profile_id:"profile",platform:"Instagram",platform_output_type:"Instagram Reel",review_status:"Approved",output_status:"Approved for Publishing",do_not_publish:false,auto_publish_enabled:true,publish_status:"Ready to Schedule",scheduled_post_date:due,studio_scheduled_at:due,final_file_url:"present",output_caption:"Original approved caption"};
test("lead time and independent risk flags never imply publish readiness",()=>{
  assert.equal(classifyPreDue(row,at).window,"2h");
  const r=classifyPreDue({...row,studio_scheduled_at:null,dispatch_at:"2026-10-01T00:00:00Z",publish_hold_reason:"owner hold"},at);
  assert.deepEqual(r.reasons,["missing_studio_clock","historical_dispatch_without_native_attempt","existing_hold","ready_to_schedule_unarmed"]);
  assert.equal(classifyPreDue({...row,scheduled_post_date:new Date(at+3*3600000).toISOString()},at).window,"24h");
  assert.equal(classifyPreDue({...row,scheduled_post_date:new Date(at+30*3600000).toISOString()},at).window,"48h");
  for(const bad of [{published_at:due},{scheduled_post_date:new Date(at).toISOString()},{review_status:"Pending"},{do_not_publish:true},{auto_publish_enabled:false}])assert.equal(classifyPreDue({...row,...bad},at),null);
});
test("every-minute fence while healthy; no emergency or unhealthy admission",()=>{
 const t={cron:"* * * * *",scheduledMs:at,nowMs:at+1000,healthy:true};
 assert.equal(preDueTick(t),true);
 for(let minute=0;minute<60;minute++){
   const tick=Date.parse("2026-12-01T22:00:00Z")+minute*60000;
   // #4038 true prevention: every collector minute, not %5===4 only.
   assert.equal(preDueTick({...t,scheduledMs:tick,nowMs:tick+1000}),true);
 }
 for(const bad of [{disabled:true},{healthy:false},{nowMs:at+60000},{nowMs:at-1},{cron:"*/5 * * * *"}])assert.equal(preDueTick({...t,...bad}),false);
});
test("one bounded canonical read and durable evidence; no false complete on duplicate or truncated scope",async()=>{
 let writes=0,reads=0,receipt;
 const bucket={put:async(key,body)=>{assert.equal(key,PRE_DUE_KEY);writes++;receipt=JSON.parse(body);return {etag:"test"};}};
 const args={bucket,now:()=>at,healthy:()=>true,read:async q=>{reads++;assert.match(q,/platform_outputs\?/);assert.match(q,/limit=601/);assert.match(q,/output_caption/);return [row];}};
 const out=await runPreDueReadiness(args);
 assert.equal(out.status,"structural_scan_only");assert.equal(out.publication_authorized,false);assert.equal(receipt.items.length,1);assert.equal(reads,1);assert.equal(writes,1);
 // Same-lease consumers (predue clock rebook / tickets) need items on the return,
 // not only on the R2 receipt — otherwise proactive repair never arms.
 assert.equal(Array.isArray(out.items),true);assert.equal(out.items.length,1);
 assert.equal(out.items[0].id,row.airtable_record_id);
 for(const bad of [[row,row],Array(601).fill(row),null])assert.equal((await runPreDueReadiness({...args,read:async()=>bad})).status,"unavailable");
 assert.equal(writes,1);
 assert.equal((await runPreDueReadiness({...args,healthy:()=>false})).status,"unavailable");
});
test("worker wiring never dispatches or runs outage/fresh-video owners from predue lease",()=>{
 const w=readFileSync(new URL("worker.js",import.meta.url),"utf8");
 const block=w.split("// #3159 preventive readiness inventory")[1].split("const qualityLanes")[0];
 assert.match(block,/runPreDueReadiness/);assert.match(block,/runNormalCapacityMaintenance/);
 assert.match(block,/runPreDueWeedRepair/);
 assert.match(block,/runPreDueClockRebook/);
 assert.match(block,/runPreDueCrossingClassify/);
 assert.doesNotMatch(block,/studioDispatchApprovedPublish|runStagedFreshVideoPublish|runOutageMaeRebookCron|factoryBatchCronResume/);
});

test("deadline crossings preserve exact identity, distinguish Home parity and advance only on complete observations",async()=>{
 let prior=null,writes=0,clock=at;
 const bucket={get:async key=>{assert.equal(key,PRE_DUE_CROSSING_KEY);return prior?{text:async()=>JSON.stringify(prior)}:null;},
 put:async(key,body)=>{assert.equal(key,PRE_DUE_CROSSING_KEY);prior=JSON.parse(body);writes++;return {etag:"test"};}};
 const crossed={...row,scheduled_post_date:new Date(at-60000).toISOString(),studio_scheduled_at:null};
 const args={bucket,now:()=>clock,healthy:()=>true,read:async q=>{assert.match(q,/limit=601/);return [crossed];}};
 const first=await runPreDueCrossingEvidence(args);
 assert.equal(first.observed_unresolved_crossings,1);assert.equal(first.coverage,"initial_window");
 assert.equal(first.home_count_parity,false);assert.equal(first.all_arrivals_proved,false);
 assert.equal(prior.items[0].clock_matches,false);
 clock+=15*60000;
 assert.equal((await runPreDueCrossingEvidence(args)).status,"unavailable"); // original slot cannot be counted twice
 assert.equal(writes,1);
 assert.equal((await runPreDueCrossingEvidence({...args,read:async()=>Array(601).fill(crossed)})).status,"unavailable");
 assert.equal(writes,1);
 const next=await runPreDueCrossingEvidence({...args,read:async()=>[]});
 assert.equal(next.coverage,"continuous_scan_windows");assert.equal(next.observed_unresolved_crossings,0);
 assert.equal(prior.recent_windows.length,2);
 clock+=61*60000;
 const gap=await runPreDueCrossingEvidence({...args,read:async()=>[]});
 assert.equal(gap.coverage,"gap_before_window");
 assert.equal(gap.all_arrivals_proved,false);
});

test("independent heartbeat distinguishes zero-work success, stale, stalled, partial and ambiguous qualification",async()=>{
 const event={workflow_run:"42",source_commit:"a".repeat(40),phase:"finished",state:"complete",observed_at:new Date(at-60000).toISOString(),recorded_at:new Date(at).toISOString(),selected:0,inspected:0,qualification_writes:0};
 assert.equal(classifyQualificationHeartbeat([event],at).status,"qualification_heartbeat_fresh");
 assert.equal(classifyQualificationHeartbeat([event],at+76*60000).status,"qualification_heartbeat_stale");
 const start={...event,phase:"started",state:"started",selected:null,inspected:null,qualification_writes:null};
 assert.equal(classifyQualificationHeartbeat([start],at).status,"qualification_running");
 assert.equal(classifyQualificationHeartbeat([start],at+21*60000).status,"qualification_heartbeat_stalled");
 assert.equal(classifyQualificationHeartbeat([{...event,state:"partial",selected:12,inspected:4}],at).status,"qualification_partial");
 assert.equal(classifyQualificationHeartbeat([{...event,state:"unconfirmed"}],at).status,"qualification_unconfirmed");
 assert.equal(classifyQualificationHeartbeat([{...event,selected:12}],at).alert,true);
 assert.equal(classifyQualificationHeartbeat([],at).alert,true);
 let receipt;
 const args={now:()=>at,healthy:()=>true,read:async q=>{assert.match(q,/studio_3159_predue_heartbeat\?/);return [event];},bucket:{put:async(k,v)=>{assert.equal(k,PRE_DUE_HEARTBEAT_KEY);receipt=JSON.parse(v);return {};}}};
 assert.equal((await runQualificationWatchdog(args)).alert,false);
 assert.equal(receipt.publication_authorized,false);
 assert.equal((await runQualificationWatchdog({...args,read:async()=>{throw Error("unavailable");}})).alert,true);
 assert.equal(receipt.reason,"canonical_heartbeat_read_failed");
});

test("blank approved caption is a pre-due risk even with matching clocks, not approval or dispatch authority",async()=>{
 for(const caption of [null,"","  \t\n"]){
   const item=classifyPreDue({...row,output_caption:caption},at);
   assert.deepEqual(item.reasons,["approved_caption_missing","ready_to_schedule_unarmed"]);
   assert.equal(Object.hasOwn(item,"output_caption"),false);
 }
 // Healthy 2h tip still Ready to Schedule with media is an arm risk, not an empty scan.
 assert.deepEqual(classifyPreDue(row,at).reasons,["ready_to_schedule_unarmed"]);
 assert.deepEqual(classifyPreDue({...row,publish_status:"Ready to Publish"},at).reasons,[]);
 let receipt,writes=0;
 const args={now:()=>at,healthy:()=>true,read:async()=>[{...row,output_caption:null}],bucket:{put:async(k,v)=>{writes++;receipt=JSON.parse(v);return {};}}};
 const result=await runPreDueReadiness(args);
 assert.equal(result.risk_count,1);assert.equal(result.reasons.approved_caption_missing,1);
 assert.equal(result.reasons.ready_to_schedule_unarmed,1);
 assert.equal(result.publication_authorized,false);assert.equal(result.output_writes,0);
 assert.equal(Object.hasOwn(receipt.items[0],"output_caption"),false);
 const incomplete={...row};delete incomplete.output_caption;
 assert.equal((await runPreDueReadiness({...args,read:async()=>[incomplete]})).status,"unavailable");
 assert.equal(writes,1);
});

test("#5098 changes-only pre-due scan returns the same receipt and skips unchanged rows",async()=>{
 const rid=n=>"rec"+String(n).padStart(14,"0");
 const db=new Map();
 const put=(n,patch={})=>{const prev=db.get(rid(n));db.set(rid(n),{...row,airtable_record_id:rid(n),output_number:n,
   scheduled_post_date:new Date(at+(n%40+1)*3600000).toISOString(),studio_scheduled_at:new Date(at+(n%40+1)*3600000).toISOString(),
   output_caption:"caption "+n+" "+"x".repeat(500),...prev,...patch,studio_row_version:(prev?.studio_row_version??1000+n)+(prev?1:0)});};
 for(let n=1;n<=60;n++)put(n);
 let fullRows=0;
 const read=async path=>{
   const q=new URLSearchParams(path.slice(path.indexOf("?")+1));
   const select=q.get("select").split(",");
   let list=[...db.values()].filter(r=>r.scheduled_post_date>q.get("scheduled_post_date").slice(3));
   const ids=q.get("airtable_record_id");
   if(ids?.startsWith("in.("))list=list.filter(r=>ids.slice(4,-1).split(",").includes(r.airtable_record_id));
   list.sort((a,b)=>a.scheduled_post_date.localeCompare(b.scheduled_post_date)||a.airtable_record_id.localeCompare(b.airtable_record_id));
   list=list.slice(0,Number(q.get("limit")||list.length));
   if(select.includes("output_caption"))fullRows+=list.length;
   return list.map(r=>Object.fromEntries(select.map(f=>{const [alias]=f.split(":");return [alias,structuredClone(r[alias]??null)];})));
 };
 const store=new Map();
 const deltaCache={load:async k=>store.has(k)?JSON.parse(store.get(k)):null,save:async(k,v)=>{store.set(k,JSON.stringify(v));return true;}};
 const receipt=async(cache,t)=>{let saved;const out=await runPreDueReadiness({read,now:()=>t,healthy:()=>true,deltaCache:cache,
   bucket:{put:async(_k,body)=>{saved=JSON.parse(body);return {etag:"e"};}}});assert.equal(out.status,"structural_scan_only");
   delete saved.checked_at;return saved;};
 assert.deepEqual(await receipt(deltaCache,at),await receipt(null,at));
 fullRows=0;
 put(3,{output_caption:" ",studio_scheduled_at:null});db.delete(rid(7));put(61);
 const t2=at+60000;
 const viaDelta=await receipt(deltaCache,t2);
 assert.equal(fullRows,2,"only the changed and the new row are read in full");
 assert.deepEqual(viaDelta,await receipt(null,t2));
 assert.ok(viaDelta.items.find(i=>i.id===rid(3)).reasons.includes("approved_caption_missing"));
 assert.equal(viaDelta.items.some(i=>i.id===rid(7)),false);
});

test("#5098 worker gives pre-due readiness its own delta cache namespace",()=>{
 const w=readFileSync(new URL("worker.js",import.meta.url),"utf8");
 assert.match(w,/runPreDueReadiness\(\{\.\.\.args,deltaCache:makeDashboardRowCache\(env,"predue"\)\}\)/);
 assert.match(w,/import \{makeDashboardRowCache\} from "\.\/home-dashboard-delta-scan\.mjs";/);
});
