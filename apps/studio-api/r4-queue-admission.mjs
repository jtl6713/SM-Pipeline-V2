/**
 * Only an authoritative Python R4 launch with a saved Remotion job is an
 * admission. StageResult(status="skipped") is HTTP 200 but NOT success.
 */
export function r4StartConfirmed(payload) {
  const run = payload?.details?.run;
  return payload?.stage === "r4" &&
    payload?.status === "ok" &&
    run?.processed === true &&
    Boolean(String(run?.job_id || "").trim());
}

/**
 * Yield to younger queue work after a skipped head without changing an
 * output's approval, schedule or media. Explicit operator priorities win.
 */
export function rotateR4CandidatesAfterCursor(records, cursor, controls = null) {
  const entries = Array.isArray(records) ? records : [];
  // Only priority IDs that are still eligible R4 candidates may disable the
  // fairness cursor. Published/rendered IDs can persist in the R2 controls
  // and must not permanently serialize the queue behind one skipped head.
  const eligibleIds = new Set(entries.map(row => String(row?.id || "")));
  const hasLivePriority = Array.isArray(controls?.render_priority) &&
    controls.render_priority.some(id => eligibleIds.has(String(id)));
  if (!entries.length || hasLivePriority) return entries;
  const index = entries.findIndex((row) => row?.id === cursor);
  if (index < 0) return entries;
  return [...entries.slice(index + 1), ...entries.slice(0, index + 1)];
}
/**
 * Interleave R4 candidate profiles while preserving FIFO inside each profile.
 * The last *confirmed* rendered profile is persisted outside this pure helper.
 * Live operator priorities always override automatic fairness.
 */
export function fairR4ProfileOrder(records, lastProfile, controls = null,
  field = (row, name) => row?.fields?.[name]) {
  const entries = Array.isArray(records) ? records : [];
  const liveIds = new Set(entries.map(row => String(row?.id || "")));
  if (Array.isArray(controls?.render_priority) &&
      controls.render_priority.some(id => liveIds.has(String(id)))) return entries;
  const groups = new Map();
  const keyFor = (row) => {
    const linked = field(row, "Content_Profile");
    const value = Array.isArray(linked) ? linked[0] : linked;
    const id = value && typeof value === "object" ? value.id : value;
    return String(id || "").trim() || "__unscoped__";
  };
  for (const row of entries) {
    const key = keyFor(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  if (groups.size < 2) return entries;
  const profiles = [...groups.keys()];
  const lastIndex = profiles.indexOf(String(lastProfile || "").trim());
  const start = lastIndex < 0 ? 0 : (lastIndex + 1) % profiles.length;
  const order = [...profiles.slice(start), ...profiles.slice(0, start)];
  const result = [];
  const maxLength = Math.max(...order.map(key => groups.get(key).length));
  for (let i = 0; i < maxLength; i++) {
    for (const profile of order) {
      const candidate = groups.get(profile)[i];
      if (candidate) result.push(candidate);
    }
  }
  return result;
}


/**
 * R4 uses Supabase end-to-end only when the actual output write selector and
 * its connection are both live. Historical Airtable cooldown is irrelevant in
 * that case. Preserve the legacy cooldown fence otherwise; the R4 dispatcher
 * still performs its own one-slot/lease and provider safety checks.
 */
export function r4CronAdmissionAllowed({ writeSource, supabaseConfigured, airtableCooldownMs, failFastMs } = {}) {
  if (writeSource === "supabase" && supabaseConfigured === true) return true;
  return Number(airtableCooldownMs) <= Number(failFastMs);
}

/** An ambiguous launch must end this refill. The next independent wake may
 * rotate the existing fairness cursor, never clear/release the claim or
 * count it as a start. Explicit operator priority still wins. */
export function r4DeferredClaimCursorAllowed(payload,headId,manualPriority=false){
  const run=payload?.details?.run;
  return manualPriority!==true && payload?.stage==="r4" && payload?.status==="skipped"
    && run?.processed===false && run?.output_record_id===headId
    && run?.reason==="canonical_render_launch_requires_reconciliation";
}

// Exact already-claimed owner revisions, never general permission to admit held work.
// The Runner separately checks the full immutable scoped receipt and keyed renderer.
const EXACT_OWNER_MIX_REVISIONS = Object.freeze({
  recq0605L8XrZbODp: "cf7c8c13-6c65-4b37-a2a1-2f2b40af1179",
  receTWWl1nYV8rB0b: "cf7c8c13-6c65-4b37-a2a1-2f2b40af1177",
});
export function r4ExactOwnerMixEligible(record, field = (row, name) => row?.fields?.[name]) {
  const revision=EXACT_OWNER_MIX_REVISIONS[record?.id];
  if (!revision || !Object.hasOwn(EXACT_OWNER_MIX_REVISIONS,record.id)) return false;
  let marker=field(record,"Studio_Scoped_Mix_4324");
  try { if(typeof marker==="string") marker=JSON.parse(marker); } catch { return false; }
  return marker?.revision_id===revision && marker.state==="claimed" &&
    marker.mix?.owner_feedback_recovery?.schema==="studio.owner-mix-recovery.1" &&
    marker.mix.music===.57 && marker.mix.voice===1.5 &&
    marker.mix.ducked===.1995 && marker.mix.ducking===true && marker.mix.fade===6 &&
    field(record,"Render_Status")==="Ready for Render" &&
    field(record,"Output_Status")==="In Production" &&
    field(record,"Review_Status")==="Changes Requested" &&
    field(record,"Publish_Status")==="Not Ready" &&
    field(record,"Do_Not_Publish")===true && field(record,"Auto_Publish_Enabled")===false &&
    field(record,"Publish_Hold_Source")==="factory-scoped-mix-4324" &&
    field(record,"Publish_Hold_Reason")==="Selected-output mix requires independent QA" &&
    !["Test_Run_ID","Remotion_Job_ID","Final_File_URL","Studio_Preview_URL","Published_At","Platform_Post_URL",
      "Scheduled_Post_Date","Studio_Scheduled_At","YouTube_Scheduled_Publish_At"].some(k=>Boolean(field(record,k)));
}
/** Match the existing canonical ordinary claim's hold policy, never release a hold. */
export function r4QueueAdmissionHoldEligible(record, field = (row, name) => row?.fields?.[name]) {
  if (r4ExactOwnerMixEligible(record,field)) return true;
  const reason = String(field(record, "Publish_Hold_Reason") || "");
  if (reason === "Recovery fanout requires separate safety verification before publishing.") return true;
  return !reason && field(record, "Do_Not_Publish") !== true;
}

/** These two exact R4 outcomes happen before claim/renderer submission.
 * Rotate only with a matching output and explicit processed:false receipt.
 */
export function r4StoryPreparationSkipped(payload, headId) {
  const run = payload?.details?.run;
  return payload?.stage === "r4" && payload?.status === "skipped" &&
    run?.processed === false && run?.output_record_id === headId &&
    ["waiting_for_story_voiceover", "story_voiceover_blocked"].includes(run?.reason);
}
