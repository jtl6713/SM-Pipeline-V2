import { studioSupabaseConfigured, studioWriteSource, studioPhase6WriteSource, supabaseRest, resolveSupabaseProfileId, airtableShapedIdeaFromSupabase, listSupabaseOpenProductionRequestsForIdea } from "./supabase-pipeline-reads.mjs";
import { ideaProductionModeSelect } from "./production-mode-capture.mjs";
import { mergeIdeaProductionNotes, parseIdeaNotedMediaIds } from "./idea-photo-wait.mjs";

const ID = /^rec[A-Za-z0-9]+$/;
const EDITABLE = new Set(["Generated", "Sent for Review", "Tune Requested", "On Hold"]);
const fail = (status, message) => Object.assign(new Error(message), {status});
const arr = value => Array.isArray(value) ? value : [];
const str = value => String(value ?? "").trim();
const ids = value => [...new Set(arr(value).map(str).filter(id => ID.test(id)))];

export function candidateMediaEligible(fields = {}) {
  if (!EDITABLE.has(str(fields.Candidate_Status)) || fields.Promoted_Content_Record_ID || arr(fields["Content Items"]).length) return false;
  if (fields.Studio_Production_Source && fields.Studio_Production_Source !== "idea") return false;
  const notes = [fields.Production_Config_Notes, fields.Idea_Summary].map(str).join("\n");
  return !/\[story-first|\[automatic-ez-|origin\s*=\s*(?:az-finished-video|scripted-short|vibe-cut)|ez-input\s*=\s*vibe-cut/i.test(notes);
}

// The legacy acquisition brief requires genuinely new photos, not substitutes
// from the preexisting library. Preserve that rule independently of Hold/mode.
export function candidateRequiresNewMedia(fields = {}) {
  const brief = [fields.Candidate_Title, fields.Idea_Summary, fields.Required_Assets,
    fields.Production_Config_Notes, ...arr(fields.Required_Asset_Checklist)].map(str).join("\n");
  return /shining beyond downtown|no (?:pre)?existing[- ]library (?:dependencies|assets|photos)|new (?:original|authentic) (?:photos|images) only/i.test(brief);
}

export function candidateMediaIds(fields = {}) {
  return [...new Set([...parseIdeaNotedMediaIds(fields.Production_Config_Notes),
    ...ids(fields.Studio_Matched_Media_Assets)])];
}

export function candidateAssetIsNew(fields, asset) {
  if (!candidateRequiresNewMedia(fields)) return true;
  if (ids(fields.Studio_Candidate_Upload_Ids).includes(asset?.id)) return true;
  // New intake must have a timestamp strictly later than the Idea, not an
  // assumed date or an undated existing asset. The owner still selects it.
  const acquired = Date.parse(asset?.fields?.Intake_Date || asset?.fields?.Added_At || "");
  const created = Date.parse(fields.Create_Date || "");
  return Number.isFinite(acquired) && Number.isFinite(created) && acquired > created;
}

export function validateCandidateSelection(value) {
  if (!Array.isArray(value) || value.length > 50 || value.some(id => typeof id !== "string" || !ID.test(id)))
    throw fail(400, "Select up to 50 valid media assets");
  return [...new Set(value)];
}

export function candidateMediaPatch(fields, selected, {uploaded = false} = {}) {
  if (!candidateMediaEligible(fields)) throw fail(409, "This Idea is locked or belongs to a dedicated workflow");
  const next = uploaded ? [...new Set([...candidateMediaIds(fields), ...selected])] : selected;
  const matched = ids(fields.Studio_Matched_Media_Assets);
  if (!uploaded && matched.some(id => !next.includes(id)))
    throw fail(409, "An existing matched asset belongs to the photo workflow; remove it there before saving this selection");
  const patch = {Production_Config_Notes: mergeIdeaProductionNotes(fields.Production_Config_Notes, undefined, next)};
  if (uploaded) patch.Studio_Candidate_Upload_Ids = [...new Set([...ids(fields.Studio_Candidate_Upload_Ids), ...selected])];
  return patch;
}

/**
 * Supabase-only candidate mutation. Compare-and-set the exact canonical row
 * revision; never create a row or change typed mode, status, photo-wait,
 * request links, content, leases, jobs, approvals or publication.
 */
export async function commitCandidateMedia(env, {ideaId, profileId, selected, expectedIds, uploaded = false, validateAsset}, deps = {}) {
  const rest = deps.rest || supabaseRest;
  const resolveProfile = deps.resolveProfile || resolveSupabaseProfileId;
  const openRequests = deps.openRequests || listSupabaseOpenProductionRequestsForIdea;
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase" || studioPhase6WriteSource(env) !== "supabase")
    throw fail(503, "Candidate media requires canonical Supabase storage");
  if (!ID.test(ideaId) || !ID.test(profileId)) throw fail(400, "Idea/profile identity is required");
  const selectedIds = validateCandidateSelection(selected);
  const profileUuid = await resolveProfile(env, profileId);
  if (!profileUuid) throw fail(403, "Idea profile is not available");
  const select = "airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,updated_at" + ideaProductionModeSelect(env);
  const scope = "idea_candidates?airtable_record_id=eq." + encodeURIComponent(ideaId) + "&content_profile_id=eq." + encodeURIComponent(profileUuid);
  const rows = await rest(env, scope + "&select=" + select + "&limit=2");
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].airtable_record_id !== ideaId || rows[0].content_profile_id !== profileUuid)
    throw fail(404, "Idea not found in the authorized profile");
  const row = rows[0];
  if (!row.updated_at || !row.payload || typeof row.payload !== "object" || Array.isArray(row.payload))
    throw fail(409, "Idea revision is unavailable; reload before editing");
  const record = airtableShapedIdeaFromSupabase(row);
  const fields = record.fields;
  if (!candidateMediaEligible(fields)) throw fail(409, "This Idea is locked or belongs to a dedicated workflow");
  const current = candidateMediaIds(fields);
  if (!uploaded) {
    const expected = validateCandidateSelection(expectedIds);
    if (expected.length !== current.length || expected.some(id => !current.includes(id)))
      throw fail(409, "Idea assets changed; reopen Manage and review the current selection");
  }
  // Existing production requests have separate media authority. Do not race a
  // producer, update its manifest, or implicitly transition into that editor.
  const requests = await openRequests(env, ideaId);
  if (!Array.isArray(requests)) throw fail(503, "Could not verify active Production requests");
  if (requests.length || arr(fields["Production Requests"]).length)
    throw fail(409, "This Idea already has a Production request. Candidate media is locked while that request owns the media.");
  for (const id of selectedIds) {
    if (!uploaded && current.includes(id)) continue; // retained, not newly attached
    await validateAsset(id, fields, profileId, uploaded);
  }
  const patch = candidateMediaPatch(fields, selectedIds, {uploaded});
  const payload = {...row.payload, ...patch};
  const next = candidateMediaIds({...fields, ...patch});
  if (JSON.stringify(row.payload) === JSON.stringify(payload)) return record;
  const saved = await rest(env, scope + "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&select=" + select, {
    method: "PATCH", body: {payload, updated_at: new Date().toISOString()}, headers: {Prefer: "return=representation"},
  });
  if (!Array.isArray(saved) || saved.length !== 1 || saved[0].airtable_record_id !== ideaId || saved[0].content_profile_id !== profileUuid)
    throw fail(409, "Idea changed before the save was confirmed; reload before retrying");
  const result = airtableShapedIdeaFromSupabase(saved[0]);
  const actual = candidateMediaIds(result.fields);
  if (actual.length !== next.length || next.some(id => !actual.includes(id)) ||
      saved[0].status !== row.status || saved[0].production_mode !== row.production_mode || saved[0].production_source !== row.production_source ||
      result.fields.Studio_Photo_Wait_Status !== fields.Studio_Photo_Wait_Status)
    throw fail(409, "Candidate media readback did not match; reload before retrying");
  return result;
}
