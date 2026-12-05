// Owner-authorized #3466: bounded one-time early inbox delivery; all media,
// exact committed reservation and immutable first-send claims still apply.
// The clock exception automatically expires at midnight Chicago time.
const CATCHUP_START=Date.parse("2026-11-30T16:00:00Z");
const CATCHUP_END=Date.parse("2026-12-01T06:00:00Z");
const catchupScope=new Map([
 ["recd1eWOYqgcw16Xi",[5656,"recgtK8Z7eNADNtVy","2027-01-07T16:30:00Z"]],
 ["recj68KLCbQR8fYlF",[6089,"recF7UAn0LkMZZrWZ","2027-01-15T00:30:00Z"]],
 ["recSBiHi3AQrDo1Ni",[6215,"recT2rbKX3MF7cVFU","2027-01-12T17:30:00Z"]],
 ["recKv9Rvbmka8uOYH",[6281,"recF7UAn0LkMZZrWZ","2027-01-14T19:30:00Z"]],
 ["recfdkm8vv4Hqt58j",[6682,"recpNlNn6U6eq0M9r","2027-01-06T10:30:00Z"]]
]);
export function historicalTikTokCatchupIds(nowMs){
 return Number.isFinite(nowMs)&&nowMs>=CATCHUP_START&&nowMs<CATCHUP_END?[...catchupScope.keys()]:[];
}
export function historicalTikTokCatchupScope(record,nowMs){
 const f=record?.fields||{},scope=catchupScope.get(record?.id);
 if(!scope||!historicalTikTokCatchupIds(nowMs).includes(record.id))return false;
 const [number,profile,slot]=scope,p=f.Studio_3096_Historical_Qualification,r=f.Studio_3096_Historical_MAE_Receipt,due=Date.parse(slot);
 return Number(f.Output_ID)===number&&f.Platform==="TikTok"&&f.Platform_Output_Type==="TikTok Video"&&
  Array.isArray(f.Content_Profile)&&f.Content_Profile.length===1&&f.Content_Profile[0]===profile&&
  f.Review_Status==="Approved"&&f.Output_Status==="Approved for Publishing"&&
  f.Auto_Publish_Enabled===true&&f.Do_Not_Publish===false&&!f.Publish_Hold_Reason&&!f.Published_At&&!f.Platform_Post_URL&&!f.Test_Run_ID&&
  !f.TikTok_Draft_Delivered_At&&!f.TikTok_Draft_Email_Sent_At&&
  p?.version==="3096-historical-qualification-v1"&&p.scope_source==="rolling_canonical_overdue"&&
  p.workflow_run==="46456972397"&&p.source_commit==="6210e046b036d96887ef5e7c23003ec6e2c58a44"&&
  p.output_record_id===record.id&&p.profile_record_id===profile&&
  Date.parse(p.original_scheduled_at)<Date.parse(p.checked_at)&&Date.parse(p.checked_at)<=nowMs&&
  p.technical?.full_decode===true&&p.technical?.geometry_duration_audio===true&&p.technical?.source_ownership===true&&
  r?.version==="3096-historical-mae-v1"&&r.state==="committed"&&r.output_record_id===record.id&&
  r.profile_record_id===profile&&r.platform==="TikTok"&&r.output_type==="TikTok Video"&&
  r.qualification_run===p.workflow_run&&r.qualification_commit===p.source_commit&&
  r.reservation_id===record.id+"::"+r.owner_operation_id&&Number.isSafeInteger(r.fencing_generation)&&r.fencing_generation>0&&
  Date.parse(r.scheduled_for)===due&&Date.parse(f.Scheduled_Post_Date)===due&&Date.parse(f.Studio_Scheduled_At)===due;
}

/** TikTok inbox drafts land ~15 minutes before Scheduled_Post_Date so Joseph can post immediately. */
export const STUDIO_TIKTOK_INBOX_LEAD_MS = 15 * 60 * 1000;

export const STUDIO_TIKTOK_INBOX_LEAD_MINUTES = 15;

/** Airtable: scheduled time is blank or within the inbox lead window. */
export const STUDIO_TIKTOK_INBOX_DUE_FORMULA = `OR({Scheduled_Post_Date}=BLANK(),IS_BEFORE({Scheduled_Post_Date},DATEADD(NOW(),${STUDIO_TIKTOK_INBOX_LEAD_MINUTES},'minutes')))`;

/** Airtable: non-TikTok at/after schedule, or TikTok inside the inbox lead window. */
export const STUDIO_PUBLISH_RECONCILE_SCHEDULE_FORMULA = `OR({Scheduled_Post_Date}=BLANK(),IS_BEFORE({Scheduled_Post_Date},NOW()),AND({Platform}="TikTok",IS_BEFORE({Scheduled_Post_Date},DATEADD(NOW(),${STUDIO_TIKTOK_INBOX_LEAD_MINUTES},'minutes'))))`;

export function studioPublishScheduledMs(record, scheduledPostDate = null) {
  const raw = scheduledPostDate != null
    ? String(scheduledPostDate || "").trim()
    : String(record?.fields?.Scheduled_Post_Date ?? record?.Scheduled_Post_Date ?? "").trim();
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? null : ms;
}

export function studioTikTokInboxIsDue(record, nowMs = Date.now(), leadMs = STUDIO_TIKTOK_INBOX_LEAD_MS, {allowCatchup=false} = {}) {
  const ms = studioPublishScheduledMs(record);
  if (ms == null) return true;
  return ms <= nowMs + leadMs || (allowCatchup===true&&historicalTikTokCatchupScope(record,nowMs));
}

export function studioTikTokArmedDraftStatus(record, scheduledPostDate = null, nowMs = Date.now(), leadMs = STUDIO_TIKTOK_INBOX_LEAD_MS) {
  return studioTikTokInboxIsDue({ ...record, fields: { ...(record?.fields || {}), Scheduled_Post_Date: scheduledPostDate ?? record?.fields?.Scheduled_Post_Date ?? record?.Scheduled_Post_Date } }, nowMs, leadMs)
    ? "Ready for Assets"
    : "Waiting for Schedule";
}
