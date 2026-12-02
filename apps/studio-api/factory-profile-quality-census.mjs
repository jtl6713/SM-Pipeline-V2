// Profile-scoped projection of the shared, read-only Factory Quality Agent census.
// A missing source or unowned row cannot be represented as a verified zero.
const metrics = ["recovered_automatically", "human_action_required", "pending_verification", "cooldown_waiting", "safety_blocked"];
const unavailable = (label) => ({status:"unavailable",count:null,error:label+" unavailable; count unknown."});
function scopedCensus(source, profileId, label) {
  if (source?.status !== "ok" || !Array.isArray(source.items) ||
      !Number.isSafeInteger(source.count) || source.count !== source.items.length ||
      source.items.some(item => !/^rec[A-Za-z0-9]{14}$/.test(String(item?.profile_id || "")))) {
    return unavailable(label);
  }
  const items = source.items.filter(item => item.profile_id === profileId);
  return {status:"ok",scope:"profile",profile_id:profileId,scanned_at:source.scanned_at || null,count:items.length,items};
}
function scopedVerification(source, profileId) {
  if (!source || !source.per_profile || typeof source.per_profile !== "object" ||
      !["ok","partial"].includes(source.status)) return undefined;
  if (Object.keys(source.per_profile).some(key => !/^rec[A-Za-z0-9]{14}$/.test(key))) return undefined;
  const row = source.per_profile[profileId] || {};
  const counts = Object.fromEntries(metrics.map(key => [key, row[key] ?? 0]));
  if (metrics.some(key => !Number.isSafeInteger(counts[key]) || counts[key] < 0)) return undefined;
  if (source.status !== "ok") counts.recovered_automatically = null;
  return {status:source.status,period_days:source.period_days,scanned_at:source.scanned_at,counts};
}
export function factoryProfileQualityCensus(snapshot, profileId) {
  if (!/^rec[A-Za-z0-9]{14}$/.test(String(profileId || ""))) throw new Error("Invalid authorized Factory profile");
  const output_failures = scopedCensus(snapshot, profileId, "Failed-output monitoring");
  const approved_past_due = scopedCensus(snapshot?.approved_past_due, profileId, "Past-due monitoring");
  if (output_failures.status === "ok") {
    const verification = scopedVerification(snapshot.verification_recovery, profileId);
    if (verification) output_failures.verification_recovery = verification;
  }
  return {output_failures,approved_past_due};
}
