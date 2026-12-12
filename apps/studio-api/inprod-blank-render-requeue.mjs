/**
 * In Production package parked with blank Remotion_Job_ID / Final_File.
 *
 * Shape (Joseph 2026-12-12): Asset_Selection=Selected, clip list present,
 * blank Remotion_Job_ID, blank Final_File, and Render_Status blank /
 * Waiting in Render Queue / Ready for Render. Blank status never matched the
 * R4 queue candidate formula (Ready|Waiting only), so Home painted In
 * Production forever. Waiting without a job id also idled when T1/R4 never
 * re-admitted the row after a stamp left Timing Pending.
 *
 * Pure decision only — no approve, schedule, or publish.
 */

export const INPROD_BLANK_RENDER_STATUSES = new Set([
  "",
  "Ready for Render",
  "Ready to Render",
  "Waiting in Render Queue",
]);

function text(value) {
  return String(value ?? "").trim();
}

function held(row) {
  const value = row?.do_not_publish;
  if (value === true || value === 1) return true;
  const raw = String(value ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

function selected(row) {
  return text(row?.asset_selection_status) === "Selected";
}

function hasClips(row) {
  const raw = row?.render_clip_list_json ?? row?.render_clip_list;
  if (raw == null || raw === "") return false;
  if (Array.isArray(raw)) return raw.length > 0;
  if (typeof raw === "object") return Object.keys(raw).length > 0;
  const s = text(raw);
  if (!s || s === "[]" || s === "{}") return false;
  try {
    const parsed = JSON.parse(s);
    if (Array.isArray(parsed)) return parsed.length > 0;
    return Boolean(parsed && typeof parsed === "object");
  } catch {
    return s.length > 2;
  }
}

function packageReady(row) {
  const frames = Number(row?.render_total_frames);
  return Boolean(text(row?.composition_id))
    && Boolean(text(row?.output_filename))
    && Number.isFinite(frames)
    && frames > 0
    && hasClips(row);
}

/**
 * @returns {{requeue:true, set_ready:boolean, fingerprint:string}|null}
 */
export function inProdBlankRenderRequeueDecision(row) {
  if (!row || typeof row !== "object") return null;
  if (text(row.output_status) !== "In Production") return null;
  if (held(row) || text(row.test_run_id) || text(row.published_at)) return null;
  if (text(row.final_file_url) || text(row.remotion_job_id)) return null;
  if (!selected(row) || !packageReady(row)) return null;
  const status = text(row.render_status);
  if (!INPROD_BLANK_RENDER_STATUSES.has(status)) return null;
  return {
    requeue: true,
    set_ready: status !== "Ready for Render",
    fingerprint: `inprod_blank_render_requeue:${text(row.id) || "output"}:blank_job`,
  };
}

export function inProdBlankRenderOutputView(record, field) {
  const read = typeof field === "function" ? field : (row, name) => row?.fields?.[name];
  return {
    id: record?.id,
    output_status: read(record, "Output_Status"),
    render_status: read(record, "Render_Status"),
    asset_selection_status: read(record, "Asset_Selection_Status"),
    render_clip_list_json: read(record, "Render_Clip_List_JSON"),
    composition_id: read(record, "Composition_ID"),
    output_filename: read(record, "Output_Filename"),
    render_total_frames: read(record, "Render_Total_Frames"),
    remotion_job_id: read(record, "Remotion_Job_ID"),
    final_file_url: read(record, "Final_File_URL"),
    published_at: read(record, "Published_At"),
    do_not_publish: read(record, "Do_Not_Publish"),
    test_run_id: read(record, "Test_Run_ID"),
  };
}
