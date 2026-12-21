import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classifyPreDue } from "./predue-readiness.mjs";
import {
  PRE_DUE_WEED_REASONS,
  PREDUE_WEED_LIMIT,
  PREDUE_WEED_RECEIPT,
  appendPreDueWeedReasons,
  predueClipUrlsFromBag,
  predueCarouselSlideIds,
  predueClipsFromCarouselSlideIds,
  predueIgCarouselNativeIdentityIncomplete,
  predueNativeCarouselIdentity,
  preDueWeedEligible,
  preDueWeedRepairable,
  buildPreDueWeedPatch,
  runPreDueWeedRepair,
  preDueWeedCommittedIds,
} from "./predue-weed.mjs";
import { PRE_DUE_TICKET_REASONS } from "./predue-rebook.mjs";

const NOW = Date.parse("2026-12-06T20:00:00.000Z");
const DUE = new Date(NOW + 60 * 60 * 1000).toISOString();
const DUE_24 = new Date(NOW + 12 * 60 * 60 * 1000).toISOString();
const OUTPUT = "recWeedFbStage001"; // rec + 14
const OUTPUT2 = "recWeedFbStage002";
const ROW_UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PROFILE = "recProfile0000001";

function baseRow(overrides = {}) {
  return {
    airtable_record_id: OUTPUT,
    output_number: 9101,
    content_profile_id: PROFILE,
    platform: "Instagram",
    platform_output_type: "Instagram Reel",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    do_not_publish: false,
    auto_publish_enabled: true,
    publish_status: "Ready to Publish",
    scheduled_post_date: DUE,
    studio_scheduled_at: DUE,
    final_file_url: "https://cdn.example/video.mp4",
    output_caption: "caption",
    ...overrides,
  };
}

function item(overrides = {}) {
  return {
    id: OUTPUT,
    output: 9101,
    profile: PROFILE,
    platform: "Facebook",
    due: DUE,
    window: "2h",
    reasons: ["wrong_fb_video_stage"],
    ...overrides,
  };
}

function entry({ platform = "Facebook", type = "Facebook Reel", bag = {}, row = {} } = {}) {
  const factory = { request_id: "factory-1", approval_actor_record_id: "recActor000000001", scheduled_for: DUE };
  return {
    profileId: PROFILE,
    profileTimeZone: "America/Chicago",
    row: {
      id: ROW_UUID,
      airtable_record_id: OUTPUT,
      updated_at: "2026-12-06T19:00:00.000Z",
      platform,
      platform_output_type: type,
      scheduled_post_date: DUE,
      studio_scheduled_at: DUE,
      publish_method: "Automated",
      review_status: "Approved",
      output_status: "Approved for Publishing",
      do_not_publish: false,
      auto_publish_enabled: true,
      published_at: null,
      platform_post_url: null,
      publish_hold_reason: null,
      publish_status: "Ready to Publish",
      final_file_url: "https://cdn.example/video.mp4",
      publish_asset_url: "https://cdn.example/video.mp4",
      selected_assets: null,
      error_messages: { SM_Factory_Supabase_Approval_Receipt: factory, ...bag },
      ...row,
    },
    record: { fields: { SM_Factory_Supabase_Approval_Receipt: factory } },
  };
}

test("weed reason constants and ticket handoff", () => {
  assert.deepEqual([...PRE_DUE_WEED_REASONS], [
    "wrong_fb_video_stage", "wrong_yt_stage", "missing_gallery_manifest", "tiktok_handoff_typed_status",
    "stale_graph_failed", "missing_video_pointer", "approved_caption_missing",
    "ready_to_schedule_unarmed", "ig_carousel_ap0c_scratch",
    "ig_carousel_native_identity_incomplete",
  ]);
  assert.equal(PREDUE_WEED_LIMIT, 6);
  assert.equal(PRE_DUE_TICKET_REASONS.includes("missing_gallery_manifest"), false);
  assert.equal(PRE_DUE_TICKET_REASONS.includes("wrong_fb_video_stage"), false);
  assert.equal(PRE_DUE_TICKET_REASONS.includes("missing_video_pointer"), false);
  assert.equal(PRE_DUE_TICKET_REASONS.includes("approved_caption_missing"), false);
});

test("FB Reel studio_preview_url alone flags wrong_fb_video_stage", () => {
  const fb = classifyPreDue(baseRow({
    platform: "Facebook",
    platform_output_type: "Facebook Reel",
    final_file_url: null,
    publish_asset_url: null,
    studio_preview_url: "https://media.chicagoshining.com/studio/previews/x.mp4",
    fb_slideshow_status: "",
  }), NOW);
  assert.ok(fb.reasons.includes("wrong_fb_video_stage"));
  assert.equal(fb.reasons.includes("missing_video_pointer"), false);
});

test("2h Ready to Schedule with media arms; AP0C no-C9 scratch flags", () => {
  const due2h = new Date(NOW + 90 * 60 * 1000).toISOString();
  const due24 = new Date(NOW + 12 * 60 * 60 * 1000).toISOString();
  const unarmed = classifyPreDue(baseRow({
    scheduled_post_date: due2h,
    studio_scheduled_at: due2h,
    publish_status: "Ready to Schedule",
  }), NOW);
  assert.ok(unarmed.reasons.includes("ready_to_schedule_unarmed"));
  assert.equal(unarmed.window, "2h");
  assert.equal(classifyPreDue(baseRow({
    scheduled_post_date: due24,
    studio_scheduled_at: due24,
    publish_status: "Ready to Schedule",
  }), NOW).reasons.includes("ready_to_schedule_unarmed"), false);
  const gate = preDueWeedRepairable(entry({
    row: { publish_status: "Ready to Schedule", scheduled_post_date: due2h },
  }), item({
    reasons: ["ready_to_schedule_unarmed"], window: "2h", due: due2h,
  }), NOW);
  assert.equal(gate.ok, true);
  assert.ok(gate.actions.includes("arm_ready_to_publish"));

  const held = preDueWeedRepairable(entry({
    row: {
      publish_status: "Ready to Schedule",
      scheduled_post_date: due2h,
      publish_error_stage: "ASSET_DURATION",
    },
    bag: { Publish_Error_Stage: "ASSET_DURATION" },
  }), item({
    reasons: ["ready_to_schedule_unarmed"], window: "2h", due: due2h,
  }), NOW);
  assert.equal(held.ok, false);
  assert.equal(held.reason, "no_weed_action");

  const carousel = classifyPreDue(baseRow({
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    selected_assets: { selected_clips: [{ url: "https://a/1.jpg" }, { url: "https://a/2.jpg" }] },
    render_clip_list: { clips: [{ url: "https://a/1.jpg" }, { url: "https://a/2.jpg" }] },
    ig_carousel_error: "AP0C found no C9 final slides for this output.",
    ig_carousel_status: "Retry Pending",
    studio_preview_url: "https://media.chicagoshining.com/studio/previews/lettered/x/0.jpg",
  }), NOW);
  assert.ok(carousel.reasons.includes("ig_carousel_ap0c_scratch"));
});

test("classifyPreDue flags wrong FB/YT stage and TikTok typed handoff", () => {
  const fb = classifyPreDue(baseRow({
    platform: "Facebook",
    platform_output_type: "Facebook Reel",
    fb_slideshow_status: "Ready to Render",
  }), NOW);
  assert.ok(fb.reasons.includes("wrong_fb_video_stage"));

  const yt = classifyPreDue(baseRow({
    platform: "YouTube",
    platform_output_type: "YouTube Short",
    youtube_stage: "YT2",
    youtube_video_id: "",
    youtube_upload_job_id: "",
  }), NOW);
  assert.ok(yt.reasons.includes("wrong_yt_stage"));

  const ytOk = classifyPreDue(baseRow({
    platform: "YouTube",
    platform_output_type: "YouTube Short",
    youtube_stage: "YT2",
    youtube_video_id: "abc123",
  }), NOW);
  assert.equal(ytOk.reasons.includes("wrong_yt_stage"), false);

  const tt = classifyPreDue(baseRow({
    platform: "TikTok",
    platform_output_type: "TikTok Video",
    tiktok_draft_status: "",
    tiktok_email_sent_at: "2026-12-06T12:00:00Z",
    tiktok_draft_publish_id: "v_inbox_url~1",
  }), NOW);
  assert.ok(tt.reasons.includes("tiktok_handoff_typed_status"));

  const graph = classifyPreDue(baseRow({
    platform: "Facebook",
    platform_output_type: "Facebook Reel",
    fb_slideshow_status: "Video Ready",
    publish_error_stage: "graph_failed",
  }), NOW);
  assert.ok(graph.reasons.includes("stale_graph_failed"));
});

test("appendPreDueWeedReasons is idempotent for gallery (classify owns missing_gallery_manifest)", () => {
  const reasons = ["missing_gallery_manifest"];
  appendPreDueWeedReasons(baseRow({
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    selected_assets: null,
    render_clip_list: null,
    final_file_url: null,
  }), reasons);
  assert.deepEqual(reasons, ["missing_gallery_manifest"]);
});

test("clip URL bag rebuild helper", () => {
  const clips = predueClipUrlsFromBag({
    Selected_Clip_1_URL: "https://a/1.jpg",
    Selected_Clip_2_URL: "https://a/2.jpg",
    Selected_Clip_2_Media_Asset_ID: "recMedia000000001",
  });
  assert.equal(clips.length, 2);
  assert.equal(clips[1].media_asset_record_id, "recMedia000000001");
});

test("weed eligible across 48h window; repair gates measured", () => {
  assert.equal(preDueWeedEligible(item(), NOW), true);
  assert.equal(preDueWeedEligible(item({ window: "48h", due: DUE_24 }), NOW), true);
  assert.equal(preDueWeedEligible(item({ reasons: ["approved_caption_missing"] }), NOW), true);

  const fbGate = preDueWeedRepairable(entry({ bag: { FB_Slideshow_Status: "" } }), item(), NOW);
  assert.equal(fbGate.ok, true);
  assert.deepEqual(fbGate.actions, ["stamp_fb_video_ready"]);

  const ytItem = item({ reasons: ["wrong_yt_stage"], platform: "YouTube" });
  const ytGate = preDueWeedRepairable(entry({
    platform: "YouTube", type: "YouTube Short",
    bag: {}, row: { youtube_stage: "YT1" },
  }), ytItem, NOW);
  assert.equal(ytGate.ok, true);
  assert.deepEqual(ytGate.actions, ["clear_yt_wrong_stage"]);

  const galItem = item({ reasons: ["missing_gallery_manifest"], platform: "Instagram" });
  const galGate = preDueWeedRepairable(entry({
    platform: "Instagram", type: "Instagram Carousel",
    bag: { Selected_Clip_1_URL: "https://a/1.jpg", Selected_Clip_2_URL: "https://a/2.jpg" },
  }), galItem, NOW);
  assert.equal(galGate.ok, true);

  const galFail = preDueWeedRepairable(entry({
    platform: "Instagram", type: "Instagram Carousel", bag: {},
  }), galItem, NOW);
  assert.equal(galFail.ok, false);
  assert.equal(galFail.reason, "gallery_clip_urls_insufficient");

  const slideGate = preDueWeedRepairable(entry({
    platform: "Facebook", type: "Facebook Photo Set",
    bag: {
      "Carousel Slides": ["recSlide000000001", "recSlide000000002", "recSlide000000003"],
      Selected_Clip_1_URL: "https://cdn.example/cover-only.jpg",
    },
  }), item({ reasons: ["missing_gallery_manifest"], platform: "Facebook" }), NOW);
  assert.deepEqual(slideGate.actions, ["rebuild_gallery_from_carousel_slides"]);
  assert.deepEqual(predueCarouselSlideIds({
    "Carousel Slides": ["recSlide000000001", "recSlide000000002"],
  }), ["recSlide000000001", "recSlide000000002"]);

  const graphItem = item({ reasons: ["stale_graph_failed"] });
  const graphGate = preDueWeedRepairable(entry({
    bag: { Publish_Error_Stage: "graph_failed", FB_Slideshow_Status: "Video Ready" },
  }), graphItem, NOW);
  assert.equal(graphGate.ok, true);

  const capItem = item({ reasons: ["approved_caption_missing"] });
  const capGate = preDueWeedRepairable(entry({
    bag: { Approved_Caption: "from bag" },
    row: { output_caption: "" },
  }), capItem, NOW);
  assert.deepEqual(capGate.actions, ["recover_caption_from_bag"]);

  const mediaItem = item({ reasons: ["missing_video_pointer"], platform: "Instagram" });
  const mediaGate = preDueWeedRepairable(entry({
    platform: "Instagram", type: "Instagram Reel",
    bag: { Final_File_URL: "https://cdn.example/from-bag.mp4" },
    row: { final_file_url: null, publish_asset_url: null },
  }), mediaItem, NOW);
  assert.deepEqual(mediaGate.actions, ["recover_video_pointer_from_bag"]);
});

test("weed patches are schedule-only with durable receipt", () => {
  const built = buildPreDueWeedPatch(entry({ bag: { FB_Slideshow_Status: "Ready to Render" } }), item(), NOW);
  assert.equal(built.body.error_messages.FB_Slideshow_Status, "Video Ready");
  assert.equal(built.body.publish_status, "Ready to Publish");
  assert.equal(built.body.publish_retry_eligible, true);
  assert.equal(built.body.error_messages[PREDUE_WEED_RECEIPT].owner_directive, "issue_4038_predue_weed");
});

test("runPreDueWeedRepair caps writes and never claims provider calls", async () => {
  let patches = 0;
  const readiness = {
    status: "structural_scan_only",
    items: [item(), item({ id: OUTPUT2, due: new Date(NOW + 90 * 60 * 1000).toISOString() })],
  };
  const env = { STUDIO_MEDIA: { get: async () => null, put: async () => true } };
  const out = await runPreDueWeedRepair(env, {
    readiness,
    now: () => NOW,
    healthy: () => true,
    sourceOk: () => true,
    loadDeskSent: async () => ({ fingerprints: {} }),
    ticket: async () => ({ ok: true }),
    ticketBlocked: async () => ({ ok: true }),
    lock: async (_id, fn) => fn(),
    read: async (id) => {
      const e = entry({ bag: { FB_Slideshow_Status: "" } });
      e.row.airtable_record_id = id;
      return e;
    },
    rest: async (_q, options) => {
      if (options?.method === "PATCH") {
        patches += 1;
        return [{ ...entry().row, error_messages: { FB_Slideshow_Status: "Video Ready" } }];
      }
      return [];
    },
  });
  assert.equal(out.status, "repaired");
  assert.equal(out.provider_calls, 0);
  assert.ok(out.weeds >= 1);
  assert.ok(patches >= 1);
  assert.deepEqual(preDueWeedCommittedIds(out), out.repaired.map((r) => r.output_record_id));
});

test("worker lease wires weed before clock rebook and forbids provider owners", () => {
  const w = readFileSync(new URL("worker.js", import.meta.url), "utf8");
  const block = w.split("// #3159 preventive readiness inventory")[1].split("const qualityLanes")[0];
  assert.match(block, /runPreDueWeedRepair/);
  assert.match(block, /runPreDueStampHygiene/);
  assert.match(block, /runPreDueClockRebook/);
  const weedAt = block.indexOf("runPreDueWeedRepair");
  const clockAt = block.indexOf("runPreDueClockRebook");
  assert.ok(weedAt > 0 && clockAt > weedAt);
  assert.doesNotMatch(block, /studioDispatchApprovedPublish|runStagedFreshVideoPublish|runOutageMaeRebookCron/);
  const release = w.match(/version: "0\.10\.(\d+)-[^"]+"/);
  assert.ok(release && Number(release[1]) >= 1157, "Worker must retain or exceed the #4038 release baseline");
});

test("carousel slide URL resolve rebuilds gallery without provider", async () => {
  const clips = await predueClipsFromCarouselSlideIds(
    ["recSlide000000001", "recSlide000000002"],
    {
      outputRecordId: OUTPUT, expectedCount: 2,
      rest: async () => ([
        {
          airtable_record_id: "recSlide000000001",
          current_order: 1,
          fields: { "Slide Number": 1, "Platform Output": [OUTPUT], Asset_4x5_File_URL: "https://drive.google.com/file/d/sourceA/view", Asset_4x5_Public_URL: "https://cdn.example/a.jpg" },
        },
        {
          airtable_record_id: "recSlide000000002",
          current_order: 2,
          fields: { "Slide Number": 2, "Platform Output": [OUTPUT], Asset_4x5_File_URL: "https://drive.google.com/file/d/sourceB/view", "Final Image URL": "https://cdn.example/b.jpg" },
        },
      ]),
    },
  );
  assert.equal(clips.length, 2);
  assert.equal(clips[0].url, "https://cdn.example/a.jpg");
  const e = entry({
    platform: "Facebook", type: "Facebook Photo Set",
    bag: { "Carousel Slides": ["recSlide000000001", "recSlide000000002"] },
  });
  e._predueCarouselClips = clips;
  const built = buildPreDueWeedPatch(e, item({
    reasons: ["missing_gallery_manifest"], platform: "Facebook",
  }), NOW);
  assert.equal(built.body.selected_assets.source, "predue_weed_carousel_slides");
  assert.equal(built.body.publish_status, "Ready to Publish");
  assert.equal(built.body.error_messages.FB_Publish_Status, "Ready for Assets");
});


test("#4874 gallery reconstruction refuses duplicate originals, displaced orders and partial identity", async () => {
  const ids = ["recSlide000000001", "recSlide000000002"];
  const row = (i, source = "source" + i) => ({
    airtable_record_id: ids[i - 1], current_order: i,
    fields: { "Slide Number": i, "Platform Output": [OUTPUT],
      Asset_4x5_File_URL: "https://drive.google.com/file/d/" + source + "/view",
      Asset_4x5_Public_URL: "https://cdn.example/lettered/" + i + ".jpg" },
  });
  const resolve = (rows, options = {}, requested = ids) => predueClipsFromCarouselSlideIds(requested, {
    outputRecordId: OUTPUT, expectedCount: 2, rest: async () => rows, ...options,
  });
  assert.equal((await resolve([row(2), row(1)])).length, 2, "REST response order is not manifest order");
  assert.deepEqual(await resolve([row(1), row(2, "source1")]), [], "different URLs, same original");
  assert.deepEqual(await resolve([row(1), { ...row(2), current_order: 1 }]), []);
  assert.deepEqual(await resolve([row(1)]), []);
  assert.deepEqual(await resolve([row(1), row(2)], { expectedCount: 8 }), []);
  assert.deepEqual(await resolve([row(1), row(2)], {}, [ids[0], ids[0]]), []);
  const wrongOwner = row(2);
  wrongOwner.fields["Platform Output"] = [OUTPUT2];
  assert.deepEqual(await resolve([row(1), wrongOwner]), []);
  const missingSource = row(2);
  delete missingSource.fields.Asset_4x5_File_URL;
  assert.deepEqual(await resolve([row(1), missingSource]), []);
  const conflict = row(2);
  conflict.fields["Google Drive File ID"] = "sourceOther";
  assert.deepEqual(await resolve([row(1), conflict]), []);
});

test("#4874 linked carousel authority cannot fall back to URL-only reconstruction", () => {
  const e = entry({platform: "Facebook", type: "Facebook Photo Set", bag: {
    "Carousel Slides": ["recSlide000000001", "recSlide000000002"],
    Selected_Clip_1_URL: "https://cdn.example/one.jpg", Selected_Clip_2_URL: "https://cdn.example/two.jpg",
  }});
  const gate = preDueWeedRepairable(e, item({reasons: ["missing_gallery_manifest"], platform: "Facebook"}), NOW);
  assert.deepEqual(gate.actions, ["rebuild_gallery_from_carousel_slides"]);
});

test("#4874 duplicate-original gallery never reaches the real weed PATCH boundary", async () => {
  const ids = ["recSlide000000001", "recSlide000000002"];
  const candidate = item({ reasons: ["missing_gallery_manifest"], platform: "Facebook" });
  let patches = 0, reads = 0;
  const out = await runPreDueWeedRepair({STUDIO_MEDIA: {get: async () => null, put: async () => true}}, {
    readiness: {status: "structural_scan_only", items: [candidate]},
    now: () => NOW, healthy: () => true, sourceOk: () => true,
    loadDeskSent: async () => ({fingerprints: {}}), ticket: async () => ({ok: true}),
    ticketBlocked: async () => ({ok: true}), lock: async (_id, fn) => fn(),
    read: async () => entry({platform: "Facebook", type: "Facebook Photo Set",
      row: {selected_clip_count: 2}, bag: {"Carousel Slides": ids, Selected_Clip_Count: "2"}}),
    rest: async (path, options) => {
      if (options?.method === "PATCH") { patches++; return []; }
      if (path.startsWith("carousel_slides?")) {
        reads++;
        return ids.map((id, i) => ({airtable_record_id: id, current_order: i + 1,
          fields: {"Platform Output": [OUTPUT], "Slide Number": i + 1,
            Asset_4x5_File_URL: "https://drive.google.com/file/d/sameOriginal/view",
            Asset_4x5_Public_URL: "https://cdn.example/lettered/" + i + ".jpg"}}));
      }
      return [];
    },
  });
  assert.equal(reads, 1, "exercise live-shaped gallery resolution");
  assert.equal(patches, 0);
  assert.equal(out.provider_calls, 0);
  assert.deepEqual(preDueWeedCommittedIds(out), []);
});


test("#5073 unsuccessful weed candidates are capped and durable rotation admits the next tip", async () => {
  const ids = Array.from({length: 8}, (_, i) => "recBudget" + String(i).padStart(8, "0"));
  const readiness = {status: "structural_scan_only", items: ids.map(id => item({id}))};
  const state = new Map();
  const bucket = {get: async key => state.has(key) ? {text: async () => state.get(key)} : null,
    put: async (key, text) => {state.set(key, text); return true;}};
  const seen = [];
  const options = {readiness, now: () => NOW, healthy: () => true, sourceOk: () => true,
    loadDeskSent: async () => ({fingerprints: {}}), ticket: async () => ({ok: true}),
    ticketBlocked: async () => ({ok: true}), lock: async (_id, fn) => fn(),
    read: async id => {seen.push(id); return null;}, rest: async () => {throw Error("unexpected write");}};
  const first = await runPreDueWeedRepair({STUDIO_MEDIA: bucket}, options);
  assert.equal(first.inspected, 6);
  assert.equal(first.workload.owner_lookup_calls, 6);
  assert.equal(first.workload.gallery_requests, 0);
  assert.equal(first.stop_reason, "attempt_budget");
  assert.deepEqual(seen, ids.slice(0, 6));
  seen.length = 0;
  const second = await runPreDueWeedRepair({STUDIO_MEDIA: bucket}, options);
  assert.equal(second.inspected, 6);
  assert.deepEqual(seen, [...ids.slice(6), ...ids.slice(0, 4)]);
  assert.equal(second.output_writes, 0);
});

test("#5073 idle weed lane has zero canonical reads; pressure stops and persists backoff", async () => {
  const state = new Map();
  let reads = 0;
  const bucket = {get: async key => state.has(key) ? {text: async () => state.get(key)} : null,
    put: async (key, text) => {state.set(key, text); return true;}};
  const common = {now: () => NOW, healthy: () => true, sourceOk: () => true,
    loadDeskSent: async () => ({fingerprints: {}}), ticket: async () => ({ok: true}),
    ticketBlocked: async () => ({ok: true}), lock: async (_id, fn) => fn(),
    read: async () => {reads++; throw Error("Supabase request timed out");},
    rest: async () => {throw Error("unexpected write");}};
  const idle = await runPreDueWeedRepair({STUDIO_MEDIA: bucket},
    {...common, readiness: {status: "structural_scan_only", items: []}});
  assert.equal(idle.inspected, 0);
  assert.equal(reads, 0);
  assert.equal(state.size, 0);
  const readiness = {status: "structural_scan_only", items: [item(), item({id: OUTPUT2})]};
  const first = await runPreDueWeedRepair({STUDIO_MEDIA: bucket}, {...common, readiness});
  assert.equal(first.inspected, 1);
  assert.equal(first.stop_reason, "database_pressure");
  const second = await runPreDueWeedRepair({STUDIO_MEDIA: bucket}, {...common, readiness});
  assert.equal(second.reason, "predue_weed_pressure_backoff");
  assert.equal(reads, 1);
  assert.equal(second.output_writes, 0);
});

test("native IG carousel identity repair restamps Drive/4:5 clips and slide Drive ids", async () => {
  const slides = ["recSlide000000001", "recSlide000000002"];
  const urls = [
    "https://media.chicagoshining.com/studio/previews/lettered/recWeedFbStage001/0.jpg",
    "https://media.chicagoshining.com/studio/previews/lettered/recWeedFbStage001/1.jpg",
  ];
  const drives = ["driveSourceA", "driveSourceB"];
  const slideRow = (i) => ({
    airtable_record_id: slides[i - 1],
    current_order: i,
    updated_at: "2026-12-06T18:00:00.000Z",
    fields: {
      "Slide Number": i,
      "Current Order": i,
      "Platform Output": [OUTPUT],
      PO_Output_ID: [9101],
      Asset_4x5_File_URL: `https://drive.google.com/file/d/${drives[i - 1]}/view`,
      Asset_4x5_Public_URL: urls[i - 1],
      Asset_4x5_Public_Status: "Ready",
      IG_Public_Asset_URL: urls[i - 1],
      IG_Public_Asset_Status: "Ready",
      "Review Status": "Final Approved",
      Shared_Asset_Approved: true,
    },
  });
  const thin = {
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    selected_clip_count: 2,
    selected_assets: {
      source: "predue_weed_carousel_slides",
      selected_clips: urls.map((url, i) => ({ order: i + 1, url, src: url, slide_id: slides[i] })),
    },
    render_clip_list: { clips: urls.map((url, i) => ({ order: i + 1, url })), version: 1 },
    ig_carousel_error: "QA-IG-AP1C-NATIVE-PREFLIGHT: native_ig_gallery_manifest_incomplete QA-IG-AP1C-RETRY-FENCED: inspect exact slide identities before rearming.",
  };
  assert.equal(predueIgCarouselNativeIdentityIncomplete(thin), true);
  const reasons = [];
  appendPreDueWeedReasons(thin, reasons);
  assert.ok(reasons.includes("ig_carousel_native_identity_incomplete"));

  const rest = async (query) => {
    if (String(query).startsWith("carousel_slides?airtable_record_id=in.")) return [slideRow(1), slideRow(2)];
    throw new Error("unexpected " + query);
  };
  const identity = await predueNativeCarouselIdentity(slides, {
    rest, outputRecordId: OUTPUT, outputNumber: 9101, expectedCount: 2,
  });
  assert.equal(identity.ok, true);
  assert.equal(identity.clips[0].google_drive_file_id, "driveSourceA");
  assert.equal(identity.clips[0].aspect_ratio, "4:5");
  assert.equal(identity.slidePatches.length, 2);
  assert.equal(identity.slidePatches[0].fields["Google Drive File ID"], "driveSourceA");
  assert.equal(identity.slidePatches[0].fields["Approved For Final"], true);

  const e = entry({
    platform: "Instagram",
    type: "Instagram Carousel",
    bag: { "Carousel Slides": slides, IG_Carousel_Error_Message: thin.ig_carousel_error },
    row: thin,
  });
  e._predueNativeClips = identity.clips;
  const built = buildPreDueWeedPatch(e, item({
    reasons: ["ig_carousel_native_identity_incomplete"], platform: "Instagram",
  }), NOW);
  assert.equal(built.body.selected_assets.selected_clips[1].google_drive_file_id, "driveSourceB");
  assert.equal(Array.isArray(built.body.render_clip_list), true);
  assert.equal(built.body.ig_carousel_status, "Ready for Asset Prep");
  assert.equal(built.body.error_messages.IG_Carousel_Error_Message, "");
  assert.equal(built.body.scheduled_post_date, undefined);
});

test("native IG carousel identity repair refuses a Drive mismatch", async () => {
  const identity = await predueNativeCarouselIdentity(["recSlide000000001", "recSlide000000002"], {
    outputRecordId: OUTPUT,
    outputNumber: 9101,
    expectedCount: 2,
    rest: async () => ([
      {
        airtable_record_id: "recSlide000000001", current_order: 1, updated_at: "2026-12-06T18:00:00.000Z",
        fields: {
          "Slide Number": 1, "Current Order": 1, "Platform Output": [OUTPUT], PO_Output_ID: [9101],
          "Google Drive File ID": "driveSourceA",
          Asset_4x5_File_URL: "https://drive.google.com/file/d/otherSource/view",
          Asset_4x5_Public_URL: "https://media.chicagoshining.com/studio/previews/lettered/recWeedFbStage001/0.jpg",
          Asset_4x5_Public_Status: "Ready", IG_Public_Asset_Status: "Ready",
          "Review Status": "Final Approved", Shared_Asset_Approved: true,
        },
      },
      {
        airtable_record_id: "recSlide000000002", current_order: 2, updated_at: "2026-12-06T18:00:00.000Z",
        fields: {
          "Slide Number": 2, "Current Order": 2, "Platform Output": [OUTPUT], PO_Output_ID: [9101],
          Asset_4x5_File_URL: "https://drive.google.com/file/d/driveSourceB/view",
          Asset_4x5_Public_URL: "https://media.chicagoshining.com/studio/previews/lettered/recWeedFbStage001/1.jpg",
          Asset_4x5_Public_Status: "Ready", IG_Public_Asset_Status: "Ready",
          "Review Status": "Final Approved", Shared_Asset_Approved: true,
        },
      },
    ]),
  });
  assert.equal(identity.ok, false);
});

test("4874 pre-due cannot rearm a Facebook photo set with unresolved delivery",()=>{
  const tip=item({reasons:["ready_to_schedule_unarmed"]});
  const row={publish_status:"Ready to Schedule",fb_publish_status:"Photo Media Ready",
    publish_asset_url:"https://cdn.example/photo.jpg"};
  const type="Facebook Photo Set";
  assert.equal(preDueWeedRepairable(entry({type,row}),tip,NOW).ok,true);
  for (const bag of [{Publish_Error_Stage:"FB2R_RECONCILE"},{FB_Publish_Status:"Reconcile Pending"},
      {Publish_Error_Message:"native_gallery_existing_provider_media_requires_reconciliation"}]){
    const original=entry({type,row,bag});
    assert.deepEqual(preDueWeedRepairable(original,tip,NOW),{ok:false,reason:"fb_photo_reconciliation_required"});
    assert.equal(buildPreDueWeedPatch(original,tip,NOW),null);
  }
});
