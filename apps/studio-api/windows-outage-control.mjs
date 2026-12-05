// Issue #3159: temporary, source-controlled emergency admission fence.
// Changing the recovery watermark requires the normal protected Worker release.
// Never infer permission to resume from an ISP or a healthy Worker alone.
export const WINDOWS_OUTAGE_STARTED_AT = "2026-11-26T09:00:00.000Z";
// Operational recovery watermark: protected Worker/Runner/session/Factory
// readback passed and the canonical database had zero lock waiters at this
// instant. Historical provider ambiguity is NOT resolved by this watermark.
// Keep the guarded scheduler, exact receipts and missed-slot fencing after
// the emergency pause ends. Never re-enable the broad legacy cron publisher.
export const WINDOWS_OUTAGE_RESUMED_AT = "2026-11-29T05:58:23.557Z";
export const WINDOWS_OUTAGE_GUARDED_SCHEDULER = true;
export function windowsOutageGuardedScheduler(nowMs = Date.now(), resumedAt = WINDOWS_OUTAGE_RESUMED_AT, guarded = WINDOWS_OUTAGE_GUARDED_SCHEDULER) {
  return windowsOutageState(nowMs, resumedAt).active || guarded === true;
}
// Admission cutover applies only to NEW provider operations, never to
// verification of exact previously saved remote identities.
export function windowsOutageFreshCutoff(originalCutoff, resumedAt = WINDOWS_OUTAGE_RESUMED_AT) {
  const resume = typeof resumedAt === "string" ? Date.parse(resumedAt) : NaN;
  return Number.isFinite(resume) && resume >= Date.parse(WINDOWS_OUTAGE_STARTED_AT)
    ? Math.max(originalCutoff, resume) : originalCutoff;
}
// Stage 1: restore bounded nonpublishing work independently of the publication fence.
export const WINDOWS_OUTAGE_PRODUCTION_ENABLED = true;
// Stage 4: restore original scheduler inventory, but only explicit bounded
// maintenance lanes execute while the publication outage fence is active.
export const WINDOWS_OUTAGE_MAINTENANCE_ENABLED = true;
const originalCrons = Object.freeze(["* * * * *", "*/5 * * * *", "0 6 * * *"]);
const retiredRequests = new Set(["rec2yYRS9aVFeK1r3","recCvbE76r6zKUV1l","recp4apT5iDDfphbh","recvvIEptTyAi39IF","recWz4cmYNpDuxbsy","recrGxlPy9WgeIGGu"]);
// Exact incident retirement: the owner discontinued this creative recovery.
// This is independent of the scheduling watermark and also protects explicit resumes.
export const windowsOutageRetiredRequest = id => retiredRequests.has(id);

export function windowsOutageMaintenancePlan(cron, scheduledMs, enabled = WINDOWS_OUTAGE_MAINTENANCE_ENABLED) {
  if (enabled !== true || !Number.isFinite(scheduledMs) || scheduledMs < Date.parse(WINDOWS_OUTAGE_STARTED_AT)) return null;
  const date = new Date(scheduledMs);
  const minute = date.getUTCMinutes();
  if (cron === "0 6 * * *") return date.getUTCHours() === 6 && minute === 0 ? "daily" : null;
  if (cron !== "*/5 * * * *" || minute % 5 !== 0) return null;
  if (minute === 0) return "hourly";
  return minute % 10 === 0 ? "assets" : "receipts";
}

export function windowsOutageProductionPaused(nowMs = Date.now(), resumedAt = WINDOWS_OUTAGE_RESUMED_AT, enabled = WINDOWS_OUTAGE_PRODUCTION_ENABLED) {
  return windowsOutageState(nowMs, resumedAt).active && enabled !== true;
}

export function windowsOutageCronInventoryAllowed(crons, nowMs = Date.now(), resumedAt = WINDOWS_OUTAGE_RESUMED_AT, enabled = WINDOWS_OUTAGE_PRODUCTION_ENABLED, maintenance = WINDOWS_OUTAGE_MAINTENANCE_ENABLED) {
  if (!Array.isArray(crons)) return false;
  if (!windowsOutageState(nowMs, resumedAt).active) return true;
  return crons.length === 0 || (enabled === true && (crons.length === 1 && crons[0] === "* * * * *" ||
    maintenance === true && crons.length === originalCrons.length && new Set(crons).size === originalCrons.length && originalCrons.every(c => crons.includes(c))));
}

export function windowsOutageState(nowMs = Date.now(), resumedAt = WINDOWS_OUTAGE_RESUMED_AT) {
  const start = Date.parse(WINDOWS_OUTAGE_STARTED_AT);
  const resume = typeof resumedAt === "string" ? Date.parse(resumedAt) : NaN;
  const active = !Number.isFinite(nowMs) || !Number.isFinite(resume) ||
    resume < start || resume > nowMs;
  return { active, started_at: WINDOWS_OUTAGE_STARTED_AT,
    resumed_at: active ? null : new Date(resume).toISOString() };
}

// A missed reservation is not an authorization to catch up immediately.
// Preserve it for governed MAE rebooking; never touch provider receipts.
export function windowsOutagePublishBlock(dueMs, nowMs = Date.now(), resumedAt = WINDOWS_OUTAGE_RESUMED_AT) {
  const state = windowsOutageState(nowMs, resumedAt);
  if (state.active) return "windows_outage_paused";
  if (!Number.isFinite(dueMs)) return "schedule_required";
  if (dueMs <= Date.parse(state.resumed_at)) return "outage_overdue_requires_mae_reschedule";
  return null;
}


// Confirmed provider draft delivery is not a public post. Allow the TTD3
// notification only for the exact canonical draft, with no upload permission.
export function guardedTiktokEmailEligible(entry, nowMs = Date.now()) {
  const row = entry?.row, record = entry?.record, f = record?.fields || {};
  if (!row || !record || row.airtable_record_id !== record.id ||
      row.platform !== "TikTok" || f.Platform !== "TikTok" ||
      !["TikTok Video", "TikTok Slideshow"].includes(row.platform_output_type) ||
      row.platform_output_type !== f.Platform_Output_Type ||
      !/^rec[A-Za-z0-9]{14}$/.test(String(entry.profileId || "")) ||
      !Array.isArray(f.Content_Profile) || f.Content_Profile.length !== 1 ||
      f.Content_Profile[0] !== entry.profileId || row.test_run_id ||
      row.do_not_publish !== false || f.Do_Not_Publish !== false ||
      row.publish_hold_reason || f.Publish_Hold_Reason ||
      f.SM_2618_Creative_QA_Hold?.publishing_permitted === false ||
      f.Studio_Render_Review_Hold_ID || row.published_at || row.platform_post_url ||
      row.output_status !== "Approved for Publishing" || row.review_status !== "Approved" ||
      f.Manual_Completion_Status !== "Required" ||
      !String(f.TikTok_Draft_Publish_ID || "").trim() ||
      f.TikTok_Draft_Email_Sent_At || f.Operational_Email_Sent_At) return false;
  const status = String(row.tiktok_draft_status || f.TikTok_Draft_Status || "");
  if (!["Draft Delivered — Manual Action Required", "Manual Completion Received"].includes(status) &&
      !(status === "Retry Pending" && /TTD3/i.test(String(f.Publish_Error_Stage || "")))) return false;
  const delivered = Date.parse(String(f.TikTok_Draft_Delivered_At || ""));
  const retry = Date.parse(String(row.publish_next_retry_at || f.Publish_Next_Retry_At || ""));
  return Number.isFinite(nowMs) && Number.isFinite(delivered) && delivered <= nowMs &&
    (!Number.isFinite(retry) || retry <= nowMs);
}
