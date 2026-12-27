/**
 * One-time owner retry of three LA TikTok drafts (#4874).
 *
 * On Dec 23 2026 TikTok refused each with spam_risk_too_many_pending_share, while
 * earlier drafts were still unposted. That is an explicit refusal: no draft was
 * created. Two then used all five tries; the third kept an overdue retry that
 * never ran. The owner asked on Dec 25 for them to be retried.
 *
 * This only rearms the ordinary TikTok retry, at staggered times. It never calls
 * TikTok, changes a date or approval, or adds a hold, pause or limit.
 *
 * Temporary: remove this file and its worker.js call once all three are delivered.
 */
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const TIKTOK_RETRY_EXPIRES = Date.parse("2027-01-03T05:00:00Z");
export const TIKTOK_RETRY_RECEIPT = "Studio_Owner_TikTok_Retry_20261225";
/** Leaves three of the ordinary five tries. */
export const TIKTOK_RETRY_ATTEMPTS = 2;
/** `tries` and `last` are the exact saved state reviewed on Dec 25. */
export const TIKTOK_RETRY_PLAN = Object.freeze({
  recaZ20ubPgHP9hvs: Object.freeze({ number: 7185, tries: 4, last: "2026-12-23T15:33:03Z", at: "2026-12-27T13:30:00.000Z" }),
  recli2x2gt3QBkbB3: Object.freeze({ number: 12874, tries: 5, last: "2026-12-23T14:34:55Z", at: "2026-12-27T16:30:00.000Z" }),
  recWydmysCFoP1Cps: Object.freeze({ number: 13659, tries: 5, last: "2026-12-23T08:05:54Z", at: "2026-12-27T22:00:00.000Z" }),
});

const SELECT = "airtable_record_id,output_number,platform,platform_output_type,output_status,review_status,publish_status,"
  + "tiktok_draft_status,publish_method,auto_publish_enabled,do_not_publish,test_run_id,publish_hold_reason,published_at,"
  + "platform_post_url,updated_at,error_messages";
const enc = encodeURIComponent;
const text = (value) => (value == null ? "" : String(value).trim());
const SENT = ["TikTok_Draft_Publish_ID", "TikTok_Draft_Delivered_At", "TikTok_Draft_Email_Sent_At",
  "Operational_Email_Sent_At", "Platform_Post_ID", "Publish_Locked_By", "Publish_Locked_At", "Replace_Transaction_ID"];

/** Null only while the row is exactly the refused, unsent draft that was reviewed. */
export function tiktokRetryBlock(row) {
  const plan = TIKTOK_RETRY_PLAN[row?.airtable_record_id];
  const bag = row?.error_messages;
  if (!plan || row.output_number !== plan.number || row.platform !== "TikTok" || row.test_run_id || !row.updated_at
    || !bag || typeof bag !== "object" || Array.isArray(bag)) return "identity";
  if (bag[TIKTOK_RETRY_RECEIPT]) return "already_rearmed";
  if (row.published_at || row.platform_post_url || SENT.some((name) => text(bag[name]))) return "sent_or_in_progress";
  if (row.output_status !== "Approved for Publishing" || row.review_status !== "Approved" || row.publish_method !== "Automated"
    || row.auto_publish_enabled !== true || row.do_not_publish !== false || row.publish_hold_reason) return "not_approved";
  if (row.publish_status !== "Failed" || row.tiktok_draft_status !== "Retry Pending"
    || bag.Publish_Error_Stage !== "TTD_CAPACITY" || Number(bag.Publish_Attempt_Count) !== plan.tries
    || Date.parse(text(bag.Last_Publish_Attempt_At)) !== Date.parse(plan.last)
    || !text(typeof bag.TikTok_Draft_Response_JSON === "object" ? JSON.stringify(bag.TikTok_Draft_Response_JSON)
      : bag.TikTok_Draft_Response_JSON).includes("spam_risk_too_many_pending_share")) return "state_changed";
  return null;
}

/** The exact row change for one retry. */
export function tiktokRetryPatch(row, nowMs = Date.now()) {
  const plan = TIKTOK_RETRY_PLAN[row.airtable_record_id];
  const at = new Date(Math.max(Date.parse(plan.at), nowMs)).toISOString();
  return {
    publish_next_retry_at: at,
    publish_retry_eligible: true,
    updated_at: new Date(nowMs).toISOString(),
    error_messages: {
      ...row.error_messages,
      Publish_Attempt_Count: TIKTOK_RETRY_ATTEMPTS,
      [TIKTOK_RETRY_RECEIPT]: {
        version: "owner-tiktok-retry-v1", owner_directive: "owner_directed_tiktok_retry_20261225",
        output_record_id: row.airtable_record_id, output_number: plan.number, previous_attempts: plan.tries,
        retry_at: at, rearmed_at: new Date(nowMs).toISOString(),
      },
    },
  };
}

export async function applyOwnerTikTokRetry(env, { nowMs = Date.now(), rest = supabaseRest, lock = withOutputApprovalLock } = {}) {
  if (env?.STUDIO_OWNER_TIKTOK_RETRY === "false" || nowMs >= TIKTOK_RETRY_EXPIRES || !env?.STUDIO_MEDIA
    || studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) return [];
  // One exact-key, ID-only read; empty once all three are rearmed. The full
  // error bag is required only under the per-output lease, where it is preserved
  // in the receipt CAS. Every 5 minutes until Jan 3 or kill switch; max 3 IDs,
  // 3 detail reads, 3 claim reads, 3 ID-only CAS responses (10 calls total).
  // Shared supabaseRest provides 20s per-call timeout, egress telemetry and circuit.
  const pending = await rest(env, `platform_outputs?airtable_record_id=in.(${Object.keys(TIKTOK_RETRY_PLAN).join(",")})`
    + `&tiktok_draft_status=eq.Retry%20Pending&error_messages->${TIKTOK_RETRY_RECEIPT}=is.null&select=airtable_record_id&limit=3`);
  if (!Array.isArray(pending)) throw new Error("tiktok_retry_read_unavailable");
  const results = [];
  for (const { airtable_record_id: id } of pending) {
    if (!TIKTOK_RETRY_PLAN[id]) continue;
    const number = TIKTOK_RETRY_PLAN[id].number;
    try {
      const outcome = await lock(env.STUDIO_MEDIA, id, async () => {
        const [row] = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&select=${SELECT}&limit=1`) || [];
        const blocked = tiktokRetryBlock(row);
        if (blocked) return blocked;
        const claims = await rest(env, `tiktok_handoff_claims?output_record_id=eq.${id}&select=output_record_id&limit=1`);
        if (!Array.isArray(claims)) throw new Error("tiktok_retry_claims_unverified");
        if (claims.length) return "sent_or_in_progress";
        const saved = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&updated_at=eq.${enc(row.updated_at)}`
          + "&tiktok_draft_status=eq.Retry%20Pending&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null"
          + "&select=airtable_record_id", { method: "PATCH", headers: { Prefer: "return=representation" }, body: tiktokRetryPatch(row, nowMs) });
        return Array.isArray(saved) && saved.length === 1 ? "rearmed" : "changed_during_write";
      });
      results.push({ id, number, outcome });
    } catch (error) {
      results.push({ id, number, outcome: "error", error: String(error?.message || error).slice(0, 160) });
    }
  }
  return results;
}
