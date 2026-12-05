import {test} from "node:test";
import assert from "node:assert/strict";
import {classifyTikTokMilestone,readTikTokMilestoneHealth} from "./scheduled-tiktok-health.mjs";
const now=Date.parse("2026-12-01T04:00:00Z");
const row={platform:"TikTok",platform_output_type:"TikTok Video",review_status:"Approved",output_status:"Approved for Publishing",scheduled_post_date:"2026-12-01T03:15:00Z",auto_publish_enabled:true,do_not_publish:false,output_number:11189};
const delivered={TikTok_Draft_Publish_ID:"v_example",TikTok_Draft_Delivered_At:"2026-12-01T03:35:35Z"};
const emailed={...delivered,TikTok_Draft_Email_Sent_At:"2026-12-01T03:35:47Z"};
test("TikTok manual publication is not an overdue delivery",()=>{
 for(const type of ["TikTok Video","TikTok Slideshow"]){
  assert.equal(classifyTikTokMilestone({...row,platform_output_type:type,error_messages:emailed},now),"manual_publication_pending");
 }
});
test("separate missing draft, provider continuation, notification and inconsistent receipts",()=>{
 assert.equal(classifyTikTokMilestone(row,now),"overdue_draft_undelivered");
 assert.equal(classifyTikTokMilestone({...row,error_messages:{TikTok_Draft_Publish_ID:"v_example"}},now),"provider_continuation_pending");
 assert.equal(classifyTikTokMilestone({...row,error_messages:delivered},now),"draft_delivered_email_pending");
 assert.equal(classifyTikTokMilestone({...row,error_messages:{TikTok_Draft_Email_Sent_At:emailed.TikTok_Draft_Email_Sent_At}},now),"receipt_inconsistent");
 assert.equal(classifyTikTokMilestone({...row,error_messages:{...delivered,TikTok_Draft_Email_Sent_At:"2026-12-01T03:34:00Z"}},now),"draft_delivered_email_pending");
});
test("exclude future, held, disabled, genuinely published and test records from missed-draft bucket",()=>{
 for(const change of [{scheduled_post_date:"2026-12-02T03:15:00Z"},{published_at:"2026-12-01T03:15:00Z"},{platform_post_url:"https://example.invalid/public"},{test_run_id:"test"}]){
  assert.equal(classifyTikTokMilestone({...row,...change},now),"out_of_scope");
 }
 for(const change of [{auto_publish_enabled:null},{do_not_publish:true},{publish_hold_reason:"owner hold"}]){
  assert.equal(classifyTikTokMilestone({...row,...change},now),"held_or_not_enabled");
 }
 assert.equal(classifyTikTokMilestone({...row,publish_status:"Published"},now),"published_status_unverified");
});
test("read-only bounded report includes both formats and never counts delivered+emailed as attention",async()=>{
 const report=await readTikTokMilestoneHealth(async q=>{
  assert.ok(q.startsWith("platform_outputs?")); assert.ok(q.includes("limit=101"));assert.ok(q.includes("TikTok%20Slideshow"));
  return [{...row,error_messages:emailed},{...row,output_number:7830,platform_output_type:"TikTok Slideshow"}];
 },now);
 assert.deepEqual(report.counts,{manual_publication_pending:1,overdue_draft_undelivered:1});
 assert.deepEqual(report.attention,[{output:7830,type:"TikTok Slideshow",kind:"overdue_draft_undelivered"}]);
 assert.equal(report.public_post_authority,false);
 assert.equal((await readTikTokMilestoneHealth(async()=>Array(101).fill(row),now)).status,"bounded_partial");
 assert.equal((await readTikTokMilestoneHealth(async()=>null,now)).status,"unavailable");
});

test("actionable scan independently exposes missing email after 100 completed manual handoffs",async()=>{
 const old=Array.from({length:101},(_,i)=>({...row,output_number:i+1,error_messages:emailed}));
 const missing={...row,output_number:7830,platform_output_type:"TikTok Slideshow",error_messages:delivered};
 const report=await readTikTokMilestoneHealth(async q=>q.includes("auto_publish_enabled=eq.true")?[missing]:old,now);
 assert.equal(report.status,"bounded_partial");
 assert.equal(report.counts.manual_publication_pending,100);
 assert.equal(report.actionable.status,"complete");
 assert.deepEqual(report.actionable.counts,{draft_delivered_email_pending:1});
 assert.deepEqual(report.attention,[{output:7830,type:"TikTok Slideshow",kind:"draft_delivered_email_pending"}]);
 assert.equal(report.public_post_authority,false);
});
test("failed independent scan is explicit, never a successful zero",async()=>{
 const report=await readTikTokMilestoneHealth(async q=>q.includes("auto_publish_enabled=eq.true")?null:[{...row,error_messages:emailed}],now);
 assert.equal(report.status,"actionable_unavailable");
 assert.equal(report.actionable.status,"unavailable");
 assert.equal(report.actionable.observed,null);
});
