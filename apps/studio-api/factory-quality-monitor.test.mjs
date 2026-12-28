import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const home = path.dirname(fileURLToPath(import.meta.url));
const functions04 = fs.readFileSync(path.join(home, "worker-functions-04.mjs"), "utf8");
const qualityUI = fs.readFileSync(path.join(home, "../studio-web/assets/factory-batch-quality-0710.js"), "utf8");
const status = functions04.slice(
  functions04.indexOf("export async function factoryBatchStatusRoute("),
  functions04.indexOf("/*__STUDIO_WORKER_END:factoryBatchStatusRoute__*/")
);
const lowCost = status.slice(status.indexOf('if (url.searchParams.get("quality_only")'), status.indexOf("// Only the explicit view=completed"));

test("Quality Agent is separately bounded from expensive global Factory activity requests", () => {
  assert.ok(lowCost.startsWith('if (url.searchParams.get("quality_only") === "1")'));
  assert.match(lowCost, /studioReadCoalesce\(/);
  assert.match(lowCost, /factoryBatchListGlobal\(env\.STUDIO_MEDIA, \{[\s\S]*?mode: "active", limit: 24, maxScan: 1200/);
  assert.doesNotMatch(lowCost, /factoryApprovalGroupList\(/);
  assert.match(lowCost, /factoryBatchCounts\(job\)/);
  assert.doesNotMatch(lowCost, /factoryBatchSummary\(job\)/);
  assert.match(qualityUI, /query\.set\("quality_only", "1"\)/);
  assert.doesNotMatch(qualityUI, /QUALITY_BACKGROUND_CENSUS_MS|setInterval|addEventListener\("focus"|addEventListener\("visibilitychange"/);
  assert.match(qualityUI, /refreshCensusSoon/);
  assert.match(qualityUI, /!document\.hidden && panelIds\.some\(isVisible\)/);
});

test("R2 batch-history outage must not suppress independent Supabase Quality Agent counts", () => {
  assert.match(lowCost, /batch_monitor_status: "unavailable"/);
  assert.match(lowCost, /quality_status: "partial"/);
  assert.match(lowCost, /totals: \{ batches: null, pending: null, failed: null, findings: null \}/);
  assert.match(lowCost, /let outputFailures = \{ status: "unavailable"/);
  assert.match(lowCost, /let approvedPastDue = \{ status: "unavailable"/);
  assert.match(lowCost, /return respond\(request, env, \{[\s\S]*?\.\.\.report, output_failures: outputFailures, approved_past_due: approvedPastDue/);
  const failureCatch=lowCost.indexOf('console.warn("Factory quality read-only R2 monitoring degraded"');
  const independentSnapshot=lowCost.indexOf('const snapshot = await loadStudioFailedOutputSnapshot');
  assert.ok(failureCatch >= 0 && independentSnapshot > failureCatch,
    "Supabase census executes after either successful or failed R2 batch read");
  assert.match(qualityUI, /data\?\.batch_monitor_status === "unavailable"/);
  assert.match(qualityUI, /Batch counts and findings are unknown/);
});

test("Partial history is explicitly distinguished from a definitive clean result", () => {
  assert.match(lowCost, /quality_status: history\.complete && !history\.has_more \? "ok" : "partial"/);
  assert.match(qualityUI, /quality_status === "partial"/);
  assert.match(qualityUI, /Partial monitoring snapshot/);
  new Function(qualityUI);
});

test("Factory approval and retry POST routes remain isolated from the GET monitor", () => {
  assert.match(status, /factoryBatchSummary\(job\)/);
  assert.doesNotMatch(lowCost, /factoryBatchDrain\(/);
  assert.doesNotMatch(lowCost, /factoryBatchRetry\(/);
});


// Exercise the actual extracted route with read-only dependency stubs. This
// also checks that the ordinary UI's requested history and handoff are unchanged.
function qualityRoute(overrides={}) {
  const calls=[];
  const snapshot={
    count: 2, scanned_at:"2026-12-17T20:00:00Z", items:[{output_id:1},{output_id:2}],
    verification_recovery:{status:"ok",metrics_source:"airtable_quality_agent_recovery_ledger",counts:{recovered_automatically:7}},
    approved_past_due:{status:"ok",count:3},
  };
  class HttpError extends Error { constructor(status,message){ super(message);this.status=status; } }
  const deps={
    HttpError, respond:(_r,_e,value)=>value,
    studioReadCoalesce:async(key,_ttl,run)=>{calls.push(key);return run();},
    factoryBatchListGlobal:async()=>{calls.push("history");return {jobs:[],complete:true,has_more:false,scanned:1};},
    loadStudioFailedOutputSnapshot:async()=>{calls.push("census");return snapshot;},
    FACTORY_HANDOFF_SIGNATURE:"handoff",
    studioWriteSource:()=>"supabase",
    studioSupabaseConfigured:()=>true,
    scanRecentProductionFactoryHandoffs:async()=>{calls.push("handoff");return {status:"ok"};},
    ...overrides,
  };
  const route=new Function(...Object.keys(deps),status.replace("export async function","async function")+"\nreturn factoryBatchStatusRoute;")(...Object.values(deps));
  return {calls,snapshot,read:(query)=>route(new Request("https://test.invalid/api/factory/approval-batches?scope=all&quality_only=1"+query),{STUDIO_MEDIA:{}},null)};
}
test("deploy's exact failed-output census reads the authoritative snapshot and ledger ONLY", async()=>{
  const {read,calls,snapshot}=qualityRoute({
    factoryBatchListGlobal:async()=>{throw Error("history must never start");},
    studioWriteSource:()=>{throw Error("handoff must never start");},
  });
  const r=await read("&failed_output_census_only=1");
  assert.deepEqual(calls,["census"]);
  assert.equal(r.ok,true);
  assert.equal(r.failed_output_census_only,true);
  assert.equal(r.history_checked,false);
  assert.equal(r.batch_monitor_status,"not_requested");
  assert.equal(r.production_to_factory.status,"not_requested");
  assert.equal(r.totals.failed,null);
  assert.deepEqual(r.output_failures,{status:"ok",count:2,scanned_at:snapshot.scanned_at,items:snapshot.items,verification_recovery:snapshot.verification_recovery});
  assert.deepEqual(r.approved_past_due,snapshot.approved_past_due);
});
test("live diagnostic census exposes optional exact publication exits without replacing raw candidate evidence",async()=>{
  const {read,calls,snapshot}=qualityRoute();
  snapshot.count=1;snapshot.items=[{output_id:2}];
  snapshot.raw_diagnostic_count=2;
  snapshot.independently_verified_publication_exits={status:"checked",count:1,output_numbers:[1]};
  const r=await read("&failed_output_census_only=1");
  assert.deepEqual(calls,["census"]);
  assert.equal(r.output_failures.count,1);
  assert.equal(r.output_failures.raw_diagnostic_count,2);
  assert.deepEqual(r.output_failures.independently_verified_publication_exits,snapshot.independently_verified_publication_exits);
  assert.deepEqual(r.output_failures.verification_recovery,snapshot.verification_recovery);
});
test("exact census never converts a failed snapshot or ledger into a clean count",async()=>{
  const denied=qualityRoute({loadStudioFailedOutputSnapshot:async()=>{throw Error("read failed");}});
  const unavailable=await denied.read("&failed_output_census_only=1");
  assert.equal(unavailable.output_failures.status,"unavailable");
  assert.equal(unavailable.output_failures.count,undefined);
  assert.equal(unavailable.approved_past_due.status,"unavailable");
  const partial=qualityRoute({loadStudioFailedOutputSnapshot:async()=>({count:1,items:[{}],verification_recovery:{status:"unavailable"},approved_past_due:{status:"unavailable"}})});
  assert.equal((await partial.read("&failed_output_census_only=1")).output_failures.verification_recovery.status,"unavailable");
  await assert.rejects(partial.read("&failed_output_census_only=1&factory_profile=recCity"),e=>e.status===400);
});
test("normal Quality Agent monitoring still reads distinct history, census, and handoff",async()=>{
  const {read,calls}=qualityRoute();
  const r=await read("");
  assert.equal(r.failed_output_census_only,undefined);
  assert.equal(r.quality_status,"ok");
  assert.equal(r.output_failures.status,"ok");
  assert.deepEqual(calls,["factory-batch-quality-active:all","history","census","quality-factory-handoff-2846","handoff"]);
});
test("protected deploy requests exact census and requires original recovery proof plus isolation markers",()=>{
  const workflow=fs.readFileSync(path.join(home,"../../.github/workflows/deploy-cloudflare-worker-production.yml"),"utf8");
  assert.match(workflow,/failedOutputCensus \? "\/api\/factory\/approval-batches\?scope=all&quality_only=1&failed_output_census_only=1"/);
  // Retry, degraded-complete no-repeat, and final assert each demand isolated census.
  assert.equal((workflow.match(/\.failed_output_census_only==true and \.history_checked==false/g)||[]).length,3);
  assert.equal((workflow.match(/\.output_failures\.verification_recovery\.status=="ok"/g)||[]).length,2);
  // Retry + degraded-complete no-repeat + final assert + leave-in-place on partial ledger.
  assert.equal((workflow.match(/\.output_failures\.count==\(\.output_failures\.items\|length\)/g)||[]).length,4);
  const noRepeat=workflow.slice(workflow.indexOf("Preserve that outcome instead of re-reading all"),workflow.indexOf('echo "failed_output_census_attempt=$i'));
  assert.match(noRepeat,/\.failed_output_census_only==true and \.history_checked==false/);
  assert.match(noRepeat,/\.output_failures\.count==\(\.output_failures\.items\|length\)/);
  assert.match(noRepeat,/\.output_failures\.verification_recovery\.status=="partial"\s*\n\s*or \.approved_past_due\.status=="unavailable"/);
  assert.match(noRepeat,/failed_output_census_degraded_complete_response_no_repeat=1"\s*\n\s*break/);
  assert.match(workflow,/verification_recovery\.status=="partial"/);
  assert.match(workflow,/Failed-output census recovery ledger partial\/unavailable; leaving the Worker in place/);
});


test("force-refresh release retry requires exact stale singleton receipt and still requires a newer verified generation",()=>{
  const workflow=fs.readFileSync(path.join(home,"../../.github/workflows/deploy-cloudflare-worker-production.yml"),"utf8");
  const gate=workflow.slice(workflow.indexOf("Verify authoritative All Profiles force refresh through service binding"),workflow.indexOf("Verify Factory batch rollout via read-only Worker status"));
  assert.match(gate,/STALE_EXPIRED=\$\(jq -r '\(\.refresh\.stale_operation == true\) and \(\.refresh\.status == "failed"\) and \(\.refresh\.component_status\.outputs == "refreshing"\) and \(\.refresh\.component_status\.ideas == "refreshing"\)'/);
  assert.match(gate,/\( "\$STALE_EXPIRED" == "true" && "\$ERROR" == "Refresh operation expired before completion; the previous complete snapshot is still in use\." \) \]\] && \(\( BUDGET_RETRIES < 3 \)\)/);
  assert.match(gate,/BUDGET_RETRIES=\$\(\(BUDGET_RETRIES \+ 1\)\)/);
  // After retries, leave the uploaded Worker live when refresh never completes
  // (stuck refreshing) instead of hard-failing COMPLETE and rolling back.
  assert.match(gate,/if \[\[ "\$COMPLETE" != "1" \]\]/);
  assert.match(gate,/leaving the Worker in place/);
  assert.match(gate,/\.refresh\.component_status\.outputs=="completed" and \.refresh\.component_status\.ideas=="completed"/);
  assert.match(gate,/test "\$GENERATION" != "\$BEFORE_GENERATION"/);
  assert.match(gate,/test "\$SNAPSHOT_AT" -gt "\$BEFORE_AT"/);
});
