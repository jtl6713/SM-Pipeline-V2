/**
 * #4038 1150/1151: AP1C Assets Ready tips stuck on Graph (#100) image_url is
 * required (NYC 10010) monopolized the oldest-first desk and starved Past Due
 * NYC Home tips. Exclude them from AP1C CREATE pulses, refresh public CDN
 * slides, then clear the sticky error only after ensureSlides succeeds.
 *
 * 1151: never clear image_url without a successful slide refresh — clearing
 * alone put 10010 back at the AP1C head and Home Past Due (13→14).
 *
 * Status-only / schedule-free. Never creates Meta objects. Never Approves.
 */
import { patchOutputReceipts, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";

export const AP1C_IMAGE_URL_HEAL_RECEIPT = "Studio_Carousel_Ap1c_Image_Url_Heal_v1";
/** Skip re-clear within 6h after a heal that still left image_url sticky. */
export const AP1C_IMAGE_URL_HEAL_COOLDOWN_MS = 6 * 60 * 60 * 1000;

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

export function carouselAp1cImageUrlSticky(row) {
  if (!row || String(row.platform || "") !== "Instagram") return false;
  if (String(row.platform_output_type || "") !== "Instagram Carousel") return false;
  if (row.test_run_id || row.published_at || row.platform_post_url) return false;
  if (String(row.ig_carousel_status || "").trim() !== "Assets Ready") return false;
  const err = String(bagOf(row).IG_Carousel_Error_Message || "");
  return /image_url is required/i.test(err);
}

/** True when a prior heal receipt is still inside the cooldown window. */
export function carouselAp1cImageUrlHealCooling(row, nowMs = Date.now()) {
  const receipt = bagOf(row)[AP1C_IMAGE_URL_HEAL_RECEIPT];
  if (!receipt || typeof receipt !== "object") return false;
  const at = Date.parse(String(receipt.at || ""));
  return Number.isFinite(at) && nowMs - at < AP1C_IMAGE_URL_HEAL_COOLDOWN_MS;
}

export function carouselAp1cImageUrlHealPatch(row, nowMs = Date.now()) {
  if (!carouselAp1cImageUrlSticky(row)) return null;
  if (carouselAp1cImageUrlHealCooling(row, nowMs)) return null;
  const bag = bagOf(row);
  return {
    body: {
      ig_carousel_status: "Assets Ready",
      publish_retry_eligible: true,
      error_messages: {
        ...bag,
        IG_Carousel_Error_Stage: "",
        IG_Carousel_Error_Message: "",
        IG_Carousel_Next_Retry_At: "",
        Publish_Retry_Eligible: true,
        [AP1C_IMAGE_URL_HEAL_RECEIPT]: {
          at: new Date(nowMs).toISOString(),
          output_number: row.output_number ?? null,
          airtable_record_id: row.airtable_record_id,
          prior_error: String(bag.IG_Carousel_Error_Message || "").slice(0, 180),
        },
      },
      updated_at: new Date(nowMs).toISOString(),
    },
  };
}

/**
 * Clear sticky image_url errors only after CDN slide refresh succeeds.
 * Without ensureSlides, leave the sticky error so AP1C desk stays excluded.
 */
export async function studioHealIgCarouselAp1cImageUrl(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [], skipped: "source_unavailable" };
  }
  const limit = Math.max(1, Math.min(8, Number(options.limit || 4)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const ensureSlides = typeof options.ensureSlides === "function" ? options.ensureSlides : null;
  if (!ensureSlides) return { healed: [], skipped: "ensure_slides_required" };
  const select = [
    "id", "airtable_record_id", "output_number", "platform", "platform_output_type",
    "test_run_id", "published_at", "platform_post_url", "ig_carousel_status",
    "do_not_publish", "publish_hold_reason", "review_status", "output_status",
    "publish_status", "auto_publish_enabled", "scheduled_post_date", "publish_retry_eligible",
    "error_messages:studio_home_overview_error_messages", "updated_at",
  ].join(",");
  // PostgREST: spaced ilike values must be double-quoted (PGRST100).
  const imageUrl = encodeURIComponent('"*image_url is required*"');
  const rows = await supabaseRest(
    env,
    `platform_outputs?test_run_id=is.null&published_at=is.null&platform_post_url=is.null`
      + `&platform=eq.Instagram`
      + `&platform_output_type=eq.${encodeURIComponent("Instagram Carousel")}`
      + `&ig_carousel_status=eq.${encodeURIComponent("Assets Ready")}`
      + `&error_messages->>IG_Carousel_Error_Message.ilike.${imageUrl}`
      + `&select=${select}&order=scheduled_post_date.asc.nullslast&limit=${limit}`,
  ).catch(() => []);
  const healed = [];
  const deferred = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!carouselAp1cImageUrlSticky(row)) continue;
    if (carouselAp1cImageUrlHealCooling(row, nowMs)) {
      deferred.push({ airtable_record_id: row.airtable_record_id, reason: "cooldown" });
      continue;
    }
    const patch = carouselAp1cImageUrlHealPatch(row, nowMs);
    if (!patch) continue;
    try {
      await ensureSlides(env, { id: row.airtable_record_id, fields: {} });
    } catch {
      deferred.push({ airtable_record_id: row.airtable_record_id, reason: "ensure_slides_failed" });
      continue;
    }
    const updated = await patchOutputReceipts(
      env,
      `platform_outputs?airtable_record_id=eq.${encodeURIComponent(row.airtable_record_id)}`
        + `&published_at=is.null&ig_carousel_status=eq.${encodeURIComponent("Assets Ready")}`,
      { method: "PATCH", body: patch.body, headers: { Prefer: "return=minimal" }, scannedBag: row.error_messages, scannedRow: row },
    ).catch(() => null);
    if (updated !== null) {
      healed.push({
        airtable_record_id: row.airtable_record_id,
        output_number: row.output_number ?? null,
      });
    }
  }
  return { healed, deferred };
}
