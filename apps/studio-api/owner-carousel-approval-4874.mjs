/**
 * One-time application of the owner's Factory approval to three Instagram
 * carousels (#4874).
 *
 * Factory accepted 9352, 9400 and 9765 on 2026-12-22T17:34:30Z, but their
 * slides never received "Approved For Final". On 2026-12-24 the owner directed
 * that this approval be applied. That is an exception for these exact packages;
 * the rule that no background worker marks slides final is otherwise unchanged.
 *
 * Every image, its order, its public bytes and the caption must still equal what
 * was approved, or nothing is written. Slide 2 of 9352 and 9765 also carries a
 * stale "Watermarked Image URL" naming another slide's photo. Instagram staging
 * prefers that field, so it is set to the approved image. The output then
 * returns to normal asset preparation. No provider call, schedule change or
 * hold release happens here.
 */
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { patchOutputReceipts, studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const OWNER_CAROUSEL_APPROVAL_RECEIPT = "Studio_Owner_Carousel_Approval_20261224";
export const OWNER_CAROUSEL_APPROVAL_EXPIRES = Date.parse("2026-12-27T00:00:00Z");
const REQUEST_ID = "3aefb1f7-9090-4eea-aef3-9dd1b39ef71b";
const ACTOR = "recaKAksAFrEv21RO";
const IDLE_MS = 60 * 60 * 1000;
const MAX_BYTES = 8 * 1024 * 1024;

export const OWNER_CAROUSEL_APPROVALS = Object.freeze({
  recv9QTdtuK3pjdeg: { number: 9352, status: "Retry Pending", approved_at: "2026-12-22T17:34:30.895Z", slides: [
    ["recOQnB9qTCPkvNjn", "f19a5787db73c22adbe17aab0ed34954d751dda8666a69b9ad6faa3bde0a4d07"],
    ["recpTYkEMVDEEBpCo", "a24853498e653ca1d2051a7cc25e924e3517880c1ec9835992c7fb5518f7eaae"],
    ["recmWIkQPjGyVhQn1", "63e2f7809544302ce4a4d0263b2753a47071455aa186c64ffd5f4d5b70daa718"],
    ["recTHXtx1W5gsKcSt", "c0584e398143220411350d04d448c63a0389eefe637915734d613336bec03b8e"]] },
  recckxlmG8R3BkLGE: { number: 9400, status: "Retry Pending", approved_at: "2026-12-22T17:34:30.413Z", slides: [
    ["recCmIt467zAT7VCM", "cd78fe73e263cf2250cd9e74ba9ec9fe895d610bb29c463539ab3b92b0e31403"],
    ["rec9mCIWJIGoEqgly", "eb33390c69e9eb222c02bd53f58d75f43cb58e2b846499a3b600f602d75e9d17"]] },
  recjuk2fYbn3bseYS: { number: 9765, status: "Preparing Assets", approved_at: "2026-12-22T17:34:30.505Z", slides: [
    ["rec98LAnrAYziHpRX", "7bc4da7f6b07321bce2f10baa69d4a95094f1b8fa560d3e561f88e2a1b114129"],
    ["rec6T3UgurxaJXG1P", "535a2c84a369d563a36593e53c51403e4119350f36f26534532280bb04e0a7c8"],
    ["recPPceNqMFRUAs6X", "8617a933776e0699833ab3cfc5ce9ce5090020b10fc0ea98b62af84cdaca5955"],
    ["recMZB7YqBLTMmFUb", "4c157a8e1676e1cbb575b5195233e37f669ebe4aa07838182ae13f07855f1681"]] },
});

const enc = encodeURIComponent;
const text = (value) => String(value ?? "").trim();
export const approvedSlideUrl = (id, index) =>
  `https://media.chicagoshining.com/studio/previews/lettered/${id}/${index}.jpg`;

/** Null when the output is exactly the approved, unpublished, idle package. */
export function ownerApprovalOutputBlock(row, nowMs) {
  const spec = OWNER_CAROUSEL_APPROVALS[row?.airtable_record_id];
  if (!spec || row.output_number !== spec.number) return "identity";
  const bag = row.error_messages || {};
  if (bag[OWNER_CAROUSEL_APPROVAL_RECEIPT]) return "already_applied";
  if (row.platform !== "Instagram" || row.platform_output_type !== "Instagram Carousel" || row.test_run_id) return "type";
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing"
    || row.publish_status !== "Ready to Publish" || row.auto_publish_enabled !== true) return "not_approved";
  if (row.do_not_publish !== false || text(row.publish_hold_reason)) return "held";
  if (row.published_at || text(row.platform_post_url)
    || ["Platform_Post_ID", "IG_Carousel_Published_Media_ID", "IG_Carousel_Parent_Container_ID"].some((key) => text(bag[key]))) return "provider_identity";
  if (row.ig_carousel_status !== spec.status || text(bag.Publish_Locked_At) || text(bag.Publish_Locked_By)) return "stage_changed";
  if (!(nowMs - Date.parse(row.updated_at) >= IDLE_MS)) return "recently_active";
  const receipt = bag.SM_Factory_Supabase_Approval_Receipt || {};
  if (receipt.request_id !== REQUEST_ID || receipt.approval_actor_record_id !== ACTOR
    || receipt.approved_at !== spec.approved_at || receipt.output_record_id !== row.airtable_record_id
    || receipt.actor_provenance !== "authenticated_factory_submission") return "approval_receipt";
  try {
    const signed = JSON.parse(bag.SM_Scheduling_Approval_Preflight_v1.signature);
    if (signed[0] !== row.airtable_record_id || !text(row.output_caption) || signed.at(-1) !== row.output_caption) return "caption_changed";
  } catch { return "caption_changed"; }
  const clips = row.selected_assets?.selected_clips;
  for (const list of [clips, row.render_clip_list]) {
    if (!Array.isArray(list) || list.length !== spec.slides.length) return "manifest_changed";
    if (list.some((clip, i) => clip?.url !== approvedSlideUrl(row.airtable_record_id, i) || clip.sha256 !== spec.slides[i][1])) return "manifest_changed";
  }
  return null;
}

/** Null when the live slides are the approved set with no Instagram child yet. */
export function ownerApprovalSlidesBlock(row, slides) {
  const spec = OWNER_CAROUSEL_APPROVALS[row.airtable_record_id];
  if (!Array.isArray(slides) || slides.length !== spec.slides.length) return "slide_set_changed";
  for (let i = 0; i < slides.length; i += 1) {
    const f = slides[i].fields || {};
    if (slides[i].airtable_record_id !== spec.slides[i][0] || !slides[i].updated_at
      || f["Review Status"] !== "Final Approved" || f.Shared_Asset_Approved !== true
      || f["Current Image URL"] !== approvedSlideUrl(row.airtable_record_id, i)
      || f.SM_4630_IG_Original_Drive_Provenance_v1?.public_sha256 !== spec.slides[i][1]) return "slide_changed";
    if (text(f.IG_Child_Container_ID)) return "provider_child_exists";
    const flag = f["Approved For Final"];
    if (flag != null && !(flag === true && f[OWNER_CAROUSEL_APPROVAL_RECEIPT])) return "slide_decision_changed";
  }
  const asFinal = slides.map((s) => ({ ...s, fields: { ...s.fields, "Approved For Final": true } }));
  const checked = inspectNativeGalleryPublicationPackage(row, asFinal);
  return checked.eligible && checked.slide_count === spec.slides.length ? null : checked.reason;
}

async function bytesMatch(url, sha, fetcher) {
  const response = await fetcher(url, { redirect: "manual", signal: AbortSignal.timeout(12000) });
  if (response.status !== 200 || Number(response.headers.get("Content-Length") || 0) > MAX_BYTES) {
    await response.body?.cancel?.();
    return false;
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await response.arrayBuffer()));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("") === sha;
}

const OUTPUT_SELECT = ["airtable_record_id", "output_number", "platform", "platform_output_type", "studio_output_type",
  "review_status", "output_status", "publish_status", "do_not_publish", "auto_publish_enabled", "publish_hold_reason",
  "publish_retry_eligible", "test_run_id", "published_at", "platform_post_url", "scheduled_post_date",
  "ig_carousel_status", "output_caption", "selected_clip_count", "selected_assets", "render_clip_list",
  "error_messages", "updated_at"].join(",");

async function applyOne(env, id, { nowMs, fetcher, rest, patchOutput }) {
  const spec = OWNER_CAROUSEL_APPROVALS[id];
  const [row] = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&select=${OUTPUT_SELECT}&limit=1`) || [];
  const blocked = ownerApprovalOutputBlock(row, nowMs);
  if (blocked) return blocked;
  const slides = await rest(env, "carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."
    + enc(JSON.stringify([spec.number])) + "&select=id,airtable_record_id,current_order,deleted_from_carousel,fields,updated_at"
    + "&order=current_order.asc,airtable_record_id.asc&limit=12");
  const slideBlock = ownerApprovalSlidesBlock(row, slides);
  if (slideBlock) return slideBlock;
  for (let i = 0; i < slides.length; i += 1) {
    if (!await bytesMatch(approvedSlideUrl(id, i), spec.slides[i][1], fetcher)) return "public_bytes_changed";
  }
  const at = new Date(nowMs).toISOString();
  const receipt = { at, decision: "owner 2026-12-24: apply my Dec 22 approval", approval_actor_record_id: ACTOR,
    factory_request_id: REQUEST_ID, factory_approved_at: spec.approved_at, output_number: spec.number };
  for (let i = 0; i < slides.length; i += 1) {
    const slide = slides[i], url = approvedSlideUrl(id, i);
    if (slide.fields[OWNER_CAROUSEL_APPROVAL_RECEIPT]) continue;
    const written = await rest(env, `carousel_slides?id=eq.${enc(slide.id)}&airtable_record_id=eq.${enc(slide.airtable_record_id)}`
      + `&updated_at=eq.${enc(slide.updated_at)}&deleted_from_carousel=eq.false&select=id`, {
      method: "PATCH", headers: { Prefer: "return=representation" },
      body: { updated_at: at, fields: { ...slide.fields, "Approved For Final": true, "Watermarked Image URL": url,
        ...(slide.fields.IG_Public_Asset_URL ? { IG_Public_Asset_URL: url } : {}),
        [OWNER_CAROUSEL_APPROVAL_RECEIPT]: { ...receipt, slide_order: i + 1, public_sha256: spec.slides[i][1],
          prior_watermarked_url: slide.fields["Watermarked Image URL"] ?? null,
          prior_staged_url: slide.fields.IG_Public_Asset_URL ?? null } } },
    });
    // The output stays in its stopped stage, so a partial set cannot publish.
    if (!Array.isArray(written) || written.length !== 1) return "slide_changed_during_write";
  }
  const bag = { ...row.error_messages, IG_Carousel_Status: "Ready for Asset Prep",
    IG_Carousel_Error_Stage: "", IG_Carousel_Error_Message: "",
    [OWNER_CAROUSEL_APPROVAL_RECEIPT]: { ...receipt, prior_stage: row.ig_carousel_status,
      prior_error: text(row.error_messages.IG_Carousel_Error_Message).slice(0, 300) } };
  const updated = await patchOutput(env, `platform_outputs?airtable_record_id=eq.${id}&published_at=is.null`, {
    method: "PATCH", headers: { Prefer: "return=minimal" }, scannedBag: row.error_messages, scannedRow: row,
    body: { ig_carousel_status: "Ready for Asset Prep", publish_retry_eligible: true, updated_at: at, error_messages: bag },
  });
  return updated == null ? "output_changed_during_write" : "applied";
}

export async function applyOwnerCarouselApprovals(env, { nowMs = Date.now(), fetcher = fetch,
  rest = supabaseRest, patchOutput = patchOutputReceipts } = {}) {
  if (env?.STUDIO_OWNER_CAROUSEL_APPROVAL === "false" || nowMs >= OWNER_CAROUSEL_APPROVAL_EXPIRES
    || !env?.STUDIO_MEDIA || studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) return [];
  // One small indexed read; it returns nothing once all three carry receipts.
  const pending = await rest(env, `platform_outputs?airtable_record_id=in.(${Object.keys(OWNER_CAROUSEL_APPROVALS).join(",")})`
    + `&error_messages->${OWNER_CAROUSEL_APPROVAL_RECEIPT}=is.null&select=airtable_record_id&limit=3`);
  if (!Array.isArray(pending)) throw new Error("owner_carousel_approval_read_unavailable");
  const results = [];
  for (const { airtable_record_id: id } of pending) {
    if (!OWNER_CAROUSEL_APPROVALS[id]) continue;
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
