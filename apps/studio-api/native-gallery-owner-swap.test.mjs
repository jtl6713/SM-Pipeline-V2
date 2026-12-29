import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { finalizeNycOwnerGalleryOnFactoryClick as finalize, OWNER_SWAP, preflightNycOwnerGalleryApproval as preflight } from "./native-gallery-package-guard.mjs";

const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test" }, ID = "recAAAAAAAAAAAAAA";
const bytes = (i) => new Uint8Array([255, 216, 255, i]), sha = (i) => createHash("sha256").update(bytes(i)).digest("hex");
const url = (i) => `https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/${ID}/${sha(i)}.jpg`;
const clip = (i) => ({ order: i + 1, url: url(i), googleDriveFileId: `drive-file-number-${i}`, mediaAssetRecordId: `recBBBBBBBBBBBBB${i}` });
const post = (over = {}) => ({ airtable_record_id: ID, output_number: 7997, platform: "Instagram", platform_output_type: "Instagram Carousel", studio_output_type: "Carousel",
  output_status: "Ready for Review", review_status: "Review Sent", published_at: null, selected_clip_count: 2, selected_assets: { selected_clips: [clip(0), clip(1)] },
  render_clip_list: [clip(0), clip(1)], error_messages: { [OWNER_SWAP]: { prepared_at: "2026-12-29T17:00:00Z", slides: [sha(0), sha(1)] } }, ...over });
const slides = () => [0, 1].map((i) => ({ id: `a0000000-0000-4000-8000-00000000000${i}`, airtable_record_id: `recCCCCCCCCCCCCC${i}`, current_order: i + 1,
  deleted_from_carousel: false, updated_at: "2026-12-29T17:00:00Z", fields: { "Slide Number": i + 1, "Platform Output": [ID], PO_Output_ID: [7997],
    "Final Image URL": url(i), Asset_4x5_Public_URL: url(i), Asset_4x5_Public_Status: "Ready", "Google Drive File ID": clip(i).googleDriveFileId,
    Asset_Family_Key: clip(i).mediaAssetRecordId, "Review Status": "Review Sent", Shared_Asset_Approved: false, "Approved For Final": false, [OWNER_SWAP]: { sha256: sha(i) } } }));

async function withStore(rows, run, image = bytes) {
  const original = globalThis.fetch; let writes = 0;
  globalThis.fetch = async (target, options = {}) => {
    const path = String(target);
    if (path.startsWith("https://media.")) return new Response(image(path === url(0) ? 0 : 1), { headers: { "Content-Type": "image/jpeg" } });
    if (options.method === "PATCH") { const row = rows.find((s) => path.includes(s.id)); Object.assign(row, JSON.parse(options.body)); writes += 1; return Response.json([row]); }
    return Response.json(rows);
  };
  try { return { result: await run(), writes: () => writes }; } finally { globalThis.fetch = original; }
}
const click = { requestId: "factory-request-1", approvedByUserRecordId: "recAuthUser123456", submittedAt: "2026-12-29T18:00:00Z" };

test("swapped photos wait for the owner and become final only on his new click", async () => {
  const rows = slides();
  await withStore(rows, async () => { assert.equal((await preflight(env, post())).pending, 2); });
  assert.equal(rows[0].fields["Approved For Final"], false);
  const { result, writes } = await withStore(rows, () => finalize(env, post(), click));
  assert.equal(result.eligible, true); assert.equal(writes(), 2);
  for (const { fields } of rows) { assert.equal(fields["Approved For Final"], true); assert.equal(fields["Review Status"], "Final Approved"); }
});

test("an old request, no signed-in person, or changed photos cannot approve them", async () => {
  const refused = async (change, options = click, row = post(), image) => {
    const rows = slides(); change?.(rows);
    await assert.rejects(withStore(rows, () => finalize(env, row, options), image)); assert.ok(rows.every((s) => s.fields["Approved For Final"] !== true));
  };
  await refused(null, { ...click, submittedAt: "2026-12-29T16:00:00Z" });
  await refused(null, { ...click, submittedAt: null });
  await refused(null, { ...click, approvedByUserRecordId: "" });
  await refused(null, { ...click, originalIntentRecovery: true });
  await refused((rows) => { rows[1].fields[OWNER_SWAP].sha256 = sha(0); });
  await refused(null, click, post({ output_status: "Approved for Publishing" }));
  await refused(null, click, post(), () => bytes(9));
});
