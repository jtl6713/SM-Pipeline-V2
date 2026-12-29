/**
 * One-time write of the owner's approval onto the slides of approved galleries (#4874).
 *
 * Owner decision, Dec 29 2026 08:42 CT: "Add my approval to the slides". He had
 * approved every one of these posts, but "Approved For Final" was never saved on
 * their slides, so Instagram and Facebook preparation would refuse them on their
 * date. This is his decision for these exact posts; the rule that no background
 * worker marks slides final on its own is unchanged.
 *
 * Each entry carries a fingerprint of the caption and the ordered slides (record,
 * image, Drive file, media asset) he decided on. Any difference, hold, send
 * evidence or slide decision leaves the post exactly as it is. Only the slides
 * are written: no post status, date, caption, hold or provider call.
 * Temporary: remove this file and its worker.js call once complete.
 */
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const SLIDE_APPROVAL_EXPIRES = Date.parse("2026-12-31T12:00:00Z");
export const SLIDE_APPROVAL_RECEIPT = "Studio_Owner_Slide_Approval_20261229";
const PER_RUN = 4;
/** Output record id: [output number, fingerprint of what the owner approved]. */
export const SLIDE_APPROVALS = Object.freeze({
  recIorCsOniQbv9n3: [10461, "bb88b97b2e788b0a7908b162"],
  rec5bIppB59ZOoqAR: [10205, "dc2c494f4965efcd36e31aa3"],
  recZZUOojvU7mnQYW: [10487, "99074cfccb424b0d8ac11e51"],
  recEoyaoGOnHBuIAx: [10214, "9f3122823fd533ec535f397c"],
  recyvYSoXIn7O65on: [10207, "d5e8a6059580ae3d6028e405"],
  recb47Ep2N5cn6lC9: [10319, "27989395b31712999c7121b1"],
  rec2h64uHpZRvoP1d: [10432, "e98ca697cb2ac3f79bfe8357"],
  recMwox4BM73Tt6ZK: [10328, "ac2ec5b940953da8761fe28b"],
  recIkzEyedhLA1j9T: [10311, "2b2c06c8880d09a06489edc9"],
  recsK443k84pwX2ZN: [10357, "35e1ab82009d85e8124d5c5c"],
  recNygAzltwzGPPmN: [10251, "96a0fac2c9785c0eb91ace69"],
  recnNoYbLLfxG2E5u: [10313, "736c77347c068c37506a90d4"],
  recZO983kR5OcIOAI: [10503, "5508a093e7af17ebea22d12b"],
  recWLk01kPlyja6J7: [10373, "c9da8e6ff2ced929ca1da85a"],
  recIkVtEliApTNPyq: [9900, "2a2080a4f11cb875bd88c191"],
  recLUshBb0ZXSSU6b: [9896, "1ea9660f869ce9c7096b1285"],
  recNv2wy93hwrsldQ: [9944, "2188ed86f15780a70a289f96"],
  recrVWCYjsDHH4GDt: [9909, "dd159909049836a3380dbdf8"],
  recuCfsJ6aLXOx3Lm: [10166, "a4ad54de0ee9654a31cbeb24"],
  recxMyWFshYUwnnBP: [10151, "30b25016fc0d2e862358a80e"],
  recimNDwPenHpsdAX: [9319, "1bcca114cfb902576712532e"],
  reczRj0lDZimqv4IM: [9807, "0007cc47cedc2fc8e2786291"],
  recZDy4QSLqGHkuq1: [10158, "cec3070106feb981d9c18596"],
  recDytuTgIUVlHEiK: [9401, "6b69dfe0d433e34fa753acf5"],
  rec8O631Ic3ti68Is: [10263, "65bee2b14ffe736d2e66ff3c"],
  recNimqvFhPcQA6Ys: [10420, "89123f932c21116b9d16c6ec"],
  recqpfjbIQQrRZ4ZO: [10427, "1c4639a58520919bf54b467c"],
  recFFqtIBJ5SDiyH7: [10038, "0c15dab5a382c35186b8ba8a"],
  recljujjhbG0fMCcx: [10258, "b5fe313c5b2ca9fcf3faccf1"],
  recbcJJ2oqJsBiDgG: [10396, "537a2e615a8588e4a5dabcaf"],
  recAuKzMLlFWJSLzr: [10260, "d596ddb23785d3e602071dae"],
  recTVQfFTQ8HWopfi: [10275, "8a40de4d717c936119d038d3"],
  recO7nabPyasvJ1bF: [10506, "7542abec4b5d03bd06e9c1fd"],
  recjXbi0HGMZWwLQb: [10349, "11e8065e7a9d3e53f4b8f080"],
  reccAeaOyAYqhnzYr: [10333, "ede71083036cc2784a70fd88"],
  recEdaRX8xXdvSB7h: [10502, "5f62be168a149d1400754ca9"],
  recj0MgqWcvNok85k: [10488, "78e5102c2c3257a970de01a2"],
  recIP8p1GXLi7fuBF: [10428, "131a7cbb1b3ec84f2e61723d"],
  recjLRIMOkMaCEs2y: [10486, "75cd35a1d23855b9f1e58d0d"],
  reckh3ZMzBBAfVYL6: [10505, "b45f728531c9f0edd5692763"],
  receZ5VJ4UBXKgg0V: [10458, "81223dd03dd5235f936d39ad"],
  recWvmgW3HdfyKEK5: [10638, "1f8963b08a8b71d7d3cdc85a"],
  recNvok6XMN6zOSHa: [10671, "ada6079213768df094ac4a22"],
  rec5rWGZ6TuLtLu44: [10424, "ead57a9f22a16296bed85312"],
  recBr7LBeegx0jBz3: [10395, "b8e0d3b736f182d36ca4ffbe"],
  recwhWDbOaVitRWop: [10416, "8daae5fddece35091c4207d9"],
  recNRKHOuETa0ZOPs: [10393, "a89773905c4f7b42179dd675"],
  recDUUkJMl9JlEtoV: [9313, "bc21a2cac3e192237613e989"],
  recDj9vaLRyFhlhu4: [9932, "415e96e63743bf7dd1d442d7"],
  recG65NwoAovLyKzP: [9332, "4d00cd3b9f55f48091b87d5d"],
  recu8Z6SmeKf1PuLB: [9940, "f0353ca44516a552c9f35d4a"],
  recSiZREAQuoicqm7: [8357, "d05a73bcbf2dc70168264583"],
  recH0tGEBIomT77Ew: [9868, "9179f3e587139013a74f42ca"],
  rec77qGRwv3DadiFm: [9882, "9b650d3ab912a8bf6a033744"],
  recVcUDfgKDruzgQW: [9893, "47533fb31f8a5b1fe14f078d"],
  rec8QOcSMJOUIrI6O: [9895, "4454c3fe74c4dab63d35e7a5"],
  reczkEsPLQ7r2DKrt: [9905, "d6ac0f2e5094ca7d654e1050"],
  recl1JDd3hoyCOQLM: [8138, "5d64707a871670cfb4251327"],
  recHS9wbhrIEiwNsM: [8417, "c14ee24f63e61fd0fdd7c11d"],
  rech1XOPlAResujXr: [10013, "9ffec8a1686bbdc92481ee19"],
  rec0zq77NEKd3tB6Q: [10204, "f9f45e48a405e7aaa080b13e"],
  recJFaMHOB1bOclk1: [9930, "af8123a01715bbbef3eb0c9c"],
  reclk3wIbrqlA3jCJ: [9939, "bd2dae5a79705a6dffadb0f8"],
  recGYjVxG0zT7a5wl: [9275, "cb2afc9e6a79b055c8cd16c9"],
});

const enc = encodeURIComponent;
const text = (value) => String(value ?? "").trim();

export async function slideApprovalFingerprint(row, slides) {
  const body = JSON.stringify([row.output_caption, slides.map(({ airtable_record_id: id, current_order: order, fields: f = {} }) =>
    [id, order, f["Final Image URL"], f.Asset_4x5_Public_URL, f["Google Drive File ID"], f.Asset_Family_Key])]);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
}

const marked = (slide) => slide.fields?.["Approved For Final"] === true;

/** Null when this is exactly the approved, unheld, never-sent gallery. */
export async function slideApprovalBlock(row, slides) {
  const [number, fingerprint] = SLIDE_APPROVALS[row?.airtable_record_id] || [];
  if (!number || row.output_number !== number || row.test_run_id) return "identity";
  if (!["Instagram Carousel", "Facebook Photo Set"].includes(row.platform_output_type)) return "type";
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing") return "not_approved";
  if (row.do_not_publish !== false || text(row.publish_hold_reason)) return "held";
  if (row.published_at || text(row.platform_post_url) || ["post_id", "ig_parent", "ig_media", "fb_photos"].some((key) => text(row[key]))) return "send_evidence";
  if (!Array.isArray(slides) || !slides.length) return "slides_missing";
  for (const slide of slides) {
    const f = slide.fields || {};
    if (!slide.updated_at || f["Review Status"] !== "Final Approved" || f.Shared_Asset_Approved !== true) return "slide_not_reviewed";
    if (text(f.IG_Child_Container_ID) || text(f.FB_Photo_ID)) return "provider_child_exists";
    // A saved "no" is a decision; only a missing mark is completed.
    if (f["Approved For Final"] != null && !marked(slide)) return "slide_decision_changed";
  }
  if (await slideApprovalFingerprint(row, slides) !== fingerprint) return "content_changed";
  const checked = inspectNativeGalleryPublicationPackage(row, slides);
  return checked.eligible ? null : checked.reason;
}

const OUTPUT_SELECT = "airtable_record_id,output_number,platform,platform_output_type,studio_output_type,review_status,output_status,"
  + "do_not_publish,publish_hold_reason,test_run_id,published_at,platform_post_url,output_caption,selected_clip_count,selected_assets,render_clip_list,"
  + "post_id:error_messages->>Platform_Post_ID,ig_parent:error_messages->>IG_Carousel_Parent_Container_ID,"
  + "ig_media:error_messages->>IG_Carousel_Published_Media_ID,fb_photos:error_messages->>FB_Photo_IDs_JSON";

async function approveOne(env, id, { nowMs, rest }) {
  const [number] = SLIDE_APPROVALS[id];
  const slides = await rest(env, "carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs." + enc(JSON.stringify([number]))
    + "&select=id,airtable_record_id,current_order,deleted_from_carousel,fields,updated_at&order=current_order.asc,airtable_record_id.asc&limit=12");
  if (!Array.isArray(slides)) throw new Error("slide_approval_read_unavailable");
  if (slides.length && slides.every(marked)) return null;
  const [row] = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&select=${OUTPUT_SELECT}&limit=1`) || [];
  const blocked = await slideApprovalBlock(row, slides);
  if (blocked) return blocked;
  const at = new Date(nowMs).toISOString();
  for (const slide of slides) {
    if (marked(slide)) continue;
    // Publishing needs every slide marked, so an interrupted set cannot post.
    const saved = await rest(env, `carousel_slides?id=eq.${enc(slide.id)}&updated_at=eq.${enc(slide.updated_at)}&deleted_from_carousel=eq.false&select=id`, {
      method: "PATCH", headers: { Prefer: "return=representation" },
      body: { updated_at: at, fields: { ...slide.fields, "Approved For Final": true,
        [SLIDE_APPROVAL_RECEIPT]: { at, decision: "owner 2026-12-29: add my approval to the slides", output_number: number } } },
    });
    if (!Array.isArray(saved) || saved.length !== 1) return "slide_changed_during_write";
  }
  return "approved";
}

/** Four posts per minute, in turn; a finished post costs one small read. */
export async function applyOwnerSlideApprovals(env, { nowMs = Date.now(), rest = supabaseRest } = {}) {
  if (nowMs >= SLIDE_APPROVAL_EXPIRES || !env?.STUDIO_MEDIA || studioWriteSource(env) !== "supabase"
    || !studioSupabaseConfigured(env)) return [];
  const ids = Object.keys(SLIDE_APPROVALS), turns = Math.ceil(ids.length / PER_RUN);
  const start = (Math.floor(nowMs / 60000) % turns) * PER_RUN, results = [];
  for (const id of ids.slice(start, start + PER_RUN)) {
    const number = SLIDE_APPROVALS[id][0];
    try {
      const outcome = await withOutputApprovalLock(env.STUDIO_MEDIA, id, () => approveOne(env, id, { nowMs, rest }));
      if (outcome) results.push({ number, outcome });
    } catch (error) {
      results.push({ number, outcome: "error", error: String(error?.message || error).slice(0, 160) });
    }
  }
  return results;
}
