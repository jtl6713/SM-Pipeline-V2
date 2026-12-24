import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { OWNER_CAROUSEL_APPROVALS as SPECS, OWNER_CAROUSEL_APPROVAL_EXPIRES, OWNER_CAROUSEL_APPROVAL_RECEIPT as RECEIPT,
  applyOwnerCarouselApprovals, approvedSlideUrl, ownerApprovalOutputBlock, ownerApprovalSlidesBlock } from "./owner-carousel-approval-4874.mjs";
import { leanReceiptExpectedTyped } from "./supabase-pipeline-reads.mjs";

const NOW = Date.parse("2026-12-24T18:00:00Z");
const ID = "recv9QTdtuK3pjdeg";
function fixture(id = ID) {
  const spec = SPECS[id];
  const clips = spec.slides.map(([, sha256], i) => ({ url: approvedSlideUrl(id, i), order: i + 1, sha256,
    google_drive_file_id: `drive-source-file-${id}-${i}`, media_asset_record_id: `recAAAAAAAAAAAA${String(i).padStart(2, "0")}` }));
  const row = { airtable_record_id: id, output_number: spec.number, platform: "Instagram", platform_output_type: "Instagram Carousel",
    studio_output_type: "Carousel", review_status: "Approved", output_status: "Approved for Publishing", publish_status: "Ready to Publish",
    do_not_publish: false, auto_publish_enabled: true, publish_hold_reason: null, publish_retry_eligible: false, test_run_id: null,
    published_at: null, platform_post_url: null, scheduled_post_date: "2026-12-22T20:05:00+00:00", ig_carousel_status: spec.status,
    output_caption: "Caption\n#Tag", selected_clip_count: clips.length, selected_assets: { selected_clips: clips }, render_clip_list: clips,
    updated_at: "2026-12-23T18:03:06+00:00", error_messages: {
      SM_Factory_Supabase_Approval_Receipt: { request_id: "3aefb1f7-9090-4eea-aef3-9dd1b39ef71b", approval_actor_record_id: "recaKAksAFrEv21RO",
        approved_at: spec.approved_at, output_record_id: id, actor_provenance: "authenticated_factory_submission" },
      SM_Scheduling_Approval_Preflight_v1: { signature: JSON.stringify([id, "Instagram", "Caption\n#Tag"]) },
      IG_Carousel_Error_Message: "native_ig_gallery_creative_approval_missing" } };
  const slides = spec.slides.map(([rid, sha], i) => ({ id: `uuid-${i}`, airtable_record_id: rid, current_order: i + 1,
    deleted_from_carousel: false, updated_at: `2026-12-22T20:06:1${i}+00:00`, fields: { "Is Cover": i === 0, PO_Output_ID: [spec.number],
      "Platform Output": [id], "Slide Number": i + 1, "Current Order": i + 1, "Review Status": "Final Approved", Shared_Asset_Approved: true,
      Asset_4x5_Public_Status: "Ready", "Final Image URL": clips[i].url, "Current Image URL": clips[i].url, Asset_4x5_Public_URL: clips[i].url,
      "Watermarked Image URL": clips[i].url, IG_Public_Asset_URL: clips[i].url, IG_Child_Container_ID: "",
      Asset_Family_Key: clips[i].media_asset_record_id, "Google Drive File ID": clips[i].google_drive_file_id,
      SM_4630_IG_Original_Drive_Provenance_v1: { public_sha256: sha } } }));
  return { row, slides };
}
function bucket() {
  const store = new Map(); let n = 0;
  return { async get(k) { const v = store.get(k); return v && { etag: v.etag, json: async () => JSON.parse(v.body), text: async () => v.body }; },
    async put(k, body, { onlyIf } = {}) { const v = store.get(k);
      if (onlyIf?.etagDoesNotMatch === "*" && v) return null; if (onlyIf?.etagMatches && v?.etag !== onlyIf.etagMatches) return null;
      const etag = `e${++n}`; store.set(k, { body: String(body), etag }); return { etag }; },
    async delete(k) { store.delete(k); } };
}
const env = () => ({ STUDIO_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test", STUDIO_MEDIA: bucket() });

test("the exact approved packages pass; every changed fact blocks", () => {
  for (const id of Object.keys(SPECS)) {
    const { row, slides } = fixture(id);
    assert.equal(ownerApprovalOutputBlock(row, NOW), null);
    assert.equal(ownerApprovalSlidesBlock(row, slides), null);
  }
  const cases = { identity: (r) => { r.output_number = 1; }, not_approved: (r) => { r.review_status = "Changes Requested"; },
    held: (r) => { r.publish_hold_reason = "hold"; }, provider_identity: (r) => { r.error_messages.IG_Carousel_Parent_Container_ID = "1"; },
    stage_changed: (r) => { r.ig_carousel_status = "Children Processing"; }, recently_active: (r) => { r.updated_at = "2026-12-24T17:59:00Z"; },
    approval_receipt: (r) => { r.error_messages.SM_Factory_Supabase_Approval_Receipt.approved_at = "2026-12-23T00:00:00Z"; },
    caption_changed: (r) => { r.output_caption = "New"; }, manifest_changed: (r) => { r.render_clip_list = [...r.render_clip_list].reverse(); },
    already_applied: (r) => { r.error_messages[RECEIPT] = {}; } };
  for (const [reason, change] of Object.entries(cases)) { const { row } = fixture(); change(row); assert.equal(ownerApprovalOutputBlock(row, NOW), reason); }
  const { row: held } = fixture(); held.do_not_publish = true; assert.equal(ownerApprovalOutputBlock(held, NOW), "held");
});
test("a replaced slide, existing child container or explicit rejection blocks", () => {
  for (const [reason, change] of [["slide_changed", (s) => { s[1].fields["Current Image URL"] = s[2].fields["Current Image URL"]; }],
    ["provider_child_exists", (s) => { s[0].fields.IG_Child_Container_ID = "9"; }],
    ["slide_decision_changed", (s) => { s[0].fields["Approved For Final"] = false; }], ["slide_set_changed", (s) => { s.pop(); }],
    ["native_gallery_public_image_or_manifest_mismatch", (s) => { s[1].fields["Final Image URL"] = s[3].fields["Final Image URL"]; }]]) {
    const { row, slides } = fixture(); change(slides); assert.equal(ownerApprovalSlidesBlock(row, slides), reason);
  }
});
test("changed public bytes stop before any write", async () => {
  const { row, slides } = fixture(); const writes = [];
  const rest = async (_e, path, options) => { if (options) writes.push(path);
    return path.includes("select=airtable_record_id&") ? [{ airtable_record_id: ID }] : path.startsWith("platform_outputs") ? [row] : slides; };
  const result = await applyOwnerCarouselApprovals(env(), { nowMs: NOW, rest, patchOutput: async () => { writes.push("output"); },
    fetcher: async () => new Response("other") });
  assert.deepEqual(result, [{ id: ID, outcome: "public_bytes_changed" }]); assert.deepEqual(writes, []);
});
test("applies the flag and the approved staging image, resumes a partial set, and never repeats", async () => {
  const { row, slides } = fixture(); const spec = SPECS[ID]; const saved = spec.slides.map((s) => [...s]);
  slides[1].fields["Watermarked Image URL"] = slides[1].fields.IG_Public_Asset_URL = approvedSlideUrl(ID, 3);
  const body = (url) => `image ${url}`;
  spec.slides.forEach((s, i) => { s[1] = createHash("sha256").update(body(approvedSlideUrl(ID, i))).digest("hex");
    for (const list of [row.selected_assets.selected_clips, row.render_clip_list]) list[i].sha256 = s[1];
    slides[i].fields.SM_4630_IG_Original_Drive_Provenance_v1.public_sha256 = s[1]; });
  let failOnce = true; const outputs = [];
  const rest = async (_e, path, options) => {
    if (options) { const s = slides.find((x) => path.includes(x.airtable_record_id));
      assert.ok(path.includes(encodeURIComponent(s.updated_at)), "compare-and-set");
      if (s === slides[2] && failOnce) { failOnce = false; return []; }
      s.fields = options.body.fields; s.updated_at = options.body.updated_at; return [{ id: s.id }]; }
    if (path.includes("select=airtable_record_id&")) return row.error_messages[RECEIPT] ? [] : [{ airtable_record_id: ID }];
    return path.startsWith("platform_outputs") ? [row] : slides; };
  const patchOutput = async (_e, path, o) => { leanReceiptExpectedTyped(path, o.scannedRow, o.body); outputs.push(o.body);
    row.error_messages = o.body.error_messages; row.ig_carousel_status = o.body.ig_carousel_status; return [{}]; };
  const run = { nowMs: NOW, rest, patchOutput, fetcher: async (url) => new Response(body(url)) };
  const e = env();
  try {
    assert.equal((await applyOwnerCarouselApprovals(e, run))[0].outcome, "slide_changed_during_write");
    assert.equal(outputs.length, 0, "a partial set leaves the output stopped");
    assert.equal((await applyOwnerCarouselApprovals(e, run))[0].outcome, "applied");
    assert.deepEqual(await applyOwnerCarouselApprovals(e, run), []);
  } finally { spec.slides.forEach((s, i) => { s[1] = saved[i][1]; }); }
  slides.forEach((s, i) => { assert.equal(s.fields["Approved For Final"], true);
    for (const key of ["Watermarked Image URL", "IG_Public_Asset_URL"]) assert.equal(s.fields[key], approvedSlideUrl(ID, i)); });
  assert.equal(slides[1].fields[RECEIPT].prior_staged_url, approvedSlideUrl(ID, 3));
  assert.deepEqual(Object.keys(outputs[0]).sort(), ["error_messages", "ig_carousel_status", "publish_retry_eligible", "updated_at"]);
  assert.equal(outputs[0].ig_carousel_status, "Ready for Asset Prep");
});
test("expired or switched off means no reads", async () => {
  const rest = async () => assert.fail("read");
  assert.deepEqual(await applyOwnerCarouselApprovals(env(), { nowMs: OWNER_CAROUSEL_APPROVAL_EXPIRES, rest }), []);
  assert.deepEqual(await applyOwnerCarouselApprovals({ ...env(), STUDIO_OWNER_CAROUSEL_APPROVAL: "false" }, { nowMs: NOW, rest }), []);
});
