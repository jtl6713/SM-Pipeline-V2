/**
 * Stage 3 audit-only Home freshness guard.
 * A refresh is an operator-authorized cache/summary rebuild, not an output,
 * schedule, provider, or Supabase write. Fail closed on incomplete generations.
 */
export function assessHomeRefresh(body, atMs = Date.now(), { maxAgeMs = 60000 } = {}) {
  const refresh = body?.refresh;
  if (!refresh || typeof refresh !== "object" || !Number.isFinite(atMs))
    return { status: "unavailable", reason: "home_refresh_status_unavailable" };
  const state = String(refresh.status || "");
  if (state === "refreshing") return { status: "building" };
  if (state === "cooling_down") return { status: "cooling_down",
    retry_after_ms: Number(refresh.retry_after_ms ?? refresh.cooldown_remaining_ms ?? 0) };
  if (state === "failed") return { status: "failed",
    reason: String(refresh.error || "home_refresh_failed").slice(0,160) };
  const at = Number(refresh.snapshot_at);
  const gen = String(refresh.snapshot_generation || "");
  const parts = refresh.component_status || {};
  const age = atMs - at;
  const complete = state === "completed" && gen
    && parts.outputs === "completed" && parts.ideas === "completed"
    && Number.isSafeInteger(at) && at > 0 && age >= 0;
  if (!complete) return { status: "needs_refresh", reason: "home_generation_incomplete_or_absent" };
  return {
    status: age <= maxAgeMs ? "fresh" : "needs_refresh",
    generation: gen, snapshot_at: at, age_ms: age,
    observation_id: refresh.home_parity?.observation_id || null,
    reason: age <= maxAgeMs ? null : "home_generation_too_old",
  };
}

export function verifyHomeOverviewGeneration(overview, assessment) {
  if (assessment?.status !== "fresh" || overview?.ok !== true
      || overview?.snapshot_generation !== assessment.generation
      || (assessment.observation_id && overview?.observation_id !== assessment.observation_id)
      || Number(overview?.snapshot_at) !== assessment.snapshot_at
      || !Array.isArray(overview.records) || overview.records.length !== 4)
    return false;
  return overview.records.every((x) => x && Number.isFinite(x.approved_past_due)
    && Number.isFinite(x.approved_missing_date) && Number.isFinite(x.failed));
}


/** The frozen Home receipt was persisted only after durable R2 readback.
 * A newer live generation is not evidence against the historical observation,
 * nor may it be presented as the historical counts. */
export function assessFrozenHomeReadback(overview, assessment, bound) {
  const unknown=reason=>({status:"unavailable",reason});
  const validRows=rows=>Array.isArray(rows)&&rows.length===4&&
    new Set(rows.map(x=>x?.id||x?.profile_id)).size===4&&rows.every(x=>
      /^rec[A-Za-z0-9]{14}$/.test(String(x?.id||x?.profile_id||""))&&
      ["approved_past_due","approved_missing_date","failed"].every(k=>Number.isSafeInteger(x[k])&&x[k]>=0));
  if(assessment?.status!=="fresh"||!assessment.observation_id||bound?.complete!==true||
    bound.readSource!=="supabase"||bound.schemaVersion!==6||bound.observation_id!==assessment.observation_id||
    bound.generation!==assessment.generation||bound.at!==assessment.snapshot_at||!validRows(bound.rows))
    return unknown("bound_home_generation_unverified");
  if(overview?.ok!==true||!validRows(overview.records)||!Number.isSafeInteger(overview.snapshot_at)||
    !overview.snapshot_generation||overview.read_source!=="supabase")
    return unknown("live_home_generation_unverified");
  const ids=new Set(bound.rows.map(x=>x.id||x.profile_id));
  if(overview.records.some(x=>!ids.has(x.id||x.profile_id)))return unknown("live_home_profile_membership_changed");
  if(verifyHomeOverviewGeneration(overview,assessment)){
    const historical=new Map(bound.rows.map(x=>[x.id||x.profile_id,x]));
    if(overview.records.some(x=>["approved_past_due","approved_missing_date","failed"].some(k=>x[k]!==historical.get(x.id||x.profile_id)[k])))
      return unknown("live_home_receipt_mismatch");
    return {status:"exact_live_generation",live_generation:overview.snapshot_generation,live_snapshot_at:overview.snapshot_at};
  }
  if(overview.snapshot_at>assessment.snapshot_at&&overview.snapshot_generation!==assessment.generation)
    return {status:"historical_generation_verified_live_superseded",live_generation:overview.snapshot_generation,live_snapshot_at:overview.snapshot_at};
  return unknown("live_home_generation_not_monotonic");
}

/** Strict parity across one fresh, pinned Home generation and complete source scan. */
export function homeParityVerified(home, counts) {
  const comparison = counts?.home_snapshot_comparison;
  return home?.status === "fresh_complete_generation"
    && counts?.http_status === 200 && counts?.status === "complete_census"
    && comparison?.status === "counts_match_stable_generation"
    && typeof home.generation === "string" && home.generation.length > 0
    && comparison.snapshot_generation === home.generation
    && (!home.observation_id || (counts.observation_id === home.observation_id && counts.observation_boundary === "supabase_frozen_mvcc" && comparison.exact_ids_verified === true))
    && Number.isFinite(home.snapshot_at)
    && Date.parse(comparison.snapshot_at) === home.snapshot_at;
}

/**
 * A moving production dataset can invalidate a perfectly healthy snapshot.
 * Permit exactly one additional full round (fresh Home + census + QA), never
 * a count tolerance, never reuse observations across rounds, and never retry
 * incomplete/unauthenticated source reads. This is audit-only.
 */
export async function boundedHomeParityRecheck(runRound) {
  const rounds = [];
  let round = await runRound(false);
  function record(value) {
    rounds.push({
      home: value.home,
      source_rows: value.counts?.source_rows ?? null,
      scanned_at: value.counts?.scanned_at ?? null,
      comparison: value.counts?.home_snapshot_comparison ?? null,
      qa_status: value.qa?.status ?? null,
      qa_failed: value.qa?.failed?.status ?? null,
      qa_approved_past_due: value.qa?.approved_past_due?.status ?? null,
    });
  }
  record(round);
  const comparison = round.counts?.home_snapshot_comparison;
  const retryable = round.home?.status === "fresh_complete_generation"
    && round.counts?.http_status === 200 && round.counts?.status === "complete_census"
    && round.qa?.status === "complete" && round.qa?.failed?.status === "matched"
    && round.qa?.approved_past_due?.status === "matched"
    && ["mismatch", "generation_changed_during_census", "snapshot_too_old", "counts_match_stable_generation"].includes(comparison?.status)
    && !homeParityVerified(round.home, round.counts);
  if (retryable) {
    const firstGeneration = round.home.generation;
    round = await runRound(true);
    if (round.home?.generation === firstGeneration) {
      round = {...round, home:{...round.home, status:"unavailable", reason:"retry_did_not_build_new_generation"}};
    }
    record(round);
  }
  return {round, rounds};
}
