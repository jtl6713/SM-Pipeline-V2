import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyOwnerSlideApprovals, SLIDE_APPROVALS, SLIDE_APPROVAL_EXPIRES, SLIDE_APPROVAL_RECEIPT,
  slideApprovalBlock, slideApprovalFingerprint } from "./owner-slide-approval-4874.mjs";

const NOW = Date.parse("2026-12-29T16:00:00Z"), ID = "recTestGallery001", NUMBER = 99001;
const url = (i) => `https://media.chicagoshining.com/studio/previews/lettered/${ID}/${i}.jpg`;
const drive = (i) => `drive-file-number-${i}`, family = (i) => `recFamily0000000${i}`;
const clips = () => [0, 1].map((i) => ({ url: url(i), order: i + 1, googleDriveFileId: drive(i), mediaAssetRecordId: family(i) }));
const output = (over = {}) => ({ airtable_record_id: ID, output_number: NUMBER, platform: "Facebook", platform_output_type: "Facebook Photo Set",
  review_status: "Approved", output_status: "Approved for Publishing", do_not_publish: false, publish_hold_reason: null, output_caption: "Caption",
  selected_clip_count: 2, selected_assets: { selected_clips: clips() }, render_clip_list: clips(), ...over });
const slide = (i, over = {}) => ({ id: `u${i}`, airtable_record_id: `recSlide${i}`, current_order: i + 1, deleted_from_carousel: false, updated_at: "2026-12-01T00:00:00Z",
  fields: { "Slide Number": i + 1, "Platform Output": [ID], PO_Output_ID: [NUMBER], "Final Image URL": url(i), Asset_4x5_Public_URL: url(i),
    Asset_4x5_Public_Status: "Ready", "Google Drive File ID": drive(i), Asset_Family_Key: family(i), Shared_Asset_Approved: true,
    "Review Status": "Final Approved", ...over } });

// The real list is frozen, so the behavior is tested on a copy of the module with one test entry.
async function testModule() {
  const mark = await slideApprovalFingerprint(output(), [slide(0), slide(1)]);
  const source = readFileSync(new URL("./owner-slide-approval-4874.mjs", import.meta.url), "utf8")
    .replace(/Object\.freeze\(\{[\s\S]*?\n\}\);/, `Object.freeze({ ${ID}: [${NUMBER}, "${mark}"] });`)
    .replace(/from "\.\//g, `from "${new URL("./", import.meta.url).href}`);
  return import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
}
const lock = () => { const map = new Map(); return {
  async head(k) { return map.get(k) || null; }, async get(k) { return map.get(k) || null; }, async delete(k) { map.delete(k); },
  async put(k, v) { const o = { etag: "1", customMetadata: {}, text: async () => String(v), json: async () => JSON.parse(v) }; map.set(k, o); return o; } }; };

test("the list is the owner's 64 posts, each once, with a fingerprint", () => {
  const rows = Object.entries(SLIDE_APPROVALS);
  assert.equal(rows.length, 64); assert.equal(new Set(rows.map(([, [n]]) => n)).size, 64);
  for (const [id, [n, mark]] of rows) { assert.match(id, /^rec[A-Za-z0-9]{14}$/); assert.ok(n > 8000); assert.match(mark, /^[a-f0-9]{24}$/); }
  for (const n of [9883, 10202, 10444, 13306, 13307, 10096]) assert.ok(!rows.some(([, [m]]) => m === n));
});

test("only the exact approved, unheld, unsent gallery passes", async () => {
  const { slideApprovalBlock: block } = await testModule(), both = [slide(0), slide(1)];
  assert.equal(await block(output(), both), null);
  assert.equal(await slideApprovalBlock(output(), both), "identity");
  assert.equal(await block(output({ review_status: "Review Sent" }), both), "not_approved");
  assert.equal(await block(output({ do_not_publish: true }), both), "held");
  assert.equal(await block(output({ publish_hold_reason: "Owner hold" }), both), "held");
  assert.equal(await block(output({ published_at: "2026-12-01" }), both), "send_evidence");
  assert.equal(await block(output({ fb_photos: "[1]" }), both), "send_evidence");
  assert.equal(await block(output({ output_caption: "New words" }), both), "content_changed");
  assert.equal(await block(output(), [slide(0), slide(1, { "Final Image URL": url(7) })]), "content_changed");
  assert.equal(await block(output(), [slide(0), slide(1, { "Approved For Final": false })]), "slide_decision_changed");
  assert.equal(await block(output(), [slide(0), slide(1, { "Review Status": "Rejected" })]), "slide_not_reviewed");
  assert.equal(await block(output(), [slide(0), slide(1, { FB_Photo_ID: "5" })]), "provider_child_exists");
});

test("it writes only the slide mark, once, and never the post", async () => {
  const { applyOwnerSlideApprovals: apply } = await testModule();
  const slides = [slide(0), slide(1)], writes = [];
  const rest = async (_env, path, init) => {
    if (path.startsWith("platform_outputs")) { assert.ok(!init); return [output()]; }
    if (!init) return slides;
    assert.equal(init.method, "PATCH"); assert.match(path, /updated_at=eq\./);
    const found = slides.find((s) => path.includes(`id=eq.${s.id}&`)); Object.assign(found, init.body); writes.push(found.id); return [{ id: found.id }];
  };
  const env = { STUDIO_MEDIA: lock(), SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k", STUDIO_WRITE_SOURCE: "supabase" };
  assert.deepEqual(await apply(env, { nowMs: NOW, rest }), [{ number: NUMBER, outcome: "approved" }]);
  assert.deepEqual(writes, ["u0", "u1"]);
  for (const s of slides) { assert.equal(s.fields["Approved For Final"], true); assert.ok(s.fields[SLIDE_APPROVAL_RECEIPT]); assert.equal(s.fields.Shared_Asset_Approved, true); }
  assert.deepEqual(await apply(env, { nowMs: NOW, rest }), []); assert.equal(writes.length, 2);
  assert.deepEqual(await applyOwnerSlideApprovals(env, { nowMs: SLIDE_APPROVAL_EXPIRES, rest }), []);
});

test("the worker runs it once a minute", () => {
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  assert.equal(worker.split("applyOwnerSlideApprovals(env)").length, 2);
});
