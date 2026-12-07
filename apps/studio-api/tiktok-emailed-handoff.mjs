/**
 * A successful TikTok inbox-draft email handoff is an operationally fulfilled
 * dispatch obligation, NOT proof of a public TikTok post.
 *
 * The customer tracks publication in the separate Manual Needed view.
 * Suppress only Past Due / missing-schedule classifications once both the
 * draft-delivered state and durable email-sent timestamp exist. Never set
 * Published, infer a confirmation URL, or bypass failures/holds.
 */
const read=(row,normalized,airtable)=>row?.[normalized] ?? row?.[airtable]
  ?? row?.fields?.[airtable] ?? row?.fields?.[normalized] ?? null;
const bag=(row)=> {
  const value=row?.error_messages ?? row?.fields?.error_messages;
  return value && typeof value==="object" && !Array.isArray(value) ? value : null;
};
/** Em/en/figure dashes and ASCII hyphens are the same handoff label. */
export function normalizeTikTokDraftStatus(status) {
  return String(status || "")
    .trim()
    // UTF-8 em/en dash bytes misdecoded as Windows-1252 (â€” / â€“) — live 7227/7590.
    .replace(/\u00E2\u20AC[\u201C\u201D\u2122]/g, "-")
    .replace(/[\u2010-\u2015\u2212]/g, "-");
}
export const TIKTOK_EMAILED_DRAFT_STATUSES=Object.freeze([
  "Draft Delivered — Manual Action Required",
  "Manual Completion Received",
]);
const TIKTOK_EMAILED_DRAFT_STATUS_KEYS=Object.freeze(
  TIKTOK_EMAILED_DRAFT_STATUSES.map((status) => normalizeTikTokDraftStatus(status)),
);
export function isTikTokEmailedManualHandoff(row) {
  const platform=String(read(row,"platform","Platform")||"").trim();
  const status=normalizeTikTokDraftStatus(
    read(row,"tiktok_draft_status","TikTok_Draft_Status")
      ?? bag(row)?.TikTok_Draft_Status
      ?? "",
  );
  const emailSent=String(
    read(row,"tiktok_draft_email_sent_at","TikTok_Draft_Email_Sent_At")
      ?? bag(row)?.TikTok_Draft_Email_Sent_At
      ?? "",
  ).trim();
  return platform==="TikTok" && Boolean(emailSent) && TIKTOK_EMAILED_DRAFT_STATUS_KEYS.includes(status);
}
export const TIKTOK_NOT_EMAILED_HANDOFF_AIRTABLE_FORMULA =
  'NOT(AND({Platform}="TikTok",{TikTok_Draft_Email_Sent_At}!=BLANK(),'
  + 'OR({TikTok_Draft_Status}="Draft Delivered — Manual Action Required",'
  + '{TikTok_Draft_Status}="Manual Completion Received")))';
