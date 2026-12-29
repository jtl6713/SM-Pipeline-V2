/**
 * One-time repair and release of 14 approved past-due galleries (#4874).
 *
 * Owner decision, Dec 27 2026 21:34 CT: fix each overdue post, remove the system
 * hold and give it a new date. These never posted because their slide records
 * were never made (one, #11047, has slides without their source ids). Every
 * photo and source id is already saved on the post's own render list, so this
 * makes exactly those slides, then clears the one named hold and books the date
 * in a single reserved write.
 *
 * Three Miami captions named Chicago; the owner asked on Dec 27 for wrong-city
 * captions to be rewritten. #10927 drops the flooded-street photo the owner
 * declined on Dec 24 for its Instagram twin #10926.
 *
 * Bryant Park Pockets (#10052, #10054): the owner decided on Dec 28, 11:58 CT to
 * run them with the Central Park and Gantry Plaza photos. Their photos, in slide
 * order, are listed here because the older posts never stored the source ids.
 * #10054 has two slides per photo, so the second of each pair is retired.
 *
 * Ten more (`nov`) were given do-not-publish on Nov 21 only because their slide
 * records were missing. The slides were rebuilt on Nov 22 and nobody lifted it.
 * #10631 (`refused`): Instagram answered HTTP 401 for the first photo, so nothing
 * was created. #10767 (`parentFailed`): Instagram failed while making the carousel
 * container, which comes before the separate publish call, so it never posted.
 *
 * A post with any other hold, a changed date or caption, or any provider id is
 * left exactly as it is. No provider call, new hold, limit or standing rule.
 * Temporary: remove this file and its worker.js call once complete.
 */
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";
import { studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const GALLERY_RELEASE_EXPIRES = Date.parse("2027-01-04T12:00:00Z");
export const GALLERY_RELEASE_RECEIPT = "Studio_Owner_Gallery_Release_20261228";
export const GALLERY_RELEASE_BLOCKED = "Studio_Owner_Gallery_Release_Blocked_20261228";
const INCOMPLETE = "native_ig_gallery_manifest_incomplete — inspect exact slide identities before rearm";
const LETTERED = "QA-IG-AP1C: C9 slides missing for lettered CDN — Worker pulseAp0cSlides before publish";
const NO_SLIDES = "QA-IG-AP0C: no C9 final slides — Worker pulseAp0cSlides before publish";
const EXACT = "QA-IG-AP0C: Native Photo Route exact-source missing C9 slides — Item4 producer / pulseAp0cSlides required (not blind AP1C)";
const SOURCE = "approved_manifest_source_invalid — creative retarget required";
const MISCOUNT = "native_gallery_canonical_slide_count_mismatch (16 linked vs 8 clips) — creative retarget required";
/** [media asset, Drive file] for images 0.jpg to 7.jpg. */
const BRYANT = Object.freeze([
  ["recS0faawPuibVTjP", "1a6t7iEmMrXa1e_eQ3uZMmcwt4RUckjVl"], ["recBG5TZ62Ip72DQ5", "15O-sScb6wvzaZWn9sF-6IoAvdGEKA7jz"],
  ["recZWln4l6Kzj7hcc", "1OYnwaEMUyFW8w7Y1atSkK8fOKRUfunHn"], ["recRGRZWbQYyDXFpF", "1t2fH9b1WdhUC45Noz_W9vSkp_VeYCdig"],
  ["recSa7zR1oSmcHNWI", "1jyBWWHA0vUJzZ_qfsFvXbUOUO88LOcAc"], ["receRoI0GidpFEp4P", "18E8SBlGM4Kch2OIRN695lhUR4p_5kijZ"],
  ["recm0Jq4y9KYeeflV", "1MSD8GoreQs9nPGfR3N_gfpKoZPXgsYi2"], ["recyRBNhfGV4nj12w", "1WhMzG1nBwEWxvUIzIMgGvilqAwTfi8lY"]]);
const PARENT = "QA-IG-AP3C-AMBIGUOUS-PARENT: Meta HTTP 500 on parent create; reconcile provider before any re-create";
const NOV_HOLD = "Studio_Overdue_UnsafeGallery_Hold_20261121";
/** `photos` is the approved count, `drop` the declined positions, `caption` [was, now]. */
export const GALLERY_RELEASE_PLAN = Object.freeze({
  recyJeY3p1mvzwAkc: { number: 10908, photos: 8, hold: INCOMPLETE, was: "2026-12-18T14:16:52.863Z", at: "2027-02-01T19:00:00.000Z" },
  recBqYDlMq4GuVOx4: { number: 10914, photos: 4, hold: LETTERED, was: "2026-12-18T03:27:53.186Z", at: "2027-02-02T19:00:00.000Z" },
  rec4tBYOCxAnAI2hG: { number: 11044, photos: 4, hold: LETTERED, was: "2026-12-18T03:26:52.872Z", at: "2027-02-03T19:00:00.000Z" },
  recwNe5yigJMjJGGF: { number: 11099, photos: 8, hold: INCOMPLETE, was: "2026-12-18T14:16:52.863Z", at: "2027-02-04T19:00:00.000Z" },
  recWp8jNCzQJwqwtv: { number: 10927, photos: 4, drop: [2], hold: SOURCE, was: "2026-12-18T14:08:52.588Z", at: "2027-01-27T19:00:00.000Z" },
  recpNgk759lcSXktf: { number: 10933, photos: 4, hold: SOURCE, was: "2026-12-18T14:07:52.502Z", at: "2027-01-28T19:00:00.000Z" },
  recTvRYm3dqAmGBmV: { number: 10923, photos: 8, hold: INCOMPLETE, was: "2026-12-18T14:16:52.863Z", at: "2027-01-29T19:00:00.000Z" },
  recq2GE3bFsCYY64J: { number: 11042, photos: 4, hold: NO_SLIDES, was: "2026-12-18T03:27:53.186Z", at: "2027-01-30T19:00:00.000Z", caption: [
    "Cortadito or cafecito—what’s your move in Chicago’s coffee scene? From bold sips to sweet finishes, Chicago has a cup for every vibe. Which would you order first? Save this for your next caffeine run.",
    "Cortadito or cafecito—what’s your move in Miami’s coffee scene? From bold sips to sweet finishes, Miami has a cup for every vibe. Which would you order first? Save this for your next caffeine run."] },
  recnQUZiDBQkDOZrO: { number: 11039, photos: 8, hold: NO_SLIDES, was: "2026-12-18T03:39:21.197Z", at: "2027-01-31T19:00:00.000Z", caption: [
    "Art Deco Color Decode: a quick hit of Chicago’s Deco palette—sun-warmed limestone, gilded brass, and midnight terrazzo—distilled into pure color inspiration 🎨 Save this for your next architecture walk and tell me your favorite Deco detail.",
    "Art Deco Color Decode: a quick hit of Miami Beach’s Deco palette—sun-washed pastels, glowing neon, and crisp white curves—distilled into pure color inspiration 🎨 Save this for your next architecture walk and tell me your favorite Deco detail."] },
  recZTcXiMBqgwODUz: { number: 10930, photos: 4, hold: EXACT, was: "2026-12-18T03:26:52.872Z", at: "2027-02-01T19:00:00.000Z" },
  recc8scTqx6IurOL6: { number: 11047, photos: 8, existing: true, hold: INCOMPLETE, was: "2026-12-18T14:07:52.502Z", at: "2027-02-04T19:00:00.000Z", caption: [
    "Chicago’s Art Deco palette is a masterclass in bold lines and rich materials—from burnished metals to jewel-tone stone. Save this if you’re into design deep dives and want inspiration for your next city wander.",
    "Miami Beach’s Art Deco palette is a masterclass in bold lines and bright color—from glowing neon to sun-washed pastels. Save this if you’re into design deep dives and want inspiration for your next city wander."] },
  rectj0ibQWFZZ5p8n: { number: 10052, photos: 8, existing: true, sources: BRYANT, hold: INCOMPLETE, was: "2026-12-18T14:07:52.502Z", at: "2027-02-02T00:00:00.000Z" },
  rec0BRnWwfgt4bHhM: { number: 10054, photos: 8, pairs: true, sources: BRYANT, hold: MISCOUNT, was: "2026-12-18T12:25:52.387Z", at: "2027-02-01T19:00:00.000Z" },
  recxk9RUc2AusHTSz: { number: 10928, photos: 8, hold: NO_SLIDES, was: "2026-12-18T03:29:52.537Z", at: "2027-02-05T19:00:00.000Z" },
  recgS5wXiWnlhgVm0: { number: 10546, photos: 8, existing: true, nov: true, hold: null, was: "2026-11-26T17:30:00+00:00", at: "2027-02-06T19:00:00.000Z" },
  rec37Q0BeKga1ydGC: { number: 10564, photos: 8, existing: true, nov: true, hold: null, was: "2026-11-28T16:30:00+00:00", at: "2027-02-07T19:00:00.000Z" },
  rec1fQzlWCRm53MQ4: { number: 10598, photos: 4, existing: true, nov: true, hold: null, was: "2026-11-28T16:30:00+00:00", at: "2027-02-06T19:00:00.000Z" },
  recfCbk0l9nAJglhc: { number: 10631, photos: 4, existing: true, refused: true, hold: null, was: "2026-11-19T17:24:34.95946+00:00", at: "2027-02-07T19:00:00.000Z" },
  reczJBifoU2F95yEM: { number: 10759, photos: 8, existing: true, nov: true, hold: null, was: "2026-11-22T00:30:00+00:00", at: "2027-02-06T21:00:00.000Z" },
  recNu1iOFpzuzIHEu: { number: 10766, photos: 4, existing: true, nov: true, hold: null, was: "2026-11-23T19:30:00+00:00", at: "2027-02-07T21:00:00.000Z" },
  recbqPtRfK3EZagWm: { number: 10792, photos: 4, existing: true, nov: true, hold: null, was: "2026-11-22T19:30:00+00:00", at: "2027-02-08T21:00:00.000Z" },
  recYnHtxkSljy762z: { number: 10793, photos: 4, existing: true, nov: true, hold: null, was: "2026-11-21T19:30:00+00:00", at: "2027-02-08T21:00:00.000Z" },
  recEbgk1H0rNqEr8h: { number: 10800, photos: 8, existing: true, nov: true, hold: null, was: "2026-11-22T13:30:00+00:00", at: "2027-02-09T21:00:00.000Z" },
  recr4kD97CT3X2JLX: { number: 10802, photos: 4, existing: true, nov: true, hold: null, was: "2026-11-21T19:30:00+00:00", at: "2027-02-10T21:00:00.000Z" },
  recWgwW0HYmgq4EZG: { number: 10818, photos: 8, existing: true, nov: true, hold: null, was: "2026-11-22T00:30:00+00:00", at: "2027-02-09T21:00:00.000Z" },
  rec85DydkVD94FCfm: { number: 10767, photos: 4, existing: true, parentFailed: true, hold: PARENT, was: "2026-12-17T11:31:00+00:00", at: "2027-02-07T21:00:00.000Z" },
  // Overdue since Dec 28: one had unmarked slides (owner's yes, Dec 29), the other had none.
  recQidcyvqmvpwGv7: { number: 10014, photos: 4, existing: true, hold: null, was: "2026-12-29T03:24:21.267+00:00", at: "2027-02-13T19:00:00.000Z" },
  rec76YjHBBzmKIddK: { number: 10910, photos: 4, hold: null, was: "2026-12-29T03:24:21.267+00:00", at: "2027-02-08T19:00:00.000Z" },
});

const enc = encodeURIComponent;
const ms = (value) => Date.parse(String(value || ""));
const text = (value) => (value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value).trim());
const empty = (value) => ["", "[]", "{}", "0", "false", "null"].includes(text(value));
const bagOf = (row) => (row?.error_messages && typeof row.error_messages === "object" && !Array.isArray(row.error_messages)
  ? row.error_messages : {});
const COLLISION_MS = 5 * 60 * 1000, MAX_BYTES = 8 * 1024 * 1024;
/** Any provider identity. Local attempt counters alone only recorded the missing slides. */
const PROVIDER = ["Platform_Post_ID", "Platform_Media_ID", "IG_Carousel_Parent_Container_ID", "IG_Carousel_Published_Media_ID",
  "IG_Carousel_Parent_Response_JSON", "IG_Carousel_Publish_Response_JSON", "FB_Photo_IDs_JSON", "FB_Slideshow_Meta_Video_ID",
  "Studio_Publish_Dispatch_Count", "Studio_Publish_Dispatch_At"];
/** A slide with no Instagram container yet, so the ordinary step makes a new one. */
const FRESH_CHILD = Object.freeze({ IG_Child_Container_ID: "", IG_Child_Container_Status: "Not Created", IG_Child_Container_Error: "",
  IG_Child_Container_Response_JSON: "", IG_Child_Container_Attempt_Count: 0, IG_Child_Container_Created_At: null,
  IG_Child_Container_Last_Checked_At: null, IG_Carousel_Item_Ready: false, IG_Carousel_Item_Revision: "" });
const heldInNovember = (plan) => Boolean(plan.nov || plan.refused);
/** Saved proof that the earlier attempt stopped before Instagram or Facebook could post. */
function provenUnsent(plan, bag) {
  if (plan.nov) return bag[NOV_HOLD]?.provider_calls_performed === 0 || !empty(bag[NOV_HOLD]?.reason);
  if (plan.refused) return /child creation failed for slide 1\. HTTP 401/.test(text(bag.IG_Carousel_Error_Message));
  if (plan.parentFailed) return bag.IG_Carousel_Parent_Status === "Not Created" && /"code":2\b/.test(text(bag.IG_Carousel_Parent_Response_JSON));
  return true;
}
const allowed = (plan) => [...(heldInNovember(plan) || plan.parentFailed ? ["Studio_Publish_Dispatch_Count", "Studio_Publish_Dispatch_At"] : []),
  ...(plan.parentFailed ? ["IG_Carousel_Parent_Response_JSON"] : [])];
const holdFilter = (hold) => (hold === null ? "is.null" : `eq.${enc(hold)}`);
const urlOf = (clip) => text(clip?.url || clip?.src);
const familyOf = (clip) => text(clip?.mediaAssetRecordId || clip?.media_asset_record_id);
const driveOf = (clip) => text(clip?.googleDriveFileId || clip?.google_drive_file_id);

/** The older posts: same eight approved images, joined to the source ids listed above. */
function listedPhotos(row, plan) {
  const url = (i) => `https://media.chicagoshining.com/studio/previews/lettered/${row.airtable_record_id}/${i}.jpg`;
  const wanted = plan.sources.map((_, i) => url(i)).sort().join();
  const saved = (list) => Array.isArray(list) && list.map(urlOf).sort().join() === wanted;
  if (row.selected_clip_count !== plan.photos || !saved(row.selected_assets?.selected_clips)
    || !saved(row.render_clip_list?.clips || row.render_clip_list)) return null;
  return plan.sources.map(([family, drive], i) => {
    const clip = { url: url(i), src: url(i), aspect_ratio: "4:5" };
    return { selected: clip, render: clip, url: url(i), family, drive, order: i + 1 };
  });
}

/** The approved photos in posting order, or null when the saved lists disagree. */
export function galleryPhotos(row) {
  const plan = GALLERY_RELEASE_PLAN[row?.airtable_record_id];
  if (plan?.sources) return listedPhotos(row, plan);
  const selected = row?.selected_assets?.selected_clips, render = row?.render_clip_list;
  if (!plan || !Array.isArray(selected) || !Array.isArray(render) || selected.length !== plan.photos
    || render.length !== plan.photos || row.selected_clip_count !== plan.photos) return null;
  for (let i = 0; i < plan.photos; i += 1) {
    const a = selected[i], b = render[i];
    if (urlOf(a) !== urlOf(b) || Number(a.order) !== i + 1 || Number(b.order) !== i + 1 || text(a.aspect_ratio) !== "4:5"
      || (familyOf(a) && familyOf(a) !== familyOf(b)) || (driveOf(a) && driveOf(a) !== driveOf(b))
      || !/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[\w./-]+\.jpg$/.test(urlOf(b))
      || !/^rec[A-Za-z0-9]{14}$/.test(familyOf(b)) || !/^[\w-]{15,}$/.test(driveOf(b))) return null;
  }
  const photos = render.map((clip, i) => ({ selected: selected[i], render: clip, url: urlOf(clip), family: familyOf(clip), drive: driveOf(clip) }))
    .filter((_, i) => !plan.drop?.includes(i + 1)).map((photo, i) => ({ ...photo, order: i + 1 }));
  return ["url", "family", "drive"].every((key) => new Set(photos.map((p) => p[key])).size === photos.length) ? photos : null;
}

/** Null only for the exact approved, never-sent gallery with its one named hold. */
export function galleryReleaseBlock(row, nowMs) {
  const plan = GALLERY_RELEASE_PLAN[row?.airtable_record_id], bag = bagOf(row);
  if (!plan || row.output_number !== plan.number || row.test_run_id || !row.updated_at) return "identity";
  if (ms(row.scheduled_post_date) !== ms(plan.was)) return "date_changed";
  if (!["Instagram Carousel", "Facebook Photo Set"].includes(row.platform_output_type)) return "type";
  if (row.output_status !== "Approved for Publishing" || row.review_status !== "Approved"
    || row.publish_method !== "Automated" || !["Ready to Publish", ...(plan.nov ? ["Ready to Schedule"] : [])].includes(row.publish_status)) return "not_approved";
  if (row.do_not_publish !== heldInNovember(plan) || (row.publish_hold_reason ?? null) !== plan.hold || !empty(bag.Publish_Hold_Reason)) return "different_hold";
  if (row.published_at || row.platform_post_url || !empty(row.platform_publish_response)
    || PROVIDER.some((key) => !empty(bag[key]) && !allowed(plan).includes(key)) || !provenUnsent(plan, bag)) return "send_evidence";
  if (plan.caption && row.output_caption !== plan.caption[0]) return "caption_changed";
  if (!galleryPhotos(row)) return "photos_changed";
  return ms(plan.at) > nowMs + 3600000 ? null : "new_time_passed";
}

/** Width and height from a JPEG, else null. */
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
export async function imageHash(url, fetcher) {
  const response = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(12000) });
  if (response.status !== 200 || Number(response.headers.get("Content-Length") || 0) > MAX_BYTES) {
    await response.body?.cancel?.();
    throw new Error("gallery_image_unavailable");
  }
  const data = new Uint8Array(await response.arrayBuffer()), size = jpegSize(data);
  // Exact 4:5 at 1080 wide or larger; Instagram and Facebook scale larger photos down themselves.
  if (!size || size.width < 1080 || size.width * 5 !== size.height * 4) throw new Error("gallery_image_not_4x5");
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const slideFields = (row, photo, sha256, at) => {
  const { number } = GALLERY_RELEASE_PLAN[row.airtable_record_id];
  return {
    "Slide Name": `${row.platform} ${number} slide ${photo.order}`, "Slide Number": photo.order, "Current Order": photo.order,
    "Is Cover": photo.order === 1, "Platform Output": [row.airtable_record_id], PO_Output_ID: [number], Platform: row.platform,
    "Aspect Ratio": "4:5", "Current Image URL": photo.url, "Final Image URL": photo.url, "Watermarked Image URL": photo.url,
    Asset_4x5_Public_URL: photo.url, Asset_4x5_Public_Status: "Ready", "Google Drive File ID": photo.drive,
    Asset_4x5_File_URL: `https://drive.google.com/file/d/${photo.drive}/view`, Asset_Family_Key: photo.family,
    Shared_Asset_Approved: true, "Approved For Final": true, "Review Status": "Final Approved", "Deleted From Carousel": false,
    ...(row.platform === "Instagram" ? { IG_Public_Asset_URL: photo.url, IG_Public_Asset_Status: "Ready" } : {}),
    [GALLERY_RELEASE_RECEIPT]: { at, decision: "owner 2026-12-27: fix and release", public_sha256: sha256 },
  };
};
export const galleryRecordId = (number, order) => `recSl4874${number}${String(order).padStart(3, "0")}`;

/** The row change: complete photo lists, clean attempt state, no hold, new date. */
export function galleryReleasePatch({ row, profileId, profileTimeZone }, photos, hashes, nowMs) {
  const plan = GALLERY_RELEASE_PLAN[row.airtable_record_id], instagram = row.platform === "Instagram";
  const { [GALLERY_RELEASE_BLOCKED]: _blocked, ...bag } = bagOf(row), factory = bag.SM_Factory_Supabase_Approval_Receipt;
  const ids = (photo) => ({ order: photo.order, mediaAssetRecordId: photo.family, googleDriveFileId: photo.drive });
  const at = new Date(nowMs).toISOString();
  return {
    scheduled_post_date: plan.at, studio_scheduled_at: plan.at, publish_status: "Ready to Schedule", publish_hold_reason: null,
    ...(heldInNovember(plan) ? { do_not_publish: false, publish_hold_release_note: "Owner: remove the system hold and give a new date (Dec 27 and 28, 2026)",
      publish_hold_release_actor: "owner" } : {}),
    auto_publish_enabled: true, publish_retry_eligible: true, updated_at: at,
    selected_assets: { ...row.selected_assets, selected_clips: photos.map((p) => ({ ...p.selected, ...ids(p) })) },
    render_clip_list: photos.map((p) => ({ ...p.render, ...ids(p) })), selected_clip_count: photos.length,
    ...(instagram ? { ig_carousel_status: "Ready for Asset Prep" } : { fb_publish_status: "Ready for Assets" }),
    ...(plan.caption ? { output_caption: plan.caption[1] } : {}),
    error_messages: {
      ...bag, Auto_Publish_Enabled: true, Studio_Publish_Dispatch_Note: "", Publish_Error_Stage: "", Publish_Error_Message: "",
      Publish_Locked_At: "", Publish_Locked_By: "", Publish_Attempt_Count: 0,
      ...(allowed(plan).length ? { Studio_Publish_Dispatch_Count: 0, Studio_Publish_Dispatch_At: null, Publish_Started_At: null,
        FB_Slideshow_Status: "", FB_Slideshow_Error_Message: "", IG_Carousel_Parent_Response_JSON: "" } : {}),
      ...(instagram ? { IG_Carousel_Status: "Ready for Asset Prep", IG_Carousel_Error_Stage: "", IG_Carousel_Error_Message: "",
        IG_Carousel_Retry_Count: 0, IG_Carousel_Children_JSON: "", IG_Carousel_Package_Revision: "" } : { FB_Publish_Status: "Ready for Assets" }),
      [GALLERY_RELEASE_RECEIPT]: { version: "v1", output_number: plan.number, profile_record_id: profileId, planned_at: at,
        original_scheduled_at: plan.was, scheduled_for: plan.at, cleared_wording: plan.hold,
        prior_attempts: Number(bag.Publish_Attempt_Count || 0), prior_dispatches: Number(bag.Studio_Publish_Dispatch_Count || 0),
        prior_do_not_publish: row.do_not_publish, prior_parent_response: plan.parentFailed ? text(bag.IG_Carousel_Parent_Response_JSON).slice(0, 400) : null, dropped: plan.drop || [], prior_caption: plan.caption?.[0] ?? null,
        slides: photos.map((p, i) => ({ order: p.order, url: p.url, sha256: hashes[i] })) },
      ...(factory && typeof factory === "object"
        ? { SM_Factory_Supabase_Approval_Receipt: { ...factory, scheduled_for: plan.at, scheduled_timezone: profileTimeZone } } : {}),
    },
  };
}

const slidesPath = (number) => "carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs." + enc(JSON.stringify([number]))
  + "&select=id,airtable_record_id,current_order,deleted_from_carousel,fields,updated_at&order=current_order.asc,airtable_record_id.asc&limit=24";

async function saveSlides(env, row, photos, hashes, at, rest) {
  const { number, existing, pairs, parentFailed, refused } = GALLERY_RELEASE_PLAN[row.airtable_record_id];
  const found = await rest(env, slidesPath(number));
  if (!Array.isArray(found)) throw new Error("gallery_slides_unavailable");
  // Unpublished child containers expire after a day; #10767's are from Nov 20.
  if (found.some(({ fields: f = {} }) => (!parentFailed && text(f.IG_Child_Container_ID)) || text(f.FB_Photo_ID))) return "provider_child_exists";
  const fields = photos.map((photo, i) => slideFields(row, photo, hashes[i], at));
  const change = async (slide, body) => {
    const saved = await rest(env, `carousel_slides?id=eq.${enc(slide.id)}&updated_at=eq.${enc(slide.updated_at)}&deleted_from_carousel=eq.false&select=id`,
      { method: "PATCH", headers: { Prefer: "return=representation" }, body: { updated_at: at, ...body } });
    return Array.isArray(saved) && saved.length === 1;
  };
  if (pairs) {
    const groups = photos.map(({ order }) => found.filter((slide) => slide.current_order === order));
    if (groups.some((group) => group.length < 1 || group.length > 2) || groups.flat().length !== found.length) return "slides_changed";
    for (const [i, [first, second]] of groups.entries()) {
      if (second && !await change(second, { deleted_from_carousel: true,
        fields: { ...second.fields, "Deleted From Carousel": true, [GALLERY_RELEASE_RECEIPT]: { at, retired: "duplicate slide" } } })) return "slides_changed";
      if (!first.fields[GALLERY_RELEASE_RECEIPT] && !await change(first, { fields: { ...first.fields, ...fields[i] } })) return "slides_changed";
    }
  } else if (existing) {
    if (found.length !== photos.length || found.some((slide, i) => slide.current_order !== i + 1 || !slide.updated_at
      || slide.fields?.["Final Image URL"] !== photos[i].url)) return "slides_changed";
    for (const [i, slide] of found.entries()) {
      if (slide.fields[GALLERY_RELEASE_RECEIPT]) continue;
      if (!await change(slide, { fields: { ...slide.fields, ...fields[i], ...(parentFailed || refused ? { ...FRESH_CHILD, [`${GALLERY_RELEASE_RECEIPT}_Prior_Child`]: text(slide.fields.IG_Child_Container_ID) } : {}) } })) return "slides_changed";
    }
  } else if (!found.length) {
    // One request, so a partial set is never stored.
    await rest(env, "carousel_slides?select=airtable_record_id", { method: "POST", headers: { Prefer: "return=representation" },
      body: fields.map((f, i) => ({ airtable_record_id: galleryRecordId(number, i + 1), current_order: i + 1, deleted_from_carousel: false, fields: f })) });
  } else if (found.length !== photos.length || found.some((slide, i) => slide.airtable_record_id !== galleryRecordId(number, i + 1))) return "other_slides_exist";
  return null;
}

async function releaseOne(env, id, { nowMs, rest, read, atomic, fetcher }) {
  return withOutputApprovalLock(env.STUDIO_MEDIA, id, async () => {
    const entry = await read(id), row = entry?.row, blocked = galleryReleaseBlock(row, nowMs);
    if (blocked) return blocked;
    if (await env.STUDIO_MEDIA.head(`studio/state/initial-publish-fence/v1/${id}.json`)) return "send_started";
    const { at, was, hold, number } = GALLERY_RELEASE_PLAN[id], photos = galleryPhotos(row);
    const near = await rest(env, `platform_outputs?content_profile_id=eq.${enc(entry.profileUuid)}&platform=eq.${enc(row.platform)}`
      + `&scheduled_post_date=gt.${enc(new Date(ms(at) - COLLISION_MS).toISOString())}`
      + `&scheduled_post_date=lt.${enc(new Date(ms(at) + COLLISION_MS).toISOString())}`
      + `&airtable_record_id=neq.${id}&output_status=not.in.(Cancelled,Skipped)&select=airtable_record_id&limit=1`);
    if (!Array.isArray(near)) throw new Error("gallery_calendar_unverified");
    if (near.length) return "slot_taken";
    const hashes = await Promise.all(photos.map((photo) => imageHash(photo.url, fetcher)));
    const stopped = await saveSlides(env, row, photos, hashes, new Date(nowMs).toISOString(), rest);
    if (stopped) return stopped;
    const patch = galleryReleasePatch(entry, photos, hashes, nowMs);
    const checked = inspectNativeGalleryPublicationPackage({ ...row, ...patch }, await rest(env, slidesPath(number)));
    if (!checked.eligible) return checked.reason;
    const result = await atomic(env, {
      content_profile_id: entry.profileId, platform: row.platform, output_type: row.platform_output_type,
      platform_output_record_id: id, content_item_id: row.content_item_airtable_id || null, operation_id: `gallery-release-20261228-v1:${id}`,
    }, {
      legacy() { throw new Error("gallery_release_requires_slot_reservation"); },
      async plan({ occupied_reservations: held = [] }) {
        if (held.some((other) => other?.platform_output_record_id !== id
          && Math.abs(ms(other?.scheduled_iso) - ms(at)) < COLLISION_MS)) throw new Error("gallery_slot_reserved");
        return { action: "move", previousIso: was, selectedIso: at };
      },
      async write(_plan, { signal } = {}) {
        const saved = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&updated_at=eq.${enc(row.updated_at)}`
          + `&scheduled_post_date=eq.${enc(row.scheduled_post_date)}&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.${row.do_not_publish}`
          + `&publish_hold_reason=${holdFilter(hold)}&output_status=eq.Approved%20for%20Publishing&select=airtable_record_id`, {
          method: "PATCH", signal, headers: { Prefer: "return=representation" }, body: patch,
        });
        if (!Array.isArray(saved) || saved.length !== 1) throw new Error("gallery_changed_during_write");
        return saved[0];
      },
      async verify() {
        const [saved] = await rest(env, `platform_outputs?airtable_record_id=eq.${id}`
          + "&select=scheduled_post_date,studio_scheduled_at,published_at,publish_hold_reason,do_not_publish,auto_publish_enabled&limit=1") || [];
        if (!saved || saved.do_not_publish !== false || saved.published_at || saved.publish_hold_reason || saved.auto_publish_enabled !== true
          || ms(saved.scheduled_post_date) !== ms(at) || ms(saved.studio_scheduled_at) !== ms(at)) throw new Error("gallery_readback");
        return at;
      },
    });
    return result?.already_committed ? "already_reserved" : "moved";
  });
}

/** Saves why a post was refused, only when the reason changes. */
async function saveRefusal(id, reason, { env, rest, read }) {
  const row = (await read(id))?.row;
  if (!row || bagOf(row)[GALLERY_RELEASE_BLOCKED] === reason) return;
  await rest(env, `platform_outputs?airtable_record_id=eq.${id}&updated_at=eq.${enc(row.updated_at)}`
    + `&publish_hold_reason=${holdFilter(GALLERY_RELEASE_PLAN[id].hold)}&published_at=is.null`, {
    method: "PATCH", headers: { Prefer: "return=minimal" }, body: { error_messages: { ...bagOf(row), [GALLERY_RELEASE_BLOCKED]: reason } } });
}

/** One gallery per run; one small read when nothing is left. */
export async function applyOwnerGalleryRelease(env, {
  nowMs = Date.now(), rest = supabaseRest, atomic = runAtomicScheduleTransaction, fetcher = fetch,
  read = async (id) => (await factorySupabaseApprovalRows(env, [id])).get(id),
} = {}) {
  if (nowMs >= GALLERY_RELEASE_EXPIRES || !env?.STUDIO_MEDIA || studioWriteSource(env) !== "supabase"
    || !studioSupabaseConfigured(env)) return [];
  const waiting = await rest(env, `platform_outputs?airtable_record_id=in.(${Object.keys(GALLERY_RELEASE_PLAN).join(",")})`
    + `&error_messages->${GALLERY_RELEASE_RECEIPT}=is.null&published_at=is.null&select=airtable_record_id,publish_hold_reason&order=output_number.asc&limit=30`);
  if (!Array.isArray(waiting)) throw new Error("gallery_release_read_unavailable");
  const ids = waiting.filter((row) => GALLERY_RELEASE_PLAN[row.airtable_record_id]?.hold === (row.publish_hold_reason ?? null))
    .map((row) => row.airtable_record_id);
  if (!ids.length) return [];
  const id = ids[Math.floor(nowMs / 60000) % ids.length], { number } = GALLERY_RELEASE_PLAN[id];
  let result;
  try { result = { id, number, outcome: await releaseOne(env, id, { nowMs, rest, read, atomic, fetcher }) }; }
  catch (error) {
    result = { id, number, outcome: "error", error: [error?.code, error?.schedule_reservation_phase, error?.message || error]
      .filter(Boolean).join(": ").slice(0, 200) };
  }
  if (result.outcome !== "moved") await saveRefusal(id, result.error || result.outcome, { env, rest, read })
    .catch((error) => console.warn("4874 gallery refusal not saved", id, String(error?.message || error)));
  return [result];
}
