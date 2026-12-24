/**
 * After one failed-parent recreate, Meta can reject the replacement parent with
 * the same 2207032 create-media error while the original child containers stay
 * FINISHED. Those children cannot be reused. Clear them once, with the failed
 * replacement parent, so AP1C can create fresh children from the staged public
 * images. Never publishes, never changes the schedule, and never repeats.
 */
import { patchOutputReceipts, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";
import { FAILED_PARENT_RECREATE_RECEIPT, FAILED_PARENT_FILTER, carouselParentProviderFailed } from "./carousel-failed-parent-recreate.mjs";

export const FAILED_PARENT_CHILD_RECREATE_RECEIPT = "Studio_Carousel_Failed_Parent_Child_Recreate_v1";

const RECORD = /^rec[A-Za-z0-9]{14}$/;

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

function slideIdsOf(bag) {
  const raw = bag["Carousel Slides"];
  if (!Array.isArray(raw)) return [];
  return raw.map((id) => String(id || "").trim()).filter((id) => RECORD.test(id));
}

export function carouselFailedParentChildRecreateCandidate(row, nowMs = Date.now()) {
  if (!row || String(row.platform || "") !== "Instagram") return false;
  if (String(row.platform_output_type || "") !== "Instagram Carousel") return false;
  if (row.test_run_id || row.published_at || row.platform_post_url) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  if (row.auto_publish_enabled !== true || row.do_not_publish === true) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return false;
  const bag = bagOf(row);
  if (bag[FAILED_PARENT_CHILD_RECREATE_RECEIPT]) return false;
  const prior = bag[FAILED_PARENT_RECREATE_RECEIPT];
  if (!prior || typeof prior !== "object") return false;
  if (String(bag.IG_Carousel_Published_Media_ID || bag.Platform_Post_ID || "").trim()) return false;
  const parent = String(bag.IG_Carousel_Parent_Container_ID || "").trim();
  const original = String(prior.failed_parent_container_id || "").trim();
  if (!parent || !original || parent === original) return false;
  if (!carouselParentProviderFailed(row)) return false;
  const evidence = `${bag.IG_Carousel_Parent_Response_JSON || ""}\n${bag.IG_Carousel_Error_Message || ""}\n${bag.IG_Carousel_Publish_Response_JSON || ""}`;
  if (!/2207032/.test(evidence)) return false;
  const children = Number(row.ig_carousel_child_count || 0);
  if (!Number.isSafeInteger(children) || children < 2 || children > 10) return false;
  // The scanned projection can omit the slide list (10734). The run then has to
  // prove the complete set from the slides themselves before any write.
  if (bag["Carousel Slides"] == null) return Number.isSafeInteger(row.output_number) && row.output_number > 0;
  return slideIdsOf(bag).length === children;
}

/** The complete live slide set of this exact output, in order, or null. */
export function exactOutputSlides(row, slides) {
  const children = Number(row?.ig_carousel_child_count || 0);
  if (!Array.isArray(slides) || slides.length !== children) return null;
  const ids = new Set();
  for (let index = 0; index < slides.length; index++) {
    const slide = slides[index], fields = slide?.fields || {};
    if (!RECORD.test(String(slide?.airtable_record_id || "")) || Number(slide.current_order) !== index + 1) return null;
    if (JSON.stringify(fields["Platform Output"]) !== JSON.stringify([row.airtable_record_id])) return null;
    if (JSON.stringify(fields.PO_Output_ID) !== JSON.stringify([row.output_number])) return null;
    ids.add(slide.airtable_record_id);
  }
  return ids.size === children ? [...ids] : null;
}

export function carouselFailedParentChildSlidePatch(slide) {
  const fields = slide?.fields && typeof slide.fields === "object" && !Array.isArray(slide.fields)
    ? { ...slide.fields }
    : null;
  if (!fields || !RECORD.test(String(slide?.airtable_record_id || ""))) return null;
  const publicUrl = String(fields.IG_Public_Asset_URL || "").trim();
  const publicStatus = String(fields.IG_Public_Asset_Status || "").trim().toLowerCase();
  if (publicStatus !== "ready" || !/^https:\/\//i.test(publicUrl)) return null;
  const child = String(slide.ig_child_container_id || fields.IG_Child_Container_ID || "").trim();
  if (!child && !String(fields.IG_Child_Container_Status || "").trim()) {
    return { id: slide.airtable_record_id, updated_at: slide.updated_at || null, already_clear: true, fields };
  }
  fields.IG_Child_Container_ID = "";
  fields.IG_Child_Container_Status = "";
  fields.IG_Child_Container_Error = "";
  fields.IG_Child_Container_Response_JSON = "";
  fields.IG_Child_Container_Created_At = "";
  fields.IG_Child_Container_Last_Checked_At = "";
  fields.IG_Carousel_Item_Ready = false;
  return { id: slide.airtable_record_id, updated_at: slide.updated_at || null, already_clear: false, fields, child };
}

export function carouselFailedParentChildRecreatePatch(row, clearedChildIds, nowMs = Date.now()) {
  if (!carouselFailedParentChildRecreateCandidate(row, nowMs)) return null;
  const bag = bagOf(row);
  const failedParent = String(bag.IG_Carousel_Parent_Container_ID || "").trim();
  const nextBag = { ...bag };
  delete nextBag.IG_Carousel_Parent_Container_ID;
  nextBag.IG_Carousel_Status = "Assets Ready";
  nextBag.IG_Carousel_Parent_Status = "Not Created";
  nextBag.IG_Carousel_Children_Ready_Count = 0;
  nextBag.IG_Carousel_Error_Stage = "";
  nextBag.IG_Carousel_Error_Message = "";
  nextBag.Publish_Retry_Eligible = true;
  nextBag.Studio_Publish_Dispatch_Note =
    "past-due-arm: replacement IG carousel parent ERROR 2207032 → Assets Ready for one fresh child recreate";
  nextBag[FAILED_PARENT_CHILD_RECREATE_RECEIPT] = {
    at: new Date(nowMs).toISOString(),
    output_number: row.output_number ?? null,
    airtable_record_id: row.airtable_record_id,
    failed_parent_container_id: failedParent,
    cleared_child_container_ids: clearedChildIds,
  };
  return {
    body: {
      ig_carousel_status: "Assets Ready",
      publish_status: "Ready to Publish",
      publish_retry_eligible: true,
      error_messages: nextBag,
      updated_at: new Date(nowMs).toISOString(),
    },
  };
}

export async function studioHealIgCarouselFailedParentChildRecreate(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [] };
  }
  const rest = options.rest || ((path, init) => supabaseRest(env, path, init));
  const limit = Math.max(1, Math.min(2, Number(options.limit || 1)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const select = [
    "airtable_record_id", "output_number", "platform", "platform_output_type",
    "review_status", "output_status", "do_not_publish", "auto_publish_enabled",
    "test_run_id", "published_at", "platform_post_url", "scheduled_post_date",
    "publish_status", "publish_hold_reason", "publish_retry_eligible", "ig_carousel_status",
    "ig_carousel_child_count", "ig_carousel_children_ready_count",
    "error_messages:studio_home_overview_error_messages",
    "parent_publish_attempts:error_messages->>IG_Carousel_Publish_Attempt_Count",
  ].join(",");
  const scanned = await rest(
    "platform_outputs?test_run_id=is.null&published_at=is.null&platform_post_url=is.null"
    + "&platform=eq.Instagram"
    + "&platform_output_type=eq." + encodeURIComponent("Instagram Carousel")
    + "&review_status=eq.Approved"
    + "&output_status=eq." + encodeURIComponent("Approved for Publishing")
    + "&auto_publish_enabled=eq.true"
    + "&scheduled_post_date=lte." + due
    + FAILED_PARENT_FILTER
    // Only rows with the first recreate used and this one still unused.
    + "&error_messages->" + FAILED_PARENT_RECREATE_RECEIPT + "=not.is.null"
    + "&error_messages->" + FAILED_PARENT_CHILD_RECREATE_RECEIPT + "=is.null"
    + "&select=" + select
    + "&order=scheduled_post_date.asc"
    + "&limit=" + limit);
  if (!Array.isArray(scanned)) throw new Error("carousel_failed_parent_child_recreate_inventory_unavailable");
  const healed = [];
  for (const row of scanned) {
    if (!carouselFailedParentChildRecreateCandidate(row, nowMs)) continue;
    const bag = bagOf(row);
    let ids = slideIdsOf(bag);
    const listed = bag["Carousel Slides"] != null;
    const slides = await rest(
      "carousel_slides?" + (listed
        ? "airtable_record_id=in.(" + ids.map(encodeURIComponent).join(",") + ")"
        : "fields->PO_Output_ID=cs." + encodeURIComponent(JSON.stringify([row.output_number])))
      + "&deleted_from_carousel=eq.false"
      + "&select=airtable_record_id,current_order,ig_child_container_id,fields,updated_at"
      + "&order=current_order.asc&limit=20",
    );
    if (!listed) ids = exactOutputSlides(row, slides);
    if (!ids || !Array.isArray(slides) || slides.length !== ids.length) continue;
    const byId = new Map(slides.map((slide) => [String(slide.airtable_record_id || ""), slide]));
    const patches = [];
    for (const id of ids) {
      const patch = carouselFailedParentChildSlidePatch(byId.get(id));
      if (!patch) {
        patches.length = 0;
        break;
      }
      patches.push(patch);
    }
    if (patches.length !== ids.length) continue;
    const cleared = [];
    let slideWriteFailed = false;
    for (const patch of patches) {
      if (patch.child) cleared.push(patch.child);
      if (patch.already_clear) continue;
      const selector = "carousel_slides?airtable_record_id=eq." + encodeURIComponent(patch.id)
        + (patch.updated_at ? "&updated_at=eq." + encodeURIComponent(patch.updated_at) : "");
      const updated = await rest(selector, {
        method: "PATCH",
        body: {
          fields: patch.fields,
          ig_child_container_id: null,
          updated_at: new Date(nowMs).toISOString(),
        },
        headers: { Prefer: "return=representation" },
      });
      if (!Array.isArray(updated) || updated.length !== 1) {
        slideWriteFailed = true;
        break;
      }
    }
    if (slideWriteFailed) continue;
    const outputPatch = carouselFailedParentChildRecreatePatch(row, cleared, nowMs);
    if (!outputPatch) continue;
    const written = await patchOutputReceipts(env,
      "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
      + "&published_at=is.null",
      {
        method: "PATCH",
        body: outputPatch.body,
        headers: { Prefer: "return=minimal" },
        scannedBag: row.error_messages,
        scannedRow: row,
      });
    if (written == null) continue;
    healed.push({
      id: row.airtable_record_id,
      output_number: row.output_number ?? null,
      failed_parent_container_id: bag.IG_Carousel_Parent_Container_ID || null,
      cleared_child_count: cleared.length,
    });
    if (healed.length >= limit) break;
  }
  return { healed };
}
