/**
 * One-time repair of 27 approved galleries whose saved slides would be refused
 * on their posting day (#4874).
 *
 * Owner decision, Dec 29 2026 09:38 CT: repair them and add his approval to the
 * slides. He had approved each one in Factory. Their slides had no source ids,
 * no "Approved For Final", duplicates, or were never made. Every photo, its
 * order and its source are already on the post.
 *
 * Each entry is pinned to a fingerprint of the caption, photos and slides seen
 * that morning. Any change, hold or send evidence leaves the post as it is.
 * Dates, captions, photos and holds are never written, and no provider is called.
 * Temporary: remove this file and its worker.js call once complete.
 */
import { imageHash } from "./owner-gallery-release-4874.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const GALLERY_REPAIR_EXPIRES = Date.parse("2027-01-02T12:00:00Z");
export const GALLERY_REPAIR_RECEIPT = "Studio_Owner_Gallery_Repair_20261229";
const PER_RUN = 2;
/** Owner, Dec 29 2026 10:21 CT: approved #9954 and #9859 in chat; #8803 is not on Facebook, so its old photo uploads are dropped.
 * [media asset, Drive file, library name] for images 0.jpg onward; these three lost their saved photo list. */
const OWNER_CLEARED_AT = "2026-12-29T16:21:00Z";
const FIELD_MUSEUM = Object.freeze([
  ["recWqXYZKnIYAsFIo", "1W13aCVejCqb3RZnz_yRapj4DMJkFIx97", "Field-Museum-of-Natural-History-6"], ["reccFmIvuxkQYJQ9q", "1TqGpuIXERu_2VYIjhYk75eO-aESsQekn", "Field-Museum-of-Natural-History-5"],
  ["recthuiC5MNMIq0xf", "1SDjd5-syYfpjZXTY1mShUFFE_fwQ_pE-", "Field-Museum-of-Natural-History-4"], ["recf7u786qmwG8kNY", "1HIqKN6Jx8RBCcyUkUQIiKXIui768U3H5", "Field-Museum-of-Natural-History-3"],
  ["recPPCBxk15rj55mY", "1Dd7ZWESE1NcOV-nYmhqkKgyMdWjpgzlp", "Field-Museum-of-Natural-History-2"], ["reczgsiHBjVKOynPU", "1bWlBVeLlHOJ4XI-jfeYgDFkRS-P_rbiz", "Field-Museum-of-Natural-History-1"],
  ["recmNdCyMeDCFfzfp", "1F-kGl8YB2mTxkM-MkLgHUGBgOCY_dkrp", "Soldier-Field-Sunset-1"]]);
const FIRST_SNOW = Object.freeze([
  ["rec3bPGCMsWiOGh9D", "1NwOToDiCWkK4n-oY9K8t8VpXNHp-2QSI", "Lurie-Gardens-3"], ["recPDfNQSNcXiateY", "10RaMKb7ms92hjoo90kuSaYmqmsPsshjx", "Lurie-Gardens-1"],
  ["recf5qx4hlbPY2H85", "1R-b2MKsGKeU5uhr1rC6ZlnxUYfxQY8F8", "Lincoln-Park-Boardwalk-12"], ["recsbP9RnjSXiDYhx", "1mtya17FjrPym4MdFSHWfEGFxUQwRPHE1", "Lincoln-Park-Boardwalk-11"]]);
const LITTLE_TOKYO = Object.freeze([
  ["recgXu2YubAOT8p62", "11Uw77ZEPVzfBf1lh89ESh-itVXQ5o1W1", "Little-Tokyo-9"], ["recu1gQO2QjKeeYxe", "1Y0Tc_wwcbuisLchUBszV9ga4OpSbws4R", "Little-Tokyo-8"],
  ["recwkjeUXoaIAnnbk", "1qQFdzbrcnM6hk7XNa97Qohni-1nOCcE-", "Little-Tokyo-7"], ["reclvCOIpfS6a9Aaz", "1E5mYf_523nLDBt6L7DmRCqpWkwdGQpjQ", "Little-Tokyo-6"],
  ["recm4ibrw6CGcGM3w", "1zE031T9DDDMgPMw7dDtgxs6fE1W3E8Th", "Little-Tokyo-5"], ["recoKmiYUHvPJ2uF8", "1uRTnY0jmW2GhEbbAFk7F0NbGJuS8Pyml", "Little-Tokyo-4"],
  ["recxFYCdb1N5cXLit", "1uko7rQsX07vx1EnCQdILEwSW1NeO7H6N", "Little-Tokyo-3"], ["recvRuk5BQLZQ0yIe", "1TSnJMZTD2NmyG4rqa4_nc9URYsW8rf_B", "Little-Tokyo-2"]]);
/** `parent` is an Instagram draft container from Nov 10; it was never published and has expired. */
export const GALLERY_REPAIRS = Object.freeze({
  rec1FxdkMFliNYcK5: { number: 9954, mark: "83f51239318da5dc572b0b0f", sources: FIELD_MUSEUM, cleared: true },
  recUXyrC57QnKp5F6: { number: 8803, mark: "c347331c87235bbeb93d2a8e", sources: LITTLE_TOKYO, cleared: true },
  recrgNbsZTpjvPBGY: { number: 9859, mark: "fda6a5aef90e20dfba1a9271", sources: FIRST_SNOW, cleared: true },
  recwFeyBzFOidGBpf: { number: 9682, mark: "8b23a74f2e2ecf70e2b34633" },
  recxNW6hOV8fUXWaJ: { number: 9678, mark: "1a4214fd5cd720ae2d525c4f" },
  rec3M0uljpF1d2AHE: { number: 11054, mark: "8b673e154c0ebd448f959471" },
  recUtsS6GMxN8wDs3: { number: 10152, mark: "e3ff02618b0506f57019d11c" },
  rec7VC3GtLFJDPBRW: { number: 10943, mark: "7633beaca9b59d996e3ed33c" },
  recfgDlPtRxb1H1a2: { number: 10919, mark: "de2555f2dc58e84e634d2d68" },
  recLieXCv4IHYwWQn: { number: 9883, mark: "6c16bc22169c2a552062767d" },
  recOCe3oLSIjoFy2l: { number: 10444, mark: "0c3f164658992699a427b613" },
  recXpkl7j6DbgnhOR: { number: 10202, mark: "93bc2f34b84b9a1fdb35467b" },
  recXJZXhzyatwEL6Q: { number: 11100, mark: "545061b8b23d5d6a65d39198" },
  rec1Ji6F4zCZ3thAi: { number: 10033, mark: "99f004ef1e16761b85836d34", parent: "17910282927575604" },
  recqXJQweKtM11CcY: { number: 10147, mark: "46c2e1c2dc3d3b8e7bc94dde" },
  recQHBwfiX0wj2NKo: { number: 11110, mark: "5c662ae28cb785f4f30833a9" },
  recEoEWIWgYPaRUiT: { number: 10372, mark: "68efa575ba4a938b0d75850a" },
  recyEZNx6YpIWXjgy: { number: 10337, mark: "909d76968340a01d96f3c690" },
  recMtm94NHm9LNNcN: { number: 10504, mark: "315e26fe2260ca63863a4ed6" },
  reca4TAGrsHSD6DRH: { number: 10312, mark: "7f6c31bea119f9702b3859cb" },
  recYuDbNmZam10Qfy: { number: 10460, mark: "ed925f70330040345e9b6c54" },
  recId0E23pZamyPRu: { number: 10322, mark: "7bb4265661628a5dba567d63" },
  recqSxV6ZB1Wne4Vb: { number: 10310, mark: "c2053f909dce2dde133e845f" },
  recY1YrPgxNkCQYyM: { number: 10317, mark: "616738dbed09659c68f0c85f" },
  rectSa7PlixP3nQPn: { number: 10355, mark: "ca9f783d534c667650ca23d1" },
  rec493iguUx3DkhLh: { number: 10556, mark: "6ba7b41fe434614827d794f8" },
  recOg2NHnAmxHd9RI: { number: 9272, mark: "363c3651a483cb260ca66df7" },
});

const enc = encodeURIComponent;
const text = (value) => String(value ?? "").trim();
const listOf = (value) => (Array.isArray(value) ? value : Array.isArray(value?.clips) ? value.clips : []);
const urlOf = (clip) => text(clip?.url || clip?.src);
const driveIn = (value) => /\/d\/([\w-]{15,})/.exec(text(value))?.[1] || "";
const bagOf = (row) => row?.error_messages || {};

/** The approved photos in order, or null when the saved lists disagree. */
export function repairPhotos(row) {
  const { sources } = GALLERY_REPAIRS[row?.airtable_record_id] || {};
  if (sources) {
    if (row.selected_assets || listOf(row.render_clip_list).length || row.selected_clip_count !== sources.length) return null;
    return sources.map(([family, drive, name], i) => ({ order: i + 1, family, drive, name,
      url: `https://media.chicagoshining.com/studio/previews/lettered/${row.airtable_record_id}/${i}.jpg` }));
  }
  const selected = listOf(row?.selected_assets?.selected_clips), render = listOf(row?.render_clip_list);
  if (selected.length < 2 || selected.length !== row.selected_clip_count || render.length !== selected.length) return null;
  const photos = selected.map((clip, i) => ({ order: i + 1, url: urlOf(clip), drive: text(clip.googleDriveFileId || clip.google_drive_file_id),
    family: text(clip.mediaAssetRecordId || clip.media_asset_record_id) }));
  const valid = photos.every((photo, i) => Number(selected[i].order) === i + 1 && Number(render[i].order) === i + 1
    && selected[i].aspect_ratio === "4:5" && urlOf(render[i]) === photo.url && photo.drive && photo.family
    && text(render[i].googleDriveFileId || render[i].google_drive_file_id) === photo.drive
    && photo.url.startsWith("https://media.chicagoshining.com/studio/"));
  return valid && ["url", "drive"].every((key) => new Set(photos.map((p) => p[key])).size === photos.length) ? photos : null;
}

export async function repairFingerprint(row, slides) {
  const body = JSON.stringify([row.output_caption, repairPhotos(row), slides.map(({ airtable_record_id: id, current_order: order, fields: f = {} }) =>
    [id, order, f["Final Image URL"], f["Google Drive File ID"] || driveIn(f.Asset_4x5_File_URL)])]);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
}

/** Null for exactly the approved, unheld, never-published post. */
export function repairBlock(row, nowMs) {
  const plan = GALLERY_REPAIRS[row?.airtable_record_id], bag = bagOf(row);
  if (!plan || row.output_number !== plan.number || row.test_run_id || !row.updated_at) return "identity";
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing" || (!text(bag.Review_Decision_At) && !plan.cleared)) return "not_approved";
  if (row.do_not_publish !== false || text(row.publish_hold_reason)) return "held";
  if (row.published_at || text(row.platform_post_url) || ["Platform_Post_ID", "Platform_Media_ID", "IG_Carousel_Published_Media_ID",
    "IG_Carousel_Publish_Response_JSON", "FB_Slideshow_Meta_Video_ID"].some((key) => text(bag[key]))
    || (!plan.cleared && !["", "[]"].includes(text(bag.FB_Photo_IDs_JSON)))) return "send_evidence";
  if (text(bag.IG_Carousel_Parent_Container_ID) !== (plan.parent || "")) return "provider_parent_exists";
  // A post that is already due belongs to the publisher.
  if (!(Date.parse(row.scheduled_post_date) > nowMs + 10 * 60 * 1000)) return "due_now";
  return repairPhotos(row) ? null : "photos_changed";
}

const slideFields = (row, photo, sha256, at) => ({
  "Slide Name": `${row.platform} ${row.output_number} slide ${photo.order}`, "Slide Number": photo.order, "Current Order": photo.order,
  "Is Cover": photo.order === 1, "Platform Output": [row.airtable_record_id], PO_Output_ID: [row.output_number], Platform: row.platform,
  "Aspect Ratio": "4:5", "Current Image URL": photo.url, "Final Image URL": photo.url, "Watermarked Image URL": photo.url,
  Asset_4x5_Public_URL: photo.url, Asset_4x5_Public_Status: "Ready", "Google Drive File ID": photo.drive,
  Asset_4x5_File_URL: `https://drive.google.com/file/d/${photo.drive}/view`, Asset_Family_Key: photo.family,
  Shared_Asset_Approved: true, "Approved For Final": true, "Review Status": "Final Approved", "Deleted From Carousel": false,
  ...(row.platform === "Instagram" ? { IG_Public_Asset_URL: photo.url, IG_Public_Asset_Status: "Ready" } : {}),
  [GALLERY_REPAIR_RECEIPT]: { at, decision: "owner 2026-12-29: repair and add my approval", public_sha256: sha256 },
});
const FRESH_CHILD = Object.freeze({ IG_Child_Container_ID: "", IG_Child_Container_Status: "Not Created", IG_Child_Container_Error: "",
  IG_Child_Container_Response_JSON: "", IG_Child_Container_Attempt_Count: 0, IG_Child_Container_Created_At: null,
  IG_Child_Container_Last_Checked_At: null, IG_Carousel_Item_Ready: false, IG_Carousel_Item_Revision: "" });
export const repairSlideId = (number, order) => `recSl4874${number}${String(order).padStart(3, "0")}`;

/** Clean preparation state only. Never a date, caption, photo list or hold. */
export function repairPatch(row, photos, hashes, nowMs) {
  const plan = GALLERY_REPAIRS[row.airtable_record_id], bag = bagOf(row), at = new Date(nowMs).toISOString(), instagram = row.platform === "Instagram";
  const clips = photos.map((p) => ({ order: p.order, url: p.url, src: p.url, aspect_ratio: "4:5", assetName: p.name, mediaAssetRecordId: p.family, googleDriveFileId: p.drive }));
  return {
    ...(plan.cleared ? { selected_assets: { aspect_ratio: "4:5", selected_clips: clips }, render_clip_list: clips, publish_retry_eligible: true } : {}),
    updated_at: at, ...(instagram ? { ig_carousel_status: "Ready for Asset Prep" } : { fb_publish_status: "Ready for Assets" }),
    error_messages: { ...bag, Publish_Error_Stage: "", Publish_Error_Message: "",
      ...(instagram ? { IG_Carousel_Status: "Ready for Asset Prep", IG_Carousel_Error_Stage: "", IG_Carousel_Error_Message: "",
        IG_Carousel_Retry_Count: 0, IG_Carousel_Children_JSON: "", IG_Carousel_Package_Revision: "" } : { FB_Publish_Status: "Ready for Assets" }),
      ...(plan.parent ? { IG_Carousel_Parent_Container_ID: "", IG_Carousel_Parent_Status: "Not Created", IG_Carousel_Parent_Response_JSON: "",
        IG_Carousel_Parent_Created_At: null, IG_Carousel_Parent_Last_Checked_At: null, IG_Carousel_Parent_Poll_Attempt_Count: 0,
        IG_Carousel_All_Children_Ready: 0, IG_Carousel_Children_Ready_Count: 0, IG_Carousel_Last_Completed_Stage: "None" } : {}),
      ...(plan.cleared ? { Review_Decision_At: text(bag.Review_Decision_At) || OWNER_CLEARED_AT, FB_Photo_IDs_JSON: "", FB_Photo_Count: 0,
        Publish_Locked_At: "", Publish_Locked_By: "", Publish_Started_At: "" } : {}),
      [GALLERY_REPAIR_RECEIPT]: { at, output_number: plan.number, ...(plan.cleared ? { owner_cleared_at: OWNER_CLEARED_AT, prior_photo_ids: text(bag.FB_Photo_IDs_JSON) } : {}), prior_parent: plan.parent || null, prior_status: row.ig_carousel_status || row.fb_publish_status || null,
        prior_error: text(bag.IG_Carousel_Error_Message || bag.Publish_Error_Message).slice(0, 200), slides: photos.map((p, i) => ({ order: p.order, url: p.url, sha256: hashes[i] })) } },
  };
}

/** Drops an earlier unpublished Facebook upload, so the ordinary step makes a new one. */
const withoutUploads = (fields) => Object.fromEntries(Object.entries(fields).filter(([key]) => !key.startsWith("FB_Photo_")));

async function saveSlides(env, row, found, photos, hashes, at, rest) {
  const { number, parent, cleared } = GALLERY_REPAIRS[row.airtable_record_id], fields = photos.map((photo, i) => slideFields(row, photo, hashes[i], at));
  if (!found.length) {
    // One request, so a partial set is never stored.
    await rest(env, "carousel_slides?select=airtable_record_id", { method: "POST", headers: { Prefer: "return=representation" },
      body: fields.map((f, i) => ({ airtable_record_id: repairSlideId(number, i + 1), current_order: i + 1, deleted_from_carousel: false, fields: f })) });
    return null;
  }
  const change = async (slide, body) => {
    const saved = await rest(env, `carousel_slides?id=eq.${enc(slide.id)}&updated_at=eq.${enc(slide.updated_at)}&deleted_from_carousel=eq.false&select=id`,
      { method: "PATCH", headers: { Prefer: "return=representation" }, body: { updated_at: at, ...body } });
    return Array.isArray(saved) && saved.length === 1;
  };
  for (const [i, photo] of photos.entries()) {
    const group = found.filter((slide) => slide.current_order === photo.order);
    const keep = group.find((slide) => slide.fields?.["Final Image URL"] === photo.url) || group[0];
    for (const slide of group) {
      const ok = slide === keep
        ? await change(slide, { fields: { ...(cleared ? withoutUploads(slide.fields) : slide.fields), ...fields[i], ...(parent ? { ...FRESH_CHILD, [`${GALLERY_REPAIR_RECEIPT}_Prior_Child`]: text(slide.fields.IG_Child_Container_ID) } : {}) } })
        : await change(slide, { deleted_from_carousel: true, fields: { ...slide.fields, "Deleted From Carousel": true, [GALLERY_REPAIR_RECEIPT]: { at, retired: "duplicate slide" } } });
      if (!ok) return "slides_changed";
    }
  }
  return null;
}

const OUTPUT_SELECT = "airtable_record_id,output_number,platform,platform_output_type,review_status,output_status,do_not_publish,publish_hold_reason,"
  + "test_run_id,published_at,platform_post_url,scheduled_post_date,output_caption,selected_clip_count,selected_assets,render_clip_list,"
  + "ig_carousel_status,fb_publish_status,error_messages,updated_at";

async function repairOne(env, id, { nowMs, fetcher, rest }) {
  const plan = GALLERY_REPAIRS[id];
  const [row] = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&select=${OUTPUT_SELECT}&limit=1`) || [];
  const blocked = repairBlock(row, nowMs);
  if (blocked) return blocked;
  const found = await rest(env, "carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs." + enc(JSON.stringify([plan.number]))
    + "&select=id,airtable_record_id,current_order,deleted_from_carousel,fields,updated_at&order=current_order.asc,airtable_record_id.asc&limit=40");
  if (!Array.isArray(found)) throw new Error("gallery_repair_slides_unavailable");
  const photos = repairPhotos(row);
  // An interrupted earlier run left some or all slides finished; those carry the receipt.
  const resumed = found.length > 0 && found.some((slide) => slide.fields?.[GALLERY_REPAIR_RECEIPT]);
  if (!resumed && await repairFingerprint(row, found) !== plan.mark) return "content_changed";
  if (found.some(({ fields: f = {} }) => (!plan.parent && text(f.IG_Child_Container_ID)) || (!plan.cleared && text(f.FB_Photo_ID)))) return "provider_child_exists";
  if (found.length && photos.some(({ order }) => !found.some((slide) => slide.current_order === order))) return "slides_changed";
  const hashes = [];
  for (const photo of photos) hashes.push(await imageHash(photo.url, fetcher));
  if (new Set(hashes).size !== hashes.length) return "duplicate_image";
  const stopped = await saveSlides(env, row, found, photos, hashes, new Date(nowMs).toISOString(), rest);
  if (stopped) return stopped;
  const saved = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&updated_at=eq.${enc(row.updated_at)}&published_at=is.null`
    + "&platform_post_url=is.null&do_not_publish=eq.false&output_status=eq.Approved%20for%20Publishing&select=airtable_record_id", {
    method: "PATCH", headers: { Prefer: "return=representation" }, body: repairPatch(row, photos, hashes, nowMs) });
  return Array.isArray(saved) && saved.length === 1 ? "repaired" : "output_changed_during_write";
}

/** Two galleries per minute, soonest first in turn; one small read when nothing is left. */
export async function applyOwnerGalleryRepair(env, { nowMs = Date.now(), fetcher = fetch, rest = supabaseRest } = {}) {
  if (nowMs >= GALLERY_REPAIR_EXPIRES || !env?.STUDIO_MEDIA || studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) return [];
  const waiting = await rest(env, `platform_outputs?airtable_record_id=in.(${Object.keys(GALLERY_REPAIRS).join(",")})`
    + `&error_messages->${GALLERY_REPAIR_RECEIPT}=is.null&published_at=is.null&select=airtable_record_id&order=scheduled_post_date.asc&limit=30`);
  if (!Array.isArray(waiting)) throw new Error("gallery_repair_read_unavailable");
  const turns = Math.ceil(waiting.length / PER_RUN) || 1, start = (Math.floor(nowMs / 60000) % turns) * PER_RUN, results = [];
  for (const { airtable_record_id: id } of waiting.slice(start, start + PER_RUN)) {
    if (!GALLERY_REPAIRS[id]) continue;
    const { number } = GALLERY_REPAIRS[id];
    try {
      results.push({ number, outcome: await withOutputApprovalLock(env.STUDIO_MEDIA, id, () => repairOne(env, id, { nowMs, fetcher, rest })) });
    } catch (error) { results.push({ number, outcome: "error", error: String(error?.message || error).slice(0, 160) }); }
  }
  return results;
}
