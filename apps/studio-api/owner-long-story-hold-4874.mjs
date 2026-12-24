/**
 * One-time owner hold for three approved Stories whose video is over 60 seconds
 * (#4874).
 *
 * On 2026-12-24 shortened copies of #11088 and #11148 were posted before the
 * owner saw them. He directed that these three stay on hold until he approves a
 * short version. This sets the ordinary publishing hold that every publisher
 * already checks and that Administration > Publishing holds lists and releases.
 *
 * Later that day he also held two photo posts: #10096, whose title promises street
 * photos it does not have, and #9823, whose photos need replacing.
 *
 * It applies once. `publish_hold_set_at` is stamped by the database and survives
 * a release, so a hold the owner lifts is never put back. No provider call,
 * schedule, approval or media change happens here.
 */
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const OWNER_LONG_STORY_HOLD_EXPIRES = Date.parse("2026-12-31T00:00:00Z");
export const OWNER_LONG_STORY_HOLD_SOURCE = "owner_short_version_review";
export const OWNER_LONG_STORY_HOLD_REASON =
  "Owner hold: this Story's video is over 60 seconds. Do not post any shortened version until the owner approves it.";
export const OWNER_LONG_STORIES = Object.freeze({
  recAaHfnehrJOcO6U: { number: 10740, type: "Instagram Story" },
  recpYfqfm5X1DBgT7: { number: 10825, type: "Instagram Story" },
  reci2AiWHvEVCKrFD: { number: 10727, type: "Facebook Story" },
  recSHeZwFBPAnIsbV: { number: 10096, type: "Instagram Carousel",
    reason: "Owner hold: the title says DUMBO wooden streets, but no photo shows a street. Needs street photos or a new title and caption." },
  recpAcdPkyQ4xrEjw: { number: 9823, type: "TikTok Slideshow",
    reason: "Owner hold: the cover shows trash barrels, slide 7 looks like London, and slide 2 needs a rights check. Replace those photos first." },
});
const SELECT = ["airtable_record_id", "output_number", "platform_output_type", "publish_status", "do_not_publish",
  "publish_hold_set_at", "test_run_id", "published_at", "platform_post_url", "updated_at"].join(",");
const enc = encodeURIComponent;

/** Null when the Story is exactly one of these, unsent and never held. */
export function ownerLongStoryHoldBlock(row) {
  const spec = OWNER_LONG_STORIES[row?.airtable_record_id];
  if (!spec || row.output_number !== spec.number || row.platform_output_type !== spec.type || row.test_run_id) return "identity";
  if (row.publish_hold_set_at) return "already_applied";
  if (row.do_not_publish === true) return "already_held";
  if (row.published_at || row.platform_post_url || /^(published|publishing)$/i.test(String(row.publish_status || ""))) return "sent";
  return row.updated_at ? null : "identity";
}

export async function applyOwnerLongStoryHolds(env, { nowMs = Date.now(), rest = supabaseRest } = {}) {
  if (env?.STUDIO_OWNER_LONG_STORY_HOLD === "false" || nowMs >= OWNER_LONG_STORY_HOLD_EXPIRES
    || !env?.STUDIO_MEDIA || studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) return [];
  // One small indexed read; it returns nothing once all have been held.
  const pending = await rest(env, `platform_outputs?airtable_record_id=in.(${Object.keys(OWNER_LONG_STORIES).join(",")})`
    + "&publish_hold_set_at=is.null&published_at=is.null&select=airtable_record_id&limit=5");
  if (!Array.isArray(pending)) throw new Error("owner_long_story_hold_read_unavailable");
  const results = [];
  for (const { airtable_record_id: id } of pending) {
    if (!OWNER_LONG_STORIES[id]) continue;
    try {
      const outcome = await withOutputApprovalLock(env.STUDIO_MEDIA, id, async () => {
        const [row] = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&select=${SELECT}&limit=1`) || [];
        const blocked = ownerLongStoryHoldBlock(row);
        if (blocked) return blocked;
        const written = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&updated_at=eq.${enc(row.updated_at)}`
          + "&published_at=is.null&publish_hold_set_at=is.null&select=airtable_record_id,do_not_publish", {
          method: "PATCH", headers: { Prefer: "return=representation" },
          body: { do_not_publish: true, auto_publish_enabled: false, publish_hold_reason: OWNER_LONG_STORIES[id].reason || OWNER_LONG_STORY_HOLD_REASON,
            publish_hold_source: OWNER_LONG_STORIES[id].reason ? "owner_photo_review" : OWNER_LONG_STORY_HOLD_SOURCE, publish_hold_actor: "owner",
            updated_at: new Date(nowMs).toISOString() },
        });
        return written?.length === 1 && written[0].do_not_publish === true ? "held" : "changed_during_write";
      });
      results.push({ id, outcome });
    } catch (error) {
      results.push({ id, outcome: "error", error: String(error?.message || error).slice(0, 160) });
    }
  }
  return results;
}
