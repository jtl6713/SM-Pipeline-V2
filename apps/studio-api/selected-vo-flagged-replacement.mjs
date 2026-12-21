// #5272/#3334: replace the one photo that blocked automatic narrated-photo
// preparation when that preparation already owns an untouched empty Draft.
//
// Before this, the Idea drawer said "Selection locked" with no action because
// any linked Production request locked candidate media. That lock protects
// real producer work. This path admits only the narrow case where the request
// is the revision-bound selected-photo Draft that has produced nothing: no
// masters, no plan, no job, not submitted or promoted.
//
// Order of writes (each a compare-and-set on its own row revision):
//   1. Re-point only the flagged slot in the Draft's intake marker and timed
//      script. Narration text, timing, revision and every other slot stay.
//   2. Save the Idea selection and re-queue the same revision-bound intent.
// The intent stays blocked between 1 and 2, so no worker can run on a mixed
// state. A retry of the same swap recognises step 1 and finishes step 2.
// Nothing is approved, published or deleted; the shared asset is untouched.
import { studioSupabaseConfigured, studioWriteSource, studioPhase6WriteSource, supabaseRest, resolveSupabaseProfileId,
  airtableShapedIdeaFromSupabase, listSupabaseOpenProductionRequestRefsForIdea } from "./supabase-pipeline-reads.mjs";
import { ideaProductionModeSelect } from "./production-mode-capture.mjs";
import { candidateMediaEligible, candidateMediaIds, candidateMediaPatch, validateCandidateSelection } from "./idea-candidate-media.mjs";
import { selectedVoCandidate, selectedVoMarker, selectedVoMarkerMatches, selectedVoRevisionMatches, selectedVoSceneIdsMatch, SELECTED_VO_MARKER } from "./selected-voiceover-intake.mjs";
import { SELECTED_VO_PENDING, buildSelectedVoIntent, selectedVoPreparationReceipts } from "./selected-voiceover-pending.mjs";
import { timedScriptFromNotes, timedScriptDirectiveLine } from "./idea-timed-script.mjs";

const ID = /^rec[A-Za-z0-9]{14}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const REPLACEABLE_FAILURES = new Set(["overlay_review", "asset_policy_rejected"]);
const fail = (status, message) => Object.assign(new Error(message), {status});
const arr = value => Array.isArray(value) ? value : [];
const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
const REQUEST_SELECT = "id,airtable_record_id,idea_candidate_id,request_status,master_asset_status,output_plan_status,master_assets,production_job,promoted_content_item_id,production_notes,publish_status,updated_at";

/**
 * A revision-bound selected-photo intent (queued or blocked) owns the exact
 * saved selection. Settings saves must not resend photos or re-arm the
 * acquisition wait for such an Idea (#5272: that made a re-queued swap stop
 * as "idea_changed").
 */
export function selectedVoIntentOwnsSelection(fields) {
  const p = fields?.[SELECTED_VO_PENDING];
  return Boolean(candidateMediaEligible(fields || {}) && p?.schema === "studio.selected-vo.pending.1" &&
    ["queued", "blocked"].includes(p.status) && UUID.test(String(p.id || "")) && p.selection_revision === p.id &&
    same(p.selected_ids, candidateMediaIds(fields)));
}

/** The blocked intent names exactly this slot as the reason preparation stopped. */
export function flaggedReplacementSlot(fields, original) {
  const p = fields?.[SELECTED_VO_PENDING], failure = p?.preparation_failure, current = candidateMediaIds(fields);
  if (p?.schema !== "studio.selected-vo.pending.1" || p.status !== "blocked" || !REPLACEABLE_FAILURES.has(failure?.code) ||
      !UUID.test(String(p.id || "")) || p.selection_revision !== p.id || !ID.test(String(original || "")) ||
      failure.asset_id !== original || !same(p.selected_ids, current)) return -1;
  const slot = current.indexOf(original);
  if (slot < 0 || (failure.position != null && failure.position !== slot + 1)) return -1;
  return slot;
}

/** Ids the Draft is bound to, read from its single intake marker line. */
function draftMarkerIds(notes) {
  const lines = String(notes || "").split(/\r?\n/).filter(line => line.trim().startsWith(SELECTED_VO_MARKER + " "));
  return lines.length === 1 ? lines[0].trim().slice(SELECTED_VO_MARKER.length + 1).split(",") : null;
}

/** The selected-photo Draft has produced nothing a swap could invalidate. */
export function untouchedSelectedVoDraft(row, {ideaUuid, revision}) {
  const ps = row?.publish_status;
  const job = row?.production_job;
  return Boolean(row && ps && typeof ps === "object" && row.idea_candidate_id === ideaUuid &&
    row.request_status === "Draft" && row.master_asset_status === "None" && row.output_plan_status === "Needs Plan" &&
    Array.isArray(row.master_assets) && row.master_assets.length === 0 && !row.promoted_content_item_id &&
    (job == null || (typeof job === "object" && !Array.isArray(job) && !Object.keys(job).length)) &&
    ps.Active === true && !ps.Test_Run_ID && !ps.Submitted_At && ps.Master_Content_Type === "Vertical Short Video" &&
    selectedVoRevisionMatches(row.production_notes, revision));
}

/** Re-point one slot of the Draft marker and timed script. Everything else is preserved byte-for-byte. */
export function rebindDraftNotes(notes, fromIds, toIds, slot, label) {
  const timeline = timedScriptFromNotes(notes);
  if (!selectedVoMarkerMatches(notes, fromIds) || !selectedVoSceneIdsMatch(timeline, fromIds, true) ||
      fromIds.length !== toIds.length || fromIds.some((id, i) => i !== slot && id !== toIds[i]))
    throw fail(409, "The Production draft no longer matches the flagged selection. No change was saved.");
  const segments = timeline.segments.map((segment, i) => i !== slot ? segment
    : {...segment, asset_id: toIds[slot], ...(segment.media_asset_id ? {media_asset_id: toIds[slot]} : {}),
        ...(label ? {suggested_visual: label} : {})});
  const directive = timedScriptDirectiveLine({...timeline, segments});
  let script = 0, marker = 0;
  const lines = String(notes).split(/\r?\n/).map(line => {
    if (/^\s*\[timed-script\]/i.test(line)) { script++; return directive; }
    if (line.trim() === selectedVoMarker(fromIds)) { marker++; return selectedVoMarker(toIds); }
    return line;
  });
  if (script !== 1 || marker !== 1) throw fail(409, "The Production draft narration receipt is ambiguous. No change was saved.");
  const next = lines.join("\n");
  if (next.length > 9900) throw fail(409, "Voiceover timeline is too long to save safely.");
  return next;
}

export async function replaceFlaggedSelectedVoPhoto(env, {ideaId, profileId, selected, expectedIds, original, replacement, authorization, validateAsset}, deps = {}) {
  const rest = deps.rest || supabaseRest;
  const resolveProfile = deps.resolveProfile || resolveSupabaseProfileId;
  const openRequests = deps.openRequests || listSupabaseOpenProductionRequestRefsForIdea;
  const now = deps.now || (() => new Date().toISOString());
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase" || studioPhase6WriteSource(env) !== "supabase")
    throw fail(503, "Candidate media requires canonical Supabase storage");
  if (!ID.test(String(ideaId || "")) || !ID.test(String(profileId || "")) || !ID.test(String(replacement || "")))
    throw fail(400, "Idea, profile and replacement photo are required");
  const requested = validateCandidateSelection(selected);
  const profileUuid = await resolveProfile(env, profileId);
  if (!profileUuid) throw fail(403, "Idea profile is not available");
  const select = "id,airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,updated_at" + ideaProductionModeSelect(env);
  const scope = "idea_candidates?airtable_record_id=eq." + encodeURIComponent(ideaId) + "&content_profile_id=eq." + encodeURIComponent(profileUuid);
  const rows = await rest(env, scope + "&select=" + select + "&limit=2");
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].airtable_record_id !== ideaId || !rows[0].id || !rows[0].updated_at ||
      !rows[0].payload || typeof rows[0].payload !== "object" || Array.isArray(rows[0].payload))
    throw fail(404, "Idea not found in the authorized profile");
  const row = rows[0];
  const record = airtableShapedIdeaFromSupabase(row);
  const fields = record.fields;
  if (!selectedVoCandidate(fields)) throw fail(409, "Release the lifecycle hold before replacing this photo.");
  const current = candidateMediaIds(fields);
  if (!same(validateCandidateSelection(expectedIds), current))
    throw fail(409, "Idea assets changed; reopen Manage and review the current selection");
  const slot = flaggedReplacementSlot(fields, original);
  if (slot < 0) throw fail(409, "This photo is no longer the one that stopped preparation. Reopen Manage to check the current result.");
  const target = current.with(slot, replacement);
  if (current.includes(replacement) || !same(requested, target))
    throw fail(409, "Replace only the flagged photo with a photo outside this selection.");
  const pending = fields[SELECTED_VO_PENDING];
  // Ownership: exactly one open request, the same one the Idea links back to,
  // and no submitted Production link.
  const open = await openRequests(env, ideaId);
  if (!Array.isArray(open)) throw fail(503, "Could not verify active Production requests");
  const reciprocal = arr(fields["Production Requests"]);
  if (open.length !== 1 || reciprocal.length !== 1 || open[0].id !== reciprocal[0] || arr(fields.Production_Request).length)
    throw fail(409, "This Idea's Production request has started work. Use Production to change its media.");
  const requestId = open[0].id;
  const requestScope = "production_requests?airtable_record_id=eq." + encodeURIComponent(requestId);
  const drafts = await rest(env, requestScope + "&select=" + REQUEST_SELECT + "&limit=2");
  const draft = Array.isArray(drafts) && drafts.length === 1 && drafts[0].airtable_record_id === requestId ? drafts[0] : null;
  if (!untouchedSelectedVoDraft(draft, {ideaUuid: row.id, revision: pending.selection_revision}))
    throw fail(409, "This Idea's Production request has started work. Use Production to change its media.");
  const bound = draftMarkerIds(draft.production_notes);
  const alreadyRebound = same(bound, target);
  if (!alreadyRebound && !same(bound, current))
    throw fail(409, "The Production draft no longer matches this selection. No change was saved.");
  if (pending.preparation !== undefined) selectedVoPreparationReceipts(pending, requestId);
  const asset = await validateAsset(replacement, fields, profileId);
  const label = String(asset?.fields?.["Asset Name"] || asset?.fields?.Filename || "").trim().slice(0, 200);

  if (!alreadyRebound) {
    const notes = rebindDraftNotes(draft.production_notes, current, target, slot, label);
    const stamp = now();
    const saved = await rest(env, requestScope + "&updated_at=eq." + encodeURIComponent(draft.updated_at) + "&select=airtable_record_id,production_notes,request_status,updated_at", {
      method: "PATCH", headers: {Prefer: "return=representation"},
      body: {production_notes: notes, publish_status: {...draft.publish_status, Updated_At: stamp}, updated_at: stamp},
    });
    if (!Array.isArray(saved) || saved.length !== 1 || saved[0].airtable_record_id !== requestId ||
        saved[0].production_notes !== notes || saved[0].request_status !== "Draft")
      throw fail(409, "The Production draft changed before the swap was saved. Reopen Manage and try again.");
  }

  const patch = candidateMediaPatch(fields, target);
  const nextFields = {...fields, ...patch};
  // Same revision (the Draft stays bound to it), re-queued by the current
  // authorized actor. Completed receipts before the swapped slot remain valid.
  const intent = buildSelectedVoIntent({idea: {...record, fields: nextFields}, authorization, ids: target, profileId, id: pending.id, now: now()});
  const kept = pending.preparation?.assets?.slice(0, slot) || [];
  if (kept.length) intent.preparation = {...pending.preparation, assets: kept};
  const payload = {...row.payload, ...patch, [SELECTED_VO_PENDING]: intent};
  const saved = await rest(env, scope + "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&select=" + select, {
    method: "PATCH", body: {payload, updated_at: now()}, headers: {Prefer: "return=representation"},
  });
  if (!Array.isArray(saved) || saved.length !== 1 || saved[0].airtable_record_id !== ideaId || saved[0].status !== row.status ||
      saved[0].production_mode !== row.production_mode || saved[0].production_source !== row.production_source)
    throw fail(409, "Idea changed before the swap was confirmed. Reopen Manage and replace the photo again.");
  const result = airtableShapedIdeaFromSupabase(saved[0]);
  const actual = result.fields[SELECTED_VO_PENDING];
  if (!same(candidateMediaIds(result.fields), target) || actual?.status !== "queued" || actual.id !== intent.id ||
      actual.selection_revision !== intent.selection_revision || !same(actual.selected_ids, target) || actual.preparation_failure)
    throw fail(409, "Replacement readback did not match. Reopen Manage before retrying.");
  return {record: result, request_id: requestId, slot: slot + 1};
}
