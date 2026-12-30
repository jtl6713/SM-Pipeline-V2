import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { homeApprovedCalendarCounts } from "./home-approved-calendar-counts.mjs";
import { homeOutputContribution } from "./profile-summary-classification.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const worker = fs.readFileSync(path.join(root, "apps/studio-api/worker-functions-04.mjs"), "utf8");
const ui = fs.readFileSync(path.join(root, "apps/studio-web/assets/all-profiles-overview-1007.js"), "utf8");
const index = fs.readFileSync(path.join(root, "apps/studio-web/index.html"), "utf8");
const at = Date.parse("2026-10-20T12:00:00Z");
const stampFuture = "2026-10-20T12:01:00Z";
const stampPast = "2026-10-20T11:59:00Z";
const approved = (platform, date, type="Reel") => ({
  id: "rec12345678901234", platform, platform_output_type:type,
  review_status:"Approved", studio_state:"Scheduled",
  output_status:"Approved for Publishing", publish_status:"Ready to Publish",
  scheduled_post_date:date,
});

test("calendar breakdown counts individual approved future outputs, including two formats on same platform", () => {
  const rows = [
    approved("Instagram", stampFuture, "Reel"),
    approved("Instagram", stampFuture, "Story"),
    approved("YouTube", stampFuture, "Short"),
    approved("TikTok", stampPast, "Draft"),
    approved("Facebook", "", "Story"),
  ];
  const c = homeApprovedCalendarCounts(rows, at);
  assert.equal(c.future,3);
  assert.deepEqual(c.future_by_platform, {Facebook:0,Instagram:2,TikTok:0,YouTube:1});
  assert.equal(c.past_due,1);
  assert.equal(c.missing_date,1);
  assert.equal(c.slots.Instagram.length,2);
});

test("same approved output moves from future to past due as clock passes without Airtable write", () => {
  const rows=[approved("Miami",stampFuture),approved("Instagram",stampFuture)];
  assert.equal(homeApprovedCalendarCounts(rows,at).future,1);
  assert.equal(homeApprovedCalendarCounts(rows,at+60000).future,0);
  assert.equal(homeApprovedCalendarCounts(rows,at+60000).past_due,1);
});

test("never count not-final-approved, published, excluded, or draft delivered as published", () => {
  const future=approved("Facebook",stampFuture);
  const rows=[
    future,
    {...future,review_status:"Pending"},
    {...future,studio_state:"Published"},
    {...future,published_at:stampPast},
    {...future,do_not_publish:true},
    {...future,platform_post_url:"https://example.com/post"},
  ];
  assert.equal(homeApprovedCalendarCounts(rows,at).future,1);
  const tiktok=approved("TikTok",stampFuture);
  assert.equal(homeApprovedCalendarCounts([{...tiktok,publish_status:"Draft Delivered"}],at).future,1);
});

test("failed dispatch moves to Quality Agent Failed; Pending Finalize remains an overdue exception", () => {
  const late=approved("Instagram",stampPast);
  assert.equal(homeApprovedCalendarCounts([{...late,publish_status:"Failed"}],at).past_due,0);
  assert.equal(homeOutputContribution({...late,publish_status:"Failed"},at).failed_outputs,1);
  assert.equal(homeApprovedCalendarCounts([{...late,platform_publish_status:"Published Pending Finalize"}],at).past_due,1);
  assert.equal(homeApprovedCalendarCounts([{...late,publish_status:"Published"}],at).past_due,0);
  assert.equal(homeOutputContribution(late).approved_unpublished,1);
});

test("Home uses platform-output timestamps, explicit future and past due columns, no parenthesized number", () => {
  assert.match(worker,/homeApprovedCalendarCounts\(mappedOutputs, evaluationAtMs, \{ includeExceptionIds: Boolean\(options\.observation\) \}\)/);
  assert.match(worker,/approved_future_by_platform: calendar\.future_by_platform/);
  assert.match(worker,/approved_calendar_slots: calendar\.slots/);
  assert.match(ui,/studio\.allProfilesOverview\.v8/);
  assert.match(ui,/Scheduled \/ ready for scheduling/);
  assert.match(ui,/Approved · Past due/);
  assert.match(ui,/Approved · No date/);
  assert.match(ui,/approvedCalendarCounts\(row, now = Date\.now\(\), observedAt = now\)/);
  assert.match(ui,/r\.ready_by_platform\?\.\[p\]/);
  assert.doesNotMatch(ui,/approvedUnpublishedTotal\(row\)/);
  assert.match(index,/all-profiles-overview-1007\.js\?v=0\.6\.\d+-[a-z0-9-]+/);
});

test("rendered awaiting human approval adds to future-output pipeline, not approved count", () => {
  const CDN = "https://media.chicagoshining.com";
  const review=(platform, renderStatus="Rendered")=>({
    id:"rec12345678901234",platform,studio_state:"Ready for Review",
    output_status:"Ready for Review",render_status:renderStatus,
    review_status:"Review Sent",publish_status:"",
    output_caption: `${platform} skyline cut.`,
    final_file_url: `${CDN}/studio/previews/${platform}.mp4`,
    thumbnail_url: `${CDN}/studio/previews/${platform}.jpg`,
    studio_output_type: "Reel",
  });
  const rows=[
    approved("Instagram",stampFuture),
    approved("Facebook",stampPast),
    review("Instagram"), review("YouTube"),
    review("TikTok","Queued"), review("Facebook","Rendering"),
  ];
  const c=homeApprovedCalendarCounts(rows,at);
  assert.equal(c.future,1);
  assert.equal(c.past_due,1);
  assert.equal(c.awaiting,2);
  assert.equal(c.pipeline_total,3);
  assert.deepEqual(c.pipeline_by_platform,{Facebook:0,Instagram:2,TikTok:0,YouTube:1});
  assert.deepEqual(c.awaiting_by_platform,{Facebook:0,Instagram:1,TikTok:0,YouTube:1});
  assert.equal(c.missing_date,0);
});
test("Home UI combines future and human-review per platform, not rendering queue",()=>{
  assert.match(worker,/awaiting_final_by_platform: calendar.awaiting_by_platform/);
  assert.match(worker,/pipeline_total: calendar.pipeline_total/);
  assert.match(ui,/Factory items are excluded/);
  assert.match(ui,/Production pipeline/);
  assert.match(ui,/Ideas · Not promoted/);
  assert.match(ui,/const pipelineTotal = future \+ awaiting/);
  assert.match(ui,/Math.ceil\(Math.max\(0, 500 - pipelineTotal\) \/ 5\)/);
});


test("calendar Past Due excludes emailed TikTok manual handoff but not undelivered drafts",()=>{
 const emailed={...approved("TikTok",stampPast,"TikTok Video"),
   tiktok_draft_status:"Draft Delivered — Manual Action Required",
   tiktok_draft_email_sent_at:"2026-10-20T11:55:00Z",
   studio_state:"Manual Action Required",manual_completion_status:"Required"};
 const unsent={...emailed,tiktok_draft_email_sent_at:""};
 const processing={...emailed,tiktok_draft_status:"Processing"};
 const confirmed={...emailed,tiktok_draft_status:"Manual Completion Received"};
 const records=[emailed,unsent,processing,confirmed,approved("Instagram",stampPast)];
 const result=homeApprovedCalendarCounts(records,at);
 assert.equal(result.past_due,3);
 assert.equal(result.slots.TikTok.length,2);
 assert.equal(result.slots.Instagram.length,1);
 assert.equal(homeOutputContribution(emailed,at).manual_action_required,1);
 assert.equal(homeOutputContribution(emailed,at).approved_unpublished,1);
});

test("audit Home calendar receipts contain exactly counted IDs without changing ordinary results",()=>{
 const late={...approved("Instagram",stampPast),id:"rec00000000000001"};
 const missing={...approved("Facebook",""),id:"rec00000000000002"};
 const future={...approved("YouTube",stampFuture),id:"rec00000000000003"};
 const rows=[late,missing,future];
 const ordinary=homeApprovedCalendarCounts(rows,at);
 const audit=homeApprovedCalendarCounts(rows,at,{includeExceptionIds:true});
 assert.equal(ordinary.exception_ids,undefined);
 assert.deepEqual(audit.exception_ids,{approved_past_due:[late.id],approved_missing_date:[missing.id]});
 const {exception_ids,...metrics}=audit;assert.deepEqual(metrics,ordinary);
});
