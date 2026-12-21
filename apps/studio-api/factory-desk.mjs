/**
 * Factory Desk — parallel four-lane work surface beside Operations.
 * Needs-assets working pile lives in R2 (studio/state/factory-desk.json), not Airtable.
 */

import { pipelineYoutubeIncidentHold } from "./factory-recovery-hold.mjs";

export const FACTORY_DESK_KEY = "studio/state/factory-desk.json";
export const FACTORY_DESK_SCHEMA = "studio.factory-desk.1";
export const FACTORY_NEEDS_ASSETS_MAX = 3;

export const FACTORY_LANES = ["auto_high", "needs_eyes", "needs_assets", "manual"];

export function emptyFactoryDeskControls() {
  return {
    schema: FACTORY_DESK_SCHEMA,
    updated_at: null,
    updated_by: null,
    needs_assets: [],
  };
}

function normalizeNeedsAssetEntry(raw) {
  const id = String(raw?.id || "").trim();
  if (!/^rec[A-Za-z0-9]+$/.test(id)) return null;
  const kind = String(raw?.kind || "request").trim().toLowerCase();
  if (!["request", "output", "idea"].includes(kind)) return null;
  return {
    id,
    kind,
    title: String(raw?.title || "").trim().slice(0, 200) || null,
    profile_name: String(raw?.profile_name || "").trim().slice(0, 120) || null,
    studio_state: String(raw?.studio_state || "").trim().slice(0, 120) || null,
    pinned_at: String(raw?.pinned_at || "").trim() || null,
    pinned_by: String(raw?.pinned_by || "").trim() || null,
    note: String(raw?.note || "").trim().slice(0, 240) || null,
  };
}

export function normalizeFactoryDeskControls(raw) {
  const base = emptyFactoryDeskControls();
  if (!raw || typeof raw !== "object") return base;
  const seen = new Set();
  const needsAssets = [];
  for (const entry of Array.isArray(raw.needs_assets) ? raw.needs_assets : []) {
    const next = normalizeNeedsAssetEntry(entry);
    if (!next || seen.has(next.id)) continue;
    seen.add(next.id);
    needsAssets.push(next);
    if (needsAssets.length >= FACTORY_NEEDS_ASSETS_MAX) break;
  }
  return {
    schema: FACTORY_DESK_SCHEMA,
    updated_at: String(raw.updated_at || "").trim() || null,
    updated_by: String(raw.updated_by || "").trim() || null,
    needs_assets: needsAssets,
  };
}

export function pinFactoryNeedsAssets(controls, item, { actor = null, max = FACTORY_NEEDS_ASSETS_MAX } = {}) {
  const current = normalizeFactoryDeskControls(controls);
  const entry = normalizeNeedsAssetEntry({
    ...item,
    pinned_at: new Date().toISOString(),
    pinned_by: actor || null,
  });
  if (!entry) {
    return { ok: false, error: "invalid_item", controls: current };
  }
  if (current.needs_assets.some((row) => row.id === entry.id)) {
    return { ok: true, already: true, controls: current };
  }
  if (current.needs_assets.length >= max) {
    return {
      ok: false,
      error: "needs_assets_full",
      message: `Needs-assets pile is full (max ${max}). Remove one before adding.`,
      controls: current,
    };
  }
  return {
    ok: true,
    controls: {
      ...current,
      needs_assets: [...current.needs_assets, entry],
    },
  };
}

export function unpinFactoryNeedsAssets(controls, id) {
  const current = normalizeFactoryDeskControls(controls);
  const target = String(id || "").trim();
  return {
    ok: true,
    controls: {
      ...current,
      needs_assets: current.needs_assets.filter((row) => row.id !== target),
    },
  };
}

function textIncludes(value, needle) {
  return String(value || "").toLowerCase().includes(String(needle || "").toLowerCase());
}

function isAutonomousOrigin(row) {
  const notes = String(row?.production_notes || row?.notes || row?.origin || "").toLowerCase();
  if (notes.includes("origin=autonomous") || notes.includes("origin=az-finished-video")) return true;
  if (row?.origin === "autonomous" || row?.autonomous === true) return true;
  return false;
}

function isPastEyes(row) {
  const output = String(row?.output_status || "").trim().toLowerCase();
  const review = String(row?.review_status || "").trim().toLowerCase();
  const publish = String(row?.publish_status || "").trim().toLowerCase();
  // Home / Airtable may hold a provisional schedule or Ready to Schedule label
  // before a human actually approves. Those labels do not remove a rendered
  // Ready for Review output from Factory's Needs Eyes lane.
  if (row?.kind === "output" && output === "ready for review") {
    const reviewCompleted = ["approved", "rejected", "skipped"].includes(review);
    // Publishing can drift ahead of an unapproved review. A held output must
    // still be visible to the operator, even when an orphan upload started.
    if (!reviewCompleted && row?.do_not_publish === true) return false;
    const publicationStarted = /^(scheduled|published|uploading|platform processing|draft delivered)$/.test(publish);
    if (!reviewCompleted && !publicationStarted) return false;
  }
  if (row?.lane === "publish" || row?.lane === "done") return true;
  const blob = `${row?.studio_state || ""} ${row?.output_status || ""} ${row?.publish_status || ""}`.toLowerCase();
  return /scheduled|ready to schedule|ready to publish|\bpublished\b|draft delivered|approved for publishing|uploading|platform processing/.test(blob);
}

function isReadyForReview(row) {
  if (isPastEyes(row)) return false;
  if (row?.meta_repair_required === true || pipelineYoutubeIncidentHold(row)) return false;
  // A stale Ready for Review badge must never override an unfinished render.
  // Output 3431 / Content 654 had Output_Status=Ready for Review while Remotion
  // still reported Waiting in Render Queue, so Factory incorrectly offered Approve.
  if (row?.kind === "output" && isRenderQueueActive(row)) return false;
  // #2294: explicitly recognized unapproved gallery candidates may enter
  // Needs Eyes for PREVIEW + REQUEST CHANGES. They are not final packages and
  // must keep review_package_ready=false, disabling normal Approve/Submit.
  const candidateOnly = row?.kind === "output"
    && row.candidate_gallery_review === true
    && row.review_package_ready === false
    && row.do_not_publish === true && row.auto_publish_enabled !== true
    && String(row.output_status || "").trim() === "Ready for Review"
    && String(row.render_status || "").trim() === "Native Photo Route"
    && ["", "Review Sent", "Pending Review", "Pending"].includes(String(row.review_status || "").trim())
    && ["", "Not Ready"].includes(String(row.publish_status || "").trim())
    && !row.scheduled_post_date && !row.studio_scheduled_at
    && !row.youtube_scheduled_publish_at && !row.published_at && !row.platform_post_url;
  if (candidateOnly) return true;
  if (row?.kind === "output" && row.review_package_ready === false) return false;
  const state = String(row?.studio_state || "").trim().toLowerCase();
  const output = String(row?.output_status || "").trim().toLowerCase();
  const review = String(row?.review_status || "").trim().toLowerCase();
  // Platform Outputs: studio_state alone can say Ready for Review while
  // Output_Status is still In Production (Rendered file present). Approve All
  // then 409s those Stories and they reappear alone after the mains clear
  // (Content 841 FB Story 4559 during 2026-10-15 Approve Content).
  if (row?.kind === "output") {
    if (output === "in production" || output === "rendering" || output === "ready for render") return false;
    if (output === "ready for review") return true;
    if (review === "review sent" || review === "ready for review") return true;
    return false;
  }
  if (row?.lane === "review") return true;
  if (state === "ready for review") return true;
  if (output === "ready for review") return true;
  if (review === "review sent" || review === "ready for review") return true;
  return false;
}

/** Worker-heal backlog while Remotion serializes — belongs in In Flight, not Repair. */
function isTransientFactoryStuck(row) {
  const stuckClass = String(row?.stuck_class || "").toLowerCase();
  const stuckKind = String(row?.stuck_kind || "").toLowerCase();
  if (stuckClass === "code_bug") return false;
  if (stuckClass === "transient") return true;
  return stuckKind === "produce_stale"
    || stuckKind === "crop_stale"
    || stuckKind === "render_stale_rendering"
    || stuckKind === "render_ready_waiting_voiceover"
    || stuckKind === "awaiting_approval_stale_rfr"
    || stuckKind === "phantom_rerender";
}

function isManualLane(row) {
  // Exact pipeline safety incidents must stay in System Recovery, rather
  // than being presented as a held creative approval of unapproved uploads.
  if (row?.kind === "output" && pipelineYoutubeIncidentHold(row)
      && !row.published_at && !row.platform_post_url && !isRenderQueueActive(row)) return true;
  // #2873: incomplete review packages are neither approvable nor in-flight.
  // Keep the exact output visible in Factory Repair with its missing fields,
  // instead of vanishing because isReadyForReview correctly rejects it.
  // This is presentation only; it never removes holds or promotes approval.
  if (row?.kind === "output"
    && row.review_package_ready === false
    && String(row.output_status || "").trim() === "Ready for Review"
    && !isPastEyes(row) && !isInFlightFactoryState(row)) return true;
  // #2618: explicitly marked creative corrections stay visible in Factory
  // Manual/Repair even if they were *previously* approved and scheduled.
  // Their original scheduling history is not permission to publish.
  if (row?.kind === "output" && row?.creative_qa_hold === true
    && row?.do_not_publish === true) return true;
  // #2593: rejected but unarmed original output is inspection-only too.
  if(row?.kind==="output"&&row?.creative_qa_hold===true&&
     row.review_package_reason==="creative_qa_hold_2593"&&
     row.output_status==="Changes Requested"&&row.review_status==="Changes Requested"&&
     row.publish_status==="Not Ready"&&row.auto_publish_enabled!==true&&
     !row.published_at&&!row.platform_post_url)return true;
  // A Do_Not_Publish output cannot enter the autonomous render or publication
  // lane. Keep it visible as a Studio-owned safety exception, not as a task
  // requiring an operator to click through hundreds of In Production rows.
  if (row?.kind === "output" && row?.do_not_publish === true &&
      String(row?.output_status || "").trim() === "In Production") return true;
  // #2563: never hide a canonical, held Studio repair simply because the
  // false human Changes Requested decision was correctly cleared.
  if (row?.kind === "output" && row?.meta_repair_required === true &&
      row?.do_not_publish === true && !row?.published_at && !row?.platform_post_url) return true;
  // Exact, still-held creative packages remain visible in Factory Repair
  // without entering the Approve or Publishing lanes. Source recovery alone
  // cannot authorize approval, retry, or a new MAE date.
  if (row?.kind === "output" && row?.protected_media_rework === true &&
      row?.do_not_publish === true && row?.output_status === "Changes Requested" &&
      row?.review_status === "Changes Requested" &&
      row?.publish_status === "Not Ready" && row?.auto_publish_enabled === false &&
      !row?.published_at && !row?.platform_post_url) return true;
  const state = String(row?.studio_state || "").toLowerCase();
  const status = String(row?.output_status || row?.request_status || "").toLowerCase();
  const step = String(row?.produce_step || "").toLowerCase();
  const outputBroken = state.includes("blocked")
    || state.includes("failed")
    || state.includes("escalat")
    || status === "blocked"
    || status === "failed";
  const parentBlocked = step === "blocked" || step === "escalated";
  const explicitlyBroken = outputBroken || parentBlocked;
  const codeBug = String(row?.stuck_class || "").toLowerCase() === "code_bug";
  // produce_stale after 3m of quiet job JSON used to dump the whole render queue
  // into Repair while only one Remotion job could run — operators saw In Flight=1.
  if (isTransientFactoryStuck(row) && !explicitlyBroken) return false;
  // A parent voiceover/produce block (ElevenLabs quota 401 on LA 650–654) paints Pipeline
  // as Preparing Assets / Queued / Waiting in render queue. That work stays In Flight.
  // The output's own Failed / Blocked badge still belongs in Repair. Code bugs stay there too.
  if (!outputBroken && !codeBug && parentBlocked && isInFlightFactoryState(row)) return false;
  if (row?.lane === "stuck") return true;
  if (row?.stuck_kind) return true;
  if (explicitlyBroken) return true;
  return false;
}

function isNeedsAssetsCandidate(row) {
  if (row?.kind === "idea" && textIncludes(row?.photo_wait_status || row?.studio_state, "waiting")) return true;
  if (textIncludes(row?.asset_match_status, "needs assets") || textIncludes(row?.asset_match_status, "partial match")) {
    return true;
  }
  if (textIncludes(row?.studio_state, "assets needed") || textIncludes(row?.studio_state, "photo wait")) return true;
  if (row?.kind === "request") {
    const status = String(row?.request_status || "").toLowerCase();
    // Photo-ready autonomous drafts already have stills — they belong in Auto High, not Needs Images.
    if (isAutonomousOrigin(row)) return false;
    if ((status === "draft" || status === "ready") && !row?.produce_step) return true;
  }
  return false;
}

function isRenderQueueActive(row) {
  const state = String(row?.studio_state || "").toLowerCase();
  const render = String(row?.render_status || "").toLowerCase();
  return /ready for render|waiting in render queue/.test(state)
    || state.includes("rendering")
    || /ready for render|waiting in render queue|^rendering$/.test(render);
}

/**
 * Pipeline labels that mean the package is still being produced or rendered.
 * Parent job step=blocked must not hide these from Auto-high.
 */
export function isInFlightFactoryState(row) {
  const state = String(row?.studio_state || "").trim().toLowerCase();
  const render = String(row?.render_status || "").trim().toLowerCase();
  const output = String(row?.output_status || "").trim().toLowerCase();
  // Output_Status In Production wins even when studio_state already paints Ready
  // for Review from a finished Remotion file — keep the card in Auto-high so
  // Approve all does not claim it early.
  if (row?.kind === "output" && (output === "in production" || output === "rendering" || output === "ready for render")) {
    return true;
  }
  if (state === "queued" || state === "preparing assets" || state === "trying again") return true;
  if (
    /waiting in render queue|ready for render/.test(state)
    || state.includes("rendering")
    || state.includes("producing")
    || state.includes("in production")
  ) return true;
  return /waiting in render queue|ready for render|^rendering$|^queued$/.test(render);
}

function isAutoHigh(row) {
  if (isManualLane(row) || isReadyForReview(row) || isNeedsAssetsCandidate(row)) return false;
  // A provisional publish lane must not hide an unapproved output that is
  // actually still rendering; use authoritative state, not the lane label.
  if ((row?.lane === "publish" || row?.lane === "done") && isPastEyes(row)) return false;
  const status = String(row?.request_status || "").toLowerCase();
  const state = String(row?.studio_state || "").toLowerCase();
  const produceStep = String(row?.produce_step || "").trim().toLowerCase();
  const stuckKind = String(row?.stuck_kind || "").toLowerCase();
  const renderActive = isRenderQueueActive(row);
  const inFlight = isInFlightFactoryState(row);
  // Parent produce may be done while sibling outputs still wait on serial Remotion
  // or still show Pipeline's Preparing Assets / Queued labels.
  if (produceStep === "done" && !renderActive && !inFlight) return false;
  const active = renderActive
    || inFlight
    || state.includes("producing")
    || state.includes("in production")
    || state === "produce_stale"
    || stuckKind === "produce_stale"
    || row?.lane === "active"
    || (status === "promoted" && produceStep && produceStep !== "done" && produceStep !== "escalated")
    // Queued photo-ready autonomous work should surface while plan/variants/produce catch up.
    || (isAutonomousOrigin(row) && ["draft", "ready", "submitted"].includes(status));
  if (!active) return false;
  // Prefer autonomous; still show busy non-stuck work so the lane is useful on day one.
  return true;
}

/**
 * Classify a queue/idea row into one Factory lane (or null to omit).
 * Priority: needs_eyes (package-ready) → manual → needs_assets → auto_high.
 *
 * Package-ready Ready for Review is Joseph's Approve gate. It must win over an
 * inherited parent produce stuck_kind so complete siblings stay in Needs eyes.
 * Studio overview Awaiting Approval uses the same package gate
 * (homeAwaitingApprovalVisible). Incomplete packages keep
 * review_package_ready=false, fail isReadyForReview, and land in Manual via
 * stuck_kind=review_package_incomplete.
 */
export function classifyFactoryLane(row) {
  if (!row?.id) return null;
  if (isReadyForReview(row)) return "needs_eyes";
  if (isManualLane(row)) return "manual";
  if (isNeedsAssetsCandidate(row)) return "needs_assets";
  if (isAutoHigh(row)) return "auto_high";
  return null;
}

/**
 * A saved R5 Studio preview may be played directly when the authenticated
 * Factory proxy fails (e.g. native <video> cannot pass Studio auth headers).
 * Only an exact same-output public MP4 is allowed; never fall back to a
 * private revised attempt, off-host URL, or a gallery cover.
 */
export function factorySavedR5PublicPreview(row = {}) {
  const id = String(row.id || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)
    || row.kind !== "output"
    || row.protected_media_rework === true
    || row.meta_repair_required === true
    || row.review_hold_active === true
    || String(row.render_status || "") !== "Rendered"
    || String(row.output_status || "") !== "Ready for Review") return null;
  try {
    const source = new URL(String(row.studio_preview_url || ""));
    if (source.protocol !== "https:"
      || source.hostname !== "media.chicagoshining.com"
      || source.port || source.username || source.password
      || source.search || source.hash) return null;
    const prefix = `/studio/previews/${id}/jobs/`;
    if (!source.pathname.startsWith(prefix)) return null;
    const file = source.pathname.slice(prefix.length);
    return /^[A-Za-z0-9_-]{8,140}\.mp4$/.test(file) ? source.href : null;
  } catch { return null; }
}

export function factoryCardFromRow(row, { lane = null, inPile = false } = {}) {
  const kind = row.kind || "request";
  const finalFileUrl = String(row.final_file_url || "").trim() || null;
  const thumbnailUrl = String(row.thumbnail_url || "").trim() || null;
  const previewPath = kind === "output" && /^rec[A-Za-z0-9]+$/.test(String(row.id || ""))
    ? `/api/factory/outputs/${row.id}/preview`
    : null;
  return {
    id: row.id,
    kind,
    lane: lane || classifyFactoryLane(row),
    title: row.title || "Untitled",
    profile_name: row.profile_name || "",
    profile_id: row.profile_id || null,
    studio_state: row.creative_qa_hold === true
      ? "Creative correction required · Publishing held"
      : row.meta_repair_required === true
      ? "Studio repair required · Publishing held"
      : row.protected_media_rework === true
      ? (row.recovery_source_inventory_verified === true
        ? "Media sources verified · Creative repair / Factory review"
        : "Creative package repair · Source review needed")
      : pipelineYoutubeIncidentHold(row)
      ? "Studio-owned safety hold · YouTube staging reconciliation required"
      : (row.do_not_publish === true && row.output_status === "In Production")
      ? "Studio-owned safety hold · Provider/rights verification required"
      : (row.studio_state || ""),
    scheduling_approval_ready: row.scheduling_approval_ready === true,
    scheduling_approval_requirement: row.scheduling_approval_requirement || null,
    studio_owned_exception: row.do_not_publish === true && (row.output_status === "In Production"
      || row.meta_repair_required === true || pipelineYoutubeIncidentHold(row)),
    protected_media_rework: row.protected_media_rework === true,
    creative_qa_hold: row.creative_qa_hold === true,
    creative_qa_reason: row.creative_qa_hold === true ? (row.creative_qa_reason || null) : null,
    candidate_gallery_review: row.candidate_gallery_review === true,
    review_resolve_available: row.review_resolve_available === true,
    meta_repair_required: row.meta_repair_required === true,
    meta_repair_reason: row.meta_repair_required === true ? (row.meta_repair_reason || "Studio recovery") : null,
    meta_repair_next_step: row.meta_repair_required === true ? (row.meta_repair_next_step || "Studio must inspect the exact record before proceeding.") : null,
    meta_repair_asset_message: row.meta_repair_required === true ? (row.meta_repair_asset_message || null) : null,
    meta_repair_missing_assets: row.meta_repair_required === true && Array.isArray(row.meta_repair_missing_assets) ? row.meta_repair_missing_assets.slice(0, 6) : [],
    meta_repair_asset_evidence: row.meta_repair_required === true ? (row.meta_repair_asset_evidence || null) : null,
    meta_repair_action_status: row.meta_repair_required === true ? (row.meta_repair_action_status || null) : null,
    meta_repair_owner: row.meta_repair_required === true ? (row.meta_repair_owner || "Studio") : null,
    meta_repair_completion_condition: row.meta_repair_required === true ? (row.meta_repair_completion_condition || null) : null,
    meta_repair_user_action_required: row.meta_repair_user_action_required === true,
    meta_repair_issue: row.meta_repair_required === true ? 2563 : null,
    recovery_hold_marker: row.protected_media_rework === true ? (row.recovery_hold_marker || null) : null,
    recovery_source_inventory_verified: row.recovery_source_inventory_verified === true,
    // Display-only independently verified source JPEGs; not C9 approved slides.
    recovery_original_image_previews: row.protected_media_rework === true
      && Array.isArray(row.recovery_original_image_previews)
        ? row.recovery_original_image_previews.slice(0, 10) : [],
    recovery_source_count_mismatch: row.protected_media_rework === true
      && row.recovery_source_count_mismatch === true,
    recovery_stage: row.protected_media_rework === true ? (row.recovery_stage || null) : null,
    recovery_next_step: row.protected_media_rework === true ? (row.recovery_next_step || null) : null,
    // The existing client checks DNP and review_package_ready before showing
    // approval actions; explicit card state protects other clients too.
    can_approve: (row.creative_qa_hold === true || row.protected_media_rework === true || row.meta_repair_required === true || row.do_not_publish === true) ? false : undefined,
    can_retry: (row.creative_qa_hold === true || row.protected_media_rework === true || row.meta_repair_required === true) ? false : undefined,
    can_publish: (row.creative_qa_hold === true || row.protected_media_rework === true || row.meta_repair_required === true) ? false : undefined,
    output_status: row.output_status || null,
    review_status: row.review_status || null,
    // #2371: Preserve canonical publication status in the authenticated
    // Factory card. Browser historical-approval reconciliation requires the
    // EXACT "Not Ready" status when a corrected image output re-enters review.
    // Omitting it hid #10855/#10856 while their #10858 video sibling appeared.
    // Do not infer the value from a prior receipt or review status.
    publish_status: row.publish_status || null,
    review_package_ready: (row.creative_qa_hold === true || row.protected_media_rework === true || row.meta_repair_required === true) ? false : row.review_package_ready !== false,
    review_package_readiness: row.review_package_readiness || null,
    review_package_missing: row.review_package_missing || [],
    review_package_reason: row.review_package_reason || null,
    render_status: row.render_status || null,
    review_hold_active: row.review_hold_active === true,
    safety_hold_active: row.safety_hold_active === true,
    held_review_decision: row.held_review_decision || null,
    do_not_publish: row.do_not_publish === true,
    publish_hold_reason: row.do_not_publish === true ? (row.publish_hold_reason || null) : null,
    publish_hold_source: row.do_not_publish === true ? (row.publish_hold_source || null) : null,
    auto_publish_enabled: row.auto_publish_enabled === true,
    scheduled_post_date: row.scheduled_post_date || null,
    studio_scheduled_at: row.studio_scheduled_at || null,
    youtube_scheduled_publish_at: row.youtube_scheduled_publish_at || null,
    published_at: row.published_at || null,
    platform_post_url: row.platform_post_url || null,
    platform: row.platform || null,
    studio_output_type: row.studio_output_type || row.format || null,
    content_id: row.content_id || null,
    content_item_id: row.content_item_id || null,
    output_id: row.output_id || null,
    production_request_id: row.production_request_id || null,
    production_request_number: row.production_request_number || null,
    idea_id: row.idea_id || null,
    stuck_kind: row.stuck_kind || null,
    produce_error: row.produce_error || null,
    autonomous: isAutonomousOrigin(row),
    in_needs_assets_pile: Boolean(inPile),
    updated_at: row.updated_at || null,
    final_file_url: finalFileUrl,
    thumbnail_url: thumbnailUrl,
    preview_url: previewPath,
    public_preview_url: factorySavedR5PublicPreview(row),
    can_preview: Boolean(previewPath && (finalFileUrl || thumbnailUrl || /ready for review/i.test(String(row.studio_state || "")))),
  };
}

/**
 * Partition ops-queue rows (+ optional idea candidates) into Factory lanes.
 * Needs-assets lane shows the R2 pile (max 3) plus unclassified candidates for pin.
 */
export function partitionFactoryLanes(rows, controls = null, { ideaCandidates = [] } = {}) {
  const desk = normalizeFactoryDeskControls(controls);
  const pileIds = new Set(desk.needs_assets.map((row) => row.id));
  const byId = new Map();
  for (const row of [...(rows || []), ...(ideaCandidates || [])]) {
    if (row?.id) byId.set(row.id, row);
  }

  const lanes = {
    auto_high: [],
    needs_eyes: [],
    needs_assets: [],
    manual: [],
  };
  const claimed = new Set();

  for (const pinned of desk.needs_assets) {
    const source = byId.get(pinned.id) || pinned;
    // A former R2 asset-repair pin must not take precedence over a CURRENT,
    // canonical, package-ready RFR output. Otherwise it is marked "claimed"
    // here and disappears entirely from Needs Eyes, even while its video
    // siblings appear in the same content group (#2371, #10855/#10856).
    // Keep unresolved pins in the working pile; do not change their record,
    // review, publishing hold, or approval flags.
    if (source.kind === "output" && isReadyForReview(source)) continue;
    const card = factoryCardFromRow({
      ...source,
      kind: source.kind || pinned.kind,
      title: source.title || pinned.title,
      profile_name: source.profile_name || pinned.profile_name,
      studio_state: source.studio_state || pinned.studio_state || "Needs assets",
    }, { lane: "needs_assets", inPile: true });
    card.pinned_at = pinned.pinned_at;
    card.pinned_by = pinned.pinned_by;
    card.note = pinned.note;
    lanes.needs_assets.push(card);
    claimed.add(pinned.id);
  }

  for (const row of byId.values()) {
    if (claimed.has(row.id)) continue;
    const lane = classifyFactoryLane(row);
    if (!lane) continue;
    if (lane === "needs_assets") {
      // Candidates only — pile slots are the working set (max 3).
      continue;
    }
    lanes[lane].push(factoryCardFromRow(row, { lane, inPile: false }));
    claimed.add(row.id);
  }

  const needsAssetsCandidates = [];
  for (const row of byId.values()) {
    if (pileIds.has(row.id)) continue;
    if (classifyFactoryLane(row) !== "needs_assets") continue;
    needsAssetsCandidates.push(factoryCardFromRow(row, { lane: "needs_assets", inPile: false }));
  }

  const summary = {
    auto_high: lanes.auto_high.length,
    needs_eyes: lanes.needs_eyes.length,
    needs_assets_pile: lanes.needs_assets.length,
    needs_assets_max: FACTORY_NEEDS_ASSETS_MAX,
    needs_assets_candidates: needsAssetsCandidates.length,
    manual: lanes.manual.length,
  };

  return {
    lanes,
    needs_assets_candidates: needsAssetsCandidates,
    summary,
    controls: desk,
  };
}
