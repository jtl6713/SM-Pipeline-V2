/**
 * One-time repair and release of 12 approved past-due galleries (#4874).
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
 * A post with any other hold, a changed date or caption, or any provider id is
 * left exactly as it is. No provider call, new hold, limit or standing rule.
 * Temporary: remove this file and its worker.js call once complete.
 */
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";
import { studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const GALLERY_RELEASE_EXPIRES = Date.parse("2027-01-02T12:00:00Z");
export const GALLERY_RELEASE_RECEIPT = "Studio_Owner_Gallery_Release_20261228";
export const GALLERY_RELEASE_BLOCKED = "Studio_Owner_Gallery_Release_Blocked_20261228";
const INCOMPLETE = "native_ig_gallery_manifest_incomplete — inspect exact slide identities before rearm";
const LETTERED = "QA-IG-AP1C: C9 slides missing for lettered CDN — Worker pulseAp0cSlides before publish";
const NO_SLIDES = "QA-IG-AP0C: no C9 final slides — Worker pulseAp0cSlides before publish";
const EXACT = "QA-IG-AP0C: Native Photo Route exact-source missing C9 slides — Item4 producer / pulseAp0cSlides required (not blind AP1C)";
const SOURCE = "approved_manifest_source_invalid — creative retarget required";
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
  recxk9RUc2AusHTSz: { number: 10928, photos: 8, hold: NO_SLIDES, was: "2026-12-18T03:29:52.537Z", at: "2027-02-05T19:00:00.000Z" },
});

const enc = encodeURIComponent;
const ms = (value) => Date.parse(String(value || ""));
const text = (value) => (value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value).trim());
const empty = (value) => ["", "[]", "{}", "0", "false", "null"].includes(text(value));
const bagOf = (row) => (row?.error_messages && typeof row.error_messages === "object" && !Array.isArray(row.error_messages)
  ? row.error_messages : {});
const COLLISION_MS = 5 * 60 * 1000, MAX_BYTES = 12 * 1024 * 1024;
/** Any provider identity. Local attempt counters alone only recorded the missing slides. */
const PROVIDER = ["Platform_Post_ID", "Platform_Media_ID", "IG_Carousel_Parent_Container_ID", "IG_Carousel_Published_Media_ID",
  "IG_Carousel_Parent_Response_JSON", "IG_Carousel_Publish_Response_JSON", "FB_Photo_IDs_JSON", "FB_Slideshow_Meta_Video_ID",
  "Studio_Publish_Dispatch_Count", "Studio_Publish_Dispatch_At"];
const urlOf = (clip) => text(clip?.url || clip?.src);
const familyOf = (clip) => text(clip?.mediaAssetRecordId || clip?.media_asset_record_id);
const driveOf = (clip) => text(clip?.googleDriveFileId || clip?.google_drive_file_id);

/** The approved photos in posting order, or null when the saved lists disagree. */
export function galleryPhotos(row) {
  const plan = GALLERY_RELEASE_PLAN[row?.airtable_record_id];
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
    || row.publish_method !== "Automated" || row.publish_status !== "Ready to Publish") return "not_approved";
  if (row.do_not_publish !== false || row.publish_hold_reason !== plan.hold || !empty(bag.Publish_Hold_Reason)) return "different_hold";
  if (row.published_at || row.platform_post_url || !empty(row.platform_publish_response)
    || PROVIDER.some((key) => !empty(bag[key]))) return "send_evidence";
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
async function imageHash(url, fetcher) {
  const response = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(12000) });
  if (response.status !== 200 || Number(response.headers.get("Content-Length") || 0) > MAX_BYTES) {
    await response.body?.cancel?.();
    throw new Error("gallery_image_unavailable");
  }
  const data = new Uint8Array(await response.arrayBuffer()), size = jpegSize(data);
  if (size?.width !== 1080 || size.height !== 1350) throw new Error("gallery_image_not_4x5");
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
    auto_publish_enabled: true, publish_retry_eligible: true, updated_at: at,
    selected_assets: { ...row.selected_assets, selected_clips: photos.map((p) => ({ ...p.selected, ...ids(p) })) },
    render_clip_list: photos.map((p) => ({ ...p.render, ...ids(p) })), selected_clip_count: photos.length,
    ...(instagram ? { ig_carousel_status: "Ready for Asset Prep" } : { fb_publish_status: "Ready for Assets" }),
    ...(plan.caption ? { output_caption: plan.caption[1] } : {}),
    error_messages: {
      ...bag, Auto_Publish_Enabled: true, Studio_Publish_Dispatch_Note: "", Publish_Error_Stage: "", Publish_Error_Message: "",
      Publish_Locked_At: "", Publish_Locked_By: "", Publish_Attempt_Count: 0,
      ...(instagram ? { IG_Carousel_Status: "Ready for Asset Prep", IG_Carousel_Error_Stage: "", IG_Carousel_Error_Message: "",
        IG_Carousel_Retry_Count: 0, IG_Carousel_Children_JSON: "", IG_Carousel_Package_Revision: "" } : { FB_Publish_Status: "Ready for Assets" }),
      [GALLERY_RELEASE_RECEIPT]: { version: "v1", output_number: plan.number, profile_record_id: profileId, planned_at: at,
        original_scheduled_at: plan.was, scheduled_for: plan.at, cleared_wording: plan.hold,
        prior_attempts: Number(bag.Publish_Attempt_Count || 0), dropped: plan.drop || [], prior_caption: plan.caption?.[0] ?? null,
        slides: photos.map((p, i) => ({ order: p.order, url: p.url, sha256: hashes[i] })) },
      ...(factory && typeof factory === "object"
        ? { SM_Factory_Supabase_Approval_Receipt: { ...factory, scheduled_for: plan.at, scheduled_timezone: profileTimeZone } } : {}),
    },
  };
}

const slidesPath = (number) => "carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs." + enc(JSON.stringify([number]))
  + "&select=id,airtable_record_id,current_order,deleted_from_carousel,fields,updated_at&order=current_order.asc,airtable_record_id.asc&limit=24";

async function saveSlides(env, row, photos, hashes, at, rest) {
  const { number, existing } = GALLERY_RELEASE_PLAN[row.airtable_record_id];
  const found = await rest(env, slidesPath(number));
  if (!Array.isArray(found)) throw new Error("gallery_slides_unavailable");
  if (found.some(({ fields: f = {} }) => text(f.IG_Child_Container_ID) || text(f.FB_Photo_ID))) return "provider_child_exists";
  const fields = photos.map((photo, i) => slideFields(row, photo, hashes[i], at));
  if (existing) {
    if (found.length !== photos.length || found.some((slide, i) => slide.current_order !== i + 1 || !slide.updated_at
      || slide.fields?.["Final Image URL"] !== photos[i].url)) return "slides_changed";
    for (const [i, slide] of found.entries()) {
      if (slide.fields[GALLERY_RELEASE_RECEIPT]) continue;
      const saved = await rest(env, `carousel_slides?id=eq.${enc(slide.id)}&updated_at=eq.${enc(slide.updated_at)}&deleted_from_carousel=eq.false&select=id`,
        { method: "PATCH", headers: { Prefer: "return=representation" }, body: { updated_at: at, fields: { ...slide.fields, ...fields[i] } } });
      if (!Array.isArray(saved) || saved.length !== 1) return "slides_changed";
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
          + `&scheduled_post_date=eq.${enc(row.scheduled_post_date)}&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.false`
          + `&publish_hold_reason=eq.${enc(hold)}&output_status=eq.Approved%20for%20Publishing&select=airtable_record_id`, {
          method: "PATCH", signal, headers: { Prefer: "return=representation" }, body: patch,
        });
        if (!Array.isArray(saved) || saved.length !== 1) throw new Error("gallery_changed_during_write");
        return saved[0];
      },
      async verify() {
        const [saved] = await rest(env, `platform_outputs?airtable_record_id=eq.${id}`
          + "&select=scheduled_post_date,studio_scheduled_at,published_at,publish_hold_reason,auto_publish_enabled&limit=1") || [];
        if (!saved || saved.published_at || saved.publish_hold_reason || saved.auto_publish_enabled !== true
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
    + `&publish_hold_reason=eq.${enc(GALLERY_RELEASE_PLAN[id].hold)}&published_at=is.null`, {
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
    + "&publish_hold_reason=not.is.null&published_at=is.null&select=airtable_record_id,publish_hold_reason&order=output_number.asc&limit=20");
  if (!Array.isArray(waiting)) throw new Error("gallery_release_read_unavailable");
  const ids = waiting.filter((row) => GALLERY_RELEASE_PLAN[row.airtable_record_id]?.hold === row.publish_hold_reason)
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
