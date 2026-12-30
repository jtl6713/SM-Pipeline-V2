import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GUARDED_CREATE_RECEIPT_KEYS, igStoryContainerIsDead, pastDueClockAlignPatch, pastDueGuardedCreateLane, pastDueStoryVideoStageCandidate, studioFinishPastDueGuardedCreates, staleTikTokPrepCandidate, rearmStaleTikTokPrep, exactTikTokDriveFinal, dueTikTokVideoPrepRetry, tikTokVideoRetryStillCurrent } from "./past-due-guarded-finish.mjs";

const NOW = Date.parse("2026-12-13T05:50:00.000Z");
const MP4 = "https://media.chicagoshining.com/studio/previews/jobs/job.mp4";
const JPG = "https://media.chicagoshining.com/studio/previews/jobs/lettered.jpg";

function row(overrides = {}) {
  return {
    airtable_record_id: "recAAAAAAAAAAAAAAAA",
    output_number: 1,
    platform: "Instagram",
    platform_output_type: "Instagram Story",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    publish_status: "Ready to Publish",
    do_not_publish: false,
    auto_publish_enabled: true,
    published_at: null,
    platform_post_url: null,
    publish_hold_reason: null,
    scheduled_post_date: "2026-12-13T00:00:00.000Z",
    publish_asset_url: MP4,
    studio_preview_url: MP4,
    error_messages: {},
    ...overrides,
  };
}

function stalePrep() {
  const at = new Date(NOW - 2 * 60 * 60 * 1000).toISOString();
  return row({ airtable_record_id: "rec11111111111111", platform: "TikTok", platform_output_type: "TikTok Video", tiktok_draft_status: "Preparing Assets",
    updated_at: at, error_messages: { Publish_Locked_By: "TTD0", Publish_Locked_At: at, Publish_Started_At: at,
      Last_Publish_Attempt_At: at, Publish_Attempt_Count: 1 } });
}

test("Runner lock clock can be newer than the generic revision: exact Drive TTD0 only", async () => {
  const candidate=stalePrep();
  const driveId="1ExactOriginalDriveFinal_A1";
  const drive={...candidate,updated_at:new Date(Date.parse(candidate.updated_at)-11*60*1000).toISOString(),
    publish_asset_url:null,studio_preview_url:null,render_status:"Rendered",final_file_url:`https://drive.google.com/file/d/${driveId}/view`,
    error_messages:{...candidate.error_messages,Final_File_ID:driveId}};
  assert.equal(exactTikTokDriveFinal(drive),true);
  assert.equal(staleTikTokPrepCandidate(drive,NOW),true);
  assert.equal(pastDueGuardedCreateLane(drive,NOW),null);
  const ready={...drive,tiktok_draft_status:"Ready for Assets"};
  assert.equal(pastDueGuardedCreateLane(ready,NOW),"tiktok_ttd0");
  assert.equal(pastDueGuardedCreateLane({...ready,tiktok_draft_status:"Ready for Delivery"},NOW),null);
  assert.equal(pastDueGuardedCreateLane({...ready,tiktok_draft_status:"Ready for Delivery",publish_asset_url:MP4},NOW),"tiktok_ttd1");
  for (const changed of [{render_status:"In Production"},{final_file_url:"https://drive.google.com/file/d/differentOriginal/view"},
    {final_file_url:`https://drive.google.com.evil.example/file/d/${driveId}/view`},{final_file_url:null},
    {error_messages:{...drive.error_messages,Final_File_ID:null}}]) {
    assert.equal(exactTikTokDriveFinal({...drive,...changed}),false);
    assert.equal(staleTikTokPrepCandidate({...drive,...changed},NOW),false);
  }
  let query;
  const reply=[{airtable_record_id:drive.airtable_record_id,tiktok_draft_status:"Ready for Assets",updated_at:new Date(NOW).toISOString()}];
  assert.equal(await rearmStaleTikTokPrep({},drive,NOW,async(_,q)=>{query=new URL("https://example.invalid/"+q).searchParams;return reply;}),true);
  for (const key of ["Publish_Locked_By","Publish_Locked_At","Publish_Started_At","Last_Publish_Attempt_At","Publish_Attempt_Count","Final_File_ID"]) {
    assert.equal(query.get("error_messages->>"+key),"eq."+drive.error_messages[key]);
    assert.ok(GUARDED_CREATE_RECEIPT_KEYS.includes(key));
  }
  for (const key of ["TikTok_Draft_Publish_ID","TikTok_Publish_ID","TikTok_Draft_Email_Sent_At","TikTok_Draft_Delivered_At","Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","Studio_Publish_Dispatch_At","Studio_Publish_Dispatch_Count"]) {
    assert.equal(query.get("error_messages->>"+key),"is.null");
    assert.ok(GUARDED_CREATE_RECEIPT_KEYS.includes(key));
    // A receipt can change without a generic revision change; the exact CAS
    // refuses if the database predicate no longer matches.
    assert.equal(await rearmStaleTikTokPrep({},drive,NOW,async(_,q)=>new URL("https://example.invalid/"+q).searchParams.get("error_messages->>"+key)==="is.null"?[]:reply),false);
  }
  assert.equal(query.get("final_file_url"),"eq."+drive.final_file_url);
  assert.equal(query.get("scheduled_post_date"),"eq."+drive.scheduled_post_date);
  assert.equal(query.get("render_status"),"eq.Rendered");
});

test("stale first TTD0 preparation is a metadata rearm, not provider delivery", async () => {
  const candidate = stalePrep();
  assert.equal(staleTikTokPrepCandidate(candidate, NOW), true);
  assert.equal(pastDueGuardedCreateLane(candidate, NOW), null);
  for (const changes of [ { do_not_publish:true }, { do_not_publish:null }, { publish_hold_reason:"user hold" },
    { review_status:"Pending Review" }, { published_at:candidate.updated_at }, { platform_post_url:"https://example.com" },
    { updated_at:new Date(NOW-1000).toISOString() }, { updated_at:"invalid" }, { auto_publish_enabled:false },
    { test_run_id:"test" }, { scheduled_post_date:new Date(NOW+1000).toISOString() } ]) {
    assert.equal(staleTikTokPrepCandidate({...candidate,...changes},NOW),false,JSON.stringify(changes));
  }
  for (const changes of [{Publish_Locked_By:"TTD1"},{Publish_Locked_At:"invalid"},{Publish_Started_At:null},
    {Last_Publish_Attempt_At:new Date(NOW-1000).toISOString()},{Publish_Attempt_Count:2},{Publish_Attempt_Count:null},
    {Studio_Publish_Dispatch_Count:1},{Studio_Publish_Dispatch_At:candidate.updated_at},{TikTok_Draft_Publish_ID:"id"},
    {TikTok_Publish_ID:"id"},{TikTok_Draft_Email_Sent_At:"receipt"},{TikTok_Draft_Delivered_At:"receipt"},
    {Manual_Published_URL:"receipt"},{Platform_Post_ID:"id"},{Platform_Media_ID:"id"},{TikTok_Draft_Status:"Processing"}]) {
    assert.equal(staleTikTokPrepCandidate({...candidate,error_messages:{...candidate.error_messages,...changes}},NOW),false,JSON.stringify(changes));
  }
  const calls=[];
  const rest=async (_,query,options)=>{calls.push({query,options});return [{airtable_record_id:candidate.airtable_record_id,tiktok_draft_status:"Ready for Assets",updated_at:new Date(NOW).toISOString()}];};
  assert.equal(await rearmStaleTikTokPrep({},candidate,NOW,rest),true);
  assert.equal(calls.length,1);
  assert.match(calls[0].query,/updated_at=eq\./);
  assert.match(calls[0].query,/do_not_publish=eq.false/);
  assert.deepEqual(calls[0].options.body,{tiktok_draft_status:"Ready for Assets",updated_at:new Date(NOW).toISOString()});
  assert.equal(await rearmStaleTikTokPrep({},candidate,NOW,async()=>[]),false);
  assert.equal(await rearmStaleTikTokPrep({},{...candidate,do_not_publish:true},NOW,rest),false);
  assert.equal(calls.length,1);
});

test("scoped autonomous cycle rearms at most once, keeps three bounded reads and never pulses TTD1", async () => {
  const candidate=stalePrep(), id=candidate.airtable_record_id;
  const original=globalThis.fetch;
  let reads=0,writes=0,pulses=0,journals=0;
  try {
    globalThis.fetch=async (url,init={})=>{
      const u=new URL(String(url));
      if(init.method==="PATCH") {
        writes++; assert.equal(u.searchParams.get("airtable_record_id"),"eq."+id);
        assert.equal(u.searchParams.get("updated_at"),"eq."+candidate.updated_at);
        return new Response(JSON.stringify([{airtable_record_id:id,tiktok_draft_status:"Ready for Assets",updated_at:new Date(NOW).toISOString()}]),{status:200});
      }
      reads++; assert.equal(u.searchParams.get("airtable_record_id"),`in.(${id})`);
      const {error_messages:bag,...fields}=candidate;
      return new Response(JSON.stringify([{...fields,...Object.fromEntries(GUARDED_CREATE_RECEIPT_KEYS.map(k=>[k,bag[k]??null]))}]),{status:200});
    };
    const env={STUDIO_WRITE_SOURCE:"supabase",SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test-key",STUDIO_OVERDUE_SHARED_FENCE:"false"};
    const pulse=async()=>{pulses++;throw new Error("unexpected provider pulse");};
    const opts={exactRecordIds:[id],nowMs:NOW,pulses:{tiktok_ttd0:pulse,tiktok_ttd1:pulse},journal:async()=>{journals++;return true;}};
    const result=await studioFinishPastDueGuardedCreates(env,opts);
    assert.equal(reads,3);assert.equal(writes,1);assert.equal(pulses,0);assert.equal(journals,0);
    assert.deepEqual(result.pulsed.map(({lane,ok})=>({lane,ok})),[{lane:"tiktok_ttd0_rearm",ok:true}]);
  } finally {globalThis.fetch=original;}
});

test("IG Story with CDN and no container is a create", () => {
  assert.equal(pastDueGuardedCreateLane(row(), NOW), "ig_story_create");
  assert.equal(pastDueGuardedCreateLane(row({
    error_messages: { IG_Story_Container_ID: "17914911357575604" },
  }), NOW), null);
});

test("IG Reel with CDN and no media id is a create; an existing container is not", () => {
  assert.equal(pastDueGuardedCreateLane(row({
    platform_output_type: "Instagram Reel",
  }), NOW), "ig_reel_create");
  assert.equal(pastDueGuardedCreateLane(row({
    platform_output_type: "Instagram Reel",
    error_messages: { Platform_Media_ID: "17914677609575604" },
  }), NOW), null);
  assert.equal(pastDueGuardedCreateLane(row({
    platform_output_type: "Instagram Reel",
    publish_asset_url: null,
    studio_preview_url: "https://media.chicagoshining.com/studio/previews/recx/jobs/job-20261021090609",
  }), NOW), "ig_reel_create");
});

test("TikTok Ready for Delivery with a CDN package is TTD1, and a publish id is not", () => {
  assert.equal(pastDueGuardedCreateLane(row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    tiktok_draft_status: "Ready for Delivery",
    publish_asset_url: "https://media.chicagoshining.com/studio/previews/rec/jobs/job-20261213",
  }), NOW), "tiktok_ttd1");
  assert.equal(pastDueGuardedCreateLane(row({
    platform: "TikTok",
    platform_output_type: "TikTok Slideshow",
    tiktok_draft_status: "Ready for Delivery",
    publish_asset_url: null,
    studio_preview_url: JPG,
    image_output_selected: true,
  }), NOW), "tiktok_ttd1");
  assert.equal(pastDueGuardedCreateLane(row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    tiktok_draft_status: "Ready for Delivery",
    error_messages: { TikTok_Draft_Publish_ID: "v123" },
  }), NOW), null);
  assert.equal(pastDueGuardedCreateLane(row({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    tiktok_draft_status: "Ready for Assets",
    publish_asset_url: "https://media.chicagoshining.com/studio/previews/rec/jobs/job-20261213",
  }), NOW), "tiktok_ttd0");
});

test("TikTok slideshow waiting for schedule with a still is TTD0 and never an emailed handoff", () => {
  assert.equal(pastDueGuardedCreateLane(row({
    platform: "TikTok",
    platform_output_type: "TikTok Slideshow",
    publish_asset_url: null,
    studio_preview_url: JPG,
    tiktok_draft_status: "Waiting for Schedule",
    image_output_selected: true,
  }), NOW), "tiktok_ttd0");
  assert.equal(pastDueGuardedCreateLane(row({
    platform: "TikTok",
    platform_output_type: "TikTok Slideshow",
    studio_preview_url: JPG,
    error_messages: { TikTok_Draft_Email_Sent_At: "2026-12-12T00:00:00.000Z" },
  }), NOW), null);
});

test("a Story container whose upload already failed is dead and is not polled again", () => {
  assert.equal(igStoryContainerIsDead(row({
    publish_status: "Publishing",
    error_messages: {
      IG_Story_Container_ID: "17914911357575604",
      IG_Story_Response_JSON: "HTTP status: ERROR\nResponse: Error: Media upload has failed with error code 22070",
    },
  })), true);
  assert.equal(igStoryContainerIsDead(row({
    publish_status: "Publishing",
    error_messages: {
      IG_Story_Container_ID: "18121288826139610",
      IG_Story_Response_JSON: "container created and queued",
    },
  })), false);
  assert.equal(igStoryContainerIsDead(row({
    publish_status: "Publishing",
    error_messages: {
      IG_Story_Container_ID: "17915031816575604",
      IG_Story_Error_Message: "container processing failed or expired. Status HTTP ERROR",
    },
  })), true);
  assert.equal(igStoryContainerIsDead(row({
    publish_status: "Publishing",
    error_messages: {
      IG_Story_Container_ID: "18138836587783117",
      IG_Story_Response_JSON: '{"status_code":"PUBLISHED"} Published: Media has been successfully published. Public Story ID is not confirmed.',
    },
  })), false);
});

test("safety holds, rate limits, and Facebook Stories are not create lanes", () => {
  assert.equal(pastDueGuardedCreateLane(row({
    publish_hold_reason: "Recovery fanout requires separate safety verification before publishing.",
  }), NOW), null);
  assert.equal(pastDueGuardedCreateLane(row({
    error_messages: { Publish_Error_Stage: "FBS3_RATE_LIMIT" },
  }), NOW), null);
  assert.equal(pastDueGuardedCreateLane(row({
    platform: "Facebook",
    platform_output_type: "Facebook Story",
    publish_asset_url: "https://media.chicagoshining.com/studio/previews/recaC1XctjfUvUwvz/job",
    error_messages: { Studio_Publish_Dispatch_Count: 0 },
  }), NOW), "fb_story_create");
  assert.equal(pastDueGuardedCreateLane(row({
    platform: "Facebook",
    platform_output_type: "Facebook Story",
    publish_asset_url: "https://media.chicagoshining.com/studio/previews/recefELvAPX/job",
    error_messages: { Studio_Publish_Dispatch_Count: 1, Studio_Publish_Dispatch_At: "2026-10-22T19:42:32Z" },
  }), NOW), null);
  assert.equal(pastDueGuardedCreateLane(row({
    platform: "Facebook",
    platform_output_type: "Facebook Story",
    publish_asset_url: "",
    studio_preview_url: "",
  }), NOW), null);
  assert.equal(pastDueGuardedCreateLane(row({
    platform: "Facebook",
    platform_output_type: "Facebook Photo Set",
  }), NOW), null);
});

test("missing studio clock, waiting TikTok, and a wiped YouTube stage are aligned", () => {
  const now = Date.parse("2026-12-13T07:40:00Z");
  const due = "2026-12-12T17:30:00.000Z";
  const story = pastDueClockAlignPatch({
    platform: "Instagram", review_status: "Approved", output_status: "Approved for Publishing",
    auto_publish_enabled: true, publish_status: "Ready to Publish", scheduled_post_date: due,
    studio_scheduled_at: null, error_messages: {},
  }, now);
  assert.equal(story.studio_scheduled_at, due);
  assert.equal(story.error_messages, undefined);
  const held = pastDueClockAlignPatch({
    ...{
      platform: "Facebook", review_status: "Approved", output_status: "Approved for Publishing",
      auto_publish_enabled: true, scheduled_post_date: due, studio_scheduled_at: null,
      publish_hold_reason: "Recovery fanout requires separate safety verification",
      error_messages: {},
    },
  }, now);
  assert.equal(held, null);
  const tiktok = pastDueClockAlignPatch({
    platform: "TikTok", review_status: "Approved", output_status: "Approved for Publishing",
    auto_publish_enabled: true, scheduled_post_date: due, studio_scheduled_at: null,
    tiktok_draft_status: "Waiting for Schedule", error_messages: {},
  }, now);
  assert.equal(tiktok.tiktok_draft_status, "Ready for Assets");
  assert.equal(tiktok.studio_scheduled_at, due);
  const emailed = pastDueClockAlignPatch({
    platform: "TikTok", review_status: "Approved", output_status: "Approved for Publishing",
    auto_publish_enabled: true, scheduled_post_date: due, studio_scheduled_at: due,
    tiktok_draft_status: "Waiting for Schedule",
    error_messages: { TikTok_Draft_Email_Sent_At: "2026-12-12T18:00:00Z" },
  }, now);
  assert.equal(emailed, null);
  const youtube = pastDueClockAlignPatch({
    platform: "YouTube", review_status: "Approved", output_status: "Approved for Publishing",
    auto_publish_enabled: true, scheduled_post_date: due, studio_scheduled_at: due,
    youtube_stage: "", error_messages: { YouTube_Upload_Job_ID: "c57edc6b-ba15-4bb7-8c08-bf3e46ef1b26" },
  }, now);
  assert.equal(youtube.youtube_stage, "YT2");
  assert.equal(youtube.error_messages.YouTube_Stage, "YT2");
  assert.equal(youtube.error_messages.YouTube_Upload_Job_ID, "c57edc6b-ba15-4bb7-8c08-bf3e46ef1b26");
  const staleClock = pastDueClockAlignPatch({
    platform: "Instagram", platform_output_type: "Instagram Story",
    review_status: "Approved", output_status: "Approved for Publishing",
    auto_publish_enabled: true, publish_status: "Ready to Publish",
    scheduled_post_date: due, studio_scheduled_at: "2026-12-08T12:25:26.276Z",
    error_messages: {},
  }, now);
  assert.equal(staleClock.studio_scheduled_at, due);
  const schedule = pastDueClockAlignPatch({
    platform: "Instagram", platform_output_type: "Instagram Story",
    review_status: "Approved", output_status: "Approved for Publishing",
    auto_publish_enabled: true, publish_status: "Ready to Schedule",
    scheduled_post_date: due, studio_scheduled_at: due, error_messages: {},
  }, now);
  assert.equal(schedule.publish_status, "Ready to Publish");
  const yt1 = pastDueClockAlignPatch({
    platform: "YouTube", review_status: "Approved", output_status: "Approved for Publishing",
    auto_publish_enabled: true, scheduled_post_date: due, studio_scheduled_at: due,
    youtube_stage: "YT1", publish_status: "Ready to Publish",
    error_messages: { YouTube_Upload_Job_ID: "c57edc6b-ba15-4bb7-8c08-bf3e46ef1b26" },
  }, now);
  assert.equal(yt1.youtube_stage, "YT2");
  const delivered = pastDueClockAlignPatch({
    platform: "TikTok", review_status: "Approved", output_status: "Approved for Publishing",
    auto_publish_enabled: true, scheduled_post_date: due, studio_scheduled_at: null,
    tiktok_draft_status: "Draft Delivered — Manual Action Required",
    publish_status: "Manual Publish Required",
    error_messages: { TikTok_Draft_Email_Sent_At: "2026-12-12T18:00:00Z" },
  }, now);
  assert.equal(delivered, null);
});

test("past-due inventory quotes spaced publish statuses", () => {
  const finish = readFileSync(new URL("./past-due-guarded-finish.mjs", import.meta.url), "utf8");
  const arm = readFileSync(new URL("./past-due-proactive-arm-heal.mjs", import.meta.url), "utf8");
  assert.match(finish, /quotedFilterValue\("Ready to Publish"\)/);
  assert.match(arm, /encodeURIComponent\("\\"Ready to Publish\\""\)/);
  assert.match(finish, /ig_story_create: 2/);
  assert.match(finish, /tiktok_ttd1: 1/);
  assert.match(finish, /fb_story_create: 1/);
  assert.match(finish, /publish_status\.desc/);
  assert.match(finish, /studioPublishFacebookPageStory/);
  assert.match(finish, /ig_reel_create: 0/);
  assert.match(finish, /preparePastDueInstagramStoryCreate/);
  assert.match(finish, /preparePastDueInstagramReelCreate/);
  assert.match(finish, /IG Story Failed\/empty create reset/);
  assert.match(finish, /cleared stale start\/lock/);
  assert.match(finish, /CDN preview copied to Publish_Asset_URL/);
  assert.match(finish, /studioClearDeadInstagramStoryContainers/);
  assert.match(finish, /studioAlignPastDueClocks/);
  assert.match(finish, /receiptKeySelect\(CLOCK_ALIGN_RECEIPT_KEYS\)/);
  assert.match(finish, /rpc\/studio_past_due_arm_write/);
  assert.doesNotMatch(finish, /select=error_messages&limit=1/);
  assert.match(arm, /IG_Story_Status: "Ready"/);
  assert.doesNotMatch(finish, /"tiktok_draft_publish_id"/);
  assert.doesNotMatch(finish, /body\.publish_error_stage/);
  assert.doesNotMatch(finish, /fresh_video_fence/);
});

test("finish no-ops when Supabase is unavailable", async () => {
  assert.deepEqual(await studioFinishPastDueGuardedCreates({}), { pulsed: [], skipped: "supabase_unavailable" });
});

test("exact overdue scope rejects invalid, duplicate and oversized identities before IO", async () => {
  const id = n => "rec" + String(n).padStart(14, "0");
  for (const exactRecordIds of [null, ["bad"], [id(1), id(1)], Array.from({length:17}, (_,i)=>id(i))]) {
    await assert.rejects(studioFinishPastDueGuardedCreates({}, {exactRecordIds}), /past_due_exact_scope_invalid/);
  }
  assert.deepEqual(await studioFinishPastDueGuardedCreates({}, {exactRecordIds:[]}),
    {pulsed:[], clearedDead:[], alignedClocks:[]});
});

test("exact overdue cohort bounds every inventory read and ignores unrelated returned rows", async () => {
  const exact = "rec" + "1".repeat(14);
  const unrelated = "rec" + "2".repeat(14);
  const originalFetch = globalThis.fetch;
  const reads = [];
  try {
    globalThis.fetch = async (url, init = {}) => {
      assert.ok(!init.method || init.method === "GET");
      const parsed = new URL(String(url));
      assert.equal(parsed.searchParams.get("airtable_record_id"), "in.(" + exact + ")");
      reads.push(parsed.pathname);
      return new Response(JSON.stringify([row({airtable_record_id: unrelated, ...Object.fromEntries(GUARDED_CREATE_RECEIPT_KEYS.map((key) => [key, null]))})]), {
        status: 200, headers: {"content-type":"application/json"}
      });
    };
    const result = await studioFinishPastDueGuardedCreates({
      STUDIO_WRITE_SOURCE:"supabase", SUPABASE_URL:"https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY:"test-key", STUDIO_OVERDUE_SHARED_FENCE:"false"
    }, {exactRecordIds:[exact], nowMs:NOW, pulses:{}});
    assert.equal(reads.length, 3);
    assert.deepEqual(result, {pulsed:[], clearedDead:[], alignedClocks:[]});
  } finally { globalThis.fetch = originalFetch; }
});

test("agent-owned and held outputs are excluded in the query, before the row limit", async () => {
  const owned = "rec" + "3".repeat(14), held = "rec" + "4".repeat(14);
  const originalFetch = globalThis.fetch;
  const creates = [];
  try {
    globalThis.fetch = async (url) => {
      const parsed = new URL(String(url));
      if (parsed.searchParams.get("order") === "scheduled_post_date.asc" && ["8", "48"].includes(parsed.searchParams.get("limit")) &&
          parsed.searchParams.get("auto_publish_enabled") === "eq.true" && parsed.searchParams.has("platform")) {
        creates.push(parsed.searchParams.get("airtable_record_id"));
      }
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    };
    const base = { STUDIO_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-key", STUDIO_OVERDUE_SHARED_FENCE: "false" };
    await studioFinishPastDueGuardedCreates(base, { excludeRecordIds: [owned], held: [held], nowMs: NOW, pulses: {} });
    assert.equal(creates.filter((filter) => filter === "not.in.(" + owned + "," + held + ")").length, 3, JSON.stringify(creates));
  } finally { globalThis.fetch = originalFetch; }
});

test("past-due Instagram Reel with Drive final and no CDN video stages via AP0 while fencing containers and CDN reels", () => {
  const driveReel = row({
    platform: "Instagram",
    platform_output_type: "Instagram Reel",
    publish_asset_url: null,
    studio_preview_url: null,
    final_file_url: "https://drive.google.com/file/d/1aS0OwooNJY5cmoCK-z6T8gpxzRcD-fux/view",
    render_total_frames: null,
  });
  assert.equal(pastDueStoryVideoStageCandidate(driveReel, NOW), true);
  assert.equal(pastDueStoryVideoStageCandidate({ ...driveReel, publish_asset_url: MP4 }, NOW), false);
  assert.equal(pastDueStoryVideoStageCandidate({ ...driveReel, studio_preview_url: MP4 }, NOW), false);
  assert.equal(pastDueStoryVideoStageCandidate({ ...driveReel, error_messages: { Platform_Media_ID: "1791" } }, NOW), false);
  assert.equal(pastDueStoryVideoStageCandidate({ ...driveReel, final_file_url: null }, NOW), false);
});

test("due TTD0 video-only retry uses native backoff, original master and attempt ceiling", () => {
  const id="1ExactOriginalDriveFinal_A1";
  const tried=new Date(NOW-15*60*1000).toISOString(), due=new Date(NOW-5*60*1000).toISOString();
  const candidate=row({platform:"TikTok",platform_output_type:"TikTok Video",render_status:"Rendered",
    final_file_url:`https://drive.google.com/file/d/${id}/view`,tiktok_draft_status:"Retry Pending",
    publish_retry_eligible:true,publish_next_retry_at:due,error_messages:{Final_File_ID:id,Publish_Attempt_Count:"2",
    Publish_Error_Stage:"TTD0_VIDEO_ASSET",Last_Publish_Attempt_At:tried}});
  assert.equal(dueTikTokVideoPrepRetry(candidate,NOW),true);
  assert.equal(pastDueGuardedCreateLane(candidate,NOW),"tiktok_ttd0");
  for (const change of [{publish_retry_eligible:false},{publish_next_retry_at:null},{publish_next_retry_at:"invalid"},
    {publish_next_retry_at:new Date(NOW+1).toISOString()},{publish_next_retry_at:tried},
    {do_not_publish:true},{publish_hold_reason:"owner"},{review_status:"Pending Review"},
    {platform_output_type:"TikTok Slideshow"},{final_file_url:null},{render_status:"In Production"}])
    assert.equal(pastDueGuardedCreateLane({...candidate,...change},NOW),null,JSON.stringify(change));
  for (const change of [{Publish_Attempt_Count:5},{Publish_Attempt_Count:"invalid"},{Publish_Attempt_Count:0},
    {Publish_Error_Stage:"TTD1_INIT"},{Publish_Error_Stage:"TTD0_VIDEO_VALIDATE"},{Publish_Locked_By:"TTD0"},
    {Publish_Started_At:tried},{Studio_Publish_Dispatch_Count:1},{Studio_Publish_Dispatch_At:tried},
    {TikTok_Draft_Publish_ID:"same-draft"},{TikTok_Draft_Email_Sent_At:tried},{Platform_Post_ID:"posted"},
    {TikTok_Draft_Status:"Processing"}])
    assert.equal(pastDueGuardedCreateLane({...candidate,error_messages:{...candidate.error_messages,...change}},NOW),null,JSON.stringify(change));
  const shaped={id:candidate.airtable_record_id,fields:{Platform:"TikTok",Output_Status:candidate.output_status,
    Review_Status:candidate.review_status,Publish_Status:candidate.publish_status,Auto_Publish_Enabled:true,Do_Not_Publish:false,
    TikTok_Draft_Status:"Retry Pending",Publish_Error_Stage:"TTD0_VIDEO_ASSET",Publish_Retry_Eligible:true,Render_Status:"Rendered",
    Publish_Attempt_Count:2,Last_Publish_Attempt_At:tried,Publish_Next_Retry_At:due,Scheduled_Post_Date:candidate.scheduled_post_date,
    Final_File_URL:candidate.final_file_url,Final_File_ID:id,Publish_Asset_URL:candidate.publish_asset_url,Studio_Preview_URL:candidate.studio_preview_url}};
  assert.equal(tikTokVideoRetryStillCurrent(candidate,shaped,NOW),true);
  for (const change of [{Do_Not_Publish:true},{Publish_Retry_Eligible:false},{Publish_Attempt_Count:3},
    {Publish_Next_Retry_At:new Date(NOW+1000).toISOString()},{TikTok_Draft_Status:"Ready for Delivery"},
    {Publish_Locked_At:tried},{TikTok_Draft_Publish_ID:"new-id"},{TikTok_Draft_Delivered_At:tried},
    {Final_File_ID:"different"},{Publish_Asset_URL:"https://example.org/new.mp4"},{Scheduled_Post_Date:tried}])
    assert.equal(tikTokVideoRetryStillCurrent(candidate,{...shaped,fields:{...shaped.fields,...change}},NOW),false,JSON.stringify(change));
  assert.equal(tikTokVideoRetryStillCurrent(candidate,{...shaped,id:"other"},NOW),false);
});
