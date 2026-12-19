import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
test("Factory active approval progress refresh is bounded, transparent, and uses one snapshot", async () => {
  const factory = await readFile(path.join(here, "assets/factory-desk.js"), "utf8");
  const html = await readFile(path.join(here, "index.html"), "utf8");
  assert.match(factory, /function updateFactoryBatchFreshness\(/);
  assert.match(factory, /Status delayed · last updated/);
  assert.match(factory, /lastBatchSuccessMs = Date\.now\(\)/);
  assert.match(factory, /timeoutMs: 12000/);
  assert.match(factory, /\}, 3000\);/);
  assert.match(factory, /if \(state\.batchActivityLoading\) \{/);
  assert.match(factory, /batchRefreshRequested = true/);
  assert.match(factory, /Promise\.allSettled\(fastGroups/);
  assert.match(factory, /aggregateDone = batches\.reduce/);
  assert.match(factory, /const completed = Number\(row\.done_count/);
  assert.match(factory, /state\.batchActivityError = String\(error/);
  assert.doesNotMatch(factory, /"Live · batches needing action"/);
  assert.match(html, /activity=global-parent-child-v6-freshness/);
});

test("Factory active approvals show actual stages, output identity, elapsed and retry health", async () => {
  const factory = await readFile(path.join(here, "assets/factory-desk.js"), "utf8");
  const html = await readFile(path.join(here, "index.html"), "utf8");
  const css = await readFile(path.join(here, "assets/factory-live-approval-progress.css"), "utf8");
  for (const name of [
    "Queued", "Validating", "Approving", "Verifying", "Completed", "Failed",
    "Last update", "Elapsed", "Recovery attempt", "Waiting to retry",
    "No recent progress; recovery may be required",
  ]) assert.ok(factory.includes(name), "missing live stage or health: " + name);
  assert.match(factory, /function factoryLiveCurrent\(/);
  assert.match(factory, /function factoryLiveSummaryHtml\(/);
  assert.match(factory, /factoryLiveItemHtml\(item\)/);
  assert.match(factory, /factoryLiveSummaryHtml\(items\.filter/);
  assert.match(factory, /hasPendingWork \? 3000 : 15000/);
  assert.match(factory, /function factoryBatchMergeExactActivity\(/);
  assert.match(factory, /request_id: row\.request_id/);
  assert.match(factory, /lastBatchFullFetchMs/);
  assert.match(factory, /return groupCount > 0;/);
  assert.match(factory, /discoveryAge >= 60000/);
  assert.match(factory, /factoryBatchPollWithFallback\(/);
  assert.match(factory, /factoryBatchPollWindow\(\[\.\.\.knownGroups, \.\.\.remembered\]/);
  assert.match(factory, /const fastGroups = window\.groups/);
  assert.match(factory, /Exact Factory progress is unavailable; retaining prior snapshot/);
  assert.match(factory, /overall\.hidden = !batches\.length;/);
  assert.match(factory, /Latest completed submission/);
  assert.match(html, /factory-live-approval-progress\.css/);
  assert.match(html, /live=five-stages-20261120/);
  assert.match(css, /@media \(max-width: 600px\)/);
});


test("pending approval lock retry is never displayed as terminal failure (#2959)", async () => {
  const source = await readFile(path.join(here, "assets/factory-desk.js"), "utf8");
  const start = source.indexOf("    const failedItems = items.filter(");
  const end = source.indexOf("    details.innerHTML", start);
  assert.ok(start >= 0 && end > start);
  const classify = new Function("items", source.slice(start, end) + "return {failedItems,retryItems};");
  const result = classify([
    {id:"11173",status:"pending",error:"Output approval already in progress"},
    {id:"11168",status:"processing",error:"previous contention"},
    {id:"done",status:"approved",error:"historical retry"},
    {id:"bad",status:"failed",error:"terminal failure"},
    {id:"queued",status:"pending"},
  ]);
  assert.deepEqual(result.failedItems.map(x=>x.id),["bad"]);
  assert.deepEqual(result.retryItems.map(x=>x.id),["11173"]);
  assert.match(source,/Queued for automatic retry/);
  assert.match(source,/No resubmission is needed/);
});

test("Supabase outage pending state is explicit and not displayed as terminal (#2959)", async () => {
  const source = await readFile(path.join(here, "assets/factory-desk.js"), "utf8");
  const start = source.indexOf("  function factoryLivePhaseLabel(");
  const end = source.indexOf("  function factoryLiveCurrent(",start);
  assert.ok(start>=0 && end>start);
  const phase = new Function(source.slice(start,end)+"return factoryLivePhaseLabel;")();
  const now=Date.now();
  assert.equal(phase({status:"pending",phase:"queued",pending_reason:"supabase_outage_wait",next_attempt_ms:now+60000},now),"Waiting for Supabase — automatic retry scheduled");
  assert.equal(phase({status:"pending",phase:"queued",next_attempt_ms:now+60000},now),"Waiting to retry");
  assert.equal(phase({status:"failed",phase:"failed",pending_reason:"supabase_outage_wait"},now),"Failed");
});

test("Factory keeps exact last verified receipt counts when a later read fails", async () => {
  const source = await readFile(path.join(here, "assets/factory-desk.js"), "utf8");
  const start = source.indexOf("  function factoryBatchDisplayCounts(");
  const end = source.indexOf("  // POST/start_group", start);
  assert.ok(start >= 0 && end > start);
  const project = new Function("state", source.slice(start,end)+"return factoryBatchDisplayRow;")({ verifiedBatchProofs: new Map() });
  const group = { group: true, request_id: "original-request", total: 1,
    items: [{ id: "rec12345678901234", output_id: 1, profile_id: "rec12345678901235", status: "pending" }] };
  const proof = {status:"verified", approved_item_ids:[group.items[0].id], verified_at:"2026-12-19T11:00:00Z"};
  assert.equal(project({...group,progress_verification:proof}).approved_count,1);
  const failed = project({...group,progress_verification:{status:"unavailable",reason:"database_timeout"}});
  assert.equal(failed.progress_verification.status,"stale");
  assert.equal(failed.approved_count,1);
  assert.equal(project({...group,request_id:"different-request",progress_verification:{status:"unavailable"}}).approved_count,undefined);
  assert.equal(project({...group,items:[{...group.items[0],output_id:2}],progress_verification:{status:"unavailable"}}).approved_count,undefined);
  assert.match(source,/queueUnverified && !summary\.needs_eyes\) setCount\("factoryCountNeedsEyes", "—"\)/);
  assert.match(source,/Review queue verification incomplete; no all-clear/);
});

test("#5098 full Factory desk refresh has a three-minute cadence and no overlapping automatic reconciliation", async () => {
  const source = await readFile(path.join(here,"assets/factory-desk.js"),"utf8");
  const html = await readFile(path.join(here,"index.html"),"utf8");
  const start=source.indexOf("  const FACTORY_BACKGROUND_DESK_REFRESH_MS = ");
  const end=source.indexOf("FACTORY_BACKGROUND_DESK_REFRESH_MS);",start)+"FACTORY_BACKGROUND_DESK_REFRESH_MS);".length;
  assert.ok(start>=0 && end>start);
  const setup=new Function("setInterval","document","$","state","loadFactoryDesk",source.slice(start,end));
  let timer,interval,reads=0,active=true;
  const doc={hidden:false},state={loading:false,reconcilingBatchDesk:false};
  setup((fn,ms)=>{timer=fn;interval=ms;},doc,()=>({classList:{contains:()=>active}}),state,async force=>{assert.equal(force,true);reads++;});
  assert.equal(interval,180000);
  timer(); assert.equal(reads,1);
  for(const [object,key,blocked] of [[doc,"hidden",true],[state,"loading",true],[state,"reconcilingBatchDesk",true]]) {
    object[key]=blocked;timer();assert.equal(reads,1);object[key]=false;
  }
  active=false;timer();assert.equal(reads,1);
  active=true;timer();assert.equal(reads,2);
  assert.match(source,/document\.addEventListener\("visibilitychange",[\s\S]{0,200}loadFactoryDesk\(true\)/);
  assert.match(source,/async function reconcileFinishedBatchDesk[\s\S]{0,1500}fetchJson\("\/api\/factory\/desk"/);
  assert.match(source,/\}, 3000\);/);
  const version = html.match(/app-item4-1008\.js\?v=([^"&]+)/)?.[1];
  assert.ok(version, "current shared UI release version is required");
  assert.ok(html.includes("factory-desk.js?v="+version), "Factory desk keeps current shared cache key");
});
