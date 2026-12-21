/**
 * Family left on a stale produce step=render after some siblings already
 * finished. Home still counts the leftovers as In Production.
 *
 * Chicago 2026-12-11: Content 2377 Facebook Reel 11575 stayed Ready for Render
 * after a Drive download 500 cleared its Remotion job, while the parent job
 * stayed "Rendering 4/6". Content 2384 Stories 11612/11613 stayed Blocked on
 * a paid narration receipt whose mp3 was never stored ("reconcile its exact
 * attempt" / "already recorded on a sibling"). The produce watchdog enqueues
 * without resume, so a governor-paused producer never unparks.
 *
 * Resume is the runner's existing path: step_render rearms the paid Story
 * receipt (no new TTS) and admits Ready for Render leftovers. This predicate
 * does not approve, schedule, or publish.
 */

export const PARTIAL_RENDER_STALL_MS = 20 * 60 * 1000;

export const STORY_NARRATION_RECONCILE_ERRORS = [
  "Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt",
  "Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation",
  "Studio Story narration integrity guard: Story narration cache unavailable; refuse duplicate paid attempt",
];

const READY_RENDER = new Set(["Ready for Render", "Waiting in Render Queue"]);
const FINISHED_OUTPUT = new Set(["Ready for Review", "Approved for Publishing", "Published"]);

function text(value) {
  return String(value ?? "").trim();
}

function held(row) {
  const value = row?.do_not_publish;
  if (value === true || value === 1) return true;
  const text = String(value ?? "").trim().toLowerCase();
  return text === "1" || text === "true" || text === "yes";
}

export function partialRenderStallOutputView(record, field) {
  const read = typeof field === "function" ? field : (row, name) => row?.fields?.[name];
  return {
    id: record?.id,
    output_status: read(record, "Output_Status"),
    render_status: read(record, "Render_Status"),
    final_file_url: read(record, "Final_File_URL"),
    remotion_job_id: read(record, "Remotion_Job_ID"),
    published_at: read(record, "Published_At"),
    do_not_publish: read(record, "Do_Not_Publish"),
    remotion_error: read(record, "Remotion_Error_Message"),
    test_run_id: read(record, "Test_Run_ID"),
  };
}

function storyReconcileBlock(row) {
  return text(row?.render_status) === "Blocked"
    && STORY_NARRATION_RECONCILE_ERRORS.includes(text(row?.remotion_error));
}

function recognizedLeftover(row) {
  if (text(row?.output_status) !== "In Production") return false;
  if (held(row) || text(row?.test_run_id)) return false;
  if (text(row?.final_file_url) || text(row?.remotion_job_id) || text(row?.published_at)) return false;
  return READY_RENDER.has(text(row?.render_status)) || storyReconcileBlock(row);
}

function unfinishedProduction(row) {
  return text(row?.output_status) === "In Production" && !text(row?.final_file_url);
}

function finishedSibling(row) {
  return text(row?.render_status) === "Rendered"
    && FINISHED_OUTPUT.has(text(row?.output_status))
    && Boolean(text(row?.final_file_url));
}

function liveRender(row) {
  return text(row?.render_status) === "Rendering" && Boolean(text(row?.remotion_job_id));
}

/**
 * @returns {{resume:true, leftover_ids:string[], fingerprint:string}|null}
 */
export function partialRenderStallDecision(job, outputs, now = Date.now(), requestId = "") {
  if (!job || typeof job !== "object") return null;
  if (text(job.step) !== "render" || text(job.error) || job.paused) return null;
  if (job.selected_photo_identity) return null;
  const updated = Date.parse(text(job.updated_at));
  if (!Number.isFinite(updated) || now - updated < PARTIAL_RENDER_STALL_MS) return null;
  const rows = Array.isArray(outputs) ? outputs : [];
  if (!rows.length || rows.some(liveRender)) return null;
  if (!rows.some(finishedSibling)) return null;
  const unfinished = rows.filter(unfinishedProduction);
  const leftovers = unfinished.filter(recognizedLeftover);
  if (!leftovers.length || leftovers.length !== unfinished.length) return null;
  const id = text(requestId);
  return {
    resume: true,
    leftover_ids: leftovers.map((row) => text(row?.id)).filter(Boolean),
    fingerprint: `partial_render_stall:${id || "request"}:rendering_partial`,
  };
}
