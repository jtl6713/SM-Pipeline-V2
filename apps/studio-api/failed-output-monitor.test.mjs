import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
// Include bounded Meta 368 autoscheduling QA contracts in the existing test job.
import "./meta-spam-autonomous-schedule.test.mjs";
import {
  FAILED_OUTPUT_FORMULA,
  scanOutstandingFailedOutputs,
  describeFailedOutput,
  failedOutputRetryGate,
  ambiguousInstagramReelRetryGate,
  genericFailedPublishRetryGate,
  failedRearmReadbackGate,
  facebookRateLimitResetReason,
  facebookSpamHeldRescheduleReason,
  failedRenderShouldFinalizeViaR5,
  failedRenderPackageReady,
  failedRenderRequeueFields,
  failedRenderRemotionTerminalFailed,
} from "./failed-output-monitor.mjs";
import { fbPhotoRequiresReconciliation } from "./fb-photo-reconciliation.mjs";
import { deskFailedNeedsHeal, errorClassFromText, deskTransientRenderError, deskTransientPublishError, classifyPublishFailed } from "./desk-inventory.mjs";
import {maeScheduleNextSlot,maeScheduleConflicts,maeIsBlackoutLocalTime} from "./mae-schedule.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const worker = fs.readFileSync(path.join(here, "worker-functions-04.mjs"), "utf8");
const healing = fs.readFileSync(path.join(here, "worker-functions-01.mjs"), "utf8");
const factory = fs.readFileSync(path.join(here, "../studio-web/assets/factory-batch-quality-0710.js"), "utf8");
const deployWorkflow = fs.readFileSync(path.join(here, "../../.github/workflows/deploy-cloudflare-worker-production.yml"), "utf8");
const record = (id, fields = {}) => ({ id, fields });

test("paginated failed-output scan returns every outstanding record, without the newest-12 cap", async () => {
  const rows = Array.from({ length: 235 }, (_, i) => record("rec" + i, {
    Output_ID: i + 1, Content_Profile: ["recCity" + (i % 4)],
  }));
  let calls = 0;
  const found = await scanOutstandingFailedOutputs(async ({ limit, offset }) => {
    calls += 1;
    assert.equal(limit, 100);
    const start = offset ? Number(offset) : 0;
    return { records: rows.slice(start, start + limit),
      offset: start + limit < rows.length ? String(start + limit) : null };
  });
  assert.equal(calls, 3);
  assert.equal(found.length, 235);
  assert.equal(new Set(found.map(row => row.fields.Content_Profile[0])).size, 4);
  assert.equal(found[0].id, "rec0");
  assert.equal(found[234].id, "rec234");
});

test("failed-output scan never transforms a partial/error response into a false zero", async () => {
  await assert.rejects(scanOutstandingFailedOutputs(async () => {
    throw new Error("Airtable unavailable");
  }), /Airtable unavailable/);
  await assert.rejects(scanOutstandingFailedOutputs(async () => ({ records: null })), /invalid page/);
  await assert.rejects(scanOutstandingFailedOutputs(async () => ({ records: [], offset: "repeat" })), /repeated/);
});

test("safe retries respect publication evidence, holds, retry limits, cooldowns and live locks", () => {
  const now = Date.parse("2026-10-20T18:00:00Z");
  assert.equal(failedOutputRetryGate(record("rec1", { Platform_Post_ID: "platform_123" }), { nowMs: now }), "publication_evidence");
  assert.equal(failedOutputRetryGate(record("rec1", { Published_At: "2026-10-19T12:00:00Z" }), { nowMs: now }), "publication_evidence");
  assert.equal(failedOutputRetryGate(record("rec1", { Do_Not_Publish: true }), { nowMs: now }), "publication_held");
  assert.equal(failedOutputRetryGate(record("rec1", { Publish_Attempt_Count: 3 }), { nowMs: now }), "retry_limit");
  assert.equal(failedOutputRetryGate(record("rec1", { Studio_Publish_Dispatch_Count: 3 }), { nowMs: now }), "retry_limit");
  assert.equal(failedOutputRetryGate(record("rec1", { Publish_Next_Retry_At: "2026-10-20T19:00:00Z" }), { nowMs: now }), "cooldown");
  assert.equal(failedOutputRetryGate(record("rec1", { Publish_Locked_By: "runner", Publish_Locked_At: "2026-10-20T17:58:00Z" }), { nowMs: now }), "publish_locked");
  assert.equal(failedOutputRetryGate(record("rec1", { Publish_Status: "Failed" }), { nowMs: now }), null);
});

test("every raw failure has a visible identity, diagnostic and recommended action", () => {
  const item = describeFailedOutput(record("recLA", {
    Output_ID: 1703, Platform: "Instagram", Output_Status: "Failed",
    Remotion_Error_Message: "Download failed", Content_Profile: ["recLA"],
  }));
  assert.equal(item.output_id, "1703");
  assert.equal(item.profile_id, "recLA");
  assert.match(item.error, /Download failed/);
  assert.match(item.action, /inspect/i);
  assert.equal(item.recovery, "needs_attention");
});

test("known live failure signatures get safe root-cause actions instead of blind retries", () => {
  const cases = [
    ["AP1C slide-set mismatch", "needs_attention", /actual carousel slides/i],
    ["Only photo or video can be accepted as media type", "needs_attention", /unsupported carousel slide media/i],
    ["AP3P parent container terminal state", "healer_eligible", /parent-container recreation/i],
    ["Facebook rate limit 1390008", "cooldown", /later MAE Facebook slot/i],
  ];
  for (const [error, recovery, action] of cases) {
    const item = describeFailedOutput(record("recKnown", {
      Output_ID: 99, Platform: "Instagram", Publish_Status: "Failed",
      Publish_Error_Message: error,
    }));
    assert.equal(item.recovery, recovery, error);
    assert.match(item.action, action, error);
  }
});

test("Desk and Factory use the complete census and show scan failures as unavailable", () => {
  assert.match(worker, /loadStudioFailedOutputSnapshot/);
  assert.match(worker, /scanOutstandingFailedOutputs/);
  assert.match(worker, /status: "unavailable"/);
  assert.match(worker, /output_failures: outputFailures/);
  assert.match(worker, /output_failed_unclassified/);
  assert.match(factory, /Unresolved output failures across all profiles/);
  assert.match(factory, /profile_name \|\| item\.profile_id/);
  assert.match(factory, /output_failures\?\.status !== "ok"/);
  assert.match(factory, /Unresolved output count is unknown/);
  assert.match(healing, /failedOutputRetryGate\(row\)/);
  assert.match(healing, /scanOutstandingFailedOutputs/);
  assert.match(deployWorkflow, /failed-output-census/);
  assert.match(deployWorkflow, /\.output_failures\.status=="ok"/);
});

test("render recovery counts only eligible failed-render attempts and remains bounded", () => {
  const declaration = healing.indexOf("let failedRenderRetries = 0;");
  const loopEnd = healing.indexOf('console.log("Studio stuck-render heal"', declaration);
  assert.ok(declaration > 0 && loopEnd > declaration, "failed-render recovery loop must exist");
  assert.doesNotMatch(healing.slice(0, declaration), /failedRenderRetries\s*\+=\s*1/);
  const loop = healing.slice(declaration, loopEnd);
  assert.match(loop, /if \(failedRenderRetries >= 6\) break/);
  assert.match(loop, /if \(failedOutputRetryGate\(row\)\) continue/);
  // The retry counter advances only AFTER a successful guarded Airtable
  // transition, never for a stale/ambiguous render skipped by the preflight.
  assert.ok(loop.includes("const current = await airtableFetch(env, outputTable, row.id)"));
  assert.match(loop, /skipped: "ambiguous_or_changed_render"/);
  assert.ok(loop.indexOf('const current = await airtableFetch') < loop.indexOf('method: "PATCH"'));
  // R5 finalize may increment before the R4 PATCH; the R4 path still increments only after PATCH.
  const patchAt = loop.indexOf('method: "PATCH"');
  const r4IncrementAt = loop.indexOf("failedRenderRetries += 1;", patchAt);
  assert.ok(r4IncrementAt > patchAt);
  assert.match(loop, /R5_FAILED_FINALIZE/);
  assert.match(loop, /failedRenderPackageReady\(current\)/);
  assert.match(loop, /failedRenderRequeueFields\(current\)/);
  assert.match(healing, /\{Render_Status\}="Failed",\{Final_File_URL\}=""/);
  assert.doesNotMatch(healing, /\{Render_Status\}="Failed",\{Remotion_Job_ID\}="",\{Final_File_URL\}=""/);
});

test("Home Failed stale-job shapes: drive-media 500 requeues; mutation-not-confirmed finalizes via R5", () => {
  const reel = record("recSwBadUCOvGD2O3", {
    Output_ID: 11575,
    Platform: "Facebook",
    Studio_Output_Type: "Reel",
    Render_Status: "Failed",
    Remotion_Job_ID: "job-20261208212348-a143c20d-03485f77b317e5684b80c398059710ee",
    Final_File_URL: "",
    Composition_ID: "ChicagoShiningPhotoSequence",
    Output_Filename: "studio-PR-20261208210042-7PFYCV-facebook-reel.mp4",
    Render_Clip_List_JSON: JSON.stringify([{ src: "https://media.chicagoshining.com/clip.jpg", durationFrames: 30 }]),
    Render_Total_Frames: 1776,
    Remotion_Error_Message: "Download failed 500: http://127.0.0.1:3350/internal/drive-media/1kZvQgeJSIjlfBV50FfiAKrX0y87Au7JS",
    Final_File_Error_Message: "Render failed before Google Drive upload: Download failed 500: http://127.0.0.1:3350/internal/drive-media/1kZvQgeJSIjlfBV50FfiAKrX0y87Au7JS",
    Render_Server_URL: "https://render.chicagoshining.com/out/missing.mp4",
  });
  const story = record("recf7tWSubUEjSgWL", {
    Output_ID: 11507,
    Platform: "Facebook",
    Studio_Output_Type: "Story",
    Format: "Story",
    Render_Status: "Failed",
    Remotion_Job_ID: "job-20261210232127-52fec3c6-a89bdde36ca6db65771c9dea7a0612c3",
    Remotion_Status_URL: "https://render.chicagoshining.com/status/job-20261210232127-52fec3c6-a89bdde36ca6db65771c9dea7a0612c3",
    Final_File_URL: "",
    Composition_ID: "ChicagoShiningPhotoSequence",
    Output_Filename: "studio-PR-20261207180059-LUJ9J1-facebook-story.mp4",
    Render_Clip_List_JSON: JSON.stringify([{ src: "https://media.chicagoshining.com/story.jpg", durationFrames: 300 }]),
    Render_Total_Frames: 300,
    Final_File_Storage_Status: "Uploading",
    Final_File_Error_Message: "Supabase mutation not confirmed for tblrlPeboBthkplH0",
    Render_Server_URL: "https://render.chicagoshining.com/out/managed-v1-job.mp4",
    Publish_Status: "Not Ready",
    Publish_Error_Stage: "FB_STORY_NO_MEDIA",
  });

  assert.equal(errorClassFromText(reel.fields.Remotion_Error_Message), "transient_http");
  assert.equal(deskTransientRenderError(reel.fields.Remotion_Error_Message), true);
  assert.equal(deskFailedNeedsHeal({ render_error: reel.fields.Remotion_Error_Message, last_modified: "2026-12-08T21:12:01Z" }), true);
  assert.equal(failedRenderRemotionTerminalFailed(reel), true);
  assert.equal(failedRenderShouldFinalizeViaR5(reel), false);
  assert.equal(failedRenderPackageReady(reel), true);
  assert.deepEqual(failedRenderRequeueFields(reel), {
    Render_Status: "Ready for Render",
    Remotion_Error_Message: "",
    Final_File_Error_Message: "",
    Remotion_Job_ID: "",
    Remotion_Status_URL: "",
    Final_File_Storage_Status: null,
  });

  assert.equal(errorClassFromText(story.fields.Final_File_Error_Message), "transient_http");
  assert.equal(deskTransientRenderError(story.fields.Final_File_Error_Message), true);
  assert.equal(failedRenderRemotionTerminalFailed(story), false);
  assert.equal(failedRenderShouldFinalizeViaR5(story), true);
  assert.equal(failedRenderPackageReady(story), true);
  // R5 path preferred; requeue fields still clear the stale job if finalize falls through.
  assert.equal(failedRenderRequeueFields(story).Remotion_Job_ID, "");

  const blankJob = record("recBlank", {
    Render_Status: "Failed",
    Remotion_Job_ID: "",
    Final_File_URL: "",
    Composition_ID: "ChicagoShiningPhotoSequence",
    Output_Filename: "out.mp4",
    Render_Clip_List_JSON: "[]",
    Render_Total_Frames: 30,
  });
  assert.equal(failedRenderShouldFinalizeViaR5(blankJob), false);
  assert.deepEqual(failedRenderRequeueFields(blankJob), {
    Render_Status: "Ready for Render",
    Remotion_Error_Message: "",
    Final_File_Error_Message: "",
  });
  assert.equal(failedRenderPackageReady(record("recMissing", {
    Render_Status: "Failed",
    Composition_ID: "",
    Output_Filename: "out.mp4",
    Render_Clip_List_JSON: "[]",
    Render_Total_Frames: 30,
  })), false);
});

test("Facebook rate-limit failures can return to Approved only with safe publication and media evidence", () => {
  const safe = record("recFacebook", {
    Platform: "Facebook", Review_Status: "Approved", Publish_Status: "Failed",
    Publish_Error_Message: "Facebook rate limit (368/1390008): Try later",
    Final_File_ID: "fileReady", Render_Status: "Completed", Publish_Attempt_Count: 1,
  });
  assert.equal(facebookRateLimitResetReason(safe), null);
  assert.equal(describeFailedOutput(safe).can_return_to_approved, true);
  const blocked = (changes, reason) =>
    assert.equal(facebookRateLimitResetReason(record("recFacebook", { ...safe.fields, ...changes })), reason);
  blocked({ Platform: "Instagram" }, "not_facebook");
  blocked({ Publish_Error_Message: "OAuth token expired" }, "not_rate_limited");
  blocked({ Review_Status: "Needs Review" }, "approval_not_confirmed");
  blocked({ Platform_Post_ID: "remote_post" }, "publication_evidence");
  blocked({ FB_Post_ID: "remote_post" }, "publication_evidence");
  blocked({ FB_Publish_Status: "Published" }, "publication_evidence");
  blocked({ FB_Slideshow_Status: "Published" }, "publication_evidence");
  blocked({ Do_Not_Publish: true }, "publication_held");
  blocked({ Publish_Attempt_Count: 3 }, "retry_limit");
  blocked({ Studio_Publish_Dispatch_Count: 3 }, "retry_limit");
  blocked({ Render_Status: "Failed" }, "render_failed");
  blocked({ Final_File_ID: "", Final_File_URL: "" }, "finished_media_missing");
  blocked({ Publish_Locked_By: "runner", Publish_Locked_At: new Date().toISOString() }, "publish_locked");
});

test("Facebook QA reapproval uses original protected scheduling route and cooldown-aware MAE", () => {
  assert.match(worker, /quality_rate_limit_recovery === true/);
  assert.match(worker, /facebookRateLimitResetReason\(authoritative\)/);
  assert.match(worker, /qualityFacebookRecoverySlot\(/);
  assert.match(worker, /48 \* 60 \* 60 \* 1000/);
  assert.match(worker, /gapMs: heldOnly \? 90 \* 60 \* 1000 : 12 \* 60 \* 60 \* 1000/);
  assert.match(worker, /Output_Status: "Approved for Publishing"/);
  assert.match(worker, /Publish_Status: "Ready to Schedule"/);
  assert.match(worker, /runAtomicScheduleTransaction/);
  assert.match(worker, /fresh_output_failures/);
  assert.match(factory, /data-qa-open/);
  assert.match(factory, /data-qa-reapprove-all/);
  assert.match(factory, /window\.confirm/);
  assert.match(factory, /for \(let i = 0; i < allowed.length; i\+\+\)/);
});

test("Facebook QA preflight cannot mutate or publish and returns diagnostic stage", () => {
  const start = worker.indexOf("if (payload?.quality_rate_limit_preview === true)");
  const end = worker.indexOf("if (scheduleReservationLaneEnabled(env, reservationProfile?.id, platform))", start);
  assert.ok(start > 0 && end > start);
  const preview = worker.slice(start, end);
  assert.match(preview, /qualityFacebookRecoverySlot/);
  assert.match(preview, /studioOccupiedSchedulesOrEmpty/);
  assert.match(preview, /stage = "read_occupancy"/);
  assert.match(preview, /quality_rate_limit_preview: true/);
  assert.doesNotMatch(preview, /method: "PATCH"|runAtomicScheduleTransaction|studioDispatchApprovedPublishNow/);
  assert.match(factory, /quality_rate_limit_preview: true/);
  assert.match(factory, /if \(status === "uncertain"\)/);
  assert.match(factory, /error\.httpStatus >= 500/);
  const workflow = fs.readFileSync(path.join(here, "../../.github/workflows/deploy-cloudflare-worker-production.yml"), "utf8");
  assert.match(workflow, /quality_facebook_preflight_http/);
  assert.match(workflow, /quality-facebook-preview/);
});

test("Cross-module MAE occupancy resolves the authoritative schedule reader", () => {
  const source02 = fs.readFileSync(path.join(here, "worker-functions-02.mjs"), "utf8");
  const source01 = fs.readFileSync(path.join(here, "worker-functions-01.mjs"), "utf8");
  assert.ok(source02.includes("studioLoadOccupiedSchedules,"));
  assert.ok(source02.includes('} from "./worker-functions-01.mjs";'));
  assert.match(source01, /export async function studioLoadOccupiedSchedules\(/);
  assert.match(source02, /return studioLoadOccupiedSchedules\(env, options\)/);
});


test("Quality Agent recognizes doubled Instagram carousel links without guessing canonical slides", () => {
  const result = describeFailedOutput(record("recYjLdlux4hAvZts", {
    Output_ID: 7856, Platform: "Instagram", Platform_Output_Type: "Instagram Carousel",
    Output_Status: "Approved for Publishing", Render_Status: "Native Photo Route",
    IG_Carousel_Status: "Assets Ready", IG_Carousel_Retry_Count: 31,
    IG_Carousel_Error_Message: "AP1C slide-set mismatch: final view 8, public-ready 8, expected 4;",
    Image_Count: 4, "Carousel Slides": Array.from({ length: 8 }, (_, i) => "rec" + i),
  }));
  assert.equal(result.signature, "QA-IG-AP1C-DUPLICATE-SLIDE-SETS");
  assert.equal(result.recovery, "needs_attention");
  assert.match(result.action, /immutable ordered selected-asset manifest/);
  assert.match(result.action, /never delete source media/);
});

test("Quality Agent quarantines ambiguous Meta parent HTTP 500 rather than blind-recreating", () => {
  const result = describeFailedOutput(record("recAlU4bLFmWDBV4H", {
    Output_ID: 7894, Platform: "Instagram", Platform_Output_Type: "Instagram Carousel",
    IG_Carousel_Error_Stage: "AP3C Parent Creation",
    IG_Carousel_Error_Message: "AP3C parent creation failed. HTTP 500: An unexpected error has occurred.",
    IG_Carousel_Retry_Count: 62, Image_Count: 4,
  }));
  assert.equal(result.signature, "QA-IG-AP3C-AMBIGUOUS-PARENT");
  assert.equal(result.recovery, "needs_attention");
  assert.match(result.action, /reconcile any remotely created parent/);
  assert.doesNotMatch(result.action, /blind retry/i);
});

test("Quality Agent exposes expired media despite historical FINISHED child state", () => {
  const result = describeFailedOutput(record("recYgGHJOmSQMqrFH", {
    Output_ID: 6934, Platform: "Instagram", Platform_Output_Type: "Instagram Carousel",
    IG_Carousel_Status: "Children Processing", IG_Carousel_Children_Ready_Count: 0,
    IG_Carousel_Parent_Response_JSON: JSON.stringify({
      error: { error_subcode: 2207020, error_user_title: "Expired Media" },
    }),
  }));
  assert.equal(result.signature, "QA-IG-EXPIRED-CHILD-STATE-DRIFT");
  assert.equal(result.recovery, "needs_attention");
  assert.match(result.action, /Poll every saved child container ID/);
  assert.match(FAILED_OUTPUT_FORMULA, /IG_Carousel_Parent_Response_JSON/);
});

test("Published carousels are reconciled, never reprocessed from stale AP3C errors", () => {
  const result = describeFailedOutput(record("recPublished", {
    Output_ID: 99, Platform: "Instagram", Platform_Output_Type: "Instagram Carousel",
    Platform_Post_ID: "179020000", IG_Carousel_Error_Message: "AP3C parent creation failed. HTTP 500",
  }));
  assert.equal(result.signature, null);
  assert.equal(result.recovery, "reconcile");
});

test("Desk and Factory quality feed promotes exact Instagram classifications to first-class checks", () => {
  for (const kind of ["ig_duplicate_slide_sets", "ig_ambiguous_parent", "ig_expired_child_drift", "ig_retry_storm"]) {
    assert.match(worker, new RegExp('"' + kind + '"'));
  }
});


test("Quality Agent recognizes Facebook FB0 doubled source links without a generic publish error", () => {
  for (const [id, actual, expected] of [[6982,8,4],[7040,8,4],[7060,2,1]]) {
    const found = describeFailedOutput(record("recFb" + id, {
      Output_ID:id, Platform:"Facebook", Platform_Output_Type:"Facebook Photo Set",
      Output_Status:"Approved for Publishing", Publish_Status:"Ready to Publish",
      FB_Publish_Status:"Manual Fallback Required", Manual_Fallback_Required:true,
      Publish_Error_Stage:"FB0_ASSETS", Image_Count:expected,
      "Carousel Slides":Array.from({length:actual},(_,i)=>"rec"+i),
    }));
    assert.equal(found.signature, "QA-FB0-DOUBLE-SLIDE-SETS");
    assert.equal(found.recovery, "healer_eligible");
    assert.match(found.action,/FB0 can repair duplicates automatically/);
    assert.match(found.action,/Needs Eyes/);
  }
  assert.match(FAILED_OUTPUT_FORMULA,/Manual_Fallback_Required/);
  assert.match(worker,/fb_duplicate_slide_sets/);
});

test("FB0 cannot automatically repair an incomplete or published Facebook output", () => {
  const bad = describeFailedOutput(record("recFbIncomplete",{
    Platform:"Facebook", FB_Publish_Status:"Manual Fallback Required",
    Publish_Error_Stage:"FB0_ASSETS", Image_Count:4,
    "Carousel Slides":["recOnlyOne"], 
  }));
  assert.notEqual(bad.signature,"QA-FB0-DOUBLE-SLIDE-SETS");
  const published = describeFailedOutput(record("recFbPublished",{
    Platform:"Facebook", FB_Publish_Status:"Manual Fallback Required",
    Publish_Error_Stage:"FB0_ASSETS", Image_Count:1,
    "Carousel Slides":["rec1","rec2"],Platform_Post_ID:"known"
  }));
  assert.notEqual(published.signature,"QA-FB0-DOUBLE-SLIDE-SETS");
});


test("failed-output diagnostic uses actual title and safe stored fallback",()=>{
 const actual=describeFailedOutput(record("recExample",{
   Output_ID:3374,Output_Title:"Crandon Park Nature Frames",Publish_Status:"Failed",
 }));
 assert.equal(actual.title,"Crandon Park Nature Frames");
 const fallback=describeFailedOutput(record("recExample",{
   Output_Title:"",Title_Text:"Alternative stored title",Publish_Status:"Failed",
 }));
 assert.equal(fallback.title,"Alternative stored title");
});

test("Facebook Meta 368 protection can reserve a later slot without unholding or reapproval",()=>{
 const active={Platform:"Facebook",Platform_Output_Type:"Facebook Reel",Review_Status:"Approved",
  Output_Status:"Approved for Publishing",Publish_Status:"Failed",Render_Status:"Rendered",
  Publish_Error_Stage:"FBS3_RATE_LIMIT",
  Publish_Error_Message:"Facebook rate limit (368/1390008): We limit how often you can post.",
  Studio_Output_Notes:"QA-1050 HARD NO-GRAPH-CREATE HOLD | exact output",
  Final_File_URL:"https://drive.google.com/file/d/a/view",Publish_Attempt_Count:1,
  Studio_Publish_Dispatch_Count:1,Do_Not_Publish:true};
 const row=record("recAAAAAAAAAAAAAA",active);
 assert.equal(facebookSpamHeldRescheduleReason(row),null);
 assert.equal(describeFailedOutput(row).can_reschedule_spam_held,true);
 for(const [change,reason] of [
   [{Platform_Output_Type:"Facebook Story"},"not_active_facebook_reel"],
   [{Do_Not_Publish:false},"not_protective_hold"],
   [{Studio_Output_Notes:"operator other hold"},"unknown_hold_provenance"],
   [{Studio_Output_Notes:active.Studio_Output_Notes+" SPAM_COOLDOWN_RESCHEDULE_PENDING_VERIFICATION"},"already_rescheduled_pending_verification"],
   [{Output_Status:"Cancelled",Review_Status:"Skipped"},"not_approved_failed"],
   [{Platform_Post_ID:"already_posted"},"publication_evidence"],
   [{Publish_Attempt_Count:3},"retry_limit"],
   [{Publish_Locked_By:"runner",Publish_Locked_At:new Date().toISOString()},"publish_locked"],
 ]) assert.equal(facebookSpamHeldRescheduleReason(record("recAAAAAAAAAAAAAA",{...active,...change})),reason);
});
test("reschedule-on-hold uses the atomic MAE route but never clears spam error, hold or publishes",()=>{
 assert.match(worker,/quality_rate_limit_hold_reschedule === true/);
 assert.match(worker,/facebookSpamHeldRescheduleReason\(authoritative\)/);
 assert.match(worker,/runAtomicScheduleTransaction/);
 assert.match(worker,/SPAM_COOLDOWN_RESCHEDULE_PENDING_VERIFICATION/);
 assert.match(worker,/Do_Not_Publish: true, Publish_Retry_Eligible: false/);
 assert.match(worker,/if \(!holdReschedule && due/);
});

test("Meta spam held-only MAE picks available overflow instead of claiming 12-hour posting capacity", () => {
  const code=worker.slice(worker.indexOf("function qualityFacebookRecoverySlot("),
    worker.indexOf("export async function scheduleStudioPublishOutput("));
  assert.match(code,/heldOnly \? 90 \* 60 \* 1000 : 12 \* 60 \* 60 \* 1000/);
  assert.match(code,/Date\.now\(\) \+ 48 \* 60 \* 60 \* 1000/);
  const {now,occupied}=(()=> {
    const start=Date.parse("2026-10-28T00:00:00.000Z");
    // Model a routinely crowded LA Facebook calendar with 3 normal posts
    // each day, so no 12-hour gap exists even over several days.
    const occupied=[];
    for(let day=0;day<7;day++)for(const hour of [12,18,23])
      occupied.push(start+day*86400000+hour*3600000);
    return {now:new Date(start),occupied};
  })();
  assert.ok(occupied.length>0 && now instanceof Date);
  // Explicit model: 3 LA posts/day, all priority slots taken.
  // Twelve-hour spacing cannot fit, but a guarded future reservation at
  // the usual 90-minute platform distance has available overflow.
  const today=new Date("2026-06-03T11:55:00.000Z");
  const dense=[];
  for(let d=1;d<=7;d++){
    const start=Date.parse("2026-06-03T00:00:00.000Z")+(d-1)*86400000;
    for(const [h,m] of [[12,30],[18,30],[23,30]]) dense.push(start+h*3600000+m*60000);
  }
  const common={now:today,timeZone:"America/Los_Angeles",horizonDays:7,
    occupiedMs:dense,platformOccupiedMs:dense};
  const blocked=maeScheduleNextSlot({...common,gapMs:12*3600000});
  const held=maeScheduleNextSlot({...common,gapMs:90*60000});
  assert.equal(blocked.ok,false,"12-hour full-calendar gap should have no capacity");
  assert.equal(held.ok,true,"guarded held-only 90-minute clearance fits overflow");
  assert.ok(Date.parse(held.iso)>today.getTime());
  assert.equal(maeIsBlackoutLocalTime(Date.parse(held.iso),"America/Los_Angeles"),false);
  assert.equal(maeScheduleConflicts(Date.parse(held.iso),dense,90*60000),false);
  const codePreview=worker.slice(worker.indexOf("if (payload?.quality_rate_limit_preview === true)"),
    worker.indexOf("if (scheduleReservationLaneEnabled(env, reservationProfile?.id, platform))"));
  assert.match(codePreview,/heldOnly:holdReschedule/);
  assert.match(worker,/held_spam_rescheduled_pending_verification: holdReschedule/);
  assert.match(worker,/Do_Not_Publish: true, Publish_Retry_Eligible: false/);
  assert.match(worker,/if \(!holdReschedule && due && approved/);
});

test("Meta 368 scheduling uses existing legacy MAE only when the global atomic authority is off",()=>{
  const from=worker.indexOf("export async function scheduleStudioPublishOutput(");
  const to=worker.indexOf("/*__STUDIO_WORKER_END:scheduleStudioPublishOutput__*/",from);
  const section=worker.slice(from,to);
  assert.ok(from>0&&to>from);
  assert.match(section,/holdReschedule && scheduleReservationAuthorityEnabled\(env\)/);
  assert.match(section,/!scheduleReservationLaneEnabled\(env, reservationProfile\?\.id, platform\)/);
  assert.match(section,/requireComplete: true/);
  assert.match(section,/qualityFacebookRecoverySlot\(existing,/);
  assert.match(section,/if \(holdReschedule\) \{[\s\S]*?maeVerifiedScheduleRecord\(env, match\[1\]\)/);
  assert.match(section,/await airtableFetch\(env, env.AIRTABLE_OUTPUT_TABLE_ID, match\[1\]\)/);
  assert.match(section,/actual !== chosen/);
  assert.match(section,/f\(verified,"Do_Not_Publish"\) !== true/);
  assert.match(section,/f\(verified,"Publish_Status"\)\|\|""\) !== "Failed"/);
  assert.match(section,/f\(verified,"Publish_Error_Stage"\)\|\|""\) !== "FBS3_RATE_LIMIT"/);
  assert.match(section,/if \(!holdReschedule && due && approved/);
  assert.match(section,/else if \(due && !holdReschedule\)/);
});

test("Meta 368 held-only commit acknowledges verified Airtable without invoking general publish or output serialization",()=>{
 const start=worker.indexOf("export async function scheduleStudioPublishOutput(");
 const end=worker.indexOf("/*__STUDIO_WORKER_END:scheduleStudioPublishOutput__*/",start);
 const section=worker.slice(start,end);
 const ack=section.indexOf("held spam MAE schedule Supabase mirror failed");
 const dispatch=section.indexOf("const due = studioPublishIsDue(updated)");
 assert.ok(ack>0 && dispatch>ack);
 const scoped=section.slice(ack,dispatch);
 assert.match(scoped,/return respond\(request, env, \{/);
 assert.match(scoped,/held_spam_rescheduled_pending_verification: true/);
 assert.match(scoped,/scheduled_post_date: f\(updated, "Scheduled_Post_Date"\)/);
 assert.match(scoped,/do_not_publish: f\(updated, "Do_Not_Publish"\) === true/);
 assert.match(scoped,/publish_status: String\(f\(updated, "Publish_Status"\) \|\| ""\)/);
 assert.match(scoped,/dispatch: null/);
 assert.doesNotMatch(scoped,/studioDispatchApprovedPublishNow|mapOperationsOutput/);
});

test("held Meta 368 Reels with reserved slots remain blocked but show verification work",()=>{
 const fields={
   Output_ID:2762,Platform:"Facebook",Platform_Output_Type:"Facebook Reel",
   Output_Status:"Approved for Publishing",Review_Status:"Approved",Publish_Status:"Failed",
   Publish_Error_Stage:"FBS3_RATE_LIMIT",
   Publish_Error_Message:"Facebook rate limit (368/1390008)",
   Do_Not_Publish:true,Publish_Attempt_Count:1,Studio_Publish_Dispatch_Count:1,
   Scheduled_Post_Date:"2026-10-28T14:00:00Z",
   Studio_Output_Notes:"QA-1050 HARD NO-GRAPH-CREATE HOLD; SPAM_COOLDOWN_RESCHEDULE_PENDING_VERIFICATION"
 };
 const item=describeFailedOutput(record("recQjUNjlxZnuODrE",fields),Date.parse("2026-10-26T18:00:00Z"));
 assert.equal(item.signature,"QA-FB-368-RESCHEDULED-HELD");
 assert.equal(item.recovery,"verification_pending");
 assert.equal(item.can_return_to_approved,false);
 assert.equal(item.return_to_approved_blocked,"publication_held");
 assert.match(item.error,/reserved future slot/);
 assert.match(item.action,/Preserve the hold/);
 for(const change of [
   {Studio_Output_Notes:"ordinary editorial hold"},
   {Platform_Post_ID:"already-published-id"},
   {Platform_Output_Type:"Facebook Story",Output_Status:"Cancelled"},
 ]){
   const altered=describeFailedOutput(record("recQjUNjlxZnuODrE",{...fields,...change}));
   assert.notEqual(altered.signature,"QA-FB-368-RESCHEDULED-HELD");
 }
});

// Cancelled + Skipped + held Facebook Stories are historical incidents, not active failed work.
test("failed census excludes terminal retired held Stories without erasing historical errors",()=>{
  assert.match(FAILED_OUTPUT_FORMULA,/NOT\(AND\(\{Output_Status\}="Cancelled",\{Review_Status\}="Skipped",\{Do_Not_Publish\}=1\)\)/);
  assert.match(FAILED_OUTPUT_FORMULA,/\{Publish_Status\}="Failed"/);
  assert.match(FAILED_OUTPUT_FORMULA,/\{IG_Carousel_Error_Message\}/);
});


test("#3466 deterministic TTD0 dependencies cannot enter the generic retry healer", () => {
  for (const stage of ["TTD0_ROUTE", "TTD0_ASSETS"]) {
    for (const count of [0, 1, 701]) {
      const row = record("recRoute", {
        Platform: "TikTok", Publish_Status: "Failed", Review_Status: "Approved",
        Auto_Publish_Enabled: true, TikTok_Draft_Status: "Retry Pending",
        Publish_Error_Stage: stage, Publish_Attempt_Count: count,
        Publish_Retry_Eligible: true,
      });
      assert.equal(failedOutputRetryGate(row), "tiktok_asset_repair_required");
      const item = describeFailedOutput(row);
      assert.equal(item.recovery, "needs_attention");
      assert.equal(item.signature, stage === "TTD0_ROUTE" ? "QA-TT-MISSING-ROUTE-v1" : "QA-TT-ASSET-REPAIR-REQUIRED");
      assert.match(item.action, /Becky and Quality Agent/);
      assert.match(item.action, /no generic retry/);
      assert.equal(row.fields.Publish_Attempt_Count, count);
    }
  }
  assert.equal(failedOutputRetryGate(record("recParked", {
    Platform: "TikTok", TikTok_Draft_Status: "Needs Asset Repair",
  })), "tiktok_asset_repair_required");
  assert.equal(failedOutputRetryGate(record("recTransient", {
    Platform: "TikTok", Publish_Error_Stage: "TTD0_VIDEO_ASSET",
    TikTok_Draft_Status: "Retry Pending", Publish_Attempt_Count: 1,
  })), null);
  assert.equal(failedOutputRetryGate(record("recHold", {
    Platform: "TikTok", Publish_Error_Stage: "TTD0_ROUTE", Do_Not_Publish: true,
  })), "publication_held");
  assert.equal(failedOutputRetryGate(record("recPosted", {
    Platform: "TikTok", Publish_Error_Stage: "TTD0_ROUTE", Platform_Post_ID: "existing",
  })), "publication_evidence");
});

test("4874 terminal AP3P evidence overrides generic parent recovery and prevents dispatch",()=>{
  for (const fields of [
    {Publish_Error_Message:"AP3P parent container terminal state or poll timeout. Status: ERROR; attempts: 1."},
    {IG_Carousel_Error_Message:"QA-IG-AP3P-RECONCILIATION-REQUIRED",Publish_Error_Message:"AP3P parent container terminal state"},
    {Publish_Error_Stage:"QA-IG-AP3P-RECONCILIATION-REQUIRED"},
  ]) {
    const row=record("recParent",{Platform:"Instagram",Publish_Status:"Failed",Auto_Publish_Enabled:true,...fields});
    assert.equal(failedOutputRetryGate(row),"parent_reconciliation_required");
    assert.equal(describeFailedOutput(row).recovery,"reconcile");
    assert.equal(failedOutputRetryGate({...row,fields:{...row.fields,Platform_Post_ID:"saved"}}),"publication_evidence");
    assert.equal(failedOutputRetryGate({...row,fields:{...row.fields,Do_Not_Publish:true}}),"publication_held");
  }
});

test("4874 failed-lane hold and saved-container fencing", () => {
  const base = {
    Platform: "Instagram", Platform_Output_Type: "Instagram Reel", Publish_Status: "Failed",
    Review_Status: "Approved", Output_Status: "Approved for Publishing", Publish_Method: "Automated",
    Auto_Publish_Enabled: true, Publish_Retry_Eligible: true, Do_Not_Publish: false,
    Platform_Media_ID: "saved-container", Publish_Error_Message: "ambiguous status_code: ERROR",
  };
  const check = patch => ambiguousInstagramReelRetryGate(record("rec1", {...base, ...patch}));
  assert.equal(check({}), null, "an authorized initial exact reconciliation remains available");
  for (const reason of ["Recovery fanout requires separate safety verification before publishing.", "music duration not verified", "voiceover url missing", "owner hold"]) {
    assert.equal(check({Publish_Hold_Reason: reason}), "publication_held");
    assert.equal(failedOutputRetryGate(record("rec1", {Do_Not_Publish: false, Publish_Hold_Reason: reason})), "publication_held");
  }
  assert.equal(check({Do_Not_Publish: true}), "publication_held");
  assert.equal(check({Platform_Post_ID: "verified-post"}), "publication_evidence");
  assert.equal(check({Publish_Retry_Eligible: false}), "publish_authority_unverified");
  assert.equal(check({Auto_Publish_Enabled: false}), "publish_authority_unverified");
  assert.equal(check({Review_Status: "Pending Review"}), "publish_authority_unverified");
  assert.equal(check({Manual_Fallback_Required: true}), "publish_authority_unverified");
  assert.equal(check({Publish_Locked_By: "runner"}), "publish_locked");
  assert.equal(check({Publish_Attempt_Count: 8}), "retry_limit");
  assert.equal(check({Platform_Media_ID: ""}), "saved_container_missing");
  for (const note of ["IG_REEL_AMBIGUOUS_RECONCILE: poll existing media_id (no Graph create)", "IG_REEL_AMBIGUOUS_REQUEUE: cleared ERROR media_id; one CDN create"]) {
    assert.equal(check({Studio_Publish_Dispatch_Note: note}), "saved_container_requires_provider_reconciliation");
    assert.equal(check({Studio_Publish_Dispatch_Note: note, Platform_Media_ID: "another-saved-container"}), "saved_container_requires_provider_reconciliation");
  }
});

test("4874 both legacy ambiguous Reel healers preserve hold and existing container identity", () => {
  const guarded = healing.split("export async function studioHealAmbiguousInstagramReelFailure(")[1]
    .split("/*__STUDIO_WORKER_END:studioHealAmbiguousInstagramReelFailure__*/")[0];
  const generic = healing.split("    if (igReelAmbiguous) {")[1].split("    const corruptUpload")[0];
  for (const source of [guarded, generic]) {
    assert.match(source, /ambiguousInstagramReelRetryGate\(row/);
    assert.match(source, /Platform_Media_ID: mediaId/);
    assert.doesNotMatch(source, /Platform_Media_ID: ""/);
    assert.doesNotMatch(source, /Publish_Hold_Reason: null/);
    assert.doesNotMatch(source, /IG_REEL_AMBIGUOUS_REQUEUE:/);
  }
});

test("generic failed reset cannot erase saved provider evidence or infer corrupt media from a publish error",()=>{
  const authority={Review_Status:"Approved",Output_Status:"Approved for Publishing",Publish_Method:"Automated",
    Auto_Publish_Enabled:true,Publish_Retry_Eligible:true,Publish_Status:"Failed"};
  const check=extra=>genericFailedPublishRetryGate(record("recCase",{...authority,...extra}));
  assert.equal(check({Publish_Error_Message:"temporary transport rejection"}),null);
  for(const key of ["Platform_Media_ID","IG_Story_Container_ID","IG_Carousel_Parent_Container_ID",
    "IG_Carousel_Child_IDs_JSON","FB_Photo_IDs_JSON","FB_Slideshow_Meta_Video_ID","YouTube_Upload_Job_ID","TikTok_Draft_Publish_ID"])
    assert.equal(check({[key]:"saved"}),"saved_provider_identity_requires_reconciliation",key);
  assert.equal(check({FB_Photo_IDs_JSON:"[]"}),null);
  assert.equal(check({Publish_Error_Message:"media upload has failed 2207082",Publish_Attempt_Count:2}),"corrupt_upload_requires_independent_qa");
  assert.equal(check({Publish_Error_Message:"2207076"}),"corrupt_upload_requires_independent_qa");
  assert.equal(check({Do_Not_Publish:true}),"publication_held");
  assert.equal(check({Publish_Retry_Eligible:false}),"publish_authority_unverified");
  assert.equal(check({Review_Status:"Review Sent"}),"publish_authority_unverified");
  assert.equal(check({Publish_Locked_By:"prior"}),"publish_locked");
});
test("legacy generic failed updater does not re-render or clear an existing media ID",()=>{
  const method=healing.split("export async function studioHealFailedStatuses(")[1].split("/*__STUDIO_WORKER_END:studioHealFailedStatuses__*/")[0];
  const generic=method.split("Generic retries cannot re-render")[1];
  assert.match(generic,/genericFailedPublishRetryGate\(row\)/);
  assert.doesNotMatch(generic,/Platform_Media_ID\s*:/);
  assert.doesNotMatch(method,/R4_CORRUPT_PUBLISH_MP4|item4PulseR4Python/);
  assert.match(method,/IG_REEL_AMBIGUOUS_RECONCILE/);
  assert.match(method,/FB2_ALREADY_POSTED_RECONCILE/);
});

test("failed rearm requires exact fresh canonical readback before dispatch", () => {
  const authority = { Review_Status:"Approved",Output_Status:"Approved for Publishing",
    Publish_Method:"Automated",Auto_Publish_Enabled:true,Publish_Retry_Eligible:true };
  const original = record("recCase", {...authority,Publish_Status:"Failed"});
  const generic = record("recCase", {...authority,Publish_Status:"Ready to Publish"});
  assert.equal(failedRearmReadbackGate(original,generic,"generic"),null);
  assert.equal(failedRearmReadbackGate(original,null,"generic"),"rearm_readback_unverified");
  assert.equal(failedRearmReadbackGate(original,record("recOther",generic.fields),"generic"),"rearm_readback_unverified");
  assert.equal(failedRearmReadbackGate(original,original,"generic"),"rearm_readback_state_changed");
  function checkGeneric(extra){return failedRearmReadbackGate(original,record("recCase",{...generic.fields,...extra}),"generic");}
  assert.equal(checkGeneric({Do_Not_Publish:true}),"publication_held");
  assert.equal(checkGeneric({Publish_Hold_Reason:"owner hold"}),"publication_held");
  assert.equal(checkGeneric({Platform_Post_ID:"published"}),"publication_evidence");
  assert.equal(checkGeneric({Platform_Media_ID:"saved"}),"saved_provider_identity_requires_reconciliation");
  assert.equal(checkGeneric({Review_Status:"Pending Review"}),"publish_authority_unverified");
  assert.equal(checkGeneric({Publish_Locked_By:"runner"}),"publish_locked");
  const saved = record("recCase",{...original.fields,Platform:"Instagram",Platform_Output_Type:"Instagram Reel",Platform_Media_ID:"saved-container"});
  const armed = record("recCase",{...saved.fields,Publish_Status:"Publishing",
    Studio_Publish_Dispatch_Note:"IG_REEL_AMBIGUOUS_RECONCILE: poll existing media_id (no Graph create)"});
  const check = extra => failedRearmReadbackGate(saved,record("recCase",{...armed.fields,...extra}),"saved_ig_reel",{maxAttempts:3});
  assert.equal(check({}),null);
  assert.equal(check({Platform_Media_ID:"different-container"}),"rearm_readback_provider_changed");
  assert.equal(check({Publish_Status:"Failed"}),"rearm_readback_state_changed");
  assert.equal(check({Studio_Publish_Dispatch_Note:"other operation"}),"rearm_readback_state_changed");
  assert.equal(check({Do_Not_Publish:true}),"publication_held");
  assert.equal(check({Platform_Post_URL:"https://example.invalid/published"}),"publication_evidence");
  assert.equal(check({Publish_Attempt_Count:3}),"retry_limit");
  assert.equal(check({Manual_Fallback_Required:true}),"publish_authority_unverified");
  assert.equal(ambiguousInstagramReelRetryGate(armed),"saved_container_requires_provider_reconciliation");
});
test("all failed rearm dispatches use a verified reread rather than falling back to stale discovery",()=>{
  for(const [name,count] of [["studioHealAmbiguousInstagramReelFailure",1],["studioHealFailedStatuses",2]]){
    const method=healing.split("export async function "+name+"(")[1].split("/*__STUDIO_WORKER_END:"+name+"__*/")[0];
    assert.doesNotMatch(method,/const refreshed = await airtableFetch[^;]+\.catch/);
    const fences=method.match(/const refreshed = await airtableFetch\(env, outputTable, row\.id\);\s+const denied = failedRearmReadbackGate\(row, refreshed, "[^"]+", \{ maxAttempts: \d \}\);\s+if \(denied\) throw new Error\(denied\);\s+const dispatched = await studioDispatchApprovedPublishNow\(env, refreshed\);/g);
    assert.equal(fences?.length,count);
    assert.equal(method.match(/studioDispatchApprovedPublishNow\(env, refreshed\)/g)?.length,count);
  }
});

test("terminal FB2R never becomes a generic retry after its reconciliation budget is exhausted", () => {
  const err = "FB2R found no exact recent Page post after the maximum reconciliation attempts. Do not replay FB2 automatically.";
  const fields = {Platform:"Facebook",Platform_Output_Type:"Facebook Photo Set",Publish_Status:"Failed",
    Publish_Error_Stage:"FB2R_RECONCILE",FB_Publish_Status:"Manual Fallback Required",Publish_Error_Message:err,
    Publish_Attempt_Count:0,Studio_Publish_Dispatch_Count:0,Review_Status:"Approved",Output_Status:"Approved for Publishing",
    Publish_Method:"Automated",Auto_Publish_Enabled:true,Publish_Retry_Eligible:true};
  const row = record("recFB2R", fields);
  assert.equal(failedOutputRetryGate(row),"fb2r_reconciliation_exhausted");
  assert.equal(genericFailedPublishRetryGate(row),"fb2r_reconciliation_exhausted");
  assert.equal(describeFailedOutput(row).recovery,"verification_pending");
  assert.equal(describeFailedOutput(row).signature,"QA-FB2R-RECONCILIATION-EXHAUSTED");
  assert.equal(describeFailedOutput(record("recFB2R",{...fields,Do_Not_Publish:true})).recovery,"held");
  assert.equal(describeFailedOutput(record("recFB2R",{...fields,Platform_Post_URL:"https://example.invalid/post"})).recovery,"reconcile");
  assert.equal(failedOutputRetryGate(record("recFB2R",{...fields,Publish_Error_Message:""})),"fb2r_reconciliation_exhausted");
  assert.equal(deskFailedNeedsHeal({publish_error:err,last_modified:"2020-01-01T00:00:00Z"}),false);
  assert.equal(deskTransientPublishError(err),false);
  const incident = classifyPublishFailed({id:"recFB2R",platform:"Facebook",publish_status:"Failed",output_status:"Approved for Publishing",publish_error:err});
  assert.equal(incident.actor,"desk_agent");
  assert.equal(incident.class,"data_repair");
  assert.equal(classifyPublishFailed({id:"recFB2R",platform:"Facebook",publish_status:"Published",published_at:"2026-12-22T12:00:00Z",publish_error:err}),null);
  assert.equal(fbPhotoRequiresReconciliation({platform:"Facebook",platform_output_type:"Facebook Photo Set",publish_error_stage:"FB2R",fb_publish_status:"Manual Fallback Required"}),true);
  assert.match(incident.fingerprint,/fb2r_reconciliation_exhausted/);
  const pending = record("recPending",{...fields,FB_Publish_Status:"Reconcile Pending",Publish_Error_Message:"FB2R retry pending"});
  assert.equal(failedOutputRetryGate(pending),null);
  const ordinary = record("recOrdinary",{...fields,Publish_Error_Stage:"FB0_ASSETS",Publish_Error_Message:"transient timeout"});
  assert.equal(failedOutputRetryGate(ordinary),null);
  assert.equal(deskFailedNeedsHeal({publish_error:"transient timeout"}),true);
});
