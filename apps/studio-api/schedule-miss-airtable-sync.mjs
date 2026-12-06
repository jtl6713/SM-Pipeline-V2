/**
 * #4038 1151: calendar / schedule-miss MAE wrote Supabase only. Make + Python
 * stages still read Airtable due/status, so Past Due tips stayed Nov RTS with
 * "held until" while Supabase already had Dec due + RTP.
 *
 * Pure field builders only — Airtable PATCH stays in worker.js (audited
 * schedule-writer surface). Never Creates Meta objects. Never Approves.
 */

const GALLERY_TYPES = new Set(["Instagram Carousel", "Facebook Photo Set"]);

/**
 * @param {object} result runExpiredHoldRebook result
 * @returns {{ id: string, scheduled_for: string }[]}
 */
export function scheduleMissAirtableSyncTargets(result) {
  if (result?.status !== "reservation_committed") return [];
  const rows = Array.isArray(result.batch) && result.batch.length
    ? result.batch
    : [{
      output_record_id: result.output_record_id,
      scheduled_for: result.scheduled_for,
    }];
  return rows
    .map((row) => ({
      id: String(row?.output_record_id || "").trim(),
      scheduled_for: String(row?.scheduled_for || result.scheduled_for || "").trim(),
    }))
    .filter((row) => /^rec[A-Za-z0-9]{14}$/.test(row.id) && Number.isFinite(Date.parse(row.scheduled_for)));
}

/**
 * Build Airtable PATCH fields for one MAE commit.
 * @param {{ scheduled_for: string, platform_output_type?: string, publish_status?: string }} tip
 */
export function scheduleMissAirtableSyncFields(tip) {
  const iso = new Date(Date.parse(tip.scheduled_for)).toISOString();
  const type = String(tip.platform_output_type || "");
  const status = String(tip.publish_status || "").trim();
  const galleryImmediate = GALLERY_TYPES.has(type)
    && (!status || /ready to publish/i.test(status));
  const fields = {
    Scheduled_Post_Date: iso,
    Studio_Scheduled_At: iso,
    Publish_Status: galleryImmediate ? "Ready to Publish" : (status || "Ready to Schedule"),
    Studio_Publish_Dispatch_Note: "",
    Studio_Publish_Dispatch_Count: 0,
    Studio_Publish_Dispatch_At: null,
    Publish_Attempt_Count: 0,
    Publish_Error_Stage: "",
    Publish_Error_Message: "",
  };
  if (type.startsWith("YouTube")) fields.YouTube_Scheduled_Publish_At = iso;
  return fields;
}
