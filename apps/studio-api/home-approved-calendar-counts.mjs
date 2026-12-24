import { homeApprovedUnpublished, homeApprovedExceptionKind, homeOutputContribution, homeOverdueDueAt,
  facebookGraphCooldown, facebookStoryRemoteVerificationPending, instagramStoryPublishedUnverified, HOME_PLATFORMS } from "./profile-summary-classification.mjs";
import { isTikTokEmailedManualHandoff } from "./tiktok-emailed-handoff.mjs";

// Calendar uses Scheduled_Post_Date, never dispatch status or provisional approval.
// Each mapped Platform Output is counted once, including Stories, Reels and carousels.
// Due timestamps are preserved so browser counts can cross the deadline without
// treating yesterday's durable Home snapshot as an eternally future schedule.
export function homeApprovedCalendarCounts(outputs, now = Date.now(), { includeExceptionIds = false } = {}) {
  const slots = Object.fromEntries(HOME_PLATFORMS.map((platform) => [platform, []]));
  const awaiting_by_platform = Object.fromEntries(HOME_PLATFORMS.map((platform) => [platform, 0]));
  let missing = 0;
  const exceptionIds = includeExceptionIds ? { approved_past_due: [], approved_missing_date: [] } : null;
  for (const row of outputs || []) {
    if (!HOME_PLATFORMS.includes(row?.platform)) continue;
    // Reuse exactly the production Awaiting Approval classifier: rendered and
    // waiting for a human, never queued for rendering or already approved.
    if (homeOutputContribution(row, now).awaiting_approval) {
      awaiting_by_platform[row.platform] += 1;
      continue;
    }
    if (!homeApprovedUnpublished(row)) continue;
    // Emailed TikTok drafts are tracked in Manual Needed, not calendar Past Due.
    // This is an operational handoff, not a public Published receipt.
    if (isTikTokEmailedManualHandoff(row)) continue;
    const kind = homeApprovedExceptionKind(row, now);
    if (kind === "approved_missing_date") {
      missing += 1;
      if (exceptionIds) exceptionIds.approved_missing_date.push(row.id);
      continue;
    }
    const stamp = Date.parse(String(row.scheduled_post_date || ""));
    if (!Number.isFinite(stamp) || stamp <= 0) continue;
    // Past Due is the overdue receipt clock, not every approved date that has passed.
    if (stamp <= now && !homeOverdueDueAt(row)) continue;
    slots[row.platform].push(stamp);
    if (exceptionIds && stamp <= now) exceptionIds.approved_past_due.push(row.id);
  }
  for (const platform of HOME_PLATFORMS) slots[platform].sort((a, b) => a - b);
  const future_by_platform = Object.fromEntries(HOME_PLATFORMS.map((platform) => [
    platform, slots[platform].filter((stamp) => stamp > now).length,
  ]));
  const future = Object.values(future_by_platform).reduce((sum, count) => sum + count, 0);
  const past_due = Object.values(slots).reduce(
    (sum, dates) => sum + dates.filter((stamp) => stamp <= now).length, 0,
  );
  const awaiting = Object.values(awaiting_by_platform).reduce((sum, amount) => sum + amount, 0);
  const pipeline_by_platform = Object.fromEntries(HOME_PLATFORMS.map((platform) => [
    platform, future_by_platform[platform] + awaiting_by_platform[platform],
  ]));
  return {
    slots, future_by_platform, future, past_due, missing_date: missing,
    awaiting_by_platform, awaiting, pipeline_by_platform,
    pipeline_total: future + awaiting,
    ...(exceptionIds ? { exception_ids: exceptionIds } : {}),
  };
}

/**
 * Approved posts that Past Due and Failed leave out on purpose. Each output is
 * in at most one bucket, and never also in Past Due or Failed:
 * - "unconfirmed": sent before, but no saved proof that it posted.
 * - "held": past its date and parked (hold, manual send, retry error, cooldown).
 */
export function homeParkedKind(row, now = Date.now()) {
  if (!row || row.do_not_publish || row.test_run_id || !HOME_PLATFORMS.includes(row.platform)) return "";
  if (String(row.review_status || "").trim().toLowerCase() !== "approved") return "";
  if (facebookStoryRemoteVerificationPending(row) || instagramStoryPublishedUnverified(row)) return "unconfirmed";
  if (isTikTokEmailedManualHandoff(row)) return ""; // already in Manual action
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due <= 0 || due > now) return "";
  if (facebookGraphCooldown(row)) return "held";
  if (!homeApprovedUnpublished(row) || homeOutputContribution(row, now).awaiting_approval) return "";
  return homeOverdueDueAt(row) ? "" : "held";
}

/** Plain reason for the drill-down row. Display only, never authorization. */
export function homeParkedReason(row, kind = homeParkedKind(row)) {
  if (!kind) return "";
  if (kind === "unconfirmed") return "Sent before, but there is no saved proof that it posted.";
  const reason = [row.publish_hold_reason, row.publish_error_message, row.ig_carousel_error_message]
    .map((value) => String(value || "").trim()).find(Boolean);
  return (reason || "Automatic publishing is off for this post.").slice(0, 240);
}

export function homeParkedCounts(outputs, now = Date.now()) {
  const counts = { held_past_due: 0, unconfirmed: 0 };
  for (const row of outputs || []) {
    const kind = homeParkedKind(row, now);
    if (kind === "held") counts.held_past_due += 1;
    else if (kind === "unconfirmed") counts.unconfirmed += 1;
  }
  return counts;
}
