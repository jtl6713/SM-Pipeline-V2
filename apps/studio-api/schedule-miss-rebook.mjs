/**
 * Expired "held until" / scheduled-hold notes are not provider attempts.
 * One due row per tick is moved to the next open slot and the hold note is
 * cleared. A webhook failure or any other dispatch note is left unchanged.
 */
import { commitScheduleMiss } from "./ordinary-missing-reservation.mjs";
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { supabaseRest, studioWriteSource, studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";
import { readScheduleReservationLane } from "./schedule-reservation-authority.mjs";

const TYPES = ["Facebook Reel", "Facebook Story", "Instagram Reel", "Instagram Story", "YouTube Short", "Instagram Carousel", "Facebook Photo Set"];

export function expiredHoldQuery(nowMs) {
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const types = TYPES.map(type => encodeURIComponent(type)).join(",");
  return "platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated"
    + "&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null"
    + "&scheduled_post_date=lte." + due
    + "&platform_output_type=in.(" + types + ")"
    + "&or=(error_messages->>Studio_Publish_Dispatch_Note.like." + encodeURIComponent('"held until*"')
    + ",error_messages->>Studio_Publish_Dispatch_Note.like." + encodeURIComponent('"*skipped: scheduled-hold*"') + ")"
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=8";
}

export async function runExpiredHoldRebook(env, {
  now = Date.now,
  rest = (query, options) => supabaseRest(env, query, options),
  read = async id => (await factorySupabaseApprovalRows(env, [id])).get(id),
  lock = (id, fn) => withOutputApprovalLock(env.STUDIO_MEDIA, id, fn),
  reservation = entry => readScheduleReservationLane(env, { content_profile_id: entry.profileId, platform: entry.row.platform }),
  atomic,
  sourceOk = () => studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env),
} = {}) {
  if (!sourceOk() || !env?.STUDIO_MEDIA) return { status: "unavailable", reason: "canonical_source_required", provider_calls: 0 };
  const nowMs = now();
  const list = await rest(expiredHoldQuery(nowMs));
  if (!Array.isArray(list) || list.length > 8) return { status: "unavailable", reason: "inventory_unverified", provider_calls: 0 };
  for (const item of list) {
    const id = item?.airtable_record_id;
    if (!/^rec[A-Za-z0-9]{14}$/.test(String(id || ""))) continue;
    let booked = null;
    try {
      booked = await lock(id, async () => {
        const entry = await read(id);
        if (!entry?.row) return { ok: false, reason: "identity_unverified" };
        const lane = await reservation(entry);
        return commitScheduleMiss(env, entry, lane, { nowMs, rest, atomic, timeZone: entry.profileTimeZone });
      });
    } catch {
      continue;
    }
    if (booked?.ok) return {
      status: "reservation_committed", output_record_id: id, scheduled_for: booked.scheduled_for,
      provider_calls: 0, writes: booked.writes || 0,
    };
  }
  return { status: "no_expired_hold", inspected: list.length, provider_calls: 0 };
}
