import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readyJobAccountability } from "./idea-production-handoff-sla.mjs";
import {
  READY_PRODUCTION_MAX_CONCURRENCY,
  readyProductionClaim,
  readyProductionRecordAdmissionDeferral, recordReadyCapacityRetryHint, readReadyCapacityRetryHint,
  observeReadyAgedMonitor,
  readyProductionPressureWitnessDecision,
  readyProductionRecordPressureWitness,
  readyProductionWakePressureWitness,
  readyProductionRead,
  readyProductionBindSelectedPhotoClaim,
  readyProductionEnqueue,
  readyProductionDiscoveryBatches,
  readyProductionRecoverVerifiedVibeBridge,
  readyProductionFinishClaim,
  readyProductionList,
  readyProductionOutputsAwaitingFinalApproval,
  readyProductionPlanCoverage,
  readyProductionAssetWaitOnSameSelection,
  readyProductionRetryDelayMs,
  readyProductionSelectJobs,
  readyProductionMonitorTurn,
  overduePhotoReadyClaim,
  readyProductionClaimDue,
  readyProductionRecoverPhotoReadyRematch,
  readyProductionFailure,
} from "./ready-production-queue.mjs";

class FakeR2 {
  constructor() {
    this.rows = new Map();
    this.version = 0;
  }
  async get(key) {
    const row = this.rows.get(key);
    if (!row) return null;
    return {
      etag: row.etag,
      text: async () => row.body,
    };
  }
  async put(key, body, options = {}) {
    const current = this.rows.get(key);
    const onlyIf = options.onlyIf;
    const absent = onlyIf instanceof Headers && onlyIf.get("If-None-Match") === "*";
    if (absent && current) return null;
    if (onlyIf?.etagMatches && current?.etag !== onlyIf.etagMatches) return null;
    if (onlyIf?.etagMatches && !current) return null;
    const etag = `etag-${++this.version}`;
    this.rows.set(key, {
      body: String(body),
      etag,
      uploaded: new Date().toISOString(),
      customMetadata: options.customMetadata || {},
    });
    return { etag };
  }
  async list({ prefix }) {
    const objects = [...this.rows.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, row]) => ({ key, uploaded: row.uploaded, customMetadata: row.customMetadata }));
    return { objects, truncated: false };
  }
}

test("Ready-to-produce queue provides durable idempotent claims and stale-lease recovery", async () => {
  const bucket = new FakeR2();
  const first = await readyProductionEnqueue(bucket, {
    ideaId: "recReadyIdea000001",
    profileId: "recReadyProfile001",
    createdAt: "2026-10-19T12:00:00.000Z",
  });
  const duplicate = await readyProductionEnqueue(bucket, {
    ideaId: "recReadyIdea000001",
    profileId: "recReadyProfile001",
  });
  assert.equal(first.created, true);
  assert.equal(duplicate.created, false);
  assert.equal((await readyProductionList(bucket)).length, 1);

  const claimed = await readyProductionClaim(bucket, "recReadyIdea000001", "owner-a", 1_000, 5_000);
  assert.equal(claimed.job.status, "running");
  assert.equal(await readyProductionClaim(bucket, "recReadyIdea000001", "owner-b", 2_000, 5_000), null);
  const reclaimed = await readyProductionClaim(bucket, "recReadyIdea000001", "owner-b", 7_000, 5_000);
  assert.equal(reclaimed.owner, "owner-b");
  assert.equal(reclaimed.job.attempts, 2);
});

test("Ready-to-produce selection is globally bounded and fair across profiles", () => {
  const jobs = [
    { idea_id: "a", profile_id: "p1", status: "queued", created_at: "2026-10-19T12:00:00Z" },
    { idea_id: "b", profile_id: "p1", status: "queued", created_at: "2026-10-19T12:01:00Z" },
    { idea_id: "c", profile_id: "p2", status: "retry_wait", next_attempt_ms: 0, created_at: "2026-10-19T12:02:00Z" },
    { idea_id: "d", profile_id: "p3", status: "queued", created_at: "2026-10-19T12:03:00Z" },
  ];
  const selected = readyProductionSelectJobs(jobs, { nowMs: 10_000 });
  assert.equal(READY_PRODUCTION_MAX_CONCURRENCY, 2);
  assert.deepEqual(selected.map((job) => job.idea_id), ["a", "c"]);
});

test("Ready-to-produce failures back off and a completed claim releases its lease", async () => {
  const bucket = new FakeR2();
  await readyProductionEnqueue(bucket, { ideaId: "recReadyIdea000002", profileId: "recReadyProfile002" });
  const lease = await readyProductionClaim(bucket, "recReadyIdea000002", "owner-a", 1_000, 5_000);
  const retry = await readyProductionFinishClaim(bucket, lease, {
    status: "retry_wait",
    stage: "waiting_variants",
    last_error: "variants still preparing",
  }, 2_000);
  assert.equal(retry.owner, null);
  assert.equal(retry.next_attempt_ms, 2_000 + readyProductionRetryDelayMs(1));
  assert.equal(await readyProductionClaim(bucket, "recReadyIdea000002", "owner-b", 3_000), null);
});

test("Awaiting final approval requires complete review metadata, not a status label (#4632)", () => {
  const video = {id:"recVideo", fields:{ Output_Status:"Ready for Review",Review_Status:"Review Sent",
    Publish_Status:"Not Ready",Render_Status:"Rendered",Output_Caption:"Complete copy",
    Final_File_URL:"https://media.chicagoshining.com/studio/previews/video.mp4",
    Thumbnail_URL:"https://media.chicagoshining.com/studio/previews/cover.jpg" }};
  const photo = {id:"recPhoto",fields:{Output_Status:"Ready for Review",Review_Status:"",
    Publish_Status:"Not Ready",Render_Status:"Native Photo Route",Output_Caption:"Complete copy",
    Selected_Clip_Count:2,Studio_Preview_URL:"https://media.chicagoshining.com/studio/previews/photo.jpg",
    Thumbnail_URL:"https://media.chicagoshining.com/studio/previews/cover.jpg"}};
  assert.equal(readyProductionOutputsAwaitingFinalApproval([video,photo]),true);
  for (const patch of [{Output_Caption:""},{Render_Status:""},{Review_Status:"Approved"},
    {Output_Status:"In Production",Render_Status:"Rendering"},{Do_Not_Publish:true},
    {Final_File_URL:""},{Thumbnail_URL:""},{Publish_Status:"Ready to Schedule"}]) {
    assert.equal(readyProductionOutputsAwaitingFinalApproval([photo,{...video,fields:{...video.fields,...patch}}]),false);
  }
  assert.equal(readyProductionOutputsAwaitingFinalApproval([video,null]),false);
  assert.equal(readyProductionOutputsAwaitingFinalApproval([{id:"canonical",output_status:"Ready for Review",
    review_status:"Review Sent",publish_status:"Not Ready",render_status:"Rendered",
    output_caption:"Complete copy",final_file_url:"https://media.chicagoshining.com/studio/previews/video.mp4",
    thumbnail_url:"https://media.chicagoshining.com/studio/previews/cover.jpg"}]),true);
});

test("Worker continuously dispatches every Airtable-ready profile but never performs final approval", async () => {
  const worker = await readFile(new URL("./worker.js", import.meta.url), "utf8");
  const functions = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(worker, /version: "0\.10\.\d+(?:-[\w.-]+)?"/);
  assert.match(worker, /studio_ready_production_flow_v1: true/);
  const minuteCron = worker.slice(
    worker.indexOf('if (String(event?.cron || "").trim() === "* * * * *")'),
    worker.indexOf("// 2026-10-11 burn-kill"),
  );
  assert.match(minuteCron, /studioReadyProductionCronResume\(env, ctx\)/);
  // Regression for incident #907: Factory recovery must never block the
  // first planning attempt of another profile's already-asset-ready draft.
  assert.ok((minuteCron.match(/ctx\.waitUntil\(/g) || []).length >= 3,
    "cron must register Ready, Factory, and low-cost legacy backlog promises");
  assert.match(minuteCron, /autoListenOpenPhotoIdeas\(env, \{ limit: 2, initializeOnly: true \}\)/);
  assert.ok(minuteCron.indexOf("await studioReadyProductionCronResume(env, ctx)") <
    minuteCron.indexOf("await factoryBatchCronResume(env, ctx)"),
    "the ready dispatcher must start before potentially slow Factory recovery");
  assert.match(minuteCron, /console\.info\("Ready-to-produce one-minute dispatch"/);

  assert.match(functions, /Studio_Photo_Wait_Status}='Ready'/);
  const plan = functions.slice(functions.indexOf("function readyProductionIdeaPlan("),
    functions.indexOf("async function monitorReadyProductionRequest("));
  assert.match(plan, /selectedAdmissionPlan\(idea,requestRecord,\{f,canonicalProductionPlatforms,PR_PLATFORMS,/);
  const implementation = await readFile(new URL("./idea-auto-selected-admission.mjs", import.meta.url), "utf8");
  assert.match(implementation, /PR_PLATFORMS\.has\(platform\)/,
    "retired suggestions must never break an existing photo-ready draft");
  const dispatcher = functions.slice(
    functions.indexOf("async function studioReadyProductionCronResume"),
    functions.indexOf("export async function getStudioOperations(request"),
  );
  assert.match(dispatcher, /maxPerProfile: 1/);
  assert.match(dispatcher, /final_approval: "human_only"/);
  assert.doesNotMatch(dispatcher, /factoryApproveOutput|approveOutputRecordForPublishing|Review_Status:\s*"Approved"/);
  assert.doesNotMatch(dispatcher, /Autonomous_Produce_Enabled/);
});


test("P0 #907 exposes cron-stage diagnostics only through tenant-admin GET; no queue mutations", async () => {
  const worker = await readFile(new URL("./worker.js", import.meta.url), "utf8");
  const functions = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(worker, /const isReadyProductionDiagnosticRoute = url\.pathname === "\/api\/admin\/ready-production-diagnostic"/);
  assert.match(worker, /if \(isReadyProductionDiagnosticRoute\) \{\s*requirePermission\(authorization, "tenant_admin"\);\s*if \(request\.method !== "GET"\)/);
  assert.match(functions, /async function getStudioReadyProductionDiagnostic\(/);
  const diagnostic = functions.slice(functions.indexOf("export async function getStudioReadyProductionDiagnostic("), functions.indexOf("export async function getStudioOperations("));
  assert.match(diagnostic, /readyProductionRead\(env\.STUDIO_MEDIA, id\)/);
  assert.doesNotMatch(diagnostic, /readyProductionClaim|readyProductionEnqueue|studioReadyProductionCronResume\(/);
  const dispatcher = functions.slice(functions.indexOf("async function studioReadyProductionCronResume("), functions.indexOf("export \{ studioReadyProductionCronResume \}"));
  assert.match(dispatcher, /recordRun\("running"\)/);
  assert.match(dispatcher, /recordRun\("failed"/);
  assert.match(dispatcher, /recordRun\("completed"/);
  for (const stage of ["authorization", "discovery", "enqueue", "list", "claim", "process"]) {
    assert.match(dispatcher, new RegExp(stage));
  }
});

test("P0 #907 discovery requests only fields present on Airtable Idea Candidates", async () => {
  const source = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  const discovery = source.slice(source.indexOf("async function discoverReadyProductionIdeas("),
    source.indexOf("async function readyProductionRequestForIdea("));
  assert.ok(discovery.startsWith("async function discoverReadyProductionIdeas("));
  const queried = discovery.match(/fields:\s*\[([\s\S]*?)\]/);
  assert.ok(queried, "discovery must use a bounded explicit field projection");
  const fields = [...queried[1].matchAll(/"([^"]+)"/g)].map(match => match[1]);
  // Verified against the authoritative Idea Candidates table on 2026-10-19.
  // Production_Notes is a field on Production Requests, NOT Idea Candidates.
  const allowed = new Set([
    "Candidate_Title", "Candidate_Status", "Content_Profile", "Content Items",
    "Promoted_Content_Record_ID", "Production Requests", "Studio_Photo_Wait_Status",
    "Studio_Matched_Media_Assets", "Production_Config_Notes",
    "Production_Content_Type", "Production_Target_Platforms", "Suggested_Platforms",
    "Production_Include_Voiceover", "Production_Include_Background_Music",
    "Production_Include_Thumbnail", "Production_Video_Duration", "Test_Run_ID", "Create_Date",
  ]);
  assert.ok(fields.length >= 12, "cannot silently disable essential discovery fields");
  assert.deepEqual(fields.filter(name => !allowed.has(name)), [],
    "unknown projected fields cause a 422 that blocks the entire one-minute queue");
  assert.ok(!fields.includes("Production_Notes"));
  assert.ok(fields.includes("Production_Config_Notes"));
});

test("P0 #907 platform filtering imports PR_PLATFORMS across the Worker split", async () => {
  const worker = await readFile(new URL("./worker.js", import.meta.url), "utf8");
  const functions = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(worker, /const PR_PLATFORMS = new Set\(/);
  assert.match(worker, /\r?\n\s*PR_PLATFORMS,\r?\n/, "worker.js must export canonical PR_PLATFORMS");
  const workerImport = functions.match(/import\s*\{([\s\S]*?)\}\s*from "\.\/worker\.js";/);
  assert.ok(workerImport, "extracted module must import from worker.js");
  assert.match(workerImport[1], /\bPR_PLATFORMS\b/,
    "without this import, every eligible Ready idea fails with ReferenceError");
  const planner = functions.slice(functions.indexOf("function readyProductionIdeaPlan("),
    functions.indexOf("async function monitorReadyProductionRequest("));
  assert.match(planner, /selectedAdmissionPlan\(idea,requestRecord,\{f,canonicalProductionPlatforms,PR_PLATFORMS,/);
  const implementation = await readFile(new URL("./idea-auto-selected-admission.mjs", import.meta.url), "utf8");
  assert.match(implementation, /PR_PLATFORMS\.has\(platform\)/);
});

test("P0 #907 immediately reclaims only the corrected platform-registry ReferenceError", async () => {
  const bucket = new FakeR2();
  const ideaId = "recReadyIdea907Fix1";
  const profileId = "recReadyProfile907";
  await readyProductionEnqueue(bucket, { ideaId, profileId });
  const lease = await readyProductionClaim(bucket, ideaId, "owner-a", 1_000, 5_000);
  const parked = await readyProductionFinishClaim(bucket, lease, {
    status: "retry_wait",
    stage: "retry",
    last_error: "PR_PLATFORMS is not defined",
    retry_delay_ms: 30 * 60 * 1000,
  }, 2_000);
  assert.equal(parked.next_attempt_ms, 1_802_000);
  const recovered = await readyProductionEnqueue(bucket, { ideaId, profileId });
  assert.equal(recovered.created, false);
  assert.equal(recovered.revived, true);
  assert.equal(recovered.job.status, "queued");
  assert.equal(recovered.job.next_attempt_ms, 0);
  assert.equal(recovered.job.last_error, null);
  const claimed = await readyProductionClaim(bucket, ideaId, "owner-b", Date.now());
  assert.equal(claimed.job.attempts, 2, "recovery must not erase attempt history");
  assert.equal((await readyProductionList(bucket)).length, 1, "must not duplicate existing R2 job");
  assert.notEqual((await readyProductionEnqueue(bucket, { ideaId, profileId })).revived, true,
    "leased running job must not be reset");
  const other = "recReadyIdea907Fix2";
  await readyProductionEnqueue(bucket, { ideaId: other, profileId });
  const otherLease = await readyProductionClaim(bucket, other, "owner-c", 1_000, 5_000);
  await readyProductionFinishClaim(bucket, otherLease, {
    status: "retry_wait", stage: "retry", last_error: "Waiting for variant renderer",
    retry_delay_ms: 30 * 60 * 1000,
  }, 2_000);
  const unchanged = await readyProductionEnqueue(bucket, { ideaId: other, profileId });
  assert.notEqual(unchanged.revived, true);
  assert.equal(unchanged.job.status, "retry_wait");
  assert.equal(unchanged.job.next_attempt_ms, 1_802_000);
});

test("Ready dispatcher separately schedules new planning and due render monitors", () => {
  const jobs = [
    { idea_id: "old-monitor", profile_id: "miami", status: "awaiting_review", created_at: "2026-10-18T01:00:00Z" },
    { idea_id: "new-planner", profile_id: "chicago", status: "queued", created_at: "2026-10-18T02:00:00Z" },
    { idea_id: "other-planner", profile_id: "nyc", status: "queued", created_at: "2026-10-18T03:00:00Z" },
  ];
  assert.deepEqual(readyProductionSelectJobs(jobs, { nowMs: 10000 }).map((job) => job.idea_id),
    ["new-planner", "old-monitor"], "old render monitoring must not occupy both continuation slots");
  assert.deepEqual(readyProductionSelectJobs(jobs.slice(1), { nowMs: 10000 }).map((job) => job.idea_id),
    ["new-planner", "other-planner"], "when no monitor is due both slots can plan");
  jobs[0].next_attempt_ms = 10001;
  assert.deepEqual(readyProductionSelectJobs(jobs, { nowMs: 10000 }).map((job) => job.idea_id),
    ["new-planner", "other-planner"], "not-yet-due monitors cannot block ready drafts");
});

test("Awaiting-review jobs release the lease and defer monitoring while renders run", async () => {
  const bucket = new FakeR2();
  const ideaId = "recAwaitReview907";
  await readyProductionEnqueue(bucket, { ideaId, profileId: "recReadyProfile907" });
  const lease = await readyProductionClaim(bucket, ideaId, "first", 1_000, 5_000);
  const waiting = await readyProductionFinishClaim(bucket, lease, {
    status: "awaiting_review", stage: "production_render_qa",
  }, 2_000);
  assert.equal(waiting.status, "awaiting_review");
  assert.equal(waiting.next_attempt_ms, 182_000);
  assert.equal(waiting.owner, null);
  assert.equal(await readyProductionClaim(bucket, ideaId, "too-soon", 61_999), null);
  const retry = await readyProductionClaim(bucket, ideaId, "due", 183_000);
  assert.equal(retry.owner, "due");
});

test("Ready production backfills existing linked asset-ready autonomous drafts with blank photo status", async () => {
  const functions = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  const eligibility = functions.slice(functions.indexOf("function readyProductionExistingDraftEligible("),
    functions.indexOf("async function readyProductionRequestForIdea("));
  assert.match(eligibility, /Studio_Master_Asset_Status/);
  assert.match(eligibility, /Studio_Master_Asset_Count/);
  assert.match(eligibility, /linkedRecordIds\(f\(requestRecord, "Idea_Candidate"\)\)/);
  assert.match(eligibility, /origin=\(\?:autonomous\|prepare-to-review\)/);
  assert.match(eligibility, /return readyProductionExistingDraftEligible\(idea, requestRecord\)/);
  const delivery = await readFile(new URL("./ready-production-delivery.mjs", import.meta.url), "utf8");
  const draftQuery = delivery.slice(delivery.indexOf("export async function discoverAssetReadyProductionDraftsImpl("));
  assert.ok(draftQuery.startsWith("export async function discoverAssetReadyProductionDraftsImpl("));
  assert.match(eligibility, /return discoverAssetReadyProductionDraftsImpl\(env,options,/);
  assert.match(draftQuery, /sortField: "Created_At"/);
  assert.match(draftQuery, /Studio_Master_Asset_Status}='Ready'/);
  assert.match(draftQuery, /Studio_Master_Asset_Count}>0/);
  assert.doesNotMatch(draftQuery, /FIND\('origin=autonomous'/,
    "Ready-master discovery must not exclude older approved manual-origin drafts");
  const dispatcher = functions.slice(functions.indexOf("async function studioReadyProductionCronResume("),
    functions.indexOf("export { studioReadyProductionCronResume };"));
  assert.match(dispatcher, /discoverAssetReadyProductionDrafts\(env/);
  assert.match(dispatcher, /const known = new Map\(jobs\.map/);
  assert.match(dispatcher, /maxBackfillPerTick/);
  assert.match(dispatcher, /readyProductionEnqueue\(env.STUDIO_MEDIA/);
  assert.match(dispatcher, /draft_backfilled: backfilled/);
  assert.match(eligibility, /productionNotesRevisionOpen/,
    "human revision stays an explicit dispatch hold");
  assert.match(eligibility, /Candidate_Status/,
    "non-autonomous drafts need explicit Idea approval");
  const processor = functions.slice(functions.indexOf("async function processReadyProductionClaim("),
    functions.indexOf("async function studioReadyProductionCronResume("));
  assert.match(processor, /readyProductionIdeaEligible\(idea, requestRecord,\s*env\)/);
  assert.match(eligibility, /storyFirstAutomaticHandoffEnabled\(env\)/);
  assert.match(eligibility, /hasStoryHandoffApproval\(requestRecord\)/);
  assert.match(dispatcher, /readyProductionIdeaEligible\(idea, draft,\s*env\)/);
  assert.match(processor, /autonomousMasterMediaIds\(item4ParseJson/);
  assert.match(processor, /if \(!requestRecord\) \{/); // Only absent link may create a draft.
});

test("P0 #907 never treats an empty Ready plan as complete", async () => {
  const worker01 = await readFile(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  const worker04 = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  const autonomous = await readFile(new URL("./worker-functions-06.mjs", import.meta.url), "utf8");
  const item4 = worker01.slice(worker01.indexOf("export async function buildItem4OutputPlan("),
    worker01.indexOf("/*__STUDIO_WORKER_END:buildItem4OutputPlan__*/"));
  assert.match(item4, /if \(!plannedItems\.length\)/);
  assert.match(item4, /No supported platform output destinations in plan/);
  assert.ok(item4.indexOf("if (!plannedItems.length)") <
    item4.indexOf("await item4SyncPlanOutputs"),
    "must reject empty plan before writing any output or Ready state");

  const plan = worker04.slice(worker04.indexOf("function readyProductionIdeaPlan("),
    worker04.indexOf("async function monitorReadyProductionRequest("));
  assert.match(plan, /selectedAdmissionPlan\(idea,requestRecord,\{f,canonicalProductionPlatforms,PR_PLATFORMS,/);
  const implementation = await readFile(new URL("./idea-auto-selected-admission.mjs", import.meta.url), "utf8");
  assert.match(implementation, /autonomousItem4Platforms\(canonicalProductionPlatforms/);
  assert.match(implementation, /PR_PLATFORMS\.has\(platform\)/);
  assert.match(plan, /plan\.items\.length > 0/);
  const check = worker04.slice(worker04.indexOf("function autonomousHasUsableItem4Plan("),
    worker04.indexOf("async function monitorReadyProductionRequest("));
  assert.match(check, /Studio_Output_Plan_JSON/);
  assert.match(check, /Studio_Output_Plan_Status/);
  assert.match(check, /plan\.items\.length > 0/);

  const queued = worker04.slice(worker04.indexOf("async function processReadyProductionClaim("),
    worker04.indexOf("async function studioReadyProductionCronResume("));
  assert.match(queued, /if \(!autonomousHasUsableItem4Plan\(requestRecord\)\)/,
    "linked Draft with an empty Ready plan must be rebuilt before preparing variants");
  const finish = autonomous.slice(autonomous.indexOf("export async function finishAutonomousProductionRequest("), autonomous.indexOf("/*__STUDIO_WORKER_END:finishAutonomousProductionRequest__*/"));
  assert.match(finish, /if \(!autonomousHasUsableItem4Plan\(current\) \|\| ownerPlanMismatch \|\| photoReadyMismatch \|\| partialVideo\)/,
    "automatic continuation must rebuild invalid Ready plans and both types of mismatched destinations");
  assert.match(queued, /if \(!autonomousHasUsableItem4Plan\(requestRecord\)\) \{[\s\S]*?if \(!listenerOwned\) \{/,
    "listener-owned empty plans delegate to the same guarded finish path");
  assert.match(finish, /photoReadyPlan && !autonomousHasUsableItem4Plan\(current\)/,
    "listener-owned empty plans must pass the untouched-Draft repair fence before rebuilding");
  assert.match(finish, /await buildItem4OutputPlan\(planCall.request, env, planCall.url, authorization\)/);
  assert.match(finish, /photoReadyPlan && !photoReadyMatches\(current\)/,
    "listener-owned rebuilt destinations must be checked before variant preparation");
  const manual = worker04.slice(worker04.indexOf("export async function prepareIdeaToReview("),
    worker04.indexOf("/*__STUDIO_WORKER_END:prepareIdeaToReview__*/"));
  assert.match(manual, /autonomousItem4Platforms\(canonicalProductionPlatforms/);
  assert.match(manual, /fallback: !explicitlySelectedPlatforms/);
  assert.match(manual, /if \(!autonomousHasUsableItem4Plan\(requestRecord\)\)/);
});

test("P0 #907 releases invalid empty-plan retry once without losing lease or retry protection", async () => {
  const bucket = new FakeR2();
  const ideaId = "recEmptyPlan907NYC";
  const profileId = "recReadyProfile907";
  const obsolete = "Build a complete platform output plan before preparing platform media";
  await readyProductionEnqueue(bucket, { ideaId, profileId });
  const lease = await readyProductionClaim(bucket, ideaId, "original", 1_000, 5_000);
  const parked = await readyProductionFinishClaim(bucket, lease, {
    status: "retry_wait", stage: "retry", last_error: obsolete,
    retry_delay_ms: 30 * 60 * 1000,
  }, 2_000);
  assert.equal(parked.next_attempt_ms, 1_802_000);
  const resumed = await readyProductionEnqueue(bucket, { ideaId, profileId });
  assert.equal(resumed.created, false);
  assert.equal(resumed.revived, true);
  assert.equal(resumed.job.status, "queued");
  assert.equal(resumed.job.next_attempt_ms, 0);
  assert.equal(resumed.job.stage, "recovered_empty_item4_plan");
  assert.ok(resumed.job.empty_plan_recovered_at);
  assert.equal((await readyProductionList(bucket)).length, 1);
  const newLease = await readyProductionClaim(bucket, ideaId, "new-owner", Date.now());
  assert.equal(newLease.job.attempts, 2);
  assert.notEqual((await readyProductionEnqueue(bucket, { ideaId, profileId })).revived, true);

  // A real error persisting after the repair must NOT be retried instantly
  // on every one-minute tick. Keep the ordinary backoff and marker.
  const now = Date.now();
  const stillBroken = await readyProductionFinishClaim(bucket, newLease, {
    status: "retry_wait", stage: "retry", last_error: obsolete,
    retry_delay_ms: 30 * 60 * 1000,
  }, now);
  assert.ok(stillBroken.empty_plan_recovered_at);
  const next = await readyProductionEnqueue(bucket, { ideaId, profileId });
  assert.notEqual(next.revived, true);
  assert.equal(next.job.status, "retry_wait");
  assert.equal(next.job.next_attempt_ms, now + 30 * 60 * 1000);

  const otherId = "recOtherRetry907";
  await readyProductionEnqueue(bucket, { ideaId: otherId, profileId });
  const otherLease = await readyProductionClaim(bucket, otherId, "other", 1_000, 5_000);
  await readyProductionFinishClaim(bucket, otherLease, {
    status: "retry_wait", stage: "retry",
    last_error: "Production media still rendering", retry_delay_ms: 30 * 60 * 1000,
  }, 2_000);
  const untouched = await readyProductionEnqueue(bucket, { ideaId: otherId, profileId });
  assert.notEqual(untouched.revived, true);
  assert.equal(untouched.job.next_attempt_ms, 1_802_000);
});

test("a verified Vibe idea can use the planning slot without starving due review monitoring", () => {
  const jobs = [
    { idea_id: "old-photo", profile_id: "chicago", status: "queued", created_at: "2026-11-01T00:00:00Z" },
    { idea_id: "new-vibe", profile_id: "chicago", status: "queued", created_at: "2026-11-18T02:50:00Z" },
    { idea_id: "due-review", profile_id: "nyc", status: "awaiting_review", next_attempt_ms: 0, created_at: "2026-11-01T00:01:00Z" },
  ];
  const normal = readyProductionSelectJobs(jobs, { nowMs: Date.parse("2026-11-18T03:00:00Z") });
  assert.deepEqual(normal.map((job) => job.idea_id), ["old-photo", "due-review"]);
  const prioritized = readyProductionSelectJobs(jobs, {
    nowMs: Date.parse("2026-11-18T03:00:00Z"),
    priorityIdeaIds: ["new-vibe"],
  });
  assert.deepEqual(prioritized.map((job) => job.idea_id), ["new-vibe", "due-review"]);
  const notDue = readyProductionSelectJobs([
    { idea_id: "new-vibe", profile_id: "chicago", status: "retry_wait", next_attempt_ms: Date.parse("2026-11-19T00:00:00Z") },
    { idea_id: "old-photo", profile_id: "chicago", status: "queued" },
  ], { nowMs: Date.parse("2026-11-18T03:00:00Z"), priorityIdeaIds: ["new-vibe"] });
  assert.deepEqual(notDue.map((job) => job.idea_id), ["old-photo"]);
});

test("only the verified obsolete Vibe bridge snapshot error is requeued once", async () => {
  const bucket = new FakeR2();
  const ideaId = "recVibeBridge01001";
  await readyProductionEnqueue(bucket, { ideaId, profileId: "recProfileChicago01" });
  const lease = await readyProductionClaim(bucket, ideaId, "test-owner");
  assert.ok(lease);
  const oldError = "Autonomous bridge not ready: Master media must be Ready before source-to-production handoff. Platform output plan must be Ready before source-to-production handoff.";
  await readyProductionFinishClaim(bucket, lease, {
    status: "retry_wait", stage: "retry", last_error: oldError,
    retry_delay_ms: 30 * 60 * 1000,
  });
  const recovered = await readyProductionRecoverVerifiedVibeBridge(bucket, ideaId);
  assert.equal(recovered.revived, true);
  assert.equal(recovered.job.status, "queued");
  assert.equal(recovered.job.next_attempt_ms, 0);
  assert.ok(recovered.job.vibe_bridge_snapshot_recovered_at);
  assert.equal((await readyProductionRecoverVerifiedVibeBridge(bucket, ideaId)).revived, false);
  const otherId = "recVibeBridge01002";
  await readyProductionEnqueue(bucket, { ideaId: otherId });
  const otherLease = await readyProductionClaim(bucket, otherId, "test-owner-2");
  await readyProductionFinishClaim(bucket, otherLease, {
    status: "retry_wait", last_error: "Real media authority is missing",
    retry_delay_ms: 30 * 60 * 1000,
  });
  assert.equal((await readyProductionRecoverVerifiedVibeBridge(bucket, otherId)).revived, false);
});

test("#2574 obsolete missing destination retry is revived exactly once", async () => {
  const bucket = new FakeR2();
  const ideaId = "recMissingDest25740";
  await readyProductionEnqueue(bucket, { ideaId, profileId: "recProfileNYC2574" });
  const claimed = await readyProductionClaim(bucket, ideaId, "owner", Date.now());
  assert.ok(claimed);
  const obsolete = "No enabled platform destinations were found. Rebuild the platform plan before Prepare.";
  await readyProductionFinishClaim(bucket, claimed, {
    status: "retry_wait", stage: "retry", last_error: obsolete,
    retry_delay_ms: 30 * 60 * 1000,
  });
  const first = await readyProductionEnqueue(bucket, { ideaId });
  assert.equal(first.revived, true);
  assert.equal(first.job.status, "queued");
  assert.equal(first.job.next_attempt_ms, 0);
  assert.ok(first.job.missing_destinations_recovered_at);
  const second = await readyProductionEnqueue(bucket, { ideaId });
  assert.notEqual(second.revived, true);
  const retry = await readyProductionClaim(bucket, ideaId, "second-owner", Date.now());
  assert.ok(retry);
  await readyProductionFinishClaim(bucket, retry, {
    status: "retry_wait", stage: "retry", last_error: obsolete,
    retry_delay_ms: 30 * 60 * 1000,
  });
  const again = await readyProductionEnqueue(bucket, { ideaId });
  assert.notEqual(again.revived, true);
  assert.equal(again.job.status, "retry_wait");
  const foreignId = "recOtherDest257401";
  await readyProductionEnqueue(bucket, { ideaId: foreignId });
  const claim = await readyProductionClaim(bucket, foreignId, "owner-foreign", Date.now());
  await readyProductionFinishClaim(bucket, claim, {
    status: "retry_wait", last_error: "Meta provider cooldown",
    retry_delay_ms: 30 * 60 * 1000,
  });
  assert.notEqual((await readyProductionEnqueue(bucket, { ideaId: foreignId })).revived, true);
});

test("#2574 overdue photo-ready priority does not bypass backoff or monitoring", async () => {
  const src = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(src, /const overdueReadyIds = enqueued/);
  assert.match(src, /priorityIdeaIds: \[\.\.\.new Set\(\[\.\.\.priorityVibeIdeaIds, \.\.\.overdueReadyIds\]\)\]/);
  const now = Date.parse("2026-11-22T01:00:00Z");
  const jobs = [
    { idea_id:"older", profile_id:"nyc", status:"queued", next_attempt_ms:0, created_at:"2026-11-01T00:00:00Z" },
    { idea_id:"recovery", profile_id:"nyc", status:"queued", next_attempt_ms:0, created_at:"2026-11-21T14:45:00Z" },
    { idea_id:"monitor", profile_id:"miami", status:"awaiting_review", next_attempt_ms:0, created_at:"2026-11-01T00:00:00Z" },
  ];
  assert.deepEqual(readyProductionSelectJobs(jobs, { nowMs:now, priorityIdeaIds:["recovery"] })
    .map((j)=>j.idea_id), ["recovery","monitor"]);
  jobs[1].status = "retry_wait";
  jobs[1].next_attempt_ms = now + 100000;
  assert.deepEqual(readyProductionSelectJobs(jobs, { nowMs:now, priorityIdeaIds:["recovery"] })
    .map((j)=>j.idea_id), ["older","monitor"]);
});


test("#4090 one revision-bound delivery per Idea survives retries without replacing request identity",async()=>{
  const bucket=new FakeR2();
  const ideaId="rec00000000000001",profileId="rec00000000000002";
  const selectedPhotoIdentity={selection_revision:"aabbccdd-1234-4abc-8abc-123456789012",production_request_id:"rec00000000000003"};
  const opts={ideaId,profileId,selectedPhotoIdentity};
  const first=await readyProductionEnqueue(bucket,opts);
  assert.equal(first.created,true);
  assert.equal(first.job.selected_photo_revision,selectedPhotoIdentity.selection_revision);
  assert.equal(first.job.production_request_id,selectedPhotoIdentity.production_request_id);
  assert.equal((await readyProductionEnqueue(bucket,opts)).created,false);
  assert.equal((await readyProductionEnqueue(bucket,{ideaId,profileId})).created,false);
  await assert.rejects(()=>readyProductionEnqueue(bucket,{...opts,selectedPhotoIdentity:{...selectedPhotoIdentity,production_request_id:"rec00000000000004"}}),/conflicts/);
  await assert.rejects(()=>readyProductionEnqueue(bucket,{...opts,selectedPhotoIdentity:{...selectedPhotoIdentity,selection_revision:"aabbccdd-1234-4abc-8abc-123456789013"}}),/conflicts/);
  assert.equal((await readyProductionList(bucket)).length,1);
  const claim=await readyProductionClaim(bucket,ideaId,"owner-a",1000,5000);
  await assert.rejects(()=>readyProductionFinishClaim(bucket,claim,{status:"completed",production_request_id:"rec00000000000004"},2000),/cannot replace/);
  const retry=await readyProductionFinishClaim(bucket,claim,{status:"retry_wait",retry_delay_ms:1000},2000);
  assert.equal(retry.selected_photo_revision,selectedPhotoIdentity.selection_revision);
  assert.equal(retry.production_request_id,selectedPhotoIdentity.production_request_id);
  const resumed=await readyProductionClaim(bucket,ideaId,"owner-b",4000,5000);
  assert.equal(resumed.job.production_request_id,selectedPhotoIdentity.production_request_id);
});

test("#4090 existing unbound delivery adopts only verified revision under its live owner",async()=>{
  const bucket=new FakeR2(),ideaId="rec00000000000011",profileId="rec00000000000012";
  const identity={selection_revision:"aabbccdd-1234-4abc-8abc-123456789012",production_request_id:"rec00000000000013"};
  await readyProductionEnqueue(bucket,{ideaId,profileId});
  const claim=await readyProductionClaim(bucket,ideaId,"owner-a",1000,5000);
  assert.equal((await readyProductionEnqueue(bucket,{ideaId,profileId,selectedPhotoIdentity:identity})).job.selected_photo_revision,undefined);
  await assert.rejects(()=>readyProductionBindSelectedPhotoClaim(bucket,{...claim,owner:"other"},identity,profileId,2000),/owner or revision/);
  await assert.rejects(()=>readyProductionBindSelectedPhotoClaim(bucket,claim,identity,profileId,6000),/owner or revision/);
  const bound=await readyProductionBindSelectedPhotoClaim(bucket,claim,identity,profileId,2000);
  assert.equal(bound.selected_photo_revision,identity.selection_revision);
  assert.equal(bound.production_request_id,identity.production_request_id);
  assert.equal(bound.owner,"owner-a");
  await assert.rejects(()=>readyProductionBindSelectedPhotoClaim(bucket,claim,{...identity,production_request_id:"rec00000000000014"},profileId,2000),/owner or revision/);
  assert.equal((await readyProductionList(bucket)).length,1);
});


test("canonical ready-draft discovery preserves oldest-first fallback and deduplicates by request identity", async () => {
  const { discoverAssetReadyProductionDraftsImpl } = await import("./ready-production-delivery.mjs");
  const exact = { id: "recExisting", fields: { Studio_Master_Assets_JSON: "verified" } };
  const legacy = { id: "recExisting", fields: {} };
  const other = { id: "recApprovedLegacy", fields: {} };
  const calls = [];
  const deps = {
    studioSupabaseConfigured: () => true,
    studioWriteSource: () => "supabase",
    listSupabaseReadyAutomaticLibraryDrafts: async (_env, options) => {
      assert.equal(options.limit, 8);
      return [exact];
    },
    listRecords: async (_env, table, options) => {
      assert.equal(table, "requests");
      calls.push(options);
      return [legacy, other];
    },
    PRODUCTION_REQUEST_TABLE: "requests",
  };
  assert.deepEqual(await discoverAssetReadyProductionDraftsImpl({}, { limit: 8 }, deps), [exact, other]);
  assert.equal(calls[0].sortField, "Created_At");
  assert.equal(calls[0].sortDirection, "asc");
  assert.equal(calls[0].limit, 8);
  assert.match(calls[0].filterFormula, /Studio_Master_Asset_Status}='Ready'/);
  assert.match(calls[0].filterFormula, /Studio_Master_Asset_Count}>0/);
  assert.doesNotMatch(calls[0].filterFormula, /FIND\('origin=autonomous'/);
  assert.deepEqual(await discoverAssetReadyProductionDraftsImpl({}, { limit: 8 }, {
    ...deps, listRecords: async () => { throw Error("fallback unavailable"); }
  }), [exact]);
  assert.deepEqual(await discoverAssetReadyProductionDraftsImpl({}, { limit: 8 }, {
    ...deps, listSupabaseReadyAutomaticLibraryDrafts: async () => { throw Error("canonical unavailable"); }
  }), [legacy, other]);
  await assert.rejects(discoverAssetReadyProductionDraftsImpl({}, { limit: 8 }, {
    ...deps, listSupabaseReadyAutomaticLibraryDrafts: async () => { throw Error("canonical unavailable"); },
    listRecords: async () => { throw Error("fallback unavailable"); }
  }), /fallback unavailable/);
});


test("#3094 aged prepared library drafts are ranked before ordinary backlog without bypassing leases or existing priority",()=>{
 const now=Date.parse("2026-12-09T05:00:00Z");
 const make=(idea_id,profile_id,status="queued",extra={})=>({idea_id,profile_id,status,next_attempt_ms:0,...extra});
 const jobs=[make("old","one"),make("ready","two"),make("monitor","three","awaiting_review"),make("upload","four"),make("leased","five","running",{owner:"x",lease_expires_ms:now+60_000}),make("backoff","six","retry_wait",{next_attempt_ms:now+60_000})];
 assert.deepEqual(readyProductionSelectJobs(jobs,{nowMs:now,maxConcurrency:2,preparedLibraryIdeaIds:["ready","leased","backoff"]}).map(x=>x.idea_id),["ready","monitor"]);
 assert.deepEqual(readyProductionSelectJobs(jobs,{nowMs:now,maxConcurrency:2,priorityIdeaIds:["upload"],preparedLibraryIdeaIds:["ready"]}).map(x=>x.idea_id),["upload","monitor"]);
});

test("#3094 selected-photo broker deferral retains exact identity, yields fairly, and retries without charging attempts", async () => {
  const bucket = new FakeR2();
  const ideaId = "recReadyIdea000003";
  const profileId = "recReadyProfile001";
  const identity = { production_request_id: "recReadyReq000001",
    selection_revision: "bc95ff59-9c38-4795-9934-eb7e2b709771" };
  const { job } = await readyProductionEnqueue(bucket, { ideaId, profileId, selectedPhotoIdentity: identity });
  const other = (await readyProductionEnqueue(bucket, { ideaId: "recReadyIdea000004", profileId })).job;
  const deferred = await readyProductionRecordAdmissionDeferral(bucket, job, "capacity_or_circuit", 100_000);
  assert.equal(deferred.status, "queued");
  assert.equal(deferred.attempts, 0);
  assert.equal(deferred.last_admission_denial, "capacity_or_circuit");
  assert.equal(deferred.consecutive_admission_deferrals, 1);
  assert.equal(deferred.production_request_id, identity.production_request_id);
  assert.equal(deferred.selected_photo_revision, identity.selection_revision);
  assert.equal(deferred.next_attempt_ms, 190_000);
  assert.equal((await readyProductionRecordAdmissionDeferral(bucket, job, "broker_timeout", 100_100)).consecutive_admission_deferrals, 1,
    "stale concurrent denial must not overwrite the receipt");
  assert.deepEqual(readyProductionSelectJobs([deferred, other], { nowMs: 160_000, maxConcurrency: 1 }).map(j => j.idea_id), [other.idea_id]);
  assert.equal(await readyProductionClaim(bucket, ideaId, "early", 160_000), null);
  const lease = await readyProductionClaim(bucket, ideaId, "owner", 190_000, 5_000);
  assert.equal(lease.job.attempts, 1);
  assert.equal(lease.job.consecutive_admission_deferrals, 0);
  assert.equal(lease.job.last_admission_denial, "capacity_or_circuit");
  const held = await readyProductionRecordAdmissionDeferral(bucket, deferred, "broker_auth_denied", 191_000);
  assert.equal(held.owner, "owner");
  assert.equal(held.attempts, 1);
  assert.equal(held.last_admission_denial, "capacity_or_circuit");
  const completed = await readyProductionFinishClaim(bucket, lease, { status: "completed", completed_reason: "awaiting_final_approval" }, 192_000);
  await readyProductionRecordAdmissionDeferral(bucket, lease.job, "broker_timeout", 193_000);
  assert.deepEqual(await readyProductionRead(bucket, ideaId), completed);
});

test("#3094 admission deferral receipts distinguish broker failures, preserve waiting state and sanitize unknown reasons", async () => {
  const bucket = new FakeR2();
  const ideaId = "recReadyIdea000005";
  const { job } = await readyProductionEnqueue(bucket, { ideaId, profileId: "recReadyProfile001" });
  const first = await readyProductionRecordAdmissionDeferral(bucket, job, "broker_timeout", 100_000);
  const second = await readyProductionRecordAdmissionDeferral(bucket, first, "global_rpc_unconfirmed", 190_000);
  assert.equal(second.consecutive_admission_deferrals, 2);
  assert.equal(second.attempts, 0);
  assert.equal(second.last_admission_denial, "global_rpc_unconfirmed");
  const third = await readyProductionRecordAdmissionDeferral(bucket, second, "unexpected remote detail", 280_000);
  assert.equal(third.last_admission_denial, "unknown_admission_denial");
  assert.equal(third.consecutive_admission_deferrals, 3);
  assert.equal(third.status, "queued");
  assert.equal((await readyProductionRecordAdmissionDeferral(bucket, third, "capacity_or_circuit", 280_001)).next_attempt_ms, 370_000);
});

test("#3094 dispatcher journals all three preclaim denial branches and exposes read-only diagnostics", async () => {
  const source = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(source, /await deferAdmission\(job, admission\.denial_reason \|\| admission\.reason\)/);
  assert.match(source, /await deferAdmission\(job, "global_rpc_unconfirmed"\)/);
  assert.match(source, /await deferAdmission\(job, "global_capacity_denied"\)/);
  assert.match(source, /admission_deferrals: outcome\.admission_deferrals/);
  assert.match(source, /last_admission_denial: job\.last_admission_denial/);
});

test("#4615 stale unbound discovery can yield to exact selected-photo owner; bound or live work cannot",async()=>{
 const {retireUnownedReadyDiscovery}=await import("./ready-production-queue.mjs");
 const bucket=new FakeR2(),ideaId="recReadyIdea000001",profileId="recReadyProfile001";
 const first=await readyProductionEnqueue(bucket,{ideaId,profileId});
 assert.equal((await retireUnownedReadyDiscovery(bucket,{ideaId,profileId:"other",snapshot:first.job})).retired,false);
 const lease=await readyProductionClaim(bucket,ideaId,"owner",1000,5000);
 assert.equal((await retireUnownedReadyDiscovery(bucket,{ideaId,profileId,snapshot:lease.job,nowMs:2000})).retired,false);
 assert.equal((await retireUnownedReadyDiscovery(bucket,{ideaId,profileId,snapshot:first.job,nowMs:7000})).retired,false);
 const retired=await retireUnownedReadyDiscovery(bucket,{ideaId,profileId,snapshot:lease.job,nowMs:7000});
 assert.equal(retired.retired,true);assert.equal(retired.job.status,"blocked");
 const identity={selection_revision:"12345678-1234-4234-8234-123456789012",production_request_id:"rec00000000000001"};
 const bound=await readyProductionEnqueue(bucket,{ideaId,profileId,selectedPhotoIdentity:identity});
 assert.equal(bound.job.selected_photo_revision,identity.selection_revision);
 assert.equal((await retireUnownedReadyDiscovery(bucket,{ideaId,profileId,snapshot:bound.job})).retired,false);
});

test("#4615 selector cannot spend a slot on a live owner regardless of persisted status",()=>{
 const now=10000;
 const jobs=[
  {idea_id:"held-queued",profile_id:"la",status:"queued",owner:"other",lease_expires_ms:now+1000},
  {idea_id:"held-review",profile_id:"nyc",status:"awaiting_review",owner:"other",lease_expires_ms:now+1000},
  {idea_id:"available-la",profile_id:"la",status:"queued"},
  {idea_id:"available-nyc",profile_id:"nyc",status:"awaiting_review"},
 ];
 assert.deepEqual(readyProductionSelectJobs(jobs,{nowMs:now,priorityIdeaIds:["held-queued"]}).map(j=>j.idea_id),["available-la","available-nyc"]);
 assert.deepEqual(readyProductionSelectJobs(jobs,{nowMs:now+1001}).map(j=>j.idea_id),["held-queued","held-review"]);
});
test("#4615 duplicate inventory or second-pass filling cannot select an Idea twice",()=>{
 const a={idea_id:"a",profile_id:"one",status:"queued"};
 const b={idea_id:"b",profile_id:"one",status:"awaiting_review"};
 const c={idea_id:"c",profile_id:"two",status:"queued"};
 assert.deepEqual(readyProductionSelectJobs([a,a,b,c],{nowMs:10000,maxConcurrency:4,maxPerProfile:3}).map(j=>j.idea_id),["a","c","b"]);
});


test("#3334 an expired running photo-ready claim cannot starve behind ordinary ready drafts",async()=>{
  const now=Date.parse("2026-12-16T23:44:00Z");
  const stale={idea_id:"recPilsenExpired01",profile_id:"chicago",status:"running",stage:"production_backpressure",created_at:"2026-12-14T06:30:19Z",owner:"old-owner",lease_expires_ms:now-15*60*60*1000,next_attempt_ms:now-16*60*60*1000};
  const ordinary={idea_id:"recOrdinaryReady1",profile_id:"chicago",status:"queued",created_at:"2026-12-13T01:00:00Z",lease_expires_ms:0,next_attempt_ms:0};
  const monitor={idea_id:"recReviewMonitor1",profile_id:"miami",status:"awaiting_review",created_at:"2026-12-13T01:00:00Z"};
  assert.equal(overduePhotoReadyClaim(stale,now),true);
  assert.equal(overduePhotoReadyClaim(ordinary,now),true);
  const jobs=[ordinary,stale,monitor], priorityIdeaIds=jobs.filter(j=>overduePhotoReadyClaim(j,now)).map(j=>j.idea_id);
  assert.deepEqual(readyProductionSelectJobs(jobs,{nowMs:now,priorityIdeaIds}).map(j=>j.idea_id),[stale.idea_id,monitor.idea_id]);
  assert.equal(overduePhotoReadyClaim({...stale,lease_expires_ms:now+1},now),false);
  assert.equal(overduePhotoReadyClaim({...stale,next_attempt_ms:now+1},now),false);
  assert.equal(overduePhotoReadyClaim({...stale,status:"awaiting_review"},now),false);
  assert.equal(overduePhotoReadyClaim({...stale,status:"completed"},now),false);
  assert.equal(readyProductionClaimDue({...ordinary,owner:null,lease_expires_ms:now+1},now),false);
  assert.equal(readyProductionClaimDue({...ordinary,next_attempt_ms:"not-a-deadline"},now),false);
  const src=await readFile(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  assert.match(src,/overduePhotoReadyClaim\(entry\?\.job,priorityNow\)/);
  assert.match(src,/runnerWorkerLease\(env, "claim", job\.idea_id, owner\)/);
});

test("#3334 exact R2 CAS reclaims stale ownership only after expiry and exposes the new claim stage",async()=>{
  const bucket=new FakeR2(),ideaId="recExpiredClaim001",now=Date.now();
  await readyProductionEnqueue(bucket,{ideaId,profileId:"recProfile0000001",createdAt:new Date(now-3600000).toISOString()});
  const old=await readyProductionClaim(bucket,ideaId,"old",now,5000);
  assert.equal(old.job.stage,"claimed");
  assert.equal(await readyProductionClaim(bucket,ideaId,"new",now+4999,5000),null);
  const fresh=await readyProductionClaim(bucket,ideaId,"new",now+5001,5000);
  assert.equal(fresh.job.stage,"claimed");assert.equal(fresh.owner,"new");
  assert.equal(fresh.job.attempts,2);assert.equal(fresh.job.prior_stage,"claimed");
  await readyProductionFinishClaim(bucket,old,{status:"completed",stage:"stale_finish"},now+6000);
  const current=await readyProductionRead(bucket,ideaId);
  assert.equal(current.owner,"new");assert.equal(current.status,"running");
});

test("corrected photo match wakes only its superseded catalog error without losing attempts or stealing ownership",async()=>{
 const bucket=new FakeR2(),ideaId="recReadyIdea000001",profileId="recReadyProfile001",requestId="recReadyReq0000001",failed="rec12345678901234";
 const now=Date.parse("2026-12-17T00:04:30Z"),before=now-60000;
 await readyProductionEnqueue(bucket,{ideaId,profileId,now:new Date(before-60000).toISOString()});
 const lease=await readyProductionClaim(bucket,ideaId,"owner",before-5000);
 const prior=await readyProductionFinishClaim(bucket,lease,{status:"retry_wait",stage:"retry",last_error:"Photo-ready media needs correction: "+failed,production_request_id:requestId,retry_delay_ms:30*60000},before);
 const proof={idea_id:ideaId,request_id:requestId,profile_id:profileId,failed_asset:failed,receipt_at:new Date(now-2000).toISOString(),request_updated_at:new Date(now-1000).toISOString()};
 for(const invalid of [{...proof,request_id:"other"},{...proof,receipt_at:prior.updated_at},{...proof,failed_asset:"another"},{...proof,request_updated_at:prior.updated_at}]){
   assert.equal((await readyProductionRecoverPhotoReadyRematch(bucket,prior,invalid,now)).revived,false);
 }
 const recovered=await readyProductionRecoverPhotoReadyRematch(bucket,prior,proof,now);
 assert.equal(recovered.revived,true);assert.equal(recovered.job.status,"queued");
 assert.equal(recovered.job.attempts,prior.attempts); assert.equal(recovered.job.production_request_id,requestId);
 assert.equal(recovered.job.next_attempt_ms,0); assert.equal(recovered.job.last_error,null);
 assert.equal((await readyProductionRecoverPhotoReadyRematch(bucket,prior,proof,now)).revived,false);
 const owned=await readyProductionClaim(bucket,ideaId,"next-owner",now+1);
 assert.ok(owned);assert.equal((await readyProductionRecoverPhotoReadyRematch(bucket,prior,proof,now+2)).revived,false);
 assert.equal((await readyProductionRead(bucket,ideaId)).owner,"next-owner");
});

test("canonical GET outage retries promptly without touching unknown writes, active leases or lifetime attempts",async()=>{
 const bucket=new FakeR2(),ideaId="recReadyIdea000001",profileId="recReadyProfile001",requestId="recReadyReq0000001";
 const msg="Canonical Supabase read unavailable; no legacy archive fallback.",write="Canonical Supabase write uncommitted; no legacy archive fallback.";
 const now=Date.now(),before=now-3*60000;
 assert.deepEqual(readyProductionFailure({status:503,message:msg}),{message:msg,transient:true,retryDelayMs:120000});
 assert.equal(readyProductionFailure({status:503,message:write}).retryDelayMs,undefined);
 await readyProductionEnqueue(bucket,{ideaId,profileId});
 const lease=await readyProductionClaim(bucket,ideaId,"owner",before-1000);
 const prior=await readyProductionFinishClaim(bucket,lease,{status:"retry_wait",stage:"retry",last_error:msg,attempts:206,production_request_id:requestId,retry_delay_ms:30*60000},before);
 const nondiscovery=await readyProductionEnqueue(bucket,{ideaId,profileId});
 assert.equal(nondiscovery.job.next_attempt_ms,prior.next_attempt_ms);
 const recovered=await readyProductionEnqueue(bucket,{ideaId,profileId,canonicalIdeaDiscovery:true});
 assert.equal(recovered.revived,true);assert.equal(recovered.job.next_attempt_ms,before+120000);
 assert.equal(recovered.job.attempts,206);assert.equal(recovered.job.last_error,msg);
 assert.equal(recovered.job.updated_at,prior.updated_at);assert.equal(recovered.job.production_request_id,requestId);
 const next=await readyProductionClaim(bucket,ideaId,"next-owner",now);
 assert.ok(next);
 const observed=await readyProductionEnqueue(bucket,{ideaId,profileId,canonicalIdeaDiscovery:true});
 assert.equal(observed.job.owner,"next-owner");assert.equal(observed.job.status,"running");
 const failed=await readyProductionFinishClaim(bucket,next,{status:"retry_wait",last_error:write,retry_delay_ms:30*60000},now);
 const preserved=await readyProductionEnqueue(bucket,{ideaId,profileId,canonicalIdeaDiscovery:true});
 assert.equal(preserved.job.next_attempt_ms,failed.next_attempt_ms);
});

test("#3334 oldest due attempt wins within priority lane instead of repeatedly selecting older deferred Ideas",()=>{
  const now=Date.parse("2026-12-17T01:18:00Z");
  const older={idea_id:"older-idea",profile_id:"chicago",status:"retry_wait",stage:"production_backpressure",
    created_at:"2026-12-10T00:00:00Z",updated_at:"2026-12-17T01:15:59Z",attempts:208,
    next_attempt_ms:Date.parse("2026-12-17T01:16:59Z"),lease_expires_ms:0};
  const tiffany={idea_id:"tiffany",profile_id:"chicago",status:"retry_wait",stage:"production_backpressure",
    created_at:"2026-12-14T06:31:00Z",updated_at:"2026-12-17T00:21:18Z",attempts:189,
    next_attempt_ms:Date.parse("2026-12-17T00:22:18Z"),lease_expires_ms:0};
  const monitor={idea_id:"monitor",profile_id:"miami",status:"awaiting_review",
    created_at:"2026-12-10T00:00:00Z",next_attempt_ms:now-300000};
  const newerMonitor={...monitor,idea_id:"recent-monitor",profile_id:"miami",next_attempt_ms:now-1000};
  const backoff={...tiffany,idea_id:"future",profile_id:"nyc",next_attempt_ms:now+1};
  const live={...tiffany,idea_id:"live",profile_id:"nyc",status:"running",lease_expires_ms:now+1};
  const jobs=[older,tiffany,newerMonitor,monitor,backoff,live],priorityIdeaIds=[older.idea_id,tiffany.idea_id,backoff.idea_id,live.idea_id];
  const choose=(a=jobs)=>readyProductionSelectJobs(a,{nowMs:now,priorityIdeaIds}).map(x=>x.idea_id);
  assert.deepEqual(choose(),["tiffany","monitor"]);
  const deferred={...tiffany,next_attempt_ms:now+60000};
  assert.deepEqual(choose([older,deferred,newerMonitor,monitor,backoff,live]),["older-idea","monitor"]);
  // A still-active lease or future backoff cannot jump the queue.
  assert.equal(choose().includes("future"),false);
  assert.equal(choose().includes("live"),false);
  // Ranking only, no mutation of the exact due snapshots.
  assert.equal(tiffany.next_attempt_ms,Date.parse("2026-12-17T00:22:18Z"));
  assert.equal(older.attempts,208);
});

test("#5098 repeated pressure deferrals preserve durable job but do not charge production attempts", async()=>{
  const bucket=new FakeR2(),id="recPressureIdea5098",profile="recProfile5098";
  const now=Date.parse("2026-12-19T03:00:00Z");
  await readyProductionEnqueue(bucket,{ideaId:id,profileId:profile,now:new Date(now).toISOString()});
  let tick=now;
  for(let i=0;i<3;i++){
    const lease=await readyProductionClaim(bucket,id,"owner-"+i,tick);
    assert.ok(lease);
    assert.equal(lease.job.attempts,1);
    const outcome=await readyProductionFinishClaim(bucket,lease,{
      status:"retry_wait",stage:"production_backpressure",retry_delay_ms:300000,
      pressure_reason:"global_production_pressure",last_error:null
    },tick+100);
    assert.equal(outcome.attempts,0);
    assert.equal(outcome.consecutive_pressure_deferrals,i+1);
    assert.equal(outcome.owner,null);
    assert.equal(outcome.production_request_id,null);
    assert.equal(await readyProductionClaim(bucket,id,"early",tick+299999),null);
    tick=outcome.next_attempt_ms;
  }
  const eligible=await readyProductionClaim(bucket,id,"eligible",tick);
  const done=await readyProductionFinishClaim(bucket,eligible,{
    status:"awaiting_review",stage:"production_render_qa",production_request_id:"recAcceptedRequest5098"
  },tick+100);
  assert.equal(done.attempts,1);
  assert.equal(done.consecutive_pressure_deferrals,0);
  assert.equal(done.production_request_id,"recAcceptedRequest5098");
});

test("#5098 pressure accounting cannot undo an existing request or a different claim owner",async()=>{
  const bucket=new FakeR2(),id="recExisting5098";
  const now=Date.parse("2026-12-19T03:00:00Z");
  await readyProductionEnqueue(bucket,{ideaId:id,profileId:"recProfile5098",now:new Date(now).toISOString()});
  const first=await readyProductionClaim(bucket,id,"first",now);
  await readyProductionFinishClaim(bucket,first,{status:"retry_wait",stage:"retry",retry_delay_ms:1000,
    production_request_id:"recExistingRequest5098"},now+100);
  const existing=await readyProductionClaim(bucket,id,"second",now+1200);
  const wrong=await readyProductionFinishClaim(bucket,{...existing,owner:"other"},{
    status:"retry_wait",stage:"production_backpressure",retry_delay_ms:300000},now+1300);
  assert.equal(wrong.owner,"second");
  assert.equal(wrong.attempts,2);
  const result=await readyProductionFinishClaim(bucket,existing,{
    status:"retry_wait",stage:"production_backpressure",retry_delay_ms:300000},now+1400);
  assert.equal(result.attempts,2);
  assert.equal(result.production_request_id,"recExistingRequest5098");
  assert.equal(result.consecutive_pressure_deferrals,0);
});

const proofFor=(job,now,extra={})=>({
  schema:"studio.ready-pressure-witness.1",idea_id:job.idea_id,profile_id:job.profile_id,
  complete_material_event_coverage:true,contiguous:true,epoch:"canonical-test",
  observed_at_ms:now,valid_until_ms:now+60_000,
  idea_generation:1,profile_generation:1,asset_generation:1,request_generation:1,
  recovery_owner_generation:1,physical_global_generation:1,physical_profile_generation:1,
  submitted_global_generation:1,submitted_profile_generation:1,...extra,
});
async function pressureFixture() {
  const bucket=new FakeR2();
  await readyProductionEnqueue(bucket,{ideaId:"recReadyIdea000001",profileId:"recReadyProfile001"});
  const lease=await readyProductionClaim(bucket,"recReadyIdea000001","owner-a",1000,10000);
  const denial=proofFor(lease.job,1500,{denial_kind:"capacity",denial_owner:lease.owner,
    denial_claim_id:lease.job.claim_id,denial_attempt:lease.job.attempts,denial_reason:"global_production_pressure"});
  const denied=await readyProductionFinishClaim(bucket,lease,{
    status:"retry_wait",stage:"production_backpressure",retry_delay_ms:300000,
    pressure_reason:"global_production_pressure",pressure_denial_observation:denial},2000);
  const recorded=await readyProductionRecordPressureWitness(bucket,denied,proofFor(denied,2000),2000);
  assert.equal(recorded.recorded,true);
  return {bucket,denied:recorded.job};
}
test("#5098 pressure witness unchanged vs material physical, reservation, eligibility and owner changes",async()=>{
  const {bucket,denied}=await pressureFixture();
  const at=3000,seq=bucket.version;
  assert.equal(readyProductionPressureWitnessDecision(denied,proofFor(denied,at),at),"unchanged");
  assert.equal(bucket.version,seq);
  for(const k of ["idea_generation","profile_generation","asset_generation","request_generation",
  "recovery_owner_generation","physical_global_generation","physical_profile_generation",
  "submitted_global_generation","submitted_profile_generation"]) {
    assert.equal(readyProductionPressureWitnessDecision(denied,proofFor(denied,at,{[k]:2}),at),"wake");
  }
  const wake=await readyProductionWakePressureWitness(bucket,denied,proofFor(denied,at,{submitted_profile_generation:2}),at);
  assert.equal(wake.woke,true);
  assert.equal(wake.job.next_attempt_ms,0);
  assert.equal(wake.job.status,"retry_wait");
  assert.equal(wake.job.attempts,denied.attempts);
  assert.equal(wake.job.owner,null);
  assert.equal(wake.job.production_request_id,null);
  assert.equal((await readyProductionWakePressureWitness(bucket,denied,proofFor(denied,at,{submitted_profile_generation:2}),at)).woke,false);
  assert.ok(await readyProductionClaim(bucket,denied.idea_id,"ordinary-new-owner",at,10000));
});
test("#5098 pressure witness missing, stale, incomplete, wrong scope and rollback use normal governed path",async()=>{
  const {denied}=await pressureFixture(),at=4000;
  for(const proof of [null,proofFor(denied,at,{contiguous:false}),proofFor(denied,at,{complete_material_event_coverage:false}),
    proofFor(denied,at,{idea_generation:0}),proofFor(denied,at,{epoch:"other"}),
    proofFor(denied,at,{valid_until_ms:at}),proofFor(denied,at,{profile_id:"recOther"}),
    proofFor(denied,at,{submitted_profile_generation:undefined})]) {
    assert.equal(readyProductionPressureWitnessDecision(denied,proof,at),"normal");
  }
  for(const patch of [{owner:"in-flight"},{production_request_id:"recExisting"},{status:"running"},
    {selected_photo_revision:"selected"},{stage:"human_revision"}]) {
    assert.equal(readyProductionPressureWitnessDecision({...denied,...patch},proofFor(denied,at),at),"normal");
  }
});
test("#5098 pressure witness CAS loser never overwrites a newer claim",async()=>{
  const {bucket,denied}=await pressureFixture(),at=3000;
  const put=bucket.put.bind(bucket);
  bucket.put=async(key,body,opts)=>{
    bucket.put=put;
    await put(key,JSON.stringify({...denied,status:"running",owner:"new-owner",lease_expires_ms:99999}),{});
    return put(key,body,opts);
  };
  const wake=await readyProductionWakePressureWitness(bucket,denied,proofFor(denied,at,{physical_global_generation:2}),at);
  assert.equal(wake.woke,false);
  assert.equal((await readyProductionRead(bucket,denied.idea_id)).owner,"new-owner");
});

test("#5098 pressure witness stale late finish and duplicate ack leave state untouched",async()=>{
  const bucket=new FakeR2(),ideaId="recReadyIdea000001",profileId="recReadyProfile001";
  await readyProductionEnqueue(bucket,{ideaId,profileId});
  const outcome={status:"retry_wait",stage:"production_backpressure",retry_delay_ms:300000};
  const expired=await readyProductionClaim(bucket,ideaId,"old",1000,500);
  const before=bucket.version;
  assert.equal(await readyProductionFinishClaim(bucket,expired,outcome,1501),null);
  assert.equal(bucket.version,before);
  const current=await readyProductionClaim(bucket,ideaId,"new",2000,2000);
  assert.equal(await readyProductionFinishClaim(bucket,expired,outcome,2100),null);
  assert.equal((await readyProductionRead(bucket,ideaId)).owner,"new");
  assert.equal(await readyProductionFinishClaim(bucket,{...current,job:{...current.job,attempts:999}},outcome,2100),null);
  assert.equal((await readyProductionRead(bucket,ideaId)).status,"running");
  const finished=await readyProductionFinishClaim(bucket,current,outcome,2200);
  assert.equal(finished.consecutive_pressure_deferrals,1);
  const after=bucket.version;
  assert.equal(await readyProductionFinishClaim(bucket,current,outcome,2300),null);
  assert.equal(bucket.version,after);
});

test("#5098 G1 denial followed by G2 before record cannot suppress newly eligible work",async()=>{
  const bucket=new FakeR2();
  const ideaId="recReadyIdea000001",profileId="recReadyProfile001";
  await readyProductionEnqueue(bucket,{ideaId,profileId});
  const lease=await readyProductionClaim(bucket,ideaId,"owner-a",1000,10000);
  const observation=proofFor(lease.job,1500,{denial_kind:"capacity",denial_owner:lease.owner,
    denial_claim_id:lease.job.claim_id,denial_attempt:lease.job.attempts,denial_reason:"global_production_pressure"});
  const denied=await readyProductionFinishClaim(bucket,lease,{
    status:"retry_wait",stage:"production_backpressure",retry_delay_ms:300000,
    pressure_reason:"global_production_pressure",pressure_denial_observation:observation},2000);
  assert.equal(denied.pressure_denial_observation,undefined);
  assert.equal(readyProductionPressureWitnessDecision(denied,proofFor(denied,3000),3000),"normal");
  const newer=proofFor(denied,3000,{physical_global_generation:2});
  assert.equal((await readyProductionRecordPressureWitness(bucket,denied,newer,3000)).reason,"denial_generation_changed");
  assert.equal(readyProductionPressureWitnessDecision(denied,newer,3000),"wake");
  const wake=await readyProductionWakePressureWitness(bucket,denied,newer,3000);
  assert.equal(wake.woke,true);
  assert.equal(wake.job.pressure_denial_witness,null);
  assert.ok(await readyProductionClaim(bucket,ideaId,"next-owner",3000,10000));
});
test("#5098 unproven denial cannot establish a suppression baseline",async()=>{
  for (const scenario of ["missing","wrong-owner","stale","unavailable"]) {
    const bucket=new FakeR2(),ideaId="recReadyIdea000001",profileId="recReadyProfile001";
    await readyProductionEnqueue(bucket,{ideaId,profileId});
    const lease=await readyProductionClaim(bucket,ideaId,"owner-a",1000,10000);
    const reason=scenario==="unavailable"?"production_inventory_unavailable":"global_production_pressure";
    const proof=proofFor(lease.job,scenario==="stale"?999:1500,{
      denial_kind:"capacity",denial_owner:scenario==="wrong-owner"?"other":lease.owner,
      denial_claim_id:lease.job.claim_id,denial_attempt:lease.job.attempts,denial_reason:reason});
    const denied=await readyProductionFinishClaim(bucket,lease,{
      status:"retry_wait",stage:"production_backpressure",retry_delay_ms:300000,
      pressure_reason:reason,pressure_denial_observation:scenario==="missing"?undefined:proof},2000);
    assert.equal(denied.pressure_denial_witness,null);
    const late=proofFor(denied,3000);
    assert.equal((await readyProductionRecordPressureWitness(bucket,denied,late,3000)).reason,"unverified");
    assert.equal(readyProductionPressureWitnessDecision({...denied,pressure_change_witness:late},late,3000),"normal");
  }
});

test("#5098 complete denial contract covers both physical inventory and submitted reservation capacity",async()=>{
  for (const reason of ["global_production_pressure","profile_production_pressure",
    "committed_production_pressure","committed_profile_production_pressure"]) {
    const bucket=new FakeR2(),ideaId="recReadyIdea000001",profileId="recReadyProfile001";
    await readyProductionEnqueue(bucket,{ideaId,profileId});
    const lease=await readyProductionClaim(bucket,ideaId,"owner-a",1000,10000);
    const proof=proofFor(lease.job,1500,{denial_kind:"capacity",denial_owner:lease.owner,
      denial_claim_id:lease.job.claim_id,denial_attempt:lease.job.attempts,denial_reason:reason});
    const denied=await readyProductionFinishClaim(bucket,lease,{
      status:"retry_wait",stage:"production_backpressure",retry_delay_ms:300000,
      pressure_reason:reason,pressure_denial_observation:proof},2000);
    const settled=await readyProductionRecordPressureWitness(bucket,denied,proofFor(denied,3000),3000);
    assert.equal(settled.recorded,true);
    assert.equal(readyProductionPressureWitnessDecision(settled.job,proofFor(denied,3000),3000),"unchanged");
  }
});


test("#5098 same owner and refunded attempt cannot finish or establish witness on new claim",async()=>{
  const bucket=new FakeR2(),ideaId="recReadyIdea000001",profileId="recReadyProfile001";
  await readyProductionEnqueue(bucket,{ideaId,profileId});
  const first=await readyProductionClaim(bucket,ideaId,"reused",1000,10000);
  const outcome={status:"retry_wait",stage:"production_backpressure",retry_delay_ms:1000,pressure_reason:"global_production_pressure"};
  const priorProof=proofFor(first.job,1200,{denial_kind:"capacity",denial_owner:first.owner,denial_claim_id:first.job.claim_id,denial_attempt:first.job.attempts,denial_reason:outcome.pressure_reason});
  const denied=await readyProductionFinishClaim(bucket,first,outcome,1500);
  const second=await readyProductionClaim(bucket,ideaId,"reused",denied.next_attempt_ms,10000);
  assert.equal(first.job.attempts,second.job.attempts);
  assert.notEqual(first.job.claim_id,second.job.claim_id);
  const before=bucket.version;
  assert.equal(await readyProductionFinishClaim(bucket,first,outcome,2600),null);
  await readyProductionFinishClaim(bucket,first,{status:"completed",stage:"stale_success"},2600);
  assert.equal(bucket.version,before);
  assert.equal((await readyProductionRead(bucket,ideaId)).claim_id,second.job.claim_id);
  const staleProof={...priorProof,observed_at_ms:2600,valid_until_ms:6000};
  const final=await readyProductionFinishClaim(bucket,second,{...outcome,pressure_denial_observation:staleProof},2700);
  assert.equal(final.pressure_denial_witness,null);
  assert.equal(final.attempts,0);
});

test("deterministic native asset blockers slow repeat qualification without suppressing real recovery",async()=>{
  const bucket=new FakeR2(),ideaId="rec00000000000001",profileId="rec00000000000002";
  const now=1000000,selection="ordered source set A",asset="rec00000000000003";
  await readyProductionEnqueue(bucket,{ideaId,profileId,now:new Date(now).toISOString()});
  const failure={status:"retry_wait",stage:"waiting_assets",retry_delay_ms:300000,last_error:"Photo A: uncleared rights",
    asset_blocker:{code:"rights_unverified",asset_id:asset,selection_identity:selection}};
  let at=now,job;
  for(const [count,delay] of [[1,300000],[2,1800000],[3,7200000],[4,7200000]]){
    const lease=await readyProductionClaim(bucket,ideaId,"owner",at);
    job=await readyProductionFinishClaim(bucket,lease,failure,at+1);
    assert.equal(job.asset_wait.count,count);
    assert.equal(job.next_attempt_ms,at+1+delay);
    assert.equal(readyProductionAssetWaitOnSameSelection(job,selection,profileId,at+2),true);
    assert.equal(readyProductionClaimDue(job,at+2),false);
    at=job.next_attempt_ms;
  }
  const before=job.next_attempt_ms-1000;
  for(const options of [{canonicalIdeaDiscovery:true,nativeSelectionIdentity:selection},
    {canonicalIdeaDiscovery:false,nativeSelectionIdentity:"B"},{canonicalIdeaDiscovery:true,nativeSelectionIdentity:null}]){
    const same=await readyProductionEnqueue(bucket,{ideaId,profileId,...options,now:new Date(before).toISOString()});
    assert.equal(same.job.next_attempt_ms,job.next_attempt_ms);
    assert.equal(same.revived??false,false);
  }
  const wake=await readyProductionEnqueue(bucket,{ideaId,profileId,canonicalIdeaDiscovery:true,nativeSelectionIdentity:"B",now:new Date(before).toISOString()});
  assert.equal(wake.revived,true);
  assert.equal(wake.job.status,"queued");
  assert.equal(wake.job.asset_wait,null);
  assert.equal(wake.job.attempts,4);
  const lease=await readyProductionClaim(bucket,ideaId,"owner2",before);
  const changed=await readyProductionFinishClaim(bucket,lease,{...failure,asset_blocker:{...failure.asset_blocker,selection_identity:"B"}},before+1);
  assert.equal(changed.asset_wait.count,1);
  assert.equal(changed.next_attempt_ms,before+1+300000);
  const next=await readyProductionClaim(bucket,ideaId,"owner3",changed.next_attempt_ms);
  const transport=await readyProductionFinishClaim(bucket,next,{status:"retry_wait",stage:"retry",last_error:"service unavailable",retry_delay_ms:120000},changed.next_attempt_ms+1);
  assert.equal(transport.asset_wait,null);
  assert.equal(transport.next_attempt_ms,changed.next_attempt_ms+1+120000);
});

test("material blocker change resets delay; a technical classification error never uses catalog backoff",async()=>{
  const bucket=new FakeR2(),ideaId="rec00000000000011",profileId="rec00000000000012";
  await readyProductionEnqueue(bucket,{ideaId,profileId,now:new Date(10000).toISOString()});
  const failure={status:"retry_wait",stage:"waiting_assets",retry_delay_ms:300000,last_error:"classification needed",
    asset_blocker:{code:"classification_required",asset_id:"rec00000000000013",selection_identity:"A"}};
  let l=await readyProductionClaim(bucket,ideaId,"owner",10000);
  let j=await readyProductionFinishClaim(bucket,l,failure,10001);
  l=await readyProductionClaim(bucket,ideaId,"owner",j.next_attempt_ms);
  j=await readyProductionFinishClaim(bucket,l,{...failure,last_error:"source unavailable",asset_blocker:{...failure.asset_blocker,code:"master_missing"}},j.next_attempt_ms+1);
  assert.equal(j.asset_wait.count,1);
  l=await readyProductionClaim(bucket,ideaId,"owner",j.next_attempt_ms);
  const ambiguous=await readyProductionFinishClaim(bucket,l,{...failure,asset_blocker:{...failure.asset_blocker,code:"asset_unverified"}},j.next_attempt_ms+1);
  assert.equal(ambiguous.asset_wait,null);
});

test("production completion reconciles exact saved plan with distinct Factory-ready destinations",()=>{
  const request={id:"recPlan",fields:{Studio_Output_Plan_Status:"Ready",Studio_Output_Plan_JSON:JSON.stringify({
    schema_version:"item4.output-plan.1",production_request_record_id:"recPlan",
    items:[{platform:"Instagram",output_type:"Carousel"},{platform:"TikTok",output_type:"Multi-Photo"}]
  })}};
  const f=(record,key)=>record.fields[key];
  const make=(id,platform,type,extra={})=>({id,fields:{Platform:platform,Studio_Output_Type:type,Output_Status:"Ready for Review",
    Review_Status:"Review Sent",Publish_Status:"Not Ready",Render_Status:"Native Photo Route",Output_Caption:"Complete copy",
    Selected_Clip_Count:2,Studio_Preview_URL:"https://media.chicagoshining.com/studio/previews/photo.jpg",
    Thumbnail_URL:"https://media.chicagoshining.com/studio/previews/cover.jpg",...extra}});
  const ig=make("recIg","Instagram","Carousel"),tt=make("recTt","TikTok","Multi-Photo");
  const check=(rows,req=request)=>readyProductionPlanCoverage(req,rows,f);
  assert.equal(check([ig,tt]).complete,true);
  assert.deepEqual(check([ig]).missing_output_routes,["TikTok / Multi-Photo"]);
  assert.equal(check([ig]).complete,false);
  assert.equal(check([ig,ig]).output_count,1);
  assert.equal(check([ig,ig]).plan_check_reason,"output_identity_or_route_conflict");
  assert.equal(check([ig,make("recWrong","TikTok","Video Draft")]).complete,false);
  assert.equal(check([ig,tt,make("recExtra","YouTube","Short")]).complete,false);
  const pending=make("recTt","TikTok","Multi-Photo",{Output_Status:"In Production"});
  assert.deepEqual(check([ig,pending]).pending_output_routes,["TikTok / Multi-Photo"]);
  assert.equal(check([ig,pending]).complete,false);
  const held=make("recTt","TikTok","Multi-Photo",{Do_Not_Publish:true});
  assert.equal(check([ig,held]).complete,false);
  assert.equal(check([ig,held]).plan_check_reason,"planned_output_operator_hold");
  assert.equal(check([held]).plan_check_reason,"planned_output_missing");
  assert.equal(check([ig,{...held,fields:{...held.fields,Studio_Render_Review_Hold_Active:true}}]).plan_check_reason,"planned_output_not_factory_ready");
  assert.equal(check([ig,{...held,fields:{...held.fields,Factory_Review_Handoff_Safety_Hold_At:"2026-12-20T01:00:00Z"}}]).plan_check_reason,"planned_output_not_factory_ready");
  assert.equal(check([ig,{...held,fields:{...held.fields,Thumbnail_URL:""}}]).plan_check_reason,"planned_output_not_factory_ready");
  assert.equal(check([ig,tt],{...request,fields:{...request.fields,Studio_Output_Plan_JSON:"{}"}}).complete,false);
  assert.equal(check([ig,tt],{...request,id:"recOther"}).complete,false);
  const stamp="2026-12-20T06:00:00.000Z";
  const approved=make("recIg","Instagram","Carousel",{Output_Status:"Approved for Publishing",Review_Status:"Approved",
    Publish_Status:"Ready to Schedule",Review_Decision_At:stamp,Review_Notes:"Studio Pipeline approved for publishing at "+stamp+"."});
  assert.equal(check([approved,tt]).complete,true);
  assert.equal(check([{...approved,fields:{...approved.fields,Review_Notes:""}},tt]).complete,false);
  assert.equal(check([{...approved,fields:{...approved.fields,Do_Not_Publish:true}},tt]).complete,false);
  assert.equal(check([approved]).complete,false);
});

test("Idea diagnostic is explicitly clicked, exact-ID, read-only and no automatic polling",async()=>{
 const web=await readFile(new URL("../studio-web/assets/app-item4-1008.js",import.meta.url),"utf8");
 const start=web.indexOf("async function checkIdeaProductionProgress(");
 const end=web.indexOf("function ideaRowHtml(",start);
 const reader=web.slice(start,end);
 assert.match(reader,/ready-production-diagnostic\?ideas=/);
 assert.match(reader,/retries:0/);
 assert.match(reader,/textContent/);
 assert.match(reader,/missing_output_routes/);
 assert.doesNotMatch(reader,/setInterval|setTimeout|method:\s*["']POST|innerHTML/);
 assert.match(web,/\[data-idea-diagnostic\]/);
 assert.match(web,/studioSession\?\.permissions\?\.tenant_admin&&r\.production_mode==="automatic"/);
});

 test("scheduling quarantine is a named deferred stage, not a generic retry",()=>{
 const message="Scheduling lane requires reconciliation before another reservation can proceed";
 assert.deepEqual(readyProductionFailure({status:423,message}),{message,transient:false,stage:"awaiting_schedule_reconciliation",retryDelayMs:1800000});
 });


test("#4874 due I4 commitments drain before prepared Drafts without overriding lease, backoff, or monitor lane",()=>{
  const now=Date.parse("2026-12-20T05:00:00Z");
  const make=(idea_id,profile_id,status="queued",extra={})=>({idea_id,profile_id,status,next_attempt_ms:0,...extra});
  const request="recReadyReq000001";
  const draft=make("draft","one");
  const submitted=make("submitted","two","retry_wait",{stage:"awaiting_i4",production_request_id:request});
  const monitor=make("monitor","three","awaiting_review");
  const backed=make("backed","four","retry_wait",{stage:"awaiting_i4",production_request_id:request,next_attempt_ms:now+1});
  const leased=make("leased","five","running",{prior_stage:"awaiting_i4",production_request_id:request,lease_expires_ms:now+1});
  const unbound=make("unbound","six","retry_wait",{stage:"awaiting_i4"});
  const opts={nowMs:now,maxConcurrency:2,preparedLibraryIdeaIds:["draft"]};
  assert.deepEqual(readyProductionSelectJobs([draft,monitor,backed,leased,unbound,submitted],opts).map(x=>x.idea_id),["submitted","monitor"]);
  assert.deepEqual(readyProductionSelectJobs([draft,monitor,backed,leased,unbound],opts).map(x=>x.idea_id),["draft","monitor"]);
  assert.deepEqual(readyProductionSelectJobs([draft,monitor,{...leased,lease_expires_ms:now-1}],opts).map(x=>x.idea_id),["leased","monitor"]);
});

test("precise governor reasons survive deferral without spending a production attempt", async()=>{
  for (const reason of ["database_circuit","lease_conflict","fanout_turn_reserved","worker_capacity","maintenance_active"]) {
    const bucket = new FakeR2();
    const {job}=await readyProductionEnqueue(bucket,{ideaId:"recReadyIdea000003",profileId:"recReadyProfile001"});
    const result=await readyProductionRecordAdmissionDeferral(bucket,job,reason,100_000);
    assert.equal(result.last_admission_denial,reason);
    assert.equal(result.attempts,0);
    assert.equal(result.next_attempt_ms,190_000);
  }
});

test("#4874 overdue retries outside new-Idea discovery share the oldest-due lane without extra slots",()=>{
 const now=Date.parse("2026-12-20T17:38:00Z");
 const fresh={idea_id:"fresh",profile_id:"A",status:"queued",created_at:new Date(now-60000).toISOString()};
 const old={idea_id:"old",profile_id:"A",status:"retry_wait",stage:"retry",attempts:1,
   next_attempt_ms:now-30*60000,lease_expires_ms:0};
 const monitor={idea_id:"review",profile_id:"B",status:"awaiting_review"};
 const select=(row,extra=[])=>readyProductionSelectJobs([fresh,row,monitor,...extra],{
   nowMs:now,maxConcurrency:2,maxPerProfile:1,priorityIdeaIds:["fresh"]}).map(j=>j.idea_id);
 assert.deepEqual(select(old),["old","review"]);
 for(const patch of [{next_attempt_ms:now-29*60000},{next_attempt_ms:now+1},{next_attempt_ms:0},
  {lease_expires_ms:now+1},{lease_expires_ms:now-1},{status:"blocked"},{attempts:0},
  {stage:"production_backpressure"},{stage:"waiting_assets"},{stage:"awaiting_i4_parent"}])
    assert.deepEqual(select({...old,...patch}),["fresh","review"]);
 const committed={...old,idea_id:"bound",stage:"awaiting_i4",production_request_id:"recBound",next_attempt_ms:now-1};
 assert.deepEqual(select(old,[committed]),["bound","review"]);
});

test("#4874 accepted narrated first turn survives discovery rotation and preserves commitments and limits",()=>{
 const nowMs=200000, selected={status:"queued",stage:"discovered",next_attempt_ms:0,attempts:0,
   idea_id:"new",profile_id:"ny",production_request_id:"recReadyReq000001",selected_photo_revision:"bc95ff59-9c38-4795-9934-eb7e2b709771"};
 const retry={idea_id:"older",profile_id:"ny",status:"retry_wait",next_attempt_ms:1};
 const pick=(job,extra=[])=>readyProductionSelectJobs([retry,job,...extra],{nowMs,priorityIdeaIds:["older"]}).map(x=>x.idea_id);
 assert.deepEqual(pick(selected,[{idea_id:"monitor",profile_id:"la",status:"awaiting_review"}]),["new","monitor"]);
 assert.deepEqual(pick(selected,[{...retry,idea_id:"commit",stage:"awaiting_i4",production_request_id:"recBound"}]),["commit"]);
 for(const patch of [{selected_photo_revision:"bad"},{production_request_id:null},{next_attempt_ms:nowMs+1},
   {next_attempt_ms:100,consecutive_admission_deferrals:1},{status:"blocked"}])
   assert.deepEqual(pick({...selected,...patch}),["older"]);
});

test("#4874 newly selected native package joins due planning before unprioritized retries only",()=>{
 const job={idea_id:"selected",profile_id:"ny",status:"queued",stage:"discovered",next_attempt_ms:0};
 const old={idea_id:"retry",profile_id:"ny",status:"retry_wait",next_attempt_ms:1};
 const pick=j=>readyProductionSelectJobs([old,j],{nowMs:10,selectedReadyIds:new Set(["selected"])}).map(x=>x.idea_id);
 assert.deepEqual(pick(job),["selected"]);
 assert.deepEqual(pick({...job,next_attempt_ms:11}),["retry"]);
});

test("#4874 request-bound draft work shares oldest-due planning after discovery rotates",()=>{
 const nowMs=200000;
 const fresh={idea_id:"new",profile_id:"NY",status:"queued",stage:"discovered",next_attempt_ms:190000};
 const draft={idea_id:"draft",profile_id:"NY",status:"retry_wait",stage:"waiting_variants",attempts:1,
   next_attempt_ms:180000,lease_expires_ms:0,owner:null,production_request_id:"recReadyReq000001"};
 const monitor={idea_id:"monitor",profile_id:"LA",status:"awaiting_review"};
 const pick=(patch={},extra=[])=>readyProductionSelectJobs([fresh,monitor,{...draft,...patch},...extra],
   {nowMs,maxConcurrency:2,maxPerProfile:1,selectedReadyIds:["new"]}).map(j=>j.idea_id);
 assert.deepEqual(pick(),["draft","monitor"]);
 assert.deepEqual(pick({stage:"production_backpressure"}),["draft","monitor"]);
 for(const patch of [{production_request_id:null},{production_request_id:"bad"},{attempts:0},{status:"blocked"},
    {status:"completed"},{owner:"live",lease_expires_ms:nowMs+10},{next_attempt_ms:nowMs+1},
    {stage:"waiting_assets"},{stage:"awaiting_i4_parent"},{stage:"awaiting_schedule_reconciliation"},
    {next_attempt_ms:195000,consecutive_admission_deferrals:1}])
    assert.deepEqual(pick(patch),["new","monitor"]);
 assert.deepEqual(pick({},[{...draft,idea_id:"bound",stage:"awaiting_i4",next_attempt_ms:199999}]),["bound","monitor"]);
 assert.deepEqual(readyProductionSelectJobs([],{nowMs}),[]);
});

test("#4874 overdue variant check takes one turn ahead of historical retries, then ages anew",()=>{
 const nowMs=3600000;
 const old={idea_id:"historical",status:"retry_wait",stage:"retry",profile_id:"NY",attempts:4,
    lease_expires_ms:0,next_attempt_ms:1000};
 const draft={...old,idea_id:"draft",production_request_id:"recReadyReq000001",
   stage:"waiting_variants",next_attempt_ms:nowMs-300000};
 const pick=(delta={},others=[])=>readyProductionSelectJobs([old,{...draft,...delta},...others],
   {nowMs,maxPerProfile:1}).map(j=>j.idea_id);
 assert.deepEqual(pick(),["draft"]);
 for(const patch of [{next_attempt_ms:nowMs-299999},{next_attempt_ms:nowMs+100},{stage:"waiting_assets"},
    {stage:"production_backpressure"},{attempts:0},{production_request_id:null},{lease_expires_ms:nowMs+1}])
   assert.deepEqual(pick(patch),["historical"]);
 assert.deepEqual(pick({},[{...draft,idea_id:"submitted",stage:"awaiting_i4",next_attempt_ms:nowMs}]),["submitted"]);
});

test("#4874 adopted accepted narration gets one turn despite earlier unbound attempts",async()=>{
 const bucket=new FakeR2(),ideaId="recReadyIdea000001",profileId="recReadyProfile001";
 await readyProductionEnqueue(bucket,{ideaId,profileId});
 const lease=await readyProductionClaim(bucket,ideaId,"old",1000,5000);
 await readyProductionFinishClaim(bucket,lease,{status:"blocked",completed_reason:"no_longer_eligible"},2000);
 const selectedPhotoIdentity={selection_revision:"12345678-1234-4234-8234-123456789012",production_request_id:"rec00000000000001"};
 const {job}=await readyProductionEnqueue(bucket,{ideaId,profileId,selectedPhotoIdentity});
 assert.equal(job.attempts,1);
 assert.equal(job.stage,"rediscovered");
 const old={idea_id:"older",profile_id:profileId,status:"retry_wait",next_attempt_ms:1};
 const pick=(j,extra=[])=>readyProductionSelectJobs([old,j,...extra],{nowMs:5000,priorityIdeaIds:["older"]}).map(x=>x.idea_id);
 assert.deepEqual(pick(job),[ideaId]);
 assert.deepEqual(pick(job,[{...old,idea_id:"commit",stage:"awaiting_i4",production_request_id:"recBound"}]),["commit"]);
 for(const patch of [{status:"blocked"},{last_error:"held"},{stage:"discovered"},{selected_photo_revision:null},
  {production_request_id:null},{owner:"other",lease_expires_ms:6000},{next_attempt_ms:6000},
  {next_attempt_ms:100,consecutive_admission_deferrals:1}])assert.deepEqual(pick({...job,...patch}),["older"]);
 const first=await readyProductionClaim(bucket,ideaId,"accepted",5000,5000);
 assert.equal(first.job.attempts,2);
 assert.deepEqual(pick(first.job),["older"]);
});


test("#4874 unchanged parentless readback does not spend producer attempts or crowd the ready lane",async()=>{
  const bucket=new FakeR2(),id="recReadyIdea000001",profile="recReadyProfile001",request="recReadyReq000001";
  const now=Date.parse("2026-12-21T03:00:00Z");
  const wait={status:"retry_wait",stage:"awaiting_i4_parent",retry_delay_ms:300000,
      production_request_id:request,last_error:"I4 Content Item not yet committed; existing Submitted request preserved"};
  await readyProductionEnqueue(bucket,{ideaId:id,profileId:profile});
  let lease=await readyProductionClaim(bucket,id,"first",now);
  let job=await readyProductionFinishClaim(bucket,lease,wait,now+100);
  // First discovery/binding retains history and the normal five-minute wait.
  assert.equal(job.attempts,1);
  assert.equal(job.next_attempt_ms,now+100+300000);
  let tick=job.next_attempt_ms;
  for(let i=0;i<3;i++){
    lease=await readyProductionClaim(bucket,id,"observe"+i,tick);
    assert.equal(lease.job.attempts,2);
    job=await readyProductionFinishClaim(bucket,lease,wait,tick+100);
    assert.equal(job.attempts,1);
    assert.equal(job.production_request_id,request);
    assert.equal(job.consecutive_parent_wait_observations,i+1);
    assert.equal(job.next_attempt_ms,tick+100+(i===0?600000:900000));
    assert.equal(await readyProductionClaim(bucket,id,"early",job.next_attempt_ms-1),null);
    tick=job.next_attempt_ms;
  }
  // Actual committed parent advances normally; no refund and no inherited delay.
  lease=await readyProductionClaim(bucket,id,"progress",tick);
  job=await readyProductionFinishClaim(bucket,lease,{...wait,stage:"awaiting_i4",last_error:"I4 parent committed; awaiting guarded destination reconciliation"},tick+100);
  assert.equal(job.attempts,2);
  assert.equal(job.consecutive_parent_wait_observations,0);
  assert.equal(job.next_attempt_ms,tick+100+300000);
});

test("#4874 a stale or changed parentless observation cannot refund or release a live claim",async()=>{
  const bucket=new FakeR2(),id="recReadyIdea000001",profile="recReadyProfile001",request="recReadyReq000001";
  const now=Date.parse("2026-12-21T03:00:00Z");
  const revision="bc95ff59-9c38-4795-9934-eb7e2b709771";
  const wait={status:"retry_wait",stage:"awaiting_i4_parent",retry_delay_ms:300000,
    production_request_id:request,last_error:"I4 Content Item not yet committed; existing Submitted request preserved"};
  await readyProductionEnqueue(bucket,{ideaId:id,profileId:profile,selectedPhotoIdentity:{production_request_id:request,selection_revision:revision}});
  let lease=await readyProductionClaim(bucket,id,"first",now);
  let job=await readyProductionFinishClaim(bucket,lease,wait,now+100);
  const tick=job.next_attempt_ms;
  lease=await readyProductionClaim(bucket,id,"original",tick,5000);
  const stale=await readyProductionFinishClaim(bucket,lease,wait,tick+5000);
  assert.equal(stale,null);
  const current=await readyProductionClaim(bucket,id,"current",tick+5001);
  assert.ok(current);
  assert.equal(await readyProductionFinishClaim(bucket,lease,wait,tick+5002),null);
  const unchanged=await readyProductionRead(bucket,id);
  assert.equal(unchanged.owner,"current");
  assert.equal(unchanged.attempts,3);
  const done=await readyProductionFinishClaim(bucket,current,{...wait,last_error:"Unconfirmed transport result"},tick+5003);
  assert.equal(done.attempts,3);
  assert.equal(done.selected_photo_revision,revision);
  assert.equal(done.next_attempt_ms,tick+5003+300000);
});


test("#4874 overdue Factory continuation cannot be starved by the same profile's new planning",()=>{
  const now=Date.parse("2026-12-21T03:00:00Z");
  const active={idea_id:"plan-ny",profile_id:"ny",status:"queued",created_at:new Date(now-60_000).toISOString()};
  const monitor={idea_id:"monitor-ny",profile_id:"ny",status:"awaiting_review",next_attempt_ms:now-15*60_000,lease_expires_ms:0};
  const other={idea_id:"plan-miami",profile_id:"miami",status:"queued",created_at:new Date(now-20_000).toISOString()};
  const select=(row,first=active,extra=[other])=>readyProductionSelectJobs([first,row,...extra],{
    nowMs:now,maxConcurrency:2,maxPerProfile:1,priorityIdeaIds:[first.idea_id]}).map(x=>x.idea_id);
  assert.deepEqual(select(monitor),["monitor-ny","plan-miami"]);
  assert.deepEqual(select(monitor,active,[]),["monitor-ny"]);
  // Recent monitor deadlines, active claims and unproven default timestamps
  // preserve the ordinary planning-first order.
  for(const patch of [{next_attempt_ms:now-14*60_000},{next_attempt_ms:0},{next_attempt_ms:now+1},
      {lease_expires_ms:now+1},{status:"blocked"}])
    assert.deepEqual(select({...monitor,...patch}),["plan-ny","plan-miami"]);
  const committed={...active,status:"retry_wait",stage:"awaiting_i4",production_request_id:"recReadyReq000001"};
  assert.deepEqual(select(monitor,committed),["plan-ny","plan-miami"]);
  // Monitoring the family sets a fresh deadline; the next turn returns to
  // due planning without a new scheduler, owner, or additional capacity.
  assert.deepEqual(select({...monitor,next_attempt_ms:now+180000}),["plan-ny","plan-miami"]);
  assert.deepEqual(select({...monitor,profile_id:"other"}),["plan-ny","monitor-ny"]);
});

test("operator-held-only monitoring retains the pending family with the longest existing review interval",async()=>{
 const bucket=new FakeR2(),id="recReadyIdea000001",profile="recReadyProfile001";
 const now=Date.parse("2026-12-21T03:00:00Z");
 await readyProductionEnqueue(bucket,{ideaId:id,profileId:profile});
 let lease=await readyProductionClaim(bucket,id,"held",now);
 let job=await readyProductionFinishClaim(bucket,lease,{status:"awaiting_review",stage:"production_render_qa",
   plan_check_reason:"planned_output_operator_hold",production_request_id:"recReadyReq000001"},now+10);
 assert.equal(job.status,"awaiting_review");
 assert.equal(job.plan_check_reason,"planned_output_operator_hold");
 assert.equal(job.next_attempt_ms,now+10+300000);
 lease=await readyProductionClaim(bucket,id,"inspect",job.next_attempt_ms);
 job=await readyProductionFinishClaim(bucket,lease,{status:"awaiting_review",stage:"production_render_qa",
   plan_check_reason:"planned_output_not_factory_ready",production_request_id:"recReadyReq000001"},now+300020);
 assert.equal(job.next_attempt_ms,now+300020+180000);
});

import {eligibleSnapshot,exactCompletionCandidate,prioritizeCompletionCandidate,reconcileExactCompletion,completionClaimGeneration,completionReceiptRestricted,completionReceiptFailure} from "./ready-production-completion-4874.mjs";
test("#4874 exact stale receipt-only candidate respects scope, generation, lease, expiration and profile cap",async()=>{
 const now=1797936800000;
 const j={schema:"studio.ready-production.1",idea_id:"reckspFJA3LPb7OWH",profile_id:"recProfile",status:"retry_wait",stage:"completion_receipt_reconciliation_required",attempts:2,completion_receipt_only_4874:"1797904043965",last_error:"exact_completion_coverage_unverified",
   updated_at:new Date(1797936177693).toISOString(),next_attempt_ms:1797936297693,lease_expires_ms:0};
 assert.equal(eligibleSnapshot(j,now),true);
 for(const patch of [{owner:"other"},{lease_expires_ms:now+1},{attempts:3},{next_attempt_ms:now+1},{updated_at:new Date(now).toISOString()},{idea_id:"recOther"}])
   assert.equal(eligibleSnapshot({...j,...patch},now),false);
 let reads=0;assert.equal(await exactCompletionCandidate(async()=>{reads++;return j},Date.parse("2026-12-22T14:01:00Z")),null);assert.equal(reads,0);
 assert.equal(await exactCompletionCandidate(async()=>{reads++;return j},now),j);assert.equal(reads,1);
 const a={idea_id:"recOther",profile_id:"recProfile"},b={idea_id:"recOther2",profile_id:"recOtherProfile"};
 assert.deepEqual(prioritizeCompletionCandidate([a,b],j),[j,b]);
});
test("#4874 exact completion requires a fresh reciprocal promoted request and all six unique Factory-ready outputs",async()=>{
 const id="reckspFJA3LPb7OWH",rid="recBSIjQKHpOIYsMr";
 const lease={job:{idea_id:id,prior_stage:"completion_receipt_reconciliation_required",attempts:3,status:"running",completion_receipt_only_4874:"1797936177693"}};
 const items=[["Instagram","Reel"],["Instagram","Story"],["Facebook","Reel"],["Facebook","Story"],["YouTube","Short"],["TikTok","Video"]].map(([platform,output_type])=>({platform,output_type}));
 const req={id:rid,fields:{Request_Status:"Promoted",Studio_Output_Plan_Status:"Ready",Studio_Output_Plan_JSON:{schema_version:"item4.output-plan.1",production_request_record_id:rid,items}}};
 const rows=items.map((item,i)=>({id:"recOutput"+i,fields:{Output_ID:13638+i,Platform:item.platform,Studio_Output_Type:item.output_type,Output_Status:"Ready for Review",Review_Status:"Review Sent",Publish_Status:"Not Ready",Render_Status:"Rendered",Output_Caption:"Complete copy",Final_File_URL:"https://example.com/finished.mp4",Thumbnail_URL:"https://media.chicagoshining.com/studio/previews/cover.jpg"}}));
 let writes=0;const deps={idea:async()=>({id,fields:{Candidate_Status:"Promoted"}}),delivery:async()=>({requestRecord:req}),outputs:async()=>rows,f:(r,k)=>r.fields[k],revisionOpen:()=>false,
  finish:async(l,o)=>{writes++;assert.equal(l,lease);return o;}};
 const result=await reconcileExactCompletion(lease,deps);assert.equal(result.status,"completed");assert.equal(result.output_count,6);assert.equal(writes,1);
 for(const patch of [{outputs:async()=>rows.slice(0,5)},{outputs:async()=>[rows[0],...rows.slice(0,5)]},{outputs:async()=>[{...rows[0],fields:{...rows[0].fields,Do_Not_Publish:true}},...rows.slice(1)]},{revisionOpen:()=>true},{delivery:async()=>({requestRecord:{...req,id:"wrong"}})},{idea:async()=>({id,fields:{Candidate_Status:"Generated"}})}])
  await assert.rejects(reconcileExactCompletion(lease,{...deps,...patch}),/exact_completion_/);
 assert.equal(writes,1);
 const stamp="2026-12-22T10:43:00Z", profile="recProfile1234567";
 const nativeRows=rows.map(row=>({...row,fields:{...row.fields,Content_Profile:[profile],
  Output_Status:"Approved for Publishing",Review_Status:"Approved",Publish_Status:"Ready to Schedule",Review_Decision_At:stamp,
  SM_Factory_Supabase_Approval_Receipt:{authority:"supabase",output_record_id:row.id,output_number:row.fields.Output_ID,
   profile_record_id:profile,request_id:"batch_123456789",approval_actor_record_id:"recActor123456789",actor_provenance:"authenticated_factory_submission",approved_at:stamp,scheduled:true,scheduled_for:"2026-12-23T10:43:00Z"}}}));
 assert.equal((await reconcileExactCompletion(lease,{...deps,outputs:async()=>nativeRows})).status,"completed");
 assert.equal(writes,2);
 const rec=nativeRows[0].fields.SM_Factory_Supabase_Approval_Receipt;
 for(const patch of [{authority:"legacy"},{output_record_id:"recOther"},{output_number:13639},
   {profile_record_id:"recOther"},{request_id:"bad"},{approval_actor_record_id:"anonymous"},{actor_provenance:"legacy_batch_actor_not_captured"},{approved_at:"2026-12-21T10:43:00Z"},
   {scheduled:false},{scheduled_for:"unknown"}]){
  const bad={...nativeRows[0],fields:{...nativeRows[0].fields,SM_Factory_Supabase_Approval_Receipt:{...rec,...patch}}};
  await assert.rejects(reconcileExactCompletion(lease,{...deps,outputs:async()=>[bad,...nativeRows.slice(1)]}),/exact_completion_coverage_unverified/);
 }
 for(const patch of [{Content_Profile:[profile,"recOther"]},{Do_Not_Publish:true},{Render_Status:"Failed"},{Review_Status:"Rejected"},{SM_Factory_Supabase_Approval_Receipt:null}]){
  const bad={...nativeRows[0],fields:{...nativeRows[0].fields,...patch}};
  await assert.rejects(reconcileExactCompletion(lease,{...deps,outputs:async()=>[bad,...nativeRows.slice(1)]}),/exact_completion_coverage_unverified/);
 }
 assert.equal(writes,2);
});

test("#4874 exact completion intent survives admission denial, claim and canonical-read retry without reopening production",async()=>{
 const now=1797936800000, id="reckspFJA3LPb7OWH";
 const bucket=new FakeR2();
 await readyProductionEnqueue(bucket,{ideaId:id,profileId:"recReadyProfile001"});
 const key=[...bucket.rows.keys()][0];
 const job={...(await readyProductionRead(bucket,id)),status:"retry_wait",stage:"completion_receipt_reconciliation_required",attempts:2,completion_receipt_only_4874:"1797904043965",last_error:"exact_completion_coverage_unverified",
   updated_at:new Date(1797936177693).toISOString(),next_attempt_ms:1797936297693,owner:null,lease_expires_ms:0};
 await bucket.put(key,JSON.stringify(job));
 const gen=completionClaimGeneration(job,now);
 assert.equal(gen,"1797936177693");
 assert.equal(completionReceiptRestricted(job),true);
 await readyProductionRecordAdmissionDeferral(bucket,job,"worker_capacity",now,gen);
 const deferred=await readyProductionRead(bucket,id);
 assert.equal(deferred.completion_receipt_only_4874,gen);
 assert.equal(eligibleSnapshot(deferred,now),false);
 assert.equal(await readyProductionClaim(bucket,id,"ordinary",now+90001),null);
 assert.equal(eligibleSnapshot(deferred,now+90001),true);
 const lease=await readyProductionClaim(bucket,id,"exact",now+90001,undefined,deferred,gen);
 assert.equal(lease.job.completion_receipt_only_4874,gen);
 assert.equal(lease.job.attempts,3);
 const error={message:"Canonical Supabase read unavailable; no legacy archive fallback."};
 const result=await readyProductionFinishClaim(bucket,lease,completionReceiptFailure(lease,error),now+90002);
 assert.equal(result.stage,"completion_receipt_retry");
 assert.equal(result.completion_receipt_only_4874,gen);
 assert.equal(eligibleSnapshot(result,now+210003),true);
 assert.equal(await readyProductionClaim(bucket,id,"ordinary",now+210003),null);
 const second=await readyProductionClaim(bucket,id,"second",now+210003,undefined,result,gen);
 assert.equal(second.job.attempts,4);
 const stopped=await readyProductionFinishClaim(bucket,second,completionReceiptFailure(second,error),now+210004);
 assert.equal(stopped.stage,"completion_receipt_reconciliation_required");
 assert.equal(eligibleSnapshot(stopped,now+500000),false);
 assert.equal(completionReceiptRestricted(stopped),true);
 assert.equal(await readyProductionClaim(bucket,id,"ordinary",now+500000),null);
 assert.equal(eligibleSnapshot(result,Date.parse("2026-12-22T14:01:00Z")),false);
 assert.equal(completionReceiptRestricted(result),true);
 assert.equal(completionReceiptFailure(lease,{message:"unknown mutation outcome"}).stage,"completion_receipt_reconciliation_required");
});


test("#4874 ordinary durable first claims survive discovery rotation and age again after admission denial",()=>{
 const now=Date.parse("2026-12-22T17:41:00Z");
 const fresh={idea_id:"fresh",profile_id:"NY",status:"queued",stage:"discovered",
   created_at:new Date(now-60000).toISOString(),attempts:0,owner:null,lease_expires_ms:0,next_attempt_ms:0};
 const old={...fresh,idea_id:"prepared",created_at:new Date(now-60*60000).toISOString(),
   next_attempt_ms:now-15*60000,consecutive_admission_deferrals:1,last_admission_denial:"global_capacity"};
 const monitor={idea_id:"monitor",profile_id:"LA",status:"awaiting_review"};
 const pick=(candidate,extra=[])=>readyProductionSelectJobs([fresh,candidate,monitor,...extra],
   {nowMs:now,maxConcurrency:2,maxPerProfile:1,selectedReadyIds:["fresh"]}).map(j=>j.idea_id);
 assert.deepEqual(pick(old),["prepared","monitor"]);
 assert.deepEqual(pick({...old,next_attempt_ms:0}),["prepared","monitor"]);
 assert.deepEqual(pick({...old,stage:"rediscovered"}),["prepared","monitor"]);
 for(const patch of [{next_attempt_ms:now-15*60000+1},{next_attempt_ms:now+1},
   {next_attempt_ms:now-1000,consecutive_admission_deferrals:2},{owner:"active"},{lease_expires_ms:now+1},
   {status:"blocked"},{status:"completed"},{stage:"waiting_assets"},{attempts:1},
   {next_attempt_ms:-1},{next_attempt_ms:undefined},{lease_expires_ms:undefined}])
   assert.deepEqual(pick({...old,...patch}),["fresh","monitor"]);
 const committed={...old,idea_id:"committed",status:"retry_wait",stage:"awaiting_i4",
   production_request_id:"recExistingReq1",attempts:1,next_attempt_ms:now-1};
 assert.deepEqual(pick(old,[committed]),["committed","monitor"]);
});

test("#4874 exact zero-attempt incident key gets one fair first turn without displacing commitment or extending capacity",()=>{
  const nowMs=Date.parse("2026-12-22T17:45:00Z");
  const first={idea_id:"first",profile_id:"ny",status:"queued",stage:"discovered",attempts:0,owner:null,
    lease_expires_ms:0,next_attempt_ms:0,created_at:new Date(nowMs-2*3600000).toISOString()};
  const old={idea_id:"old",profile_id:"ny",status:"retry_wait",stage:"retry",attempts:1,owner:null,
    lease_expires_ms:0,next_attempt_ms:nowMs-4*3600000};
  const monitor={idea_id:"monitor",profile_id:"la",status:"awaiting_review"};
  const opts={nowMs,maxConcurrency:2,maxPerProfile:1,selectedReadyIds:["first"],priorityIdeaIds:["old"],exactFirstClaimIds:["first"]};
  const pick=(patch={},extra=[],options={})=>readyProductionSelectJobs([old,{...first,...patch},monitor,...extra],{...opts,...options}).map(x=>x.idea_id);
  assert.deepEqual(pick(),["first","monitor"]);
  assert.deepEqual(pick({},[],{exactFirstClaimIds:[]}),["old","monitor"]);
  assert.deepEqual(pick({},[],{selectedReadyIds:[]}),["old","monitor"]);
  for(const patch of [{next_attempt_ms:nowMs-1,consecutive_admission_deferrals:1},{consecutive_admission_deferrals:1},
      {next_attempt_ms:nowMs+1},{lease_expires_ms:nowMs+1,owner:"live"},{attempts:1},{status:"blocked"},{stage:"rediscovered"}])
    assert.deepEqual(pick(patch),["old","monitor"]);
  const committed={...old,idea_id:"bound",stage:"awaiting_i4",production_request_id:"recBound",next_attempt_ms:nowMs-1};
  assert.deepEqual(pick({},[committed]),["bound","monitor"]);
  const dueMonitor={...monitor,idea_id:"same-profile-review",profile_id:"ny",next_attempt_ms:nowMs-20*60000};
  assert.deepEqual(pick({},[dueMonitor]),["same-profile-review","monitor"]);
  assert.deepEqual(pick({},[],{maxConcurrency:1}),["first"]);
});


test("#5787 first production handoff nearing 30 minutes cannot starve behind newly accepted first turns",()=>{
  const nowMs=Date.parse("2026-12-27T20:00:00Z");
  const ts=minutes=>new Date(nowMs-minutes*60_000).toISOString();
  const waiting={idea_id:"waiting",profile_id:"ny",status:"queued",stage:"discovered",attempts:0,
    owner:null,lease_expires_ms:0,next_attempt_ms:0,created_at:ts(120),updated_at:ts(25)};
  const fresh={...waiting,idea_id:"fresh",created_at:ts(240),updated_at:ts(1),
    production_request_id:"recReadyReq000001",selected_photo_revision:"bc95ff59-9c38-4795-9934-eb7e2b709771"};
  const monitor={idea_id:"monitor",profile_id:"la",status:"awaiting_review"};
  const pick=(patch={},extra=[],opts={})=>readyProductionSelectJobs([fresh,{...waiting,...patch},monitor,...extra],{
    nowMs,maxConcurrency:2,maxPerProfile:1,...opts}).map(j=>j.idea_id);
  assert.deepEqual(pick(),["waiting","monitor"]);
  assert.deepEqual(pick({stage:"rediscovered"}),["waiting","monitor"]);
  // Creation date cannot make a newly enqueued old Idea an SLA breach.
  for(const patch of [{updated_at:ts(24)},{updated_at:undefined},{updated_at:"bad"},{updated_at:ts(-1)},
    {next_attempt_ms:nowMs+1},{next_attempt_ms:nowMs-60_000,consecutive_admission_deferrals:1},
    {lease_expires_ms:nowMs+1,owner:"active"},{owner:"active"},{status:"blocked"},{status:"completed"},
    {stage:"waiting_assets"},{attempts:1}]) assert.deepEqual(pick(patch),["fresh","monitor"]);
  // Actual enqueue/deadline age wins among urgent jobs, not Idea title or age.
  const older={...waiting,idea_id:"older",created_at:ts(30),updated_at:ts(28)};
  assert.deepEqual(pick({},[older]),["older","monitor"]);
  const committed={...waiting,idea_id:"committed",status:"retry_wait",stage:"awaiting_i4",
    attempts:1,production_request_id:"recReadyReq000002",next_attempt_ms:nowMs-1};
  assert.deepEqual(pick({},[committed]),["committed","monitor"]);
  assert.deepEqual(pick({},[],{maxConcurrency:1}),["waiting"]);
  assert.deepEqual(pick({},[],{maxConcurrency:0}),[]);
});

test("#5787 verified original handoff clock survives retry, but never bypasses due time or I4",()=>{
  const nowMs=Date.parse("2026-12-27T20:00:00Z"),ts=m=>new Date(nowMs-m*60_000).toISOString();
  const idea_id="rec00000000000001",profile_id="rec00000000000002",production_request_id="rec00000000000003",
    selected_photo_revision="bc95ff59-9c38-4795-9934-eb7e2b709771";
  const clock={schema:"studio.idea-handoff-clock.1",source:"selected_vo_acceptance",idea_id,profile_id,
    request_id:production_request_id,selection_revision:selected_photo_revision,approved_at:ts(31),armed_at:ts(30),
    eligible_at:ts(30),deadline_at:ts(0)};
  const waiting={idea_id,profile_id,production_request_id,selected_photo_revision,handoff_clock:clock,
    status:"retry_wait",stage:"production_backpressure",attempts:2,owner:null,lease_expires_ms:0,
    next_attempt_ms:nowMs-1,updated_at:ts(1)};
  const fresh={...waiting,idea_id:"fresh",profile_id:"ny",status:"queued",stage:"discovered",attempts:0,
    handoff_clock:null,next_attempt_ms:0};
  const pick=(patch={},extra=[])=>readyProductionSelectJobs([fresh,{...waiting,...patch},...extra],{nowMs,maxConcurrency:1}).map(x=>x.idea_id);
  assert.deepEqual(pick(),[idea_id]);
  assert.deepEqual(pick({next_attempt_ms:nowMs+1}),["fresh"]);
  assert.deepEqual(pick({handoff_clock:{...clock,request_id:"rec00000000000004"}}),["fresh"]);
  assert.deepEqual(pick({owner:"active",lease_expires_ms:nowMs+1}),["fresh"]);
  assert.deepEqual(pick({},[{...fresh,idea_id:"committed",status:"retry_wait",stage:"awaiting_i4",attempts:1,next_attempt_ms:nowMs-1}]),["committed"]);
});

test("#5787 existing exact-revision retry receives original SLA clock once without changing backoff",async()=>{
  const bucket=new FakeR2(),ideaId="rec00000000000001",profileId="rec00000000000002";
  const selectedPhotoIdentity={selection_revision:"aabbccdd-1234-4abc-8abc-123456789012",production_request_id:"rec00000000000003"};
  const opts={ideaId,profileId,selectedPhotoIdentity};
  const handoffClock={schema:"studio.idea-handoff-clock.1",source:"selected_vo_acceptance",idea_id:ideaId,profile_id:profileId,
    request_id:selectedPhotoIdentity.production_request_id,selection_revision:selectedPhotoIdentity.selection_revision,
    approved_at:"2026-12-27T12:00:00.000Z",armed_at:"2026-12-27T12:01:00.000Z",eligible_at:"2026-12-27T12:01:00.000Z",deadline_at:"2026-12-27T12:31:00.000Z"};
  await readyProductionEnqueue(bucket,opts);
  const claim=await readyProductionClaim(bucket,ideaId,"owner-a",1000,5000);
  assert.equal((await readyProductionEnqueue(bucket,{...opts,handoffClock})).job.handoff_clock,undefined);
  const retry=await readyProductionFinishClaim(bucket,claim,{status:"retry_wait",retry_delay_ms:1000},2000);
  const observed=(await readyProductionEnqueue(bucket,{...opts,handoffClock})).job;
  assert.deepEqual(observed.handoff_clock,handoffClock);
  assert.equal(observed.next_attempt_ms,retry.next_attempt_ms);
  assert.equal(observed.updated_at,retry.updated_at);
  const version=bucket.version;
  await readyProductionEnqueue(bucket,{...opts,handoffClock});
  assert.equal(bucket.version,version);
});

test("#5787 capacity hint reconsiders a deferred job outside the rotating page only within its unchanged ordinary retry window",async()=>{
 const bucket=new FakeR2(),ideaId="rec00000000000001",profileId="rec00000000000002",now=100_000;
 const {job}=await readyProductionEnqueue(bucket,{ideaId,profileId});
 const deferred=await readyProductionRecordAdmissionDeferral(bucket,job,"global_capacity",now);
 assert.equal(deferred.attempts,0);
 assert.equal(await recordReadyCapacityRetryHint(bucket,deferred,now),true);
 assert.equal(await readReadyCapacityRetryHint(bucket,[],now+89_999),null);
 assert.deepEqual(await readReadyCapacityRetryHint(bucket,[],now+120_000),deferred);
 assert.deepEqual(await readReadyCapacityRetryHint(bucket,[deferred],now+120_000),deferred);
 assert.equal(await readReadyCapacityRetryHint(bucket,[],now+155_000),null);
 const {job:other}=await readyProductionEnqueue(bucket,{ideaId:"rec00000000000003",profileId});
 const next=await readyProductionRecordAdmissionDeferral(bucket,other,"global_capacity",now+120_000);
 assert.equal(await recordReadyCapacityRetryHint(bucket,next,now+120_000),false);
 assert.equal(await recordReadyCapacityRetryHint(bucket,next,now+120_001),false);
 const lease=await readyProductionClaim(bucket,ideaId,"owner",now+92_000,5_000);
 assert.ok(lease);
 assert.equal(await readReadyCapacityRetryHint(bucket,[],now+94_000),null);
 assert.equal(await readyProductionRead(bucket,ideaId).then(row=>row.attempts),1);
});
test("#5787 never hints on other admission failures, monitors, special completion or mismatched journal evidence",async()=>{
 const bucket=new FakeR2(),now=100_000;
 const {job}=await readyProductionEnqueue(bucket,{ideaId:"rec00000000000001",profileId:"rec00000000000002"});
 const denied=await readyProductionRecordAdmissionDeferral(bucket,job,"broker_timeout",now);
 assert.equal(await recordReadyCapacityRetryHint(bucket,denied,now),false);
 const next=await readyProductionRecordAdmissionDeferral(bucket,denied,"global_capacity",now+90_000);
 assert.equal(await recordReadyCapacityRetryHint(bucket,{...next,status:"awaiting_review"},now+90_000),false);
 assert.equal(await recordReadyCapacityRetryHint(bucket,{...next,completion_receipt_only_4874:"revision"},now+90_000),false);
 assert.equal(await recordReadyCapacityRetryHint(bucket,{...next,owner:"owner"},now+90_000),false);
 assert.equal(await recordReadyCapacityRetryHint(bucket,next,now+90_000),true);
 assert.equal(await readReadyCapacityRetryHint(bucket,[{...next,attempts:99}],now+180_000),null);
 assert.equal(await readReadyCapacityRetryHint(bucket,[{...next,production_request_id:"rec00000000000004"}],now+180_000),null);
});

test("#5787 verified capacity-window retry wins ordinary planning and retains committed I4 precedence and due fences",async()=>{
 const b=new FakeR2(),profileId="rec00000000000002",ideaId="rec00000000000001",now=Date.parse("2026-12-28T06:00:00Z");
 const {job}=await readyProductionEnqueue(b,{ideaId,profileId});
 const retry=await readyProductionRecordAdmissionDeferral(b,job,"global_capacity",now);
 const normal={...job,idea_id:"rec00000000000003",next_attempt_ms:0,updated_at:new Date(now-3600000).toISOString()};
 const committed={...normal,idea_id:"rec00000000000004",production_request_id:"rec00000000000005",stage:"awaiting_i4"};
 const opts={nowMs:now+120000,maxConcurrency:2,maxPerProfile:1,capacityRetryIdeaId:ideaId};
 assert.deepEqual(readyProductionSelectJobs([normal,retry],opts).map(j=>j.idea_id),[ideaId]);
 assert.deepEqual(readyProductionSelectJobs([normal,retry,committed],opts).map(j=>j.idea_id),[committed.idea_id]);
 assert.deepEqual(readyProductionSelectJobs([normal,retry],{...opts,nowMs:now+89000}).map(j=>j.idea_id),[normal.idea_id]);
 assert.deepEqual(readyProductionSelectJobs([normal,retry],{...opts,nowMs:now+155000}).map(j=>j.idea_id),[normal.idea_id]);
 assert.deepEqual(readyProductionSelectJobs([normal,{...retry,last_admission_denial:"broker_timeout"}],opts).map(j=>j.idea_id),[normal.idea_id]);
});

test("#5787 preserves separate denied profiles in one key without refreshing their cooldown",async()=>{
 const b=new FakeR2(),now=100_000;
 const ids=["rec00000000000001","rec00000000000002","rec00000000000003","rec00000000000004"];
 const profiles=["rec00000000000011","rec00000000000012","rec00000000000013","rec00000000000014"];
 const rows=await Promise.all(ids.map(async(ideaId,i)=>{
   const {job}=await readyProductionEnqueue(b,{ideaId,profileId:profiles[i]});
   return readyProductionRecordAdmissionDeferral(b,job,"global_capacity",now+i*1000);
 }));
 assert.deepEqual(await Promise.all(rows.map((job,i)=>recordReadyCapacityRetryHint(b,job,now+i*1000))),[true,true,true,true]);
 // The first due exact job survives a rotating page and its stale generation
 // cannot prevent a second profile's eligible retry from being discovered.
 assert.deepEqual(await readReadyCapacityRetryHint(b,[],now+120000),rows[0]);
 assert.ok(await readyProductionClaim(b,ids[0],"other-owner",now+100000,60000));
 assert.deepEqual(await readReadyCapacityRetryHint(b,[],now+120000),rows[1]);
 assert.equal(await recordReadyCapacityRetryHint(b,rows[1],now+1000),false);
 const key="studio/state/ready-production/v1/capacity-retry-hint.json";
 const payload=JSON.parse(b.rows.get(key).body);
 assert.equal(payload.entries.length,4);
 assert.equal(payload.idea_id,ids[0]);
 assert.ok(payload.entries.every(e=>e.expires_at_ms-e.denied_at_ms===155000));
 assert.equal(await readReadyCapacityRetryHint(b,[],now+160000),null);
});

test("#5787 bounded exact discovery skips stale generations and does not scan other jobs",async()=>{
 const b=new FakeR2(),now=100_000,rows=[];
 for(let i=1;i<=4;i++){
   const {job}=await readyProductionEnqueue(b,{ideaId:"rec0000000000000"+i,profileId:"rec0000000000001"+i});
   const denied=await readyProductionRecordAdmissionDeferral(b,job,"global_capacity",now+i);
   rows.push(denied);
   await recordReadyCapacityRetryHint(b,denied,now+i);
 }
 for(const row of rows.slice(0,2))assert.ok(await readyProductionClaim(b,row.idea_id,"owner",now+100000,60000));
 const readKeys=[];
 const original=b.get.bind(b);
 b.get=async key=>{readKeys.push(key);return original(key);};
 assert.equal(await readReadyCapacityRetryHint(b,[],now+120000),null);
 assert.equal(readKeys.filter(k=>k.includes("/jobs/")).length,2);
 readKeys.length=0;
 assert.deepEqual(await readReadyCapacityRetryHint(b,[rows[2]],now+120000),rows[2]);
 assert.equal(readKeys.filter(k=>k.includes("/jobs/")).length,2);
});

test("#5787 an actual request-bound QA monitor can use its existing retry window without displacing committed work",async()=>{
 const b=new FakeR2(),profileId="rec00000000000011",ideaId="rec00000000000001",now=100_000;
 const {job:pending}=await readyProductionEnqueue(b,{ideaId,profileId});
 const claim=await readyProductionClaim(b,ideaId,"owner",now-80000,20000);
 const monitor=await readyProductionFinishClaim(b,claim,{status:"awaiting_review",stage:"production_render_qa",
   production_request_id:"rec00000000000021",review_poll_delay_ms:60000},now-70000);
 const denied=await readyProductionRecordAdmissionDeferral(b,monitor,"global_capacity",now);
 assert.equal(denied.attempts,1);
 assert.equal(await recordReadyCapacityRetryHint(b,denied,now),true);
 const hint=await readReadyCapacityRetryHint(b,[],now+120000);
 assert.deepEqual(hint,denied);
 assert.equal(await readReadyCapacityRetryHint(b,[{...denied,stage:"other"}],now+120000),null);
 const normal={...pending,idea_id:"rec00000000000002",updated_at:new Date(0).toISOString()};
 const other={...pending,idea_id:"rec00000000000003",profile_id:"rec00000000000012"};
 const committed={...normal,idea_id:"rec00000000000004",production_request_id:"rec00000000000022",stage:"awaiting_i4"};
 const opts={nowMs:now+120000,maxConcurrency:2,maxPerProfile:1,capacityRetryIdeaId:ideaId};
 assert.deepEqual(readyProductionSelectJobs([normal,other,denied],opts).map(j=>j.idea_id),[ideaId,other.idea_id]);
 assert.equal(readyProductionSelectJobs([normal,other,denied,committed],opts)[0].idea_id,committed.idea_id);
 assert.ok(!readyProductionSelectJobs([normal,other,denied],{...opts,nowMs:now+89999}).some(j=>j.idea_id===ideaId));
});

test("#5787 accepts the legacy singleton and binds new exact generations without exposing a lease token",async()=>{
 const b=new FakeR2(),now=100_000;
 const {job}=await readyProductionEnqueue(b,{ideaId:"rec00000000000001",profileId:"rec00000000000011"});
 const denied=await readyProductionRecordAdmissionDeferral(b,job,"global_capacity",now);
 const key="studio/state/ready-production/v1/capacity-retry-hint.json";
 await b.put(key,JSON.stringify({schema:"studio.ready-capacity-retry.1",idea_id:denied.idea_id,
   profile_id:denied.profile_id,denied_at_ms:now,retry_at_ms:now+90000,expires_at_ms:now+155000,
   request_id:null,selection_revision:null,attempts:denied.attempts,consecutive_admission_deferrals:denied.consecutive_admission_deferrals}));
 assert.deepEqual(await readReadyCapacityRetryHint(b,[],now+120000),denied);
 const {job:other}=await readyProductionEnqueue(b,{ideaId:"rec00000000000002",profileId:"rec00000000000012"});
 const newDenial=await readyProductionRecordAdmissionDeferral(b,other,"global_capacity",now+500);
 assert.equal(await recordReadyCapacityRetryHint(b,newDenial,now+500),true);
 const payload=JSON.parse(b.rows.get(key).body);
 assert.equal(payload.entries.length,2);
 assert.ok(!payload.entries.some(e=>"owner" in e||"claim_id" in e));
});

test("#5787 downstream-observed completed production is not rediscovered, replayed or misreported as Factory evidence",async()=>{
 const bucket=new FakeR2(),ideaId="recS9GV9ms75ehocg",profileId="rec00000000000099",requestId="recAFoYid6Qk53t7g";
 const start=Date.now()-10000;
 await readyProductionEnqueue(bucket,{ideaId,profileId,now:new Date(start).toISOString()});
 const lease=await readyProductionClaim(bucket,ideaId,"owner",start);
 const observation={schema:"studio.production-downstream-observation.1",source:"complete_saved_plan_rendered_canonical_published",
  idea_id:ideaId,profile_id:profileId,request_id:requestId,output_ids:["rec00000000000123"],factory_receipt_verified:false,provider_publication_verified:false,observed_at:new Date(start).toISOString()};
 const done=await readyProductionFinishClaim(bucket,lease,{status:"completed",stage:"downstream_verification",completed_reason:"production_complete_downstream_unverified",
  production_request_id:requestId,downstream_publication_observation:observation,output_count:1,expected_output_count:1,plan_check_reason:"all_planned_outputs_rendered_canonical_published",missing_output_routes:[],pending_output_routes:[]},start+1000);
 assert.equal(done.status,"completed");assert.deepEqual(done.downstream_publication_observation,observation);assert.equal(done.factory_boundary_receipt,undefined);
 assert.deepEqual(readyJobAccountability(done),{status:"completion_evidence_unavailable",reason:"production_artifacts_complete_prior_publication_not_independently_verified"});
 const re=await readyProductionEnqueue(bucket,{ideaId,profileId,now:new Date(start+2000).toISOString()});
 assert.equal(re.job.status,"completed");assert.equal(re.job.completed_reason,"production_complete_downstream_unverified");
 assert.equal(await readyProductionClaim(bucket,ideaId,"owner2",start+3000),null);
});

test("#5787 a fully materialized cross-profile Production monitor can take a first turn before an ordinary planner",()=>{
 const nowMs=Date.parse("2026-12-21T03:00:00Z");
 const request="recRequest0000001",profile="recProfile0000001";
 const plan={idea_id:"recPlanner0000001",profile_id:"recProfile0000002",status:"queued",stage:"discovered",owner:null,
   attempts:0,lease_expires_ms:0,next_attempt_ms:0,updated_at:new Date(nowMs-1000).toISOString(),created_at:new Date(nowMs-1000).toISOString()};
 const monitor={idea_id:"recMonitor0000001",profile_id:profile,production_request_id:request,status:"awaiting_review",stage:"production_render_qa",
   owner:null,lease_expires_ms:0,attempts:4,next_attempt_ms:nowMs-16*60000,expected_output_count:3,output_count:3,missing_output_routes:[]};
 const pick=(m=monitor,p=plan,at=nowMs)=>readyProductionSelectJobs([p,m],{nowMs:at,maxConcurrency:2,maxPerProfile:1}).map(j=>j.idea_id);
 assert.deepEqual(pick(),[monitor.idea_id,plan.idea_id]);
 for(const patch of [{production_request_id:null},{expected_output_count:4},{missing_output_routes:["missing"]},{attempts:0},{stage:"another_monitor"},
  {owner:"active"},{lease_expires_ms:nowMs+1000},{next_attempt_ms:nowMs-14*60000},{completion_receipt_only_4874:true}])
   assert.equal(pick({...monitor,...patch})[0],plan.idea_id);
 assert.equal(pick(monitor,{...plan,status:"retry_wait",stage:"awaiting_i4",production_request_id:request})[0],plan.idea_id);
 assert.equal(pick(monitor,{...plan,updated_at:new Date(nowMs-26*60000).toISOString()})[0],plan.idea_id);
 let nonMonitorTurn=nowMs+60000;while(readyProductionMonitorTurn(nonMonitorTurn))nonMonitorTurn+=60000;
 assert.equal(pick(monitor,plan,nonMonitorTurn)[0],plan.idea_id);
});

test("#5787 exact aged monitor survives rotating page and stale generations retire without a claim",async()=>{
 const bucket=new FakeR2(),nowMs=Date.parse("2026-12-28T15:42:00Z"),prefix="studio/state/ready-production/v1/";
 const fixture=(n,age,profile=n)=>({schema:"studio.ready-production.1",idea_id:"recMonitor000000"+n,profile_id:"recProfile000000"+profile,
   production_request_id:"recRequest000000"+n,status:"awaiting_review",stage:"production_render_qa",owner:null,lease_expires_ms:0,attempts:2,
   updated_at:new Date(nowMs-(age+3)*60000).toISOString(),next_attempt_ms:nowMs-age*60000,expected_output_count:3,output_count:3,missing_output_routes:[]});
 const old=fixture(1,40),newer=fixture(2,20,1),other=fixture(3,35);
 for(const j of [old,newer,other])await bucket.put(prefix+"jobs/"+j.idea_id+".json",JSON.stringify(j));
 let calls=[];const get=bucket.get.bind(bucket);bucket.get=async key=>{calls.push(key);return get(key);};
 assert.equal((await observeReadyAgedMonitor(bucket,[newer,old,other],nowMs)).idea_id,old.idea_id);
 assert.equal(calls.filter(k=>k.includes("/jobs/")).length,0);
 calls=[];assert.equal((await observeReadyAgedMonitor(bucket,[],nowMs+60000)).idea_id,old.idea_id);
 assert.equal(calls.filter(k=>k.includes("/jobs/")).length,1);
 await bucket.put(prefix+"jobs/"+old.idea_id+".json",JSON.stringify({...old,status:"completed",stage:"downstream_verification"}));
 calls=[];assert.equal((await observeReadyAgedMonitor(bucket,[],nowMs+120000)).idea_id,other.idea_id);
 assert.equal(calls.filter(k=>k.includes("/jobs/")).length,2);
 const state=JSON.parse((await bucket.get(prefix+"aged-monitor-hint.json"))?await (await bucket.get(prefix+"aged-monitor-hint.json")).text():"{}");
 assert.deepEqual(state.entries.map(r=>r.idea_id),[other.idea_id]);
 const invalid={...newer,next_attempt_ms:nowMs+60_000};
 assert.equal((await observeReadyAgedMonitor(bucket,[invalid],nowMs)).idea_id,other.idea_id);
 const no=new FakeR2();assert.equal(await observeReadyAgedMonitor(no,[{...old,missing_output_routes:["missing"]}],nowMs),null);
 assert.equal(no.rows.size,0);
});

test("#4874 an initial promoted request with unknown output coverage remains age-selected, never complete", async()=>{
 const bucket=new FakeR2(),nowMs=Date.parse("2026-12-28T15:42:00Z"),prefix="studio/state/ready-production/v1/";
 const job={schema:"studio.ready-production.1",idea_id:"recMonitor0000001",profile_id:"recProfile0000001",
  production_request_id:"recRequest0000001",status:"awaiting_review",stage:"production_render_qa",owner:null,lease_expires_ms:0,attempts:2,
  updated_at:new Date(nowMs-40*60000).toISOString(),next_attempt_ms:nowMs-37*60000};
 await bucket.put(prefix+"jobs/"+job.idea_id+".json",JSON.stringify(job));
 assert.equal((await observeReadyAgedMonitor(bucket,[job],nowMs)).idea_id,job.idea_id);
 const state=JSON.parse(await (await bucket.get(prefix+"aged-monitor-hint.json")).text());
 assert.equal(state.entries[0].output_count,null);
 assert.equal((await observeReadyAgedMonitor(bucket,[],nowMs+60000)).idea_id,job.idea_id);
 assert.notEqual(readyJobAccountability(job).status,"verified_factory_boundary");
 const now=new FakeR2();
 for(const patch of [{output_count:1,expected_output_count:2},{plan_check_reason:"plan_unverified"},{last_error:"transport"},{completed_reason:"human_revision"},{owner:"another"},{production_request_id:null}]){
   assert.equal(await observeReadyAgedMonitor(now,[{...job,...patch}],nowMs),null);
 }
 let turn=nowMs;while(!readyProductionMonitorTurn(turn))turn+=60000;
 const planner={idea_id:"recPlanner0000001",profile_id:"recProfile0000002",status:"queued",stage:"discovered",owner:null,attempts:0,lease_expires_ms:0,next_attempt_ms:0,updated_at:new Date(turn-1000).toISOString(),created_at:new Date(turn-1000).toISOString()};
 assert.equal(readyProductionSelectJobs([planner,job],{nowMs:turn,maxConcurrency:2,maxPerProfile:1})[0].idea_id,job.idea_id);
});
test("#4874 discovery preparation overlaps distinct exact R2 identities, preserves order and bounds failures",async()=>{
 let active=0,peak=0;const owners=new Set(),output=[];
 const ideas=[1,2,3,4,5,5,6,7,8,9,10].map((id,i)=>({id,i}));
 for await(const result of readyProductionDiscoveryBatches(ideas,async idea=>{
   assert(!owners.has(idea.id));owners.add(idea.id);active++;peak=Math.max(peak,active);
   await new Promise(resolve=>setTimeout(resolve,5));
   owners.delete(idea.id);active--;
   if(idea.id===3)throw new Error("exact R2 unavailable");
   return idea.i;
 }))output.push(result);
 assert.equal(peak,4);assert.deepEqual(output.map(x=>x.idea.i),ideas.map(x=>x.i));
 assert.equal(output[2].prepared.status,"rejected");assert.equal(output[10].prepared.value,10);
});

test("#4874 a spare same-profile observation uses the existing second sequential turn without displacing another profile",()=>{
 const nowMs=Date.parse("2026-12-30T23:42:00Z");
 const job={schema:"studio.ready-production.1",idea_id:"recMonitor0000001",profile_id:"recProfile0000001",
  production_request_id:"recRequest0000001",status:"awaiting_review",stage:"production_render_qa",owner:null,lease_expires_ms:0,attempts:2,
  updated_at:new Date(nowMs-40*60000).toISOString(),next_attempt_ms:nowMs-37*60000};
 const other={...job,idea_id:"recMonitor0000002",production_request_id:"recRequest0000002",next_attempt_ms:nowMs-36*60000};
 const opts={nowMs,maxConcurrency:2,maxPerProfile:1,allowArmedSameProfileSpare:true};
 const pick=(rows,overrides={})=>readyProductionSelectJobs(rows,{...opts,...overrides}).map(j=>j.idea_id);
 assert.deepEqual(pick([job,other]),[job.idea_id,other.idea_id]);
 assert.deepEqual(pick([job,other],{allowArmedSameProfileSpare:false}),[job.idea_id]);
 assert.deepEqual(pick([job,other],{maxConcurrency:1}),[job.idea_id]);
 const foreign={...other,idea_id:"recMonitor0000003",profile_id:"recProfile0000002",production_request_id:"recRequest0000003"};
 assert.deepEqual(pick([job,other,foreign]),[job.idea_id,foreign.idea_id]);
 for(const patch of [{next_attempt_ms:nowMs-1},{owner:"active"},{production_request_id:null},{last_error:"unverified"},
   {output_count:1,expected_output_count:2},{stage:"human_revision"}])
  assert.deepEqual(pick([job,{...other,...patch}]),[job.idea_id]);
});

test("unstarted canonical claim can return to exact ordinary preparation without retry delay",async()=>{
  const {readyProductionReturnUnstartedCanonicalClaim}=await import("./ready-production-queue.mjs");
  const bucket=new FakeR2(),ideaId="recReadyIdea000001",profileId="recReadyProfile001";
  const first=await readyProductionEnqueue(bucket,{ideaId,profileId});
  const lease=await readyProductionClaim(bucket,ideaId,"owner-a",1000,5000);
  const returned=await readyProductionReturnUnstartedCanonicalClaim(bucket,lease,2000);
  assert.equal(returned.status,"queued");assert.equal(returned.stage,first.job.stage);
  assert.equal(returned.next_attempt_ms,0);assert.equal(returned.canonical_preparation_required,true);
  assert.equal(returned.attempts,lease.job.attempts);
  assert.equal(returned.owner,null);
  const ordinary=await readyProductionClaim(bucket,ideaId,"owner-b",2001,5000,returned);
  assert.equal(ordinary.job.canonical_preparation_required,false);
  assert.equal(await readyProductionReturnUnstartedCanonicalClaim(bucket,lease,2002),null);
  assert.equal(await readyProductionReturnUnstartedCanonicalClaim(bucket,ordinary,8000),null);
  assert.equal((await readyProductionRead(bucket,ideaId)).owner,"owner-b");
});


test("verified pending master-plan yield survives durable settlement and is due in the same metadata turn",async()=>{
  const {selectCanonicalAdmissionBatch}=await import("./canonical-admission-batch.mjs");
  const now=Date.parse("2026-12-31T19:21:00Z"), armed=new Date(now-5000).toISOString(), deadline=new Date(now-5000+1800000).toISOString();
  const ideaId="rec00000000000001",profileId="rec00000000000002",requestId="rec00000000000003",
    rev="aabbccdd-1234-4abc-8abc-123456789012";
  const common={schema:"studio.idea-handoff-clock.1",idea_id:ideaId,profile_id:profileId,request_id:requestId,
    selection_revision:rev,approved_at:armed,armed_at:armed,eligible_at:armed,deadline_at:deadline};
  const cases=[
    {clock:{...common,source:"temporary_manual_release",selected_ids:["rec00000000000004","rec00000000000005"]}},
    {clock:{...common,source:"selected_vo_acceptance",automatic_library_arming:{status:"verified",source:"library_selection_ready",selection_revision:rev,armed_at:armed}},
      selectedPhotoIdentity:{production_request_id:requestId,selection_revision:rev}},
  ];
  const outcome={status:"retry_wait",stage:"waiting_variants",admission_turn_yield:"verified_master_plan_pending_variants",
    last_error:"canonical_metadata_admission",production_request_id:requestId,retry_delay_ms:1};
  async function setup({clock,selectedPhotoIdentity}){
    const b=new FakeR2();
    await readyProductionEnqueue(b,{ideaId,profileId,handoffClock:clock,selectedPhotoIdentity,now:armed});
    const lease=await readyProductionClaim(b,ideaId,"heavy",now,5000);
    assert.ok(lease);return {b,lease};
  }
  for(const c of cases){
    const {b,lease}=await setup(c);
    const finished=await readyProductionFinishClaim(b,lease,outcome,now+100);
    const saved=await readyProductionRead(b,ideaId);
    assert.deepEqual(saved,finished);
    assert.equal(saved.admission_turn_yield,outcome.admission_turn_yield);
    assert.equal(saved.owner,null);assert.equal(saved.lease_expires_ms,0);
    assert.equal(saved.next_attempt_ms,now+100);
    assert.deepEqual(saved.handoff_clock,c.clock);
    assert.deepEqual(selectCanonicalAdmissionBatch([saved],now+100),[saved]);
    const metadata=await readyProductionClaim(b,ideaId,"metadata",now+100,5000,saved);
    assert.ok(metadata);assert.equal(await readyProductionClaim(b,ideaId,"other",now+101),null);
    const done=await readyProductionFinishClaim(b,metadata,{status:"awaiting_review",stage:"production_render_qa"},now+102);
    assert.equal(done.admission_turn_yield,null);
    assert.equal(selectCanonicalAdmissionBatch([done],now+102).length,0);
  }
  for(const [c,patch,finishAt] of [
    [cases[0],{production_request_id:"rec00000000000006"},now+100],
    [cases[0],{stage:"awaiting_i4"},now+100],
    [cases[0],{last_error:"unverified"},now+100],
    [cases[0],{},now+5001],
    [{...cases[1],clock:{...cases[1].clock,automatic_library_arming:{status:"unverified"}}},{},now+100],
    [{...cases[0],clock:null},{},now+100],
  ]){
    const {b,lease}=await setup(c);
    const saved=await readyProductionFinishClaim(b,lease,{...outcome,...patch},finishAt);
    assert.equal(saved.admission_turn_yield,null);
    assert.notEqual(saved.next_attempt_ms,finishAt);
  }
});
