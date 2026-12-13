import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PARTIAL_RENDER_STALL_MS,
  partialRenderStallDecision,
} from "./partial-render-stall.mjs";

const NOW = Date.parse("2026-12-12T01:40:00Z");
const STALE = new Date(NOW - PARTIAL_RENDER_STALL_MS - 60_000).toISOString();

function job(extra = {}) {
  return { step: "render", error: null, paused: false, updated_at: STALE, job_id: "spj-test", ...extra };
}

function finished(id = "recFinishedSibling") {
  return {
    id,
    output_status: "Approved for Publishing",
    render_status: "Rendered",
    final_file_url: "https://media.example/final.mp4",
    remotion_job_id: "job-done",
  };
}

test("Facebook Reel left Ready for Render after siblings finished resumes produce", () => {
  const decision = partialRenderStallDecision(job(), [
    finished("recIgReel"),
    {
      id: "recSwBadUCOvGD2O3",
      output_status: "In Production",
      render_status: "Ready for Render",
      final_file_url: "",
      remotion_job_id: "",
    },
    { ...finished("recTikTok"), output_status: "Published" },
  ], NOW, "recsf9evGrEfk4yCp");
  assert.equal(decision.resume, true);
  assert.deepEqual(decision.leftover_ids, ["recSwBadUCOvGD2O3"]);
  assert.equal(decision.fingerprint, "partial_render_stall:recsf9evGrEfk4yCp:rendering_partial");
});

test("Stories blocked on a paid narration reconcile resume with their finished siblings", () => {
  const decision = partialRenderStallDecision(job(), [
    finished("recReel"),
    {
      id: "recoLKKfLUZOPJ1kp",
      output_status: "In Production",
      render_status: "Blocked",
      remotion_error: "Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt",
    },
    {
      id: "rec0BptQP3q2JFGUo",
      output_status: "In Production",
      render_status: "Blocked",
      remotion_error: "Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation",
    },
  ], NOW, "recto4mNG058JxHgW");
  assert.deepEqual(decision.leftover_ids, ["recoLKKfLUZOPJ1kp", "rec0BptQP3q2JFGUo"]);
});

test("a live Rendering sibling, a fresh job, and a different block stay parked", () => {
  const ready = {
    id: "recLeft",
    output_status: "In Production",
    render_status: "Ready for Render",
  };
  assert.equal(partialRenderStallDecision(job(), [
    finished(),
    ready,
    { id: "recLive", output_status: "In Production", render_status: "Rendering", remotion_job_id: "job-live" },
  ], NOW, "recLiveFamily"), null);
  assert.equal(partialRenderStallDecision(job({
    updated_at: new Date(NOW - 60_000).toISOString(),
  }), [finished(), ready], NOW, "recFresh"), null);
  assert.equal(partialRenderStallDecision(job(), [
    finished(),
    { ...ready, render_status: "Blocked", remotion_error: "Spoken audio must never run past the video end" },
  ], NOW, "recOtherBlock"), null);
  assert.equal(partialRenderStallDecision(job({ error: "clip count mismatch" }), [finished(), ready], NOW, "recErr"), null);
  assert.equal(partialRenderStallDecision(job({ paused: true }), [finished(), ready], NOW, "recPause"), null);
  assert.equal(partialRenderStallDecision(job({ selected_photo_identity: "v1" }), [finished(), ready], NOW, "recPhoto"), null);
  assert.equal(partialRenderStallDecision(job(), [
    finished(),
    { ...ready, do_not_publish: true },
  ], NOW, "recHold"), null);
  assert.equal(partialRenderStallDecision(job(), [ready], NOW, "recNoSibling"), null);
});

test("guarded minute cron resumes the stalled producer and does not approve", () => {
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  const heal = readFileSync(new URL("./worker-functions-01.mjs", import.meta.url), "utf8")
    .split("export async function studioHealPartialRenderStall")[1]
    ?.split("/*__STUDIO_WORKER_END:studioHealPartialRenderStall__*/")[0] || "";
  const guarded = worker.split("if (windowsOutageGuardedScheduler())")[1]
    ?.split("// #2853: verified independent")[0] || "";
  assert.match(guarded, /studioHealPartialRenderStall\(env, \{ limit: 4 \}\)/);
  assert.ok(guarded.indexOf("studioHealPartialRenderStall") < guarded.lastIndexOf("return;"));
  assert.match(heal, /enqueueStudioProductionJob\(env, requestId, \{ resume: true \}\)/);
  assert.match(heal, /partialRenderStallDecision\(/);
  assert.doesNotMatch(heal, /Output_Status:\s*"Approved/);
  assert.doesNotMatch(heal, /item4PulseR4Python/);
  assert.match(worker, /version: "0\.10\.(\d+)-[^"]+"/);
  assert.ok(Number(worker.match(/version: "0\.10\.(\d+)-[^"]+"/)?.[1]) >= 1267);
});
