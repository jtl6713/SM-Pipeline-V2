/**
 * #2618: Producer-to-scheduling-approval technical preflight.
 *
 * Supabase only, metadata-only: never sets Review_Status=Approved, an MAE
 * date, auto_publish_enabled, publish_status or a provider token/attempt.
 * A final human scheduling/publishing approval is still required.
 */
import { supabaseRest, studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";
import { withSupabaseEgressLane } from "./supabase-egress-sample.mjs";

export const PREFLIGHT_KEY = "SM_Scheduling_Approval_Preflight_v1";
const CDN = "https://media.chicagoshining.com/";
const recId = /^rec[A-Za-z0-9]{14}$/;
const supportedRender = new Set(["Rendered", "Native Photo Route"]);
const safeStatus = new Set(["", "Not Ready", "Ready to Publish"]);
const safeReview = new Set(["", "Review Sent", "Pending Review", "Pending"]);
const str = value => String(value ?? "").trim();
const truthy = value => value === true || value === 1 || str(value).toLowerCase() === "true";

export function schedulingPreflightSignature(row) {
  // An exact equality fingerprint: use the complete relevant media identities,
  // not a lossy numerical hash, so changes invalidate previous verification.
  return JSON.stringify([
    row?.airtable_record_id, row?.platform, row?.studio_output_type,
    row?.render_status, row?.final_file_url, row?.studio_preview_url,
    row?.thumbnail_url, row?.selected_clip_count, row?.output_caption,
  ]);
}

export function assessSchedulingPreflight(row, { allowVerifiedCompactNative = false } = {}) {
  const fail = reason => ({ ready: false, reason });
  if (!row || !recId.test(str(row.airtable_record_id)) || !row.id ||
      !row.content_item_id || !row.content_profile_id) return fail("unverified_output_ownership");
  if (row.output_status !== "Ready for Review") return fail("not_ready_for_review");
  if (truthy(row.test_run_id) || str(row.test_run_id)) return fail("test_output");
  if (truthy(row.do_not_publish) || truthy(row.auto_publish_enabled))
    return fail("publishing_or_recovery_hold");
  if (!supportedRender.has(str(row.render_status))) return fail("render_incomplete");
  if (!safeReview.has(str(row.review_status)) ||
      !safeStatus.has(str(row.publish_status))) return fail("review_or_publication_state");
  // Legacy NYC producer plans can prefill a proposed Scheduled_Post_Date
  // before the creative exists or the human has approved. A proposed date is
  // NOT permission to post. Technical verification may proceed, but may NEVER
  // change that date, Review_Status, Auto_Publish_Enabled or Publish_Status.
  // An actual Studio/YouTube scheduled stamp or provider operation still blocks.
  if (row.published_at || row.studio_scheduled_at ||
      row.youtube_scheduled_publish_at || row.platform_post_url || row.platform_post_id)
    return fail("existing_schedule_or_provider_operation");
  if (row.scheduled_post_date &&
      !Number.isFinite(Date.parse(str(row.scheduled_post_date))))
    return fail("invalid_provisional_scheduled_date");
  const bag = row.error_messages && typeof row.error_messages === "object"
    && !Array.isArray(row.error_messages) ? row.error_messages : {};
  if ([
    "Publish_Locked_At", "Publish_Started_At", "Studio_Publish_Dispatch_At",
    "Platform_Post_ID", "Platform_Media_ID", "Factory_Review_Handoff_Safety_Hold_At",
    "Studio_Render_Review_Hold_Active",
  ].some(key => truthy(bag[key]) || str(bag[key])) ||
      ["Studio_Publish_Dispatch_Count", "Publish_Attempt_Count", "Studio_Publish_Attempt_Count"]
        .some(key => Number(bag[key] || 0) > 0))
    return fail("historical_provider_or_review_hold");
  if (!str(row.output_caption)) return fail("caption_missing");
  const preview = str(row.studio_preview_url);
  const cover = str(row.thumbnail_url);
  if (!preview.startsWith(CDN) || !cover.startsWith(CDN))
    return fail("public_preview_or_cover_missing");
  const native = row.render_status === "Native Photo Route";
  const media = [{ url: preview, kind: native ? "image" : "video" },
    { url: cover, kind: "image" }];
  if (native) {
    const count = Number(row.selected_clip_count);
    if (!Number.isSafeInteger(count) || count < 1)
      return fail("native_selected_count_missing");
    // Never infer that a photo set passed from its cover alone. Verify the
    // complete selected set and every actual image URL, in source order.
    const manifest = row.selected_assets;
    const clips = manifest && typeof manifest === "object" && !Array.isArray(manifest)
      ? manifest.selected_clips : null;
    if (!Array.isArray(clips)) {
      // The lean Factory GET does not download entire selected_assets JSON.
      // It may only project a pre-existing receipt from a STRICT full-manifest
      // byte probe, and cannot create one from this compact projection.
      const receipt = row.error_messages?.[PREFLIGHT_KEY];
      const confirmedEarlier = allowVerifiedCompactNative &&
        receipt?.status === "verified" &&
        receipt?.native_source_count === count &&
        receipt?.signature === schedulingPreflightSignature(row);
      if (!confirmedEarlier) return fail("native_photo_manifest_mismatch");
    } else {
      if (clips.length !== count ||
          clips.some(clip => !str(clip?.url || clip?.src).startsWith(CDN)))
        return fail("native_photo_manifest_mismatch");
      for (const clip of clips) media.push({ url: str(clip.url || clip.src), kind: "image" });
    }
  } else if (!str(row.final_file_url)) {
    return fail("render_final_file_missing");
  }
  return {
    ready: true, reason: "technical_media_preflight_pending",
    signature: schedulingPreflightSignature(row),
    media: [...new Map(media.map(asset => [asset.url, asset])).values()],
  };
}


// Use the same UTF-8 bytes as PostgreSQL octet_length/sha256. Keep legacy
// exact strings <= 4096 bytes; oversized signatures use a versioned digest
// over the complete original equality fingerprint, not a truncated caption.
export const PREFLIGHT_SIGNATURE_MAX_BYTES = 4096;
const PREFLIGHT_DIGEST_PREFIX = "sha256:";
async function preflightDigest(signature) {
  const bytes = new TextEncoder().encode(signature);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return PREFLIGHT_DIGEST_PREFIX + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

export async function compactSchedulingPreflightSignature(signature) {
  return new TextEncoder().encode(signature).byteLength <= PREFLIGHT_SIGNATURE_MAX_BYTES
    ? signature : preflightDigest(signature);
}

// Exact and compact receipts share all prior authorization and eligibility
// predicates. Normalize a cryptographically matching digest only in memory;
// never mint a receipt or turn a compact photo cover into a new media proof.
export async function verifiedSchedulingPreflightCompact(row) {
  const receipt = row?.error_messages?.[PREFLIGHT_KEY];
  if (typeof receipt?.signature !== "string" ||
      !receipt.signature.startsWith(PREFLIGHT_DIGEST_PREFIX)) {
    return verifiedSchedulingPreflight(row);
  }
  if (!/^sha256:[0-9a-f]{64}$/.test(receipt.signature)) return false;
  const exact = schedulingPreflightSignature(row);
  if (receipt.signature !== await preflightDigest(exact)) return false;
  return verifiedSchedulingPreflight({
    ...row,
    error_messages: {
      ...row.error_messages,
      [PREFLIGHT_KEY]: { ...receipt, signature: exact },
    },
  });
}

export function verifiedSchedulingPreflight(row) {
  const assess = assessSchedulingPreflight(row, { allowVerifiedCompactNative: true });
  const receipt = row?.error_messages?.[PREFLIGHT_KEY];
  return assess.ready && receipt?.status === "verified" &&
    receipt?.signature === assess.signature &&
    receipt?.requires_human_approval === true;
}

export async function probeSchedulingMedia(assessment, fetchImpl = fetch) {
  if (!assessment?.ready) return { ok: false, reason: assessment?.reason || "not_eligible" };
  for (const asset of assessment.media || []) {
    let response;
    try {
      response = await fetchImpl(asset.url, {
        method: "GET",
        headers: { Range: "bytes=0-31" },
        signal: typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(7000) : undefined,
      });
      const mime = str(response?.headers?.get?.("content-type")).toLowerCase();
      const kindOkay = asset.kind === "video" ? mime.startsWith("video/") : mime.startsWith("image/");
      try { await response?.body?.cancel?.(); } catch {}
      if (!response?.ok || !kindOkay)
        return { ok: false, reason: "media_http_validation_failed" };
    } catch {
      try { await response?.body?.cancel?.(); } catch {}
      return { ok: false, reason: "media_http_validation_unavailable" };
    }
  }
  return { ok: true, reason: "public_media_byte_headers_verified" };
}

const SELECT = [
  "id", "airtable_record_id", "content_item_id", "content_profile_id",
  "platform", "studio_output_type", "render_status", "output_status",
  "review_status", "publish_status", "do_not_publish", "auto_publish_enabled",
  "test_run_id", "output_caption", "studio_preview_url", "thumbnail_url",
  "final_file_url", "selected_clip_count", "selected_assets",
  "published_at", "scheduled_post_date", "studio_scheduled_at",
  "youtube_scheduled_publish_at", "platform_post_url", "error_messages",
  "updated_at",
].join(",");

// Discovery needs only the exact guard/receipt keys used by
// assessSchedulingPreflight. Selected clips (about 11 KB a row) decide only
// unverified Native Photo Route rows, which loadNativePreflightClips reads by
// id. Full canonical JSON is required only for the admitted CAS mutation.
const DISCOVERY_BAG_KEYS = [
  "Publish_Locked_At", "Publish_Started_At", "Studio_Publish_Dispatch_At",
  "Platform_Post_ID", "Platform_Media_ID", "Factory_Review_Handoff_Safety_Hold_At",
  "Studio_Render_Review_Hold_Active", "Studio_Publish_Dispatch_Count",
  "Publish_Attempt_Count", "Studio_Publish_Attempt_Count", PREFLIGHT_KEY,
];
const PREFLIGHT_WINDOW = 100;
const NATIVE_CLIPS_BATCH = 50;
const DISCOVERY_SELECT = [
  ...SELECT.split(",").filter(column => !["selected_assets", "error_messages"].includes(column)),
  ...DISCOVERY_BAG_KEYS.map((key, index) => `preflight_guard_${index}:error_messages->${key}`),
].join(",");
function shapePreflightDiscovery(row) {
  if (!row || DISCOVERY_BAG_KEYS.some((_, index) => !Object.hasOwn(row, `preflight_guard_${index}`))) {
    throw Error("Scheduling preflight discovery projection unavailable");
  }
  return {
    ...row,
    selected_assets: null,
    error_messages: Object.fromEntries(DISCOVERY_BAG_KEYS.map((key, index) =>
      [key, row[`preflight_guard_${index}`]])),
  };
}

// Attach selected clips to the rows whose decision depends on them: native photo
// sets that pass every other check and hold no matching verified receipt.
async function loadNativePreflightClips(env, rows) {
  const pending = [];
  for (const row of rows) {
    if (assessSchedulingPreflight(row).reason === "native_photo_manifest_mismatch"
      && !await verifiedSchedulingPreflightCompact(row)) pending.push(row);
  }
  for (let start = 0; start < pending.length; start += NATIVE_CLIPS_BATCH) {
    const batch = pending.slice(start, start + NATIVE_CLIPS_BATCH);
    const found = await supabaseRest(env, "platform_outputs?id=in.(" +
      batch.map(row => encodeURIComponent(row.id)).join(",") +
      ")&select=id,preflight_clips:selected_assets->selected_clips&limit=" + batch.length);
    if (!Array.isArray(found)) throw Error("Scheduling preflight native clips unavailable");
    const clips = new Map(found.map(row => [row?.id, row?.preflight_clips]));
    for (const row of batch) row.selected_assets = { selected_clips: clips.get(row.id) };
  }
}

/**
 * Independent five-minute cron: a small bounded number of outputs per cycle.
 * It does not re-render, send review mail, approve, schedule, lift holds or
 * publish. A failed or racy preflight cannot advance an output.
 */
export async function sweepSchedulingApprovalPreflight(env, {
  limit = 4, fetchImpl = fetch, clock = () => new Date(),
} = {}) {
  const report = { scanned: 0, eligible: 0, verified: 0, skipped: 0, races: 0, unavailable: 0 };
  if (!studioSupabaseConfigured(env)) return { ...report, reason: "supabase_unavailable" };
  const max = Math.max(1, Math.min(8, Number(limit) || 4));
  // Both oldest and newest bounded windows are required: once the RFR count
  // exceeds 100, the FIFO-only scan can permanently miss freshly rendered
  // NYC entries even though their complete public media is reviewable.
  const preflightScan = "platform_outputs?output_status=eq.Ready%20for%20Review&do_not_publish=eq.false" +
    "&published_at=is.null&select=" + DISCOVERY_SELECT;
  const lane = withSupabaseEgressLane(env, "scheduling_preflight");
  const readWindow = direction => supabaseRest(lane, preflightScan +
    "&order=created_at." + direction + ".nullslast&limit=" + PREFLIGHT_WINDOW);
  const oldestRows = await readWindow("asc");
  // A short first window already holds every match; the second would repeat it.
  const newestRows = Array.isArray(oldestRows) && oldestRows.length < PREFLIGHT_WINDOW
    ? [] : await readWindow("desc");
  if (!Array.isArray(oldestRows) || !Array.isArray(newestRows))
    throw Error("Scheduling approval Supabase scan unavailable");
  const rows = [...new Map([...oldestRows, ...newestRows]
    .filter(row => row?.id).map(row => [row.id, shapePreflightDiscovery(row)])).values()];
  report.scanned = rows.length;
  await loadNativePreflightClips(lane, rows);
  for (const candidate of rows) {
    if (report.eligible >= max) break;
    const discovery = assessSchedulingPreflight(candidate);
    if (!discovery.ready || await verifiedSchedulingPreflightCompact(candidate)) { report.skipped++; continue; }
    report.eligible++;
    // At most max exact full reads per invocation. Never authorize a write
    // from a projected bag or reuse it to patch unrelated receipt data.
    const exact = await supabaseRest(env, "platform_outputs?id=eq." +
      encodeURIComponent(candidate.id) + "&airtable_record_id=eq." +
      encodeURIComponent(candidate.airtable_record_id) + "&select=" + SELECT + "&limit=1");
    const row = Array.isArray(exact) && exact.length === 1 ? exact[0] : null;
    if (!row || row.id !== candidate.id || row.airtable_record_id !== candidate.airtable_record_id
        || row.updated_at !== candidate.updated_at) { report.races++; continue; }
    const eligibility = assessSchedulingPreflight(row);
    if (!eligibility.ready || await verifiedSchedulingPreflightCompact(row)) { report.skipped++; continue; }
    // Verify ownership at its authoritative linked Content Item. The output
    // UUIDs merely being present is not proof they refer to the same profile.
    const parents = await supabaseRest(env, "content_items?id=eq." +
      encodeURIComponent(row.content_item_id) +
      "&content_profile_id=eq." + encodeURIComponent(row.content_profile_id) +
      "&select=id,airtable_record_id&limit=1");
    if (!Array.isArray(parents) || parents.length !== 1 ||
        !parents[0]?.airtable_record_id) { report.unavailable++; continue; }
    const media = await probeSchedulingMedia(eligibility, fetchImpl);
    if (!media.ok) { report.unavailable++; continue; }
    const stamp = clock().toISOString();
    if (!row.updated_at || !str(row.id)) { report.unavailable++; continue; }
    const receipt = {
      version: 1,
      status: "verified",
      checked_at: stamp,
      signature: await compactSchedulingPreflightSignature(eligibility.signature),
      evidence: media.reason,
      native_source_count: row.render_status === "Native Photo Route" ? Number(row.selected_clip_count) : null,
      scope: "technical_media_only",
      requires_human_approval: true,
      scheduling_authorized: false,
      publishing_authorized: false,
    };
    // PostgREST CAS rejects edits from contemporaneous runner/factory actions.
    const query = "platform_outputs?id=eq." + encodeURIComponent(row.id)
      + "&airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
      + "&updated_at=eq." + encodeURIComponent(row.updated_at)
      + "&output_status=eq.Ready%20for%20Review"
      + "&do_not_publish=eq.false&published_at=is.null"
      // A proposed date is permitted, but only when it is EXACTLY the same
      // unapproved date read before the media probe. A concurrent change
      // invalidates the CAS; we never clear or overwrite the user's date.
      + "&" + (row.scheduled_post_date == null
        ? "scheduled_post_date=is.null"
        : "scheduled_post_date=eq." + encodeURIComponent(str(row.scheduled_post_date)))
      + "&studio_scheduled_at=is.null"
      + "&" + (row.review_status == null ? "review_status=is.null" :
        "review_status=eq." + encodeURIComponent(row.review_status))
      + "&" + (row.publish_status == null ? "publish_status=is.null" :
        "publish_status=eq." + encodeURIComponent(row.publish_status));
    const changed = await supabaseRest(env, query + "&select=id,airtable_record_id", {
      method: "PATCH",
      body: {
        error_messages: { ...(row.error_messages || {}), [PREFLIGHT_KEY]: receipt },
        updated_at: stamp,
      },
      headers: { Prefer: "return=representation" },
    });
    if (!Array.isArray(changed) || changed.length !== 1 || changed[0]?.id !== row.id || changed[0]?.airtable_record_id !== row.airtable_record_id) { report.races++; continue; }
    // Only existing metadata changed. Never infer actual editorial/rights QA.
    report.verified++;
  }
  return report;
}
