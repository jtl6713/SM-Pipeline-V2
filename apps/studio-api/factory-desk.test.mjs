import "./factory-native-inventory-2890.test.mjs";
import { combineHomeContributions, homeOutputContribution, homeIdeaContribution } from "./profile-summary-classification.mjs";
import { readStudioWorkerSource } from "./worker-source-reader.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { runInNewContext } from "node:vm";
import {
  FACTORY_DESK_KEY,
  FACTORY_DESK_SCHEMA,
  FACTORY_NEEDS_ASSETS_MAX,
  classifyFactoryLane,
  emptyFactoryDeskControls,
  factoryCardFromRow,
  factorySavedR5PublicPreview,
  normalizeFactoryDeskControls,
  partitionFactoryLanes,
  pinFactoryNeedsAssets,
  unpinFactoryNeedsAssets,
} from "./factory-desk.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

test("factory desk controls normalize and cap needs-assets at 3", () => {
  assert.equal(emptyFactoryDeskControls().schema, FACTORY_DESK_SCHEMA);
  assert.equal(FACTORY_NEEDS_ASSETS_MAX, 3);
  assert.equal(FACTORY_DESK_KEY, "studio/state/factory-desk.json");

  const normalized = normalizeFactoryDeskControls({
    needs_assets: [
      { id: "recAAAAAAAAAAAA1", kind: "idea", title: "One" },
      { id: "recAAAAAAAAAAAA1", kind: "idea", title: "Dup" },
      { id: "recAAAAAAAAAAAA2", kind: "request", title: "Two" },
      { id: "recAAAAAAAAAAAA3", kind: "request", title: "Three" },
      { id: "recAAAAAAAAAAAA4", kind: "request", title: "Four" },
      { id: "bad", kind: "request", title: "Skip" },
    ],
  });
  assert.equal(normalized.needs_assets.length, 3);
  assert.deepEqual(
    normalized.needs_assets.map((row) => row.id),
    ["recAAAAAAAAAAAA1", "recAAAAAAAAAAAA2", "recAAAAAAAAAAAA3"],
  );
});

test("pinFactoryNeedsAssets enforces max 3 and unpin removes", () => {
  let controls = emptyFactoryDeskControls();
  for (const id of ["recAAAAAAAAAAAA1", "recAAAAAAAAAAAA2", "recAAAAAAAAAAAA3"]) {
    const result = pinFactoryNeedsAssets(controls, { id, kind: "idea", title: id }, { actor: "ops@test" });
    assert.equal(result.ok, true);
    controls = result.controls;
  }
  const full = pinFactoryNeedsAssets(controls, { id: "recAAAAAAAAAAAA4", kind: "idea", title: "Four" });
  assert.equal(full.ok, false);
  assert.equal(full.error, "needs_assets_full");
  assert.equal(full.controls.needs_assets.length, 3);

  const removed = unpinFactoryNeedsAssets(controls, "recAAAAAAAAAAAA2");
  assert.equal(removed.controls.needs_assets.length, 2);
  const again = pinFactoryNeedsAssets(removed.controls, { id: "recAAAAAAAAAAAA4", kind: "idea", title: "Four" });
  assert.equal(again.ok, true);
  assert.equal(again.controls.needs_assets.length, 3);
});

test("Content 617 review-ready output IDs remain in Needs Eyes", () => {
  const rows = [3202, 3203, 3204, 3205, 3206, 3207].map((id) => ({
    id: `recReview${id}`, kind: "output", output_id: id, content_id: 617,
    studio_state: "Ready for Review", output_status: "Ready for Review", review_status: "Review Sent",
  }));
  assert.deepEqual(partitionFactoryLanes(rows).lanes.needs_eyes.map((r) => r.output_id), [3202, 3203, 3204, 3205, 3206, 3207]);
});

test("Content 654 output 3431 stays In Flight while rendering despite Ready for Review", () => {
  const queueingStory = {
    id: "recfSBXLxPm0IMw54", kind: "output", output_id: 3431, content_id: 654,
    lane: "review", studio_state: "Ready for Review", output_status: "Ready for Review",
    render_status: "Waiting in Render Queue", final_file_url: "https://example.test/video.mp4",
  };
  assert.equal(classifyFactoryLane(queueingStory), "auto_high");
  const completed = { ...queueingStory, render_status: "Rendered" };
  assert.equal(classifyFactoryLane(completed), "needs_eyes");
});

test("LA review-ready outputs survive provisional Ready to Schedule and a publish lane", () => {
  const ready = {
    id: "recLaReadyForReview1",
    kind: "output",
    output_id: 4660,
    profile_id: "recF7UAn0LkMZZrWZ",
    studio_state: "Ready for Review",
    output_status: "Ready for Review",
    render_status: "Rendered",
    review_status: "",
    publish_status: "Ready to Schedule",
    scheduled_at: "2026-10-28T02:45:00.000Z",
    lane: "publish",
    final_file_url: "https://example.test/complete.mp4",
  };
  assert.equal(classifyFactoryLane(ready), "needs_eyes");
  assert.equal(classifyFactoryLane({ ...ready, review_status: "Review Sent" }), "needs_eyes");
  assert.equal(partitionFactoryLanes([ready]).summary.needs_eyes, 1);
  assert.equal(classifyFactoryLane({ ...ready, render_status: "Waiting in Render Queue" }), "auto_high");
  assert.equal(classifyFactoryLane({ ...ready, review_status: "Approved" }), null);
  assert.equal(classifyFactoryLane({ ...ready, publish_status: "Scheduled" }), null);
  assert.equal(classifyFactoryLane({ ...ready, publish_status: "Published" }), null);
  assert.equal(classifyFactoryLane({ ...ready, output_status: "Approved for Publishing" }), null);
});

test("Home approval metric matches actionable review-ready outputs instead of queued siblings", async () => {
  const workerFunctions = await readFile(path.join(here, "worker-functions-04.mjs"), "utf8");
  const start = workerFunctions.indexOf("export function studioOverviewOperationalMetrics(");
  const end = workerFunctions.indexOf("/*__STUDIO_WORKER_END:studioOverviewOperationalMetrics__*/", start);
  assert.ok(start >= 0 && end > start, "overview function is available for runtime contract test");
  const fn = runInNewContext(`(${workerFunctions.slice(start, end).trim().replace(/^export /, "")})`, { combineHomeContributions, homeOutputContribution, homeIdeaContribution });
  const CDN = "https://media.chicagoshining.com";
  const base = {
    studio_state: "Ready for Review",
    output_status: "Ready for Review",
    render_status: "Rendered",
    review_status: "Review Sent",
    publish_status: "Ready to Schedule",
    do_not_publish: false,
    platform: "Instagram",
    studio_output_type: "Reel",
    output_caption: "Factory overview parity clip.",
    final_file_url: `${CDN}/studio/previews/parity.mp4`,
    thumbnail_url: `${CDN}/studio/previews/parity.jpg`,
  };
  const rows = [
    ...Array.from({ length: 14 }, (_, i) => ({
      ...base,
      id: `recParity0000000${String(i).padStart(2, "0")}`,
      final_file_url: `${CDN}/studio/previews/parity-${i}.mp4`,
      thumbnail_url: `${CDN}/studio/previews/parity-${i}.jpg`,
    })),
    { ...base, id: "recQueued000000001", render_status: "Waiting in Render Queue" },
    { ...base, id: "recRendering0000001", render_status: "Rendering" },
    { ...base, id: "recApproved00000001", review_status: "Approved" },
    { ...base, id: "recPublished0000001", publish_status: "Published" },
    // Incomplete package must not inflate Overview Awaiting Approval.
    { ...base, id: "recIncomplete000001", output_caption: "", final_file_url: "", thumbnail_url: "" },
  ];
  assert.equal(fn(rows, []).awaiting_approval, 14);
});

test("Content 841-style Story stays In Flight when studio_state is Ready but Output_Status is In Production", () => {
  const prematureStory = {
    id: "recDfMQX06SEMSNWV",
    kind: "output",
    output_id: 4559,
    content_id: 841,
    studio_state: "Ready for Review",
    output_status: "In Production",
    render_status: "Rendered",
    final_file_url: "https://drive.google.com/file/d/example/view",
    studio_output_type: "Story",
    platform: "Facebook",
  };
  assert.equal(classifyFactoryLane(prematureStory), "auto_high");
  assert.equal(classifyFactoryLane({
    ...prematureStory,
    output_status: "Ready for Review",
  }), "needs_eyes");
});

test("Factory cannot count or approve an incomplete native-photo review package", () => {
  const base = {
    id: "recPilsen00000001", kind: "output", output_id: 9682,
    studio_state: "Preparing Assets", output_status: "Ready for Review",
    render_status: "Native Photo Route", review_package_ready: false,
  };
  const unresolved = partitionFactoryLanes([base]);
  assert.equal(unresolved.summary.needs_eyes, 0);
  assert.equal(unresolved.summary.auto_high, 1);
  const valid = { ...base, studio_state: "Ready for Review", review_package_ready: true };
  assert.equal(classifyFactoryLane(valid), "needs_eyes");
  assert.equal(partitionFactoryLanes([valid]).summary.needs_eyes, 1);
  assert.equal(factoryCardFromRow(valid).review_package_ready, true);
});

test("classifyFactoryLane priority: package-ready needs_eyes > manual > needs_assets > auto_high", () => {
  assert.equal(classifyFactoryLane({ id: "rec1", lane: "stuck", stuck_kind: "produce_clip_mismatch" }), "manual");
  assert.equal(classifyFactoryLane({ id: "rec2", kind: "output", studio_state: "Ready for Review", output_status: "Ready for Review", lane: "review" }), "needs_eyes");
  // Inherited parent stuck must not hide a complete Ready for Review sibling.
  assert.equal(classifyFactoryLane({
    id: "recParentStuckRfr",
    kind: "output",
    studio_state: "Ready for Review",
    output_status: "Ready for Review",
    review_status: "Review Sent",
    render_status: "Rendered",
    review_package_ready: true,
    stuck_kind: "produce_clip_mismatch",
    stuck_class: "code_bug",
    lane: "stuck",
  }), "needs_eyes");
  // Incomplete packages stay in Repair — overview may still count them as awaiting.
  assert.equal(classifyFactoryLane({
    id: "recIncompleteRfr",
    kind: "output",
    studio_state: "Ready for Review",
    output_status: "Ready for Review",
    review_status: "Review Sent",
    review_package_ready: false,
    stuck_kind: "review_package_incomplete",
    stuck_class: "code_bug",
    lane: "stuck",
  }), "manual");
  assert.equal(classifyFactoryLane({
    id: "rec3",
    kind: "idea",
    photo_wait_status: "Waiting",
    studio_state: "Waiting for photos",
  }), "needs_assets");
  assert.equal(classifyFactoryLane({
    id: "rec4",
    kind: "request",
    request_status: "Promoted",
    produce_step: "crops",
    studio_state: "Producing · crops",
    lane: "active",
  }), "auto_high");
  assert.equal(classifyFactoryLane({
    id: "rec4done",
    kind: "request",
    request_status: "Promoted",
    produce_step: "done",
    studio_state: "Promoted",
    lane: "active",
    title: "Crandon Sunrise Playbook",
  }), null);
  assert.equal(classifyFactoryLane({
    id: "rec4b",
    kind: "request",
    request_status: "Draft",
    production_notes: "origin=autonomous",
    studio_state: "Draft",
  }), "auto_high");
  assert.equal(classifyFactoryLane({
    id: "rec4c",
    kind: "request",
    request_status: "Draft",
    production_notes: "",
    studio_state: "Draft",
  }), "needs_assets");
  assert.equal(classifyFactoryLane({ id: "rec5", lane: "publish", studio_state: "Scheduled" }), null);
  assert.equal(classifyFactoryLane({
    id: "rec6",
    kind: "output",
    lane: "publish",
    studio_state: "Scheduled",
    output_status: "Scheduled",
    publish_status: "Scheduled",
    review_status: "Review Sent",
  }), null);
  // Transient produce_stale while waiting on serial Remotion stays In Flight.
  assert.equal(classifyFactoryLane({
    id: "recStaleProduce",
    kind: "request",
    lane: "stuck",
    stuck_kind: "produce_stale",
    stuck_class: "transient",
    request_status: "Promoted",
    produce_step: "render",
    studio_state: "produce_stale",
    title: "Brickell Golden Hour",
  }), "auto_high");
  assert.equal(classifyFactoryLane({
    id: "recRenderQueued",
    kind: "output",
    lane: "stuck",
    stuck_kind: "produce_stale",
    stuck_class: "transient",
    request_status: "Promoted",
    produce_step: "render",
    studio_state: "Ready for Render",
    render_status: "Ready for Render",
    output_status: "In Production",
    title: "High Line Fall Textures",
  }), "auto_high");
  assert.equal(classifyFactoryLane({
    id: "recRenderDoneParent",
    kind: "output",
    request_status: "Promoted",
    produce_step: "done",
    studio_state: "Waiting in Render Queue",
    render_status: "Waiting in Render Queue",
    output_status: "In Production",
    title: "Color Rush sibling",
  }), "auto_high");
  // Truly blocked / code_bug still lands in Repair.
  assert.equal(classifyFactoryLane({
    id: "recBlocked",
    kind: "request",
    stuck_kind: "produce_stale",
    stuck_class: "transient",
    produce_step: "blocked",
    studio_state: "Blocked",
    request_status: "Promoted",
  }), "manual");
  // Parent voiceover block must not hide Pipeline in-flight rows from Auto-high.
  // Proven: LA 650–654, job step blocked on ElevenLabs 401, Pipeline still says
  // Preparing Assets / Queued / Waiting in render queue.
  for (const studioState of ["Preparing Assets", "Queued", "Waiting in render queue"]) {
    assert.equal(classifyFactoryLane({
      id: `recInFlight${studioState}`,
      kind: "output",
      lane: "stuck",
      stuck_kind: "produce_stale",
      stuck_class: "transient",
      produce_step: "blocked",
      request_status: "Promoted",
      studio_state: studioState,
      render_status: studioState === "Waiting in render queue" ? "Waiting in Render Queue" : "",
      output_status: "In Production",
      title: "Corona Del Mar",
    }), "auto_high");
  }
  assert.equal(classifyFactoryLane({
    id: "recInFlightCodeBug",
    kind: "output",
    lane: "stuck",
    stuck_kind: "produce_clip_mismatch",
    stuck_class: "code_bug",
    produce_step: "blocked",
    studio_state: "Waiting in render queue",
    output_status: "In Production",
  }), "manual");
  assert.equal(classifyFactoryLane({
    id: "recInFlightFailed",
    kind: "output",
    produce_step: "blocked",
    studio_state: "Failed",
    output_status: "Failed",
  }), "manual");
  // Finished file painted Rerendering is a Worker heal, not Repair.
  assert.equal(classifyFactoryLane({
    id: "recPhantom",
    kind: "output",
    lane: "stuck",
    stuck_kind: "phantom_rerender",
    studio_state: "Rerendering",
    output_status: "In Production",
    review_status: "Changes Requested",
    render_status: "Native Photo Route",
    title: "Wheel Silhouette Shot",
  }), "auto_high");
});

test("partitionFactoryLanes puts pile in needs_assets and leaves candidates aside", () => {
  const rows = [
    { id: "recManual1", kind: "output", lane: "stuck", stuck_kind: "x", title: "Stuck", studio_state: "Blocked" },
    { id: "recEyes1", kind: "output", lane: "review", studio_state: "Ready for Review", output_status: "Ready for Review", title: "Review me" },
    { id: "recAuto1", kind: "request", lane: "active", request_status: "Promoted", studio_state: "Producing · audio", title: "Auto" },
    { id: "recAsset1", kind: "idea", photo_wait_status: "Waiting", studio_state: "Waiting", title: "Need stills" },
    { id: "recAsset2", kind: "idea", photo_wait_status: "Waiting", studio_state: "Waiting", title: "Also need" },
  ];
  const controls = normalizeFactoryDeskControls({
    needs_assets: [{ id: "recAsset1", kind: "idea", title: "Need stills" }],
  });
  const part = partitionFactoryLanes(rows, controls);
  assert.equal(part.summary.manual, 1);
  assert.equal(part.summary.needs_eyes, 1);
  assert.equal(part.summary.auto_high, 1);
  assert.equal(part.summary.needs_assets_pile, 1);
  assert.equal(part.summary.needs_assets_candidates, 1);
  assert.equal(part.lanes.needs_assets[0].id, "recAsset1");
  assert.equal(part.lanes.needs_assets[0].in_needs_assets_pile, true);
  assert.equal(part.needs_assets_candidates[0].id, "recAsset2");
});

test("factoryCardFromRow exposes authenticated preview path for Ready for Review outputs", () => {
  const card = factoryCardFromRow({
    id: "recEyesPreview0001",
    kind: "output",
    studio_state: "Ready for Review",
    final_file_url: "https://drive.google.com/file/d/abc/view",
    thumbnail_url: "https://media.chicagoshining.com/publish/cover.jpg",
    production_request_id: "recProductionRoundTrip1",
    content_item_id: "recContentRoundTrip0001",
    title: "Preview me",
  }, { lane: "needs_eyes" });
  assert.equal(card.preview_url, "/api/factory/outputs/recEyesPreview0001/preview");
  assert.equal(card.can_preview, true);
  assert.equal(card.thumbnail_url, "https://media.chicagoshining.com/publish/cover.jpg");
  assert.equal(card.final_file_url, "https://drive.google.com/file/d/abc/view");
  assert.equal(card.production_request_id, "recProductionRoundTrip1");
  assert.equal(card.content_item_id, "recContentRoundTrip0001");

  const idea = factoryCardFromRow({
    id: "recIdeaNoPreview001",
    kind: "idea",
    studio_state: "Waiting for photos",
    title: "Stills",
  }, { lane: "needs_assets" });
  assert.equal(idea.preview_url, null);
  assert.equal(idea.can_preview, false);
});

test("Worker exposes factory desk routes and version flag", async () => {
  const worker = readStudioWorkerSource();
  assert.match(worker, /\/api\/factory\/desk/);
  assert.match(worker, /FACTORY_DESK_KEY/);
  assert.match(worker, /getFactoryDesk/);
  assert.match(worker, /mutateFactoryDesk/);
  assert.match(worker, /factoryApproveOutput/);
  assert.match(worker, /factorySendBackOutput/);
  const approveFn = worker.slice(
    worker.indexOf("async function approveOutputRecordForPublishing"),
    worker.indexOf("function mapApprovedOutputSummary"),
  );
  assert.match(approveFn, /maeScheduleNextSlot/);
  assert.match(approveFn, /recheckBestSlot/);
  assert.match(approveFn, /existingIso: recheckBestSlot \? "" : existingScheduleIso/);
  assert.match(approveFn, /No open morning, afternoon, evening, or overflow slot/);
  assert.match(approveFn, /maeScheduleLaneKey/);
  const factoryApprove = worker.slice(
    worker.indexOf("async function factoryApproveOutput"),
    worker.indexOf("function factoryFeedbackBlock"),
  );
  assert.match(factoryApprove, /recheckBestSlot: true/);
  const approveSlice = worker.slice(
    worker.indexOf("async function studioProcessApproveAllJobSlice"),
    worker.indexOf("async function studioRunApproveAllJob"),
  );
  assert.match(approveSlice, /const recheckBestSlot = !markerIso && !existingOk/);
  assert.match(approveSlice, /skipOccupancyRefresh: true/);
  assert.match(approveSlice, /siblingRows: \[\]/);
  assert.match(approveSlice, /studioFetchApproveAllRecordsByIds/);
  assert.match(approveSlice, /studioOccupiedForLane/);
  assert.match(approveSlice, /waiting_for_render:/);
  assert.match(approveSlice, /stillRendering/);
  assert.match(worker, /async function studioContinuationOpenReadyForReview/);
  assert.match(worker, /\|\| \/\^approved\$\/i\.test\(review\)/);
  assert.match(worker, /studio_factory_recheck_schedule_v1:\s*true/);
  assert.match(approveFn, /forceWrite: publishNowImmediate/);
  assert.match(worker, /async function studioHealApprovedMissingSchedule/);
  assert.match(worker, /await studioHealApprovedMissingSchedule\(env, \{ limit: 16 \}\)/);
  assert.match(worker, /async function studioHealPhantomRerender/);
  assert.match(worker, /await studioHealPhantomRerender\(env, \{ limit: 8 \}\)/);
  assert.match(worker, /async function studioHealSharedRenderStrand/);
  assert.match(worker, /await studioHealSharedRenderStrand\(env, \{ limit: 12 \}\)/);
  const phantomHeal = worker.slice(
    worker.indexOf("async function studioHealPhantomRerender"),
    worker.indexOf("async function studioHealSharedRenderStrand") >= 0
      ? worker.indexOf("async function studioHealSharedRenderStrand")
      : worker.indexOf("async function studioHealLiveFailedPublishStatus") >= 0
        ? worker.indexOf("async function studioHealLiveFailedPublishStatus")
        : worker.indexOf("async function studioHealFailedStatuses"),
  );
  assert.match(phantomHeal, /Output_Status: "Ready for Review"/);
  assert.match(phantomHeal, /Review_Status: "Review Sent"/);
  assert.match(phantomHeal, /Publish_Status: "Not Ready"/);
  assert.match(phantomHeal, /Render_Status = "Rendered"/);
  assert.match(phantomHeal, /Native Photo Route/);
  assert.doesNotMatch(phantomHeal, /Approved for Publishing/);
  assert.match(worker, /action === "approve"/);
  assert.match(worker, /action === "send_back"/);
  assert.match(worker, /action === "send_back_content"/);
  assert.match(worker, /factorySendBackContent/);
  assert.match(worker, /loadContentPlatformOutputs\(env, contentId\)/);
  assert.match(worker, /outputRowsForProductionRequest\(env, requestId, \{ includeInactive: true \}\)/);
  assert.match(worker, /Request_Status: "Draft"/);
  assert.match(worker, /Submitted_At: null/);
  assert.match(worker, /Studio_Production_Job_JSON: null/);
  assert.match(worker, /FACTORY_REVISION_NOTE_PREFIX/);
  assert.match(worker, /Production_Notes: withFactoryRevisionOpen/);
  assert.match(worker, /Output_Status: "Changes Requested"/);
  assert.match(worker, /Render_Status: "Needs Changes"/);
  assert.match(worker, /Do_Not_Publish: true/);
  assert.match(worker, /revision_approve/);
  assert.match(worker, /productionRequestRevisionOpen\(requestRecord\)/);
    assert.match(worker, /0\.10\.\d+(?:-[\w.-]+)?/);
  assert.match(worker, /async function studioHealLiveFailedPublishStatus/);
  assert.match(worker, /async function studioHealTtd0RouteBlankDraft/);
  assert.match(worker, /async function studioHealTtdProcessingMissingPublishId/);
  assert.match(worker, /await studioHealLiveFailedPublishStatus\(env/);
  assert.match(worker, /await studioHealTtd0RouteBlankDraft\(env/);
  assert.match(worker, /await studioHealTtdProcessingMissingPublishId\(env/);

  assert.match(worker, /studio_factory_inflight_blocked_parent_v1:\s*true/);
  assert.match(worker, /studio_factory_desk_v1:\s*true/);
  assert.match(worker, /studio_factory_desk_preview_v1:\s*true/);
});

test("Worker allows Factory Desk POST through Phase 2A gate", async () => {
  const worker = readStudioWorkerSource();
  assert.match(worker, /const isFactoryDeskWrite = isFactoryDeskRoute && request\.method === "POST"/);
  assert.match(worker, /isFactoryDeskWrite \|/);
  assert.match(worker, /version: "0\.10\.\d+(?:-[\w.-]+)?"/);
  assert.match(worker, /studio_factory_desk_write_v1: true/);
});

test("Worker allows Supabase sync POST through Phase 2A gate", async () => {
  const worker = readStudioWorkerSource();
  assert.match(worker, /const isOpsSupabaseSyncWrite = isOpsSupabaseSyncRoute && request\.method === "POST"/);
  assert.match(worker, /isOpsSupabaseSyncWrite \|/);
  assert.match(worker, /studio_supabase_sync_gate_v1: true/);
  assert.match(worker, /version: "0\.10\.\d+(?:-[\w.-]+)?"/);
});

test("Worker allows schedule regeneration POST through Phase 2A gate", async () => {
  const worker = readStudioWorkerSource();
  assert.match(worker, /const isScheduleRegenWrite = isScheduleRegenRoute && request\.method === "POST"/);
  assert.match(worker, /isScheduleRegenWrite \|/);
  assert.match(worker, /const isScheduleSettingsWrite = isScheduleSettingsRoute &&/);
  assert.match(worker, /isScheduleSettingsWrite \|/);
  assert.match(worker, /version: "0\.10\.\d+(?:-[\w.-]+)?"/);
});

test("Michigan V2 held review is visible in Needs Eyes but cannot be Factory-approved", async () => {
  const held={id:"recPnNYghmcJYivOA",kind:"output",output_id:9593,
    content_item_id:"recYhIjy4BW0U3WaW",content_id:1869,
    title:"Michigan Avenue Stroll - Part 1",
    output_status:"Ready for Review",review_status:"Review Sent",
    render_status:"Rendered",publish_status:"Not Ready",
    studio_state:"Ready for Review",review_hold_active:true,do_not_publish:true,
    final_file_url:"https://drive.google.com/file/d/16osgGbNcyet_4WwDLiarSurkF3yXFOcq/view",
  };
  const sibling={...held,id:"recyYKgkfRksIZPun",output_id:9594,
    review_hold_active:false,do_not_publish:false};
  const desk=partitionFactoryLanes([held,sibling]);
  assert.equal(desk.lanes.needs_eyes.length,2);
  assert.equal(desk.lanes.needs_eyes[0].review_hold_active,true);
  assert.equal(desk.lanes.needs_eyes[0].do_not_publish,true);
  assert.equal(desk.lanes.needs_eyes[0].can_preview,true);
  assert.equal(desk.lanes.needs_eyes[1].review_hold_active,false);
  const queue=await readFile(path.join(here,"ops-queue.mjs"),"utf8");
  assert.ok(queue.includes("OPS_QUEUE_REVIEW_FORMULA"));
  assert.ok(queue.includes('AND({Do_Not_Publish},{Output_Status}="Ready for Review",OR({Review_Status}=BLANK(),{Review_Status}="Review Sent",{Review_Status}="Pending Review"))'));
  const js=await readFile(path.join(here,"../studio-web/assets/factory-desk.js"),"utf8");
  const html=await readFile(path.join(here,"../studio-web/index.html"),"utf8");
  assert.ok(js.includes("card.review_hold_active === true || card.do_not_publish === true"));
  assert.ok(js.includes("function reviewGroupMatchesSearch"));
  assert.ok(js.includes("state.needsEyesSearch"));
  // Protected V2 output remains individually ineligible without vetoing eligible siblings.
  assert.ok(js.includes("card.review_hold_active === true || card.do_not_publish === true"));
  assert.ok(!js.includes("cards.some(card => card.review_hold_active === true)"));
  assert.ok(html.includes('id="factoryNeedsEyesSearch"'));
});

test("held but unreviewed RFR media enters Needs Eyes with explicit release option, not an approval", async () => {
  const row = {
    id: "recStillHeldReady001", kind: "output", output_id: 7997,
    title: "Roosevelt Island Tram Still", output_status: "Ready for Review",
    review_status: "", studio_state: "Ready for Review",
    render_status: "Native Photo Route", do_not_publish: true,
    review_hold_active: false, review_package_ready: true,
    publish_status: "Not Ready",
    thumbnail_url: "https://media.chicagoshining.com/preview.png",
  };
  const desk = partitionFactoryLanes([row]);
  assert.equal(desk.summary.needs_eyes, 1);
  assert.equal(desk.lanes.needs_eyes[0].do_not_publish, true);
  const ui = await readFile(path.join(here, "../studio-web/assets/factory-desk.js"), "utf8");
  const server = await readFile(path.join(here, "worker-functions-04.mjs"), "utf8");
  assert.match(ui, /function canReleaseForApproval/);
  assert.match(ui, /data-factory-release-approval/);
  assert.match(ui, /action: "release_for_approval"/);
  assert.match(server, /withOutputApprovalLock\(env\.STUDIO_MEDIA, id, async \(\) =>/);
  const release = await readFile(path.join(here, "factory-hold-release.mjs"), "utf8");
  assert.match(server, /releaseFactoryHoldInSupabase\(env, id, scoped\)/);
  assert.match(release, /factoryApprovalHoldReleaseEligibility\(current, readiness\)/);
  assert.match(release, /auto_publish_enabled:false/);
  assert.match(server, /Auto_Publish_Enabled: false/);
  assert.match(server, /requireAnyPermission\(authorization, \["publishing_control", "tenant_admin"\]\)/);
  assert.match(server, /refresh_required: true/);
});


test("Factory supplies only exact same-output R5 MP4 fallback, never a private revision or gallery cover", () => {
  const id = "rec94S2G7FU5HdExh";
  const mp4 = "https://media.chicagoshining.com/studio/previews/rec94S2G7FU5HdExh/jobs/job-20261122225847-a3db3877.mp4";
  const row = {
    id, kind: "output", output_number: 11153, output_status: "Ready for Review",
    render_status: "Rendered", review_hold_active: false, do_not_publish: true,
    auto_publish_enabled: false, studio_preview_url: mp4,
  };
  assert.equal(factorySavedR5PublicPreview(row), mp4);
  const card = factoryCardFromRow(row);
  assert.equal(card.public_preview_url, mp4);
  assert.equal(card.preview_url, `/api/factory/outputs/${id}/preview`);
  // A single failed proxy may fall back only to that exact saved public R5
  // object. Never to another output, off-host path, a URL with query, or HTML.
  for (const url of [
    "https://evil.example/studio/previews/rec94S2G7FU5HdExh/jobs/job-20261122225847-a3db3877.mp4",
    mp4.replace(id, "recpWHfw74GxcybAA"),
    mp4 + "?token=unsafe",
    mp4.replace(".mp4", ".jpg"),
    mp4.replace("/jobs/job-", "/job-"),
    mp4.replace("https:", "http:"),
  ]) assert.equal(factorySavedR5PublicPreview({ ...row, studio_preview_url: url }), null);
  for (const changes of [
    { kind: "request" }, { output_status: "In Production" },
    { render_status: "Rendering" }, { review_hold_active: true },
    { protected_media_rework: true }, { meta_repair_required: true },
  ]) assert.equal(factorySavedR5PublicPreview({ ...row, ...changes }), null);
});

test("Factory ops queue actually carries the exact saved R5 preview URL into card construction", async () => {
  const worker = await readFile(path.join(here, "worker-functions-04.mjs"), "utf8");
  assert.match(worker, /studio_preview_url: f\(record, "Studio_Preview_URL"\) \|\| null/);
});

test("issue #2371: three stale Needs Assets pins cannot hide the image siblings of visible NYC #10858", () => {
  const rows = [
    ["recO494MDnQ1Tk51b",10855,"Instagram","Native Photo Route"],
    ["recWIWOrdflmqyxKW",10856,"Facebook","Native Photo Route"],
    ["rec8I104V9gQmiOxf",10857,"TikTok","Native Photo Route"],
    ["recrmu0sv44I7J2Ks",10858,"YouTube","Rendered"],
  ].map(([id,output_id,platform,render_status])=>({
    id,kind:"output",output_id,platform,render_status,
    content_id:2221,content_item_id:"reclHHAP4oFodMt91",
    profile_id:"recgtK8Z7eNADNtVy",
    studio_state:"Ready for Review",output_status:"Ready for Review",
    review_status:"Review Sent",publish_status:"Not Ready",
    do_not_publish:false,auto_publish_enabled:false,
    review_package_ready:true,
    thumbnail_url:"https://media.chicagoshining.com/studio/previews/nyc.jpg",
  }));
  const controls={
    needs_assets: rows.slice(0,3).map(({id})=>({id,kind:"output",title:"Historic missing native image"})),
  };
  const part=partitionFactoryLanes(rows,controls);
  assert.deepEqual(part.lanes.needs_eyes.map(r=>r.output_id),[10855,10856,10857,10858]);
  assert.equal(part.summary.needs_eyes,4);
  assert.equal(part.summary.needs_assets_pile,0);
  assert.equal(part.lanes.needs_eyes.every(r=>r.do_not_publish===false),true);
  // The R2 pin history is untouched; only the read-only lane claim changes.
  assert.equal(controls.needs_assets.length,3);
});

test("incomplete pinned media stays in Needs Assets and gains no final approval",()=>{
  const needsRepair={
    id:"recO494MDnQ1Tk51b",kind:"output",output_id:10855,
    studio_state:"Ready for Review",output_status:"Ready for Review",
    render_status:"Native Photo Route",review_status:"Review Sent",
    review_package_ready:false,do_not_publish:true,auto_publish_enabled:false,
  };
  const controls={needs_assets:[{id:needsRepair.id,kind:"output",title:"Review package missing"}]};
  const part=partitionFactoryLanes([needsRepair],controls);
  assert.equal(part.summary.needs_assets_pile,1);
  assert.equal(part.summary.needs_eyes,0);
  assert.equal(part.lanes.needs_assets[0].do_not_publish,true);
});

test("#2371 Factory cards carry exact Not Ready publishing status for NYC gallery review history recovery", async () => {
  // Reproduces authenticated Factory response before this fix: all three
  // cards were in Needs Eyes, but only #10858 appeared in the browser because
  // #10855/#10856 had historical approval submission receipts.
  const input = [10855,10856,10858].map((output_id)=>({
    id: output_id===10855 ? "recO494MDnQ1Tk51b" :
        output_id===10856 ? "recWIWOrdflmqyxKW" : "recrmu0sv44I7J2Ks",
    output_id, kind:"output", content_id:2221,
    content_item_id:"reclHHAP4oFodMt91",
    profile_id:"recgtK8Z7eNADNtVy",
    studio_state:output_id===10858 ? "Ready for Review" : "Scheduling approval ready · Media verified",
    output_status:"Ready for Review",review_status:"Review Sent",
    render_status:output_id===10858 ? "Rendered" : "Native Photo Route",
    publish_status:"Not Ready",do_not_publish:false,
    auto_publish_enabled:false,review_package_ready:true,
    scheduled_post_date:null,studio_scheduled_at:null,
    published_at:null,platform_post_url:null,
    thumbnail_url:"https://media.chicagoshining.com/studio/previews/example.jpg",
  }));
  const cards=partitionFactoryLanes(input).lanes.needs_eyes;
  assert.deepEqual(cards.map(card=>card.output_id),[10855,10856,10858]);
  assert.ok(cards.every(card=>card.publish_status==="Not Ready"),
    "Factory cards must not drop canonical Publish_Status into null");
  const ui=await readFile(path.join(here,"../studio-web/assets/factory-desk.js"),"utf8");
  const start=ui.indexOf("function factoryUnheldReviewCandidate(card)");
  const end=ui.indexOf("\n  }",start);
  assert.ok(start>=0 && end>start);
  const candidate=runInNewContext("(" + ui.slice(start,end+4) + ")");
  assert.equal(candidate(cards[0]),true,
    "previously submitted Instagram gallery must be visible for new review");
  assert.equal(candidate(cards[1]),true,
    "previously submitted Facebook photo set must be visible for new review");
  assert.equal(candidate({...cards[0],publish_status:null}),false,
    "confirm missing projection was the actual exclusion condition");
  assert.equal(candidate({...cards[1],publish_status:"Scheduled"}),false,
    "a scheduled output must never re-enter Needs Eyes from a stale receipt");
  assert.equal(candidate({...cards[1],do_not_publish:true}),false,
    "publishing hold stays authoritative");
  assert.equal(candidate({...cards[0],review_package_ready:false}),false,
    "incomplete creative media cannot masquerade as approval ready");
});


test("#2873: incomplete native photo RFR must stay visible in Repair, never Needs Eyes", () => {
  const base = {
    id: "recRfrCaption2873", kind: "output", output_id: 10853, content_id: 2233,
    output_status: "Ready for Review", studio_state: "Ready for Review",
    render_status: "Native Photo Route", review_status: null,
    publish_status: "Not Ready", do_not_publish: false, auto_publish_enabled: false,
    selected_clip_count: 4,
    review_package_ready: false, review_package_readiness: "BLOCKED",
    review_package_missing: ["Output_Caption"],
  };
  const other = { ...base, id: "recRfrCaption2874", output_id: 10854 };
  const lanes = partitionFactoryLanes([base, other]).lanes;
  assert.deepEqual(lanes.needs_eyes, [], "missing captions cannot become approvable");
  assert.deepEqual(lanes.manual.map(row => row.output_id), [10853, 10854],
    "both missing-caption native outputs must remain inspectable in Repair");
  assert.deepEqual(lanes.manual[0].review_package_missing, ["Output_Caption"]);
  assert.equal(lanes.manual[0].review_package_ready, false);
  assert.equal(classifyFactoryLane({ ...base, review_package_ready: true }), "needs_eyes",
    "successful repair may enter review only after authoritative validation");
  assert.equal(classifyFactoryLane({ ...base, output_status: "Published", publish_status: "Published" }), null,
    "past-provider output must not be reintroduced into review");
  assert.equal(classifyFactoryLane({ ...base, output_status: "In Production", render_status: "Rendering" }), "auto_high",
    "ongoing render must not become a false manual repair");
});

 test("Factory exposes the real active hold reason and source, never a stale released reason",()=>{
 const row={id:"recABCDEFGHIJKLMN",kind:"output",do_not_publish:true,publish_hold_reason:"Recovery fanout requires separate safety verification before publishing.",publish_hold_source:"pipeline"};
 const card=factoryCardFromRow(row);
 assert.equal(card.publish_hold_reason,row.publish_hold_reason);
 assert.equal(card.publish_hold_source,"pipeline");
 assert.equal(factoryCardFromRow({...row,do_not_publish:false}).publish_hold_reason,null);
 });
