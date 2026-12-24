import test from "node:test";
import assert from "node:assert/strict";
import {
  isTikTokEmailedManualHandoff,
  normalizeTikTokDraftStatus,
  TIKTOK_NOT_EMAILED_HANDOFF_AIRTABLE_FORMULA,
} from "./tiktok-emailed-handoff.mjs";

test("email-confirmed delivery is a TikTok manual handoff, not a published receipt",()=>{
 const base={platform:"TikTok",tiktok_draft_status:"Draft Delivered — Manual Action Required"};
 assert.equal(isTikTokEmailedManualHandoff({...base,tiktok_draft_email_sent_at:"2026-10-27T01:00:00Z"}),true);
 assert.equal(isTikTokEmailedManualHandoff({...base,tiktok_draft_email_sent_at:""}),false);
 assert.equal(isTikTokEmailedManualHandoff({...base,tiktok_draft_status:"Processing",tiktok_draft_email_sent_at:"2026-10-27T01:00:00Z"}),false);
 assert.equal(isTikTokEmailedManualHandoff({...base,platform:"Instagram",tiktok_draft_email_sent_at:"2026-10-27T01:00:00Z"}),false);
 assert.equal(isTikTokEmailedManualHandoff({...base,tiktok_draft_status:"Manual Completion Received",tiktok_draft_email_sent_at:"2026-10-27T01:00:00Z"}),true);
});

test("ASCII hyphen and bag-only email still count as an emailed handoff",()=>{
 assert.equal(
  normalizeTikTokDraftStatus("Draft Delivered — Manual Action Required"),
  "Draft Delivered - Manual Action Required",
 );
 assert.equal(isTikTokEmailedManualHandoff({
  platform:"TikTok",
  tiktok_draft_status:"Draft Delivered - Manual Action Required",
  error_messages:{TikTok_Draft_Email_Sent_At:"2026-12-07T10:17:25Z"},
 }), true);
 assert.equal(isTikTokEmailedManualHandoff({
  platform:"TikTok",
  fields:{TikTok_Draft_Status:"Draft Delivered – Manual Action Required"},
  error_messages:{TikTok_Draft_Email_Sent_At:"2026-12-07T10:17:10Z"},
 }), true);
});

test("Windows-1252 mojibake of UTF-8 em dash still counts as an emailed handoff",()=>{
 // Live Miami 7227 / NYC 7590 typed status: E2 80 94 decoded as â € ”
 const mojibake = "Draft Delivered \u00E2\u20AC\u201D Manual Action Required";
 assert.equal(
  normalizeTikTokDraftStatus(mojibake),
  "Draft Delivered - Manual Action Required",
 );
 assert.equal(isTikTokEmailedManualHandoff({
  platform:"TikTok",
  tiktok_draft_status: mojibake,
  error_messages:{TikTok_Draft_Email_Sent_At:"2026-12-07T10:17:25Z"},
 }), true);
});
test("the Airtable Quality Agent exclusion uses the same exact email and delivered state gates",()=>{
 const query=TIKTOK_NOT_EMAILED_HANDOFF_AIRTABLE_FORMULA;
 assert.match(query,/TikTok_Draft_Email_Sent_At/);
 assert.match(query,/Draft Delivered — Manual Action Required/);
 assert.match(query,/Manual Completion Received/);
 assert.match(query,/NOT\(AND\(/);
 assert.doesNotMatch(query,/Manual_Published_URL=BLANK\(\)/);
});

test("a draft delivered to the owner is manual-only, even without a recorded email",async()=>{
 const {tiktokOwnerHandoffSettled}=await import("./tiktok-emailed-handoff.mjs");
 const {homeParkedKind,homeApprovedCalendarCounts}=await import("./home-approved-calendar-counts.mjs");
 const {homeOutputContribution}=await import("./profile-summary-classification.mjs");
 const {pastDueClockAlignPatch,pastDueGuardedCreateLane}=await import("./past-due-guarded-finish.mjs");
 const now=Date.parse("2026-12-24T18:00:00Z");
 // Shape of live #11540: delivered, no email recorded, automation hold.
 const row={id:"recAAAAAAAAAAAAAA",platform:"TikTok",platform_output_type:"TikTok Video",review_status:"Approved",
  output_status:"Approved for Publishing",publish_status:"Ready to Publish",auto_publish_enabled:false,do_not_publish:false,
  scheduled_post_date:"2026-12-18T09:31:00Z",publish_hold_reason:"TikTok draft delivered",
  tiktok_draft_status:"Draft Delivered — Manual Action Required",tiktok_draft_publish_id:"v_inbox_url~v2.1",tiktok_draft_delivered_at:"2026-12-18T12:16:53Z"};
 for(const r of [row,{...row,publish_status:"Manual Publish Required",publish_hold_reason:null,auto_publish_enabled:true}]){
  assert.equal(isTikTokEmailedManualHandoff(r),true);
  assert.equal(tiktokOwnerHandoffSettled(r),true);
  const c=homeOutputContribution(r,now);
  assert.deepEqual([c.manual_action_required,c.overdue_unpublished,c.failed_outputs,c.approved_missing_date],[1,0,0,0]);
  assert.equal(homeParkedKind(r,now),"");
  assert.equal(homeApprovedCalendarCounts([r],now).past_due,0);
  assert.equal(pastDueClockAlignPatch({...r,publish_hold_reason:null,auto_publish_enabled:true},now),null);
  assert.equal(pastDueGuardedCreateLane({...r,publish_hold_reason:null,auto_publish_enabled:true,error_messages:{TikTok_Draft_Publish_ID:"v_inbox_url~v2.1"}},now),null);
 }
 // Not delivered yet: still ordinary work.
 for(const patch of [{tiktok_draft_delivered_at:null},{tiktok_draft_publish_id:""},{tiktok_draft_status:"Processing"},{platform:"Instagram"}])
  assert.equal(isTikTokEmailedManualHandoff({...row,...patch}),false,JSON.stringify(patch));
 // Delivered but not yet parked: one status write may still move it to Manual action.
 assert.equal(tiktokOwnerHandoffSettled({...row,publish_hold_reason:null}),false);
});
