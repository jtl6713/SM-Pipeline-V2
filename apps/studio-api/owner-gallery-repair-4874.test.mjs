import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { GALLERY_REPAIRS, GALLERY_REPAIR_EXPIRES } from "./owner-gallery-repair-4874.mjs";

const NOW = Date.parse("2026-12-29T18:00:00Z"), ID = "recTestGallery001", NUMBER = 99001;
const url = (i) => `https://media.chicagoshining.com/studio/previews/lettered/${ID}/${i}.jpg`;
const drive = (i) => `drive-file-number-${i}`, family = (i) => `recFamily0000000${i}`;
const clips = () => [0, 1].map((i) => ({ url: url(i), order: i + 1, aspect_ratio: "4:5", googleDriveFileId: drive(i), mediaAssetRecordId: family(i) }));
const output = (over = {}, bag = {}) => ({ airtable_record_id: ID, output_number: NUMBER, platform: "Instagram", platform_output_type: "Instagram Carousel",
  review_status: "Approved", output_status: "Approved for Publishing", do_not_publish: false, publish_hold_reason: null, output_caption: "Caption",
  scheduled_post_date: "2027-01-10T18:00:00Z", updated_at: "u", ig_carousel_status: "Assets Ready", selected_clip_count: 2,
  selected_assets: { selected_clips: clips() }, render_clip_list: clips(),
  error_messages: { Review_Decision_At: "2026-11-10", IG_Carousel_Error_Message: "image_url is required", IG_Carousel_Retry_Count: 1, keep: 1, ...bag }, ...over });
const slide = (i, order = i + 1, over = {}) => ({ id: `u${i}-${order}-${Object.keys(over).length}`, airtable_record_id: `recSlide${i}${order}`, current_order: order,
  deleted_from_carousel: false, updated_at: "2026-12-01T00:00:00Z",
  fields: { "Slide Number": order, PO_Output_ID: [NUMBER], "Final Image URL": url(i), Asset_4x5_File_URL: `https://drive.google.com/file/d/${drive(order - 1)}/view`, kept: "yes", ...over } });
const jpeg = (body) => new Uint8Array([255, 216, 255, 192, 0, 17, 8, 1350 >> 8, 1350 & 255, 1080 >> 8, 1080 & 255, 3, ...new TextEncoder().encode(body)]);

// The real list is frozen, so behavior is tested on a copy of the module with one test entry.
async function load(row, slides, extra = "") {
  const source = (mark) => readFileSync(new URL("./owner-gallery-repair-4874.mjs", import.meta.url), "utf8")
    .replace(/(GALLERY_REPAIRS = )Object\.freeze\(\{[\s\S]*?\n\}\);/, `$1Object.freeze({ ${ID}: { number: ${NUMBER}, mark: "${mark}"${extra} } });`)
    .replace(/from "\.\//g, `from "${new URL("./", import.meta.url).href}`);
  const open = (mark) => import(`data:text/javascript;base64,${Buffer.from(source(mark)).toString("base64")}`);
  return open(await (await open("x")).repairFingerprint(row, slides));
}
function harness(row, slides, { image = jpeg, status = 200 } = {}) {
  const locks = new Map(), writes = [];
  const env = { STUDIO_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", STUDIO_MEDIA: {
    async head(k) { return locks.get(k) || null; }, async get(k) { return locks.get(k) || null; }, async delete(k) { locks.delete(k); },
    async put(k, v) { const o = { etag: "1", customMetadata: {}, text: async () => String(v), json: async () => JSON.parse(v) }; locks.set(k, o); return o; } } };
  const rest = async (_env, path, options) => {
    if (path.startsWith("platform_outputs")) {
      if (options) {
        assert.equal(options.method, "PATCH"); assert.match(path, /updated_at=eq\..*published_at=is\.null.*do_not_publish=eq\.false/);
        for (const key of ["scheduled_post_date", "output_caption", "publish_status", "publish_hold_reason", ...(row.selected_assets ? ["selected_assets"] : [])]) assert.ok(!(key in options.body));
        Object.assign(row, options.body); return [{ airtable_record_id: ID }];
      }
      return path.includes("=in.(") ? (row.error_messages.Studio_Owner_Gallery_Repair_20261229 ? [] : [{ airtable_record_id: ID }]) : [structuredClone(row)];
    }
    if (options?.method === "POST") { slides.push(...options.body.map((s) => ({ id: s.airtable_record_id, updated_at: "u", ...s }))); return []; }
    if (options) { assert.match(path, /updated_at=eq\./); const s = slides.find((x) => path.includes(`id=eq.${x.id}&`)); Object.assign(s, options.body); writes.push(s.id); return [{ id: s.id }]; }
    return slides.filter((s) => !s.deleted_from_carousel).map((s) => structuredClone(s));
  };
  return { writes, run: (m, nowMs = NOW) => m.applyOwnerGalleryRepair(env, { nowMs, rest, fetcher: async (u) => new Response(image(u), { status }) }) };
}
const live = (slides) => slides.filter((s) => !s.deleted_from_carousel);

test("the list is the 27 repairable galleries; only the owner's three are cleared", () => {
  const numbers = Object.values(GALLERY_REPAIRS).map((p) => p.number);
  assert.equal(numbers.length, 27); assert.equal(new Set(numbers).size, 27);
  for (const { mark } of Object.values(GALLERY_REPAIRS)) assert.match(mark, /^[a-f0-9]{24}$/);
  assert.deepEqual(Object.values(GALLERY_REPAIRS).filter((p) => p.cleared).map((p) => p.number).sort(), [8803, 9859, 9954]);
  for (const n of [7997, 7999, 10096, 13306, 13307]) assert.ok(!numbers.includes(n));
});

test("slides get their source ids and the approval; date, caption and photos stay", async () => {
  const row = output(), slides = [slide(0), slide(1)], m = await load(row, slides), h = harness(row, slides);
  const before = JSON.stringify([row.scheduled_post_date, row.output_caption, row.selected_assets, row.render_clip_list]);
  assert.deepEqual(await h.run(m), [{ number: NUMBER, outcome: "repaired" }]);
  for (const [i, { fields: f }] of slides.entries()) {
    assert.equal(f["Approved For Final"], true); assert.equal(f["Google Drive File ID"], drive(i)); assert.equal(f.Asset_Family_Key, family(i));
    assert.equal(f.IG_Public_Asset_URL, url(i)); assert.equal(f.kept, "yes");
  }
  assert.equal(JSON.stringify([row.scheduled_post_date, row.output_caption, row.selected_assets, row.render_clip_list]), before);
  assert.equal(row.ig_carousel_status, "Ready for Asset Prep"); assert.equal(row.error_messages.IG_Carousel_Error_Message, ""); assert.equal(row.error_messages.keep, 1);
  assert.deepEqual(await h.run(m), []);
});

test("missing slides are made; doubled slides are retired, keeping the right image", async () => {
  const none = [], a = output(); await harness(a, none).run(await load(a, none));
  assert.deepEqual(none.map((s) => [s.current_order, s.fields["Final Image URL"]]), [[1, url(0)], [2, url(1)]]);
  const row = output(), slides = [slide(1, 1), slide(0, 1), slide(1, 2), slide(1, 2, { other: 1 })];
  assert.equal((await harness(row, slides).run(await load(row, slides)))[0].outcome, "repaired");
  assert.deepEqual(live(slides).map((s) => [s.current_order, s.fields["Final Image URL"]]), [[1, url(0)], [2, url(1)]]); assert.equal(live(slides)[0].id, slides[1].id);
});

test("any change, hold, send evidence or bad image stops it before a write", async () => {
  const stopped = async (reason, change, options) => {
    const row = output(), slides = [slide(0), slide(1)], m = await load(row, slides); change?.(row, slides);
    const h = harness(row, slides, options), [result] = await h.run(m);
    assert.equal(result.error || result.outcome, reason); assert.equal(h.writes.length, 0); assert.ok(!row.error_messages.Studio_Owner_Gallery_Repair_20261229);
  };
  await stopped("held", (r) => { r.publish_hold_reason = "Owner hold"; }); await stopped("held", (r) => { r.do_not_publish = true; });
  await stopped("not_approved", (r) => { r.error_messages.Review_Decision_At = null; });
  await stopped("send_evidence", (r) => { r.error_messages.FB_Photo_IDs_JSON = "[\"1\"]"; });
  await stopped("send_evidence", (r) => { r.published_at = "2026-12-29"; });
  await stopped("provider_parent_exists", (r) => { r.error_messages.IG_Carousel_Parent_Container_ID = "17"; });
  await stopped("provider_child_exists", (_r, s) => { s[0].fields.IG_Child_Container_ID = "17"; });
  await stopped("due_now", (r) => { r.scheduled_post_date = new Date(NOW).toISOString(); });
  await stopped("content_changed", (r) => { r.output_caption = "New"; });
  await stopped("content_changed", (_r, s) => { s[1].fields["Final Image URL"] = url(7); });
  await stopped("gallery_image_unavailable", null, { status: 404 });
  await stopped("duplicate_image", null, { image: () => jpeg("same") });
});

test("an expired Instagram draft is cleared and kept as history; the list expires", async () => {
  const row = output({}, { IG_Carousel_Parent_Container_ID: "179" }), slides = [slide(0, 1, { IG_Child_Container_ID: "5" }), slide(1, 2, { IG_Child_Container_ID: "6" })];
  const m = await load(row, slides, ', parent: "179"'), h = harness(row, slides);
  assert.deepEqual(await h.run(m, GALLERY_REPAIR_EXPIRES), []); assert.equal((await h.run(m))[0].outcome, "repaired");
  assert.equal(row.error_messages.IG_Carousel_Parent_Container_ID, ""); assert.equal(row.error_messages.Studio_Owner_Gallery_Repair_20261229.prior_parent, "179");
  assert.deepEqual(slides.map((s) => s.fields.IG_Child_Container_ID), ["", ""]);
});

test("a post the owner cleared gets its photo list back, his decision, and fresh Facebook uploads", async () => {
  const lost = { platform: "Facebook", platform_output_type: "Facebook Photo Set", ig_carousel_status: null, fb_publish_status: "Creating Photo Media",
    selected_assets: null, render_clip_list: null };
  const bag = { Review_Decision_At: null, FB_Photo_IDs_JSON: "[\"1\",\"2\"]", Publish_Locked_By: "FB1" };
  const uploads = () => [slide(0, 1, { FB_Photo_ID: "1", FB_Photo_Status: "Ready" }), slide(1, 2, { FB_Photo_ID: "2", FB_Photo_Status: "Ready" })];
  const extra = `, cleared: true, sources: [["${family(0)}", "${drive(0)}", "A-1"], ["${family(1)}", "${drive(1)}", "A-2"]]`;
  const row = output(lost, bag), slides = uploads(), m = await load(row, slides, extra);
  assert.deepEqual(await harness(row, slides).run(m), [{ number: NUMBER, outcome: "repaired" }]);
  assert.deepEqual(row.render_clip_list.map((c) => [c.order, c.url, c.assetName, c.mediaAssetRecordId]), [[1, url(0), "A-1", family(0)], [2, url(1), "A-2", family(1)]]);
  assert.equal(row.error_messages.FB_Photo_IDs_JSON, ""); assert.equal(row.error_messages.Publish_Locked_By, "");
  assert.equal(row.error_messages.Review_Decision_At, "2026-12-29T16:21:00Z"); assert.equal(row.error_messages.Studio_Owner_Gallery_Repair_20261229.prior_photo_ids, bag.FB_Photo_IDs_JSON);
  for (const s of slides) { assert.equal(s.fields["Approved For Final"], true); assert.ok(!Object.keys(s.fields).some((k) => k.startsWith("FB_Photo_"))); }
  // A real post id still stops it.
  const posted = output(lost, { ...bag, Platform_Post_ID: "9" }), kept = uploads();
  assert.equal((await harness(posted, kept).run(m))[0].outcome, "send_evidence"); assert.equal(kept[0].fields.FB_Photo_ID, "1");
});

test("the worker runs it once a minute and the finished slide approval is gone", () => {
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.equal(worker.split("applyOwnerGalleryRepair(env)").length, 2); assert.ok(!worker.includes("applyOwnerSlideApprovals"));
  assert.ok(!existsSync(new URL("./owner-slide-approval-4874.mjs", import.meta.url)));
});
