import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyOwnerGalleryRelease, galleryPhotos, galleryRecordId, galleryReleaseBlock, GALLERY_RELEASE_BLOCKED,
  GALLERY_RELEASE_EXPIRES, GALLERY_RELEASE_PLAN, GALLERY_RELEASE_RECEIPT } from "./owner-gallery-release-4874.mjs";
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";

const NOW = Date.parse("2026-12-28T14:00:00Z"), ids = Object.keys(GALLERY_RELEASE_PLAN);
const byNumber = (n) => ids.find((id) => GALLERY_RELEASE_PLAN[id].number === n);
const FACEBOOK = [10014, 10927, 10933, 10054, 10546, 10598, 10759, 10766, 10792, 10800, 10802];
const NOVEMBER = [10546, 10564, 10598, 10631, 10759, 10766, 10792, 10793, 10800, 10802, 10818];
const clip = (id, i, extra) => ({ order: i + 1, url: `https://media.chicagoshining.com/studio/previews/lettered/${id}/${i}.jpg`,
  aspect_ratio: "4:5", ...extra });
const proof = (plan) => ({
  ...(plan.nov ? { Studio_Overdue_UnsafeGallery_Hold_20261121: { reason: "missing slides", provider_calls_performed: 0 }, Studio_Publish_Dispatch_Count: 1 } : {}),
  ...(plan.refused ? { IG_Carousel_Error_Message: "AP1C child creation failed for slide 1. HTTP 401: Error validating access token", Studio_Publish_Dispatch_Count: 4 } : {}),
  ...(plan.parentFailed ? { IG_Carousel_Parent_Status: "Not Created", IG_Carousel_Parent_Response_JSON: "{\"error\":{\"code\":2}}", Studio_Publish_Dispatch_Count: 189 } : {}) });
const gallery = (id, over = {}) => {
  const plan = GALLERY_RELEASE_PLAN[id], fb = FACEBOOK.includes(plan.number), n = [...Array(plan.photos).keys()];
  const source = (i) => ({ mediaAssetRecordId: `recFAMILY0000000${i}`.slice(0, 17), googleDriveFileId: `drive-file-number-${plan.number}-${i}` });
  const older = plan.sources && n.map((i) => clip(id, i));
  return { airtable_record_id: id, output_number: plan.number, platform: fb ? "Facebook" : "Instagram",
    platform_output_type: fb ? "Facebook Photo Set" : "Instagram Carousel", output_status: "Approved for Publishing", review_status: "Approved",
    publish_status: "Ready to Publish", publish_method: "Automated", do_not_publish: false, auto_publish_enabled: false,
    published_at: null, platform_post_url: null, platform_publish_response: null, scheduled_post_date: plan.was,
    updated_at: "2026-12-18T15:21:49.048Z", publish_hold_reason: plan.hold, output_caption: plan.caption?.[0] ?? "Caption",
    // #10914 and #11044 keep the source ids only on the render list.
    selected_assets: { selected_clips: n.map((i) => clip(id, i, [10914, 11044].includes(plan.number) ? {} : source(i))) },
    render_clip_list: n.map((i) => clip(id, i, source(i))), selected_clip_count: plan.photos,
    error_messages: { Publish_Attempt_Count: 209, IG_Carousel_Retry_Count: 359, IG_Carousel_Error_Message: "AP0C found no C9 final slides for this output.",
      SM_Factory_Supabase_Approval_Receipt: { request_id: "keep", scheduled_for: plan.was }, ...proof(plan) },
    ...(NOVEMBER.includes(plan.number) ? { do_not_publish: true, publish_status: plan.nov ? "Ready to Schedule" : "Ready to Publish" } : {}),
    ...(older ? { selected_assets: { selected_clips: older }, render_clip_list: plan.existing ? { clips: older } : [...older].reverse() } : {}), ...over };
};
const jpeg = (width = 1080, height = 1350) => (url) => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255,
  width >> 8, width & 255, 3, ...new TextEncoder().encode(url)]);

function harness(rows, { slides = [], near = false, reserved = false, image = jpeg(), status = 200 } = {}) {
  const objects = new Map(), fence = new Set(); let etag = 0;
  const env = { STUDIO_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", STUDIO_MEDIA: {
    async get(key) { const o = objects.get(key); return o && { etag: o.etag, text: async () => o.body }; },
    async put(key, body) { const o = { body, etag: String(etag += 1) }; objects.set(key, o); return o; },
    async delete(key) { objects.delete(key); },
    async head(key) { return [...fence].some((id) => key.includes(id)) ? {} : null; } } };
  const rest = async (_env, query, options) => {
    if (query.startsWith("carousel_slides")) {
      if (options?.method === "POST") { slides.push(...options.body.map((s) => ({ id: s.airtable_record_id, updated_at: "u", ...s }))); return []; }
      if (options?.method === "PATCH") {
        const slide = slides.find((s) => query.includes(`id=eq.${encodeURIComponent(s.id)}&`));
        assert.match(query, /updated_at=eq\./); Object.assign(slide, options.body); return [{ id: slide.id }];
      }
      const number = Number(/%5B(\d+)%5D/.exec(query)[1]);
      return slides.filter((s) => !s.deleted_from_carousel && s.fields.PO_Output_ID[0] === number).map((s) => structuredClone(s));
    }
    const id = /airtable_record_id=eq\.(\w+)/.exec(query)?.[1], row = rows.find((r) => r.airtable_record_id === id);
    if (options?.method === "PATCH") {
      assert.match(query, /updated_at=eq\..*publish_hold_reason=(eq\.|is\.null)/); Object.assign(row, options.body); return [{ airtable_record_id: id }];
    }
    if (id) return [{ ...row }];
    if (query.includes("=neq.")) return near ? [{}] : [];
    return rows.filter((r) => !r.error_messages[GALLERY_RELEASE_RECEIPT] && !r.published_at)
      .map((r) => ({ airtable_record_id: r.airtable_record_id, publish_hold_reason: r.publish_hold_reason }));
  };
  const atomic = async (_env, args, steps) => {
    const plan = await steps.plan({ occupied_reservations: reserved
      ? [{ platform_output_record_id: "recOTHER", scheduled_iso: GALLERY_RELEASE_PLAN[args.platform_output_record_id].at }] : [] });
    await steps.write(plan, {}); assert.equal(await steps.verify(), plan.selectedIso); return {};
  };
  const fetcher = async (url) => new Response(image(url), { status });
  return { env, slides, fence, run: (at = NOW) => applyOwnerGalleryRelease(env, { nowMs: at, rest, atomic, fetcher,
    read: async (id) => ({ row: structuredClone(rows.find((r) => r.airtable_record_id === id)), profileId: "recT2rbKX3MF7cVFU",
      profileUuid: "3d0d5221-9e53-4513-972c-67b70963a97d", profileTimeZone: "America/New_York" }) }) };
}
const oldSlides = (id) => { const row = gallery(id), { number } = GALLERY_RELEASE_PLAN[id];
  return row.render_clip_list.map((c, i) => ({ id: `sb-native:2294:${number}:0${i + 1}`, airtable_record_id: `sb-native:2294:${number}:0${i + 1}`,
    current_order: i + 1, deleted_from_carousel: false, updated_at: "old", fields: { PO_Output_ID: [number], "Final Image URL": c.url, keep: 1 } })); };
const pairedSlides = (id) => [...Array(16).keys()].map((i) => ({ id: `pair${i}`, airtable_record_id: `pair${i}`, current_order: (i >> 1) + 1,
  deleted_from_carousel: false, updated_at: "old", fields: { PO_Output_ID: [GALLERY_RELEASE_PLAN[id].number], "Final Image URL": "old", keep: 1 } }));
const allOld = () => [...[10014, 11047, 10767, ...NOVEMBER].flatMap((n) => oldSlides(byNumber(n))), ...older10052(), ...pairedSlides(byNumber(10054))];
const older10052 = () => [...Array(8).keys()].map((i) => ({ id: `b${i}`, airtable_record_id: `b${i}`, current_order: i + 1, deleted_from_carousel: false,
  updated_at: "old", fields: { PO_Output_ID: [10052], keep: 1, "Final Image URL": `https://media.chicagoshining.com/studio/previews/lettered/${byNumber(10052)}/${i}.jpg` } }));

test("exactly the 28 galleries, in daytime, at least 90 minutes apart on one account", () => {
  assert.deepEqual(Object.values(GALLERY_RELEASE_PLAN).map((p) => p.number).sort((a, b) => a - b),
    [10014, 10052, 10054, 10546, 10564, 10598, 10631, 10759, 10766, 10767, 10792, 10793, 10800, 10802, 10818, 10908, 10910, 10914, 10923, 10927, 10928, 10930, 10933, 11039, 11042, 11044, 11047, 11099]);
  for (const { at } of Object.values(GALLERY_RELEASE_PLAN)) assert.ok([13, 15, 18].includes((new Date(at).getUTCHours() + 18) % 24));
  for (const { caption } of Object.values(GALLERY_RELEASE_PLAN)) if (caption) { assert.match(caption[0], /Chicago/); assert.doesNotMatch(caption[1], /Chicago/); assert.match(caption[1], /Miami/); }
});

test("every gallery gets complete slides, no hold, clean counters and its new date, then nothing more runs", async () => {
  const rows = ids.map((id) => gallery(id)), h = harness(rows, { slides: allOld() });
  for (let i = 0; i < 40; i += 1) for (const r of await h.run(NOW + i * 60000)) assert.equal(r.outcome, "moved", JSON.stringify(r));
  for (const row of rows) {
    const plan = GALLERY_RELEASE_PLAN[row.airtable_record_id], bag = row.error_messages;
    assert.equal(row.publish_hold_reason, null); assert.equal(row.scheduled_post_date, plan.at); assert.equal(row.studio_scheduled_at, plan.at);
    assert.equal(row.publish_status, "Ready to Schedule"); assert.equal(row.auto_publish_enabled, true);
    assert.equal(bag.Publish_Attempt_Count, 0); assert.equal(bag[GALLERY_RELEASE_RECEIPT].prior_attempts, 209);
    assert.equal(bag.SM_Factory_Supabase_Approval_Receipt.request_id, "keep"); assert.equal(bag.SM_Factory_Supabase_Approval_Receipt.scheduled_for, plan.at);
    assert.equal(row.output_caption, plan.caption?.[1] ?? "Caption");
    const own = h.slides.filter((s) => !s.deleted_from_carousel && s.fields.PO_Output_ID[0] === plan.number);
    assert.equal(own.length, plan.photos - (plan.drop?.length || 0));
    assert.deepEqual(inspectNativeGalleryPublicationPackage(row, own), { applicable: true, eligible: true, reason: "complete_linked_native_gallery", slide_count: own.length });
  }
  assert.deepEqual(await h.run(NOW + 3600000), []);
  assert.equal(h.slides.filter((s) => s.id.startsWith("pair") && s.deleted_from_carousel).length, 8);
  assert.equal(rows.find((r) => r.output_number === 10054).render_clip_list[5].googleDriveFileId, "18E8SBlGM4Kch2OIRN695lhUR4p_5kijZ");
  const flooded = rows.find((r) => r.output_number === 10927);
  assert.equal(flooded.selected_clip_count, 3); assert.ok(!JSON.stringify(flooded.render_clip_list).includes("/1.jpg"));
  assert.ok(h.slides.filter((s) => s.id.startsWith("sb-native")).every((s) => s.fields.keep === 1));
});

test("any other hold, date, caption, photo or provider evidence leaves the post alone", async () => {
  const id = byNumber(11042), bag = (more) => ({ error_messages: { ...gallery(id).error_messages, ...more } });
  const cases = { different_hold: { publish_hold_reason: "Owner hold" }, date_changed: { scheduled_post_date: "2027-01-01T00:00:00Z" },
    caption_changed: { output_caption: "New words" }, not_approved: { review_status: "Review Sent" }, photos_changed: { selected_clip_count: 3 },
    send_evidence: bag({ IG_Carousel_Parent_Container_ID: "1789" }) };
  for (const [reason, over] of Object.entries(cases)) assert.equal(galleryReleaseBlock(gallery(id, over), NOW), reason);
  for (const more of [{ Platform_Post_ID: "1" }, { FB_Photo_IDs_JSON: "[\"1\"]" }, { Studio_Publish_Dispatch_Count: 1 },
    { IG_Carousel_Parent_Response_JSON: "{\"error\":{}}" }]) assert.equal(galleryReleaseBlock(gallery(id, bag(more)), NOW), "send_evidence");
  assert.equal(galleryReleaseBlock(gallery(id, { published_at: "2026-12-01" }), NOW), "send_evidence");
  assert.equal(galleryReleaseBlock(gallery(id), Date.parse(GALLERY_RELEASE_PLAN[id].at)), "new_time_passed");
  const twice = gallery(id); twice.render_clip_list[1].googleDriveFileId = twice.render_clip_list[0].googleDriveFileId;
  twice.selected_assets.selected_clips[1].googleDriveFileId = twice.render_clip_list[0].googleDriveFileId;
  assert.equal(galleryPhotos(twice), null);
});

test("a taken slot, bad image, foreign slides or a started send stops before the post changes, and says why", async () => {
  const id = byNumber(11042);
  const stopped = async (options, reason, prepare = () => {}) => {
    const row = gallery(id), h = harness([row], options); prepare(h);
    const [result] = await h.run();
    assert.equal(result.error || result.outcome, reason); assert.equal(row.publish_hold_reason, GALLERY_RELEASE_PLAN[id].hold);
    assert.equal(row.scheduled_post_date, GALLERY_RELEASE_PLAN[id].was); assert.equal(row.error_messages[GALLERY_RELEASE_BLOCKED], reason);
    return h;
  };
  await stopped({ near: true }, "slot_taken");
  await stopped({ status: 404 }, "gallery_image_unavailable");
  await stopped({ image: jpeg(1080, 1920) }, "gallery_image_not_4x5");
  await stopped({ image: jpeg(800, 1000) }, "gallery_image_not_4x5");
  await stopped({}, "send_started", (h) => h.fence.add(id));
  await stopped({ slides: [{ id: "x", airtable_record_id: "recOTHER", current_order: 1, fields: { PO_Output_ID: [11042] } }] }, "other_slides_exist");
  await stopped({ slides: [{ id: "x", airtable_record_id: "recOTHER", current_order: 1, fields: { PO_Output_ID: [11042], IG_Child_Container_ID: "17" } }] }, "provider_child_exists");
  // The slot check runs after the slides are saved; a later run reuses them.
  const h = await stopped({ reserved: true }, "gallery_slot_reserved");
  assert.deepEqual(h.slides.map((s) => s.airtable_record_id), [1, 2, 3, 4].map((n) => galleryRecordId(11042, n)));
});

test("a run after saved slides finishes without making them twice; the list expires", async () => {
  const id = byNumber(11042), slides = [];
  await harness([gallery(id)], { slides, reserved: true }).run();
  const row = gallery(id), h = harness([row], { slides });
  assert.equal((await h.run())[0].outcome, "moved"); assert.equal(slides.length, 4);
  assert.deepEqual(await harness([gallery(id)]).run(GALLERY_RELEASE_EXPIRES), []);
});

test("the worker runs it once a minute and the expired slide fixer is gone", () => {
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.equal(worker.split("applyOwnerGalleryRelease(env)").length, 2); assert.ok(!worker.includes("applyOwnerCarouselSlides"));
});

test("a larger exact 4:5 photo is accepted", async () => {
  const [result] = await harness([gallery(byNumber(11042))], { image: jpeg(2160, 2700) }).run();
  assert.equal(result.outcome, "moved");
});

test("the November galleries are released only with their exact saved proof", () => {
  const block = (n, bag, over = {}) => galleryReleaseBlock(gallery(byNumber(n), { error_messages: { ...gallery(byNumber(n)).error_messages, ...bag }, ...over }), NOW);
  for (const n of [...NOVEMBER, 10767]) assert.equal(block(n, {}), null);
  assert.equal(block(10546, { Studio_Overdue_UnsafeGallery_Hold_20261121: null }), "send_evidence");
  assert.equal(block(10546, { FB_Photo_IDs_JSON: "[\"1\"]" }), "send_evidence");
  assert.equal(block(10546, {}, { publish_hold_reason: "Owner hold: wrong photos" }), "different_hold");
  assert.equal(block(10546, {}, { do_not_publish: false }), "different_hold");
  assert.equal(block(10631, { IG_Carousel_Error_Message: "timeout" }), "send_evidence");
  assert.equal(block(10767, { IG_Carousel_Parent_Status: "Created" }), "send_evidence");
  assert.equal(block(10767, { IG_Carousel_Parent_Container_ID: "17" }), "send_evidence");
  assert.equal(block(11042, { Studio_Publish_Dispatch_Count: 1 }), "send_evidence");
});

test("an expired Instagram container is dropped and kept only as history", async () => {
  const id = byNumber(10767), slides = oldSlides(id).map((s) => ({ ...s, fields: { ...s.fields, IG_Child_Container_ID: "181" } }));
  const row = gallery(id); assert.equal((await harness([row], { slides }).run())[0].outcome, "moved");
  assert.ok(slides.every((s) => s.fields.IG_Child_Container_ID === "" && s.fields[`${GALLERY_RELEASE_RECEIPT}_Prior_Child`] === "181"));
  assert.equal(row.error_messages.IG_Carousel_Parent_Response_JSON, ""); assert.equal(row.error_messages[GALLERY_RELEASE_RECEIPT].prior_dispatches, 189);
});
