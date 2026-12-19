/**
 * #4038: Past Due Instagram carousels that already hold a Meta parent container
 * can drift to Retry Pending / Children Ready on Supabase while Airtable still
 * shows Parent Ready. Calendar MAE treats parent as a confirmed remote, so the
 * tip never rebooks — AP4C must publish. Restore Parent Ready + clear false
 * Do_Not_Publish so the guarded carousel reconcile can pulse AP4C (Chicago 1076).
 *
 * Status-only / schedule-free. Never creates Meta objects. Never Approves.
 */
import { patchOutputReceipts, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";

export const PARENT_READY_RESTORE_RECEIPT = "Studio_Carousel_Parent_Ready_Restore_v1";

/** Exact Home Past Due tip with durable parent + status drift (Chicago 1076). */
export const PARENT_READY_RESTORE_PRIORITY_IDS = Object.freeze([
  "recsq0S1FeqDP0pZb",
]);

const RESTORABLE = new Set([
  "Retry Pending",
  "Children Ready",
  "Children Processing",
  "Parent Processing",
  "Parent Ready",
]);

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

export function carouselParentId(row) {
  const bag = bagOf(row);
  return String(bag.IG_Carousel_Parent_Container_ID || "").trim();
}

export function carouselParentReadyRestoreCandidate(row, nowMs = Date.now()) {
  if (!row || String(row.platform || "") !== "Instagram") return false;
  if (String(row.platform_output_type || "") !== "Instagram Carousel") return false;
  if (row.test_run_id || row.published_at || row.platform_post_url) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  if (row.auto_publish_enabled !== true) return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return false;
  if (!carouselParentId(row)) return false;
  if (String(bagOf(row).IG_Carousel_Published_Media_ID || "").trim()) return false;
  // A Meta parent that already finished in ERROR cannot be published. Restoring
  // Parent Ready makes AP4C retry media_publish against that dead container.
  const parentStatus = String(bagOf(row).IG_Carousel_Parent_Status || "").trim().toUpperCase();
  if (parentStatus === "ERROR" || parentStatus === "EXPIRED") return false;
  const status = String(row.ig_carousel_status || "").trim();
  if (!RESTORABLE.has(status)) return false;
  // Already healthy for AP4C — only heal when status drifted or DNP is stuck.
  if (status === "Parent Ready" && row.do_not_publish === false) return false;
  return true;
}

export function carouselParentReadyRestorePatch(row, nowMs = Date.now()) {
  if (!carouselParentReadyRestoreCandidate(row, nowMs)) return null;
  const bag = bagOf(row);
  const parent = carouselParentId(row);
  const nextBag = {
    ...bag,
    IG_Carousel_Parent_Container_ID: parent,
    IG_Carousel_Status: "Parent Ready",
    IG_Carousel_Error_Stage: "",
    IG_Carousel_Error_Message: "",
    Do_Not_Publish: false,
    Publish_Retry_Eligible: true,
    Publish_Error_Stage: "",
    Publish_Error_Message: "",
    [PARENT_READY_RESTORE_RECEIPT]: {
      at: new Date(nowMs).toISOString(),
      output_number: row.output_number ?? null,
      airtable_record_id: row.airtable_record_id,
      prior_status: String(row.ig_carousel_status || "").trim() || null,
      prior_do_not_publish: row.do_not_publish === true,
      parent_container_id: parent,
    },
  };
  return {
    body: {
      ig_carousel_status: "Parent Ready",
      do_not_publish: false,
      publish_retry_eligible: true,
      error_messages: nextBag,
      updated_at: new Date(nowMs).toISOString(),
    },
  };
}

export async function studioHealIgCarouselParentReadyRestore(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [] };
  }
  const limit = Math.max(1, Math.min(8, Number(options.limit || 4)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const select = [
    "airtable_record_id", "output_number", "platform", "platform_output_type",
    "review_status", "output_status", "do_not_publish", "auto_publish_enabled",
    "test_run_id", "published_at", "platform_post_url", "scheduled_post_date",
    "ig_carousel_status", "publish_status", "publish_hold_reason", "publish_retry_eligible",
    "error_messages:studio_home_overview_error_messages",
  ].join(",");
  // Values with spaces inside or=/and= must be double-quoted (PGRST100).
  const q = (value) => encodeURIComponent(`"${value}"`);
  const quiet = "test_run_id=is.null&published_at=is.null&platform_post_url=is.null"
    + "&platform=eq.Instagram"
    + "&platform_output_type=eq." + encodeURIComponent("Instagram Carousel")
    + "&review_status=eq.Approved"
    + "&output_status=eq." + encodeURIComponent("Approved for Publishing")
    + "&auto_publish_enabled=eq.true"
    + "&scheduled_post_date=lte." + due
    + "&error_messages->>IG_Carousel_Parent_Container_ID.not.is.null"
    + "&error_messages->>IG_Carousel_Parent_Container_ID.neq."
    + "&or=(ig_carousel_status.eq." + q("Retry Pending")
    + ",ig_carousel_status.eq." + q("Children Ready")
    + ",ig_carousel_status.eq." + q("Children Processing")
    + ",ig_carousel_status.eq." + q("Parent Processing")
    + ",and(ig_carousel_status.eq." + q("Parent Ready") + ",do_not_publish.eq.true))";

  const priority = PARENT_READY_RESTORE_PRIORITY_IDS.map(encodeURIComponent).join(",");
  const exact = await supabaseRest(env,
    "platform_outputs?airtable_record_id=in.(" + priority + ")"
    + "&select=" + select + "&limit=" + limit);
  const scanned = await supabaseRest(env,
    "platform_outputs?" + quiet
    + "&select=" + select
    + "&order=scheduled_post_date.asc"
    + "&limit=" + limit);
  if (!Array.isArray(exact) || !Array.isArray(scanned)) {
    throw new Error("carousel_parent_ready_restore_inventory_unavailable");
  }
  const seen = new Set();
  const rows = [];
  for (const row of [...exact, ...scanned]) {
    const id = String(row?.airtable_record_id || "");
    if (!/^rec[A-Za-z0-9]{14}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    rows.push(row);
  }

  const healed = [];
  for (const row of rows) {
    const patch = carouselParentReadyRestorePatch(row, nowMs);
    if (!patch) continue;
    const updated = await patchOutputReceipts(env,
      "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
      + "&published_at=is.null",
      { method: "PATCH", body: patch.body, headers: { Prefer: "return=minimal" }, scannedBag: row.error_messages, scannedRow: row });
    if (updated == null) continue;
    healed.push({
      id: row.airtable_record_id,
      output_number: row.output_number ?? null,
      prior_status: String(row.ig_carousel_status || "").trim() || null,
    });
    if (healed.length >= limit) break;
  }
  return { healed };
}
