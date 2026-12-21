import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { carouselCronCandidateAdmission } from "./carousel-cron-legacy-admission.mjs";

const worker = fs.readFileSync(new URL("./worker.js", import.meta.url), "utf8");
const reconciler = fs.readFileSync(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");

test("#2340 / #4038 carousel reconcile runs on guarded minute path (legacy light kept)", () => {
  const invocations = [...worker.matchAll(/studioReconcileInstagramCarousels\(env/g)];
  // Guarded scheduler returns before the legacy light/heavy branch; keep both
  // call sites so carousel still runs if the outage fence is later lifted.
  assert.ok(invocations.length >= 1 && invocations.length <= 2,
    "carousel reconcile must stay bounded (guarded and/or legacy light owner only)");
  const guardedReturn = worker.indexOf("GUARDED_SCHEDULER_ACTIVE");
  const guardedCarousel = worker.indexOf("3159 guarded carousel reconcile");
  assert.ok(guardedCarousel > guardedReturn && guardedCarousel < worker.indexOf("\n      return;\n    }\n    // #2853"),
    "guarded carousel must run before the guarded scheduler return");
  const index = invocations[0].index;
  assert.match(worker.slice(Math.max(0, index - 280), index + 200),
    /studioWriteSource\(env\) === "supabase"[\s\S]*ctx\.waitUntil\(studioReconcileInstagramCarousels\(env, \{ limit: 4 \}\)/);
  assert.match(worker, /studioHealIgCarouselParentReadyRestore\(env, \{ limit: 4 \}\)/);
  assert.match(worker, /3159 guarded IG parent-ready restore/);
  assert.match(worker, /3159 guarded facebook photo reconcile/);
  assert.match(worker, /3159 guarded youtube publish reconcile/);
  assert.match(worker, /3159 guarded FBS4 existing-video/);
  // #4038 1145: AP2C EXPIRED/child-count heal must run on guarded path.
  assert.match(worker, /3159 guarded IG AP2C child-poll heal/);
  assert.match(worker, /studioHealIgCarouselChildPollFailure\(env, \{ limit: 4 \}\)/);
  assert.match(worker, /studioReconcileFacebookPhotos\(env, \{ limit: 2 \}\)/);
  assert.match(worker, /studioReconcileYoutubePublishes\(env, \{ limit: 2 \}\)/);
  assert.match(worker, /studioReconcileFacebookReelFinalizes\(env, \{ limit: 3 \}\)/);
  assert.doesNotMatch(worker.slice(Math.max(0, index - 210), index + 420), /fetch\(|graph\.facebook\.com|publishNow|media_publish/,
    "carousel owner only invokes existing Python stage preflights; never direct Graph create");
  // Past Due proactive arm must not starve behind the guarded return.
  const guardedArm = worker.indexOf("3159 guarded Past Due proactive arm");
  assert.ok(guardedArm > guardedReturn && guardedArm < worker.indexOf("\n      return;\n    }\n    // #2853"),
    "guarded Past Due proactive arm must run before the guarded scheduler return");
  assert.match(worker, /studioHealPastDueProactiveArm\(env, \{ limit: 16 \}\)/);
  assert.match(worker, /3159 guarded TikTok handoff Home Past Due heal/);
  assert.match(worker, /3159 guarded FB Reel Ready-to-Render public heal/);
});

test("#2340 historical AP0C and later provider stages remain behind original audit", () => {
  const start = reconciler.indexOf("export async function studioReconcileInstagramCarousels(");
  const end = reconciler.indexOf("/*__STUDIO_WORKER_END:studioReconcileInstagramCarousels__*/", start);
  const code = reconciler.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(code, /studioWriteSource\(env\) !== "supabase"/);
  assert.match(code, /carouselCronCandidateAdmission\(row, scan\.stage\)/);
  assert.ok(code.indexOf("carouselCronCandidateAdmission(row, scan.stage)") <
    code.indexOf("await scan.pulse(env, row)"), "provider preflight must precede any Python stage call");

  const row = {
    id: "recY7doKbEmEohN6g",
    fields: {
      Platform: "Instagram", Platform_Output_Type: "Instagram Carousel",
      Review_Status: "Approved", Output_Status: "Approved for Publishing",
      Publish_Status: "Ready to Publish", Do_Not_Publish: false,
      Auto_Publish_Enabled: true, Scheduled_Post_Date: "2026-11-21T13:30:00Z",
      Issue_2340_AP0C_Gallery_Due_Promotion: {
        source_record_id: "recY7doKbEmEohN6g",
        original_publish_status: "Ready to Schedule",
        reason: "original package restored exactly four approved images",
      },
    },
  };
  const now = Date.parse("2026-11-22T04:00:00Z");
  assert.equal(carouselCronCandidateAdmission(row, "ap0c", now).eligible, true);
  const held = structuredClone(row);
  held.fields.Do_Not_Publish = true;
  assert.equal(carouselCronCandidateAdmission(held, "ap0c", now).eligible, false);
  const unaudited = structuredClone(row);
  unaudited.fields.Issue_2340_AP0C_Gallery_Due_Promotion = null;
  assert.equal(carouselCronCandidateAdmission(unaudited, "ap3c", now).eligible, false);
});
