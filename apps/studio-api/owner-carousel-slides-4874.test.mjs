import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { OWNER_CAROUSEL_SLIDES as SPECS, OWNER_CAROUSEL_SLIDES_EXPIRES, OWNER_CAROUSEL_SLIDES_RECEIPT as RECEIPT,
  applyOwnerCarouselSlides, approvedPhotos, jpegSize, ownerSlidesOutputBlock, planExistingSlides } from "./owner-carousel-slides-4874.mjs";
import { leanReceiptExpectedTyped } from "./supabase-pipeline-reads.mjs";

const TIMES = "recsYqtsmJS8rRwdN", METRO = "recBTUeE8dvkZZ3A9";
const TODAY = Date.parse("2026-12-24T20:05:00Z"), TOMORROW = Date.parse("2026-12-25T15:05:00Z");
const url = (id, i) => `https://media.chicagoshining.com/studio/previews/lettered/${id}/${i}.jpg`;
const CAPTION = "Caption\n\n#Tag";
const jpeg = (seed, w = 1080, h = 1350) => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1,
  0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 17, 0, ...Buffer.from(seed)]);

function setup(id) {
  const spec = SPECS[id];
  const snake = spec.photos.map(([f, d], i) => ({ url: url(id, i), src: url(id, i), order: i + 1, media_asset_record_id: f, google_drive_file_id: d, aspect_ratio: "4:5" }));
  const camel = spec.photos.map(([f, d], i) => ({ url: url(id, i), src: url(id, i), order: i + 1, mediaAssetRecordId: f, googleDriveFileId: d }));
  const row = { airtable_record_id: id, output_number: spec.number, platform: "Instagram", platform_output_type: "Instagram Carousel",
    studio_output_type: "Carousel", review_status: "Approved", output_status: "Approved for Publishing", publish_status: "Ready to Publish",
    do_not_publish: false, auto_publish_enabled: true, publish_hold_reason: null, publish_retry_eligible: false, test_run_id: null,
    published_at: null, platform_post_url: null, scheduled_post_date: "2026-12-22T01:07:00+00:00", ig_carousel_status: "Preparing Assets",
    output_caption: CAPTION, selected_clip_count: 4, render_clip_list: camel, updated_at: "2026-12-22T00:57:07.902+00:00",
    selected_assets: { authority: "studio_owner_uploaded_exact_source", selected_clips: snake },
    error_messages: { SM_Factory_Supabase_Approval_Receipt: { approved_at: spec.approved_at }, Publish_Locked_At: "2026-12-23T00:09:15Z",
      Publish_Locked_By: "AP0C", Publish_Error_Stage: "FB_STORY_NO_MEDIA", IG_Carousel_Retry_Count: 1316 } };
  const slides = [], log = [], store = new Map(); let n = 0;
  const env = { STUDIO_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", STUDIO_MEDIA: {
    async get(k) { const v = store.get(k); return v && { etag: v.etag, text: async () => v.body }; },
    async put(k, body) { const v = { body: String(body), etag: `e${n += 1}` }; store.set(k, v); return v; },
    async delete(k) { store.delete(k); } } };
  const rest = async (_e, path, options) => {
    if (options?.method === "POST") { log.push("slides"); options.body.forEach((s, i) => slides.push({ id: `u${i}`, ...s })); return options.body; }
    if (options?.method === "PATCH") { log.push("trim"); assert.ok(path.includes(encodeURIComponent(row.updated_at)), "compare-and-set");
      assert.ok(!("error_messages" in options.body)); Object.assign(row, options.body); return [{ airtable_record_id: id }]; }
    if (path.startsWith("carousel_slides")) return slides.map((s) => ({ ...s }));
    if (path.includes("in.(")) return !row.error_messages[RECEIPT] && path.includes(id) ? [{ airtable_record_id: id }] : [];
    return [structuredClone(row)];
  };
  const patchOutput = async (_e, path, o) => { log.push("output"); leanReceiptExpectedTyped(path, o.scannedRow, o.body);
    Object.assign(row, o.body); return [{}]; };
  const fetched = [];
  const fetcher = async (u) => { fetched.push(u); return new Response(jpeg(u), { headers: { "Last-Modified": "Fri, 21 Nov 2026 00:00:00 GMT" } }); };
  return { env, row, slides, log, fetched, run: { rest, patchOutput, fetcher } };
}
async function withCaption(id, fn) {
  const saved = SPECS[id].caption_sha256;
  SPECS[id].caption_sha256 = createHash("sha256").update(CAPTION).digest("hex");
  try { return await fn(); } finally { SPECS[id].caption_sha256 = saved; }
}

test("#11057 gets its four approved slides and returns to normal preparation, once", () => withCaption(TIMES, async () => {
  const s = setup(TIMES);
  assert.deepEqual(await applyOwnerCarouselSlides(s.env, { nowMs: TODAY, ...s.run }), [{ id: TIMES, outcome: "applied" }]);
  assert.deepEqual(s.log, ["slides", "output"]);
  assert.deepEqual(s.slides.map((x) => x.fields["Final Image URL"]), [0, 1, 2, 3].map((i) => url(TIMES, i)));
  assert.ok(s.slides.every((x) => x.airtable_record_id.length === 17));
  assert.equal(s.row.ig_carousel_status, "Ready for Asset Prep");
  assert.equal(s.row.error_messages.Publish_Error_Stage, "");
  assert.equal(s.row.error_messages.IG_Carousel_Retry_Count, 1316);
  assert.equal(s.row.scheduled_post_date, "2026-12-22T01:07:00+00:00");
  assert.deepEqual(await applyOwnerCarouselSlides(s.env, { nowMs: TODAY, ...s.run }), []);
}));

test("#10926 waits for Dec 25, then posts images 1, 3 and 4 and never the flooded street", () => withCaption(METRO, async () => {
  const s = setup(METRO);
  assert.deepEqual(await applyOwnerCarouselSlides(s.env, { nowMs: TODAY, ...s.run }), []);
  assert.deepEqual(await applyOwnerCarouselSlides(s.env, { nowMs: TOMORROW, ...s.run }), [{ id: METRO, outcome: "applied" }]);
  assert.deepEqual(s.log, ["trim", "slides", "output"]);
  const wanted = [0, 2, 3].map((i) => url(METRO, i));
  assert.deepEqual(s.fetched, wanted);
  assert.deepEqual(s.slides.map((x) => x.fields["Final Image URL"]), wanted);
  for (const clips of [s.row.selected_assets.selected_clips, s.row.render_clip_list]) {
    assert.deepEqual(clips.map((c) => c.url), wanted);
    assert.deepEqual(clips.map((c) => c.order), [1, 2, 3]);
  }
  assert.equal(s.row.selected_clip_count, 3);
  const { [RECEIPT]: receipt, ...rest } = s.row.error_messages;
  assert.deepEqual(receipt.declined, [url(METRO, 1)]);
  assert.ok(!JSON.stringify(rest).includes(url(METRO, 1)));
}));

test("a photo replaced after the review, or the wrong shape, stops before any write", () => withCaption(TIMES, async () => {
  for (const [outcome, response] of [["image_not_the_reviewed_one", () => new Response(jpeg("x"), { headers: { "Last-Modified": "Thu, 24 Dec 2026 19:30:00 GMT" } })],
    ["image_not_the_reviewed_one", () => new Response(jpeg("x"))], ["image_unavailable", () => new Response("", { status: 404 })],
    ["image_not_4x5", () => new Response(jpeg("x", 1080, 1920), { headers: { "Last-Modified": "Fri, 21 Nov 2026 00:00:00 GMT" } })]]) {
    const s = setup(TIMES);
    assert.equal((await applyOwnerCarouselSlides(s.env, { nowMs: TODAY, ...s.run, fetcher: async () => response() }))[0].outcome, outcome);
    assert.deepEqual(s.log, []);
  }
}));

test("changed captions, other slides and changed outputs are refused", async () => {
  const c = setup(TIMES);
  assert.equal((await applyOwnerCarouselSlides(c.env, { nowMs: TODAY, ...c.run }))[0].outcome, "caption_changed");
  await withCaption(TIMES, async () => {
    const s = setup(TIMES); s.slides.push({ airtable_record_id: "recAAAAAAAAAAAAAA", fields: {} });
    assert.equal((await applyOwnerCarouselSlides(s.env, { nowMs: TODAY, ...s.run }))[0].outcome, "other_slides_exist");
    assert.deepEqual(s.log, []);
  });
  const cases = { identity: (r) => { r.output_number = 1; }, not_approved: (r) => { r.review_status = "Changes Requested"; },
    held: (r) => { r.do_not_publish = true; }, provider_identity: (r) => { r.error_messages.IG_Carousel_Parent_Container_ID = "1"; },
    stage_changed: (r) => { r.ig_carousel_status = "Children Processing"; },
    recently_active: (r) => { r.error_messages.Publish_Locked_At = "2026-12-24T20:00:00Z"; },
    manifest_changed: (r) => { r.render_clip_list = [...r.render_clip_list].reverse(); }, already_applied: (r) => { r.error_messages[RECEIPT] = {}; } };
  for (const [reason, change] of Object.entries(cases)) { const { row } = setup(TIMES); change(row); assert.equal(ownerSlidesOutputBlock(row, TODAY), reason); }
  assert.equal(ownerSlidesOutputBlock(setup(TIMES).row, TODAY), null);
});

test("the switch and the expiry mean no reads", async () => {
  const s = setup(TIMES), rest = async () => assert.fail("read");
  assert.deepEqual(await applyOwnerCarouselSlides(s.env, { nowMs: OWNER_CAROUSEL_SLIDES_EXPIRES, rest }), []);
  assert.deepEqual(await applyOwnerCarouselSlides({ ...s.env, STUDIO_OWNER_CAROUSEL_SLIDES: "false" }, { nowMs: TODAY, rest }), []);
  assert.deepEqual(jpegSize(jpeg("x")), { height: 1350, width: 1080 });
  assert.equal(approvedPhotos(METRO).length, 3);
});

const BRIDGES = "recCTTweNSIWJad5Y", GATE = "recszcM5zly2nnoOY";
/** The stored shape: #10459 has two records per photo, some naming a neighbour's image. */
function existing(id) {
  const s = setup(id), spec = SPECS[id], n = spec.photos.length;
  s.row.selected_clip_count = n;
  s.row.error_messages.Review_Decision_At = spec.decided_at;
  if (id === BRIDGES) {
    Object.assign(s.row, { platform: "Facebook", platform_output_type: "Facebook Photo Set", studio_output_type: "Multi-Image Post",
      ig_carousel_status: null, updated_at: "2026-12-24T20:04:00Z" });
    s.row.error_messages = { Review_Decision_At: spec.decided_at, FB_Publish_Status: "Ready for Assets", Publish_Attempt_Count: 0,
      Publish_Error_Message: "source_location_mismatch", Publish_Error_Stage: "source_location_mismatch" };
  } else Object.assign(s.row, { ig_carousel_status: "Retry Pending" });
  let k = 0;
  spec.photos.forEach(([, drive], i) => { for (let c = 0; c < spec.existing; c += 1) { k += 1;
    const image = url(id, id === BRIDGES && i < 4 ? i * 2 + c : i);
    s.slides.push({ id: `u${k}`, airtable_record_id: `recSlide${String(k).padStart(9, "0")}`, current_order: i + 1, deleted_from_carousel: false,
      updated_at: "2026-11-13T17:52:22.197122+00:00", fields: { "Is Cover": i === 0, PO_Output_ID: [spec.number], "Platform Output": [id],
        "Slide Number": i + 1, "Current Order": i + 1, "Review Status": "Final Approved", Shared_Asset_Approved: true, Asset_4x5_Public_Status: "Ready",
        "Final Image URL": image, "Current Image URL": image, Asset_4x5_Public_URL: image, "Watermarked Image URL": image,
        Asset_4x5_File_URL: `https://drive.google.com/file/d/${drive}/view?usp=drivesdk` } }); } });
  const base = s.run.rest;
  s.run.rest = async (e, path, options) => {
    if (path.startsWith("carousel_slides?id=eq.") && options?.method === "PATCH") {
      const slide = s.slides.find((x) => path.includes(`id=eq.${x.id}&`));
      assert.ok(path.includes(encodeURIComponent(slide.updated_at)), "compare-and-set");
      s.log.push(options.body.deleted_from_carousel ? "retire" : "correct"); Object.assign(slide, options.body); return [{ id: slide.id }];
    }
    const rows = await base(e, path, options);
    return path.startsWith("carousel_slides") ? structuredClone(rows).filter((x) => !x.deleted_from_carousel) : rows;
  };
  return s;
}

test("#10459 keeps one record per photo in order and retires the eight extras last", () => withCaption(BRIDGES, async () => {
  const s = existing(BRIDGES);
  assert.equal(s.slides.length, 16);
  assert.deepEqual(await applyOwnerCarouselSlides(s.env, { nowMs: TODAY, ...s.run }), [{ id: BRIDGES, outcome: "applied" }]);
  assert.deepEqual(s.log, [...Array(8).fill("correct"), ...Array(8).fill("retire"), "output"]);
  const live = s.slides.filter((x) => !x.deleted_from_carousel);
  assert.deepEqual(live.map((x) => x.fields["Final Image URL"]), [0, 1, 2, 3, 4, 5, 6, 7].map((i) => url(BRIDGES, i)));
  assert.ok(live.every((x) => x.fields["Approved For Final"] === true && !("IG_Public_Asset_URL" in x.fields)));
  assert.equal(s.row.error_messages.Publish_Error_Message, "");
  assert.equal(s.row.ig_carousel_status, null);
  assert.deepEqual(await applyOwnerCarouselSlides(s.env, { nowMs: TODAY, ...s.run }), []);
}));

test("#9278 waits for Dec 26, then gains its source references and final approval", () => withCaption(GATE, async () => {
  const s = existing(GATE);
  assert.deepEqual(await applyOwnerCarouselSlides(s.env, { nowMs: TOMORROW, ...s.run }), []);
  assert.deepEqual(await applyOwnerCarouselSlides(s.env, { nowMs: Date.parse("2026-12-26T17:35:00Z"), ...s.run }), [{ id: GATE, outcome: "applied" }]);
  assert.deepEqual(s.log, [...Array(4).fill("correct"), "output"]);
  assert.deepEqual(s.slides.map((x) => x.fields["Google Drive File ID"]), SPECS[GATE].photos.map(([, d]) => d));
  assert.equal(s.row.ig_carousel_status, "Ready for Asset Prep");
}));

test("existing slides that changed, were sent or name another photo are refused untouched", () => withCaption(BRIDGES, async () => {
  for (const [block, change] of [["slide_changed", (x) => { x[3].fields.Asset_4x5_File_URL = x[0].fields.Asset_4x5_File_URL; }],
    ["slide_changed", (x) => { x[0].fields["Approved For Final"] = false; }], ["provider_child_exists", (x) => { x[5].fields.FB_Photo_ID = "1"; }],
    ["slide_set_changed", (x) => { x.splice(0, 2); }], ["slide_set_changed", (x) => { x[0].current_order = 9; }]]) {
    const s = existing(BRIDGES); change(s.slides);
    assert.equal(planExistingSlides(s.row, s.slides).block, block);
    assert.equal((await applyOwnerCarouselSlides(s.env, { nowMs: TODAY, ...s.run }))[0].outcome, block);
    assert.deepEqual(s.log, []);
  }
  const locked = existing(BRIDGES).row; locked.error_messages.Publish_Locked_By = "FB0";
  assert.equal(ownerSlidesOutputBlock(locked, TODAY), "stage_changed");
}));
