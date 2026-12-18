/**
 * #4038 1150: Rendered tips still held with "Music duration not verified;
 * repair before rendering." block fresh-video (LA 11280). The hold is a
 * pre-render fence; once Final_File_URL + Rendered exist it is stale.
 *
 * Status-only. Never Approves. Never pulses Meta.
 */
import { patchOutputReceipts, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";

export const STALE_MUSIC_HOLD_HEAL_RECEIPT = "Studio_Stale_Music_Duration_Hold_Heal_v1";
export const STALE_MUSIC_HOLD_TEXT = "Music duration not verified; repair before rendering.";

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

export function staleMusicDurationHoldCandidate(row) {
  if (!row || row.test_run_id || row.published_at || row.platform_post_url) return false;
  if (row.do_not_publish === true || row.auto_publish_enabled !== true) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  if (String(row.render_status || "").trim() !== "Rendered") return false;
  if (!String(row.final_file_url || "").trim()) return false;
  const hold = String(row.publish_hold_reason || "").trim();
  return /music duration not verified/i.test(hold);
}

export function staleMusicDurationHoldPatch(row, nowMs = Date.now()) {
  if (!staleMusicDurationHoldCandidate(row)) return null;
  const bag = bagOf(row);
  return {
    body: {
      publish_hold_reason: null,
      publish_hold_set_at: null,
      publish_hold_released_at: new Date(nowMs).toISOString(),
      error_messages: {
        ...bag,
        [STALE_MUSIC_HOLD_HEAL_RECEIPT]: {
          at: new Date(nowMs).toISOString(),
          output_number: row.output_number ?? null,
          airtable_record_id: row.airtable_record_id,
          prior_hold: String(row.publish_hold_reason || "").slice(0, 120),
        },
      },
      updated_at: new Date(nowMs).toISOString(),
    },
  };
}

export async function studioHealStaleMusicDurationHold(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [] };
  }
  const limit = Math.max(1, Math.min(8, Number(options.limit || 4)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const hold = encodeURIComponent('"*Music duration not verified*"');
  const select = [
    "airtable_record_id", "output_number", "test_run_id", "published_at", "platform_post_url",
    "do_not_publish", "auto_publish_enabled", "review_status", "output_status",
    "render_status", "final_file_url", "publish_hold_reason", "publish_hold_set_at",
    "publish_status", "scheduled_post_date", "error_messages:studio_home_overview_error_messages",
  ].join(",");
  const rows = await supabaseRest(
    env,
    `platform_outputs?test_run_id=is.null&published_at=is.null&platform_post_url=is.null`
      + `&do_not_publish=eq.false&auto_publish_enabled=eq.true`
      + `&review_status=eq.Approved`
      + `&output_status=eq.${encodeURIComponent("Approved for Publishing")}`
      + `&render_status=eq.Rendered&final_file_url=not.is.null&final_file_url=neq.`
      + `&publish_hold_reason=ilike.${hold}`
      + `&select=${select}&order=scheduled_post_date.asc.nullslast&limit=${limit}`,
  ).catch(() => []);
  const healed = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const patch = staleMusicDurationHoldPatch(row, nowMs);
    if (!patch) continue;
    const updated = await patchOutputReceipts(
      env,
      `platform_outputs?airtable_record_id=eq.${encodeURIComponent(row.airtable_record_id)}`
        + `&published_at=is.null&render_status=eq.Rendered`,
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
