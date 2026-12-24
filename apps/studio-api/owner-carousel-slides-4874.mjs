/**
 * One-time slide records for two approved Instagram carousels that never got
 * any (#4874).
 *
 * #11057 and #10926 carry the `studio_owner_uploaded_exact_source` authority, so
 * the ordinary slide creator leaves them to the original producer, which never
 * ran for them. On 2026-12-24 the owner reviewed all eight images and approved:
 * #11057 with all four, #10926 without image 2 (a flooded street). This creates
 * exactly those slides, already final by his decision, and returns each output
 * to normal asset preparation. The no-synthetic-slides rule is otherwise
 * unchanged. No provider call, schedule change or hold release happens here.
 *
 * #10926 starts Dec 25 because another Metromover carousel ran on that account
 * on Dec 24. An image replaced after the owner's review is refused.
 *
 * The same day he approved every photo of #10459 (Facebook) and #9278, which
 * already had slides. Those are corrected in place: #10459 held two records per
 * photo, so one is kept and the other is marked deleted; #9278 lacked its source
 * references. #9278 starts Dec 26, after another Cloud Gate carousel on Dec 24.
 */
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { patchOutputReceipts, studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const OWNER_CAROUSEL_SLIDES_RECEIPT = "Studio_Owner_Carousel_Slides_20261224";
export const OWNER_CAROUSEL_SLIDES_EXPIRES = Date.parse("2026-12-28T00:00:00Z");
export const OWNER_IMAGE_REVIEW_AT = Date.parse("2026-12-24T19:18:00Z");
const IDLE_MS = 60 * 60 * 1000;
const MAX_BYTES = 8 * 1024 * 1024;

/** `photos` is every image shown to the owner: [media asset, Drive file, keep]. */
export const OWNER_CAROUSEL_SLIDES = Object.freeze({
  recsYqtsmJS8rRwdN: { number: 11057, not_before: "2026-12-24T20:00:00Z", approved_at: "2026-11-22T06:32:22.769Z",
    caption_sha256: "f7ea151ca8858c90ce4bd6b3e8fe7f245fe638f2c73ee00a9e602715549e8c5f", photos: [
      ["recEjWHH4m1zS1D30", "16oGD_UGMBfh4FfRy_KTAl85IoH8kIcVC", true],
      ["rec4PzqA3eHrUTSiY", "1e85Hkbrss8CVC0m_OJD--hR4V4G8mjd8", true],
      ["recUgvA4CAgzz3F7c", "1GWwru_ANJDr7Srmj6OnJogx9PYSmi8Rf", true],
      ["recY0hP0fVnp1Ray1", "1pGFv3ir85dTuop-bLIZkogctF7JHhKQ8", true]] },
  recBTUeE8dvkZZ3A9: { number: 10926, not_before: "2026-12-25T15:00:00Z", approved_at: "2026-11-22T02:56:24.369Z",
    caption_sha256: "0c139d7f8135819dda4742d541b747ff8a7c658aec63b6cc631e93db6b4f6c41", photos: [
      ["recayLODxfDnX1rVG", "1SY3-5upoNYD-7hiEva1TzLInKIz9rS1o", true],
      ["rectCmzc9hjViTaYB", "1v_zWcgPnd2d-d-O5cHzyfJEwTLGOGLdZ", false],
      ["recePOMCysV1VplMX", "1-F1FyEkB0gDUK8OzUnjFwYRpe-Ha6LVF", true],
      ["recJPcLDYeh1LAS67", "1wazEzaMBQfM4cwZTA38H9SqTaD0tbZu_", true]] },
  recCTTweNSIWJad5Y: { number: 10459, not_before: "2026-12-24T19:45:00Z", decided_at: "2026-11-12T05:15:23.318Z",
    platform: "Facebook", type: "Facebook Photo Set", existing: 2,
    caption_sha256: "4c0799f7b2c6232355669f5092f9391b4b777d4e459b3e8966d29c23e02b71b5", photos: [
      ["recA939WPrcuewozc", "1dntjr3LUAEX22qyT1KtGcv6u4DaTqVhA", true],
      ["rec0unC8r1y2H3zTG", "1-0g1JMsN4ySoNwTCSXKC4JWAC07xsxCI", true],
      ["recptEM6QOrFLuzdy", "1mCf9MK_A3iNxcLN6-XYmtl17jQv8ddaS", true],
      ["recsarDSNtguEYwaf", "1vKlhYrCYp6qVpG9Nt5EXUqpa0zzdBNs5", true],
      ["recLhRkPFyx8SmCvI", "1i_0OTD1PVwbn3xmSsV9kIr671MO3jY3g", true],
      ["recwPffYkq1bFUlbn", "1WolidbSz9yVmORnlN6LZcD-vYA7sJ5dC", true],
      ["recKrxVkT5oGwJHX2", "1tgb6pNlda_4lmnBpbY2RptqTp5DnNi73", true],
      ["recAYT38o2mC4rjko", "1ci1vQWEuR_MZioROIe6jvcqCoCsm1f_E", true]] },
  // This older package names each photo's Drive file as its asset family.
  recszcM5zly2nnoOY: { number: 9278, not_before: "2026-12-26T17:30:00Z", decided_at: "2026-10-30T06:33:24.645Z", existing: 1,
    caption_sha256: "c65c295919f7bf888640c1988bbc38f821ffa4bd528f458fb00fa4391faaa77b", photos: [
      ["1Bigax1JAPXf21Ek1jhNW6-UdXk8ktrxs", "1Bigax1JAPXf21Ek1jhNW6-UdXk8ktrxs", true],
      ["1lZO9OPN8-xh2NqMIUdIGUM-R1J4OmPan", "1lZO9OPN8-xh2NqMIUdIGUM-R1J4OmPan", true],
      ["1JUUdA7ZaTpx3xcinD2tw74yeWCiEc-5o", "1JUUdA7ZaTpx3xcinD2tw74yeWCiEc-5o", true],
      ["1wFEwc6J9eu-z1r1PwZmrm38el_k87L7b", "1wFEwc6J9eu-z1r1PwZmrm38el_k87L7b", true]] },
});

const enc = encodeURIComponent;
const text = (value) => String(value ?? "").trim();
const imageUrl = (id, index) => `https://media.chicagoshining.com/studio/previews/lettered/${id}/${index}.jpg`;
const hex = async (data) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))]
  .map((b) => b.toString(16).padStart(2, "0")).join("");
const familyOf = (clip) => text(clip?.media_asset_record_id || clip?.mediaAssetRecordId);
const driveOf = (clip) => text(clip?.google_drive_file_id || clip?.googleDriveFileId);

/** The approved images, in posting order. */
export const approvedPhotos = (id) => OWNER_CAROUSEL_SLIDES[id].photos
  .map(([family, drive, keep], index) => ({ family, drive, keep, url: imageUrl(id, index) }))
  .filter((photo) => photo.keep).map((photo, index) => ({ ...photo, order: index + 1 }));

const matches = (clips, photos) => Array.isArray(clips) && clips.length === photos.length && photos.every((photo, i) =>
  text(clips[i]?.url) === photo.url && Number(clips[i].order) === i + 1
  && familyOf(clips[i]) === photo.family && driveOf(clips[i]) === photo.drive);

/** "ready", "trim" when a declined image is still listed, or null when changed. */
export function ownerSlidesManifestState(row) {
  const id = row.airtable_record_id;
  const both = [row.selected_assets?.selected_clips, row.render_clip_list];
  const approved = approvedPhotos(id);
  if (row.selected_clip_count === approved.length && both.every((clips) => matches(clips, approved))) return "ready";
  const shown = OWNER_CAROUSEL_SLIDES[id].photos.map(([family, drive], index) => ({ family, drive, url: imageUrl(id, index) }));
  return row.selected_clip_count === shown.length && both.every((clips) => matches(clips, shown)) ? "trim" : null;
}

/** Null when the output is exactly the approved, unsent, idle carousel. */
export function ownerSlidesOutputBlock(row, nowMs) {
  const spec = OWNER_CAROUSEL_SLIDES[row?.airtable_record_id];
  if (!spec || row.output_number !== spec.number) return "identity";
  const bag = row.error_messages || {};
  if (bag[OWNER_CAROUSEL_SLIDES_RECEIPT]) return "already_applied";
  if (nowMs < Date.parse(spec.not_before)) return "not_before";
  if (row.platform !== (spec.platform || "Instagram") || row.platform_output_type !== (spec.type || "Instagram Carousel")
    || row.test_run_id) return "type";
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing"
    || row.publish_status !== "Ready to Publish" || row.auto_publish_enabled !== true
    || (spec.decided_at ? bag.Review_Decision_At !== spec.decided_at
      : bag.SM_Factory_Supabase_Approval_Receipt?.approved_at !== spec.approved_at)) return "not_approved";
  if (row.do_not_publish !== false || text(row.publish_hold_reason)) return "held";
  if (row.published_at || text(row.platform_post_url) || ["Platform_Post_ID", "Platform_Media_ID",
    "IG_Carousel_Published_Media_ID", "IG_Carousel_Parent_Container_ID"].some((key) => text(bag[key]))) return "provider_identity";
  if (row.platform === "Facebook") {
    // Its refused checks keep touching updated_at; a real attempt takes the lock.
    if (text(bag.Publish_Locked_At) || text(bag.Publish_Locked_By) || Number(bag.Publish_Attempt_Count || 0) !== 0
      || bag.FB_Publish_Status !== "Ready for Assets") return "stage_changed";
  } else {
    if (!["Preparing Assets", "Retry Pending"].includes(row.ig_carousel_status)) return "stage_changed";
    const active = [row.updated_at, bag.Publish_Locked_At].map(text).filter(Boolean).map((at) => Date.parse(at));
    if (!active.length || active.some((at) => !(nowMs - at >= IDLE_MS))) return "recently_active";
  }
  return ownerSlidesManifestState(row) ? null : "manifest_changed";
}

/** Width and height from a baseline or progressive JPEG, else null. */
export function jpegSize(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < bytes.length;) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: bytes[i + 5] * 256 + bytes[i + 6], width: bytes[i + 7] * 256 + bytes[i + 8] };
    }
    i += 2 + bytes[i + 2] * 256 + bytes[i + 3];
  }
  return null;
}

async function reviewedImage(url, fetcher) {
  const response = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(12000) });
  const saved = Date.parse(response.headers.get("Last-Modified") || "");
  if (response.status !== 200 || Number(response.headers.get("Content-Length") || 0) > MAX_BYTES
    || !(saved <= OWNER_IMAGE_REVIEW_AT)) {
    await response.body?.cancel?.();
    return { block: response.status !== 200 ? "image_unavailable" : "image_not_the_reviewed_one" };
  }
  const data = new Uint8Array(await response.arrayBuffer());
  const size = jpegSize(data);
  return size?.width === 1080 && size.height === 1350 ? { sha256: await hex(data) } : { block: "image_not_4x5" };
}

export function ownerSlideRecords(row, images, at) {
  const id = row.airtable_record_id, { number } = OWNER_CAROUSEL_SLIDES[id];
  return approvedPhotos(id).map((photo, index) => ({
    airtable_record_id: `recSl4874${number}${String(photo.order).padStart(3, "0")}`,
    current_order: photo.order, deleted_from_carousel: false,
    fields: {
      "Slide Name": `Instagram ${number} slide ${photo.order}`, "Slide Number": photo.order, "Current Order": photo.order,
      "Is Cover": index === 0, "Platform Output": [id], PO_Output_ID: [number], Platform: "Instagram", "Aspect Ratio": "4:5",
      "Current Image URL": photo.url, "Final Image URL": photo.url, "Watermarked Image URL": photo.url,
      Asset_4x5_Public_URL: photo.url, Asset_4x5_Public_Status: "Ready", IG_Public_Asset_URL: photo.url, IG_Public_Asset_Status: "Ready",
      "Google Drive File ID": photo.drive, Asset_4x5_File_URL: `https://drive.google.com/file/d/${photo.drive}/view`,
      Asset_Family_Key: photo.family, Shared_Asset_Approved: true, "Approved For Final": true, "Review Status": "Final Approved",
      "Deleted From Carousel": false,
      [OWNER_CAROUSEL_SLIDES_RECEIPT]: { at, decision: "owner 2026-12-24: approved these photos", public_sha256: images[index].sha256 },
    },
  }));
}

const driveInUrl = (value) => /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)\/view/.exec(text(value))?.[1] || "";

/** Which stored slide to keep for each photo, or a refusal reason. */
export function planExistingSlides(row, slides) {
  const id = row.airtable_record_id, spec = OWNER_CAROUSEL_SLIDES[id], keep = [], retire = [];
  const photos = approvedPhotos(id);
  for (const photo of photos) {
    const rows = slides.filter((slide) => Number(slide.current_order) === photo.order)
      .sort((a, b) => (a.airtable_record_id < b.airtable_record_id ? -1 : 1));
    if (!rows.length || rows.length > spec.existing) return { block: "slide_set_changed" };
    for (const { fields: f = {}, updated_at } of rows) {
      if (!updated_at || JSON.stringify(f["Platform Output"]) !== JSON.stringify([id])
        || JSON.stringify(f.PO_Output_ID) !== JSON.stringify([spec.number]) || Number(f["Slide Number"]) !== photo.order
        || f["Review Status"] !== "Final Approved" || f.Shared_Asset_Approved !== true || f["Approved For Final"] === false
        || (text(f["Google Drive File ID"]) || driveInUrl(f.Asset_4x5_File_URL)) !== photo.drive) return { block: "slide_changed" };
      if (text(f.IG_Child_Container_ID) || text(f.FB_Photo_ID)) return { block: "provider_child_exists" };
    }
    keep.push({ slide: rows[0], photo });
    retire.push(...rows.slice(1));
  }
  return keep.length + retire.length === slides.length ? { keep, retire } : { block: "slide_set_changed" };
}

async function correctExistingSlides(env, row, slides, images, at, rest) {
  const plan = planExistingSlides(row, slides);
  if (plan.block) return plan.block;
  const write = async (slide, column, fields) => {
    const saved = await rest(env, `carousel_slides?id=eq.${enc(slide.id)}&updated_at=eq.${enc(slide.updated_at)}`
      + "&deleted_from_carousel=eq.false&select=id", { method: "PATCH", headers: { Prefer: "return=representation" },
      body: { ...column, updated_at: at, fields: { ...slide.fields, ...fields } } });
    return Array.isArray(saved) && saved.length === 1;
  };
  const receipt = { at, decision: "owner 2026-12-24: approved these photos" };
  // Extras go last, so the count stays wrong and nothing can post part-way.
  for (const [index, { slide, photo }] of plan.keep.entries()) {
    if (slide.fields[OWNER_CAROUSEL_SLIDES_RECEIPT]) continue;
    if (!await write(slide, {}, { "Current Image URL": photo.url, "Final Image URL": photo.url, "Watermarked Image URL": photo.url,
      Asset_4x5_Public_URL: photo.url, Asset_4x5_Public_Status: "Ready", "Google Drive File ID": photo.drive,
      Asset_Family_Key: photo.family, "Is Cover": index === 0, "Approved For Final": true,
      ...(row.platform === "Instagram" ? { IG_Public_Asset_URL: photo.url, IG_Public_Asset_Status: "Ready" } : {}),
      [OWNER_CAROUSEL_SLIDES_RECEIPT]: { ...receipt, public_sha256: images[index].sha256 } })) return "slide_changed_during_write";
  }
  for (const slide of plan.retire) {
    if (!await write(slide, { deleted_from_carousel: true }, { "Deleted From Carousel": true,
      [OWNER_CAROUSEL_SLIDES_RECEIPT]: { ...receipt, retired: "duplicate record of the same photo" } })) return "slide_changed_during_write";
  }
  return null;
}

/** Null when the stored slides are exactly the approved photos in order. */
function storedSlidesBlock(row, slides) {
  const id = row.airtable_record_id, photos = approvedPhotos(id);
  if (!Array.isArray(slides) || slides.length !== photos.length) return "slide_count_not_confirmed";
  if (photos.some((photo, i) => { const f = slides[i].fields || {};
    return Number(slides[i].current_order) !== photo.order || f["Final Image URL"] !== photo.url || f.Asset_4x5_Public_URL !== photo.url
      || f["Google Drive File ID"] !== photo.drive || f.Asset_Family_Key !== photo.family || f["Approved For Final"] !== true; })) return "slides_not_confirmed";
  if (!/^rec[A-Za-z0-9]{14}$/.test(photos[0].family)) return null;
  const checked = inspectNativeGalleryPublicationPackage(row, slides);
  return checked.eligible && checked.slide_count === photos.length ? null : checked.reason;
}

const OUTPUT_SELECT = ["airtable_record_id", "output_number", "platform", "platform_output_type", "studio_output_type",
  "review_status", "output_status", "publish_status", "do_not_publish", "auto_publish_enabled", "publish_hold_reason",
  "publish_retry_eligible", "test_run_id", "published_at", "platform_post_url", "scheduled_post_date",
  "ig_carousel_status", "output_caption", "selected_clip_count", "selected_assets", "render_clip_list",
  "error_messages", "updated_at"].join(",");
const outputPath = (id) => `platform_outputs?airtable_record_id=eq.${id}`;
const readOutput = async (env, id, rest) => (await rest(env, `${outputPath(id)}&select=${OUTPUT_SELECT}&limit=1`) || [])[0];
const slidesPath = (number) => "carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs." + enc(JSON.stringify([number]))
  + "&select=id,airtable_record_id,current_order,deleted_from_carousel,fields,updated_at&order=current_order.asc,airtable_record_id.asc&limit=24";

async function applyOne(env, id, { nowMs, fetcher, rest, patchOutput }) {
  const spec = OWNER_CAROUSEL_SLIDES[id];
  let row = await readOutput(env, id, rest);
  const blocked = ownerSlidesOutputBlock(row, nowMs);
  if (blocked) return blocked;
  if (await hex(new TextEncoder().encode(row.output_caption || "")) !== spec.caption_sha256) return "caption_changed";
  const photos = approvedPhotos(id), images = [];
  for (const photo of photos) {
    const image = await reviewedImage(photo.url, fetcher);
    if (image.block) return image.block;
    images.push(image);
  }
  const at = new Date(nowMs).toISOString();
  let slides = await rest(env, slidesPath(spec.number));
  if (!Array.isArray(slides)) return "slides_unavailable";
  const records = spec.existing ? [] : ownerSlideRecords(row, images, at);
  if (!spec.existing && slides.length && (slides.length !== records.length
    || slides.some((slide, i) => slide.airtable_record_id !== records[i].airtable_record_id))) return "other_slides_exist";
  if (ownerSlidesManifestState(row) === "trim") {
    // Drop the declined image while the output is still stopped.
    const keep = (clips) => clips.filter((_, i) => spec.photos[i][2]).map((clip, i) => ({ ...clip, order: i + 1 }));
    const trimmed = await rest(env, `${outputPath(id)}&updated_at=eq.${enc(row.updated_at)}&published_at=is.null&select=airtable_record_id`, {
      method: "PATCH", headers: { Prefer: "return=representation" },
      body: { selected_assets: { ...row.selected_assets, selected_clips: keep(row.selected_assets.selected_clips) },
        render_clip_list: keep(row.render_clip_list), selected_clip_count: photos.length, updated_at: at },
    });
    if (!Array.isArray(trimmed) || trimmed.length !== 1) return "output_changed_during_write";
    row = await readOutput(env, id, rest);
    if (!row || ownerSlidesManifestState(row) !== "ready") return "manifest_not_confirmed";
  }
  if (spec.existing) {
    const stopped = await correctExistingSlides(env, row, slides, images, at, rest);
    if (stopped) return stopped;
    slides = await rest(env, slidesPath(spec.number));
  } else if (!slides.length) {
    // One request, so a partial set is never stored.
    await rest(env, "carousel_slides?select=airtable_record_id", {
      method: "POST", headers: { Prefer: "return=representation" }, body: records });
    slides = await rest(env, slidesPath(spec.number));
  }
  const notConfirmed = storedSlidesBlock(row, slides);
  if (notConfirmed) return notConfirmed;
  const instagram = row.platform === "Instagram";
  const bag = { ...row.error_messages, ...(instagram ? { IG_Carousel_Status: "Ready for Asset Prep", IG_Carousel_Error_Stage: "",
    IG_Carousel_Error_Message: "" } : {}), Publish_Error_Stage: "", Publish_Error_Message: "", Publish_Locked_At: "", Publish_Locked_By: "",
    [OWNER_CAROUSEL_SLIDES_RECEIPT]: { at, decision: "owner 2026-12-24: approved these photos", output_number: spec.number,
      slides: photos.map((photo, i) => ({ order: photo.order, url: photo.url, sha256: images[i].sha256 })),
      declined: spec.photos.flatMap(([, , kept], i) => (kept ? [] : [imageUrl(id, i)])), prior_stage: row.ig_carousel_status ?? null,
      prior_error: text(row.error_messages.IG_Carousel_Error_Message || row.error_messages.Publish_Error_Message).slice(0, 300) } };
  for (let i = 0; i < 3; i += 1) {
    bag[`Selected_Clip_${i + 1}_URL`] = photos[i].url;
    bag[`Selected_Clip_${i + 1}_Media_Asset_ID`] = photos[i].family;
  }
  const updated = await patchOutput(env, `${outputPath(id)}&published_at=is.null`, {
    method: "PATCH", headers: { Prefer: "return=minimal" }, scannedBag: row.error_messages, scannedRow: row,
    body: { ...(instagram ? { ig_carousel_status: "Ready for Asset Prep" } : {}), publish_retry_eligible: true, updated_at: at, error_messages: bag },
  });
  return updated == null ? "output_changed_during_write" : "applied";
}

export async function applyOwnerCarouselSlides(env, { nowMs = Date.now(), fetcher = fetch,
  rest = supabaseRest, patchOutput = patchOutputReceipts } = {}) {
  if (env?.STUDIO_OWNER_CAROUSEL_SLIDES === "false" || nowMs >= OWNER_CAROUSEL_SLIDES_EXPIRES
    || !env?.STUDIO_MEDIA || studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) return [];
  const due = Object.keys(OWNER_CAROUSEL_SLIDES).filter((id) => nowMs >= Date.parse(OWNER_CAROUSEL_SLIDES[id].not_before));
  if (!due.length) return [];
  // One small indexed read; it returns nothing once each due output has a receipt.
  const pending = await rest(env, `platform_outputs?airtable_record_id=in.(${due.join(",")})`
    + `&error_messages->${OWNER_CAROUSEL_SLIDES_RECEIPT}=is.null&published_at=is.null&select=airtable_record_id&limit=4`);
  if (!Array.isArray(pending)) throw new Error("owner_carousel_slides_read_unavailable");
  const results = [];
  for (const { airtable_record_id: id } of pending) {
    if (!due.includes(id)) continue;
    try {
      const outcome = await withOutputApprovalLock(env.STUDIO_MEDIA, id,
        () => applyOne(env, id, { nowMs, fetcher, rest, patchOutput }));
      results.push({ id, outcome });
    } catch (error) {
      results.push({ id, outcome: "error", error: String(error?.message || error).slice(0, 160) });
    }
  }
  return results;
}
