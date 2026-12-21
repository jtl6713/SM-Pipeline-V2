import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  inProdBlankRenderRequeueDecision,
  inProdBlankRenderOutputView,
} from "./inprod-blank-render-requeue.mjs";
import { deskHealOutputFilter } from "./supabase-pipeline-reads.mjs";

function packageRow(extra = {}) {
  return {
    id: "recBlankPackage01",
    output_status: "In Production",
    render_status: "",
    asset_selection_status: "Selected",
    render_clip_list_json: JSON.stringify([{ id: "clip-1" }]),
    composition_id: "ChicagoShiningPhotoSequence",
    output_filename: "studio-PR-test-instagram-reel.mp4",
    render_total_frames: 900,
    remotion_job_id: "",
    final_file_url: "",
    ...extra,
  };
}

test("blank Render_Status with Selected package is requeued to Ready for Render", () => {
  const decision = inProdBlankRenderRequeueDecision(packageRow());
  assert.equal(decision.requeue, true);
  assert.equal(decision.set_ready, true);
  assert.equal(decision.fingerprint, "inprod_blank_render_requeue:recBlankPackage01:blank_job");
});

test("Waiting in Render Queue without Remotion_Job_ID is requeued and stamped Ready", () => {
  const decision = inProdBlankRenderRequeueDecision(packageRow({
    render_status: "Waiting in Render Queue",
  }));
  assert.equal(decision.requeue, true);
  assert.equal(decision.set_ready, true);
});

test("already Ready for Render package is admitted without a status rewrite", () => {
  const decision = inProdBlankRenderRequeueDecision(packageRow({
    render_status: "Ready for Render",
  }));
  assert.equal(decision.requeue, true);
  assert.equal(decision.set_ready, false);
});

test("finished, held, unselected, or incomplete packages stay parked", () => {
  assert.equal(inProdBlankRenderRequeueDecision(packageRow({
    remotion_job_id: "job-live",
  })), null);
  assert.equal(inProdBlankRenderRequeueDecision(packageRow({
    final_file_url: "https://media.example/final.mp4",
  })), null);
  assert.equal(inProdBlankRenderRequeueDecision(packageRow({
    do_not_publish: true,
  })), null);
  assert.equal(inProdBlankRenderRequeueDecision(packageRow({
    asset_selection_status: "",
  })), null);
  assert.equal(inProdBlankRenderRequeueDecision(packageRow({
    composition_id: "",
  })), null);
  assert.equal(inProdBlankRenderRequeueDecision(packageRow({
    render_status: "Rendering",
  })), null);
  assert.equal(inProdBlankRenderRequeueDecision(packageRow({
    output_status: "Ready for Review",
  })), null);
});

test("Airtable field projection feeds the pure decision", () => {
  const view = inProdBlankRenderOutputView({
    id: "recProj",
    fields: {
      Output_Status: "In Production",
      Render_Status: null,
      Asset_Selection_Status: "Selected",
      Render_Clip_List_JSON: "[{}]",
      Composition_ID: "ChicagoShiningPhotoSequence",
      Output_Filename: "studio-out.mp4",
      Render_Total_Frames: 300,
      Remotion_Job_ID: "",
      Final_File_URL: "",
    },
  });
  assert.equal(inProdBlankRenderRequeueDecision(view).set_ready, true);
});

test("Supabase desk heal filter includes blank and Waiting package shapes", () => {
  const filter = deskHealOutputFilter("inprod_blank_render");
  assert.match(filter, /In%20Production/);
  assert.match(filter, /Asset_Selection_Status/);
  assert.match(filter, /render_status\.is\.null/);
  assert.match(filter, /Waiting%20in%20Render%20Queue/);
  assert.match(filter, /remotion_job_id\.is\.null/);
  assert.match(filter, /Composition_ID/);
});

test("Worker heal stamps Ready before the existing T1/admit path and never Approves", () => {
  const healer = readFileSync(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  const body = healer.split("export async function healStuckStudioRenders")[1]
    ?.split("/*__STUDIO_WORKER_END:healStuckStudioRenders__*/")[0] || "";
  assert.match(body, /studioListDeskHealOutputs\(env, "inprod_blank_render"/);
  assert.match(body, /STUDIO_INPROD_BLANK_RENDER_FORMULA/);
  assert.match(body, /R4_INPROD_BLANK_REQUEUE/);
  assert.match(body, /Render_Status: "Ready for Render"/);
  assert.ok(body.indexOf("inprod_blank_render") < body.indexOf("render_queue"));
  assert.doesNotMatch(body.split("inprod_blank_render")[1]?.slice(0, 1200) || "", /Approve|publish-kick|Published/);
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.match(worker, /STUDIO_INPROD_BLANK_RENDER_FORMULA/);
  assert.match(worker, /Asset_Selection_Status\}="Selected"/);
  assert.match(worker, /Render_Status\}=BLANK\(\)/);
  assert.match(worker, /Waiting in Render Queue/);
});
