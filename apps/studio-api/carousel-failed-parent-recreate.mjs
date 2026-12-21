/**
 * Past-due Instagram carousel whose Meta parent container finished ERROR 2207032
 * cannot be published. Children that are already FINISHED stay. Clear only the
 * failed parent identity once so AP3C can create a replacement parent. Never
 * creates children, never publishes, and never repeats after the recreate receipt.
 */
import { patchOutputReceipts, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";

export const FAILED_PARENT_RECREATE_RECEIPT = "Studio_Carousel_Failed_Parent_Recreate_v1";

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

export function carouselFailedParentRecreateCandidate(row, nowMs = Date.now()) {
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
  if (bag[FAILED_PARENT_RECREATE_RECEIPT]) return false;
  if (String(bag.IG_Carousel_Published_Media_ID || bag.Platform_Post_ID || "").trim()) return false;
  const parent = String(bag.IG_Carousel_Parent_Container_ID || "").trim();
  if (!parent) return false;
  const parentStatus = String(bag.IG_Carousel_Parent_Status || "").trim().toUpperCase();
  if (parentStatus !== "ERROR") return false;
  const evidence = `${bag.IG_Carousel_Parent_Response_JSON || ""}\n${bag.IG_Carousel_Error_Message || ""}\n${bag.IG_Carousel_Publish_Response_JSON || ""}`;
  if (!/2207032/.test(evidence)) return false;
  const ready = Number(row.ig_carousel_children_ready_count || 0);
  const children = Number(row.ig_carousel_child_count || 0);
  if (!(ready >= 2 && children >= 2 && ready === children)) return false;
  return true;
}

export function carouselFailedParentRecreatePatch(row, nowMs = Date.now()) {
  if (!carouselFailedParentRecreateCandidate(row, nowMs)) return null;
  const bag = bagOf(row);
  const failedParent = String(bag.IG_Carousel_Parent_Container_ID || "").trim();
  const nextBag = { ...bag };
  delete nextBag.IG_Carousel_Parent_Container_ID;
  nextBag.IG_Carousel_Status = "Children Ready";
  nextBag.IG_Carousel_Parent_Status = "Not Created";
  nextBag.IG_Carousel_Error_Stage = "";
  nextBag.IG_Carousel_Error_Message = "";
  nextBag.Publish_Retry_Eligible = true;
  nextBag.Studio_Publish_Dispatch_Note =
    "past-due-arm: IG carousel parent ERROR 2207032 → Children Ready for one AP3C parent recreate";
  nextBag[FAILED_PARENT_RECREATE_RECEIPT] = {
    at: new Date(nowMs).toISOString(),
    output_number: row.output_number ?? null,
    airtable_record_id: row.airtable_record_id,
    failed_parent_container_id: failedParent,
    child_count: Number(row.ig_carousel_child_count || 0),
  };
  return {
    body: {
      ig_carousel_status: "Children Ready",
      publish_status: "Ready to Publish",
      publish_retry_eligible: true,
      error_messages: nextBag,
      updated_at: new Date(nowMs).toISOString(),
    },
  };
}

export async function studioHealIgCarouselFailedParentRecreate(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [] };
  }
  const limit = Math.max(1, Math.min(4, Number(options.limit || 2)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const select = [
    "airtable_record_id", "output_number", "platform", "platform_output_type",
    "review_status", "output_status", "do_not_publish", "auto_publish_enabled",
    "test_run_id", "published_at", "platform_post_url", "scheduled_post_date",
    "publish_status", "publish_hold_reason", "publish_retry_eligible", "ig_carousel_status",
    "ig_carousel_child_count", "ig_carousel_children_ready_count",
    "error_messages:studio_home_overview_error_messages",
  ].join(",");
  const scanned = await supabaseRest(env,
    "platform_outputs?test_run_id=is.null&published_at=is.null&platform_post_url=is.null"
    + "&platform=eq.Instagram"
    + "&platform_output_type=eq." + encodeURIComponent("Instagram Carousel")
    + "&review_status=eq.Approved"
    + "&output_status=eq." + encodeURIComponent("Approved for Publishing")
    + "&auto_publish_enabled=eq.true"
    + "&scheduled_post_date=lte." + due
    + "&error_messages->>IG_Carousel_Parent_Status=eq.ERROR"
    + "&error_messages->>IG_Carousel_Parent_Container_ID=not.is.null"
    + "&select=" + select
    + "&order=scheduled_post_date.asc"
    + "&limit=" + limit);
  if (!Array.isArray(scanned)) throw new Error("carousel_failed_parent_recreate_inventory_unavailable");
  const healed = [];
  for (const row of scanned) {
    const patch = carouselFailedParentRecreatePatch(row, nowMs);
    if (!patch) continue;
    const updated = await patchOutputReceipts(env,
      "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
      + "&published_at=is.null",
      { method: "PATCH", body: patch.body, headers: { Prefer: "return=minimal" }, scannedBag: row.error_messages, scannedRow: row });
    if (updated == null) continue;
    healed.push({
      id: row.airtable_record_id,
      output_number: row.output_number ?? null,
      failed_parent_container_id: row.error_messages?.IG_Carousel_Parent_Container_ID || null,
    });
    if (healed.length >= limit) break;
  }
  return { healed };
}
