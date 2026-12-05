import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("A3 OpenAI classify timeout is under one minute", () => {
  const source = read("services/pipeline-runner/a3/openai_classify.py");
  assert.match(source, /timeout=45/);
  assert.doesNotMatch(source, /timeout=300/);
});

test("Worker recovers only through durable A3 and classifies small uploads inline", () => {
  const funcs = read("apps/studio-api/worker-functions-03.mjs");
  const worker = read("apps/studio-api/worker.js");
  const heal = funcs.slice(funcs.indexOf("export async function studioHealStaleLibraryClassification("), funcs.indexOf("/*__STUDIO_WORKER_END:studioHealStaleLibraryClassification__*/"));
  assert.match(heal, /a3_durable_attempts !== true/);
  assert.match(heal, /classification_execution_state.eq.active/);
  assert.doesNotMatch(heal, /Date\.parse\(|stamped =|method: "PATCH"/);
  assert.match(heal, /intake_batch_id=like/);
  assert.match(funcs, /studioHealStaleLibraryClassification/);
  assert.match(funcs, /background: uploadedIds\.length > 3/);
  assert.match(worker, /studioHealStaleLibraryClassification\(env/);


  assert.match(worker, /0\.10\.995-produce-job-persist/);
});

test("Asset Manager tracks full batch outcomes without a false 60-second failure", () => {
  const ui = read("apps/studio-web/assets/app-item4-1008.js");
  assert.match(ui, /LIBRARY_CLASSIFY_WATCH_MAX_AGE_MS = 2 \* 60 \* 60 \* 1000/);
  assert.match(ui, /counts\.queued \+ counts\.active \+ counts\.unverified/);
  assert.match(ui, /counts\.completed/);
  assert.match(ui, /counts\.failed/);
  assert.doesNotMatch(ui, /Classification is taking too long/);
});

test("Recovery Classify all uses bounded single-image A3 admissions without unpausing publication", () => {
  const funcs = read("apps/studio-api/worker-functions-03.mjs");
  const start = funcs.indexOf("export async function classifyAllLibraryAssets(");
  const end = funcs.indexOf("/*__STUDIO_WORKER_END:classifyAllLibraryAssets__*/", start);
  assert.ok(start > 0 && end > start);
  const source = funcs.slice(start, end);
  assert.match(source, /recovery_a3_metadata_write_scoped/);
  assert.match(source, /const recoveryLimit = 5;/);
  assert.match(source, /record_ids: \[id\], trigger_a4: false, wait_for_next: false/);
  assert.match(source, /drain: false, background: true/);
  assert.match(source, /if \(recovery\) \{/);
  assert.doesNotMatch(source, /await stampLibraryAssetsClassifying\(/);
  assert.match(source, /A3 owns Processing/);
  assert.match(source, /A3 recovery rejected/);
});

test("A3 autonomous recovery has one independent owner before guarded scheduler return", () => {
  const worker = read("apps/studio-api/worker.js");
  const scheduled = worker.slice(worker.indexOf("async scheduled(event, env, ctx)"));
  const owner = scheduled.indexOf("ctx.waitUntil(studioHealStaleLibraryClassification(env");
  assert.ok(owner > 0 && owner < scheduled.indexOf("if (windowsOutageGuardedScheduler())"));
  assert.equal((scheduled.match(/studioHealStaleLibraryClassification\(env/g) || []).length, 1);
  assert.match(scheduled.slice(owner - 450, owner), /!recoverySupabaseCircuitOpen\(\)/);
});


test("legacy Drifter recovery is exact, bounded, and normal-mode only", () => {
  const funcs = read("apps/studio-api/worker-functions-03.mjs");
  const heal = funcs.slice(funcs.indexOf("export async function studioHealStaleLibraryClassification("), funcs.indexOf("/*__STUDIO_WORKER_END:studioHealStaleLibraryClassification__*/"));
  assert.match(heal, /const legacyRows = health\.recovery_read_only === true \? \[\]/);
  assert.match(heal, /airtable_record_id=in\.\(/);
  assert.match(heal, /legacyIds\.includes\(row\.airtable_record_id\)/);
  assert.match(heal, /\}\)\.slice\(0, 1\);/);
});

test("Quality Agent historical A3 recovery is bounded, normal-mode and one-shot", () => {
  const source = read("apps/studio-api/worker-functions-03.mjs");
  const heal = source.slice(source.indexOf("export async function studioHealStaleLibraryClassification("), source.indexOf("/*__STUDIO_WORKER_END:studioHealStaleLibraryClassification__*/"));
  assert.match(heal, /const freshRows = health\.recovery_read_only === true \? \[\]/);
  assert.match(heal, /classification_recovery_attempt\.is\.null/);
  assert.match(heal, /legacy_attempt_outcome_unverified,provider_timeout_outcome_unverified,canonical_commit_unverified/);
  assert.doesNotMatch(heal, /provider_policy_rejection/);
  assert.match(heal, /results\.length >= cap/);
  assert.match(heal, /QA_A3_FRESH_VISUAL_3462/);
});

test("historical recovery batches twenty-four ids independently of normal cap", () => {
  const funcs = read("apps/studio-api/worker-functions-03.mjs");
  const heal = funcs.slice(funcs.indexOf("export async function studioHealStaleLibraryClassification("), funcs.indexOf("/*__STUDIO_WORKER_END:studioHealStaleLibraryClassification__*/"));
  assert.match(heal, /historicalBatch[\s\S]*slice\(0, 24\)/);
  assert.match(heal, /record_ids: historicalBatch/);
  assert.match(heal, /fresh_visual_v2_local_frames/);
  const worker = read("apps/studio-api/worker.js");
  const owner = worker.indexOf("ctx.waitUntil(studioHealStaleLibraryClassification(env");
  assert.doesNotMatch(worker.slice(owner - 350, owner), /collectorMinute % 5/);
});
