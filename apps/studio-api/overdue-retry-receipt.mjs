/**
 * Prevent overdue rescue skip receipts from silently lifting explicit retry
 * restrictions or shortening an existing platform backoff.
 *
 * Only the governed publisher or a deliberate recovery decision may change
 * Publish_Retry_Eligible. Receipt stamping is diagnostic, never authorization.
 */
export function overdueSkipReceiptFields({ note, retryEligible, retryAt, errorStage, nowMs = Date.now() } = {}) {
  const message = String(note || "");
  // A native FBS3/FBS4 stage is an actionable recovery/poll selector, not a generic skip.
  // Preserve its original error and retry clock; the dispatch note records the skip.
  const stage = String(errorStage || "").trim();
  // Graph GET throttle while polling an EXISTING IG Story container is a timed
  // cooldown, not a terminal RESCUE_SKIP. Stamping RESCUE_SKIP hid rows from Home
  // and stranded light-cron reconcile after the reply fingerprint was overwritten.
  if (/graph_container_rate_limited/i.test(message)) {
    return {};
  }
  // Live Meta container still processing must stay pollable. RESCUE_SKIP hid
  // Chicago/LA Reels (11419/11458/11476) with Platform_Media_ID present.
  if (/container_in_progress/i.test(message)) {
    return {};
  }
  // An unfinished Story upload is restarted by the past-due pass. A new 30-minute
  // retry clock on every visit would keep pushing that restart away.
  if (/story_upload_unfinished/i.test(message)) {
    return {};
  }
  if (!/skipped:/i.test(message) || /RATE_LIMIT|FACEBOOK_STORY_RATE_LIMIT_368/i.test(stage)
      || /^FBS[34](?:_|$)/i.test(stage)) {
    return {};
  }
  const fields = {
    Publish_Error_Stage: "RESCUE_SKIP",
    Publish_Error_Message: message.slice(0, 900),
  };
  // No override of any negative retry authority.
  if (retryEligible === false || retryEligible === "false" || retryEligible === 0) return fields;
  const priorMs = Date.parse(String(retryAt || ""));
  const nextMs = Number(nowMs) + 30 * 60 * 1000;
  if (!Number.isFinite(priorMs) || priorMs < nextMs) {
    fields.Publish_Next_Retry_At = new Date(nextMs).toISOString();
  }
  return fields;
}

/**
 * A dispatch receipt and a provider attempt are not equivalent. A skipped
 * candidate can be recorded diagnostically without burning the eight-attempt
 * publisher budget or moving the last-attempt cooldown clock.
 *
 * Count ambiguous exceptions conservatively; this helper only excludes a
 * concrete, explicit skipped/held receipt.
 */
export function publishDispatchAttemptStampFields({ note, priorCount = 0, nowIso = new Date().toISOString() } = {}) {
  const message = String(note || "").trim();
  // Only proven *pre-dispatch* refusals are safe to exempt. Unknown skipped
  // outcomes might have reached a remote provider and must retain the budget.
  const skippedReason = /(?:^|\s)skipped:\s*([a-z0-9_-]+)/i.exec(message)?.[1]?.toLowerCase() || "";
  const noProviderCall = ["scheduled-hold", "no-dispatch", "missing-ai-caption",
    // Local clock/claim recheck at the top of studioDispatchOutageFreshVideo. It
    // refuses before any provider call, e.g. when a five-minute tick rolls over.
    "fresh_video_capability_unverified"].includes(skippedReason);
  const held = /^(?:(?:overdue-rescue|reconcile):\s*)*held until\b/i.test(message);
  if (noProviderCall || held) return {};
  return {
    Studio_Publish_Dispatch_At: nowIso,
    Studio_Publish_Dispatch_Count: Math.max(0, Number(priorCount) || 0) + 1,
  };
}
