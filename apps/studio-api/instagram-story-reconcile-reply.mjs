/**
 * Light-cron Instagram Story continuation must keep polling an EXISTING
 * Publishing container after Meta Graph GET throttling.
 *
 * AP1-IGS-POLL used to overwrite IG_Story_Response_JSON with only
 * "AP1-IGS-POLL Graph GET rate-limited…" text. Reconcile then required
 * "container created and queued|container still processing" and forever
 * skipped those rows (identity_or_prior_publish_uncertain) — Home Past Due
 * stories with a live container never resumed after cooldown.
 *
 * Rate-limit replies are continueable when the container identity is still
 * Publishing; media_publish / Published Story receipts stay fail-closed.
 */
export const INSTAGRAM_STORY_CONTINUE_REPLY_RE =
  /container created and queued|container still processing|AP1-IGS-POLL Graph GET rate-limited|Graph GET rate-limited/i;

export const INSTAGRAM_STORY_DENY_REPLY_RE =
  /media_publish failed|publish response|Published Story ID/i;

/** True when reply text alone authorizes another poll of the saved container. */
export function instagramStoryReplyAllowsContinuation(reply) {
  const text = String(reply || "");
  if (!text.trim()) return false;
  if (INSTAGRAM_STORY_DENY_REPLY_RE.test(text)) return false;
  return INSTAGRAM_STORY_CONTINUE_REPLY_RE.test(text);
}

/**
 * Transient Graph GET throttle / RESCUE_SKIP of that class must not block
 * continuation once the 6-minute Last_Attempt fence has elapsed.
 */
export function instagramStoryRateLimitScratch(stage, message, note) {
  const blob = [stage, message, note].map((v) => String(v || "")).join(" ");
  return /AP1_IGS_POLL_RATE_LIMIT|graph_container_rate_limited/i.test(blob);
}
