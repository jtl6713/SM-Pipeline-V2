/**
 * #4038 1150: Virgin Past Due YouTube Shorts stamped youtube_stage=YT2 without
 * an upload job or video id (Chicago 4869) never match YT2 reconcile (needs
 * job id) and block a clean YT0 fresh-video create. Clear the bogus stage.
 *
 * Status-only. Never Approves. Never creates YouTube uploads.
 */
import { patchOutputReceipts, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";

export const YT2_VIRGIN_HEAL_RECEIPT = "Studio_YouTube_Stale_Yt2_Virgin_Heal_v1";

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

export function youtubeStaleYt2VirginCandidate(row, nowMs = Date.now()) {
  if (!row || String(row.platform || "") !== "YouTube") return false;
  if (!["YouTube Short", "YouTube Longform"].includes(String(row.platform_output_type || ""))) {
    return false;
  }
  if (row.test_run_id || row.published_at || row.platform_post_url) return false;
  if (row.do_not_publish === true || row.auto_publish_enabled !== true) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  if (String(row.render_status || "").trim() !== "Rendered") return false;
  if (!String(row.final_file_url || "").trim()) return false;
  if (String(row.youtube_stage || "").trim() !== "YT2") return false;
  if (!["Ready to Schedule", "Ready to Publish"].includes(String(row.publish_status || "").trim())) {
    return false;
  }
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return false;
  const bag = bagOf(row);
  // youtube_upload_job_id, youtube_video_id, and publish_attempt_count are not
  // platform_outputs columns. The lean receipt keeps these bag keys, so a
  // missing key is absence and the write fences that absence.
  if (String(bag.YouTube_Upload_Job_ID || "").trim()) return false;
  if (String(bag.YouTube_Video_ID || "").trim()) return false;
  const attempts = Number(bag.Publish_Attempt_Count ?? 0);
  const kicks = Number(bag.Studio_Publish_Dispatch_Count ?? 0);
  if (!Number.isFinite(attempts) || attempts !== 0) return false;
  if (!Number.isFinite(kicks) || kicks !== 0) return false;
  return true;
}

export function youtubeStaleYt2VirginPatch(row, nowMs = Date.now()) {
  if (!youtubeStaleYt2VirginCandidate(row, nowMs)) return null;
  const bag = bagOf(row);
  return {
    body: {
      youtube_stage: null,
      error_messages: {
        ...bag,
        YouTube_Stage: "",
        YouTube_Upload_Job_ID: "",
        YouTube_Video_ID: "",
        [YT2_VIRGIN_HEAL_RECEIPT]: {
          at: new Date(nowMs).toISOString(),
          output_number: row.output_number ?? null,
          airtable_record_id: row.airtable_record_id,
          prior_youtube_stage: "YT2",
        },
      },
      updated_at: new Date(nowMs).toISOString(),
    },
  };
}

export async function studioHealYouTubeStaleYt2Virgin(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [] };
  }
  const limit = Math.max(1, Math.min(8, Number(options.limit || 4)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const select = [
    "airtable_record_id", "output_number", "platform", "platform_output_type",
    "test_run_id", "published_at", "platform_post_url", "do_not_publish",
    "auto_publish_enabled", "review_status", "output_status", "render_status",
    "final_file_url", "publish_status", "scheduled_post_date", "youtube_stage",
    "publish_hold_reason", "error_messages:studio_home_overview_error_messages",
  ].join(",");
  const rows = await supabaseRest(
    env,
    `platform_outputs?test_run_id=is.null&published_at=is.null&platform_post_url=is.null`
      + `&platform=eq.YouTube&youtube_stage=eq.YT2`
      + `&do_not_publish=eq.false&auto_publish_enabled=eq.true`
      + `&review_status=eq.Approved`
      + `&output_status=eq.${encodeURIComponent("Approved for Publishing")}`
      + `&render_status=eq.Rendered&final_file_url=not.is.null&final_file_url=neq.`
      + `&publish_status=in.(${encodeURIComponent("Ready to Schedule")},${encodeURIComponent("Ready to Publish")})`
      + `&scheduled_post_date=lte.${encodeURIComponent(new Date(nowMs).toISOString())}`
      + `&select=${select}&order=scheduled_post_date.asc.nullslast&limit=${limit}`,
  ).catch(() => []);
  const healed = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const patch = youtubeStaleYt2VirginPatch(row, nowMs);
    if (!patch) continue;
    const updated = await patchOutputReceipts(
      env,
      `platform_outputs?airtable_record_id=eq.${encodeURIComponent(row.airtable_record_id)}`
        + `&published_at=is.null&youtube_stage=eq.YT2`,
      { method: "PATCH", body: patch.body, headers: { Prefer: "return=minimal" }, scannedBag: row.error_messages, scannedRow: row },
    ).catch(() => null);
    if (updated !== null) {
      healed.push({
        airtable_record_id: row.airtable_record_id,
        output_number: row.output_number ?? null,
      });
    }
  }
  return { healed };
}
