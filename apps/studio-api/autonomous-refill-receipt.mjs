/** Exact settled receipt only: undefined means uncertain, null means no
 * inventory shortfall; a reason is an intentional settled smaller batch.
 * No database reads, retries or provider actions. */
export function pipelineRefreshReceipt(run, count, created, ids) {
  const valid = run?.asset_sourcing_mode === "existing" && Number.isSafeInteger(created) &&
    created >= 0 && created <= count && ids.length === created && new Set(ids).size === created &&
    !run.partial_failure && !run.retry_requires_reconciliation;
  if (!valid) return undefined;
  const shortfall = created < count &&
    ((created > 0 && run.processed === true) || (created === 0 && run.processed === false &&
      ["no_eligible_existing_photos", "insufficient_existing_photos_for_route", "no_unique_candidates_after_regeneration"].includes(run.reason)));
  return shortfall ? run.reason || "existing_images_or_unique_subjects_exhausted" : null;
}
