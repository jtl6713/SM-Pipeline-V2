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
